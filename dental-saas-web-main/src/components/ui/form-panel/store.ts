export type PanelPhase = "open" | "closing";

export type PanelRecord = {
  id: string;
  order: number;
  preferredWidth: number;
  busy: boolean;
  phase: PanelPhase;
  fullscreen: boolean;
};

type Snapshot = {
  panels: PanelRecord[];
  viewport: number;
};

const SERVER_SNAPSHOT: Snapshot = { panels: [], viewport: 1280 };

let sequence = 0;
let viewport = 1280;
let snapshot: Snapshot = SERVER_SNAPSHOT;
const records = new Map<string, PanelRecord>();
const closers = new Map<string, () => void>();
const listeners = new Set<() => void>();
let resizeBound = false;

function publish() {
  const panels = [...records.values()].sort((a, b) => a.order - b.order);
  snapshot = { panels, viewport };
  if (typeof document !== "undefined") {
    document.body.style.overflow = panels.length > 0 ? "hidden" : "";
  }
  for (const listener of listeners) listener();
}

function bindResize() {
  if (resizeBound || typeof window === "undefined") return;
  resizeBound = true;
  const onResize = () => {
    const next = window.innerWidth || viewport;
    if (next === viewport) return;
    viewport = next;
    publish();
  };
  window.addEventListener("resize", onResize);
}

export function subscribeFormPanels(listener: () => void) {
  listeners.add(listener);
  bindResize();
  return () => {
    listeners.delete(listener);
  };
}

export function getFormPanelSnapshot(): Snapshot {
  return snapshot;
}

export function getFormPanelServerSnapshot(): Snapshot {
  return SERVER_SNAPSHOT;
}

export function registerFormPanel(id: string, preferredWidth: number) {
  if (typeof window !== "undefined") {
    viewport = window.innerWidth || viewport;
  }
  if (records.has(id)) return;
  sequence += 1;
  records.set(id, {
    id,
    order: sequence,
    preferredWidth,
    busy: false,
    phase: "open",
    fullscreen: false,
  });
  publish();
}

export function updateFormPanel(
  id: string,
  patch: Partial<Pick<PanelRecord, "preferredWidth" | "busy" | "phase" | "fullscreen">> & {
    onClose?: () => void;
  }
) {
  const current = records.get(id);
  if (!current) return;
  if (patch.onClose) closers.set(id, patch.onClose);
  const next: PanelRecord = {
    ...current,
    preferredWidth: patch.preferredWidth ?? current.preferredWidth,
    busy: patch.busy ?? current.busy,
    phase: patch.phase ?? current.phase,
    fullscreen: patch.fullscreen ?? current.fullscreen,
  };
  if (
    next.preferredWidth === current.preferredWidth &&
    next.busy === current.busy &&
    next.phase === current.phase &&
    next.fullscreen === current.fullscreen
  ) {
    return;
  }
  records.set(id, next);
  publish();
}

export function unregisterFormPanel(id: string) {
  closers.delete(id);
  if (!records.delete(id)) return;
  publish();
}

export function closeTopFormPanel() {
  const open = snapshot.panels.filter((panel) => panel.phase === "open" && !panel.busy);
  const top = open[open.length - 1];
  if (!top) return;
  closers.get(top.id)?.();
}

export function resetFormPanelsForTests() {
  records.clear();
  closers.clear();
  sequence = 0;
  viewport = typeof window !== "undefined" ? window.innerWidth || 1280 : 1280;
  snapshot = { panels: [], viewport };
  if (typeof document !== "undefined") {
    document.body.style.overflow = "";
  }
}
