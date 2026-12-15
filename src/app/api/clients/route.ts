import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { apiError, parseJson } from "@/lib/api-response";
import { clientInput } from "@/lib/validation";
import { clientWithCount, findClientByName, serializeClient } from "@/lib/client-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireUser();
    const clients = await getPrisma().client.findMany({
      include: clientWithCount,
      orderBy: [{ name: "asc" }],
    });
    return NextResponse.json(clients.map(serializeClient));
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const { name } = clientInput.parse(await parseJson(request));
    const prisma = getPrisma();
    const existing = await findClientByName(prisma, name);
    if (existing) {
      return NextResponse.json({ error: "A client named " + existing.name + " already exists." }, { status: 409 });
    }
    const client = await prisma.client.create({ data: { name }, include: clientWithCount });
    return NextResponse.json(serializeClient(client), { status: 201 });
  } catch (error) { return apiError(error); }
}
