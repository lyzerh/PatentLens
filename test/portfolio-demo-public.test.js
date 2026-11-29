import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildDemoEnv, buildSyntheticDemoDataset } from '../scripts/start-portfolio-demo.js';
import { validateFrozenThermalDataset } from '../src/pilot/thermal.ts';
import { createPatentFeatureService, extractRuleFeatures } from '../src/pilot/patent-features.ts';
import { compareFeatureSources, createPatentComparisonService } from '../src/pilot/patent-comparison.ts';
import { createPatentRepositoryService } from '../src/pilot/patent-repository.ts';
import { createPatentCollectionService } from '../src/pilot/patent-collections.ts';
import { withFileLock } from '../src/pilot/file-lock.js';
import { createPilotService } from '../src/pilot/service.ts';
import { createSummaryLlmService } from '../src/pilot/summary-llm.js';
import { createFeatureLlmService } from '../src/pilot/feature-llm-service.ts';
import { createXaiFeatureAdapter, DEFAULT_FEATURE_MODEL } from '../src/pilot/feature-llm-provider.ts';
import { createApp } from '../src/server.js';

test('public synthetic portfolio demo runs Rules and evidence-backed comparison without a provider', () => {
  const dataset = buildSyntheticDemoDataset();
  validateFrozenThermalDataset(dataset);
  assert.equal(dataset.entries.length, 4);
  assert.ok(dataset.entries.every(doc => doc.title.startsWith('Synthetic mock') && doc.discoveryQueries.includes('synthetic_mock_demo')));
  const [a, b] = dataset.entries.slice(0, 2).map(doc => ({ doc, candidate: extractRuleFeatures(doc), recordId: null, revisionId: null }));
  const result = compareFeatureSources(a, b);
  assert.ok(result.alignments.length > 0);
  assert.ok(result.diagnostics.every(item => item.pass));
  assert.ok(result.alignments.every(item => item.semanticSupport === 'not_assessed' && item.comparisonResult === 'undetermined'));
  assert.ok(result.limitationComparisons.some(item => item.referenceBasisA !== item.referenceBasisB));
});

test('portfolio demo environment isolates registry and summary audit stores from private data', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'patentlens-demo-env-'));
  const previousPilot = process.env.PATENT_PILOT_DATA;
  const previousSummary = process.env.PATENT_SUMMARY_LLM_AUDIT_STORE;
  try {
    const env = buildDemoEnv({
      XAI_API_KEY: 'should-be-cleared',
      PATENT_PILOT_DATA: resolve('data/pilot.json'),
      PATENT_SUMMARY_LLM_AUDIT_STORE: resolve('data/summary-llm-audit/state.json')
    }, dir);
    assert.equal(env.XAI_API_KEY, '');
    assert.equal(env.PATENT_PORT, '4323');
    for (const key of [
      'PATENT_PILOT_DATA',
      'PATENT_THERMAL_DATA',
      'PATENT_FEATURE_STORE',
      'PATENT_REPOSITORY_STORE',
      'PATENT_COMPARISON_STORE',
      'PATENT_COLLECTION_STORE',
      'PATENT_FEATURE_LLM_AUDIT_STORE',
      'PATENT_SUMMARY_LLM_AUDIT_STORE'
    ]) {
      assert.ok(env[key].startsWith(dir), `${key} must be isolated under demo dir`);
    }

    process.env.PATENT_PILOT_DATA = env.PATENT_PILOT_DATA;
    process.env.PATENT_SUMMARY_LLM_AUDIT_STORE = env.PATENT_SUMMARY_LLM_AUDIT_STORE;
    const demoRegistry = await readFile(new URL('../docs/user-guide/demo-registry.json', import.meta.url), 'utf8');
    const pilot = createPilotService({ getKey: () => undefined, fetchImpl: async () => { throw Error('EXTERNAL_FORBIDDEN'); } });
    assert.equal(pilot.store.path, env.PATENT_PILOT_DATA);
    const imported = await pilot.handle('import', { format: 'json', text: demoRegistry });
    assert.equal(imported.added, 3);
    const savedPilot = JSON.parse(await readFile(env.PATENT_PILOT_DATA, 'utf8'));
    assert.equal(savedPilot.records.length, 3);

    const summary = createSummaryLlmService({
      readRegistry: () => pilot.store.read(),
      getKey: () => 'synthetic-mock-key',
      providerKind: 'mock',
      provider: async () => ({
        rawText: JSON.stringify({
          shortName: '合成材料A',
          summary: '包含非硅树脂、增塑剂和导热填料的合成样本。',
          tags: ['合成样本'],
          evidence: ['non-silicone resin'],
          unknowns: []
        }),
        costUsd: 0.001,
        costKind: 'actual_cost',
        usage: { input_tokens: 10, output_tokens: 10 }
      })
    });
    const quote = await summary.preflight(imported.ids[0]);
    const auth = await summary.authorize({ quoteId: quote.quoteId, confirmCost: true });
    const exec = await summary.execute(auth);
    assert.equal(exec.status, 'completed');
    const savedAudit = JSON.parse(await readFile(env.PATENT_SUMMARY_LLM_AUDIT_STORE, 'utf8'));
    assert.equal(savedAudit.attempts.length, 1);
  } finally {
    if (previousPilot === undefined) delete process.env.PATENT_PILOT_DATA;
    else process.env.PATENT_PILOT_DATA = previousPilot;
    if (previousSummary === undefined) delete process.env.PATENT_SUMMARY_LLM_AUDIT_STORE;
    else process.env.PATENT_SUMMARY_LLM_AUDIT_STORE = previousSummary;
    await rm(dir, { recursive: true, force: true });
  }
});

