import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildRequest, readModelText } from '../llm.js';
import { estimateCost, costFromUsage } from './benchmark.ts';
import { atomicWriteJson, withFileLock } from './file-lock.js';

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const model = 'grok-4.3';
const promptVersion = 'registry-summary-v1';
const maxOutputTokens = 900;

const defaultProvider = (fetchImpl) => async (prompt, key) => {
  const request = buildRequest(
    { protocol: 'responses', baseUrl: 'https://api.x.ai/v1', model, maxOutputTokens, format: 'json', reasoningEffort: 'none' },
    prompt
  );
  let response;
  try {
    response = await fetchImpl(request.url, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(45000)
    });
  } catch {
    throw Error('PROVIDER_TRANSPORT_UNKNOWN');
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw Error(
      response.status === 401 || response.status === 403
        ? 'PROVIDER_AUTH'
        : response.status === 429
          ? 'PROVIDER_RATE_LIMIT'
          : response.status >= 500
            ? 'PROVIDER_UNAVAILABLE'
            : 'PROVIDER_REJECTED'
    );
  }
  let envelope;
  try {
    envelope = await response.json();
  } catch {
    throw Error('PROVIDER_RESPONSE_UNKNOWN');
  }
  const cost = costFromUsage(envelope.usage, model);
  let rawText = '';
  let finishError = null;
  try {
    rawText = readModelText(envelope, 'responses');
  } catch (error) {
    finishError = error?.code || error?.message || 'PROVIDER_RESPONSE_INCOMPLETE';
  }
  return {
    rawText,
    usage: envelope.usage ?? null,
    costUsd: cost.usd,
    costKind: cost.kind === 'actual' ? 'actual_cost' : cost.kind === 'estimated' ? 'estimated_cost' : 'unknown',
    ...(finishError ? { finishError } : {})
  };
};

