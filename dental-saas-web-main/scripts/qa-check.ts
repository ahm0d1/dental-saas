/**
 * Automated QA Verification Suite for Phase 15
 * Verifies RBAC matrices, response normalizers, safe formatters, cache TTL, and dictionary parity.
 */

import { hasPermission, PermissionAction } from "../src/lib/permissions";
import { extractData, normalizePaginatedResponse } from "../src/lib/api/normalizer";
import { formatCurrency, formatDate, formatDateTime, formatTime, formatNumber } from "../src/lib/i18n/formatters";
import { apiCache } from "../src/lib/api/cache";
import { en } from "../src/lib/i18n/dictionaries/en";
import { ar } from "../src/lib/i18n/dictionaries/ar";

let testsPassed = 0;
let testsFailed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}${detail ? ` — ${detail}` : ""}`);
    testsFailed++;
  }
}

async function runQACheck() {
  console.log("=================================================");
  console.log("   DENTAL SAAS WEB — PHASE 15 QA VERIFICATION   ");
  console.log("=================================================\n");

  // -------------------------------------------------------------
  // 1. RBAC & PERMISSION MATRIX VERIFICATION
  // -------------------------------------------------------------
  console.log("--- 1. RBAC & Permission Matrix ---");

  // Owner Permissions
  assert(hasPermission("owner", "patient:delete") === true, "Owner can delete patients");
  assert(hasPermission("owner", "patient:viewMedicalHistory") === true, "Owner can view medical history");
  assert(hasPermission("owner", "invoice:delete") === true, "Owner can delete invoices");
  assert(hasPermission("owner", "invoice:refund") === true, "Owner can refund invoices");
  assert(hasPermission("owner", "payment:deduct") === true, "Owner can deduct on a payment");
  assert(hasPermission("owner", "invoiceItem:void") === true, "Owner can void a completed invoice line");
  assert(hasPermission("owner", "invoiceItem:repriceDone") === true, "Owner can reprice a completed invoice line");
  assert(hasPermission("owner", "cashMovement:withdraw") === true, "Owner can withdraw cash");
  assert(hasPermission("owner", "payment:edit") === false, "Owner is not offered payment edit");
  assert(hasPermission("owner", "payment:delete") === false, "Owner is not offered payment delete");
  assert(hasPermission("owner", "inventory:delete") === true, "Owner can delete/deactivate inventory");
  assert(hasPermission("owner", "dashboard:financials") === true, "Owner can view dashboard financials");
  assert(hasPermission("owner", "expense:view") === true, "Owner can view expenses");
  assert(hasPermission("owner", "expense:create") === true, "Owner can create expenses");
  assert(hasPermission("owner", "clinic:branding") === true, "Owner can update clinic branding");

  // Doctor Permissions
  assert(hasPermission("doctor", "patient:view") === true, "Doctor can view patients");
  assert(hasPermission("doctor", "patient:viewMedicalHistory") === true, "Doctor can view medical history");
  assert(hasPermission("doctor", "toothRecord:create") === true, "Doctor can create tooth records");
  assert(hasPermission("doctor", "patient:delete") === false, "Doctor CANNOT delete patients");
  assert(hasPermission("doctor", "invoice:refund") === true, "Doctor can refund invoices");
  assert(hasPermission("doctor", "payment:deduct") === false, "Doctor CANNOT deduct on a payment by default");
  // POST treatment-templates / patient-treatments: owner, doctor, receptionist (api.php middleware).
  assert(hasPermission("doctor", "treatment:create") === true, "Doctor can create treatments");
  assert(hasPermission("doctor", "inventory:transact") === true, "Doctor can record inventory transactions");
  assert(hasPermission("doctor", "dashboard:financials") === false, "Doctor CANNOT view dashboard financials by default");
  assert(hasPermission("doctor", "expense:view") === false, "Doctor CANNOT view expenses by default");
  assert(hasPermission("doctor", "clinic:branding") === false, "Doctor CANNOT update clinic branding");

  // Receptionist Permissions
  assert(hasPermission("receptionist", "patient:create") === true, "Receptionist can register patients");
  assert(hasPermission("receptionist", "appointment:create") === true, "Receptionist can book appointments");
  assert(hasPermission("receptionist", "invoice:refund") === false, "Receptionist CANNOT refund invoices");
  assert(hasPermission("receptionist", "payment:deduct") === false, "Receptionist CANNOT deduct on a payment by default");
  assert(hasPermission("receptionist", "invoiceItem:void") === false, "Receptionist CANNOT void a completed invoice line by default");
  assert(hasPermission("receptionist", "cashMovement:withdraw") === false, "Receptionist CANNOT withdraw cash by default");
  assert(hasPermission("receptionist", "payment:create") === true, "Receptionist can record payments");
  assert(hasPermission("receptionist", "inventory:transact") === true, "Receptionist can record inventory transactions");
  assert(hasPermission("receptionist", "patient:delete") === false, "Receptionist CANNOT delete patients");
  assert(hasPermission("receptionist", "patient:viewMedicalHistory") === false, "Receptionist CANNOT view medical history (confidentiality)");
  assert(hasPermission("receptionist", "invoice:delete") === false, "Receptionist CANNOT delete invoices");
  assert(hasPermission("receptionist", "payment:edit") === false, "Receptionist CANNOT edit payments");
  assert(hasPermission("receptionist", "toothRecord:create") === false, "Receptionist CANNOT create tooth records");
  assert(hasPermission("receptionist", "dashboard:financials") === false, "Receptionist cannot view dashboard financials by default");
  assert(hasPermission("receptionist", "expense:view") === true, "Receptionist can view expenses");
  assert(hasPermission("receptionist", "expense:create") === false, "Receptionist CANNOT create expenses by default");
  assert(hasPermission("receptionist", "clinic:branding") === false, "Receptionist CANNOT update clinic branding");

  // Invalid / Unauthenticated
  assert(hasPermission(undefined, "patient:view") === false, "Unauthenticated user has no permissions");
  assert(hasPermission(null, "patient:view") === false, "Null role has no permissions");

  console.log("");

  // -------------------------------------------------------------
  // 2. API RESPONSE NORMALIZER VERIFICATION
  // -------------------------------------------------------------
  console.log("--- 2. API Response Normalizer ---");

  // Envelope data extraction
  const singleResponse = { status: "success", message: "Loaded", data: { id: "p-123", name: "Ali" } };
  const extracted = extractData<{ id: string; name: string }>(singleResponse);
  assert(extracted.id === "p-123" && extracted.name === "Ali", "Extracts single resource from success envelope");

  // Shape A: data.items + data.meta (Patients, Appointments, Tooth Records, Inventory)
  const shapeA = {
    status: "success",
    data: {
      items: [{ id: "1" }, { id: "2" }],
      meta: { current_page: 1, last_page: 3, per_page: 15, total: 45 },
    },
  };
  const normalizedA = normalizePaginatedResponse<{ id: string }>(shapeA);
  assert(normalizedA.items.length === 2 && normalizedA.meta?.total === 45, "Normalizes Shape A (items + meta)");

  // Shape B: data.data + data.meta (Services & Invoices from Laravel ResourceCollection)
  const shapeB = {
    status: "success",
    data: {
      data: [{ id: "inv-1" }, { id: "inv-2" }, { id: "inv-3" }],
      links: { first: "...", last: "..." },
      meta: { current_page: 1, last_page: 2, per_page: 50, total: 100 },
    },
  };
  const normalizedB = normalizePaginatedResponse<{ id: string }>(shapeB);
  assert(normalizedB.items.length === 3 && normalizedB.meta?.total === 100, "Normalizes Shape B (data.data -> items)");

  console.log("");

  // -------------------------------------------------------------
  // 3. SAFE FORMATTERS VERIFICATION
  // -------------------------------------------------------------
  console.log("--- 3. Safe Formatters (Currency, Date, Numbers) ---");

  // Currency Formatter — whole units only by product decision (see formatters.ts); tests assert rounding, not decimals.
  assert(formatCurrency(1500, "en", "SAR").includes("1,500"), "formatCurrency formats positive numbers in en");
  // Default fraction digits are 0 (whole currency display; see formatters.ts since 75bad98).
  const parsedDecimal = formatCurrency("250.75", "en", "SAR");
  assert(parsedDecimal !== "—" && parsedDecimal.includes("251"), "formatCurrency parses decimal strings safely");
  assert(formatCurrency(null, "en") === "—", "formatCurrency handles null gracefully without throwing");
  assert(formatCurrency(undefined, "en") === "—", "formatCurrency handles undefined gracefully");
  assert(formatCurrency("invalid_string", "en") === "—", "formatCurrency handles NaN gracefully");
  const zeroFormatted = formatCurrency(0, "en", "SAR");
  assert(zeroFormatted.includes("0") && !zeroFormatted.includes("—"), "formatCurrency handles zero value");

  // Date & Time Formatters
  const testDate = "2026-09-15T14:30:00Z";
  assert(formatDate(testDate, "en").length > 0, "formatDate parses ISO string in en");
  assert(formatDate(null) === "—", "formatDate handles null gracefully");
  assert(formatDate("invalid-date") === "—", "formatDate handles invalid date string");

  assert(formatDateTime(testDate, "en").length > 0, "formatDateTime formats date and time");
  assert(formatTime(testDate, "en").length > 0, "formatTime formats time");

  // Number Formatter
  assert(formatNumber(12500, "en") === "12,500", "formatNumber formats integer with commas");
  assert(formatNumber(null) === "0", "formatNumber handles null with default fallback");

  console.log("");

  // -------------------------------------------------------------
  // 4. IN-MEMORY CACHE & INVALIDATION VERIFICATION
  // -------------------------------------------------------------
  console.log("--- 4. In-Memory Picker Cache ---");

  let fetchCounter = 0;
  const fetchMock = async () => {
    fetchCounter++;
    return [{ id: "p-1", name: "Patient 1" }];
  };

  // First fetch should hit fetcher
  apiCache.invalidate(); // start fresh
  const first = await apiCache.getOrFetch("picker:test", fetchMock, 5000);
  assert(fetchCounter === 1 && first.length === 1, "Cache misses on initial query and executes fetcher");

  // Second fetch within TTL should hit cache
  const second = await apiCache.getOrFetch("picker:test", fetchMock, 5000);
  assert(fetchCounter === 1 && second.length === 1, "Cache hits on subsequent query without invoking fetcher");

  // Invalidate by prefix
  apiCache.invalidate("picker:test");
  const third = await apiCache.getOrFetch("picker:test", fetchMock, 5000);
  assert(fetchCounter === 2 && third.length === 1, "Invalidation forces fresh network fetch on next query");

  // Global cache wipe
  apiCache.invalidate();
  const fourth = await apiCache.getOrFetch("picker:test", fetchMock, 5000);
  assert(fetchCounter === 3, "Global invalidate() clears all stored entries");

  console.log("");

  // -------------------------------------------------------------
  // 5. DICTIONARY & LOCALIZATION PARITY VERIFICATION
  // -------------------------------------------------------------
  console.log("--- 5. Localization Dictionary Parity (en vs ar) ---");

  function verifyKeysMatch(enObj: Record<string, unknown>, arObj: Record<string, unknown>, prefix = ""): boolean {
    let allMatch = true;
    for (const key of Object.keys(enObj)) {
      const fullPath = prefix ? `${prefix}.${key}` : key;
      if (!(key in arObj)) {
        console.error(`    Missing key in Arabic dictionary: ${fullPath}`);
        allMatch = false;
      } else if (typeof enObj[key] === "object" && enObj[key] !== null) {
        const subMatch = verifyKeysMatch(
          enObj[key] as Record<string, unknown>,
          arObj[key] as Record<string, unknown>,
          fullPath
        );
        if (!subMatch) allMatch = false;
      }
    }
    return allMatch;
  }

  const dictionariesMatch = verifyKeysMatch(
    en as unknown as Record<string, unknown>,
    ar as unknown as Record<string, unknown>
  );
  assert(dictionariesMatch, "100% Translation key parity between English and Arabic dictionaries");

  // Check critical sections exist
  assert(typeof en.nav === "object" && typeof ar.nav === "object", "Navigation dictionaries exist");
  assert(typeof en.auth === "object" && typeof ar.auth === "object", "Auth dictionaries exist");
  assert(typeof en.dashboard === "object" && typeof ar.dashboard === "object", "Dashboard dictionaries exist");
  assert(typeof en.enums === "object" && typeof ar.enums === "object", "Enum dictionaries exist");

  console.log("");

  // -------------------------------------------------------------
  // SUMMARY
  // -------------------------------------------------------------
  console.log("=================================================");
  console.log(`QA VERIFICATION SUMMARY: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log("=================================================");

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runQACheck().catch((err) => {
  console.error("QA script failed with error:", err);
  process.exit(1);
});
