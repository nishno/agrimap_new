import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Send,
  Users,
  Megaphone,
  Link2,
  Plus,
  Trash2,
  RefreshCw,
  Check,
  X,
  ExternalLink,
  Copy,
  Search,
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  Globe,
  MessageSquare
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  User,
  Organization,
  MessagingChannelConfig,
  MessagingGroup,
  MessagingCampaign,
  MessagingDeliveryLog
} from '../../types';
import {
  getMessagingGatewayStatus,
  listMessagingChannels,
  listMessagingGroups,
  saveMessagingGroup,
  deleteMessagingGroup,
  listMessagingCampaigns,
  saveMessagingCampaign,
  deleteMessagingCampaign,
  listMessagingLogs,
  registerTelegramWebhook,
  inspectTelegramChat,
  createTelegramInviteLink,
  reviewTelegramJoinRequest,
  createWhatsAppCloudGroup,
  dispatchRootBroadcast,
  fetchInboundWebhookEvents,
  buildQuickWhatsAppUrl,
  type MessagingGatewayStatus,
  type PendingTelegramJoinRequestItem
} from '../../services/messagingService';

interface AdminMessagingCenterProps {
  users: User[];
  organizations: Organization[];
  adminUid: string;
  isKa: boolean;
}

type SubSection = 'gateway' | 'groups' | 'campaigns';

