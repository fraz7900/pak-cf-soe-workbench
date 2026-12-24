import { isReported, type MaybeNumber, type PeriodType } from '@cf-workbench/domain-rules';

interface PeriodRow {
  readonly soe_id: string;
  readonly period_type: PeriodType;
}

/** Totals over the entities that report full-year values in both years. */
export interface LikeForLike {
  readonly curr: number | null;
  readonly prev: number | null;
  readonly entities: number;
}

export function likeForLike<T extends PeriodRow>(
  current: readonly T[],
  prior: readonly T[],
  values: (row: T) => readonly MaybeNumber[],
  include: (value: number) => boolean = () => true,
): LikeForLike {
  const priorBySoe = new Map(
    prior.filter((r) => r.period_type === 'FY').map((r) => [r.soe_id, values(r)] as const),
  );
  const matched = current
    .filter((r) => r.period_type === 'FY')
    .map((row) => {
      const before = priorBySoe.get(row.soe_id) ?? [];
      return values(row).flatMap((now, i) => {
        const then = before[i];
        return isReported(now) && isReported(then) ? [[now, then] as const] : [];
      });
    })
    .filter((pairs) => pairs.length > 0);
  if (matched.length === 0) return { curr: null, prev: null, entities: 0 };

  const pairs = matched.flat();
  const sum = (side: 0 | 1) =>
    pairs
      .map((pair) => pair[side])
      .filter(include)
      .reduce((a, b) => a + b, 0);
  return { curr: sum(0), prev: sum(1), entities: matched.length };
}
