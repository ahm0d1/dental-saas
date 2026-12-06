import { apiClient } from "@/lib/api";

export interface InboxTag {
  id: string;
  name: string;
  color: string;
}

export interface InboxConversation {
  id: string;
  chat_id: string;
  phone_masked: string | null;
  name: string;
  patient: { id: string; full_name: string } | null;
  label: string;
  tags: InboxTag[];
  last_message_preview: string | null;
  last_message_at: string | null;
  last_message_from_me: boolean;
  unread_count: number;
  is_pinned: boolean;
  is_archived: boolean;
}

export interface InboxMessage {
  id: string;
  direction: "in" | "out";
  body: string;
  kind: string;
  status: string;
  sent_at: string | null;
  received_at: string | null;
  created_at: string | null;
}

export interface InboxQuickReply {
  id: string;
  title: string;
  body: string;
}

export interface InboxMeta {
  configured: boolean;
  account: { status: string; phone_masked: string | null; session_name: string } | null;
  /** false = the WAHA session is not sending us incoming messages yet. */
  receives_incoming: boolean | null;
  labels: string[];
  tags: InboxTag[];
  quick_replies: InboxQuickReply[];
}

export interface InboxList {
  conversations: InboxConversation[];
  labels: string[];
  unread_total: number;
}

export interface InboxListParams {
  /** Query string values (apiClient takes a plain record). */
  [key: string]: string | number | boolean | undefined;
  search?: string;
  label?: string;
  tag?: string;
  unread?: boolean;
  archived?: boolean;
  per_page?: number;
}

export const whatsappInboxApi = {
  list(params: InboxListParams = {}): Promise<InboxList> {
    return apiClient.get<InboxList>("/clinic/whatsapp/inbox", params);
  },
  meta(): Promise<InboxMeta> {
    return apiClient.get<InboxMeta>("/clinic/whatsapp/inbox/meta");
  },
  thread(conversationId: string, before?: string): Promise<{ conversation: InboxConversation; messages: InboxMessage[]; has_more: boolean }> {
    return apiClient.get(`/clinic/whatsapp/inbox/${conversationId}/messages`, before ? { before } : undefined);
  },
  send(conversationId: string, body: string): Promise<{ message: InboxMessage }> {
    return apiClient.post(`/clinic/whatsapp/inbox/${conversationId}/messages`, { body });
  },
  markRead(conversationId: string): Promise<{ unread_count: number }> {
    return apiClient.post(`/clinic/whatsapp/inbox/${conversationId}/read`);
  },
  update(
    conversationId: string,
    payload: { label?: string; is_pinned?: boolean; is_archived?: boolean; tags?: string[] },
  ): Promise<InboxConversation> {
    return apiClient.patch(`/clinic/whatsapp/inbox/${conversationId}`, payload);
  },
  /** Adds the WAHA `message` event to this clinic's session (brief restart, no QR). */
  subscribe(): Promise<InboxMeta> {
    return apiClient.post("/clinic/whatsapp/inbox/subscribe");
  },
  createTag(name: string, color = "gray"): Promise<InboxTag> {
    return apiClient.post("/clinic/whatsapp/inbox/tags", { name, color });
  },
  deleteTag(id: string): Promise<{ deleted: boolean }> {
    return apiClient.delete(`/clinic/whatsapp/inbox/tags/${id}`);
  },
  createQuickReply(title: string, body: string): Promise<InboxQuickReply> {
    return apiClient.post("/clinic/whatsapp/inbox/quick-replies", { title, body });
  },
  deleteQuickReply(id: string): Promise<{ deleted: boolean }> {
    return apiClient.delete(`/clinic/whatsapp/inbox/quick-replies/${id}`);
  },
};
