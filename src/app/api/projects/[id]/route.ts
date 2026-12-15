import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { apiError, parseJson } from "@/lib/api-response";
import { projectInput } from "@/lib/validation";
import { resolveProjectClient } from "@/lib/client-server";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: Context) {
  try {
    await requireUser();
    const { id } = await context.params;
    const data = projectInput.parse(await parseJson(request));
    const prisma = getPrisma();
    const client = await resolveProjectClient(prisma, data.clientName);
    const project = await prisma.project.update({ where: { id }, data: { ...data, ...client } });
    return NextResponse.json(project);
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    await requireUser();
    const { id } = await context.params;
    await getPrisma().project.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) { return apiError(error); }
}
