"use client";

import React from "react";
import { FormPanel, type FormPanelStep } from "@/components/ui/form-panel";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
  showCloseButton?: boolean;
  isFullscreen?: boolean;
  /** Kept for existing callers. Panels share one stack, so nesting is positional. */
  nested?: boolean;
  title?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  busy?: boolean;
  steps?: FormPanelStep[];
  stepIndex?: number;
  contentLayout?: "scroll" | "fill";
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  className,
  showCloseButton = true,
  isFullscreen = false,
  nested: _nested = false,
  title,
  description,
  footer,
  busy = false,
  steps,
  stepIndex,
  contentLayout,
}) => {
  return (
    <FormPanel
      isOpen={isOpen}
      onClose={onClose}
      className={className}
      showCloseButton={showCloseButton}
      fullscreen={isFullscreen}
      title={title}
      description={description}
      footer={footer}
      busy={busy}
      steps={steps}
      stepIndex={stepIndex}
      contentLayout={contentLayout}
    >
      {children}
    </FormPanel>
  );
};
