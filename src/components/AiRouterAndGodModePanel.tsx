import React, { useEffect, useMemo, useState } from 'react';
import {
    Cpu,
    ShieldCheck,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    ArrowRight,
    KeyRound,
    Layers,
    Sliders,
    Database,
    Globe,
    Bug,
    Sparkles,
    Server,
    Play,
    Save,
    Clock,
    Lock,
    Building2
} from 'lucide-react';
import { toast } from 'sonner';
import type { Organization, User } from '../types';
import {
    isRootSuperAdminEmail,
    type AiProviderDiagnosticResult,
    type AiProviderHealth,
    type AiProviderId,
    type AiRouterConfig,
    type AiTaskCategory,
    type FeedbackTicket,
    type PrivateAiInstallRequest,
    type ZeroLagKnowledgeRecord
} from '../types/aiGovernance';
import {
    fetchAiRouterState,
    saveAiRouterConfig,
    testAiRouterDispatch,
    testSingleAiProvider,
    loadFeedbackTickets,
    updateFeedbackTicketStatus,
    loadPrivateAiInstallRequests
} from '../services/aiGovernanceService';
import {
    getCompanyKnowledgeIndex,
    loadCompanyKnowledgeIndexFromFirestore,
    getGodModeGlobalKnowledge,
    getSynthesisMeta,
    markCompanySynthesisComplete,
    type RegionalCorrelationBenchmark
} from '../services/zeroLagKnowledgeIndexer';

interface AiRouterAndGodModePanelProps {
    currentUser: User | null;
    organizations?: Organization[];
    variant?: 'root_god_mode' | 'console_compact';
    isKa?: boolean;
}

const PROVIDER_OPTIONS: Array<{ id: AiProviderId; label: string; defaultModelLabel: string; defaultModelApi: string; envVar: string }> = [
    { id: 'gemini', label: 'Google Gemini (2.5 Flash/Pro)', defaultModelLabel: 'Gemini 2.5 Flash', defaultModelApi: 'gemini-4-hydrogen', envVar: 'GEMINI_API_KEY' },
    { id: 'anthropic', label: 'Anthropic Claude (3.5/3.7 Sonnet)', defaultModelLabel: 'Claude 3.7 Sonnet', defaultModelApi: 'claude-3-7-sonnet-latest', envVar: 'ANTHROPIC_API_KEY' },
    { id: 'openai', label: 'OpenAI GPT-4o / 4o-mini', defaultModelLabel: 'GPT-4o-mini', defaultModelApi: 'gpt-4o-mini', envVar: 'OPENAI_API_KEY' },
    { id: 'deepseek', label: 'DeepSeek V3 / R1', defaultModelLabel: 'DeepSeek V3/R1', defaultModelApi: 'deepseek-chat', envVar: 'DEEPSEEK_API_KEY' },
    { id: 'ollama', label: 'Private Local Ollama', defaultModelLabel: 'Gemma 2 / Qwen 2.5 (Local)', defaultModelApi: 'gemma2:9b', envVar: 'OLLAMA_BASE_URL' }
];

const TASK_CATEGORIES: AiTaskCategory[] = [
    'agronomy_deep',
    'daily_assistant',
    'document_ocr',
    'data_calculation',
    'chat_analysis',
    'feedback_agent'
];

