/**
 * Plain text for e-Office: a note in the order of the Secretariat Instructions 2021
 * (Appendix E, para 41), a draft attachment, and a blank Cabinet summary outline.
 * Nothing is added that the brief or the officer did not supply.
 */
import type { AnalystResult, AnalystVerdict, BriefSection, BriefTable } from './analyst.js';
import { CASE_CAVEAT, CASE_HEADING, PASSAGES_HEADING, amountLine, caseSection, type CaseDetails } from './briefContent.js';
import type { ComplianceGateStatus } from './gates.js';

export type NoteBlock =
  | {
      readonly kind: 'heading' | 'para' | 'item' | 'plain';
      readonly text: string;
      readonly bold?: boolean;
    }
  | { readonly kind: 'table'; readonly table: BriefTable };

export interface OfficerInput {
  readonly notes: string;
  readonly citations: readonly string[];
  /** Typed for the company of this brief; absent for a portfolio note. */
  readonly caseDetails?: CaseDetails;
}

export interface NumberingOptions {
  readonly firstPara: number;
  /** False leaves numbering to e-Office. */
  readonly numbered: boolean;
}

const STATUS_WORDS: Readonly<Record<ComplianceGateStatus, string>> = {
  PASS: 'Satisfied',
  WARNING: 'Needs attention',
  FAIL: 'Not satisfied',
  ESCALATE_SPECIAL_MAJORITY: 'Special majority required',
  NOT_CHECKED: 'Not checked',
  NOT_APPLICABLE: 'Not applied',
};

const VERDICT_WORDS: Readonly<Record<AnalystVerdict, string>> = {
  SUPPORTED: 'the checks run raise no objection',
  CONDITIONALLY_SUPPORTED: 'supported only if the actions below are taken',
  NOT_SUPPORTED: 'not supported',
  NOT_DETERMINED: 'no view can be formed, because information needed for one is missing or not established',
  ESCALATE_SPECIAL_MAJORITY: 'the matter needs a three-fourths majority of the board',
};

const heading = (text: string): NoteBlock => ({ kind: 'heading', text });
const para = (text: string): NoteBlock => ({ kind: 'para', text });
const item = (text: string): NoteBlock => ({ kind: 'item', text });
const plain = (text: string, bold = false): NoteBlock => ({ kind: 'plain', text, ...(bold ? { bold } : {}) });

const unmarked = (text: string) => text.replace(/\*\*/g, '').trim();
const typedLines = (text: string | undefined) => (text ?? '').split('\n').map((line) => line.trim()).filter(Boolean);

/** A brief section is lines of light markdown: "- " marks a list entry. */
function lines(body: string): readonly NoteBlock[] {
  return body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.startsWith('- ') ? item(unmarked(line.slice(2))) : plain(unmarked(line), line.startsWith('**'))));
}

function group(title: string, blocks: readonly NoteBlock[]): readonly NoteBlock[] {
  return blocks.length > 0 ? [para(title), ...blocks] : [];
}

const sectionWhere = (result: AnalystResult, test: (s: BriefSection) => boolean) =>
  result.brief.sections.filter(test).flatMap((s) => lines(s.body));

function factsOfCase(result: AnalystResult, details: CaseDetails | undefined): readonly NoteBlock[] {
  const amount = details ? unmarked(amountLine(details)).replace(/^- /, '') : '';
  const facts = typedLines(details?.facts);
  return [
    heading('Facts of the case'),
    para(`This note concerns: ${result.brief.subject}.`),
    ...(details?.reference?.trim() ? [para(`Reference: ${details.reference.trim()}`)] : []),
    ...(facts.length > 0 ? facts.map(para) : [para('[Facts of the case: to be entered by the officer]')]),
    ...(amount ? [para(amount)] : []),
    ...(details && caseSection(details) ? [plain(CASE_CAVEAT)] : []),
    plain('Correspondence under consideration: Pp. ____/C. Earlier notes: para ____/N.'),
  ];
}

