"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CHART_LABEL, CHART_LABEL_ACTIVE } from "../config/toothConditionVisuals";
import { OdontogramToothData, OdontogramToothState } from "@/types";
import { useLocale } from "@/hooks";
import {
  EXPORTED_CHART_CENTER,
  EXPORTED_CHART_VIEWBOX,
  EXPORTED_DENTAL_TEETH,
  EXPORTED_PRIMARY_TEETH,
  getOdontogramViewBox,
} from "../config/exportedDentalChart";
import { defaultDentition, PERMANENT_TEETH, PRIMARY_TEETH, type Dentition } from "../utils/dentition";
import { measureAllToothLabels } from "../utils/toothLabelLayout";
import { getChartToothNumber, getToothCode, getToothLocationName } from "../utils/toothNames";
import { ExportedChartTooth, ToothHoverPayload } from "./ExportedChartTooth";
import ToothSpinner from "@/components/common/ToothSpinner";
import { ODONTOGRAM_STATE_VISUALS, odontogramStateSwatch } from "../utils/odontogramStateVisuals";

const CHART_NUMBER_FONT_SIZE = 28;
const CHART_NUMBER_FONT_SIZE_EMPHASIZED = 32;

function treatedToothCount(
  numbers: readonly string[],
  teethByNumber: Record<string, OdontogramToothData>
): number {
  return numbers.reduce((count, number) => {
    const treatments = teethByNumber[number]?.treatments;
    return treatments && treatments.length > 0 ? count + 1 : count;
  }, 0);
}

interface OdontogramChartProps {
  teethByNumber: Record<string, OdontogramToothData>;
  selectedToothNumber?: string | null;
  /** Extra highlighted teeth. Record mode uses this so several teeth stay selected together. */
  selectedToothNumbers?: string[];
  onSelectTooth?: (toothNumber: string, anchor?: SVGElement) => void;
  onToothHover?: (payload: ToothHoverPayload, anchor: SVGElement) => void;
  recordMode?: boolean;
  isLoading?: boolean;
  chartMaxWidthPx?: number;
  /** Undefined while the patient record is still loading. Null means the age is unknown. */
  patientAge?: number | null;
}

