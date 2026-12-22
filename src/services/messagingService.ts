import {
  auth,
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit
} from '../firebase';
import type {
  User,
  Organization,
  Membership,
  UserMessagingPreferences,
  MessagingChannelConfig,
  MessagingGroup,
  MessagingCampaign,
  MessagingDeliveryLog,
  MessagingCategory
} from '../types';

export interface MessagingGatewayStatus {
  ok: boolean;
  telegram: {
    configured: boolean;
    botUsername: string;
    webhookSecretConfigured: boolean;
  };
  whatsapp: {
    configured: boolean;
    phoneNumberIdSet: boolean;
    verifyTokenConfigured: boolean;
    appSecretConfigured: boolean;
    quickShareReady: boolean;
  };
  publicBaseUrl: string;
  webhookUrls: {
    telegram: string;
    whatsapp: string;
  };
  pendingJoinRequestsCount: number;
}

export interface InboundWebhookMessage {
  id: string;
  channel: 'telegram' | 'whatsapp';
  externalChatId: string;
  senderName: string;
  senderHandle?: string;
  text: string;
  isAiBotQuery: boolean;
  aiReply?: string;
  receivedAt: string;
}

export interface PendingTelegramJoinRequestItem {
  id: string;
  chatId: string;
  chatTitle: string;
  userId: number;
  username?: string;
  firstName: string;
  inviteLinkName?: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'declined';
}

const getApiBaseUrl = (): string => {
  const envBase = (import.meta as any).env?.VITE_API_BASE_URL;
  if (typeof envBase === 'string' && envBase.trim()) {
    return envBase.trim().replace(/\/+$/, '');
  }
  return '';
};

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth?.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
    } catch {
      // Fallback without bearer if offline
    }
  }
  return headers;
}

export function sanitizePhoneDigits(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/[^\d]/g, '').slice(0, 16);
}

/**
 * Zero-setup WhatsApp Quick Share URL (works immediately without Meta API approval).
 * Always render via <a href="..." target="_blank" rel="noopener noreferrer"> — never window.open.
 */
