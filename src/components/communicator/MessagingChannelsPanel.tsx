import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Send,
  MessageSquare,
  Bot,
  Shield,
  Users,
  Check,
  RefreshCw,
  ExternalLink,
  Copy,
  Bell,
  Phone,
  Lock,
  ArrowDownLeft,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  User,
  Organization,
  Membership,
  UserMessagingPreferences,
  MessagingChannelConfig,
  MessagingDeliveryLog
} from '../../types';
import {
  getMessagingGatewayStatus,
  buildQuickWhatsAppUrl,
  buildTelegramStartLink,
  saveUserMessagingPreferences,
  createTelegramLinkCode,
  checkTelegramLinkStatus,
  loadOrgMessagingChannel,
  saveOrgMessagingChannel,
  isUserCompanyFounderOrAdmin,
  canUserManageCompanyChannel,
  sendChannelMessage,
  fetchInboundWebhookEvents,
  listMessagingLogs,
  type MessagingGatewayStatus,
  type InboundWebhookMessage
} from '../../services/messagingService';

interface MessagingChannelsPanelProps {
  currentUser: User | null;
  activeOrganization?: Organization | null;
  memberships?: Membership[];
  allUsers?: User[];
  onImportInboundToCommunicator?: (msg: InboundWebhookMessage) => void;
  onUserMessagingUpdated?: (prefs: UserMessagingPreferences) => void;
}

const DEFAULT_USER_PREFS: UserMessagingPreferences = {
  telegramChatId: '',
  telegramUsername: '',
  whatsappPhone: '',
  whatsappOptIn: false,
  notifyHarvest: true,
  notifyWeather: true,
  notifyTasks: true,
  notifyBilling: true,
  notifyCommunicator: true,
  allowAiBot: true,
  allowPromoAds: true
};

const createDefaultOrgChannel = (org: Organization): MessagingChannelConfig => ({
  id: org.id,
  organizationId: org.id,
  organizationName: org.name,
  telegramEnabled: false,
  telegramGroupChatId: '',
  telegramGroupTitle: '',
  telegramInviteLink: '',
  whatsappEnabled: true,
  whatsappMode: 'both',
  whatsappBusinessPhone: org.phoneNumber || '',
  whatsappGroupInviteLink: '',
  whatsappDefaultTemplate: '',
  allowedManagerUserIds: [],
  triggers: {
    harvest: true,
    weather: true,
    tasks: true,
    billing: true,
    communicatorSync: true,
    aiBot: true
  },
  updatedAt: new Date().toISOString()
});

