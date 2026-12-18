import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

export interface TabOption {
  id: string;
  label: string;
  icon?: LucideIcon;
  badge?: string;
}

interface SmoothTabsProps {
  tabs: TabOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}

/** Clean editorial underline tab bar with warm spring indicator. */
export function SmoothTabs({ tabs, value, onChange, className }: SmoothTabsProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-6 border-b border-[var(--border-subtle)]",
        className
      )}
      role="tablist"
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative flex items-center gap-2 pb-3 text-sm font-medium transition-colors cursor-pointer",
              active
                ? "text-[var(--text-primary)] font-semibold"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            )}
          >
            <span>{tab.label}</span>
            {tab.badge && (
              <span className="rounded-md bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {tab.badge}
              </span>
            )}
            {active && (
              <motion.span
                layoutId="omnicim-underline-tab"
                transition={{ type: "spring", stiffness: 450, damping: 34 }}
                className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full bg-[var(--accent-primary)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
