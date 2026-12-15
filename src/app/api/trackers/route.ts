import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { apiError, parseJson } from "@/lib/api-response";
import { trackerInitInput } from "@/lib/project-tracker-validation";
import {
  trackerItemCode, trackerItemLabel, trackerTypeForProject,
} from "@/lib/project-tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireUser();
    const projectId = new URL(request.url).searchParams.get("projectId");
    if (!projectId) return NextResponse.json({ error: "Select a project." }, { status: 400 });
    const prisma = getPrisma();
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, name: true, jobNo: true, clientName: true, mainCategory: true, subCategory: true },
    });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const trackerType = trackerTypeForProject(project);
    const items = await prisma.projectTrackerItem.findMany({
      where: { projectId },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    });
    return NextResponse.json({ project, trackerType, items });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const input = trackerInitInput.parse(await parseJson(request));
    const prisma = getPrisma();
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { id: true, mainCategory: true, subCategory: true },
    });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const trackerType = trackerTypeForProject(project);
    if (!trackerType) {
      return NextResponse.json({
        error: "Set the project's Subcategory to Substation, Bus Shelter or Guardrail to use this tracker.",
      }, { status: 400 });
    }

    const existing = await prisma.projectTrackerItem.findMany({
      where: { projectId: project.id },
      select: { code: true, sortOrder: true, label: true, trackerType: true },
    });
    const codeNumbers = existing.filter((item) => item.trackerType === trackerType)
      .map(({ code }) => Number(code.split("-").at(-1)))
      .filter((number) => Number.isInteger(number));
    const start = Math.max(0, ...codeNumbers) + 1;
    const nextSort = Math.max(0, ...existing.map((item) => item.sortOrder)) + 1;

    if (trackerType === "substation") {
      if (!input.units?.length) {
        return NextResponse.json({ error: "Enter at least one substation no." }, { status: 400 });
      }
      // Substation numbers are unique within a project; repeats are skipped.
      const taken = new Set(existing.map((item) => item.label.trim().toLowerCase()));
      const fresh = input.units.filter((unit) => {
        const key = unit.number.toLowerCase();
        if (taken.has(key)) return false;
        taken.add(key);
        return true;
      });
      if (fresh.length === 0) {
        return NextResponse.json({ error: "Those substations are already in the tracker." }, { status: 409 });
      }
      await prisma.projectTrackerItem.createMany({
        data: fresh.map((unit, index) => ({
          projectId: project.id,
          trackerType,
          code: trackerItemCode(trackerType, start + index),
          label: unit.number,
          locationReference: unit.zone,
          sortOrder: nextSort + index,
        })),
        skipDuplicates: true,
      });
    } else {
      await prisma.projectTrackerItem.createMany({
        data: Array.from({ length: input.count }, (_, index) => {
          const sequence = start + index;
          return {
            projectId: project.id,
            trackerType,
            code: trackerItemCode(trackerType, sequence),
            label: trackerItemLabel(trackerType, sequence),
            sortOrder: sequence,
          };
        }),
        skipDuplicates: true,
      });
    }
    const items = await prisma.projectTrackerItem.findMany({
      where: { projectId: input.projectId },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    });
    return NextResponse.json({ trackerType, items }, { status: 201 });
  } catch (error) { return apiError(error); }
}
