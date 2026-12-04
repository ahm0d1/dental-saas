"use client";

import React from "react";
import { OdontogramToothState } from "@/types";
import { CHART_OUTLINE } from "../config/toothConditionVisuals";
import { ExtractedToothDefinition } from "../config/exportedDentalChart";
import { getToothLocationName } from "../utils/toothNames";
import { useLocale } from "@/hooks";
export interface ToothHoverPayload {
  number: string;
  location: string;
  odontogramState?: OdontogramToothState;
}

interface ExportedChartToothProps {
  definition: ExtractedToothDefinition;
  odontogramState?: OdontogramToothState;
  selected?: boolean;
  hovered?: boolean;
  onSelect: (toothNumber: string, anchor?: SVGElement) => void;
  onHoverChange?: (payload: ToothHoverPayload | null, anchor?: SVGElement | null) => void;
  stateFill?: { fill: string; stroke: string; label: string };
}

function pathLayer(index: number, path: ExtractedToothDefinition["paths"][number]): "outline" | "fill" | "detail" {
  if (index === 0) return "outline";
  if (path.fill || index === 1) return "fill";
  return "detail";
}

export const ExportedChartTooth: React.FC<ExportedChartToothProps> = ({
  definition,
  odontogramState = "none",
  selected = false,
  hovered = false,
  onSelect,
  onHoverChange,
  stateFill,
}) => {
  const { t, locale } = useLocale();
  const visual = stateFill
    ? {
        fill: stateFill.fill,
        stroke: stateFill.stroke,
        strokeWidth: 1.45,
        strokeDasharray: undefined as string | undefined,
        opacity: 1,
        grooveOpacity: 0.5,
        overlay: "none" as const,
      }
    : {
        fill: "#F8FAFC",
        stroke: CHART_OUTLINE,
        strokeWidth: 1.2,
        strokeDasharray: undefined as string | undefined,
        opacity: 1,
        grooveOpacity: 0.5,
        overlay: "none" as const,
      };
  const location = getToothLocationName(definition.number, locale);
  const stateLabel = t(`odontogram.states.${odontogramState}`, odontogramState);
  const ariaLabel = `${t("odontogram.chartToothPrefix", "Tooth")} ${definition.number}, ${location}, ${stateLabel}`;

  const handleActivate = (event: React.SyntheticEvent<SVGElement>) => {
    onSelect(definition.number, event.currentTarget);
  };

  const hoverPayload = (): ToothHoverPayload => ({
    number: definition.number,
    location,
    odontogramState,
  });

  const strokeWidth =
    selected || hovered ? Math.max(visual.strokeWidth, 1.6) : visual.strokeWidth;

  return (
    <g data-tooth={definition.number}>
      <g
        data-tooth-graphics={definition.number}
        transform={definition.quadrantTransform || undefined}
        role="button"
        tabIndex={0}
        focusable="true"
        aria-label={ariaLabel}
        aria-pressed={selected}
        style={{ cursor: "pointer", outline: "none" }}
        onClick={handleActivate}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleActivate(event);
          }
        }}
        onMouseEnter={(event) => onHoverChange?.(hoverPayload(), event.currentTarget)}
        onMouseLeave={() => onHoverChange?.(null, null)}
        onFocus={(event) => onHoverChange?.(hoverPayload(), event.currentTarget)}
        onBlur={() => onHoverChange?.(null, null)}
      >
        <title>{location}</title>
        {definition.paths.map((path, index) => {
          const layer = pathLayer(index, path);
          const common = {
            d: path.d,
            strokeLinecap: (path.strokeLinecap as "round" | "butt" | "square") || "round",
            strokeLinejoin: (path.strokeLinejoin as "round" | "miter" | "bevel") || "round",
          };

          if (layer === "outline") {
            return (
              <path
                key={index}
                data-tooth-outline={definition.number}
                {...common}
                fill="none"
                stroke={visual.stroke}
                strokeWidth={strokeWidth}
                strokeDasharray={visual.strokeDasharray}
                vectorEffect="non-scaling-stroke"
              />
            );
          }

          if (layer === "fill") {
            return (
              <path
                key={index}
                data-tooth-crown={definition.number}
                {...common}
                fill={visual.fill}
                stroke={visual.stroke}
                strokeWidth={selected ? 1.2 : 0.75}
                strokeDasharray={selected ? visual.strokeDasharray : undefined}
                opacity={visual.opacity}
              />
            );
          }

          return (
            <path
              key={index}
              {...common}
              fill="none"
              stroke={CHART_OUTLINE}
              strokeWidth={1}
              opacity={visual.grooveOpacity}
            />
          );
        })}
      </g>
    </g>
  );
};