export function buildQuickWhatsAppUrl(phone: string | undefined, text: string): string {
  const digits = sanitizePhoneDigits(phone);
  const encoded = encodeURIComponent(text.slice(0, 1800));
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildTelegramStartLink(botUsername: string, linkCode: string): string {
  const cleanBot = (botUsername || '').trim().replace(/^@/, '');
  if (!cleanBot) return '';
  return `https://t.me/${cleanBot}?start=${encodeURIComponent(linkCode)}`;
}

export async function getMessagingGatewayStatus(): Promise<MessagingGatewayStatus> {
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/status`);
  if (!resp.ok) {
    throw new Error(`Messaging status failed (${resp.status})`);
  }
  return resp.json();
}

export function isUserCompanyFounderOrAdmin(
  user: User | null | undefined,
  org: Organization | null | undefined,
  memberships: Membership[] = []
): boolean {
  if (!user || !org) return false;
  const email = (user.email || '').toLowerCase();
  if (
    email === 'giorgi.nishno@gmail.com' ||
    email.endsWith('@agrimap.pro') ||
    email.endsWith('@agrimap.io') ||
    (Array.isArray(user.roles) &&
      user.roles.some(r => ['ROOT_SUPER_ADMIN', 'Super Admin', 'Admin'].includes(String(r))))
  ) {
    return true;
  }
  if (org.createdBy === user.id) return true;
  const mem = memberships.find(m => m.userId === user.id && m.organizationId === org.id);
  const roleLower = String(mem?.role || '').toLowerCase();
  return ['founder', 'co-founder', 'admin', 'founder/ceo'].includes(roleLower);
}

export function canUserManageCompanyChannel(
  user: User | null | undefined,
  org: Organization | null | undefined,
  memberships: Membership[] = [],
  channel?: MessagingChannelConfig | null
): boolean {
  if (!user || !org) return false;
  if (isUserCompanyFounderOrAdmin(user, org, memberships)) return true;
  if (channel && Array.isArray(channel.allowedManagerUserIds)) {
    return channel.allowedManagerUserIds.includes(user.id);
  }
  return false;
}

export async function saveUserMessagingPreferences(
  userId: string,
  prefs: UserMessagingPreferences
): Promise<void> {
  const payload: UserMessagingPreferences = {
    ...prefs,
    updatedAt: new Date().toISOString()
  };
  await updateDoc(doc(db, 'users', userId), { messaging: payload } as any);
}

export async function createTelegramLinkCode(userId: string): Promise<string> {
  const code = `agr_${userId.slice(0, 8)}_${Math.random().toString(36).slice(2, 10)}`;
  await setDoc(doc(db, 'messagingLinkTokens', code), {
    id: code,
    userId,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    used: false
  });
  return code;
}

export async function checkTelegramLinkStatus(
  code: string
): Promise<{ linked: boolean; telegramChatId?: string; telegramUsername?: string; firstName?: string }> {
  const headers = await getAuthHeaders();
  const resp = await fetch(
    `${getApiBaseUrl()}/api/messaging/link-status/${encodeURIComponent(code)}`,
    { headers }
  );
  if (!resp.ok) return { linked: false };
  return resp.json();
}

export async function loadOrgMessagingChannel(orgId: string): Promise<MessagingChannelConfig | null> {
  if (!orgId) return null;
  try {
    const snap = await getDoc(doc(db, 'messagingChannels', orgId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as any) } as MessagingChannelConfig;
  } catch {
    return null;
  }
}

export async function saveOrgMessagingChannel(channel: MessagingChannelConfig): Promise<void> {
  const payload: MessagingChannelConfig = {
    ...channel,
    id: channel.organizationId,
    allowedManagerUserIds: Array.isArray(channel.allowedManagerUserIds)
      ? Array.from(new Set(channel.allowedManagerUserIds.filter(Boolean)))
      : [],
    updatedAt: new Date().toISOString(),
    updatedBy: auth?.currentUser?.uid || channel.updatedBy || ''
  };
  await setDoc(doc(db, 'messagingChannels', payload.id), payload, { merge: true });
}

export async function recordMessagingLog(
  entry: Omit<MessagingDeliveryLog, 'id' | 'createdAt' | 'actorUserId'>
): Promise<void> {
  const uid = auth?.currentUser?.uid;
  if (!uid) return;
  const id = `mlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const docData: MessagingDeliveryLog = {
    id,
    actorUserId: uid,
    ...entry,
    previewText: entry.previewText.slice(0, 300),
    createdAt: new Date().toISOString()
  };
  try {
    await setDoc(doc(db, 'messagingLogs', id), docData);
  } catch {
    // Non-blocking audit log
  }
}

export async function sendChannelMessage(params: {
  organizationId?: string;
  channel: 'telegram' | 'whatsapp' | 'both';
  telegramChatId?: string;
  whatsappTo?: string;
  text: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  whatsappTemplateName?: string;
  whatsappTemplateLang?: string;
  whatsappTemplateParams?: string[];
  category: MessagingCategory;
}): Promise<{
  ok: boolean;
  telegram?: { ok: boolean; error?: string };
  whatsapp?: { ok: boolean; error?: string; fallbackWaMeUrl?: string };
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/send`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
  const data = await resp.json().catch(() => ({ ok: false, error: 'Network error' }));

  const targetSummary = [
    params.telegramChatId ? `TG:${params.telegramChatId}` : '',
    params.whatsappTo ? `WA:${params.whatsappTo}` : ''
  ]
    .filter(Boolean)
    .join(' / ');

  await recordMessagingLog({
    organizationId: params.organizationId || 'personal',
    channel: params.channel,
    direction: 'outbound',
    category: params.category,
    targetSummary: targetSummary || params.channel,
    previewText: params.text,
    status: data.ok ? 'sent' : 'failed',
    errorMessage: data.ok
      ? undefined
      : [data.telegram?.error, data.whatsapp?.error, data.error].filter(Boolean).join(' | ').slice(0, 300)
  });

  return data;
}

/**
 * Automated module event dispatcher (Harvest, Weather, Tasks, Billing/Marketplace, Communicator).
 * Respects organization trigger toggles and user opt-in settings silently without blocking main flows.
 */
export async function dispatchAutomatedAlert(opts: {
  organizationId?: string | null;
  category: 'harvest' | 'weather' | 'tasks' | 'billing' | 'communicator';
  title: string;
  body: string;
  recipientUser?: User | null;
}): Promise<{ dispatched: boolean }> {
  try {
    const formatted = `${opts.title}\n\n${opts.body}`;
    let sentAny = false;

    // 1. Company channel dispatch
    if (opts.organizationId) {
      const cfg = await loadOrgMessagingChannel(opts.organizationId);
      if (cfg) {
        const triggerKey = opts.category === 'communicator' ? 'communicatorSync' : opts.category;
        const triggerEnabled = cfg.triggers?.[triggerKey] !== false;
        if (triggerEnabled) {
          const sendTg = cfg.telegramEnabled && Boolean(cfg.telegramGroupChatId);
          const sendWa = cfg.whatsappEnabled && cfg.whatsappMode !== 'quick' && Boolean(cfg.whatsappBusinessPhone);
          if (sendTg || sendWa) {
            const channel = sendTg && sendWa ? 'both' : sendTg ? 'telegram' : 'whatsapp';
            const res = await sendChannelMessage({
              organizationId: opts.organizationId,
              channel,
              telegramChatId: sendTg ? cfg.telegramGroupChatId : undefined,
              whatsappTo: sendWa ? cfg.whatsappBusinessPhone : undefined,
              text: formatted,
              category: opts.category
            });
            if (res.ok) sentAny = true;
          }
        }
      }
    }

    // 2. Personal user opt-in dispatch
    const uPrefs = opts.recipientUser?.messaging;
    if (uPrefs) {
      const prefMap: Record<typeof opts.category, boolean | undefined> = {
        harvest: uPrefs.notifyHarvest,
        weather: uPrefs.notifyWeather,
        tasks: uPrefs.notifyTasks,
        billing: uPrefs.notifyBilling,
        communicator: uPrefs.notifyCommunicator
      };
      if (prefMap[opts.category] !== false) {
        const sendTg = Boolean(uPrefs.telegramChatId);
        const sendWa = Boolean(uPrefs.whatsappOptIn && uPrefs.whatsappPhone);
        if (sendTg || sendWa) {
          const channel = sendTg && sendWa ? 'both' : sendTg ? 'telegram' : 'whatsapp';
          const res = await sendChannelMessage({
            organizationId: opts.organizationId || 'personal',
            channel,
            telegramChatId: sendTg ? uPrefs.telegramChatId : undefined,
            whatsappTo: sendWa ? uPrefs.whatsappPhone : undefined,
            text: formatted,
            category: opts.category
          });
          if (res.ok) sentAny = true;
        }
      }
    }

    return { dispatched: sentAny };
  } catch {
    return { dispatched: false };
  }
}

export async function fetchInboundWebhookEvents(since?: string): Promise<{
  events: InboundWebhookMessage[];
  joinRequests: PendingTelegramJoinRequestItem[];
}> {
  const headers = await getAuthHeaders();
  const qs = since ? `?since=${encodeURIComponent(since)}` : '';
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/inbound${qs}`, { headers });
  if (!resp.ok) return { events: [], joinRequests: [] };
  const data = await resp.json().catch(() => ({}));
  return {
    events: Array.isArray(data.events) ? data.events : [],
    joinRequests: Array.isArray(data.joinRequests) ? data.joinRequests : []
  };
}

