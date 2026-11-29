import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createPatentRepositoryService } from './patent-repository.ts';
import { PilotStore } from './records.ts';
import { atomicWriteJson, withFileLock } from './file-lock.js';

export const COLLECTION_SCHEMA_VERSION = 'patent-research-collection-v1';

type Selected = {
  publicationNumber: string;
  extractionRecordId: string;
  revisionId: string | null;
};

type ManualEntry = {
  recordId: string;
  publicationNumber: string;
  sourceUrl: string | null;
  sourceHash: string;
};

type ManualRevision = {
  version: number;
  at: string;
  editor: string;
  pair: [string, string];
  notes: string;
  difference: string;
  source?: 'manual' | 'external_ai_suggestion';
  evidence: { recordId: string; section: 'claims' | 'abstract'; sourceSpan: string }[];
};

type Collection = {
  collectionId: string;
  title: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  sourceDatasetId: string;
  selectedPublications: string[];
  selectedFeatureRecords: Selected[];
  optionalNotes: string;
  manualEntries?: ManualEntry[];
  manualRevisions?: ManualRevision[];
};

type State = {
  schemaVersion: typeof COLLECTION_SCHEMA_VERSION;
  collections: Record<string, Collection>;
};

const field = (value: unknown, max: number) => {
  if (typeof value !== 'string' || value.length > max) throw new Error('INVALID_COLLECTION_FIELD');
  return value.trim();
};

const nextStamp = (previous: string) => new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();