export const OdontogramChart: React.FC<OdontogramChartProps> = ({
  teethByNumber,
  selectedToothNumber,
  selectedToothNumbers,
  onSelectTooth,
  onToothHover,
  recordMode = false,
  isLoading = false,
  chartMaxWidthPx = 232,
  patientAge,
}) => {
  const { t, locale } = useLocale();
  const [hover, setHover] = useState<ToothHoverPayload | null>(null);
  const [dentition, setDentition] = useState<Dentition>(() =>
    patientAge === undefined ? "permanent" : defaultDentition(patientAge)
  );
  const manualDentition = useRef(false);

  useEffect(() => {
    if (manualDentition.current) return;
    if (patientAge === undefined) return;
    setDentition(defaultDentition(patientAge));
  }, [patientAge]);

  const selectDentition = (next: Dentition) => {
    manualDentition.current = true;
    setDentition(next);
  };

  const chartTeeth = dentition === "primary" ? EXPORTED_PRIMARY_TEETH : EXPORTED_DENTAL_TEETH;

  const handleHover = (payload: ToothHoverPayload | null, anchor?: SVGElement | null) => {
    setHover(payload);
    if (payload && anchor) onToothHover?.(payload, anchor);
  };

  const stateFor = (num: string): OdontogramToothState => teethByNumber[num]?.state ?? "none";

  const selectedNumbers = useMemo(() => {
    const numbers = new Set<string>();
    if (selectedToothNumber) numbers.add(selectedToothNumber);
    for (const number of selectedToothNumbers ?? []) numbers.add(number);
    return numbers;
  }, [selectedToothNumber, selectedToothNumbers]);

  const isSelected = (number: string) => selectedNumbers.has(number);

  const popup = useMemo(() => {
    if (!selectedToothNumber || !chartTeeth.some((tooth) => tooth.number === selectedToothNumber)) return null;
    const state = teethByNumber[selectedToothNumber]?.state ?? "none";
    return {
      number: selectedToothNumber,
      location: getToothLocationName(selectedToothNumber, locale),
      odontogramState: state,
    } satisfies ToothHoverPayload;
  }, [chartTeeth, locale, selectedToothNumber, teethByNumber]);

  const svgRef = useRef<SVGSVGElement>(null);
  const [labelCenters, setLabelCenters] = useState<Record<string, { x: number; y: number }> | null>(null);

  useLayoutEffect(() => {
    if (isLoading) return;
    const svg = svgRef.current;
    if (!svg) return;

    const measured = measureAllToothLabels(svg, chartTeeth);
    const merged = Object.fromEntries(
      chartTeeth.map((definition) => [
        definition.number,
        measured[definition.number] ?? { x: definition.labelX, y: definition.labelY },
      ])
    );
    setLabelCenters(merged);
  }, [chartTeeth, isLoading, teethByNumber]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-8 text-center bg-white rounded-[10px] border border-gray-200 dark:bg-gray-900 dark:border-gray-800">
        <ToothSpinner size={32} />
        <p className="text-sm text-gray-400">{t("odontogram.loadingChart", "Loading odontogram chart...")}</p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-[10px] shadow-theme-xs overflow-hidden">
      <div className="px-4 pt-4 pb-3 text-center border-b border-gray-100 dark:border-gray-800">
        <h3 className="text-xl font-bold text-gray-800 dark:text-white tracking-tight">
          {t("odontogram.title", "Odontogram")}
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {recordMode
            ? t(
                "odontogram.recordTreatmentHint",
                "Click teeth to select them, then choose one or more services. Each service is recorded on every selected tooth."
              )
            : t("odontogram.subtitleDerived", "Tooth colors reflect treatment progress from the chart of services.")}
        </p>
        <div
          role="tablist"
          aria-label={t("odontogram.dentitionSwitch", "Dentition")}
          className="mx-auto mt-3 inline-flex rounded-lg border border-gray-200 bg-gray-100 p-0.5 dark:border-gray-700 dark:bg-gray-800"
        >
          {(
            [
              ["permanent", t("odontogram.dentitionPermanent", "Permanent"), PERMANENT_TEETH],
              ["primary", t("odontogram.dentitionPrimary", "Primary"), PRIMARY_TEETH],
            ] as const
          ).map(([id, label, numbers]) => {
            const active = dentition === id;
            const count = treatedToothCount(numbers, teethByNumber);
            const text =
              active || count === 0
                ? label
                : t("odontogram.dentitionTabCount", "{label} ({count})")
                    .replace("{label}", label)
                    .replace("{count}", String(count));
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectDentition(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-900 dark:text-white"
                    : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                }`}
              >
                {text}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative overflow-visible px-2 pt-3 pb-2 sm:px-4">
        <div className="relative mx-auto w-full" style={{ maxWidth: chartMaxWidthPx }}>
          <svg
            ref={svgRef}
            viewBox={getOdontogramViewBox()}
            className="block h-auto w-full"
            role="img"
            aria-label={t("odontogram.title", "Odontogram")}
          >
            <g stroke="#D1D9E6" strokeWidth={1}>
              <line
                x1={EXPORTED_CHART_CENTER.x}
                y1={24}
                x2={EXPORTED_CHART_CENTER.x}
                y2={EXPORTED_CHART_VIEWBOX.height - 24}
              />
              <line x1={24} y1={EXPORTED_CHART_CENTER.y} x2={EXPORTED_CHART_VIEWBOX.width - 24} y2={EXPORTED_CHART_CENTER.y} />
            </g>

            {chartTeeth.map((definition) => {
              const state = stateFor(definition.number);
              const swatch = odontogramStateSwatch(state);
              return (
                <ExportedChartTooth
                  key={definition.number}
                  definition={definition}
                  odontogramState={state}
                  stateFill={{ fill: swatch.fill, stroke: swatch.stroke, label: swatch.labelKey }}
                  selected={isSelected(definition.number)}
                  hovered={hover?.number === definition.number}
                  onSelect={(num, anchor) => onSelectTooth?.(num, anchor)}
                  onHoverChange={handleHover}
                />
              );
            })}

            {labelCenters && (
              <g className="odontogram-tooth-labels" pointerEvents="none">
                {chartTeeth.map((definition) => {
                  const pos = labelCenters[definition.number];
                  if (!pos) return null;
                  const selected = isSelected(definition.number);
                  const hovered = hover?.number === definition.number;
                  const emphasized = selected || hovered;
                  return (
                    <text
                      key={`label-${definition.number}`}
                      x={pos.x}
                      y={pos.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={emphasized ? CHART_LABEL_ACTIVE : CHART_LABEL}
                      fontSize={emphasized ? CHART_NUMBER_FONT_SIZE_EMPHASIZED : CHART_NUMBER_FONT_SIZE}
                      fontWeight={emphasized ? 700 : 600}
                      fontFamily="var(--font-outfit), ui-sans-serif, system-ui, sans-serif"
                      aria-hidden
                    >
                      {getChartToothNumber(definition.number)}
                    </text>
                  );
                })}
              </g>
            )}
          </svg>

          {popup && !recordMode && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 flex w-max max-w-[9.5rem] min-h-16 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-md border border-gray-200 bg-white/95 px-2 py-3 text-center shadow-theme-xs dark:border-gray-700 dark:bg-gray-900/95">
              <div
                className="text-[11px] font-bold leading-snug text-gray-900 dark:text-white"
                dir="ltr"
                lang="en"
              >
                {getToothCode(popup.number)}
              </div>
              <div className="mt-1 text-[10px] leading-snug text-gray-500">
                {t(`odontogram.states.${popup.odontogramState ?? "none"}`, popup.odontogramState ?? "none")}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pb-4 pt-2 border-t border-gray-100 dark:border-gray-800">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 block mb-2">
          {t("odontogram.legendTreatment", "Treatment Legend")}
        </span>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(ODONTOGRAM_STATE_VISUALS) as OdontogramToothState[]).map((key) => {
            const swatch = ODONTOGRAM_STATE_VISUALS[key];
            return (
              <span key={key} className="inline-flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-300">
                <span
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{ backgroundColor: swatch.fill, border: `1.5px solid ${swatch.stroke}` }}
                  aria-hidden
                />
                {t(`odontogram.states.${key}`, key.replace(/_/g, " "))}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
