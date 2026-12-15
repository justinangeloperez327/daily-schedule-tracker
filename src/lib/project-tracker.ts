import { SUBSTATION_MILESTONES, normalizeSubstationDetails, substationProgress } from "@/lib/substation-tracker";

export const trackerTypes = ["substation", "bus_shelter", "guardrail"] as const;
export type TrackerType = (typeof trackerTypes)[number];

export const trackerTypeLabels: Record<TrackerType, string> = {
  substation: "Substation",
  bus_shelter: "Bus Shelters",
  guardrail: "Guardrail",
};

export const wirStatuses = ["Not submitted", "Submitted", "Approved", "Rejected", "Revise and resubmit", "Not applicable"] as const;
export type WirStatus = (typeof wirStatuses)[number];

export const milestones = [
  { key: "siteMeasurementDate", label: "Site measurement" },
  { key: "drawingToProductionDate", label: "Drawing to production" },
  { key: "deliveryDate", label: "Delivery" },
  { key: "installationDate", label: "Installation" },
  { key: "wirDate", label: "WIR date" },
] as const;

export type TrackerItem = {
  details: unknown;
  id: string;
  projectId: string;
  trackerType: TrackerType;
  code: string;
  label: string;
  sortOrder: number;
  locationReference: string;
  plannedLengthLm: string | null;
  siteMeasurementDate: string;
  drawingToProductionDate: string;
  deliveryDate: string;
  installationDate: string;
  wirDate: string;
  wirStatus: WirStatus;
  wirReference: string;
  remarks: string;
};

export function trackerTypeForProject(project: { subCategory: string; mainCategory: string }): TrackerType | null {
  // Subcategory is the primary classification. Main category is only a fallback
  // for older projects without a subcategory.
  const normalized = (project.subCategory.trim() || project.mainCategory.trim())
    .toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (/\bsub\s*station\b/.test(normalized) || normalized.includes("substation")) return "substation";
  if (/\bbus\s*shelter(?:s)?\b/.test(normalized)) return "bus_shelter";
  if (/\bguard\s*rail(?:s)?\b/.test(normalized)) return "guardrail";
  return null;
}

export function trackerItemCode(type: TrackerType, number: number) {
  return (type === "substation" ? "SS-" : type === "bus_shelter" ? "BS-" : "GR-") + String(number).padStart(3, "0");
}

export function trackerItemLabel(type: Exclude<TrackerType, "substation">, number: number) {
  return (type === "bus_shelter" ? "Bus Shelter " : "Guardrail Section ") + String(number).padStart(2, "0");
}

export const MILESTONES_PER_ITEM = 5;

type ProgressInput = {
  trackerType: string; details: unknown; wirStatus: string;
  siteMeasurementDate: string; drawingToProductionDate: string; deliveryDate: string; installationDate: string;
};

// Milestones done and possible for any tracker row. Substation rows count their
// dated stages and approved WIRs; other rows count four dates plus an approved WIR.
export function trackerItemProgress(item: ProgressInput) {
  if (item.trackerType === "substation") {
    return { done: substationProgress(normalizeSubstationDetails(item.details)), total: SUBSTATION_MILESTONES };
  }
  return { done: trackerProgress(item), total: MILESTONES_PER_ITEM };
}

export function trackerProgress(item: Omit<ProgressInput, "trackerType" | "details">): number {
  const dates = [item.siteMeasurementDate, item.drawingToProductionDate, item.deliveryDate, item.installationDate];
  return dates.filter(Boolean).length + (item.wirStatus === "Approved" ? 1 : 0);
}
