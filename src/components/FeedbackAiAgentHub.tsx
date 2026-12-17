import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Bot,
  RefreshCw,
  Search,
  Send,
  Copy,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Link2,
  PlugZap,
  Terminal,
  Bug,
  Lightbulb,
  Wrench,
  Clock,
  Loader2,
  SlidersHorizontal
} from 'lucide-react';
import { toast } from 'sonner';
import type { AppMode, User } from '../types';
import type {
  AgrimapAgentsBridgeConfig,
  FeedbackTicket,
  FeedbackTicketPriority,
  FeedbackTicketStatus,
  FeedbackTicketType
} from '../types/aiGovernance';
import {
  dispatchTicketToAgentsBridge,
  getAgentsBridgeConfig,
  loadFeedbackTickets,
  saveAgentsBridgeConfig,
  testAgentsBridgeConnection,
  updateFeedbackTicketStatus
} from '../services/aiGovernanceService';
import { normalizeAiModuleTarget } from '../utils/aiModuleLinks';
import { useLanguage } from '../contexts/LanguageContext';

const AGRIMAP_TEN_AGENTS = [
  { id: 'feedback_triage_agent', labelKa: '1. Feedback Triage აგენტი (ძირითადი)', labelEn: '1. Feedback Triage Agent (Primary)' },
  { id: 'orchestrator_agent', labelKa: '2. Orchestrator / Coordinator აგენტი', labelEn: '2. Orchestrator / Coordinator Agent' },
  { id: 'bug_resolver_agent', labelKa: '3. Bug Resolver & Diagnostics აგენტი', labelEn: '3. Bug Resolver & Diagnostics Agent' },
  { id: 'frontend_ui_agent', labelKa: '4. Frontend & UX აგენტი', labelEn: '4. Frontend & UX Agent' },
  { id: 'backend_api_agent', labelKa: '5. Backend & API აგენტი', labelEn: '5. Backend & API Agent' },
  { id: 'firebase_data_agent', labelKa: '6. Firestore & Data Security აგენტი', labelEn: '6. Firestore & Data Security Agent' },
  { id: 'agronomy_domain_agent', labelKa: '7. Agronomy & GIS აგენტი', labelEn: '7. Agronomy & GIS Agent' },
  { id: 'hardware_iot_agent', labelKa: '8. Hardware, Scales & IoT აგენტი', labelEn: '8. Hardware, Scales & IoT Agent' },
  { id: 'qa_regression_agent', labelKa: '9. QA & Regression აგენტი', labelEn: '9. QA & Regression Agent' },
  { id: 'devops_release_agent', labelKa: '10. DevOps & Release აგენტი', labelEn: '10. DevOps & Release Agent' }
] as const;

interface FeedbackAiAgentHubProps {
  currentUser: User | null;
  onNavigateMode?: (mode: AppMode) => void;
  onOpenFeedbackModal?: () => void;
}

