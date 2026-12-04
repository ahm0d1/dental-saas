import { toPng } from "html-to-image";
import { prescriptionsApi } from "../api/prescriptionsApi";
import { Prescription } from "@/types";

const LETTERHEAD_SELECTOR = "img[data-prescription-letterhead]";

export class PrescriptionCaptureError extends Error {
  constructor(message = "Could not capture the prescription sheet.") {
    super(message);
    this.name = "PrescriptionCaptureError";
  }
}

async function whenFontsReady(): Promise<void> {
  const ready = document.fonts?.ready;
  if (!ready) return;
  await ready;
}

function waitForLetterhead(image: HTMLImageElement): Promise<void> {
  if (image.complete) {
    if (image.naturalWidth > 0) return Promise.resolve();
    return Promise.reject(new PrescriptionCaptureError("The letterhead image failed to load."));
  }

  return new Promise((resolve, reject) => {
    const finish = (failed: boolean) => {
      image.removeEventListener("load", onLoad);
      image.removeEventListener("error", onError);
      if (failed || image.naturalWidth === 0) {
        reject(new PrescriptionCaptureError("The letterhead image failed to load."));
        return;
      }
      resolve();
    };
    const onLoad = () => finish(false);
    const onError = () => finish(true);
    image.addEventListener("load", onLoad);
    image.addEventListener("error", onError);
  });
}

function pngDataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  const header = comma >= 0 ? dataUrl.slice(0, comma) : "";
  if (!header.includes("base64")) {
    throw new PrescriptionCaptureError("The captured image was not a PNG.");
  }
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: "image/png" });
}

export async function captureSheetToBlob(element: HTMLElement): Promise<Blob> {
  try {
    await whenFontsReady();
    const letterhead = element.querySelector<HTMLImageElement>(LETTERHEAD_SELECTOR);
    if (letterhead) await waitForLetterhead(letterhead);
    const dataUrl = await toPng(element, { pixelRatio: 2 });
    return pngDataUrlToBlob(dataUrl);
  } catch (error) {
    if (error instanceof PrescriptionCaptureError) throw error;
    throw new PrescriptionCaptureError(
      error instanceof Error ? error.message : "Could not capture the prescription sheet."
    );
  }
}

export async function captureAndUploadSheet(element: HTMLElement, prescriptionId: string): Promise<Prescription> {
  const blob = await captureSheetToBlob(element);
  return prescriptionsApi.uploadImage(prescriptionId, blob);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
