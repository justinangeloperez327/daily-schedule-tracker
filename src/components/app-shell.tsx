"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2, CalendarDays, ClipboardCheck, FolderKanban, HardHat, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, Truck, UserCog, X,
} from "lucide-react";
import type { AuthUser } from "@/lib/auth";
import { cn, initials } from "@/lib/utils";
import { NotificationBell } from "@/components/notification-bell";
import { ProfileMenu } from "@/components/profile-menu";
import { ThemeToggle } from "@/components/theme-toggle";

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }> };
type NavGroup = { label: string; items: NavItem[]; adminOnly?: boolean };

const groups: NavGroup[] = [
  { label: "Overview", items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Operations",
    items: [
      { href: "/schedules", label: "Schedules", icon: CalendarDays },
      { href: "/site-reports", label: "Site reports", icon: ClipboardCheck },
    ],
  },
  {
    label: "Master data",
    items: [
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/clients", label: "Clients", icon: Building2 },
      { href: "/employees", label: "Employees", icon: HardHat },
      { href: "/equipments", label: "Equipments", icon: Truck },
    ],
  },
  { label: "Administration", adminOnly: true, items: [{ href: "/users", label: "Users", icon: UserCog }] },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

const SIDEBAR_STORAGE_KEY = "sidebar-collapsed";
const sidebarListeners = new Set<() => void>();

function subscribeSidebar(listener: () => void) {
  sidebarListeners.add(listener);
  const onStorage = (event: StorageEvent) => { if (event.key === SIDEBAR_STORAGE_KEY) listener(); };
  window.addEventListener("storage", onStorage);
  return () => { sidebarListeners.delete(listener); window.removeEventListener("storage", onStorage); };
}

function readSidebarCollapsed() {
  try { return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1"; } catch { return false; }
}

function writeSidebarCollapsed(next: boolean) {
  try { window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0"); } catch { /* storage unavailable */ }
  sidebarListeners.forEach((listener) => listener());
}

const APP_NAME = "Tracker";

function LogoMark({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg",
        tone === "dark" ? "bg-gradient-to-b from-[#3a7cc2] to-[#2a64a3] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(0,0,0,0.25)]" : "bg-primary text-primary-foreground"
      )}
    >
      <CalendarDays className="size-4" aria-hidden="true" />
    </span>
  );
}

/** Logo and app name. "dark" sits on the navy sidebar, "light" on the white sign-in header. */
function Brand({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <Link
      href="/dashboard"
      className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FC1F5]/60"
    >
      <LogoMark tone={tone} />
      <span className={cn("truncate text-[15px] font-semibold tracking-[-0.02em]", tone === "dark" ? "text-white" : "text-primary")}>
        {APP_NAME}
      </span>
    </Link>
  );
}

function SidebarUser({ user, collapsed = false }: { user: AuthUser; collapsed?: boolean }) {
  return (
    <div
      className={cn("flex items-center gap-2.5 rounded-lg", collapsed ? "justify-center" : "bg-white/[0.04] px-2.5 py-2")}
      title={collapsed ? user.name + " · " + user.role : undefined}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
        {initials(user.name || user.username)}
      </span>
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-white">{user.name || user.username}</span>
          <span className="block truncate text-[11px] capitalize text-[#94A6BC]">{user.role}</span>
        </span>
      )}
    </div>
  );
}

function SidebarNav({ user, pathname, onNavigate, collapsed = false }: {
  user: AuthUser; pathname: string; onNavigate?: () => void; collapsed?: boolean;
}) {
  return (
    <nav aria-label="Main navigation" className={cn("flex-1 overflow-y-auto overflow-x-hidden py-4", collapsed ? "px-2.5" : "px-3")}>
      <ul className="space-y-0.5">
        {groups.filter((group) => !group.adminOnly || user.role === "admin").flatMap((group) => group.items).map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? label : undefined}
                title={collapsed ? label : undefined}
                className={cn(
                  "group/nav relative flex h-9 items-center rounded-lg text-[13.5px] font-medium transition-colors duration-150",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FC1F5]/60",
                  collapsed ? "justify-center px-0" : "gap-3 px-3",
                  active
                    ? "bg-white/[0.10] text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-[#8FC1F5]"
                    : "text-[#B4C3D5] hover:bg-white/[0.06] hover:text-white"
                )}
              >
                <Icon className={cn("size-[18px] shrink-0", active ? "text-[#8FC1F5]" : "text-[#8DA0B6] group-hover/nav:text-white")} />
                {!collapsed && label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ user, children }: { user: AuthUser | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);

  const collapsed = React.useSyncExternalStore(subscribeSidebar, readSidebarCollapsed, () => false);
  const toggleCollapsed = () => writeSidebarCollapsed(!collapsed);

  React.useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setDrawerOpen(false); menuButtonRef.current?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  // Signed-out pages (login) get a plain brand bar and no navigation.
  if (!user || pathname === "/login") {
    return (
      <>
        <header className="flex items-center justify-between border-b border-border bg-card/95 pr-3 sm:pr-6 lg:pr-8">
          <div className="flex h-14 items-center px-3 sm:px-6 lg:px-8"><Brand tone="light" /></div>
          <ThemeToggle />
        </header>
        {children}
      </>
    );
  }

  return (
    <div className="flex min-h-screen min-w-0">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col bg-sidebar dark:border-r dark:border-white/[0.06] transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex",
          collapsed ? "w-[72px]" : "w-60"
        )}
      >
        <div className={cn("flex h-14 shrink-0 items-center border-b border-white/[0.07]", collapsed ? "justify-center px-2" : "justify-between gap-2 pl-4 pr-3")}>
          {collapsed ? (
            // Collapsed: the logo turns into the expand button on hover or focus.
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              aria-expanded={false}
              title="Expand sidebar"
              className="group/logo relative rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FC1F5]/60"
            >
              <span className="block group-hover/logo:invisible group-focus-visible/logo:invisible"><LogoMark /></span>
              <span className="invisible absolute inset-0 flex items-center justify-center rounded-lg bg-white/10 text-white group-hover/logo:visible group-focus-visible/logo:visible">
                <PanelLeftOpen className="size-[18px]" aria-hidden="true" />
              </span>
            </button>
          ) : (
            <>
              <Brand />
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Collapse sidebar"
                aria-expanded={true}
                title="Collapse sidebar"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-[#8DA0B6] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FC1F5]/60"
              >
                <PanelLeftClose className="size-[18px]" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        <SidebarNav user={user} pathname={pathname} collapsed={collapsed} />
        <div className={cn("shrink-0 border-t border-white/[0.08] py-3", collapsed ? "px-2" : "px-3")}>
          <SidebarUser user={user} collapsed={collapsed} />
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-[#172b45]/30"
            onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-sidebar shadow-xl">
            <div className="flex h-14 items-center justify-between gap-2 border-b border-white/[0.08] px-4">
              <Brand />
              <button type="button" aria-label="Close navigation" autoFocus onClick={() => setDrawerOpen(false)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-[#B4C3D5] hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FC1F5]/60">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <SidebarNav user={user} pathname={pathname} onNavigate={() => setDrawerOpen(false)} />
            <div className="shrink-0 border-t border-white/[0.08] p-3"><SidebarUser user={user} /></div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/85 px-3 backdrop-blur-md backdrop-saturate-150 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label="Open navigation"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-input text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 lg:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ThemeToggle />
            <NotificationBell />
            <ProfileMenu user={user} />
          </div>
        </header>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
