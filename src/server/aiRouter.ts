import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  AiBillingMeter,
  AiDiagnosticErrorCategory,
  AiProviderDiagnosticResult,
  AiProviderHealth,
  AiProviderId,
  AiRouterConfig,
  AiTaskCategory,
  AiTaskRouteRule,
  FeedbackContextSnapshot,
  isRootSuperAdminEmail
} from '../types/aiGovernance.ts';

export const DEFAULT_GEMINI_PRIMARY = 'gemini-4-hydrogen';
export const DEFAULT_GEMINI_FALLBACK = 'gemini-3.5-flash-lite';

export const DEFAULT_TASK_ROUTES: Record<AiTaskCategory, AiTaskRouteRule> = {
  agronomy_deep: {
    task: 'agronomy_deep',
    labelKa: 'აგრონომია, დაავადებები და ღრმა ანალიზი',
    labelEn: 'Agronomy, Diseases & Deep Analysis',
    primaryProvider: 'anthropic',
    primaryModelLabel: 'Claude 3.5 / 3.7 Sonnet',
    primaryModelApi: 'claude-3-7-sonnet-20250219',
    fallbackProvider: 'gemini',
    fallbackModelLabel: 'Gemini 4 / 3.5 Flash Lite',
    fallbackModelApi: DEFAULT_GEMINI_PRIMARY,
    baseCreditWeight: 2
  },
  daily_assistant: {
    task: 'daily_assistant',
    labelKa: 'ყოველდღიური ბრიფინგი, რუკები და AI ასისტენტი',
    labelEn: 'Daily Briefing, Maps & AI Assistant',
    primaryProvider: 'gemini',
    primaryModelLabel: 'Gemini 4 / 3.5 Flash Lite',
    primaryModelApi: DEFAULT_GEMINI_PRIMARY,
    fallbackProvider: 'openai',
    fallbackModelLabel: 'GPT-4o-mini',
    fallbackModelApi: 'gpt-4o-mini',
    baseCreditWeight: 1
  },
  document_ocr: {
    task: 'document_ocr',
    labelKa: 'ინვოისების, PDF-ებისა და ხელნაწერების OCR',
    labelEn: 'Invoices, PDFs & Handwriting OCR',
    primaryProvider: 'gemini',
    primaryModelLabel: 'Gemini 4 / 3.5 Flash Lite',
    primaryModelApi: DEFAULT_GEMINI_PRIMARY,
    fallbackProvider: 'openai',
    fallbackModelLabel: 'GPT-4o',
    fallbackModelApi: 'gpt-4o',
    baseCreditWeight: 2
  },
  data_calculation: {
    task: 'data_calculation',
    labelKa: 'დიდი ცხრილებისა და მონაცემების კალკულაცია',
    labelEn: 'Large Tables & Financial Calculation',
    primaryProvider: 'deepseek',
    primaryModelLabel: 'DeepSeek V3 / R1',
    primaryModelApi: 'deepseek-chat',
    fallbackProvider: 'openai',
    fallbackModelLabel: 'GPT-4o-mini',
    fallbackModelApi: 'gpt-4o-mini',
    baseCreditWeight: 1
  },
  chat_analysis: {
    task: 'chat_analysis',
    labelKa: 'კომუნიკატორის დისკუსიების AI ანალიზი (!)',
    labelEn: 'Communicator Discussion AI Analysis (!)',
    primaryProvider: 'gemini',
    primaryModelLabel: 'Gemini 4 / 3.5 Flash Lite',
    primaryModelApi: DEFAULT_GEMINI_PRIMARY,
    fallbackProvider: 'anthropic',
    fallbackModelLabel: 'Claude 3.5 Sonnet',
    fallbackModelApi: 'claude-3-5-sonnet-latest',
    baseCreditWeight: 1
  },
  feedback_agent: {
    task: 'feedback_agent',
    labelKa: 'Customer Feedback აგენტი (უფასო სისტემური სერვისი)',
    labelEn: 'Customer Feedback Agent (Free System Service)',
    primaryProvider: 'gemini',
    primaryModelLabel: 'Gemini 4 / 3.5 Flash Lite',
    primaryModelApi: DEFAULT_GEMINI_PRIMARY,
    fallbackProvider: 'openai',
    fallbackModelLabel: 'GPT-4o-mini',
    fallbackModelApi: 'gpt-4o-mini',
    isFreeSystemService: true,
    baseCreditWeight: 0
  }
};

const PROVIDER_DISPLAY_NAMES: Record<AiProviderId, string> = {
  gemini: 'Google Gemini (4 Hydrogen / 3.5 Flash Lite)',
  anthropic: 'Anthropic Claude (3.5 / 3.7 Sonnet)',
  openai: 'OpenAI (GPT-4o / GPT-4o-mini)',
  deepseek: 'DeepSeek (V3 / R1)',
  ollama: 'Local Office Ollama (Gemma 2 / Qwen 2.5 / Llama 3.2 Vision)'
};

const PROVIDER_USD_PER_1K_TOKENS: Record<AiProviderId, number> = {
  gemini: 0.0005,
  anthropic: 0.003,
  openai: 0.0015,
  deepseek: 0.00035,
  ollama: 0
};

const SINGLE_PROVIDER_DEFAULT_MODELS: Record<AiProviderId, { label: string; api: string }> = {
  gemini: { label: 'Gemini 4 / 3.5 Flash Lite', api: DEFAULT_GEMINI_PRIMARY },
  anthropic: { label: 'Claude 3.7 Sonnet', api: 'claude-3-7-sonnet-20250219' },
  openai: { label: 'GPT-4o / GPT-4o-mini', api: 'gpt-4o-mini' },
  deepseek: { label: 'DeepSeek V3 / R1', api: 'deepseek-chat' },
  ollama: { label: 'Local Ollama (Qwen 2.5 / Gemma 2)', api: 'qwen2.5:14b' }
};

const ROUTER_CONFIG_FILE = path.resolve(process.cwd(), '.ai-router-config.json');

let activeRouterConfig: AiRouterConfig = {
  routingMode: 'multi_provider',
  singleProvider: 'gemini',
  singleProviderModelLabel: SINGLE_PROVIDER_DEFAULT_MODELS.gemini.label,
  allowEmergencyFallback: true,
  markupMultiplier: 2.5,
  freeTierDailyLimit: 4,
  routes: JSON.parse(JSON.stringify(DEFAULT_TASK_ROUTES)),
  updatedAt: new Date().toISOString(),
  updatedBy: 'system'
};

// Load persisted config if present
try {
  if (fs.existsSync(ROUTER_CONFIG_FILE)) {
    const raw = fs.readFileSync(ROUTER_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.routingMode === 'multi_provider' || parsed.routingMode === 'single_provider')) {
      activeRouterConfig = {
        ...activeRouterConfig,
        ...parsed,
        routes: {
          ...DEFAULT_TASK_ROUTES,
          ...(parsed.routes || {})
        }
      };
    }
  }
} catch {
  // non-fatal
}

