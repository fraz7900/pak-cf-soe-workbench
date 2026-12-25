/** Text and files an officer can carry into e-Office by hand. Nothing is sent anywhere. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  SUMMARY_REMINDERS,
  attachmentNote,
  noteText,
  numberNote,
  officeNote,
  summaryOutline,
  tableRowText,
  type AnalystResult,
  type NoteBlock,
  type OfficerInput,
} from '@cf-workbench/domain-rules';
import { copyNote, fileSlug, localDate, noteDocx, saveFile } from '../../lib/officeExport';

interface OfficeExportPanelProps {
  readonly result: AnalystResult;
  readonly officer: OfficerInput;
}

const BUTTON =
  'rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46]';

/** Shown only when printing: the draft with no official heading. */
function PrintCopy({ blocks }: { readonly blocks: readonly NoteBlock[] }) {
  return createPortal(
    <div className="print-plain">
      {numberNote(blocks, { firstPara: 1, numbered: false }).map(({ block }, i) =>
        block.kind === 'table' ? (
          <ul key={i}>
            {block.table.rows.map((row, r) => (
              <li key={r}>{tableRowText(block.table, row)}</li>
            ))}
          </ul>
        ) : (
          <p key={i} style={{ fontWeight: block.kind === 'heading' || block.bold ? 700 : 400 }}>
            {block.kind === 'item' ? `- ${block.text}` : block.text}
          </p>
        ),
      )}
    </div>,
    document.body,
  );
}

export function OfficeExportPanel({ result, officer }: OfficeExportPanelProps) {
  const [firstPara, setFirstPara] = useState('1');
  const [numbered, setNumbered] = useState(true);
  const [status, setStatus] = useState<{ readonly ok: boolean; readonly text: string } | null>(null);
  const [printing, setPrinting] = useState<readonly NoteBlock[] | null>(null);

  const options = { firstPara: Math.max(1, Math.floor(Number(firstPara)) || 1), numbered };
  const note = officeNote(result, officer);
  const preview = noteText(note, options);

  useEffect(() => {
    if (!printing) return undefined;
    const done = () => setPrinting(null);
    document.body.classList.add('printing-plain');
    window.addEventListener('afterprint', done);
    window.print();
    return () => {
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing-plain');
    };
  }, [printing]);

  const attempt = async (action: () => Promise<void>, done: string, failed: string) => {
    try {
      await action();
      setStatus({ ok: true, text: done });
    } catch (err) {
      console.error(failed, err);
      setStatus({ ok: false, text: failed });
    }
  };

  const slug = fileSlug(result.brief.subject) || 'brief';
  const copy = () =>
    attempt(
      () => copyNote(note, options),
      'Note copied. Paste it into the e-Office noting editor, then check the numbering and tables.',
      'Copy failed. Select the text in the preview and copy it by hand.',
    );
  const saveAttachment = () =>
    attempt(
      async () => {
        const blocks = attachmentNote(result, officer, localDate());
        const blob = await noteDocx(blocks, { firstPara: 1, numbered: false }, 'Draft, not issued');
        saveFile(blob, `draft-${slug}-${localDate()}.docx`);
      },
      'Draft saved as a Word file.',
      'The Word file could not be made: nothing was saved.',
    );
  const saveOutline = () =>
    attempt(
      async () => {
        const blob = await noteDocx(summaryOutline(), { firstPara: 1, numbered: true }, 'Summary outline');
        saveFile(blob, 'cabinet-summary-outline.docx');
      },
      'Blank outline saved. Fill it in outside this tool.',
      'The outline could not be made: nothing was saved.',
    );

  return (
    <section className="no-print mt-2.5 space-y-2 border-t border-[#E2E8F0] pt-2.5" aria-label="For e-Office">
      <h3 className="text-[10.5px] font-semibold uppercase tracking-wide text-[#0F294A]">For e-Office</h3>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#475569]">
        <label className="flex items-center gap-1">
          First paragraph number
          <input
            type="number"
            min={1}
            value={firstPara}
            onChange={(e) => setFirstPara(e.target.value)}
            className="w-16 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5"
          />
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={numbered} onChange={(e) => setNumbered(e.target.checked)} />
          Number the paragraphs
        </label>
        <button type="button" className={BUTTON} onClick={() => void copy()}>
          Copy e-Office note
        </button>
        <span>
          {preview.length.toLocaleString('en-US')} characters (the e-Office manual’s screenshots show a limit of 50,000)
        </span>
      </div>
      <details className="text-[11px]">
        <summary className="cursor-pointer text-[#0F172A]">Preview the note</summary>
        <textarea
          readOnly
          aria-label="e-Office note preview"
          rows={12}
          value={preview}
          className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2 font-mono text-[10.5px]"
        />
      </details>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={BUTTON} onClick={() => void saveAttachment()}>
          Plain draft (Word)
        </button>
        <button type="button" className={BUTTON} onClick={() => setPrinting(attachmentNote(result, officer, localDate()))}>
          Plain draft (print or PDF)
        </button>
        <button type="button" className={BUTTON} onClick={() => void saveOutline()}>
          Blank Cabinet summary outline
        </button>
      </div>
      <ul className="list-disc pl-4 text-[10.5px] text-[#475569]">
        {SUMMARY_REMINDERS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {status && (
        <p role={status.ok ? 'status' : 'alert'} className={`text-[11px] ${status.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
          {status.text}
        </p>
      )}
      {printing && <PrintCopy blocks={printing} />}
    </section>
  );
}
