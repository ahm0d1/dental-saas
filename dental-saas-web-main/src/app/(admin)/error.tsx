"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/common/ErrorScreen";

// Clinic pages: shown inside the layout, so the sidebar and header stay usable.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return <ErrorScreen error={error} onRetry={reset} homeHref="/" />;
}