const providerHealthMap: Record<AiProviderId, AiProviderHealth> = {
  gemini: {
    provider: 'gemini',
    displayName: PROVIDER_DISPLAY_NAMES.gemini,
    configuredOnServer: false,
    requestsSucceeded: 0,
    requestsFailed: 0,
    fallbacksTriggered: 0,
    avgLatencyMs: 0,
    lastError: null,
    lastUsedAt: null
  },
  anthropic: {
    provider: 'anthropic',
    displayName: PROVIDER_DISPLAY_NAMES.anthropic,
    configuredOnServer: false,
    requestsSucceeded: 0,
    requestsFailed: 0,
    fallbacksTriggered: 0,
    avgLatencyMs: 0,
    lastError: null,
    lastUsedAt: null
  },
  openai: {
    provider: 'openai',
    displayName: PROVIDER_DISPLAY_NAMES.openai,
    configuredOnServer: false,
    requestsSucceeded: 0,
    requestsFailed: 0,
    fallbacksTriggered: 0,
    avgLatencyMs: 0,
    lastError: null,
    lastUsedAt: null
  },
  deepseek: {
    provider: 'deepseek',
    displayName: PROVIDER_DISPLAY_NAMES.deepseek,
    configuredOnServer: false,
    requestsSucceeded: 0,
    requestsFailed: 0,
    fallbacksTriggered: 0,
    avgLatencyMs: 0,
    lastError: null,
    lastUsedAt: null
  },
  ollama: {
    provider: 'ollama',
    displayName: PROVIDER_DISPLAY_NAMES.ollama,
    configuredOnServer: false,
    requestsSucceeded: 0,
    requestsFailed: 0,
    fallbacksTriggered: 0,
    avgLatencyMs: 0,
    lastError: null,
    lastUsedAt: null
  }
};

function hasValidEnvKey(val?: string): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (trimmed.length < 10) return false;
  const upper = trimmed.toUpperCase();
  if (upper.includes('PLACEHOLDER') || upper.includes('YOUR_') || upper.includes('REPLACE_ME')) {
    return false;
  }
  return true;
}

const PROVIDER_ENV_VARS: Record<AiProviderId, string> = {
  gemini: 'GEMINI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  ollama: 'OLLAMA_BASE_URL'
};

