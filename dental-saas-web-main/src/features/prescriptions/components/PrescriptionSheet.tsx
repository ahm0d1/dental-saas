"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Prescription, PrescriptionItem } from "@/types";
import { PrescriptionTemplate } from "../api/prescriptionsApi";
import {
  LETTERHEAD_FALLBACK_LAYOUT,
  MAX_FONT_SHRINK_STEPS,
  PLAIN_SHEET_LAYOUT,
  PrescriptionContentLayout,
  SHEET_WIDTH_PX,
  PrescriptionSlot,
  isContentLayout,
  isSlot,
  layoutToStyle,
  letterheadSheetHeightPx,
  plainSheetHeightPx,
  prescriptionDateParts,
  sheetFontPx,
  slotToStyle,
} from "../utils/prescriptionSheetLayout";

const SHEET_FONT = "var(--font-cairo), Cairo, sans-serif";

export interface PrescriptionSheetProps {
  prescription: Prescription;
  template: PrescriptionTemplate | null;
  patientName: string;
  doctorName: string;
  dateLabel: string;
  dateIso?: string | null;
  title: string;
  notesLabel: string;
  onReady?: () => void;
  onLetterheadError?: () => void;
}

const SHEET_ITEM_LABELS = {
  dose: "الجرعة",
  frequency: "التكرار",
  duration: "المدة",
  instructions: "التعليمات",
} as const;

function trimmedField(value: string | null | undefined): string {
  return (value ?? "").trim();
}

function ItemDetails({ item }: { item: PrescriptionItem }) {
  const usage = (
    [
      ["dose", item.dose],
      ["frequency", item.frequency],
      ["duration", item.duration],
    ] as const
  )
    .map(([key, value]) => ({ label: SHEET_ITEM_LABELS[key], value: trimmedField(value) }))
    .filter((part) => part.value.length > 0);
  const instructions = trimmedField(item.instructions);
  const lineStyle = { marginTop: "0.12em", fontSize: "0.92em" };

  return (
    <>
      {usage.length > 0 && (
        <div dir="rtl" style={lineStyle}>
          {usage.map((part, index) => (
            <span key={part.label}>
              {index > 0 ? " · " : null}
              {part.label}: <bdi>{part.value}</bdi>
            </span>
          ))}
        </div>
      )}
      {instructions ? (
        <div dir="rtl" style={lineStyle}>
          {SHEET_ITEM_LABELS.instructions}: <bdi>{instructions}</bdi>
        </div>
      ) : null}
    </>
  );
}

function slotOf(
  layout: PrescriptionContentLayout | null | undefined,
  key: "name" | "date"
): PrescriptionSlot | null {
  if (!layout) return null;
  const value = layout[key];
  return isSlot(value) ? value : null;
}

function contentLayout(template: PrescriptionTemplate | null, hasLetterhead: boolean): PrescriptionContentLayout {
  if (hasLetterhead && isContentLayout(template?.layout)) return template.layout;
  return hasLetterhead ? LETTERHEAD_FALLBACK_LAYOUT : PLAIN_SHEET_LAYOUT;
}

