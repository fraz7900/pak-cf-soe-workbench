// @vitest-environment jsdom
/** The file readers load on demand. A file refused while they load must never be read. */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MergedWorkbenchDataset } from '@cf-workbench/domain-rules';
import { DocumentForm } from '../modules/private-vault/DocumentForm';
import { PrivateVaultModule } from '../modules/private-vault/PrivateVaultModule';

/** Holds the reader module back until released, like a slow first load. */
function slowReader() {
  let release = () => {};
  const gate = new Promise<void>((done) => {
    release = done;
  });
  const extractDocumentText = vi.fn(async () => ({ text: 'x', pageCount: 1, isLikelyScanned: false, warning: null }));
  const parseSpreadsheetOverlay = vi.fn(() => ({ validRows: [], errors: [] }));
  vi.resetModules();
  vi.doMock('../lib/docParsers', async () => {
    await gate;
    return { extractDocumentText, parseSpreadsheetOverlay };
  });
  return {
    extractDocumentText,
    parseSpreadsheetOverlay,
    arrive: async () => {
      release();
      await new Promise((done) => setTimeout(done, 50));
    },
  };
}

afterEach(() => {
  cleanup();
  vi.doUnmock('../lib/docParsers');
});

const classify = (value: string) =>
  fireEvent.change(screen.getByLabelText(/Security classification/), { target: { value } });
const choose = (input: Element, file: File) => fireEvent.change(input, { target: { files: [file] } });
const fileInput = (container: HTMLElement, accept: string) =>
  container.querySelector(`input[type="file"][accept*="${accept}"]`)!;

describe('adding a document while the reader is still loading', () => {
  const start = () => {
    const reader = slowReader();
    const view = render(<DocumentForm companies={[]} onFeedback={() => {}} onSave={async () => {}} />);
    classify('Normal');
    choose(fileInput(view.container, '.pdf'), new File(['secret'], 'paper.pdf'));
    return reader;
  };

  it('reads the file when the classification stays Normal', async () => {
    const reader = start();
    await reader.arrive();
    expect(reader.extractDocumentText).toHaveBeenCalledTimes(1);
  });

  it.each(['Secret', ''])('does not read it once the classification becomes "%s"', async (next) => {
    const reader = start();
    classify(next);
    await reader.arrive();
    expect(reader.extractDocumentText).not.toHaveBeenCalled();
  });
});

describe('adding a spreadsheet overlay while the reader is still loading', () => {
  it('does not read a file the officer has since refused', async () => {
    const reader = slowReader();
    const view = render(
      <PrivateVaultModule
        dataset={
          { soes_master: [], internal_circulars: [], custom_rules: [], statutory_corpus: [] } as unknown as MergedWorkbenchDataset
        }
        overlay={{ internal_circulars: [], custom_rules: [] } as never}
        overlayCounts={{} as never}
        onVaultChanged={async () => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /overlay/i }));
    classify('Normal');
    const file = new File(['a,b'], 'rows.csv');
    const read = vi.fn(async () => new ArrayBuffer(0));
    Object.defineProperty(file, 'arrayBuffer', { value: read });

    choose(fileInput(view.container, '.csv'), file);
    classify('Secret');
    await reader.arrive();

    expect(read).not.toHaveBeenCalled();
    expect(reader.parseSpreadsheetOverlay).not.toHaveBeenCalled();
  });
});
