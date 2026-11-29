import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  createPatentFeatureService,
  extractRuleFeatures,
  validateFeatureCandidate,
  type FeatureCandidate,
  type FeatureLimitation
} from './patent-features.ts';
import { validateFrozenThermalDataset, type ThermalDataset, type ThermalDocument } from './thermal.ts';
import { atomicWriteJson, withFileLock } from './file-lock.js';

export const REPOSITORY_SCHEMA_VERSION = 'patent-feature-repository-v1';
export const EXTRACTOR_VERSION = 'rules-v1.0.1';

export type ExtractionStatus =
  | 'extracted'
  | 'partially_extracted'
  | 'unparseable'
  | 'source_unavailable'
  | 'validation_failed'
  | 'skipped_existing';

export type BatchItem = {
  publicationNumber: string;
  sourceAvailable: boolean;
  claim1Available: boolean;
  extractedElements: number;
  extractedLimitations: number;
  extractedRelations: number;
  unresolvedSpans: number;
  extractionStatus: ExtractionStatus;
  validationStatus: 'accepted' | 'rejected' | 'not_run';
  extractionRecordId: string | null;
  message: string;
};

export type RepositoryRecord = {
  extractionRecordId: string;
  publicationNumber: string;
  documentHash: string;
  sourceUrl: string;
  documentVersion: string;
  sourceDatasetId: string;
  featureSchemaVersion: 'patent-feature-v1';
  extractorVersion: string;
  extractionMethod: 'rules' | 'llm';
  provider?: string;
  model?: string;
  promptHash?: string;
  runConfigHash: string;
  createdAt: string;
  validationStatus: 'accepted';
  extractionStatus: 'extracted' | 'partially_extracted';
  featureStoreRecordId: string | null;
  candidate: FeatureCandidate;
  validation: ReturnType<typeof validateFeatureCandidate>;
};

type State = {
  schemaVersion: typeof REPOSITORY_SCHEMA_VERSION;
  records: Record<string, RepositoryRecord>;
};

export type NumericFilter = {
  metric: string;
  unit: string;
  referenceBasis?: string;
  mode: 'upper_lt' | 'overlap' | 'within';
  threshold?: number;
  min?: number;
  max?: number;
  minInclusive?: boolean;
  maxInclusive?: boolean;
};

export type SearchQuery = {
  publicationNumber?: string;
  technicalSubject?: string;
  element?: string;
  elementType?: string;
  limitationType?: string;
  relationType?: string;
  extractionStatus?: string;
  extractionMethod?: string;
  reviewStatus?: string;
  sourceDatasetId?: string;
  text?: string;
  numeric?: NumericFilter;
  limit?: number;
};

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalized = (x: string) => x.trim().toLowerCase();
const safeText = (x: unknown, max = 150) => (typeof x === 'string' && x.length <= max ? x.trim() : '');
const validId = (x: unknown): x is string => typeof x === 'string' && /^EP\d{7,10}[A-Z]\d{1,2}$/.test(x);
const configHash = digest({ method: 'rules', claim: '1', featureSchema: 'patent-feature-v1' });

const evidence = (doc: ThermalDocument, l: FeatureLimitation) =>
  l.evidence.publicationNumber === doc.publicationNumber &&
  l.evidence.documentHash === doc.contentHash &&
  l.evidence.sourceUrl === doc.sourceUrl &&
  l.evidence.section === 'claims' &&
  doc.independentClaims[0]?.includes(l.evidence.sourceSpan);

function classify(
  candidate: FeatureCandidate,
  validation: ReturnType<typeof validateFeatureCandidate>
): RepositoryRecord['extractionStatus'] | 'unparseable' {
  const meaningful =
    candidate.elements.filter((x) => x.elementType !== 'claimed_subject').length +
    candidate.limitations.length +
    candidate.relationships.length;
  if (!meaningful) return 'unparseable';
  return candidate.unresolvedSpans.length || validation.coverageItems.some((x) => x.status !== 'recognized')
    ? 'partially_extracted'
    : 'extracted';
}

