import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

type Db = ReturnType<typeof getPrisma> | Prisma.TransactionClient;

export class ClientConflictError extends Error {}

/** Normalise a client name for matching: same name ignoring case and extra spaces. */
export function clientKey(name: string) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export function findClientByName(db: Db, name: string) {
  return db.client.findFirst({ where: { name: { equals: name.trim(), mode: "insensitive" } } });
}

/**
 * Find the client with this name, or add it to the Clients table.
 * Returns the fields to store on a project: its client link and the client's spelling.
 */
export async function resolveProjectClient(db: Db, rawName: string): Promise<{ clientId: string | null; clientName: string }> {
  const name = rawName.trim();
  if (!name) return { clientId: null, clientName: "" };
  const existing = await findClientByName(db, name);
  if (existing) return { clientId: existing.id, clientName: existing.name };
  try {
    const created = await db.client.create({ data: { name } });
    return { clientId: created.id, clientName: created.name };
  } catch (error) {
    // Another request added the same client at the same moment.
    if (!isUniqueViolation(error)) throw error;
    const raced = await findClientByName(db, name);
    if (!raced) throw error;
    return { clientId: raced.id, clientName: raced.name };
  }
}

/** Resolve many names at once (Excel import), adding each new client once. */
export async function resolveProjectClients(db: Db, names: string[]) {
  const resolved = new Map<string, { clientId: string | null; clientName: string }>();
  for (const name of names) {
    const key = clientKey(name);
    if (!resolved.has(key)) resolved.set(key, await resolveProjectClient(db, name));
  }
  return (name: string) => resolved.get(clientKey(name)) ?? { clientId: null, clientName: "" };
}

export function serializeClient(client: { id: string; name: string; _count: { projects: number } }) {
  return { id: client.id, name: client.name, projectCount: client._count.projects };
}

export const clientWithCount = { _count: { select: { projects: true } } } as const;
