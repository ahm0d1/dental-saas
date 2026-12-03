# Import patients from Excel

Staff who can register patients can import many patients from one `.xlsx` file. Each row is a patient with **Name**, **Phone**, **Address**, **Age**, and **Gender**. Age may be a number of years or a date of birth.

This creates **patients**, not staff logins. A staff user needs an email, a password, and a role, and the sheet does not have those.

## How to use it

1. Open **Patients** and choose **Import from Excel**, or download the template from `GET /api/v1/patients/import/template`.
2. Fill the **Users** sheet. A second sheet named **Instructions** is ignored. A title row above the headers is fine; the header can be anywhere in the first 10 rows.
3. Upload the file. Nothing is saved yet. The preview shows how many rows are valid, how many have errors, and how many repeat a phone number.
4. If every numeric date in the file is ambiguous (for example `12/1/2000`), the preview says which order was used. Switch it and the preview runs again. A file that contains both `13/1` and `1/13` is rejected.
5. Choose **Import N valid rows**. Valid rows are inserted in one database transaction, in batches of 500. Rows with errors are skipped. A phone that is already on file, or repeated in the sheet, is skipped. Existing patients are never overwritten.
6. Download the error report if some rows were not imported. The report is an `.xlsx` file. Values that could become formulas in Excel are prefixed with `'`.

Arabic headers work as well: الاسم، رقم الهاتف، العنوان، العمر، تاريخ الميلاد، الجنس.

## Accepted values

| Column | Accepted | Stored |
| --- | --- | --- |
| Name | Letters from any language, spaces, apostrophes, hyphens, dots | `full_name` |
| Phone | One Egyptian mobile. `01012345678`, `+20 101 234 5678`, and Arabic-Indic digits are accepted. A 10-digit number that lost its leading zero in Excel (`1012345678`) is restored. | `phone` as `01xxxxxxxxx` and `phone_e164` as `+20...` |
| Address | Plain text. A line break inside the cell becomes `, `. | `address` |
| Age | `22`, `22.0`, `22 years old`, `22 سنة`, or a date such as `2000-12-01`, `1 Dec 2000`, `1/12/2000` | See below |
| Gender | `Male`, `Female`, `M`, `F`, `ذكر`, `أنثى` | `gender` as `male` or `female` |

When the cell is a date of birth, `date_of_birth` is stored and `age_years` is left empty. The age shown in the app is calculated from that date. When the cell is only a number of years, `age_years` is stored and `date_of_birth` is left empty. A date of birth is never invented.

`age_years` does not change on the patient's birthday. Prefer a date of birth in the sheet when you have one.

A 29 February birthday is reached on 1 March in a year that is not a leap year. Age is completed years as of today in the clinic timezone (`CLINIC_TIMEZONE`, default `Africa/Cairo`).

Gender is required, the same as the registration form. Anything other than male or female is a row error and that row is not saved.

## Limits and environment

All of these live in `config/patient_import.php`.

| Setting | Default | Environment |
| --- | --- | --- |
| File size | 5 MB | `PATIENT_IMPORT_MAX_FILE_BYTES` |
| Data rows | 5,000 | `PATIENT_IMPORT_MAX_ROWS` |
| Columns | 50 | `PATIENT_IMPORT_MAX_COLUMNS` |
| Characters in one cell | 2,000 | `PATIENT_IMPORT_MAX_CELL_CHARS` |
| ZIP entries | 500 | `PATIENT_IMPORT_MAX_ZIP_ENTRIES` |
| Uncompressed size of one ZIP entry | 25 MB | `PATIENT_IMPORT_MAX_ENTRY_BYTES` |
| Uncompressed size of the workbook | 50 MB | `PATIENT_IMPORT_MAX_UNCOMPRESSED_BYTES` |
| Compression ratio | 100:1 | `PATIENT_IMPORT_MAX_COMPRESSION_RATIO` |
| Parse time | 15 seconds | `PATIENT_IMPORT_PARSE_TIMEOUT_MS` |
| Age | 0 to 120 | `PATIENT_IMPORT_MIN_AGE`, `PATIENT_IMPORT_MAX_AGE` |
| Ambiguous dates | day/month/year | `PATIENT_IMPORT_DATE_ORDER` (`DMY` or `MDY`) |
| Phone region | Egypt | `PATIENT_IMPORT_PHONE_REGION` (`EG`) |
| Preview lifetime | 15 minutes | `PATIENT_IMPORT_JOB_TTL_SECONDS` |
| Uploads | 10 per 10 minutes per user | `PATIENT_IMPORT_RATE_ATTEMPTS`, `PATIENT_IMPORT_RATE_DECAY_MINUTES` |

