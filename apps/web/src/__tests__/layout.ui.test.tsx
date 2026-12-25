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
    expect(screen.getByText(/Only 24 of the 77 companies/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));

    expect(screen.getByText(/net flow to government of PKR 40\.7 billion/)).toBeInTheDocument();
    expect(screen.queryByText(/All 25 SOEs/)).not.toBeInTheDocument();
  });
});