test('pinned collections and comparisons remain exportable and reviewable after newer feature revisions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'patentlens-pinned-rev-'));
  try {
    const datasetPath = join(dir, 'dataset.json');
    const featureStorePath = join(dir, 'features.json');
    const repositoryStorePath = join(dir, 'repository.json');
    const comparisonStorePath = join(dir, 'comparisons.json');
    const collectionStorePath = join(dir, 'collections.json');
    const pilotPath = join(dir, 'pilot.json');
    await writeFile(datasetPath, JSON.stringify(buildSyntheticDemoDataset()));

    const features = createPatentFeatureService({ datasetPath, storePath: featureStorePath });
    const repository = createPatentRepositoryService({ datasetPath, featureStorePath, storePath: repositoryStorePath, featureService: features });
    const comparisons = createPatentComparisonService({ datasetPath, featureStorePath, repositoryStorePath, storePath: comparisonStorePath, featureService: features, repositoryService: repository });
    const collections = createPatentCollectionService({ datasetPath, featureStorePath, repositoryStorePath, storePath: collectionStorePath, pilotPath, repositoryService: repository });

    const batch = await repository.runBatch(['EP9000001A1', 'EP9000002A1']);
    const [recA, recB] = batch.items.map(item => item.extractionRecordId);

    const colMachine = await collections.create('Machine Pinned', 'Pinned before human review');
    await collections.add(colMachine.collectionId, recA, null);
    const savedCmp = await comparisons.create('EP9000001A1', 'EP9000002A1', { recordId: recA, revisionId: null }, { recordId: recB, revisionId: null });

    const feat = await features.load('EP9000001A1');
    const draftCandidate = structuredClone(feat.machineOutput);
    draftCandidate.reviewStatus = 'draft';
    const afterDraft = await features.saveReview('EP9000001A1', feat.recordId, 'Reviewer 1', 'draft', draftCandidate);
    const rev1 = afterDraft.revisions.at(-1).revisionId;

    const colRev1 = await collections.create('Rev1 Pinned', 'Pinned at draft revision');
    await collections.add(colRev1.collectionId, recA, rev1);

    const reviewedCandidate = structuredClone(feat.machineOutput);
    reviewedCandidate.reviewStatus = 'reviewed';
    await features.saveReview('EP9000001A1', feat.recordId, 'Reviewer 2', 'reviewed', reviewedCandidate);

    // Latest-version resolve still rejects stale revision for new operations.
    await assert.rejects(repository.resolve(recA, null), /FEATURE_REVISION_CONFLICT/);
    await assert.rejects(repository.resolvePinned(recA, 'non-existent-rev'), /FEATURE_REVISION_CONFLICT/);

    // Historical pinned snapshots remain exportable and reviewable.
    const expMachine = await collections.exportCollection(colMachine.collectionId);
    assert.equal(expMachine.json.featureSnapshots.length, 1);
    assert.equal(expMachine.json.featureSnapshots[0].revisionId, null);
    assert.equal(expMachine.json.featureSnapshots[0].reviewStatus, 'machine_generated_unreviewed');

    const expRev1 = await collections.exportCollection(colRev1.collectionId);
    assert.equal(expRev1.json.featureSnapshots[0].revisionId, rev1);
    assert.equal(expRev1.json.featureSnapshots[0].reviewStatus, 'draft');

    const reviewedCmp = await comparisons.review(savedCmp.machine.comparisonId, 'Reviewer 2', 'review_draft', savedCmp.machine.alignments, 'Pinned comparison review works', null);
    assert.equal(reviewedCmp.revisions.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('shared file lock serializes cross-instance writes and recovers dead or stale locks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'patentlens-lock-'));
  try {
    const datasetPath = join(dir, 'dataset.json');
    const featureStorePath = join(dir, 'features.json');
    await writeFile(datasetPath, JSON.stringify(buildSyntheticDemoDataset()));

    // Dead PID lock is automatically recovered.
    await writeFile(`${featureStorePath}.lock`, JSON.stringify({ pid: 99999999, createdAt: Date.now() }));
    const f1 = createPatentFeatureService({ datasetPath, storePath: featureStorePath });
    const f2 = createPatentFeatureService({ datasetPath, storePath: featureStorePath });
    const [r1, r2] = await Promise.all([f1.create('EP9000001A1', 'rules'), f2.create('EP9000002A1', 'rules')]);
    assert.equal(r1.publicationNumber, 'EP9000001A1');
    assert.equal(r2.publicationNumber, 'EP9000002A1');

    // Legacy empty stale lock recovers after staleMs threshold.
    const lockTarget = join(dir, 'legacy-lock.json');
    await writeFile(`${lockTarget}.lock`, '');
    await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
    const result = await withFileLock(lockTarget, async () => 'recovered', { staleMs: 10, retryDelayMs: 5, maxWaitMs: 500 });
    assert.equal(result, 'recovered');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pilot and thermal HTTP routes enforce loopback, same-origin and CSRF uniformly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'patentlens-session-'));
  try {
    const datasetPath = join(dir, 'dataset.json');
    await writeFile(datasetPath, JSON.stringify(buildSyntheticDemoDataset()));
    const app = createApp({
      pilotPath: join(dir, 'pilot.json'),
      thermalDatasetPath: datasetPath,
      thermalReviewPath: join(dir, 'reviews.json'),
      thermalSmokePath: join(dir, 'smoke.json'),
      getXaiKey: () => undefined,
      fetchImpl: async () => { throw Error('EXTERNAL_FORBIDDEN'); }
    });
    const invoke = ({ method = 'POST', url, headers = {}, body = '', remoteAddress = '127.0.0.1' }) => new Promise((resolveResponse, reject) => {
      const req = new EventEmitter();
      req.method = method;
      req.url = url;
      req.headers = { host: '127.0.0.1:4317', ...headers };
      req.socket = { localPort: 4317, remoteAddress };
      req[Symbol.asyncIterator] = async function* () { if (body) yield Buffer.from(body); };
      const res = new EventEmitter();
      res.headers = {};
      res.statusCode = 200;
      res.writableEnded = false;
      res.destroyed = false;
      res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
      res.writeHead = (code, hdrs = {}) => { res.statusCode = code; for (const [k, v] of Object.entries(hdrs)) res.setHeader(k, v); };
      res.end = (chunk = '') => {
        res.writableEnded = true;
        resolveResponse({ status: res.statusCode, json: JSON.parse(String(chunk || '{}')) });
      };
      try { app.emit('request', req, res); } catch (error) { reject(error); }
    });

    const csrfRes = await invoke({ method: 'GET', url: '/api/xai/settings/csrf' });
    assert.equal(csrfRes.status, 200);
    const csrf = csrfRes.json.csrfToken;
    const baseHeaders = { 'content-type': 'application/json', 'x-patent-client': 'workbench' };

    for (const route of ['/api/pilot/state', '/api/thermal/mock']) {
      // Missing Origin & CSRF -> 403
      assert.equal((await invoke({ url: route, headers: baseHeaders, body: '{}' })).status, 403, `${route} without origin/csrf`);
      // Missing CSRF -> 403
      assert.equal((await invoke({ url: route, headers: { ...baseHeaders, origin: 'http://127.0.0.1:4317' }, body: '{}' })).status, 403, `${route} without csrf`);
      // Non-loopback -> 403
      assert.equal((await invoke({ url: route, headers: { ...baseHeaders, origin: 'http://127.0.0.1:4317', 'x-patent-csrf': csrf }, body: '{}', remoteAddress: '203.0.113.10' })).status, 403, `${route} non-loopback`);
      // Valid session -> 200
      assert.equal((await invoke({ url: route, headers: { ...baseHeaders, origin: 'http://127.0.0.1:4317', 'x-patent-csrf': csrf }, body: '{}' })).status, 200, `${route} valid session`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('registry-only collections UI and manual research sync cleanly across collection switches', async () => {
  const repoJs = await readFile(new URL('../public/patent-repository.js', import.meta.url), 'utf8');
  const manualJs = await readFile(new URL('../public/manual-research.js', import.meta.url), 'utf8');
  // Collections refresh runs before thermal manifest so missing thermal dataset does not block collections.
  assert.ok(repoJs.indexOf('await refreshCollections();') < repoJs.lastIndexOf("api('patent-repository','manifest')"));
  // Opening/creating a collection dispatches sync event listened by manual-research.js, which clears fields before restoring.
  assert.match(repoJs, /patentlens:collection-sync/);
  assert.match(manualJs, /addEventListener\('patentlens:collection-sync'/);
  assert.match(manualJs, /clearFields\(\)/);
});

test('P2 regressions: feature optimistic lock, LLM usage retention, reconciliation, adoption and UI links', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'patentlens-p2-'));
  try {
    const datasetPath = join(dir, 'dataset.json');
    const featureStorePath = join(dir, 'features.json');
    const repositoryStorePath = join(dir, 'repository.json');
    const llmStorePath = join(dir, 'llm-audit.json');
    const summaryStorePath = join(dir, 'summary-audit.json');
    const dataset = buildSyntheticDemoDataset();
    await writeFile(datasetPath, JSON.stringify(dataset));

    // TD-06: feature saveReview enforces expectedRevisionId when supplied.
    const features = createPatentFeatureService({ datasetPath, storePath: featureStorePath });
    const created = await features.create('EP9000001A1', 'rules');
    const draft = structuredClone(created.machineOutput);
    draft.reviewStatus = 'draft';
    const r1 = await features.saveReview('EP9000001A1', created.recordId, 'R1', 'draft', draft, null);
    const rev1 = r1.revisions.at(-1).revisionId;
    await assert.rejects(features.saveReview('EP9000001A1', created.recordId, 'R2', 'draft', draft, null), /FEATURE_REVISION_CONFLICT/);
    const r2 = await features.saveReview('EP9000001A1', created.recordId, 'R2', 'draft', draft, rev1);
    assert.equal(r2.revisions.length, 2);

    // TD-07a: incomplete HTTP 200 response preserves usage/cost instead of locking as unknown.
    const adapter = createXaiFeatureAdapter({
      fetchImpl: async () => new Response(JSON.stringify({
        status: 'incomplete',
        model: DEFAULT_FEATURE_MODEL,
        output: [],
        usage: { input_tokens: 100, output_tokens: 50, cost_in_usd_ticks: 500000 }
      }), { status: 200 })
    });
    const incomplete = await adapter.generate({ prompt: 'synthetic', maxOutputTokens: 512, timeoutMs: 1000 }, 'synthetic-key');
    assert.equal(incomplete.finishReason, 'OUTPUT_INCOMPLETE');
    assert.equal(incomplete.costKind, 'actual_cost');
    assert.equal(incomplete.costUsd, 0.00005);

    // TD-07b: unknown cost blocks new runs until audited human reconciliation unlocks it.
    let failTransport = true;
    const llm = createFeatureLlmService({
      datasetPath,
      featureStorePath,
      repositoryStorePath,
      storePath: llmStorePath,
      getKey: () => 'synthetic-key',
      provider: {
        id: 'xai',
        model: DEFAULT_FEATURE_MODEL,
        generate: async () => {
          if (failTransport) throw new Error('PROVIDER_TRANSPORT_UNKNOWN');
          const c = extractRuleFeatures(dataset.entries[1]);
          return {
            rawText: JSON.stringify({ ...c, extractionMode: 'llm_candidate', provenance: 'xai_grok_feature_candidate_unreviewed', elements: c.elements.map(x => ({ ...x, confidenceStatus: 'llm_candidate' })) }),
            usage: { inputTokens: 100, outputTokens: 80, cachedTokens: 0, reasoningTokens: 0 },
            resolvedModel: DEFAULT_FEATURE_MODEL,
            httpStatus: 200,
            attempts: 1,
            costUsd: 0.001,
            costKind: 'actual_cost',
            responseStatus: 'completed'
          };
        }
      }
    });
    const q1 = await llm.preflight(['EP9000002A1']);
    const a1 = await llm.authorize({ quoteId: q1.quoteId, confirmCost: true });
    const failedRun = await llm.execute({ authorizationId: a1.authorizationId, requestNonce: a1.requestNonce });
    assert.equal(failedRun.unknownCosts, 1);
    await assert.rejects(llm.preflight(['EP9000003A1']), /UNKNOWN_OR_OUTSTANDING_COST_BLOCKS_NEW_RUN/);
    const reconciled = await llm.reconcile({ attemptId: failedRun.attempts[0].attemptId, reviewer: 'IP Admin', note: 'Verified $0 on xAI console', verifiedCostUsd: 0 });
    assert.equal(reconciled.costKind, 'actual_cost');
    assert.equal(reconciled.status, 'provider_failed');
    assert.equal(reconciled.reconciliation.reviewer, 'IP Admin');

    // Unlocked: another publication can now preflight & adopt Grok candidate into reviewable feature store.
    failTransport = false;
    const q2 = await llm.preflight(['EP9000003A1']);
    assert.equal(q2.requestCount, 1);

    // TD-07c: createFromCandidate adopts a validated llm_candidate for human review.
    const llmCand = {
      ...extractRuleFeatures(dataset.entries[1]),
      extractionMode: 'llm_candidate',
      provenance: 'xai_grok_feature_candidate_unreviewed',
      elements: extractRuleFeatures(dataset.entries[1]).elements.map(x => ({ ...x, confidenceStatus: 'llm_candidate' }))
    };
    const adopted = await features.createFromCandidate('EP9000002A1', llmCand);
    assert.equal(adopted.machineOutput.extractionMode, 'llm_candidate');
    const reviewedLlm = structuredClone(adopted.machineOutput);
    reviewedLlm.reviewStatus = 'reviewed';
    const savedLlmReview = await features.saveReview('EP9000002A1', adopted.recordId, 'IP Specialist', 'reviewed', reviewedLlm, null);
    assert.equal(savedLlmReview.revisions.length, 1);

    // TD-07d: summary LLM reconciliation unblocks unknown cost.
    const summarySvc = createSummaryLlmService({
      readRegistry: async () => ({
        records: [
          { id: 'rec-1', publicationNumber: 'EP9000001A1', title: 'T1', abstract: 'Abs 1', independentClaims: ['Claim 1 text'], sourceUrl: null },
          { id: 'rec-2', publicationNumber: 'EP9000002A1', title: 'T2', abstract: 'Abs 2', independentClaims: ['Claim 2 text'], sourceUrl: null }
        ]
      }),
      storePath: summaryStorePath,
      getKey: () => 'synthetic-key',
      providerKind: 'xai',
      provider: async () => { throw new Error('PROVIDER_TRANSPORT_UNKNOWN'); }
    });
    const sq = await summarySvc.preflight('rec-1');
    const sa = await summarySvc.authorize({ quoteId: sq.quoteId, confirmCost: true });
    const sr = await summarySvc.execute(sa);
    assert.equal(sr.costKind, 'unknown');
    await assert.rejects(summarySvc.preflight('rec-2'), /UNKNOWN_COST_BLOCKS_NEW_REQUEST/);
    const sRec = await summarySvc.reconcile({ auditId: sr.auditId, reviewer: 'IP Admin', note: 'Confirmed $0 billed', verifiedCostUsd: 0 });
    assert.equal(sRec.costKind, 'actual_cost');
    const sq2 = await summarySvc.preflight('rec-2');
    assert.equal(sq2.recordId, 'rec-2');

    // TD-08: verify frontend return link, full snapshot markdown, loadSequence, and single-side compare alignment.
    const featJs = await readFile(new URL('../public/patent-features.js', import.meta.url), 'utf8');
    const cmpJs = await readFile(new URL('../public/patent-compare.js', import.meta.url), 'utf8');
    assert.doesNotMatch(featJs, /\/pilot\?record=/);
    assert.match(featJs, /\/patent-library\?record=/);
    assert.match(featJs, /expectedRevisionId/);
    assert.match(featJs, /formatSnapshotMarkdown/);
    assert.match(featJs, /loadSequence/);
    assert.match(cmpJs, /alignPinnedRefs/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('TD-10: repository manifest/preview/search avoid O(N) feature loads and UI uses i18n keys', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'patentlens-td10-'));
  try {
    const datasetPath = join(dir, 'dataset.json');
    const featureStorePath = join(dir, 'features.json');
    const repositoryStorePath = join(dir, 'repository.json');
    await writeFile(datasetPath, JSON.stringify(buildSyntheticDemoDataset()));

    const baseFeatures = createPatentFeatureService({ datasetPath, storePath: featureStorePath });
    let loadCalls = 0;
    let loadAllCalls = 0;
    const trackedFeatures = {
      ...baseFeatures,
      load: async (id) => { loadCalls++; return baseFeatures.load(id); },
      loadAll: async () => { loadAllCalls++; return baseFeatures.loadAll(); }
    };
    const repo = createPatentRepositoryService({ datasetPath, featureStorePath, storePath: repositoryStorePath, featureService: trackedFeatures });
    await repo.runBatch(['EP9000001A1', 'EP9000002A1', 'EP9000003A1', 'EP9000004A1']);

    loadCalls = 0;
    loadAllCalls = 0;
    const m = await repo.manifest();
    assert.equal(m.items.length, 4);
    assert.equal(loadCalls, 0);
    assert.equal(loadAllCalls, 1);

    loadCalls = 0;
    loadAllCalls = 0;
    const p = await repo.preview(['EP9000001A1', 'EP9000002A1', 'EP9000003A1', 'EP9000004A1']);
    assert.equal(p.selected, 4);
    assert.equal(loadCalls, 0);
    assert.equal(loadAllCalls, 1);

    loadCalls = 0;
    loadAllCalls = 0;
    const s = await repo.search({});
    assert.equal(s.total, 4);
    assert.equal(loadCalls, 0);
    assert.equal(loadAllCalls, 1);

    const uxLocale = await import('../public/i18n/enterprise-ux.js');
    for (const key of ['library.aiSummaryTitle', 'library.aiPreflight', 'library.aiConfirm', 'library.aiExecute', 'library.aiAdopt']) {
      assert.ok(uxLocale.zh[key] && uxLocale.en[key], `missing i18n key ${key}`);
    }
    const featLocale = (await import('../public/i18n/features.js')).default;
    for (const key of ['features.grokNoClaim', 'features.grokNoKey', 'features.grokConfirm', 'features.grokAuthorized', 'features.grokRunning', 'features.grokOutsideDataset']) {
      assert.ok(featLocale.zh[key] && featLocale.en[key], `missing i18n key ${key}`);
    }
    const libJs = await readFile(new URL('../public/patent-library.js', import.meta.url), 'utf8');
    const featJs = await readFile(new URL('../public/patent-features.js', import.meta.url), 'utf8');
    assert.doesNotMatch(libJs, /费用预检 \/ Preflight|执行一次 \/ Execute once/);
    assert.doesNotMatch(featJs, /Server API key unavailable \/ 服务端未配置 API Key/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('R2-01/03/04: explicit single-side compare error, verify script CSRF, and /api/models uses fetchImpl', async () => {
  const cmpJs = await readFile(new URL('../public/patent-compare.js', import.meta.url), 'utf8');
  const cmpLocale = (await import('../public/i18n/compare.js')).default;
  assert.ok(cmpLocale.zh['compare.bothRecordsRequired'] && cmpLocale.en['compare.bothRecordsRequired']);
  assert.match(cmpJs, /Boolean\(a\)!==Boolean\(b\)\)throw new Error\(t\('compare\.bothRecordsRequired'\)\)/);

  const verifyJs = await readFile(new URL('../scripts/verify-research-summary-ui.js', import.meta.url), 'utf8');
  const importCalls = verifyJs.match(/fetch\('\/api\/pilot\/import'[^}]+\}/g) ?? [];
  assert.equal(importCalls.length, 3);
  for (const call of importCalls) assert.match(call, /X-Patent-CSRF/);

  let genericCalls = 0;
  let xaiCalls = 0;
  const app = createApp({
    fetchImpl: async (url) => {
      genericCalls++;
      assert.equal(url, 'https://compat.example/v1/models');
      return new Response(JSON.stringify({ data: [{ id: 'local-compat-model' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
    xaiFetchImpl: async () => {
      xaiCalls++;
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    }
  });
  const invoke = (url, body) => new Promise((resolveRes, reject) => {
    const req = new EventEmitter();
    req.method = 'POST';
    req.url = url;
    req.headers = { host: '127.0.0.1:4317', 'content-type': 'application/json', 'x-patent-client': 'workbench' };
    req.socket = { localPort: 4317, remoteAddress: '127.0.0.1' };
    req[Symbol.asyncIterator] = async function* () { yield Buffer.from(JSON.stringify(body)); };
    const res = new EventEmitter();
    res.statusCode = 200;
    res.writableEnded = false;
    res.destroyed = false;
    res.setHeader = () => {};
    res.writeHead = (code) => { res.statusCode = code; };
    res.end = (chunk = '') => { res.writableEnded = true; resolveRes({ status: res.statusCode, json: JSON.parse(String(chunk || '{}')) }); };
    try { app.emit('request', req, res); } catch (e) { reject(e); }
  });
  const modelsRes = await invoke('/api/models', { protocol: 'chat', baseUrl: 'https://compat.example/v1', apiKey: 'synthetic-compat-key' });
  assert.equal(modelsRes.status, 200);
  assert.deepEqual(modelsRes.json.models, ['local-compat-model']);
  assert.equal(genericCalls, 1);
  assert.equal(xaiCalls, 0);

  const diagRes = await invoke('/api/diagnostics', {});
  assert.equal(diagRes.status, 200);
  assert.equal(xaiCalls, 1);
});
