import { USE_FIREBASE } from '../config';
import {
  db,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  collection,
  query,
  limit
} from '../firebase';

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}
import { safeStorage } from './storageService';
import type { User, Organization, LocalServerConfig } from '../types';
import type {
  AgrimapAgentsBridgeConfig,
  AiProviderDiagnosticResult,
  AiProviderHealth,
  AiProviderId,
  AiRouterConfig,
  AiTaskCategory,
  CompanyPooledWallet,
  FeedbackContextSnapshot,
  FeedbackTicket,
  FeedbackTicketBridgeState,
  FeedbackTicketStatus,
  PrivateAiInstallRequest
} from '../types/aiGovernance';
import { isRootSuperAdminEmail } from '../types/aiGovernance';

const WALLET_STORAGE_PREFIX = 'agrimap_ai_wallet_v2_';
const FEEDBACK_TICKETS_STORAGE_KEY = 'agrimap_feedback_tickets_v1';
const PRIVATE_AI_REQUESTS_KEY = 'agrimap_private_ai_requests_v1';
const CLIENT_LOG_BUFFER_KEY = 'agrimap_last_runtime_logs_v1';

export interface RuntimeLogEntry {
  timestamp: string;
  code: string;
  module: string;
  message: string;
}

export function isUserRootSuperAdmin(user?: User | null): boolean {
  if (!user) return false;
  if (isRootSuperAdminEmail(user.email)) return true;
  return (user.roles || []).some((r) =>
    ['ROOT_SUPER_ADMIN', 'Founder', 'Co-Founder'].includes(String(r))
  );
}

export function getActiveApiBase(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const savedLocalConfig = localStorage.getItem('agrimap-local-config');
      if (savedLocalConfig) {
        const localConfig = JSON.parse(savedLocalConfig);
        if (localConfig && localConfig.isLocalMode && localConfig.serverIp) {
          const host = String(localConfig.serverIp).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
          const port = localConfig.serverPort || 3000;
          if (host) {
            return `http://${host}:${port}`;
          }
        }
      }
    }
  } catch {
    // ignore
  }
  try {
    const envBase = String((import.meta as any).env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
    if (/agrimap-api-248859599044-ew\.a\.run\.app/i.test(envBase)) {
      return 'https://agrimap-api-248859599044.europe-west1.run.app';
    }
    if (envBase && /^https?:\/\//i.test(envBase)) {
      return envBase;
    }
  } catch {
    // ignore
  }
  return '';
}

export function recordClientRuntimeLog(code: string, message: string, module: string = 'core'): void {
  try {
    const raw = safeStorage.getItem(CLIENT_LOG_BUFFER_KEY);
    const list: RuntimeLogEntry[] = raw ? JSON.parse(raw) : [];
    const entry: RuntimeLogEntry = {
      timestamp: new Date().toISOString(),
      code: code.slice(0, 40),
      module: module.slice(0, 64),
      message: message.slice(0, 280)
    };
    safeStorage.setItem(CLIENT_LOG_BUFFER_KEY, JSON.stringify([entry, ...list].slice(0, 20)));
  } catch {
    // non-fatal
  }
}

export function getLatestRuntimeLog(): RuntimeLogEntry | null {
  try {
    const raw = safeStorage.getItem(CLIENT_LOG_BUFFER_KEY);
    const list: RuntimeLogEntry[] = raw ? JSON.parse(raw) : [];
    return list[0] || null;
  } catch {
    return null;
  }
}

export function detectDeviceTypeSummary(): { deviceType: string; viewport: string } {
  if (typeof window === 'undefined') {
    return { deviceType: 'Server / SSR', viewport: 'n/a' };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const ua = navigator.userAgent || '';
  const isTablet = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) || (w >= 640 && w < 1024);
  const isMobile = /Mobile|iPhone|Android.*Mobile/i.test(ua) || w < 640;
  const deviceType = isMobile ? 'Mobile Phone' : isTablet ? 'Field Tablet' : 'Desktop Workstation';
  return { deviceType, viewport: `${w}x${h}` };
}

