"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/http";
import { cn } from "@/lib/utils";
import type { TrackerItem } from "@/lib/project-tracker";
import {
  MAX_DATES_PER_CELL, SUBSTATION_MILESTONES, SUBSTATION_WIR_KEYS,
  isApprovedWir, normalizeSubstationDetails, parseSubstationNumbers, substationGroups,
  substationProgress, substationSections, substationWirStatusLabels, substationWirStatuses,
  type SubstationColumn, type SubstationDetails, type SubstationSection, type SubstationValue,
} from "@/lib/substation-tracker";

type Draft = { zone: string; number: string; details: SubstationDetails };
type SaveState = "idle" | "pending" | "saving" | "saved" | "error";

const SAVE_DELAY_MS = 700;

function draftFromItem(item: TrackerItem): Draft {
  return { zone: item.locationReference, number: item.label, details: normalizeSubstationDetails(item.details) };
}

const columnWidth: Record<SubstationColumn["kind"], number> = {
  date: 138,
  text: 104,
  check: 64,
  status: 76,
  remarks: 210,
};
const LEAD_WIDTHS = [44, 64, 112];
const ACTIONS_WIDTH = 52;

// Spreadsheet-style cell control: no border until hovered or focused.
const cellInput =
  "h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 text-xs text-foreground outline-none " +
  "transition-[border-color,box-shadow,background-color] duration-150 hover:border-input " +
  "focus-visible:border-ring focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring/20 " +
  "placeholder:text-muted-foreground/60 disabled:opacity-60";

const statusTone: Record<string, string> = {
  "": "text-muted-foreground",
  UR: "bg-amber-50 text-amber-800",
  A: "bg-emerald-50 text-emerald-800",
  B: "bg-emerald-50 text-emerald-800",
  C: "bg-red-50 text-red-700",
};

function DateCell({ value, label, onChange }: { value: string[]; label: string; onChange: (next: string[]) => void }) {
  const [adding, setAdding] = React.useState(false);
  const shown = adding || value.length === 0 ? [...value, ""] : value;
  return (
    <div className="group/date flex flex-col gap-0.5">
      {shown.map((date, index) => (
        <input
          key={index}
          type="date"
          aria-label={label + (shown.length > 1 ? " " + (index + 1) : "")}
          value={date}
          autoFocus={adding && index === value.length}
          onChange={(event) => {
            const next = [...value];
            if (event.target.value) next[index] = event.target.value;
            else next.splice(index, 1);
            if (index >= value.length && event.target.value) setAdding(false);
            onChange(next.filter(Boolean));
          }}
          onBlur={() => { if (adding && index === value.length) setAdding(false); }}
          className={cn(cellInput, "tabular-nums", !date && "text-muted-foreground/45 focus-visible:text-foreground")}
        />
      ))}
      {!adding && value.length > 0 && value.length < MAX_DATES_PER_CELL && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="h-5 self-start rounded px-1.5 text-[11px] text-muted-foreground opacity-0 outline-none transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/30 group-hover/date:opacity-100"
        >
          + Add date
        </button>
      )}
    </div>
  );
}

function Cell({ column, value, rowLabel, onChange }: {
  column: SubstationColumn; value: SubstationValue; rowLabel: string; onChange: (key: string, value: SubstationValue) => void;
}) {
  const label = column.label + " for substation " + rowLabel;
  switch (column.kind) {
    case "date":
      return <DateCell value={value as string[]} label={label} onChange={(next) => onChange(column.key, next)} />;
    case "check":
      return (
        <label className="flex h-8 items-center justify-center">
          <input
            type="checkbox"
            aria-label={label + " done"}
            checked={value as boolean}
            onChange={(event) => onChange(column.key, event.target.checked)}
            className="size-4 cursor-pointer rounded border-input accent-[var(--brand)]"
          />
        </label>
      );
    case "status":
      return (
        <select
          aria-label={label}
          value={value as string}
          onChange={(event) => onChange(column.key, event.target.value)}
          title={substationWirStatusLabels[value as keyof typeof substationWirStatusLabels]}
          className={cn(cellInput, "cursor-pointer font-semibold", statusTone[value as string])}
        >
          {substationWirStatuses.map((status) => (
            <option key={status} value={status} title={substationWirStatusLabels[status]}>{status || "-"}</option>
          ))}
        </select>
      );
    default:
      return (
        <input
          aria-label={label}
          value={value as string}
          title={(value as string) || undefined}
          maxLength={column.kind === "remarks" ? 2000 : 120}
          placeholder={column.kind === "remarks" ? "Remarks" : ""}
          onChange={(event) => onChange(column.key, event.target.value)}
          className={cn(cellInput, column.kind === "text" && "font-mono text-[11px]")}
        />
      );
  }
}

