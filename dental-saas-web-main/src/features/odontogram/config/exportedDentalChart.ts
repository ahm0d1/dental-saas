import extracted from "./extractedTeeth.json";
import extractedPrimary from "./extractedPrimaryTeeth.json";

export interface ExtractedToothPath {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: string;
  strokeLinecap?: string;
  strokeLinejoin?: string;
}

export interface ExtractedToothDefinition {
  number: string;
  quadrantTransform: string;
  paths: ExtractedToothPath[];
  labelX: number;
  labelY: number;
}

export const EXPORTED_CHART_VIEWBOX = extracted.viewBox as { width: number; height: number };

export const EXPORTED_DENTAL_TEETH: ExtractedToothDefinition[] = extracted.teeth as ExtractedToothDefinition[];

export const EXPORTED_PRIMARY_TEETH: ExtractedToothDefinition[] =
  extractedPrimary.teeth as ExtractedToothDefinition[];

export const EXPORTED_TEETH_BY_NUMBER: Record<string, ExtractedToothDefinition> = Object.fromEntries(
  EXPORTED_DENTAL_TEETH.map((tooth) => [tooth.number, tooth])
);

export const EXPORTED_CHART_CENTER = {
  x: EXPORTED_CHART_VIEWBOX.width / 2,
  y: EXPORTED_CHART_VIEWBOX.height / 2,
};

/** Extra viewBox space so outward 1–8 labels stay inside the card on desktop and mobile. */
export const CHART_DISPLAY_PADDING = {
  top: 56,
  bottom: 48,
  /** Room for a centered digit outside the side molars. */
  horizontal: 96,
};

export function getOdontogramViewBox(): string {
  const p = CHART_DISPLAY_PADDING;
  const width = EXPORTED_CHART_VIEWBOX.width + p.horizontal * 2;
  const height = EXPORTED_CHART_VIEWBOX.height + p.top + p.bottom;
  return `${-p.horizontal} ${-p.top} ${width} ${height}`;
}