function resolveProviderSecretMeta(provider: AiProviderId): {
  envVarName: string;
  keySource: string | null;
  rawValue: string;
  configured: boolean;
} {
  const envVarName = PROVIDER_ENV_VARS[provider];
  if (provider === 'gemini') {
    const explicitCustomNames = [
      'CUSTOM_GEMINI_API_KEY',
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
    const envByLower = new Map<string, Array<{ actualName: string; rawVal: string | undefined }>>();
    for (const [eName, eVal] of Object.entries(process.env)) {
      const lower = eName.toLowerCase();
      const list = envByLower.get(lower) || [];
      list.push({ actualName: eName, rawVal: eVal });
      envByLower.set(lower, list);
    }
    for (const name of explicitCustomNames) {
      const matches = envByLower.get(name.toLowerCase()) || [];
      for (const match of matches) {
        if (hasValidEnvKey(match.rawVal)) {
          return {
            envVarName: match.actualName,
            keySource: match.actualName,
            rawValue: (match.rawVal || '').trim(),
            configured: true
          };
        }
      }
    }
    for (const [envName, rawVal] of Object.entries(process.env)) {
      if (envName === 'GEMINI_API_KEY' || envName === 'VITE_GEMINI_API_KEY') continue;
      if (/FIREBASE|MAPS|OAUTH|CLIENT|URL|MODEL|PROJECT/i.test(envName)) continue;
      const cleaned = (rawVal || '').trim().replace(/^["'`]+|["'`]+$/g, '');
      if (
        ((cleaned.startsWith('AIzaSy') && cleaned.length >= 30) ||
          (cleaned.startsWith('AQ.') && cleaned.length >= 25)) &&
        hasValidEnvKey(cleaned)
      ) {
        return { envVarName: envName, keySource: envName, rawValue: cleaned, configured: true };
      }
    }
    if (hasValidEnvKey(process.env.GEMINI_API_KEY)) {
      return { envVarName, keySource: 'GEMINI_API_KEY', rawValue: (process.env.GEMINI_API_KEY || '').trim(), configured: true };
    }
    if (hasValidEnvKey(process.env.VITE_GEMINI_API_KEY)) {
      return { envVarName: 'VITE_GEMINI_API_KEY', keySource: 'VITE_GEMINI_API_KEY', rawValue: (process.env.VITE_GEMINI_API_KEY || '').trim(), configured: true };
    }
    return { envVarName, keySource: null, rawValue: '', configured: false };
  }
  if (provider === 'anthropic') {
    const v = (process.env.ANTHROPIC_API_KEY || '').trim();
    return { envVarName, keySource: hasValidEnvKey(v) ? envVarName : null, rawValue: v, configured: hasValidEnvKey(v) };
  }
  if (provider === 'openai') {
    const v = (process.env.OPENAI_API_KEY || '').trim();
    return { envVarName, keySource: hasValidEnvKey(v) ? envVarName : null, rawValue: v, configured: hasValidEnvKey(v) };
  }
  if (provider === 'deepseek') {
    const v = (process.env.DEEPSEEK_API_KEY || '').trim();
    return { envVarName, keySource: hasValidEnvKey(v) ? envVarName : null, rawValue: v, configured: hasValidEnvKey(v) };
  }
  if (provider === 'ollama') {
    const v = (process.env.OLLAMA_BASE_URL || '').trim();
    return { envVarName, keySource: v ? envVarName : null, rawValue: v, configured: Boolean(v) };
  }
  return { envVarName, keySource: null, rawValue: '', configured: false };
}

function maskSecretFingerprint(provider: AiProviderId, rawValue: string): string | null {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) return null;
  if (provider === 'ollama') {
    try {
      const parsed = new URL(trimmed);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      return trimmed.slice(0, 32);
    }
  }
  if (trimmed.length <= 10) return `${trimmed.slice(0, 2)}••••`;
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

export function isProviderConfigured(provider: AiProviderId): boolean {
  return resolveProviderSecretMeta(provider).configured;
}

export function getRouterConfig(): AiRouterConfig {
  return activeRouterConfig;
}

export function getProvidersHealth(includeMaskedFingerprint: boolean = false): AiProviderHealth[] {
  return (Object.keys(providerHealthMap) as AiProviderId[]).map((pid) => {
    const meta = resolveProviderSecretMeta(pid);
    return {
      ...providerHealthMap[pid],
      configuredOnServer: meta.configured,
      envVarName: meta.envVarName,
      keySource: meta.keySource,
      maskedKey: includeMaskedFingerprint && meta.configured ? maskSecretFingerprint(pid, meta.rawValue) : null
    };
  });
}

export function updateRouterConfig(
  patch: Partial<AiRouterConfig>,
  updatedByEmail: string
): AiRouterConfig {
  const validProviders: AiProviderId[] = ['gemini', 'anthropic', 'openai', 'deepseek', 'ollama'];
  const nextMode =
    patch.routingMode === 'single_provider' || patch.routingMode === 'multi_provider'
      ? patch.routingMode
      : activeRouterConfig.routingMode;

  const nextSingle =
    patch.singleProvider && validProviders.includes(patch.singleProvider)
      ? patch.singleProvider
      : activeRouterConfig.singleProvider;

  const nextMarkup =
    typeof patch.markupMultiplier === 'number' && Number.isFinite(patch.markupMultiplier)
      ? Math.min(10, Math.max(1, Number(patch.markupMultiplier.toFixed(2))))
      : activeRouterConfig.markupMultiplier;

  const nextDailyLimit =
    typeof patch.freeTierDailyLimit === 'number' && Number.isFinite(patch.freeTierDailyLimit)
      ? Math.min(100, Math.max(1, Math.round(patch.freeTierDailyLimit)))
      : activeRouterConfig.freeTierDailyLimit;

  const mergedRoutes: Record<AiTaskCategory, AiTaskRouteRule> = { ...activeRouterConfig.routes };
  if (patch.routes && typeof patch.routes === 'object') {
    (Object.keys(DEFAULT_TASK_ROUTES) as AiTaskCategory[]).forEach((taskKey) => {
      const incomingRule = patch.routes?.[taskKey];
      if (incomingRule && typeof incomingRule === 'object') {
        const pProv = validProviders.includes(incomingRule.primaryProvider)
          ? incomingRule.primaryProvider
          : mergedRoutes[taskKey].primaryProvider;
        const fProv = validProviders.includes(incomingRule.fallbackProvider)
          ? incomingRule.fallbackProvider
          : mergedRoutes[taskKey].fallbackProvider;
        mergedRoutes[taskKey] = {
          ...mergedRoutes[taskKey],
          primaryProvider: pProv,
          primaryModelLabel:
            typeof incomingRule.primaryModelLabel === 'string' && incomingRule.primaryModelLabel.trim()
              ? incomingRule.primaryModelLabel.trim().slice(0, 80)
              : SINGLE_PROVIDER_DEFAULT_MODELS[pProv].label,
          primaryModelApi:
            typeof incomingRule.primaryModelApi === 'string' && incomingRule.primaryModelApi.trim()
              ? incomingRule.primaryModelApi.trim().slice(0, 80)
              : SINGLE_PROVIDER_DEFAULT_MODELS[pProv].api,
          fallbackProvider: fProv,
          fallbackModelLabel:
            typeof incomingRule.fallbackModelLabel === 'string' && incomingRule.fallbackModelLabel.trim()
              ? incomingRule.fallbackModelLabel.trim().slice(0, 80)
              : SINGLE_PROVIDER_DEFAULT_MODELS[fProv].label,
          fallbackModelApi:
            typeof incomingRule.fallbackModelApi === 'string' && incomingRule.fallbackModelApi.trim()
              ? incomingRule.fallbackModelApi.trim().slice(0, 80)
              : SINGLE_PROVIDER_DEFAULT_MODELS[fProv].api
        };
      }
    });
  }

  activeRouterConfig = {
    routingMode: nextMode,
    singleProvider: nextSingle,
    singleProviderModelLabel: SINGLE_PROVIDER_DEFAULT_MODELS[nextSingle].label,
    allowEmergencyFallback:
      typeof patch.allowEmergencyFallback === 'boolean'
        ? patch.allowEmergencyFallback
        : activeRouterConfig.allowEmergencyFallback,
    markupMultiplier: nextMarkup,
    freeTierDailyLimit: nextDailyLimit,
    routes: mergedRoutes,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedByEmail
  };

  try {
    fs.writeFileSync(ROUTER_CONFIG_FILE, JSON.stringify(activeRouterConfig, null, 2), 'utf8');
  } catch {
    // non-fatal on read-only layer
  }

  return activeRouterConfig;
}

export function isAuthorizedRootAdminRequest(headers: Record<string, any>, body?: any): {
  authorized: boolean;
  email: string;
} {
  // Check verified email claim from header/body (for Firebase Auth signed-in Root Super Admins)
  const rawEmail = String(
    headers['x-agrimap-user-email'] || body?.adminEmail || ''
  )
    .trim()
    .toLowerCase();
  const roleHeader = String(headers['x-agrimap-user-roles'] || '').toUpperCase();

  if (isRootSuperAdminEmail(rawEmail)) {
    return { authorized: true, email: rawEmail };
  }
  if (rawEmail && (roleHeader.includes('ROOT_SUPER_ADMIN') || roleHeader.includes('FOUNDER'))) {
    return { authorized: true, email: rawEmail };
  }
  return { authorized: false, email: rawEmail };
}

export function inferTaskCategory(
  explicitTask?: string,
  contents?: any,
  config?: any
): AiTaskCategory {
  const validTasks: AiTaskCategory[] = [
    'agronomy_deep',
    'daily_assistant',
    'document_ocr',
    'data_calculation',
    'chat_analysis',
    'feedback_agent'
  ];
  if (explicitTask && validTasks.includes(explicitTask as AiTaskCategory)) {
    return explicitTask as AiTaskCategory;
  }

  const schemaProps = config?.responseSchema?.properties || {};
  const textSample = extractPromptText(contents).toLowerCase();

  if (
    schemaProps.lineItems ||
    schemaProps.supplierName ||
    schemaProps.senderAccount ||
    schemaProps.pickers ||
    textSample.includes('invoice') ||
    textSample.includes('ინვოის') ||
    textSample.includes('ocr') ||
    textSample.includes('pdf')
  ) {
    return 'document_ocr';
  }
  if (
    schemaProps.diseaseName ||
    schemaProps.treatmentSuggestions ||
    textSample.includes('disease') ||
    textSample.includes('დაავადებ') ||
    textSample.includes('აგრონომ') ||
    textSample.includes('ნიადაგ') ||
    textSample.includes('ფოთოლ') ||
    textSample.includes('fungicide') ||
    textSample.includes('წამლობ')
  ) {
    return 'agronomy_deep';
  }
  if (
    textSample.includes('spreadsheet') ||
    textSample.includes('ცხრილ') ||
    textSample.includes('კალკულაც') ||
    textSample.includes('budget') ||
    textSample.includes('ბიუჯეტ') ||
    textSample.includes('reconcil')
  ) {
    return 'data_calculation';
  }
  return 'daily_assistant';
}

export function extractPromptText(contents: any): string {
  if (typeof contents === 'string') return contents;
  if (Array.isArray(contents)) {
    return contents
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item?.parts && Array.isArray(item.parts)) {
          return item.parts.map((p: any) => (typeof p === 'string' ? p : p?.text || '')).join('\n');
        }
        return item?.text || '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (contents && typeof contents === 'object') {
    if (Array.isArray(contents.parts)) {
      return contents.parts.map((p: any) => p?.text || '').filter(Boolean).join('\n');
    }
    if (typeof contents.text === 'string') return contents.text;
  }
  return '';
}

function recordProviderMetric(
  provider: AiProviderId,
  ok: boolean,
  latencyMs: number,
  errorMsg?: string,
  wasFallback?: boolean
) {
  const h = providerHealthMap[provider];
  if (!h) return;
  if (ok) {
    h.requestsSucceeded += 1;
    h.lastError = null;
    h.lastUsedAt = new Date().toISOString();
    h.avgLatencyMs =
      h.avgLatencyMs === 0
        ? Math.round(latencyMs)
        : Math.round(h.avgLatencyMs * 0.7 + latencyMs * 0.3);
  } else {
    h.requestsFailed += 1;
    h.lastError = (errorMsg || 'Provider error').slice(0, 180);
  }
  if (wasFallback) {
    h.fallbacksTriggered += 1;
  }
}

function isSafeOllamaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata endpoint strictly
    if (host === '169.254.169.254' || host === 'metadata.google.internal') return false;
    return true;
  } catch {
    return false;
  }
}

