import { apiClient } from "@/lib/api";
import { User } from "@/types";

export interface UpdateProfilePayload {
  name: string;
  email: string;
  phone?: string | null;
  password?: string | null;
  current_password?: string;
  locale?: "en" | "ar";
}

export const profileApi = {
  getProfile(): Promise<{ user: User }> {
    return apiClient.get<{ user: User }>("/auth/me");
  },

  updateProfile(data: UpdateProfilePayload): Promise<{ user: User }> {
    return apiClient.put<{ user: User }>("/auth/me", data);
  },

  uploadAvatar(file: File): Promise<{ user: User }> {
    const formData = new FormData();
    formData.append("avatar", file);
    return apiClient.post<{ user: User }>("/auth/me/avatar", formData);
  },

  removeAvatar(): Promise<{ user: User }> {
    return apiClient.delete<{ user: User }>("/auth/me/avatar");
  },
};
