// Substation tracker: one row per substation (zone + substation no.), with the
// same column groups as the site's Excel tracker. Row data lives in the
// ProjectTrackerItem.details JSON column.

export const substationWirStatuses = ["", "UR", "A", "B", "C"] as const;
export type SubstationWirStatus = (typeof substationWirStatuses)[number];

export const substationWirStatusLabels: Record<SubstationWirStatus, string> = {
  "": "-",
  UR: "UR · Under review",
  A: "A · Approved",
  B: "B · Approved as noted",
  C: "C · Rejected",
};

export type SubstationColumnKind = "date" | "text" | "check" | "status" | "remarks";

export type SubstationColumn = {
  key: string;
  label: string;
  kind: SubstationColumnKind;
  // Counts toward progress when filled (a date) or approved (a WIR status).
  milestone?: boolean;
};

export type SubstationGroup = {
  id: "site" | "d1" | "d2" | "window" | "gs" | "gp";
  label: string;
  section: "doors" | "gs" | "gp";
  columns: SubstationColumn[];
};

export const substationGroups: SubstationGroup[] = [
  {
    id: "site", label: "Site measurement (doors & window)", section: "doors",
    columns: [
      { key: "siteDoorDone", label: "Door", kind: "check" },
      { key: "siteWindowDone", label: "Window", kind: "check" },
      { key: "siteEmailDate", label: "Email date", kind: "date", milestone: true },
    ],
  },
  {
    id: "d1", label: "Door D1 · 3000 × 3000 mm", section: "doors",
    columns: [
      { key: "d1Drawing", label: "Drawing to production", kind: "date", milestone: true },
      { key: "d1DnNo", label: "DN no.", kind: "text" },
      { key: "d1Delivery", label: "Delivery date", kind: "date", milestone: true },
      { key: "d1Install", label: "Installation", kind: "date", milestone: true },
    ],
  },
  {
    id: "d2", label: "Door D2 · 3000 × 2300 mm", section: "doors",
    columns: [
      { key: "d2Drawing", label: "Drawing to production", kind: "date", milestone: true },
      { key: "d2DnNo", label: "DN no.", kind: "text" },
      { key: "d2Delivery", label: "Delivery date", kind: "date", milestone: true },
      { key: "d2Install", label: "Installation", kind: "date", milestone: true },
    ],
  },
  {
    id: "window", label: "Window · 2800 × 1500 mm", section: "doors",
    columns: [
      { key: "wDrawing", label: "Drawing to production", kind: "date", milestone: true },
      { key: "wDnNo", label: "DN no.", kind: "text" },
      { key: "wDelivery", label: "Delivery date", kind: "date", milestone: true },
      { key: "wInstall", label: "Installation", kind: "date", milestone: true },
      { key: "dwWirNo", label: "WIR no.", kind: "text" },
      { key: "dwWirStatus", label: "WIR status", kind: "status", milestone: true },
      { key: "dwRemarks", label: "Remarks", kind: "remarks" },
    ],
  },
  {
    id: "gs", label: "Grating support", section: "gs",
    columns: [
      { key: "gsSite", label: "Site measurement", kind: "date", milestone: true },
      { key: "gsDrawing", label: "Drawing to production", kind: "date", milestone: true },
      { key: "gsDnNo", label: "DN no.", kind: "text" },
      { key: "gsDelivery", label: "Delivery date", kind: "date", milestone: true },
      { key: "gsInstall", label: "Installation", kind: "date", milestone: true },
      { key: "gsWirNo", label: "WIR no.", kind: "text" },
      { key: "gsWirStatus", label: "WIR status", kind: "status", milestone: true },
      { key: "gsRemarks", label: "Remarks", kind: "remarks" },
    ],
  },
  {
    id: "gp", label: "Grating panels", section: "gp",
    columns: [
      { key: "gpSite", label: "Site measurement", kind: "date", milestone: true },
      { key: "gpDrawing", label: "Drawing to production", kind: "date", milestone: true },
      { key: "gpFabrication", label: "Fabrication", kind: "date" },
      { key: "gpDnNo", label: "DN no.", kind: "text" },
      { key: "gpDelivery", label: "Delivery date", kind: "date", milestone: true },
      { key: "gpInstall", label: "Installation", kind: "date", milestone: true },
      { key: "gpWirNo", label: "WIR no.", kind: "text" },
      { key: "gpWirStatus", label: "WIR status", kind: "status", milestone: true },
      { key: "gpRemarks", label: "Remarks", kind: "remarks" },
    ],
  },
];