type RowProps = {
  item: TrackerItem;
  index: number;
  groups: typeof substationGroups;
  onSaved: (item: TrackerItem) => void;
  onStateChange: (id: string, state: SaveState) => void;
  onDelete: (item: TrackerItem) => void;
  deleting: boolean;
};

// One substation. Each row keeps its own draft and saves itself shortly after
// the last edit, so typing in one row never re-renders the others.
const SubstationRow = React.memo(function SubstationRow({ item, index, groups, onSaved, onStateChange, onDelete, deleting }: RowProps) {
  const [draft, setDraft] = React.useState<Draft>(() => draftFromItem(item));
  const [state, setState] = React.useState<SaveState>("idle");
  const [error, setError] = React.useState("");
  const draftRef = React.useRef(draft);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = React.useRef(false);
  const queued = React.useRef(false);

  const updateState = React.useCallback((next: SaveState) => {
    setState(next);
    onStateChange(item.id, next);
  }, [item.id, onStateChange]);

  const save = React.useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (inFlight.current) { queued.current = true; return; }
    const body = draftRef.current;
    if (!body.number.trim()) { setError("Enter the substation no."); updateState("error"); return; }
    inFlight.current = true;
    updateState("saving");
    try {
      const result = await apiRequest<TrackerItem>("/api/trackers/" + encodeURIComponent(item.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setError("");
      onSaved(result);
      updateState(queued.current ? "pending" : "saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save this row.");
      updateState("error");
    } finally {
      inFlight.current = false;
      if (queued.current) { queued.current = false; void save(); }
    }
  }, [item.id, onSaved, updateState]);

  const change = React.useCallback((changes: Partial<Draft>) => {
    setDraft((current) => {
      const next = { ...current, ...changes };
      draftRef.current = next;
      return next;
    });
    updateState("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void save(); }, SAVE_DELAY_MS);
  }, [save, updateState]);

  const changeDetail = React.useCallback((key: string, value: SubstationValue) => {
    change({ details: { ...draftRef.current.details, [key]: value } });
  }, [change]);

  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const done = substationProgress(draft.details);
  const rowLabel = draft.number || String(index + 1);

  return (
    <tr className="group align-top transition-colors hover:bg-[var(--table-hover)]">
      <td className="sticky left-0 z-10 bg-card px-2 py-2 text-center text-xs tabular-nums text-muted-foreground transition-colors group-hover:bg-[var(--table-hover)]">
        <span className="inline-flex h-8 items-center">{index + 1}</span>
      </td>
      <td className="sticky left-[44px] z-10 bg-card px-1 py-2 transition-colors group-hover:bg-[var(--table-hover)]">
        <input
          aria-label={"Zone for substation " + rowLabel}
          value={draft.zone}
          maxLength={40}
          placeholder="Zone"
          onChange={(event) => change({ zone: event.target.value })}
          className={cn(cellInput, "text-center font-medium")}
        />
      </td>
      <td className="sticky left-[108px] z-10 bg-card px-1 py-2 shadow-[inset_-1px_0_0_var(--border)] transition-colors group-hover:bg-[var(--table-hover)]">
        <div className="flex items-center gap-1">
          <input
            aria-label={"Substation no. for row " + (index + 1)}
            value={draft.number}
            maxLength={40}
            onChange={(event) => change({ number: event.target.value })}
            className={cn(cellInput, "font-semibold text-primary")}
          />
          <span className="flex w-4 shrink-0 justify-center" aria-live="polite">
            {state === "saving" || state === "pending" ? (
              <Loader2 className="size-3.5 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Saving" />
            ) : state === "error" ? (
              <AlertCircle className="size-3.5 text-destructive" aria-label={"Not saved: " + error} />
            ) : state === "saved" ? (
              <Check className="size-3.5 text-emerald-600" aria-label="Saved" />
            ) : null}
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 px-1.5" title={done + " of " + SUBSTATION_MILESTONES + " milestones"}>
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
            <span className="block h-full rounded-full bg-brand" style={{ width: (done / SUBSTATION_MILESTONES) * 100 + "%" }} />
          </span>
          <span className="text-[10px] tabular-nums text-muted-foreground">{done}/{SUBSTATION_MILESTONES}</span>
        </div>
        {state === "error" && (
          <p role="alert" className="mt-1 flex items-center gap-1 px-1.5 text-[11px] leading-4 text-destructive">
            {error}
            <button type="button" onClick={() => void save()} className="font-medium underline underline-offset-2">Retry</button>
          </p>
        )}
      </td>
      {groups.map((group) => group.columns.map((column, columnIndex) => (
        <td key={column.key} className={cn("px-1 py-2", columnIndex === 0 && "border-l border-border")}>
          <Cell column={column} value={draft.details[column.key]} rowLabel={rowLabel} onChange={changeDetail} />
        </td>
      )))}
      <td className="border-l border-border px-1 py-2">
        <Button
          size="icon-sm" variant="ghost"
          aria-label={"Remove substation " + rowLabel}
          title="Remove substation"
          disabled={deleting || state === "saving"}
          onClick={() => onDelete(item)}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
        </Button>
      </td>
    </tr>
  );
});

function AddSubstations({ projectId, onAdded, onCancel }: {
  projectId: string; onAdded: (items: TrackerItem[], added: number) => void; onCancel?: () => void;
}) {
  const [zone, setZone] = React.useState("");
  const [numbers, setNumbers] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = parseSubstationNumbers(numbers);
    if (!parsed || parsed.length === 0) {
      setError("Enter substation numbers such as 106, 107 or a range like 106-118.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ items: TrackerItem[] }>("/api/trackers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, units: parsed.map((number) => ({ zone: zone.trim(), number })) }),
      });
      setNumbers("");
      onAdded(result.items, parsed.length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't add substations.");
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 border-b border-border bg-[var(--table-head)] px-4 py-3 sm:px-5">
      <div className="grid gap-1">
        <label htmlFor="ss-zone" className="text-xs font-medium text-muted-foreground">Zone</label>
        <Input id="ss-zone" value={zone} onChange={(event) => setZone(event.target.value)} maxLength={40} className="h-9 w-24" placeholder="1A" />
      </div>
      <div className="grid min-w-[220px] flex-1 gap-1 sm:max-w-sm">
        <label htmlFor="ss-numbers" className="text-xs font-medium text-muted-foreground">Substation numbers</label>
        <Input
          id="ss-numbers" value={numbers} autoFocus
          onChange={(event) => { setNumbers(event.target.value); if (error) setError(""); }}
          className="h-9" placeholder="106-108, 110"
          aria-invalid={!!error} aria-describedby={error ? "ss-numbers-error" : undefined}
        />
      </div>
      <Button type="submit" disabled={busy}>
        <Plus className="size-4" /> {busy ? "Adding..." : "Add substations"}
      </Button>
      {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
      {error && <p id="ss-numbers-error" role="alert" className="basis-full text-sm text-destructive">{error}</p>}
    </form>
  );
}

