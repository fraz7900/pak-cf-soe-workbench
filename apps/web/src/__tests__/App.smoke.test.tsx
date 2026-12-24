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
  // Recharts ResponsiveContainer expects ResizeObserver in jsdom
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

describe('CF-SOE Workbench end-to-end UI integration', () => {
  it('boots with real Top-25 baseline, navigates all 4 modules, and updates the official briefing sheet', async () => {
    render(<App />);

    // 1. Secretariat header & Top-25 Portfolio Ledger render
    await waitFor(() => {
      expect(screen.getByText('Corporate Finance Wing')).toBeInTheDocument();
    });
    expect(screen.getByText('Offline ready')).toBeInTheDocument();
    expect(screen.getAllByText(/NHA/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/GOVERNMENT OF PAKISTAN/i).length).toBeGreaterThan(0);

    // 2. Switch to FRDLA & Stress tab and verify 2% / 10% ceilings render
    fireEvent.click(screen.getByRole('button', { name: /FRDLA & Stress/i }));
    await waitFor(() => {
      expect(screen.getByText(/Annual new guarantee flow/i)).toBeInTheDocument();
    });

    // 3. Switch to Statement Audit and load sample FY26 DISCO statement
    fireEvent.click(screen.getByRole('button', { name: /Statement Audit/i }));
    const loadSampleBtn = await screen.findByRole('button', {
      name: /Load sample FY26 DISCO statement/i,
    });
    fireEvent.click(loadSampleBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Send statement audit to brief/i })).toBeInTheDocument();
    });

    // 4. Switch to Private Vault and confirm internal circulars + encrypted backup UI
    fireEvent.click(screen.getByRole('button', { name: /Private Vault/i }));
    await waitFor(() => {
      expect(screen.getByText(/Internal circulars/i)).toBeInTheDocument();
    });

    // 5. Trigger Board Risk Brief with Sec. 22(2) reserved item in right Briefing Sheet
    const missionSelect = screen.getByLabelText(/Mission/i);
    fireEvent.change(missionSelect, { target: { value: 'board_brief' } });
    const ceoCheckbox = await screen.findByLabelText(/CEO Appointment \/ Removal/i);
    fireEvent.click(ceoCheckbox);

    await waitFor(() => {
      expect(screen.getByText(/ESCALATE: NOMINEE VETO REQUIRED/i)).toBeInTheDocument();
    });
  });
});
