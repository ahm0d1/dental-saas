"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Above form panels (100001+) and flatpickr (100020), below ConfirmDialog (100100). */
export const ANCHORED_POPUP_Z_INDEX = 100060;

const POPUP_GAP = 6;
const FLIP_MIN = 160;
const MAX_POPUP_HEIGHT = 240;

export type AnchoredPlacement = {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: "top" | "bottom";
};

export type AnchoredAlign = "start" | "end";

/** Read-only so a button ref can be passed where an element ref is expected. */
type ReadableRef<T extends Node> = { readonly current: T | null };

type UseAnchoredPopupOptions = {
  open: boolean;
  triggerRef: ReadableRef<HTMLElement>;
  /** Clicks inside this node do not count as outside. Defaults to the trigger. */
  rootRef?: ReadableRef<HTMLElement>;
  popupRef: ReadableRef<HTMLElement>;
  /** Component close. Escape and Tab never reach the component's own key handler. */
  onClose: () => void;
  /** Overrides the SelectMenu width (at least the trigger, at least 180). */
  width?: number;
  /** `start` matches SelectMenu. `end` keeps action menus on the inline-end edge. */
  align?: AnchoredAlign;
  /**
   * Listbox menus close on Tab. Dialogs with their own buttons set this false
   * so Tab moves between those controls. Escape and outside press still close.
   */
  closeOnTab?: boolean;
  /**
   * Menus and dialogs set this so a press outside only closes them; without it the click
   * also lands on what is under the pointer (an appointment card, say). Form dropdowns
   * leave it off, so one click closes the list and reaches the next field.
   */
  swallowOutsideClick?: boolean;
};

/** Stops the click that ends the current press. Gives up after pointerup or pointercancel. */
function swallowNextClick() {
  const stop = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    done();
  };
  const later = () => window.setTimeout(done, 0);
  const done = () => {
    window.removeEventListener("click", stop, true);
    window.removeEventListener("pointerup", later, true);
    window.removeEventListener("pointercancel", done, true);
  };
  window.addEventListener("click", stop, true);
  window.addEventListener("pointerup", later, true);
  window.addEventListener("pointercancel", done, true);
}

function isDocumentRtl(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dir === "rtl";
}

function measure(
  trigger: HTMLElement,
  options: { width?: number; align: AnchoredAlign }
): AnchoredPlacement {
  const rect = trigger.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;
  const openUp = spaceBelow < FLIP_MIN && spaceAbove > spaceBelow;
  const available = Math.max(80, (openUp ? spaceAbove : spaceBelow) - POPUP_GAP - 8);
  const maxHeight = Math.min(MAX_POPUP_HEIGHT, available);
  const preferred = options.width ?? Math.max(rect.width, 180);
  const width = Math.min(preferred, window.innerWidth - 16);
  const startAligned = options.align === "start";
  const pinToRight = startAligned ? isDocumentRtl() : !isDocumentRtl();
  let left = pinToRight ? rect.right - width : rect.left;
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  if (openUp) {
    return {
      placement: "top",
      bottom: window.innerHeight - rect.top + POPUP_GAP,
      left,
      width,
      maxHeight,
    };
  }
  return {
    placement: "bottom",
    top: rect.bottom + POPUP_GAP,
    left,
    width,
    maxHeight,
  };
}

function isTriggerVisible(trigger: HTMLElement): boolean {
  const rect = trigger.getBoundingClientRect();
  // A zero box means the trigger has not been laid out (jsdom, or not yet
  // painted). It is not "scrolled away", so a scroll must not close the menu.
  if (rect.width === 0 && rect.height === 0) return true;
  if (rect.bottom <= 0 || rect.top >= window.innerHeight) return false;
  let parent = trigger.parentElement;
  while (parent && parent !== document.body) {
    const overflowY = window.getComputedStyle(parent).overflowY;
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "hidden") {
      const bounds = parent.getBoundingClientRect();
      if (rect.bottom <= bounds.top + 1 || rect.top >= bounds.bottom - 1) return false;
    }
    parent = parent.parentElement;
  }
  return true;
}

function samePlacement(a: AnchoredPlacement, b: AnchoredPlacement): boolean {
  return (
    a.top === b.top &&
    a.bottom === b.bottom &&
    a.left === b.left &&
    a.width === b.width &&
    a.maxHeight === b.maxHeight &&
    a.placement === b.placement
  );
}

export function anchoredPopupStyle(placement: AnchoredPlacement): React.CSSProperties {
  return {
    position: "fixed",
    zIndex: ANCHORED_POPUP_Z_INDEX,
    top: placement.top,
    bottom: placement.bottom,
    left: placement.left,
    width: placement.width,
    maxHeight: placement.maxHeight,
  };
}

export function useAnchoredPopup({
  open,
  triggerRef,
  rootRef,
  popupRef,
  onClose,
  width,
  align = "start",
  closeOnTab = true,
  swallowOutsideClick = false,
}: UseAnchoredPopupOptions): AnchoredPlacement | null {
  const [placement, setPlacement] = useState<AnchoredPlacement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const commit = (next: AnchoredPlacement) => {
    setPlacement((current) => (current && samePlacement(current, next) ? current : next));
  };

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setPlacement((current) => (current === null ? current : null));
      return;
    }
    commit(measure(triggerRef.current, { width, align }));
  }, [open, triggerRef, width, align]);

  const popupMounted = placement !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => onCloseRef.current();
    const remeasure = (closeIfHidden: boolean) => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      if (closeIfHidden && !isTriggerVisible(trigger)) {
        close();
        return;
      }
      commit(measure(trigger, { width, align }));
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const root = rootRef?.current ?? triggerRef.current;
      if (root?.contains(target) || popupRef.current?.contains(target)) return;
      close();
      if (swallowOutsideClick) swallowNextClick();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        triggerRef.current?.focus();
        return;
      }
      if (event.key === "Tab" && closeOnTab) {
        const target = event.target;
        if (target instanceof Node && popupRef.current?.contains(target)) {
          event.preventDefault();
          close();
          triggerRef.current?.focus();
          return;
        }
        close();
      }
    };
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && popupRef.current?.contains(target)) return;
      remeasure(true);
    };
    const onResize = () => remeasure(false);

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined" && popupRef.current) {
      observer = new ResizeObserver(() => remeasure(false));
      observer.observe(popupRef.current);
    }

    return () => {
      observer?.disconnect();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, popupMounted, triggerRef, rootRef, popupRef, width, align, closeOnTab, swallowOutsideClick]);

  return open ? placement : null;
}
