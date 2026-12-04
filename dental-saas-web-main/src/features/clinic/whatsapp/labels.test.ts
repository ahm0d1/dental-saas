import { describe, expect, it } from "vitest";
import { ar } from "@/lib/i18n/dictionaries/ar";
import { en } from "@/lib/i18n/dictionaries/en";
import {
  WHATSAPP_BLOCKERS,
  WHATSAPP_SKIP_REASONS,
  whatsappBlockedLabel,
  whatsappCancelToast,
  whatsappReasonLabel,
  whatsappStatusText,
} from "./labels";

function translator(dict: Record<string, unknown>) {
  return (path: string, fallback?: string): string => {
    let current: unknown = dict;
    for (const key of path.split(".")) {
      if (current && typeof current === "object" && key in (current as Record<string, unknown>)) {
        current = (current as Record<string, unknown>)[key];
      } else {
        return fallback ?? path;
      }
    }
    return typeof current === "string" ? current : (fallback ?? path);
  };
}

describe("WhatsApp message labels", () => {
  it("has an English and Arabic label for every reason the API sends", () => {
    for (const reason of WHATSAPP_SKIP_REASONS) {
      expect(en.clinicWhatsapp.skipReasons[reason]).toBeTruthy();
      expect(ar.clinicWhatsapp.skipReasons[reason]).toBeTruthy();
    }
  });

  it("has an English and Arabic label for every reason sending can be blocked", () => {
    for (const blocker of WHATSAPP_BLOCKERS) {
      expect(en.clinicWhatsapp.blockedBy[blocker]).toBeTruthy();
      expect(ar.clinicWhatsapp.blockedBy[blocker]).toBeTruthy();
    }
    expect(whatsappBlockedLabel(translator(en), null)).toBeNull();
    expect(whatsappBlockedLabel(translator(ar), "clinic_suspended")).toBe("هذه العيادة موقوفة");
  });

  it("shows a queued message with why it is waiting", () => {
    const t = translator(en);
    expect(whatsappStatusText(t, "queued", "waiting_session")).toBe(
      "Waiting to send (Waiting for the clinic WhatsApp to reconnect)"
    );
    expect(whatsappStatusText(t, "sent", null)).toBe("Sent");
  });

  it("reads an unknown reason as Other instead of the raw code", () => {
    expect(whatsappReasonLabel(translator(ar), "something_new")).toBe("سبب آخر");
    expect(whatsappReasonLabel(translator(ar), null)).toBeNull();
  });

  it("builds the cancellation toast", () => {
    const t = translator(ar);
    expect(whatsappCancelToast(t, "queued", null)).toBe("تم الإلغاء. واتساب: في انتظار الإرسال");
    expect(whatsappCancelToast(t, undefined, undefined)).toBe("تم الإلغاء.");
  });
});
