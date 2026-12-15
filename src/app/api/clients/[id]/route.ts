import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { apiError, parseJson } from "@/lib/api-response";
import { clientInput } from "@/lib/validation";
import { clientWithCount, findClientByName, serializeClient } from "@/lib/client-server";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: Context) {
  try {
    await requireUser();
    const { id } = await context.params;
    const { name } = clientInput.parse(await parseJson(request));
    const prisma = getPrisma();
    const existing = await findClientByName(prisma, name);
    if (existing && existing.id !== id) {
      return NextResponse.json({ error: "A client named " + existing.name + " already exists." }, { status: 409 });
    }
    // Renaming a client renames it on every linked project too.
    const client = await prisma.$transaction(async (tx) => {
      const updated = await tx.client.update({ where: { id }, data: { name }, include: clientWithCount });
      await tx.project.updateMany({ where: { clientId: id }, data: { clientName: name } });
      return updated;
    });
    return NextResponse.json(serializeClient(client));
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    await requireUser();
    const { id } = await context.params;
    const prisma = getPrisma();
    const projects = await prisma.project.count({ where: { clientId: id } });
    if (projects > 0) {
      return NextResponse.json({
        error: "This client is used on " + projects + (projects === 1 ? " project" : " projects") +
          ". Change those projects to another client before deleting it.",
      }, { status: 409 });
    }
    await prisma.client.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) { return apiError(error); }
}
