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
    <p className="rounded-sm border border-seal/40 bg-seal-wash px-2 py-1.5 text-[13px] text-seal-dark">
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
    <div className="text-[12.5px] font-medium text-muted">
      <label htmlFor={id} className="mr-1.5">
        Security classification marked on the document
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as Classification)}
        className="rounded-sm border border-line bg-page px-1.5 py-0.5 text-[13px] text-ink"
      >
        <option value="">Choose before adding</option>
        {CLASSIFICATIONS.map((name) => (
          <option key={name} value={name}>
            {name === 'Normal' ? 'Normal or public' : name}
          </option>
        ))}
      </select>
      {refused && (
        <p role="alert" className="mt-1 text-[13px] font-semibold text-breach">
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
    <p role="alert" className="text-[13px] font-semibold text-breach">
      This text carries the word {marking} in capitals. Check how the document is marked; if it is classified, do not add it.
    </p>
  );
}
