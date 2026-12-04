# Handoff — local-storage / no-AWS / self-hosted WAHA changes

> **Current state (this repo now runs on the newest upstream code).**
> The project is not a plain copy of the original release any more: `dental-saas-api-main/`
> is upstream `asmaamohameed/dental-saas-api` @ `424b57e` and `dental-saas-web-main/` is
> upstream `asmaamohameed/dental-saas-web` @ `a8496cd`, with our changes re-applied on top.
> Our delta is now only **24 files in the API** and **4 files in the web**:
>
> - API: `.dockerignore`, `.env.example`, `Dockerfile.prod`, `docker-compose.yml` (adds WAHA),
>   `docker-compose.prod.yml`, `docker/nginx/prod.conf`, `routes/api.php`, `config/filesystems.php`,
>   `app/Support/MediaStorage.php`, `app/Http/Controllers/MediaController.php`,
>   `app/Http/Controllers/Api/V1/ClinicBrandingController.php`, `app/Http/Resources/V1/{Prescription,XrayAttachment}Resource.php`,
>   `app/Services/{Prescription,UserAvatar,XrayAttachment}Service.php`,
>   `app/Services/Admin/{ClinicDeletion,ClinicExport}Service.php`, and the 6 tests that assert the storage behaviour.
> - Web: `Dockerfile`, `.dockerignore`, `src/lib/csp.ts`, `src/proxy.ts`.
>
> Everything else (including `next.config.ts` with `output: "standalone"` and the `/api/public` rewrite)
> now comes from upstream, so **do not port it again**. The server needs no S3 account and no AWS keys.

How this project was changed away from the original release:

- **No Amazon S3 / no AWS at all.** Every uploaded file lives on the server's own disk.
- **Two kinds of files, two different delivery paths:**
  - *Private* (patient x-rays, prescriptions, letterheads): disk `media`, readable **only** through a 15-minute signed URL (`/api/media/{path}`, route name `media.show`) built by `App\Support\MediaStorage`.
  - *Public* (clinic logos, staff avatars): disk `public` / `avatars`, plain files served by nginx from `/storage/...` (no PHP involved).
- **WhatsApp via self-hosted WAHA** inside docker-compose (`http://waha:3000`, no public domain, no TLS), engine `NOWEB` with `WAHA_NOWEB_WA_VERSION: auto-web`.
- **Production stack** = docker-compose (api + scheduler + nginx :80/:8080 + postgres + waha), Next.js standalone image behind the same nginx.

---

## Files changed — API (`dental-saas-api-main/`)

Copy these into your newer copy, then diff (see "Careful" below).

| File | What it does |
|---|---|
| `app/Support/MediaStorage.php` | **New.** Disk constant `media`, `temporaryUrl()` → `URL::temporarySignedRoute('media.show', now()->addMinutes(15))`, and `key()`/`keyOn()` that accept a raw key, an old S3 URL or an old `/storage/...` URL. |
| `app/Http/Controllers/MediaController.php` | **New.** Streams one file from the `media` disk, `abort_unless($disk->exists($path), 404)`, `Cache-Control: private, max-age=300`, `nosniff`. |
| `routes/api.php` | The signed route: `Route::get('media/{path}', MediaController::class)->where('path','.*')->middleware('signed')->name('media.show')` (outside the `v1` prefix). |
| `config/filesystems.php` | Disks `local`, `public`, `media` (private root `storage/app/media`), `avatars` (root `storage/app/public/avatars`, url `/storage/avatars`). **No `s3` disk.** |
| `app/Services/XrayAttachmentService.php` | Upload/delete on the `media` disk instead of S3. |
| `app/Http/Resources/V1/XrayAttachmentResource.php` | Returns the signed URL from `MediaStorage`, not a stored S3 URL. |
| `app/Services/PrescriptionService.php` | Upload/delete on the `media` disk. |
| `app/Http/Resources/V1/PrescriptionResource.php` | Signed URL instead of S3 URL. |
| `app/Services/UserAvatarService.php` | Writes to the `avatars` disk, returns `$disk->url($path)`. |
| `app/Http/Controllers/Api/V1/ClinicBrandingController.php` | Clinic logo → `public` disk (`tenant-logos/{tenant}`). |
| `app/Models/Tenant.php` | `logo_path` resolved with `Storage::disk('public')->url()` (guarded by `exists()`). |
| `app/Services/Admin/ClinicDeletionService.php` | Deletes from `media`, `avatars`, `public` disks (tenant-scoped prefixes). |
| `app/Services/Admin/ClinicExportService.php` | Reads the same three disks when exporting a clinic. |
| `docker/nginx/prod.conf` | `location /storage/ { alias /var/www/html/storage/app/public/; }` (so **no `storage:link` needed**), `client_max_body_size 12M`, servers on `:80` and `:8080` (bare IP), `/` → `app:9000`. |
| `docker-compose.prod.yml` | Services `app`, `scheduler`, `nginx`, `web`, `postgres`, `waha`; volumes `app_storage`, `pg_data`, `waha_sessions`; WAHA `NOWEB` + `WAHA_NOWEB_WA_VERSION: auto-web` + `ports: 127.0.0.1:3000`. |
| `Dockerfile.prod` | php:8.3-fpm, `pdo_pgsql` + `gd`, composer `--no-dev`, creates `storage/*` dirs and chowns `www-data`. |
| `.env.example` | Documents local-disk setup (no AWS keys), WAHA keys, `FILESYSTEM_DISK=local`, `WEB` build args. |

