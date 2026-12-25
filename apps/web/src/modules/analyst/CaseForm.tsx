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
  'mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[12px] font-normal text-[#0F172A] focus:border-[#065F46] focus:outline-none';
const LABEL = 'block text-[10.5px] font-medium text-[#475569]';

export function CaseForm({ company, value, onChange }: CaseFormProps) {
  const unread = value.amount.trim() !== '' && parseAmountPkrB(value.amount) === undefined;
  const { riskWeightPct: weight } = value;
  return (
    <fieldset className="grid grid-cols-1 gap-2 rounded-sm border border-[#E2E8F0] p-2 sm:col-span-2 sm:grid-cols-2">
      <legend className="px-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#0F294A]">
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
        <p role="alert" className="text-[10.5px] font-medium text-[#B91C1C] sm:col-span-2">
          Amount not understood, so no guarantee amount is tested. Enter a figure such as 12.5 or 1,250.
        </p>
      )}
      {weight !== undefined && weight !== 100 && (
        <p className="text-[10.5px] text-[#B45309] sm:col-span-2">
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
      <p className="text-[10px] text-[#64748B] sm:col-span-2">
        Kept only while this page is open: export or copy the brief to keep it. The facts and question are printed, not
        analysed. An amount is tested against the statutory limits only for a sovereign guarantee.
      </p>
    </fieldset>
  );
}