export const FeedbackAiAgentHub: React.FC<FeedbackAiAgentHubProps> = ({
  currentUser,
  onNavigateMode,
  onOpenFeedbackModal
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';

  const [tickets, setTickets] = useState<FeedbackTicket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackTicketStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | FeedbackTicketType>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | FeedbackTicketPriority>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);

  // AgrimapAi Agents (10-Agent External Platform) Bridge State
  const [showBridgeDrawer, setShowBridgeDrawer] = useState(false);
  const [bridgeConfig, setBridgeConfig] = useState<AgrimapAgentsBridgeConfig | null>(null);
  const [webhookUrlInput, setWebhookUrlInput] = useState('');
  const [targetAgentInput, setTargetAgentInput] = useState('feedback_triage_agent');
  const [autoForwardInput, setAutoForwardInput] = useState(true);
  const [isSavingBridge, setIsSavingBridge] = useState(false);
  const [isTestingBridge, setIsTestingBridge] = useState(false);
  const [bridgeTestResult, setBridgeTestResult] = useState<{
    ok: boolean;
    statusCode: number;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [loadedTickets, cfg] = await Promise.all([
        loadFeedbackTickets(),
        getAgentsBridgeConfig().catch(() => null)
      ]);
      setTickets(loadedTickets);
      if (loadedTickets.length > 0) {
        setSelectedId((prev) => (prev && loadedTickets.some((t) => t.id === prev) ? prev : loadedTickets[0].id));
      }
      if (cfg) {
        setBridgeConfig(cfg);
        setWebhookUrlInput(cfg.webhookUrl || '');
        setTargetAgentInput(cfg.targetAgent || 'feedback_triage_agent');
        setAutoForwardInput(Boolean(cfg.autoForward));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const onUpdated = () => {
      loadFeedbackTickets().then(setTickets).catch(() => {});
    };
    window.addEventListener('agrimap_feedback_tickets_updated', onUpdated);
    return () => window.removeEventListener('agrimap_feedback_tickets_updated', onUpdated);
  }, [fetchAll]);

  const counts = useMemo(() => {
    let open = 0;
    let inReview = 0;
    let resolved = 0;
    let critical = 0;
    let dispatched = 0;
    for (const t of tickets) {
      if (t.status === 'open') open += 1;
      else if (t.status === 'in_review') inReview += 1;
      else if (t.status === 'resolved') resolved += 1;
      if (t.priority === 'Critical' && t.status !== 'resolved') critical += 1;
      if (t.agentsBridge?.status === 'dispatched') dispatched += 1;
    }
    return { total: tickets.length, open, inReview, resolved, critical, dispatched };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = [
          t.id,
          t.title,
          t.userName,
          t.userEmail,
          t.module,
          t.organizationId,
          t.aiSummary,
          t.technicalResolutionPath,
          t.userTranscript
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, statusFilter, typeFilter, priorityFilter, searchQuery]);

  const selectedTicket = useMemo(() => {
    if (!selectedId) return filteredTickets[0] || null;
    return filteredTickets.find((t) => t.id === selectedId) || filteredTickets[0] || null;
  }, [filteredTickets, selectedId]);

  const handleStatusChange = async (ticket: FeedbackTicket, nextStatus: FeedbackTicketStatus) => {
    setUpdatingStatusId(ticket.id);
    try {
      await updateFeedbackTicketStatus(ticket.id, nextStatus, currentUser?.email || currentUser?.name || 'Admin');
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                status: nextStatus,
                updatedAt: new Date().toISOString(),
                resolvedBy: currentUser?.email || currentUser?.name
              }
            : t
        )
      );
      toast.success(
        isKa
          ? `ბარათის სტატუსი განახლდა: ${nextStatus}`
          : `Ticket status updated to ${nextStatus}`
      );
    } catch (err: any) {
      toast.error(err?.message || (isKa ? 'სტატუსის განახლება ვერ მოხერხდა' : 'Status update failed'));
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleDispatchToAgents = async (ticket: FeedbackTicket) => {
    setDispatchingId(ticket.id);
    try {
      const result = await dispatchTicketToAgentsBridge(ticket, targetAgentInput);
      setTickets((prev) =>
        prev.map((t) => (t.id === ticket.id ? { ...t, agentsBridge: result.bridgeState } : t))
      );
      if (result.ok) {
        toast.success(
          isKa
            ? `გაიგზავნა AgrimapAi Agents პლატფორმაზე (${targetAgentInput})`
            : `Dispatched to AgrimapAi Agents (${targetAgentInput})`
        );
      } else {
        toast.warning(result.message);
        if (result.bridgeState?.status === 'queued' || !bridgeConfig?.webhookUrl) {
          setShowBridgeDrawer(true);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || (isKa ? 'გაგზავნა ვერ მოხერხდა' : 'Failed to dispatch'));
    } finally {
      setDispatchingId(null);
    }
  };

  const handleCopyAgentPayload = (ticket: FeedbackTicket) => {
    const payload = {
      source: 'agrimap.pro',
      targetPlatform: 'AgrimapAi Agents',
      targetAgent: targetAgentInput || 'feedback_triage_agent',
      ticket: {
        id: ticket.id,
        type: ticket.type,
        priority: ticket.priority,
        status: ticket.status,
        title: ticket.title,
        module: ticket.module,
        organizationId: ticket.organizationId,
        deviceType: ticket.deviceType,
        reporter: {
          userId: ticket.userId,
          userName: ticket.userName,
          userEmail: ticket.userEmail || ''
        },
        aiSummary: ticket.aiSummary,
        technicalResolutionPath: ticket.technicalResolutionPath,
        lastErrorLog: ticket.lastErrorLog || '',
        userTranscript: ticket.userTranscript,
        createdAt: ticket.createdAt
      }
    };
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    toast.success(
      isKa
        ? 'AgrimapAi Agents JSON დაკოპირდა'
        : 'AgrimapAi Agents JSON payload copied'
    );
  };

  const handleSaveBridge = async () => {
    setIsSavingBridge(true);
    setBridgeTestResult(null);
    try {
      const saved = await saveAgentsBridgeConfig({
        webhookUrl: webhookUrlInput.trim(),
        targetAgent: targetAgentInput,
        autoForward: autoForwardInput,
        userEmail: currentUser?.email
      });
      setBridgeConfig(saved);
      toast.success(
        isKa
          ? 'AgrimapAi Agents კავშირის პარამეტრები შეინახა'
          : 'AgrimapAi Agents bridge settings saved'
      );
    } catch (err: any) {
      toast.error(err?.message || (isKa ? 'შენახვა ვერ მოხერხდა' : 'Failed to save bridge settings'));
    } finally {
      setIsSavingBridge(false);
    }
  };

  const handleTestBridge = async () => {
    setIsTestingBridge(true);
    setBridgeTestResult(null);
    try {
      const res = await testAgentsBridgeConnection(webhookUrlInput.trim() || undefined);
      setBridgeTestResult(res);
      if (res.ok) {
        toast.success(isKa ? 'AgrimapAi Agents კავშირი დადასტურდა' : 'AgrimapAi Agents connection verified');
      } else {
        toast.warning(res.message);
      }
    } catch (err: any) {
      setBridgeTestResult({ ok: false, statusCode: 0, message: err?.message || 'Connection test failed' });
    } finally {
      setIsTestingBridge(false);
    }
  };

  const handleOpenReportedModule = (moduleName: string) => {
    const normalized = normalizeAiModuleTarget(moduleName);
    if (!normalized) {
      toast.info(isKa ? `მოდული: ${moduleName}` : `Module: ${moduleName}`);
      return;
    }
    if (onNavigateMode) {
      onNavigateMode(normalized.mode);
    } else {
      window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: normalized.mode }));
    }
  };

  const pullEndpointFullUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${bridgeConfig?.pullEndpointPath || '/api/ai/agents-bridge/tickets'}`
      : '/api/ai/agents-bridge/tickets';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden text-slate-900">
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{isKa ? 'Feedback AI აგენტი · შეტყობინებების ცენტრი' : 'Feedback AI Agent · Triage Hub'}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isKa
              ? 'წვდომა: სისტემური ადმინი · სუპერ ადმინი · Root · საპორტი · პირდაპირი ხიდი AgrimapAi Agents პლატფორმასთან'
              : 'Access: System Admin · Super Admin · Root · Support · Direct bridge to AgrimapAi Agents 10-agent platform'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenFeedbackModal && (
            <button
              type="button"
              onClick={onOpenFeedbackModal}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isKa ? 'ახალი ბარათი' : 'New Ticket'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowBridgeDrawer((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              bridgeConfig?.webhookUrl
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5" />
            <span>
              {isKa ? 'AgrimapAi Agents ხიდი' : 'AgrimapAi Agents Bridge'}
              {bridgeConfig?.webhookUrl
                ? isKa
                  ? ' · დაკავშირებულია'
                  : ' · Linked'
                : isKa
                  ? ' · კონფიგურაცია'
                  : ' · Configure'}
            </span>
          </button>
          <button
            type="button"
            onClick={fetchAll}
            disabled={isLoading}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isKa ? 'განახლება' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Metrics Strip (Hairline divided, tabular-nums) */}
      <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono tabular-nums">
        <div className="flex items-center gap-2">
          <span className="text-slate-500 font-sans">{isKa ? 'სულ:' : 'Total:'}</span>
          <span className="font-bold text-slate-900">{counts.total}</span>
        </div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="flex items-center gap-2">
          <span className="text-slate-500 font-sans">{isKa ? 'ღია:' : 'Open:'}</span>
          <span className="font-bold text-rose-600">{counts.open}</span>
        </div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="flex items-center gap-2">
          <span className="text-slate-500 font-sans">{isKa ? 'განხილვაშია:' : 'In Review:'}</span>
          <span className="font-bold text-amber-600">{counts.inReview}</span>
        </div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="flex items-center gap-2">
          <span className="text-slate-500 font-sans">{isKa ? 'მოგვარებული:' : 'Resolved:'}</span>
          <span className="font-bold text-emerald-700">{counts.resolved}</span>
        </div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="flex items-center gap-2">
          <span className="text-slate-500 font-sans">{isKa ? 'კრიტიკული:' : 'Critical:'}</span>
          <span className="font-bold text-rose-700">{counts.critical}</span>
        </div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="flex items-center gap-2">
          <span className="text-slate-500 font-sans">{isKa ? 'AgrimapAi Agents:' : 'Dispatched:'}</span>
          <span className="font-bold text-slate-900">{counts.dispatched}</span>
        </div>
      </div>

      {/* Collapsible AgrimapAi Agents (10-Agent External Platform) Bridge Configuration */}
      {showBridgeDrawer && (
        <div className="px-6 py-5 bg-slate-50/70 border-b border-slate-200 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Link2 className="w-4 h-4 text-emerald-600" />
                <span>
                  {isKa
                    ? 'AgrimapAi Agents (10-აგენტიანი დეველოპმენტ პლატფორმა) · API & Webhook ხიდი'
                    : 'AgrimapAi Agents (10-Agent Dev Platform) · API & Webhook Bridge'}
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isKa
                  ? 'მიუთითეთ თქვენი 10-აგენტიანი პლატფორმის Webhook მისამართი ავტომატური გადაგზავნისთვის, ან გამოიყენეთ Pull API აგენტების მხრიდან წასაკითხად.'
                  : 'Configure your 10-agent platform Webhook URL for automatic push, or poll the Pull API endpoint from AgrimapAi Agents.'}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {bridgeConfig?.hasApiKeyConfigured
                ? isKa
                  ? 'Bearer Secret: დაყენებულია (.env)'
                  : 'Bearer Secret: Configured (.env)'
                : isKa
                  ? 'Bearer Secret: არასავალდებულო (AGRIMAP_AGENTS_API_KEY)'
                  : 'Bearer Secret: Optional (AGRIMAP_AGENTS_API_KEY)'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-6 space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                {isKa ? 'AgrimapAi Agents Webhook URL (POST)' : 'AgrimapAi Agents Webhook URL (POST)'}
              </label>
              <input
                type="url"
                value={webhookUrlInput}
                onChange={(e) => setWebhookUrlInput(e.target.value)}
                placeholder="https://your-agrimapai-agents-domain/api/webhooks/feedback"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="lg:col-span-4 space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                {isKa ? 'სამიზნე აგენტი (10-აგენტიანი პლატფორმა)' : 'Target Agent (10-Agent Platform)'}
              </label>
              <select
                value={targetAgentInput}
                onChange={(e) => setTargetAgentInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                {AGRIMAP_TEN_AGENTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {isKa ? a.labelKa : a.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2 flex items-end">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer pb-2.5 select-none">
                <input
                  type="checkbox"
                  checked={autoForwardInput}
                  onChange={(e) => setAutoForwardInput(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>{isKa ? 'ავტო-გაგზავნა' : 'Auto-forward'}</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-slate-600 font-mono min-w-0">
              <Terminal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate">GET {pullEndpointFullUrl}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(pullEndpointFullUrl);
                  toast.success(isKa ? 'Pull API მისამართი დაკოპირდა' : 'Pull API URL copied');
                }}
                className="text-slate-700 hover:text-slate-900 font-sans font-semibold underline cursor-pointer shrink-0"
              >
                {isKa ? 'კოპირება' : 'Copy'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTestBridge}
                disabled={isTestingBridge || !webhookUrlInput.trim()}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isTestingBridge && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isKa ? 'კავშირის შემოწმება' : 'Test Connection'}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveBridge}
                disabled={isSavingBridge}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isSavingBridge && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isKa ? 'შენახვა' : 'Save Bridge'}</span>
              </button>
            </div>
          </div>

          {bridgeTestResult && (
            <div
              className={`px-4 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                bridgeTestResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {bridgeTestResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span>
                {bridgeTestResult.message}
                {bridgeTestResult.statusCode ? ` (HTTP ${bridgeTestResult.statusCode})` : ''}
                {bridgeTestResult.latencyMs ? ` · ${bridgeTestResult.latencyMs}ms` : ''}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center gap-3 bg-white">
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
          {(['all', 'open', 'in_review', 'resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all'
                ? isKa
                  ? 'ყველა'
                  : 'All'
                : st === 'open'
                  ? isKa
                    ? 'ღია'
                    : 'Open'
                  : st === 'in_review'
                    ? isKa
                      ? 'განხილვაშია'
                      : 'In Review'
                    : isKa
                      ? 'მოგვარებული'
                      : 'Resolved'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
          >
            <option value="all">{isKa ? 'ყველა ტიპი' : 'All Types'}</option>
            <option value="Bug">Bug</option>
            <option value="Feature Request">Feature Request</option>
            <option value="UX Improvement">UX Improvement</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
          >
            <option value="all">{isKa ? 'ყველა პრიორიტეტი' : 'All Priorities'}</option>
            <option value="Critical">Critical</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>

        <div className="relative flex-1 min-w-[200px] sm:max-w-xs ml-auto">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isKa ? 'ძებნა ბარათებში, მომხმარებლებში, მოდულში...' : 'Search tickets, users, modules...'}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Master-Detail Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* Left List (5 cols) */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-200 max-h-[680px] overflow-y-auto bg-white">
          {isLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              <span>{isKa ? 'იტვირთება შეტყობინებები...' : 'Loading feedback tickets...'}</span>
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                {isKa ? 'შეტყობინებები ჯერ არ არის' : 'No feedback tickets found'}
              </p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                {isKa
                  ? 'როდესაც მომხმარებლები Feedback AI აგენტით გააგზავნიან ხარვეზს ან იდეას, ყველა ბარათი აქ შეგროვდება.'
                  : 'All issues, feature requests, and UX reports created via Feedback AI Agent will appear here.'}
              </p>
            </div>
          ) : (
            filteredTickets.map((ticket) => {
              const isSelected = selectedTicket?.id === ticket.id;
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => setSelectedId(ticket.id)}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer block ${
                    isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 line-clamp-1">{ticket.title}</span>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        ticket.priority === 'Critical'
                          ? 'text-rose-600'
                          : ticket.priority === 'Medium'
                            ? 'text-amber-600'
                            : 'text-emerald-700'
                      }`}
                    >
                      {ticket.priority}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2 mt-1 leading-relaxed">{ticket.aiSummary}</p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1 font-sans font-medium text-slate-700">
                      {ticket.type === 'Bug' ? (
                        <Bug className="w-3 h-3 text-rose-600" />
                      ) : ticket.type === 'Feature Request' ? (
                        <Lightbulb className="w-3 h-3 text-amber-600" />
                      ) : (
                        <Wrench className="w-3 h-3 text-slate-600" />
                      )}
                      {ticket.type}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ticket.module}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">{ticket.userName}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        ticket.status === 'resolved'
                          ? 'text-emerald-700 font-semibold'
                          : ticket.status === 'in_review'
                            ? 'text-amber-700 font-semibold'
                            : 'text-rose-600 font-semibold'
                      }
                    >
                      {ticket.status}
                    </span>
                    {ticket.agentsBridge?.status === 'dispatched' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 font-sans font-medium">
                          {isKa ? 'Agents ✓' : 'Agents ✓'}
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail Inspector (7 cols) */}
        <div className="lg:col-span-7 p-6 overflow-y-auto max-h-[680px] bg-white">
          {!selectedTicket ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              {isKa ? 'აირჩიეთ ბარათი დეტალების სანახავად' : 'Select a ticket to inspect full details'}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Ticket Header & Actions */}
              <div className="pb-4 border-b border-slate-200 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">{selectedTicket.title}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                      <span>{selectedTicket.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(selectedTicket.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Status Controls */}
                  <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 shrink-0">
                    {(['open', 'in_review', 'resolved'] as FeedbackTicketStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={updatingStatusId === selectedTicket.id}
                        onClick={() => handleStatusChange(selectedTicket, st)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          selectedTicket.status === st
                            ? st === 'resolved'
                              ? 'bg-emerald-600 text-white'
                              : st === 'in_review'
                                ? 'bg-amber-600 text-white'
                                : 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {st === 'open'
                          ? isKa
                            ? 'ღია'
                            : 'Open'
                          : st === 'in_review'
                            ? isKa
                              ? 'განხილვაშია'
                              : 'In Review'
                            : isKa
                              ? 'მოგვარებული'
                              : 'Resolved'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Action Row: Open Module + Dispatch to AgrimapAi Agents + Copy JSON */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDispatchToAgents(selectedTicket)}
                    disabled={dispatchingId === selectedTicket.id}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {dispatchingId === selectedTicket.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isKa ? 'გაგზავნა AgrimapAi Agents-ში' : 'Dispatch to AgrimapAi Agents'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenReportedModule(selectedTicket.module)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>{isKa ? `მოდულის გახსნა (${selectedTicket.module})` : `Open Module (${selectedTicket.module})`}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyAgentPayload(selectedTicket)}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isKa ? 'JSON კოპირება' : 'Copy Agent JSON'}</span>
                  </button>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">{isKa ? 'ავტორი' : 'Reporter'}</span>
                  <span className="font-semibold text-slate-900 mt-0.5 block">{selectedTicket.userName}</span>
                  {selectedTicket.userEmail && (
                    <span className="font-mono text-slate-500 text-[11px] block truncate">
                      {selectedTicket.userEmail}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block">{isKa ? 'ორგანიზაცია / მოდული' : 'Org / Module'}</span>
                  <span className="font-mono text-slate-800 mt-0.5 block">
                    {selectedTicket.organizationId} · {selectedTicket.module}
                  </span>
                  <span className="font-mono text-slate-500 text-[11px] block">{selectedTicket.deviceType}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{isKa ? 'AgrimapAi Agents სტატუსი' : 'Agents Bridge State'}</span>
                  <span
                    className={`font-semibold mt-0.5 block ${
                      selectedTicket.agentsBridge?.status === 'dispatched'
                        ? 'text-emerald-700'
                        : selectedTicket.agentsBridge?.status === 'failed'
                          ? 'text-rose-600'
                          : 'text-slate-700'
                    }`}
                  >
                    {selectedTicket.agentsBridge?.status === 'dispatched'
                      ? isKa
                        ? `გადაგზავნილია (${selectedTicket.agentsBridge.targetAgent || 'feedback_triage_agent'})`
                        : `Dispatched (${selectedTicket.agentsBridge.targetAgent || 'feedback_triage_agent'})`
                      : selectedTicket.agentsBridge?.status === 'failed'
                        ? isKa
                          ? `შეცდომა: ${selectedTicket.agentsBridge.lastError || 'HTTP Error'}`
                          : `Failed: ${selectedTicket.agentsBridge.lastError || 'HTTP Error'}`
                        : isKa
                          ? 'რიგშია (მზად არის გაგზავნისთვის)'
                          : 'Queued (Ready to dispatch or poll)'}
                  </span>
                </div>
              </div>

              {/* AI Summary */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {isKa ? 'AI რეზიუმე' : 'AI Summary'}
                </h4>
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {selectedTicket.aiSummary}
                </p>
              </div>

              {/* Recommended Technical Resolution Path */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <h4 className="text-xs font-semibold text-slate-700">
                  {isKa
                    ? 'გადაჭრის ტექნიკური გზა (AgrimapAi Agents / დეველოპერებისთვის)'
                    : 'Recommended Technical Resolution Path'}
                </h4>
                <p className="text-xs text-slate-700 font-mono leading-relaxed whitespace-pre-wrap">
                  {selectedTicket.technicalResolutionPath}
                </p>
              </div>

              {/* Last System Error Log (if captured) */}
              {selectedTicket.lastErrorLog && (
                <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-200 space-y-1.5">
                  <h4 className="text-xs font-semibold text-rose-800">
                    {isKa ? 'მიბმული სისტემური ლოგი' : 'Captured System Log'}
                  </h4>
                  <p className="text-xs text-rose-900 font-mono leading-relaxed whitespace-pre-wrap">
                    {selectedTicket.lastErrorLog}
                  </p>
                </div>
              )}

              {/* Full User Transcript */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {isKa ? 'მომხმარებლის სრული დიალოგი' : 'Full User Transcript'}
                </h4>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto">
                  {selectedTicket.userTranscript}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default FeedbackAiAgentHub;
