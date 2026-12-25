/** The handling warning and the classification question asked before anything is uploaded. */
import { useId } from 'react';
import { classificationMarking } from '@cf-workbench/domain-rules';

/** The classes e-Office uses. Only the first may be added to this tool. */
export const CLASSIFICATIONS = ['Normal', 'Confidential', 'Secret', 'Top Secret'] as const;
export type Classification = (typeof CLASSIFICATIONS)[number] | '';

export const HANDLING_NOTICE =
  'For public and unclassified material only. Do not type or upload Confidential, Secret or Top Secret material. What you add is kept in this browser without encryption.';

export function HandlingNotice({ text = HANDLING_NOTICE }: { readonly text?: string }) {
  return (
    <p className="rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] px-2 py-1.5 text-[11px] text-[#92400E]">
      {text}
    </p>
  );
}

interface ClassificationSelectProps {
  readonly value: Classification;
  readonly onChange: (next: Classification) => void;
}

export function ClassificationSelect({ value, onChange }: ClassificationSelectProps) {
  const id = useId();
  const refused = value !== '' && value !== 'Normal';
  return (
    <div className="text-[10.5px] font-medium text-[#475569]">
      <label htmlFor={id} className="mr-1.5">
        Security classification marked on the document
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as Classification)}
        className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] text-[#0F172A]"
      >
        <option value="">Choose before adding</option>
        {CLASSIFICATIONS.map((name) => (
          <option key={name} value={name}>
            {name === 'Normal' ? 'Normal or public' : name}
          </option>
        ))}
      </select>
      {refused && (
        <p role="alert" className="mt-1 text-[11px] font-semibold text-[#B91C1C]">
          {value} material cannot be added to this tool.
        </p>
      )}
    </div>
  );
}

/** A reminder when a text that was called Normal carries a marking. */
export function MarkingWarning({ text }: { readonly text: string }) {
  const marking = classificationMarking(text);
  if (!marking) return null;
  return (
    <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
      This text carries the word {marking} in capitals. Check how the document is marked; if it is classified, do not add it.
    </p>
  );
}
