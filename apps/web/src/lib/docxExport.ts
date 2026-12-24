import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { AnalystResult, AnalystVerdict, BriefTable } from '@cf-workbench/domain-rules';

const COLOR_HEADER_GREEN = '0B3D2E';
const COLOR_TABLE_HEADER_BG = 'E8EFEA';
const COLOR_BORDER = 'C5CFC8';
const COLOR_TEXT = '1F2933';
const COLOR_MUTED = '52606D';
const FONT_FAMILY = 'Calibri';

interface VerdictPalette {
  readonly label: string;
  readonly fill: string;
  readonly border: string;
  readonly text: string;
}

const VERDICT_STYLES: Record<AnalystVerdict, VerdictPalette> = {
  SUPPORTED: {
    label: 'SUPPORTED',
    fill: 'E8F5E9',
    border: '1B5E20',
    text: '14532D',
  },
  CONDITIONALLY_SUPPORTED: {
    label: 'CONDITIONALLY SUPPORTED',
    fill: 'FFF8E1',
    border: 'B45309',
    text: '78350F',
  },
  NOT_SUPPORTED: {
    label: 'NOT SUPPORTED',
    fill: 'FDECEA',
    border: '991B1B',
    text: '7F1D1D',
  },
  NOT_DETERMINED: {
    label: 'NOT DETERMINED — CHECKS OUTSTANDING',
    fill: 'F1F5F9',
    border: '64748B',
    text: '334155',
  },
  ESCALATE_SPECIAL_MAJORITY: {
    label: 'ESCALATE — THREE-FOURTHS BOARD MAJORITY REQUIRED',
    fill: 'FDECEA',
    border: '991B1B',
    text: '7F1D1D',
  },
};

function thinBorders(color: string = COLOR_BORDER) {
  return {
    top: { style: BorderStyle.SINGLE, size: 4, color },
    bottom: { style: BorderStyle.SINGLE, size: 4, color },
    left: { style: BorderStyle.SINGLE, size: 4, color },
    right: { style: BorderStyle.SINGLE, size: 4, color },
  };
}

function parseBoldRuns(text: string, baseSize: number, baseColor: string = COLOR_TEXT): TextRun[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part) => {
    const isBold = part.startsWith('**') && part.endsWith('**') && part.length > 4;
    return new TextRun({
      text: isBold ? part.slice(2, -2) : part,
      bold: isBold,
      size: baseSize,
      color: baseColor,
      font: FONT_FAMILY,
    });
  });
}

function renderMarkdownBlock(markdownText: string): Paragraph[] {
  const lines = markdownText.split(/\r?\n/);
  const paragraphs: Paragraph[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('- ')) {
      paragraphs.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: parseBoldRuns(line.slice(2), 20),
        }),
      );
    } else if (/^\d+\.\s+/.test(line)) {
      paragraphs.push(
        new Paragraph({
          indent: { left: 360 },
          spacing: { after: 60 },
          children: parseBoldRuns(line, 20),
        }),
      );
    } else {
      paragraphs.push(
        new Paragraph({
          spacing: { after: 80 },
          children: parseBoldRuns(line, 20),
        }),
      );
    }
  }

  return paragraphs;
}

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 220, after: 100 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR_HEADER_GREEN },
    },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 24,
        color: COLOR_HEADER_GREEN,
        font: FONT_FAMILY,
      }),
    ],
  });
}

function buildMetadataTable(result: AnalystResult): Table {
  const { brief } = result;
  const rows: readonly [string, string][] = [
    ['File Reference', brief.fileRef],
    ['Date', brief.date],
    ['Desk / Wing', `${brief.desk} — Corporate Finance Wing`],
    ['Subject', brief.subject],
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: thinBorders(),
    rows: rows.map(
      ([label, value]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 24, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: COLOR_TABLE_HEADER_BG },
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: label,
                      bold: true,
                      size: 19,
                      color: COLOR_HEADER_GREEN,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 76, type: WidthType.PERCENTAGE },
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: value,
                      size: 19,
                      color: COLOR_TEXT,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
    ),
  });
}

function buildVerdictCallout(verdict: AnalystVerdict): Table {
  const palette = VERDICT_STYLES[verdict];
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 6, color: palette.border },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: palette.border },
      left: { style: BorderStyle.SINGLE, size: 24, color: palette.border },
      right: { style: BorderStyle.SINGLE, size: 6, color: palette.border },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: palette.fill },
            margins: { top: 100, bottom: 100, left: 160, right: 140 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'DETERMINATION:  ',
                    bold: true,
                    size: 19,
                    color: COLOR_MUTED,
                    font: FONT_FAMILY,
                  }),
                  new TextRun({
                    text: palette.label,
                    bold: true,
                    size: 22,
                    color: palette.text,
                    font: FONT_FAMILY,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildDataTable(tbl: BriefTable): Table {
  const colCount = Math.max(tbl.headers.length, 1);
  const colWidthPct = Math.floor(100 / colCount);

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: thinBorders(),
    rows: [
      new TableRow({
        tableHeader: true,
        children: tbl.headers.map(
          (header) =>
            new TableCell({
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: COLOR_TABLE_HEADER_BG },
              margins: { top: 60, bottom: 60, left: 90, right: 90 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: header,
                      bold: true,
                      size: 18,
                      color: COLOR_HEADER_GREEN,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
              ],
            }),
        ),
      }),
      ...tbl.rows.map(
        (row) =>
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  width: { size: colWidthPct, type: WidthType.PERCENTAGE },
                  margins: { top: 50, bottom: 50, left: 90, right: 90 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cell,
                          size: 18,
                          color: COLOR_TEXT,
                          font: FONT_FAMILY,
                        }),
                      ],
                    }),
                  ],
                }),
            ),
          }),
      ),
    ],
  });
}

