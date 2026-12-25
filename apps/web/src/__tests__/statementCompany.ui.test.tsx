// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { MergedWorkbenchDataset } from '@cf-workbench/domain-rules';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatementAuditModule } from '../modules/statement-eval/StatementAuditModule';

vi.mock('../lib/docParsers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/docParsers')>()),
  extractDocumentText: vi.fn(async () => ({ text: 'x', pageCount: 1, isLikelyScanned: false, warning: null })),
}));

const read = (name: string) =>
  JSON.parse(readFileSync(resolve(__dirname, '../../public/data', name), 'utf-8'));

const dataset = {
  soes_master: read('soes_master.json'),
  financials_annual: read('financials_annual.json'),
  fiscal_flows: read('fiscal_flows.json'),
} as unknown as MergedWorkbenchDataset;

afterEach(cleanup);

function upload(name: string, content: string) {
  const view = render(<StatementAuditModule dataset={dataset} activeYear={2025} onSendAuditToBrief={() => {}} />);
  fireEvent.change(screen.getByLabelText('Security classification marked on the document'), {
    target: { value: 'Normal' },
  });
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([content], name)] } });
  return view;
}

const company = () => screen.getByLabelText('Company these accounts belong to') as HTMLSelectElement;

describe('uploaded accounts are never assigned to a company by default', () => {
  it.each([
    ['accounts.pdf', '%PDF'],
    ['accounts.csv', 'fiscal_year,period_type,revenue_pkr_m\n2025,FY,100'],
  ])('%s waits for the officer to name the company', async (name, content) => {
    upload(name, content);

    expect(await screen.findByText(/Choose the company these accounts belong to/)).toBeInTheDocument();
    expect(screen.queryByText(/Parsed Figures/)).not.toBeInTheDocument();
    expect(company().value).toBe('');

    fireEvent.change(company(), { target: { value: 'ssgc' } });

    expect(screen.getByText(/Parsed Figures — SSGC FY2025/)).toBeInTheDocument();
  });

  it('does not carry the company of the previous file to the next one', async () => {
    const view = upload('accounts.pdf', '%PDF');
    await screen.findByText(/Choose the company these accounts belong to/);
    fireEvent.change(company(), { target: { value: 'ssgc' } });

    fireEvent.change(screen.getByLabelText('Security classification marked on the document'), {
      target: { value: 'Normal' },
    });
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['%PDF'], 'other.pdf')] } });

    expect(await screen.findByText(/Choose the company these accounts belong to/)).toBeInTheDocument();
    expect(screen.queryByText(/Parsed Figures/)).not.toBeInTheDocument();
  });
});
