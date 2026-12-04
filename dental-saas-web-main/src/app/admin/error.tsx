"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/common/ErrorScreen";

// Platform admin pages: shown inside the admin layout.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return <ErrorScreen error={error} onRetry={reset} homeHref="/admin" />;
}