export const substationSections = [
  { id: "all", label: "All" },
  { id: "doors", label: "Doors & window" },
  { id: "gs", label: "Grating support" },
  { id: "gp", label: "Grating panels" },
] as const;
export type SubstationSection = (typeof substationSections)[number]["id"];

export const substationColumns = substationGroups.flatMap((group) => group.columns);
export const SUBSTATION_MILESTONES = substationColumns.filter((column) => column.milestone).length;
export const SUBSTATION_WIR_KEYS = ["dwWirStatus", "gsWirStatus", "gpWirStatus"] as const;

// Dates are lists: a cell can hold a re-measurement, a re-issued drawing or a
// partial delivery, as the Excel sheet does with two dates in one cell.
export type SubstationValue = string | string[] | boolean;
export type SubstationDetails = Record<string, SubstationValue>;

export const MAX_DATES_PER_CELL = 4;

export function emptyValue(kind: SubstationColumnKind): SubstationValue {
  if (kind === "date") return [];
  if (kind === "check") return false;
  return "";
}

// Lenient read of whatever is stored, filling in missing or malformed keys.
export function normalizeSubstationDetails(raw: unknown): SubstationDetails {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const result: SubstationDetails = {};
  for (const column of substationColumns) {
    const value = source[column.key];
    if (column.kind === "date") {
      result[column.key] = Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === "string" && entry !== "").slice(0, MAX_DATES_PER_CELL)
        : [];
    } else if (column.kind === "check") {
      result[column.key] = value === true;
    } else if (column.kind === "status") {
      result[column.key] = (substationWirStatuses as readonly string[]).includes(value as string) ? value as string : "";
    } else {
      result[column.key] = typeof value === "string" ? value : "";
    }
  }
  return result;
}

export function isApprovedWir(status: unknown) {
  return status === "A" || status === "B";
}

export function substationProgress(details: SubstationDetails) {
  let done = 0;
  for (const column of substationColumns) {
    if (!column.milestone) continue;
    const value = details[column.key];
    if (column.kind === "status" ? isApprovedWir(value) : Array.isArray(value) && value.length > 0) done += 1;
  }
  return done;
}

// Summary WIR status, kept in ProjectTrackerItem.wirStatus so notifications and
// filters that read that column keep working.
export function substationSummaryWirStatus(details: SubstationDetails) {
  const statuses = SUBSTATION_WIR_KEYS.map((key) => details[key]);
  if (statuses.includes("C")) return "Rejected";
  if (statuses.every(isApprovedWir)) return "Approved";
  if (statuses.some((status) => status !== "")) return "Submitted";
  return "Not submitted";
}

// "106-108, 110" -> ["106", "107", "108", "110"]
export function parseSubstationNumbers(input: string): string[] | null {
  const result: string[] = [];
  for (const part of input.split(/[,\s;]+/).map((entry) => entry.trim()).filter(Boolean)) {
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])];
      if (to < from || to - from > 200) return null;
      for (let number = from; number <= to; number += 1) result.push(String(number));
    } else if (/^[A-Za-z0-9./-]{1,40}$/.test(part)) {
      result.push(part);
    } else {
      return null;
    }
  }
  return [...new Set(result)];
}

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-07-04" -> "04-Jul-26", the format the Excel tracker uses.
export function shortDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  return match[3] + "-" + monthNames[Number(match[2]) - 1] + "-" + match[1].slice(2);
}
