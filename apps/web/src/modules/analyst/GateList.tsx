import type { AnalystResult } from '@cf-workbench/domain-rules';
import { getGateStatusClass } from '../../components/Formatters';

interface GateListProps {
  readonly gates: AnalystResult['compliance']['gates'];
  readonly onOpenClause: (clauseId: string) => void;
}

/** Each gate with its finding and links to the clauses it applies. */
export function GateList({ gates, onOpenClause }: GateListProps) {
  return (
    <ul className="mt-1.5 space-y-1">
      {gates.map((g) => (
        <li key={g.gateId} className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[13px]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-semibold text-[#0F172A]">
              {g.statute} <span className="font-mono font-normal text-[#475569]">({g.sectionRef})</span>
            </span>
            <div className="flex items-center gap-1">
              {g.sourceLayer === 'internal_om' && (
                <span className="rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] px-1 py-0.2 font-mono text-[12px] text-[#B45309]">
                  Your upload
                </span>
              )}
              <span className={`rounded-sm border px-1 py-0.2 font-mono text-[12px] font-semibold ${getGateStatusClass(g.status)}`}>
                {g.status.replace(/_/g, ' ')}
              </span>
            </div>
          </div>
          <p className="mt-0.5 text-[#475569]">{g.finding}</p>
          {g.clauseIds.length > 0 && (
            <div className="no-print mt-1 flex flex-wrap items-center gap-1">
              <span className="text-[12px] text-[#64748B]">Clauses applied:</span>
              {g.clauseIds.map((clauseId) => (
                <button
                  key={clauseId}
                  type="button"
                  onClick={() => onOpenClause(clauseId)}
                  className="rounded-sm border border-[#0F294A]/25 bg-[#FFFFFF] px-1 font-mono text-[12px] text-[#0F294A] underline hover:border-[#065F46] hover:text-[#065F46]"
                >
                  {clauseId}
                </button>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