interface ExtractedInlineImage {
  mimeType: string;
  data: string;
}

function extractInlineImagesFromContents(contents: any): ExtractedInlineImage[] {
  const images: ExtractedInlineImage[] = [];
  const visitParts = (parts: any) => {
    if (!Array.isArray(parts)) return;
    for (const p of parts) {
      if (p?.inlineData?.data && typeof p.inlineData.data === 'string') {
        images.push({
          mimeType: typeof p.inlineData.mimeType === 'string' ? p.inlineData.mimeType : 'image/jpeg',
          data: p.inlineData.data
        });
      }
    }
  };
  if (Array.isArray(contents)) {
    for (const c of contents) {
      visitParts(c?.parts);
      if (c?.inlineData?.data) visitParts([c]);
    }
  } else if (contents && typeof contents === 'object') {
    visitParts(contents.parts);
    if (contents.inlineData?.data) visitParts([contents]);
  }
  return images.slice(0, 4);
}

async function callAnthropicProvider(
  modelApi: string,
  promptText: string,
  systemInstruction?: string,
  inlineImages: ExtractedInlineImage[] = []
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const apiKey = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (!hasValidEnvKey(apiKey)) {
    throw new Error('ANTHROPIC_API_KEY_NOT_CONFIGURED');
  }

  const userContent: any =
    inlineImages.length > 0
      ? [
          ...inlineImages.map((img) => ({
            type: 'image',
            source: {
              type: 'base64',
              media_type: img.mimeType || 'image/jpeg',
              data: img.data
            }
          })),
          { type: 'text', text: promptText }
        ]
      : promptText;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: modelApi || 'claude-3-7-sonnet-20250219',
      max_tokens: 4096,
      ...(systemInstruction ? { system: systemInstruction } : {}),
      messages: [{ role: 'user', content: userContent }]
    }),
    signal: AbortSignal.timeout(30000)
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.error?.message || `Anthropic HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const text = Array.isArray(data?.content)
    ? data.content.map((b: any) => b?.text || '').join('\n').trim()
    : '';
  return {
    text,
    inputTokens: Number(data?.usage?.input_tokens) || Math.ceil(promptText.length / 4),
    outputTokens: Number(data?.usage?.output_tokens) || Math.ceil(text.length / 4)
  };
}

async function callOpenAiCompatibleProvider(
  endpoint: string,
  apiKey: string,
  modelApi: string,
  promptText: string,
  systemInstruction?: string,
  jsonMode?: boolean,
  inlineImages: ExtractedInlineImage[] = []
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  if (!hasValidEnvKey(apiKey)) {
    throw new Error('PROVIDER_API_KEY_NOT_CONFIGURED');
  }

  const messages: Array<{ role: string; content: any }> = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  if (inlineImages.length > 0) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: promptText },
        ...inlineImages.map((img) => ({
          type: 'image_url',
          image_url: {
            url: `data:${img.mimeType || 'image/jpeg'};base64,${img.data}`
          }
        }))
      ]
    });
  } else {
    messages.push({ role: 'user', content: promptText });
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: modelApi,
      messages,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
    }),
    signal: AbortSignal.timeout(30000)
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.error?.message || `Upstream HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const text = data?.choices?.[0]?.message?.content || '';
  return {
    text,
    inputTokens: Number(data?.usage?.prompt_tokens) || Math.ceil(promptText.length / 4),
    outputTokens: Number(data?.usage?.completion_tokens) || Math.ceil(text.length / 4)
  };
}

