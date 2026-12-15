"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ClipboardList, Columns3, Download, Eye, Pencil, Plus, Search, X } from "lucide-react";
import { PopoverPanel, usePopover } from "@/components/ui/popover-menu";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { ImportExcelDialog, type ImportResult } from "@/components/import-excel-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePagination } from "@/components/ui/table-pagination";
import { SortableTableHead, type TableSortDirection } from "@/components/ui/sortable-table-head";
import { compareTableValues } from "@/lib/table-sort";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import type { CatalogKind } from "@/lib/catalog";
import { catalogConfigs, editableCatalogFields, emptyCatalogDraft } from "@/lib/catalog-config";
import { apiRequest } from "@/lib/http";
import { StatusBadge } from "@/components/ui/status-badge";
import { displayPersonName } from "@/lib/utils";

type CatalogRow = { id: string; [key: string]: unknown };

// The Projects table shows only projectColumnOrder. SO No, Rev, Description, Contract value and
// Payment terms stay in the database, the form and Excel; hiding them is a display decision only.

// Directory-only header names. The form and Excel import/export keep the full field labels.
const projectTableLabels: Record<string, string> = {
  jobNo: "Job No.", name: "Project", clientName: "Client", mainCategory: "Category",
  subCategory: "Sub category", projectInCharge: "In charge",
};

// Projects table column order: identity first, then who it's for, what kind, and where it stands.
const projectColumnOrder = ["jobNo", "name", "clientName", "subCategory", "mainCategory", "status", "projectInCharge"];

// Columns that can't be hidden, and the ones hidden until someone turns them on.
const lockedProjectColumns = new Set(["jobNo", "name"]);
const defaultHiddenProjectColumns = new Set(["mainCategory"]);
const PROJECT_COLUMNS_KEY = "projects-columns";

// Fixed column widths in px. Project name has none, so it takes all the room the others leave.
const projectColumnWidth: Record<string, number> = {
  jobNo: 176, clientName: 210, mainCategory: 140, subCategory: 140, status: 128, projectInCharge: 140,
};
const PROJECT_ACTIONS_WIDTH = 92;
const PROJECT_NAME_MIN_WIDTH = 260;

function readHiddenProjectColumns(): Set<string> {
  try {
    const stored = window.localStorage.getItem(PROJECT_COLUMNS_KEY);
    if (stored) return new Set((JSON.parse(stored) as string[]).filter((key) => !lockedProjectColumns.has(key)));
  } catch { /* storage unavailable or malformed: use the defaults */ }
  return new Set(defaultHiddenProjectColumns);
}

// Quick filters shown next to the search box on the Projects directory.
const projectFilters = [
  { key: "status", label: "Status", all: "All statuses" },
  { key: "mainCategory", label: "Main category", all: "All categories" },
  { key: "projectInCharge", label: "In charge", all: "Everyone" },
] as const;
type ProjectFilterKey = (typeof projectFilters)[number]["key"];
const EMPTY_FILTER = "__empty__";

// What an empty project cell says, so blank rows don't look broken.
const projectEmptyLabel: Record<string, string> = {
  status: "No status",
  projectInCharge: "Unassigned",
};


function filterValue(record: CatalogRow, key: string) {
  const value = getValue(record, key).trim();
  return key === "projectInCharge" ? displayPersonName(value) : value;
}
const stickyProjectColumn = "jobNo";
const stickyEdgeShadow = "shadow-[inset_-1px_0_0_var(--border)]";

// Small muted caps in the body font, sticky so headings stay visible while scrolling.
const headClass =
  "sticky top-0 z-20 h-10 whitespace-nowrap bg-[var(--table-head)] px-4 py-2 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]";

// Quick row actions: shown on hover or keyboard focus, always shown on touch screens.
const hoverActionsClass =
  "flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

function getValue(record: CatalogRow, key: string): string {
  const value = record[key];
  return value === null || value === undefined ? "" : String(value);
}

export function CatalogPage({ kind }: { kind: CatalogKind }) {
  // useSearchParams needs a Suspense boundary so the page can still prerender.
  return (
    <React.Suspense fallback={null}>
      <CatalogPageContent kind={kind} />
    </React.Suspense>
  );
}