## Files changed — Web (`dental-saas-web-main/`)

| File | What it does |
|---|---|
| `Dockerfile` | Next.js **standalone** multi-stage image, build args `NEXT_PUBLIC_API_BASE_URL` and `API_PROXY_URL`, runs `node server.js` on `:3000`. (`output: "standalone"` itself is in upstream's `next.config.ts`.) |
| `.dockerignore` | Keeps `node_modules`, `.next`, `.env*` out of the build context. |
| `src/lib/csp.ts`, `src/proxy.ts` | CSP nonce / security headers adjusted so the self-hosted API origin is allowed. No S3/AWS references anywhere in `src/`. |

## CI / deploy

| File | What it does |
|---|---|
| `.github/workflows/deploy.yml` | On push to `main` (or manual dispatch): SSH to the server with `SERVER_HOST` / `SERVER_USER` / `SERVER_SSH_KEY` and run `/opt/clinic/deploy.sh`. |

---

## Environment (API `.env`, not in git)

```dotenv
APP_ENV=production
APP_URL=http://<server-ip>            # public base URL, used for signed media URLs
FRONTEND_URL=https://<your-domain>    # CORS
FILESYSTEM_DISK=local

DB_CONNECTION=pgsql
DB_HOST=postgres
DB_DATABASE=laravel
DB_USERNAME=laravel
DB_PASSWORD=...

# WhatsApp — same-server WAHA, internal docker DNS only
WAHA_BASE_URL=http://waha:3000
WAHA_ENGINE=NOWEB
WAHA_API_KEY=<plain api key, not the sha512 hash>
WAHA_WEBHOOK_URL=http://nginx/api/v1/webhooks/waha
WAHA_WEBHOOK_SECRET=<hmac secret>
WHATSAPP_ENABLED=true

NEXT_PUBLIC_API_BASE_URL=http://<server-ip>/api/v1   # build arg for the web image
API_PROXY_URL=http://nginx                           # build arg for the web image
```

**Remove / never add:** `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`, `AWS_BUCKET`, `AWS_ENDPOINT`, `AWS_URL`, `AWS_USE_PATH_STYLE_ENDPOINT`. The code no longer has an `s3` disk, so they are dead keys. (`composer.json` still lists `league/flysystem-aws-s3-v3`; it is unused and can be removed together with the `s3` block in `config/services.php`.)

## First run on the new server

```bash
cd api
mkdir -p storage/app/media storage/app/public/avatars storage/app/public/tenant-logos \
         storage/framework/{cache/data,sessions,views} storage/logs bootstrap/cache
chown -R www-data:www-data storage bootstrap/cache      # inside the container / on the host if bind-mounted
php artisan migrate --force
php artisan config:cache
docker compose -f docker-compose.prod.yml up -d --build
```

No `php artisan storage:link` needed: nginx serves `/storage/` straight from `storage/app/public/`.

## Careful when porting

1. The other copy is **newer**, so do not blind-copy whole files. For each file above: take *our* local-storage logic (`MediaStorage`, `media`/`avatars` disks, signed route) and keep their newer business logic.
2. The three safest to replace wholesale if they have not been touched upstream: `app/Support/MediaStorage.php`, `app/Http/Controllers/MediaController.php`, the `media/{path}` route in `routes/api.php`.
3. Database: **no migration changes**. `media` keys are stored as relative paths; old absolute S3 URLs still resolve because `MediaStorage::key()` strips the bucket/host.
4. `docker/nginx/prod.conf` assumes the storage volume is mounted at `/var/www/html/storage` (see `docker-compose.prod.yml`).
5. Files that were junk in the old copy (`storage/tmp-claude/`) are gone: the tree now comes from a clean `git archive` of upstream.
6. To redo this rebase later: clone the newest upstream, then `git diff <the-upstream-commit-our-copy-was-based-on> <our-copy> > ours.patch` and `git apply --3way ours.patch` inside the new clone. That is exactly how this update was produced (base was `66aa97c` for the API and `0ae5846` for the web).
