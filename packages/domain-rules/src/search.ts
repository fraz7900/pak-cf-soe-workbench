import { create, insertMultiple, search, type AnyOrama } from '@orama/orama';
import { DOCUMENT_TYPE_LABELS, documentTypeOf, findPassages } from './documents.js';
import type { DocumentType, InternalCircular, SensitivityLevel, StatutoryClause } from './schema.js';
import { changeLabel, changesTo, type Change } from './revisions.js';

export type SearchSourceLayer = 'public_statute' | 'internal_om';

export interface SearchHit {
  readonly id: string;
  readonly sourceLayer: SearchSourceLayer;
  readonly citationRef: string;
  readonly title: string;
  readonly snippet: string;
  readonly sensitivity: 'Public' | SensitivityLevel;
  readonly score: number;
  /** Null when the source does not establish a date. */
  readonly effectiveDate: string | null;
  readonly precedenceRank: number;
  /** Set for uploaded documents only. */
  readonly documentType?: DocumentType;
}

export interface SearchOptions {
  readonly limit?: number;
  readonly sourceLayer?: SearchSourceLayer;
}

interface IndexedDoc {
  id: string;
  sourceLayer: string;
  citationRef: string;
  title: string;
  body: string;
  /** The source's own words, without notes added for searching. */
  text: string;
  tags: string;
  sensitivity: string;
  effectiveDate: string;
  precedenceRank: number;
  /** Empty for statute clauses: the index field is a string. */
  documentType: string;
}

const DOMAIN_SYNONYMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bveto\b/gi, 'three-fourth majority nominee director section 22'],
  [/\bifrs\b/gi, 'secp sbp paragraph 31 section 225'],
  [/\bceiling\b/gi, 'frdla 2% 10% guarantee cap'],
  [/\bcap\b/gi, 'frdla 2% 10% ceiling'],
  [/\bpso\b/gi, 'schedule ii written agreement public service obligation'],
  [/\bpswf\b/gi, 'sovereign wealth fund schedule i section 31 collateral section 50 exemption'],
  [/\baudit\b/gi, 'internal audit paragraph 31 annexure 6 audit committee section 21'],
  [/\bguarantee\b/gi, 'frdla contingent liability pfm'],
];

const INTERNAL_OM_SCORE_BOOST = 1.65;

export function expandQuerySynonyms(query: string): string {
  let expanded = query.trim();
  const additions: string[] = [];
  for (const [pattern, expansion] of DOMAIN_SYNONYMS) {
    if (pattern.test(query)) {
      additions.push(expansion);
    }
  }
  if (additions.length > 0) {
    expanded = `${expanded} ${additions.join(' ')}`;
  }
  return expanded;
}

