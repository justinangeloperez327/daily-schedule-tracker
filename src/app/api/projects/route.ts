import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { apiError, parseJson } from "@/lib/api-response";
import { projectInput } from "@/lib/validation";
import { resolveProjectClient } from "@/lib/client-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireUser();
    const projects = await getPrisma().project.findMany({
      orderBy: [{ name: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json(projects);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const data = projectInput.parse(await parseJson(request));
    const prisma = getPrisma();
    const client = await resolveProjectClient(prisma, data.clientName);
    const project = await prisma.project.create({ data: { ...data, ...client } });
    return NextResponse.json(project, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
