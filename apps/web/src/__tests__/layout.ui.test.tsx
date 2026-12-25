// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

const PUBLIC_DATA_DIR = resolve(__dirname, '../../public/data');

vi.mock('../lib/vaultDb', () => ({ loadVaultOverlay: vi.fn(async () => ({})) }));

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const name = String(input).split('/').pop() ?? '';
      return new Response(readFileSync(resolve(PUBLIC_DATA_DIR, name), 'utf-8'), { status: 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const panel = () => screen.getByRole('complementary', { name: /inspector and policy drafter/i });

async function start() {
  render(<App />);
  await screen.findByRole('heading', { name: 'What do you want to do?' });
}

describe('the start screen', () => {
  it('opens with the five tasks and no side panel', async () => {
    await start();

    for (const task of ['Look up a company', 'Prepare a case note', 'Check a guarantee', 'Find a law or OM', 'Check a set of accounts']) {
      expect(screen.getByRole('heading', { name: task })).toBeInTheDocument();
    }
    expect(panel()).toHaveClass('hidden');
    expect(screen.queryByRole('banner', { name: 'Top fiscal KPI strip' })).not.toBeInTheDocument();
  });

  it('opens the case note for the company chosen, in one step', async () => {
    await start();

    fireEvent.change(screen.getByLabelText('Company for the case note'), { target: { value: 'sngpl' } });

    expect(panel()).not.toHaveClass('hidden');
    expect(screen.getByText(/kept for SNGPL/)).toBeInTheDocument();
  });

  it('opens a company’s details in one step, with sources folded away', async () => {
    await start();

    fireEvent.change(screen.getByLabelText('Company to look up'), { target: { value: 'pso' } });

    expect(screen.getByRole('heading', { name: 'Pakistan State Oil Company Limited' })).toBeInTheDocument();
    expect(screen.getByText('Show sources', { selector: 'summary' }).closest('details')).not.toHaveAttribute('open');
    expect(within(screen.getByRole('main')).queryByText(/IFRS/)).not.toBeInTheDocument();
  });
});

describe('the side panel', () => {
  it('opens for the source of a figure and closes again', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));
    expect(panel()).toHaveClass('hidden');

    fireEvent.click(screen.getAllByTitle('Inspect source & provenance')[0]!);
    expect(panel()).not.toHaveClass('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
    expect(panel()).toHaveClass('hidden');
  });

  it('keeps the table’s source column until asked for', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));
    expect(within(screen.getByRole('main')).queryByRole('columnheader', { name: /^Source/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show sources' }));

    expect(within(screen.getByRole('main')).getAllByRole('columnheader', { name: /^Source/ }).length).toBeGreaterThan(0);
  });
});

describe('the companies table', () => {
  it('drops the sector line in compact rows but keeps the audit warnings', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));
    const table = () => within(screen.getByRole('main')).getAllByRole('table')[0]!;
    const warnings = within(table()).getAllByText('Unaudited accounts').length;
    expect(within(table()).getAllByText(/Oil & Gas/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Compact rows' }));

    expect(within(table()).queryByText(/Oil & Gas/)).not.toBeInTheDocument();
    expect(within(table()).getAllByText('Unaudited accounts')).toHaveLength(warnings);
  });
});

describe('how much is held', () => {
  it('is said on the start screen and beside the totals', async () => {
    await start();
    expect(screen.getByText(/All 77 companies in the CMU FY2025 report are listed/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));

    expect(screen.getByText(/net flow to government of PKR 40\.7 billion/)).toBeInTheDocument();
    expect(screen.queryByText(/All 25 SOEs/)).not.toBeInTheDocument();
  });
});

describe('with every company listed', () => {
  it('search shows every match, so no company or clause is cut off unsaid', async () => {
    await start();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const palette = screen.getByRole('dialog', { name: /command palette/i });
    fireEvent.change(within(palette).getByRole('combobox'), { target: { value: 'company' } });

    expect(within(palette).getAllByRole('option').length).toBeGreaterThan(24);
  });

  it('tags companies whose table and review differ', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));

    expect(screen.getAllByText('Report gives two figures').length).toBeGreaterThan(5);
  });

  it('counts 77 companies under each total, leaving the Fund out, and accounts for the rest', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));

    const subs = screen.getAllByText(/of 77 companies/);

    expect(subs.length).toBeGreaterThanOrEqual(3);
    for (const sub of subs) {
      const [, held] = /(\d+) of 77/.exec(sub.textContent ?? '') ?? [];
      const left = [...(sub.textContent ?? '').matchAll(/(\d+) (?:part-year|withheld|with no figure)/g)];
      expect(Number(held) + left.reduce((sum, m) => sum + Number(m[1]), 0)).toBe(77);
    }
  });
});
