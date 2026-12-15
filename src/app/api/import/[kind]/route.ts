import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { apiError, parseJson } from "@/lib/api-response";
import { clientImportInput, employeeImportInput, equipmentImportInput, projectImportInput } from "@/lib/validation";
import { clientKey, resolveProjectClients } from "@/lib/client-server";
import type { CatalogKind } from "@/lib/catalog";

export const runtime = "nodejs";
type Context = { params: Promise<{ kind: string }> };

const batchSchema = z.object({
  rows: z.array(z.object({
    rowNumber: z.number().int().positive(),
    data: z.record(z.string(), z.string()),
  }).strict()).min(1).max(1000),
}).strict();

export async function POST(request: Request, context: Context) {
  try {
    await requireUser();
    const { kind } = await context.params;
    if (kind !== "projects" && kind !== "clients" && kind !== "employees" && kind !== "equipments") {
      return NextResponse.json({ error: "Invalid import category." }, { status: 404 });
    }

    const batch = batchSchema.parse(await parseJson(request));
    const parsed = parseRows(kind, batch.rows);
    if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const prisma = getPrisma();
    let created = 0;
    let skipped = 0;
    let message = "All valid rows were imported, including duplicates and incomplete records.";

    // Each valid Excel row is inserted as its own record. Duplicates are permitted.
    // Keep one createMany per import for transaction-level all-or-nothing behavior.
    if (kind === "projects") {
      created = await prisma.$transaction(async (tx) => {
        const clientFor = await resolveProjectClients(tx, parsed.projects.map((project) => project.clientName));
        const data = parsed.projects.map((project) => ({ ...project, ...clientFor(project.clientName) }));
        return (await tx.project.createMany({ data })).count;
      });
    } else if (kind === "clients") {
      // Client names are unique: rows already in the table (or repeated in the file) are skipped.
      const existing = new Set((await prisma.client.findMany({ select: { name: true } })).map((client) => clientKey(client.name)));
      const names: string[] = [];
      for (const { name } of parsed.clients) {
        const key = clientKey(name);
        if (!key || existing.has(key)) continue;
        existing.add(key);
        names.push(name);
      }
      created = (await prisma.client.createMany({ data: names.map((name) => ({ name })), skipDuplicates: true })).count;
      skipped = batch.rows.length - created;
      message = "New clients were added. Blank rows and clients already in the list were skipped.";
    } else if (kind === "employees") {
      created = (await prisma.employee.createMany({ data: parsed.employees })).count;
    } else {
      created = (await prisma.equipment.createMany({ data: parsed.equipments })).count;
    }

    return NextResponse.json({
      created,
      skipped,
      total: batch.rows.length,
      message,
    });
  } catch (error) {
    return apiError(error);
  }
}

type InputRow = { rowNumber: number; data: Record<string, string> };
type ParsedRows = {
  projects: z.infer<typeof projectImportInput>[];
  clients: z.infer<typeof clientImportInput>[];
  employees: z.infer<typeof employeeImportInput>[];
  equipments: z.infer<typeof equipmentImportInput>[];
  error: string;
};

function parseRows(kind: CatalogKind, rows: InputRow[]): ParsedRows {
  const result: ParsedRows = { projects: [], clients: [], employees: [], equipments: [], error: "" };

  for (const row of rows) {
    if (kind === "projects") {
      const parsed = projectImportInput.safeParse(row.data);
      if (!parsed.success) return rowError(result, row.rowNumber, parsed.error);
      result.projects.push(parsed.data);
    } else if (kind === "clients") {
      const parsed = clientImportInput.safeParse(row.data);
      if (!parsed.success) return rowError(result, row.rowNumber, parsed.error);
      result.clients.push(parsed.data);
    } else if (kind === "employees") {
      const parsed = employeeImportInput.safeParse(row.data);
      if (!parsed.success) return rowError(result, row.rowNumber, parsed.error);
      result.employees.push(parsed.data);
    } else {
      const parsed = equipmentImportInput.safeParse(row.data);
      if (!parsed.success) return rowError(result, row.rowNumber, parsed.error);
      result.equipments.push(parsed.data);
    }
  }

  return result;
}

function rowError(result: ParsedRows, rowNumber: number, error: z.ZodError): ParsedRows {
  const issue = error.issues[0];
  const field = issue.path.length ? issue.path.join(".") + ": " : "";
  return { ...result, error: "Excel row " + rowNumber + ": " + field + issue.message };
}
