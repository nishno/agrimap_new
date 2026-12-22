import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import type { GoogleGenAI } from '@google/genai';

const ROOT_ADMIN_EMAILS = new Set([
  'giorgi.nishno@gmail.com',
  'giorgi@agrimap.pro',
  'nishno@agrimap.pro',
  'admin@agrimap.io',
  'ggwall@yandex.com',
  'magrakvelidzesopio@gmail.com'
]);

const WHATSAPP_GRAPH_VERSION = 'v21.0';
const TELEGRAM_API_BASE = 'https://api.telegram.org';
const MAX_INBOUND_BUFFER = 150;
const MAX_JOIN_REQUESTS = 100;
const BROADCAST_DELAY_MS = 55; // ~18 msg/sec (safely under Telegram's 30 msg/sec cap)

export interface InboundMessageEvent {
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

export interface PendingTelegramJoinRequest {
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

interface VerifiedCaller {
  uid: string;
  email: string;
  isRootAdmin: boolean;
}

interface ResolvedTelegramLink {
  code: string;
  telegramChatId: string;
  telegramUsername?: string;
  firstName?: string;
  linkedAt: string;
}

// In-memory runtime state (live inbound bridge + one-time link handshake + cached Google certs)
const inboundEvents: InboundMessageEvent[] = [];
const resolvedTelegramLinks = new Map<string, ResolvedTelegramLink>();
const pendingTelegramJoinRequests: PendingTelegramJoinRequest[] = [];
const seenWebhookIds = new Set<string>();

let googleCertsCache: { certs: Record<string, string>; expiresAt: number } | null = null;

function isRootEmail(email: string): boolean {
  const normalized = (email || '').trim().toLowerCase();
  if (!normalized) return false;
  return (
    ROOT_ADMIN_EMAILS.has(normalized) ||
    normalized.endsWith('@agrimap.pro') ||
    normalized.endsWith('@agrimap.io')
  );
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isSafeHttpsUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizePhoneE164Digits(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/[^\d]/g, '').slice(0, 16);
}

function buildWaMeQuickUrl(phone: string, text: string): string {
  const digits = sanitizePhoneE164Digits(phone);
  const encoded = encodeURIComponent(text.slice(0, 1800));
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertsCache && googleCertsCache.expiresAt > now) {
    return googleCertsCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase auth certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  googleCertsCache = { certs, expiresAt: now + 30 * 60 * 1000 };
  return certs;
}

function decodeBase64UrlJson(segment: string): any {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const raw = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(raw);
}

async function verifyFirebaseIdToken(req: Request): Promise<VerifiedCaller | null> {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = decodeBase64UrlJson(parts[0]);
    const payload = decodeBase64UrlJson(parts[1]);
    if (!header?.kid || header.alg !== 'RS256') return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload?.exp !== 'number' || payload.exp < nowSec - 30) return null;
    if (typeof payload?.sub !== 'string' || !payload.sub) return null;
    if (typeof payload?.iss !== 'string' || !payload.iss.startsWith('https://securetoken.google.com/')) {
      return null;
    }

