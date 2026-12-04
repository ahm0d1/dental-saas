import { ApiError } from "@/lib/api";
import { xrayAttachmentsApi } from "../api/xrayAttachmentsApi";
import {
  PendingXrayFile,
  XrayUploadProgressItem,
} from "../components/PatientXrayScansSection";

export async function uploadPendingXrayFiles(
  patientId: string,
  files: PendingXrayFile[],
  onProgressUpdate: (items: XrayUploadProgressItem[]) => void,
): Promise<number> {
  const progress: XrayUploadProgressItem[] = files.map((item) => ({
    id: item.id,
    fileName: item.file.name,
    status: "pending",
  }));
  onProgressUpdate([...progress]);

  let failedCount = 0;

  for (let index = 0; index < files.length; index++) {
    progress[index] = { ...progress[index], status: "uploading" };
    onProgressUpdate([...progress]);

    try {
      await xrayAttachmentsApi.upload(patientId, files[index].file);
      progress[index] = { ...progress[index], status: "done" };
    } catch (err) {
      failedCount += 1;
      const message = err instanceof ApiError ? err.message : "Upload failed";
      progress[index] = { ...progress[index], status: "failed", error: message };
    }

    onProgressUpdate([...progress]);
  }

  return failedCount;
}

export function revokePendingXrayPreviews(files: PendingXrayFile[]): void {
  files.forEach((item) => {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  });
}
