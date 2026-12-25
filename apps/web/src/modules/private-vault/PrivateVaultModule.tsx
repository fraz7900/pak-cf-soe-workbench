import { useRef, useMemo, useState } from 'react';
import {
  buildLegalSearchIndex,
  CHANGE_CHECK_LIMIT,
  DOCUMENT_TYPE_LABELS,
  changeLabel,
  changesTo,
  findRevisions,
  supersedesNothing,
  documentTypeOf,
  searchLegalCorpus,
  type CfDesk,
  type CustomComplianceRule,
  type InternalCircular,
  type MergedWorkbenchDataset,
  type OverlayCounts,
  type PrivateVaultOverlay,
  type SensitivityLevel,
} from '@cf-workbench/domain-rules';
import { assignedDesks } from '../../utils/desks';
import { Download, KeyRound, Lock, Search, Trash2, Upload } from 'lucide-react';
import type { OverlaySpreadsheetTable } from '../../lib/docParsers';
import { ClassificationSelect, HandlingNotice, type Classification } from '../../components/HandlingWarning';
import { decryptVaultOverlay, encryptVaultOverlay, MIN_PASSPHRASE_LENGTH } from '../../lib/vaultCrypto';
import {
  clearOverlayTable,
  deleteCustomRule,
  deleteInternalCircular,
  replaceEntireVault,
  saveCustomRule,
  saveInternalCircular,
  upsertOverlayRecords,
} from '../../lib/vaultDb';

import { DocumentForm, type Feedback } from './DocumentForm';

type VaultSubtab = 'circulars' | 'overlays' | 'rules' | 'backup';

interface PrivateVaultModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly overlay: PrivateVaultOverlay;
  readonly overlayCounts: OverlayCounts;
  readonly onVaultChanged: () => Promise<void>;
}

const ALL_DESKS: readonly CfDesk[] = ['CF-I', 'CF-II', 'CF-III', 'CF-IV'];

const OVERLAY_TABLES: readonly { readonly id: OverlaySpreadsheetTable; readonly label: string }[] = [
  { id: 'financials_annual', label: 'Financials' },
  { id: 'fiscal_flows', label: 'Fiscal Flows' },
  { id: 'debt_and_guarantees', label: 'Debt & Guarantees' },
  { id: 'governance_compliance', label: 'Governance' },
];

