import { coverageStatement, type SoeMaster } from '@cf-workbench/domain-rules';
import { BookOpen, Building2, FileSpreadsheet, FileText, ShieldAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { NavRouteId } from '../../types/workbench';

interface TaskHomeProps {
  readonly soes: readonly SoeMaster[];
  readonly onOpen: (route: NavRouteId) => void;
  readonly onLookUp: (soeId: string) => void;
  readonly onPrepareNote: (soeId: string) => void;
}

const BUTTON =
  'rounded-sm border border-treasury bg-treasury px-3 py-2 text-[14px] font-medium text-white hover:bg-treasury-dark';

function Task({
  icon: Icon,
  title,
  detail,
  children,
}: {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly detail: string;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-sm border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-treasury" />
        <div>
          <h2 className="text-[16px] font-semibold text-navy">{title}</h2>
          <p className="mt-0.5 text-[14px] text-muted">{detail}</p>
        </div>
      </div>
      <div className="mt-auto">{children}</div>
    </section>
  );
}

/** One choice leads straight to the task, so there is no second button to press. */
function CompanyChoice({
  label,
  soes,
  onChoose,
}: {
  readonly label: string;
  readonly soes: readonly SoeMaster[];
  readonly onChoose: (soeId: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value=""
      onChange={(e) => e.target.value && onChoose(e.target.value)}
      className="w-full rounded-sm border border-treasury bg-surface px-3 py-2 text-[14px] text-ink"
    >
      <option value="">Choose the company…</option>
      {[...soes]
        .sort((a, b) => a.short_name.localeCompare(b.short_name))
        .map((s) => (
          <option key={s.soe_id} value={s.soe_id}>
            {s.short_name} — {s.name}
          </option>
        ))}
    </select>
  );
}

export function TaskHome({ soes, onOpen, onLookUp, onPrepareNote }: TaskHomeProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-4 py-2">
      <h1 className="text-[20px] font-semibold text-navy">What do you want to do?</h1>
      <p className="text-[14px] text-muted">{coverageStatement(soes, null)}</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Task icon={Building2} title="Look up a company" detail="Profit, support, debt and audit status, with the source of each figure.">
          <CompanyChoice label="Company to look up" soes={soes} onChoose={onLookUp} />
          <button type="button" onClick={() => onOpen('wing_overview')} className="mt-2 text-[13px] text-treasury underline">
            Or compare the {soes.length} entities listed
          </button>
        </Task>
        <Task icon={FileText} title="Prepare a case note" detail="Views for ECC or CCoSOE, or a board brief, with the law quoted.">
          <CompanyChoice label="Company for the case note" soes={soes} onChoose={onPrepareNote} />
        </Task>
        <Task icon={ShieldAlert} title="Check a guarantee" detail="Test a proposed amount against the limits in the FRDL Act.">
          <button type="button" onClick={() => onOpen('frdla_ledger')} className={BUTTON}>
            Open guarantee limits
          </button>
        </Task>
        <Task icon={BookOpen} title="Find a law or OM" detail="Search the SOE Act, PFM Act, policy and your own documents.">
          <button type="button" onClick={() => onOpen('rulebook')} className={BUTTON}>
            Search laws and OMs
          </button>
        </Task>
        <Task icon={FileSpreadsheet} title="Check a set of accounts" detail="Read a statement you have received and compare its ratios.">
          <button type="button" onClick={() => onOpen('statement_audit')} className={BUTTON}>
            Read a statement
          </button>
        </Task>
      </div>
    </div>
  );
}
