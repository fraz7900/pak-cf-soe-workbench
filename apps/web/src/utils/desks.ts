import type { CfDesk, SoeMaster } from '@cf-workbench/domain-rules';

export const ALL_DESKS: readonly CfDesk[] = ['CF-I', 'CF-II', 'CF-III', 'CF-IV'];

/** Desks that have at least one company assigned. None is assigned in the public data. */
export function assignedDesks(soes: readonly SoeMaster[]): readonly CfDesk[] {
  return ALL_DESKS.filter((desk) => soes.some((s) => s.cf_desk === desk));
}