export function buildFeedbackContextSnapshot(params: {
  currentUser: User | null;
  activeOrgId?: string | null;
  organizations?: Organization[];
  currentModule: string;
}): FeedbackContextSnapshot {
  const { deviceType, viewport } = detectDeviceTypeSummary();
  const latestLog = getLatestRuntimeLog();
  const org = (params.organizations || []).find((o) => o.id === params.activeOrgId);

  return {
    orgId: params.activeOrgId || 'personal',
    orgName: org?.name || undefined,
    userId: params.currentUser?.id || 'guest',
    userUniqueId: (params.currentUser as any)?.uniqueId || params.currentUser?.personalNumber || undefined,
    userName: params.currentUser?.name || 'Guest User',
    userEmail: params.currentUser?.email || undefined,
    currentModule: params.currentModule || 'dashboard',
    deviceType,
    viewport,
    lastSystemLog: latestLog
      ? `[${latestLog.timestamp.slice(11, 19)}] (${latestLog.module}) ${latestLog.message}`
      : 'No runtime errors recorded in current session',
    lastErrorCode: latestLog?.code || 'OK_200',
    capturedAt: new Date().toISOString()
  };
}

// =========================================================================
// 1. MULTI-PROVIDER AI ROUTER API
// =========================================================================

export async function fetchAiRouterState(currentUser?: User | null): Promise<{
  config: AiRouterConfig;
  providers: AiProviderHealth[];
  hubStats?: any;
} | null> {
  try {
    const headers: Record<string, string> = {};
    if (currentUser?.email) {
      headers['x-agrimap-user-email'] = currentUser.email;
    }
    if (currentUser?.roles?.length) {
      headers['x-agrimap-user-roles'] = currentUser.roles.join(',');
    }
    const res = await fetch(`${getActiveApiBase()}/api/ai/router/config`, { headers });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.ok && data?.config) {
      return { config: data.config, providers: data.providers || [], hubStats: data.hubStats };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveAiRouterConfig(
  patch: Partial<AiRouterConfig>,
  currentUser: User | null
): Promise<{ ok: boolean; config?: AiRouterConfig; providers?: AiProviderHealth[]; error?: string }> {
  if (!isUserRootSuperAdmin(currentUser)) {
    return { ok: false, error: 'Root Super Admin privilege required (giorgi.nishno@gmail.com / giorgi@agrimap.pro).' };
  }
  try {
    const res = await fetch(`${getActiveApiBase()}/api/ai/router/config`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agrimap-user-email': currentUser?.email || '',
        'x-agrimap-user-roles': (currentUser?.roles || []).join(',')
      },
      body: JSON.stringify({ config: patch, adminEmail: currentUser?.email || '' })
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Failed to save AI Router configuration.' };
    }

    // Mirror configuration to Firestore systemSettings/aiRouterConfig for multi-instance sync
    if (USE_FIREBASE && data.config) {
      setDoc(
        doc(db, 'systemSettings', 'aiRouterConfig'),
        stripUndefined({ ...data.config, id: 'aiRouterConfig' })
      ).catch(() => {});
    }

    return { ok: true, config: data.config, providers: data.providers };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error while saving AI Router config.' };
  }
}

export async function testSingleAiProvider(
  provider: AiProviderId,
  currentUser: User | null,
  localServerConfig?: LocalServerConfig | null
): Promise<(AiProviderDiagnosticResult & { providers?: AiProviderHealth[] }) | { ok: false; error: string }> {
  if (!isUserRootSuperAdmin(currentUser)) {
    return {
      ok: false,
      error: 'Root Super Admin privilege required (giorgi.nishno@gmail.com / giorgi@agrimap.pro).'
    };
  }
  try {
    const res = await fetch(`${getActiveApiBase()}/api/ai/router/test-provider`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agrimap-user-email': currentUser?.email || '',
        'x-agrimap-user-roles': (currentUser?.roles || []).join(',')
      },
      body: JSON.stringify({
        provider,
        adminEmail: currentUser?.email || '',
        ollamaUrl: localServerConfig?.ollamaEndpoint,
        ollamaModel: localServerConfig?.ollamaModel
      })
    });
    return await res.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error while testing AI provider.' };
  }
}

