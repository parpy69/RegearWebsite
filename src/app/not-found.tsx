import Link from "next/link";
import { Compass } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function NotFound() {
  return (
    <Container className="flex min-h-[60vh] items-center justify-center py-16">
      <Card className="w-full max-w-lg text-center">
        <CardHeader className="items-center">
          <div className="mx-auto mb-2 inline-flex h-10 w-10 items-center justify-center rounded-md border border-primary/30 bg-primary/10 text-primary">
            <Compass className="h-5 w-5" />
          </div>
          <CardTitle>Off the map</CardTitle>
          <CardDescription>
            That page doesn&apos;t exist — maybe it was disenchanted.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-glow transition-colors hover:bg-primary/90"
          >
            Return to base
          </Link>
        </CardContent>
      </Card>
    </Container>
  );
}
