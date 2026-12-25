/** A plain Word file from note blocks. Loaded on demand by officeExport.ts. */
import { BorderStyle, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import {
  numberNote,
  type BriefTable,
  type NoteBlock,
  type NumberedBlock,
  type NumberingOptions,
} from '@cf-workbench/domain-rules';

const FONT = 'Times New Roman';
const SIZE = 24;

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

export function buildNoteDocx(blocks: readonly NoteBlock[], options: NumberingOptions, title: string): Promise<Blob> {
  const children = numberNote(blocks, options).map(blockDocx);
  return Packer.toBlob(new Document({ title, sections: [{ properties: {}, children }] }));
}
