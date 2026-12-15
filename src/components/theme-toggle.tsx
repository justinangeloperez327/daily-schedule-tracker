"use client";

import * as React from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { PopoverPanel, usePopover } from "@/components/ui/popover-menu";
import { readThemeChoice, setThemeChoice, subscribeTheme, THEME_CHOICES, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";

const themeMeta: Record<ThemeChoice, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  light: { label: "Light", icon: Sun },
  dark: { label: "Dark", icon: Moon },
  system: { label: "System", icon: Monitor },
};

/** Light / Dark / System picker for the top bar. The choice is saved per browser. */
export function ThemeToggle() {
  const { open, setOpen, triggerRef, panelRef } = usePopover();
  // The server can't know the saved choice, so it renders "system" and the client corrects it.
  const choice = React.useSyncExternalStore(subscribeTheme, readThemeChoice, () => "system" as const);
  const Current = themeMeta[choice].icon;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={"Theme: " + themeMeta[choice].label}
        title="Theme"
        className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <Current className="size-[18px]" aria-hidden="true" />
      </button>
      {open && (
        <PopoverPanel panelRef={panelRef} role="menu" aria-label="Theme" className="w-40 p-1">
          {THEME_CHOICES.map((option) => {
            const { label, icon: Icon } = themeMeta[option];
            const selected = option === choice;
            return (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => { setThemeChoice(option); setOpen(false); }}
                className={cn(
                  "flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none",
                  selected ? "font-medium text-foreground" : "text-muted-foreground"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {selected && <Check className="size-4 text-brand" aria-hidden="true" />}
              </button>
            );
          })}
        </PopoverPanel>
      )}
    </div>
  );
}
