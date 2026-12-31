import { Archive, ArchiveRestore, ArrowLeft, GripVertical, Plus, Shapes, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { SortableList } from "@/components/ui/SortableList";
import { cn } from "@/lib/cn";
import { financeError, friendlyError } from "@/lib/errors";
import { useWs } from "@/lib/wsQuery";
import {
  treatmentHelp,
  treatmentLabel,
  useArchiveCategory,
  useCategories,
  useDeleteCategory,
  useReorderCategories,
  useSaveCategory,
  type Category,
  type CategoryKind,
  type Treatment,
} from "./api";
import { CategoryIcon, categoryColors, categoryIcons, iconGroups } from "./icons";

function CategoryForm({ existing, kind, onDone }: { existing?: Category; kind: CategoryKind; onDone: () => void }) {
  const { workspace } = useWs();
  const save = useSaveCategory();
  const archive = useArchiveCategory();
  const del = useDeleteCategory();
  const [name, setName] = useState(existing?.name ?? "");
  const [icon, setIcon] = useState(existing?.icon ?? "circle-dot");
  const [color, setColor] = useState(existing?.color ?? categoryColors[0]!);
  const [treatment, setTreatment] = useState<Treatment>(existing?.treatment ?? "normal");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const k = existing?.kind ?? kind;
  // Icons for this type of category, grouped; an icon set earlier that isn't in them stays pickable.
  const groups = iconGroups[k];
  const listed = groups.some((g) => g.icons.includes(icon));
  const pickerGroups = listed || !categoryIcons[icon] ? groups : [{ label: "Current", icons: [icon] }, ...groups];

  const treatments: Treatment[] =
    workspace.kind === "business"
      ? ["normal", k === "expense" ? "owner_drawing" : "owner_contribution", "excluded"]
      : ["normal", "excluded"];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Give the category a name.");
    try {
      await save.mutateAsync({ id: existing?.id, input: { name: name.trim(), kind: k, treatment, icon, color } });
      toast.success(existing ? "Category updated" : "Category added");
      onDone();
    } catch (err) {
      setError(financeError(err, "Couldn't save the category."));
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 pb-5">
      <div className="flex items-end gap-3">
        <CategoryIcon icon={icon} color={color} className="size-12" />
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} error={error} className="flex-1" />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Icon</legend>
        <div className="max-h-64 space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-border p-2">
          {pickerGroups.map((g) => (
            <div key={g.label}>
              <p className="mb-1.5 px-1 text-xs font-medium text-muted">{g.label}</p>
              <div className="grid grid-cols-8 gap-1.5">
                {g.icons.map((key) => {
                  const Icon = categoryIcons[key]!;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={key.replace(/-/g, " ")}
                      aria-pressed={icon === key}
                      onClick={() => setIcon(key)}
                      className={cn("grid aspect-square place-items-center rounded-xl border", icon === key ? "border-brand bg-brand-soft text-brand" : "border-transparent text-muted hover:bg-surface")}
                    >
                      <Icon className="size-[18px]" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Colour</legend>
        <div className="flex flex-wrap gap-2">
          {(existing?.color && !categoryColors.includes(existing.color) ? [existing.color, ...categoryColors] : categoryColors).map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn("size-8 rounded-full ring-offset-2 ring-offset-elevated", color === c && "ring-2 ring-fg")}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>
      <Select label="In reports" value={treatment} onChange={(e) => setTreatment(e.target.value as Treatment)} hint={treatmentHelp[treatment]}>
        {treatments.map((t) => (
          <option key={t} value={t}>
            {treatmentLabel[t]}
          </option>
        ))}
      </Select>
      <Button type="submit" size="lg" fullWidth loading={save.isPending}>
        {existing ? "Save changes" : "Add category"}
      </Button>
      {existing && (
        <div className="grid gap-2 border-t border-border pt-4">
          <Button
            variant="ghost"
            fullWidth
            leftIcon={existing.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            loading={archive.isPending}
            onClick={async () => {
              try {
                await archive.mutateAsync({ id: existing.id, archived: !existing.archived_at });
                toast.success(existing.archived_at ? "Category restored" : "Category archived");
                onDone();
              } catch (err) {
                toast.error(financeError(err));
              }
            }}
          >
            {existing.archived_at ? "Restore" : "Archive (hide from pickers, keep history)"}
          </Button>
          <Button variant="ghost" fullWidth className="text-negative" leftIcon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${existing?.name}?`}
        description="Only possible if no transactions use it. Its budget, if any, is removed too."
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!existing) return;
          try {
            await del.mutateAsync(existing.id);
            toast.success("Category deleted");
            setConfirmDelete(false);
            onDone();
          } catch (err) {
            setConfirmDelete(false);
            toast.error(financeError(err));
          }
        }}
      />
    </form>
  );
}

export function CategoriesPage() {
  const { workspace, canEdit } = useWs();
  const categories = useCategories();
  const reorder = useReorderCategories();
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const list = (categories.data ?? []).filter((c) => c.kind === kind);
  const active = list.filter((c) => !c.archived_at);
  const archived = list.filter((c) => c.archived_at);
  const row = (c: Category) => (
    <button
      type="button"
      onClick={() => canEdit && setEditing(c)}
      className={cn("flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-surface", c.archived_at && "opacity-60")}
    >
      <CategoryIcon icon={c.icon} color={c.color} />
      <span className="flex-1 truncate text-[15px] font-medium">{c.name}</span>
      {c.treatment !== "normal" && <Badge>{treatmentLabel[c.treatment]}</Badge>}
      {c.archived_at && <Badge>Archived</Badge>}
    </button>
  );

  return (
    <>
      <Link to="/settings" className="-mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Settings
      </Link>
      <PageHeader
        title="Categories"
        description={workspace.name}
        actions={
          canEdit && (
            <Button size="sm" leftIcon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              Add
            </Button>
          )
        }
      />
      <Segmented
        label="Category type"
        className="mb-4 max-w-xs"
        value={kind}
        onChange={setKind}
        options={[
          { value: "expense", label: "Expenses" },
          { value: "income", label: "Income" },
        ]}
      />
      {categories.isError ? (
        <ErrorState message={friendlyError(categories.error)} onRetry={() => categories.refetch()} />
      ) : categories.isPending ? (
        <Skeleton className="h-64 w-full rounded-card" />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState icon={Shapes} title="No categories" description="Add categories to organise your transactions." />
        </Card>
      ) : (
        <>
          {canEdit && active.length > 1 && (
            <p className="mb-2 flex items-center gap-1.5 text-sm text-muted">
              <GripVertical className="size-4" aria-hidden /> Drag to change the order. Pickers use the same order.
            </p>
          )}
          <Card className="p-1.5">
            <SortableList
              items={active}
              disabled={!canEdit}
              itemLabel={(c) => c.name}
              renderItem={row}
              onReorder={(ids) => reorder.mutate(ids, { onError: (err) => toast.error(financeError(err, "Couldn't save the new order.")) })}
            />
            {archived.length > 0 && (
              <div className="mt-1.5 border-t border-border pt-1.5">
                {archived.map((c) => (
                  <div key={c.id}>{row(c)}</div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? `New ${kind} category` : "Edit category"}>
        {editing !== null && (
          <CategoryForm key={editing === "new" ? "new" : editing.id} existing={editing === "new" ? undefined : editing} kind={kind} onDone={() => setEditing(null)} />
        )}
      </Dialog>
    </>
  );
}
