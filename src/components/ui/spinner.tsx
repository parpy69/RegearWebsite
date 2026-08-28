import { cn } from "@/lib/utils";

export function Spinner({
  className,
  size = 20,
  label,
}: {
  className?: string;
  size?: number;
  label?: string;
}) {
  return (
    <span
      role="status"
      aria-label={label ?? "Loading"}
      className={cn("inline-flex items-center justify-center", className)}
    >
      <span
        className="inline-block animate-spin rounded-full border-2 border-primary/30 border-t-primary"
        style={{ width: size, height: size }}
      />
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
