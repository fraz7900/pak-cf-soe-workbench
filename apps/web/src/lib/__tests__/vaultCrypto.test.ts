import { describe, expect, it } from 'vitest';
import type { PrivateVaultOverlay } from '@cf-workbench/domain-rules';
import {
  decryptVaultOverlay,
  encryptVaultOverlay,
  VAULT_FORMAT,
  VAULT_ITERATIONS,
  VAULT_KDF,
  VAULT_VERSION,
} from '../vaultCrypto';

const SAMPLE_OVERLAY: PrivateVaultOverlay = {
  internal_circulars: [
    {
      circular_id: 'om-2026-01',
      om_reference: 'F.No. 3(4)-CF-I/2026',
      title: 'Revised Sovereign Guarantee Scrutiny Procedure',
      issue_date: '2026-03-15',
      issuing_wing: 'Corporate Finance Wing',
      applicable_desks: ['CF-I', 'CF-II'],
      applicable_soes: ['pesco', 'lesco'],
      sensitivity: 'Restricted',
      supersedes_ref: null,
      body_text: 'All new sovereign guarantee requests must include updated 6-month DSCR stress tests.',
      source_filename: 'om_cf1_2026.pdf',
      ocr_used: false,
      created_at: '2026-03-15T09:00:00Z',
    },
  ],
  financials_annual: [
    {
      soe_id: 'pesco',
      fiscal_year: 2026,
      period_type: 'FY',
      cost_of_sales_pkr_m: null,
      operating_profit_pkr_m: null,
      other_expenses_pkr_m: null,
      other_income_pkr_m: null,
      profit_before_tax_pkr_m: null,
      tax_expense_pkr_m: null,
      accrued_interest_pkr_m: null,
      source_page: null,
      revenue_pkr_m: 342000,
      operating_expenses_pkr_m: 398000,
      payroll_expense_pkr_m: 38500,
      ebitda_pkr_m: -34000,
      ebit_pkr_m: -56000,
      finance_cost_pkr_m: 26500,
      net_profit_pkr_m: -82500,
      total_assets_pkr_m: 425000,
      current_assets_pkr_m: 155000,
      cash_equiv_pkr_m: 9100,
      total_liabilities_pkr_m: 620000,
      current_liabilities_pkr_m: 358000,
      total_debt_pkr_m: 274000,
      total_equity_pkr_m: -195000,
      accumulated_profit_pkr_m: -268000,
      unfunded_pension_pkr_m: 31000,
      audit_opinion: 'Unaudited',
      data_status: 'internal_overlay',
      source_doc_id: 'pesco_fy26_internal.xlsx',
      source_note: 'Internal Finance Division upload',
    },
  ],
  custom_rules: [
    {
      rule_id: 'rule-cf1-001',
      title: 'Require DSCR Memo on Guarantee Rollovers',
      description: 'Attach cash-flow coverage memo for any rollover above PKR 10B.',
      severity: 'warning',
      applicable_desks: ['CF-I'],
      applicable_soes: [],
      action_types: ['Sovereign_Guarantee'],
      keywords: ['rollover', 'guarantee'],
      om_reference: 'F.No. 3(4)-CF-I/2026',
      sensitivity: 'Internal',
    },
  ],
};

describe('vaultCrypto', () => {
  it('round-trips circulars, financial overlays, and custom rules through AES-GCM encryption', async () => {
    const passphrase = 'Strong-FD-Passphrase!2026';
    const encrypted = await encryptVaultOverlay(SAMPLE_OVERLAY, passphrase);

    const envelope = JSON.parse(encrypted) as Record<string, unknown>;
    expect(envelope['format']).toBe(VAULT_FORMAT);
    expect(envelope['version']).toBe(VAULT_VERSION);
    expect(envelope['kdf']).toBe(VAULT_KDF);
    expect(envelope['iterations']).toBe(VAULT_ITERATIONS);
    expect(typeof envelope['salt_b64']).toBe('string');
    expect(typeof envelope['iv_b64']).toBe('string');
    expect(typeof envelope['ciphertext_b64']).toBe('string');
    expect(encrypted).not.toContain('pesco');

    const decrypted = await decryptVaultOverlay(encrypted, passphrase);
    expect(decrypted.internal_circulars).toEqual(SAMPLE_OVERLAY.internal_circulars);
    expect(decrypted.financials_annual).toEqual(SAMPLE_OVERLAY.financials_annual);
    expect(decrypted.custom_rules).toEqual(SAMPLE_OVERLAY.custom_rules);
  });

  it('rejects decryption with the wrong passphrase', async () => {
    const encrypted = await encryptVaultOverlay(SAMPLE_OVERLAY, 'CorrectPassphrase1!');
    await expect(decryptVaultOverlay(encrypted, 'WrongPassphrase2!')).rejects.toThrow(
      'Incorrect passphrase or corrupted vault file',
    );
  });

  it('rejects passphrases shorter than 8 characters', async () => {
    await expect(encryptVaultOverlay(SAMPLE_OVERLAY, 'short')).rejects.toThrow(
      'at least 8 characters',
    );
    await expect(decryptVaultOverlay('{}', 'short')).rejects.toThrow('at least 8 characters');
  });

  it('rejects malformed JSON envelopes', async () => {
    await expect(decryptVaultOverlay('not-json', 'ValidPass123!')).rejects.toThrow(
      'Incorrect passphrase or corrupted vault file',
    );
  });
});
