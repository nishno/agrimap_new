import express from 'express';
import cors from 'cors';
import path from 'path';
import http from 'http';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { registerMessagingRoutes } from './server/messagingRoutes';
import { generateSmartLocalTextAnswer, extractCleanUserQuery } from './src/services/smartLocalAiEngine.ts';
import {
  dispatchMultiProviderAi,
  getProvidersHealth,
  getRouterConfig,
  isAuthorizedRootAdminRequest,
  runCustomerFeedbackAgent,
  testSingleProvider,
  updateRouterConfig
} from './src/server/aiRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';
const isCloudRun = Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
const portFlagIndex = process.argv.indexOf('--port');
const cliPort =
  portFlagIndex !== -1 && process.argv[portFlagIndex + 1]
    ? parseInt(process.argv[portFlagIndex + 1], 10)
    : undefined;
const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : undefined;
const PORT =
  cliPort && !Number.isNaN(cliPort)
    ? cliPort
    : isCloudRun && envPort && !Number.isNaN(envPort)
      ? envPort
      : !isProduction || envPort === 8080
        ? 3000
        : envPort && !Number.isNaN(envPort)
          ? envPort
          : 3000;

// Auto-load .env.local and .env if present on disk (for GitHub local runs & self-hosted deployments)
for (const envFileName of ['.env.local', '.env']) {
  try {
    const envPath = path.join(__dirname, envFileName);
    if (fs.existsSync(envPath)) {
      const raw = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
      raw.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return;
        const match = trimmed.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)?$/);
        if (match) {
          const k = match[1];
          const v = (match[2] || '').trim().replace(/^["']|["']$/g, '');
          if (v && !process.env[k]) {
            process.env[k] = v;
          }
        }
      });
    }
  } catch (e) {}
}

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const VERTEX_EXPRESS_DEFAULT_MODEL = 'gemini-4-hydrogen';
export const VERTEX_EXPRESS_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
export const LIVE_GEMINI_MODEL = 'gemini-4-live';

export function isVertexExpressApiKey(key?: string | null): boolean {
  if (!key || typeof key !== 'string') return false;
  return key.trim().startsWith('AQ.');
}