function buildSnippet(text: string, maxLength = 220): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 3).trimEnd()}...`;
}

export interface LegalSearchIndex {
  readonly db: AnyOrama;
  readonly documentCount: number;
  readonly publicCount: number;
  readonly internalCount: number;
}

/**
 * Builds an in-memory Orama search index combining Public Statutory Clauses
 * and Internal Finance Division OMs / Circulars.
 */
export function buildLegalSearchIndex(
  statutoryClauses: readonly StatutoryClause[],
  internalCirculars: readonly InternalCircular[] = [],
  changes: ReadonlyMap<string, readonly Change[]> = changesTo(internalCirculars),
): LegalSearchIndex {
  const db = create({
    schema: {
      id: 'string',
      sourceLayer: 'string',
      citationRef: 'string',
      title: 'string',
      body: 'string',
      tags: 'string',
      sensitivity: 'string',
      effectiveDate: 'string',
      precedenceRank: 'number',
      documentType: 'string',
    } as const,
  });

  const docs: IndexedDoc[] = [];

  for (const clause of statutoryClauses) {
    docs.push({
      id: clause.clause_id,
      sourceLayer: 'public_statute',
      citationRef: `${clause.instrument} — ${clause.section_ref}`,
      title: clause.title,
      body: `${clause.text} ${clause.amendment_note ?? ''}`.trim(),
      text: clause.text,
      tags: clause.trigger_tags.join(' '),
      sensitivity: 'Public',
      // The index field is a string; an empty value stands for an unestablished date.
      effectiveDate: clause.effective_date ?? '',
      precedenceRank: clause.precedence_rank,
      documentType: '',
    });
  }

  for (const circ of internalCirculars) {
    docs.push({
      id: circ.circular_id,
      sourceLayer: 'internal_om',
      // The warning travels with the citation wherever it is listed.
      citationRef: [
        `${circ.om_reference} (${circ.issuing_wing})`,
        ...(changes.get(circ.circular_id) ?? []).map(changeLabel),
      ].join(' — '),
      title: circ.title,
      body: `${circ.body_text} ${circ.supersedes_ref ? `Supersedes ${circ.supersedes_ref}` : ''}`.trim(),
      text: circ.body_text,
      tags: `${circ.applicable_desks.join(' ')} ${circ.applicable_soes.join(' ')} ${DOCUMENT_TYPE_LABELS[documentTypeOf(circ)]}`,
      sensitivity: circ.sensitivity,
      effectiveDate: circ.issue_date,
      precedenceRank: 0,
      documentType: documentTypeOf(circ),
    });
  }

  if (docs.length > 0) {
    insertMultiple(db, docs);
  }

  return {
    db,
    documentCount: docs.length,
    publicCount: statutoryClauses.length,
    internalCount: internalCirculars.length,
  };
}

/** Only the source's own words; an upload says how closely they match. */
function snippetOf(doc: IndexedDoc, query: string): string {
  const found = findPassages(doc.text, [query]);
  const quote = found.passages[0];
  if (doc.sourceLayer !== 'internal_om') return quote ?? buildSnippet(doc.text);
  if (!quote) return `Opening text: ${buildSnippet(doc.text)}`;
  const paragraph = found.paragraphs[0];
  const at = paragraph ? `Words in para ${paragraph}: ` : '';
  return found.wordsOnly.length > 0 ? `${at}Some of the words: ${quote}` : `${at}${quote}`;
}

/**
 * Searches the unified Orama legal index with Finance Division synonym expansion
 * and boosts internal OMs above older baseline clauses when relevant.
 */
export function searchLegalCorpus(
  index: LegalSearchIndex,
  query: string,
  options: SearchOptions = {},
): readonly SearchHit[] {
  const trimmed = query.trim();
  if (!trimmed || index.documentCount === 0) {
    return [];
  }

  const limit = Math.max(1, options.limit ?? 10);
  const expanded = expandQuerySynonyms(trimmed);

  const rawResult = search(index.db, {
    term: expanded,
    properties: ['title', 'body', 'citationRef', 'tags'],
    limit: Math.max(limit * 2, 20),
    threshold: 1,
    boost: {
      title: 2.5,
      citationRef: 2.0,
      tags: 1.8,
      body: 1.0,
    },
    ...(options.sourceLayer
      ? {
          where: {
            sourceLayer: options.sourceLayer,
          },
        }
      : {}),
  });

  // Orama search() is synchronous when not using async plugins; type-guard cleanly.
  if (rawResult instanceof Promise) {
    throw new Error('Unexpected async Orama search result in synchronous searchLegalCorpus.');
  }

  const hits: SearchHit[] = rawResult.hits.map((hit) => {
    const doc = hit.document as unknown as IndexedDoc;
    const layer: SearchSourceLayer =
      doc.sourceLayer === 'internal_om' ? 'internal_om' : 'public_statute';
    const sensitivity: SearchHit['sensitivity'] =
      doc.sensitivity === 'Restricted'
        ? 'Restricted'
        : doc.sensitivity === 'Internal'
          ? 'Internal'
          : 'Public';

    const documentType = (doc.documentType || undefined) as DocumentType | undefined;

    // Boost internal OMs and newer/higher-precedence clauses (lower precedenceRank = higher priority)
    const layerMultiplier = documentType === 'om' ? INTERNAL_OM_SCORE_BOOST : 1.0;
    const rankBonus = Math.max(0, (12 - doc.precedenceRank) * 0.03);
    const adjustedScore = Number.isFinite(hit.score) ? (hit.score + rankBonus) * layerMultiplier : 0;

    return {
      id: doc.id,
      sourceLayer: layer,
      citationRef: doc.citationRef,
      title: doc.title,
      snippet: snippetOf(doc, trimmed),
      sensitivity,
      score: Math.round(adjustedScore * 1000) / 1000,
      effectiveDate: doc.effectiveDate || null,
      precedenceRank: doc.precedenceRank,
      ...(documentType ? { documentType } : {}),
    };
  });

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
