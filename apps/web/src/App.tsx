import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  mergeWorkbenchData,
  runAnalystMission,
  type AnalystMissionRequest,
  type FinancialAnnual,
  type PrivateVaultOverlay,
  type ProposedGuaranteeInput,
  type WorkbenchDataset,
} from '@cf-workbench/domain-rules';
import { AlertCircle, BarChart3, FileSpreadsheet, FileText, Lock, ShieldAlert } from 'lucide-react';
import { loadPublicBaseline } from './lib/dataLoader';
import { loadVaultOverlay } from './lib/vaultDb';
import { SecretariatHeader, type DeskFilter } from './components/SecretariatHeader';
import { PortfolioModule } from './modules/portfolio/PortfolioModule';
import { FrdlaStressModule } from './modules/fiscal-risk/FrdlaStressModule';
import { StatementAuditModule } from './modules/statement-eval/StatementAuditModule';
import { PrivateVaultModule } from './modules/private-vault/PrivateVaultModule';
import { BriefingSheetPane } from './modules/analyst/BriefingSheetPane';

type WorkspaceTab = 'portfolio' | 'fiscal_risk' | 'statement_audit' | 'private_vault';

const WORKSPACE_TABS: readonly {
  readonly id: WorkspaceTab;
  readonly label: string;
  readonly icon: typeof BarChart3;
}[] = [
  { id: 'portfolio', label: 'Portfolio Ledger', icon: BarChart3 },
  { id: 'fiscal_risk', label: 'FRDLA & Stress', icon: ShieldAlert },
  { id: 'statement_audit', label: 'Statement Audit', icon: FileSpreadsheet },
  { id: 'private_vault', label: 'Private Vault', icon: Lock },
];

