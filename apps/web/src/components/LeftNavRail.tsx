import {
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Flame,
  Landmark,
  Layers,
  Lock,
  Search,
  ShieldAlert,
  Truck,
  Wheat,
} from 'lucide-react';
import type { NavRouteId } from '../types/workbench';
import { getShortcutLabel } from './CommandPalette';

interface LeftNavRailProps {
  readonly activeRoute: NavRouteId;
  readonly onSelectRoute: (route: NavRouteId) => void;
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  readonly fiscalYears: readonly number[];
  readonly activeYear: number;
  readonly onYearChange: (year: number) => void;
  readonly internalItemCount: number;
  readonly onOpenCommandPalette: () => void;
  readonly totalSoeCount: number;
}

interface NavItemDef {
  readonly id: NavRouteId;
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: typeof Layers;
  readonly section: 'portfolio' | 'tools';
}

const NAV_ITEMS: readonly NavItemDef[] = [
  { id: 'wing_overview', label: 'Wing Overview', shortLabel: 'All SOEs', icon: Layers, section: 'portfolio' },
  { id: 'cf_1', label: 'CF-I: Energy & Power', shortLabel: 'CF-I', icon: Flame, section: 'portfolio' },
  { id: 'cf_2', label: 'CF-II: Transport & Infra', shortLabel: 'CF-II', icon: Truck, section: 'portfolio' },
  { id: 'cf_3', label: 'CF-III: Commodities & Industry', shortLabel: 'CF-III', icon: Wheat, section: 'portfolio' },
  { id: 'cf_4', label: 'CF-IV: Governance & Misc PSEs', shortLabel: 'CF-IV', icon: Building2, section: 'portfolio' },
  { id: 'frdla_ledger', label: 'FRDLA Guarantee Ledger', shortLabel: 'FRDLA', icon: ShieldAlert, section: 'tools' },
  { id: 'rulebook', label: 'SOE Act Rulebook', shortLabel: 'Rulebook', icon: BookOpen, section: 'tools' },
  { id: 'statement_audit', label: 'Statement Audit', shortLabel: 'Audit', icon: FileSpreadsheet, section: 'tools' },
  { id: 'private_vault', label: 'Private Local Vault', shortLabel: 'Vault', icon: Lock, section: 'tools' },
];

export function LeftNavRail({
  activeRoute,
  onSelectRoute,
  collapsed,
  onToggleCollapsed,
  fiscalYears,
  activeYear,
  onYearChange,
  internalItemCount,
  onOpenCommandPalette,
  totalSoeCount,
}: LeftNavRailProps) {
  const portfolioItems = NAV_ITEMS.filter((i) => i.section === 'portfolio');
  const toolItems = NAV_ITEMS.filter((i) => i.section === 'tools');
  const shortcutLabel = getShortcutLabel();

  return (
    <aside
      aria-label="Primary workbench navigation"
      className={`no-print flex shrink-0 flex-col border-r border-[#E2E8F0] bg-[#FFFFFF] transition-[width] duration-150 ${
        collapsed ? 'w-[48px]' : 'w-[220px]'
      }`}
    >
      {/* Top Navy Emblem Strip */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#0A1D35] bg-[#0F294A] px-2.5 text-white">
        {!collapsed && (
          <div className="flex min-w-0 items-center gap-2">
            <Landmark className="h-4 w-4 shrink-0 text-[#6EE7B7]" />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[12px] font-semibold tracking-tight text-white">
                CF Workbench
              </div>
              <div className="truncate text-[10px] font-normal text-[#CBD5E1]">
                Finance Division
              </div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#1E3A5F] bg-[#16365E] text-[#E2E8F0] hover:bg-[#1E4474] ${
            collapsed ? 'mx-auto' : ''
          }`}
        >
          {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Command Palette Trigger */}
      <div className="border-b border-[#E2E8F0] p-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          title={`Open Command Palette (${shortcutLabel})`}
          className={`flex w-full items-center rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#475569] hover:border-[#065F46] hover:text-[#0F172A] ${
            collapsed ? 'h-7 justify-center px-0' : 'justify-between px-2 py-1.5'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#475569]" />
            {!collapsed && <span>Search...</span>}
          </span>
          {!collapsed && (
            <kbd className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-1 py-0.5 font-mono text-[10px] text-[#475569]">
              {shortcutLabel}
            </kbd>
          )}
        </button>
      </div>

      {/* Nav Sections */}
      <nav className="ledger-scroll flex-1 overflow-y-auto py-2">
        {!collapsed && (
          <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Portfolios
          </div>
        )}
        <div className="space-y-0.5 px-1.5">
          {portfolioItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectRoute(item.id)}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                className={`group flex w-full items-center rounded-sm border text-left text-[12px] font-medium transition-colors ${
                  collapsed ? 'h-8 justify-center px-0' : 'justify-between gap-2 px-2 py-1.5'
                } ${
                  active
                    ? 'border-[#065F46]/30 bg-[#F0FDF4] text-[#065F46]'
                    : 'border-transparent text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-[#065F46]' : 'text-[#64748B] group-hover:text-[#0F172A]'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.id === 'wing_overview' && (
                  <span className="font-mono text-[10px] tabular-nums text-[#64748B]">
                    {totalSoeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="my-2 border-t border-[#E2E8F0]" />

        {!collapsed && (
          <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Risk &amp; Legal
          </div>
        )}
        <div className="space-y-0.5 px-1.5">
          {toolItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectRoute(item.id)}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                className={`group flex w-full items-center rounded-sm border text-left text-[12px] font-medium transition-colors ${
                  collapsed ? 'h-8 justify-center px-0' : 'justify-between gap-2 px-2 py-1.5'
                } ${
                  active
                    ? 'border-[#065F46]/30 bg-[#F0FDF4] text-[#065F46]'
                    : 'border-transparent text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-[#065F46]' : 'text-[#64748B] group-hover:text-[#0F172A]'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.id === 'private_vault' && (
                  <span
                    className={`rounded-sm border px-1 py-0.2 font-mono text-[10px] tabular-nums ${
                      internalItemCount > 0
                        ? 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                    }`}
                  >
                    {internalItemCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Bottom Fiscal Year Switcher & Offline PWA Lock */}
      <div className="shrink-0 border-t border-[#E2E8F0] bg-[#F8FAFC] p-2">
        {!collapsed ? (
          <div className="space-y-2">
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                Fiscal Year
              </div>
              <div className="grid grid-cols-4 gap-1">
                {fiscalYears.map((yr) => {
                  const isActive = yr === activeYear;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => onYearChange(yr)}
                      className={`rounded-sm border py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                        isActive
                          ? 'border-[#065F46] bg-[#065F46] text-white'
                          : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] hover:border-[#0F294A] hover:text-[#0F172A]'
                      }`}
                    >
                      FY{String(yr).slice(-2)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
                <Lock className="h-3 w-3" />
                Offline PWA
              </span>
              <span className="font-mono text-[10px] text-[#64748B]">FY{activeYear}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <span
              title={`Fiscal Year FY${activeYear}`}
              className="font-mono text-[10px] font-semibold text-[#0F294A]"
            >
              {String(activeYear).slice(-2)}
            </span>
            <span title="Offline PWA — zero external upload" className="text-[#15803D]">
              <Lock className="h-3.5 w-3.5" />
            </span>
          </div>
        )}
      </div>
    </aside>
  );
}
