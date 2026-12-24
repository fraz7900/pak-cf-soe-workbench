import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  mergeWorkbenchData,
  runAnalystMission,
  type DebtGuaranteeRecord,
  type FinancialAnnual,
  type FiscalFlow,
  type GovernanceCompliance,
  type MacroFrdlaParams,
  type SoeMaster,
  type StatutoryClause,
} from '@cf-workbench/domain-rules';
import { buildBriefDocxBlob } from '../docxExport';

function loadJson<T>(filename: string): T {
  const fullPath = resolve(process.cwd(), 'public', 'data', filename);
  return JSON.parse(readFileSync(fullPath, 'utf-8')) as T;
}

describe('docxExport', () => {
  it('generates a valid .docx ZIP Blob from runAnalystMission output', async () => {
    const baseDataset = {
      soes_master: loadJson<SoeMaster[]>('soes_master.json'),
      financials_annual: loadJson<FinancialAnnual[]>('financials_annual.json'),
      fiscal_flows: loadJson<FiscalFlow[]>('fiscal_flows.json'),
      debt_and_guarantees: loadJson<DebtGuaranteeRecord[]>('debt_and_guarantees.json'),
      governance_compliance: loadJson<GovernanceCompliance[]>('governance_compliance.json'),
      macro_frdla_params: loadJson<MacroFrdlaParams[]>('macro_frdla_params.json'),
      statutory_corpus: loadJson<StatutoryClause[]>('statutory_corpus.json'),
    };
    const merged = mergeWorkbenchData(baseDataset).dataset;
    const firstSoe = merged.soes_master[0];
    expect(firstSoe).toBeDefined();

    const result = runAnalystMission(
      {
        missionType: 'ecc_summary',
        soeId: firstSoe?.soe_id,
        date: '2026-06-15',
      },
      merged,
    );

    const blob = await buildBriefDocxBlob(result);
    expect(blob.size).toBeGreaterThan(2000);

    const header = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    // DOCX files are OOXML ZIP archives starting with magic bytes "PK\x03\x04".
    expect(header[0]).toBe(0x50); // 'P'
    expect(header[1]).toBe(0x4b); // 'K'
    expect(header[2]).toBe(0x03);
    expect(header[3]).toBe(0x04);
  });
});
