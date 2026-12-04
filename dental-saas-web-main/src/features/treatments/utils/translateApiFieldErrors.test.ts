import { describe, expect, it } from "vitest";
import { ar } from "@/lib/i18n/dictionaries/ar";
import { en } from "@/lib/i18n/dictionaries/en";
import { translateApiFieldErrors } from "./translateApiFieldErrors";

describe("translateApiFieldErrors", () => {
  it("maps the one-active-line codes and leaves unknown strings unchanged", () => {
    const t = (path: string, fallback?: string) => {
      const table: Record<string, string> = {
        "treatments.errors.invoiceHasActiveItems": en.treatments.errors.invoiceHasActiveItems,
        "treatments.errors.treatmentAlreadyInvoiced": en.treatments.errors.treatmentAlreadyInvoiced,
      };

      return table[path] ?? fallback ?? path;
    };

    expect(en.treatments.errors.invoiceHasActiveItems).toBe(
      "This invoice still has active treatments. Remove or void them first, then delete the invoice.",
    );
    expect(ar.treatments.errors.invoiceHasActiveItems).toBe(
      "ما زالت هذه الفاتورة تحتوي على علاجات نشطة. قم بإزالتها أو إلغائها أولاً، ثم احذف الفاتورة.",
    );
    expect(en.treatments.errors.treatmentAlreadyInvoiced).toBe(
      "This treatment is already billed on another invoice. Void the old line first, then add it again.",
    );
    expect(ar.treatments.errors.treatmentAlreadyInvoiced).toBe(
      "هذا العلاج مفوتر بالفعل على فاتورة أخرى. قم بإلغاء البند القديم أولاً، ثم أضفه مرة أخرى.",
    );

    expect(
      translateApiFieldErrors(
        {
          invoice: ["invoice_has_active_items"],
          patient_treatment_id: ["treatment_already_invoiced", "not a code"],
        },
        t,
      ),
    ).toEqual({
      invoice: [en.treatments.errors.invoiceHasActiveItems],
      patient_treatment_id: [en.treatments.errors.treatmentAlreadyInvoiced, "not a code"],
    });
  });

  it("maps tooth_not_removable", () => {
    expect(en.treatments.errors.toothNotRemovable).toBe(
      "This tooth is already in progress or completed, so it can't be removed from the treatment.",
    );
    expect(ar.treatments.errors.toothNotRemovable).toBe(
      "هذا الضرس قيد التنفيذ أو مكتمل، لذلك لا يمكن إزالته من العلاج.",
    );

    const t = (path: string, fallback?: string) =>
      path === "treatments.errors.toothNotRemovable"
        ? en.treatments.errors.toothNotRemovable
        : (fallback ?? path);

    expect(translateApiFieldErrors({ tooth_numbers: ["tooth_not_removable"] }, t)).toEqual({
      tooth_numbers: [en.treatments.errors.toothNotRemovable],
    });
  });

  it("maps treatment_total_below_settled", () => {
    expect(en.treatments.errors.treatmentTotalBelowSettled).toBe(
      "Deleting this treatment would drop the invoice total below what the patient has already paid. Issue a refund first.",
    );
    expect(ar.treatments.errors.treatmentTotalBelowSettled).toBe(
      "حذف هذا العلاج سيجعل إجمالي الفاتورة أقل من المبلغ المدفوع. قم بإنشاء مرتجع أولاً.",
    );

    const t = (path: string, fallback?: string) =>
      path === "treatments.errors.treatmentTotalBelowSettled"
        ? en.treatments.errors.treatmentTotalBelowSettled
        : (fallback ?? path);

    expect(
      translateApiFieldErrors({ treatment: ["treatment_total_below_settled"] }, t),
    ).toEqual({
      treatment: [en.treatments.errors.treatmentTotalBelowSettled],
    });
  });

  it("maps treatment_not_planned", () => {
    expect(en.treatments.errors.treatmentNotPlanned).toBe(
      "Only treatments that have not started can be deleted. Treatments in progress, skipped or completed cannot be removed.",
    );
    expect(ar.treatments.errors.treatmentNotPlanned).toBe(
      "يمكن حذف العلاجات التي لم تبدأ فقط. لا يمكن حذف العلاجات قيد التنفيذ أو المتخطاة أو المكتملة.",
    );

    const t = (path: string, fallback?: string) =>
      path === "treatments.errors.treatmentNotPlanned"
        ? en.treatments.errors.treatmentNotPlanned
        : (fallback ?? path);

    expect(translateApiFieldErrors({ treatment: ["treatment_not_planned"] }, t)).toEqual({
      treatment: [en.treatments.errors.treatmentNotPlanned],
    });
  });
});