function numericMatch(
  l: FeatureLimitation,
  filter: NumericFilter,
  doc: ThermalDocument
): { match: boolean; diagnostic: string | null } {
  if (!evidence(doc, l)) return { match: false, diagnostic: 'SOURCE_EVIDENCE_MISMATCH' };
  if (l.numericStatus !== 'parsed') return { match: false, diagnostic: 'NUMERIC_UNRESOLVED' };
  if (!normalized(l.originalText).includes(normalized(filter.metric))) return { match: false, diagnostic: null };
  if (l.unit !== filter.unit) return { match: false, diagnostic: 'UNIT_NOT_COMPARABLE' };
  if (
    l.limitationType === 'Composition Ratio' &&
    (!filter.referenceBasis || normalized(l.referenceBasis ?? '') !== normalized(filter.referenceBasis))
  ) {
    return { match: false, diagnostic: 'PERCENTAGE_BASIS_NOT_COMPARABLE' };
  }
  if (filter.mode === 'upper_lt') {
    if (l.upperBound === null) return { match: false, diagnostic: 'UPPER_BOUND_UNKNOWN' };
    return {
      match: l.upperBound < filter.threshold! || (l.upperBound === filter.threshold && l.upperInclusive === false),
      diagnostic: null
    };
  }
  const low = l.lowerBound ?? -Infinity;
  const high = l.upperBound ?? Infinity;
  const min = filter.min!;
  const max = filter.max!;
  if (filter.mode === 'within') {
    return {
      match:
        low >= min &&
        high <= max &&
        (low !== min || l.lowerInclusive === false || filter.minInclusive !== false) &&
        (high !== max || l.upperInclusive === false || filter.maxInclusive !== false),
      diagnostic: null
    };
  }
  const left = high > min || (high === min && l.upperInclusive !== false && filter.minInclusive !== false);
  const right = low < max || (low === max && l.lowerInclusive !== false && filter.maxInclusive !== false);
  return { match: left && right, diagnostic: null };
}

function validateQuery(raw: unknown): SearchQuery {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('INVALID_SEARCH_QUERY');
  const q = raw as SearchQuery;
  const keys = [
    'publicationNumber',
    'technicalSubject',
    'element',
    'elementType',
    'limitationType',
    'relationType',
    'extractionStatus',
    'extractionMethod',
    'reviewStatus',
    'sourceDatasetId',
    'text'
  ] as const;
  for (const key of keys) {
    if (q[key] !== undefined && (!safeText(q[key]) || String(q[key]).length > 150)) {
      throw new Error('INVALID_SEARCH_FILTER: ' + key);
    }
  }
  if (q.limit !== undefined && (!Number.isInteger(q.limit) || q.limit < 1 || q.limit > 200)) {
    throw new Error('INVALID_SEARCH_LIMIT');
  }
  if (q.numeric) {
    const n = q.numeric;
    if (!n || typeof n !== 'object' || !safeText(n.metric) || !safeText(n.unit) || !['upper_lt', 'overlap', 'within'].includes(n.mode)) {
      throw new Error('INVALID_NUMERIC_FILTER');
    }
    if (n.referenceBasis !== undefined && !safeText(n.referenceBasis)) throw new Error('INVALID_NUMERIC_BASIS');
    if (n.mode === 'upper_lt' && !Number.isFinite(n.threshold)) throw new Error('INVALID_NUMERIC_THRESHOLD');
    if (n.mode !== 'upper_lt' && (!Number.isFinite(n.min) || !Number.isFinite(n.max) || n.min! > n.max!)) {
      throw new Error('INVALID_NUMERIC_RANGE');
    }
  }
  return q;
}

type FeatureService = ReturnType<typeof createPatentFeatureService>;
type FeatureRecordMap = Awaited<ReturnType<FeatureService['loadAll']>>;
type LookupContext = { dataset: ThermalDataset; featureRecords: FeatureRecordMap };

