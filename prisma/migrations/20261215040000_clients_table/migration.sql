-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Client_name_key" ON "Client"("name");

-- AlterTable
ALTER TABLE "Project" ADD COLUMN "clientId" TEXT;

-- CreateIndex
CREATE INDEX "Project_clientId_idx" ON "Project"("clientId");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: one client per distinct project client name. Names that differ only by
-- case or surrounding spaces are the same client; the spelling used on the most
-- projects wins (earliest project breaks ties).
WITH spellings AS (
    SELECT
        lower(btrim("clientName")) AS "key",
        btrim("clientName") AS "name",
        count(*) AS "uses",
        min("createdAt") AS "firstSeen"
    FROM "Project"
    WHERE btrim("clientName") <> ''
    GROUP BY lower(btrim("clientName")), btrim("clientName")
),
canonical AS (
    SELECT DISTINCT ON ("key") "key", "name", "firstSeen"
    FROM spellings
    ORDER BY "key", "uses" DESC, "firstSeen" ASC, "name" ASC
)
INSERT INTO "Client" ("id", "name", "createdAt", "updatedAt")
SELECT 'c' || md5(random()::text || clock_timestamp()::text || "key"), "name", "firstSeen", CURRENT_TIMESTAMP
FROM canonical;

-- Link every project to its client and use the client's spelling.
UPDATE "Project" AS p
SET "clientId" = c."id", "clientName" = c."name"
FROM "Client" AS c
WHERE lower(btrim(p."clientName")) = lower(c."name");
