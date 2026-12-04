import {
  CHART_DISPLAY_PADDING,
  EXPORTED_CHART_CENTER,
  EXPORTED_CHART_VIEWBOX,
  EXPORTED_DENTAL_TEETH,
  type ExtractedToothDefinition,
} from "../config/exportedDentalChart";

/** Scales with SVG viewBox (odontogram display ~200px wide). */
export const TOOTH_LABEL_FONT_SIZE = 22;
export const TOOTH_LABEL_FONT_SIZE_EMPHASIZED = 24;

/** Clear gap between tooth outer edge and digit (SVG user units). */
const EDGE_GAP = 28;

/** Extra outward room for side molars whose text grows inward. */
const SIDE_EXTRA_GAP = 16;

/** Beyond this distance from midline, anchor text toward the arch (prevents edge clipping). */
const LATERAL_ANCHOR_THRESHOLD = 36;

/** Same quadrant mapping as scripts/extract-odontogram-svg.mjs */
export function applyQuadrantTransform(
  x: number,
  y: number,
  quadrantTransform: string
): { x: number; y: number } {
  if (!quadrantTransform) return { x, y };

  const w = EXPORTED_CHART_VIEWBOX.width;
  const h = EXPORTED_CHART_VIEWBOX.height;

  if (quadrantTransform.includes("scale(-1, -1)")) {
    return { x: -x + w, y: -y + h };
  }
  if (quadrantTransform.includes("scale(-1, 1)")) {
    return { x: -x + w, y };
  }
  if (quadrantTransform.includes("scale(1, -1)")) {
    return { x, y: -y + h };
  }
  return { x, y };
}

function labelPositionFromOutline(
  localCx: number,
  localCy: number,
  localWidth: number,
  localHeight: number,
  quadrantTransform: string
): { x: number; y: number } {
  const globalCenter = applyQuadrantTransform(localCx, localCy, quadrantTransform);
  const radius = Math.max(localWidth, localHeight) / 2;

  const dx = globalCenter.x - EXPORTED_CHART_CENTER.x;
  const dy = globalCenter.y - EXPORTED_CHART_CENTER.y;
  const len = Math.hypot(dx, dy) || 1;
  const sideExtra = Math.abs(dx) > LATERAL_ANCHOR_THRESHOLD ? SIDE_EXTRA_GAP : 0;
  const offset = radius + EDGE_GAP + sideExtra + TOOTH_LABEL_FONT_SIZE * 0.55;

  return clampLabelPosition(
    {
      x: globalCenter.x + (dx / len) * offset,
      y: globalCenter.y + (dy / len) * offset,
    }
  );
}

/** Keep labels below the title / above the legend; horizontal space comes from viewBox padding. */
function clampLabelPosition(pos: { x: number; y: number }): { x: number; y: number } {
  const half = TOOTH_LABEL_FONT_SIZE_EMPHASIZED / 2 + 2;
  const minY = -CHART_DISPLAY_PADDING.top + half;
  const maxY = EXPORTED_CHART_VIEWBOX.height + CHART_DISPLAY_PADDING.bottom - half;

  return {
    x: pos.x,
    y: Math.min(maxY, Math.max(minY, pos.y)),
  };
}

function localBounds(el: SVGGraphicsElement): { cx: number; cy: number; width: number; height: number } | null {
  if (typeof el.getBBox !== "function") return null;
  let bb: DOMRect;
  try {
    bb = el.getBBox();
  } catch {
    return null;
  }
  if (bb.width <= 0 || bb.height <= 0) return null;
  return {
    cx: bb.x + bb.width / 2,
    cy: bb.y + bb.height / 2,
    width: bb.width,
    height: bb.height,
  };
}

/**
 * Place each FDI label just outside its tooth (reference odontogram spacing).
 */
export function measureAllToothLabels(
  svg: SVGSVGElement,
  teeth: readonly ExtractedToothDefinition[] = EXPORTED_DENTAL_TEETH
): Record<string, { x: number; y: number }> {
  const next: Record<string, { x: number; y: number }> = {};

  for (const definition of teeth) {
    const outline = svg.querySelector(
      `[data-tooth-outline="${definition.number}"]`
    ) as SVGPathElement | null;
    const crown = svg.querySelector(
      `[data-tooth-crown="${definition.number}"]`
    ) as SVGPathElement | null;

    const bounds = outline ? localBounds(outline) : crown ? localBounds(crown) : null;
    if (!bounds) continue;

    next[definition.number] = labelPositionFromOutline(
      bounds.cx,
      bounds.cy,
      bounds.width,
      bounds.height,
      definition.quadrantTransform
    );
  }

  return next;
}

/** Side labels grow inward so wide digits (18, 28, 38, 48) stay inside the viewBox. */
export function getLabelTextAnchor(labelX: number): "start" | "middle" | "end" {
  const dx = labelX - EXPORTED_CHART_CENTER.x;
  if (dx > LATERAL_ANCHOR_THRESHOLD) return "end";
  if (dx < -LATERAL_ANCHOR_THRESHOLD) return "start";
  return "middle";
}
