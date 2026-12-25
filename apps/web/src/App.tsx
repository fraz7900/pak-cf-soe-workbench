import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  latestFinancialYear,
  mergeWorkbenchData,
  runAnalystMission,
  selectDefaultFrdlaMacro,
  type AnalystMissionRequest,
  type FinancialAnnual,
  type PrivateVaultOverlay,
  type ProposedGuaranteeInput,
  type WorkbenchDataset,
} from '@cf-workbench/domain-rules';
import { AlertCircle } from 'lucide-react';
import { loadPublicBaseline } from './lib/dataLoader';
import { OfflineNote, offlineDataNotes } from './components/OfflineNote';
import { loadVaultOverlay } from './lib/vaultDb';
import { LeftNavRail } from './components/LeftNavRail';
import { TopKpiStrip } from './components/TopKpiStrip';
import { RightInspectorPane } from './components/RightInspectorPane';
import { CommandPalette } from './components/CommandPalette';
import { TaskHome } from './modules/home/TaskHome';
import { assignedDesks } from './utils/desks';
import { PortfolioModule } from './modules/portfolio/PortfolioModule';
import { FrdlaStressModule } from './modules/fiscal-risk/FrdlaStressModule';
import { RulebookModule } from './modules/rulebook/RulebookModule';
import { StatementAuditModule } from './modules/statement-eval/StatementAuditModule';
import { PrivateVaultModule } from './modules/private-vault/PrivateVaultModule';
import {
  navRouteToDesk,
  type InspectionRecord,
  type InspectorTab,
  type NavRouteId,
} from './types/workbench';
import { EMPTY_CASE, type CaseDraft } from './modules/analyst/CaseForm';
import { applyMissionPatch, caseDetailsFrom } from './modules/analyst/missionState';

const DEFAULT_INSPECTOR_WIDTH = 460;

interface Draft {
  readonly notes: string;
  readonly citations: readonly string[];
  readonly caseDraft: CaseDraft;
}

const EMPTY_DRAFT: Draft = { notes: '', citations: [], caseDraft: EMPTY_CASE };

