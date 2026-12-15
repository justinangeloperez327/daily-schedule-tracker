import { projectStatusTone } from "@/lib/project-status";
import { cn } from "@/lib/utils";

/** Rounded project status pill with a coloured dot. The colour is picked from the status text. */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
      projectStatusTone(status), className)}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      <span className="truncate">{status}</span>
    </span>
  );
}
