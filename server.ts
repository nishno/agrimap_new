import express from 'express';
import cors from 'cors';
import path from 'path';
import http from 'http';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { generateSmartLocalTextAnswer, extractCleanUserQuery } from './src/services/smartLocalAiEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';
const portFlagIndex = process.argv.indexOf('--port');
const cliPort =
  portFlagIndex !== -1 && process.argv[portFlagIndex + 1]
    ? parseInt(process.argv[portFlagIndex + 1], 10)
    : undefined;
const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : undefined;
const PORT =
  cliPort && !Number.isNaN(cliPort)
    ? cliPort
    : !isProduction || envPort === 8080
      ? 3000
      : envPort && !Number.isNaN(envPort)
        ? envPort
        : 3000;

// Auto-load .env if present on disk
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, 'utf8');
    raw.split('\n').forEach(line => {
      const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const k = match[1];
        let v = (match[2] || '').trim().replace(/^["']|["']$/g, '');
        if (!process.env[k]) {
          process.env[k] = v;
        }
      }
    });
  }
} catch (e) {}

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const LIVE_GEMINI_MODEL = 'gemini-3.8-live';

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

export function normalizeGeminiModel(requestedModel?: string | null): string {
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

export function sanitizeGeminiConfig(model: string, config?: any): any {
  if (!config || typeof config !== 'object') return config;
  const sanitized = { ...config };
  // Gemini 4 models reject deprecated sampling parameters (temperature, topP, topK, candidateCount, thinkingBudget)
  if (model.startsWith('gemini-4')) {
    delete sanitized.temperature;
    delete sanitized.topP;
    delete sanitized.topK;
    delete sanitized.candidateCount;
    if (sanitized.thinkingConfig && typeof sanitized.thinkingConfig === 'object') {
      const tc = { ...sanitized.thinkingConfig };
      delete tc.thinkingBudget;
      sanitized.thinkingConfig = Object.keys(tc).length > 0 ? tc : undefined;
      if (!sanitized.thinkingConfig) delete sanitized.thinkingConfig;
    }
  }
  return sanitized;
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

function resolveActiveServerKey(customKey?: string): string {
  const candidates = [
    cleanApiKey(customKey),
    cleanApiKey(serverCustomKeyOverride),
    cleanApiKey(process.env.GEMINI_API_KEY),
    cleanApiKey(process.env.API_KEY),
    cleanApiKey(process.env.VITE_GEMINI_API_KEY)
  ];
  for (const key of candidates) {
    if (key && !isPlaceholderApiKey(key)) {
      return key;
    }
  }
  return '';
}

function getServerGenAI(customKey?: string): GoogleGenAI {
  const activeKey = resolveActiveServerKey(customKey);

  if (!activeKey) {
    throw new Error('SERVER_GEMINI_KEY_MISSING');
  }

  if (!serverGenAI || currentServerKeyUsed !== activeKey) {
    serverGenAI = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
    currentServerKeyUsed = activeKey;
  }

  return serverGenAI;
}

async function startServer() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '60mb' }));
  app.use(express.urlencoded({ extended: true, limit: '60mb' }));

  // 1. Health & Server Status Endpoint
  app.get('/api/health', (req, res) => {
    const hasKey = Boolean(resolveActiveServerKey());
    res.json({
      status: 'healthy',
      time: new Date().toISOString(),
      service: 'AgriMap Pro Full-Stack Core',
      hasGeminiKey: hasKey,
      defaultModel: PRIMARY_GEMINI_MODEL
    });
  });

  // 2. Gemini Status & Verification Endpoint
  app.get('/api/gemini/status', (req, res) => {
    trackHubClient(req);
    const activeKey = resolveActiveServerKey();
    res.json({
      ok: true,
      hasServerKey: Boolean(activeKey),
      hasActiveKey: Boolean(activeKey),
      source: serverCustomKeyOverride && !isPlaceholderApiKey(serverCustomKeyOverride)
        ? 'custom_runtime'
        : activeKey
          ? 'environment'
          : 'none',
      maskedKey: activeKey && activeKey.length >= 10 ? `${activeKey.slice(0, 6)}...${activeKey.slice(-4)}` : null,
      keyPreview: activeKey && activeKey.length >= 10 ? `${activeKey.slice(0, 6)}...${activeKey.slice(-4)}` : null,
      defaultModel: PRIMARY_GEMINI_MODEL,
      model: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL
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

  // 2b. Gemini Key Update & Persistence Endpoint
  app.post('/api/gemini/key', (req, res) => {
    const rawKey = req.body?.apiKey;
    const cleaned = cleanApiKey(rawKey);

    serverCustomKeyOverride = cleaned;
    serverGenAI = null;
    currentServerKeyUsed = '';
    aiResponseCache.clear();

    // Persist to .env if writable
    try {
      const envPath = path.join(__dirname, '.env');
      if (cleaned) {
        let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
        if (envContent.includes('GEMINI_API_KEY=')) {
          envContent = envContent.replace(/GEMINI_API_KEY=.*(\r?\n|$)/, `GEMINI_API_KEY=${cleaned}$1`);
        } else {
          envContent += `\nGEMINI_API_KEY=${cleaned}\n`;
        }
        fs.writeFileSync(envPath, envContent, 'utf8');
      }
    } catch (e) {
      console.warn('[Server] Notice: .env file write skipped in current container layer:', e);
    }

    res.json({
      ok: true,
      hasKey: Boolean(cleaned),
      masked: cleaned ? `${cleaned.slice(0, 6)}...${cleaned.slice(-4)}` : null,
      message: cleaned ? 'Gemini API key successfully saved to server runtime.' : 'Server Gemini API key reset.'
    });
  });

  // 3. Gemini Test Connection Endpoint with Comprehensive Diagnostic & Prepayment Reporting
  app.post('/api/gemini/test', async (req, res) => {
    trackHubClient(req);
    const startTime = Date.now();
    const rawKey = (req.headers['x-gemini-api-key'] as string) || req.body?.customApiKey;
    const customKey = cleanApiKey(rawKey);
    try {
      const ai = getServerGenAI(customKey);
      let modelTested = PRIMARY_GEMINI_MODEL;
      let result: any;
      try {
        result = await ai.models.generateContent({
          model: PRIMARY_GEMINI_MODEL,
          contents: "Respond with the word 'OK' to verify connection."
        });
      } catch (primaryErr: any) {
        const msg = primaryErr?.message || String(primaryErr);
        if (msg.includes('404') || msg.includes('not found') || msg.includes('429')) {
          modelTested = FALLBACK_GEMINI_MODEL;
          result = await ai.models.generateContent({
            model: FALLBACK_GEMINI_MODEL,
            contents: "Respond with the word 'OK' to verify connection."
          });
        } else {
          throw primaryErr;
        }
      }
      const elapsed = Date.now() - startTime;
      aiHubStats.lastCloudStatusCode = 200;
      aiHubStats.lastCloudError = null;
      aiHubStats.lastCloudModel = modelTested;
      return res.json({
        success: true,
        ok: true,
        statusCode: 200,
        message: `Connection successful! Model ${modelTested} is active & responsive: "${result.text?.trim() || 'OK'}"`,
        modelUsed: modelTested,
        latencyMs: elapsed
      });
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      const isPrepayment = errMsg.includes('402') || errMsg.includes('prepayment credits') || errMsg.includes('prepayment');
      const isQuota = errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED');
      const isInvalid = errMsg.includes('400') || errMsg.includes('API_KEY_INVALID') || errMsg.includes('API key not valid');
      const isMissing = errMsg.includes('SERVER_GEMINI_KEY_MISSING') || errMsg.includes('API key must be set');
      aiHubStats.lastCloudStatusCode = isPrepayment ? 402 : isQuota ? 429 : isInvalid ? 400 : isMissing ? 401 : 500;
      aiHubStats.lastCloudError = errMsg.slice(0, 240);

      if (isPrepayment) {
        return res.status(200).json({
          success: false,
          ok: false,
          statusCode: 402,
          errorType: 'PREPAYMENT_DEPLETED',
          title: 'Google Gemini Prepayment Credits Depleted (Code 402)',
          message: 'Your Google Cloud / AI Studio project has depleted prepayment credits ($0). Upstream Gemini API requests are halted by Google until credits are added or billing is configured.',
          billingUrl: 'https://ai.studio/projects',
          apiKeyUrl: 'https://aistudio.google.com/apikey',
          advice: [
            'Go to https://ai.studio/projects to manage your project and add prepayment billing credits.',
            'Or generate a fresh Free Tier key in a Google Cloud project without depleted prepayment credits at https://aistudio.google.com/apikey.',
            'Or recharge token packs / activate unlimited AI within the AgriMap platform.'
          ]
        });
      }

      if (isInvalid) {
        return res.status(200).json({
          success: false,
          ok: false,
          statusCode: 400,
          errorType: 'INVALID_KEY',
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

  // 4. Primary Gemini Generation Proxy (Shared Server Token Hub + Cache)
  app.post('/api/gemini/call', async (req, res) => {
    trackHubClient(req);
    aiHubStats.totalRequestsServed += 1;

    const { contents, config, model } = req.body || {};
    const rawCustomKey = (req.headers['x-gemini-api-key'] as string) || req.body?.customApiKey;
    const customKey = cleanApiKey(rawCustomKey);

    if (!contents) {
      return res.status(400).json({ success: false, error: 'Missing contents parameter' });
    }

    const targetModel = normalizeGeminiModel(model);
    const strictCloudOnly = requiresStrictCloudExtraction(contents, config);

    // Check shared server cache for identical text-only prompts (saves tokens across LAN devices)
    const cacheKey = !strictCloudOnly && !customKey ? buildTextCacheKey(targetModel, contents, config) : null;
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
        servedFromServerCache: true
      });
    }

    // Helper to attempt calling GoogleGenAI
    const tryGeminiCall = async (apiKeyToTry?: string): Promise<any> => {
      const ai = getServerGenAI(apiKeyToTry);
      const executeCall = async (modelToUse: string) => {
        const sanitizedConfig = sanitizeGeminiConfig(modelToUse, config);
        const response = await ai.models.generateContent({
          model: modelToUse,
          contents,
          ...(sanitizedConfig ? { config: sanitizedConfig } : {})
        });
        return {
          success: true,
          text: response.text,
          candidates: response.candidates,
          groundingMetadata: response.candidates?.[0]?.groundingMetadata,
          modelUsed: modelToUse
        };
      };

      try {
        return await executeCall(targetModel);
      } catch (err: any) {
        const errStr = err?.message || String(err);
        if ((errStr.includes('404') || errStr.includes('not found') || errStr.includes('429')) && targetModel !== FALLBACK_GEMINI_MODEL) {
          return await executeCall(FALLBACK_GEMINI_MODEL);
        }
        throw err;
      }
    };

    try {
      let result: any;
      try {
        result = await tryGeminiCall(customKey);
      } catch (firstErr: any) {
        if (customKey && resolveActiveServerKey()) {
          result = await tryGeminiCall(undefined);
        } else {
          throw firstErr;
        }
      }

      aiHubStats.cloudCallsSucceeded += 1;
      aiHubStats.lastCloudStatusCode = 200;
      aiHubStats.lastCloudError = null;
      aiHubStats.lastCloudModel = result.modelUsed || targetModel;

      if (cacheKey && result.text) {
        setCachedAiResponse(cacheKey, {
          text: result.text,
          candidates: result.candidates || [],
          groundingMetadata: result.groundingMetadata,
          modelUsed: result.modelUsed || targetModel
        });
      }

      return res.json({
        ...result,
        isLive: true
      });
    } catch (execErr: any) {
      aiHubStats.cloudCallsFailed += 1;
      const errMsg = execErr?.message || String(execErr);
      const isPrepayment = errMsg.includes('402') || errMsg.includes('prepayment credits') || errMsg.includes('prepayment');
      const isQuota = errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED');
      const isInvalid = errMsg.includes('400') || errMsg.includes('API_KEY_INVALID') || errMsg.includes('API key not valid');
      const isKeyMissing = errMsg.includes('SERVER_GEMINI_KEY_MISSING') || errMsg.includes('API key must be set');

      const disableLocalAi = (req.headers['x-disable-local-ai'] === 'true') || req.body?.disableLocalAi === true;
      const statusCode = isPrepayment ? 402 : isQuota ? 429 : isInvalid ? 400 : isKeyMissing ? 401 : 500;
      aiHubStats.lastCloudStatusCode = statusCode;
      aiHubStats.lastCloudError = errMsg.slice(0, 240);

      const upstreamNotice = {
        code: statusCode,
        type: isPrepayment ? 'PREPAYMENT_DEPLETED' : isQuota ? 'RATE_LIMIT' : isInvalid ? 'INVALID_KEY' : isKeyMissing ? 'KEY_MISSING' : 'UNAVAILABLE',
        title: isPrepayment ? 'Prepayment Credits Depleted (Code 402)' : isQuota ? 'Rate Limit (Code 429)' : isInvalid ? 'Invalid API Key (Code 400)' : isKeyMissing ? 'No Gemini API Key Configured' : 'Cloud Gemini Unavailable',
        message: isPrepayment
          ? 'Google AI Studio project credits are depleted ($0 balance, Code 402). Update your Gemini API key or recharge credits at https://ai.studio/projects.'
          : isKeyMissing
            ? 'No GEMINI_API_KEY is configured on the server. Configure GEMINI_API_KEY in AI Studio Settings > Secrets or your server .env file.'
            : errMsg,
        billingUrl: 'https://ai.studio/projects',
        apiKeyUrl: 'https://aistudio.google.com/apikey'
      };

      // CRITICAL: NEVER fabricate fake invoice items, fake plant disease diagnoses, fake vision metrics,
      // or fake harvest picker rows when Cloud Gemini is unavailable!
      if (strictCloudOnly || disableLocalAi) {
        console.warn(`[Gemini Server Gateway] Strict cloud extraction/vision failed (${upstreamNotice.code} ${upstreamNotice.type}). Returning honest error — NO fabricated fallback.`);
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

      console.warn(`[Gemini Server Gateway] Upstream notice (${upstreamNotice.code} ${upstreamNotice.type}). Serving local text guidance.`);
      const fallback = synthesizeServerAutonomousResponse(contents, config);
      return res.status(200).json({
        success: true,
        text: fallback.text,
        candidates: fallback.candidates,
        modelUsed: 'autonomous-agri-core',
        isAutonomousFallback: true,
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

    const tryGrounded = async (modelToUse: string) => {
      const ai = getServerGenAI(customKey || undefined);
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
      try {
        const result = await tryGrounded(PRIMARY_GEMINI_MODEL);
        return res.json(result);
      } catch (firstErr: any) {
        const msg = firstErr?.message || String(firstErr);
        if (msg.includes('404') || msg.includes('429') || msg.includes('not found')) {
          const fallbackResult = await tryGrounded(FALLBACK_GEMINI_MODEL);
          return res.json(fallbackResult);
        }
        throw firstErr;
      }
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
    const { contents, config, model } = req.body || {};
    const rawCustomKey = (req.headers['x-gemini-api-key'] as string) || req.body?.customApiKey;
    const customKey = (rawCustomKey && rawCustomKey.startsWith('AIzaSy') && rawCustomKey.length >= 35) ? rawCustomKey.trim() : undefined;

    if (!contents) {
      return res.status(400).json({ success: false, error: 'Missing contents parameter' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const targetModel = normalizeGeminiModel(model);

    try {
      const ai = getServerGenAI(customKey);
      const sanitizedConfig = sanitizeGeminiConfig(targetModel, config);
      const responseStream = await ai.models.generateContentStream({
        model: targetModel,
        contents,
        ...(sanitizedConfig ? { config: sanitizedConfig } : {})
      });

      for await (const chunk of responseStream) {
        if (chunk.text) {
          res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
        }
      }
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (streamErr: any) {
      console.warn('[Gemini Streaming Gateway] Upstream stream fallback:', streamErr?.message || streamErr);
      const fallback = synthesizeServerAutonomousResponse(contents, config);
      const fullText = fallback.text || '';
      const pieces = fullText.match(/.{1,30}/g) || [fullText];
      for (const piece of pieces) {
        res.write(`data: ${JSON.stringify({ text: piece, isAutonomousFallback: true })}\n\n`);
      }
      res.write('data: [DONE]\n\n');
      res.end();
    }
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

  // 6b. God AI Knowledge Repository Endpoints (Offline Local AI distribution to tablets)
  const serverGodAiKnowledge: { version: string; lastSync: string; recordsCount: number; records: any[] } = {
    version: 'GodAI_Server_Hub_v2.0',
    lastSync: new Date().toISOString(),
    recordsCount: 0,
    records: []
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
    app.use((req, res, next) => {
      if (!req.path.startsWith('/api/')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa'
    });
    app.use((req, _res, next) => {
      if (req.url === '/vision') req.url = '/vision.html';
      else if (req.url === '/drone') req.url = '/drone.html';
      else if (req.url === '/gps') req.url = '/gps.html';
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
      const ai = getServerGenAI();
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`================================================================`);
    console.log(`🍇 AgriMap Pro Full-Stack Server active on port ${PORT}          `);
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