function CatalogPageContent({ kind }: { kind: CatalogKind }) {
  const config = catalogConfigs[kind];
  const searchParams = useSearchParams();
  // /projects?client=Name opens the directory filtered to one client (linked from Client Name and the Clients page).
  const clientFilter = kind === "projects" ? (searchParams.get("client") ?? "").trim() : "";
  const [exporting, setExporting] = React.useState(false);
  const formFields = editableCatalogFields(kind);
  const router = useRouter();
  const [records, setRecords] = React.useState<CatalogRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [filters, setFilters] = React.useState<Partial<Record<ProjectFilterKey, string>>>({});
  const [page, setPage] = React.useState(1);
  // Hidden project columns are remembered per browser. Read after mount so server and client HTML match.
  const [hiddenColumns, setHiddenColumns] = React.useState<Set<string>>(() => new Set(defaultHiddenProjectColumns));
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from localStorage after hydration
    if (kind === "projects") setHiddenColumns(readHiddenProjectColumns());
  }, [kind]);
  function toggleColumn(key: string) {
    setHiddenColumns((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { window.localStorage.setItem(PROJECT_COLUMNS_KEY, JSON.stringify([...next])); } catch { /* storage unavailable */ }
      return next;
    });
  }
  const [pageSize, setPageSize] = React.useState(10);
  const [sort, setSort] = React.useState<{ key: string; direction: TableSortDirection }>(() => ({
    key: kind === "equipments" ? "fleet" : "name",
    direction: "asc",
  }));
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [formError, setFormError] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<CatalogRow | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Record<string, string>>(() => emptyCatalogDraft(kind));

  const loadRecords = React.useCallback(async () => {
    const result = await apiRequest<CatalogRow[]>("/api/" + kind);
    setRecords(result);
    setError("");
  }, [kind]);

  React.useEffect(() => {
    let alive = true;
    apiRequest<CatalogRow[]>("/api/" + kind)
      .then((items) => { if (alive) setRecords(items); })
      .catch((cause: unknown) => {
        if (alive) setError(cause instanceof Error ? cause.message : "Unable to load records.");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [kind]);

  const activeFilters = kind === "projects"
    ? projectFilters.filter((filter) => filters[filter.key])
    : [];
  const filterOptions = React.useMemo(() => {
    const options: Partial<Record<ProjectFilterKey, { values: string[]; hasEmpty: boolean }>> = {};
    if (kind !== "projects") return options;
    for (const filter of projectFilters) {
      const values = new Set<string>();
      let hasEmpty = false;
      for (const record of records) {
        const value = filterValue(record, filter.key);
        if (value) values.add(value); else hasEmpty = true;
      }
      options[filter.key] = {
        values: [...values].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
        hasEmpty,
      };
    }
    return options;
  }, [kind, records]);

  const matches = records
    .filter((record) =>
      !query.trim() || config.fields.some(
        (field) => getValue(record, field.key).toLowerCase().includes(query.trim().toLowerCase())
      )
    )
    .filter((record) => !clientFilter ||
      getValue(record, "clientName").trim().toLowerCase() === clientFilter.toLowerCase())
    .filter((record) => activeFilters.every((filter) => {
      const wanted = filters[filter.key];
      const value = filterValue(record, filter.key);
      return wanted === EMPTY_FILTER ? value === "" : value.toLowerCase() === wanted!.toLowerCase();
    }))
    .sort((a, b) => {
      const isRate = config.fields.find((field) => field.key === sort.key)?.type === "number";
      const aValue = getValue(a, sort.key);
      const bValue = getValue(b, sort.key);
      const primary = isRate
        ? compareTableValues(aValue === "" ? null : Number(aValue), bValue === "" ? null : Number(bValue), sort.direction)
        : compareTableValues(aValue, bValue, sort.direction);
      return primary ||
        compareTableValues(getValue(a, "name") || getValue(a, "fleet") || getValue(a, "description"),
          getValue(b, "name") || getValue(b, "fleet") || getValue(b, "description"), "asc") ||
        compareTableValues(a.id, b.id, "asc");
    });
  const visibleFields = kind === "projects"
    ? projectColumnOrder
        .filter((key) => !hiddenColumns.has(key))
        .map((key) => config.fields.find((field) => field.key === key)!)
        .filter(Boolean)
    : config.fields;
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = matches.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function sortBy(key: string) {
    setSort((previous) => ({
      key,
      direction: previous.key === key && previous.direction === "asc" ? "desc" : "asc",
    }));
    setPage(1);
  }

  function addNew() {
    setEditingId(null);
    setDraft(emptyCatalogDraft(kind));
    setFormError("");
    setDialogOpen(true);
  }

  function edit(record: CatalogRow) {
    setEditingId(record.id);
    setDraft(Object.fromEntries(formFields.map((field) => [field.key, getValue(record, field.key)])));
    setFormError("");
    setDialogOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError("");

    const payload: Record<string, string> = {};
    for (const field of formFields) payload[field.key] = (draft[field.key] ?? "").trim();

    try {
      const record = await apiRequest<CatalogRow>(
        "/api/" + kind + (editingId ? "/" + encodeURIComponent(editingId) : ""),
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      setRecords((current) => {
        const updated = editingId
          ? current.map((item) => item.id === editingId ? record : item)
          : [...current, record];
        const sortKey = kind === "equipments" ? "fleet" : "name";
        return [...updated].sort((a, b) => getValue(a, sortKey).localeCompare(getValue(b, sortKey)));
      });
      setError("");
      setNotice("");
      setDialogOpen(false);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Unable to save record.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    const id = deleteTarget.id;
    setDeleting(true);
    setDeleteError("");
    try {
      await apiRequest<{ success: true }>("/api/" + kind + "/" + encodeURIComponent(id), {
        method: "DELETE",
      });
      setRecords((current) => current.filter((item) => item.id !== id));
      setError("");
      setDeleteTarget(null);
      setNotice(config.singular + " deleted.");
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : "Unable to delete record.");
    } finally {
      setDeleting(false);
    }
  }

  async function exportExcel() {
    if (exporting || matches.length === 0) return;
    setExporting(true);
    try {
      const { exportCatalogRows } = await import("@/lib/import-excel");
      const stamp = new Date().toISOString().slice(0, 10);
      const filtered = query.trim() || activeFilters.length > 0 || clientFilter;
      await exportCatalogRows(kind, matches, kind + (filtered ? "-filtered" : "") + "-" + stamp + ".xlsx");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to export to Excel.");
    } finally {
      setExporting(false);
    }
  }

  async function onImported(result: ImportResult) {
    setNotice(kind === "clients"
      ? "Excel import complete: " + result.created + " new " + (result.created === 1 ? "client" : "clients") +
        " added, " + result.skipped + " already listed or blank."
      : "Excel import complete: " + result.created + " of " + result.total + " rows added, including any duplicates.");
    try {
      await loadRecords();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Imported records, but unable to reload the table.");
    }
  }

  return (
    <main className="page">
      <PageHeader title={config.title} actions={<>
          <ImportExcelDialog kind={kind} onImported={onImported} />
          {kind === "projects" && (
            <Button
              type="button"
              variant="outline"
              onClick={exportExcel}
              disabled={exporting || loading || matches.length === 0}
              title={"Download the " + matches.length + " " + (matches.length === 1 ? "project" : "projects") + " the table shows"}
            >
              <Download /> {exporting ? "Exporting…" : "Export Excel"}
            </Button>
          )}
          <Button onClick={addNew}>
            <Plus /> Add {config.singular.toLowerCase()}
          </Button>
      </>} />
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mb-4 text-sm text-foreground">{notice}</p>}
      <section className="min-w-0 surface">
        <div className="flex flex-col gap-2 border-b border-border px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:px-4">
          <div className="relative w-full min-w-0 sm:w-[260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              aria-label={"Search " + config.title.toLowerCase()}
              value={query}
              placeholder={"Search " + config.title.toLowerCase() + "..."}
              onChange={(event) => { setQuery(event.target.value); setPage(1); }}
            />
          </div>
          {kind === "projects" && projectFilters.map((filter) => {
            const options = filterOptions[filter.key];
            return (
              <select
                key={filter.key}
                aria-label={"Filter by " + filter.label.toLowerCase()}
                value={filters[filter.key] ?? ""}
                onChange={(event) => {
                  const value = event.target.value;
                  setFilters((current) => ({ ...current, [filter.key]: value || undefined }));
                  setPage(1);
                }}
                className={"h-9 w-full min-w-0 rounded-lg border bg-card pl-3 text-sm sm:w-[160px] " +
                  (filters[filter.key] ? "border-brand text-foreground" : "border-input text-muted-foreground")}
              >
                <option value="">{filter.all}</option>
                {options?.values.map((value) => <option key={value} value={value}>{value}</option>)}
                {options?.hasEmpty && (
                  <option value={EMPTY_FILTER}>{projectEmptyLabel[filter.key] ?? "Not set"}</option>
                )}
              </select>
            );
          })}
          {clientFilter && (
            <span className="inline-flex h-9 max-w-full items-center gap-1 self-start rounded-lg border border-brand bg-accent pl-3 pr-1 text-sm text-foreground sm:self-auto">
              <span className="truncate"><span className="text-muted-foreground">Client:</span> {clientFilter}</span>
              <Link
                href="/projects"
                aria-label={"Remove client filter " + clientFilter}
                title="Show all clients"
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </span>
          )}
          {activeFilters.length > 0 && (
            <Button type="button" variant="ghost" className="h-9 self-start px-2.5 text-muted-foreground sm:self-auto" onClick={() => { setFilters({}); setPage(1); }}>
              <X aria-hidden="true" /> Clear
            </Button>
          )}
          <div className="flex items-center justify-between gap-2 sm:ml-auto">
            <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
              {(query.trim() || activeFilters.length > 0 || clientFilter)
                ? matches.length + " of " + records.length
                : matches.length + " " + (matches.length === 1 ? config.singular.toLowerCase() : config.title.toLowerCase())}
            </p>
            {kind === "projects" && (
              <ColumnPicker
                columns={projectColumnOrder.map((key) => ({
                  key, label: projectTableLabels[key] ?? config.fields.find((field) => field.key === key)?.label ?? key,
                }))}
                hidden={hiddenColumns}
                onToggle={toggleColumn}
              />
            )}
          </div>
        </div>
        <p className="px-3 py-2 text-xs text-muted-foreground sm:hidden">
          Scroll the table sideways to view all columns.
        </p>
        <Table
          style={kind === "projects" ? {
            minWidth: visibleFields.reduce((sum, field) => sum + (projectColumnWidth[field.key] ?? 0), 0) +
              PROJECT_NAME_MIN_WIDTH + PROJECT_ACTIONS_WIDTH,
          } : undefined}
          className={kind === "projects"
            ? "table-fixed"
            : kind === "equipments" ? "min-w-[760px] table-auto"
              : kind === "clients" ? "min-w-[480px] table-auto" : "min-w-[960px] table-auto"}
          containerClassName={kind === "projects" ? "max-h-[calc(100dvh-15rem)] overflow-y-auto" : undefined}
        >
          <TableHeader className="bg-[var(--table-head)]">
            <TableRow className="h-10">
              {visibleFields.map((field) => (
                <SortableTableHead
                  key={field.key}
                  label={(kind === "projects" ? projectTableLabels[field.key] : undefined) ?? field.label}
                  direction={sort.key === field.key ? sort.direction : undefined}
                  onSort={() => sortBy(field.key)}
                  style={kind === "projects" && projectColumnWidth[field.key] ? { width: projectColumnWidth[field.key] } : undefined}
                  className={headClass + " " + (kind === "projects"
                    ? "px-3" +
                      (field.key === stickyProjectColumn
                        ? " left-0 z-30 shadow-[inset_-1px_0_0_var(--border),inset_0_-1px_0_var(--border)]"
                        : "")
                    : ["name", "clientName", "description", "remarks"].includes(field.key)
                      ? "min-w-[220px]"
                      : "min-w-[116px]")}
                />
              ))}
              <TableHead
                style={kind === "projects" ? { width: PROJECT_ACTIONS_WIDTH } : undefined}
                className={headClass + (kind === "projects" ? "" : " w-[78px] min-w-[78px]") + " text-right"}
              >
                <span className={kind === "projects" ? "sr-only" : undefined}>Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!loading && visibleRows.map((record) => {
              const projectHref = kind === "projects" ? "/projects/" + encodeURIComponent(record.id) : undefined;
              const itemName = getValue(record, "name") || getValue(record, "fleet") || getValue(record, "description") || record.id;
              return (
              <TableRow
                key={record.id}
                className={"group " + (projectHref ? "h-10 cursor-pointer" : "h-9")}
                onClick={projectHref ? (event) => {
                  const target = event.target as HTMLElement;
                  // Let links, buttons and the actions menu handle their own clicks,
                  // and don't navigate when the user is selecting text.
                  if (target.closest("a, button, input, select, [role='menu']")) return;
                  if (window.getSelection()?.toString()) return;
                  router.push(projectHref);
                } : undefined}
              >
                {visibleFields.map((field) => {
                  const value = getValue(record, field.key);
                  return (
                  <TableCell
                    key={field.key}
                    className={"py-1" +
                      (kind === "projects"
                        ? " px-3 align-middle text-sm leading-5 text-muted-foreground [overflow-wrap:normal]" +
                          (field.key === stickyProjectColumn
                            ? " sticky left-0 z-10 bg-card transition-colors duration-150 group-hover:bg-[var(--table-hover)] " + stickyEdgeShadow
                            : "")
                        : " min-w-[116px] max-w-[360px] px-4 align-middle text-sm leading-5 text-muted-foreground")}
                    title={value}
                  >
                    {kind === "projects" ? (
                      field.key === "name" ? (
                        <Link
                          href={projectHref!}
                          className="block truncate font-medium text-foreground underline-offset-2 hover:underline"
                        >
                          {value || "—"}
                        </Link>
                      ) : !value.trim() ? (
                        <span className="text-xs text-muted-foreground">{projectEmptyLabel[field.key] ?? "Not set"}</span>
                      ) : field.key === "status" ? (
                        <StatusBadge status={value} />
                      ) : field.key === "jobNo" || field.key === "soNo" ? (
                        <span className="block truncate font-mono text-[13px] text-steel">{value}</span>
                      ) : field.key === "clientName" ? (
                        <Link
                          href={"/projects?client=" + encodeURIComponent(value.trim())}
                          title={"Show all projects for " + value}
                          className="block truncate underline-offset-2 hover:text-foreground hover:underline"
                        >
                          {value}
                        </Link>
                      ) : field.key === "projectInCharge" ? (
                        <span className="block truncate text-foreground">{displayPersonName(value)}</span>
                      ) : (
                        <span className="block truncate">{value}</span>
                      )
                    ) : kind === "clients" && field.key === "name" && value ? (
                      <Link
                        href={"/projects?client=" + encodeURIComponent(value.trim())}
                        title={"Show projects for " + value}
                        className="block max-w-[340px] truncate font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {value}
                      </Link>
                    ) : (
                      <span className="block max-w-[340px] truncate">
                        {kind === "equipments" && ["ratePerDay", "ratePerHour"].includes(field.key) &&
                        value !== "" && Number.isFinite(Number(value))
                          ? Number(value).toLocaleString("en-AE", {
                              minimumFractionDigits: 2, maximumFractionDigits: 2,
                            })
                          : value || "—"}
                      </span>
                    )}
                  </TableCell>
                  );
                })}
                <TableCell className="py-1 px-3 align-middle">
                  <div className="flex items-center justify-end gap-0.5">
                    {projectHref && (
                      <div className={hoverActionsClass}>
                        <Button asChild variant="ghost" size="icon-sm" className="size-7">
                          <Link href={projectHref} title={"View " + itemName} aria-label={"View " + itemName}>
                            <Eye aria-hidden="true" className="size-4" />
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-7"
                          title={"Edit " + itemName}
                          aria-label={"Edit " + itemName}
                          onClick={() => edit(record)}
                        >
                          <Pencil aria-hidden="true" className="size-4" />
                        </Button>
                      </div>
                    )}
                    <RowActionsMenu
                      itemName={itemName}
                      viewHref={projectHref}
                      onEdit={() => edit(record)}
                      onDelete={() => { setDeleteTarget(record); setDeleteError(""); }}
                    />
                  </div>
                </TableCell>
              </TableRow>
              );
            })}
            {(loading || matches.length === 0) && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={visibleFields.length + 1} className="py-16 text-center">
                  <div className="mx-auto flex flex-col items-center text-muted-foreground">
                    <ClipboardList className="mb-3 size-6" />
                    <p className="text-sm">
                      {loading ? "Loading records..." : query ? "No matching records" : "No records yet"}
                    </p>
                    {!loading && !query && <p className="mt-1 text-xs">Use Add {config.singular} or Import Excel to get started.</p>}
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <TablePagination
          total={matches.length}
          page={currentPage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          disabled={loading}
        />
      </section>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteTarget(null);
            setDeleteError("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {config.singular.toLowerCase()}</DialogTitle>
            <DialogDescription>
              Delete {deleteTarget && (
                getValue(deleteTarget, "name") || getValue(deleteTarget, "fleet") || getValue(deleteTarget, "description") || deleteTarget.id
              )}? This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={deleting} onClick={confirmDelete}>
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={(next) => { if (!saving) setDialogOpen(next); }}>
        <DialogContent className="sm:max-w-[720px]">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit" : "Add"} {config.singular.toLowerCase()}</DialogTitle>
            <DialogDescription>
              {editingId
                ? kind === "clients" ? "Renaming a client also renames it on its projects." : "Update the existing record."
                : kind === "clients" ? "Add a client that projects can use." : "Create a record that can be used in schedules."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            {formFields.map((field) => {
              const isLong = ["descriptions", "paymentTerms", "remarks"].includes(field.key);
              return (
                <div key={field.key} className={"space-y-2 " + (isLong ? "sm:col-span-2" : "")}>
                  <Label htmlFor={field.key}>{field.label}{field.required ? " *" : ""}</Label>
                  {isLong ? (
                    <Textarea
                      id={field.key}
                      value={draft[field.key] ?? ""}
                      maxLength={5000}
                      placeholder={field.placeholder}
                      rows={2}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, [field.key]: event.target.value }))
                      }
                    />
                  ) : (
                    <Input
                      id={field.key}
                      type={field.type ?? "text"}
                      value={draft[field.key] ?? ""}
                      required={field.required}
                      min={field.type === "number" ? 0 : undefined}
                      step={field.type === "number" ? "0.01" : undefined}
                      maxLength={field.type === "number" ? undefined : 200}
                      placeholder={field.placeholder}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, [field.key]: event.target.value }))
                      }
                    />
                  )}
                </div>
              );
            })}
            {formError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{formError}</p>}
            <div className="sm:col-span-2">
              <DialogFooter>
                <Button type="button" variant="outline" disabled={saving} onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : editingId ? "Save changes" : "Add " + config.singular}
                </Button>
              </DialogFooter>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}

