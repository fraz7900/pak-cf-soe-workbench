import type { GovernanceCompliance } from '@cf-workbench/domain-rules';
import { NOT_REPORTED } from '../../components/Formatters';

const GOOD = 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]';
const WARN = 'border-[#B45309]/35 bg-[#FFFBEB] text-[#B45309]';
const BAD = 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]';
const UNKNOWN = 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]';

/** A null finding is unknown: neutral colour and no verdict. */
function chipClass(value: boolean | null, adverse: string): string {
  if (value === null) return UNKNOWN;
  return value ? GOOD : adverse;
}

function answer(value: boolean | null, yes: string, no: string): string {
  if (value === null) return NOT_REPORTED;
  return value ? yes : no;
}

export function GovernanceChips({ gov }: { readonly gov: GovernanceCompliance }) {
  const board =
    gov.independent_directors === null || gov.board_size === null
      ? NOT_REPORTED
      : `${gov.independent_directors}/${gov.board_size}`;
  const chips: readonly (readonly [string, string])[] = [
    [
      `CMU score: ${gov.cmu_governance_score === null ? NOT_REPORTED : `${gov.cmu_governance_score}/100`}`,
      UNKNOWN,
    ],
    [`Indep. Board ${board}`, chipClass(gov.has_independent_majority, WARN)],
    [
      `Internal audit (Policy 31(C)): ${answer(gov.internal_audit_sec19_20_compliant, 'Yes', 'No')}`,
      chipClass(gov.internal_audit_sec19_20_compliant, BAD),
    ],
    [
      `IFRS: ${answer(gov.ifrs_oct2026_compliant, 'Compliant', 'Gap')}`,
      chipClass(gov.ifrs_oct2026_compliant, WARN),
    ],
  ];
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[#E2E8F0] pt-2 text-[10px] font-medium">
      {chips.map(([text, className]) => (
        <span key={text} className={`rounded-sm border px-1.5 py-0.5 ${className}`}>
          {text}
        </span>
      ))}
    </div>
  );
}
