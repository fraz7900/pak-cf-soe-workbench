import { useRef, useState, type FormEvent } from 'react';
import {
  DOCUMENT_TYPE_LABELS,
  parseOmHeader,
  type CfDesk,
  type DocumentType,
  type InternalCircular,
  type SensitivityLevel,
  type SoeMaster,
} from '@cf-workbench/domain-rules';
import { assignedDesks } from '../../utils/desks';
import { Upload } from 'lucide-react';
import { ClassificationSelect, MarkingWarning, type Classification } from '../../components/HandlingWarning';

export interface Feedback {
  readonly type: 'ok' | 'err' | 'warn';
  readonly msg: string;
}

interface DocumentFormProps {
  readonly companies: readonly SoeMaster[];
  readonly onFeedback: (feedback: Feedback | null) => void;
  readonly onSave: (document: InternalCircular) => Promise<void>;
}

const ALL_DESKS: readonly CfDesk[] = ['CF-I', 'CF-II', 'CF-III', 'CF-IV'];
const DEFAULT_ISSUER: Readonly<Record<DocumentType, string>> = {
  om: 'Corporate Finance Wing',
  law: 'Issuer not stated',
  case_paper: 'Issuer not stated',
};
/** Fields the head of a memorandum can fill. */
const HEADER_FIELDS = ['reference', 'title', 'date', 'issuer'] as const;
type HeaderField = (typeof HEADER_FIELDS)[number];

const EMPTY = {
  reference: '',
  title: '',
  date: '',
  issuer: '',
  supersedes: '',
  body: '',
  filename: 'manual-entry',
  scanned: false,
  /** What was filled in by the tool, so it can be told apart from what the officer typed. */
  auto: {} as Readonly<Partial<Record<HeaderField, string>>>,
};
type Fields = typeof EMPTY;

const nameOf = (filename: string) => filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

/** Fills what the officer has not typed from the head of the text. */
function withHeader(fields: Fields, body: string): Fields {
  const header = parseOmHeader(body);
  const found = { reference: header.reference, title: header.subject, date: header.date, issuer: header.issuer };
  const fillable = HEADER_FIELDS.filter((key) => {
    const current = fields[key];
    const fromTool = current === fields.auto[key] || (key === 'title' && current === nameOf(fields.filename));
    return found[key] !== undefined && (!current || fromTool);
  });
  const filled = Object.fromEntries(fillable.map((key) => [key, found[key]!]));
  return { ...fields, ...filled, auto: { ...fields.auto, ...filled } };
}

/** Drops what was filled from an earlier text, keeping what the officer typed. */
function withoutFilled(fields: Fields): Fields {
  const stale = HEADER_FIELDS.filter((key) => fields.auto[key] !== undefined && fields[key] === fields.auto[key]);
  return { ...fields, ...Object.fromEntries(stale.map((key) => [key, ''])), auto: {} };
}

/** A new text must not keep details read from the old one; a corrected typo leaves them. */
function withBody(fields: Fields, body: string): Fields {
  const header = parseOmHeader(body);
  const read = { reference: header.reference, title: header.subject, date: header.date, issuer: header.issuer };
  const stale = HEADER_FIELDS.some((key) => fields.auto[key] !== undefined && fields.auto[key] !== read[key]);
  return { ...(stale ? withoutFilled(fields) : fields), body };
}

const FIELD_NAMES: Readonly<Record<HeaderField, string>> = {
  reference: 'reference',
  title: 'title',
  date: 'date',
  issuer: 'issued by',
};

const FIELD =
  'rounded-sm border border-line bg-page px-2 py-1.5 text-[14px] focus:border-treasury focus:outline-none';
const LABEL = 'flex flex-col gap-0.5 text-[12.5px] font-medium text-muted';

