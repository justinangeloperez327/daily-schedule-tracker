import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
  title: React.ReactNode;
  /** Buttons on the right. They stack full width on phones. */
  actions?: React.ReactNode;
  /** Optional "back" link shown above the title. */
  back?: { href: string; label: string };
  /** Small line above the title, such as a date or a category. */
  eyebrow?: React.ReactNode;
  /** Extra lines under the title, such as status and metadata. */
  children?: React.ReactNode;
  className?: string;
};

/** The one page header used on every screen: optional back link, title, and actions. */
export function PageHeader({ title, actions, back, eyebrow, children, className }: PageHeaderProps) {
  return (
    <>
      {back && (
        <Link href={back.href} className="back-link">
          <ArrowLeft className="size-4" aria-hidden="true" /> {back.label}
        </Link>
      )}
      <header className={cn("mb-4 flex flex-col items-start justify-between gap-4 sm:flex-row sm:flex-wrap sm:items-center", className)}>
        <div className="min-w-0">
          {eyebrow && <p className="technical-eyebrow mb-1">{eyebrow}</p>}
          <h1 className="page-title break-words [overflow-wrap:anywhere]">{title}</h1>
          {children}
        </div>
        {actions && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center [&>*]:w-full sm:[&>*]:w-auto">
            {actions}
          </div>
        )}
      </header>
    </>
  );
}