/** "Columns" button with a checklist of table columns. Locked columns can't be turned off. */
function ColumnPicker({ columns, hidden, onToggle }: {
  columns: { key: string; label: string }[]; hidden: Set<string>; onToggle: (key: string) => void;
}) {
  const { open, setOpen, triggerRef, panelRef } = usePopover();
  return (
    <div className="relative">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        className="h-9"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Columns3 aria-hidden="true" /> Columns
      </Button>
      {open && (
        <PopoverPanel panelRef={panelRef} role="menu" aria-label="Visible columns" className="w-52 p-1">
          {columns.map((column) => {
            const locked = lockedProjectColumns.has(column.key);
            const visible = !hidden.has(column.key);
            return (
              <button
                key={column.key}
                type="button"
                role="menuitemcheckbox"
                aria-checked={visible}
                disabled={locked}
                onClick={() => onToggle(column.key)}
                className="flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent"
              >
                <span className={"flex size-4 items-center justify-center rounded border " +
                  (visible ? "border-brand bg-brand text-white" : "border-input")}>
                  {visible && <Check className="size-3" aria-hidden="true" />}
                </span>
                <span className="flex-1">{column.label}</span>
                {locked && <span className="text-[11px]">Always</span>}
              </button>
            );
          })}
        </PopoverPanel>
      )}
    </div>
  );
}