    const certs = await fetchGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const signedContent = `${parts[0]}.${parts[1]}`;
    const signature = Buffer.from(parts[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const verified = crypto.verify('RSA-SHA256', Buffer.from(signedContent), cert, signature);
    if (!verified) return null;

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    return {
      uid: payload.sub,
      email,
      isRootAdmin: isRootEmail(email)
    };
  } catch {
    return null;
  }
}

function getMessagingEnv() {
  return {
    telegramToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    telegramBotUsername: (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, ''),
    telegramWebhookSecret: (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim(),
    whatsappToken: (process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    whatsappPhoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    whatsappVerifyToken: (process.env.WHATSAPP_VERIFY_TOKEN || '').trim(),
    whatsappAppSecret: (process.env.WHATSAPP_APP_SECRET || '').trim(),
    publicBaseUrl: (process.env.BILLING_PUBLIC_RETURN_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '')
  };
}

async function callTelegramApi(method: string, body: Record<string, any>) {
  const { telegramToken } = getMessagingEnv();
  if (!telegramToken) {
    return { ok: false, configured: false, error: 'TELEGRAM_BOT_TOKEN is not configured on the server.' };
  }
  try {
    const resp = await fetch(`${TELEGRAM_API_BASE}/bot${telegramToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json: any = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.ok) {
      return {
        ok: false,
        configured: true,
        error: json?.description || `Telegram API error (${resp.status})`,
        errorCode: json?.error_code
      };
    }
    return { ok: true, configured: true, result: json.result };
  } catch (err: any) {
    return { ok: false, configured: true, error: err?.message || 'Telegram network error.' };
  }
}

async function sendTelegramMessage(opts: {
  chatId: string;
  text: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}) {
  const replyMarkup =
    opts.ctaLabel && isSafeHttpsUrl(opts.ctaUrl)
      ? {
          inline_keyboard: [[{ text: opts.ctaLabel.slice(0, 64), url: opts.ctaUrl!.trim() }]]
        }
      : undefined;

  if (opts.imageUrl && isSafeHttpsUrl(opts.imageUrl)) {
    return callTelegramApi('sendPhoto', {
      chat_id: opts.chatId,
      photo: opts.imageUrl.trim(),
      caption: opts.text.slice(0, 1024),
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    });
  }

  return callTelegramApi('sendMessage', {
    chat_id: opts.chatId,
    text: opts.text.slice(0, 4096),
    parse_mode: 'HTML',
    disable_web_page_preview: false,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}

async function sendWhatsAppCloudMessage(opts: {
  to: string;
  text: string;
  imageUrl?: string;
  templateName?: string;
  templateLang?: string;
  templateParams?: string[];
}) {
  const { whatsappToken, whatsappPhoneNumberId } = getMessagingEnv();
  const cleanPhone = sanitizePhoneE164Digits(opts.to);
  if (!cleanPhone) {
    return { ok: false, configured: Boolean(whatsappToken && whatsappPhoneNumberId), error: 'Invalid WhatsApp phone number.' };
  }
  if (!whatsappToken || !whatsappPhoneNumberId) {
    return {
      ok: false,
      configured: false,
      error: 'WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured on server.',
      fallbackWaMeUrl: buildWaMeQuickUrl(cleanPhone, opts.text)
    };
  }

  let payload: Record<string, any>;
  if (opts.templateName && opts.templateName.trim()) {
    const components: any[] = [];
    if (opts.imageUrl && isSafeHttpsUrl(opts.imageUrl)) {
      components.push({
        type: 'header',
        parameters: [{ type: 'image', image: { link: opts.imageUrl.trim() } }]
      });
    }
    if (Array.isArray(opts.templateParams) && opts.templateParams.length > 0) {
      components.push({
        type: 'body',
        parameters: opts.templateParams.slice(0, 8).map(p => ({ type: 'text', text: String(p).slice(0, 512) }))
      });
    }
    payload = {
      messaging_product: 'whatsapp',
      to: cleanPhone,
      type: 'template',
      template: {
        name: opts.templateName.trim(),
        language: { code: (opts.templateLang || 'ka').trim() },
        ...(components.length > 0 ? { components } : {})
      }
    };
  } else if (opts.imageUrl && isSafeHttpsUrl(opts.imageUrl)) {
    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'image',
      image: {
        link: opts.imageUrl.trim(),
        caption: opts.text.slice(0, 1024)
      }
    };
  } else {
    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'text',
      text: {
        preview_url: true,
        body: opts.text.slice(0, 4096)
      }
    };
  }

  try {
    const resp = await fetch(
      `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(whatsappPhoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${whatsappToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      }
    );
    const json: any = await resp.json().catch(() => ({}));
    if (!resp.ok || json?.error) {
      return {
        ok: false,
        configured: true,
        error: json?.error?.message || `WhatsApp Cloud API error (${resp.status})`,
        fallbackWaMeUrl: buildWaMeQuickUrl(cleanPhone, opts.text)
      };
    }
    return {
      ok: true,
      configured: true,
      messageId: json?.messages?.[0]?.id || 'sent',
      fallbackWaMeUrl: buildWaMeQuickUrl(cleanPhone, opts.text)
    };
  } catch (err: any) {
    return {
      ok: false,
      configured: true,
      error: err?.message || 'WhatsApp network error.',
      fallbackWaMeUrl: buildWaMeQuickUrl(cleanPhone, opts.text)
    };
  }
}

async function generateAgronomistBotReply(
  getServerGenAI: () => GoogleGenAI,
  question: string,
  channel: 'telegram' | 'whatsapp'
): Promise<string> {
  try {
    const ai = getServerGenAI();
    const interaction: any = await (ai as any).interactions.create({
      model: 'gemini-helium',
      input: question.slice(0, 2000),
      system_instruction:
        'You are the AgriMap Pro AI Agronomist Assistant replying inside ' +
        (channel === 'telegram' ? 'Telegram' : 'WhatsApp') +
        '. Detect the user language (Georgian or English) and reply concisely in that language. Give practical, field-ready agronomic advice on blueberries, vineyards, hazelnuts, orchards, irrigation, soil pH/EC, pest management, frost protection, and harvest logistics. Keep responses clear, structured, and under 1200 characters so they read cleanly on mobile.',
      generation_config: { thinking_level: 'low' },
      store: false
    });
    const text = interaction?.output_text?.trim();
    if (text) return text;
  } catch (err: any) {
    console.warn('[Messaging AI Agronomist Bot Error]:', err?.message || err);
  }
  return 'აგრონომიული პასუხის გენერაცია დროებით მიუწვდომელია. სცადეთ კიდევ ერთხელ ან გახსენით AgriMap Pro.';
}

function recordInboundEvent(event: InboundMessageEvent) {
  inboundEvents.unshift(event);
  if (inboundEvents.length > MAX_INBOUND_BUFFER) {
    inboundEvents.length = MAX_INBOUND_BUFFER;
  }
}

function escapeTelegramHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function registerMessagingRoutes(
  app: Express,
  getServerGenAI: () => GoogleGenAI
) {
  // 1. Safe Messaging Gateway Status (never exposes tokens)
  app.get('/api/messaging/status', async (req: Request, res: Response) => {
    const env = getMessagingEnv();
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
    const baseUrl = env.publicBaseUrl || `${proto}://${host}`;

    let botUsername = env.telegramBotUsername;
    if (env.telegramToken && !botUsername) {
      const me = await callTelegramApi('getMe', {});
      if (me.ok && me.result?.username) {
        botUsername = String(me.result.username);
      }
    }

    return res.json({
      ok: true,
      telegram: {
        configured: Boolean(env.telegramToken),
        botUsername,
        webhookSecretConfigured: Boolean(env.telegramWebhookSecret)
      },
      whatsapp: {
        configured: Boolean(env.whatsappToken && env.whatsappPhoneNumberId),
        phoneNumberIdSet: Boolean(env.whatsappPhoneNumberId),
        verifyTokenConfigured: Boolean(env.whatsappVerifyToken),
        appSecretConfigured: Boolean(env.whatsappAppSecret),
        quickShareReady: true
      },
      publicBaseUrl: baseUrl,
      webhookUrls: {
        telegram: `${baseUrl}/api/messaging/webhook/telegram`,
        whatsapp: `${baseUrl}/api/messaging/webhook/whatsapp`
      },
      pendingJoinRequestsCount: pendingTelegramJoinRequests.filter(r => r.status === 'pending').length
    });
  });

  // 2. Poll Telegram 1-Click Link Handshake Status (Authenticated)
  app.get('/api/messaging/link-status/:code', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller) {
      return res.status(401).json({ ok: false, error: 'Authentication required.' });
    }
    const code = String(req.params.code || '').trim();
    if (!code || code.length > 80) {
      return res.status(400).json({ ok: false, error: 'Invalid link code.' });
    }
    const resolved = resolvedTelegramLinks.get(code);
    if (!resolved) {
      return res.json({ ok: true, linked: false });
    }
    return res.json({ ok: true, linked: true, ...resolved });
  });

  // 3. Pull Recent Inbound Webhook Events for Live 2-Way Communicator Sync (Authenticated)
  app.get('/api/messaging/inbound', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller) {
      return res.status(401).json({ ok: false, error: 'Authentication required.' });
    }
    const since = String(req.query.since || '').trim();
    const filtered = since
      ? inboundEvents.filter(e => e.receivedAt > since)
      : inboundEvents.slice(0, 40);
    return res.json({
      ok: true,
      events: filtered,
      joinRequests: caller.isRootAdmin ? pendingTelegramJoinRequests.slice(0, 50) : []
    });
  });