export const AdminMessagingCenter: React.FC<AdminMessagingCenterProps> = ({
  users,
  organizations,
  adminUid,
  isKa
}) => {
  const [section, setSection] = useState<SubSection>('groups');
  const [loading, setLoading] = useState(true);

  const [gateway, setGateway] = useState<MessagingGatewayStatus | null>(null);
  const [channels, setChannels] = useState<MessagingChannelConfig[]>([]);
  const [groups, setGroups] = useState<MessagingGroup[]>([]);
  const [campaigns, setCampaigns] = useState<MessagingCampaign[]>([]);
  const [logs, setLogs] = useState<MessagingDeliveryLog[]>([]);
  const [joinRequests, setJoinRequests] = useState<PendingTelegramJoinRequestItem[]>([]);

  // Webhook setup state
  const [webhookUrlInput, setWebhookUrlInput] = useState('');
  const [registeringWebhook, setRegisteringWebhook] = useState(false);

  // Group Editor state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupType, setGroupType] = useState<MessagingGroup['groupType']>('hybrid');
  const [groupTgChatId, setGroupTgChatId] = useState('');
  const [groupTgInviteLink, setGroupTgInviteLink] = useState('');
  const [groupWaGroupId, setGroupWaGroupId] = useState('');
  const [groupWaInviteLink, setGroupWaInviteLink] = useState('');
  const [groupMemberIds, setGroupMemberIds] = useState<string[]>([]);
  const [memberFilterQuery, setMemberFilterQuery] = useState('');
  const [memberFilterRole, setMemberFilterRole] = useState('ALL');
  const [savingGroup, setSavingGroup] = useState(false);
  const [busyInviteAction, setBusyInviteAction] = useState(false);

  // Ad Campaign Composer state
  const [campTitle, setCampTitle] = useState('');
  const [campBody, setCampBody] = useState('');
  const [campImageUrl, setCampImageUrl] = useState('');
  const [campCtaLabel, setCampCtaLabel] = useState('დეტალურად AgriMap-ზე');
  const [campCtaUrl, setCampCtaUrl] = useState('https://agrimap.pro');
  const [campChannel, setCampChannel] = useState<MessagingCampaign['channel']>('both');
  const [campWaTemplate, setCampWaTemplate] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [extraTgChats, setExtraTgChats] = useState('');
  const [previewMode, setPreviewMode] = useState<'telegram' | 'whatsapp'>('telegram');
  const [dispatchingCampaign, setDispatchingCampaign] = useState(false);
  const [lastQuickWaLinks, setLastQuickWaLinks] = useState<Array<{ name: string; phone: string; url: string }>>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [gw, chs, grps, camps, lgs, inbound] = await Promise.all([
        getMessagingGatewayStatus().catch(() => null),
        listMessagingChannels().catch(() => []),
        listMessagingGroups().catch(() => []),
        listMessagingCampaigns().catch(() => []),
        listMessagingLogs().catch(() => []),
        fetchInboundWebhookEvents().catch(() => ({ events: [], joinRequests: [] }))
      ]);
      if (gw) {
        setGateway(gw);
        setWebhookUrlInput(prev => prev || gw.webhookUrls.telegram);
      }
      setChannels(chs);
      setGroups(grps);
      setCampaigns(camps);
      setLogs(lgs);
      setJoinRequests(inbound.joinRequests);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Filtered users for group member picker
  const filteredUsersForPicker = useMemo(() => {
    const q = memberFilterQuery.trim().toLowerCase();
    return users.filter(u => {
      if (memberFilterRole !== 'ALL') {
        const roles = Array.isArray(u.roles) ? u.roles.map(r => String(r).toLowerCase()) : [];
        if (!roles.includes(memberFilterRole.toLowerCase())) return false;
      }
      if (!q) return true;
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.phone || '').toLowerCase().includes(q) ||
        String(u.region || '').toLowerCase().includes(q)
      );
    });
  }, [users, memberFilterQuery, memberFilterRole]);

  // Target audience computation for Ad Campaign Composer
  const campaignTargets = useMemo(() => {
    const selectedGroups = groups.filter(g => selectedGroupIds.includes(g.id));
    const userIdSet = new Set<string>();
    const tgGroupSet = new Set<string>();

    selectedGroups.forEach(g => {
      (g.memberUserIds || []).forEach(uid => userIdSet.add(uid));
      if (g.telegramChatId) tgGroupSet.add(g.telegramChatId);
    });
    extraTgChats
      .split(/[,\n]/)
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(id => tgGroupSet.add(id));

    const matchedUsers = users.filter(u => userIdSet.has(u.id));
    const recipients = matchedUsers.map(u => ({
      userId: u.id,
      name: u.name || u.email,
      telegramChatId: u.messaging?.telegramChatId || '',
      whatsappPhone: u.messaging?.whatsappPhone || u.phone || ''
    }));

    return {
      recipients,
      telegramGroupIds: Array.from(tgGroupSet),
      totalUsers: recipients.length,
      tgUsersCount: recipients.filter(r => Boolean(r.telegramChatId)).length,
      waUsersCount: recipients.filter(r => Boolean(r.whatsappPhone)).length
    };
  }, [groups, selectedGroupIds, extraTgChats, users]);

  const resetGroupForm = () => {
    setEditingGroupId(null);
    setGroupName('');
    setGroupDesc('');
    setGroupType('hybrid');
    setGroupTgChatId('');
    setGroupTgInviteLink('');
    setGroupWaGroupId('');
    setGroupWaInviteLink('');
    setGroupMemberIds([]);
  };

  const loadGroupIntoForm = (g: MessagingGroup) => {
    setEditingGroupId(g.id);
    setGroupName(g.name);
    setGroupDesc(g.description || '');
    setGroupType(g.groupType);
    setGroupTgChatId(g.telegramChatId || '');
    setGroupTgInviteLink(g.telegramInviteLink || '');
    setGroupWaGroupId(g.whatsappGroupId || '');
    setGroupWaInviteLink(g.whatsappInviteLink || '');
    setGroupMemberIds(Array.isArray(g.memberUserIds) ? g.memberUserIds : []);
  };

  const handleSaveGroup = async () => {
    if (!groupName.trim()) {
      toast.error(isKa ? 'შეიყვანეთ ჯგუფის სახელი.' : 'Enter a group name.');
      return;
    }
    setSavingGroup(true);
    try {
      const now = new Date().toISOString();
      const existing = groups.find(g => g.id === editingGroupId);
      const docData: MessagingGroup = {
        id: editingGroupId || `mgrp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: groupName.trim(),
        description: groupDesc.trim(),
        groupType,
        memberUserIds: Array.from(new Set(groupMemberIds)),
        telegramChatId: groupTgChatId.trim() || undefined,
        telegramInviteLink: groupTgInviteLink.trim() || undefined,
        whatsappGroupId: groupWaGroupId.trim() || undefined,
        whatsappInviteLink: groupWaInviteLink.trim() || undefined,
        createdBy: existing?.createdBy || adminUid,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };
      await saveMessagingGroup(docData);
      toast.success(isKa ? 'ჯგუფი შენახულია.' : 'Group saved.');
      resetGroupForm();
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'ჯგუფის შენახვა ვერ მოხერხდა.');
    } finally {
      setSavingGroup(false);
    }
  };

  const handleInspectTelegramGroup = async () => {
    if (!groupTgChatId.trim()) {
      toast.error('შეიყვანეთ Telegram ჯგუფის Chat ID ან @channel.');
      return;
    }
    setBusyInviteAction(true);
    try {
      const res = await inspectTelegramChat(groupTgChatId.trim());
      if (res.ok && res.chat) {
        if (!groupName.trim()) setGroupName(res.chat.title);
        toast.success(`ნაპოვნია: ${res.chat.title} (${res.chat.memberCount ?? '?'} წევრი)`);
      } else {
        toast.error(res.error || 'Telegram ჯგუფი ვერ მოიძებნა (დაამატეთ ბოტი ჯგუფში ადმინად).');
      }
    } finally {
      setBusyInviteAction(false);
    }
  };

  const handleGenerateTelegramGroupInvite = async () => {
    if (!groupTgChatId.trim()) {
      toast.error('ჯერ მიუთითეთ Telegram Chat ID.');
      return;
    }
    setBusyInviteAction(true);
    try {
      const res = await createTelegramInviteLink({
        chatId: groupTgChatId.trim(),
        name: (groupName || 'AgriMap Group').slice(0, 32),
        expireHours: 168,
        createsJoinRequest: true
      });
      if (res.ok && res.inviteLink) {
        setGroupTgInviteLink(res.inviteLink);
        toast.success('Telegram მოწვევის ბმული შეიქმნა.');
      } else {
        toast.error(res.error || 'ბმულის შექმნა ვერ მოხერხდა.');
      }
    } finally {
      setBusyInviteAction(false);
    }
  };

  const handleCreateWhatsAppGroup = async () => {
    if (!groupName.trim()) {
      toast.error('ჯერ შეიყვანეთ ჯგუფის სახელი.');
      return;
    }
    setBusyInviteAction(true);
    try {
      const res = await createWhatsAppCloudGroup({
        subject: groupName.trim(),
        description: groupDesc.trim()
      });
      if (res.ok && res.groupId) {
        setGroupWaGroupId(res.groupId);
        if (res.inviteLink) setGroupWaInviteLink(res.inviteLink);
        toast.success('WhatsApp ჯგუფი შეიქმნა Meta Cloud API-ით.');
      } else {
        toast.error(
          res.error ||
            'Meta Groups API საჭიროებს Official Business Account-ს — შეგიძლიათ ჩასვათ WhatsApp ჯგუფის ბმული ხელით.'
        );
      }
    } finally {
      setBusyInviteAction(false);
    }
  };

  const handleDispatchGroupInvites = async (g: MessagingGroup) => {
    const inviteLinks = [
      g.telegramInviteLink ? `Telegram ჯგუფი: ${g.telegramInviteLink}` : '',
      g.whatsappInviteLink ? `WhatsApp ჯგუფი: ${g.whatsappInviteLink}` : ''
    ].filter(Boolean);

    if (inviteLinks.length === 0) {
      toast.error('ჯგუფს ჯერ არ აქვს Telegram ან WhatsApp მოწვევის ბმული.');
      return;
    }

    const members = users
      .filter(u => (g.memberUserIds || []).includes(u.id))
      .map(u => ({
        userId: u.id,
        name: u.name || u.email,
        telegramChatId: u.messaging?.telegramChatId || '',
        whatsappPhone: u.messaging?.whatsappPhone || u.phone || ''
      }));

    if (members.length === 0) {
      toast.error('ჯგუფში დამატებული მომხმარებლები არ არიან.');
      return;
    }

    setBusyInviteAction(true);
    try {
      const res = await dispatchRootBroadcast({
        title: `მოწვევა ჯგუფში: ${g.name}`,
        body: `შემოგვიერთდით AgriMap Pro-ს ჯგუფში „${g.name}“:\n${inviteLinks.join('\n')}`,
        channel: 'both',
        recipients: members
      });
      setLastQuickWaLinks(res.quickWhatsappLinks || []);
      toast.success(
        `მოწვევები გაიგზავნა: TG ${res.sentTelegram}, WA API ${res.sentWhatsapp} (WA სწრაფი ბმულები: ${res.quickWhatsappLinks.length})`
      );
      if (res.quickWhatsappLinks.length > 0) {
        setSection('campaigns');
      }
    } finally {
      setBusyInviteAction(false);
    }
  };

  const handleRegisterWebhook = async () => {
    if (!webhookUrlInput.trim()) return;
    setRegisteringWebhook(true);
    try {
      const res = await registerTelegramWebhook(webhookUrlInput.trim());
      if (res.ok) {
        toast.success('Telegram Webhook წარმატებით დარეგისტრირდა.');
      } else {
        toast.error(res.error || 'Webhook რეგისტრაცია ვერ მოხერხდა.');
      }
    } finally {
      setRegisteringWebhook(false);
    }
  };

  const handleLaunchCampaign = async (asDraft = false) => {
    if (!campTitle.trim() || !campBody.trim()) {
      toast.error('შეავსეთ რეკლამის სათაური და ტექსტი.');
      return;
    }
    const totalTargets = campaignTargets.totalUsers + campaignTargets.telegramGroupIds.length;
    if (!asDraft && totalTargets === 0) {
      toast.error('აირჩიეთ მინიმუმ ერთი ჯგუფი ან Telegram არხი.');
      return;
    }

    const campaignId = `mcamp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    if (asDraft) {
      await saveMessagingCampaign({
        id: campaignId,
        title: campTitle.trim(),
        body: campBody.trim(),
        imageUrl: campImageUrl.trim() || undefined,
        ctaLabel: campCtaLabel.trim() || undefined,
        ctaUrl: campCtaUrl.trim() || undefined,
        channel: campChannel,
        whatsappTemplateName: campWaTemplate.trim() || undefined,
        targetGroupIds: selectedGroupIds,
        targetTelegramChatIds: campaignTargets.telegramGroupIds,
        status: 'draft',
        stats: {
          totalTargets,
          sentTelegram: 0,
          failedTelegram: 0,
          sentWhatsapp: 0,
          failedWhatsapp: 0
        },
        createdBy: adminUid,
        createdAt: now
      });
      toast.success('კამპანია შენახულია მონახაზად.');
      await loadData();
      return;
    }

    setDispatchingCampaign(true);
    try {
      const res = await dispatchRootBroadcast({
        title: campTitle.trim(),
        body: campBody.trim(),
        imageUrl: campImageUrl.trim() || undefined,
        ctaLabel: campCtaLabel.trim() || undefined,
        ctaUrl: campCtaUrl.trim() || undefined,
        channel: campChannel,
        whatsappTemplateName: campWaTemplate.trim() || undefined,
        targetTelegramGroupIds: campaignTargets.telegramGroupIds,
        recipients: campaignTargets.recipients
      });

      const anySuccess = res.sentTelegram > 0 || res.sentWhatsapp > 0 || res.quickWhatsappLinks.length > 0;
      const anyFail = res.failedTelegram > 0 || res.failedWhatsapp > 0;
      const status: MessagingCampaign['status'] =
        anySuccess && !anyFail ? 'completed' : anySuccess ? 'partial' : 'failed';

      await saveMessagingCampaign({
        id: campaignId,
        title: campTitle.trim(),
        body: campBody.trim(),
        imageUrl: campImageUrl.trim() || undefined,
        ctaLabel: campCtaLabel.trim() || undefined,
        ctaUrl: campCtaUrl.trim() || undefined,
        channel: campChannel,
        whatsappTemplateName: campWaTemplate.trim() || undefined,
        targetGroupIds: selectedGroupIds,
        targetTelegramChatIds: campaignTargets.telegramGroupIds,
        status,
        stats: {
          totalTargets,
          sentTelegram: res.sentTelegram,
          failedTelegram: res.failedTelegram,
          sentWhatsapp: res.sentWhatsapp,
          failedWhatsapp: res.failedWhatsapp
        },
        lastErrors: res.errors,
        createdBy: adminUid,
        createdAt: now,
        sentAt: new Date().toISOString()
      });

      setLastQuickWaLinks(res.quickWhatsappLinks || []);
      toast.success(
        `კამპანია დასრულდა: Telegram ${res.sentTelegram} · WhatsApp API ${res.sentWhatsapp} · WA სწრაფი რიგი ${res.quickWhatsappLinks.length}`
      );
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'კამპანიის გაგზავნა ვერ მოხერხდა.');
    } finally {
      setDispatchingCampaign(false);
    }
  };

  return (
    <div className="space-y-6 text-slate-100">
      {/* Top Section Header & Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-white">
            {isKa ? 'WhatsApp & Telegram მართვის და რეკლამების ცენტრი' : 'WhatsApp & Telegram Hub & Ad Engine'}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1 tabular-nums">
            <span>
              Telegram:{' '}
              <strong className={gateway?.telegram.configured ? 'text-emerald-400' : 'text-amber-400'}>
                {gateway?.telegram.configured ? 'აქტიურია' : 'ტოკენი არ არის'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              WhatsApp Cloud API:{' '}
              <strong className={gateway?.whatsapp.configured ? 'text-emerald-400' : 'text-amber-400'}>
                {gateway?.whatsapp.configured ? 'აქტიურია' : 'სწრაფი wa.me რეჟიმი'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>ჯგუფები: {groups.length}</span>
            <span aria-hidden="true">·</span>
            <span>კამპანიები: {campaigns.length}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setSection('groups')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'groups' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              ჯგუფები & წევრები ({groups.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('campaigns')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'campaigns' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              რეკლამები & კამპანიები ({campaigns.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('gateway')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'gateway' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              არხები & Webhook
            </button>
          </div>

          <button
            type="button"
            onClick={loadData}
            className="p-2 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded-lg text-slate-300"
            title="განახლება"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* SECTION 1: Groups & Member Management */}
      {section === 'groups' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Create / Edit Group & Add People */}
          <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-400" />
                {editingGroupId ? 'ჯგუფის რედაქტირება' : 'ახალი ჯგუფის შექმნა და ადამიანების დამატება'}
              </h3>
              {editingGroupId && (
                <button
                  type="button"
                  onClick={resetGroupForm}
                  className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> გაუქმება
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">ჯგუფის დასახელება</label>
                <input
                  type="text"
                  value={groupName}
                  onChange={e => setGroupName(e.target.value)}
                  placeholder="მაგ: კახეთის მოცვის ფერმერები"
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">ჯგუფის ტიპი</label>
                <select
                  value={groupType}
                  onChange={e => setGroupType(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="hybrid">ჰიბრიდული (AgriMap + TG + WA)</option>
                  <option value="audience">AgriMap აუდიტორიის ჯგუფი</option>
                  <option value="telegram_group">Telegram ჯგუფი / არხი</option>
                  <option value="whatsapp_group">WhatsApp ჯგუფი</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">აღწერა</label>
              <input
                type="text"
                value={groupDesc}
                onChange={e => setGroupDesc(e.target.value)}
                placeholder="სარეკლამო შეთავაზებები, აგრო სიახლეები და ფასები"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </div>

            {/* Telegram & WhatsApp External Group Connectors */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-sky-400">Telegram ჯგუფი / არხი</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={groupTgChatId}
                    onChange={e => setGroupTgChatId(e.target.value)}
                    placeholder="-100... ან @channel"
                    className="flex-1 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                  <button
                    type="button"
                    disabled={busyInviteAction}
                    onClick={handleInspectTelegramGroup}
                    className="px-2.5 py-2 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg whitespace-nowrap"
                  >
                    შემოწმება
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={groupTgInviteLink}
                    onChange={e => setGroupTgInviteLink(e.target.value)}
                    placeholder="https://t.me/+..."
                    className="flex-1 px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                  <button
                    type="button"
                    disabled={busyInviteAction}
                    onClick={handleGenerateTelegramGroupInvite}
                    className="px-2.5 py-2 text-xs bg-sky-600/20 border border-sky-500/40 hover:bg-sky-600/30 text-sky-300 rounded-lg whitespace-nowrap"
                  >
                    ბმულის შექმნა
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-emerald-400">WhatsApp ჯგუფი</span>
                  <button
                    type="button"
                    disabled={busyInviteAction}
                    onClick={handleCreateWhatsAppGroup}
                    className="text-[11px] text-emerald-400 hover:underline"
                  >
                    + Meta API ჯგუფის შექმნა (OBA)
                  </button>
                </div>
                <input
                  type="text"
                  value={groupWaGroupId}
                  onChange={e => setGroupWaGroupId(e.target.value)}
                  placeholder="WhatsApp Group ID (არასავალდებულო)"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
                <input
                  type="url"
                  value={groupWaInviteLink}
                  onChange={e => setGroupWaInviteLink(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </div>
            </div>

            {/* Member Selector (Add / Remove people) */}
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white tabular-nums">
                  ჯგუფის წევრები ({groupMemberIds.length} არჩეული)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={memberFilterQuery}
                      onChange={e => setMemberFilterQuery(e.target.value)}
                      placeholder="ძიება სახელით/ნომრით..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white w-44"
                    />
                  </div>
                  <select
                    value={memberFilterRole}
                    onChange={e => setMemberFilterRole(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                  >
                    <option value="ALL">ყველა როლი</option>
                    <option value="Founder">Founder</option>
                    <option value="Agronomist">Agronomist</option>
                    <option value="Field Manager">Field Manager</option>
                    <option value="Buyer">Buyer</option>
                    <option value="Daily Worker">Daily Worker</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(groupMemberIds);
                      filteredUsersForPicker.forEach(u => next.add(u.id));
                      setGroupMemberIds(Array.from(next));
                    }}
                    className="px-2.5 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg whitespace-nowrap"
                  >
                    გაფილტრულების დამატება ({filteredUsersForPicker.length})
                  </button>
                  {groupMemberIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setGroupMemberIds([])}
                      className="text-xs text-rose-400 hover:underline"
                    >
                      გასუფთავება
                    </button>
                  )}
                </div>
              </div>

              <div className="border border-slate-800 rounded-lg divide-y divide-slate-800/80 max-h-64 overflow-y-auto bg-slate-950/60">
                {filteredUsersForPicker.map(u => {
                  const checked = groupMemberIds.includes(u.id);
                  const hasTg = Boolean(u.messaging?.telegramChatId);
                  const waPhone = u.messaging?.whatsappPhone || u.phone || '';
                  return (
                    <label
                      key={u.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-900/70 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">{u.name || u.email}</div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5 tabular-nums">
                          <span>{u.email}</span>
                          {waPhone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-400 font-mono">{waPhone}</span>
                            </>
                          )}
                          {hasTg && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-sky-400">TG მიბმულია</span>
                            </>
                          )}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setGroupMemberIds(prev =>
                            prev.includes(u.id) ? prev.filter(id => id !== u.id) : [...prev, u.id]
                          )
                        }
                        className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-500 shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingGroup}
                onClick={handleSaveGroup}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors"
              >
                <Check className="w-4 h-4" />
                {savingGroup ? 'ინახება...' : editingGroupId ? 'ცვლილებების შენახვა' : 'ჯგუფის შექმნა'}
              </button>
            </div>
          </div>

          {/* Right: Existing Groups List */}
          <div className="xl:col-span-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">შექმნილი ჯგუფები ({groups.length})</h3>
            {groups.length === 0 ? (
              <div className="bg-slate-900 border border-dashed border-slate-800 rounded-xl p-8 text-center space-y-2">
                <Users className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-xs text-slate-400">
                  ჯგუფები ჯერ არ არის შექმნილი. შექმენით პირველი ჯგუფი მარცხენა პანელიდან.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {groups.map(g => (
                  <div
                    key={g.id}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-white">{g.name}</h4>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                          <span>{g.groupType}</span>
                          <span aria-hidden="true">·</span>
                          <span>{(g.memberUserIds || []).length} წევრი</span>
                          {g.telegramChatId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-sky-400">TG: {g.telegramChatId}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => loadGroupIntoForm(g)}
                          className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md"
                        >
                          რედაქტირება
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteMessagingGroup(g.id);
                            toast.success('ჯგუფი წაიშალა.');
                            await loadData();
                          }}
                          className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded-md"
                          title="წაშლა"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {g.description && <p className="text-xs text-slate-400">{g.description}</p>}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGroupIds(prev => (prev.includes(g.id) ? prev : [...prev, g.id]));
                          setSection('campaigns');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 rounded-lg"
                      >
                        <Megaphone className="w-3.5 h-3.5" /> რეკლამის გაგზავნა
                      </button>
                      {(g.telegramInviteLink || g.whatsappInviteLink) && (
                        <button
                          type="button"
                          disabled={busyInviteAction}
                          onClick={() => handleDispatchGroupInvites(g)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-300 bg-sky-500/10 border border-sky-500/30 hover:bg-sky-500/20 rounded-lg"
                        >
                          <Link2 className="w-3.5 h-3.5" /> მოწვევის დაგზავნა წევრებთან
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: Ad & Promotional Campaigns */}
      {section === 'campaigns' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Composer */}
            <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-white">სარეკლამო და საინფორმაციო კამპანიის შექმნა</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">რეკლამის სათაური</label>
                  <input
                    type="text"
                    value={campTitle}
                    onChange={e => setCampTitle(e.target.value)}
                    placeholder="მაგ: გაზაფხულის სასუქებზე -20% ფასდაკლება"
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">გაგზავნის არხი</label>
                  <select
                    value={campChannel}
                    onChange={e => setCampChannel(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                  >
                    <option value="both">ორივე (Telegram + WhatsApp Cloud API)</option>
                    <option value="telegram">მხოლოდ Telegram (ჯგუფები + ბოტი)</option>
                    <option value="whatsapp_api">მხოლოდ WhatsApp Cloud API</option>
                    <option value="whatsapp_quick">WhatsApp სწრაფი გაგზავნის რიგი (wa.me)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">სარეკლამო ტექსტი</label>
                <textarea
                  rows={4}
                  value={campBody}
                  onChange={e => setCampBody(e.target.value)}
                  placeholder="დაწერეთ შეთავაზების ტექსტი, პირობები და საკონტაქტო ინფორმაცია..."
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">სურათის ბმული (HTTPS)</label>
                  <input
                    type="url"
                    value={campImageUrl}
                    onChange={e => setCampImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">ღილაკის ტექსტი (CTA)</label>
                  <input
                    type="text"
                    value={campCtaLabel}
                    onChange={e => setCampCtaLabel(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">ბმული (HTTPS)</label>
                  <input
                    type="url"
                    value={campCtaUrl}
                    onChange={e => setCampCtaUrl(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </div>
              </div>

              {(campChannel === 'whatsapp_api' || campChannel === 'both') && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Meta WhatsApp დამტკიცებული შაბლონის სახელი (არასავალდებულო — 24სთ ფანჯრის გარეთ გასაგზავნად)
                  </label>
                  <input
                    type="text"
                    value={campWaTemplate}
                    onChange={e => setCampWaTemplate(e.target.value)}
                    placeholder="მაგ: agrimap_promo_ka"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </div>
              )}

              {/* Target Group Selection */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <label className="block text-xs font-medium text-slate-300">
                  სამიზნე ჯგუფები ({selectedGroupIds.length} არჩეული)
                </label>
                {groups.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    ჯერ შექმენით ჯგუფი „ჯგუფები & წევრები“ ტაბში ან მიუთითეთ Telegram Chat ID ქვემოთ.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                    {groups.map(g => {
                      const active = selectedGroupIds.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                            active
                              ? 'bg-emerald-500/10 border-emerald-500/40 text-white'
                              : 'bg-slate-950 border-slate-800 text-slate-300'
                          }`}
                        >
                          <span className="truncate">{g.name}</span>
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {(g.memberUserIds || []).length} წევრი
                          </span>
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() =>
                              setSelectedGroupIds(prev =>
                                prev.includes(g.id) ? prev.filter(id => id !== g.id) : [...prev, g.id]
                              )
                            }
                            className="sr-only"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2">
                  <label className="block text-xs text-slate-400 mb-1">
                    დამატებითი Telegram ჯგუფის/არხის ID-ები (მძიმით გამოყოფილი)
                  </label>
                  <input
                    type="text"
                    value={extraTgChats}
                    onChange={e => setExtraTgChats(e.target.value)}
                    placeholder="-1002145678901, @agrimap_georgia"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                <div className="text-xs text-slate-400 tabular-nums">
                  დაფარვა: <strong className="text-white">{campaignTargets.totalUsers}</strong> მომხმარებელი · TG ბოტი:{' '}
                  <strong className="text-sky-400">{campaignTargets.tgUsersCount}</strong> · WA ნომერი:{' '}
                  <strong className="text-emerald-400">{campaignTargets.waUsersCount}</strong> · TG ჯგუფი:{' '}
                  <strong className="text-sky-400">{campaignTargets.telegramGroupIds.length}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={dispatchingCampaign}
                    onClick={() => handleLaunchCampaign(true)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg whitespace-nowrap"
                  >
                    მონახაზად შენახვა
                  </button>
                  <button
                    type="button"
                    disabled={dispatchingCampaign}
                    onClick={() => handleLaunchCampaign(false)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {dispatchingCampaign ? 'იგზავნება...' : 'კამპანიის გაშვება'}
                  </button>
                </div>
              </div>
            </div>

            {/* Live Mobile Preview & Quick WhatsApp Queue */}
            <div className="xl:col-span-5 space-y-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">ცოცხალი პრევიუ</span>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-950 border border-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('telegram')}
                      className={`px-2.5 py-1 text-[11px] rounded ${
                        previewMode === 'telegram' ? 'bg-sky-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      Telegram
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('whatsapp')}
                      className={`px-2.5 py-1 text-[11px] rounded ${
                        previewMode === 'whatsapp' ? 'bg-emerald-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      WhatsApp
                    </button>
                  </div>
                </div>

                <div
                  className={`rounded-xl p-4 space-y-2.5 border ${
                    previewMode === 'telegram'
                      ? 'bg-slate-950 border-sky-900/50'
                      : 'bg-emerald-950/30 border-emerald-900/50'
                  }`}
                >
                  {campImageUrl && (
                    <img
                      src={campImageUrl}
                      alt={campTitle || 'Campaign preview'}
                      referrerPolicy="no-referrer"
                      className="w-full h-36 object-cover rounded-lg border border-slate-800"
                    />
                  )}
                  <div className="text-sm font-semibold text-white">
                    {campTitle || 'რეკლამის სათაური გამოჩნდება აქ'}
                  </div>
                  <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {campBody || 'შეტყობინების ძირითადი ტექსტი გამოჩნდება ამ ბლოკში...'}
                  </p>
                  {campCtaUrl && (
                    <div className="pt-1">
                      <span
                        className={`inline-block w-full text-center py-2 text-xs font-medium rounded-lg ${
                          previewMode === 'telegram'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {campCtaLabel || campCtaUrl}
                      </span>
                    </div>
                  )}
                </div>

                <a
                  href={buildQuickWhatsAppUrl('', [campTitle, campBody, campCtaUrl].filter(Boolean).join('\n\n'))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full py-2 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 rounded-lg"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  სწრაფი გაზიარება ჩემს WhatsApp-ში (wa.me)
                </a>
              </div>

              {/* Quick WhatsApp Dispatch Queue */}
              {lastQuickWaLinks.length > 0 && (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-emerald-400">
                      WhatsApp სწრაფი გაგზავნის რიგი ({lastQuickWaLinks.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setLastQuickWaLinks([])}
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      დახურვა
                    </button>
                  </div>
                  <div className="divide-y divide-slate-800 max-h-48 overflow-y-auto">
                    {lastQuickWaLinks.map((item, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="text-slate-200 truncate">{item.name}</div>
                          <div className="text-[11px] font-mono text-slate-400">+{item.phone}</div>
                        </div>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md whitespace-nowrap"
                        >
                          გაგზავნა <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Campaign History Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">კამპანიების ისტორია</h3>
              <span className="text-xs text-slate-400 tabular-nums">{campaigns.length} ჩანაწერი</span>
            </div>
            {campaigns.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">კამპანიები ჯერ არ გაშვებულა.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">კამპანია</th>
                      <th className="py-2.5 px-4 font-medium">არხი</th>
                      <th className="py-2.5 px-4 font-medium text-right">TG გაგზავნილი</th>
                      <th className="py-2.5 px-4 font-medium text-right">WA გაგზავნილი</th>
                      <th className="py-2.5 px-4 font-medium">სტატუსი</th>
                      <th className="py-2.5 px-4 font-medium text-right">მოქმედება</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {campaigns.map(c => (
                      <tr key={c.id} className="hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-medium text-white">{c.title}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-md">{c.body}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-300">{c.channel}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-sky-400">
                          {c.stats?.sentTelegram || 0} / {(c.stats?.sentTelegram || 0) + (c.stats?.failedTelegram || 0)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-emerald-400">
                          {c.stats?.sentWhatsapp || 0} / {(c.stats?.sentWhatsapp || 0) + (c.stats?.failedWhatsapp || 0)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-medium ${
                              c.status === 'completed'
                                ? 'text-emerald-400'
                                : c.status === 'partial' || c.status === 'draft'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteMessagingCampaign(c.id);
                              toast.success('კამპანია წაიშალა.');
                              await loadData();
                            }}
                            className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded-md"
                            title="წაშლა"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* SECTION 3: Gateway Webhooks, Pending Join Requests & All Company Channels */}
      {section === 'gateway' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Telegram Webhook Setup */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-400" /> Telegram Bot Webhook
                </h3>
                <span className={`text-xs font-medium ${gateway?.telegram.configured ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {gateway?.telegram.configured ? 'TELEGRAM_BOT_TOKEN აქტიურია' : 'TELEGRAM_BOT_TOKEN არ არის დაყენებული'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                დაამატეთ <code>TELEGRAM_BOT_TOKEN</code> და <code>TELEGRAM_WEBHOOK_SECRET</code> Cloud Run-ის /
                სერვერის გარემოს ცვლადებში, შემდეგ დააჭირეთ Webhook-ის რეგისტრაციას ორმხრივი ჩატისა და AI ბოტისთვის.
              </p>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={webhookUrlInput}
                  onChange={e => setWebhookUrlInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
                <button
                  type="button"
                  disabled={registeringWebhook}
                  onClick={handleRegisterWebhook}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-lg whitespace-nowrap"
                >
                  {registeringWebhook ? 'რეგისტრაცია...' : 'Webhook-ის გაშვება'}
                </button>
              </div>
            </div>

            {/* Meta WhatsApp Webhook Setup */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-400" /> Meta WhatsApp Cloud API Webhook
                </h3>
                <span className={`text-xs font-medium ${gateway?.whatsapp.configured ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {gateway?.whatsapp.configured ? 'Cloud API აქტიურია' : 'ტოკენების მოლოდინში'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Meta Developers → WhatsApp → Configuration-ში მიუთითეთ ქვემოთ მოცემული Callback URL და სერვერზე
                დააყენეთ <code>WHATSAPP_ACCESS_TOKEN</code>, <code>WHATSAPP_PHONE_NUMBER_ID</code>,{' '}
                <code>WHATSAPP_VERIFY_TOKEN</code> და <code>WHATSAPP_APP_SECRET</code>.
              </p>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-emerald-300">
                <span className="truncate">{gateway?.webhookUrls.whatsapp || '/api/messaging/webhook/whatsapp'}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(gateway?.webhookUrls.whatsapp || '');
                    toast.success('WhatsApp Webhook URL დაკოპირდა.');
                  }}
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" /> კოპირება
                </button>
              </div>
            </div>
          </div>

          {/* Pending Telegram Group Join Requests */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Telegram ჯგუფში შესვლის მოთხოვნები</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                {joinRequests.filter(r => r.status === 'pending').length} მოლოდინში
              </span>
            </div>
            {joinRequests.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                მოლოდინის რეჟიმში მყოფი Telegram მოთხოვნები არ არის.
              </p>
            ) : (
              <div className="divide-y divide-slate-800">
                {joinRequests.map(jr => (
                  <div key={jr.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-medium text-white">
                        {jr.firstName} {jr.username ? `(@${jr.username})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        ჯგუფი: {jr.chatTitle} · ID: {jr.userId}
                      </div>
                    </div>
                    {jr.status === 'pending' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await reviewTelegramJoinRequest({
                              chatId: jr.chatId,
                              userId: jr.userId,
                              action: 'approve'
                            });
                            if (r.ok) toast.success('მომხმარებელი დაემატა ჯგუფში.');
                            else toast.error(r.error || 'შეცდომა.');
                            await loadData();
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> დადასტურება
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await reviewTelegramJoinRequest({
                              chatId: jr.chatId,
                              userId: jr.userId,
                              action: 'decline'
                            });
                            if (r.ok) toast.info('მოთხოვნა უარყოფილია.');
                            else toast.error(r.error || 'შეცდომა.');
                            await loadData();
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg"
                        >
                          უარყოფა
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">{jr.status}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* All Company Channels Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">კომპანიების კონფიგურირებული არხები ({channels.length})</h3>
              <span className="text-xs text-slate-400">სრული ზედამხედველობა</span>
            </div>
            {channels.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                კომპანიებს ჯერ არ დაუკავშირებიათ Telegram/WhatsApp არხი.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">კომპანია</th>
                      <th className="py-2.5 px-4 font-medium">Telegram ჯგუფი</th>
                      <th className="py-2.5 px-4 font-medium">WhatsApp</th>
                      <th className="py-2.5 px-4 font-medium text-right">დელეგირებული მენეჯერები</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {channels.map(ch => {
                      const org = organizations.find(o => o.id === ch.organizationId);
                      return (
                        <tr key={ch.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 font-medium text-white">
                            {org?.name || ch.organizationName || ch.organizationId}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px] text-sky-400">
                            {ch.telegramEnabled ? ch.telegramGroupChatId || 'ჩართულია' : 'გათიშულია'}
                          </td>
                          <td className="py-2.5 px-4 text-emerald-400">
                            {ch.whatsappEnabled ? `${ch.whatsappMode} · ${ch.whatsappBusinessPhone || '-'}` : 'გათიშულია'}
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums text-slate-300">
                            {(ch.allowedManagerUserIds || []).length}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Global Delivery Logs */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-white">ბოლო გაგზავნების ლოგები ({logs.length})</h3>
            </div>
            {logs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">ლოგები ჯერ ცარიელია.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">დრო</th>
                      <th className="py-2.5 px-4 font-medium">არხი</th>
                      <th className="py-2.5 px-4 font-medium">კატეგორია</th>
                      <th className="py-2.5 px-4 font-medium">სამიზნე</th>
                      <th className="py-2.5 px-4 font-medium text-right">სტატუსი</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {logs.slice(0, 30).map(l => (
                      <tr key={l.id} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 text-slate-400 tabular-nums whitespace-nowrap">
                          {new Date(l.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 font-mono uppercase text-[11px]">{l.channel}</td>
                        <td className="py-2.5 px-4 text-slate-300">{l.category}</td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400">{l.targetSummary}</td>
                        <td className="py-2.5 px-4 text-right">
                          {l.status === 'sent' ? (
                            <span className="text-emerald-400">გაგზავნილია</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-400" title={l.errorMessage}>
                              <AlertTriangle className="w-3.5 h-3.5" /> შეცდომა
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
