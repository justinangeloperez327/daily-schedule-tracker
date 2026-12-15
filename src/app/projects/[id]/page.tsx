import Link from "next/link";
import { ArrowRight, ClipboardList, ClipboardPlus } from "lucide-react";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { trackerItemProgress, trackerTypeForProject, trackerTypeLabels } from "@/lib/project-tracker";
import { ProjectTrackerPanel } from "@/components/project-tracker-panel";
import { SubstationTrackerPanel } from "@/components/substation-tracker-panel";
import { dateLabel } from "@/lib/schedule";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { displayPersonName } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

function Empty({ children = "Not set" }: { children?: React.ReactNode }) {
  return <span className="font-normal text-muted-foreground">{children}</span>;
}

export default async function ProjectDetailsPage({ params }: PageProps) {
  const { id } = await params;
  const prisma = getPrisma();
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) notFound();

  const [trackerItems, reportCount, recentReports] = await Promise.all([
    prisma.projectTrackerItem.findMany({
      where: { projectId: id },
      select: {
        siteMeasurementDate: true, drawingToProductionDate: true, deliveryDate: true,
        installationDate: true, wirStatus: true, trackerType: true, details: true,
      },
    }),
    prisma.siteDailyReport.count({ where: { projectId: id } }),
    prisma.siteDailyReport.findMany({
      where: { projectId: id },
      orderBy: [{ date: "desc" }, { updatedAt: "desc" }],
      take: 5,
      select: { id: true, date: true, labours: { select: { otHours: true } }, _count: { select: { equipments: true } } },
    }),
  ]);

  const trackerType = trackerTypeForProject(project);
  const progress = trackerItems.map(trackerItemProgress);
  const milestonesDone = progress.reduce((sum, item) => sum + item.done, 0);
  const milestonesTotal = progress.reduce((sum, item) => sum + item.total, 0);
  const percent = milestonesTotal ? Math.round((milestonesDone / milestonesTotal) * 100) : 0;
  const newReportHref = "/site-reports/new?projectId=" + encodeURIComponent(project.id);

  const description = project.descriptions?.trim();
  const clientHref = project.clientName ? "/projects?client=" + encodeURIComponent(project.clientName.trim()) : "";

  return (
    <main className="page pb-16">
      <PageHeader
        back={{ href: "/projects", label: "Projects" }}
        eyebrow={project.jobNo || "No Job No."}
        title={project.name || "Unnamed project"}
        actions={
          <Link href={newReportHref} className={buttonVariants()}>
            <ClipboardPlus className="size-4" aria-hidden="true" /> New site report
          </Link>
        }
      >
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm text-muted-foreground">
          {project.status && <StatusBadge status={project.status} />}
          {project.clientName ? (
            <Link href={clientHref} className="underline-offset-2 hover:text-foreground hover:underline">{project.clientName}</Link>
          ) : <span>Client not specified</span>}
        </div>
      </PageHeader>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Details */}
        <section aria-labelledby="project-details" className="surface min-w-0">
          <h2 id="project-details" className="flex h-12 items-center border-b border-border px-5 text-sm font-semibold text-primary">Details</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-3 xl:grid-cols-4">
            <Detail label="Job No.">{project.jobNo ? <span className="font-mono text-[13px] text-steel">{project.jobNo}</span> : <Empty />}</Detail>
            <Detail label="SO No.">{project.soNo ? <span className="font-mono text-[13px]">{project.soNo}</span> : <Empty />}</Detail>
            <Detail label="Client">
              {project.clientName
                ? <Link href={clientHref} className="underline-offset-2 hover:underline">{project.clientName}</Link>
                : <Empty />}
            </Detail>
            <Detail label="In charge">{project.projectInCharge ? displayPersonName(project.projectInCharge) : <Empty>Unassigned</Empty>}</Detail>
            <Detail label="Category">{project.mainCategory || <Empty />}</Detail>
            <Detail label="Sub category">{project.subCategory || <Empty />}</Detail>
            <Detail label="Status">{project.status || <Empty>No status</Empty>}</Detail>
          </dl>
          {description && (
            <div className="border-t border-border px-5 py-4">
              <p className="text-xs text-muted-foreground">Description</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">{description}</p>
            </div>
          )}
        </section>

        {/* Recent reports */}
        <section aria-labelledby="project-reports" className="surface min-w-0">
          <div className="flex h-12 items-center justify-between gap-2 border-b border-border px-5">
            <h2 id="project-reports" className="text-sm font-semibold text-primary">
              Site reports <span className="ml-1 font-normal tabular-nums text-muted-foreground">{reportCount}</span>
            </h2>
            {reportCount > recentReports.length && (
              <Link href="/site-reports" className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-brand hover:bg-accent">
                View all <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
          {recentReports.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <p className="text-sm font-medium">No site reports yet</p>
              <p className="mt-1 text-xs text-muted-foreground">Daily labour and equipment for this job appear here.</p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentReports.map((report) => {
                const ot = report.labours.reduce((sum, labour) => sum + Number(labour.otHours), 0);
                return (
                  <li key={report.id}>
                    <Link href={"/site-reports/" + report.id}
                      className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-[var(--table-hover)] focus-visible:bg-[var(--table-focus)] focus-visible:outline-none">
                      <span className="min-w-0 truncate text-sm font-medium">{dateLabel(report.date)}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {report.labours.length} labour{ot ? " · " + ot + " OT" : ""}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Tracker */}
      <section id="tracker" aria-labelledby="project-tracker" className="mt-6 min-w-0 scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h2 id="project-tracker" className="flex items-center gap-2 text-base font-semibold tracking-[-0.01em] text-primary">
            <ClipboardList className="size-[18px] text-steel" aria-hidden="true" />
            {trackerType ? trackerTypeLabels[trackerType] + " tracker" : "Tracker"}
          </h2>
          {trackerType && trackerItems.length > 0 && (
            <div className="flex min-w-[220px] items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-track" role="progressbar"
                aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Tracker progress">
                <div className="h-full rounded-full bg-gradient-to-r from-[#2f6fb3] to-[#4b8bd0]" style={{ width: percent + "%" }} />
              </div>
              <span className="text-sm font-semibold tabular-nums text-primary">{percent}%</span>
              <span className="text-xs tabular-nums text-muted-foreground">{milestonesDone}/{milestonesTotal} milestones</span>
            </div>
          )}
        </div>
        {trackerType === "substation" ? (
          <SubstationTrackerPanel key={project.id} projectId={project.id} />
        ) : trackerType ? (
          <ProjectTrackerPanel key={project.id} projectId={project.id} trackerType={trackerType} />
        ) : (
          <div className="rounded-[0.875rem] border border-dashed border-input bg-card/60 px-4 py-10 text-center text-sm text-muted-foreground">
            No tracker template for the sub category &ldquo;{project.subCategory || project.mainCategory || "not set"}&rdquo;.
            Trackers exist for Substation, Bus Shelters and Guardrail projects.
          </div>
        )}
      </section>
    </main>
  );
}
