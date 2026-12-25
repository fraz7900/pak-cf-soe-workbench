import { parseAmountPkrB } from '@cf-workbench/domain-rules';
import { HandlingNotice } from '../../components/HandlingWarning';

/** The officer's own account of the case, typed once and carried into the brief. */
export interface CaseDraft {
  readonly reference: string;
  readonly facts: string;
  readonly question: string;
  /** Kept as typed, so a half-written decimal is not rewritten under the cursor. */
  readonly amount: string;
  /** Carried from the guarantee ledger with its amount; a newly typed amount drops it. */
  readonly riskWeightPct?: number;
}

export const EMPTY_CASE: CaseDraft = { reference: '', facts: '', question: '', amount: '' };

interface CaseFormProps {
  readonly company: string;
  readonly value: CaseDraft;
  readonly onChange: (patch: Partial<CaseDraft>) => void;
}

const FIELD =
  'mt-0.5 w-full rounded-sm border border-line bg-page px-2 py-1 text-[14px] font-normal text-ink focus:border-treasury focus:outline-none';
const LABEL = 'block text-[12.5px] font-medium text-muted';

export function CaseForm({ company, value, onChange }: CaseFormProps) {
  const unread = value.amount.trim() !== '' && parseAmountPkrB(value.amount) === undefined;
  const { riskWeightPct: weight } = value;
  return (
    <fieldset className="grid grid-cols-1 gap-2 rounded-sm border border-line p-2 sm:col-span-2 sm:grid-cols-2">
      <legend className="px-1 text-[12.5px] font-semibold uppercase tracking-wide text-navy">
        Case details — {company}
      </legend>
      <div className="sm:col-span-2">
        <HandlingNotice text="Do not type Confidential, Secret or Top Secret material here or in the draft notes." />
      </div>
      <label className={LABEL}>
        Case reference
        <input
          type="text"
          value={value.reference}
          onChange={(e) => onChange({ reference: e.target.value })}
          className={FIELD}
        />
      </label>
      <label className={LABEL}>
        Amount involved (PKR billion)
        <input
          type="text"
          inputMode="decimal"
          value={value.amount}
          aria-invalid={unread}
          onChange={(e) => onChange({ amount: e.target.value, riskWeightPct: undefined })}
          className={FIELD}
        />
      </label>
      {unread && (
        <p role="alert" className="text-[12.5px] font-medium text-breach sm:col-span-2">
          Amount not understood, so no guarantee amount is tested. Enter a figure such as 12.5 or 1,250.
        </p>
      )}
      {weight !== undefined && weight !== 100 && (
        <p className="text-[12.5px] text-seal sm:col-span-2">
          Risk weight {weight}% carried from the guarantee ledger. Typing a new amount removes it.
        </p>
      )}
      <label className={`${LABEL} sm:col-span-2`}>
        Case facts
        <textarea rows={3} value={value.facts} onChange={(e) => onChange({ facts: e.target.value })} className={FIELD} />
      </label>
      <label className={`${LABEL} sm:col-span-2`}>
        Question to decide
        <textarea
          rows={2}
          value={value.question}
          onChange={(e) => onChange({ question: e.target.value })}
          className={FIELD}
        />
      </label>
      <p className="text-[12px] text-subtle sm:col-span-2">
        Kept only while this page is open: export or copy the brief to keep it. The facts and question are printed, not
        analysed. An amount is tested against the statutory limits only for a sovereign guarantee.
      </p>
    </fieldset>
  );
}
