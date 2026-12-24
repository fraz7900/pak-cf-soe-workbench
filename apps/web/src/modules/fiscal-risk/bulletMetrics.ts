import { frdlaReading, type FrdlaHeadroomResult, type FrdlaMetricCheck } from '@cf-workbench/domain-rules';
import type { BulletThresholdMetric } from './FrdlaBulletChart';

/** Chart scale head-room above the statutory cap. */
const DOMAIN_OVER_CAP = 1.25;

function toMetric(
  base: Pick<BulletThresholdMetric, 'id' | 'label' | 'sublabel'>,
  check: FrdlaMetricCheck,
  preview: FrdlaMetricCheck | null,
  previewLabel: string | null,
  fiscalYear: number,
): BulletThresholdMetric {
  const reading = frdlaReading(check.status, fiscalYear);
  return {
    ...base,
    baselineValue: check.baselinePctOfGdp,
    proposedValue: check.postProposalPctOfGdp,
    capValue: check.capPctOfGdp,
    domainMax: check.capPctOfGdp * DOMAIN_OVER_CAP,
    valueUnit: '% GDP',
    baselinePkrB: check.baselinePkrB,
    proposedAdditionPkrB: check.proposedAdditionPkrB,
    headroomPkrB: check.headroomRemainingPkrB,
    status: reading.tone,
    statusLabel: reading.label,
    unavailableReason: check.unavailableReason,
    previewValuePct: preview?.postProposalPctOfGdp ?? null,
    previewLabel,
    previewStatus: preview ? frdlaReading(preview.status, fiscalYear).label : null,
  };
}

export function buildBulletMetrics(
  result: FrdlaHeadroomResult,
  preview: FrdlaHeadroomResult | null,
  previewLabel: string | null,
): readonly BulletThresholdMetric[] {
  const stockLabel =
    result.stockBasis === 'nominal' ? 'Guarantee Stock (nominal)' : 'Risk-Weighted Guarantee Stock';
  return [
    toMetric(
      {
        id: 'frdla-flow',
        label: 'Annual New Guarantee Flow',
        sublabel: `FRDLA 2005 Sec. 3(3)(d) · ${result.flow.capPctOfGdp.toFixed(1)}% GDP Statutory Cap`,
      },
      result.flow,
      preview?.flow ?? null,
      previewLabel,
      result.fiscalYear,
    ),
    toMetric(
      {
        id: 'frdla-stock',
        label: stockLabel,
        sublabel: `FRDLA 2005 · ${result.stock.capPctOfGdp.toFixed(1)}% GDP Statutory Cap`,
      },
      result.stock,
      preview?.stock ?? null,
      previewLabel,
      result.fiscalYear,
    ),
  ];
}
