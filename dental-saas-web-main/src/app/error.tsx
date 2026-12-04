"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/common/ErrorScreen";

// Pages outside the clinic and platform-admin layouts (sign in, booking portal, ...).
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return <ErrorScreen error={error} onRetry={reset} fullScreen />;
}
