import { apiClient, QueryParams } from "@/lib/api";
import { AuditLog, PaginatedResult } from "@/types";

export interface GetAuditLogsParams extends QueryParams {
  action?: string;
  auditable_type?: string;
  from?: string;
  to?: string;
  user_id?: string;
}

export const auditLogsApi = {
  getAuditLogs(params?: GetAuditLogsParams): Promise<PaginatedResult<AuditLog>> {
    return apiClient.getPaginated<AuditLog>("/audit-logs", params);
  },
};
