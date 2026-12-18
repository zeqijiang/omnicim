import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

export interface TabOption {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: string;
}

interface SmoothTabsProps {
  tabs: TabOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}

/** Spring-animated pill tab bar inspired by Kokonut UI smooth-tab. */
export function SmoothTabs({ tabs, value, onChange, className }: SmoothTabsProps) {
  return (
    <div
      className={cn(
        "surface-card inline-flex flex-wrap items-center gap-1 rounded-2xl p-1.5",
        className
      )}
      role="tablist"
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors cursor-pointer",
              active
                ? "text-white"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            {active && (
              <motion.span
                layoutId="omnicim-smooth-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 shadow-sm"
              />
            )}
            <Icon className="relative z-10 h-4 w-4" />
            <span className="relative z-10">{tab.label}</span>
            {tab.badge && (
              <span
                className={cn(
                  "relative z-10 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  active
                    ? "bg-white/20 text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]"
                )}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
