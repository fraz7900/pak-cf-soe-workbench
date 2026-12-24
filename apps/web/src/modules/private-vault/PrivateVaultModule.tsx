import { useMemo, useState } from 'react';
import {
  buildLegalSearchIndex,
  searchLegalCorpus,
  type CfDesk,
  type CustomComplianceRule,
  type InternalCircular,
  type MergedWorkbenchDataset,
  type OverlayCounts,
  type PrivateVaultOverlay,
  type SensitivityLevel,
} from '@cf-workbench/domain-rules';
import { Download, KeyRound, Lock, Search, Trash2, Upload } from 'lucide-react';
import {
  downloadExcelTemplate,
  extractDocumentText,
  parseSpreadsheetOverlay,
  type OverlaySpreadsheetTable,
} from '../../lib/docParsers';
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
  const [feedback, setFeedback] = useState<{
    readonly type: 'ok' | 'err' | 'warn';
    readonly msg: string;
  } | null>(null);

  const [omRef, setOmRef] = useState('');
  const [omTitle, setOmTitle] = useState('');
  const [omDate, setOmDate] = useState(new Date().toISOString().slice(0, 10));
  const [omWing, setOmWing] = useState('Corporate Finance Wing');
  const [omDesks, setOmDesks] = useState<CfDesk[]>(['CF-I', 'CF-II', 'CF-III', 'CF-IV']);
  const [omSensitivity, setOmSensitivity] = useState<SensitivityLevel>('Restricted');
  const [omSupersedes, setOmSupersedes] = useState('');
  const [omBody, setOmBody] = useState('');
  const [omFilename, setOmFilename] = useState('manual-entry');
  const [omOcrUsed, setOmOcrUsed] = useState(false);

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

  const handleToggleDesk = (desk: CfDesk) => {
    setOmDesks((prev) =>
      prev.includes(desk) ? prev.filter((d) => d !== desk) : [...prev, desk],
    );
  };

  const handleDocUpload = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    try {
      const res = await extractDocumentText(file);
      setOmFilename(file.name);
      if (!omTitle) {
        setOmTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
      if (res.isLikelyScanned) {
        setOmOcrUsed(true);
        setFeedback({
          type: 'warn',
          msg: res.warning ?? 'PDF appears scanned. Please paste OCR text into the body field.',
        });
      } else {
        setOmOcrUsed(false);
        setOmBody(res.text);
        setFeedback({
          type: 'ok',
          msg: `Extracted text from ${file.name} (${res.pageCount} page(s)). Review details and save.`,
        });
      }
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSaveCircular = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!omRef.trim() || !omTitle.trim() || !omBody.trim()) {
      setFeedback({ type: 'err', msg: 'OM Reference, Title, and Body Text are required.' });
      return;
    }
    const circular: InternalCircular = {
      circular_id: `om-${Date.now()}`,
      om_reference: omRef.trim(),
      title: omTitle.trim(),
      issue_date: omDate,
      issuing_wing: omWing.trim() || 'Corporate Finance Wing',
      applicable_desks: omDesks.length > 0 ? omDesks : ALL_DESKS.slice(),
      applicable_soes: [],
      sensitivity: omSensitivity,
      supersedes_ref: omSupersedes.trim() || null,
      body_text: omBody.trim(),
      source_filename: omFilename,
      ocr_used: omOcrUsed,
      created_at: new Date().toISOString(),
    };
    await saveInternalCircular(circular);
    await onVaultChanged();
    setOmRef('');
    setOmTitle('');
    setOmSupersedes('');
    setOmBody('');
    setFeedback({
      type: 'ok',
      msg: `Saved internal circular ${circular.om_reference} to local IndexedDB vault.`,
    });
  };

  const handleDeleteCircular = async (id: string) => {
    await deleteInternalCircular(id);
    await onVaultChanged();
    setFeedback({ type: 'ok', msg: 'Removed internal circular from local vault.' });
  };

  const handleOverlayUpload = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    const buffer = await file.arrayBuffer();
    const res = parseSpreadsheetOverlay(buffer, file.name, overlayTarget);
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
    { id: 'circulars', label: `Internal Circulars (${overlayCounts.internal_circulars})` },
    { id: 'overlays', label: 'Excel / CSV Overlays' },
    { id: 'rules', label: `Custom Desk Rules (${overlayCounts.custom_rules})` },
    { id: 'backup', label: 'Encrypted Backup' },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight text-[#0F294A]">
          <Lock className="h-4 w-4 text-[#065F46]" />
          Private Local Vault
        </h1>
        <span className="font-mono text-[11px] text-[#475569]">
          IndexedDB local storage · PBKDF2-SHA256 + AES-GCM 256
        </span>
      </div>

      <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF]">
        <div className="flex flex-wrap border-b border-[#E2E8F0] bg-[#F8FAFC]">
          {subtabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubtab(tab.id);
                setFeedback(null);
              }}
              className={`border-b-2 px-3 py-2 text-[12px] font-medium transition-colors ${
                subtab === tab.id
                  ? 'border-[#065F46] bg-[#FFFFFF] text-[#065F46]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-3">
          {feedback && (
            <div
              className={`mb-3 rounded-sm border px-2.5 py-1.5 text-[12px] ${
                feedback.type === 'err'
                  ? 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]'
                  : feedback.type === 'warn'
                    ? 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]'
                    : 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          {subtab === 'circulars' && (
            <div className="space-y-3">
              <form
                onSubmit={(e) => void handleSaveCircular(e)}
                className="space-y-2.5 border-b border-[#E2E8F0] pb-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[12px] font-semibold text-[#0F172A]">
                    Add internal Finance Division OM or circular
                  </h3>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46]">
                    <Upload className="h-3 w-3 text-[#065F46]" />
                    Extract from PDF / DOCX / TXT
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt,.md"
                      onChange={(e) => void handleDocUpload(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    placeholder="OM Reference (e.g. F.No. 2(1)-CF/2026)"
                    value={omRef}
                    onChange={(e) => setOmRef(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[12px] focus:border-[#065F46] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Title"
                    value={omTitle}
                    onChange={(e) => setOmTitle(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px] focus:border-[#065F46] focus:outline-none sm:col-span-2"
                  />
                  <input
                    type="date"
                    value={omDate}
                    onChange={(e) => setOmDate(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[12px] focus:border-[#065F46] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Issuing Wing"
                    value={omWing}
                    onChange={(e) => setOmWing(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px] focus:border-[#065F46] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Supersedes Ref (optional)"
                    value={omSupersedes}
                    onChange={(e) => setOmSupersedes(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[12px] focus:border-[#065F46] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="text-[#475569]">Desks:</span>
                  {ALL_DESKS.map((d) => (
                    <label key={d} className="inline-flex items-center gap-1 text-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={omDesks.includes(d)}
                        onChange={() => handleToggleDesk(d)}
                        className="accent-[#065F46]"
                      />
                      {d}
                    </label>
                  ))}
                  <span className="ml-auto flex items-center gap-1.5 text-[#475569]">
                    Sensitivity
                    <select
                      value={omSensitivity}
                      onChange={(e) => setOmSensitivity(e.target.value as SensitivityLevel)}
                      className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] text-[#0F172A]"
                    >
                      <option value="Restricted">Restricted</option>
                      <option value="Internal">Internal</option>
                    </select>
                  </span>
                </div>

                <textarea
                  rows={3}
                  placeholder="Paste OM directives or extracted OCR text..."
                  value={omBody}
                  onChange={(e) => setOmBody(e.target.value)}
                  className="prose-editor w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2 focus:border-[#065F46] focus:outline-none"
                />

                <button
                  type="submit"
                  className="rounded-sm border border-[#065F46] bg-[#065F46] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#054d39]"
                >
                  Add internal circular
                </button>
              </form>

              {dataset.internal_circulars.length > 0 && (
                <div className="space-y-1.5 border-b border-[#E2E8F0] pb-3">
                  <h4 className="text-[11px] font-semibold uppercase text-[#475569]">
                    Saved internal circulars
                  </h4>
                  {dataset.internal_circulars.map((c) => (
                    <div
                      key={c.circular_id}
                      className="flex items-start justify-between gap-2 rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] px-2.5 py-2 text-[12px]"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#B45309]">
                            {c.om_reference}
                          </span>
                          <span className="font-semibold text-[#0F172A]">{c.title}</span>
                          <span className="rounded-sm border border-[#B45309]/40 bg-[#FFFFFF] px-1 text-[10px] text-[#B45309]">
                            {c.sensitivity}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[#475569]">
                          {c.body_text}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCircular(c.circular_id)}
                        aria-label={`Delete ${c.om_reference}`}
                        className="p-1 text-[#475569] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <h4 className="mb-1.5 text-[11px] font-semibold uppercase text-[#475569]">
                  Unified statute and internal OM search
                </h4>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search SOE Act, FRDLA, Sec. 22(2), IFRS, or internal OM terms"
                    className="w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] py-1.5 pl-8 pr-2.5 text-[12px] focus:border-[#065F46] focus:outline-none"
                  />
                </div>
                <ul className="mt-2 space-y-1.5">
                  {searchHits.map((hit) => (
                    <li
                      key={hit.id}
                      className={`rounded-sm border px-2.5 py-2 text-[12px] ${
                        hit.sourceLayer === 'internal_om'
                          ? 'border-[#B45309]/40 bg-[#FFFBEB]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F172A]">{hit.title}</span>
                        <span
                          className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] ${
                            hit.sourceLayer === 'internal_om'
                              ? 'border-[#B45309]/40 bg-[#FFFFFF] text-[#B45309]'
                              : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569]'
                          }`}
                        >
                          {hit.sourceLayer === 'internal_om' ? 'Internal OM' : 'Public Statute'}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#475569]">
                        {hit.citationRef}
                      </div>
                      <p className="mt-1 text-[11px] text-[#0F172A]">{hit.snippet}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {subtab === 'overlays' && (
            <div className="space-y-3">
              <div>
                <h3 className="mb-2 text-[12px] font-semibold text-[#0F172A]">
                  Download canonical Excel templates
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {OVERLAY_TABLES.map((tbl) => (
                    <button
                      key={tbl.id}
                      type="button"
                      onClick={() => downloadExcelTemplate(tbl.id)}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#065F46]" />
                      Template: {tbl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#E2E8F0] pt-3">
                <h3 className="mb-2 text-[12px] font-semibold text-[#0F172A]">
                  Upload validated overlay (.xlsx or .csv)
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={overlayTarget}
                    onChange={(e) => setOverlayTarget(e.target.value as OverlaySpreadsheetTable)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[12px] text-[#0F172A]"
                  >
                    {OVERLAY_TABLES.map((tbl) => (
                      <option key={tbl.id} value={tbl.id}>
                        Target: {tbl.label}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[#065F46] bg-[#065F46] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#054d39]">
                    <Upload className="h-3.5 w-3.5" />
                    Select overlay file
                    <input
                      type="file"
                      accept=".xlsx,.csv"
                      onChange={(e) => void handleOverlayUpload(e.target.files?.[0])}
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
                        className="flex items-center justify-between rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-[12px]"
                      >
                        <div>
                          <div className="text-[10.5px] text-[#475569]">{tbl.label}</div>
                          <div className="font-mono font-semibold tabular-nums text-[#0F172A]">
                            {count} row(s)
                          </div>
                        </div>
                        {count > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleResetOverlayTable(tbl.id)}
                            className="text-[11px] text-[#B91C1C] hover:underline"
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
                className="space-y-2 border-b border-[#E2E8F0] pb-3"
              >
                <h3 className="text-[12px] font-semibold text-[#0F172A]">
                  Add custom desk compliance rule
                </h3>
                <p className="text-[11px] text-[#475569]">
                  No verified entity-to-desk assignment exists, so desk-scoped rules are shown in
                  briefs as not checked.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    placeholder="Rule title"
                    value={ruleTitle}
                    onChange={(e) => setRuleTitle(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px] sm:col-span-2"
                  />
                  <select
                    value={ruleSeverity}
                    onChange={(e) => setRuleSeverity(e.target.value as 'pass' | 'warning' | 'fail')}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px]"
                  >
                    <option value="warning">Warning</option>
                    <option value="fail">Fail</option>
                    <option value="pass">Info (not auto-checked)</option>
                  </select>
                  <select
                    value={ruleDesk}
                    onChange={(e) => setRuleDesk(e.target.value as CfDesk)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px]"
                  >
                    {ALL_DESKS.map((d) => (
                      <option key={d} value={d}>
                        Desk {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="OM Reference (optional)"
                    value={ruleOmRef}
                    onChange={(e) => setRuleOmRef(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[12px]"
                  />
                  <input
                    type="text"
                    placeholder="Keywords (comma-separated)"
                    value={ruleKeywords}
                    onChange={(e) => setRuleKeywords(e.target.value)}
                    className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px]"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Rule description and required action..."
                  value={ruleDesc}
                  onChange={(e) => setRuleDesc(e.target.value)}
                  className="prose-editor w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2"
                />
                <button
                  type="submit"
                  className="rounded-sm border border-[#065F46] bg-[#065F46] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#054d39]"
                >
                  Save custom rule
                </button>
              </form>

              <div className="space-y-1.5">
                {dataset.custom_rules.length === 0 ? (
                  <p className="text-[12px] text-[#475569]">No custom desk rules saved.</p>
                ) : (
                  dataset.custom_rules.map((r) => (
                    <div
                      key={r.rule_id}
                      className="flex items-start justify-between gap-2 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-[12px]"
                    >
                      <div>
                        <span className="font-semibold text-[#0F172A]">{r.title}</span>
                        <span className="ml-2 font-mono text-[10px] uppercase text-[#475569]">
                          {r.severity} | {r.applicable_desks.join(', ')}
                        </span>
                        <p className="mt-0.5 text-[11px] text-[#475569]">{r.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCustomRule(r.rule_id);
                          await onVaultChanged();
                        }}
                        className="p-1 text-[#475569] hover:text-[#B91C1C]"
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
              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A]">
                  <KeyRound className="h-3.5 w-3.5 text-[#065F46]" />
                  Export encrypted vault (.cfvault.enc)
                </h3>
                <p className="mt-1 text-[11px] text-[#475569]">
                  PBKDF2-SHA256 (150,000 iterations) + AES-GCM 256-bit local encryption.
                </p>
                <input
                  type="password"
                  placeholder="Passphrase (min 8 characters)"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="mt-2.5 w-full rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px]"
                />
                <button
                  type="button"
                  disabled={busyCrypto}
                  onClick={() => void handleExportEncrypted()}
                  className="mt-2.5 rounded-sm border border-[#065F46] bg-[#065F46] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#054d39] disabled:opacity-60"
                >
                  Export encrypted vault
                </button>
              </div>

              <div className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A]">
                  <Upload className="h-3.5 w-3.5 text-[#065F46]" />
                  Import encrypted vault (.cfvault.enc)
                </h3>
                <p className="mt-1 text-[11px] text-[#475569]">
                  Replaces current IndexedDB records after decryption and schema validation.
                </p>
                <input
                  type="password"
                  placeholder="Decryption passphrase"
                  value={importPassphrase}
                  onChange={(e) => setImportPassphrase(e.target.value)}
                  className="mt-2.5 w-full rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px]"
                />
                <label className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46]">
                  <Upload className="h-3.5 w-3.5 text-[#065F46]" />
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