export const AiRouterAndGodModePanel: React.FC<AiRouterAndGodModePanelProps> = ({
    currentUser,
    organizations = [],
    variant = 'root_god_mode',
    isKa = true
}) => {
    const isDark = variant === 'console_compact';
    const canEditRouter = useMemo(() => {
        if (!currentUser) return false;
        if (isRootSuperAdminEmail(currentUser.email)) return true;
        const roles = (currentUser.roles || []).map(r => String(r).toUpperCase());
        return roles.includes('ROOT_SUPER_ADMIN') || roles.includes('FOUNDER') || roles.includes('ADMIN');
    }, [currentUser]);

    const [subTab, setSubTab] = useState<'router' | 'god_kb' | 'feedback' | 'private_ai'>('router');
    const [config, setConfig] = useState<AiRouterConfig | null>(null);
    const [providers, setProviders] = useState<AiProviderHealth[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testingCategory, setTestingCategory] = useState<AiTaskCategory | null>(null);
    const [lastTestReport, setLastTestReport] = useState<string | null>(null);
    const [testingProvider, setTestingProvider] = useState<AiProviderId | 'all' | null>(null);
    const [providerDiagnostics, setProviderDiagnostics] = useState<Partial<Record<AiProviderId, AiProviderDiagnosticResult>>>({});
    const [focusedDiagnostic, setFocusedDiagnostic] = useState<AiProviderDiagnosticResult | null>(null);

    // God Mode KB state
    const [kbView, setKbView] = useState<'regional' | 'company'>('regional');
    const [selectedOrgId, setSelectedOrgId] = useState<string>(organizations[0]?.id || 'personal');
    const [companyKbRecords, setCompanyKbRecords] = useState<ZeroLagKnowledgeRecord[]>([]);
    const [globalKbData, setGlobalKbData] = useState<{
        allRecords: ZeroLagKnowledgeRecord[];
        regionalBenchmarks: RegionalCorrelationBenchmark[];
        totalIndexBytes: number;
        orgCount: number;
    } | null>(null);

    // Feedback Tickets state
    const [tickets, setTickets] = useState<FeedbackTicket[]>([]);
    const [ticketTypeFilter, setTicketTypeFilter] = useState<string>('ALL');

    // Private AI requests state
    const [privateRequests, setPrivateRequests] = useState<PrivateAiInstallRequest[]>([]);

    const loadRouterData = async () => {
        setLoading(true);
        try {
            const state = await fetchAiRouterState(currentUser);
            if (state) {
                setConfig(state.config);
                setProviders(state.providers || []);
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadRouterData();
    }, [currentUser?.email]);

    useEffect(() => {
        if (variant !== 'root_god_mode') return;
        if (subTab === 'god_kb') {
            getGodModeGlobalKnowledge().then(setGlobalKbData).catch(() => {});
            if (selectedOrgId) {
                setCompanyKbRecords(getCompanyKnowledgeIndex(selectedOrgId));
                loadCompanyKnowledgeIndexFromFirestore(selectedOrgId).then(setCompanyKbRecords).catch(() => {});
            }
        } else if (subTab === 'feedback') {
            loadFeedbackTickets().then(setTickets).catch(() => {});
        } else if (subTab === 'private_ai') {
            loadPrivateAiInstallRequests().then(setPrivateRequests).catch(() => {});
        }
    }, [subTab, selectedOrgId, variant]);

    const handleSaveConfig = async () => {
        if (!config || !canEditRouter) return;
        setSaving(true);
        try {
            const res = await saveAiRouterConfig(config, currentUser);
            if (!res.ok) {
                toast.error(res.error || (isKa ? 'შენახვა ვერ მოხერხდა' : 'Failed to save router config'));
                return;
            }
            if (res.config) setConfig(res.config);
            if (res.providers) setProviders(res.providers);
            toast.success(
                config.routingMode === 'single_provider'
                    ? (isKa
                        ? `✅ აქტიურია ერთ-პროვაიდერიანი რეჟიმი (${config.singleProvider.toUpperCase()})`
                        : `✅ Single-Provider mode saved (${config.singleProvider.toUpperCase()})`)
                    : (isKa
                        ? '✅ Multi-Provider AI Router და სათადარიგო არხები შენახულია'
                        : '✅ Multi-Provider AI Router & Fallback rules saved')
            );
        } finally {
            setSaving(false);
        }
    };

    const handleTestCategory = async (category: AiTaskCategory) => {
        setTestingCategory(category);
        setLastTestReport(null);
        try {
            const res = await testAiRouterDispatch(category);
            if (res.ok) {
                const msg = `${category} → ${String(res.providerUsed || '').toUpperCase()} (${res.modelUsed || ''}) · ${res.latencyMs || 0}ms${res.fallbackTriggered ? ' [Fallback]' : ''}`;
                setLastTestReport(msg);
                toast.success(msg);
                loadRouterData();
            } else {
                const msg = `${category}: ${res.error || 'Dispatch failed'}`;
                setLastTestReport(msg);
                toast.error(msg);
            }
        } finally {
            setTestingCategory(null);
        }
    };

    const handleTestSingleProvider = async (providerId: AiProviderId) => {
        if (!canEditRouter) return;
        setTestingProvider(providerId);
        try {
            const res = await testSingleAiProvider(providerId, currentUser);
            if ('provider' in res) {
                setProviderDiagnostics(prev => ({ ...prev, [providerId]: res }));
                setFocusedDiagnostic(res);
                if (res.providers) setProviders(res.providers);
                if (res.ok) {
                    toast.success(
                        isKa
                            ? `✅ ${res.displayName} მუშაობს (${res.modelTested} · ${res.latencyMs}ms)`
                            : `✅ ${res.displayName} verified (${res.modelTested} · ${res.latencyMs}ms)`
                    );
                } else {
                    toast.error(
                        isKa
                            ? `⚠️ ${res.displayName}: ${res.reasonKa}`
                            : `⚠️ ${res.displayName}: ${res.reason}`
                    );
                }
            } else {
                toast.error(res.error || (isKa ? 'ტესტირება ვერ მოხერხდა' : 'Provider test failed'));
            }
        } finally {
            setTestingProvider(null);
        }
    };

    const handleTestAllProviders = async () => {
        if (!canEditRouter) return;
        setTestingProvider('all');
        try {
            const ids: AiProviderId[] = ['gemini', 'anthropic', 'openai', 'deepseek', 'ollama'];
            let firstFailure: AiProviderDiagnosticResult | null = null;
            let firstSuccess: AiProviderDiagnosticResult | null = null;
            for (const pid of ids) {
                const res = await testSingleAiProvider(pid, currentUser);
                if ('provider' in res) {
                    setProviderDiagnostics(prev => ({ ...prev, [pid]: res }));
                    if (res.providers) setProviders(res.providers);
                    if (!res.ok && !firstFailure) firstFailure = res;
                    if (res.ok && !firstSuccess) firstSuccess = res;
                }
            }
            setFocusedDiagnostic(firstFailure || firstSuccess);
            toast.info(
                isKa
                    ? 'ყველა პროვაიდერის დიაგნოსტიკა დასრულდა — იხილეთ შედეგები ქვემოთ.'
                    : 'All provider diagnostics completed — review results below.'
            );
        } finally {
            setTestingProvider(null);
        }
    };

    const updateTaskRoute = (
        cat: AiTaskCategory,
        field: 'primaryProvider' | 'fallbackProvider',
        value: AiProviderId
    ) => {
        if (!config) return;
        const current = config.routes[cat];
        if (!current) return;
        const opt = PROVIDER_OPTIONS.find(p => p.id === value);
        const nextRule = { ...current, [field]: value };
        if (field === 'primaryProvider' && opt) {
            nextRule.primaryModelLabel = opt.defaultModelLabel;
            nextRule.primaryModelApi = opt.defaultModelApi;
        }
        if (field === 'fallbackProvider' && opt) {
            nextRule.fallbackModelLabel = opt.defaultModelLabel;
            nextRule.fallbackModelApi = opt.defaultModelApi;
        }
        setConfig({
            ...config,
            routes: {
                ...config.routes,
                [cat]: nextRule
            }
        });
    };

    const surfaceCard = isDark
        ? 'bg-slate-950/80 border border-slate-800 text-slate-100'
        : 'bg-white border border-slate-200 text-slate-900 shadow-sm';
    const subtleBox = isDark
        ? 'bg-slate-900/90 border border-slate-800'
        : 'bg-slate-50 border border-slate-200/80';
    const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
    const headingText = isDark ? 'text-white' : 'text-slate-900';

    return (
        <div className="space-y-5">
            {/* Root God Mode Sub-Navigation */}
            {variant === 'root_god_mode' && (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {[
                            { id: 'router', label: isKa ? 'AI Router & პროვაიდერები' : 'AI Router & Providers', icon: Cpu },
                            { id: 'god_kb', label: isKa ? 'God Mode ცოდნის ბაზა' : 'God Mode Knowledge Base', icon: Database },
                            { id: 'feedback', label: isKa ? 'Feedback ტიკეტები' : 'Feedback Tickets', icon: Bug },
                            { id: 'private_ai', label: isKa ? 'Private AI მოთხოვნები' : 'Private AI Requests', icon: Server }
                        ].map(item => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setSubTab(item.id as any)}
                                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                    subTab === item.id
                                        ? 'bg-slate-900 text-white'
                                        : 'text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                                <item.icon size={14} />
                                <span>{item.label}</span>
                            </button>
                        ))}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500">
                        <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                        <span className="font-mono text-[11px]">{currentUser?.email || 'Root Admin'}</span>
                    </div>
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-TAB 1: MULTI-PROVIDER vs SINGLE-PROVIDER AI ROUTER         */}
            {/* ============================================================== */}
            {(subTab === 'router' || variant === 'console_compact') && (
                <div className="space-y-5">
                    {/* Server Master Vault Status (Read-Only — ZERO client API key inputs) */}
                    <div className={`p-5 rounded-2xl space-y-4 ${surfaceCard}`}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="max-w-2xl">
                                <h3 className={`text-sm font-bold flex items-center gap-2 ${headingText}`}>
                                    <Lock size={15} className="text-emerald-500" />
                                    {isKa
                                        ? 'სერვერული Master API გასაღებების საცავი და ლაივ დიაგნოსტიკა'
                                        : 'Server-Side Master AI Vault & Live Provider Diagnostics'}
                                </h3>
                                <p className={`text-xs mt-1 leading-relaxed ${mutedText}`}>
                                    {isKa
                                        ? 'უსაფრთხოების მიზნით API გასაღებები ბრაუზერის ფორმაში არ ინახება — შეცვალეთ ან დაამატეთ ისინი AI Studio → Settings → Secrets პანელში (მაგ. GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, DEEPSEEK_API_KEY), შემდეგ დააჭირეთ „ტესტი“ და მყისიერად ნახეთ მუშაობს თუ არა, რა არის შეცდომის მიზეზი და როგორ გამოასწოროთ.'
                                        : 'For security, API keys are managed in AI Studio → Settings → Secrets (never entered in browser forms). Update GEMINI_API_KEY or other provider secrets there, then click Test below to verify live connectivity, inspect the active key fingerprint, and get exact failure reasons + next steps.'}
                                </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {canEditRouter && (
                                    <button
                                        type="button"
                                        onClick={handleTestAllProviders}
                                        disabled={testingProvider !== null}
                                        className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer disabled:opacity-60"
                                    >
                                        <Play size={12} className={testingProvider === 'all' ? 'animate-pulse' : ''} />
                                        <span>
                                            {testingProvider === 'all'
                                                ? (isKa ? 'იტესტება...' : 'Testing...')
                                                : (isKa ? 'ყველას ტესტი' : 'Test All')}
                                        </span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={loadRouterData}
                                    disabled={loading}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                                        isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-200' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                    }`}
                                >
                                    <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                                    <span>{isKa ? 'განახლება' : 'Refresh'}</span>
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                            {providers.map(p => {
                                const envInfo = PROVIDER_OPTIONS.find(o => o.id === p.provider);
                                const diag = providerDiagnostics[p.provider];
                                const isTestingThis = testingProvider === p.provider || testingProvider === 'all';
                                const isSelected = focusedDiagnostic?.provider === p.provider;
                                return (
                                    <div
                                        key={p.provider}
                                        onClick={() => diag && setFocusedDiagnostic(diag)}
                                        className={`p-3 rounded-xl space-y-2 transition-colors ${subtleBox} ${
                                            diag ? 'cursor-pointer' : ''
                                        } ${
                                            isSelected
                                                ? (isDark ? 'ring-1 ring-indigo-500' : 'ring-2 ring-indigo-500/70')
                                                : ''
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-1">
                                            <span className={`text-xs font-bold truncate ${headingText}`}>{p.displayName}</span>
                                            <span
                                                className={`text-[10px] font-semibold shrink-0 ${
                                                    diag
                                                        ? (diag.ok ? 'text-emerald-500' : 'text-rose-500')
                                                        : (p.configuredOnServer ? 'text-emerald-500' : 'text-amber-500')
                                                }`}
                                            >
                                                {diag
                                                    ? (diag.ok ? `OK · ${diag.latencyMs}ms` : `ERR ${diag.statusCode}`)
                                                    : (p.configuredOnServer ? (isKa ? 'მზადაა' : 'Ready') : (isKa ? 'არ არის' : 'Unset'))}
                                            </span>
                                        </div>

                                        <div className="space-y-0.5">
                                            <div className={`text-[10px] font-mono truncate ${mutedText}`}>
                                                {p.envVarName || envInfo?.envVar || 'ENV'}
                                            </div>
                                            {canEditRouter && (
                                                <div className={`flex items-center gap-1 text-[10px] font-mono truncate ${
                                                    p.maskedKey
                                                        ? (isDark ? 'text-emerald-300' : 'text-slate-700')
                                                        : 'text-amber-500'
                                                }`}>
                                                    <KeyRound size={10} className="shrink-0 opacity-75" />
                                                    <span className="truncate">
                                                        {p.maskedKey
                                                            ? `${p.maskedKey}${p.keySource && p.keySource !== p.envVarName ? ` (${p.keySource})` : ''}`
                                                            : (isKa ? 'Secrets-ში არ დევს' : 'Not set in Secrets')}
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        <div className={`flex items-center justify-between text-[11px] font-mono tabular-nums pt-1.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                                            <span className="text-emerald-500">✓ {p.requestsSucceeded}</span>
                                            <span className="text-amber-500">↻ {p.fallbacksTriggered}</span>
                                            {canEditRouter ? (
                                                <button
                                                    type="button"
                                                    disabled={testingProvider !== null}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleTestSingleProvider(p.provider);
                                                    }}
                                                    className={`px-2 py-0.5 rounded-md text-[10px] font-sans font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                                        isDark
                                                            ? 'bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white'
                                                            : 'bg-slate-200/80 hover:bg-slate-900 text-slate-800 hover:text-white'
                                                    }`}
                                                >
                                                    <Play size={9} className={isTestingThis ? 'animate-spin' : ''} />
                                                    <span>{isTestingThis ? '...' : (isKa ? 'ტესტი' : 'Test')}</span>
                                                </button>
                                            ) : (
                                                <span className={mutedText}>{p.avgLatencyMs}ms</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Live Diagnostic Result Card (Reason + Actionable Next Step) */}
                        {focusedDiagnostic && (
                            <div
                                className={`p-4 rounded-xl border space-y-2.5 ${
                                    focusedDiagnostic.ok
                                        ? (isDark ? 'bg-emerald-950/35 border-emerald-800/70' : 'bg-emerald-50/80 border-emerald-200')
                                        : (isDark ? 'bg-rose-950/35 border-rose-800/70' : 'bg-rose-50/85 border-rose-200')
                                }`}
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        {focusedDiagnostic.ok ? (
                                            <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                                        ) : (
                                            <AlertTriangle size={16} className="text-rose-500 shrink-0" />
                                        )}
                                        <span className={`text-xs font-bold ${headingText}`}>
                                            {focusedDiagnostic.displayName} — {focusedDiagnostic.ok
                                                ? (isKa ? 'წარმატებით მუშაობს' : 'Connection Verified')
                                                : `${focusedDiagnostic.errorCategory} (HTTP ${focusedDiagnostic.statusCode})`}
                                        </span>
                                    </div>
                                    <div className={`flex flex-wrap items-center gap-2 text-[10px] font-mono ${mutedText}`}>
                                        <span>{focusedDiagnostic.envVarName}</span>
                                        {focusedDiagnostic.maskedKey && <span>· {focusedDiagnostic.maskedKey}</span>}
                                        <span>· {focusedDiagnostic.modelTested}</span>
                                        <span>· {focusedDiagnostic.latencyMs}ms</span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                                    <div className={`p-3 rounded-lg ${isDark ? 'bg-slate-950/60' : 'bg-white/80 border border-slate-200/70'}`}>
                                        <div className={`text-[10px] font-bold uppercase tracking-wider mb-1 ${focusedDiagnostic.ok ? 'text-emerald-600' : 'text-rose-600'}`}>
                                            {isKa ? 'სტატუსი / მიზეზი' : 'Diagnosis / Reason'}
                                        </div>
                                        <p className={`leading-relaxed ${headingText}`}>
                                            {isKa ? focusedDiagnostic.reasonKa : focusedDiagnostic.reason}
                                        </p>
                                        {focusedDiagnostic.preview && (
                                            <div className={`mt-1.5 text-[11px] font-mono ${mutedText}`}>
                                                Response: "{focusedDiagnostic.preview}"
                                            </div>
                                        )}
                                    </div>

                                    <div className={`p-3 rounded-lg ${isDark ? 'bg-slate-950/60' : 'bg-white/80 border border-slate-200/70'}`}>
                                        <div className="text-[10px] font-bold uppercase tracking-wider mb-1 text-indigo-600 flex items-center gap-1">
                                            <ArrowRight size={11} />
                                            <span>{isKa ? 'შემდეგი ნაბიჯი გამოსასწორებლად' : 'Next Step to Resolve'}</span>
                                        </div>
                                        <p className={`leading-relaxed ${headingText}`}>
                                            {isKa ? focusedDiagnostic.nextStepKa : focusedDiagnostic.nextStep}
                                        </p>
                                    </div>
                                </div>

                                {focusedDiagnostic.rawError && !focusedDiagnostic.ok && (
                                    <div className={`text-[10px] font-mono break-all px-2.5 py-1.5 rounded-lg ${
                                        isDark ? 'bg-slate-950/80 text-rose-300' : 'bg-white/70 text-rose-700 border border-rose-200/60'
                                    }`}>
                                        Upstream: {focusedDiagnostic.rawError}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Routing Mode Selector: Multi-Provider vs Single-Provider */}
                    {config && (
                        <div className={`p-5 rounded-2xl space-y-5 ${surfaceCard}`}>
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h3 className={`text-sm font-bold flex items-center gap-2 ${headingText}`}>
                                        <Layers size={16} className="text-indigo-500" />
                                        {isKa
                                            ? 'AI Router რეჟიმის მართვა (Multi-Provider vs Single-Provider)'
                                            : 'AI Router Mode Governance (Multi-Provider vs Single-Provider)'}
                                    </h3>
                                    <p className={`text-xs mt-1 ${mutedText}`}>
                                        {canEditRouter
                                            ? (isKa
                                                ? 'Root Super Admin-ს (giorgi.nishno@gmail.com / giorgi@agrimap.pro) აქვს სრული თავისუფლება: აირჩიეთ მულტი-პროვაიდერული როუტერი ან გადაიყვანეთ მთელი პლატფორმა მხოლოდ ერთ პროვაიდერზე.'
                                                : 'Root Super Admin control: switch freely between task-specialized Multi-Provider routing with fallbacks or lock every module to a single provider.')
                                            : (isKa
                                                ? 'მიმდინარე აქტიური როუტინგის კონფიგურაცია (ცვლილება შეუძლია მხოლოდ სისტემურ ადმინისტრატორს).'
                                                : 'Active platform routing configuration (managed by Root System Administrators).')}
                                    </p>
                                </div>

                                {canEditRouter && (
                                    <button
                                        type="button"
                                        onClick={handleSaveConfig}
                                        disabled={saving}
                                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                                    >
                                        <Save size={14} />
                                        <span>{saving ? (isKa ? 'ინახება...' : 'Saving...') : (isKa ? 'ცვლილებების შენახვა' : 'Save Router Config')}</span>
                                    </button>
                                )}
                            </div>

                            {/* Mode Toggle Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <button
                                    type="button"
                                    disabled={!canEditRouter}
                                    onClick={() => setConfig({ ...config, routingMode: 'multi_provider' })}
                                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer disabled:cursor-default ${
                                        config.routingMode === 'multi_provider'
                                            ? (isDark ? 'bg-indigo-950/50 border-indigo-500' : 'bg-indigo-50/70 border-indigo-600')
                                            : subtleBox
                                    }`}
                                >
                                    <div className="flex items-center justify-between mb-1">
                                        <span className={`text-xs font-bold ${headingText}`}>
                                            {isKa ? '1. Multi-Provider AI Router + Fallback' : '1. Multi-Provider AI Router + Fallback'}
                                        </span>
                                        {config.routingMode === 'multi_provider' && (
                                            <CheckCircle2 size={15} className="text-indigo-500 shrink-0" />
                                        )}
                                    </div>
                                    <p className={`text-[11px] leading-relaxed ${mutedText}`}>
                                        {isKa
                                            ? 'ანაწილებს თითოეულ მოდულს ოპტიმალურ მოდელზე (Claude აგრონომია, Gemini რუკები/OCR, DeepSeek კალკულაცია) ავტომატური სათადარიგო გადართვით.'
                                            : 'Dispatches each task to its specialized primary model (Claude agronomy, Gemini maps/OCR, DeepSeek tables) with automatic failover.'}
                                    </p>
                                </button>

                                <button
                                    type="button"
                                    disabled={!canEditRouter}
                                    onClick={() => setConfig({ ...config, routingMode: 'single_provider' })}
                                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer disabled:cursor-default ${
                                        config.routingMode === 'single_provider'
                                            ? (isDark ? 'bg-emerald-950/50 border-emerald-500' : 'bg-emerald-50/70 border-emerald-600')
                                            : subtleBox
                                    }`}
                                >
                                    <div className="flex items-center justify-between mb-1">
                                        <span className={`text-xs font-bold ${headingText}`}>
                                            {isKa ? '2. Single-Provider რეჟიმი (ყველა მოდული ერთზე)' : '2. Single-Provider Mode (All Modules on One)'}
                                        </span>
                                        {config.routingMode === 'single_provider' && (
                                            <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
                                        )}
                                    </div>
                                    <p className={`text-[11px] leading-relaxed ${mutedText}`}>
                                        {isKa
                                            ? 'სრული სისტემა მუშაობს მხოლოდ თქვენ მიერ არჩეულ ერთ პროვაიდერზე (Gemini, Claude, OpenAI, DeepSeek ან Local Ollama).'
                                            : 'Routes every AI module across the entire platform exclusively through one chosen provider.'}
                                    </p>
                                </button>
                            </div>

                            {/* Single-Provider Configuration Strip */}
                            {config.routingMode === 'single_provider' && (
                                <div className={`p-4 rounded-xl space-y-3 ${subtleBox}`}>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                                        <div>
                                            <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                                                {isKa ? 'არჩეული ერთიანი პროვაიდერი' : 'Selected Global Provider'}
                                            </label>
                                            <select
                                                disabled={!canEditRouter}
                                                value={config.singleProvider}
                                                onChange={e => {
                                                    const id = e.target.value as AiProviderId;
                                                    const opt = PROVIDER_OPTIONS.find(p => p.id === id);
                                                    setConfig({
                                                        ...config,
                                                        singleProvider: id,
                                                        singleProviderModelLabel: opt?.defaultModelLabel || config.singleProviderModelLabel
                                                    });
                                                }}
                                                className={`w-full px-3 py-2 rounded-lg text-xs font-semibold border outline-none ${
                                                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                                }`}
                                            >
                                                {PROVIDER_OPTIONS.map(p => (
                                                    <option key={p.id} value={p.id}>{p.label}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div>
                                            <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                                                {isKa ? 'მოდელის დასახელება' : 'Model Label'}
                                            </label>
                                            <input
                                                type="text"
                                                disabled={!canEditRouter}
                                                value={config.singleProviderModelLabel || ''}
                                                onChange={e => setConfig({ ...config, singleProviderModelLabel: e.target.value })}
                                                className={`w-full px-3 py-2 rounded-lg text-xs font-mono border outline-none ${
                                                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                                }`}
                                            />
                                        </div>

                                        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer py-2">
                                            <input
                                                type="checkbox"
                                                disabled={!canEditRouter}
                                                checked={config.allowEmergencyFallback}
                                                onChange={e =>
                                                    setConfig({ ...config, allowEmergencyFallback: e.target.checked })
                                                }
                                                className="rounded border-slate-400 text-indigo-600"
                                            />
                                            <span className={headingText}>
                                                {isKa ? 'ავარიული სათადარიგო გადართვა' : 'Allow emergency fallback if down'}
                                            </span>
                                        </label>
                                    </div>
                                </div>
                            )}

                            {/* Multi-Provider Routing Table */}
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                                            <th className="py-2.5 pr-3 font-semibold">{isKa ? 'ამოცანის მოდული' : 'Task Module'}</th>
                                            <th className="py-2.5 px-3 font-semibold">{isKa ? 'ძირითადი პროვაიდერი' : 'Primary Provider'}</th>
                                            <th className="py-2.5 px-3 font-semibold">{isKa ? 'სათადარიგო (Fallback)' : 'Fallback Channel'}</th>
                                            <th className="py-2.5 px-3 font-semibold">{isKa ? 'ბილინგი' : 'Billing'}</th>
                                            <th className="py-2.5 pl-3 font-semibold text-right">{isKa ? 'ტესტი' : 'Test'}</th>
                                        </tr>
                                    </thead>
                                    <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                                        {TASK_CATEGORIES.map(cat => {
                                            const rule = config.routes[cat];
                                            if (!rule) return null;
                                            return (
                                                <tr key={cat}>
                                                    <td className="py-2.5 pr-3">
                                                        <div className={`font-semibold ${headingText}`}>
                                                            {isKa ? rule.labelKa : rule.labelEn}
                                                        </div>
                                                        <div className={`text-[10px] font-mono ${mutedText}`}>
                                                            {rule.primaryModelLabel} → {rule.fallbackModelLabel}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <select
                                                            disabled={!canEditRouter || config.routingMode === 'single_provider'}
                                                            value={config.routingMode === 'single_provider' ? config.singleProvider : rule.primaryProvider}
                                                            onChange={e => updateTaskRoute(cat, 'primaryProvider', e.target.value as AiProviderId)}
                                                            className={`px-2.5 py-1.5 rounded-lg text-xs border outline-none disabled:opacity-60 ${
                                                                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-800'
                                                            }`}
                                                        >
                                                            {PROVIDER_OPTIONS.map(p => (
                                                                <option key={p.id} value={p.id}>{p.label}</option>
                                                            ))}
                                                        </select>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                        <select
                                                            disabled={!canEditRouter || config.routingMode === 'single_provider'}
                                                            value={rule.fallbackProvider}
                                                            onChange={e => updateTaskRoute(cat, 'fallbackProvider', e.target.value as AiProviderId)}
                                                            className={`px-2.5 py-1.5 rounded-lg text-xs border outline-none disabled:opacity-60 ${
                                                                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-800'
                                                            }`}
                                                        >
                                                            {PROVIDER_OPTIONS.map(p => (
                                                                <option key={p.id} value={p.id}>{p.label}</option>
                                                            ))}
                                                        </select>
                                                    </td>
                                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                                        {rule.isFreeSystemService ? (
                                                            <span className="text-[11px] font-semibold text-emerald-500">
                                                                {isKa ? 'უფასო (0 კრედიტი)' : 'Free (0 credits)'}
                                                            </span>
                                                        ) : (
                                                            <span className={`text-[11px] font-mono tabular-nums ${mutedText}`}>
                                                                {config.markupMultiplier.toFixed(1)}× markup
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-2.5 pl-3 text-right">
                                                        <button
                                                            type="button"
                                                            disabled={testingCategory === cat}
                                                            onClick={() => handleTestCategory(cat)}
                                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                                                isDark
                                                                    ? 'bg-slate-800 hover:bg-slate-700 text-indigo-300'
                                                                    : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700'
                                                            }`}
                                                        >
                                                            <Play size={11} />
                                                            <span>{testingCategory === cat ? '...' : (isKa ? 'ტესტი' : 'Ping')}</span>
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {lastTestReport && (
                                <div className={`px-3.5 py-2 rounded-lg text-xs font-mono ${subtleBox}`}>
                                    {lastTestReport}
                                </div>
                            )}

                            {/* Markup & Free Tier Governance */}
                            <div className={`p-4 rounded-xl grid grid-cols-1 md:grid-cols-2 gap-4 ${subtleBox}`}>
                                <div>
                                    <label className={`flex items-center justify-between text-xs font-semibold mb-1.5 ${headingText}`}>
                                        <span className="flex items-center gap-1.5">
                                            <Sliders size={13} className="text-indigo-500" />
                                            {isKa ? 'მარჟის / Markup კოეფიციენტი (ვირტუალური კრედიტები)' : 'Billing Markup Multiplier'}
                                        </span>
                                        <span className="font-mono tabular-nums text-indigo-500">
                                            {config.markupMultiplier.toFixed(2)}×
                                        </span>
                                    </label>
                                    <input
                                        type="range"
                                        min={1.0}
                                        max={5.0}
                                        step={0.1}
                                        disabled={!canEditRouter}
                                        value={config.markupMultiplier}
                                        onChange={e => setConfig({ ...config, markupMultiplier: Number(e.target.value) })}
                                        className="w-full accent-indigo-600"
                                    />
                                    <p className={`text-[11px] mt-1 ${mutedText}`}>
                                        {isKa
                                            ? 'სერვერი თვლის რეალურ ტოკენების ხარჯს და ამრავლებს ამ კოეფიციენტზე ვირტუალური კრედიტების ჩამოსაჭრელად.'
                                            : 'Server computes raw provider token USD cost and applies this margin multiplier when deducting virtual credits.'}
                                    </p>
                                </div>

                                <div>
                                    <label className={`flex items-center justify-between text-xs font-semibold mb-1.5 ${headingText}`}>
                                        <span>{isKa ? 'Free Tier დღიური ლიმიტი (მოთხოვნა/დღე)' : 'Free Tier Strict Daily Limit'}</span>
                                        <span className="font-mono tabular-nums text-emerald-500">
                                            {config.freeTierDailyLimit} / day
                                        </span>
                                    </label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={50}
                                        disabled={!canEditRouter}
                                        value={config.freeTierDailyLimit}
                                        onChange={e =>
                                            setConfig({
                                                ...config,
                                                freeTierDailyLimit: Math.max(1, Math.min(50, Number(e.target.value) || 4))
                                            })
                                        }
                                        className={`w-full px-3 py-2 rounded-lg text-xs font-mono border outline-none ${
                                            isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                        }`}
                                    />
                                    <p className={`text-[11px] mt-1 ${mutedText}`}>
                                        {isKa
                                            ? 'Free Tier მომხმარებლებისთვის მკაცრი დღიური ზღვარი (სტანდარტულად 4 მოთხოვნა დღეში). Feedback აგენტი ყოველთვის უფასოა.'
                                            : 'Strict daily allowance for Free Tier users (default 4/day). Customer Feedback Agent is always free.'}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-TAB 2: GOD MODE KNOWLEDGE BASE & ANONYMIZED CORRELATIONS   */}
            {/* ============================================================== */}
            {variant === 'root_god_mode' && subTab === 'god_kb' && (
                <div className="space-y-5">
                    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                    <Database size={16} className="text-indigo-600" />
                                    {isKa ? 'God Mode — გლობალური ცოდნის ბაზა და იზოლირებული ანალიტიკა' : 'God Mode — Global Knowledge Base & Regional Analytics'}
                                </h3>
                                <p className="text-xs text-slate-500 mt-1">
                                    {isKa
                                        ? 'თითოეული კომპანია იზოლირებულია organizationId-ით (Zero-Lag 1–2 KB ინდექსი + Off-Peak 02:00–05:00 სინთეზი). God Mode გაძლევთ როგორც კომპანიის ჭრილში, ისე ანონიმიზებულ რეგიონულ კორელაციებს.'
                                        : 'Strict organizationId isolation per company (1–2 KB Zero-Lag index + Off-Peak 02:00–05:00 synthesis), plus anonymized regional variety × fertilizer × yield correlations.'}
                                </p>
                            </div>
                            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setKbView('regional')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                        kbView === 'regional' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                                    }`}
                                >
                                    <Globe size={13} className="inline mr-1" />
                                    {isKa ? 'ანონიმიზებული რეგიონული კორელაციები' : 'Anonymized Regional Correlations'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setKbView('company')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                        kbView === 'company' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                                    }`}
                                >
                                    <Building2 size={13} className="inline mr-1" />
                                    {isKa ? 'კომპანიის ჭრილი (organizationId)' : 'Company Inspector'}
                                </button>
                            </div>
                        </div>

                        {kbView === 'regional' && globalKbData && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                                        <span className="text-[11px] text-slate-500 block">{isKa ? 'სულ Zero-Lag ინდექსი' : 'Total Indexed Records'}</span>
                                        <span className="text-xl font-bold font-mono tabular-nums text-slate-900">{globalKbData.allRecords.length}</span>
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                                        <span className="text-[11px] text-slate-500 block">{isKa ? 'იზოლირებული ორგანიზაცია' : 'Isolated Organizations'}</span>
                                        <span className="text-xl font-bold font-mono tabular-nums text-indigo-600">{globalKbData.orgCount}</span>
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                                        <span className="text-[11px] text-slate-500 block">{isKa ? 'Off-Peak სინთეზის ფანჯარა' : 'Off-Peak Synthesis Window'}</span>
                                        <span className="text-xl font-bold font-mono tabular-nums text-emerald-600">02:00 – 05:00</span>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                            <tr className="border-b border-slate-200 text-slate-500">
                                                <th className="py-2.5 pr-3 font-semibold">{isKa ? 'რეგიონი' : 'Region'}</th>
                                                <th className="py-2.5 px-3 font-semibold">{isKa ? 'კულტურა / ჯიში' : 'Crop & Variety'}</th>
                                                <th className="py-2.5 px-3 font-semibold">{isKa ? 'სასუქის პროტოკოლი' : 'Fertilizer Protocol'}</th>
                                                <th className="py-2.5 px-3 font-semibold">{isKa ? 'საშუალო მოსავლიანობა' : 'Avg Yield'}</th>
                                                <th className="py-2.5 pl-3 font-semibold text-right">{isKa ? 'ანონიმური ნიმუში' : 'Sample Size'}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {globalKbData.regionalBenchmarks.map((row, idx) => (
                                                <tr key={idx}>
                                                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{row.region}</td>
                                                    <td className="py-2.5 px-3 text-slate-700">{row.crop} · {row.variety}</td>
                                                    <td className="py-2.5 px-3 text-slate-600">{row.fertilizerUsed}</td>
                                                    <td className="py-2.5 px-3 font-mono font-semibold text-emerald-700 tabular-nums">
                                                        {(row.avgYieldKgPerHa / 1000).toFixed(2)} t/ha
                                                    </td>
                                                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-500">
                                                        n={row.sampleCount} ({row.confidencePct}%)
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {kbView === 'company' && (
                            <div className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <select
                                        value={selectedOrgId}
                                        onChange={e => setSelectedOrgId(e.target.value)}
                                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none"
                                    >
                                        <option value="personal">personal (Individual)</option>
                                        {organizations.map(org => (
                                            <option key={org.id} value={org.id}>
                                                {org.name} ({org.id})
                                            </option>
                                        ))}
                                    </select>

                                    <div className="flex items-center gap-2">
                                        <span className="text-[11px] text-slate-500 flex items-center gap-1">
                                            <Clock size={12} />
                                            {getSynthesisMeta(selectedOrgId).lastOffPeakRunAt
                                                ? `Last Synthesis: ${new Date(getSynthesisMeta(selectedOrgId).lastOffPeakRunAt!).toLocaleString()}`
                                                : (isKa ? 'სინთეზი დაგეგმილია Off-Peak (02:00–05:00)' : 'Scheduled Off-Peak 02:00–05:00')}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                markCompanySynthesisComplete(
                                                    selectedOrgId,
                                                    isKa ? 'God Mode On-Demand სინთეზი დასრულდა' : 'God Mode On-Demand synthesis completed'
                                                );
                                                toast.success(isKa ? '✅ On-Demand ღრმა აგრონომიული სინთეზი შესრულდა' : '✅ On-Demand synthesis completed');
                                                setCompanyKbRecords([...getCompanyKnowledgeIndex(selectedOrgId)]);
                                            }}
                                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                                        >
                                            <Sparkles size={12} className="inline mr-1" />
                                            {isKa ? 'On-Demand სინთეზი' : 'Run On-Demand Synthesis'}
                                        </button>
                                    </div>
                                </div>

                                {companyKbRecords.length === 0 ? (
                                    <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                                        {isKa
                                            ? 'ამ ორგანიზაციისთვის Zero-Lag ცოდნის ბაზაში ჩანაწერები ჯერ არ არის.'
                                            : 'No Zero-Lag Knowledge Base records for this organization yet.'}
                                    </div>
                                ) : (
                                    <div className="space-y-2 max-h-96 overflow-y-auto">
                                        {companyKbRecords.map(rec => (
                                            <div key={rec.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                                    <span className="font-semibold text-slate-900">{rec.title}</span>
                                                    <span className="font-mono text-slate-500">
                                                        {rec.categoryTag} · {rec.sizeBytes}B
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-600">{rec.compactIndexText}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-TAB 3: CUSTOMER FEEDBACK TICKETS (feedbackTickets)         */}
            {/* ============================================================== */}
            {variant === 'root_god_mode' && subTab === 'feedback' && (
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                <Bug size={16} className="text-indigo-600" />
                                {isKa ? 'Customer Feedback აგენტის რეპორტები (feedbackTickets)' : 'Customer Feedback Engineering Tickets'}
                            </h3>
                            <p className="text-xs text-slate-500 mt-1">
                                {isKa
                                    ? 'უფასო სისტემური აგენტის მიერ დაგენერირებული ტექნიკური რეპორტები ავტომატურად მიბმული orgId, userId, მოდულით და შეცდომის ლოგით.'
                                    : 'Structured Bug / Feature / UX reports generated by the free Feedback Agent with auto-attached telemetry.'}
                            </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                            {['ALL', 'Bug', 'Feature Request', 'UX Improvement'].map(t => (
                                <button
                                    key={t}
                                    type="button"
                                    onClick={() => setTicketTypeFilter(t)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                        ticketTypeFilter === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                >
                                    {t}
                                </button>
                            ))}
                        </div>
                    </div>

                    {tickets.filter(t => ticketTypeFilter === 'ALL' || t.type === ticketTypeFilter).length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                            {isKa ? 'Feedback ტიკეტები ჯერ არ არის.' : 'No feedback tickets submitted yet.'}
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {tickets
                                .filter(t => ticketTypeFilter === 'ALL' || t.type === ticketTypeFilter)
                                .map(ticket => (
                                    <div key={ticket.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div>
                                                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                                                    <span>{ticket.type}</span>
                                                    <span className="text-slate-400">·</span>
                                                    <span
                                                        className={
                                                            ticket.priority === 'Critical'
                                                                ? 'text-rose-600'
                                                                : ticket.priority === 'Medium'
                                                                ? 'text-amber-600'
                                                                : 'text-emerald-600'
                                                        }
                                                    >
                                                        {ticket.priority}
                                                    </span>
                                                    <span className="text-slate-400">·</span>
                                                    <span>{ticket.title}</span>
                                                </div>
                                                <div className="text-[11px] font-mono text-slate-500 mt-1">
                                                    org:{ticket.organizationId} · user:{ticket.userEmail || ticket.userId} · mod:{ticket.module} · {ticket.deviceType}
                                                    {ticket.lastErrorLog ? ` · log:${ticket.lastErrorLog.slice(0, 60)}` : ''}
                                                </div>
                                            </div>

                                            <select
                                                value={ticket.status}
                                                onChange={async e => {
                                                    const status = e.target.value as FeedbackTicket['status'];
                                                    await updateFeedbackTicketStatus(ticket.id, status, currentUser?.email);
                                                    setTickets(prev => prev.map(x => (x.id === ticket.id ? { ...x, status } : x)));
                                                    toast.success(`Ticket status -> ${status}`);
                                                }}
                                                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-800 outline-none"
                                            >
                                                <option value="open">Open</option>
                                                <option value="in_review">In Review</option>
                                                <option value="resolved">Resolved</option>
                                            </select>
                                        </div>

                                        <p className="text-xs text-slate-700 leading-relaxed">{ticket.aiSummary}</p>
                                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
                                            <span className="font-semibold text-indigo-700">
                                                {isKa ? 'გადაჭრის ტექნიკური გზა: ' : 'Technical Resolution Path: '}
                                            </span>
                                            {ticket.technicalResolutionPath}
                                        </div>
                                    </div>
                                ))}
                        </div>
                    )}
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-TAB 4: PRIVATE AI (OLLAMA) INSTALLATION REQUESTS           */}
            {/* ============================================================== */}
            {variant === 'root_god_mode' && subTab === 'private_ai' && (
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                    <div>
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <Server size={16} className="text-emerald-600" />
                            {isKa ? 'Private AI (Local Ollama) ინსტალაციის კორპორატიული მოთხოვნები' : 'Private AI (Local Ollama) Installation Requests'}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1">
                            {isKa
                                ? 'კომპანიები, რომლებმაც მოითხოვეს ლოკალური Ollama (Gemma 2 / Qwen 2.5 / Llama 3.2 Vision) ინსტალაცია.'
                                : 'Companies requesting on-premise Local Ollama server setup and hardware onboarding.'}
                        </p>
                    </div>

                    {privateRequests.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                            {isKa ? 'Private AI ინსტალაციის მოთხოვნები ჯერ არ შემოსულა.' : 'No Private AI installation requests yet.'}
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {privateRequests.map(req => (
                                <div key={req.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                                    <div className="space-y-1">
                                        <div className="text-xs font-bold text-slate-900">
                                            {req.organizationName} ({req.organizationId}) · {req.preferredModel}
                                        </div>
                                        <div className="text-[11px] text-slate-600">
                                            {req.requesterName} · {req.requesterEmail} {req.contactPhone ? `· ${req.contactPhone}` : ''}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                            HW: {req.hardwareTier} ({req.networkMode}) {req.notes ? `· ${req.notes}` : ''}
                                        </div>
                                    </div>
                                    <span className="text-xs font-semibold text-indigo-700 font-mono">
                                        {req.status}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default AiRouterAndGodModePanel;
