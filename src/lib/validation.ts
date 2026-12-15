import { z } from "zod";
import { employeeStatuses } from "@/lib/employee-status";

const employeeStatus = z.enum(employeeStatuses);

const requiredText = z.string().trim().min(1).max(200);
const optionalText = z.string().trim().max(200).default("");
const notesText = z.string().trim().max(5000).default("");
const optionalIdentifier = z.string().trim().max(200).nullable().default(null).transform((value) => value || null);
const optionalRate = z.string().trim().refine(
  (value) => value === "" || /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value),
  "Enter a non-negative rate with at most two decimal places.",
).transform((value) => value || null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date.");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:mm time.");
const optionalDate = z.union([z.literal(""), date]).default("");

export const scheduleDate = date;

export const projectInput = z.object({
  soNo: optionalText,
  jobNo: optionalIdentifier,
  rev: optionalText,
  clientName: requiredText,
  mainCategory: optionalText,
  subCategory: optionalText,
  name: requiredText,
  descriptions: notesText,
  contractValue: optionalText,
  paymentTerms: notesText,
  status: optionalText,
  projectInCharge: optionalText,
}).strict();

export const clientInput = z.object({
  name: requiredText,
}).strict();

export const employeeInput = z.object({
  employeeCode: optionalIdentifier,
  name: requiredText,
  designation: optionalText,
  location: optionalText,
  category: optionalText,
  joiningDate: optionalDate,
  status: employeeStatus.default("Active"),
  remarks: notesText,
}).strict();

export const equipmentInput = z.object({
  fleet: optionalText,
  description: requiredText,
  ratePerDay: optionalRate,
  ratePerHour: optionalRate,
}).strict();

// Excel imports are intentionally lenient: an incomplete spreadsheet row is
// kept as a record so it can be reviewed, edited or deleted later.
// Manual add/edit operations still require names and core descriptions.
export const projectImportInput = projectInput.extend({
  clientName: optionalText,
  name: optionalText,
});

export const clientImportInput = clientInput.extend({
  name: optionalText,
});

export const employeeImportInput = employeeInput.extend({
  name: optionalText,
  // Older Excel files have no Status header; never infer employment status
  // unless an unambiguous status is explicitly supplied.
  status: z.preprocess((value) => !value ? "Not set" : value, employeeStatus),
});

export const equipmentImportInput = equipmentInput.extend({
  description: optionalText,
});

export const scheduleInput = z.object({
  date,
  jobNo: requiredText,
  projectId: z.string().min(1).max(200),
  timeIn: time,
  timeOut: time,
  scope: z.string().trim().min(1).max(5000),
  employeeIds: z.array(z.string().min(1).max(200)).max(100).default([]),
  equipmentIds: z.array(z.string().min(1).max(200)).max(100).default([]),
}).strict().refine((data) => new Set(data.employeeIds).size === data.employeeIds.length, {
  message: "Duplicate employees are not allowed.",
  path: ["employeeIds"],
}).refine((data) => new Set(data.equipmentIds).size === data.equipmentIds.length, {
  message: "Duplicate equipment is not allowed.",
  path: ["equipmentIds"],
});

// Each job has at least one foreman, labourer and equipment assignment.
// Prisma junction tables guarantee referential integrity and prevent repeated
// assignments within one role. Minimum counts are enforced at this API boundary.
export const scheduleJobInput = z.object({
  id: z.string().min(1).max(200).optional(),
  projectId: z.string().min(1).max(200),
  foremanIds: z.array(z.string().min(1).max(200)).min(1, "Select at least one foreman for each job.").max(60),
  employeeIds: z.array(z.string().min(1).max(200)).min(1, "Select at least one labourer for each job.").max(150),
  equipmentIds: z.array(z.string().min(1).max(200)).min(1, "Select at least one equipment item for each job.").max(100),
  shift: z.enum(["Day", "Night"]),
  scope: z.string().trim().max(200).default(""),
  dailyTarget: z.string().trim().max(5000).default(""),
  campStart: time,
  timeIn: time,
  timeOut: time,
}).strict().superRefine((job, ctx) => {
  for (const field of ["foremanIds", "employeeIds", "equipmentIds"] as const) {
    if (new Set(job[field]).size !== job[field].length) {
      ctx.addIssue({ code: "custom", path: [field], message: "Do not assign the same resource twice within a job role." });
    }
  }
});

export const dailyScheduleInput = z.object({
  date,
  jobs: z.array(scheduleJobInput).min(1, "Add at least one job.").max(100),
}).strict().superRefine((schedule, ctx) => {
  const ids = schedule.jobs.flatMap((job) => job.id ? [job.id] : []);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", path: ["jobs"], message: "Duplicate job row identifiers." });
  }
});

// ---------------------------------------------------------------------------
// Authentication and users
// ---------------------------------------------------------------------------

const username = z.string().trim().toLowerCase()
  .min(3, "Username must be at least 3 characters.")
  .max(60)
  .regex(/^[a-z0-9._-]+$/, "Username may contain letters, numbers, dots, dashes and underscores.");
const password = z.string().min(8, "Password must be at least 8 characters.").max(200);

export const loginInput = z.object({
  username: z.string().trim().toLowerCase().min(1, "Enter your username.").max(60),
  password: z.string().min(1, "Enter your password.").max(200),
}).strict();

export const setupInput = z.object({
  name: requiredText,
  username,
  password,
}).strict();

export const userCreateInput = setupInput.extend({
  role: z.enum(["admin", "user"]).default("user"),
}).strict();

export const userUpdateInput = z.object({
  name: requiredText.optional(),
  role: z.enum(["admin", "user"]).optional(),
  active: z.boolean().optional(),
  password: password.optional(),
}).strict();

// ---------------------------------------------------------------------------
// Site daily report
// ---------------------------------------------------------------------------

export const siteReportLabourInput = z.object({
  employeeId: z.string().min(1).max(200),
  timeIn: time,
  timeOut: time,
  otHours: z.number().min(0, "OT hours cannot be negative.").max(24, "OT hours cannot exceed 24.")
    .refine((value) => Number.isInteger(value * 2), "OT hours must be in half-hour steps."),
}).strict();

export const siteReportInput = z.object({
  projectId: z.string().min(1, "Select a project by job order number.").max(200),
  date,
  activityDescription: z.string().trim().max(5000).default(""),
  remarks: notesText,
  labours: z.array(siteReportLabourInput).min(1, "Add at least one labour.").max(200),
  equipmentIds: z.array(z.string().min(1).max(200)).max(100).default([]),
}).strict().superRefine((report, ctx) => {
  const employeeIds = report.labours.map((labour) => labour.employeeId);
  if (new Set(employeeIds).size !== employeeIds.length) {
    ctx.addIssue({ code: "custom", path: ["labours"], message: "Each employee can only appear once in the labour list." });
  }
  if (new Set(report.equipmentIds).size !== report.equipmentIds.length) {
    ctx.addIssue({ code: "custom", path: ["equipmentIds"], message: "Each vehicle can only appear once in the equipment list." });
  }
});

// Signed-in user updating their own profile. A password change needs the current password.
export const profileUpdateInput = z.object({
  name: requiredText.optional(),
  currentPassword: z.string().max(200).optional(),
  newPassword: password.optional(),
}).strict().refine((data) => !data.newPassword || !!data.currentPassword, {
  message: "Enter your current password to set a new one.",
  path: ["currentPassword"],
});