  // 4. Outbound Send (Single Message / Alert / Communicator Sync / Test) — Authenticated
  app.post('/api/messaging/send', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller) {
      return res.status(401).json({ ok: false, error: 'Authentication required.' });
    }

    const channel = ['telegram', 'whatsapp', 'both'].includes(req.body?.channel)
      ? (req.body.channel as 'telegram' | 'whatsapp' | 'both')
      : 'telegram';
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      return res.status(400).json({ ok: false, error: 'Message text is required.' });
    }

    const telegramChatId = typeof req.body?.telegramChatId === 'string' ? req.body.telegramChatId.trim() : '';
    const whatsappTo = typeof req.body?.whatsappTo === 'string' ? req.body.whatsappTo.trim() : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : undefined;
    const ctaLabel = typeof req.body?.ctaLabel === 'string' ? req.body.ctaLabel.trim() : undefined;
    const ctaUrl = typeof req.body?.ctaUrl === 'string' ? req.body.ctaUrl.trim() : undefined;
    const whatsappTemplateName =
      typeof req.body?.whatsappTemplateName === 'string' ? req.body.whatsappTemplateName.trim() : undefined;
    const whatsappTemplateLang =
      typeof req.body?.whatsappTemplateLang === 'string' ? req.body.whatsappTemplateLang.trim() : 'ka';
    const whatsappTemplateParams = Array.isArray(req.body?.whatsappTemplateParams)
      ? req.body.whatsappTemplateParams.map((x: any) => String(x))
      : undefined;

