// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

const PUBLIC_DATA_DIR = resolve(__dirname, '../../public/data');

vi.mock('../lib/vaultDb', () => ({
  loadVaultOverlay: vi.fn(async () => ({})),
  saveInternalCircular: vi.fn(async () => undefined),
  deleteInternalCircular: vi.fn(async () => undefined),
  saveCustomRule: vi.fn(async () => undefined),
  deleteCustomRule: vi.fn(async () => undefined),
  upsertOverlayRecords: vi.fn(async () => undefined),
  clearOverlayTable: vi.fn(async () => undefined),
  clearEntireVault: vi.fn(async () => undefined),
  replaceEntireVault: vi.fn(async () => undefined),
}));

beforeEach(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const urlStr = String(input);
      const filename = urlStr.split('/data/')[1];
      if (!filename) {
        return new Response('Not found', { status: 404 });
      }
      const raw = readFileSync(resolve(PUBLIC_DATA_DIR, filename), 'utf-8');
      return new Response(raw, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Institutional Quantitative Policy Workbench integration', () => {
  it('renders 3-zone shell, grouped TanStack grid with sparklines, Ctrl+K palette, rulebook citations, and all modules', async () => {
    render(<App />);

    // 1. Three-zone persistent shell: Left Nav Rail + Top KPI Strip + Portfolio Grid
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Companies/ })).toBeInTheDocument();
    });
    // A desk with no company assigned is not listed.
    expect(screen.queryByText('CF-I: Energy & Power')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Guarantee limits/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Laws and OMs/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Companies/ }));

    // Multi-level grouped column headers + CSV/XLSX export toolbar + SVG sparklines
    expect(screen.getByText('Financial Performance')).toBeInTheDocument();
    expect(screen.getByText('Fiscal & Contingent Exposure')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^CSV$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^XLSX$/i })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /Multi-year net profit trajectory/i }).length).toBeGreaterThan(0);

    // 2. Native <dialog> Command Palette opens with ARIA combobox & searches OGDCL
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const cmdInput = await screen.findByPlaceholderText(/Jump to SOE/i);
    expect(cmdInput).toHaveAttribute('role', 'combobox');
    expect(cmdInput).toHaveAttribute('aria-expanded', 'true');
    expect(cmdInput.getAttribute('aria-activedescendant')).toBeTruthy();
    fireEvent.change(cmdInput, { target: { value: 'OGDCL' } });
    await waitFor(() => {
      expect(screen.getAllByText(/OGDCL/i).length).toBeGreaterThan(0);
    });
    fireEvent.keyDown(window, { key: 'Escape' });

    // 2b. Clicking a numeric Net Fiscal Support cell opens Right Audit & Provenance with <details>
    const fiscalButtons = screen
      .getAllByRole('button', { name: /^-?[\d,.]+$/ })
      .filter((btn) => btn.getAttribute('title') === 'Inspect source & provenance');
    expect(fiscalButtons.length).toBeGreaterThan(2);
    // Click third numeric cell on first row (Net Fiscal Support)
    fireEvent.click(fiscalButtons[2]!);
    await waitFor(() => {
      expect(screen.getByText(/Line-Item Decomposition/i)).toBeInTheDocument();
    });

    // 2c. Keyboard scrubbing on FiscalWaterfallChart slider updates fixed-height readout strip
    const waterfallSlider = screen.getByRole('slider', { name: /Fiscal flow waterfall bridge/i });
    fireEvent.keyDown(waterfallSlider, { key: 'Home' });
    await waitFor(() => {
      expect(waterfallSlider).toHaveAttribute('aria-valuenow', '0');
    });
    fireEvent.keyDown(waterfallSlider, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(waterfallSlider).toHaveAttribute('aria-valuenow', '1');
    });
    fireEvent.keyDown(waterfallSlider, { key: 'End' });
    await waitFor(() => {
      expect(waterfallSlider).toHaveAttribute('aria-valuenow', '5');
    });

    // 3. SOE Act Rulebook -> Insert citation into draft opens Right Drafter with citation
    fireEvent.click(screen.getByRole('button', { name: /^Laws and OMs/ }));
    const insertButtons = await screen.findAllByRole('button', {
      name: /Insert citation into draft/i,
    });
    const firstInsertBtn = insertButtons[0];
    expect(firstInsertBtn).toBeDefined();
    if (firstInsertBtn) fireEvent.click(firstInsertBtn);

    await waitFor(() => {
      expect(screen.getAllByText(/GOVERNMENT OF PAKISTAN/i).length).toBeGreaterThan(0);
    });

    // 4. FRDLA Guarantee Ledger renders bullet charts + hover-to-preview ghost marker
    fireEvent.click(screen.getByRole('button', { name: /^Guarantee limits/ }));
    await waitFor(() => {
      expect(screen.getAllByText(/Annual New Guarantee Flow/i).length).toBeGreaterThan(0);
    });
    const amountInput = screen.getByLabelText(/Amount \(PKR B\)/i) as HTMLInputElement;
    const committedAmount = amountInput.value;
    const largePresetBtn = screen.getByRole('button', { name: /New guarantee PKR 200B/i });
    fireEvent.mouseEnter(largePresetBtn);
    await waitFor(() => {
      const previewLines = screen.getAllByTestId('frdla-preview-line');
      expect(previewLines.some((el) => el.textContent?.includes('Preview:'))).toBe(true);
      const ghostMarkers = screen.getAllByTestId('frdla-ghost-marker');
      expect(ghostMarkers.some((el) => el.className.includes('opacity-100'))).toBe(true);
    });
    // Committed input value must NOT mutate on hover
    expect(amountInput.value).toBe(committedAmount);
    fireEvent.mouseLeave(largePresetBtn);

    // 5. Statement Audit loads the fictitious example statement
    fireEvent.click(screen.getByRole('button', { name: /^Check accounts/ }));
    const loadSampleBtn = await screen.findByRole('button', {
      name: /Load fictitious example statement/i,
    });
    fireEvent.click(loadSampleBtn);
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Send statement audit to brief/i }),
      ).toBeInTheDocument();
    });

    // 6. Private Local Vault renders the uploaded documents
    fireEvent.click(screen.getByRole('button', { name: /^Your documents/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Documents \(0\)/ })).toBeInTheDocument();
    });
  });

  it('shows unavailable states, not zeros, for a year without national figures', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'FY23' }));
    fireEvent.click(screen.getByRole('button', { name: /^Guarantee limits/ }));

    // FY2023 has national GDP and stock, but no document gives that year's new guarantees.
    expect((await screen.findAllByText(/Cannot be checked against/i)).length).toBe(1);
    for (const label of [/USD\/PKR dep\./, /KIBOR shock/, /SOFR shock/]) {
      expect(screen.getByRole('slider', { name: label })).toBeDisabled();
    }
    expect(screen.getByRole('slider', { name: /CDL default rate/ })).toBeEnabled();
  });

  it('does not test or forward a guarantee proposal without an amount', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Guarantee limits/ }));

    expect((await screen.findAllByText(/Baseline only/i)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Apply proposal to ECC brief/i })).toBeDisabled();
  });

  it('opens a gate clause in the rulebook and says when its date is not established', async () => {
    render(<App />);
    const links = await screen.findAllByRole('button', { name: 'SOE-POL-ANNEX6-INTERNAL-AUDIT' });
    fireEvent.click(links[0]!);

    expect(await screen.findByDisplayValue('SOE-POL-ANNEX6-INTERNAL-AUDIT')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Insert citation into draft/i })).toHaveLength(1);
    expect(screen.getByText(/Eff\. date not established/)).toBeInTheDocument();
  });
});