export function createSummaryLlmService({
  readRegistry,
  storePath = resolve(process.env.PATENT_SUMMARY_LLM_AUDIT_STORE || 'data/summary-llm-audit/state.json'),
  getKey = () => process.env.XAI_API_KEY,
  fetchImpl = fetch,
  provider = defaultProvider(fetchImpl),
  providerKind = 'xai',
  runCapUsd = process.env.PATENT_SUMMARY_RUN_CAP_USD ?? '.05',
  totalCapUsd = process.env.PATENT_SUMMARY_TOTAL_CAP_USD ?? '1',
  now = Date.now
} = {}) {
  const runCap = Number(runCapUsd);
  const totalCap = Number(totalCapUsd);
  if (!Number.isFinite(runCap) || runCap <= 0 || !Number.isFinite(totalCap) || totalCap <= 0 || totalCap < runCap) {
    throw Error('SUMMARY_BUDGET_CONFIG_INVALID');
  }

  let quote = null;
  let authorization = null;
  let busy = false;

  const read = async () => {
    try {
      return JSON.parse(await readFile(storePath, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 1, attempts: [] };
      throw error;
    }
  };

  const update = (fn) =>
    withFileLock(storePath, async () => {
      const state = await read();
      const result = await fn(state);
      await atomicWriteJson(storePath, state, { indent: undefined });
      return result;
    });

  const plan = async (recordId) => {
    const record = (await readRegistry()).records.find((item) => item.id === recordId);
    if (!record) throw Error('REGISTRY_RECORD_NOT_FOUND');
    const claim = record.independentClaims?.[0] ?? '';
    if (!claim.trim() && !record.abstract?.trim()) throw Error('SUMMARY_SOURCE_TEXT_MISSING');
    const input = {
      recordId: record.id,
      publicationNumber: record.publicationNumber,
      title: record.title,
      abstract: record.abstract,
      claim1: claim,
      sourceUrl: record.sourceUrl
    };
    const prompt = `${promptVersion}. Return one JSON object: {"shortName": Chinese technical title <=20 characters, "summary": Chinese summary <=80 characters, "tags": array of 1-5 Chinese technical tags, "evidence": array of exact continuous source spans from Claim 1 or abstract, "unknowns": array}. Use only the given text. Do not infer effects, applications, validity, infringement or FTO.\n${JSON.stringify(input)}`;
    const estimatedInputTokens = Buffer.byteLength(prompt, 'utf8') * 2;
    const estimatedCostUsd = estimateCost(model, estimatedInputTokens, maxOutputTokens);
    const reservedUsd = Math.max(0.01, Math.ceil(estimatedCostUsd * 2 * 1e8) / 1e8);
    return { record, input, prompt, inputHash: hash(input), promptHash: hash(prompt), estimatedInputTokens, estimatedCostUsd, reservedUsd };
  };

  const check = (state, p) => {
    if (state.version !== 1) throw Error('SUMMARY_AUDIT_VERSION_CONFLICT');
    if (state.attempts.some((a) => a.status === 'unknown' || a.status === 'reserved' || a.costKind === 'unknown')) {
      throw Error('UNKNOWN_COST_BLOCKS_NEW_REQUEST');
    }
    if (state.attempts.some((a) => a.recordId === p.record.id && a.inputHash === p.inputHash && a.status !== 'definitely_not_sent')) {
      throw Error('SUMMARY_ALREADY_ATTEMPTED');
    }
    if (p.reservedUsd > runCap) throw Error('SUMMARY_RUN_BUDGET_EXCEEDED');
    const spent = state.attempts.reduce(
      (n, a) => n + (a.costUsd ?? (a.status === 'unknown' || a.status === 'reserved' || a.costKind === 'unknown' ? a.reservedUsd : 0)),
      0
    );
    if (spent + p.reservedUsd > totalCap) throw Error('SUMMARY_TOTAL_BUDGET_EXCEEDED');
  };

  const preflight = async (recordId) => {
    const p = await plan(recordId);
    check(await read(), p);
    quote = { id: randomUUID(), expires: now() + 120000, p, keyHash: hash(getKey() ?? '') };
    authorization = null;
    return {
      quoteId: quote.id,
      model,
      promptVersion,
      recordId: p.record.id,
      publicationNumber: p.record.publicationNumber,
      inputHash: p.inputHash,
      promptHash: p.promptHash,
      sourceUrl: p.record.sourceUrl,
      materials: ['title', ...(p.input.abstract ? ['abstract'] : []), ...(p.input.claim1 ? ['Claim 1'] : [])],
      estimatedInputTokens: p.estimatedInputTokens,
      maxOutputTokens,
      estimatedCostUsd: p.estimatedCostUsd,
      reservedUsd: p.reservedUsd,
      runCapUsd: runCap,
      totalCapUsd: totalCap,
      keyConfigured: Boolean(getKey()),
      billingHardLimit: false
    };
  };

  const authorize = async (body) => {
    const q = quote;
    if (!q || body.quoteId !== q.id || body.confirmCost !== true || now() > q.expires) {
      throw Error('SUMMARY_COST_CONFIRMATION_REQUIRED');
    }
    if (!getKey()) throw Error('XAI_API_KEY_NOT_CONFIGURED');
    const p = await plan(q.p.record.id);
    if (p.inputHash !== q.p.inputHash || p.promptHash !== q.p.promptHash || hash(getKey() ?? '') !== q.keyHash) {
      throw Error('SUMMARY_INPUT_CHANGED');
    }
    check(await read(), p);
    authorization = {
      id: randomUUID(),
      nonce: randomUUID(),
      expires: Math.min(q.expires, now() + 60000),
      p,
      keyHash: q.keyHash
    };
    quote = null;
    return { authorizationId: authorization.id, requestNonce: authorization.nonce, expiresAt: authorization.expires };
  };

  const execute = async (body) => {
    const a = authorization;
    if (busy || !a || body.authorizationId !== a.id || body.requestNonce !== a.nonce || now() > a.expires) {
      throw Error('SUMMARY_ONE_TIME_AUTH_REQUIRED');
    }
    authorization = null;
    busy = true;
    try {
      const p = await plan(a.p.record.id);
      if (!getKey() || hash(getKey() ?? '') !== a.keyHash || p.inputHash !== a.p.inputHash || p.promptHash !== a.p.promptHash) {
        throw Error('SUMMARY_INPUT_CHANGED');
      }
      const attempt = await update((state) => {
        check(state, p);
        const row = {
          auditId: randomUUID(),
          recordId: p.record.id,
          publicationNumber: p.record.publicationNumber,
          model,
          promptVersion,
          inputHash: p.inputHash,
          promptHash: p.promptHash,
          reservedUsd: p.reservedUsd,
          estimatedCostUsd: p.estimatedCostUsd,
          status: 'reserved',
          startedAt: new Date(now()).toISOString(),
          costUsd: null,
          rawResponse: null,
          suggestion: null,
          errorCode: null
        };
        state.attempts.push(row);
        return row;
      });

      let response = null;
      let suggestion = null;
      let errorCode = null;
      try {
        response = await provider(p.prompt, getKey());
        if (response.finishError) throw Error(response.finishError);
        const value = JSON.parse(response.rawText);
        const exact = (span) =>
          typeof span === 'string' && span.length > 0 && (p.input.claim1.includes(span) || p.input.abstract?.includes(span));
        if (
          !value ||
          typeof value.shortName !== 'string' ||
          !value.shortName.trim() ||
          [...value.shortName].length > 20 ||
          typeof value.summary !== 'string' ||
          !value.summary.trim() ||
          [...value.summary].length > 80 ||
          !Array.isArray(value.tags) ||
          value.tags.length < 1 ||
          value.tags.length > 5 ||
          value.tags.some((tag) => typeof tag !== 'string' || !tag.trim() || [...tag].length > 30) ||
          !Array.isArray(value.evidence) ||
          !value.evidence.length ||
          value.evidence.some((span) => !exact(span))
        ) {
          throw Error('SUMMARY_OUTPUT_VALIDATION_FAILED');
        }
        suggestion = {
          shortName: value.shortName,
          summary: value.summary,
          tags: value.tags,
          evidence: value.evidence,
          unknowns: Array.isArray(value.unknowns) ? value.unknowns : []
        };
      } catch (error) {
        errorCode = error.message ?? 'SUMMARY_PROVIDER_UNKNOWN';
      }

      const definite = !response && ['PROVIDER_AUTH', 'PROVIDER_RATE_LIMIT', 'PROVIDER_REJECTED'].includes(errorCode);
      return update((state) => {
        const row = state.attempts.find((x) => x.auditId === attempt.auditId);
        Object.assign(row, {
          status: !response ? (definite ? 'provider_failed' : 'unknown') : suggestion ? 'completed' : 'validation_failed',
          finishedAt: new Date(now()).toISOString(),
          rawResponse: response?.rawText ?? null,
          suggestion,
          costUsd: providerKind === 'mock' ? 0 : (response?.costUsd ?? (definite ? 0 : null)),
          costKind: providerKind === 'mock' ? 'mock' : (response?.costKind ?? (definite ? 'actual_cost' : 'unknown')),
          usage: response?.usage ?? null,
          errorCode
        });
        return {
          auditId: row.auditId,
          status: row.status,
          suggestion: row.suggestion,
          errorCode: row.errorCode,
          costUsd: row.costUsd,
          costKind: row.costKind,
          model,
          promptVersion,
          inputHash: p.inputHash
        };
      });
    } finally {
      busy = false;
    }
  };

  const reconcile = async (body) => {
    const auditId = typeof body?.auditId === 'string' ? body.auditId.trim() : '';
    const reviewer = typeof body?.reviewer === 'string' ? body.reviewer.trim() : '';
    const note = typeof body?.note === 'string' ? body.note.trim() : '';
    const verifiedCostUsd = Number(body?.verifiedCostUsd);
    if (
      !auditId ||
      !reviewer ||
      reviewer.length > 100 ||
      !note ||
      note.length > 500 ||
      !Number.isFinite(verifiedCostUsd) ||
      verifiedCostUsd < 0 ||
      verifiedCostUsd > 100
    ) {
      throw Error('SUMMARY_RECONCILIATION_INVALID');
    }
    return update((state) => {
      const row = state.attempts.find((x) => x.auditId === auditId);
      if (!row) throw Error('SUMMARY_AUDIT_NOT_FOUND');
      if (row.status !== 'unknown' && row.status !== 'reserved' && row.costKind !== 'unknown') {
        throw Error('SUMMARY_ATTEMPT_NOT_UNKNOWN_COST');
      }
      const at = new Date(now()).toISOString();
      row.costUsd = Math.ceil(verifiedCostUsd * 1e8) / 1e8;
      row.costKind = 'actual_cost';
      if (row.status === 'unknown' || row.status === 'reserved') row.status = 'provider_failed';
      row.finishedAt ??= at;
      row.reconciliation = { reviewer, note, at, verifiedCostUsd: row.costUsd };
      return {
        auditId: row.auditId,
        status: row.status,
        costUsd: row.costUsd,
        costKind: row.costKind,
        reconciliation: row.reconciliation
      };
    });
  };

  return { preflight, authorize, execute, reconcile };
}
