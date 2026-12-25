import { describe, expect, it } from 'vitest';
import { coverageStatement } from '../src/coverage.js';

const soes = [
  { soe_id: 'a', source_doc_id: 'CMU-AAR-FY25' },
  { soe_id: 'b', source_doc_id: 'CMU-AAR-FY25' },
  { soe_id: 'pswf', source_doc_id: null },
  { soe_id: 'added-by-officer', source_doc_id: 'upload' },
];

describe('what the tool says it holds', () => {
  it('counts only the companies taken from the report, and names the Fund apart', () => {
    expect(coverageStatement(soes, 2025)).toContain('Only 2 of the 77 companies');
    expect(coverageStatement(soes, 2025)).toContain('plus the Pakistan Sovereign Wealth Fund');
    expect(coverageStatement(soes, 2025)).toContain('net flow to government of PKR 40.7 billion (PDF page 12)');
  });

  it('quotes the all-company flow only for the year the report prints it', () => {
    expect(coverageStatement(soes, 2024)).not.toContain('40.7');
    expect(coverageStatement(soes, null)).not.toContain('40.7');
  });
});
