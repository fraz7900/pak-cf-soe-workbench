// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { saveInternalCircular } from '../lib/vaultDb';

/** The picker labelled just "Company", not "Company these accounts belong to". */
const COMPANY = /^Company(?! )/;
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
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const name = String(input).split('/').pop() ?? '';
      const body = readFileSync(resolve(PUBLIC_DATA_DIR, name), 'utf-8');
      return new Response(body, { status: 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const openVault = async (classification = 'Normal') => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /^Your documents/ }));
  if (classification) type(/Security classification/, classification);
};
const enter = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('uploading a document', () => {
  it('records what it is and which company it concerns', async () => {
    await openVault();
    type(/Kind of document/, 'law');
    type(/Concerns company/, 'pesco');
    type(/Reference/, 'ACT-1');
    type(/^Title/, 'Invented Act');
    type(/Date of document/, '2020-05-01');
    type(/Text of the document/, 'Invented text.');
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }));

    await waitFor(() => expect(saveInternalCircular).toHaveBeenCalledTimes(1));
    expect(vi.mocked(saveInternalCircular).mock.calls[0]?.[0]).toMatchObject({
      document_type: 'law',
      applicable_soes: ['pesco'],
      issue_date: '2020-05-01',
      issuing_wing: 'Issuer not stated',
    });
  });

  it('does not assume the document is dated today', async () => {
    await openVault();
    type(/Reference/, 'ACT-1');
    type(/^Title/, 'Invented Act');
    type(/Text of the document/, 'Invented text.');
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }));

    expect(await screen.findByText(/date of document.*required/i)).toBeInTheDocument();
    expect(saveInternalCircular).not.toHaveBeenCalled();
  });
});

describe('the case form', () => {
  const sheet = () => document.querySelector<HTMLElement>('.briefing-sheet')!;

  it('puts the case into the brief and keeps it with its own company', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /^Your documents/ });
    type(/Case facts/, 'Invented facts about PESCO.');
    type(/Question to decide/, 'Can it be done?');
    type(/Amount involved/, '12.5');

    await waitFor(() => expect(within(sheet()).getByText(/Invented facts about PESCO/)).toBeInTheDocument());
    expect(within(sheet()).getByText(/PKR 12.5 billion/)).toBeInTheDocument();

    type(COMPANY, 'nha');
    expect(screen.getByLabelText(/Case facts/)).toHaveValue('');
    expect(within(sheet()).queryByText(/Invented facts about PESCO/)).not.toBeInTheDocument();

    type(COMPANY, 'pesco');
    expect(screen.getByLabelText(/Case facts/)).toHaveValue('Invented facts about PESCO.');
    expect(screen.getByLabelText(/Amount involved/)).toHaveValue('12.5');

    // Inserting a citation must not wipe the case already typed.
    fireEvent.click(screen.getByRole('button', { name: /^Laws and OMs/ }));
    fireEvent.click((await screen.findAllByRole('button', { name: /Insert citation into draft/i }))[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove citation' }));
    expect(screen.getByLabelText(/Case facts/)).toHaveValue('Invented facts about PESCO.');
  });
});