export const PrescriptionSheet = React.forwardRef<HTMLDivElement, PrescriptionSheetProps>(
  function PrescriptionSheet(
    {
      prescription,
      template,
      patientName,
      doctorName,
      dateLabel,
      dateIso,
      title,
      notesLabel,
      onReady,
      onLetterheadError,
    },
    ref
  ) {
    const letterheadUrl = template?.temporary_url?.trim() || null;
    const hasLetterhead = Boolean(letterheadUrl);
    const layout = contentLayout(template, hasLetterhead);
    const nameSlot = hasLetterhead ? slotOf(template?.layout, "name") : null;
    const dateSlot = hasLetterhead ? slotOf(template?.layout, "date") : null;
    const dateParts = prescriptionDateParts(dateIso);
    const nameOnLetterhead = Boolean(nameSlot && patientName.trim());
    const dateOnLetterhead = Boolean(dateSlot && dateParts);
    const notes = prescription.notes?.trim() ?? "";
    const items = [...(prescription.items ?? [])].sort((a, b) => a.sort_order - b.sort_order);

    const [natural, setNatural] = useState<{ url: string; width: number; height: number } | null>(null);
    const measured = natural && natural.url === letterheadUrl ? natural : null;
    const imageReady = !hasLetterhead || measured !== null;
    const height =
      hasLetterhead && measured
        ? letterheadSheetHeightPx(measured.width, measured.height)
        : plainSheetHeightPx();

    const contentRef = useRef<HTMLDivElement>(null);
    const [fontPx, setFontPx] = useState(sheetFontPx(0));
    const [fitted, setFitted] = useState(false);
    const onReadyRef = useRef(onReady);
    const onLetterheadErrorRef = useRef(onLetterheadError);
    onReadyRef.current = onReady;
    onLetterheadErrorRef.current = onLetterheadError;

    const fitKey = [
      height,
      letterheadUrl ?? "",
      dateLabel,
      patientName,
      doctorName,
      notes,
      notesLabel,
      layout.top,
      layout.left,
      layout.width,
      layout.height,
      nameSlot ? `${nameSlot.top},${nameSlot.left},${nameSlot.width}` : "",
      dateSlot ? `${dateSlot.top},${dateSlot.left},${dateSlot.width}` : "",
      items
        .map((item) =>
          [item.id, item.name, item.dose, item.frequency, item.duration, item.instructions, item.sort_order].join(
            "\u0001"
          )
        )
        .join("\u0002"),
    ].join("|");

    useLayoutEffect(() => {
      const el = contentRef.current;
      if (!el) return;
      let step = 0;
      const apply = (next: number) => {
        el.style.fontSize = `${sheetFontPx(next)}px`;
      };
      apply(0);
      if (el.clientHeight > 0) {
        while (step < MAX_FONT_SHRINK_STEPS && el.scrollHeight > el.clientHeight + 1) {
          step += 1;
          apply(step);
        }
      }
      setFontPx(sheetFontPx(step));
      setFitted(true);
    }, [fitKey]);

    useEffect(() => {
      if (!fitted) return;
      if (letterheadUrl && !imageReady) return;
      onReadyRef.current?.();
    }, [fitted, fitKey, letterheadUrl, imageReady]);

    return (
      <div
        ref={ref}
        role="document"
        aria-label={title}
        data-variant={hasLetterhead ? "letterhead" : "plain"}
        className="prescription-print-root"
        style={{
          position: "relative",
          width: SHEET_WIDTH_PX,
          height,
          overflow: "hidden",
          backgroundColor: "#ffffff",
          color: "#111827",
          fontFamily: SHEET_FONT,
        }}
      >
        {hasLetterhead && letterheadUrl && (
          // A real img is required so html-to-image can read pixels with CORS.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={letterheadUrl}
            alt=""
            crossOrigin="anonymous"
            data-prescription-letterhead=""
            draggable={false}
            onLoad={(event) => {
              const image = event.currentTarget;
              setNatural({ url: letterheadUrl, width: image.naturalWidth, height: image.naturalHeight });
            }}
            onError={() => onLetterheadErrorRef.current?.()}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "fill",
            }}
          />
        )}

        {!hasLetterhead && (
          <div
            dir="auto"
            style={{
              position: "absolute",
              top: "2.4%",
              left: "7%",
              right: "7%",
              fontSize: 22,
              fontWeight: 700,
              lineHeight: 1.3,
            }}
          >
            {title}
          </div>
        )}

        {nameOnLetterhead && nameSlot ? (
          <div
            dir="auto"
            data-testid="prescription-name-slot"
            style={{
              ...slotToStyle(nameSlot),
              zIndex: 1,
              textAlign: "center",
              fontWeight: 700,
              fontSize: sheetFontPx(0),
            }}
          >
            {patientName}
          </div>
        ) : null}

        {dateOnLetterhead && dateSlot && dateParts ? (
          <div
            dir="ltr"
            data-testid="prescription-date-slot"
            style={{
              ...slotToStyle(dateSlot),
              zIndex: 1,
              display: "flex",
              justifyContent: "space-between",
              direction: "ltr",
            }}
          >
            <span>{dateParts.day}</span>
            <span>{dateParts.month}</span>
            <span>{dateParts.year}</span>
          </div>
        ) : null}

        <div
          ref={contentRef}
          data-testid="prescription-content"
          style={{
            ...layoutToStyle(layout),
            overflow: "hidden",
            zIndex: 1,
            boxSizing: "border-box",
            fontSize: fontPx,
            lineHeight: 1.45,
          }}
        >
          {dateOnLetterhead ? null : (
            <p dir="auto" style={{ margin: 0 }}>
              {dateLabel}
            </p>
          )}
          {nameOnLetterhead || !patientName.trim() ? null : (
            <p dir="auto" style={{ margin: "0.35em 0 0", fontWeight: 700 }}>
              {patientName}
            </p>
          )}

          <ol style={{ margin: "0.8em 0 0", paddingInlineStart: "1.3em" }}>
            {items.map((item, index) => (
                <li key={item.id ?? `${item.name}-${index}`} style={{ marginTop: index === 0 ? 0 : "0.55em" }}>
                  <div dir="auto" style={{ fontWeight: 700 }}>
                    {item.name}
                  </div>
                  <ItemDetails item={item} />
                </li>
              ))}
          </ol>

          {notes ? (
            <div style={{ marginTop: "0.85em" }}>
              <p style={{ margin: 0, fontWeight: 700 }}>{notesLabel}</p>
              <p dir="auto" style={{ margin: "0.2em 0 0", whiteSpace: "pre-wrap" }}>
                {notes}
              </p>
            </div>
          ) : null}

          {!hasLetterhead && doctorName.trim() ? (
            <p dir="auto" style={{ margin: "1em 0 0", fontWeight: 700 }}>
              {doctorName}
            </p>
          ) : null}
        </div>
      </div>
    );
  }
);
