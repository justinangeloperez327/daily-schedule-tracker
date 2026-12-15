import type { CatalogKind } from "@/lib/catalog";

export type CatalogField = {
  key: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  type?: "date" | "text" | "number";
  importOptional?: boolean;
  // Shown in the directory only: not in the form, the payload or Excel imports.
  readOnly?: boolean;
};

export const catalogConfigs: Record<
  CatalogKind,
  { title: string; singular: string; subtitle: string; fields: CatalogField[]; identity: string }
> = {
  projects: {
    title: "Projects",
    singular: "Project",
    subtitle: "Project register with contract details and assigned persons in charge.",
    identity: "jobNo",
    fields: [
      { key: "soNo", label: "So No" },
      { key: "jobNo", label: "Job No", placeholder: "e.g. G-SO-26-001" },
      { key: "rev", label: "Rev" },
      { key: "clientName", label: "Client Name", required: true },
      { key: "mainCategory", label: "Main Category" },
      { key: "subCategory", label: "Sub Category" },
      { key: "name", label: "Project Name", required: true },
      { key: "descriptions", label: "Descriptions" },
      { key: "contractValue", label: "Contract Value" },
      { key: "paymentTerms", label: "Payment Terms" },
      { key: "status", label: "Status" },
      { key: "projectInCharge", label: "Project In Charge" },
    ],
  },
  clients: {
    title: "Clients",
    singular: "Client",
    subtitle: "Client register. Projects link to a client by its name.",
    identity: "name",
    fields: [
      { key: "name", label: "Client Name", required: true },
      { key: "projectCount", label: "Projects", type: "number", readOnly: true },
    ],
  },
  employees: {
    title: "Employees",
    singular: "Employee",
    subtitle: "Employee register with designation, location and joining details.",
    identity: "employeeCode",
    fields: [
      { key: "employeeCode", label: "Employee ID" },
      { key: "name", label: "Name", required: true },
      { key: "designation", label: "Designation" },
      { key: "location", label: "Location" },
      { key: "category", label: "Category" },
      { key: "joiningDate", label: "Joining Date", type: "date" },
      { key: "status", label: "Status", importOptional: true },
      { key: "remarks", label: "Remarks", importOptional: true },
    ],
  },
  equipments: {
    title: "Equipments",
    singular: "Equipment",
    subtitle: "Equipment fleet register with descriptions and daily/hourly rates.",
    identity: "fleet",
    fields: [
      { key: "fleet", label: "Fleet", placeholder: "Fleet number or identifier", importOptional: true },
      { key: "description", label: "Description", required: true, placeholder: "Equipment or vehicle description" },
      { key: "ratePerDay", label: "Rate per Day", type: "number", placeholder: "0.00", importOptional: true },
      { key: "ratePerHour", label: "Rate per Hour", type: "number", placeholder: "0.00", importOptional: true },
    ],
  },
};

/** Fields the user types in the form and in Excel imports. */
export function editableCatalogFields(kind: CatalogKind): CatalogField[] {
  return catalogConfigs[kind].fields.filter((field) => !field.readOnly);
}

export function emptyCatalogDraft(kind: CatalogKind): Record<string, string> {
  return Object.fromEntries(editableCatalogFields(kind).map((field) => [field.key, ""]));
}