export function createPatentRepositoryService(
  options: {
    datasetPath?: string;
    featureStorePath?: string;
    storePath?: string;
    extractorVersion?: string;
    featureService?: FeatureService;
  } = {}
) {
  const datasetPath =
    options.datasetPath ??
    process.env.PATENT_THERMAL_DATA ??
    fileURLToPath(new URL('../../data/smart-device-thermal-v1.3.json', import.meta.url));
  const storePath =
    options.storePath ??
    process.env.PATENT_REPOSITORY_STORE ??
    fileURLToPath(new URL('../../data/patent-feature-repository-v1/state.json', import.meta.url));
  const extractorVersion = options.extractorVersion ?? EXTRACTOR_VERSION;
  if (!/^rules-v\d+\.\d+\.\d+$/.test(extractorVersion)) throw new Error('INVALID_EXTRACTOR_VERSION');
  const features =
    options.featureService ?? createPatentFeatureService({ datasetPath, storePath: options.featureStorePath });

  const dataset = async (): Promise<ThermalDataset> => {
    const data = JSON.parse(await readFile(datasetPath, 'utf8')) as ThermalDataset;
    validateFrozenThermalDataset(data);
    return data;
  };

  const read = async (): Promise<State> => {
    try {
      const value = JSON.parse(await readFile(storePath, 'utf8')) as State;
      if (value.schemaVersion !== REPOSITORY_SCHEMA_VERSION) throw new Error('REPOSITORY_SCHEMA_VERSION_CONFLICT');
      return value;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
        return { schemaVersion: REPOSITORY_SCHEMA_VERSION, records: {} };
      }
      throw e;
    }
  };

  const update = async <T>(work: (state: State) => Promise<T>) =>
    withFileLock(storePath, async () => {
      const state = await read();
      const result = await work(state);
      await atomicWriteJson(storePath, state);
      return result;
    });

  const featureForDoc = (featureRecords: FeatureRecordMap, doc: ThermalDocument) => {
    const stored = featureRecords[doc.publicationNumber] ?? null;
    if (stored && stored.documentHash !== doc.contentHash) throw new Error('FEATURE_DOCUMENT_HASH_CONFLICT');
    return stored;
  };

  const manifest = async () => {
    const [d, state, featureRecords] = await Promise.all([dataset(), read(), features.loadAll()]);
    const indexedIds = new Set(Object.values(state.records).map((r) => r.publicationNumber));
    return {
      sourceDatasetId: `${d.name}:${d.version}`,
      datasetHash: d.datasetHash,
      items: d.entries.map((doc) => ({
        publicationNumber: doc.publicationNumber,
        title: doc.title,
        documentHash: doc.contentHash,
        sourceAvailable: Boolean(doc.sourceUrl && doc.contentHash),
        claim1Available: Boolean(doc.independentClaims[0]?.trim()),
        indexed: indexedIds.has(doc.publicationNumber),
        featureRecordExists: Boolean(featureForDoc(featureRecords, doc))
      }))
    };
  };

  const selection = async (ids: unknown) => {
    const d = await dataset();
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > d.entries.length || ids.some((x) => !validId(x))) {
      throw new Error('INVALID_BATCH_SELECTION');
    }
    const unique = [...new Set(ids as string[])];
    if (unique.some((id) => !d.entries.some((x) => x.publicationNumber === id))) {
      throw new Error('DOCUMENT_NOT_IN_FROZEN_DATASET');
    }
    return { dataset: d, ids: unique };
  };

  const preview = async (ids: unknown) => {
    const [{ dataset: d, ids: chosen }, state, featureRecords] = await Promise.all([
      selection(ids),
      read(),
      features.loadAll()
    ]);
    const records = Object.values(state.records);
    let available = 0;
    let claim = 0;
    let existing = 0;
    let estimatedSkipped = 0;
    for (const id of chosen) {
      const doc = d.entries.find((x) => x.publicationNumber === id)!;
      if (doc.sourceUrl && doc.contentHash) available++;
      if (doc.independentClaims[0]?.trim()) claim++;
      const indexed = records.some(
        (x) =>
          x.publicationNumber === id &&
          x.documentHash === doc.contentHash &&
          x.featureSchemaVersion === 'patent-feature-v1' &&
          x.extractorVersion === extractorVersion &&
          x.runConfigHash === configHash
      );
      if (indexed) estimatedSkipped++;
      if (indexed || featureForDoc(featureRecords, doc)) existing++;
    }
    return {
      selected: chosen.length,
      sourceAvailable: available,
      claim1Available: claim,
      existing,
      estimatedSkipped,
      externalApi: false,
      paidCost: false,
      sourceDatasetId: `${d.name}:${d.version}`,
      extractorVersion
    };
  };

  const processOne = async (doc: ThermalDocument, d: ThermalDataset): Promise<BatchItem> => {
    const basic = {
      publicationNumber: doc.publicationNumber,
      sourceAvailable: Boolean(doc.sourceUrl && doc.contentHash),
      claim1Available: Boolean(doc.independentClaims[0]?.trim()),
      extractedElements: 0,
      extractedLimitations: 0,
      extractedRelations: 0,
      unresolvedSpans: 0,
      extractionRecordId: null as string | null
    };
    const failed = (status: ExtractionStatus, message: string): BatchItem => ({
      ...basic,
      extractionStatus: status,
      validationStatus: 'not_run',
      message
    });
    if (!basic.sourceAvailable) return failed('source_unavailable', 'Local source URL or document hash unavailable.');
    if (!basic.claim1Available) return failed('unparseable', 'Independent Claim 1 unavailable.');

    const prior = Object.values((await read()).records).filter(
      (x) => x.publicationNumber === doc.publicationNumber && x.documentHash === doc.contentHash
    );
    const existing = prior.find(
      (x) =>
        x.featureSchemaVersion === 'patent-feature-v1' &&
        x.extractorVersion === extractorVersion &&
        x.runConfigHash === configHash
    );
    if (existing) {
      return {
        ...basic,
        extractedElements: existing.candidate.elements.length,
        extractedLimitations: existing.candidate.limitations.length,
        extractedRelations: existing.candidate.relationships.length,
        unresolvedSpans: existing.candidate.unresolvedSpans.length,
        extractionStatus: 'skipped_existing',
        validationStatus: 'accepted',
        extractionRecordId: existing.extractionRecordId,
        message: 'Matching source/schema/extractor/config already indexed; unchanged.'
      };
    }

    let candidate: FeatureCandidate;
    let validation: ReturnType<typeof validateFeatureCandidate>;
    try {
      candidate = extractRuleFeatures(doc);
      validation = validateFeatureCandidate(candidate, doc);
    } catch (e) {
      return failed('unparseable', e instanceof Error ? e.message : 'Rules extraction failed.');
    }

    const counts = {
      ...basic,
      extractedElements: candidate.elements.length,
      extractedLimitations: candidate.limitations.length,
      extractedRelations: candidate.relationships.length,
      unresolvedSpans: candidate.unresolvedSpans.length
    };
    if (!validation.accepted) {
      return { ...counts, extractionStatus: 'validation_failed', validationStatus: 'rejected', message: 'Feature validator rejected candidate.' };
    }
    const status = classify(candidate, validation);
    if (status === 'unparseable') {
      return { ...counts, extractionStatus: 'unparseable', validationStatus: 'accepted', message: 'No meaningful non-subject feature recognized; not indexed.' };
    }

    let featureRecord = await features.load(doc.publicationNumber);
    if (!featureRecord) {
      try {
        featureRecord = await features.create(doc.publicationNumber, 'rules');
      } catch (e) {
        if (!(e instanceof Error) || !e.message.includes('FEATURE_RECORD_ALREADY_EXISTS')) throw e;
        featureRecord = await features.load(doc.publicationNumber);
      }
    }
    if (!featureRecord || featureRecord.documentHash !== doc.contentHash) {
      throw new Error('FEATURE_RECORD_VERSION_CONFLICT');
    }

    const current = featureRecord.revisions.at(-1);
    const snapshot = prior.length ? candidate : current?.candidate ?? featureRecord.machineOutput;
    const snapshotValidation = prior.length ? validation : current?.validation ?? featureRecord.machineValidation;
    if (!snapshotValidation.accepted) throw new Error('FEATURE_VALIDATION_FAILED');
    const indexedStatus = classify(snapshot, snapshotValidation);
    if (indexedStatus === 'unparseable') {
      return { ...counts, extractionStatus: 'unparseable', validationStatus: 'accepted', message: 'No meaningful extracted feature for this version.' };
    }

    const record: RepositoryRecord = {
      extractionRecordId: prior.length ? randomUUID() : featureRecord.recordId,
      publicationNumber: doc.publicationNumber,
      documentHash: doc.contentHash,
      sourceUrl: doc.sourceUrl,
      documentVersion: doc.publicationVersion,
      sourceDatasetId: `${d.name}:${d.version}`,
      featureSchemaVersion: 'patent-feature-v1',
      extractorVersion,
      extractionMethod: 'rules',
      runConfigHash: configHash,
      createdAt: new Date().toISOString(),
      validationStatus: 'accepted',
      extractionStatus: indexedStatus,
      featureStoreRecordId: prior.length ? null : featureRecord.recordId,
      candidate: snapshot,
      validation: snapshotValidation
    };
    const saved = await update(async (state) => {
      const same = Object.values(state.records).find(
        (x) =>
          x.publicationNumber === record.publicationNumber &&
          x.documentHash === record.documentHash &&
          x.featureSchemaVersion === record.featureSchemaVersion &&
          x.extractorVersion === record.extractorVersion &&
          x.runConfigHash === record.runConfigHash
      );
      if (same) return same;
      state.records[record.extractionRecordId] = record;
      return record;
    });
    const inserted = saved === record;
    return {
      ...counts,
      extractionStatus: inserted ? indexedStatus : 'skipped_existing',
      validationStatus: 'accepted',
      extractionRecordId: saved.extractionRecordId,
      message: inserted
        ? prior.length
          ? 'Versioned rules snapshot indexed without altering the original feature record.'
          : current
            ? 'Indexed existing reviewed feature record without modification.'
            : 'Rules candidate indexed; semantic support not assessed.'
        : 'A concurrent batch already indexed this version.'
    };
  };

  const runBatch = async (ids: unknown) => {
    const { dataset: d, ids: chosen } = await selection(ids);
    const items: BatchItem[] = [];
    for (const id of chosen) {
      try {
        items.push(await processOne(d.entries.find((x) => x.publicationNumber === id)!, d));
      } catch (e) {
        const doc = d.entries.find((x) => x.publicationNumber === id)!;
        items.push({
          publicationNumber: id,
          sourceAvailable: Boolean(doc.sourceUrl),
          claim1Available: Boolean(doc.independentClaims[0]),
          extractedElements: 0,
          extractedLimitations: 0,
          extractedRelations: 0,
          unresolvedSpans: 0,
          extractionStatus: 'validation_failed',
          validationStatus: 'rejected',
          extractionRecordId: null,
          message: e instanceof Error ? e.message : 'Processing failed.'
        });
      }
    }
    const statuses: ExtractionStatus[] = [
      'extracted',
      'partially_extracted',
      'unparseable',
      'source_unavailable',
      'validation_failed',
      'skipped_existing'
    ];
    const counts = Object.fromEntries(statuses.map((s) => [s, items.filter((x) => x.extractionStatus === s).length]));
    return {
      sourceDatasetId: `${d.name}:${d.version}`,
      processed: items.length,
      counts,
      items,
      externalApi: false,
      paidCost: false
    };
  };

  const effective = async (record: RepositoryRecord, ctx?: LookupContext) => {
    const d = ctx?.dataset ?? (await dataset());
    const doc = d.entries.find((x) => x.publicationNumber === record.publicationNumber);
    if (!doc || doc.contentHash !== record.documentHash || doc.sourceUrl !== record.sourceUrl) {
      throw new Error('REPOSITORY_DOCUMENT_VERSION_CONFLICT');
    }
    if (record.featureSchemaVersion !== 'patent-feature-v1' || !/^(rules|llm)-v\d+\.\d+\.\d+$/.test(record.extractorVersion)) {
      throw new Error('REPOSITORY_EXTRACTOR_VERSION_CONFLICT');
    }
    const feature = record.featureStoreRecordId
      ? ctx
        ? featureForDoc(ctx.featureRecords, doc)
        : await features.load(record.publicationNumber)
      : null;
    if (record.featureStoreRecordId && (!feature || feature.recordId !== record.featureStoreRecordId)) {
      throw new Error('FEATURE_RECORD_VERSION_CONFLICT');
    }
    const revision = feature?.revisions.at(-1);
    const candidate = revision?.candidate ?? feature?.machineOutput ?? record.candidate;
    const validation = revision?.validation ?? feature?.machineValidation ?? record.validation;
    if (!validation.accepted || !validateFeatureCandidate(candidate, doc, candidate.reviewStatus === 'reviewed').accepted) {
      throw new Error('FEATURE_VALIDATION_FAILED');
    }
    return {
      doc,
      candidate,
      validation,
      currentRevisionId: revision?.revisionId ?? null,
      availableRevisionIds: feature?.revisions.map((x) => x.revisionId) ?? [],
      reviewStatus: revision?.status ?? 'machine_generated_unreviewed',
      reviewProvenance: revision ? { reviewer: revision.reviewer, at: revision.at } : null
    };
  };

  const resolve = async (recordId: unknown, revisionId: unknown) => {
    if (typeof recordId !== 'string') throw new Error('INVALID_EXTRACTION_RECORD_ID');
    const record = (await read()).records[recordId];
    if (!record) throw new Error('EXTRACTION_RECORD_NOT_FOUND');
    const current = await effective(record);
    if (current.currentRevisionId !== (revisionId ?? null)) throw new Error('FEATURE_REVISION_CONFLICT');
    return {
      doc: current.doc,
      candidate: current.candidate,
      recordId: record.extractionRecordId,
      revisionId: current.currentRevisionId,
      repositoryRecord: record
    };
  };

  const resolvePinned = async (recordId: unknown, revisionId: unknown) => {
    if (typeof recordId !== 'string') throw new Error('INVALID_EXTRACTION_RECORD_ID');
    const record = (await read()).records[recordId];
    if (!record) throw new Error('EXTRACTION_RECORD_NOT_FOUND');
    const d = await dataset();
    const doc = d.entries.find((x) => x.publicationNumber === record.publicationNumber);
    if (!doc || doc.contentHash !== record.documentHash || doc.sourceUrl !== record.sourceUrl) {
      throw new Error('REPOSITORY_DOCUMENT_VERSION_CONFLICT');
    }
    if (record.featureSchemaVersion !== 'patent-feature-v1' || !/^(rules|llm)-v\d+\.\d+\.\d+$/.test(record.extractorVersion)) {
      throw new Error('REPOSITORY_EXTRACTOR_VERSION_CONFLICT');
    }
    const target = revisionId ?? null;
    if (target !== null && typeof target !== 'string') throw new Error('FEATURE_REVISION_CONFLICT');
    let candidate: FeatureCandidate;
    let validation: ReturnType<typeof validateFeatureCandidate>;
    let reviewStatus: 'machine_generated_unreviewed' | 'draft' | 'reviewed' = 'machine_generated_unreviewed';
    if (record.featureStoreRecordId) {
      const feature = await features.load(record.publicationNumber);
      if (!feature || feature.recordId !== record.featureStoreRecordId) throw new Error('FEATURE_RECORD_VERSION_CONFLICT');
      if (target === null) {
        candidate = feature.machineOutput;
        validation = feature.machineValidation;
      } else {
        const revision = feature.revisions.find((x) => x.revisionId === target);
        if (!revision) throw new Error('FEATURE_REVISION_CONFLICT');
        candidate = revision.candidate;
        validation = revision.validation;
        reviewStatus = revision.status;
      }
    } else {
      if (target !== null) throw new Error('FEATURE_REVISION_CONFLICT');
      candidate = record.candidate;
      validation = record.validation;
    }
    if (!validation.accepted || !validateFeatureCandidate(candidate, doc, candidate.reviewStatus === 'reviewed').accepted) {
      throw new Error('FEATURE_VALIDATION_FAILED');
    }
    return {
      doc,
      candidate,
      validation,
      recordId: record.extractionRecordId,
      revisionId: target,
      reviewStatus,
      repositoryRecord: record
    };
  };

  const get = async (recordId: unknown) => {
    if (typeof recordId !== 'string') throw new Error('INVALID_EXTRACTION_RECORD_ID');
    const record = (await read()).records[recordId];
    if (!record) throw new Error('EXTRACTION_RECORD_NOT_FOUND');
    const current = await effective(record);
    return {
      record,
      reviewStatus: current.reviewStatus,
      currentRevisionId: current.currentRevisionId,
      availableRevisionIds: current.availableRevisionIds,
      reviewProvenance: current.reviewProvenance,
      candidate: current.candidate,
      validation: current.validation
    };
  };

  const search = async (raw: unknown) => {
    const q = validateQuery(raw);
    const [d, state, featureRecords] = await Promise.all([dataset(), read(), features.loadAll()]);
    const ctx: LookupContext = { dataset: d, featureRecords };
    const results: unknown[] = [];
    const diagnostics: { publicationNumber: string; code: string; detail: string }[] = [];
    const eq = (v: string, w: string) => normalized(v) === normalized(w);
    const has = (v: string, w: string) => normalized(v).includes(normalized(w));

    for (const record of Object.values(state.records)) {
      let value;
      try {
        value = await effective(record, ctx);
      } catch (e) {
        diagnostics.push({
          publicationNumber: record.publicationNumber,
          code: 'RECORD_UNAVAILABLE',
          detail: e instanceof Error ? e.message : 'Unknown error'
        });
        continue;
      }
      const { candidate, doc, currentRevisionId, reviewStatus } = value;
      if (
        (q.publicationNumber && !eq(record.publicationNumber, q.publicationNumber)) ||
        (q.technicalSubject && !has(candidate.technicalSubject.type + ' ' + candidate.technicalSubject.originalText, q.technicalSubject)) ||
        (q.elementType && !candidate.elements.some((x) => eq(x.elementType, q.elementType!))) ||
        (q.limitationType && !candidate.limitations.some((x) => eq(x.limitationType, q.limitationType!))) ||
        (q.relationType && !candidate.relationships.some((x) => eq(x.relationType, q.relationType!))) ||
        (q.extractionStatus && !eq(record.extractionStatus, q.extractionStatus)) ||
        (q.extractionMethod && !eq(record.extractionMethod, q.extractionMethod)) ||
        (q.reviewStatus && !eq(reviewStatus, q.reviewStatus)) ||
        (q.sourceDatasetId && !eq(record.sourceDatasetId, q.sourceDatasetId))
      ) {
        continue;
      }
      const elements = candidate.elements.filter(
        (x) =>
          (!q.element || has(x.elementName, q.element) || has(x.originalText, q.element)) &&
          (!q.elementType || eq(x.elementType, q.elementType))
      );
      if (q.element && !elements.length) continue;
      const limitations = candidate.limitations.filter((x) => !q.limitationType || eq(x.limitationType, q.limitationType!));
      const textSources = [
        candidate.technicalSubject.originalText,
        ...candidate.elements.map((x) => x.elementName),
        ...candidate.elements.map((x) => x.originalText),
        ...candidate.limitations.map((x) => x.originalText),
        ...candidate.relationships.map((x) => x.originalText)
      ];
      if (q.text && !textSources.some((x) => has(x, q.text!))) continue;

      const numericMatches: FeatureLimitation[] = [];
      if (q.numeric) {
        for (const limitation of limitations) {
          const n = numericMatch(limitation, q.numeric, doc);
          if (n.match) numericMatches.push(limitation);
          else if (n.diagnostic && has(limitation.originalText, q.numeric.metric)) {
            diagnostics.push({
              publicationNumber: record.publicationNumber,
              code: n.diagnostic,
              detail: `${limitation.limitationId}: no definite numeric match.`
            });
          }
        }
        if (!numericMatches.length) continue;
      }

      const matchedElements = q.element || q.elementType ? elements : candidate.elements;
      const matchedLimitations = q.numeric ? numericMatches : limitations;
      const matchedRelationships = q.relationType ? candidate.relationships.filter((x) => eq(x.relationType, q.relationType!)) : [];
      const kind = q.text ? 'text_candidate_match' : 'verified_field_match';
      results.push({
        publicationNumber: record.publicationNumber,
        extractionRecordId: record.extractionRecordId,
        currentRevisionId,
        featureSchemaVersion: record.featureSchemaVersion,
        extractorVersion: record.extractorVersion,
        extractionMethod: record.extractionMethod,
        provider: record.provider ?? null,
        model: record.model ?? null,
        featureStoreRecordId: record.featureStoreRecordId,
        documentHash: record.documentHash,
        sourceUrl: record.sourceUrl,
        sourceDatasetId: record.sourceDatasetId,
        technicalSubject: candidate.technicalSubject,
        keyElements: candidate.elements.slice(0, 3).map((x) => ({
          elementName: x.elementName,
          originalText: x.originalText,
          evidence: x.evidence
        })),
        totalElementCount: candidate.elements.length,
        matchedElements: matchedElements.map((x) => ({
          elementId: x.elementId,
          elementName: x.elementName,
          elementType: x.elementType,
          evidence: x.evidence
        })),
        matchedLimitations: matchedLimitations.map((x) => ({
          limitationId: x.limitationId,
          limitationType: x.limitationType,
          originalText: x.originalText,
          lowerBound: x.lowerBound,
          upperBound: x.upperBound,
          lowerInclusive: x.lowerInclusive,
          upperInclusive: x.upperInclusive,
          unit: x.unit,
          referenceBasis: x.referenceBasis,
          modifiesElementId: x.modifiesElementId,
          evidence: x.evidence
        })),
        matchedRelationships: matchedRelationships.map((x) => ({
          relationId: x.relationId,
          relationType: x.relationType,
          evidence: x.evidence
        })),
        extractionStatus: record.extractionStatus,
        reviewStatus,
        matchKind: kind,
        semanticSupport: 'not_assessed'
      });
      if (results.length >= (q.limit ?? 100)) break;
    }

    return {
      query: q,
      total: results.length,
      results,
      diagnostics,
      meaning: 'Field matches and text candidates do not establish semantic equivalence or legal scope.'
    };
  };

  const indexLlm = async (input: {
    publicationNumber: string;
    documentHash: string;
    provider: string;
    model: string;
    promptHash: string;
    runConfigHash: string;
    candidate: FeatureCandidate;
  }) => {
    const d = await dataset();
    const doc = d.entries.find((x) => x.publicationNumber === input.publicationNumber);
    if (!doc || doc.contentHash !== input.documentHash) throw new Error('REPOSITORY_DOCUMENT_VERSION_CONFLICT');
    if (input.candidate.extractionMode !== 'llm_candidate' || input.candidate.reviewStatus !== 'draft') {
      throw new Error('INVALID_LLM_MACHINE_STATUS');
    }
    const validation = validateFeatureCandidate(input.candidate, doc);
    if (!validation.accepted) throw new Error('FEATURE_VALIDATION_FAILED');
    const status = classify(input.candidate, validation);
    if (status === 'unparseable') return null;
    return update(async (state) => {
      const prior = Object.values(state.records).find(
        (x) =>
          x.publicationNumber === doc.publicationNumber &&
          x.documentHash === doc.contentHash &&
          x.extractionMethod === 'llm' &&
          x.provider === input.provider &&
          x.model === input.model &&
          x.promptHash === input.promptHash &&
          x.runConfigHash === input.runConfigHash
      );
      if (prior) return prior;
      const record: RepositoryRecord = {
        extractionRecordId: randomUUID(),
        publicationNumber: doc.publicationNumber,
        documentHash: doc.contentHash,
        sourceUrl: doc.sourceUrl,
        documentVersion: doc.publicationVersion,
        sourceDatasetId: `${d.name}:${d.version}`,
        featureSchemaVersion: 'patent-feature-v1',
        extractorVersion: 'llm-v1.0.0',
        extractionMethod: 'llm',
        provider: input.provider,
        model: input.model,
        promptHash: input.promptHash,
        runConfigHash: input.runConfigHash,
        createdAt: new Date().toISOString(),
        validationStatus: 'accepted',
        extractionStatus: status,
        featureStoreRecordId: null,
        candidate: structuredClone(input.candidate),
        validation
      };
      state.records[record.extractionRecordId] = record;
      return record;
    });
  };

  return { manifest, preview, runBatch, search, get, resolve, resolvePinned, indexLlm };
}