function figures(result: AnalystResult, citations: readonly string[]): readonly NoteBlock[] {
  const sources = result.brief.citations.filter((c) => c.startsWith('[source document]'));
  return [
    heading('Other facts and figures'),
    ...group('Limits of the data:', sectionWhere(result, (s) => s.heading.startsWith('0.'))),
    ...group('Financial indicators and risk flags:', sectionWhere(result, (s) => s.heading.startsWith('2.'))),
    ...result.brief.tables.flatMap((table) => [para(`${table.title}:`), { kind: 'table', table } as const]),
    ...group('From documents added by the officer:', sectionWhere(result, (s) => s.heading === PASSAGES_HEADING)),
    ...group('References added by the officer:', citations.map(item)),
    ...group('Sources of figures:', sources.map((c) => item(c.replace('[source document] ', '')))),
  ];
}

/** A determination resting on a rule whose application is open must say so. */
function provisional(result: AnalystResult): string {
  const deciding: Partial<Record<AnalystVerdict, ComplianceGateStatus>> = {
    ESCALATE_SPECIAL_MAJORITY: 'ESCALATE_SPECIAL_MAJORITY',
    NOT_SUPPORTED: 'FAIL',
  };
  const gates = result.compliance.gates.filter((g) => g.status === deciding[result.verdict]);
  // One rule that applies beyond doubt settles it, whatever else is open.
  const open = gates.length > 0 && gates.every((g) => g.missingInputs.length > 0);
  return open ? ' (provisional: a fact it rests on is not established; see Rules and regulations)' : '';
}

export function officeNote(result: AnalystResult, officer: OfficerInput): readonly NoteBlock[] {
  const details = officer.caseDetails;
  const { gates, requiredActions } = result.compliance;
  const special = gates.filter((g) => g.status === 'ESCALATE_SPECIAL_MAJORITY');
  const question = typedLines(details?.question);
  return [
    ...factsOfCase(result, details),
    heading('Procedure'),
    ...(special.length > 0
      ? special.map((g) => para(`${g.statute}, ${g.sectionRef}: ${g.finding}`))
      : [para('[Procedure to be followed: to be entered by the officer]')]),
    heading('Rules and regulations'),
    ...(gates.length > 0
      ? gates.map((g) => para(`${STATUS_WORDS[g.status]}: ${g.statute}, ${g.sectionRef}: ${g.finding}`))
      : [para('[Rules bearing on the case: to be entered by the officer]')]),
    ...figures(result, officer.citations),
    heading('Points for decision'),
    ...(question.length > 0 ? question.map(para) : [para('[Point for decision: to be entered by the officer]')]),
    heading('Suggested course of action'),
    ...typedLines(officer.notes).map(para),
    para(
      `On the checks run by the CF-SOE Workbench, the indication is: ${VERDICT_WORDS[result.verdict]}${provisional(result)}.`,
    ),
    ...group('Actions the checks call for:', requiredActions.map(item)),
  ];
}

/** The brief without an official heading, for attaching as a working draft. */
export function attachmentNote(result: AnalystResult, officer: OfficerInput, date: string): readonly NoteBlock[] {
  const { brief } = result;
  const sections = brief.sections.flatMap((s) => [
    heading(s.heading.replace(/^\d+\.\s*/, '')),
    ...lines(s.heading === CASE_HEADING ? s.body.replace(/\n{2,}/g, '\n') : s.body),
  ]);
  const notes = typedLines(officer.notes);
  return [
    plain('DRAFT — NOT ISSUED', true),
    plain(brief.subject, true),
    plain(`Prepared on ${date}.`),
    heading('Summary'),
    plain(unmarked(brief.executiveSummary)),
    ...sections,
    ...brief.tables.flatMap((table) => [plain(table.title, true), { kind: 'table', table } as const]),
    ...(notes.length > 0 ? [heading('Officer’s notes'), ...notes.map((n) => plain(n))] : []),
    heading('Citations'),
    ...[...brief.citations, ...officer.citations.map((c) => `[added by officer] ${c}`)].map(item),
  ];
}

