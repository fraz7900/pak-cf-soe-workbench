import type { CfDesk } from '@cf-workbench/domain-rules';
import { Lock, ShieldCheck } from 'lucide-react';

export type DeskFilter = 'ALL' | CfDesk | 'CMU';

interface SecretariatHeaderProps {
  readonly activeDesk: DeskFilter;
  readonly onDeskChange: (desk: DeskFilter) => void;
  readonly fiscalYears: readonly number[];
  readonly activeYear: number;
  readonly onYearChange: (year: number) => void;
  readonly internalItemCount: number;
  readonly onOpenVault: () => void;
}

const DESK_OPTIONS: readonly { readonly value: DeskFilter; readonly label: string }[] = [
  { value: 'ALL', label: 'All 25' },
  { value: 'CF-I', label: 'CF-I' },
  { value: 'CF-II', label: 'CF-II' },
  { value: 'CF-III', label: 'CF-III' },
  { value: 'CF-IV', label: 'CF-IV' },
  { value: 'CMU', label: 'CMU' },
];

export function SecretariatHeader({
  activeDesk,
  onDeskChange,
  fiscalYears,
  activeYear,
  onYearChange,
  internalItemCount,
  onOpenVault,
}: SecretariatHeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-[var(--rule-hairline)] bg-[var(--bg-surface)]">
      <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-3 border-l-4 border-[var(--treasury-green)] px-4 py-1.5 lg:px-5">
        <div className="flex items-center gap-3">
          <span className="font-serif-official text-base font-bold tracking-tight text-[var(--ink-primary)]">
            Finance Division
          </span>
          <span className="h-4 w-px bg-[var(--rule-hairline)]" aria-hidden="true" />
          <span className="text-xs font-medium text-[var(--ink-muted)]">
            Corporate Finance Wing
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-1" aria-label="Desk switcher">
          {DESK_OPTIONS.map((opt) => {
            const isActive = activeDesk === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onDeskChange(opt.value)}
                className={`border px-2.5 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-[var(--treasury-green)] bg-[var(--treasury-green)] text-white'
                    : 'border-transparent bg-transparent text-[var(--ink-muted)] hover:border-[var(--rule-hairline)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
            <span className="sr-only">Fiscal year</span>
            <select
              value={activeYear}
              onChange={(e) => onYearChange(Number(e.target.value))}
              className="border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
            >
              {fiscalYears.map((yr) => (
                <option key={yr} value={yr}>
                  FY{yr}
                </option>
              ))}
            </select>
          </label>

          <span
            title="Zero external API calls; all data and analysis remain locally in this browser."
            className="inline-flex items-center gap-1.5 border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1 text-[11px] font-medium text-[var(--ink-muted)]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--treasury-green)]" />
            Offline ready
          </span>

          <button
            type="button"
            onClick={onOpenVault}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              internalItemCount > 0
                ? 'border-[#A6721E]/50 bg-[#A6721E]/10 text-[#855A13] hover:bg-[#A6721E]/15'
                : 'border-[var(--rule-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-paper)]'
            }`}
          >
            <Lock className="h-3 w-3" />
            Vault: {internalItemCount} internal {internalItemCount === 1 ? 'item' : 'items'}
          </button>
        </div>
      </div>
    </header>
  );
}