// ===============================================================
// Root Super Admin Operations (Groups, Invites, Campaigns, Logs)
// ===============================================================

async function fetchFreshDocs<T>(colName: string, maxItems = 200): Promise<T[]> {
  const qRef = query(collection(db, colName), limit(maxItems));
  try {
    const snap = await getDocsFromServer(qRef);
    return snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as T[];
  } catch {
    const snap = await getDocs(qRef);
    return snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as T[];
  }
}

export async function listMessagingChannels(): Promise<MessagingChannelConfig[]> {
  return fetchFreshDocs<MessagingChannelConfig>('messagingChannels', 200);
}

export async function listMessagingGroups(): Promise<MessagingGroup[]> {
  const items = await fetchFreshDocs<MessagingGroup>('messagingGroups', 200);
  return items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

export async function saveMessagingGroup(group: MessagingGroup): Promise<void> {
  await setDoc(doc(db, 'messagingGroups', group.id), {
    ...group,
    updatedAt: new Date().toISOString()
  });
}

export async function deleteMessagingGroup(groupId: string): Promise<void> {
  await deleteDoc(doc(db, 'messagingGroups', groupId));
}

export async function listMessagingCampaigns(): Promise<MessagingCampaign[]> {
  const items = await fetchFreshDocs<MessagingCampaign>('messagingCampaigns', 200);
  return items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

export async function saveMessagingCampaign(campaign: MessagingCampaign): Promise<void> {
  await setDoc(doc(db, 'messagingCampaigns', campaign.id), campaign);
}

export async function deleteMessagingCampaign(campaignId: string): Promise<void> {
  await deleteDoc(doc(db, 'messagingCampaigns', campaignId));
}

export async function listMessagingLogs(orgId?: string): Promise<MessagingDeliveryLog[]> {
  const qRef = orgId
    ? query(collection(db, 'messagingLogs'), where('organizationId', '==', orgId), limit(120))
    : query(collection(db, 'messagingLogs'), limit(150));
  try {
    const snap = await getDocsFromServer(qRef);
    const items = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as MessagingDeliveryLog[];
    return items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  } catch {
    const snap = await getDocs(qRef);
    const items = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as MessagingDeliveryLog[];
    return items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }
}

export async function registerTelegramWebhook(url: string): Promise<{ ok: boolean; error?: string }> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/telegram/set-webhook`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ url })
  });
  return resp.json();
}

export async function inspectTelegramChat(chatId: string): Promise<{
  ok: boolean;
  chat?: { id: string; title: string; type: string; username?: string; memberCount?: number };
  error?: string;
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/telegram/chat-info`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ chatId })
  });
  return resp.json();
}

