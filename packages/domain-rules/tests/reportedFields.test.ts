import { describe, expect, it } from 'vitest';
import { evaluatePsoGate } from '../src/soeActGates.js';
import { auditLabel } from '../src/values.js';
import type { SoeMaster } from '../src/schema.js';

const soe = {
  soe_id: 'pso',
  soe_category: null,
  cmu_company_type: 'PSC - Commercial',
  source_doc_id: 'CMU-AAR-FY25',
  source_page: 805,
} as unknown as SoeMaster;

describe('audit status and company type as the source prints them', () => {
  it('names an opinion first, and never reads "audited" as an opinion', () => {
    expect(auditLabel({ audit_opinion: 'Qualified', audit_status: 'Audited' })).toBe('Qualified');
    expect(auditLabel({ audit_opinion: null, audit_status: 'Audited' })).toBe('Audited, opinion not stated');
    expect(auditLabel({ audit_opinion: null })).toBeNull();
  });

  it('cites the report type without treating it as the test under the Act', () => {
    const { finding, missingInputs } = evaluatePsoGate(null, soe);

    expect(finding).toContain('"PSC - Commercial" (CMU-AAR-FY25 p.805)');
    expect(finding).toContain('not established under s.2(e) of the Act');
    expect(missingInputs).toContain('commercial SOE status');
  });
});