    const result: Record<string, any> = { ok: false };

    if (channel === 'telegram' || channel === 'both') {
      if (!telegramChatId) {
        result.telegram = { ok: false, error: 'Telegram chat ID is missing.' };
      } else {
        result.telegram = await sendTelegramMessage({
          chatId: telegramChatId,
          text: escapeTelegramHtml(text),
          imageUrl,
          ctaLabel,
          ctaUrl
        });
      }
    }

    if (channel === 'whatsapp' || channel === 'both') {
      if (!whatsappTo) {
        result.whatsapp = {
          ok: false,
          error: 'WhatsApp phone number is missing.',
          fallbackWaMeUrl: buildWaMeQuickUrl('', text)
        };
      } else {
        result.whatsapp = await sendWhatsAppCloudMessage({
          to: whatsappTo,
          text,
          imageUrl,
          templateName: whatsappTemplateName,
          templateLang: whatsappTemplateLang,
          templateParams: whatsappTemplateParams
        });
      }
    }

    result.ok = Boolean(result.telegram?.ok || result.whatsapp?.ok);
    return res.json(result);
  });

  // 5. Root Admin: Register Telegram Webhook
  app.post('/api/messaging/telegram/set-webhook', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller || !caller.isRootAdmin) {
      return res.status(403).json({ ok: false, error: 'Root Super Admin authorization required.' });
    }
    const env = getMessagingEnv();
    const webhookUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!isSafeHttpsUrl(webhookUrl)) {
      return res.status(400).json({ ok: false, error: 'A valid public HTTPS webhook URL is required.' });
    }
    const apiRes = await callTelegramApi('setWebhook', {
      url: webhookUrl,
      ...(env.telegramWebhookSecret ? { secret_token: env.telegramWebhookSecret } : {}),
      allowed_updates: ['message', 'edited_message', 'chat_join_request']
    });
    return res.status(apiRes.ok ? 200 : 502).json(apiRes);
  });

  // 6. Root Admin: Inspect Telegram Group / Channel Metadata
  app.post('/api/messaging/telegram/chat-info', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller || !caller.isRootAdmin) {
      return res.status(403).json({ ok: false, error: 'Root Super Admin authorization required.' });
    }
    const chatId = String(req.body?.chatId || '').trim();
    if (!chatId) {
      return res.status(400).json({ ok: false, error: 'chatId is required.' });
    }
    const [chatRes, countRes] = await Promise.all([
      callTelegramApi('getChat', { chat_id: chatId }),
      callTelegramApi('getChatMemberCount', { chat_id: chatId })
    ]);
    if (!chatRes.ok) {
      return res.status(502).json(chatRes);
    }
    return res.json({
      ok: true,
      chat: {
        id: String(chatRes.result?.id || chatId),
        title: chatRes.result?.title || chatRes.result?.username || chatId,
        type: chatRes.result?.type || 'group',
        username: chatRes.result?.username || '',
        memberCount: countRes.ok ? Number(countRes.result || 0) : undefined
      }
    });
  });

  // 7. Root Admin: Create Telegram Invite Link (createChatInviteLink)
  app.post('/api/messaging/telegram/create-invite-link', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller || !caller.isRootAdmin) {
      return res.status(403).json({ ok: false, error: 'Root Super Admin authorization required.' });
    }
    const chatId = String(req.body?.chatId || '').trim();
    if (!chatId) {
      return res.status(400).json({ ok: false, error: 'Telegram chatId is required.' });
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 32) : 'AgriMap Invite';
    const createsJoinRequest = Boolean(req.body?.createsJoinRequest);
    const memberLimit = Number(req.body?.memberLimit || 0);
    const expireHours = Number(req.body?.expireHours || 0);

    const payload: Record<string, any> = { chat_id: chatId, name };
    if (expireHours > 0) {
      payload.expire_date = Math.floor(Date.now() / 1000) + Math.min(expireHours, 720) * 3600;
    }
    if (createsJoinRequest) {
      payload.creates_join_request = true;
    } else if (memberLimit >= 1 && memberLimit <= 99999) {
      payload.member_limit = Math.floor(memberLimit);
    }

    const apiRes = await callTelegramApi('createChatInviteLink', payload);
    if (!apiRes.ok) {
      return res.status(502).json(apiRes);
    }
    return res.json({
      ok: true,
      inviteLink: apiRes.result?.invite_link,
      name: apiRes.result?.name,
      expireDate: apiRes.result?.expire_date
    });
  });

  // 8. Root Admin: Approve or Decline Telegram Join Request
  app.post('/api/messaging/telegram/join-request', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller || !caller.isRootAdmin) {
      return res.status(403).json({ ok: false, error: 'Root Super Admin authorization required.' });
    }
    const chatId = String(req.body?.chatId || '').trim();
    const userId = Number(req.body?.userId);
    const action = req.body?.action === 'decline' ? 'decline' : 'approve';
    if (!chatId || !Number.isFinite(userId)) {
      return res.status(400).json({ ok: false, error: 'chatId and numeric userId are required.' });
    }
    const method = action === 'approve' ? 'approveChatJoinRequest' : 'declineChatJoinRequest';
    const apiRes = await callTelegramApi(method, { chat_id: chatId, user_id: userId });
    if (apiRes.ok) {
      const target = pendingTelegramJoinRequests.find(
        r => r.chatId === chatId && r.userId === userId && r.status === 'pending'
      );
      if (target) target.status = action === 'approve' ? 'approved' : 'declined';
    }
    return res.status(apiRes.ok ? 200 : 502).json(apiRes);
  });

  // 9. Root Admin: Meta WhatsApp Cloud Groups API (Create Group — OBA accounts)
  app.post('/api/messaging/whatsapp/create-group', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller || !caller.isRootAdmin) {
      return res.status(403).json({ ok: false, error: 'Root Super Admin authorization required.' });
    }
    const { whatsappToken, whatsappPhoneNumberId } = getMessagingEnv();
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim().slice(0, 128) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 512) : '';
    if (!subject) {
      return res.status(400).json({ ok: false, error: 'Group subject is required.' });
    }
    if (!whatsappToken || !whatsappPhoneNumberId) {
      return res.status(503).json({
        ok: false,
        configured: false,
        error: 'Meta WhatsApp Cloud API credentials are not configured on the server.'
      });
    }

    try {
      const createResp = await fetch(
        `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(whatsappPhoneNumberId)}/groups`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${whatsappToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            subject,
            description,
            join_approval_mode: req.body?.approvalRequired ? 'approval_required' : 'auto_approve'
          })
        }
      );
      const createJson: any = await createResp.json().catch(() => ({}));
      if (!createResp.ok || createJson?.error) {
        return res.status(502).json({
          ok: false,
          configured: true,
          error:
            createJson?.error?.message ||
            'Meta Groups API returned an error. Note: Meta Groups API requires an Official Business Account (OBA).'
        });
      }
      const groupId = String(createJson?.id || '');
      let inviteLink = '';
      if (groupId) {
        const linkResp = await fetch(
          `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(groupId)}/invite_link`,
          {
            headers: { Authorization: `Bearer ${whatsappToken}` }
          }
        );
        const linkJson: any = await linkResp.json().catch(() => ({}));
        inviteLink = String(linkJson?.invite_link || '');
      }
      return res.json({ ok: true, groupId, inviteLink });
    } catch (err: any) {
      return res.status(502).json({ ok: false, configured: true, error: err?.message || 'WhatsApp Groups API error.' });
    }
  });

  // 10. Root Admin: Rate-Limited Broadcast & Ad Campaign Dispatcher
  app.post('/api/messaging/broadcast', async (req: Request, res: Response) => {
    const caller = await verifyFirebaseIdToken(req);
    if (!caller || !caller.isRootAdmin) {
      return res.status(403).json({ ok: false, error: 'Root Super Admin authorization required.' });
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : undefined;
    const ctaLabel = typeof req.body?.ctaLabel === 'string' ? req.body.ctaLabel.trim() : undefined;
    const ctaUrl = typeof req.body?.ctaUrl === 'string' ? req.body.ctaUrl.trim() : undefined;
    const channel = ['telegram', 'whatsapp_api', 'whatsapp_quick', 'both'].includes(req.body?.channel)
      ? req.body.channel
      : 'both';
    const whatsappTemplateName =
      typeof req.body?.whatsappTemplateName === 'string' ? req.body.whatsappTemplateName.trim() : undefined;
    const whatsappTemplateLang =
      typeof req.body?.whatsappTemplateLang === 'string' ? req.body.whatsappTemplateLang.trim() : 'ka';

    if (!body) {
      return res.status(400).json({ ok: false, error: 'Campaign body text is required.' });
    }

    const telegramGroupIds: string[] = Array.isArray(req.body?.targetTelegramGroupIds)
      ? req.body.targetTelegramGroupIds.map((x: any) => String(x).trim()).filter(Boolean)
      : [];
    const recipients: Array<{
      userId?: string;
      name?: string;
      telegramChatId?: string;
      whatsappPhone?: string;
    }> = Array.isArray(req.body?.recipients) ? req.body.recipients.slice(0, 500) : [];

    const plainText = [title ? `${title}` : '', body, ctaUrl && isSafeHttpsUrl(ctaUrl) ? `\n${ctaUrl}` : '']
      .filter(Boolean)
      .join('\n\n');
    const telegramHtml = [
      title ? `<b>${escapeTelegramHtml(title)}</b>` : '',
      escapeTelegramHtml(body)
    ]
      .filter(Boolean)
      .join('\n\n');

    let sentTelegram = 0;
    let failedTelegram = 0;
    let sentWhatsapp = 0;
    let failedWhatsapp = 0;
    const errors: string[] = [];
    const quickWhatsappLinks: Array<{ name: string; phone: string; url: string }> = [];

    // 10a. Send to Telegram groups / channels first
    if (channel === 'telegram' || channel === 'both') {
      const uniqueTgTargets = new Set<string>(telegramGroupIds);
      for (const r of recipients) {
        if (r.telegramChatId && String(r.telegramChatId).trim()) {
          uniqueTgTargets.add(String(r.telegramChatId).trim());
        }
      }
      for (const chatId of uniqueTgTargets) {
        const tgRes = await sendTelegramMessage({
          chatId,
          text: telegramHtml,
          imageUrl,
          ctaLabel,
          ctaUrl
        });
        if (tgRes.ok) {
          sentTelegram++;
        } else {
          failedTelegram++;
          if (errors.length < 12) {
            errors.push(`TG(${chatId}): ${tgRes.error || 'failed'}`);
          }
        }
        await sleep(BROADCAST_DELAY_MS);
      }
    }

    // 10b. Send via WhatsApp Cloud API OR build Quick Share wa.me links
    const uniqueWaPhones = new Map<string, string>();
    for (const r of recipients) {
      const digits = sanitizePhoneE164Digits(r.whatsappPhone);
      if (digits && !uniqueWaPhones.has(digits)) {
        uniqueWaPhones.set(digits, r.name || digits);
      }
    }

    if (channel === 'whatsapp_quick') {
      for (const [phone, name] of uniqueWaPhones.entries()) {
        quickWhatsappLinks.push({
          name,
          phone,
          url: buildWaMeQuickUrl(phone, plainText)
        });
      }
    } else if (channel === 'whatsapp_api' || channel === 'both') {
      for (const [phone, name] of uniqueWaPhones.entries()) {
        quickWhatsappLinks.push({
          name,
          phone,
          url: buildWaMeQuickUrl(phone, plainText)
        });
        const waRes = await sendWhatsAppCloudMessage({
          to: phone,
          text: plainText,
          imageUrl,
          templateName: whatsappTemplateName,
          templateLang: whatsappTemplateLang,
          templateParams: whatsappTemplateName ? [title || 'AgriMap Pro', body] : undefined
        });
        if (waRes.ok) {
          sentWhatsapp++;
        } else {
          failedWhatsapp++;
          if (errors.length < 12) {
            errors.push(`WA(${phone}): ${waRes.error || 'failed'}`);
          }
        }
        await sleep(BROADCAST_DELAY_MS);
      }
    }

    return res.json({
      ok: true,
      sentTelegram,
      failedTelegram,
      sentWhatsapp,
      failedWhatsapp,
      errors,
      quickWhatsappLinks
    });
  });

  // 11. Telegram Inbound Webhook (Verified via X-Telegram-Bot-Api-Secret-Token)
  app.post('/api/messaging/webhook/telegram', async (req: Request, res: Response) => {
    const { telegramWebhookSecret } = getMessagingEnv();
    if (telegramWebhookSecret) {
      const provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      if (!provided || !safeTimingEqual(provided, telegramWebhookSecret)) {
        return res.status(401).json({ ok: false, error: 'Invalid Telegram webhook secret.' });
      }
    }

    const update = req.body || {};
    const updateId = update?.update_id ? `tg_${update.update_id}` : '';
    if (updateId && seenWebhookIds.has(updateId)) {
      return res.json({ ok: true, duplicate: true });
    }
    if (updateId) {
      seenWebhookIds.add(updateId);
      if (seenWebhookIds.size > 2000) seenWebhookIds.clear();
    }

    // Handle Telegram group join requests
    if (update.chat_join_request) {
      const jr = update.chat_join_request;
      const item: PendingTelegramJoinRequest = {
        id: `tjr_${jr.chat?.id}_${jr.from?.id}_${Date.now()}`,
        chatId: String(jr.chat?.id || ''),
        chatTitle: String(jr.chat?.title || jr.chat?.id || 'Telegram Group'),
        userId: Number(jr.from?.id || 0),
        username: jr.from?.username,
        firstName: [jr.from?.first_name, jr.from?.last_name].filter(Boolean).join(' ') || 'User',
        inviteLinkName: jr.invite_link?.name,
        requestedAt: new Date().toISOString(),
        status: 'pending'
      };
      pendingTelegramJoinRequests.unshift(item);
      if (pendingTelegramJoinRequests.length > MAX_JOIN_REQUESTS) {
        pendingTelegramJoinRequests.length = MAX_JOIN_REQUESTS;
      }
      return res.json({ ok: true });
    }

    const msg = update.message || update.edited_message;
    const text = typeof msg?.text === 'string' ? msg.text.trim() : '';
    const chatId = msg?.chat?.id ? String(msg.chat.id) : '';
    if (!chatId || !text) {
      return res.json({ ok: true });
    }

    const senderName =
      [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') ||
      msg.from?.username ||
      `Telegram ${chatId}`;
    const isPrivate = msg?.chat?.type === 'private';

    // Handle /start <linkCode>
    if (text.startsWith('/start')) {
      const linkCode = text.split(/\s+/)[1]?.trim() || '';
      if (linkCode) {
        resolvedTelegramLinks.set(linkCode, {
          code: linkCode,
          telegramChatId: chatId,
          telegramUsername: msg.from?.username || '',
          firstName: senderName,
          linkedAt: new Date().toISOString()
        });
        await sendTelegramMessage({
          chatId,
          text:
            '<b>AgriMap Pro წარმატებით დაუკავშირდა!</b>\n' +
            'თქვენი Telegram ანგარიში მიბმულია. აქედან მიიღებთ კრეფის, ამინდის, დავალებებისა და შეკვეთების შეტყობინებებს.\n\n' +
            'აგრონომიული კითხვის დასასმელად გამოიყენეთ <code>/agro თქვენი კითხვა</code> ან მომწერეთ პირდაპირ.'
        });
      } else {
        await sendTelegramMessage({
          chatId,
          text:
            '<b>მოგესალმებით AgriMap Pro-ს ბოტში!</b>\n' +
            'ანგარიშის მისაბმელად გახსენით AgriMap Pro → კომუნიკატორი → არხები და დააჭირეთ „Telegram-ის მიბმა“.\n' +
            'აგრონომიული რჩევისთვის მომწერეთ: <code>/agro კითხვა</code>'
        });
      }
      return res.json({ ok: true });
    }

    // Handle AI Agronomist Bot trigger (/agro, !ai, or direct DM)
    const agroMatch = text.match(/^(?:\/agro(?:@\w+)?|!ai|ai:)\s+([\s\S]+)/i);
    const shouldAnswerWithAi = Boolean(agroMatch) || (isPrivate && !text.startsWith('/'));
    let aiReply: string | undefined;

    if (shouldAnswerWithAi) {
      const prompt = agroMatch ? agroMatch[1].trim() : text;
      aiReply = await generateAgronomistBotReply(getServerGenAI, prompt, 'telegram');
      await sendTelegramMessage({
        chatId,
        text: escapeTelegramHtml(aiReply)
      });
    }

    recordInboundEvent({
      id: `in_tg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      channel: 'telegram',
      externalChatId: chatId,
      senderName,
      senderHandle: msg.from?.username ? `@${msg.from.username}` : undefined,
      text,
      isAiBotQuery: shouldAnswerWithAi,
      aiReply,
      receivedAt: new Date().toISOString()
    });

    return res.json({ ok: true });
  });

  // 12. Meta WhatsApp Cloud API Webhook Verification (GET)
  app.get('/api/messaging/webhook/whatsapp', (req: Request, res: Response) => {
    const { whatsappVerifyToken } = getMessagingEnv();
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');

    if (mode === 'subscribe' && whatsappVerifyToken && safeTimingEqual(token, whatsappVerifyToken)) {
      return res.status(200).type('text/plain').send(challenge);
    }
    return res.status(403).type('text/plain').send('Forbidden');
  });

  // 13. Meta WhatsApp Cloud API Inbound Webhook (POST — Verified via X-Hub-Signature-256)
  app.post('/api/messaging/webhook/whatsapp', async (req: Request, res: Response) => {
    const { whatsappAppSecret } = getMessagingEnv();
    if (whatsappAppSecret) {
      const sigHeader = String(req.headers['x-hub-signature-256'] || '');
      const rawBody: Buffer = (req as any).rawBody || Buffer.from(JSON.stringify(req.body || {}));
      const expected = 'sha256=' + crypto.createHmac('sha256', whatsappAppSecret).update(rawBody).digest('hex');
      if (!sigHeader || !safeTimingEqual(sigHeader, expected)) {
        return res.status(401).json({ ok: false, error: 'Invalid Meta WhatsApp signature.' });
      }
    }

    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value || {};
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        const messages = Array.isArray(value.messages) ? value.messages : [];
        for (const m of messages) {
          const msgId = m?.id ? `wa_${m.id}` : '';
          if (msgId && seenWebhookIds.has(msgId)) continue;
          if (msgId) seenWebhookIds.add(msgId);

          const from = sanitizePhoneE164Digits(m?.from);
          const text = typeof m?.text?.body === 'string' ? m.text.body.trim() : '';
          if (!from || !text) continue;

          const contact = contacts.find((c: any) => sanitizePhoneE164Digits(c?.wa_id) === from);
          const senderName = contact?.profile?.name || `+${from}`;

          const agroMatch = text.match(/^(?:\/agro|!ai|ai:|აგრო:)\s*([\s\S]+)/i);
          const isQuestion = Boolean(agroMatch) || text.endsWith('?') || text.length >= 12;
          let aiReply: string | undefined;

          if (isQuestion) {
            const prompt = agroMatch ? agroMatch[1].trim() : text;
            aiReply = await generateAgronomistBotReply(getServerGenAI, prompt, 'whatsapp');
            await sendWhatsAppCloudMessage({ to: from, text: aiReply });
          }

          recordInboundEvent({
            id: `in_wa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            channel: 'whatsapp',
            externalChatId: from,
            senderName,
            senderHandle: `+${from}`,
            text,
            isAiBotQuery: isQuestion,
            aiReply,
            receivedAt: new Date().toISOString()
          });
        }
      }
    }

    return res.status(200).json({ ok: true });
  });
}
