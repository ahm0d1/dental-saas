"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useRole, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import {
  InboxConversation,
  InboxMessage,
  InboxMeta,
  whatsappInboxApi,
} from "@/features/clinic/whatsapp/inbox";

const primaryBtn =
  "inline-flex h-9 items-center justify-center rounded-lg bg-brand-500 px-3 text-sm font-medium text-white transition-colors hover:bg-brand-600 disabled:opacity-50";
const quietBtn =
  "inline-flex h-9 items-center justify-center rounded-lg border border-gray-200 bg-white px-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800";
const chip = (active: boolean) =>
  `inline-flex h-8 items-center rounded-full px-3 text-xs font-medium transition-colors ${
    active
      ? "bg-brand-500 text-white"
      : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
  }`;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "؟";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export default function WhatsappInboxPage() {
  const { t, formatDateTime } = useLocale();
  const { toast } = useToast();
  const { isOwner } = useRole();

  const [meta, setMeta] = useState<InboxMeta | null>(null);
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [active, setActive] = useState<InboxConversation | null>(null);
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [labelFilter, setLabelFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [archived, setArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const alive = useRef(true);
  const threadEnd = useRef<HTMLDivElement | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  const fail = useCallback(
    (err: unknown, fallbackKey: string, fallback: string) =>
      toast.error(err instanceof ApiError ? err.message : t(fallbackKey, fallback)),
    [t, toast],
  );

  const loadList = useCallback(async () => {
    const data = await whatsappInboxApi.list({
      search: search.trim() || undefined,
      label: labelFilter || undefined,
      tag: tagFilter || undefined,
      unread: unreadOnly || undefined,
      archived,
    });
    if (!alive.current) return;
    setConversations(data.conversations);
    setUnreadTotal(data.unread_total);
  }, [search, labelFilter, tagFilter, unreadOnly, archived]);

  const loadThread = useCallback(async (id: string) => {
    const data = await whatsappInboxApi.thread(id);
    if (!alive.current || activeIdRef.current !== id) return;
    setActive(data.conversation);
    setMessages(data.messages);
  }, []);

  const open = useCallback(
    async (conversation: InboxConversation) => {
      setActiveId(conversation.id);
      setActive(conversation);
      setMessages([]);
      setOpening(true);
      try {
        await loadThread(conversation.id);
        if (conversation.unread_count > 0) {
          await whatsappInboxApi.markRead(conversation.id);
          setConversations((current) =>
            current.map((item) => (item.id === conversation.id ? { ...item, unread_count: 0 } : item)),
          );
          setUnreadTotal((total) => Math.max(0, total - 1));
        }
      } catch (err) {
        fail(err, "whatsappInbox.threadError", "Could not open this chat.");
      } finally {
        setOpening(false);
      }
    },
    [fail, loadThread],
  );

  useEffect(() => {
    alive.current = true;
    void (async () => {
      try {
        const [info] = await Promise.all([whatsappInboxApi.meta(), loadList()]);
        if (alive.current) setMeta(info);
      } catch (err) {
        fail(err, "whatsappInbox.loadError", "Could not load the inbox.");
      } finally {
        if (alive.current) setLoading(false);
      }
    })();
    return () => {
      alive.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner]);

  // Filters and search re-query the list.
  useEffect(() => {
    if (loading) return;
    const timer = window.setTimeout(() => {
      void loadList().catch(() => undefined);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, labelFilter, tagFilter, unreadOnly, archived, loadList, loading]);

  // Light polling: the inbox is not realtime, ten seconds is enough for staff.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void loadList().catch(() => undefined);
      const current = activeIdRef.current;
      if (current) void loadThread(current).catch(() => undefined);
    }, 10000);
    return () => window.clearInterval(id);
  }, [loadList, loadThread]);

  useEffect(() => {
    threadEnd.current?.scrollIntoView({ block: "end" });
  }, [messages.length, activeId]);

  const send = async () => {
    const body = draft.trim();
    if (!body || !activeId || sending) return;
    setSending(true);
    try {
      const result = await whatsappInboxApi.send(activeId, body);
      setMessages((current) => [...current, result.message]);
      setDraft("");
      void loadList().catch(() => undefined);
      void loadThread(activeId).catch(() => undefined);
    } catch (err) {
      fail(err, "whatsappInbox.sendError", "Could not send the message.");
    } finally {
      setSending(false);
    }
  };

  const patchConversation = async (payload: { label?: string; is_pinned?: boolean; is_archived?: boolean; tags?: string[] }) => {
    if (!active) return;
    setBusyAction(true);
    try {
      const updated = await whatsappInboxApi.update(active.id, payload);
      setActive(updated);
      void loadList().catch(() => undefined);
    } catch (err) {
      fail(err, "whatsappInbox.updateError", "Could not update this chat.");
    } finally {
      setBusyAction(false);
    }
  };

  const toggleTag = (tagId: string) => {
    if (!active) return;
    const has = active.tags.some((tag) => tag.id === tagId);
    const tags = has ? active.tags.filter((tag) => tag.id !== tagId).map((tag) => tag.id) : [...active.tags.map((tag) => tag.id), tagId];
    void patchConversation({ tags });
  };

  const subscribe = async () => {
    setBusyAction(true);
    try {
      setMeta(await whatsappInboxApi.subscribe());
      toast.success(t("whatsappInbox.subscribed", "Incoming messages are now on."));
    } catch (err) {
      fail(err, "whatsappInbox.subscribeError", "Could not enable incoming messages.");
    } finally {
      setBusyAction(false);
    }
  };

  const labelLabel = useMemo(
    () => (label: string) => t(`whatsappInbox.labels.${label}`, label),
    [t],
  );

  if (!isOwner) {
    return (
      <div className="p-6 text-sm text-gray-600 dark:text-gray-300">
        {t("whatsappInbox.forbidden", "Only the clinic owner can open the WhatsApp inbox.")}
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-4rem)] flex-col p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white">
            {t("whatsappInbox.title", "WhatsApp inbox")}
            {unreadTotal > 0 ? (
              <span className="ms-2 inline-flex min-w-6 items-center justify-center rounded-full bg-error-500 px-2 py-0.5 text-xs font-semibold text-white">
                {unreadTotal}
              </span>
            ) : null}
          </h1>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {meta?.account
              ? `${t("whatsappInbox.connected", "Connected")} · ${meta.account.phone_masked ?? "—"}`
              : t("whatsappInbox.notConnected", "No WhatsApp number is connected for this clinic yet.")}
          </p>
        </div>
        {meta && meta.receives_incoming === false ? (
          <button type="button" disabled={busyAction} onClick={() => void subscribe()} className={primaryBtn}>
            {t("whatsappInbox.enableIncoming", "Enable incoming messages")}
          </button>
        ) : null}
      </div>

      {meta && !meta.configured ? (
        <p className="mb-3 rounded-xl border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400">
          {t("whatsappInbox.notConfigured", "WhatsApp is not configured on the server yet.")}
        </p>
      ) : null}

      {loading ? <p className="text-sm text-gray-500">{t("common.loading", "Loading...")}</p> : null}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[340px_1fr]">
        {/* Conversations */}
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <div className="space-y-2 border-b border-gray-100 p-3 dark:border-gray-800">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("whatsappInbox.search", "Search name or phone")}
              className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" className={chip(!unreadOnly && !archived)} onClick={() => { setUnreadOnly(false); setArchived(false); }}>
                {t("whatsappInbox.filters.all", "All")}
              </button>
              <button type="button" className={chip(unreadOnly)} onClick={() => setUnreadOnly(true)}>
                {t("whatsappInbox.filters.unread", "Unread")}
              </button>
              <button type="button" className={chip(archived)} onClick={() => { setArchived(true); setUnreadOnly(false); }}>
                {t("whatsappInbox.filters.archived", "Archived")}
              </button>
            </div>
            <div className="flex gap-1.5">
              <select
                value={labelFilter}
                onChange={(event) => setLabelFilter(event.target.value)}
                className="h-8 flex-1 rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200"
              >
                <option value="">{t("whatsappInbox.filters.allLabels", "All labels")}</option>
                {(meta?.labels ?? []).map((label) => (
                  <option key={label} value={label}>
                    {labelLabel(label)}
                  </option>
                ))}
              </select>
              <select
                value={tagFilter}
                onChange={(event) => setTagFilter(event.target.value)}
                className="h-8 flex-1 rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200"
              >
                <option value="">{t("whatsappInbox.filters.allTags", "All tags")}</option>
                {(meta?.tags ?? []).map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {conversations.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-gray-500">
                {t("whatsappInbox.empty", "No conversations yet. They appear here when a patient writes to the clinic number.")}
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {conversations.map((conversation) => {
                  const selected = conversation.id === activeId;
                  return (
                    <li key={conversation.id}>
                      <button
                        type="button"
                        onClick={() => void open(conversation)}
                        className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-start transition-colors ${
                          selected ? "bg-brand-50 dark:bg-brand-500/10" : "hover:bg-gray-50 dark:hover:bg-gray-800/60"
                        }`}
                      >
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-200">
                          {initials(conversation.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium text-gray-900 dark:text-white">{conversation.name}</span>
                            <span className="shrink-0 text-[11px] text-gray-400">
                              {conversation.last_message_at ? formatDateTime(conversation.last_message_at) : ""}
                            </span>
                          </span>
                          <span className="mt-0.5 flex items-center justify-between gap-2">
                            <span className="truncate text-xs text-gray-500 dark:text-gray-400">
                              {conversation.last_message_from_me ? `${t("whatsappInbox.you", "You")}: ` : ""}
                              {conversation.last_message_preview ?? ""}
                            </span>
                            {conversation.unread_count > 0 ? (
                              <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-success-500 px-1.5 text-[10px] font-semibold text-white">
                                {conversation.unread_count}
                              </span>
                            ) : null}
                          </span>
                          {conversation.tags.length > 0 ? (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {conversation.tags.map((tag) => (
                                <span key={tag.id} className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                  {tag.name}
                                </span>
                              ))}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Thread */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
          {!active ? (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-gray-500">
              {t("whatsappInbox.pickChat", "Pick a chat to read and reply.")}
            </div>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 dark:border-gray-800">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{active.name}</p>
                  <p className="text-[11px] text-gray-500" dir="ltr">
                    {active.phone_masked ?? ""}
                    {active.patient ? ` · ${t("whatsappInbox.patient", "Patient")}: ${active.patient.full_name}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={active.label}
                    disabled={busyAction}
                    onChange={(event) => void patchConversation({ label: event.target.value })}
                    className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200"
                  >
                    {(meta?.labels ?? []).map((label) => (
                      <option key={label} value={label}>
                        {labelLabel(label)}
                      </option>
                    ))}
                  </select>
                  <button type="button" disabled={busyAction} className={quietBtn} onClick={() => void patchConversation({ is_pinned: !active.is_pinned })}>
                    {active.is_pinned ? t("whatsappInbox.unpin", "Unpin") : t("whatsappInbox.pin", "Pin")}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    className={quietBtn}
                    onClick={() => {
                      void patchConversation({ is_archived: !active.is_archived });
                      setActiveId(null);
                      setActive(null);
                      setMessages([]);
                    }}
                  >
                    {active.is_archived ? t("whatsappInbox.unarchive", "Unarchive") : t("whatsappInbox.archive", "Archive")}
                  </button>
                </div>
              </header>

              {(meta?.tags ?? []).length > 0 ? (
                <div className="flex flex-wrap gap-1.5 border-b border-gray-100 px-3 py-1.5 dark:border-gray-800">
                  {(meta?.tags ?? []).map((tag) => {
                    const on = active.tags.some((item) => item.id === tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        disabled={busyAction}
                        onClick={() => toggleTag(tag.id)}
                        className={chip(on)}
                      >
                        {tag.name}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-gray-50 px-3 py-3 dark:bg-gray-950/40">
                {opening ? <p className="text-center text-xs text-gray-500">{t("common.loading", "Loading...")}</p> : null}
                {messages.length === 0 && !opening ? (
                  <p className="py-8 text-center text-xs text-gray-500">{t("whatsappInbox.noMessages", "No messages in this chat yet.")}</p>
                ) : null}
                {messages.map((message) => {
                  const mine = message.direction === "out";
                  return (
                    <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[80%] rounded-xl px-3 py-2 text-sm shadow-sm ${
                          mine
                            ? "bg-brand-500 text-white"
                            : "bg-white text-gray-800 dark:bg-gray-800 dark:text-gray-100"
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{message.body}</p>
                        <p className={`mt-1 text-[10px] ${mine ? "text-white/70" : "text-gray-400"}`} dir="ltr">
                          {formatDateTime(message.sent_at ?? message.received_at ?? message.created_at)}
                          {mine ? ` · ${t(`whatsappInbox.statuses.${message.status}`, message.status)}` : ""}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={threadEnd} />
              </div>

              <div className="border-t border-gray-100 p-2.5 dark:border-gray-800">
                {(meta?.quick_replies ?? []).length > 0 ? (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {(meta?.quick_replies ?? []).map((reply) => (
                      <button
                        key={reply.id}
                        type="button"
                        onClick={() => setDraft(reply.body)}
                        title={reply.body}
                        className="rounded-full border border-gray-200 px-2.5 py-1 text-[11px] text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                      >
                        {reply.title}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="flex items-end gap-2">
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    rows={2}
                    placeholder={t("whatsappInbox.composerPlaceholder", "Write a reply...")}
                    className="min-h-10 flex-1 resize-none rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                  />
                  <button type="button" disabled={sending || draft.trim() === ""} onClick={() => void send()} className={primaryBtn}>
                    {sending ? t("whatsappInbox.sending", "Sending...") : t("whatsappInbox.send", "Send")}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