Keep PHP `post_max_size`, `upload_max_filesize`, and nginx `client_max_body_size` at **12 MB or more**. X-ray uploads are allowed up to 10 MB. This import enforces its own 5 MB cap in application code. PHP reads a multipart body before the script runs, so an upload larger than the PHP limit is rejected by PHP itself.

Apply the new column locally with the project's normal migration command. It adds a nullable `patients.age_years` and does not change existing rows. Do not point that command at a shared or production database.

## Security model

The server decides what the file is from its bytes. The extension and the browser's Content-Type are not trusted.

- The name must end in `.xlsx`. Names such as `a.php.xlsx`, `a.xlsx.php`, or `../../a.xlsx` are rejected. The name is never used as a filesystem path.
- The first bytes must be a ZIP archive (`PK`). Old `.xls` files and password-protected workbooks, which use the OLE container, are rejected with a message that tells the user to save as `.xlsx` without a password.
- The package must be a spreadsheet workbook. Word, PowerPoint, and a plain ZIP are rejected. Macros, external links, data connections, and embedded objects are rejected with a specific message.
- Anything that looks like an attack (a renamed program, a path that escapes the archive, a ZIP bomb, or XML that declares a doctype) gets one message: "This is not a valid Excel .xlsx file." The specific reason is written to the server log and the audit record, not to the browser.
- The file is parsed in memory. It is not extracted onto disk and nothing in it is executed. Formulas are not calculated. A formula without a cached value is a row error.
- Names and addresses that contain HTML, or that start with `=`, `+`, `-`, `@`, a tab, or a return, are rejected so they cannot run later in Excel or in the browser. The preview renders them as text.
- Unknown columns, including `role`, `is_admin`, and `__proto__`, are ignored. They never become fields on the patient.
- The upload is limited to people who can create patients. The same Sanctum bearer token used by the rest of the API authorizes it. Confirming an import requires the staged file; rows posted back by the browser are ignored. A second confirm of the same job does not insert the rows again. Sending an `Idempotency-Key` returns the first response.
- Each upload and each finished import is one audit row: who, when, the sanitized file name, the SHA-256, and counts. Patient names, phones, and addresses are not in that row.
- No email or WhatsApp message is sent. Creating a patient by hand does not send one either.

Duplicate phones are skipped on import. The manual form still saves a shared phone and shows a warning, which is why the old unique index on `(tenant_id, phone)` stays dropped. Two imports for the same clinic run one at a time. A unique-constraint race, if one is added later, is reported as a skipped duplicate and does not return a server error.

## Adding a column

1. Add a nullable column with a migration, and teach the manual patient form about it if staff should type it too.
2. Add the field to the fixed list in `HeaderMapper` and `PatientSheetParser`. Map header text, including the other languages in `lang/`, to that one field. Do not use the header text as an object key.
3. Validate it in a small parser next to `NameParser`. Reject formulas, HTML, and values that do not fit the column.
4. Include it in `PatientImportService::payloads()` and in the template written by `PatientImportService::template()`.
5. Add a row in the table above and a translation under `lang/en/patient_import.php` and `lang/ar/patient_import.php`.
