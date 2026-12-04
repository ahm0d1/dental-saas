export type PanelLayoutMode = "side" | "stack";

export type PanelLayoutInput = {
  id: string;
  preferredWidth: number;
  fullscreen?: boolean;
};

export type PanelPlacement = {
  id: string;
  width: number;
  /** Distance from the inline-end edge (right in LTR, left in RTL). */
  insetInlineEnd: number;
  mode: PanelLayoutMode;
};

const SIDE_BY_SIDE_MIN_VIEWPORT = 1024;
/** Same gap from the screen edge, between panels, and from the top and bottom. */
export const FORM_PANEL_EDGE = 16;
const PANEL_GAP = FORM_PANEL_EDGE;
const MIN_PANEL_WIDTH = 320;

function clampWidth(preferred: number, viewport: number): number {
  const safePreferred = Number.isFinite(preferred) && preferred > 0 ? preferred : 520;
  return Math.max(280, Math.min(safePreferred, Math.max(viewport, 280)));
}

/**
 * Place open panels along the inline-end edge.
 * Index 0 is the first panel, inset by the same margin used at the top and bottom.
 * Later panels sit toward the center, which is to the left in LTR and to the right in RTL.
 * Narrow viewports keep every panel mounted but stacked full-screen.
 */
export function layoutPanels(panels: PanelLayoutInput[], viewport: number): PanelPlacement[] {
  if (panels.length === 0) return [];

  const width = Number.isFinite(viewport) && viewport > 0 ? viewport : 1280;
  const stack =
    width < SIDE_BY_SIDE_MIN_VIEWPORT || panels.some((panel) => panel.fullscreen);

  if (stack) {
    return panels.map((panel) => ({
      id: panel.id,
      width,
      insetInlineEnd: 0,
      mode: "stack",
    }));
  }

  const available = Math.max(width - FORM_PANEL_EDGE * 2, MIN_PANEL_WIDTH);
  const gaps = PANEL_GAP * Math.max(panels.length - 1, 0);
  const preferred = panels.map((panel) => clampWidth(panel.preferredWidth, available));
  const preferredSum = preferred.reduce((sum, value) => sum + value, 0);
  let widths = preferred;

  if (preferredSum + gaps > available) {
    const budget = Math.max(available - gaps, MIN_PANEL_WIDTH);
    const scale = budget / preferredSum;
    widths = preferred.map((value) => Math.floor(value * scale));
    if (widths.some((value) => value < MIN_PANEL_WIDTH)) {
      return panels.map((panel) => ({
        id: panel.id,
        width,
        insetInlineEnd: 0,
        mode: "stack",
      }));
    }
  }

  let cursor = FORM_PANEL_EDGE;
  return panels.map((panel, index) => {
    const panelWidth = widths[index];
    const placement: PanelPlacement = {
      id: panel.id,
      width: panelWidth,
      insetInlineEnd: cursor,
      mode: "side",
    };
    cursor += panelWidth + PANEL_GAP;
    return placement;
  });
}

const WIDTH_TOKENS: [string, number][] = [
  ["max-w-5xl", 1024],
  ["max-w-4xl", 896],
  ["max-w-3xl", 768],
  ["max-w-2xl", 672],
  ["max-w-xl", 576],
  ["max-w-lg", 512],
  ["max-w-md", 448],
  ["max-w-sm", 384],
];

export function preferredWidthFromClassName(className?: string, explicit?: number): number {
  if (explicit && explicit > 0) return explicit;
  if (!className) return 520;
  const arbitrary = className.match(/max-w-\[(\d+)px\]/);
  if (arbitrary) return Number(arbitrary[1]);
  for (const [token, tokenWidth] of WIDTH_TOKENS) {
    if (className.includes(token)) return tokenWidth;
  }
  return 520;
}

export function contentClassName(className?: string): string {
  if (!className) return "";
  return className
    .replace(/max-w-\[[^\]]+\]/g, "")
    .replace(/\bmax-h-\[[^\]]+\]/g, "")
    .replace(/\bmax-w-[^\s]+/g, "")
    .replace(/\bmax-h-[^\s]+/g, "")
    .replace(/\boverflow-[^\s]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function wantsFillLayout(className?: string): boolean {
  return Boolean(className && /\boverflow-hidden\b/.test(className));
}