export const MessagingChannelsPanel: React.FC<MessagingChannelsPanelProps> = ({
  currentUser,
  activeOrganization,
  memberships = [],
  allUsers = [],
  onImportInboundToCommunicator,
  onUserMessagingUpdated
}) => {
  const [subTab, setSubTab] = useState<'personal' | 'company' | 'inbox'>('personal');
  const [gateway, setGateway] = useState<MessagingGatewayStatus | null>(null);
  const [loading, setLoading] = useState(true);

  // Personal preferences
  const [userPrefs, setUserPrefs] = useState<UserMessagingPreferences>(() => ({
    ...DEFAULT_USER_PREFS,
    ...(currentUser?.messaging || {}),
    whatsappPhone: currentUser?.messaging?.whatsappPhone || currentUser?.phone || ''
  }));
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [tgLinkCode, setTgLinkCode] = useState<string>('');
  const [checkingTgLink, setCheckingTgLink] = useState(false);

  // Company channel config
  const [orgChannel, setOrgChannel] = useState<MessagingChannelConfig | null>(null);
  const [savingOrg, setSavingOrg] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');

  // Quick message & test send
  const [testText, setTestText] = useState(
    'AgriMap Pro — სატესტო შეტყობინება: ამინდის, კრეფისა და კომუნიკატორის არხი აქტიურია.'
  );
  const [sendingTest, setSendingTest] = useState(false);

  // Live inbound replies & logs
  const [inboundMessages, setInboundMessages] = useState<InboundWebhookMessage[]>([]);
  const [logs, setLogs] = useState<MessagingDeliveryLog[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setUserPrefs({
        ...DEFAULT_USER_PREFS,
        ...(currentUser.messaging || {}),
        whatsappPhone: currentUser.messaging?.whatsappPhone || currentUser.phone || ''
      });
    }
  }, [currentUser?.id, currentUser?.messaging]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, orgCfg] = await Promise.all([
        getMessagingGatewayStatus().catch(() => null),
        activeOrganization ? loadOrgMessagingChannel(activeOrganization.id) : Promise.resolve(null)
      ]);
      if (statusRes) setGateway(statusRes);
      if (activeOrganization) {
        setOrgChannel(orgCfg || createDefaultOrgChannel(activeOrganization));
      } else {
        setOrgChannel(null);
      }
    } finally {
      setLoading(false);
    }
  }, [activeOrganization?.id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadInboxAndLogs = useCallback(async () => {
    setLoadingInbox(true);
    try {
      const [inboundRes, logsRes] = await Promise.all([
        fetchInboundWebhookEvents(),
        listMessagingLogs(activeOrganization?.id)
      ]);
      setInboundMessages(inboundRes.events);
      setLogs(logsRes);
    } finally {
      setLoadingInbox(false);
    }
  }, [activeOrganization?.id]);

  useEffect(() => {
    if (subTab === 'inbox') {
      loadInboxAndLogs();
    }
  }, [subTab, loadInboxAndLogs]);

  const isFounderOrAdmin = useMemo(
    () => isUserCompanyFounderOrAdmin(currentUser, activeOrganization, memberships),
    [currentUser, activeOrganization, memberships]
  );

  const canManageCompany = useMemo(
    () => canUserManageCompanyChannel(currentUser, activeOrganization, memberships, orgChannel),
    [currentUser, activeOrganization, memberships, orgChannel]
  );

  const companyMembers = useMemo(() => {
    if (!activeOrganization) return [];
    const orgMems = memberships.filter(m => m.organizationId === activeOrganization.id && m.status !== 'declined');
    const q = memberSearch.trim().toLowerCase();
    return orgMems
      .map(m => {
        const u = allUsers.find(user => user.id === m.userId);
        return {
          userId: m.userId,
          role: m.role,
          name: u?.name || m.userId.slice(0, 10),
          email: u?.email || '',
          hasTelegram: Boolean(u?.messaging?.telegramChatId),
          hasWhatsapp: Boolean(u?.messaging?.whatsappPhone || u?.phone)
        };
      })
      .filter(item => !q || item.name.toLowerCase().includes(q) || item.email.toLowerCase().includes(q));
  }, [activeOrganization, memberships, allUsers, memberSearch]);

  const handleSavePersonal = async () => {
    if (!currentUser) {
      toast.error('გთხოვთ გაიაროთ ავტორიზაცია.');
      return;
    }
    setSavingPersonal(true);
    try {
      await saveUserMessagingPreferences(currentUser.id, userPrefs);
      onUserMessagingUpdated?.(userPrefs);
      toast.success('პირადი WhatsApp და Telegram პარამეტრები შენახულია.');
    } catch (err: any) {
      toast.error(err?.message || 'შენახვა ვერ მოხერხდა.');
    } finally {
      setSavingPersonal(false);
    }
  };

  const handleGenerateTelegramLink = async () => {
    if (!currentUser) return;
    try {
      const code = await createTelegramLinkCode(currentUser.id);
      setTgLinkCode(code);
      toast.success('ერთჯერადი კოდი მზად არის — გახსენით ბოტი და დააჭირეთ Start.');
    } catch (err: any) {
      toast.error(err?.message || 'კოდის შექმნა ვერ მოხერხდა.');
    }
  };

  const handleVerifyTelegramLink = async () => {
    if (!tgLinkCode || !currentUser) return;
    setCheckingTgLink(true);
    try {
      const res = await checkTelegramLinkStatus(tgLinkCode);
      if (res.linked && res.telegramChatId) {
        const updated: UserMessagingPreferences = {
          ...userPrefs,
          telegramChatId: res.telegramChatId,
          telegramUsername: res.telegramUsername || userPrefs.telegramUsername,
          telegramLinkedAt: new Date().toISOString()
        };
        setUserPrefs(updated);
        await saveUserMessagingPreferences(currentUser.id, updated);
        onUserMessagingUpdated?.(updated);
        setTgLinkCode('');
        toast.success(`Telegram დაკავშირდა (${res.telegramUsername ? '@' + res.telegramUsername : res.telegramChatId}).`);
      } else {
        toast.info('ჯერ არ მიგვიღია /start შეტყობინება ბოტიდან. დააჭირეთ Start და სცადეთ კიდევ.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'შემოწმება ვერ მოხერხდა.');
    } finally {
      setCheckingTgLink(false);
    }
  };

  const handleSaveOrgChannel = async () => {
    if (!orgChannel || !canManageCompany) return;
    setSavingOrg(true);
    try {
      await saveOrgMessagingChannel(orgChannel);
      toast.success('კომპანიის WhatsApp და Telegram არხი შენახულია.');
    } catch (err: any) {
      toast.error(err?.message || 'კომპანიის არხის შენახვა ვერ მოხერხდა.');
    } finally {
      setSavingOrg(false);
    }
  };

  const handleToggleDelegatedManager = (userId: string) => {
    if (!orgChannel || !isFounderOrAdmin) return;
    const current = new Set(orgChannel.allowedManagerUserIds || []);
    if (current.has(userId)) current.delete(userId);
    else current.add(userId);
    setOrgChannel({ ...orgChannel, allowedManagerUserIds: Array.from(current) });
  };

  const handleSendTest = async (scope: 'personal' | 'company', channel: 'telegram' | 'whatsapp' | 'both') => {
    const tgTarget = scope === 'personal' ? userPrefs.telegramChatId : orgChannel?.telegramGroupChatId;
    const waTarget = scope === 'personal' ? userPrefs.whatsappPhone : orgChannel?.whatsappBusinessPhone;
    if ((channel === 'telegram' || channel === 'both') && !tgTarget) {
      toast.error('მიუთითეთ Telegram Chat ID.');
      return;
    }
    if ((channel === 'whatsapp' || channel === 'both') && !waTarget) {
      toast.error('მიუთითეთ WhatsApp ტელეფონის ნომერი.');
      return;
    }
    setSendingTest(true);
    try {
      const res = await sendChannelMessage({
        organizationId: scope === 'company' ? activeOrganization?.id : 'personal',
        channel,
        telegramChatId: tgTarget,
        whatsappTo: waTarget,
        text: testText,
        category: 'test'
      });
      if (res.ok) {
        toast.success('სატესტო შეტყობინება გაიგზავნა.');
      } else {
        const msg = [res.telegram?.error, res.whatsapp?.error].filter(Boolean).join(' · ');
        toast.error(msg || 'სერვერის ტოკენი ჯერ არ არის კონფიგურირებული — გამოიყენეთ სწრაფი WhatsApp გაზიარება.');
      }
    } finally {
      setSendingTest(false);
    }
  };

  const telegramDeepLink =
    tgLinkCode && gateway?.telegram.botUsername
      ? buildTelegramStartLink(gateway.telegram.botUsername, tgLinkCode)
      : '';

  const personalWaQuickUrl = buildQuickWhatsAppUrl(userPrefs.whatsappPhone, testText);
  const companyWaQuickUrl = buildQuickWhatsAppUrl(orgChannel?.whatsappBusinessPhone, testText);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden text-slate-900">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-slate-50/70">
        <div>
          <h2 className="text-base font-semibold text-slate-900">WhatsApp და Telegram არხები</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
            <span>
              Telegram ბოტი:{' '}
              <strong className={gateway?.telegram.configured ? 'text-emerald-700' : 'text-amber-700'}>
                {gateway?.telegram.configured
                  ? gateway.telegram.botUsername
                    ? `@${gateway.telegram.botUsername}`
                    : 'აქტიურია'
                  : 'ტოკენის მოლოდინში'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              WhatsApp Cloud API:{' '}
              <strong className={gateway?.whatsapp.configured ? 'text-emerald-700' : 'text-amber-700'}>
                {gateway?.whatsapp.configured ? 'აქტიურია' : 'სწრაფი გაზიარება (wa.me) მზადაა'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('personal')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'personal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              პირადი ბოტი
            </button>
            <button
              type="button"
              onClick={() => setSubTab('company')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'company' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              კომპანიის არხი
            </button>
            <button
              type="button"
              onClick={() => setSubTab('inbox')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'inbox' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              შემოსული & ლოგები
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              loadAll();
              if (subTab === 'inbox') loadInboxAndLogs();
            }}
            className="p-2 text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-lg"
            title="განახლება"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Subtab 1: Personal Bot & Notifications */}
      {subTab === 'personal' && (
        <div className="p-5 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Telegram Personal */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-600" />
                  <h3 className="text-sm font-semibold text-slate-900">Telegram პირადი ბოტი & AI აგრონომი</h3>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {userPrefs.telegramChatId ? 'დაკავშირებულია' : 'არ არის მიბმული'}
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                მიაბით პირადი Telegram კრეფის, ამინდის, დავალებებისა და გადახდების მყისიერი შეტყობინებებისთვის. ჩატში
                პირდაპირ შეგიძლიათ დასვათ აგრონომიული კითხვები (<code>/agro კითხვა</code>).
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleGenerateTelegramLink}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Telegram-ის მიბმა (1 კლიკით)
                </button>
                {telegramDeepLink && (
                  <a
                    href={telegramDeepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-lg whitespace-nowrap"
                  >
                    ბოტის გახსნა <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                {tgLinkCode && (
                  <button
                    type="button"
                    onClick={handleVerifyTelegramLink}
                    disabled={checkingTgLink}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {checkingTgLink ? 'მოწმდება...' : 'კავშირის დადასტურება'}
                  </button>
                )}
              </div>

              {tgLinkCode && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-center justify-between gap-2">
                  <span className="font-mono truncate">/start {tgLinkCode}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(`/start ${tgLinkCode}`);
                      toast.success('ბრძანება დაკოპირდა.');
                    }}
                    className="inline-flex items-center gap-1 text-sky-700 hover:underline shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" /> კოპირება
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Telegram Chat ID</label>
                  <input
                    type="text"
                    value={userPrefs.telegramChatId || ''}
                    onChange={e => setUserPrefs(p => ({ ...p, telegramChatId: e.target.value.trim() }))}
                    placeholder="მაგ: 512349871"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Telegram @მომხმარებელი</label>
                  <input
                    type="text"
                    value={userPrefs.telegramUsername || ''}
                    onChange={e => setUserPrefs(p => ({ ...p, telegramUsername: e.target.value.replace(/^@/, '') }))}
                    placeholder="username"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>
            </div>

            {/* WhatsApp Personal */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-sm font-semibold text-slate-900">WhatsApp (სწრაფი გაზიარება + Cloud API)</h3>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {userPrefs.whatsappOptIn ? 'თანხმობა ჩართულია' : 'არ არის აქტიური'}
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                მიუთითეთ WhatsApp ნომერი საერთაშორისო ფორმატით. სწრაფი გაზიარება (<code>wa.me</code>) მუშაობს
                დაუყოვნებლივ, ხოლო Meta Cloud API ჩართვისას ავტომატური შეტყობინებები და AI ბოტი მოდის პირდაპირ ჩატში.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">WhatsApp ნომერი (E.164)</label>
                  <input
                    type="tel"
                    value={userPrefs.whatsappPhone || ''}
                    onChange={e => setUserPrefs(p => ({ ...p, whatsappPhone: e.target.value }))}
                    placeholder="+995599123456"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(userPrefs.whatsappOptIn)}
                    onChange={e =>
                      setUserPrefs(p => ({
                        ...p,
                        whatsappOptIn: e.target.checked,
                        whatsappOptInAt: e.target.checked ? new Date().toISOString() : p.whatsappOptInAt
                      }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                  />
                  <span>ვეთანხმები AgriMap Pro-ს შეტყობინებებისა და AI პასუხების მიღებას WhatsApp-ზე</span>
                </label>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={personalWaQuickUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    სწრაფი WhatsApp გახსნა (wa.me)
                  </a>
                  <button
                    type="button"
                    disabled={sendingTest}
                    onClick={() => handleSendTest('personal', 'both')}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    {sendingTest ? 'იგზავნება...' : 'სატესტო API გაგზავნა'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Notification Categories */}
          <div className="border-t border-slate-200 pt-5">
            <div className="flex items-center gap-2 mb-3">
              <Bell className="w-4 h-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">შეტყობინებების კატეგორიები</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { key: 'notifyHarvest', label: 'კრეფა და წონის ანგარიშები' },
                { key: 'notifyWeather', label: 'ამინდი და ყინვის გაფრთხილება' },
                { key: 'notifyTasks', label: 'დავალებები და სამუშაო გეგმა' },
                { key: 'notifyBilling', label: 'გადახდები, ტოკენები და ბაზარი' },
                { key: 'notifyCommunicator', label: 'კომუნიკატორის 2-way ჩატი' },
                { key: 'allowAiBot', label: 'AI აგრონომი ბოტი ჩატში' }
              ].map(item => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50"
                >
                  <span className="text-xs font-medium text-slate-800">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={(userPrefs as any)[item.key] !== false}
                    onChange={e => setUserPrefs(p => ({ ...p, [item.key]: e.target.checked }))}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                  />
                </label>
              ))}
            </div>

            <div className="flex justify-end mt-4">
              <button
                type="button"
                disabled={savingPersonal}
                onClick={handleSavePersonal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <Check className="w-4 h-4" />
                {savingPersonal ? 'ინახება...' : 'პირადი პარამეტრების შენახვა'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtab 2: Company Channel & Delegated Manager RBAC */}
      {subTab === 'company' && (
        <div className="p-5 space-y-6">
          {!activeOrganization || !orgChannel ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl">
              <Users className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">კომპანია არ არის არჩეული</p>
              <p className="text-xs text-slate-500">
                კომპანიის Telegram ჯგუფისა და WhatsApp არხის სამართავად აირჩიეთ აქტიური კომპანია ზედა პანელიდან.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{activeOrganization.name} — კომპანიის არხი</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isFounderOrAdmin
                      ? 'თქვენ ხართ კომპანიის ადმინი — შეგიძლიათ აირჩიოთ წევრები, ვისაც მხოლოდ ამ არხის მართვის უფლება ექნება.'
                      : canManageCompany
                      ? 'თქვენ გაქვთ დელეგირებული უფლება მართოთ მხოლოდ ამ კომპანიის WhatsApp და Telegram არხი.'
                      : 'მხოლოდ კომპანიის დამფუძნებელს ან მის მიერ არჩეულ არხის მმართველს შეუძლია პარამეტრების შეცვლა.'}
                  </p>
                </div>
                {!canManageCompany && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                    <Lock className="w-3.5 h-3.5" /> მხოლოდ წაკითხვის რეჟიმი
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Company Telegram Group */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">კომპანიის Telegram ჯგუფი / არხი</span>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManageCompany}
                        checked={orgChannel.telegramEnabled}
                        onChange={e => setOrgChannel({ ...orgChannel, telegramEnabled: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-sky-600"
                      />
                      ჩართულია
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Telegram ჯგუფის Chat ID (ან @channel)
                    </label>
                    <input
                      type="text"
                      disabled={!canManageCompany}
                      value={orgChannel.telegramGroupChatId || ''}
                      onChange={e => setOrgChannel({ ...orgChannel, telegramGroupChatId: e.target.value.trim() })}
                      placeholder="მაგ: -1002145678901"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Telegram ჯგუფის მოწვევის ბმული (არასავალდებულო)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        disabled={!canManageCompany}
                        value={orgChannel.telegramInviteLink || ''}
                        onChange={e => setOrgChannel({ ...orgChannel, telegramInviteLink: e.target.value.trim() })}
                        placeholder="https://t.me/+..."
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                      {orgChannel.telegramInviteLink && (
                        <a
                          href={orgChannel.telegramInviteLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg whitespace-nowrap"
                        >
                          გახსნა <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Company WhatsApp */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">კომპანიის WhatsApp არხი</span>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManageCompany}
                        checked={orgChannel.whatsappEnabled}
                        onChange={e => setOrgChannel({ ...orgChannel, whatsappEnabled: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                      />
                      ჩართულია
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">რეჟიმი</label>
                      <select
                        disabled={!canManageCompany}
                        value={orgChannel.whatsappMode}
                        onChange={e => setOrgChannel({ ...orgChannel, whatsappMode: e.target.value as any })}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                      >
                        <option value="both">ორივე (wa.me + Meta Cloud API)</option>
                        <option value="quick">მხოლოდ სწრაფი გაგზავნა (wa.me)</option>
                        <option value="cloud_api">მხოლოდ Meta Cloud API</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">სამუშაო WhatsApp ნომერი</label>
                      <input
                        type="tel"
                        disabled={!canManageCompany}
                        value={orgChannel.whatsappBusinessPhone || ''}
                        onChange={e => setOrgChannel({ ...orgChannel, whatsappBusinessPhone: e.target.value })}
                        placeholder="+995599..."
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      WhatsApp ჯგუფის მოწვევის ბმული (არასავალდებულო)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        disabled={!canManageCompany}
                        value={orgChannel.whatsappGroupInviteLink || ''}
                        onChange={e => setOrgChannel({ ...orgChannel, whatsappGroupInviteLink: e.target.value.trim() })}
                        placeholder="https://chat.whatsapp.com/..."
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                      {orgChannel.whatsappGroupInviteLink && (
                        <a
                          href={orgChannel.whatsappGroupInviteLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg whitespace-nowrap"
                        >
                          გახსნა <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Automated Triggers */}
              <div className="border-t border-slate-200 pt-5">
                <h4 className="text-xs font-semibold text-slate-700 mb-3">
                  ავტომატური გაგზავნის მოდულები კომპანიის არხზე
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {[
                    { key: 'harvest', label: 'კრეფა' },
                    { key: 'weather', label: 'ამინდი' },
                    { key: 'tasks', label: 'დავალებები' },
                    { key: 'billing', label: 'გადახდები/ბაზარი' },
                    { key: 'communicatorSync', label: '2-Way კომუნიკატორი' },
                    { key: 'aiBot', label: 'AI აგრონომი ბოტი' }
                  ].map(tr => (
                    <label
                      key={tr.key}
                      className="flex items-center justify-between gap-2 px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-800 cursor-pointer"
                    >
                      <span className="truncate">{tr.label}</span>
                      <input
                        type="checkbox"
                        disabled={!canManageCompany}
                        checked={(orgChannel.triggers as any)[tr.key]}
                        onChange={e =>
                          setOrgChannel({
                            ...orgChannel,
                            triggers: { ...orgChannel.triggers, [tr.key]: e.target.checked }
                          })
                        }
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Delegated Channel Managers (Company Founder / Admin selects who can manage ONLY this org's channel) */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-indigo-600" />
                    <h4 className="text-sm font-semibold text-slate-900">
                      არხის მმართველების დელეგირება ({orgChannel.allowedManagerUserIds.length})
                    </h4>
                  </div>
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={e => setMemberSearch(e.target.value)}
                    placeholder="წევრის ძიება..."
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg w-52"
                  />
                </div>
                <p className="text-xs text-slate-500">
                  მონიშნულ წევრებს შეეძლებათ მართონ მხოლოდ <strong>{activeOrganization.name}</strong>-ის WhatsApp და
                  Telegram არხები. უფლებების გაცემა/გაუქმება შეუძლია მხოლოდ კომპანიის ადმინს ან სუპერ-ადმინს.
                </p>

                {companyMembers.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center border border-slate-200 rounded-lg">
                    კომპანიის წევრები არ მოიძებნა.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
                    {companyMembers.map(member => {
                      const isDelegated = orgChannel.allowedManagerUserIds.includes(member.userId);
                      return (
                        <label
                          key={member.userId}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 truncate">{member.name}</div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-2">
                              <span>{member.role}</span>
                              {member.email && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{member.email}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>{member.hasTelegram ? 'TG მიბმულია' : 'TG არა'}</span>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            disabled={!isFounderOrAdmin}
                            checked={isDelegated}
                            onChange={() => handleToggleDelegatedManager(member.userId)}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Test & Save Row */}
              {canManageCompany && (
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={testText}
                      onChange={e => setTestText(e.target.value)}
                      className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      placeholder="სატესტო შეტყობინების ტექსტი..."
                    />
                    <a
                      href={companyWaQuickUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                    >
                      სწრაფი WA
                    </a>
                    <button
                      type="button"
                      disabled={sendingTest}
                      onClick={() => handleSendTest('company', 'both')}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                    >
                      {sendingTest ? 'იგზავნება...' : 'ტესტი (API)'}
                    </button>
                    <button
                      type="button"
                      disabled={savingOrg}
                      onClick={handleSaveOrgChannel}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                    >
                      <Check className="w-4 h-4" />
                      {savingOrg ? 'ინახება...' : 'არხის შენახვა'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Subtab 3: 2-Way Inbound Replies & Delivery Audit Log */}
      {subTab === 'inbox' && (
        <div className="p-5 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowDownLeft className="w-4 h-4 text-sky-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  შემოსული შეტყობინებები & AI აგრონომი ბოტის პასუხები
                </h3>
              </div>
              <button
                type="button"
                onClick={loadInboxAndLogs}
                className="text-xs font-medium text-sky-700 hover:underline"
              >
                {loadingInbox ? 'იტვირთება...' : 'განახლება'}
              </button>
            </div>

            {inboundMessages.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                შემოსული WhatsApp ან Telegram შეტყობინებები ჯერ არ არის. Webhook-ის გააქტიურებისთანავე პასუხები აქ
                გამოჩნდება.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {inboundMessages.map(msg => (
                  <div key={msg.id} className="p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-slate-700">
                        <span className="font-semibold text-slate-900">{msg.senderName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase font-mono text-[11px] text-slate-500">{msg.channel}</span>
                        {msg.senderHandle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500">{msg.senderHandle}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {new Date(msg.receivedAt).toLocaleString()}
                        </span>
                        {onImportInboundToCommunicator && (
                          <button
                            type="button"
                            onClick={() => onImportInboundToCommunicator(msg)}
                            className="text-xs font-medium text-sky-700 hover:underline whitespace-nowrap"
                          >
                            კომუნიკატორში დამატება
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap">{msg.text}</p>
                    {msg.aiReply && (
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-start gap-2">
                        <Bot className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span className="whitespace-pre-wrap">{msg.aiReply}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outbound Logs */}
          <div className="space-y-3 border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">გაგზავნილი შეტყობინებების ისტორია</h3>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center border border-slate-200 rounded-lg">
                გაგზავნის ისტორია ჯერ ცარიელია.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">დრო</th>
                      <th className="py-2.5 px-3 font-medium">არხი</th>
                      <th className="py-2.5 px-3 font-medium">კატეგორია</th>
                      <th className="py-2.5 px-3 font-medium">ტექსტი</th>
                      <th className="py-2.5 px-3 font-medium text-right">სტატუსი</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.slice(0, 25).map(log => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-slate-500 tabular-nums whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 font-mono uppercase text-[11px] text-slate-700">{log.channel}</td>
                        <td className="py-2.5 px-3 text-slate-600">{log.category}</td>
                        <td className="py-2.5 px-3 text-slate-800 max-w-xs truncate" title={log.previewText}>
                          {log.previewText}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {log.status === 'sent' ? (
                            <span className="text-emerald-700 font-medium">გაგზავნილია</span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-rose-600 font-medium"
                              title={log.errorMessage}
                            >
                              <AlertCircle className="w-3.5 h-3.5" /> შეცდომა
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