/** Outline of a Cabinet summary: Annex II of the Cabinet Division instructions, with blanks. */
export function summaryOutline(): readonly NoteBlock[] {
  return [
    plain('SECRET', true),
    plain('Copy No. ____'),
    plain('No. ____ (file number)'),
    plain('GOVERNMENT OF PAKISTAN', true),
    plain('[NAME OF MINISTRY/DIVISION]', true),
    plain('SUMMARY FOR THE CABINET / CABINET COMMITTEE', true),
    plain('Subject: ____ (it should match the proposal)'),
    para('[Background of the case]'),
    para('[Relevant facts of the case and the point for decision. Where a law or rules are to be amended, append a comparative statement of the existing and proposed provisions.]'),
    para('Consultation with ____ has been made in terms of rules 8 and 18(4) of the Rules of Business, 1973. [State any divergent view clearly and annex the comments. For agreements, MoUs or legislation, annex proof of vetting by the Law and Justice Division.]'),
    { kind: 'para', text: 'Proposal. [State the proposal and the rule of the Rules of Business, 1973 under which the summary is presented.]', bold: true },
    para('Approval of the Cabinet is solicited to the proposal contained in para 4 above.'),
    para('Minister for ____ has seen and authorized submission of this Summary to the Cabinet.'),
    plain('Islamabad, the ____ ____, ______'),
    plain('Name and designation: ____ (Secretary / Additional Secretary In-charge)'),
  ];
}

/** Shown on screen beside the outline, never inside the document. */
export const SUMMARY_REMINDERS: readonly string[] = [
  'Not more than two printed pages (Rules of Business, rule 18(3)). Annexes are numbered Annex-I, Annex-II.',
  'It must reach the Cabinet Division two clear days before the meeting (rule 18(6), as amended on 24 April 2026).',
  'These rules apply to Cabinet Committees too (rule 23(4)). No separate ECC or CCoSOE format was found.',
  'A completed summary is Secret: fill in the outline outside this tool.',
];

export interface NumberedBlock {
  readonly block: NoteBlock;
  /** "3." for a paragraph, "(ii)" for an entry under it, empty otherwise. */
  readonly label: string;
}

const ROMAN: readonly (readonly [number, string])[] = [
  [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
];

function roman(value: number): string {
  const step = ROMAN.find(([size]) => size <= value);
  return step ? step[1] + roman(value - step[0]) : '';
}

export function numberNote(blocks: readonly NoteBlock[], options: NumberingOptions): readonly NumberedBlock[] {
  return blocks.reduce<{ readonly out: readonly NumberedBlock[]; readonly paraNo: number; readonly itemNo: number }>(
    (state, block) => {
      const paraNo = block.kind === 'para' ? state.paraNo + 1 : state.paraNo;
      const itemNo = block.kind === 'item' ? state.itemNo + 1 : block.kind === 'para' ? 0 : state.itemNo;
      const number = block.kind === 'para' ? `${paraNo}.` : block.kind === 'item' ? `(${roman(itemNo)})` : '';
      const label = options.numbered ? number : block.kind === 'item' ? '-' : '';
      return { out: [...state.out, { block, label }], paraNo, itemNo };
    },
    { out: [], paraNo: options.firstPara - 1, itemNo: 0 },
  ).out;
}

/** Table rows as sentences, so they survive an editor that drops tables. */
export function tableRowText(table: BriefTable, row: readonly string[]): string {
  return row.map((cell, i) => `${table.headers[i]}: ${cell}`).join('; ');
}

export function noteText(blocks: readonly NoteBlock[], options: NumberingOptions): string {
  return numberNote(blocks, options)
    .map(({ block, label }) => {
      if (block.kind === 'table') return block.table.rows.map((row) => `   ${tableRowText(block.table, row)}`).join('\n');
      if (block.kind === 'heading') return `\n${block.text}`;
      const indent = block.kind === 'item' ? '   ' : '';
      // "- " is only for unnumbered text; an e-Office list would number it again.
      const mark = options.numbered && label ? `${label} ` : '';
      return `${indent}${mark}${block.text}`;
    })
    .join('\n');
}

const MARKING = /(?:^|[^A-Za-z])(TOP\s+SECRET|SECRET|CONFIDENTIAL)(?![A-Za-z])/;

/** A security marking written in capitals, as documents print it. */
export function classificationMarking(text: string): string | null {
  return MARKING.exec(text)?.[1]?.replace(/\s+/, ' ') ?? null;
}
