import { apiClient, QueryParams } from "@/lib/api";
import { PaginatedResult, User } from "@/types";
import { StaffAssignableRole } from "../constants/workingDays";

export interface CreateStaffPayload {
  name: string;
  email: string;
  phone?: string | null;
  password: string;
  role: StaffAssignableRole;
  locale?: "en" | "ar";
  working_days?: string[];
}

export interface UpdateStaffPayload {
  name?: string;
  email?: string;
  phone?: string | null;
  password?: string | null;
  role?: StaffAssignableRole;
  locale?: "en" | "ar";
  working_days?: string[];
}

export const staffApi = {
  getStaff(params?: QueryParams): Promise<PaginatedResult<User>> {
    return apiClient.getPaginated<User>("/staff", params);
  },

  createStaff(data: CreateStaffPayload): Promise<User> {
    return apiClient.post<User>("/staff", data);
  },

  updateStaff(id: string, data: UpdateStaffPayload): Promise<User> {
    return apiClient.put<User>(`/staff/${id}`, data);
  },

  toggleActive(id: string): Promise<User> {
    return apiClient.patch<User>(`/staff/${id}/toggle-active`);
  },
};
