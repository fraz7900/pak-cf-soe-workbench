import { useEffect, useMemo, useRef, useState } from 'react';
import { DOCUMENT_TYPE_LABELS, changeLabel, changesTo, documentTypeOf, type MergedWorkbenchDataset } from '@cf-workbench/domain-rules';
import { formatEffectiveDate } from './Formatters';
import { BookOpen, Building2, CornerDownLeft, Layers, Lock, Search, X } from 'lucide-react';
import type { NavRouteId } from '../types/workbench';

interface CommandPaletteProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly dataset: MergedWorkbenchDataset;
  readonly onNavigateRoute: (route: NavRouteId) => void;
  readonly onSelectSoe: (soeId: string, deskRoute: NavRouteId) => void;
  readonly onSelectClause: (clauseId: string, queryHint: string) => void;
}

interface PaletteItem {
  readonly id: string;
  readonly group: 'Navigation' | 'SOEs' | 'Statutes & Your Documents';
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly searchText: string;
  readonly action: () => void;
}

const NAV_COMMANDS: readonly {
  readonly id: NavRouteId;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
}[] = [
  { id: 'home', title: 'Start', subtitle: 'Choose what you want to do', badge: 'VIEW' },
  { id: 'wing_overview', title: 'Companies', subtitle: 'The companies held, compared', badge: 'VIEW' },
  { id: 'case_note', title: 'Case note', subtitle: 'ECC / CCoSOE views and board briefs', badge: 'NOTE' },
  { id: 'cf_1', title: 'CF-I: Energy & Power', subtitle: 'Companies assigned to this desk', badge: 'CF-I' },
  { id: 'cf_2', title: 'CF-II: Transport & Infra', subtitle: 'Companies assigned to this desk', badge: 'CF-II' },
  { id: 'cf_3', title: 'CF-III: Commodities & Industry', subtitle: 'Companies assigned to this desk', badge: 'CF-III' },
  { id: 'cf_4', title: 'CF-IV: Governance & Misc PSEs', subtitle: 'Companies assigned to this desk', badge: 'CF-IV' },
  { id: 'frdla_ledger', title: 'Guarantee limits', subtitle: 'FRDL Act 2% and 10% limits, loan defaults and facility list', badge: 'RISK' },
  { id: 'rulebook', title: 'Laws and OMs', subtitle: 'SOE Act, policy, PFM Act and your documents, with page numbers', badge: 'LAW' },
  { id: 'statement_audit', title: 'Check accounts', subtitle: 'Read a statement and compare its ratios', badge: 'AUDIT' },
  { id: 'private_vault', title: 'Your documents', subtitle: 'Documents, Excel figures, rules and encrypted backup', badge: 'VAULT' },
];

function deskToRoute(desk: string | null): NavRouteId {
  switch (desk) {
    case 'CF-I':
      return 'cf_1';
    case 'CF-II':
      return 'cf_2';
    case 'CF-III':
      return 'cf_3';
    case 'CF-IV':
      return 'cf_4';
    default:
      return 'wing_overview';
  }
}