export function createPatentCollectionService(
  options: {
    datasetPath?: string;
    featureStorePath?: string;
    repositoryStorePath?: string;
    storePath?: string;
    pilotPath?: string;
    repositoryService?: ReturnType<typeof createPatentRepositoryService>;
  } = {}
) {
  const storePath =
    options.storePath ??
    process.env.PATENT_COLLECTION_STORE ??
    fileURLToPath(new URL('../../data/patent-research-collections-v1/state.json', import.meta.url));
  const repository =
    options.repositoryService ??
    createPatentRepositoryService({
      datasetPath: options.datasetPath,
      featureStorePath: options.featureStorePath,
      storePath: options.repositoryStorePath
    });
  const pilot = new PilotStore(options.pilotPath ?? (process.env.PATENT_PILOT_DATA || 'data/pilot.json'));

  const sourceHash = (r: { sourceUrl: string | null; independentClaims: string[]; abstract: string | null }) =>
    createHash('sha256').update(JSON.stringify([r.sourceUrl, r.independentClaims, r.abstract])).digest('hex');

  const read = async (): Promise<State> => {
    try {
      const value = JSON.parse(await readFile(storePath, 'utf8')) as State;
      if (value.schemaVersion !== COLLECTION_SCHEMA_VERSION) throw new Error('COLLECTION_STORE_VERSION_CONFLICT');
      return value;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
        return { schemaVersion: COLLECTION_SCHEMA_VERSION, collections: {} };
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

  const create = async (title: unknown, description: unknown, optionalNotes: unknown = '') => {
    const name = field(title, 120);
    const desc = field(description, 2000);
    const notes = field(optionalNotes, 4000);
    if (!name) throw new Error('COLLECTION_TITLE_REQUIRED');
    const sourceDatasetId = await repository
      .manifest()
      .then((x) => x.sourceDatasetId)
      .catch((e) => {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 'registry-only';
        throw e;
      });
    return update(async (state) => {
      const now = new Date().toISOString();
      const collection: Collection = {
        collectionId: randomUUID(),
        title: name,
        description: desc,
        createdAt: now,
        updatedAt: now,
        sourceDatasetId,
        selectedPublications: [],
        selectedFeatureRecords: [],
        optionalNotes: notes
      };
      state.collections[collection.collectionId] = collection;
      return collection;
    });
  };

  const get = async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('INVALID_COLLECTION_ID');
    const collection = (await read()).collections[id];
    if (!collection) throw new Error('COLLECTION_NOT_FOUND');
    return collection;
  };

  const list = async () =>
    Object.values((await read()).collections).map((x) => ({
      collectionId: x.collectionId,
      title: x.title,
      description: x.description,
      updatedAt: x.updatedAt,
      sourceDatasetId: x.sourceDatasetId,
      count: new Set([...x.selectedPublications, ...(x.manualEntries ?? []).map((y) => y.publicationNumber)]).size
    }));

  const edit = async (
    id: unknown,
    title: unknown,
    description: unknown,
    optionalNotes: unknown,
    expectedUpdatedAt?: unknown
  ) => {
    const name = field(title, 120);
    const desc = field(description, 2000);
    const notes = field(optionalNotes, 4000);
    if (!name) throw new Error('COLLECTION_TITLE_REQUIRED');
    return update(async (state) => {
      const collection = state.collections[String(id)];
      if (!collection) throw new Error('COLLECTION_NOT_FOUND');
      if (expectedUpdatedAt !== undefined && collection.updatedAt !== expectedUpdatedAt) {
        throw new Error('COLLECTION_VERSION_CONFLICT');
      }
      collection.title = name;
      collection.description = desc;
      collection.optionalNotes = notes;
      collection.updatedAt = nextStamp(collection.updatedAt);
      return collection;
    });
  };

  const add = async (id: unknown, recordId: unknown, revisionId: unknown) => {
    const resolved = await repository.resolve(recordId, revisionId);
    const sourceDatasetId = (await repository.manifest()).sourceDatasetId;
    if (resolved.repositoryRecord.sourceDatasetId !== sourceDatasetId) {
      throw new Error('COLLECTION_SOURCE_DATASET_CONFLICT');
    }
    return update(async (state) => {
      const collection = state.collections[String(id)];
      if (!collection) throw new Error('COLLECTION_NOT_FOUND');
      if (collection.sourceDatasetId !== sourceDatasetId) throw new Error('COLLECTION_SOURCE_DATASET_CONFLICT');
      if (!collection.selectedPublications.includes(resolved.doc.publicationNumber)) {
        collection.selectedPublications.push(resolved.doc.publicationNumber);
        collection.selectedFeatureRecords.push({
          publicationNumber: resolved.doc.publicationNumber,
          extractionRecordId: resolved.recordId,
          revisionId: resolved.revisionId
        });
        collection.updatedAt = nextStamp(collection.updatedAt);
      }
      return collection;
    });
  };

  const addManual = async (id: unknown, recordId: unknown) => {
    const r = (await pilot.read()).records.find((x) => x.id === recordId);
    if (!r) throw new Error('REGISTRY_RECORD_NOT_FOUND');
    const entry: ManualEntry = {
      recordId: r.id,
      publicationNumber: r.publicationNumber,
      sourceUrl: r.sourceUrl,
      sourceHash: sourceHash(r)
    };
    return update(async (state) => {
      const c = state.collections[String(id)];
      if (!c) throw new Error('COLLECTION_NOT_FOUND');
      c.manualEntries ??= [];
      if (!c.manualEntries.some((x) => x.recordId === r.id)) {
        c.manualEntries.push(entry);
        c.updatedAt = nextStamp(c.updatedAt);
      }
      return c;
    });
  };

  const saveManual = async (id: unknown, raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new Error('INVALID_MANUAL_RESEARCH');
    const input = raw as Record<string, unknown>;
    const editor = field(input.editor, 100);
    const notes = field(input.notes, 4000);
    const difference = field(input.difference, 4000);
    const evidence = input.evidence;
    if (
      !editor ||
      !Number.isSafeInteger(input.expectedVersion) ||
      !Array.isArray(evidence) ||
      evidence.length > 12 ||
      evidence.some((x) => !x || typeof x !== 'object') ||
      ![undefined, 'manual', 'external_ai_suggestion'].includes(input.source as string | undefined)
    ) {
      throw new Error('INVALID_MANUAL_RESEARCH');
    }

    const c = await get(id);
    const existing = c.manualEntries ?? [];
    const records = (await pilot.read()).records;
    const pair = input.pair;
    if (
      !difference ||
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      pair[0] === pair[1] ||
      pair.some((x) => typeof x !== 'string' || !records.some((y) => y.id === x))
    ) {
      throw new Error('MANUAL_PAIR_REQUIRED');
    }

    const entries = [...existing];
    for (const recordId of pair) {
      const r = records.find((x) => x.id === recordId)!;
      if (!entries.some((x) => x.recordId === recordId)) {
        entries.push({
          recordId: r.id,
          publicationNumber: r.publicationNumber,
          sourceUrl: r.sourceUrl,
          sourceHash: sourceHash(r)
        });
      }
    }
    for (const entry of entries) {
      const r = records.find((x) => x.id === entry.recordId);
      if (!r || r.publicationNumber !== entry.publicationNumber || r.sourceUrl !== entry.sourceUrl || sourceHash(r) !== entry.sourceHash) {
        throw new Error('MANUAL_SOURCE_CONFLICT');
      }
    }

    const refs = (evidence as Record<string, unknown>[]).map((x) => {
      const recordId = String(x.recordId ?? '');
      const section = x.section;
      const span = String(x.sourceSpan ?? '');
      const r = records.find((y) => y.id === recordId);
      const sourceText = section === 'claims' ? r?.independentClaims.join('\n') ?? '' : r?.abstract ?? '';
      if (!r || !entries.some((y) => y.recordId === recordId) || !['claims', 'abstract'].includes(String(section)) || !span || span.length > 2000 || !sourceText.includes(span)) {
        throw new Error('MANUAL_EVIDENCE_NOT_EXACT:' + ((pair as string[]).indexOf(recordId) === 1 ? 'B' : 'A'));
      }
      return { recordId, section: section as 'claims' | 'abstract', sourceSpan: span };
    });
    if (refs.length !== 2 || new Set(refs.map((x) => x.recordId)).size !== 2 || pair.some((x) => !refs.some((y) => y.recordId === x))) {
      throw new Error('MANUAL_BOTH_SOURCES_REQUIRED');
    }

    return update(async (state) => {
      const current = state.collections[String(id)];
      if (!current) throw new Error('COLLECTION_NOT_FOUND');
      const version = current.manualRevisions?.length ?? 0;
      if (version !== input.expectedVersion || JSON.stringify(current.manualEntries ?? []) !== JSON.stringify(existing)) {
        throw new Error('MANUAL_VERSION_CONFLICT');
      }
      current.manualEntries = entries;
      current.manualRevisions ??= [];
      current.manualRevisions.push({
        version: version + 1,
        at: new Date().toISOString(),
        editor,
        pair: pair as [string, string],
        notes,
        difference,
        source: (input.source as ManualRevision['source']) ?? 'manual',
        evidence: refs
      });
      current.updatedAt = nextStamp(current.updatedAt);
      return current;
    });
  };

  const referenced = (c: Collection, publicationNumber: string) => {
    const ids = new Set((c.manualEntries ?? []).filter((x) => x.publicationNumber === publicationNumber).map((x) => x.recordId));
    return (c.manualRevisions ?? []).some((x) => x.pair.some((id) => ids.has(id)) || x.evidence.some((e) => ids.has(e.recordId)));
  };

  const checkVersion = (c: Collection, expected: unknown) => {
    if (typeof expected !== 'string' || c.updatedAt !== expected) throw new Error('COLLECTION_VERSION_CONFLICT');
  };

  const remove = async (id: unknown, publicationNumber: unknown, expectedUpdatedAt?: unknown) =>
    update(async (state) => {
      const collection = state.collections[String(id)];
      if (!collection) throw new Error('COLLECTION_NOT_FOUND');
      if (typeof publicationNumber !== 'string' || !publicationNumber) throw new Error('INVALID_PUBLICATION_NUMBER');
      if (expectedUpdatedAt !== undefined) checkVersion(collection, expectedUpdatedAt);
      if (referenced(collection, publicationNumber)) throw new Error('COLLECTION_MANUAL_HISTORY_DEPENDENCY');
      const hasFeature = collection.selectedFeatureRecords.some((x) => x.publicationNumber === publicationNumber);
      const hasManual = (collection.manualEntries ?? []).some((x) => x.publicationNumber === publicationNumber);
      if (!hasFeature && !hasManual) throw new Error('COLLECTION_PATENT_NOT_FOUND');
      collection.selectedPublications = collection.selectedPublications.filter((x) => x !== publicationNumber);
      collection.selectedFeatureRecords = collection.selectedFeatureRecords.filter((x) => x.publicationNumber !== publicationNumber);
      collection.manualEntries = collection.manualEntries?.filter((x) => x.publicationNumber !== publicationNumber);
      collection.updatedAt = nextStamp(collection.updatedAt);
      return collection;
    });

  const move = async (
    sourceId: unknown,
    targetId: unknown,
    publicationNumber: unknown,
    expectedSourceUpdatedAt: unknown,
    expectedTargetUpdatedAt: unknown
  ) =>
    update(async (state) => {
      const source = state.collections[String(sourceId)];
      const target = state.collections[String(targetId)];
      if (!source || !target) throw new Error('COLLECTION_NOT_FOUND');
      if (source === target) throw new Error('COLLECTION_SAME_TARGET');
      checkVersion(source, expectedSourceUpdatedAt);
      checkVersion(target, expectedTargetUpdatedAt);
      if (typeof publicationNumber !== 'string' || !publicationNumber) throw new Error('INVALID_PUBLICATION_NUMBER');
      if (source.sourceDatasetId !== target.sourceDatasetId) throw new Error('COLLECTION_SOURCE_DATASET_CONFLICT');
      if (referenced(source, publicationNumber)) throw new Error('COLLECTION_MANUAL_HISTORY_DEPENDENCY');
      const feature = source.selectedFeatureRecords.find((x) => x.publicationNumber === publicationNumber);
      const manual = (source.manualEntries ?? []).find((x) => x.publicationNumber === publicationNumber);
      if (!feature && !manual) throw new Error('COLLECTION_PATENT_NOT_FOUND');
      if (
        target.selectedFeatureRecords.some((x) => x.publicationNumber === publicationNumber) ||
        (target.manualEntries ?? []).some((x) => x.publicationNumber === publicationNumber)
      ) {
        throw new Error('COLLECTION_TARGET_DUPLICATE');
      }
      if (feature) {
        target.selectedFeatureRecords.push(structuredClone(feature));
        target.selectedPublications.push(publicationNumber);
        source.selectedFeatureRecords = source.selectedFeatureRecords.filter((x) => x.publicationNumber !== publicationNumber);
        source.selectedPublications = source.selectedPublications.filter((x) => x !== publicationNumber);
      }
      if (manual) {
        target.manualEntries ??= [];
        target.manualEntries.push(structuredClone(manual));
        source.manualEntries = source.manualEntries?.filter((x) => x.publicationNumber !== publicationNumber);
      }
      source.updatedAt = nextStamp(source.updatedAt);
      target.updatedAt = nextStamp(target.updatedAt);
      return { source, target };
    });

  const deleteCollection = async (id: unknown, expectedUpdatedAt: unknown) =>
    update(async (state) => {
      const collection = state.collections[String(id)];
      if (!collection) throw new Error('COLLECTION_NOT_FOUND');
      checkVersion(collection, expectedUpdatedAt);
      delete state.collections[String(id)];
      return { collectionId: id, deleted: true };
    });

  const exportCollection = async (id: unknown) => {
    const collection = await get(id);
    const featureSnapshots = await Promise.all(
      collection.selectedFeatureRecords.map(async (selected) => {
        const pinned = await repository.resolvePinned(selected.extractionRecordId, selected.revisionId);
        if (
          pinned.doc.publicationNumber !== selected.publicationNumber ||
          pinned.revisionId !== (selected.revisionId ?? null) ||
          pinned.repositoryRecord.documentHash !== pinned.doc.contentHash
        ) {
          throw new Error('COLLECTION_FEATURE_SNAPSHOT_CONFLICT');
        }
        const candidate = pinned.candidate;
        return {
          publicationNumber: selected.publicationNumber,
          featureRecordId: selected.extractionRecordId,
          revisionId: pinned.revisionId,
          documentHash: pinned.doc.contentHash,
          sourceUrl: pinned.doc.sourceUrl,
          extractionMethod: pinned.repositoryRecord.extractionMethod,
          reviewStatus: pinned.reviewStatus,
          technicalSubject: candidate.technicalSubject,
          elements: candidate.elements,
          limitations: candidate.limitations,
          relationships: candidate.relationships,
          unresolvedSpans: candidate.unresolvedSpans,
          coverage: pinned.validation.coverage
        };
      })
    );

    const lines = [
      `# ${collection.title}`,
      '',
      `Research Collection · ${collection.sourceDatasetId}`,
      '',
      collection.description,
      '',
      `Created: ${collection.createdAt}`,
      `Updated: ${collection.updatedAt}`,
      ''
    ];
    for (const x of featureSnapshots) {
      lines.push(
        `## ${x.publicationNumber}`,
        `Feature Record: ${x.featureRecordId} · Revision: ${x.revisionId ?? 'machine'}`,
        `Source: ${x.sourceUrl}`,
        `Document hash: ${x.documentHash}`,
        `Extraction: ${x.extractionMethod} · Review: ${x.reviewStatus}`,
        '',
        '### Technical subject',
        `${x.technicalSubject.type}: ${x.technicalSubject.originalText}`,
        ''
      );
      for (const [heading, items] of [
        ['Elements', x.elements],
        ['Limitations', x.limitations],
        ['Relationships', x.relationships]
      ] as const) {
        lines.push(`### ${heading}`);
        for (const item of items) {
          const label =
            'elementId' in item
              ? `${item.elementId} ${item.elementName}`
              : 'limitationId' in item
                ? `${item.limitationId} ${item.limitationType} · modifies ${item.modifiesElementId ?? 'unresolved'}`
                : `${item.relationId} ${item.fromElementId} ${item.relationType} ${item.toElementId}`;
          lines.push(
            `- ${label}: ${item.originalText}`,
            `  - Evidence: ${item.evidence.section} / ${item.evidence.locator} · ${item.evidence.sourceSpan}`
          );
        }
        if (!items.length) lines.push('- none');
        lines.push('');
      }
      lines.push('### Unresolved / needs review', ...x.unresolvedSpans.map((item) => `- ${item.sourceSpan}: ${item.reason}`));
      if (!x.unresolvedSpans.length) lines.push('- none');
      lines.push('');
    }

    const records = (await pilot.read()).records;
    const manualEntries = (collection.manualEntries ?? []).map((entry) => {
      const r = records.find((x) => x.id === entry.recordId);
      if (!r || r.publicationNumber !== entry.publicationNumber || r.sourceUrl !== entry.sourceUrl || sourceHash(r) !== entry.sourceHash) {
        throw new Error('MANUAL_SOURCE_CONFLICT');
      }
      return {
        ...entry,
        title: r.title,
        tags: r.manualTags ?? [],
        tagVersion: r.manualTagVersion ?? 0,
        tagProvenance: 'self_entered_unverified'
      };
    });
    if (manualEntries.length) {
      lines.push('## Manual registry research');
      for (const x of manualEntries) {
        lines.push(
          `- ${x.publicationNumber} · ${x.title} · ${x.tags.join(', ') || 'no tags'}`,
          `  - Source: ${x.sourceUrl ?? 'not provided'} · Source fingerprint: ${x.sourceHash} · Tags: self-entered, unverified`
        );
      }
      lines.push('');
    }

    const latest = collection.manualRevisions?.at(-1);
    if (latest) {
      lines.push(
        '## Manual comparison (not verified)',
        `Source: ${latest.source === 'external_ai_suggestion' ? 'external AI suggestion' : 'self-entered'}`,
        latest.difference,
        '',
        `Notes: ${latest.notes}`,
        `Editor (self-entered): ${latest.editor} · Revision: ${latest.version} · At: ${latest.at}`,
        ...latest.evidence.map((x) => {
          const r = records.find((y) => y.id === x.recordId);
          return `- ${r?.publicationNumber} · ${x.section} · ${x.sourceSpan} · ${r?.sourceUrl ?? 'no URL'}`;
        }),
        ''
      );
    }

    lines.push(
      '## Notes',
      collection.optionalNotes,
      '',
      'Machine candidates and exact source matches do not establish semantic correctness, patent equivalence, infringement or FTO. Research organization only; not a patent family, ownership portfolio or legal rights register.'
    );
    return {
      json: { ...collection, featureSnapshots, manualEntries, manualComparison: latest ?? null },
      markdown: lines.join('\n')
    };
  };

  return { create, get, list, edit, add, addManual, saveManual, remove, move, deleteCollection, exportCollection };
}