describe('faults found in review', () => {
  const sheet = () => document.querySelector<HTMLElement>('.briefing-sheet')!;
  const save = async () => {
    type(/Reference/, 'ACT-1');
    type(/^Title/, 'Invented Act');
    type(/Date of document/, '2020-05-01');
    type(/Text of the document/, 'Invented text.');
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }));
    await screen.findByText(/Saved ACT-1/);
  };

  it('does not carry the company to the next upload', async () => {
    await openVault();
    type(/Kind of document/, 'case_paper');
    type(/Concerns company/, 'pesco');
    await save();

    expect(screen.getByText(/Saved ACT-1 \(PESCO only\)/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Concerns company/)).toHaveValue('');
    expect(screen.getByLabelText(/Kind of document/)).toHaveValue('om');
  });

  it('asks for no desk while no company is assigned to one', async () => {
    await openVault();
    expect(screen.queryByRole('checkbox', { name: 'CF-I' })).not.toBeInTheDocument();
  });

  it('refuses a document for no desk rather than filing it under all four', async () => {
    // Desk boxes appear only once a company is assigned to a desk.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const name = String(input).split('/').pop() ?? '';
        const body = readFileSync(resolve(PUBLIC_DATA_DIR, name), 'utf-8');
        const assigned = (soes: object[]) => JSON.stringify([{ ...soes[0], cf_desk: 'CF-I' }, ...soes.slice(1)]);
        return new Response(name === 'soes_master.json' ? assigned(JSON.parse(body)) : body, { status: 200 });
      }),
    );
    await openVault();
    for (const desk of ['CF-I', 'CF-II', 'CF-III', 'CF-IV']) {
      fireEvent.click(screen.getByRole('checkbox', { name: desk }));
    }
    type(/Reference/, 'ACT-1');
    type(/^Title/, 'Invented Act');
    type(/Date of document/, '2020-05-01');
    type(/Text of the document/, 'Invented text.');
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }));

    expect(await screen.findByText(/Tick at least one desk/)).toBeInTheDocument();
    expect(saveInternalCircular).not.toHaveBeenCalled();
  });

  it('says an unreadable amount is not tested', async () => {
    render(<App />);
    await screen.findByRole('button', { name: /^Your documents/ });
    type(/Amount involved/, '12,5');

    expect(screen.getByRole('alert')).toHaveTextContent(/not understood/);
    await waitFor(() => expect(within(sheet()).getByText(/“12,5” was not understood/)).toBeInTheDocument());
  });

  it('keeps an amount applied from the guarantee ledger with its company', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Guarantee limits/ }));
    fireEvent.change(await screen.findByLabelText(/Amount \(PKR B\)/), { target: { value: '50' } });
    const apply = screen.getByRole('button', { name: 'Apply proposal to ECC brief' });
    expect(apply).toBeDisabled();
    fireEvent.change(screen.getByLabelText(COMPANY, { selector: '#main-workspace select' }), {
      target: { value: 'pesco' },
    });
    fireEvent.click(apply);
    const applied = '50';
    expect(screen.getByLabelText(/Amount involved/)).toHaveValue(applied);
    // The ledger has a company picker of its own.
    fireEvent.click(screen.getByRole('button', { name: /^Laws and OMs/ }));
    const company = (screen.getByLabelText(COMPANY) as HTMLSelectElement).value;

    type(COMPANY, company === 'nha' ? 'pesco' : 'nha');
    type(COMPANY, company);

    expect(screen.getByLabelText(/Amount involved/)).toHaveValue(applied);
  });
});

describe('reading a memorandum', () => {
  const head =
    'Government of Pakistan Finance Division (Budget Wing) No. F. 3(1) ZZ/2026-27 Islamabad, the 1 st July, 2026 OFFICE MEMORANDUM Subject: STRATEGY FOR ZEBRA FUNDS The undersigned is directed to state.';
  const read = () => fireEvent.click(screen.getByRole('button', { name: 'Read details from the text' }));

  it('fills the form from the head and asks for a check', async () => {
    await openVault();
    type(/Text of the document/, head);
    read();

    expect(screen.getByLabelText(/Reference/)).toHaveValue('No. F. 3(1) ZZ/2026-27');
    expect(screen.getByLabelText(/^Title/)).toHaveValue('STRATEGY FOR ZEBRA FUNDS');
    expect(screen.getByLabelText(/Date of document/)).toHaveValue('2026-07-01');
    expect(screen.getByLabelText(/Issued by/)).toHaveValue('Finance Division (Budget Wing)');
    expect(screen.getByRole('status')).toHaveTextContent(/Check each before saving/);
  });

  it('does not overwrite what the officer typed', async () => {
    await openVault();
    type(/Reference/, 'MY-REF');
    type(/Text of the document/, head);
    read();

    expect(screen.getByLabelText(/Reference/)).toHaveValue('MY-REF');
    expect(screen.getByRole('status')).not.toHaveTextContent(/reference/);
  });

  it('drops what it filled from one file when another is chosen', async () => {
    await openVault();
    const pick = (name: string, text: string) =>
      fireEvent.change(document.querySelector('input[type=file]')!, {
        target: { files: [Object.assign(new File([text], name), { text: async () => text })] },
      });
    pick('first.txt', head);
    await waitFor(() => expect(screen.getByLabelText(/Date of document/)).toHaveValue('2026-07-01'));
    pick('second.txt', 'A note with no head at all.');

    await waitFor(() => expect(screen.getByLabelText(/Text of the document/)).toHaveValue('A note with no head at all.'));
    expect(screen.getByLabelText(/Reference/)).toHaveValue('');
    expect(screen.getByLabelText(/Date of document/)).toHaveValue('');
    expect(screen.getByLabelText(/^Title/)).toHaveValue('second');
  });
});

describe('details read from an earlier text', () => {
  const head = (date: string) =>
    `Finance Division No. F. 3(1) ZZ/2026-27 Islamabad, the ${date} OFFICE MEMORANDUM Subject: ZEBRA FUNDS The undersigned is directed.`;

  it('do not stay when the text is replaced', async () => {
    await openVault();
    type(/Text of the document/, head('1st July, 2026'));
    fireEvent.click(screen.getByRole('button', { name: 'Read details from the text' }));
    type(/Text of the document/, 'A different note with no head.');

    expect(screen.getByLabelText(/Reference/)).toHaveValue('');
    expect(screen.getByLabelText(/Date of document/)).toHaveValue('');
  });
});

