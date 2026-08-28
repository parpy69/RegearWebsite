"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Container } from "@/components/ui/container";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // TODO: wire up server-side error reporting (Sentry etc.) in a later step.
    console.error("[regear:error-boundary]", error);
  }, [error]);

  return (
    <Container className="flex min-h-[60vh] items-center justify-center py-16">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-md border border-destructive/40 bg-destructive/10 text-destructive">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <CardTitle>Something broke</CardTitle>
          <CardDescription>
            The server hit an unexpected error. If this keeps happening, ping an officer with
            the reference below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error.digest ? (
            <p className="rounded-md border border-border bg-surface-raised/40 px-3 py-2 font-mono text-xs text-muted-foreground">
              ref: {error.digest}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button onClick={() => reset()}>Try again</Button>
            <Button variant="secondary" onClick={() => (window.location.href = "/")}>
              Go home
            </Button>
          </div>
        </CardContent>
      </Card>
    </Container>
  );
}