/** Adds a law, OM or case paper to the local vault. */
export function DocumentForm({ companies, onFeedback, onSave }: DocumentFormProps) {
  const [kind, setKind] = useState<DocumentType>('om');
  const [company, setCompany] = useState('');
  const [desks, setDesks] = useState<readonly CfDesk[]>(ALL_DESKS);
  const [sensitivity, setSensitivity] = useState<SensitivityLevel>('Restricted');
  const [fields, setFields] = useState(EMPTY);
  /** Asked for each document; nothing is read until it is Normal. */
  const [classification, setClassification] = useState<Classification>('');
  const cleared = classification === 'Normal';
  /** The choice as it stands now, for work that resumes after a wait. */
  const chosen = useRef<Classification>('');
  /** Only the last file chosen may fill the form, however long an earlier one takes. */
  const latest = useRef(0);
  const set = (patch: Partial<Fields>) => setFields((prev) => ({ ...prev, ...patch }));
  const filled = HEADER_FIELDS.filter((key) => fields.auto[key] !== undefined && fields[key] === fields.auto[key]);

  const changeClassification = (next: Classification) => {
    setClassification(next);
    chosen.current = next;
    if (next === 'Normal' || next === '') return;
    // Refused: drop anything already read, including a file still being read.
    latest.current += 1;
    setFields(EMPTY);
    onFeedback(null);
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file || !cleared) return;
    const turn = ++latest.current;
    onFeedback(null);
    // Nothing from the previous file may be saved under this one's name.
    setFields((prev) => {
      const cleared = withoutFilled(prev);
      const typedTitle = cleared.title && cleared.title !== nameOf(prev.filename);
      return {
        ...cleared,
        body: '',
        scanned: false,
        filename: file.name,
        title: typedTitle ? cleared.title : nameOf(file.name),
      };
    });
    try {
      const { extractDocumentText } = await import('../../lib/docParsers');
      // The reader can take a while to load: the file or the choice may have changed since.
      if (turn !== latest.current) return;
      if (chosen.current !== 'Normal') {
        onFeedback({ type: 'warn', msg: 'The file was not read. Choose the classification, then pick the file again.' });
        return;
      }
      const res = await extractDocumentText(file);
      if (turn !== latest.current) return;
      setFields((prev) =>
        res.isLikelyScanned
          ? { ...prev, scanned: true, body: '' }
          : withHeader({ ...prev, scanned: false, body: res.text }, res.text),
      );
      onFeedback(
        res.isLikelyScanned
          ? { type: 'warn', msg: res.warning ?? 'PDF appears scanned. Please paste OCR text into the body field.' }
          : { type: 'ok', msg: `Extracted text from ${file.name} (${res.pageCount} page(s)). Review details and save.` },
      );
    } catch (err) {
      if (turn !== latest.current) return;
      onFeedback({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!cleared) {
      onFeedback({ type: 'err', msg: 'Choose the security classification. Only Normal or public material can be added.' });
      return;
    }
    if (!fields.reference.trim() || !fields.title.trim() || !fields.date || !fields.body.trim()) {
      onFeedback({ type: 'err', msg: 'Reference, title, date of document and text are all required.' });
      return;
    }
    if (desks.length === 0) {
      onFeedback({ type: 'err', msg: 'Tick at least one desk.' });
      return;
    }
    try {
      await onSave({
        circular_id: `om-${Date.now()}`,
        om_reference: fields.reference.trim(),
        title: fields.title.trim(),
        issue_date: fields.date,
        issuing_wing: fields.issuer.trim() || DEFAULT_ISSUER[kind],
        applicable_desks: [...desks],
        applicable_soes: company ? [company] : [],
        sensitivity,
        supersedes_ref: fields.supersedes.trim() || null,
        body_text: fields.body.trim(),
        source_filename: fields.filename,
        ocr_used: fields.scanned,
        created_at: new Date().toISOString(),
        document_type: kind,
      });
      // Nothing carries to the next document: a general law must not inherit a company.
      setFields(EMPTY);
      setKind('om');
      setCompany('');
      setDesks(ALL_DESKS);
      setSensitivity('Restricted');
      setClassification('');
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      onFeedback({ type: 'err', msg: `The document was not saved: ${detail}` });
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5 border-b border-line pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[14px] font-semibold text-ink">Add a law, OM or case paper</h3>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-line bg-page px-2.5 py-1 text-[13px] font-medium text-ink hover:border-treasury">
          <Upload className="h-3 w-3 text-treasury" />
          Extract from PDF / DOCX / TXT
          <input
            type="file"
            accept=".pdf,.docx,.txt,.md"
            disabled={!cleared}
            onChange={(e) => {
              void handleUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>
      </div>

      <ClassificationSelect value={classification} onChange={changeClassification} />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className={LABEL}>
          Kind of document
          <select value={kind} onChange={(e) => setKind(e.target.value as DocumentType)} className={FIELD}>
            {(Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[]).map((key) => (
              <option key={key} value={key}>
                {DOCUMENT_TYPE_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Concerns company
          <select value={company} onChange={(e) => setCompany(e.target.value)} className={FIELD}>
            <option value="">No particular company</option>
            {companies.map((s) => (
              <option key={s.soe_id} value={s.soe_id}>
                {s.short_name}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Reference
          <input
            type="text"
            placeholder="OM number, Act and year, or case file number"
            value={fields.reference}
            onChange={(e) => set({ reference: e.target.value })}
            className={`${FIELD} font-mono`}
          />
        </label>
        <label className={LABEL}>
          Title
          <input type="text" value={fields.title} onChange={(e) => set({ title: e.target.value })} className={FIELD} />
        </label>
        <label className={LABEL}>
          Date of document
          <input
            type="date"
            value={fields.date}
            onChange={(e) => set({ date: e.target.value })}
            className={`${FIELD} font-mono`}
          />
        </label>
        <label className={LABEL}>
          Issued by
          <input
            type="text"
            placeholder={DEFAULT_ISSUER[kind]}
            value={fields.issuer}
            onChange={(e) => set({ issuer: e.target.value })}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Supersedes (optional)
          <input
            type="text"
            value={fields.supersedes}
            onChange={(e) => set({ supersedes: e.target.value })}
            className={`${FIELD} font-mono`}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        {assignedDesks(companies).length > 0 && (
          <>
          <span className="text-muted">Desks:</span>
          {ALL_DESKS.map((d) => (
            <label key={d} className="inline-flex items-center gap-1 text-ink">
              <input
                type="checkbox"
                checked={desks.includes(d)}
                onChange={() =>
                  setDesks((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]))
                }
                className="accent-treasury"
              />
              {d}
            </label>
          ))}
          </>
        )}
        <label className="ml-auto flex items-center gap-1.5 text-muted">
          Sensitivity
          <select
            value={sensitivity}
            onChange={(e) => setSensitivity(e.target.value as SensitivityLevel)}
            className="rounded-sm border border-line bg-page px-1.5 py-0.5 text-[13px] text-ink"
          >
            <option value="Restricted">Restricted</option>
            <option value="Internal">Internal</option>
          </select>
        </label>
      </div>

      <label className={LABEL}>
        Text of the document
        <textarea
          rows={3}
          placeholder={cleared ? 'Paste the text, or extract it from a file above...' : 'Choose the classification first.'}
          disabled={!cleared}
          value={fields.body}
          onChange={(e) => setFields((prev) => withBody(prev, e.target.value))}
          className="prose-editor w-full rounded-sm border border-line bg-page p-2 focus:border-treasury focus:outline-none"
        />
      </label>

      <MarkingWarning text={fields.body} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFields((prev) => withHeader(withoutFilled(prev), prev.body))}
          disabled={!fields.body.trim()}
          className="rounded-sm border border-line bg-page px-2.5 py-1 text-[13px] font-medium text-ink hover:border-treasury disabled:opacity-50"
        >
          Read details from the text
        </button>
        {filled.length > 0 && (
          <p role="status" className="text-[12.5px] font-medium text-seal">
            Filled from the document: {filled.map((key) => FIELD_NAMES[key]).join(', ')}. Check each before saving.
          </p>
        )}
      </div>

      <button
        type="submit"
        className="rounded-sm border border-treasury bg-treasury px-3 py-1.5 text-[13px] font-medium text-white hover:bg-treasury-dark"
      >
        Add document
      </button>
    </form>
  );
}
