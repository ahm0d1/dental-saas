import { apiClient, QueryParams } from "@/lib/api";
import {
  InventoryItem,
  InventoryListStatus,
  InventoryTransaction,
  InventoryTransactionType,
  PaginatedResult,
} from "@/types";

export interface CreateInventoryItemPayload {
  name: string;
  unit: string;
  cost_price: number;
  expiry_date?: string | null;
  supplier?: string | null;
  minimum_threshold?: number | null;
}

export interface UpdateInventoryItemPayload {
  name?: string;
  unit?: string;
  cost_price?: number;
  expiry_date?: string | null;
  supplier?: string | null;
  minimum_threshold?: number | null;
}

export type InventoryExpiryFilter = "expiring" | "expired" | "alert";

export interface InventoryListParams extends QueryParams {
  status?: InventoryListStatus;
  low_stock?: boolean | 0 | 1;
  expiry?: InventoryExpiryFilter;
}

export interface CreateTransactionPayload {
  inventory_item_id?: string;
  type: InventoryTransactionType;
  quantity: number;
  reason?: string | null;
}

export const inventoryApi = {
  getInventoryItems(params?: InventoryListParams): Promise<PaginatedResult<InventoryItem>> {
    return apiClient.getPaginated<InventoryItem>("/inventory-items", params);
  },

  getInventoryItem(id: string): Promise<InventoryItem> {
    return apiClient.get<InventoryItem>(`/inventory-items/${id}`);
  },

  createInventoryItem(data: CreateInventoryItemPayload): Promise<InventoryItem> {
    return apiClient.post<InventoryItem>("/inventory-items", data);
  },

  updateInventoryItem(id: string, data: UpdateInventoryItemPayload): Promise<InventoryItem> {
    return apiClient.put<InventoryItem>(`/inventory-items/${id}`, data);
  },

  deactivateInventoryItem(id: string): Promise<void> {
    return apiClient.delete(`/inventory-items/${id}`);
  },

  restoreInventoryItem(id: string): Promise<InventoryItem> {
    return apiClient.patch<InventoryItem>(`/inventory-items/${id}/restore`);
  },

  getTransactions(itemId: string, params?: QueryParams): Promise<PaginatedResult<InventoryTransaction>> {
    return apiClient.getPaginated<InventoryTransaction>(`/inventory-items/${itemId}/transactions`, params);
  },

  createTransaction(itemId: string, data: CreateTransactionPayload): Promise<InventoryTransaction> {
    return apiClient.post<InventoryTransaction>(`/inventory-items/${itemId}/transactions`, {
      ...data,
      inventory_item_id: itemId,
    });
  },
};