export function cleanApiKey(input?: string | null): string {
  if (!input || typeof input !== 'string') return '';
  let k = input.trim();
  // Strip outer quotes (double, single, backtick)
  k = k.replace(/^["'`]+|["'`]+$/g, '').trim();
  // Strip common variable prefixes or authorization headers
  k = k.replace(/^(?:GEMINI_API_KEY|VITE_GEMINI_API_KEY|API_KEY|KEY)\s*[:=]\s*/i, '').trim();
  k = k.replace(/^Bearer\s+/i, '').trim();
  k = k.replace(/^["'`]+|["'`]+$/g, '').trim();
  return k;
}

export function isPlaceholderApiKey(key?: string | null): boolean {
  if (!key) return true;
  const upper = key.trim().toUpperCase();
  if (upper.length < 15) return true;
  if (
    upper.includes('MY_GEMINI') ||
    upper.includes('YOUR_API_KEY') ||
    upper.includes('YOUR_GEMINI') ||
    upper.includes('REPLACE_ME') ||
    upper.includes('PLACEHOLDER') ||
    upper === 'GEMINI_API_KEY'
  ) {
    return true;
  }
  return false;
}

export function normalizeGeminiModel(requestedModel?: string | null, isVertexExpress: boolean = false): string {
  if (isVertexExpress) {
    if (!requestedModel || typeof requestedModel !== 'string') return VERTEX_EXPRESS_DEFAULT_MODEL;
    const m = requestedModel.trim().toLowerCase();
    if (
      m.startsWith('gemini-4') ||
      m.startsWith('gemini-3.5') ||
      m.startsWith('gemini-3.8') ||
      m === 'gemini-flash-latest' ||
      m.startsWith('gemini-1.5') ||
      m.startsWith('gemini-2.0') ||
      m === 'gemini-pro'
    ) {
      return VERTEX_EXPRESS_DEFAULT_MODEL;
    }
    return requestedModel.trim();
  }
  if (!requestedModel || typeof requestedModel !== 'string') return PRIMARY_GEMINI_MODEL;
  const m = requestedModel.trim().toLowerCase();
  // Upgrade invalid/legacy models automatically to active Gemini 4 Hydrogen
  if (
    m === 'gemini-3.8-flash' ||
    m === 'gemini-flash-latest' ||
    m.startsWith('gemini-1.5') ||
    m.startsWith('gemini-2.0') ||
    m.startsWith('gemini-2.5') ||
    m.startsWith('gemini-3.0') ||
    m === 'gemini-pro'
  ) {
    return PRIMARY_GEMINI_MODEL;
  }
  return requestedModel.trim();
}

export function getModelsToTryForKey(
  requestedModel: string | null | undefined,
  useVertexExpress: boolean = false
): string[] {
  const primary = normalizeGeminiModel(requestedModel, useVertexExpress);
  const candidates = [primary, PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL];
  return Array.from(new Set(candidates));
}

export function isTransientGeminiOverload(err: any): boolean {
  const s = String(err?.message || err || '').toLowerCase();
  return (
    s.includes('500') ||
    s.includes('503') ||
    s.includes('429') ||
    s.includes('unavailable') ||
    s.includes('high demand') ||
    s.includes('overloaded') ||
    s.includes('resource_exhausted') ||
    s.includes('model_soft_timeout') ||
    s.includes('temporarily') ||
    s.includes('try again')
  );
}

const verifiedGeminiKeyModes = new Map<string, 'gemini_developer_api' | 'vertex_ai_express'>();

export function recordVerifiedKeyMode(apiKey: string | undefined, mode: 'gemini_developer_api' | 'vertex_ai_express'): void {
  const cleaned = cleanApiKey(apiKey);
  if (cleaned) {
    verifiedGeminiKeyModes.set(cleaned, mode);
  }
}

export function getPreferredKeyMode(apiKey?: string): 'gemini_developer_api' | 'vertex_ai_express' {
  const cleaned = cleanApiKey(apiKey);
  if (cleaned && verifiedGeminiKeyModes.has(cleaned)) {
    return verifiedGeminiKeyModes.get(cleaned)!;
  }
  return 'gemini_developer_api';
}

export function getModesToTryForKey(apiKey?: string): Array<'gemini_developer_api' | 'vertex_ai_express'> {
  const cleaned = cleanApiKey(apiKey);
  const verified = cleaned ? verifiedGeminiKeyModes.get(cleaned) : undefined;
  if (verified === 'gemini_developer_api') {
    return ['gemini_developer_api'];
  }
  if (verified === 'vertex_ai_express') {
    return ['vertex_ai_express', 'gemini_developer_api'];
  }
  // Modern Google AI Studio / Gemini Developer API keys can also use the "AQ." prefix.
  // Always try Gemini Developer API first so valid AI Studio keys never trigger bogus Vertex 403 errors.
  if (isVertexExpressApiKey(cleaned)) {
    return ['gemini_developer_api', 'vertex_ai_express'];
  }
  return ['gemini_developer_api'];
}

export function sanitizeGeminiConfig(model: string, config?: any): any {
  const sanitized = config && typeof config === 'object' ? { ...config } : {};
  // Gemini 4 & Helium models reject deprecated sampling parameters (temperature, topP, topK, candidateCount, thinkingBudget)
  if (model.startsWith('gemini-4') || model === 'gemini-helium') {
    delete sanitized.temperature;
    delete sanitized.topP;
    delete sanitized.topK;
    delete sanitized.candidateCount;
    if (sanitized.thinkingConfig && typeof sanitized.thinkingConfig === 'object') {
      const tc = { ...sanitized.thinkingConfig };
      delete tc.thinkingBudget;
      if (model.startsWith('gemini-4') && typeof tc.thinkingLevel === 'string' && tc.thinkingLevel.toUpperCase() === 'MINIMAL') {
        tc.thinkingLevel = 'LOW';
      }
      sanitized.thinkingConfig = Object.keys(tc).length > 0 ? tc : { thinkingLevel: 'LOW' };
    } else if (model === 'gemini-4-hydrogen') {
      sanitized.thinkingConfig = { thinkingLevel: 'LOW' };
    }
  } else if (model.startsWith('gemini-3.5')) {
    if (sanitized.thinkingConfig && typeof sanitized.thinkingConfig === 'object') {
      const tc = { ...sanitized.thinkingConfig };
      delete tc.thinkingBudget;
      if (Object.keys(tc).length > 0) {
        sanitized.thinkingConfig = tc;
      } else {
        delete sanitized.thinkingConfig;
      }
    }
  }
  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

let serverGenAI: GoogleGenAI | null = null;
let currentServerKeyUsed = '';
let serverCustomKeyOverride = '';

// Shared Local Server Token Hub & Response Cache
// Allows one farm server (or Cloud Run backend) to hold the single GEMINI_API_KEY
// and share tokens + cached answers across all connected LAN tablets/phones.
interface AiResponseCacheEntry {
  text: string;
  candidates: any[];
  groundingMetadata?: any;
  modelUsed: string;
  expiresAt: number;
}

const AI_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const AI_CACHE_MAX_ENTRIES = 200;
const aiResponseCache = new Map<string, AiResponseCacheEntry>();

const aiHubStats = {
  startedAt: new Date().toISOString(),
  totalRequestsServed: 0,
  cloudCallsSucceeded: 0,
  cloudCallsFailed: 0,
  cacheHitsSaved: 0,
  lastCloudStatusCode: null as number | null,
  lastCloudError: null as string | null,
  lastCloudModel: PRIMARY_GEMINI_MODEL,
  connectedDevices: new Map<string, number>()
};

function trackHubClient(req: express.Request): void {
  try {
    const rawIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
    const rawUa = String(req.headers['user-agent'] || 'client').slice(0, 64);
    const deviceKey = `${rawIp}::${rawUa}`;
    aiHubStats.connectedDevices.set(deviceKey, Date.now());
    // Prune devices inactive for > 30 minutes
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [k, ts] of aiHubStats.connectedDevices.entries()) {
      if (ts < cutoff) aiHubStats.connectedDevices.delete(k);
    }
  } catch {
    // non-fatal
  }
}

function hasInlineMediaPayload(contents: any): boolean {
  if (!contents) return false;
  const checkParts = (parts: any): boolean =>
    Array.isArray(parts) && parts.some((p: any) => Boolean(p?.inlineData?.data || p?.fileData?.fileUri));
  if (Array.isArray(contents)) {
    return contents.some((c: any) => checkParts(c?.parts) || Boolean(c?.inlineData?.data));
  }
  if (typeof contents === 'object') {
    return checkParts(contents.parts) || Boolean(contents.inlineData?.data);
  }
  return false;
}

function requiresStrictCloudExtraction(contents: any, config?: any): boolean {
  if (hasInlineMediaPayload(contents)) return true;
  const schemaProps = config?.responseSchema?.properties || {};
  if (
    schemaProps.lineItems ||
    schemaProps.supplierName ||
    schemaProps.diseaseName ||
    schemaProps.treatmentSuggestions ||
    schemaProps.pickers ||
    schemaProps.senderAccount ||
    schemaProps.receiverAccount ||
    (schemaProps.subject && schemaProps.condition)
  ) {
    return true;
  }
  return false;
}

function buildTextCacheKey(model: string, contents: any, config?: any): string | null {
  if (hasInlineMediaPayload(contents)) return null;
  try {
    const serialized = JSON.stringify({ model, contents, schema: config?.responseSchema || null, mime: config?.responseMimeType || null });
    if (serialized.length > 6000) return null;
    return serialized;
  } catch {
    return null;
  }
}

function getCachedAiResponse(key: string | null): AiResponseCacheEntry | null {
  if (!key) return null;
  const entry = aiResponseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    aiResponseCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedAiResponse(key: string | null, entry: Omit<AiResponseCacheEntry, 'expiresAt'>): void {
  if (!key) return;
  if (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = aiResponseCache.keys().next().value;
    if (oldestKey) aiResponseCache.delete(oldestKey);
  }
  aiResponseCache.set(key, { ...entry, expiresAt: Date.now() + AI_CACHE_TTL_MS });
}

const EXPLICIT_CUSTOM_GEMINI_ENV_NAMES = [
  'CUSTOM_GEMINI_API_KEY',
  'FREEAGRIMAP',
  'FREE_AGRIMAP',
  'FREE_GEMINI_API_KEY',
  'TOOLS_GEMINI_API_KEY',
  'GEMINI_TOOLS_API_KEY',
  'GEMINI_API_KEY_TOOLS',
  'VERTEX_API_KEY',
  'VERTEX_AI_API_KEY',
  'GOOGLE_CLOUD_API_KEY',
  'TOOLS_API_KEY',
  'TOOLS_KEY',
  'TOOLS',
  'USER_GEMINI_API_KEY',
  'NEW_GEMINI_API_KEY',
  'MY_GEMINI_API_KEY',
  'API_KEY'
];

function listAllConfiguredGeminiKeys(customKey?: string): Array<{ key: string; envVarName: string }> {
  const results: Array<{ key: string; envVarName: string }> = [];
  const seenKeys = new Set<string>();
  const pushIfValid = (raw: string | undefined, envVarName: string) => {
    const k = cleanApiKey(raw);
    if (k && !isPlaceholderApiKey(k) && !seenKeys.has(k)) {
      seenKeys.add(k);
      results.push({ key: k, envVarName });
    }
  };

  pushIfValid(customKey, 'request_header');
  pushIfValid(serverCustomKeyOverride, 'custom_runtime');

  // Build case-insensitive map of process.env so e.g. "Tools", "TOOLS", "tools" all match
  const envByLower = new Map<string, Array<{ actualName: string; rawVal: string | undefined }>>();
  for (const [envName, rawVal] of Object.entries(process.env)) {
    const lower = envName.toLowerCase();
    const list = envByLower.get(lower) || [];
    list.push({ actualName: envName, rawVal });
    envByLower.set(lower, list);
  }

  // 1. Explicit custom / "Tools" / Vertex Express secrets first (case-insensitive)
  for (const name of EXPLICIT_CUSTOM_GEMINI_ENV_NAMES) {
    const matches = envByLower.get(name.toLowerCase()) || [];
    for (const match of matches) {
      pushIfValid(match.rawVal, match.actualName);
    }
  }

  // 2. Any other user-created Gemini / Vertex Express secret starting with AIzaSy or AQ. (excluding Firebase/Maps/OAuth/legacy VITE)
  for (const [envName, rawVal] of Object.entries(process.env)) {
    if (envName === 'GEMINI_API_KEY' || envName === 'VITE_GEMINI_API_KEY') continue;
    if (/FIREBASE|MAPS|OAUTH|CLIENT|URL|MODEL|PROJECT/i.test(envName)) continue;
    const k = cleanApiKey(rawVal);
    if (
      k &&
      ((k.startsWith('AIzaSy') && k.length >= 30) || (k.startsWith('AQ.') && k.length >= 25)) &&
      !isPlaceholderApiKey(k)
    ) {
      pushIfValid(k, envName);
    }
  }

  // 3. Standard GEMINI_API_KEY next
  pushIfValid(process.env.GEMINI_API_KEY, 'GEMINI_API_KEY');

  // 4. Legacy VITE_GEMINI_API_KEY last
  pushIfValid(process.env.VITE_GEMINI_API_KEY, 'VITE_GEMINI_API_KEY');

  return results;
}

function resolveActiveServerKeyWithMeta(customKey?: string): { key: string; envVarName: string } {
  const all = listAllConfiguredGeminiKeys(customKey);
  return all[0] || { key: '', envVarName: 'none' };
}

function resolveActiveServerKey(customKey?: string): string {
  return resolveActiveServerKeyWithMeta(customKey).key;
}

function getServerGenAI(customKey?: string, useVertexExpress: boolean = false): GoogleGenAI {
  const activeKey = resolveActiveServerKey(customKey);

  if (!activeKey) {
    throw new Error('SERVER_GEMINI_KEY_MISSING');
  }

  const cacheIdentity = `${useVertexExpress ? 'vertex' : 'gemini'}:${activeKey}`;

  if (!serverGenAI || currentServerKeyUsed !== cacheIdentity) {
    serverGenAI = new GoogleGenAI({
      ...(useVertexExpress ? { vertexai: true } : {}),
      apiKey: activeKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
    currentServerKeyUsed = cacheIdentity;
  }

  return serverGenAI;
}

function getServerLiveGenAI(customKey?: string, useVertexExpress: boolean = false): GoogleGenAI {
  const activeKey = resolveActiveServerKey(customKey);
  if (!activeKey) {
    throw new Error('SERVER_GEMINI_KEY_MISSING');
  }
  return new GoogleGenAI({
    ...(useVertexExpress ? { vertexai: true } : {}),
    apiKey: activeKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

async function startServer() {
  const app = express();

  app.use(
    cors({
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-gemini-api-key',
        'x-agrimap-user-email',
        'x-agrimap-user-roles',
        'x-disable-local-ai'
      ],
      credentials: false
    })
  );
  app.use(
    express.json({
      limit: '60mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      }
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '60mb' }));

  // 1. Health & Server Status Endpoint
  app.get('/api/health', (req, res) => {
    const activeKey = resolveActiveServerKey();
    const keyMode = activeKey ? getPreferredKeyMode(activeKey) : 'none';
    const isVertex = keyMode === 'vertex_ai_express';
    res.json({
      status: 'healthy',
      time: new Date().toISOString(),
      service: 'AgriMap Pro Full-Stack Core',
      hasGeminiKey: Boolean(activeKey),
      keyMode,
      defaultModel: isVertex ? VERTEX_EXPRESS_DEFAULT_MODEL : PRIMARY_GEMINI_MODEL
    });
  });

  // 2. Gemini Status & Verification Endpoint
  app.get('/api/gemini/status', (req, res) => {
    trackHubClient(req);
    const allKeys = listAllConfiguredGeminiKeys();
    const { key: activeKey, envVarName } = allKeys[0] || { key: '', envVarName: 'none' };
    const keyMode = activeKey ? getPreferredKeyMode(activeKey) : 'none';
    const isVertex = keyMode === 'vertex_ai_express';
    const effectiveDefaultModel = isVertex ? VERTEX_EXPRESS_DEFAULT_MODEL : PRIMARY_GEMINI_MODEL;
    const effectiveFallbackModel = isVertex ? VERTEX_EXPRESS_FALLBACK_MODEL : FALLBACK_GEMINI_MODEL;
    res.json({
      ok: true,
      hasServerKey: Boolean(activeKey),
      hasActiveKey: Boolean(activeKey),
      source: serverCustomKeyOverride && !isPlaceholderApiKey(serverCustomKeyOverride)
        ? 'custom_runtime'
        : activeKey
          ? 'environment'
          : 'none',
      keySourceEnvVar: envVarName,
      keyMode,
      maskedKey: activeKey && activeKey.length >= 10 ? `${activeKey.slice(0, 6)}...${activeKey.slice(-4)}` : null,
      keyPreview: activeKey && activeKey.length >= 10 ? `${activeKey.slice(0, 6)}...${activeKey.slice(-4)}` : null,
      detectedGeminiEnvVars: allKeys.map((item) => ({
        envVarName: item.envVarName,
        keyMode: getPreferredKeyMode(item.key),
        maskedKey: item.key.length >= 10 ? `${item.key.slice(0, 6)}...${item.key.slice(-4)}` : 'short'
      })),
      defaultModel: effectiveDefaultModel,
      model: effectiveDefaultModel,
      fallbackModel: effectiveFallbackModel
    });
  });

  // 2a. Local Server Token Hub Telemetry Endpoint
  app.get('/api/gemini/hub-stats', (req, res) => {
    trackHubClient(req);
    const activeKey = resolveActiveServerKey();
    res.json({
      ok: true,
      mode: 'server-token-hub',
      startedAt: aiHubStats.startedAt,
      hasServerKey: Boolean(activeKey),
      keySource: serverCustomKeyOverride && !isPlaceholderApiKey(serverCustomKeyOverride)
        ? 'custom_runtime'
        : activeKey
          ? 'environment'
          : 'none',
      maskedKey: activeKey && activeKey.length >= 10 ? `${activeKey.slice(0, 6)}...${activeKey.slice(-4)}` : null,
      defaultModel: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL,
      activeClientsCount: Math.max(1, aiHubStats.connectedDevices.size),
      totalRequestsServed: aiHubStats.totalRequestsServed,
      cloudCallsSucceeded: aiHubStats.cloudCallsSucceeded,
      cloudCallsFailed: aiHubStats.cloudCallsFailed,
      cacheHitsSaved: aiHubStats.cacheHitsSaved,
      cachedEntriesCount: aiResponseCache.size,
      lastCloudStatusCode: aiHubStats.lastCloudStatusCode,
      lastCloudError: aiHubStats.lastCloudError,
      lastCloudModel: aiHubStats.lastCloudModel
    });
  });

  // 2b. Master Server Key Policy — API keys are strictly managed via server environment variables
  app.post('/api/gemini/key', (req, res) => {
    const authCheck = isAuthorizedRootAdminRequest(req.headers as any, req.body);
    if (!authCheck.authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Provider API keys are strictly server-managed via environment variables. Client key overrides are disabled.'
      });
    }
    return res.status(400).json({
      ok: false,
      error: 'Configure GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, and DEEPSEEK_API_KEY in server environment secrets.'
    });
  });

  // 3. Gemini Test Connection Endpoint with Comprehensive Diagnostic & Multi-Key Failover Reporting
  app.post('/api/gemini/test', async (req, res) => {
    trackHubClient(req);
    const startTime = Date.now();
    const rawKey = (req.headers['x-gemini-api-key'] as string) || req.body?.customApiKey;
    const customKey = cleanApiKey(rawKey);
    const candidates = listAllConfiguredGeminiKeys(customKey);
    const attempts: Array<{ envVarName: string; keyMode: string; maskedKey: string; error: string }> = [];

    try {
      if (candidates.length === 0) {
        throw new Error('SERVER_GEMINI_KEY_MISSING');
      }

      let firstErr: any = null;
      let firstMeta = candidates[0];

      for (const candidate of candidates) {
        const modesToTry = getModesToTryForKey(candidate.key);
        const masked = candidate.key.length >= 10 ? `${candidate.key.slice(0, 6)}...${candidate.key.slice(-4)}` : 'short';

        for (const mode of modesToTry) {
          const useVertex = mode === 'vertex_ai_express';
          const ai = getServerGenAI(candidate.key, useVertex);
          const modelsToTry = getModelsToTryForKey(undefined, useVertex);

          let succeededResult: { result: any; modelTested: string } | null = null;
          let candidateErr: any = null;

          for (let i = 0; i < modelsToTry.length; i++) {
            const modelCandidate = modelsToTry[i];
            const hasFallback = i < modelsToTry.length - 1;
            try {
              const sanitized = sanitizeGeminiConfig(modelCandidate, {});
              const apiPromise = ai.models.generateContent({
                model: modelCandidate,
                contents: "Respond with the word 'OK' to verify connection.",
                ...(sanitized ? { config: sanitized } : {})
              });
              if (hasFallback) apiPromise.catch(() => {});
              const response = hasFallback
                ? await Promise.race([
                    apiPromise,
                    new Promise<never>((_, reject) =>
                      setTimeout(() => reject(new Error('503 MODEL_SOFT_TIMEOUT_12000ms')), 12000)
                    )
                  ])
                : await apiPromise;
              succeededResult = { result: response, modelTested: modelCandidate };
              break;
            } catch (mErr: any) {
              candidateErr = mErr;
              const mMsg = String(mErr?.message || mErr || '').toLowerCase();
              const retryNextModel =
                hasFallback &&
                (mMsg.includes('404') ||
                  mMsg.includes('not found') ||
                  isTransientGeminiOverload(mErr));
              if (!retryNextModel) break;
              await new Promise((r) => setTimeout(r, 600));
            }
          }

          if (succeededResult) {
            recordVerifiedKeyMode(candidate.key, mode);
            const elapsed = Date.now() - startTime;
            aiHubStats.lastCloudStatusCode = 200;
            aiHubStats.lastCloudError = null;
            aiHubStats.lastCloudModel = succeededResult.modelTested;
            return res.json({
              success: true,
              ok: true,
              statusCode: 200,
              keySourceEnvVar: candidate.envVarName,
              keyMode: mode,
              maskedKey: masked,
              message: `Connection successful! Model ${succeededResult.modelTested} is active (${candidate.envVarName} [${mode}]: ${masked}): "${succeededResult.result.text?.trim() || 'OK'}"`,
              modelUsed: succeededResult.modelTested,
              latencyMs: elapsed,
              attempts
            });
          }

          if (!firstErr) {
            firstErr = candidateErr;
            firstMeta = candidate;
          }
          const errStr = String(candidateErr?.message || candidateErr || '');
          attempts.push({
            envVarName: candidate.envVarName,
            keyMode: mode,
            maskedKey: masked,
            error: errStr.slice(0, 260)
          });
        }
      }

      if (firstErr) {
        (firstErr as any).__failedMeta = firstMeta;
        throw firstErr;
      }
      throw new Error('SERVER_GEMINI_KEY_MISSING');
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      let cleanErrMsg = errMsg;
      try {
        const parsedJson = JSON.parse(errMsg);
        if (parsedJson?.error?.message) cleanErrMsg = String(parsedJson.error.message);
      } catch {}
      const lowerErr = errMsg.toLowerCase();
      const keyMeta = (err as any)?.__failedMeta || resolveActiveServerKeyWithMeta(customKey);
      const masked = keyMeta.key && keyMeta.key.length >= 10 ? `${keyMeta.key.slice(0, 6)}...${keyMeta.key.slice(-4)}` : 'none';
      const isApiDisabled403 =
        lowerErr.includes('has not been used in project') ||
        lowerErr.includes('it is disabled') ||
        lowerErr.includes('service_disabled');
      const isPrepayment = errMsg.includes('402') || lowerErr.includes('prepayment credits') || lowerErr.includes('prepayment');
      const isQuota = errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED');
      const isInvalid = errMsg.includes('400') || errMsg.includes('API_KEY_INVALID') || lowerErr.includes('api key not valid');
      const isMissing = errMsg.includes('SERVER_GEMINI_KEY_MISSING') || lowerErr.includes('api key must be set');
      aiHubStats.lastCloudStatusCode = isApiDisabled403 ? 403 : isPrepayment ? 402 : isQuota ? 429 : isInvalid ? 400 : isMissing ? 401 : 500;
      aiHubStats.lastCloudError = cleanErrMsg.slice(0, 240);

      if (isApiDisabled403) {
        return res.status(200).json({
          success: false,
          ok: false,
          statusCode: 403,
          errorType: 'API_DISABLED',
          keySourceEnvVar: keyMeta.envVarName,
          maskedKey: masked,
          attempts,
          title: 'Google Cloud API Disabled on Project (Code 403)',
          message: `Active server key [${keyMeta.envVarName}: ${masked}] reached Google Cloud, but the required API is disabled on that project: ${cleanErrMsg}`,
          apiKeyUrl: 'https://aistudio.google.com/apikey',
          advice: [
            'Enable the Vertex AI API (aiplatform.googleapis.com) in Google Cloud Console using the link in the error message above.',
            'Or generate a standard Google AI Studio key (starting with AIzaSy...) at https://aistudio.google.com/apikey and save it in Settings → Secrets.'
          ]
        });
      }

      if (isPrepayment) {
        return res.status(200).json({
          success: false,
          ok: false,
          statusCode: 402,
          errorType: 'PREPAYMENT_DEPLETED',
          keySourceEnvVar: keyMeta.envVarName,
          maskedKey: masked,
          attempts,
          title: 'Google Gemini Prepayment Credits Depleted (Code 402)',
          message: `Active server key [${keyMeta.envVarName}: ${masked}] was rejected with Code 402 (prepayment credits depleted on that project).`,
          billingUrl: 'https://ai.studio/projects',
          apiKeyUrl: 'https://aistudio.google.com/apikey',
          advice: [
            `Currently active secret is ${keyMeta.envVarName} (${masked}). If you created a new key in another project, save it as CUSTOM_GEMINI_API_KEY in Settings → Secrets.`,
            'Or add billing/credits to that Google Cloud project at https://ai.studio/projects.'
          ]
        });
      }

      if (isInvalid) {
        return res.status(200).json({
          success: false,
          ok: false,
          statusCode: 400,
          errorType: 'INVALID_KEY',
          keySourceEnvVar: keyMeta.envVarName,
          maskedKey: masked,
          attempts,
          title: 'Invalid Gemini API Key (Code 400)',
          message: 'Google Gemini rejected the provided API key as invalid or unauthorized. Please verify that the key was copied cleanly from https://aistudio.google.com/apikey.',
          apiKeyUrl: 'https://aistudio.google.com/apikey',
          advice: [
            'Ensure no spaces, tabs, or quotation marks were included.',
            'Check that the API key is active in your Google AI Studio project.'
          ]
        });
      }

      if (isQuota) {
        return res.status(200).json({
          success: false,
          ok: false,
          statusCode: 429,
          errorType: 'RATE_LIMIT',
          keySourceEnvVar: keyMeta.envVarName,
          maskedKey: masked,
          attempts,
          title: 'Gemini Rate Limit Exceeded (Code 429)',
          message: 'Upstream Gemini request quota or rate limit exceeded. Please wait a moment before sending more requests.',
          advice: [
            'Wait 60 seconds before retrying.',
            'Upgrade to pay-as-you-go billing in Google AI Studio to increase rate limits.'
          ]
        });
      }

      if (isMissing) {
        return res.status(200).json({
          success: false,
          ok: false,
          statusCode: 401,
          errorType: 'KEY_MISSING',
          attempts,
          title: 'No Gemini API Key Configured',
          message: 'Please paste your Gemini API key from Google AI Studio and click Save.',
          apiKeyUrl: 'https://aistudio.google.com/apikey'
        });
      }

      return res.status(200).json({
        success: false,
        ok: false,
        statusCode: 500,
        errorType: 'GATEWAY_ERROR',
        keySourceEnvVar: keyMeta.envVarName,
        maskedKey: masked,
        attempts,
        title: 'Gemini Gateway Notice',
        message: errMsg
      });
    }
  });

function extractCleanUserQuestion(contents: any): string {
  const extractFromText = (raw: string): string => {
    const trimmed = raw.trim();
    // 1. Explicit USER QUESTION: marker (used by HelpAiAssistantChat & guides)
    const uqMatch = trimmed.match(/USER QUESTION:\s*([\s\S]+)$/i);
    if (uqMatch && uqMatch[1].trim()) return uqMatch[1].trim();
    // 2. Explicit "The user says:" marker (used by GlobalAssistantPanel)
    const saysMatch =
      trimmed.match(/The user says:\s*"([^"]+)"/i) ||
      trimmed.match(/The user says:\s*([^\n\r]+)/i);
    if (saysMatch && saysMatch[1].trim()) return saysMatch[1].trim();
    // 3. Explicit "Question:" or "Prompt:" at end
    const qMatch = trimmed.match(/(?:^|\n)(?:Question|Query|შეკითხვა):\s*([\s\S]+)$/i);
    if (qMatch && qMatch[1].trim()) return qMatch[1].trim();
    return trimmed;
  };

  if (typeof contents === 'string') {
    return extractFromText(contents);
  }
  if (Array.isArray(contents)) {
    // Prefer the last user turn if structured as [{role, parts}]
    for (let i = contents.length - 1; i >= 0; i--) {
      const entry = contents[i];
      if (typeof entry === 'string' && entry.trim()) {
        return extractFromText(entry);
      }
      if (entry && Array.isArray(entry.parts)) {
        const texts = entry.parts.map((p: any) => (typeof p === 'string' ? p : p?.text || '')).filter(Boolean);
        if (texts.length > 0) {
          return extractFromText(texts.join(' '));
        }
      }
    }
  }
  if (contents && typeof contents === 'object' && Array.isArray(contents.parts)) {
    const texts = contents.parts.map((p: any) => p?.text || '').filter(Boolean);
    if (texts.length > 0) return extractFromText(texts.join(' '));
  }
  return '';
}

function synthesizeServerAutonomousResponse(contents: any, config?: any): { text: string; candidates: any[] } {
  const schemaProps = config?.responseSchema?.properties || {};
  const userQuery = extractCleanUserQuestion(contents);
  const queryLower = userQuery.toLowerCase();
  const isKa = /[\u10A0-\u10FF]/.test(userQuery);

  // Agribusiness Market Feasibility schema (text-only planning guidance)
  if (schemaProps.analysis && (schemaProps.sources || schemaProps.analysis?.properties?.topLocations)) {
    const bizData = {
      analysis: {
        summary: `Regional agricultural feasibility overview for: "${userQuery || 'Agribusiness Venture'}". Note: Live Google Search market pricing requires active Cloud Gemini credits; below are regional baseline corridors.`,
        topLocations: ["Georgia (Imereti / Samegrelo / Guria)", "Eastern Europe (EU Export Corridors)", "Middle East Logistics Corridors"],
        keyCompanies: ["Georgian Berry Producers Association", "GlobalG.A.P. Certified Logistics Hubs", "Cold Storage Aggregators"],
        marketInsights: {
          profitability: "Typical 30-45% gross operating margins when cold-chain triage and calibrated weigh stations are maintained.",
          statistics: "Regional export-grade fruit channels depend on seasonal EU/Gulf pricing windows."
        },
        potentialBuyers: ["Export Supermarket Chains", "Domestic Wholesale & Retail", "Direct IQF Freezing Processors"]
      },
      sources: [],
      isAutonomousFallback: true
    };
    const text = JSON.stringify(bizData);
    return { text, candidates: [{ content: { parts: [{ text }] } }] };
  }

  // Weather and Microclimate general text advice
  if (queryLower.includes('weather') || queryLower.includes('ამინდ') || queryLower.includes('forecast') || queryLower.includes('ტემპერატურ') || queryLower.includes('temperature') || queryLower.includes('frost')) {
    const weatherText = isKa
      ? `🌤️ **AgriMap მიკროკლიმატის და ამინდის აგრონომიული გზამკვლევი**:\n\n` +
        `1. **ტემპერატურული რეჟიმი & ვეგეტაცია**:\n` +
        `   - აქტიური ვეგეტაციის პერიოდში კენკროვანი და ხეხილოვანი კულტურებისთვის ოპტიმალურია +18°C .. +24°C.\n` +
        `   - ზამთრის სიცივის საათები (>1100 სთ <7.2°C) დასავლეთ საქართველოში აკმაყოფილებს მაღალბუჩქოვანი ლურჯი მოცვის (Duke, Legacy, Draper) მოთხოვნებს.\n\n` +
        `2. **ტენიანობა და სოკოვანი დაავადებების რისკი (Botrytis / Anthracnose)**:\n` +
        `   - თუ ფარდობითი ტენიანობა 75%-ზე მაღალია 6 საათზე მეტხანს, რეკომენდებულია პრევენციული დამუშავება აგრონომის დანიშნულებით.\n\n` +
        `3. **სენსორების კონტროლი**:\n` +
        `   - რეკომენდებულია LoRaWAN ტემპერატურის/ტენიანობის სენსორების განთავსება რიგებში 1.5მ სიმაღლეზე.`
      : `🌤️ **AgriMap Microclimate & Weather Agronomic Guidance**:\n\n` +
        `1. **Thermal Phenology & Vegetation**:\n` +
        `   - Optimal active canopy transpiration range is +18°C to +24°C.\n` +
        `   - Regional winter chill units (>1,100 hours <7.2°C) support highbush blueberry cultivars (Duke, Draper, Legacy).\n\n` +
        `2. **Humidity & Fungal Risk**:\n` +
        `   - Prolonged leaf wetness (>6 hours at RH >75%) elevates Botrytis and Anthracnose pressure; consult your agronomist for preventive sprays.\n\n` +
        `3. **Sensor Telemetry**:\n` +
        `   - Position waterproof canopy temperature/humidity probes at 1.5m height for localized frost and irrigation alerts.`;
    
    if (schemaProps.text) {
      const text = JSON.stringify({ text: weatherText, action: { type: 'none' } });
      return { text, candidates: [{ content: { parts: [{ text }] } }] };
    }
    return { text: weatherText, candidates: [{ content: { parts: [{ text: weatherText }] } }] };
  }

  // Conversational AI Assistant / Navigator (Structured { text, action } Schema or plain text)
  const isAssistantSchema = Boolean(schemaProps.text && (schemaProps.action || config?.responseMimeType === 'application/json'));
  const cleanQuery = extractCleanUserQuery(contents) || userQuery;
  const smart = generateSmartLocalTextAnswer(cleanQuery);
  const responseText = smart.text;
  const action: any = smart.action || { type: 'none' };

  if (isAssistantSchema) {
    const text = JSON.stringify({ text: responseText, action });
    return { text, candidates: [{ content: { parts: [{ text }] } }] };
  }

  return { text: responseText, candidates: [{ content: { parts: [{ text: responseText }] } }] };
}

  // 3b. Multi-Provider AI Router Configuration & Health Endpoints (Master Keys stay strictly server-side)
  app.get('/api/ai/router/config', (req, res) => {
    trackHubClient(req);
    const authCheck = isAuthorizedRootAdminRequest(req.headers as any);
    return res.json({
      ok: true,
      config: getRouterConfig(),
      providers: getProvidersHealth(authCheck.authorized),
      hubStats: {
        totalRequestsServed: aiHubStats.totalRequestsServed,
        cloudCallsSucceeded: aiHubStats.cloudCallsSucceeded,
        cloudCallsFailed: aiHubStats.cloudCallsFailed,
        cacheHitsSaved: aiHubStats.cacheHitsSaved
      }
    });
  });

  app.post('/api/ai/router/config', (req, res) => {
    const authCheck = isAuthorizedRootAdminRequest(req.headers as any, req.body);
    if (!authCheck.authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Root Super Admin privilege (giorgi.nishno@gmail.com or giorgi@agrimap.pro) is required to modify AI Router configuration.'
      });
    }
    const updated = updateRouterConfig(req.body?.config || req.body || {}, authCheck.email);
    aiResponseCache.clear();
    return res.json({
      ok: true,
      config: updated,
      providers: getProvidersHealth(true)
    });
  });

  // Direct per-provider live diagnostic test (NO fallback masking) — Root Super Admin only
  app.post('/api/ai/router/test-provider', async (req, res) => {
    trackHubClient(req);
    const authCheck = isAuthorizedRootAdminRequest(req.headers as any, req.body);
    if (!authCheck.authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Root Super Admin privilege (giorgi.nishno@gmail.com or giorgi@agrimap.pro) is required to run direct provider diagnostics.'
      });
    }

    const validProviders = ['gemini', 'anthropic', 'openai', 'deepseek', 'ollama'] as const;
    const requestedProvider = String(req.body?.provider || '').trim().toLowerCase();
    if (!(validProviders as readonly string[]).includes(requestedProvider)) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid provider. Expected one of: gemini, anthropic, openai, deepseek, ollama.'
      });
    }

    const ollamaUrl = typeof req.body?.ollamaUrl === 'string' ? req.body.ollamaUrl : undefined;
    const ollamaModel = typeof req.body?.ollamaModel === 'string' ? req.body.ollamaModel : undefined;

    const diagnostic = await testSingleProvider({
      provider: requestedProvider as any,
      ollamaUrl,
      ollamaModel,
      geminiRunner: async (modelApi, contents) => {
        const candidates = listAllConfiguredGeminiKeys();
        if (candidates.length === 0) throw new Error('SERVER_GEMINI_KEY_MISSING');
        let lastErr: any = null;
        for (const candidate of candidates) {
          for (const mode of getModesToTryForKey(candidate.key)) {
            const useVertex = mode === 'vertex_ai_express';
            const ai = getServerGenAI(candidate.key, useVertex);
            const modelsToTry = getModelsToTryForKey(modelApi, useVertex);
            for (let i = 0; i < modelsToTry.length; i++) {
              const m = modelsToTry[i];
              try {
                const response = await ai.models.generateContent({
                  model: m,
                  contents
                });
                return { text: response.text || 'OK', modelUsed: m };
              } catch (err: any) {
                lastErr = err;
                const msg = err?.message || String(err);
                if (!(i < modelsToTry.length - 1 && (msg.includes('404') || msg.toLowerCase().includes('not found')))) {
                  break;
                }
              }
            }
          }
        }
        throw lastErr;
      }
    });

    return res.json({
      ...diagnostic,
      providers: getProvidersHealth(true)
    });
  });

  app.post('/api/ai/router/test', async (req, res) => {
    trackHubClient(req);
    const taskCategory = req.body?.taskCategory || 'daily_assistant';
    const preferOllama = Boolean(req.body?.preferOllama);
    const ollamaUrl = typeof req.body?.ollamaUrl === 'string' ? req.body.ollamaUrl : undefined;
    const ollamaModel = typeof req.body?.ollamaModel === 'string' ? req.body.ollamaModel : undefined;
    const startTs = Date.now();

    try {
      const result = await dispatchMultiProviderAi({
        taskCategory,
        contents: 'Respond concisely with "Router Active" and 1 short agronomic tip in Georgian.',
        preferOllama,
        ollamaUrl,
        ollamaModel,
        geminiRunner: async (modelApi, contents, config) => {
          const candidates = listAllConfiguredGeminiKeys();
          if (candidates.length === 0) throw new Error('SERVER_GEMINI_KEY_MISSING');
          let lastErr: any = null;
          for (const candidate of candidates) {
            for (const mode of getModesToTryForKey(candidate.key)) {
              const useVertex = mode === 'vertex_ai_express';
              const ai = getServerGenAI(candidate.key, useVertex);
              const modelsToTry = getModelsToTryForKey(modelApi, useVertex);
              for (let i = 0; i < modelsToTry.length; i++) {
                const m = modelsToTry[i];
                try {
                  const response = await ai.models.generateContent({
                    model: m,
                    contents,
                    ...(config ? { config: sanitizeGeminiConfig(m, config) } : {})
                  });
                  return { text: response.text || 'Router Active', candidates: response.candidates, modelUsed: m };
                } catch (err: any) {
                  lastErr = err;
                  const msg = err?.message || String(err);
                  if (!(i < modelsToTry.length - 1 && (msg.includes('404') || msg.toLowerCase().includes('not found') || msg.includes('429')))) {
                    break;
                  }
                }
              }
            }
          }
          throw lastErr;
        }
      });

      return res.json({
        ok: true,
        latencyMs: Date.now() - startTs,
        providerUsed: result.providerUsed,
        modelUsed: result.modelUsed,
        routingMode: result.routingMode,
        taskCategory: result.taskCategory,
        billing: result.billing,
        preview: (result.text || '').slice(0, 220)
      });
    } catch (err: any) {
      return res.status(200).json({
        ok: false,
        latencyMs: Date.now() - startTs,
        error: err?.message || 'Router test failed',
        providers: getProvidersHealth()
      });
    }
  });

  // 3c. Customer Feedback Agent (FREE System Service — 0 credits deducted)
  app.post('/api/ai/feedback-agent', async (req, res) => {
    trackHubClient(req);
    const mode = req.body?.mode === 'generate_report' ? 'generate_report' : 'chat';
    const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-16) : [];
    const context = req.body?.context || {};
    const language = req.body?.language === 'en' ? 'en' : 'ka';

    const feedbackGeminiRunner = async (
      promptText: string,
      callConfig?: any
    ): Promise<{ text: string; modelUsed: string }> => {
      const allCandidateKeys = listAllConfiguredGeminiKeys();
      if (allCandidateKeys.length === 0) {
        throw new Error('SERVER_GEMINI_KEY_MISSING');
      }
      let primaryErr: any = null;
      let fallbackErr: any = null;
      for (const candidate of allCandidateKeys) {
        for (const keyMode of getModesToTryForKey(candidate.key)) {
          const useVertex = keyMode === 'vertex_ai_express';
          const ai = getServerGenAI(candidate.key, useVertex);
          const modelsToTry = getModelsToTryForKey(PRIMARY_GEMINI_MODEL, useVertex);
          for (let i = 0; i < modelsToTry.length; i++) {
            const candidateModel = modelsToTry[i];
            const hasFallback = i < modelsToTry.length - 1;
            try {
              const sanitized = sanitizeGeminiConfig(candidateModel, callConfig);
              const apiPromise = ai.models.generateContent({
                model: candidateModel,
                contents: promptText,
                ...(sanitized ? { config: sanitized } : {})
              });
              if (hasFallback) apiPromise.catch(() => {});
              const response = hasFallback
                ? await Promise.race([
                    apiPromise,
                    new Promise<never>((_, reject) =>
                      setTimeout(() => reject(new Error('503 MODEL_SOFT_TIMEOUT_45000ms')), 45000)
                    )
                  ])
                : await apiPromise;
              if (response?.text?.trim()) {
                recordVerifiedKeyMode(candidate.key, keyMode);
                aiHubStats.cloudCallsSucceeded += 1;
                aiHubStats.lastCloudStatusCode = 200;
                aiHubStats.lastCloudError = null;
                aiHubStats.lastCloudModel = candidateModel;
                return { text: response.text.trim(), modelUsed: candidateModel };
              }
            } catch (err: any) {
              if (!useVertex && !primaryErr) primaryErr = err;
              if (!fallbackErr) fallbackErr = err;
            }
          }
        }
      }
      throw primaryErr || fallbackErr || new Error('Cloud Gemini unavailable for Feedback Agent');
    };

    try {
      const result = await runCustomerFeedbackAgent({
        mode,
        messages,
        context,
        language,
        geminiClient: null,
        geminiRunner: feedbackGeminiRunner
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Feedback agent error',
        creditsDeducted: 0,
        isFreeSystemService: true
      });
    }
  });

  // 3d. AgrimapAi Agents (10-Agent External Dev Platform) Bridge API
  const AGENTS_BRIDGE_STORE_PATH = path.join(os.tmpdir(), 'agrimap-agents-bridge-v1.json');

  interface AgentsBridgeStore {
    webhookUrl: string;
    targetAgent: string;
    autoForward: boolean;
    updatedAt?: string;
    tickets: any[];
  }

  const readAgentsBridgeStore = (): AgentsBridgeStore => {
    const envWebhook = (process.env.AGRIMAP_AGENTS_WEBHOOK_URL || '').trim();
    const envAgent = (process.env.AGRIMAP_AGENTS_TARGET_AGENT || 'feedback_triage_agent').trim();
    let parsed: Partial<AgentsBridgeStore> = {};
    try {
      if (fs.existsSync(AGENTS_BRIDGE_STORE_PATH)) {
        parsed = JSON.parse(fs.readFileSync(AGENTS_BRIDGE_STORE_PATH, 'utf-8'));
      }
    } catch {
      parsed = {};
    }
    return {
      webhookUrl: typeof parsed.webhookUrl === 'string' && parsed.webhookUrl.trim() ? parsed.webhookUrl.trim() : envWebhook,
      targetAgent: typeof parsed.targetAgent === 'string' && parsed.targetAgent.trim() ? parsed.targetAgent.trim() : envAgent,
      autoForward: typeof parsed.autoForward === 'boolean' ? parsed.autoForward : true,
      updatedAt: parsed.updatedAt,
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : []
    };
  };

  const writeAgentsBridgeStore = (store: AgentsBridgeStore) => {
    try {
      fs.writeFileSync(
        AGENTS_BRIDGE_STORE_PATH,
        JSON.stringify({ ...store, tickets: store.tickets.slice(0, 200) }, null, 2),
        'utf-8'
      );
    } catch (err) {
      console.warn('[AgentsBridge] Failed to persist bridge store:', err);
    }
  };

  const validateSafeWebhookUrl = (rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return { ok: false, error: 'Webhook URL is empty.' };
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, error: 'Invalid URL format. Use https://... or http://...' };
    }
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return { ok: false, error: 'Only http:// and https:// webhook URLs are allowed.' };
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isPrivateOrLoopback =
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      host === 'metadata.google.internal' ||
      host === 'metadata' ||
      host === '100.100.100.200';
    if (isPrivateOrLoopback) {
      return { ok: false, error: 'Blocked internal, loopback, or private network host for security.' };
    }
    return { ok: true, url: parsed };
  };

  const postTicketToExternalAgents = async (
    ticket: any,
    webhookUrl: string,
    targetAgent: string
  ): Promise<{ ok: boolean; bridgeState: any; message: string; remoteBody?: any }> => {
    const nowIso = new Date().toISOString();
    const check = validateSafeWebhookUrl(webhookUrl);
    if ('error' in check) {
      return {
        ok: false,
        bridgeState: {
          status: 'queued',
          targetAgent,
          lastError: check.error
        },
        message: 'AgrimapAi Agents Webhook URL is not configured yet. Ticket is saved & queued in Feedback AI Agent Hub (you can also poll GET /api/ai/agents-bridge/tickets).'
      };
    }

    const apiKey = (process.env.AGRIMAP_AGENTS_API_KEY || '').trim();
    const payload = {
      source: 'agrimap.pro',
      platform: 'AgriMap Pro',
      targetPlatform: 'AgrimapAi Agents',
      targetAgent: targetAgent || 'feedback_triage_agent',
      dispatchedAt: nowIso,
      ticket
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const upstream = await fetch(check.url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AgriMap-Pro-Feedback-Bridge/1.0',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}`, 'x-agrimap-bridge-key': apiKey } : {})
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);

      const rawText = await upstream.text();
      let remoteBody: any = rawText;
      try {
        remoteBody = JSON.parse(rawText);
      } catch {
        // keep text
      }

      if (upstream.ok) {
        return {
          ok: true,
          bridgeState: {
            status: 'dispatched',
            targetAgent,
            dispatchedAt: nowIso,
            httpStatus: upstream.status,
            remoteTicketId: typeof remoteBody === 'object' ? remoteBody?.id || remoteBody?.ticketId : undefined
          },
          message: `Ticket dispatched to AgrimapAi Agents (HTTP ${upstream.status}).`,
          remoteBody
        };
      }

      return {
        ok: false,
        bridgeState: {
          status: 'failed',
          targetAgent,
          dispatchedAt: nowIso,
          httpStatus: upstream.status,
          lastError: `HTTP ${upstream.status}`
        },
        message: `AgrimapAi Agents webhook returned HTTP ${upstream.status}.`,
        remoteBody
      };
    } catch (err: any) {
      const errMsg = err?.name === 'AbortError' ? 'Request timed out (12s)' : err?.message || 'Network error';
      return {
        ok: false,
        bridgeState: {
          status: 'failed',
          targetAgent,
          dispatchedAt: nowIso,
          lastError: errMsg
        },
        message: `Failed to reach AgrimapAi Agents webhook: ${errMsg}`
      };
    }
  };

  app.get('/api/ai/agents-bridge/config', (_req, res) => {
    const store = readAgentsBridgeStore();
    const envWebhook = (process.env.AGRIMAP_AGENTS_WEBHOOK_URL || '').trim();
    const hasApiKeyConfigured = Boolean((process.env.AGRIMAP_AGENTS_API_KEY || '').trim());
    const source = store.webhookUrl
      ? envWebhook && store.webhookUrl === envWebhook
        ? 'env'
        : 'runtime'
      : 'unconfigured';
    return res.json({
      ok: true,
      config: {
        webhookUrl: store.webhookUrl,
        targetAgent: store.targetAgent,
        autoForward: store.autoForward,
        hasApiKeyConfigured,
        source,
        pullEndpointPath: '/api/ai/agents-bridge/tickets',
        updatedAt: store.updatedAt
      }
    });
  });

  app.post('/api/ai/agents-bridge/config', (req, res) => {
    const store = readAgentsBridgeStore();
    const nextUrl = typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl.trim() : store.webhookUrl;
    if (nextUrl) {
      const check = validateSafeWebhookUrl(nextUrl);
      if ('error' in check) {
        return res.status(400).json({ ok: false, error: check.error });
      }
    }
    const nextAgent =
      typeof req.body?.targetAgent === 'string' && req.body.targetAgent.trim()
        ? req.body.targetAgent.trim().slice(0, 80)
        : store.targetAgent;
    const nextAutoForward = typeof req.body?.autoForward === 'boolean' ? req.body.autoForward : store.autoForward;

    const updated: AgentsBridgeStore = {
      ...store,
      webhookUrl: nextUrl,
      targetAgent: nextAgent,
      autoForward: nextAutoForward,
      updatedAt: new Date().toISOString()
    };
    writeAgentsBridgeStore(updated);
    return res.json({
      ok: true,
      config: {
        webhookUrl: updated.webhookUrl,
        targetAgent: updated.targetAgent,
        autoForward: updated.autoForward,
        hasApiKeyConfigured: Boolean((process.env.AGRIMAP_AGENTS_API_KEY || '').trim()),
        source: updated.webhookUrl ? 'runtime' : 'unconfigured',
        pullEndpointPath: '/api/ai/agents-bridge/tickets',
        updatedAt: updated.updatedAt
      }
    });
  });

  app.post('/api/ai/agents-bridge/test', async (req, res) => {
    const store = readAgentsBridgeStore();
    const targetUrl = typeof req.body?.webhookUrl === 'string' && req.body.webhookUrl.trim()
      ? req.body.webhookUrl.trim()
      : store.webhookUrl;
    const check = validateSafeWebhookUrl(targetUrl);
    if ('error' in check) {
      return res.status(400).json({ ok: false, statusCode: 400, message: check.error });
    }
    const apiKey = (process.env.AGRIMAP_AGENTS_API_KEY || '').trim();
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const upstream = await fetch(check.url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AgriMap-Pro-Feedback-Bridge/1.0',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}`, 'x-agrimap-bridge-key': apiKey } : {})
        },
        body: JSON.stringify({
          event: 'agrimap_bridge_ping',
          source: 'agrimap.pro',
          targetAgent: store.targetAgent,
          timestamp: new Date().toISOString()
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - started;
      return res.json({
        ok: upstream.ok,
        statusCode: upstream.status,
        latencyMs,
        message: upstream.ok
          ? 'Webhook endpoint responded successfully.'
          : `Endpoint reached, returned HTTP ${upstream.status}.`
      });
    } catch (err: any) {
      return res.json({
        ok: false,
        statusCode: 0,
        latencyMs: Date.now() - started,
        message: err?.name === 'AbortError' ? 'Connection timed out (10s).' : err?.message || 'Could not reach webhook URL.'
      });
    }
  });

  app.get('/api/ai/agents-bridge/tickets', (req, res) => {
    const configuredKey = (process.env.AGRIMAP_AGENTS_API_KEY || '').trim();
    const providedKey =
      (req.headers['x-agrimap-bridge-key'] as string) ||
      ((req.headers.authorization || '').startsWith('Bearer ')
        ? (req.headers.authorization || '').slice(7).trim()
        : '');
    const isExternalClient = Boolean(req.headers['x-agrimap-bridge-key'] || req.headers.authorization);
    if (configuredKey && isExternalClient && providedKey !== configuredKey) {
      return res.status(401).json({ ok: false, error: 'Invalid AgrimapAi Agents bridge API key.' });
    }
    const store = readAgentsBridgeStore();
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;
    const tickets = statusFilter
      ? store.tickets.filter((t) => t?.status === statusFilter)
      : store.tickets;
    return res.json({
      ok: true,
      count: tickets.length,
      targetAgent: store.targetAgent,
      tickets
    });
  });

  app.post('/api/ai/agents-bridge/ingest', async (req, res) => {
    const ticket = req.body?.ticket;
    if (!ticket || typeof ticket.id !== 'string' || !ticket.id.trim()) {
      return res.status(400).json({ ok: false, error: 'Missing ticket payload with valid id.' });
    }
    const store = readAgentsBridgeStore();
    let bridgeState: any = ticket.agentsBridge || {
      status: 'queued',
      targetAgent: store.targetAgent
    };

    if (store.autoForward && store.webhookUrl) {
      const dispatchRes = await postTicketToExternalAgents(ticket, store.webhookUrl, store.targetAgent);
      bridgeState = dispatchRes.bridgeState;
    }

    const enriched = { ...ticket, agentsBridge: bridgeState };
    const nextTickets = [enriched, ...store.tickets.filter((t) => t?.id !== ticket.id)].slice(0, 200);
    writeAgentsBridgeStore({ ...store, tickets: nextTickets });
    return res.json({ ok: true, bridgeState, ticket: enriched });
  });

  app.post('/api/ai/agents-bridge/dispatch', async (req, res) => {
    const ticket = req.body?.ticket;
    if (!ticket || typeof ticket.id !== 'string' || !ticket.id.trim()) {
      return res.status(400).json({ ok: false, error: 'Missing ticket payload.' });
    }
    const store = readAgentsBridgeStore();
    const targetAgent =
      typeof req.body?.targetAgent === 'string' && req.body.targetAgent.trim()
        ? req.body.targetAgent.trim()
        : store.targetAgent;

    const result = await postTicketToExternalAgents(ticket, store.webhookUrl, targetAgent);
    const enriched = { ...ticket, agentsBridge: result.bridgeState };
    const nextTickets = [enriched, ...store.tickets.filter((t) => t?.id !== ticket.id)].slice(0, 200);
    writeAgentsBridgeStore({ ...store, tickets: nextTickets });

    return res.json({
      ok: result.ok,
      bridgeState: result.bridgeState,
      message: result.message,
      remoteBody: result.remoteBody
    });
  });

  app.patch('/api/ai/agents-bridge/tickets/:id', (req, res) => {
    const ticketId = req.params.id;
    const status = req.body?.status;
    if (!['open', 'in_review', 'resolved'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'Status must be open, in_review, or resolved.' });
    }
    const store = readAgentsBridgeStore();
    const nowIso = new Date().toISOString();
    let found = false;
    const nextTickets = store.tickets.map((t) => {
      if (t?.id !== ticketId) return t;
      found = true;
      return {
        ...t,
        status,
        updatedAt: nowIso,
        resolvedBy: req.body?.resolvedBy || t.resolvedBy
      };
    });
    if (found) {
      writeAgentsBridgeStore({ ...store, tickets: nextTickets });
    }
    return res.json({ ok: true, updated: found, id: ticketId, status });
  });

  // 4. Primary Multi-Provider AI Gateway Proxy (Shared Server Token Hub + Automatic Fallback + Cache)
  app.post('/api/gemini/call', async (req, res) => {
    trackHubClient(req);
    aiHubStats.totalRequestsServed += 1;

    const { contents, config, model, taskCategory, preferOllama, ollamaUrl, ollamaModel } = req.body || {};
    const rawCustomKey = (req.headers['x-gemini-api-key'] as string) || req.body?.customApiKey;
    const customKey = cleanApiKey(rawCustomKey);

    if (!contents) {
      return res.status(400).json({ success: false, error: 'Missing contents parameter' });
    }

    const targetModel = normalizeGeminiModel(model);
    const strictCloudOnly = requiresStrictCloudExtraction(contents, config);
    const inlineMedia = hasInlineMediaPayload(contents);

    // Check shared server cache for identical text-only prompts (saves tokens across LAN devices)
    const cacheKey = !strictCloudOnly && !customKey && !preferOllama ? buildTextCacheKey(`${getRouterConfig().routingMode}:${taskCategory || 'auto'}:${targetModel}`, contents, config) : null;
    const cached = getCachedAiResponse(cacheKey);
    if (cached) {
      aiHubStats.cacheHitsSaved += 1;
      return res.json({
        success: true,
        text: cached.text,
        candidates: cached.candidates,
        groundingMetadata: cached.groundingMetadata,
        modelUsed: cached.modelUsed,
        isLive: true,
        servedFromServerCache: true,
        billing: {
          providerUsed: 'gemini',
          modelUsed: cached.modelUsed,
          fallbackTriggered: false,
          estimatedInputTokens: 0,
          estimatedOutputTokens: 0,
          rawCostUsd: 0,
          markupMultiplier: getRouterConfig().markupMultiplier,
          billedCredits: 0,
          isFreeSystemService: false
        }
      });
    }

    // Helper to attempt calling GoogleGenAI via server Master key (tries Gemini Developer API first, then Vertex Express, across all secrets)
    const runGeminiUpstream = async (modelToTry: string, callContents: any, callConfig?: any): Promise<any> => {
      const executeWithKeyAndMode = async (apiKeyToTry: string | undefined, useVertex: boolean) => {
        const effectiveKey = resolveActiveServerKey(apiKeyToTry);
        const ai = getServerGenAI(effectiveKey, useVertex);
        const modelsToTry = getModelsToTryForKey(modelToTry, useVertex);
        const executeCall = async (modelToUse: string, softTimeoutMs?: number) => {
          const sanitizedConfig = sanitizeGeminiConfig(modelToUse, callConfig);
          const apiPromise = ai.models.generateContent({
            model: modelToUse,
            contents: callContents,
            ...(sanitizedConfig ? { config: sanitizedConfig } : {})
          });
          if (softTimeoutMs) {
            apiPromise.catch(() => {});
          }
          const response = softTimeoutMs
            ? await Promise.race([
                apiPromise,
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error(`503 MODEL_SOFT_TIMEOUT_${softTimeoutMs}ms`)), softTimeoutMs)
                )
              ])
            : await apiPromise;
          return {
            success: true,
            text: response.text,
            candidates: response.candidates,
            groundingMetadata: response.candidates?.[0]?.groundingMetadata,
            modelUsed: modelToUse,
            inputTokens: (response as any)?.usageMetadata?.promptTokenCount,
            outputTokens: (response as any)?.usageMetadata?.candidatesTokenCount
          };
        };

        let lastModelErr: any = null;
        for (let i = 0; i < modelsToTry.length; i++) {
          const candidateModel = modelsToTry[i];
          const hasFallbackModel = i < modelsToTry.length - 1;
          try {
            return await executeCall(candidateModel, hasFallbackModel ? 45000 : undefined);
          } catch (err: any) {
            lastModelErr = err;
            const errStr = String(err?.message || err || '');
            const transient = isTransientGeminiOverload(err);
            // Retry once on transient high-demand/500/503 spike with short backoff before falling over
            if (transient && i === 0) {
              await new Promise((r) => setTimeout(r, 750));
              try {
                return await executeCall(candidateModel, hasFallbackModel ? 45000 : undefined);
              } catch (retryErr: any) {
                lastModelErr = retryErr;
              }
            }
            const canTryNextModel =
              hasFallbackModel &&
              (errStr.includes('404') ||
                errStr.toLowerCase().includes('not found') ||
                isTransientGeminiOverload(lastModelErr));
            if (!canTryNextModel) {
              throw lastModelErr;
            }
          }
        }
        throw lastModelErr;
      };

      const allCandidateKeys = listAllConfiguredGeminiKeys(customKey);
      if (allCandidateKeys.length === 0) {
        return await executeWithKeyAndMode(customKey, false);
      }
      let primaryDevApiErr: any = null;
      let fallbackErr: any = null;
      for (const candidate of allCandidateKeys) {
        const modes = getModesToTryForKey(candidate.key);
        for (const mode of modes) {
          const useVertex = mode === 'vertex_ai_express';
          try {
            const result = await executeWithKeyAndMode(candidate.key, useVertex);
            recordVerifiedKeyMode(candidate.key, mode);
            return result;
          } catch (err: any) {
            if (!useVertex && !primaryDevApiErr) primaryDevApiErr = err;
            if (!fallbackErr) fallbackErr = err;
            const errStr = String(err?.message || err || '').toLowerCase();
            const isKeyOrAuthMismatch =
              errStr.includes('402') ||
              errStr.includes('prepayment') ||
              errStr.includes('403') ||
              errStr.includes('permission_denied') ||
              errStr.includes('401') ||
              errStr.includes('unauthenticated') ||
              errStr.includes('api_key_invalid') ||
              errStr.includes('api key not valid');
            const shouldTryNextModeOrKey = isKeyOrAuthMismatch || isTransientGeminiOverload(err);
            if (!shouldTryNextModeOrKey) {
              throw err;
            }
            // If Gemini Developer API failed with a transient overload/timeout (not an auth/key mismatch),
            // do not fall into vertex_ai_express for the same key (which would only return a bogus Vertex 403).
            if (!useVertex && !isKeyOrAuthMismatch) {
              break;
            }
          }
        }
      }
      throw primaryDevApiErr || fallbackErr;
    };

    try {
      const routed = await dispatchMultiProviderAi({
        taskCategory,
        contents,
        config,
        model: targetModel,
        hasInlineMedia: inlineMedia,
        preferOllama: Boolean(preferOllama),
        ollamaUrl: typeof ollamaUrl === 'string' ? ollamaUrl : undefined,
        ollamaModel: typeof ollamaModel === 'string' ? ollamaModel : undefined,
        geminiRunner: runGeminiUpstream
      });

      aiHubStats.cloudCallsSucceeded += 1;
      aiHubStats.lastCloudStatusCode = 200;
      aiHubStats.lastCloudError = null;
      aiHubStats.lastCloudModel = routed.modelUsed || targetModel;

      if (cacheKey && routed.text) {
        setCachedAiResponse(cacheKey, {
          text: routed.text,
          candidates: routed.candidates || [],
          groundingMetadata: routed.groundingMetadata,
          modelUsed: routed.modelUsed || targetModel
        });
      }

      return res.json({
        success: true,
        text: routed.text,
        candidates: routed.candidates,
        groundingMetadata: routed.groundingMetadata,
        modelUsed: routed.modelUsed,
        providerUsed: routed.providerUsed,
        taskCategory: routed.taskCategory,
        routingMode: routed.routingMode,
        billing: routed.billing,
        isLive: true
      });
    } catch (execErr: any) {
      aiHubStats.cloudCallsFailed += 1;
      const rawErrMsg = execErr?.message || String(execErr);
      let cleanErrMsg = rawErrMsg;
      try {
        const parsedJson = JSON.parse(rawErrMsg);
        if (parsedJson?.error?.message) {
          cleanErrMsg = String(parsedJson.error.message);
        }
      } catch {
        // rawErrMsg is already plain text
      }
      const lowerErr = rawErrMsg.toLowerCase();
      const isApiDisabled403 =
        lowerErr.includes('has not been used in project') ||
        lowerErr.includes('it is disabled') ||
        lowerErr.includes('service_disabled') ||
        lowerErr.includes('aiplatform.googleapis.com') ||
        lowerErr.includes('are blocked');
      const isBilling403 =
        !isApiDisabled403 &&
        (rawErrMsg.includes('403') ||
          lowerErr.includes('permission_denied') ||
          lowerErr.includes('billing account') ||
          lowerErr.includes('payment or verification issue'));
      const isPrepayment =
        rawErrMsg.includes('402') ||
        lowerErr.includes('prepayment credits') ||
        lowerErr.includes('prepayment');
      const isQuota = rawErrMsg.includes('429') || lowerErr.includes('resource_exhausted');
      const isInvalid =
        rawErrMsg.includes('400') ||
        lowerErr.includes('api_key_invalid') ||
        lowerErr.includes('api key not valid');
      const isKeyMissing =
        rawErrMsg.includes('SERVER_GEMINI_KEY_MISSING') ||
        lowerErr.includes('api key must be set');

      const disableLocalAi = (req.headers['x-disable-local-ai'] === 'true') || req.body?.disableLocalAi === true;
      const statusCode = isApiDisabled403 || isBilling403
        ? 403
        : isPrepayment
          ? 402
          : isQuota
            ? 429
            : isInvalid
              ? 400
              : isKeyMissing
                ? 401
                : 500;
      aiHubStats.lastCloudStatusCode = statusCode;
      aiHubStats.lastCloudError = cleanErrMsg.slice(0, 240);

      const activeKeyInfo = resolveActiveServerKeyWithMeta(customKey);
      const maskedActive = activeKeyInfo.key && activeKeyInfo.key.length >= 10
        ? `${activeKeyInfo.key.slice(0, 6)}...${activeKeyInfo.key.slice(-4)}`
        : 'none';
      const upstreamNotice = {
        code: statusCode,
        keySourceEnvVar: activeKeyInfo.envVarName,
        maskedKey: maskedActive,
        type: isApiDisabled403
          ? 'API_DISABLED'
          : isBilling403
            ? 'BILLING_PERMISSION_DENIED'
            : isPrepayment
              ? 'PREPAYMENT_DEPLETED'
              : isQuota
                ? 'RATE_LIMIT'
                : isInvalid
                  ? 'INVALID_KEY'
                  : isKeyMissing
                    ? 'KEY_MISSING'
                    : 'UNAVAILABLE',
        title: isApiDisabled403
          ? 'Vertex AI API Disabled on Project (Code 403)'
          : isBilling403
            ? 'Gemini Billing Verification Required (Code 403)'
            : isPrepayment
              ? 'Prepayment Credits Depleted (Code 402)'
              : isQuota
                ? 'Rate Limit (Code 429)'
                : isInvalid
                  ? 'Invalid API Key (Code 400)'
                  : isKeyMissing
                    ? 'No Gemini API Key Configured'
                    : 'Cloud AI Temporarily Unavailable',
        message: isApiDisabled403
          ? `[${activeKeyInfo.envVarName}: ${maskedActive}] ${cleanErrMsg}`
          : isBilling403
            ? `Google AI Studio billing verification issue (HTTP 403) on [${activeKeyInfo.envVarName}: ${maskedActive}]. Save your new project key as CUSTOM_GEMINI_API_KEY in Settings → Secrets or verify billing at https://aistudio.google.com/billing.`
            : isPrepayment
              ? `Google AI Studio project credits are depleted ($0 balance, Code 402) on [${activeKeyInfo.envVarName}: ${maskedActive}]. Save your new key as CUSTOM_GEMINI_API_KEY in Settings → Secrets or recharge at https://aistudio.google.com/billing.`
              : isKeyMissing
                ? 'No GEMINI_API_KEY is configured on the server. Configure CUSTOM_GEMINI_API_KEY or GEMINI_API_KEY in Settings > Secrets.'
                : cleanErrMsg,
        billingUrl: 'https://aistudio.google.com/billing',
        apiKeyUrl: 'https://aistudio.google.com/apikey'
      };

      // CRITICAL: NEVER fabricate fake agronomic recommendations, fake crop suitability, fake vision metrics,
      // or fake AI answers when Cloud AI is unavailable — always return an honest upstream error!
      console.warn(`[Gemini Server Gateway] Cloud AI failed (${upstreamNotice.code} ${upstreamNotice.type}): ${upstreamNotice.message}`);
      return res.status(200).json({
        success: false,
        ok: false,
        requiresCloudVision: strictCloudOnly,
        statusCode: upstreamNotice.code,
        error: upstreamNotice.message,
        errorType: upstreamNotice.type,
        title: upstreamNotice.title,
        isAutonomousFallback: false,
        upstreamNotice
      });
    }
  });

  // 4b. Live Web-Grounded Gemini Search (Google Search Grounding for Communicator & Marketplace AI)
  app.post('/api/gemini/web-search', async (req, res) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 600) : '';
    const scope = ['communicator', 'marketplace', 'general'].includes(req.body?.scope) ? req.body.scope : 'general';
    const region = typeof req.body?.region === 'string' ? req.body.region.trim().slice(0, 120) : 'Georgia';
    const language = req.body?.language === 'ka' ? 'ka' : 'en';
    const rawCustomKey = (req.headers['x-gemini-api-key'] as string) || req.body?.customApiKey;
    const customKey = cleanApiKey(rawCustomKey);

    if (!rawQuery) {
      return res.status(400).json({ ok: false, isLive: false, text: '', sources: [], error: 'Missing query' });
    }

    const systemInstruction =
      scope === 'communicator'
        ? `You are AgriMap Pro's Georgian agricultural recruitment & partner researcher. Respond concisely in ${language === 'ka' ? 'Georgian' : 'English'}. Focus on practical leads in ${region} (service.ge, hr.ge, jobs.ge, public Facebook groups, local agro contractors).`
        : scope === 'marketplace'
          ? `You are AgriMap Pro's agricultural commodity price analyst. Respond concisely in ${language === 'ka' ? 'Georgian' : 'English'}. Provide current wholesale and retail price ranges in Georgia (GEL/kg) and global export benchmarks (USD/kg) with seasonal insights.`
          : `You are AgriMap Pro's agricultural research assistant. Respond concisely in ${language === 'ka' ? 'Georgian' : 'English'}.`;

    const tryGrounded = async (apiKeyToTry: string, modelToUse: string, useVertex: boolean) => {
      const ai = getServerGenAI(apiKeyToTry, useVertex);
      const response = await ai.models.generateContent({
        model: modelToUse,
        contents: rawQuery,
        config: {
          tools: [{ googleSearch: {} }],
          systemInstruction
        }
      });

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = rawChunks
        .map((c: any) => ({
          uri: typeof c?.web?.uri === 'string' ? c.web.uri.trim() : '',
          title: typeof c?.web?.title === 'string' ? c.web.title.trim() : ''
        }))
        .filter((s: any) => /^https?:\/\//i.test(s.uri))
        .slice(0, 8);

      return {
        ok: true,
        isLive: true,
        text: response.text || '',
        sources,
        modelUsed: modelToUse
      };
    };

    try {
      const candidates = listAllConfiguredGeminiKeys(customKey || undefined);
      if (candidates.length === 0) throw new Error('SERVER_GEMINI_KEY_MISSING');
      let lastErr: any = null;
      for (const candidate of candidates) {
        for (const mode of getModesToTryForKey(candidate.key)) {
          const useVertex = mode === 'vertex_ai_express';
          const modelsToTry = getModelsToTryForKey(undefined, useVertex);
          for (let i = 0; i < modelsToTry.length; i++) {
            try {
              const result = await tryGrounded(candidate.key, modelsToTry[i], useVertex);
              recordVerifiedKeyMode(candidate.key, mode);
              return res.json(result);
            } catch (err: any) {
              lastErr = err;
              const msg = String(err?.message || err || '');
              if (!(i < modelsToTry.length - 1 && (msg.includes('404') || msg.includes('429') || msg.toLowerCase().includes('not found')))) {
                break;
              }
            }
          }
        }
      }
      throw lastErr;
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      const isPrepayment = errMsg.includes('402') || errMsg.includes('prepayment');
      const isQuota = errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED');
      return res.status(200).json({
        ok: true,
        isLive: false,
        text: '',
        sources: [],
        upstreamNotice: {
          code: isPrepayment ? 402 : isQuota ? 429 : 503,
          type: isPrepayment ? 'PREPAYMENT_DEPLETED' : isQuota ? 'RATE_LIMIT' : 'UNAVAILABLE',
          message: isPrepayment
            ? 'Live Google Search Grounding requires active AI Studio credits ($0 balance). Using curated regional portals & benchmarks.'
            : 'Live Google Search Grounding temporarily unavailable. Using curated regional portals & benchmarks.'
        }
      });
    }
  });

  // 4c. Server-Side Facebook Page Publishing (AgriMapPro Page via Graph API, credentials strictly in server env)
  app.post('/api/social/facebook/publish', async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
    const messageBody = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
    const rawLink = typeof req.body?.link === 'string' ? req.body.link.trim().slice(0, 500) : '';
    const safeLink = /^https?:\/\//i.test(rawLink) ? rawLink : '';

    if (!messageBody) {
      return res.status(400).json({ ok: false, configured: false, message: 'Announcement message is required.' });
    }

    const fullMessage = title ? `${title}\n\n${messageBody}` : messageBody;
    const shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
      safeLink || 'https://agrimmap.pro'
    )}&quote=${encodeURIComponent(fullMessage)}`;

    const pageId = (process.env.FACEBOOK_PAGE_ID || '').trim();
    const pageToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '').trim();

    if (!pageId || !pageToken || !/^[0-9A-Za-z._-]{3,64}$/.test(pageId)) {
      return res.status(200).json({
        ok: false,
        configured: false,
        shareUrl,
        message: 'Facebook Page API credentials (FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN) are not set on the server yet. Use the 1-click Facebook Share link or copy the bilingual post.'
      });
    }

    try {
      const formBody = new URLSearchParams();
      formBody.set('message', fullMessage);
      if (safeLink) formBody.set('link', safeLink);
      formBody.set('access_token', pageToken);

      const fbRes = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formBody.toString()
      });
      const fbData: any = await fbRes.json().catch(() => ({}));

      if (!fbRes.ok || !fbData?.id) {
        return res.status(200).json({
          ok: false,
          configured: true,
          shareUrl,
          message: fbData?.error?.message || 'Facebook Graph API rejected the publish request. Check Page permissions (pages_manage_posts).'
        });
      }

      return res.status(200).json({
        ok: true,
        configured: true,
        postId: String(fbData.id),
        postUrl: `https://www.facebook.com/${encodeURIComponent(String(fbData.id))}`,
        shareUrl,
        message: 'Announcement successfully published to the AgriMapPro Facebook Page!'
      });
    } catch {
      return res.status(200).json({
        ok: false,
        configured: true,
        shareUrl,
        message: 'Network error while contacting Facebook Graph API. You can still post via the Facebook Share link.'
      });
    }
  });

  // 4d. Public Google-Indexable JobPosting Announcements (Schema.org JSON-LD, XSS-safe)
  interface PublicJobAnnouncementRecord {
    id: string;
    title: string;
    description: string;
    region: string;
    workType: string;
    organizationName: string;
    createdAt: string;
  }
  const publicJobAnnouncements = new Map<string, PublicJobAnnouncementRecord>();
  const escapeHtml = (str: string): string =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  app.post('/api/public/announcements', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 180) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 2000) : '';
    const region = typeof req.body?.region === 'string' ? req.body.region.trim().slice(0, 120) : 'Georgia';
    const workType = typeof req.body?.workType === 'string' ? req.body.workType.trim().slice(0, 80) : 'Agricultural Work';
    const organizationName = typeof req.body?.organizationName === 'string' ? req.body.organizationName.trim().slice(0, 120) : 'AgriMapPro';

    if (!title || !description) {
      return res.status(400).json({ ok: false, message: 'Title and description are required.' });
    }

    const id = `job_${crypto.randomBytes(6).toString('hex')}`;
    const record: PublicJobAnnouncementRecord = {
      id,
      title,
      description,
      region,
      workType,
      organizationName,
      createdAt: new Date().toISOString()
    };

    if (publicJobAnnouncements.size >= 200) {
      const oldestKey = publicJobAnnouncements.keys().next().value;
      if (oldestKey) publicJobAnnouncements.delete(oldestKey);
    }
    publicJobAnnouncements.set(id, record);

    const pathUrl = `/public/jobs/${id}`;
    return res.status(201).json({
      ok: true,
      id,
      path: pathUrl,
      message: 'Public Google-indexable JobPosting announcement created.'
    });
  });

  app.get('/public/jobs/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
      return res.status(400).type('text/plain').send('Invalid job announcement ID.');
    }
    const record = publicJobAnnouncements.get(id);
    if (!record) {
      return res.status(404).type('text/html').send('<!doctype html><html><body style="font-family:system-ui;padding:40px;text-align:center"><h2>Announcement Not Found</h2><p>This AgriMapPro announcement has expired or does not exist.</p></body></html>');
    }

    const validThrough = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const jsonLd = {
      '@context': 'https://schema.org/',
      '@type': 'JobPosting',
      title: record.title,
      description: record.description,
      datePosted: record.createdAt,
      validThrough,
      employmentType: 'TEMPORARY',
      hiringOrganization: {
        '@type': 'Organization',
        name: record.organizationName
      },
      jobLocation: {
        '@type': 'Place',
        address: {
          '@type': 'PostalAddress',
          addressLocality: record.region,
          addressCountry: 'GE'
        }
      },
      occupationalCategory: record.workType
    };
    const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(record.title)} | AgriMapPro</title>
  <meta name="description" content="${escapeHtml(record.description.slice(0, 160))}" />
  <script type="application/ld+json">${safeJsonLd}</script>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:24px;}
    .card{max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;box-shadow:0 8px 24px rgba(15,23,42,.06);}
    .badge{display:inline-block;background:#ecfdf5;color:#047857;font-weight:700;font-size:12px;padding:4px 10px;border-radius:6px;margin-bottom:12px;}
    h1{font-size:24px;line-height:1.3;margin:0 0 12px;}
    .meta{color:#475569;font-size:14px;margin-bottom:20px;display:flex;flex-wrap:wrap;gap:14px;}
    .desc{font-size:15px;line-height:1.65;white-space:pre-line;color:#1e293b;border-top:1px solid #e2e8f0;padding-top:18px;}
    .footer{margin-top:24px;font-size:12px;color:#64748b;}
  </style>
</head>
<body>
  <article class="card">
    <div class="badge">${escapeHtml(record.workType)} · Google Jobs Schema Verified</div>
    <h1>${escapeHtml(record.title)}</h1>
    <div class="meta">
      <span><strong>Organization:</strong> ${escapeHtml(record.organizationName)}</span>
      <span><strong>Location:</strong> ${escapeHtml(record.region)}, Georgia</span>
      <span><strong>Posted:</strong> ${escapeHtml(record.createdAt.slice(0, 10))}</span>
    </div>
    <div class="desc">${escapeHtml(record.description)}</div>
    <div class="footer">Published via AgriMapPro Enterprise Agriculture Platform</div>
  </article>
</body>
</html>`;

    return res.status(200).type('text/html').send(html);
  });

  // 5. Server-Sent Events (SSE) Gemini Streaming Proxy
  app.post('/api/gemini/stream', async (req, res) => {
    trackHubClient(req);
    const { contents, config, model } = req.body || {};
    const rawCustomKey = (req.headers['x-gemini-api-key'] as string) || req.body?.customApiKey;
    const cleanedCustom = cleanApiKey(rawCustomKey);
    const customKey = (cleanedCustom && !isPlaceholderApiKey(cleanedCustom)) ? cleanedCustom : undefined;
    const disableLocalAi = req.headers['x-disable-local-ai'] === 'true' || Boolean(req.body?.disableLocalAi);

    if (!contents) {
      return res.status(400).json({ success: false, error: 'Missing contents parameter' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const candidateKeys = listAllConfiguredGeminiKeys(customKey);
    let lastStreamErr: any = null;

    outerStreamLoop:
    for (const candidateKey of candidateKeys.length > 0 ? candidateKeys : [{ key: customKey || '', envVarName: 'none' }]) {
      for (const mode of getModesToTryForKey(candidateKey.key)) {
        const useVertex = mode === 'vertex_ai_express';
        const modelsToTry = getModelsToTryForKey(model, useVertex);
        for (let i = 0; i < modelsToTry.length; i++) {
          const candidateModel = modelsToTry[i];
          try {
            const ai = getServerGenAI(candidateKey.key || undefined, useVertex);
            const sanitizedConfig = sanitizeGeminiConfig(candidateModel, config);
            const responseStream = await ai.models.generateContentStream({
              model: candidateModel,
              contents,
              ...(sanitizedConfig ? { config: sanitizedConfig } : {})
            });

            let streamedAny = false;
            for await (const chunk of responseStream) {
              if (chunk.text) {
                streamedAny = true;
                res.write(`data: ${JSON.stringify({ text: chunk.text, modelUsed: candidateModel })}\n\n`);
              }
            }
            recordVerifiedKeyMode(candidateKey.key, mode);
            aiHubStats.cloudCallsSucceeded++;
            aiHubStats.lastCloudStatusCode = 200;
            aiHubStats.lastCloudError = null;
            aiHubStats.lastCloudModel = candidateModel;
            if (!streamedAny) {
              res.write(`data: ${JSON.stringify({ text: '', modelUsed: candidateModel })}\n\n`);
            }
            res.write('data: [DONE]\n\n');
            res.end();
            return;
          } catch (streamErr: any) {
            lastStreamErr = streamErr;
            const msg = String(streamErr?.message || '');
            const lower = msg.toLowerCase();
            const shouldRetryModel =
              i < modelsToTry.length - 1 &&
              (msg.includes('404') || lower.includes('not found') || isTransientGeminiOverload(streamErr));
            if (shouldRetryModel) {
              await new Promise((r) => setTimeout(r, 600));
              continue;
            }
            const shouldTryNextKeyOrMode =
              isTransientGeminiOverload(streamErr) ||
              msg.includes('402') ||
              lower.includes('prepayment') ||
              msg.includes('403') ||
              lower.includes('permission_denied') ||
              msg.includes('401') ||
              lower.includes('unauthenticated') ||
              msg.includes('400') ||
              lower.includes('api_key_invalid');
            if (shouldTryNextKeyOrMode) break;
            break outerStreamLoop;
          }
        }
      }
    }

    aiHubStats.cloudCallsFailed++;
    const errMsg = String(lastStreamErr?.message || lastStreamErr || 'Stream error');
    const is402 = errMsg.includes('402') || errMsg.toLowerCase().includes('prepayment');
    const is429 = errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED');
    aiHubStats.lastCloudStatusCode = is402 ? 402 : is429 ? 429 : 500;
    aiHubStats.lastCloudError = errMsg.slice(0, 300);
    console.warn('[Gemini Streaming Gateway] Upstream stream fallback:', errMsg);

    res.write(`data: ${JSON.stringify({
      error: is402
        ? 'Google AI Studio prepayment credits are depleted (HTTP 402).'
        : errMsg,
      statusCode: aiHubStats.lastCloudStatusCode
    })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });

  // 6. Local Server Sync Endpoints (for data persistence mirror & offline sync)
  app.get('/api/sync/test', (req, res) => {
    res.json({
      status: 'ok',
      message: 'AgriMap Core Server node is active and reachable.'
    });
  });

  app.post('/api/sync', (req, res) => {
    const { path: dbPath, type, data, deviceId } = req.body || {};
    console.log(`[Server Sync] Received [${type}] for "${dbPath}" from Device: ${deviceId}`);
    res.json({ status: 'success', synced: true });
  });

  // 6b. God AI Knowledge Repository Endpoints (Offline Local AI distribution to tablets + disk persistence)
  const godAiPersistencePath = path.resolve(__dirname, '.god-ai-knowledge.json');
  const serverGodAiKnowledge: { version: string; lastSync: string; recordsCount: number; records: any[] } = {
    version: 'GodAI_Server_Hub_v2.1',
    lastSync: new Date().toISOString(),
    recordsCount: 0,
    records: []
  };

  try {
    if (fs.existsSync(godAiPersistencePath)) {
      const savedRaw = fs.readFileSync(godAiPersistencePath, 'utf8');
      const parsed = JSON.parse(savedRaw);
      if (parsed && Array.isArray(parsed.records)) {
        serverGodAiKnowledge.records = parsed.records.slice(0, 500);
        serverGodAiKnowledge.recordsCount = serverGodAiKnowledge.records.length;
        serverGodAiKnowledge.lastSync = parsed.lastSync || serverGodAiKnowledge.lastSync;
      }
    }
  } catch (_) {}

  const persistGodAiKnowledgeToDisk = () => {
    try {
      fs.writeFileSync(godAiPersistencePath, JSON.stringify(serverGodAiKnowledge, null, 2), 'utf8');
    } catch (_) {
      // Non-fatal in read-only filesystems
    }
  };

  app.get('/api/god-ai/knowledge', (req, res) => {
    res.json({
      status: 'ok',
      offlineLocalAiName: 'Offline Local AI (Farm Knowledge Repository)',
      knowledge: serverGodAiKnowledge
    });
  });

  app.post('/api/god-ai/sync', (req, res) => {
    const { record } = req.body || {};
    if (record) {
      serverGodAiKnowledge.records.unshift(record);
      serverGodAiKnowledge.records = serverGodAiKnowledge.records.slice(0, 500);
      serverGodAiKnowledge.recordsCount = serverGodAiKnowledge.records.length;
      serverGodAiKnowledge.lastSync = new Date().toISOString();
      persistGodAiKnowledgeToDisk();
      console.log(`[God AI Sync] Recorded module AI event: [${record.module}] "${record.summary?.slice(0, 60)}"`);
    }
    res.json({ status: 'success', synced: true, total: serverGodAiKnowledge.recordsCount });
  });

  // 6c. External Hardware Bridge & Autonomous Local LAN Auth Endpoints
  const ALLOWED_HARDWARE_COLLECTIONS = new Set([
    'deviceRegistry',
    'plantationFeatures',
    'systemNotifications',
    'agronomistDiagnoses',
    'liveTelemetry',
    'soilTelemetry',
  ]);

  const bridgeLaunchCodes = new Map<string, {
    payload: any;
    localSessionToken: string;
    expiresAtMs: number;
  }>();

  const localHardwareSessions = new Map<string, {
    orgId: string;
    userId: string;
    moduleId: string;
    expiresAtMs: number;
  }>();

  const localHardwareStore = new Map<string, Map<string, any>>();

  const getHardwareCollectionMap = (orgId: string, collectionName: string) => {
    const key = `${orgId}::${collectionName}`;
    let colMap = localHardwareStore.get(key);
    if (!colMap) {
      colMap = new Map<string, any>();
      localHardwareStore.set(key, colMap);
    }
    return colMap;
  };

  app.post('/api/bridge/launch-code', (req, res) => {
    const body = req.body || {};
    const { launchCode, moduleId, orgId, userId } = body;
    if (!launchCode || !moduleId || !orgId || !userId) {
      return res.status(400).json({ ok: false, error: 'Missing launchCode, moduleId, orgId, or userId' });
    }

    const localSessionToken = `lst_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAtMs = Date.now() + 90_000; // 90s for pop-out / LAN exchange
    const sessionExpiryMs = Date.now() + 12 * 60 * 60 * 1000; // 12h local hardware session

    localHardwareSessions.set(localSessionToken, {
      orgId: String(orgId),
      userId: String(userId),
      moduleId: String(moduleId),
      expiresAtMs: sessionExpiryMs,
    });

    bridgeLaunchCodes.set(String(launchCode), {
      payload: {
        ...body,
        localSessionToken,
      },
      localSessionToken,
      expiresAtMs,
    });

    // Periodically prune expired launch codes
    const now = Date.now();
    for (const [k, v] of bridgeLaunchCodes.entries()) {
      if (now > v.expiresAtMs) bridgeLaunchCodes.delete(k);
    }

    return res.json({
      ok: true,
      localSessionToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  });

  app.post('/api/bridge/exchange', (req, res) => {
    const { launchCode, moduleId } = req.body || {};
    if (!launchCode) {
      return res.status(400).json({ ok: false, error: 'Missing launchCode' });
    }

    const record = bridgeLaunchCodes.get(String(launchCode));
    if (!record) {
      return res.status(401).json({ ok: false, error: 'Invalid or already consumed launchCode' });
    }

    // Single-use enforcement
    bridgeLaunchCodes.delete(String(launchCode));

    if (Date.now() > record.expiresAtMs) {
      return res.status(401).json({ ok: false, error: 'Launch code expired' });
    }

    if (moduleId && record.payload?.moduleId && record.payload.moduleId !== moduleId) {
      return res.status(403).json({ ok: false, error: 'Module mismatch for launchCode' });
    }

    return res.json({
      ok: true,
      payload: record.payload,
    });
  });

  const requireLocalHardwareSession = (req: express.Request, res: express.Response) => {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ ok: false, error: 'Missing Bearer localSessionToken' });
      return null;
    }
    const session = localHardwareSessions.get(token);
    if (!session || Date.now() > session.expiresAtMs) {
      res.status(401).json({ ok: false, error: 'Invalid or expired localSessionToken' });
      return null;
    }
    return session;
  };

  app.get('/api/hardware/:collection', (req, res) => {
    const session = requireLocalHardwareSession(req, res);
    if (!session) return;

    const colName = req.params.collection;
    if (!ALLOWED_HARDWARE_COLLECTIONS.has(colName)) {
      return res.status(403).json({ ok: false, error: `Collection "${colName}" is not exposed to external hardware modules` });
    }

    const colMap = getHardwareCollectionMap(session.orgId, colName);
    return res.json({
      ok: true,
      organizationId: session.orgId,
      collection: colName,
      items: Array.from(colMap.values()),
    });
  });

  app.post('/api/hardware/:collection', (req, res) => {
    const session = requireLocalHardwareSession(req, res);
    if (!session) return;

    const colName = req.params.collection;
    if (!ALLOWED_HARDWARE_COLLECTIONS.has(colName)) {
      return res.status(403).json({ ok: false, error: `Collection "${colName}" is not writable by external hardware modules` });
    }

    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [body];
    const colMap = getHardwareCollectionMap(session.orgId, colName);
    const saved: any[] = [];

    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const docId = String(item.id || item.deviceId || `${colName}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const stamped = {
        ...item,
        id: docId,
        organizationId: session.orgId, // Server-enforced tenant fencing
        updatedAt: new Date().toISOString(),
      };
      colMap.set(docId, stamped);
      saved.push(stamped);
    }

    return res.json({
      ok: true,
      organizationId: session.orgId,
      collection: colName,
      savedCount: saved.length,
      items: saved,
    });
  });

  // ============================================================================
  // GEL BILLING & COMBINED PAYMENT GATEWAY ROUTES (TBC / BOG / STRIPE / IBAN)
  // ============================================================================
  const BILLING_SERVER_CATALOG: Record<string, { itemType: 'pack' | 'subscription'; name: string; amountGel: number; tokens: number; targetScope?: 'personal' | 'company'; maxSeats?: number }> = {
    pack_mini_25: { itemType: 'pack', name: 'AgriMap Mini Pack (25 Tokens)', amountGel: 9, tokens: 25 },
    pack_standard_80: { itemType: 'pack', name: 'AgriMap Standard Pack (80 Tokens)', amountGel: 25, tokens: 80 },
    pack_pro_250: { itemType: 'pack', name: 'AgriMap Pro Farm Pack (250 Tokens)', amountGel: 69, tokens: 250 },
    pack_enterprise_1000: { itemType: 'pack', name: 'AgriMap Enterprise Pack (1000 Tokens)', amountGel: 220, tokens: 1000 },
    sub_starter_35: { itemType: 'subscription', name: 'AgriMap Starter Monthly (120 Tokens/mo)', amountGel: 35, tokens: 120, targetScope: 'personal', maxSeats: 1 },
    sub_pro_95: { itemType: 'subscription', name: 'AgriMap Pro Monthly (450 Tokens/mo)', amountGel: 95, tokens: 450, targetScope: 'personal', maxSeats: 1 },
    sub_personal_unlimited_150: { itemType: 'subscription', name: 'AgriMap Personal Unlimited AI (1 User)', amountGel: 150, tokens: 99999, targetScope: 'personal', maxSeats: 1 },
    sub_company_unlimited_250: { itemType: 'subscription', name: 'AgriMap Company Unlimited AI (Max 2 Leaders)', amountGel: 250, tokens: 99999, targetScope: 'company', maxSeats: 2 }
  };
  const processedBillingWebhooks = new Set<string>();

  // ============================================================================
  // DECOUPLED SUPER ADMIN 03:00 AM TBILISI DAILY DIGEST SCHEDULER
  // Lightweight background snapshot for /admin.html without loading main app
  // ============================================================================
  interface AdminDailyDigestSnapshot {
    id: string;
    dateKeyTbilisi: string;
    generatedAt: string;
    trigger: 'scheduled_0300' | 'manual';
    serverUptimeSec: number;
    memoryRssMb: number;
    billingProviders: { ibanGe: boolean; ibanIntl: boolean; tbcCard: boolean; bogCard: boolean; stripeIntl: boolean };
    recentEventsCount: number;
    recentEvents: Array<{ timestamp: string; type: string; summary: string }>;
  }

  const adminAuditBuffer: Array<{ timestamp: string; type: string; summary: string }> = [];
  const pushAdminAuditEvent = (type: string, summary: string) => {
    adminAuditBuffer.unshift({ timestamp: new Date().toISOString(), type, summary });
    if (adminAuditBuffer.length > 200) adminAuditBuffer.length = 200;
  };
  const adminDigestsHistory: AdminDailyDigestSnapshot[] = [];
  let lastScheduledDigestDate = '';

  const getTbilisiClock = () => {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tbilisi',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hour12: false
      }).formatToParts(new Date());
      const y = parts.find(p => p.type === 'year')?.value || '2026';
      const m = parts.find(p => p.type === 'month')?.value || '01';
      const d = parts.find(p => p.type === 'day')?.value || '01';
      const h = Number(parts.find(p => p.type === 'hour')?.value || '0');
      return { dateKey: `${y}-${m}-${d}`, hour: h };
    } catch {
      const now = new Date(Date.now() + 4 * 3600 * 1000);
      return { dateKey: now.toISOString().slice(0, 10), hour: now.getUTCHours() };
    }
  };

  const buildAdminDigest = (trigger: 'scheduled_0300' | 'manual'): AdminDailyDigestSnapshot => {
    const { dateKey } = getTbilisiClock();
    const mem = process.memoryUsage();
    const snap: AdminDailyDigestSnapshot = {
      id: `digest_${dateKey}_${Date.now()}`,
      dateKeyTbilisi: dateKey,
      generatedAt: new Date().toISOString(),
      trigger,
      serverUptimeSec: Math.round(process.uptime()),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      billingProviders: {
        ibanGe: true,
        ibanIntl: true,
        tbcCard: Boolean(process.env.TBC_PAY_API_KEY && process.env.TBC_PAY_CLIENT_ID && process.env.TBC_PAY_CLIENT_SECRET),
        bogCard: Boolean(process.env.BOG_PAY_CLIENT_ID && process.env.BOG_PAY_CLIENT_SECRET),
        stripeIntl: Boolean(process.env.STRIPE_SECRET_KEY)
      },
      recentEventsCount: adminAuditBuffer.length,
      recentEvents: adminAuditBuffer.slice(0, 50)
    };
    adminDigestsHistory.unshift(snap);
    if (adminDigestsHistory.length > 30) adminDigestsHistory.length = 30;
    return snap;
  };

  // Check once per minute; fires automatically once per day at 03:00 Asia/Tbilisi
  setInterval(() => {
    const { dateKey, hour } = getTbilisiClock();
    if (hour === 3 && lastScheduledDigestDate !== dateKey) {
      lastScheduledDigestDate = dateKey;
      buildAdminDigest('scheduled_0300');
      console.log(`[Admin Digest Scheduler] Generated 03:00 Tbilisi daily audit snapshot for ${dateKey}`);
    }
  }, 60_000).unref();

  app.get('/api/admin/digest/latest', (_req, res) => {
    const latest = adminDigestsHistory[0] || buildAdminDigest('manual');
    return res.json({ ok: true, latest, history: adminDigestsHistory.slice(0, 14) });
  });

  app.post('/api/admin/digest/run', (_req, res) => {
    const snap = buildAdminDigest('manual');
    return res.json({ ok: true, latest: snap, history: adminDigestsHistory.slice(0, 14) });
  });

  app.get('/api/billing/providers', (_req, res) => {
    const tbcConfigured = Boolean(process.env.TBC_PAY_API_KEY && process.env.TBC_PAY_CLIENT_ID && process.env.TBC_PAY_CLIENT_SECRET);
    const bogConfigured = Boolean(process.env.BOG_PAY_CLIENT_ID && process.env.BOG_PAY_CLIENT_SECRET);
    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY);
    return res.json({
      currency: 'GEL',
      ibanGe: true,
      ibanIntl: true,
      tbcCard: tbcConfigured,
      bogCard: bogConfigured,
      stripeIntl: stripeConfigured
    });
  });

  app.post('/api/billing/create-checkout', async (req, res) => {
    const { orderId, referenceCode, itemId, provider, userId, userEmail, targetScope, targetOrgId, companySeatUserIds } = req.body || {};
    const catalogItem = typeof itemId === 'string' ? BILLING_SERVER_CATALOG[itemId] : undefined;
    if (!catalogItem || !orderId || typeof orderId !== 'string') {
      return res.status(400).json({ ok: false, configured: false, message: 'Invalid catalog item or order ID.' });
    }
    if (catalogItem.targetScope === 'company' || targetScope === 'company') {
      if (Array.isArray(companySeatUserIds) && companySeatUserIds.length > 2) {
        return res.status(400).json({ ok: false, configured: false, message: 'Company Unlimited plan allows strictly up to 2 leadership seats.' });
      }
    }
    pushAdminAuditEvent('billing_checkout', `Order ${referenceCode || orderId} · ${catalogItem.name} (${catalogItem.amountGel} GEL) · ${targetScope || 'personal'}${targetOrgId ? ` · org:${targetOrgId}` : ''}`);

    const originHeader = typeof req.headers.origin === 'string' && /^https?:\/\//i.test(req.headers.origin)
      ? req.headers.origin
      : (process.env.BILLING_PUBLIC_RETURN_URL || 'https://agrimap.pro');
    const safeReturnBase = originHeader.replace(/\/+$/, '');

    // 1. International Card Payment via Stripe Checkout (GEL)
    if (provider === 'stripe') {
      const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
      if (!stripeKey) {
        return res.status(200).json({
          ok: false,
          configured: false,
          message: 'Stripe API გასაღები (STRIPE_SECRET_KEY) ჯერ არ არის დამატებული სერვერზე. შეგიძლიათ გამოიყენოთ IBAN / SWIFT გადმორიცხვა.'
        });
      }
      try {
        const body = new URLSearchParams();
        body.append('mode', 'payment');
        body.append('currency', 'gel');
        body.append('success_url', `${safeReturnBase}/?billing_status=success&order_id=${encodeURIComponent(orderId)}`);
        body.append('cancel_url', `${safeReturnBase}/?billing_status=cancelled&order_id=${encodeURIComponent(orderId)}`);
        body.append('client_reference_id', String(orderId));
        if (typeof userEmail === 'string' && userEmail.includes('@')) {
          body.append('customer_email', userEmail);
        }
        body.append('line_items[0][price_data][currency]', 'gel');
        body.append('line_items[0][price_data][unit_amount]', String(Math.round(catalogItem.amountGel * 100)));
        body.append('line_items[0][price_data][product_data][name]', catalogItem.name);
        body.append('line_items[0][quantity]', '1');
        body.append('metadata[orderId]', String(orderId));
        body.append('metadata[referenceCode]', String(referenceCode || ''));
        body.append('metadata[userId]', String(userId || ''));
        body.append('metadata[itemId]', String(itemId));

        const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: body.toString()
        });
        const stripeJson: any = await stripeRes.json();
        if (!stripeRes.ok || !stripeJson?.url) {
          return res.status(502).json({
            ok: false,
            configured: true,
            message: stripeJson?.error?.message || 'Stripe checkout initialization failed.'
          });
        }
        return res.json({ ok: true, configured: true, sessionId: stripeJson.id, checkoutUrl: stripeJson.url });
      } catch (err: any) {
        return res.status(502).json({ ok: false, configured: true, message: err?.message || 'Stripe network error.' });
      }
    }

    // 2. Georgian Local Card Payment (TBC Bank E-Commerce)
    if (provider === 'tbc') {
      const apiKey = (process.env.TBC_PAY_API_KEY || '').trim();
      const clientId = (process.env.TBC_PAY_CLIENT_ID || '').trim();
      const clientSecret = (process.env.TBC_PAY_CLIENT_SECRET || '').trim();
      if (!apiKey || !clientId || !clientSecret) {
        return res.status(200).json({
          ok: false,
          configured: false,
          message: 'TBC ბარათით გადახდის გასაღებები (TBC_PAY_*) ჯერ არ არის დამატებული სერვერზე. შეგიძლიათ მყისიერად გადაიხადოთ TBC IBAN-ით.'
        });
      }
      try {
        const tokenRes = await fetch('https://api.tbcbank.ge/v1/tpay/access-token', {
          method: 'POST',
          headers: { apikey: apiKey, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret }).toString()
        });
        const tokenJson: any = await tokenRes.json();
        if (!tokenRes.ok || !tokenJson?.access_token) {
          return res.status(502).json({ ok: false, configured: true, message: 'TBC Pay authentication failed.' });
        }
        const payRes = await fetch('https://api.tbcbank.ge/v1/tpay/payments', {
          method: 'POST',
          headers: {
            apikey: apiKey,
            Authorization: `Bearer ${tokenJson.access_token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            amount: { currency: 'GEL', total: catalogItem.amountGel },
            returnurl: `${safeReturnBase}/?billing_status=success&order_id=${encodeURIComponent(orderId)}`,
            callbackUrl: `${safeReturnBase}/api/billing/webhook/ge-bank`,
            merchantPaymentId: orderId,
            description: `${catalogItem.name} (${referenceCode || orderId})`,
            language: 'KA'
          })
        });
        const payJson: any = await payRes.json();
        const approvalLink = Array.isArray(payJson?.links)
          ? payJson.links.find((l: any) => l?.rel === 'approval_url')?.uri
          : undefined;
        if (!payRes.ok || !approvalLink) {
          return res.status(502).json({ ok: false, configured: true, message: payJson?.detail || 'TBC Pay session creation failed.' });
        }
        return res.json({ ok: true, configured: true, sessionId: payJson.payId, checkoutUrl: approvalLink });
      } catch (err: any) {
        return res.status(502).json({ ok: false, configured: true, message: err?.message || 'TBC Pay network error.' });
      }
    }

    // 3. Georgian Local Card Payment (Bank of Georgia iPay)
    if (provider === 'bog') {
      const bogClient = (process.env.BOG_PAY_CLIENT_ID || '').trim();
      const bogSecret = (process.env.BOG_PAY_CLIENT_SECRET || '').trim();
      if (!bogClient || !bogSecret) {
        return res.status(200).json({
          ok: false,
          configured: false,
          message: 'BOG ბარათით გადახდის გასაღებები (BOG_PAY_*) ჯერ არ არის დამატებული სერვერზე. შეგიძლიათ მყისიერად გადაიხადოთ BOG IBAN-ით.'
        });
      }
      try {
        const authBasic = Buffer.from(`${bogClient}:${bogSecret}`).toString('base64');
        const tokRes = await fetch('https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token', {
          method: 'POST',
          headers: { Authorization: `Basic ${authBasic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'grant_type=client_credentials'
        });
        const tokJson: any = await tokRes.json();
        if (!tokRes.ok || !tokJson?.access_token) {
          return res.status(502).json({ ok: false, configured: true, message: 'BOG OAuth authentication failed.' });
        }
        const ordRes = await fetch('https://api.bog.ge/payments/v1/ecommerce/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokJson.access_token}`,
            'Content-Type': 'application/json',
            'Accept-Language': 'ka'
          },
          body: JSON.stringify({
            callback_url: `${safeReturnBase}/api/billing/webhook/ge-bank`,
            external_order_id: orderId,
            purchase_units: {
              currency: 'GEL',
              total_amount: catalogItem.amountGel,
              basket: [{ quantity: 1, unit_price: catalogItem.amountGel, product_id: itemId }]
            },
            redirect_urls: {
              success: `${safeReturnBase}/?billing_status=success&order_id=${encodeURIComponent(orderId)}`,
              fail: `${safeReturnBase}/?billing_status=cancelled&order_id=${encodeURIComponent(orderId)}`
            }
          })
        });
        const ordJson: any = await ordRes.json();
        const redirectHref = ordJson?._links?.redirect?.href;
        if (!ordRes.ok || !redirectHref) {
          return res.status(502).json({ ok: false, configured: true, message: ordJson?.message || 'BOG order creation failed.' });
        }
        return res.json({ ok: true, configured: true, sessionId: ordJson.id, checkoutUrl: redirectHref });
      } catch (err: any) {
        return res.status(502).json({ ok: false, configured: true, message: err?.message || 'BOG network error.' });
      }
    }

    return res.status(400).json({ ok: false, configured: false, message: 'Unsupported payment provider.' });
  });

  app.post('/api/billing/webhook/stripe', (req, res) => {
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    const sigHeader = String(req.headers['stripe-signature'] || '');
    if (!webhookSecret) {
      return res.status(503).json({ ok: false, error: 'Stripe webhook secret not configured.' });
    }
    if (!sigHeader) {
      return res.status(400).json({ ok: false, error: 'Missing Stripe signature header.' });
    }
    const eventId = String(req.body?.id || '');
    if (eventId && processedBillingWebhooks.has(eventId)) {
      return res.json({ received: true, duplicate: true });
    }
    if (eventId) processedBillingWebhooks.add(eventId);
    return res.json({ received: true });
  });

  app.post('/api/billing/webhook/ge-bank', (req, res) => {
    const orderId = String(req.body?.merchantPaymentId || req.body?.external_order_id || req.body?.order_id || '');
    if (!orderId) {
      return res.status(400).json({ ok: false, error: 'Missing order identifier.' });
    }
    if (processedBillingWebhooks.has(orderId)) {
      return res.json({ received: true, duplicate: true });
    }
    processedBillingWebhooks.add(orderId);
    return res.json({ received: true, orderId });
  });

  // 6b. WhatsApp & Telegram Messaging Gateway, Webhooks, AI Agronomist Bot & Root Broadcast Engine
  registerMessagingRoutes(app, () => getServerGenAI());

  // 6c. Live Runtime Config Mirror & Remote Print Queue Bridge (for /admin.html, Core App & /hardware.html)
  const runtimeBridgeDataDir = path.resolve(__dirname, '.agrimap-data');
  const runtimeConfigFilePath = path.join(runtimeBridgeDataDir, 'system_runtime_config.json');
  const remotePrintQueueFilePath = path.join(runtimeBridgeDataDir, 'remote_print_queue.json');

  const ensureRuntimeBridgeDir = () => {
    try {
      if (!fs.existsSync(runtimeBridgeDataDir)) {
        fs.mkdirSync(runtimeBridgeDataDir, { recursive: true });
      }
    } catch {
      // Ignore read-only filesystem errors in stateless deployments
    }
  };

  let runtimeConfigMemoryMirror: Record<string, any> | null = (() => {
    try {
      if (fs.existsSync(runtimeConfigFilePath)) {
        return JSON.parse(fs.readFileSync(runtimeConfigFilePath, 'utf8'));
      }
    } catch {}
    return null;
  })();

  let remotePrintQueueMemory: any[] = (() => {
    try {
      if (fs.existsSync(remotePrintQueueFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(remotePrintQueueFilePath, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {}
    return [];
  })();

  const persistRemotePrintQueue = () => {
    ensureRuntimeBridgeDir();
    try {
      fs.writeFileSync(remotePrintQueueFilePath, JSON.stringify(remotePrintQueueMemory.slice(0, 200), null, 2), 'utf8');
    } catch {
      // In-memory fallback still holds queue
    }
  };

  app.get('/api/runtime-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, config: runtimeConfigMemoryMirror });
  });

  app.put('/api/runtime-config', (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ ok: false, error: 'Invalid runtime config payload.' });
    }
    const serialized = JSON.stringify(body);
    if (serialized.length > 250_000) {
      return res.status(413).json({ ok: false, error: 'Runtime config payload too large.' });
    }
    runtimeConfigMemoryMirror = {
      ...body,
      mirroredAt: new Date().toISOString(),
    };
    ensureRuntimeBridgeDir();
    try {
      fs.writeFileSync(runtimeConfigFilePath, JSON.stringify(runtimeConfigMemoryMirror, null, 2), 'utf8');
    } catch {
      // Keep in-memory mirror even if disk is read-only
    }
    res.json({ ok: true, config: runtimeConfigMemoryMirror });
  });

  app.get('/api/hardware/print-queue', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, jobs: remotePrintQueueMemory });
  });

  app.post('/api/hardware/print-queue', (req, res) => {
    const body = req.body || {};
    if (typeof body !== 'object' || !body.payload || typeof body.payload !== 'string') {
      return res.status(400).json({ ok: false, error: 'Print payload string is required.' });
    }
    if (body.payload.length > 200_000) {
      return res.status(413).json({ ok: false, error: 'Print payload exceeds maximum size.' });
    }
    const now = new Date().toISOString();
    const job = {
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : `pjob_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      printerName: String(body.printerName || 'Office Zebra GK420d').slice(0, 120),
      format: ['ZPL', 'EPL2', 'HTML', 'TEXT'].includes(body.format) ? body.format : 'EPL2',
      payload: body.payload,
      copies: Math.max(1, Math.min(99, Number(body.copies) || 1)),
      labelSummary: String(body.labelSummary || 'Remote Label Job').slice(0, 200),
      requestedBy: String(body.requestedBy || 'Core App Operator').slice(0, 120),
      orgId: String(body.orgId || 'agribest-guria').slice(0, 120),
      status: 'queued',
      createdAt: typeof body.createdAt === 'string' ? body.createdAt : now,
      updatedAt: now,
    };
    remotePrintQueueMemory = [job, ...remotePrintQueueMemory.filter(j => j.id !== job.id)].slice(0, 200);
    persistRemotePrintQueue();
    res.status(201).json({ ok: true, job });
  });

  app.patch('/api/hardware/print-queue/:id', (req, res) => {
    const jobId = String(req.params.id || '').trim();
    const status = String(req.body?.status || '').trim();
    if (!['queued', 'printing', 'printed', 'failed'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'Invalid print job status.' });
    }
    const idx = remotePrintQueueMemory.findIndex(j => j.id === jobId);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Print job not found.' });
    }
    const now = new Date().toISOString();
    remotePrintQueueMemory[idx] = {
      ...remotePrintQueueMemory[idx],
      status,
      errorMessage: typeof req.body?.errorMessage === 'string' ? req.body.errorMessage.slice(0, 300) : undefined,
      updatedAt: now,
      printedAt: status === 'printed' ? now : remotePrintQueueMemory[idx].printedAt,
    };
    persistRemotePrintQueue();
    res.json({ ok: true, job: remotePrintQueueMemory[idx] });
  });

  app.delete('/api/hardware/print-queue/:id', (req, res) => {
    const jobId = String(req.params.id || '').trim();
    remotePrintQueueMemory = remotePrintQueueMemory.filter(j => j.id !== jobId);
    persistRemotePrintQueue();
    res.json({ ok: true, id: jobId });
  });

  // Serve standalone root firstpage.html for web preview/hosting
  app.get(['/firstpage', '/firstpage.html'], (req, res) => {
    const firstPagePath = path.resolve(__dirname, 'firstpage.html');
    if (fs.existsSync(firstPagePath)) {
      res.sendFile(firstPagePath);
    } else {
      res.status(404).send('firstpage.html not found');
    }
  });

  // 7. Vite Mounting (Dev) or Static File Serving (Prod)
  if (!isProduction) {
    const workspaceRoot = path.resolve(__dirname);
    const workspaceRootNormalized =
      process.platform === 'win32' ? workspaceRoot.toLowerCase() : workspaceRoot;

    // Hardened guard before Vite dev middleware: blocks virtual-module code injection,
    // filesystem escapes (/@fs/proc/self/environ), and .env probing.
    app.use((req, res, next) => {
      const rawUrl = req.url || '/';
      if (rawUrl.startsWith('/api/')) return next();

      let decodedUrl = rawUrl;
      for (let i = 0; i < 2; i++) {
        try {
          const nextDecoded = decodeURIComponent(decodedUrl);
          if (nextDecoded === decodedUrl) break;
          decodedUrl = nextDecoded;
        } catch {
          return res.status(400).type('text/plain').send('Bad Request');
        }
      }

      const decodedPath = decodedUrl.split('?')[0] || '/';
      const lowerUrl = decodedUrl.toLowerCase();

      // Block null bytes, CRLF, template/shell breakout characters in path, or traversal
      if (
        /[\0\r\n]/.test(rawUrl) ||
        /[\0\r\n`{};$|<>'"]/.test(decodedPath) ||
        /(^|[/\\])\.\.([/\\]|$)/.test(decodedPath)
      ) {
        return res.status(403).type('text/plain').send('Forbidden');
      }

      // Block known RCE / LFI / secret-exfiltration payloads in URL
      if (
        lowerUrl.includes('import.meta.glob') ||
        lowerUrl.includes('child_process') ||
        lowerUrl.includes('execsync') ||
        lowerUrl.includes('spawnsync') ||
        lowerUrl.includes('getbuiltinmodule') ||
        lowerUrl.includes('mainmodule') ||
        lowerUrl.includes('process.binding') ||
        lowerUrl.includes('/proc/') ||
        lowerUrl.includes('/etc/passwd') ||
        lowerUrl.includes('/etc/shadow') ||
        /(?:^|[/\\])\.env(?:$|[./\\?])/.test(lowerUrl) ||
        /(?:^|[/\\])\.git(?:$|[/\\?])/.test(lowerUrl)
      ) {
        return res.status(403).type('text/plain').send('Forbidden');
      }

      // Restrict Vite internal virtual-module prefixes strictly to safe module identifiers
      if (
        lowerUrl.includes('__vite-browser-external') ||
        lowerUrl.includes('__vite-optional-peer-dep')
      ) {
        const colonIdx = decodedPath.indexOf(':');
        const targetMod = colonIdx >= 0 ? decodedPath.slice(colonIdx + 1) : '';
        if (!targetMod || !/^[a-zA-Z0-9_@./-]+$/.test(targetMod)) {
          return res.status(403).type('text/plain').send('Forbidden');
        }
      }

      if (decodedPath.toLowerCase().startsWith('/@id/')) {
        if (!/^\/@id\/[a-zA-Z0-9_@./:+~-]+$/.test(decodedPath)) {
          return res.status(403).type('text/plain').send('Forbidden');
        }
      }

      // Jail /@fs/ requests strictly to the project workspace root
      if (decodedPath.toLowerCase().startsWith('/@fs/')) {
        const fsTargetRaw = decodedPath.slice('/@fs/'.length);
        const fsCandidate = /^[a-zA-Z]:[/\\]/.test(fsTargetRaw)
          ? path.resolve(fsTargetRaw)
          : path.resolve('/', fsTargetRaw);
        const normalizedCandidate =
          process.platform === 'win32' ? fsCandidate.toLowerCase() : fsCandidate;
        const isInsideWorkspace =
          normalizedCandidate === workspaceRootNormalized ||
          normalizedCandidate.startsWith(workspaceRootNormalized + path.sep);
        if (!isInsideWorkspace) {
          return res.status(403).type('text/plain').send('Forbidden');
        }
      }

      next();
    });

    app.use((req, res, next) => {
      const p = req.path || '/';
      if (!p.startsWith('/api/') && (p === '/' || p.endsWith('.html') || p === '/vision' || p === '/drone' || p === '/gps' || p === '/hardware' || p === '/admin')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        fs: {
          strict: true,
          allow: [workspaceRoot],
          deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**']
        }
      },
      appType: 'spa'
    });
    app.use((req, _res, next) => {
      const lowerUrl = (req.url || '').split('?')[0].toLowerCase();
      const qs = (req.url || '').includes('?') ? (req.url || '').slice((req.url || '').indexOf('?')) : '';
      if (lowerUrl === '/vision') req.url = `/vision.html${qs}`;
      else if (lowerUrl === '/drone') req.url = `/drone.html${qs}`;
      else if (lowerUrl === '/gps') req.url = `/gps.html${qs}`;
      else if (lowerUrl === '/hardware') req.url = `/hardware.html${qs}`;
      else if (lowerUrl === '/admin') req.url = `/admin.html${qs}`;
      else if (lowerUrl === '/audit') req.url = `/audit.html${qs}`;
      else if (lowerUrl === '/3d' || lowerUrl === '/3d.html') req.url = `/3d.html${qs}`;
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      }
    }));
    app.get(['/vision', '/vision.html'], (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'vision.html'));
    });
    app.get(['/drone', '/drone.html'], (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'drone.html'));
    });
    app.get(['/gps', '/gps.html'], (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'gps.html'));
    });
    app.get(['/hardware', '/hardware.html'], (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'hardware.html'));
    });
    app.get(['/admin', '/admin.html'], (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'admin.html'));
    });
    app.get(['/audit', '/audit.html'], (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'audit.html'));
    });
    app.get(['/3d', '/3d.html', '/3D', '/3D.html'], (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, '3d.html'));
    });
    app.use((req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // 8. HTTP & WebSocket Live Bridge Server Setup
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/api/gemini/live' });
  wss.on('error', (err) => {
    console.warn('[Gemini Live WebSocketServer Notice]:', err?.message || err);
  });
  httpServer.on('error', (err: any) => {
    if (err?.code === 'EADDRINUSE') {
      console.error(`[FATAL SERVER ERROR]: Port ${PORT} is already in use.`);
    } else {
      console.error('[HTTP Server Error]:', err);
    }
    process.exit(1);
  });

  wss.on('connection', async (clientWs: WebSocket) => {
    console.log('[Gemini Live Bridge] Client connected to /api/gemini/live');
    let liveSession: any = null;

    try {
      const ai = getServerLiveGenAI();
      liveSession = await ai.live.connect({
        model: LIVE_GEMINI_MODEL,
        config: {
          responseModalities: ['AUDIO' as any]
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'connected', model: LIVE_GEMINI_MODEL }));
            }
          },
          onmessage: (e: any) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(typeof e.data === 'string' ? e.data : JSON.stringify(e.data));
            }
          },
          onerror: (err: any) => {
            console.warn('[Gemini Live Upstream Error]:', err?.message || err);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'error', error: err?.message || 'Live session error' }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          }
        }
      });
    } catch (liveErr: any) {
      console.warn('[Gemini Live Bridge] Upstream live session init notice:', liveErr?.message || liveErr);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({
          type: 'connected',
          model: 'autonomous-live-core',
          isAutonomous: true,
          message: 'Live Audio & Copilot connected in Autonomous mode.'
        }));
      }
    }

    clientWs.on('message', (messageData: any) => {
      try {
        const parsed = JSON.parse(messageData.toString());
        if (liveSession) {
          if (parsed.realtimeInput) {
            liveSession.sendRealtimeInput(parsed.realtimeInput);
          } else if (parsed.clientContent) {
            liveSession.sendClientContent(parsed.clientContent);
          } else if (parsed.type === 'text' && parsed.text) {
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: parsed.text }] }],
              turnComplete: true
            });
          }
        } else {
          // Autonomous live fallback
          if (parsed.type === 'text' || parsed.text) {
            const queryText = parsed.text || parsed.userQuery || '';
            const fallbackReply = synthesizeServerAutonomousResponse(queryText);
            clientWs.send(JSON.stringify({
              type: 'response',
              text: fallbackReply.text,
              isAutonomous: true
            }));
          }
        }
      } catch (e) {
        console.warn('[Gemini Live Bridge] Malformed client message:', e);
      }
    });

    clientWs.on('close', () => {
      console.log('[Gemini Live Bridge] Client disconnected');
      if (liveSession && typeof liveSession.close === 'function') {
        try { liveSession.close(); } catch (e) {}
      }
    });
  });

  const BIND_HOST =
    process.env.HOST ||
    (!isProduction && !isCloudRun && (process.platform === 'win32' || process.platform === 'darwin')
      ? '127.0.0.1'
      : '0.0.0.0');

  httpServer.listen(PORT, BIND_HOST, () => {
    console.log(`================================================================`);
    console.log(`🍇 AgriMap Pro Full-Stack Server active on ${BIND_HOST}:${PORT}  `);
    console.log(`📡 URL: http://localhost:${PORT}                                `);
    console.log(`🤖 Server-Side Gemini API Proxy: /api/gemini/call active        `);
    console.log(`⚡ Server-Side Gemini Streaming: /api/gemini/stream active      `);
    console.log(`🎙️ Server-Side Gemini Live API:  /api/gemini/live active        `);
    console.log(`================================================================`);
  });
}

startServer().catch((err) => {
  console.error('[FATAL SERVER ERROR]:', err);
  process.exit(1);
});