// Substation tracker for one project, laid out like the site's Excel tracker:
// one row per substation, with column groups for doors, window, grating support
// and grating panels. Mount with key={projectId}.
export function SubstationTrackerPanel({ projectId }: { projectId: string }) {
  const [items, setItems] = React.useState<TrackerItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [section, setSection] = React.useState<SubstationSection>("all");
  const [zoneFilter, setZoneFilter] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [rowStates, setRowStates] = React.useState<Record<string, SaveState>>({});
  const router = useRouter();
  const refreshTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  // A new column set starts from its first column.
  React.useEffect(() => { if (scroller.current) scroller.current.scrollLeft = 0; }, [section]);

  React.useEffect(() => {
    let alive = true;
    apiRequest<{ items: TrackerItem[] }>("/api/trackers?projectId=" + encodeURIComponent(projectId))
      .then((result) => { if (alive) setItems(result.items); })
      .catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : "Unable to load tracker."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [projectId]);

  const unsaved = Object.values(rowStates).some((state) => state === "pending" || state === "saving" || state === "error");
  React.useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // Refresh the page's progress bar once edits settle, not on every save.
  const scheduleRefresh = React.useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => router.refresh(), 1500);
  }, [router]);
  React.useEffect(() => () => { if (refreshTimer.current) clearTimeout(refreshTimer.current); }, []);

  const onSaved = React.useCallback((saved: TrackerItem) => {
    setItems((current) => current.map((entry) => entry.id === saved.id ? saved : entry));
    scheduleRefresh();
  }, [scheduleRefresh]);

  const onStateChange = React.useCallback((id: string, state: SaveState) => {
    setRowStates((current) => current[id] === state ? current : { ...current, [id]: state });
  }, []);

  const onDelete = React.useCallback(async (item: TrackerItem) => {
    const name = "substation " + (item.label || item.code);
    if (!window.confirm("Remove " + name + " and everything recorded for it? This cannot be undone.")) return;
    setDeletingId(item.id);
    setError("");
    setNotice("");
    try {
      await apiRequest<{ success: boolean }>("/api/trackers/" + encodeURIComponent(item.id), { method: "DELETE" });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setRowStates((current) => { const copy = { ...current }; delete copy[item.id]; return copy; });
      setNotice("Removed " + name + ".");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't remove " + name + ".");
    } finally { setDeletingId(null); }
  }, [router]);

  function onAdded(next: TrackerItem[], requested: number) {
    const added = next.length - items.length;
    setItems(next);
    setAdding(false);
    setNotice(added === requested
      ? "Added " + added + " substation" + (added === 1 ? "" : "s") + "."
      : "Added " + added + " of " + requested + ". The rest were already in the tracker.");
    router.refresh();
  }

  const zones = [...new Set(items.map((item) => item.locationReference.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const needle = query.trim().toLowerCase();
  const visible = items.filter((item) =>
    (!zoneFilter || item.locationReference.trim() === zoneFilter) &&
    (!needle || item.label.toLowerCase().includes(needle)));
  const groups = section === "all" ? substationGroups : substationGroups.filter((group) => group.section === section);
  const dataWidths = groups.flatMap((group) => group.columns.map((column) => columnWidth[column.kind]));
  const tableWidth = [...LEAD_WIDTHS, ...dataWidths, ACTIONS_WIDTH].reduce((sum, width) => sum + width, 0);

  const details = items.map((item) => normalizeSubstationDetails(item.details));
  const wirSummary = (key: (typeof SUBSTATION_WIR_KEYS)[number]) => details.filter((entry) => isApprovedWir(entry[key])).length;
  const installedAll = details.filter((entry) =>
    ["d1Install", "d2Install", "wInstall", "gsInstall", "gpInstall"].every((key) => (entry[key] as string[]).length > 0)).length;

  return (
    <div className="min-w-0">
      {error && <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">{notice}</p>}

      <section className="surface min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5 sm:px-5">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading tracker...</p>
          ) : (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span><span className="font-semibold tabular-nums text-primary">{items.length}</span> <span className="text-muted-foreground">substation{items.length === 1 ? "" : "s"}</span></span>
              <span><span className="font-semibold tabular-nums text-primary">{installedAll}</span> <span className="text-muted-foreground">fully installed</span></span>
              <span className="text-muted-foreground">WIR approved:</span>
              <span><span className="font-semibold tabular-nums text-primary">{wirSummary("dwWirStatus")}</span> <span className="text-muted-foreground">doors & window</span></span>
              <span><span className="font-semibold tabular-nums text-primary">{wirSummary("gsWirStatus")}</span> <span className="text-muted-foreground">grating support</span></span>
              <span><span className="font-semibold tabular-nums text-primary">{wirSummary("gpWirStatus")}</span> <span className="text-muted-foreground">grating panels</span></span>
            </p>
          )}
          {!adding && items.length > 0 && (
            <Button variant="outline" onClick={() => { setAdding(true); setNotice(""); }}>
              <Plus className="size-4" /> Add substations
            </Button>
          )}
        </div>

        {!loading && (adding || items.length === 0) && (
          <>
            {items.length === 0 && (
              <p className="px-4 pt-4 text-sm text-muted-foreground sm:px-5">
                No substations yet. Add the substations in this job, one row each, the same as the Excel tracker.
              </p>
            )}
            <AddSubstations projectId={projectId} onAdded={onAdded} onCancel={items.length ? () => setAdding(false) : undefined} />
          </>
        )}

        {!loading && items.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 sm:px-5">
              <div role="tablist" aria-label="Show columns" className="inline-flex rounded-lg bg-muted p-0.5">
                {substationSections.map((entry) => (
                  <button
                    key={entry.id} type="button" role="tab" aria-selected={section === entry.id}
                    onClick={() => setSection(entry.id)}
                    className={cn(
                      "h-7 rounded-md px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/30",
                      section === entry.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {zones.length > 1 && (
                  <select
                    aria-label="Filter by zone"
                    value={zoneFilter}
                    onChange={(event) => setZoneFilter(event.target.value)}
                    className="h-8 rounded-lg border border-input bg-card px-2 text-xs"
                  >
                    <option value="">All zones</option>
                    {zones.map((zone) => <option key={zone} value={zone}>Zone {zone}</option>)}
                  </select>
                )}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <input
                    type="search" aria-label="Find substation no."
                    placeholder="Find substation no."
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    className="h-8 w-44 rounded-lg border border-input bg-card pl-7 pr-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20"
                  />
                </div>
              </div>
            </div>

            <div ref={scroller} className="max-h-[75vh] w-full overflow-auto" tabIndex={0} aria-label="Substation tracker table, scrolls both ways">
              <table className="table-fixed border-separate border-spacing-0 text-left text-xs" style={{ width: tableWidth, minWidth: "100%" }}>
                <colgroup>
                  {LEAD_WIDTHS.map((width, index) => <col key={"lead" + index} style={{ width }} />)}
                  {dataWidths.map((width, index) => <col key={index} style={{ width }} />)}
                  {/* No width: this column takes any spare room when few columns are shown. */}
                  <col />
                </colgroup>
                <thead className="sticky top-0 z-20 bg-[var(--table-head)] text-[11px] text-muted-foreground">
                  <tr>
                    <th colSpan={3} scope="colgroup" className="sticky left-0 z-30 border-b border-border bg-[var(--table-head)] px-3 py-2 text-left font-semibold uppercase tracking-[0.06em] shadow-[inset_-1px_0_0_var(--border)]">
                      Substation
                    </th>
                    {groups.map((group) => (
                      <th key={group.id} colSpan={group.columns.length} scope="colgroup"
                        className="border-b border-l border-border px-2 py-2 text-left text-xs font-semibold text-primary">
                        {/* Stays in view while the group is scrolled past the frozen columns. */}
                        <span className="sticky left-[228px] whitespace-nowrap">{group.label}</span>
                      </th>
                    ))}
                    <th className="border-b border-l border-border" aria-hidden="true" />
                  </tr>
                  <tr className="align-bottom font-medium">
                    <th scope="col" className="sticky left-0 z-30 border-b border-border bg-[var(--table-head)] px-2 py-2 text-center">#</th>
                    <th scope="col" className="sticky left-[44px] z-30 border-b border-border bg-[var(--table-head)] px-2 py-2 text-center">Zone</th>
                    <th scope="col" className="sticky left-[108px] z-30 border-b border-border bg-[var(--table-head)] px-2 py-2 shadow-[inset_-1px_0_0_var(--border)]">No.</th>
                    {groups.map((group) => group.columns.map((column, index) => (
                      <th key={column.key} scope="col"
                        className={cn("border-b border-border px-2.5 py-2 leading-4",
                          index === 0 && "border-l", column.kind === "check" && "text-center")}>
                        {column.label}
                      </th>
                    )))}
                    <th scope="col" className="border-b border-l border-border px-1 py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="[&>tr>td]:border-b [&>tr>td]:border-border">
                  {visible.map((item) => (
                    <SubstationRow
                      key={item.id}
                      item={item}
                      index={items.indexOf(item)}
                      groups={groups}
                      onSaved={onSaved}
                      onStateChange={onStateChange}
                      onDelete={onDelete}
                      deleting={deletingId === item.id}
                    />
                  ))}
                </tbody>
              </table>
              {visible.length === 0 && (
                <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-muted-foreground">
                  No substations match.
                  <Button size="sm" variant="ghost" onClick={() => { setZoneFilter(""); setQuery(""); }}>
                    <X className="size-3.5" /> Clear filters
                  </Button>
                </div>
              )}
            </div>
            <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground sm:px-5">
              Changes save automatically. WIR status: UR under review, A approved, B approved as noted, C rejected. A cell can hold more than one date for re-measurements, re-issued drawings or partial deliveries.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