async function callOllamaProvider(
  ollamaUrl: string,
  modelApi: string,
  promptText: string,
  systemInstruction?: string
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const baseUrl = (ollamaUrl || process.env.OLLAMA_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl || !isSafeOllamaUrl(baseUrl)) {
    throw new Error('OLLAMA_NOT_CONFIGURED');
  }

  const res = await fetch(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modelApi || 'qwen2.5:14b',
      prompt: systemInstruction ? `${systemInstruction}\n\n${promptText}` : promptText,
      stream: false
    }),
    signal: AbortSignal.timeout(25000)
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.error || `Ollama HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const text = String(data?.response || '').trim();
  return {
    text,
    inputTokens: Number(data?.prompt_eval_count) || Math.ceil(promptText.length / 4),
    outputTokens: Number(data?.eval_count) || Math.ceil(text.length / 4)
  };
}

export interface RoutedDispatchParams {
  taskCategory?: AiTaskCategory;
  contents: any;
  config?: any;
  model?: string;
  hasInlineMedia?: boolean;
  preferOllama?: boolean;
  ollamaUrl?: string;
  ollamaModel?: string;
  geminiRunner: (
    modelApi: string,
    contents: any,
    config?: any
  ) => Promise<{
    text: string;
    candidates?: any[];
    groundingMetadata?: any;
    modelUsed: string;
    inputTokens?: number;
    outputTokens?: number;
  }>;
}

export interface RoutedDispatchResult {
  text: string;
  candidates: any[];
  groundingMetadata?: any;
  modelUsed: string;
  providerUsed: AiProviderId;
  taskCategory: AiTaskCategory;
  routingMode: 'multi_provider' | 'single_provider';
  billing: AiBillingMeter;
}

export async function dispatchMultiProviderAi(
  params: RoutedDispatchParams
): Promise<RoutedDispatchResult> {
  const cfg = activeRouterConfig;
  const taskCategory = inferTaskCategory(params.taskCategory, params.contents, params.config);
  const routeRule = cfg.routes[taskCategory] || DEFAULT_TASK_ROUTES.daily_assistant;
  const promptText = extractPromptText(params.contents);
  const systemInstruction =
    typeof params.config?.systemInstruction === 'string'
      ? params.config.systemInstruction
      : undefined;
  const jsonMode = params.config?.responseMimeType === 'application/json';

  // Build ordered candidate chain
  const chain: Array<{ provider: AiProviderId; modelApi: string; modelLabel: string }> = [];

  if (params.preferOllama && params.ollamaUrl) {
    chain.push({
      provider: 'ollama',
      modelApi: params.ollamaModel || 'qwen2.5:14b',
      modelLabel: `Local Ollama (${params.ollamaModel || 'qwen2.5:14b'})`
    });
  }

  if (cfg.routingMode === 'single_provider') {
    const sp = cfg.singleProvider;
    chain.push({
      provider: sp,
      modelApi: SINGLE_PROVIDER_DEFAULT_MODELS[sp].api,
      modelLabel: SINGLE_PROVIDER_DEFAULT_MODELS[sp].label
    });
    if (cfg.allowEmergencyFallback && sp !== 'gemini') {
      chain.push({
        provider: 'gemini',
        modelApi: DEFAULT_GEMINI_PRIMARY,
        modelLabel: 'Gemini 2.5 Flash / 4 (Emergency Fallback)'
      });
    }
  } else {
    chain.push({
      provider: routeRule.primaryProvider,
      modelApi: routeRule.primaryModelApi,
      modelLabel: routeRule.primaryModelLabel
    });
    if (routeRule.fallbackProvider !== routeRule.primaryProvider) {
      chain.push({
        provider: routeRule.fallbackProvider,
        modelApi: routeRule.fallbackModelApi,
        modelLabel: routeRule.fallbackModelLabel
      });
    }
    if (!chain.some((c) => c.provider === 'gemini')) {
      chain.push({
        provider: 'gemini',
        modelApi: DEFAULT_GEMINI_PRIMARY,
        modelLabel: 'Gemini 2.5 Flash / 4 (Safety Net)'
      });
    }
  }

  const extractedImages = params.hasInlineMedia ? extractInlineImagesFromContents(params.contents) : [];
  let primaryAttemptedProvider: AiProviderId | null = null;
  let lastError: any = null;

  for (let idx = 0; idx < chain.length; idx++) {
    const candidate = chain[idx];
    const startTs = Date.now();
    const isFallbackStep = idx > 0;

    // DeepSeek text API does not support inline image payloads; Gemini, Anthropic Claude, OpenAI GPT-4o, and Ollama Vision do
    if (params.hasInlineMedia && candidate.provider === 'deepseek') {
      if (idx === 0) primaryAttemptedProvider = candidate.provider;
      continue;
    }

    // Skip unconfigured non-Gemini providers cleanly so fallback is instantaneous (0ms penalty)
    if (
      candidate.provider !== 'gemini' &&
      candidate.provider !== 'ollama' &&
      !isProviderConfigured(candidate.provider)
    ) {
      if (idx === 0) primaryAttemptedProvider = candidate.provider;
      continue;
    }

    try {
      let text = '';
      let candidates: any[] = [];
      let groundingMetadata: any = undefined;
      let modelUsed = candidate.modelLabel;
      let inputTokens = Math.ceil(promptText.length / 4);
      let outputTokens = 0;

      if (candidate.provider === 'gemini') {
        const gRes = await params.geminiRunner(
          params.model || candidate.modelApi || DEFAULT_GEMINI_PRIMARY,
          params.contents,
          params.config
        );
        text = gRes.text || '';
        candidates = gRes.candidates || [{ content: { parts: [{ text }] } }];
        groundingMetadata = gRes.groundingMetadata;
        modelUsed = gRes.modelUsed || candidate.modelApi;
        inputTokens = gRes.inputTokens || inputTokens;
        outputTokens = gRes.outputTokens || Math.ceil(text.length / 4);
      } else if (candidate.provider === 'anthropic') {
        const aRes = await callAnthropicProvider(
          candidate.modelApi,
          promptText,
          systemInstruction,
          extractedImages
        );
        text = aRes.text;
        candidates = [{ content: { parts: [{ text }] } }];
        inputTokens = aRes.inputTokens;
        outputTokens = aRes.outputTokens;
      } else if (candidate.provider === 'openai') {
        const oRes = await callOpenAiCompatibleProvider(
          'https://api.openai.com/v1/chat/completions',
          process.env.OPENAI_API_KEY || '',
          extractedImages.length > 0 && candidate.modelApi === 'gpt-4o-mini' ? 'gpt-4o' : candidate.modelApi,
          promptText,
          systemInstruction,
          jsonMode,
          extractedImages
        );
        text = oRes.text;
        candidates = [{ content: { parts: [{ text }] } }];
        inputTokens = oRes.inputTokens;
        outputTokens = oRes.outputTokens;
      } else if (candidate.provider === 'deepseek') {
        const dRes = await callOpenAiCompatibleProvider(
          'https://api.deepseek.com/chat/completions',
          process.env.DEEPSEEK_API_KEY || '',
          candidate.modelApi,
          promptText,
          systemInstruction,
          jsonMode
        );
        text = dRes.text;
        candidates = [{ content: { parts: [{ text }] } }];
        inputTokens = dRes.inputTokens;
        outputTokens = dRes.outputTokens;
      } else if (candidate.provider === 'ollama') {
        const olRes = await callOllamaProvider(
          params.ollamaUrl || process.env.OLLAMA_BASE_URL || '',
          candidate.modelApi,
          promptText,
          systemInstruction
        );
        text = olRes.text;
        candidates = [{ content: { parts: [{ text }] } }];
        inputTokens = olRes.inputTokens;
        outputTokens = olRes.outputTokens;
      }

      const latencyMs = Date.now() - startTs;
      recordProviderMetric(candidate.provider, true, latencyMs, undefined, isFallbackStep);

      const totalTokens = inputTokens + outputTokens;
      const rawCostUsd = Number(
        ((totalTokens / 1000) * PROVIDER_USD_PER_1K_TOKENS[candidate.provider]).toFixed(6)
      );
      const isFree = Boolean(routeRule.isFreeSystemService || taskCategory === 'feedback_agent');
      const billedCredits = isFree
        ? 0
        : Math.max(
            1,
            Math.round(
              Math.max(routeRule.baseCreditWeight, (totalTokens / 1200) * cfg.markupMultiplier)
            )
          );

      return {
        text,
        candidates,
        groundingMetadata,
        modelUsed,
        providerUsed: candidate.provider,
        taskCategory,
        routingMode: cfg.routingMode,
        billing: {
          providerUsed: candidate.provider,
          modelUsed,
          fallbackTriggered: isFallbackStep || Boolean(primaryAttemptedProvider && primaryAttemptedProvider !== candidate.provider),
          fallbackFrom: primaryAttemptedProvider && primaryAttemptedProvider !== candidate.provider ? primaryAttemptedProvider : null,
          estimatedInputTokens: inputTokens,
          estimatedOutputTokens: outputTokens,
          rawCostUsd,
          markupMultiplier: cfg.markupMultiplier,
          billedCredits,
          isFreeSystemService: isFree
        }
      };
    } catch (err: any) {
      lastError = err;
      if (idx === 0) primaryAttemptedProvider = candidate.provider;
      recordProviderMetric(candidate.provider, false, Date.now() - startTs, err?.message || String(err));
      // Continue automatically to next fallback provider in chain
    }
  }

  throw lastError || new Error('All AI providers in router chain failed.');
}

function diagnoseProviderFailure(
  provider: AiProviderId,
  displayName: string,
  envVarName: string,
  modelTested: string,
  err: any
): {
  statusCode: number;
  errorCategory: AiDiagnosticErrorCategory;
  reason: string;
  reasonKa: string;
  nextStep: string;
  nextStepKa: string;
  rawError: string;
} {
  const rawError = String(err?.message || err || 'Unknown error').slice(0, 320);
  const lower = rawError.toLowerCase();
  const explicitStatus = Number(err?.status || err?.statusCode || 0);

  if (
    lower.includes('not_configured') ||
    lower.includes('server_gemini_key_missing') ||
    lower.includes('api_key_not_configured')
  ) {
    return {
      statusCode: 400,
      errorCategory: 'MISSING_SECRET',
      reason: `Server secret ${envVarName} is not configured yet.`,
      reasonKa: `სერვერზე ჯერ არ არის დამატებული საიდუმლო გასაღები ${envVarName}.`,
      nextStep:
        provider === 'ollama'
          ? `Add ${envVarName} (e.g. http://192.168.1.50:11434) in Settings → Secrets or your server .env, then restart the server and click Test again.`
          : `Open AI Studio → Settings → Secrets, add ${envVarName} with a valid ${displayName} key, restart the server, and re-run Test.`,
      nextStepKa:
        provider === 'ollama'
          ? `დაამატეთ ${envVarName} (მაგ. http://192.168.1.50:11434) AI Studio → Settings → Secrets-ში ან სერვერის .env-ში, გადატვირთეთ სერვერი და გაიმეორეთ ტესტი.`
          : `გახსენით AI Studio → Settings → Secrets, დაამატეთ ${envVarName} მოქმედი ${displayName} გასაღებით, გადატვირთეთ სერვერი და დააჭირეთ „ტესტი“.`,
      rawError
    };
  }

  if (
    explicitStatus === 402 ||
    lower.includes('402') ||
    lower.includes('prepayment') ||
    lower.includes('insufficient_quota') ||
    lower.includes('credit balance is too low') ||
    lower.includes('billing') ||
    lower.includes('payment required')
  ) {
    return {
      statusCode: 402,
      errorCategory: 'PREPAYMENT_DEPLETED_402',
      reason: `${displayName} rejected this key because the linked project's prepayment/billing balance is depleted or billing is disabled (HTTP 402).`,
      reasonKa: `${displayName}-მა უარყო გასაღები — მიბმულ პროექტზე ბალანსი/ბილინგი ამოწურულია ან გათიშულია (HTTP 402).`,
      nextStep: `Replace ${envVarName} in AI Studio → Settings → Secrets with a new billing-enabled ${displayName} API key (from a funded project), restart the server, and click Test again.`,
      nextStepKa: `შეცვალეთ ${envVarName} AI Studio → Settings → Secrets-ში ახალი, ბილინგით აქტიური ${displayName} გასაღებით (ძველი ამოწურული/WMDA გასაღების ნაცვლად), გადატვირთეთ სერვერი და გაიმეორეთ ტესტი.`,
      rawError
    };
  }

  if (
    explicitStatus === 401 ||
    lower.includes('401') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('incorrect api key') ||
    lower.includes('invalid x-api-key') ||
    lower.includes('authentication_error') ||
    lower.includes('unauthorized')
  ) {
    return {
      statusCode: 401,
      errorCategory: 'INVALID_KEY_401',
      reason: `${displayName} rejected ${envVarName} as invalid, revoked, or malformed (HTTP 401).`,
      reasonKa: `${displayName}-მა უარყო ${envVarName} — გასაღები არასწორია, გაუქმებულია ან შეიცავს ზედმეტ სიმბოლოებს (HTTP 401).`,
      nextStep: `Generate a fresh key in the ${displayName} console, update ${envVarName} in Settings → Secrets without quotes or spaces, restart the server, and re-test.`,
      nextStepKa: `დააგენერირეთ ახალი გასაღები ${displayName}-ის კონსოლში, განაახლეთ ${envVarName} Settings → Secrets-ში (ბრჭყალებისა და ინტერვალების გარეშე), გადატვირთეთ სერვერი და გაიმეორეთ ტესტი.`,
      rawError
    };
  }

  if (
    explicitStatus === 403 ||
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('forbidden') ||
    lower.includes('referer') ||
    lower.includes('not been used in project')
  ) {
    return {
      statusCode: 403,
      errorCategory: 'PERMISSION_DENIED_403',
      reason: `Permission denied (HTTP 403) — the API is not enabled on the key's Cloud project, or HTTP Referrer/IP restrictions are blocking server proxy calls.`,
      reasonKa: `წვდომა აკრძალულია (HTTP 403) — პროექტზე API გააქტიურებული არ არის ან გასაღებზე დადებულია HTTP Referrer/IP შეზღუდვა.`,
      nextStep: `In the ${displayName} / Cloud Console, enable the API on this project and remove HTTP Referrer restrictions (server calls have no browser referrer), or replace ${envVarName} in Settings → Secrets.`,
      nextStepKa: `${displayName} / Cloud კონსოლში ჩართეთ API ამ პროექტზე და მოხსენით HTTP Referrer შეზღუდვა (სერვერული როუტერი ბრაუზერის გარეშე აგზავნის მოთხოვნას), ან შეცვალეთ ${envVarName} Settings → Secrets-ში.`,
      rawError
    };
  }

  if (
    explicitStatus === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests')
  ) {
    return {
      statusCode: 429,
      errorCategory: 'QUOTA_EXCEEDED_429',
      reason: `Rate limit or quota exceeded (HTTP 429) for ${displayName}.`,
      reasonKa: `${displayName}-ის წუთობრივი ან დღიური ლიმიტი ამოწურულია (HTTP 429).`,
      nextStep: `Wait 60 seconds and re-test, upgrade your ${displayName} quota/billing tier, or keep Multi-Provider Fallback active so requests fail over automatically.`,
      nextStepKa: `დაელოდეთ 60 წამი და გაიმეორეთ ტესტი, გაზარდეთ ლიმიტი ${displayName}-ში, ან დატოვეთ ჩართული Multi-Provider Fallback ავტომატური გადართვისთვის.`,
      rawError
    };
  }

  if (
    explicitStatus === 404 ||
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('does not exist') ||
    lower.includes('model_not_found')
  ) {
    return {
      statusCode: 404,
      errorCategory: 'MODEL_NOT_FOUND_404',
      reason: `Model "${modelTested}" was not found or is not accessible on this ${displayName} account (HTTP 404).`,
      reasonKa: `მოდელი „${modelTested}“ მიუწვდომელია ამ ${displayName} ანგარიშზე (HTTP 404).`,
      nextStep:
        provider === 'ollama'
          ? `Run "ollama pull ${modelTested}" on your local server and verify the model name.`
          : `Verify "${modelTested}" is enabled on your ${displayName} account or choose another supported model in the Router table.`,
      nextStepKa:
        provider === 'ollama'
          ? `გაუშვით „ollama pull ${modelTested}“ თქვენს ლოკალურ სერვერზე და გადაამოწმეთ მოდელის სახელი.`
          : `გადაამოწმეთ მოდელის „${modelTested}“ წვდომა თქვენს ${displayName} ანგარიშზე ან აირჩიეთ სხვა მხარდაჭერილი მოდელი.`,
      rawError
    };
  }

  if (
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed')
  ) {
    return {
      statusCode: 503,
      errorCategory: 'NETWORK_ERROR',
      reason: `Could not connect to ${displayName} (network error or timeout).`,
      reasonKa: `${displayName}-ის სერვერთან დაკავშირება ვერ მოხერხდა (ქსელური შეცდომა ან ტაიმაუტი).`,
      nextStep:
        provider === 'ollama'
          ? `Check that Ollama is running and ${envVarName} is reachable from the AgriMap server.`
          : `Check ${displayName} service status and retry the test in 30 seconds.`,
      nextStepKa:
        provider === 'ollama'
          ? `დარწმუნდით, რომ Ollama გაშვებულია და ${envVarName} ხელმისაწვდომია სერვერიდან.`
          : `შეამოწმეთ ${displayName}-ის სერვისის სტატუსი და სცადეთ ტესტი ხელახლა 30 წამში.`,
      rawError
    };
  }

  return {
    statusCode: explicitStatus || 500,
    errorCategory: 'UPSTREAM_ERROR',
    reason: `${displayName} returned an unexpected error: ${rawError}`,
    reasonKa: `${displayName}-მა დააბრუნა შეცდომა: ${rawError}`,
    nextStep: `Inspect the raw upstream message above, verify ${envVarName} in Settings → Secrets, and re-test.`,
    nextStepKa: `გადაამოწმეთ შეცდომის დეტალი და ${envVarName} გასაღები AI Studio → Settings → Secrets-ში, შემდეგ გაიმეორეთ ტესტი.`,
    rawError
  };
}

