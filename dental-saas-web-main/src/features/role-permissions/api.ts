import { apiClient } from "@/lib/api/httpClient";

export interface RolePermissionRole {
  name: string;
  label: string;
  permissions: Record<string, boolean>;
}

export interface RolePermissionCatalogEntry {
  key: string;
  label: string;
}

export interface RolePermissionEditor {
  roles: RolePermissionRole[];
  catalog: RolePermissionCatalogEntry[];
}

export const rolePermissionApi = {
  get() {
    return apiClient.get<RolePermissionEditor>("/role-permissions");
  },

  update(role: string, permissions: Record<string, boolean>) {
    return apiClient.put<RolePermissionEditor>(`/role-permissions/${role}`, { permissions });
  },
};
