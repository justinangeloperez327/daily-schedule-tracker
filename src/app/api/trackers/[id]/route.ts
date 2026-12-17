import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { apiError, parseJson } from "@/lib/api-response";
import { substationUnitUpdateInput, trackerItemUpdateInput } from "@/lib/project-tracker-validation";
import { normalizeSubstationDetails } from "@/lib/substation-tracker";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    await requireUser();
    const { id } = await context.params;
    const body = await parseJson(request);
    const prisma = getPrisma();
    const current = await prisma.projectTrackerItem.findUnique({
      where: { id }, select: { id: true, projectId: true, trackerType: true },
    });
    if (!current) return NextResponse.json({ error: "Tracker item not found." }, { status: 404 });
    if (current.trackerType === "substation") {
      const input = substationUnitUpdateInput.parse(body);
      const duplicate = await prisma.projectTrackerItem.findFirst({
        where: {
          projectId: current.projectId, id: { not: id },
          label: { equals: input.number, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json({ error: "Substation " + input.number + " is already in the tracker." }, { status: 409 });
      }
      const details = normalizeSubstationDetails(input.details);
      const item = await prisma.projectTrackerItem.update({
        where: { id },
        data: {
          label: input.number,
          locationReference: input.zone,
          details,
          // Substation rows have no WIR; keep the shared column neutral.
          wirStatus: "Not submitted",
        },
      });
      return NextResponse.json(item);
    }
    const changes = trackerItemUpdateInput.parse(body);
    const item = await prisma.projectTrackerItem.update({ where: { id }, data: changes });
    return NextResponse.json(item);
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    await requireUser();
    const { id } = await context.params;
    const prisma = getPrisma();
    const item = await prisma.projectTrackerItem.findUnique({ where: { id }, select: { id: true } });
    if (!item) return NextResponse.json({ error: "Tracker item not found." }, { status: 404 });
    await prisma.projectTrackerItem.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) { return apiError(error); }
}