function buildAuditTrailTable(result: AnalystResult): Table {
  const headers = ['Step', 'Deterministic Tool', 'Inputs', 'Outputs', 'Provenance'];
  const widths = [8, 28, 24, 26, 14];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: thinBorders(),
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h, idx) =>
            new TableCell({
              width: { size: widths[idx] ?? 20, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: COLOR_TABLE_HEADER_BG },
              margins: { top: 50, bottom: 50, left: 80, right: 80 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: h,
                      bold: true,
                      size: 17,
                      color: COLOR_HEADER_GREEN,
                      font: FONT_FAMILY,
                    }),
                  ],
                }),
              ],
            }),
        ),
      }),
      ...result.auditTrail.map(
        (step) =>
          new TableRow({
            children: [
              String(step.step),
              step.tool,
              step.inputsSummary,
              step.outputsSummary,
              step.provenance.join(', '),
            ].map(
              (val, idx) =>
                new TableCell({
                  width: { size: widths[idx] ?? 20, type: WidthType.PERCENTAGE },
                  margins: { top: 45, bottom: 45, left: 80, right: 80 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: val,
                          size: 16,
                          color: COLOR_TEXT,
                          font: FONT_FAMILY,
                        }),
                      ],
                    }),
                  ],
                }),
            ),
          }),
      ),
    ],
  });
}

/**
 * Generates an official Government of Pakistan — Finance Division (Corporate Finance Wing)
 * Word document (`.docx`) Blob from an `AnalystResult`.
 */
export async function buildBriefDocxBlob(result: AnalystResult): Promise<Blob> {
  const { brief } = result;
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 30 },
      children: [
        new TextRun({
          text: 'GOVERNMENT OF PAKISTAN',
          bold: true,
          size: 28,
          color: COLOR_HEADER_GREEN,
          font: FONT_FAMILY,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 12, color: COLOR_HEADER_GREEN },
      },
      children: [
        new TextRun({
          text: 'FINANCE DIVISION  •  CORPORATE FINANCE WING',
          bold: true,
          size: 21,
          color: COLOR_MUTED,
          font: FONT_FAMILY,
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 120, after: 120 },
      children: [
        new TextRun({
          text: brief.title,
          bold: true,
          size: 26,
          color: COLOR_TEXT,
          font: FONT_FAMILY,
        }),
      ],
    }),
    buildMetadataTable(result),
    new Paragraph({ spacing: { before: 120, after: 40 }, children: [] }),
    buildVerdictCallout(result.verdict),
    sectionHeading('Executive Summary'),
    ...renderMarkdownBlock(brief.executiveSummary),
  ];

  for (const section of brief.sections) {
    children.push(sectionHeading(section.heading));
    children.push(...renderMarkdownBlock(section.body));
  }

  for (const tbl of brief.tables) {
    children.push(
      new Paragraph({
        spacing: { before: 180, after: 70 },
        children: [
          new TextRun({
            text: tbl.title,
            bold: true,
            size: 21,
            color: COLOR_HEADER_GREEN,
            font: FONT_FAMILY,
          }),
        ],
      }),
    );
    children.push(buildDataTable(tbl));
  }

  if (brief.citations.length > 0) {
    children.push(sectionHeading('Citations: Statute, Uploaded Documents and Source Documents'));
    for (const cite of brief.citations) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 50 },
          children: [
            new TextRun({
              text: cite,
              size: 18,
              color: COLOR_TEXT,
              font: FONT_FAMILY,
            }),
          ],
        }),
      );
    }
  }

  children.push(sectionHeading('Appendix: Analyst Audit Trail'));
  children.push(
    new Paragraph({
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: 'Generated locally with zero external API calls. Figures come from the cited source documents or from data entered by the user. Items marked "Not reported" or "Not checked" were not assessed and must not be read as compliant.',
          italics: true,
          size: 18,
          color: COLOR_MUTED,
          font: FONT_FAMILY,
        }),
      ],
    }),
  );
  children.push(buildAuditTrailTable(result));

  const doc = new Document({
    creator: 'Pakistan Corporate Finance SOE Workbench',
    title: brief.title,
    subject: brief.subject,
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * Generates and triggers a browser download of the official `.docx` brief.
 */
export async function downloadBriefDocx(result: AnalystResult): Promise<void> {
  const blob = await buildBriefDocxBlob(result);
  const safeSlug = result.brief.fileRef
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeSlug || 'finance-division-brief'}.docx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