describe('what the vault says about encryption', () => {
  it('does not claim that saved documents are encrypted', async () => {
    await openVault();

    expect(screen.getByText(/Saved in this browser without encryption/)).toBeInTheDocument();
  });
});

describe('the handling warning', () => {
  const textBox = () => screen.getByLabelText(/Text of the document/);
  const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;

  it('takes nothing until a classification is chosen', async () => {
    await openVault('');

    expect(textBox()).toBeDisabled();
    expect(fileInput()).toBeDisabled();
  });

  it.each(['Confidential', 'Secret', 'Top Secret'])('refuses %s material', async (classification) => {
    await openVault(classification);
    fireEvent.click(screen.getByRole('button', { name: 'Add document' }));

    expect(textBox()).toBeDisabled();
    expect(screen.getByText(`${classification} material cannot be added to this tool.`)).toBeInTheDocument();
    expect(saveInternalCircular).not.toHaveBeenCalled();
  });

  it('drops text already entered when the document turns out to be classified', async () => {
    await openVault();
    type(/Text of the document/, 'Invented text.');
    type(/Security classification/, 'Secret');

    expect(textBox()).toHaveValue('');
  });

  it('points out a marking in a text called Normal', async () => {
    await openVault();
    type(/Text of the document/, 'CONFIDENTIAL\nInvented text.');

    expect(screen.getByText(/carries the word CONFIDENTIAL/)).toBeInTheDocument();
  });
});

describe('a classification changed while a file is being read', () => {
  const slow = (name: string, text: string) => {
    let finish = () => {};
    const file = new File([text], name, { type: 'text/plain' });
    const ready = new Promise<string>((resolve) => {
      finish = () => resolve(text);
    });
    Object.defineProperty(file, 'text', { value: () => ready });
    return { file, finish: async () => { finish(); await ready; } };
  };

  it('leaves no statement behind', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Check accounts/ }));
    type(/Security classification/, 'Normal');
    const { file, finish } = slow('invented.csv', 'soe_id,fiscal_year\npesco,2025');
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    type(/Security classification/, 'Secret');
    await finish();

    expect(screen.queryByText(/Parsed Figures/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert', { name: /statement/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Parsed invented.csv|Failed to parse/)).not.toBeInTheDocument();
  });

  it('keeps neither text nor the file’s name in the document form', async () => {
    await openVault();
    const file = new File(['Invented text.'], 'invented-merger-of-zebra.txt', { type: 'text/plain' });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByLabelText(/^Title/)).toHaveValue('invented merger of zebra'));
    type(/Security classification/, 'Secret');

    expect(screen.getByLabelText(/^Title/)).toHaveValue('');
    expect(screen.getByLabelText(/Text of the document/)).toHaveValue('');
    expect(screen.queryByText(/invented-merger-of-zebra/)).not.toBeInTheDocument();
  });
});

describe('the e-Office exports', () => {
  it('carry the age of an offline copy', async () => {
    const meta = document.createElement('meta');
    meta.name = 'offline-built';
    meta.content = '2000-01-02';
    document.head.appendChild(meta);
    try {
      render(<App />);
      const preview = await screen.findByLabelText<HTMLTextAreaElement>('e-Office note preview');

      expect(preview.value).toContain('offline copy made on 2000-01-02');
    } finally {
      meta.remove();
    }
  });

  const preview = () => screen.getByLabelText<HTMLTextAreaElement>('e-Office note preview').value;

  it('builds the note from what was typed, numbered from the officer’s paragraph', async () => {
    render(<App />);
    enter(await screen.findByLabelText(/Case facts/), 'Invented facts about PESCO.');
    type(/First paragraph number/, '12');

    expect(preview()).toContain('Invented facts about PESCO.');
    expect(preview()).toMatch(/^12\. This note concerns/m);
    expect(preview()).toContain('Not checked:');
  });

  it('prints the draft alone, with no official heading', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Plain draft (print or PDF)' }));

    await waitFor(() => expect(print).toHaveBeenCalled());
    const copy = document.querySelector('.print-plain')!;
    expect(copy.textContent).toContain('DRAFT — NOT ISSUED');
    expect(copy.textContent).not.toContain('GOVERNMENT OF PAKISTAN');
    expect(document.body).toHaveClass('printing-plain');

    fireEvent(window, new Event('afterprint'));
    await waitFor(() => expect(document.querySelector('.print-plain')).toBeNull());
    expect(document.body).not.toHaveClass('printing-plain');
  });

  it('says so when copying is not allowed', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copy e-Office note' }));

    expect(await screen.findByText(/Copy failed/)).toBeInTheDocument();
  });
});