export async function testAiRouterDispatch(
  taskCategory: AiTaskCategory,
  localServerConfig?: LocalServerConfig | null
): Promise<any> {
  const preferOllama =
    localServerConfig?.aiEngine === 'LOCAL_OLLAMA' && Boolean(localServerConfig?.ollamaEndpoint);
  const res = await fetch(`${getActiveApiBase()}/api/ai/router/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      taskCategory,
      preferOllama,
      ollamaUrl: localServerConfig?.ollamaEndpoint,
      ollamaModel: localServerConfig?.ollamaModel
    })
  });
  return res.json();
}

// =========================================================================
// 2. VIRTUAL CREDIT WALLET (I-XXXXX & Comp-XXXXX POOLED QUOTA) + MARKUP
// =========================================================================

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getWalletId(user: User | null, activeOrgId?: string | null): string {
  if (activeOrgId && activeOrgId !== 'personal') {
    return `org_${activeOrgId}`;
  }
  return `usr_${user?.id || 'guest'}`;
}

export function getActiveCreditWallet(
  user: User | null,
  activeOrgId?: string | null,
  organizations?: Organization[],
  defaultDailyFreeLimit: number = 4,
  defaultMarkupMultiplier: number = 2.5
): CompanyPooledWallet {
  const walletId = getWalletId(user, activeOrgId);
  const today = getTodayKey();
  const isCompany = Boolean(activeOrgId && activeOrgId !== 'personal');
  const org = (organizations || []).find((o) => o.id === activeOrgId);
  const ownerCode = isCompany
    ? (org as any)?.uniqueId || `Comp-${String(activeOrgId).slice(-5).toUpperCase()}`
    : (user as any)?.uniqueId || `I-${String(user?.id || 'GUEST').slice(-5).toUpperCase()}`;

  try {
    const raw = safeStorage.getItem(`${WALLET_STORAGE_PREFIX}${walletId}`);
    if (raw) {
      const parsed: CompanyPooledWallet = JSON.parse(raw);
      const isNewDay = parsed.dailyFreeDate !== today;
      return {
        ...parsed,
        ownerCode: parsed.ownerCode || ownerCode,
        dailyFreeDate: today,
        dailyFreeUsed: isNewDay ? 0 : parsed.dailyFreeUsed || 0,
        dailyFreeLimit: defaultDailyFreeLimit,
        markupMultiplier: defaultMarkupMultiplier,
        employeeUsage: parsed.employeeUsage || {}
      };
    }
  } catch {
    // create fresh wallet
  }

  return {
    id: walletId,
    walletType: isCompany ? 'company_pooled' : 'individual',
    ownerCode,
    organizationId: isCompany ? activeOrgId || undefined : undefined,
    userId: !isCompany ? user?.id || 'guest' : undefined,
    balanceCredits: isCompany ? 250 : 0, // Companies start with initial pooled onboarding allocation
    totalPurchasedCredits: isCompany ? 250 : 0,
    totalConsumedCredits: 0,
    dailyFreeUsed: 0,
    dailyFreeDate: today,
    dailyFreeLimit: defaultDailyFreeLimit,
    markupMultiplier: defaultMarkupMultiplier,
    updatedAt: new Date().toISOString(),
    employeeUsage: {}
  };
}

export function persistCreditWallet(wallet: CompanyPooledWallet): void {
  try {
    safeStorage.setItem(`${WALLET_STORAGE_PREFIX}${wallet.id}`, JSON.stringify(wallet));
  } catch {
    // ignore
  }
  if (USE_FIREBASE && wallet.id && wallet.id !== 'usr_guest') {
    setDoc(doc(db, 'aiWallets', wallet.id), stripUndefined(wallet)).catch(() => {});
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('agrimap:wallet_updated', { detail: wallet }));
  }
}

export function topUpCreditWallet(params: {
  user: User | null;
  activeOrgId?: string | null;
  organizations?: Organization[];
  creditsToAdd: number;
  dailyFreeLimit?: number;
  markupMultiplier?: number;
}): CompanyPooledWallet {
  const wallet = getActiveCreditWallet(
    params.user,
    params.activeOrgId,
    params.organizations,
    params.dailyFreeLimit || 4,
    params.markupMultiplier || 2.5
  );
  const updated: CompanyPooledWallet = {
    ...wallet,
    balanceCredits: wallet.balanceCredits + Math.max(0, params.creditsToAdd),
    totalPurchasedCredits: wallet.totalPurchasedCredits + Math.max(0, params.creditsToAdd),
    updatedAt: new Date().toISOString()
  };
  persistCreditWallet(updated);
  return updated;
}

export function meterWalletUsage(params: {
  user: User | null;
  activeOrgId?: string | null;
  organizations?: Organization[];
  moduleName: string;
  creditsCost: number;
  isFreeSystemService?: boolean;
  dailyFreeLimit?: number;
  markupMultiplier?: number;
}): { allowed: boolean; wallet: CompanyPooledWallet; reason?: string } {
  const wallet = getActiveCreditWallet(
    params.user,
    params.activeOrgId,
    params.organizations,
    params.dailyFreeLimit || 4,
    params.markupMultiplier || 2.5
  );

  // Customer Feedback Agent is ALWAYS free (0 credits deducted)
  if (params.isFreeSystemService || params.creditsCost <= 0) {
    return { allowed: true, wallet };
  }

  const isRoot = isUserRootSuperAdmin(params.user);
  const uid = params.user?.id || 'guest';
  const uName = params.user?.name || 'Team Member';
  const uCode = (params.user as any)?.uniqueId || `I-${uid.slice(-5).toUpperCase()}`;

  const prevEmp = wallet.employeeUsage[uid] || {
    userId: uid,
    userName: uName,
    userCode: uCode,
    creditsUsed: 0,
    requestsCount: 0,
    lastModule: params.moduleName,
    lastUsedAt: new Date().toISOString()
  };

  if (isRoot) {
    const updated: CompanyPooledWallet = {
      ...wallet,
      totalConsumedCredits: wallet.totalConsumedCredits + params.creditsCost,
      updatedAt: new Date().toISOString(),
      employeeUsage: {
        ...wallet.employeeUsage,
        [uid]: {
          ...prevEmp,
          creditsUsed: prevEmp.creditsUsed + params.creditsCost,
          requestsCount: prevEmp.requestsCount + 1,
          lastModule: params.moduleName,
          lastUsedAt: new Date().toISOString()
        }
      }
    };
    persistCreditWallet(updated);
    return { allowed: true, wallet: updated };
  }

  // Company pooled balance or individual paid balance
  if (wallet.balanceCredits >= params.creditsCost) {
    const updated: CompanyPooledWallet = {
      ...wallet,
      balanceCredits: wallet.balanceCredits - params.creditsCost,
      totalConsumedCredits: wallet.totalConsumedCredits + params.creditsCost,
      updatedAt: new Date().toISOString(),
      employeeUsage: {
        ...wallet.employeeUsage,
        [uid]: {
          ...prevEmp,
          creditsUsed: prevEmp.creditsUsed + params.creditsCost,
          requestsCount: prevEmp.requestsCount + 1,
          lastModule: params.moduleName,
          lastUsedAt: new Date().toISOString()
        }
      }
    };
    persistCreditWallet(updated);
    return { allowed: true, wallet: updated };
  }

  // Free Tier strict daily limit check (default 4/day)
  if (wallet.dailyFreeUsed < wallet.dailyFreeLimit) {
    const updated: CompanyPooledWallet = {
      ...wallet,
      dailyFreeUsed: wallet.dailyFreeUsed + 1,
      updatedAt: new Date().toISOString(),
      employeeUsage: {
        ...wallet.employeeUsage,
        [uid]: {
          ...prevEmp,
          requestsCount: prevEmp.requestsCount + 1,
          lastModule: params.moduleName,
          lastUsedAt: new Date().toISOString()
        }
      }
    };
    persistCreditWallet(updated);
    return { allowed: true, wallet: updated };
  }

  return {
    allowed: false,
    wallet,
    reason: `Free Tier დღიური ლიმიტი (${wallet.dailyFreeLimit} მოთხოვნა/დღეში) ამოიწურა. შეავსეთ კრედიტების საფულე (${wallet.ownerCode}).`
  };
}

// =========================================================================
// 3. CUSTOMER FEEDBACK AGENT & feedbackTickets COLLECTION (FREE)
// =========================================================================

export async function callFeedbackAgent(params: {
  mode: 'chat' | 'generate_report';
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  context: FeedbackContextSnapshot;
  language: 'ka' | 'en';
}): Promise<any> {
  const res = await fetch(`${getActiveApiBase()}/api/ai/feedback-agent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params)
  });
  return res.json();
}

function emitFeedbackTicketsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('agrimap_feedback_tickets_updated'));
  }
}

export async function saveFeedbackTicket(ticket: FeedbackTicket): Promise<FeedbackTicket> {
  let finalTicket: FeedbackTicket = ticket;

  // Mirror to server AgrimapAi Agents bridge queue (handles optional auto-forward webhook)
  try {
    const res = await fetch('/api/ai/agents-bridge/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.bridgeState) {
        finalTicket = { ...ticket, agentsBridge: data.bridgeState };
      }
    }
  } catch {
    // Non-fatal when running purely offline
  }

  try {
    const raw = safeStorage.getItem(FEEDBACK_TICKETS_STORAGE_KEY);
    const list: FeedbackTicket[] = raw ? JSON.parse(raw) : [];
    const next = [finalTicket, ...list.filter((t) => t.id !== finalTicket.id)].slice(0, 150);
    safeStorage.setItem(FEEDBACK_TICKETS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }

  if (USE_FIREBASE) {
    try {
      const { agentsBridge: _omitBridgeForRules, ...firestoreSafe } = finalTicket;
      await setDoc(doc(db, 'feedbackTickets', finalTicket.id), stripUndefined(firestoreSafe));
    } catch (err) {
      console.warn('[FeedbackTickets] Firestore save notice:', err);
    }
  }

  emitFeedbackTicketsUpdated();
  return finalTicket;
}