export async function testSingleProvider(params: {
  provider: AiProviderId;
  ollamaUrl?: string;
  ollamaModel?: string;
  geminiRunner: (
    modelApi: string,
    contents: any
  ) => Promise<{ text: string; modelUsed: string }>;
}): Promise<AiProviderDiagnosticResult> {
  const provider = params.provider;
  const displayName = providerHealthMap[provider]?.displayName || provider.toUpperCase();
  const secretMeta = resolveProviderSecretMeta(provider);
  const maskedKey = secretMeta.configured
    ? maskSecretFingerprint(provider, secretMeta.rawValue)
    : null;
  const defaultModel = SINGLE_PROVIDER_DEFAULT_MODELS[provider]?.api || DEFAULT_GEMINI_PRIMARY;
  const modelTested = provider === 'ollama' ? (params.ollamaModel || defaultModel) : defaultModel;
  const startTs = Date.now();
  const testPrompt = 'Reply with exactly: OK';

  try {
    let preview = '';
    let actualModel = modelTested;

    if (provider === 'gemini') {
      if (!secretMeta.configured) {
        throw new Error('SERVER_GEMINI_KEY_MISSING');
      }
      const gRes = await params.geminiRunner(DEFAULT_GEMINI_PRIMARY, testPrompt);
      preview = (gRes.text || 'OK').trim().slice(0, 140);
      actualModel = gRes.modelUsed || DEFAULT_GEMINI_PRIMARY;
    } else if (provider === 'anthropic') {
      const aRes = await callAnthropicProvider(modelTested, testPrompt);
      preview = (aRes.text || 'OK').trim().slice(0, 140);
    } else if (provider === 'openai') {
      const oRes = await callOpenAiCompatibleProvider(
        'https://api.openai.com/v1/chat/completions',
        process.env.OPENAI_API_KEY || '',
        modelTested,
        testPrompt
      );
      preview = (oRes.text || 'OK').trim().slice(0, 140);
    } else if (provider === 'deepseek') {
      const dRes = await callOpenAiCompatibleProvider(
        'https://api.deepseek.com/chat/completions',
        process.env.DEEPSEEK_API_KEY || '',
        modelTested,
        testPrompt
      );
      preview = (dRes.text || 'OK').trim().slice(0, 140);
    } else if (provider === 'ollama') {
      const targetUrl = (params.ollamaUrl || process.env.OLLAMA_BASE_URL || '').trim();
      const olRes = await callOllamaProvider(targetUrl, modelTested, testPrompt);
      preview = (olRes.text || 'OK').trim().slice(0, 140);
    }

    const latencyMs = Date.now() - startTs;
    recordProviderMetric(provider, true, latencyMs);

    return {
      ok: true,
      provider,
      displayName,
      envVarName: secretMeta.envVarName,
      keySource: secretMeta.keySource,
      maskedKey:
        provider === 'ollama' && params.ollamaUrl
          ? maskSecretFingerprint('ollama', params.ollamaUrl)
          : maskedKey,
      modelTested: actualModel,
      statusCode: 200,
      errorCategory: 'OK',
      reason: `${displayName} is live and authenticated (${actualModel}).`,
      reasonKa: `${displayName} აქტიურია და წარმატებით მუშაობს (${actualModel}).`,
      nextStep: 'No action needed — ready for production traffic.',
      nextStepKa: 'დამატებითი მოქმედება საჭირო არ არის — მზადაა სამუშაოდ.',
      rawError: null,
      latencyMs,
      preview,
      testedAt: new Date().toISOString()
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTs;
    const diagnosis = diagnoseProviderFailure(
      provider,
      displayName,
      secretMeta.envVarName,
      modelTested,
      err
    );
    recordProviderMetric(provider, false, latencyMs, diagnosis.rawError);

    return {
      ok: false,
      provider,
      displayName,
      envVarName: secretMeta.envVarName,
      keySource: secretMeta.keySource,
      maskedKey,
      modelTested,
      statusCode: diagnosis.statusCode,
      errorCategory: diagnosis.errorCategory,
      reason: diagnosis.reason,
      reasonKa: diagnosis.reasonKa,
      nextStep: diagnosis.nextStep,
      nextStepKa: diagnosis.nextStepKa,
      rawError: diagnosis.rawError,
      latencyMs,
      preview: null,
      testedAt: new Date().toISOString()
    };
  }
}

export async function runCustomerFeedbackAgent(params: {
  mode: 'chat' | 'generate_report';
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  context: FeedbackContextSnapshot;
  language?: 'ka' | 'en';
  geminiClient: GoogleGenAI | null;
  geminiRunner?: (
    contents: string,
    config?: any
  ) => Promise<{ text: string; modelUsed: string }>;
}): Promise<any> {
  const isKa = params.language !== 'en';
  const ctxSummary = [
    `Organization ID: ${params.context.orgId || 'personal'}`,
    `User ID: ${params.context.userId || 'unknown'}`,
    `Active Module: ${params.context.currentModule || 'dashboard'}`,
    `Device: ${params.context.deviceType || 'Desktop'}`,
    params.context.lastSystemLog ? `Last System Log: ${params.context.lastSystemLog}` : '',
    params.context.lastErrorCode ? `Last Error Code: ${params.context.lastErrorCode}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const transcript = (params.messages || [])
    .map((m) => `${m.role === 'user' ? 'User' : 'Agent'}: ${m.text}`)
    .join('\n');

  const invokeGeminiLive = async (
    promptText: string,
    config?: any
  ): Promise<{ text: string; modelUsed: string } | null> => {
    if (params.geminiRunner) {
      return await params.geminiRunner(promptText, config);
    }
    if (!params.geminiClient) return null;
    for (const candidateModel of [DEFAULT_GEMINI_PRIMARY, DEFAULT_GEMINI_FALLBACK]) {
      try {
        const res = await params.geminiClient.models.generateContent({
          model: candidateModel,
          contents: promptText,
          ...(config ? { config } : {})
        });
        if (res.text?.trim()) {
          return { text: res.text.trim(), modelUsed: candidateModel };
        }
      } catch {
        // try next active model
      }
    }
    return null;
  };

  if (params.mode === 'chat') {
    const userTurnCount = params.messages.filter((m) => m.role === 'user').length;
    const systemPrompt = isKa
      ? `შენ ხარ AgriMap Pro-ს AI აგენტი (Customer Feedback და ტექნიკური მხარდაჭერა — უფასო სისტემური სერვისი).
ავტომატურად მიბმულია მომხმარებლის კონტექსტი (მოდული, მოწყობილობა, ბოლო სისტემური ლოგი).
მკაცრი სიზუსტის წესები:
1. არასოდეს გამოიგონო არარსებული ფუნქციები, ფაილები, მონაცემები ან სისტემის ცრუ სტატუსი. დაეყრდენი მხოლოდ მომხმარებლის მიერ მოწოდებულ ფაქტებს და მიბმულ კონტექსტს.
2. უპასუხე მოკლედ, ზუსტად და პროფესიონალურად ქართულად.
3. დასვი მაქსიმუმ 1-2 კონკრეტული დამაზუსტებელი კითხვა, რომ ზუსტად დაადგინო პრობლემის მიზეზი (Bug / Feature Request / UX Improvement).
4. თუ საკმარისი დეტალები უკვე გაქვს (ან მომხმარებელმა 2-ჯერ გიპასუხა), მიუთითე რომ მზად ხარ შექმნა ტექნიკური ბარათი ღილაკით „რეპორტის გენერირება და გაგზავნა“.`
      : `You are AgriMap Pro's AI Agent (Customer Feedback & Technical Support — free system service).
Background telemetry (module, device, last system log) is already attached.
STRICT ACCURACY RULES:
1. NEVER hallucinate non-existent features, files, error codes, or system states. Base your response strictly on the user's message and the attached context.
2. Answer concisely and accurately.
3. Ask at most 1-2 targeted clarifying questions to classify Bug vs Feature Request vs UX Improvement.
4. Once enough detail is gathered, invite the user to click "Generate & Submit Report".`;

    try {
      const live = await invokeGeminiLive(
        `Background Context:\n${ctxSummary}\n\nConversation:\n${transcript}\n\nRespond accurately to the user now.`,
        { systemInstruction: systemPrompt }
      );
      if (live?.text) {
        return {
          ok: true,
          reply: live.text,
          modelUsed: live.modelUsed,
          source: 'cloud_gemini',
          readyToGenerate: userTurnCount >= 2,
          creditsDeducted: 0,
          isFreeSystemService: true
        };
      }
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || (isKa ? 'AI აგენტი დროებით მიუწვდომელია Cloud Gemini-ს მხრიდან.' : 'Live Cloud Gemini is temporarily unavailable for AI Agent.'),
        creditsDeducted: 0,
        isFreeSystemService: true
      };
    }

    return {
      ok: false,
      error: isKa
        ? 'AI აგენტის სერვერული გასაღები არ არის კონფიგურირებული. გთხოვთ გადაამოწმოთ GEMINI_API_KEY სერვერზე.'
        : 'Server Gemini API key is not configured for AI Agent. Please verify GEMINI_API_KEY on the server.',
      creditsDeducted: 0,
      isFreeSystemService: true
    };
  }

  // mode === 'generate_report'
  const reportPrompt = `Analyze ONLY this real AgriMap Pro support conversation and attached background telemetry. Do NOT invent errors or facts not present below.
Return strictly valid JSON (no markdown fences) with keys:
{
  "type": "Bug" | "Feature Request" | "UX Improvement",
  "priority": "Low" | "Medium" | "Critical",
  "title": "Short descriptive title in ${isKa ? 'Georgian' : 'English'} (max 90 chars)",
  "aiSummary": "Concise 2-3 sentence factual summary in ${isKa ? 'Georgian' : 'English'}",
  "technicalResolutionPath": "Concrete technical recommendation for the engineering team grounded in the reported module and logs"
}

Background Context:
${ctxSummary}

Transcript:
${transcript}`;

  try {
    const live = await invokeGeminiLive(reportPrompt, { responseMimeType: 'application/json' });
    if (live?.text) {
      const rawText = live.text.replace(/^```json\s*|\s*```$/g, '').trim();
      const parsed = JSON.parse(rawText);
      const type = ['Bug', 'Feature Request', 'UX Improvement'].includes(parsed.type)
        ? parsed.type
        : 'Bug';
      const priority = ['Low', 'Medium', 'Critical'].includes(parsed.priority)
        ? parsed.priority
        : 'Medium';
      return {
        ok: true,
        modelUsed: live.modelUsed,
        source: 'cloud_gemini',
        report: {
          type,
          priority,
          title: String(parsed.title || 'Feedback Report').slice(0, 140),
          aiSummary: String(parsed.aiSummary || transcript.slice(0, 280)).slice(0, 1000),
          technicalResolutionPath: String(
            parsed.technicalResolutionPath || `Inspect module "${params.context.currentModule}" state and API handlers.`
          ).slice(0, 1200)
        },
        creditsDeducted: 0,
        isFreeSystemService: true
      };
    }
  } catch {
    // Fall through to factual non-hallucinated ticket builder using strictly user's own transcript & telemetry
  }

  const combined = transcript.toLowerCase();
  const isBug = /შეცდომ|ერორ|არ მუშაობ|bug|error|crash|fail|402|403|500|გაიჭედ/i.test(combined);
  const isUx = /დიზაინ|ღილაკ|მენიუ|მოუხერხებელ|ux|ui|layout|ზომა|ფერ/i.test(combined);
  const isCritical = /კრიტიკულ|ბლოკავს|ვერ შევდივარ|დაკარგ|crash|critical|500|403/i.test(combined);

  const detectedType = isBug ? 'Bug' : isUx ? 'UX Improvement' : 'Feature Request';
  const detectedPriority = isCritical ? 'Critical' : isBug ? 'Medium' : 'Low';
  const firstUserLine =
    params.messages.find((m) => m.role === 'user')?.text.trim().slice(0, 80) ||
    `${params.context.currentModule} feedback`;

  return {
    ok: true,
    source: 'factual_transcript_capture',
    report: {
      type: detectedType,
      priority: detectedPriority,
      title: `[${params.context.currentModule}] ${firstUserLine}`,
      aiSummary: isKa
        ? `მომხმარებლის ჩანაწერი (${detectedType}, მოდული: "${params.context.currentModule}", მოწყობილობა: ${params.context.deviceType}): ${transcript.slice(0, 260)}`
        : `User report (${detectedType}, module: "${params.context.currentModule}", device: ${params.context.deviceType}): ${transcript.slice(0, 260)}`,
      technicalResolutionPath: isKa
        ? `შეამოწმეთ მოდული "${params.context.currentModule}" (ბოლო კოდი: ${params.context.lastErrorCode || 'OK_200'}, orgId: ${params.context.orgId}).`
        : `Inspect module "${params.context.currentModule}" (last code: ${params.context.lastErrorCode || 'OK_200'}, orgId: ${params.context.orgId}).`
    },
    creditsDeducted: 0,
    isFreeSystemService: true
  };
}
