import Link from "next/link";
import { Lock } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Forbidden" };

export default function ForbiddenPage() {
  return (
    <Container className="flex min-h-[60vh] items-center justify-center py-16">
      <Card className="w-full max-w-lg text-center">
        <CardHeader className="items-center">
          <div className="mx-auto mb-2 inline-flex h-10 w-10 items-center justify-center rounded-md border border-destructive/40 bg-destructive/10 text-destructive">
            <Lock className="h-5 w-5" />
          </div>
          <CardTitle>Off limits</CardTitle>
          <CardDescription>
            You don&apos;t have permission to view this page. Talk to an officer if you think this is a mistake.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <Link
            href="/regear"
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-glow transition-colors hover:bg-primary/90"
          >
            Back to dashboard
          </Link>
        </CardContent>
      </Card>
    </Container>
  );
}
