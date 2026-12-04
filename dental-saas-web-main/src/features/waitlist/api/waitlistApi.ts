import { apiClient, QueryParams } from "@/lib/api";
import { PaginatedResult } from "@/types";
import {
  BookWaitlistEntryPayload,
  CreateWaitlistEntryPayload,
  UpdateWaitlistEntryPayload,
  WaitlistEntry,
  WaitlistMatchQuery,
} from "../types";

export const waitlistApi = {
  list(params?: QueryParams): Promise<PaginatedResult<WaitlistEntry>> {
    return apiClient.getPaginated<WaitlistEntry>("/waitlist", params);
  },

  create(data: CreateWaitlistEntryPayload): Promise<WaitlistEntry> {
    return apiClient.post<WaitlistEntry>("/waitlist", data);
  },

  update(id: string, data: UpdateWaitlistEntryPayload): Promise<WaitlistEntry> {
    return apiClient.patch<WaitlistEntry>(`/waitlist/${id}`, data);
  },

  remove(id: string): Promise<WaitlistEntry> {
    return apiClient.delete<WaitlistEntry>(`/waitlist/${id}`);
  },

  matches(query: WaitlistMatchQuery): Promise<WaitlistEntry[]> {
    return apiClient.get<WaitlistEntry[]>("/waitlist/matches", {
      doctor_id: query.doctor_id,
      date: query.date,
      time: query.time,
      duration_minutes: query.duration_minutes,
      exclude_patient_id: query.exclude_patient_id || undefined,
    });
  },

  book(id: string, data: BookWaitlistEntryPayload): Promise<unknown> {
    return apiClient.post(`/waitlist/${id}/book`, data);
  },
};