export function getShortcutLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl K';
  const platform = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`.toLowerCase();
  return /mac|iphone|ipad|ipod/.test(platform) ? '⌘K' : 'Ctrl K';
}

export function CommandPalette({
  open,
  onClose,
  dataset,
  onNavigateRoute,
  onSelectSoe,
  onSelectClause,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const shortcutLabel = useMemo(() => getShortcutLabel(), []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (document.activeElement instanceof HTMLElement) {
        openerRef.current = document.activeElement;
      }
      setQuery('');
      setActiveIndex(0);
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      const timer = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }

    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    if (openerRef.current && document.contains(openerRef.current)) {
      openerRef.current.focus();
      openerRef.current = null;
    }
    return undefined;
  }, [open]);

  const allItems = useMemo<readonly PaletteItem[]>(() => {
    const navItems: PaletteItem[] = NAV_COMMANDS.map((n) => ({
      id: `nav-${n.id}`,
      group: 'Navigation',
      title: n.title,
      subtitle: n.subtitle,
      badge: n.badge,
      searchText: `${n.title} ${n.subtitle} ${n.badge}`.toLowerCase(),
      action: () => {
        onNavigateRoute(n.id);
        onClose();
      },
    }));

    const soeItems: PaletteItem[] = dataset.soes_master.map((s) => ({
      id: `soe-${s.soe_id}`,
      group: 'SOEs',
      title: `${s.short_name} — ${s.name}`,
      subtitle: s.administrative_ministry ? `${s.sector} · ${s.administrative_ministry}` : s.sector,
      badge: s.cf_desk ?? 'SOE',
      searchText: `${s.short_name} ${s.name} ${s.sector} ${s.cf_desk ?? ''} ${s.soe_id}`.toLowerCase(),
      action: () => {
        onSelectSoe(s.soe_id, deskToRoute(s.cf_desk));
        onClose();
      },
    }));

    const clauseItems: PaletteItem[] = dataset.statutory_corpus.map((c) => ({
      id: `clause-${c.clause_id}`,
      group: 'Statutes & Your Documents',
      title: `${c.section_ref} — ${c.title}`,
      subtitle: `${c.instrument.replace(/_/g, ' ')} · Effective ${formatEffectiveDate(c.effective_date)}${c.amendment_note ? ` · ${c.amendment_note}` : ''}`,
      badge: c.instrument.replace(/_/g, ' ').slice(0, 12),
      searchText: `${c.section_ref} ${c.title} ${c.instrument} ${c.text} ${c.amendment_note ?? ''} ${c.trigger_tags.join(' ')}`.toLowerCase(),
      action: () => {
        onSelectClause(c.clause_id, c.section_ref);
        onClose();
      },
    }));

    const changes = changesTo(dataset.internal_circulars);
    const omItems: PaletteItem[] = dataset.internal_circulars.map((om) => ({
      id: `om-${om.circular_id}`,
      group: 'Statutes & Your Documents',
      title: `${om.om_reference} — ${om.title}`,
      // The warning comes first: the line is cut off when it is long.
      subtitle: [
        ...(changes.get(om.circular_id) ?? []).map(changeLabel),
        `${DOCUMENT_TYPE_LABELS[documentTypeOf(om)]} · ${om.issuing_wing} · ${om.issue_date}`,
      ].join(' · '),
      badge: DOCUMENT_TYPE_LABELS[documentTypeOf(om)].toUpperCase(),
      searchText: `${om.om_reference} ${om.title} ${om.body_text} ${om.issuing_wing}`.toLowerCase(),
      action: () => {
        onSelectClause(om.circular_id, om.om_reference);
        onClose();
      },
    }));

    return [...navItems, ...soeItems, ...omItems, ...clauseItems];
  }, [dataset, onNavigateRoute, onSelectSoe, onSelectClause, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allItems.slice(0, 18);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return allItems
      .filter((item) => tokens.every((tok) => item.searchText.includes(tok)))
      .slice(0, 24);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].action();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  const activeOptionId = filtered[activeIndex]
    ? `command-option-${filtered[activeIndex].id}`
    : undefined;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Global command palette"
      className="command-dialog no-print m-auto mt-[12vh] w-[calc(100%-2rem)] max-w-[640px] overflow-hidden rounded-sm border border-[#0F294A] bg-[#FFFFFF] p-0 text-[#0F172A]"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <>
          {/* Search Header */}
      <div className="flex items-center gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
        <Search className="h-4 w-4 shrink-0 text-[#0F294A]" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="command-palette-listbox"
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Jump to SOE (OGDCL, QESCO), clause (Section 22, IFRS), or view..."
          className="flex-1 bg-transparent text-[14.5px] text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
        />
        <kbd className="hidden rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[12px] text-[#475569] sm:inline">
          {shortcutLabel}
        </kbd>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close command palette"
          className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-1 text-[#475569] hover:text-[#0F172A]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Results List */}
      <div
        id="command-palette-listbox"
        role="listbox"
        aria-label="Command palette results"
        className="ledger-scroll max-h-[55vh] overflow-y-auto py-1"
      >
        {filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-[14.5px] text-[#475569]">
            No matching SOEs, statutory clauses, or views for &ldquo;{query}&rdquo;. Not every federal SOE is held.
          </div>
        ) : (
          filtered.map((item, idx) => {
            const isSelected = idx === activeIndex;
            const prevGroup = idx > 0 ? filtered[idx - 1]?.group : null;
            const showHeader = item.group !== prevGroup;
            const optionId = `command-option-${item.id}`;
            const Icon =
              item.group === 'Navigation'
                ? item.badge === 'VAULT'
                  ? Lock
                  : Layers
                : item.group === 'SOEs'
                  ? Building2
                  : BookOpen;

            return (
              <div key={item.id}>
                {showHeader && (
                  <div
                    role="presentation"
                    className="px-3 pb-1 pt-2 text-[12px] font-semibold uppercase tracking-wider text-[#64748B]"
                  >
                    {item.group}
                  </div>
                )}
                <button
                  id={optionId}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.action}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                    isSelected ? 'bg-[#F0FDF4] text-[#0F172A]' : 'bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-[#065F46]' : 'text-[#64748B]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[14.5px] font-medium">{item.title}</div>
                      <div className="truncate text-[13px] text-[#475569]">{item.subtitle}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-sm border px-1.5 py-0.5 font-mono text-[12px] font-medium ${
                        item.badge === 'INTERNAL OM'
                          ? 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]'
                          : isSelected
                            ? 'border-[#065F46]/35 bg-[#FFFFFF] text-[#065F46]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                      }`}
                    >
                      {item.badge}
                    </span>
                    {isSelected && <CornerDownLeft className="h-3.5 w-3.5 text-[#065F46]" />}
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Hints */}
      <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 font-mono text-[12px] text-[#64748B]">
        <span>↑↓ Navigate · Enter Open · Esc Close · {shortcutLabel} Toggle</span>
        <span>
          {dataset.soes_master.length} entities · {dataset.statutory_corpus.length} clauses ·{' '}
          {dataset.internal_circulars.length} of your documents
        </span>
      </div>
        </>
      )}
    </dialog>
  );
}
