// Substation tracker: one row per substation (zone + substation no.). Each
// component (doors, window, grating support, grating panels) has a site
// measurement, drawing, delivery and installation date plus remarks. Row data
// lives in the ProjectTrackerItem.details JSON column.

// Every component group has the same five columns: four dates and remarks.
export const substationStages = [
  { suffix: "Site", label: "Site measurement" },
  { suffix: "Drawing", label: "Drawing date" },
  { suffix: "Delivery", label: "Delivery date" },
  { suffix: "Install", label: "Installation date" },
] as const;

export type SubstationColumnKind = "date" | "remarks";

export type SubstationColumn = {
  key: string;
  label: string;
  kind: SubstationColumnKind;
};

export type SubstationGroupId = "d1" | "d2" | "w" | "gs" | "gp";

export type SubstationGroup = {
  id: SubstationGroupId;
  label: string;
  short: string;
  columns: SubstationColumn[];
};

function group(id: SubstationGroupId, label: string, short: string): SubstationGroup {
  return {
    id, label, short,
    columns: [
      ...substationStages.map((stage) => ({ key: id + stage.suffix, label: stage.label, kind: "date" as const })),
      { key: id + "Remarks", label: "Remarks", kind: "remarks" as const },
    ],
  };
}

export const substationGroups: SubstationGroup[] = [
  group("d1", "Door D1 · 3000 × 3000 mm", "Door D1"),
  group("d2", "Door D2 · 3000 × 2300 mm", "Door D2"),
  group("w", "Window · 2800 × 1500 mm", "Window"),
  group("gs", "Grating support", "Grating support"),
  group("gp", "Grating panels", "Grating panels"),
];

export const substationSections = [
  { id: "all", label: "All" },
  ...substationGroups.map((entry) => ({ id: entry.id, label: entry.short })),
] as const satisfies readonly { id: string; label: string }[];
export type SubstationSection = "all" | SubstationGroupId;

export const substationColumns = substationGroups.flatMap((entry) => entry.columns);
export const SUBSTATION_MILESTONES = substationColumns.filter((column) => column.kind === "date").length;
export const substationInstallKeys = substationGroups.map((entry) => entry.id + "Install");

export type SubstationDetails = Record<string, string>;

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

// Rows saved by the first version of this tracker used other keys and kept
// dates as lists. Read those as the first date of the list.
const legacyKeys: Record<string, string[]> = {
  d1Site: ["siteEmailDate"], d2Site: ["siteEmailDate"], wSite: ["siteEmailDate"],
  wDrawing: ["wDrawing"], wDelivery: ["wDelivery"], wInstall: ["wInstall"], wRemarks: ["dwRemarks"],
};

function firstDate(value: unknown) {
  const entry = Array.isArray(value) ? value[0] : value;
  return typeof entry === "string" && isoDate.test(entry) ? entry : "";
}

// Lenient read of whatever is stored, filling in missing or malformed keys.
export function normalizeSubstationDetails(raw: unknown): SubstationDetails {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const result: SubstationDetails = {};
  for (const column of substationColumns) {
    const candidates = [source[column.key], ...(legacyKeys[column.key] ?? []).map((key) => source[key])];
    if (column.kind === "date") {
      result[column.key] = candidates.map(firstDate).find(Boolean) ?? "";
    } else {
      result[column.key] = candidates.find((value): value is string => typeof value === "string" && value !== "") ?? "";
    }
  }
  return result;
}

export function substationProgress(details: SubstationDetails) {
  return substationColumns.filter((column) => column.kind === "date" && details[column.key]).length;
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