export function App() {
  const [baseline, setBaseline] = useState<WorkbenchDataset | null>(null);
  const [overlay, setOverlay] = useState<PrivateVaultOverlay>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeRoute, setActiveRoute] = useState<NavRouteId>('home');
  // The side panel stays closed until something needs it.
  const [panelOpen, setPanelOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  // null = no explicit choice: each view uses the latest year that has its figures.
  const [yearSelection, setYearSelection] = useState<number | null>(null);
  const [selectedSoeId, setSelectedSoeId] = useState<string | null>(null);
  // A new object per request, so asking for the same clause twice opens it again.
  const [rulebookRequest, setRulebookRequest] = useState({ query: '' });

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('drafter');
  const [inspectorWidth, setInspectorWidth] = useState<number>(DEFAULT_INSPECTOR_WIDTH);
  const [inspectionRecord, setInspectionRecord] = useState<InspectionRecord | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // Notes and citations are kept with the brief being written (by company, or by desk).
  const [drafts, setDrafts] = useState<Readonly<Record<string, Draft>>>({});

  const [mission, setMission] = useState<AnalystMissionRequest>({
    missionType: 'ecc_summary',
    soeId: 'pesco',
    actionType: 'Sovereign_Guarantee',
    boardAgendaItems: [],
    queryKeywords: [],
  });

  const draftKey = mission.missionType === 'desk_brief' ? `portfolio:${mission.desk ?? 'all'}` : (mission.soeId ?? 'none');
  const { notes: draftNotes, citations: insertedCitations, caseDraft } = drafts[draftKey] ?? EMPTY_DRAFT;
  const updateDraft = useCallback(
    (change: (draft: Draft) => Draft) => {
      setDrafts((prev) => ({ ...prev, [draftKey]: change(prev[draftKey] ?? EMPTY_DRAFT) }));
    },
    [draftKey],
  );
  const setDraftNotes = useCallback(
    (notes: string) => updateDraft((draft) => ({ ...draft, notes })),
    [updateDraft],
  );

  const changeCase = useCallback(
    (patch: Partial<CaseDraft>) => {
      updateDraft((draft) => ({ ...draft, caseDraft: { ...draft.caseDraft, ...patch } }));
      // A typed or cleared amount replaces whatever the guarantee ledger applied.
      if (patch.amount !== undefined) {
        setMission((prev) => ({ ...prev, proposedGuarantee: undefined }));
      }
    },
    [updateDraft],
  );

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const soeYear =
    yearSelection ?? (merged ? latestFinancialYear(merged.dataset.financials_annual) : null) ?? 2025;
  const frdlaYear =
    yearSelection ??
    (merged ? selectDefaultFrdlaMacro(merged.dataset.macro_frdla_params)?.fiscal_year : undefined) ??
    soeYear;
  const activeYear = activeRoute === 'frdla_ledger' ? frdlaYear : soeYear;

  const fiscalYears = useMemo(() => {
    if (!merged) return [];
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

  const activeDesk = useMemo(() => navRouteToDesk(activeRoute), [activeRoute]);

  const analystResult = useMemo(() => {
    if (!merged) return null;
    return runAnalystMission(
      {
        ...mission,
        caseDetails: caseDetailsFrom(mission.soeId, caseDraft),
        dataNotes: offlineDataNotes(),
        fiscalYear: yearSelection ?? undefined,
        macroFiscalYear: yearSelection ?? undefined,
      },
      merged.dataset,
    );
  }, [merged, mission, yearSelection, caseDraft]);

  const handleInspect = useCallback((record: InspectionRecord) => {
    setInspectionRecord(record);
    setInspectorTab('provenance');
    setPanelOpen(true);
  }, []);

  const showDrafter = useCallback(() => {
    setInspectorTab('drafter');
    setPanelOpen(true);
  }, []);

  const handleInsertCitation = useCallback((citation: string) => {
    updateDraft(({ notes, citations, ...draft }) => ({
      ...draft,
      citations: citations.includes(citation) ? citations : [...citations, citation],
      notes: notes.includes(citation) ? notes : notes.trim() ? `${notes.trim()}\n${citation}` : citation,
    }));
    showDrafter();
  }, [updateDraft, showDrafter]);

  const handleRemoveCitation = useCallback((index: number) => {
    updateDraft(({ notes, citations, ...draft }) => ({
      ...draft,
      citations: citations.filter((_, i) => i !== index),
      notes: notes
        .split('\n')
        .filter((line) => line !== citations[index])
        .join('\n'),
    }));
  }, [updateDraft]);

  const handleDraftEccViews = useCallback((soeId: string) => {
    setMission((prev) =>
      applyMissionPatch(prev, {
        missionType: 'ecc_summary',
        soeId,
        actionType: 'Sovereign_Guarantee',
        customFinancial: undefined,
      }),
    );
    showDrafter();
  }, [showDrafter]);

  const handlePrepareBoardBrief = useCallback((soeId: string) => {
    setMission((prev) =>
      applyMissionPatch(prev, {
        missionType: 'board_brief',
        soeId,
        actionType: 'Board_Agenda',
        boardAgendaItems: ['SCI_Business_Plan'],
        customFinancial: undefined,
      }),
    );
    showDrafter();
  }, [showDrafter]);

  const handleApplyProposalToBrief = useCallback((proposal: ProposedGuaranteeInput) => {
    // Recorded with that company's case, so it survives a visit to another company.
    const key = proposal.soeId ?? mission.soeId;
    if (key) {
      setDrafts((prev) => {
        const draft = prev[key] ?? EMPTY_DRAFT;
        const caseDraft = {
          ...draft.caseDraft,
          amount: String(proposal.amountPkrB),
          riskWeightPct: proposal.riskWeightPct,
        };
        return { ...prev, [key]: { ...draft, caseDraft } };
      });
    }
    setMission((prev) =>
      applyMissionPatch(prev, {
        missionType: 'ecc_summary',
        soeId: proposal.soeId ?? prev.soeId,
        actionType: 'Sovereign_Guarantee',
        proposedGuarantee: proposal,
        customFinancial: undefined,
      }),
    );
    showDrafter();
  }, [mission.soeId, showDrafter]);

  const handleSendAuditToBrief = useCallback((financial: FinancialAnnual) => {
    setMission((prev) =>
      applyMissionPatch(prev, {
        missionType: 'statement_audit',
        soeId: financial.soe_id,
        actionType: 'Portfolio_Review',
        customFinancial: financial,
      }),
    );
    showDrafter();
  }, [showDrafter]);

  const handleSelectRoute = useCallback((route: NavRouteId) => {
    setActiveRoute(route);
    setPanelOpen(false);
    if (route === 'case_note') setInspectorTab('drafter');
    const desk = navRouteToDesk(route);
    if (desk !== 'ALL') {
      setMission((prev) => ({ ...prev, desk }));
    }
  }, []);

  const handleLookUp = useCallback(
    (soeId: string) => {
      handleSelectRoute('wing_overview');
      setSelectedSoeId(soeId);
    },
    [handleSelectRoute],
  );

  const handlePrepareNote = useCallback(
    (soeId: string) => {
      handleDraftEccViews(soeId);
      handleSelectRoute('case_note');
    },
    [handleDraftEccViews, handleSelectRoute],
  );

  const panelMode = activeRoute === 'case_note' ? 'page' : panelOpen ? 'side' : 'closed';

  const isPortfolioView =
    activeRoute === 'wing_overview' ||
    activeRoute === 'cf_1' ||
    activeRoute === 'cf_2' ||
    activeRoute === 'cf_3' ||
    activeRoute === 'cf_4';

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-4">
        <div className="space-y-3">
          <div className="h-12 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] animate-pulse" />
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-14 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] animate-pulse"
              />
            ))}
          </div>
          <div className="h-80 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !merged || !analystResult) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
        <div className="max-w-md rounded-sm border border-[#B91C1C]/40 border-t-[3px] border-t-[#B91C1C] bg-[#FFFFFF] p-6">
          <div className="flex items-center gap-2 text-[#B91C1C]">
            <AlertCircle className="h-5 w-5" />
            <h1 className="text-[18px] font-semibold">Unable to load workbench baseline</h1>
          </div>
          <p className="mt-2 text-[14px] text-[#475569]">
            {loadError ?? 'Baseline dataset failed to initialize.'}
          </p>
          <button
            type="button"
            onClick={() => void boot()}
            className="mt-4 rounded-sm border border-[#065F46] bg-[#065F46] px-3 py-1.5 text-[14px] font-medium text-white hover:bg-[#054d39]"
          >
            Retry loading
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] lg:h-screen lg:flex-row lg:overflow-hidden">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-sm focus:border focus:border-[#065F46] focus:bg-[#FFFFFF] focus:px-3 focus:py-1.5 focus:text-[14px] focus:font-semibold focus:text-[#0F294A]"
      >
        Skip to main workspace
      </a>
      {/* Zone 1: Left Navigation Rail */}
      <LeftNavRail
        activeRoute={activeRoute}
        onSelectRoute={handleSelectRoute}
        collapsed={railCollapsed}
        onToggleCollapsed={() => setRailCollapsed((c) => !c)}
        fiscalYears={fiscalYears}
        activeYear={activeYear}
        onYearChange={setYearSelection}
        internalItemCount={internalItemCount}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        totalSoeCount={merged.dataset.soes_master.length}
        desks={assignedDesks(merged.dataset.soes_master)}
      />

      {/* Zone 2: Center Quantitative Canvas */}
      <div
        className={`no-print min-w-0 flex-col overflow-hidden bg-[#F8FAFC] ${panelMode === 'page' ? 'hidden' : 'flex flex-1'}`}
      >
        <OfflineNote />
        {/* Totals for all companies are noise beside one company’s details. */}
        {isPortfolioView && !selectedSoeId && (
          <TopKpiStrip
            dataset={merged.dataset}
            activeDesk={activeDesk}
            activeYear={soeYear}
            frdlaYear={frdlaYear}
            onInspect={handleInspect}
          />
        )}

        <main id="main-workspace" tabIndex={-1} className="ledger-scroll flex-1 overflow-y-auto p-3 space-y-3 focus:outline-none">
          {activeRoute === 'home' && (
            <TaskHome
              soes={merged.dataset.soes_master}
              onOpen={handleSelectRoute}
              onLookUp={handleLookUp}
              onPrepareNote={handlePrepareNote}
            />
          )}

          {isPortfolioView && (
            <PortfolioModule
              dataset={merged.dataset}
              provenance={merged.provenance}
              activeDesk={activeDesk}
              activeYear={activeYear}
              selectedSoeId={selectedSoeId}
              onSelectSoe={setSelectedSoeId}
              onDraftEccViews={handleDraftEccViews}
              onPrepareBoardBrief={handlePrepareBoardBrief}
              onInspect={handleInspect}
            />
          )}

          {activeRoute === 'frdla_ledger' && (
            <FrdlaStressModule
              dataset={merged.dataset}
              activeYear={activeYear}
              onApplyProposalToBrief={handleApplyProposalToBrief}
              onInspect={handleInspect}
            />
          )}

          {activeRoute === 'rulebook' && (
            <RulebookModule
              dataset={merged.dataset}
              request={rulebookRequest}
              onInsertCitation={handleInsertCitation}
              onInspect={handleInspect}
            />
          )}

          {activeRoute === 'statement_audit' && (
            <StatementAuditModule
              dataset={merged.dataset}
              activeYear={activeYear}
              onSendAuditToBrief={handleSendAuditToBrief}
            />
          )}

          {activeRoute === 'private_vault' && (
            <PrivateVaultModule
              dataset={merged.dataset}
              overlay={overlay}
              overlayCounts={merged.overlayCounts}
              onVaultChanged={refreshVault}
            />
          )}
        </main>
      </div>

      {/* Zone 3: Resizable Right Contextual Inspector / Policy Drafter */}
      <RightInspectorPane
        dataset={merged.dataset}
        activeYear={activeYear}
        widthPx={inspectorWidth}
        onWidthChange={setInspectorWidth}
        mode={panelMode}
        onClose={() => setPanelOpen(false)}
        activeTab={inspectorTab}
        onTabChange={setInspectorTab}
        inspectionRecord={inspectionRecord}
        onInsertCitation={handleInsertCitation}
        mission={mission}
        onMissionChange={(patch) => setMission((prev) => applyMissionPatch(prev, patch))}
        result={analystResult}
        draftNotes={draftNotes}
        onDraftNotesChange={setDraftNotes}
        insertedCitations={insertedCitations}
        onRemoveCitation={handleRemoveCitation}
        caseDraft={caseDraft}
        onCaseChange={changeCase}
        onOpenClause={(clauseId) => {
          setRulebookRequest({ query: clauseId });
          handleSelectRoute('rulebook');
        }}
      />

      {/* Global Ctrl+K / Cmd+K Command Palette */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        dataset={merged.dataset}
        onNavigateRoute={handleSelectRoute}
        onSelectSoe={(soeId, deskRoute) => {
          setActiveRoute(deskRoute);
          setSelectedSoeId(soeId);
        }}
        onSelectClause={(_clauseId, queryHint) => {
          setRulebookRequest({ query: queryHint });
          setActiveRoute('rulebook');
        }}
      />
    </div>
  );
}
