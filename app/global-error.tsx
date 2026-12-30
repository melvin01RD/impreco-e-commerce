"use client";

import { ErrorFallback } from "@/components/errors/error-fallback";

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <ErrorFallback
          title="Something went wrong"
          description="An unexpected error occurred. Please try again."
          homeLabel="Home"
          retryLabel="Try again"
          homeHref="/en"
          error={error}
          onRetry={retry}
        />
      </body>
    </html>
  );
}