export function PrivateVaultModule({
  dataset,
  overlay,
  overlayCounts,
  onVaultChanged,
}: PrivateVaultModuleProps) {
  const [subtab, setSubtab] = useState<VaultSubtab>('circulars');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [overlayClassification, setOverlayClassification] = useState<Classification>('');
  const overlayTurn = useRef(0);
  const changeOverlayClassification = (next: Classification) => {
    setOverlayClassification(next);
    if (next !== 'Normal' && next !== '') overlayTurn.current += 1;
  };

  const changes = useMemo(() => changesTo(dataset.internal_circulars), [dataset.internal_circulars]);
  const [searchQuery, setSearchQuery] = useState('guarantee frdla');
  const [overlayTarget, setOverlayTarget] = useState<OverlaySpreadsheetTable>('financials_annual');

  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [ruleSeverity, setRuleSeverity] = useState<'pass' | 'warning' | 'fail'>('warning');
  const [ruleDesk, setRuleDesk] = useState<CfDesk>('CF-I');
  const [ruleOmRef, setRuleOmRef] = useState('');
  const [ruleKeywords, setRuleKeywords] = useState('');

  const [passphrase, setPassphrase] = useState('');
  const [importPassphrase, setImportPassphrase] = useState('');
  const [busyCrypto, setBusyCrypto] = useState(false);

  const searchIndex = useMemo(
    () => buildLegalSearchIndex(dataset.statutory_corpus, dataset.internal_circulars),
    [dataset.statutory_corpus, dataset.internal_circulars],
  );

  const searchHits = useMemo(
    () => (searchQuery.trim() ? searchLegalCorpus(searchIndex, searchQuery, { limit: 8 }) : []),
    [searchIndex, searchQuery],
  );

  const handleSaveDocument = async (document: InternalCircular) => {
    await saveInternalCircular(document);
    const only = document.applicable_soes
      .map((id) => dataset.soes_master.find((s) => s.soe_id === id)?.short_name ?? id)
      .join(', ');
    const saved = `Saved ${document.om_reference}${only ? ` (${only} only)` : ''} to the local vault.`;
    try {
      await onVaultChanged();
      setFeedback({ type: 'ok', msg: saved });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setFeedback({
        type: 'warn',
        msg: `${saved} The list could not be reloaded (${detail}). Do not add it again; reload the page.`,
      });
    }
  };

  const handleDeleteCircular = async (id: string) => {
    await deleteInternalCircular(id);
    await onVaultChanged();
    setFeedback({ type: 'ok', msg: 'Removed the document from the local vault.' });
  };

  const handleOverlayUpload = async (file: File | undefined) => {
    if (!file || overlayClassification !== 'Normal') return;
    setOverlayClassification('');
    const turn = ++overlayTurn.current;
    setFeedback(null);
    let res;
    try {
      const { parseSpreadsheetOverlay } = await import('../../lib/docParsers');
      // Refused or replaced while the reader was loading: do not read it at all.
      if (turn !== overlayTurn.current) return;
      const buffer = await file.arrayBuffer();
      if (turn !== overlayTurn.current) return;
      res = parseSpreadsheetOverlay(buffer, file.name, overlayTarget);
    } catch (err) {
      if (turn !== overlayTurn.current) return;
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
      return;
    }
    if (res.validRows.length === 0) {
      setFeedback({
        type: 'err',
        msg: res.errors[0]?.message ?? 'No valid overlay rows found.',
      });
      return;
    }
    await upsertOverlayRecords(overlayTarget, res.validRows);
    await onVaultChanged();
    setFeedback({
      type: res.errors.length > 0 ? 'warn' : 'ok',
      msg: `Merged ${res.validRows.length} row(s) into ${overlayTarget}${res.errors.length > 0 ? ` (${res.errors.length} row error(s) skipped)` : ''}.`,
    });
  };

  const handleTemplate = async (table: OverlaySpreadsheetTable) => {
    try {
      const { downloadExcelTemplate } = await import('../../lib/docParsers');
      downloadExcelTemplate(table);
    } catch {
      setFeedback({ type: 'err', msg: 'The template could not be made: nothing was saved. Reload the page and try again.' });
    }
  };

  const handleResetOverlayTable = async (table: OverlaySpreadsheetTable) => {
    await clearOverlayTable(table);
    await onVaultChanged();
    setFeedback({ type: 'ok', msg: `Cleared local overlay rows for ${table}.` });
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleTitle.trim() || !ruleDesc.trim()) {
      setFeedback({ type: 'err', msg: 'Rule title and description are required.' });
      return;
    }
    const rule: CustomComplianceRule = {
      rule_id: `rule-${Date.now()}`,
      title: ruleTitle.trim(),
      description: ruleDesc.trim(),
      severity: ruleSeverity,
      applicable_desks: [ruleDesk],
      applicable_soes: [],
      om_reference: ruleOmRef.trim() || undefined,
      keywords: ruleKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      sensitivity: 'Restricted',
    };
    await saveCustomRule(rule);
    await onVaultChanged();
    setRuleTitle('');
    setRuleDesc('');
    setRuleOmRef('');
    setRuleKeywords('');
    setFeedback({ type: 'ok', msg: `Saved custom desk rule "${rule.title}".` });
  };

  const handleExportEncrypted = async () => {
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      setFeedback({
        type: 'err',
        msg: `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`,
      });
      return;
    }
    setBusyCrypto(true);
    setFeedback(null);
    try {
      const encrypted = await encryptVaultOverlay(overlay, passphrase);
      const blob = new Blob([encrypted], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cf-workbench-vault-${new Date().toISOString().slice(0, 10)}.cfvault.enc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback({ type: 'ok', msg: 'Exported encrypted .cfvault.enc backup (AES-GCM 256-bit).' });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyCrypto(false);
    }
  };

  const handleImportEncrypted = async (file: File | undefined) => {
    if (!file) return;
    if (importPassphrase.length < MIN_PASSPHRASE_LENGTH) {
      setFeedback({
        type: 'err',
        msg: `Enter the decryption passphrase (min ${MIN_PASSPHRASE_LENGTH} characters) before selecting a file.`,
      });
      return;
    }
    setBusyCrypto(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const decrypted = await decryptVaultOverlay(text, importPassphrase);
      await replaceEntireVault(decrypted);
      await onVaultChanged();
      setFeedback({
        type: 'ok',
        msg: `Decrypted and restored vault from ${file.name}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyCrypto(false);
    }
  };

  const subtabs: readonly { readonly id: VaultSubtab; readonly label: string }[] = [
    { id: 'circulars', label: `Documents (${overlayCounts.internal_circulars})` },
    { id: 'overlays', label: 'Excel / CSV Overlays' },
    { id: 'rules', label: `Your rules (${overlayCounts.custom_rules})` },
    { id: 'backup', label: 'Encrypted Backup' },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="flex items-center gap-1.5 text-[18px] font-semibold tracking-tight text-navy">
          <Lock className="h-4 w-4 text-treasury" />
          Your documents
        </h1>
        <span className="font-mono text-[13px] text-muted">
          Saved in this browser without encryption · only exported backups are encrypted
        </span>
      </div>

      <HandlingNotice />

      <section className="rounded-sm border border-line bg-surface">
        <div className="flex flex-wrap border-b border-line bg-page">
          {subtabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubtab(tab.id);
                setFeedback(null);
              }}
              className={`border-b-2 px-3 py-2 text-[14px] font-medium transition-colors ${
                subtab === tab.id
                  ? 'border-treasury bg-surface text-treasury'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-3">
          {feedback && (
            <div
              className={`mb-3 rounded-sm border px-2.5 py-1.5 text-[14px] ${
                feedback.type === 'err'
                  ? 'border-breach/35 bg-breach-wash text-breach'
                  : feedback.type === 'warn'
                    ? 'border-seal/40 bg-seal-wash text-seal'
                    : 'border-gain/30 bg-gain-wash text-gain'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          {subtab === 'circulars' && (
            <div className="space-y-3">
              <DocumentForm
                companies={dataset.soes_master}
                onFeedback={setFeedback}
                onSave={handleSaveDocument}
              />

              {dataset.internal_circulars.length > 0 && (
                <div className="space-y-1.5 border-b border-line pb-3">
                  <h4 className="text-[13px] font-semibold uppercase text-muted">
                    Saved documents
                  </h4>
                  <p className="text-[12.5px] text-muted">{CHANGE_CHECK_LIMIT}</p>
                  {dataset.internal_circulars.map((c) => (
                    <div
                      key={c.circular_id}
                      className="flex items-start justify-between gap-2 rounded-sm border border-seal/40 bg-seal-wash px-2.5 py-2 text-[14px]"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-semibold text-seal">
                            {c.om_reference}
                          </span>
                          <span className="font-semibold text-ink">{c.title}</span>
                          <span className="text-[12px] text-muted">
                            {DOCUMENT_TYPE_LABELS[documentTypeOf(c)]}
                            {c.applicable_soes.length > 0
                              ? ` · ${c.applicable_soes
                                  .map((id) => dataset.soes_master.find((s) => s.soe_id === id)?.short_name ?? id)
                                  .join(', ')}`
                              : ' · no particular company'}
                          </span>
                          <span className="rounded-sm border border-seal/40 bg-surface px-1 text-[12px] text-seal">
                            {c.sensitivity}
                          </span>
                        </div>
                        {(changes.get(c.circular_id) ?? []).map((change) => (
                          <p key={`${change.byId}-${change.kind}`} className="mt-0.5 text-[13px] font-semibold text-breach">
                            {changeLabel(change)}
                          </p>
                        ))}
                        {supersedesNothing(c, dataset.internal_circulars) && (
                          <p className="mt-0.5 text-[13px] text-seal">
                            “Supersedes {c.supersedes_ref}” matches no saved upload exactly: check the number and date.
                          </p>
                        )}
                        {findRevisions(c.body_text, c.om_reference).length > 0 && (
                          <p className="mt-0.5 text-[13px] text-seal">
                            Has words such as amended or cancelled: check what they refer to.
                          </p>
                        )}
                        <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">
                          {c.body_text}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCircular(c.circular_id)}
                        aria-label={`Delete ${c.om_reference}`}
                        className="p-1 text-muted hover:text-breach"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <h4 className="mb-1.5 text-[13px] font-semibold uppercase text-muted">
                  Search the law and your documents
                </h4>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search SOE Act, FRDLA, Sec. 22(2), IFRS, or words in your documents"
                    className="w-full rounded-sm border border-line bg-page py-1.5 pl-8 pr-2.5 text-[14px] focus:border-treasury focus:outline-none"
                  />
                </div>
                <ul className="mt-2 space-y-1.5">
                  {searchHits.map((hit) => (
                    <li
                      key={hit.id}
                      className={`rounded-sm border px-2.5 py-2 text-[14px] ${
                        hit.sourceLayer === 'internal_om'
                          ? 'border-seal/40 bg-seal-wash'
                          : 'border-line bg-page'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{hit.title}</span>
                        <span
                          className={`rounded-sm border px-1.5 py-0.5 font-mono text-[12px] ${
                            hit.sourceLayer === 'internal_om'
                              ? 'border-seal/40 bg-surface text-seal'
                              : 'border-line bg-surface text-muted'
                          }`}
                        >
                          {hit.documentType ? DOCUMENT_TYPE_LABELS[hit.documentType] : 'Public Statute'}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[12px] text-muted">
                        {hit.citationRef}
                      </div>
                      <p className="mt-1 text-[13px] text-ink">{hit.snippet}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {subtab === 'overlays' && (
            <div className="space-y-3">
              <div>
                <h3 className="mb-2 text-[14px] font-semibold text-ink">
                  Download canonical Excel templates
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {OVERLAY_TABLES.map((tbl) => (
                    <button
                      key={tbl.id}
                      type="button"
                      onClick={() => void handleTemplate(tbl.id)}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-page px-2.5 py-1.5 text-[13px] font-medium text-ink hover:border-treasury"
                    >
                      <Download className="h-3.5 w-3.5 text-treasury" />
                      Template: {tbl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-line pt-3">
                <h3 className="mb-2 text-[14px] font-semibold text-ink">
                  Upload validated overlay (.xlsx or .csv)
                </h3>
                <div className="mb-2">
                  <ClassificationSelect value={overlayClassification} onChange={changeOverlayClassification} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={overlayTarget}
                    onChange={(e) => setOverlayTarget(e.target.value as OverlaySpreadsheetTable)}
                    className="rounded-sm border border-line bg-page px-2.5 py-1.5 text-[14px] text-ink"
                  >
                    {OVERLAY_TABLES.map((tbl) => (
                      <option key={tbl.id} value={tbl.id}>
                        Target: {tbl.label}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-treasury bg-treasury px-3 py-1.5 text-[13px] font-medium text-white hover:bg-treasury-dark">
                    <Upload className="h-3.5 w-3.5" />
                    Select overlay file
                    <input
                      type="file"
                      accept=".xlsx,.csv"
                      disabled={overlayClassification !== 'Normal'}
                      onChange={(e) => {
                        void handleOverlayUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {OVERLAY_TABLES.map((tbl) => {
                    const count = overlayCounts[tbl.id];
                    return (
                      <div
                        key={tbl.id}
                        className="flex items-center justify-between rounded-sm border border-line bg-page px-2.5 py-2 text-[14px]"
                      >
                        <div>
                          <div className="text-[12.5px] text-muted">{tbl.label}</div>
                          <div className="font-mono font-semibold tabular-nums text-ink">
                            {count} row(s)
                          </div>
                        </div>
                        {count > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleResetOverlayTable(tbl.id)}
                            className="text-[13px] text-breach hover:underline"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {subtab === 'rules' && (
            <div className="space-y-3">
              <form
                onSubmit={(e) => void handleAddRule(e)}
                className="space-y-2 border-b border-line pb-3"
              >
                <h3 className="text-[14px] font-semibold text-ink">
                  Add custom desk compliance rule
                </h3>
                <p className="text-[13px] text-muted">
                  No verified entity-to-desk assignment exists, so desk-scoped rules are shown in
                  briefs as not checked.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    placeholder="Rule title"
                    value={ruleTitle}
                    onChange={(e) => setRuleTitle(e.target.value)}
                    className="rounded-sm border border-line bg-page px-2 py-1.5 text-[14px] sm:col-span-2"
                  />
                  <select
                    value={ruleSeverity}
                    onChange={(e) => setRuleSeverity(e.target.value as 'pass' | 'warning' | 'fail')}
                    className="rounded-sm border border-line bg-page px-2 py-1.5 text-[14px]"
                  >
                    <option value="warning">Warning</option>
                    <option value="fail">Fail</option>
                    <option value="pass">Info (not auto-checked)</option>
                  </select>
                  {assignedDesks(dataset.soes_master).length > 0 && (
                    <select
                      value={ruleDesk}
                      onChange={(e) => setRuleDesk(e.target.value as CfDesk)}
                      className="rounded-sm border border-line bg-page px-2 py-1.5 text-[14px]"
                    >
                      {ALL_DESKS.map((d) => (
                        <option key={d} value={d}>
                          Desk {d}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    placeholder="OM Reference (optional)"
                    value={ruleOmRef}
                    onChange={(e) => setRuleOmRef(e.target.value)}
                    className="rounded-sm border border-line bg-page px-2 py-1.5 font-mono text-[14px]"
                  />
                  <input
                    type="text"
                    placeholder="Keywords (comma-separated)"
                    value={ruleKeywords}
                    onChange={(e) => setRuleKeywords(e.target.value)}
                    className="rounded-sm border border-line bg-page px-2 py-1.5 text-[14px]"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Rule description and required action..."
                  value={ruleDesc}
                  onChange={(e) => setRuleDesc(e.target.value)}
                  className="prose-editor w-full rounded-sm border border-line bg-page p-2"
                />
                <button
                  type="submit"
                  className="rounded-sm border border-treasury bg-treasury px-3 py-1.5 text-[13px] font-medium text-white hover:bg-treasury-dark"
                >
                  Save custom rule
                </button>
              </form>

              <div className="space-y-1.5">
                {dataset.custom_rules.length === 0 ? (
                  <p className="text-[14px] text-muted">No custom desk rules saved.</p>
                ) : (
                  dataset.custom_rules.map((r) => (
                    <div
                      key={r.rule_id}
                      className="flex items-start justify-between gap-2 rounded-sm border border-line bg-page px-2.5 py-2 text-[14px]"
                    >
                      <div>
                        <span className="font-semibold text-ink">{r.title}</span>
                        <span className="ml-2 font-mono text-[12px] uppercase text-muted">
                          {r.severity} | {r.applicable_desks.join(', ')}
                        </span>
                        <p className="mt-0.5 text-[13px] text-muted">{r.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCustomRule(r.rule_id);
                          await onVaultChanged();
                        }}
                        className="p-1 text-muted hover:text-breach"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {subtab === 'backup' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-sm border border-line bg-page p-3">
                <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                  <KeyRound className="h-3.5 w-3.5 text-treasury" />
                  Export encrypted vault (.cfvault.enc)
                </h3>
                <p className="mt-1 text-[13px] text-muted">
                  The backup file is encrypted with your passphrase (PBKDF2-SHA256, 150,000 iterations; AES-GCM 256-bit). What stays in this browser is not encrypted.
                </p>
                <input
                  type="password"
                  placeholder="Passphrase (min 8 characters)"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="mt-2.5 w-full rounded-sm border border-line bg-surface px-2.5 py-1.5 text-[14px]"
                />
                <button
                  type="button"
                  disabled={busyCrypto}
                  onClick={() => void handleExportEncrypted()}
                  className="mt-2.5 rounded-sm border border-treasury bg-treasury px-3 py-1.5 text-[13px] font-medium text-white hover:bg-treasury-dark disabled:opacity-60"
                >
                  Export encrypted vault
                </button>
              </div>

              <div className="rounded-sm border border-line bg-page p-3">
                <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                  <Upload className="h-3.5 w-3.5 text-treasury" />
                  Import encrypted vault (.cfvault.enc)
                </h3>
                <p className="mt-1 text-[13px] text-muted">
                  Replaces current IndexedDB records after decryption and schema validation.
                </p>
                <input
                  type="password"
                  placeholder="Decryption passphrase"
                  value={importPassphrase}
                  onChange={(e) => setImportPassphrase(e.target.value)}
                  className="mt-2.5 w-full rounded-sm border border-line bg-surface px-2.5 py-1.5 text-[14px]"
                />
                <label className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink hover:border-treasury">
                  <Upload className="h-3.5 w-3.5 text-treasury" />
                  Import encrypted vault
                  <input
                    type="file"
                    accept=".enc,.json"
                    onChange={(e) => void handleImportEncrypted(e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
