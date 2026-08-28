import { Container } from "@/components/ui/container";
import { Spinner } from "@/components/ui/spinner";

export default function Loading() {
  return (
    <Container className="flex min-h-[60vh] items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Spinner size={28} />
        <p className="text-sm uppercase tracking-[0.3em]">Preparing regear</p>
      </div>
    </Container>
  );
}
