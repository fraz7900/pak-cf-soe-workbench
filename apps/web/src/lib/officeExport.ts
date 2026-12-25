/** Puts note blocks on the clipboard or into a plain Word file. No heading, macros or outside links. */
import { BorderStyle, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import {
  noteText,
  numberNote,
  type BriefTable,
  type NoteBlock,
  type NumberedBlock,
  type NumberingOptions,
} from '@cf-workbench/domain-rules';

const FONT = 'Times New Roman';
const SIZE = 24;

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function tableHtml(table: BriefTable): string {
  const row = (cells: readonly string[], tag: 'th' | 'td') =>
    `<tr>${cells.map((c) => `<${tag}>${escapeHtml(c)}</${tag}>`).join('')}</tr>`;
  return `<table border="1" cellpadding="3" style="border-collapse:collapse">${row(table.headers, 'th')}${table.rows
    .map((r) => row(r, 'td'))
    .join('')}</table>`;
}

function blockHtml({ block, label }: NumberedBlock): string {
  if (block.kind === 'table') return tableHtml(block.table);
  const text = `${label && label !== '-' ? `${label} ` : ''}${escapeHtml(block.text)}`;
  const body = block.kind === 'heading' || block.bold ? `<b>${text}</b>` : text;
  return block.kind === 'item' ? `<p style="margin-left:2em">${body}</p>` : `<p>${body}</p>`;
}

export function noteHtml(blocks: readonly NoteBlock[], options: NumberingOptions): string {
  return numberNote(blocks, options).map(blockHtml).join('');
}

/** Copies formatted and plain text together. The fallback works on pages served without HTTPS. */
export async function copyNote(blocks: readonly NoteBlock[], options: NumberingOptions): Promise<void> {
  const html = noteHtml(blocks, options);
  const text = noteText(blocks, options);
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return;
    } catch (err) {
      console.warn('Clipboard write was refused; trying the copy command', err);
    }
  }
  copyByCommand(html, text);
}

function copyByCommand(html: string, text: string): void {
  let filled = false;
  const fill = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/html', html);
    event.clipboardData?.setData('text/plain', text);
    event.preventDefault();
    filled = true;
  };
  document.addEventListener('copy', fill);
  try {
    if (!document.execCommand('copy') || !filled) throw new Error('The browser did not allow copying.');
  } finally {
    document.removeEventListener('copy', fill);
  }
}

const run = (text: string, bold = false) => new TextRun({ text, bold, font: FONT, size: SIZE });

function tableDocx(table: BriefTable): Table {
  const edge = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
  const row = (cells: readonly string[], bold: boolean) =>
    new TableRow({
      children: cells.map(
        (cell) =>
          new TableCell({
            borders: { top: edge, bottom: edge, left: edge, right: edge },
            children: [new Paragraph({ children: [run(cell, bold)] })],
          }),
      ),
    });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [row(table.headers, true), ...table.rows.map((r) => row(r, false))],
  });
}

function blockDocx({ block, label }: NumberedBlock): Paragraph | Table {
  if (block.kind === 'table') return tableDocx(block.table);
  const text = `${label && label !== '-' ? `${label} ` : ''}${block.text}`;
  return new Paragraph({
    spacing: { after: 120, ...(block.kind === 'heading' ? { before: 200 } : {}) },
    ...(block.kind === 'item' ? { indent: { left: 720 } } : {}),
    children: [run(text, block.kind === 'heading' || Boolean(block.bold))],
  });
}

export function noteDocx(blocks: readonly NoteBlock[], options: NumberingOptions, title: string): Promise<Blob> {
  const children = numberNote(blocks, options).map(blockDocx);
  return Packer.toBlob(new Document({ title, sections: [{ properties: {}, children }] }));
}

export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** Today's date where the officer is, not in UTC. */
export function localDate(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const fileSlug = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