export async function createTelegramInviteLink(params: {
  chatId: string;
  name?: string;
  expireHours?: number;
  memberLimit?: number;
  createsJoinRequest?: boolean;
}): Promise<{ ok: boolean; inviteLink?: string; error?: string }> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/telegram/create-invite-link`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
  return resp.json();
}

export async function reviewTelegramJoinRequest(params: {
  chatId: string;
  userId: number;
  action: 'approve' | 'decline';
}): Promise<{ ok: boolean; error?: string }> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/telegram/join-request`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
  return resp.json();
}

export async function createWhatsAppCloudGroup(params: {
  subject: string;
  description?: string;
  approvalRequired?: boolean;
}): Promise<{ ok: boolean; groupId?: string; inviteLink?: string; error?: string }> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/whatsapp/create-group`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
  return resp.json();
}

export async function dispatchRootBroadcast(params: {
  title: string;
  body: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  channel: 'telegram' | 'whatsapp_api' | 'whatsapp_quick' | 'both';
  whatsappTemplateName?: string;
  whatsappTemplateLang?: string;
  targetTelegramGroupIds?: string[];
  recipients: Array<{
    userId?: string;
    name?: string;
    telegramChatId?: string;
    whatsappPhone?: string;
  }>;
}): Promise<{
  ok: boolean;
  sentTelegram: number;
  failedTelegram: number;
  sentWhatsapp: number;
  failedWhatsapp: number;
  errors: string[];
  quickWhatsappLinks: Array<{ name: string; phone: string; url: string }>;
  error?: string;
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`${getApiBaseUrl()}/api/messaging/broadcast`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
  return resp.json();
}