export async function loadFeedbackTickets(): Promise<FeedbackTicket[]> {
  let localList: FeedbackTicket[] = [];
  try {
    const raw = safeStorage.getItem(FEEDBACK_TICKETS_STORAGE_KEY);
    localList = raw ? JSON.parse(raw) : [];
  } catch {
    localList = [];
  }

  const merged = new Map<string, FeedbackTicket>();
  localList.forEach((t) => merged.set(t.id, t));

  // Merge server bridge queue (contains live bridge dispatch status & cross-session tickets)
  try {
    const res = await fetch('/api/ai/agents-bridge/tickets');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.tickets)) {
        data.tickets.forEach((t: FeedbackTicket) => {
          const prev = merged.get(t.id);
          merged.set(t.id, prev ? { ...prev, ...t, agentsBridge: t.agentsBridge || prev.agentsBridge } : t);
        });
      }
    }
  } catch {
    // ignore offline
  }

  if (USE_FIREBASE) {
    try {
      const snap = await getDocs(query(collection(db, 'feedbackTickets'), limit(150)));
      snap.forEach((d) => {
        const remoteTicket = { ...(d.data() as FeedbackTicket), id: d.id };
        const prev = merged.get(remoteTicket.id);
        merged.set(remoteTicket.id, {
          ...prev,
          ...remoteTicket,
          agentsBridge: prev?.agentsBridge || remoteTicket.agentsBridge
        });
      });
    } catch {
      // ignore if unauthorized or offline
    }
  }

  return Array.from(merged.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function updateFeedbackTicketStatus(
  ticketId: string,
  status: FeedbackTicketStatus,
  resolvedByEmail?: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  try {
    const raw = safeStorage.getItem(FEEDBACK_TICKETS_STORAGE_KEY);
    const list: FeedbackTicket[] = raw ? JSON.parse(raw) : [];
    const next = list.map((t) =>
      t.id === ticketId ? { ...t, status, updatedAt: nowIso, resolvedBy: resolvedByEmail } : t
    );
    safeStorage.setItem(FEEDBACK_TICKETS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }

  try {
    await fetch(`/api/ai/agents-bridge/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, resolvedBy: resolvedByEmail })
    });
  } catch {
    // non-fatal
  }

  if (USE_FIREBASE) {
    try {
      await updateDoc(doc(db, 'feedbackTickets', ticketId), {
        status,
        updatedAt: nowIso,
        ...(resolvedByEmail ? { resolvedBy: resolvedByEmail } : {})
      });
    } catch {
      // non-fatal
    }
  }

  emitFeedbackTicketsUpdated();
}

export async function getAgentsBridgeConfig(): Promise<AgrimapAgentsBridgeConfig> {
  const res = await fetch('/api/ai/agents-bridge/config');
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to load AgrimapAi Agents bridge config');
  return data.config;
}

export async function saveAgentsBridgeConfig(payload: {
  webhookUrl: string;
  targetAgent: string;
  autoForward: boolean;
  userEmail?: string;
}): Promise<AgrimapAgentsBridgeConfig> {
  const res = await fetch('/api/ai/agents-bridge/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Failed to save AgrimapAi Agents bridge config');
  return data.config;
}

export async function dispatchTicketToAgentsBridge(
  ticket: FeedbackTicket,
  targetAgent?: string
): Promise<{ ok: boolean; bridgeState: FeedbackTicketBridgeState; message: string; remoteBody?: any }> {
  const res = await fetch('/api/ai/agents-bridge/dispatch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket, targetAgent })
  });
  const data = await res.json();
  if (data?.bridgeState) {
    try {
      const raw = safeStorage.getItem(FEEDBACK_TICKETS_STORAGE_KEY);
      const list: FeedbackTicket[] = raw ? JSON.parse(raw) : [];
      const next = list.map((t) =>
        t.id === ticket.id ? { ...t, agentsBridge: data.bridgeState } : t
      );
      safeStorage.setItem(FEEDBACK_TICKETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    emitFeedbackTicketsUpdated();
  }
  return {
    ok: Boolean(data?.ok),
    bridgeState: data?.bridgeState || { status: 'failed', lastError: data?.error || 'Dispatch failed' },
    message: data?.message || data?.error || (res.ok ? 'Dispatched' : 'Dispatch failed'),
    remoteBody: data?.remoteBody
  };
}

export async function testAgentsBridgeConnection(webhookUrl?: string): Promise<{
  ok: boolean;
  statusCode: number;
  message: string;
  latencyMs?: number;
}> {
  const res = await fetch('/api/ai/agents-bridge/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ webhookUrl })
  });
  const data = await res.json();
  return {
    ok: Boolean(data?.ok),
    statusCode: data?.statusCode ?? res.status,
    message: data?.message || data?.error || 'Test completed',
    latencyMs: data?.latencyMs
  };
}

// =========================================================================
// 4. PRIVATE AI (LOCAL OLLAMA) ENTERPRISE INSTALLATION REQUESTS
// =========================================================================

export async function submitPrivateAiInstallRequest(
  reqData: PrivateAiInstallRequest
): Promise<PrivateAiInstallRequest> {
  try {
    const raw = safeStorage.getItem(PRIVATE_AI_REQUESTS_KEY);
    const list: PrivateAiInstallRequest[] = raw ? JSON.parse(raw) : [];
    safeStorage.setItem(
      PRIVATE_AI_REQUESTS_KEY,
      JSON.stringify([reqData, ...list.filter((r) => r.id !== reqData.id)].slice(0, 100))
    );
  } catch {
    // ignore
  }

  if (USE_FIREBASE) {
    try {
      await setDoc(doc(db, 'privateAiRequests', reqData.id), stripUndefined(reqData));
    } catch (err) {
      console.warn('[PrivateAiRequests] Firestore save notice:', err);
    }
  }

  return reqData;
}

export async function loadPrivateAiInstallRequests(): Promise<PrivateAiInstallRequest[]> {
  let localList: PrivateAiInstallRequest[] = [];
  try {
    const raw = safeStorage.getItem(PRIVATE_AI_REQUESTS_KEY);
    localList = raw ? JSON.parse(raw) : [];
  } catch {
    localList = [];
  }

  if (!USE_FIREBASE) return localList;

  try {
    const snap = await getDocs(query(collection(db, 'privateAiRequests'), limit(50)));
    const remote: PrivateAiInstallRequest[] = [];
    snap.forEach((d) => remote.push({ ...(d.data() as PrivateAiInstallRequest), id: d.id }));
    const map = new Map<string, PrivateAiInstallRequest>();
    [...remote, ...localList].forEach((r) => map.set(r.id, r));
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return localList;
  }
}

export async function syncRouterConfigFromFirestore(): Promise<AiRouterConfig | null> {
  if (!USE_FIREBASE) return null;
  try {
    const snap = await getDoc(doc(db, 'systemSettings', 'aiRouterConfig'));
    if (snap.exists()) {
      return snap.data() as AiRouterConfig;
    }
  } catch {
    // ignore
  }
  return null;
}
