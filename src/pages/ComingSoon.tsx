import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { useWorkspace } from "@/features/workspaces/WorkspaceProvider";

/**
 * Honest placeholder for modules that are not built yet. It never shows
 * sample numbers — only what the module will do and which phase delivers it.
 */
export function ComingSoon({
  title,
  icon: Icon,
  phase,
  summary,
  planned,
}: {
  title: string;
  icon: LucideIcon;
  phase: string;
  summary: string;
  planned: string[];
}) {
  const { active } = useWorkspace();
  return (
    <>
      <PageHeader title={title} description={active.workspace.name} />
      <Card className="animate-rise overflow-hidden">
        <div className="flex flex-col items-center px-6 pb-8 pt-10 text-center">
          <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Icon className="size-6" strokeWidth={1.75} />
          </div>
          <Badge tone="brand">In development · {phase}</Badge>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">{summary}</p>
        </div>
        <ul className="grid gap-px border-t border-border bg-border sm:grid-cols-2">
          {planned.map((p) => (
            <li key={p} className="flex items-start gap-2.5 bg-card px-5 py-3.5 text-sm">
              <Check className="mt-0.5 size-4 shrink-0 text-subtle" />
              <span className="text-muted">{p}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