export function App() {
  const [baseline, setBaseline] = useState<WorkbenchDataset | null>(null);
  const [overlay, setOverlay] = useState<PrivateVaultOverlay>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeDesk, setActiveDesk] = useState<DeskFilter>('ALL');
  const [activeYear, setActiveYear] = useState<number>(2025);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('portfolio');
  const [mobileShowBrief, setMobileShowBrief] = useState(false);
  const [selectedSoeId, setSelectedSoeId] = useState<string | null>(null);

  const [mission, setMission] = useState<AnalystMissionRequest>({
    missionType: 'ecc_summary',
    soeId: 'pesco',
    fiscalYear: 2025,
    actionType: 'Sovereign_Guarantee',
    boardAgendaItems: [],
    queryKeywords: [],
  });

  const refreshVault = useCallback(async () => {
    const nextOverlay = await loadVaultOverlay();
    setOverlay(nextOverlay);
  }, []);

  const boot = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [bundle, loadedOverlay] = await Promise.all([
        loadPublicBaseline(),
        loadVaultOverlay(),
      ]);
      setBaseline(bundle.dataset);
      setOverlay(loadedOverlay);

      const years = bundle.dataset.macro_frdla_params
        .map((m) => m.fiscal_year)
        .sort((a, b) => b - a);
      const latestYear = years[0] ?? 2025;
      const defaultSoe = bundle.dataset.soes_master[0]?.soe_id ?? 'pesco';

      setActiveYear(latestYear);
      setMission((prev) => ({
        ...prev,
        fiscalYear: latestYear,
        soeId: prev.soeId ?? defaultSoe,
      }));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  const merged = useMemo(
    () => (baseline ? mergeWorkbenchData(baseline, overlay) : null),
    [baseline, overlay],
  );

  const fiscalYears = useMemo(() => {
    if (!merged) return [2025, 2024, 2023];
    const set = new Set(merged.dataset.macro_frdla_params.map((m) => m.fiscal_year));
    return Array.from(set).sort((a, b) => b - a);
  }, [merged]);

  const internalItemCount = useMemo(() => {
    if (!merged) return 0;
    const c = merged.overlayCounts;
    return (
      c.internal_circulars +
      c.custom_rules +
      c.soes_master +
      c.financials_annual +
      c.fiscal_flows +
      c.debt_and_guarantees +
      c.governance_compliance
    );
  }, [merged]);

  const analystResult = useMemo(() => {
    if (!merged) return null;
    return runAnalystMission(
      {
        ...mission,
        fiscalYear: activeYear,
      },
      merged.dataset,
    );
  }, [merged, mission, activeYear]);

  const handleDraftEccViews = useCallback((soeId: string) => {
    setMission((prev) => ({
      ...prev,
      missionType: 'ecc_summary',
      soeId,
      actionType: 'Sovereign_Guarantee',
      customFinancial: undefined,
    }));
    setMobileShowBrief(true);
  }, []);

  const handlePrepareBoardBrief = useCallback((soeId: string) => {
    setMission((prev) => ({
      ...prev,
      missionType: 'board_brief',
      soeId,
      actionType: 'Board_Agenda',
      boardAgendaItems: ['SCI_Business_Plan'],
      customFinancial: undefined,
    }));
    setMobileShowBrief(true);
  }, []);

  const handleApplyProposalToBrief = useCallback((proposal: ProposedGuaranteeInput) => {
    setMission((prev) => ({
      ...prev,
      missionType: 'ecc_summary',
      soeId: proposal.soeId ?? prev.soeId,
      actionType: 'Sovereign_Guarantee',
      proposedGuarantee: proposal,
      customFinancial: undefined,
    }));
    setMobileShowBrief(true);
  }, []);

  const handleSendAuditToBrief = useCallback((financial: FinancialAnnual) => {
    setMission((prev) => ({
      ...prev,
      missionType: 'statement_audit',
      soeId: financial.soe_id,
      actionType: 'Portfolio_Review',
      customFinancial: financial,
    }));
    setMobileShowBrief(true);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--bg-paper)] p-6">
        <div className="mx-auto max-w-6xl space-y-4">
          <div className="h-12 border border-[var(--rule-hairline)] bg-[var(--bg-surface)] animate-pulse" />
          <div className="grid grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-20 border border-[var(--rule-hairline)] bg-[var(--bg-surface)] animate-pulse"
              />
            ))}
          </div>
          <div className="h-80 border border-[var(--rule-hairline)] bg-[var(--bg-surface)] animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !merged || !analystResult) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-paper)] p-6">
        <div className="max-w-md border border-[#9E2A2B]/40 border-t-[3px] border-t-[#9E2A2B] bg-[var(--bg-surface)] p-6">
          <div className="flex items-center gap-2 text-[#9E2A2B]">
            <AlertCircle className="h-5 w-5" />
            <h1 className="font-serif-official text-lg font-semibold">
              Unable to load workbench baseline
            </h1>
          </div>
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            {loadError ?? 'Baseline dataset failed to initialize.'}
          </p>
          <button
            type="button"
            onClick={() => void boot()}
            className="mt-4 border border-[var(--treasury-green)] bg-[var(--treasury-green)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#083c2b]"
          >
            Retry loading
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <SecretariatHeader
        activeDesk={activeDesk}
        onDeskChange={(desk) => {
          setActiveDesk(desk);
          if (desk !== 'ALL' && desk !== 'CMU') {
            setMission((prev) => ({ ...prev, desk }));
          }
        }}
        fiscalYears={fiscalYears}
        activeYear={activeYear}
        onYearChange={(year) => {
          setActiveYear(year);
          setMission((prev) => ({ ...prev, fiscalYear: year }));
        }}
        internalItemCount={internalItemCount}
        onOpenVault={() => {
          setActiveTab('private_vault');
          setMobileShowBrief(false);
        }}
      />

      {/* Mobile Briefing Toggle */}
      <div className="no-print flex border-b border-[var(--rule-hairline)] bg-[var(--bg-surface)] lg:hidden">
        <button
          type="button"
          onClick={() => setMobileShowBrief(false)}
          className={`flex-1 border-b-2 px-3 py-2 text-xs font-medium ${
            !mobileShowBrief
              ? 'border-[var(--treasury-green)] text-[var(--treasury-green)]'
              : 'border-transparent text-[var(--ink-muted)]'
          }`}
        >
          Workspace
        </button>
        <button
          type="button"
          onClick={() => setMobileShowBrief(true)}
          className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium ${
            mobileShowBrief
              ? 'border-[var(--treasury-green)] text-[var(--treasury-green)]'
              : 'border-transparent text-[var(--ink-muted)]'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Official Brief
        </button>
      </div>

      <main className="mx-auto max-w-[1600px] px-4 py-4 lg:px-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Workspace */}
          <div className={`no-print space-y-3 lg:col-span-7 ${mobileShowBrief ? 'hidden lg:block' : 'block'}`}>
            <nav
              aria-label="Workbench modules"
              className="flex flex-wrap border-b border-[var(--rule-hairline)] bg-[var(--bg-surface)]"
            >
              {WORKSPACE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'border-[var(--treasury-green)] text-[var(--treasury-green)]'
                        : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {activeTab === 'portfolio' && (
              <PortfolioModule
                dataset={merged.dataset}
                provenance={merged.provenance}
                activeDesk={activeDesk}
                activeYear={activeYear}
                selectedSoeId={selectedSoeId}
                onSelectSoe={setSelectedSoeId}
                onDraftEccViews={handleDraftEccViews}
                onPrepareBoardBrief={handlePrepareBoardBrief}
              />
            )}

            {activeTab === 'fiscal_risk' && (
              <FrdlaStressModule
                dataset={merged.dataset}
                activeYear={activeYear}
                onApplyProposalToBrief={handleApplyProposalToBrief}
              />
            )}

            {activeTab === 'statement_audit' && (
              <StatementAuditModule
                dataset={merged.dataset}
                activeYear={activeYear}
                onSendAuditToBrief={handleSendAuditToBrief}
              />
            )}

            {activeTab === 'private_vault' && (
              <PrivateVaultModule
                dataset={merged.dataset}
                overlay={overlay}
                overlayCounts={merged.overlayCounts}
                onVaultChanged={refreshVault}
              />
            )}
          </div>

          {/* Right Official Briefing Sheet Pane */}
          <div className={`print-only-root lg:col-span-5 ${mobileShowBrief ? 'block' : 'hidden lg:block'}`}>
            <div className="lg:sticky lg:top-[68px]">
              <BriefingSheetPane
                dataset={merged.dataset}
                mission={mission}
                onMissionChange={(patch) => setMission((prev) => ({ ...prev, ...patch }))}
                result={analystResult}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
