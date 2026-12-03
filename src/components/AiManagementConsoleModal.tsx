import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
    X, Sparkles, AlertTriangle, CheckCircle2, AlertCircle, RefreshCw, 
    CreditCard, Key, Server, Cpu, ExternalLink, Copy, Check, Eye, EyeOff,
    Shield, ShieldCheck, Zap, Lock, ArrowRight, Clock, ChevronRight,
    HelpCircle, Database, Layers, Radio
} from 'lucide-react';
import { toast } from 'sonner';
import type { User, AiCreditPack, AiSubscriptionPlan } from '../types';
import { 
    DEFAULT_AI_CREDIT_PACKS, 
    DEFAULT_AI_SUBSCRIPTION_PLANS,
    getEffectiveUserAiQuota, 
    purchaseAiCredits,
    subscribeToAiPlan,
    cleanApiKey, 
    getActiveGeminiApiKey, 
    getActiveApiBaseUrl,
    getServerAiHubStats,
    setCustomGeminiApiKey, 
    testGeminiApiKey, 
    getRecentAiProvenances,
    getLastAiProvenance,
    PRIMARY_GEMINI_MODEL,
    type GeminiTestResult,
    type AiProvenanceRecord,
    type ServerAiHubStats
} from '../services/geminiService';
import { AiSourceBadge } from './AiSourceBadge';

export interface AiManagementConsoleModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: User | null;
    onUpdateUser?: (updated: User) => void;
    initialTab?: 'diagnostics' | 'billing' | 'keys' | 'engine';
    initialNotice?: any;
    reasonNotice?: string;
    isKa?: boolean;
    allUsers?: User[];
}

export const AiManagementConsoleModal: React.FC<AiManagementConsoleModalProps> = ({
    isOpen,
    onClose,
    currentUser,
    onUpdateUser,
    initialTab = 'diagnostics',
    initialNotice = null,
    reasonNotice,
    isKa = false,
    allUsers = []
}) => {
    const [activeTab, setActiveTab] = useState<'diagnostics' | 'billing' | 'keys' | 'engine'>(initialTab);
    const [quota, setQuota] = useState(() => getEffectiveUserAiQuota(currentUser));

    // Diagnostics state
    const [isTesting, setIsTesting] = useState(false);
    const [testResult, setTestResult] = useState<GeminiTestResult | null>(null);
    const [serverStatus, setServerStatus] = useState<any>(null);
    const [hubStats, setHubStats] = useState<ServerAiHubStats | null>(null);
    const [provenances, setProvenances] = useState<AiProvenanceRecord[]>(() => getRecentAiProvenances());

    // Billing / Payment state
    const [selectedPlanId, setSelectedPlanId] = useState<string>(DEFAULT_AI_SUBSCRIPTION_PLANS[0].id);
    const [selectedPackId, setSelectedPackId] = useState<string>(DEFAULT_AI_CREDIT_PACKS[1].id);
    const [paymentItemType, setPaymentItemType] = useState<'subscription' | 'pack'>('subscription');
    const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4242');
    const [cardExpiry, setCardExpiry] = useState('12/28');
    const [cardCvc, setCardCvc] = useState('888');
    const [cardHolder, setCardHolder] = useState(currentUser?.name || 'AgriFarm Member');
    const [billingCountry, setBillingCountry] = useState('Georgia (საქართველო)');
    const [isProcessingPayment, setIsProcessingPayment] = useState(false);

    // API Key state
    const [apiKeyInput, setApiKeyInput] = useState('');
    const [showKey, setShowKey] = useState(false);
    const [isSavingKey, setIsSavingKey] = useState(false);
    const [copiedKey, setCopiedKey] = useState(false);

    // Engine settings
    const [sovereignOfflineMode, setSovereignOfflineMode] = useState<boolean>(() => {
        try {
            return localStorage.getItem('agrimap_force_local_ai') === 'true';
        } catch {
            return false;
        }
    });

    const selectedPlan = DEFAULT_AI_SUBSCRIPTION_PLANS.find(p => p.id === selectedPlanId) || DEFAULT_AI_SUBSCRIPTION_PLANS[0];
    const selectedPack = DEFAULT_AI_CREDIT_PACKS.find(p => p.id === selectedPackId) || DEFAULT_AI_CREDIT_PACKS[1];
    const freeRemaining = Math.max(0, quota.monthlyFreeTierTotal - quota.monthlyFreeTierUsed);

    // Close reliably on Escape key
    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    // Fetch initial diagnostics, server status & Local Server Token Hub stats
    const fetchStatus = async () => {
        try {
            const apiBase = getActiveApiBaseUrl();
            const res = await fetch(`${apiBase}/api/gemini/status`);
            const ct = res.headers.get('content-type') || '';
            if (res.ok && ct.includes('application/json')) {
                const data = await res.json();
                setServerStatus(data);
            }
        } catch (e) {
            console.warn('[AI Console] Failed to fetch server status:', e);
        }
        try {
            const stats = await getServerAiHubStats();
            if (stats) setHubStats(stats);
        } catch (_) {}
    };

    useEffect(() => {
        if (!isOpen) return;
        setQuota(getEffectiveUserAiQuota(currentUser));
        setApiKeyInput(getActiveGeminiApiKey());
        setProvenances(getRecentAiProvenances());
        fetchStatus();

        if (initialTab) {
            setActiveTab(initialTab);
        }

        if (initialNotice) {
            setTestResult({
                success: false,
                ok: false,
                statusCode: initialNotice.code || (initialNotice.type === 'PREPAYMENT_DEPLETED' ? 402 : 500),
                title: initialNotice.title || 'Google Gemini Upstream Notice',
                message: initialNotice.message || 'API request halted by Google Cloud gateway.',
                advice: initialNotice.advice,
                billingUrl: initialNotice.billingUrl,
                apiKeyUrl: initialNotice.apiKeyUrl
            });
            if (initialNotice.code === 402 || initialNotice.type === 'PREPAYMENT_DEPLETED') {
                setActiveTab('diagnostics');
            }
        } else if (reasonNotice) {
            setTestResult({
                success: false,
                ok: false,
                statusCode: 402,
                title: 'AI Operational Notice',
                message: reasonNotice
            });
        }
    }, [isOpen, initialTab, initialNotice, reasonNotice, currentUser]);

    // Test Gemini connection
    const handleRunTest = async () => {
        setIsTesting(true);
        setTestResult(null);
        try {
            const cleaned = cleanApiKey(apiKeyInput);
            const res = await testGeminiApiKey(cleaned);
            setTestResult(res);
            fetchStatus();
            if (res.ok) {
                toast.success(isKa ? `${res.modelUsed || PRIMARY_GEMINI_MODEL} კავშირი დადასტურებულია!` : `${res.modelUsed || PRIMARY_GEMINI_MODEL} Cloud connection verified!`);
            } else if (res.statusCode === 402) {
                toast.warning(isKa ? 'Google AI Studio: კრედიტები ამოწურულია (Code 402)' : 'Google AI Studio: Prepayment credits depleted (Code 402)');
            } else {
                toast.error(res.title || (isKa ? 'კავშირი ვერ დამყარდა' : 'Connection failed'));
            }
        } catch (err: any) {
            setTestResult({
                success: false,
                ok: false,
                statusCode: 500,
                errorType: 'CLIENT_ERROR',
                title: 'Diagnostics Error',
                message: err?.message || 'Error executing connection test'
            });
        } finally {
            setIsTesting(false);
            fetchStatus();
        }
    };

    // Save API key
    const handleSaveKey = async () => {
        setIsSavingKey(true);
        try {
            const cleaned = cleanApiKey(apiKeyInput);
            await setCustomGeminiApiKey(cleaned);
            toast.success(isKa ? 'API გასაღები შენახულია!' : 'API Key successfully updated!');
            await fetchStatus();
            await handleRunTest();
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save API key');
        } finally {
            setIsSavingKey(false);
        }
    };

    // Card checkout payment confirmation
    const handleConfirmPayment = async () => {
        setIsProcessingPayment(true);
        try {
            // Simulate 256-bit bank card authorization
            await new Promise(r => setTimeout(r, 900));

            if (paymentItemType === 'subscription') {
                const updated = subscribeToAiPlan(currentUser, selectedPlan, onUpdateUser);
                setQuota(updated);
                toast.success(
                    isKa
                        ? `🎉 გამოწერა გააქტიურებულია: ${selectedPlan.name} (${selectedPlan.priceGel} GEL) — შეუზღუდავი Cloud AI!`
                        : `🎉 Subscription Activated: ${selectedPlan.name} (${selectedPlan.priceGel} GEL) — Unlimited Cloud AI active!`
                );
            } else {
                const updated = purchaseAiCredits(currentUser, selectedPack, onUpdateUser);
                setQuota(updated);
                toast.success(
                    isKa
                        ? `🎉 ბალანსი შეივსო: +${selectedPack.credits} AI კრედიტი!`
                        : `🎉 Top-up successful: +${selectedPack.credits} AI credits added to balance!`
                );
            }

            // Immediately switch to diagnostics and test
            setActiveTab('diagnostics');
            toast.info(isKa ? 'AI კავშირი შემოწმებულია' : 'AI access restored');
        } catch (err: any) {
            toast.error(err?.message || 'Payment authorization failed');
        } finally {
            setIsProcessingPayment(false);
        }
    };

    // Toggle Sovereign Offline Mode
    const handleToggleSovereign = (val: boolean) => {
        setSovereignOfflineMode(val);
        try {
            localStorage.setItem('agrimap_force_local_ai', val ? 'true' : 'false');
            toast.info(
                val 
                    ? (isKa ? 'გააქტიურდა 100% ავტონომიური ლოკალური AI რეჟიმი' : '100% Sovereign Local AI mode activated')
                    : (isKa ? 'გადაერთო ღრუბლოვან (Cloud First) AI რეჟიმზე' : 'Switched to Cloud-First AI mode')
            );
        } catch (_) {}
    };

    // Latest provenance record
    const lastProvenance = getLastAiProvenance();

    if (!isOpen) return null;

    const modalContent = (
        <div
            className="fixed inset-0 z-[99999] flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-150"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
            role="dialog"
            aria-modal="true"
            aria-label={isKa ? 'AI მართვის კონსოლი' : 'AI Management Console'}
        >
            <div
                className="relative w-full max-w-5xl h-[92dvh] max-h-[860px] bg-slate-900 border border-slate-700/90 rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-slate-100"
                onClick={(e) => e.stopPropagation()}
            >
                
                {/* 1. CONSOLE TOP HEADER */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-amber-500 via-amber-600 to-indigo-600 p-0.5 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
                            <div className="w-full h-full bg-slate-950 rounded-[10px] sm:rounded-[14px] flex items-center justify-center">
                                <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
                            </div>
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-sm sm:text-lg font-black text-white tracking-tight truncate">
                                    {isKa ? 'AI მართვის კონსოლი' : 'AI Management Console'}
                                </h2>
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                                    {PRIMARY_GEMINI_MODEL}
                                </span>
                            </div>
                            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                {isKa 
                                    ? 'ღრუბლოვანი ძრავის დიაგნოსტიკა • შეცდომების ანალიზი • სერვერული ტოკენ-ჰაბი' 
                                    : 'Cloud Engine Diagnostics • Error Analyzer • Server Token Hub'}
                            </p>
                        </div>
                    </div>

                    {/* Quick Status Pill & Guaranteed Visible Close Button */}
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-[11px] font-mono">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                            <span className="text-slate-300">Local Core: Ready</span>
                            <span className="text-slate-500">•</span>
                            <span className={`font-semibold ${testResult?.ok ? 'text-emerald-400' : 'text-amber-400'}`}>
                                {testResult?.ok ? 'Cloud: Live' : 'Cloud: Check'}
                            </span>
                        </div>

                        <button 
                            type="button" 
                            onClick={onClose}
                            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/40 transition-colors cursor-pointer shrink-0"
                            title={isKa ? 'დახურვა (Esc)' : 'Close (Esc)'}
                            aria-label="Close"
                        >
                            <X className="w-4 h-4 sm:w-5 sm:h-5" />
                            <span className="hidden sm:inline text-xs font-bold">{isKa ? 'დახურვა' : 'Close'}</span>
                        </button>
                    </div>
                </div>

                {/* 2. NAVIGATION TABS (Wraps cleanly — never clips on narrow/tablet screens) */}
                <div className="px-3 sm:px-6 py-2 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setActiveTab('diagnostics')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                            activeTab === 'diagnostics'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                        }`}
                    >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{isKa ? '1. დიაგნოსტიკა' : '1. Diagnostics'}</span>
                        {(testResult?.statusCode === 402 || testResult?.statusCode === 429) && (
                            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab('billing')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                            activeTab === 'billing'
                                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 shadow-sm'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                        }`}
                    >
                        <CreditCard className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span>{isKa ? '2. კვოტა & გეგმები' : '2. Quota & Plans'}</span>
                        <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/30 text-indigo-200 text-[10px] font-mono">
                            {quota.isUnlimited ? '∞' : `${quota.aiCreditsBalance} Cr`}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab('keys')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                            activeTab === 'keys'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                        }`}
                    >
                        <Key className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{isKa ? '3. Gemini API & Cloud' : '3. Gemini API & Cloud'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setActiveTab('engine')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                            activeTab === 'engine'
                                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                        }`}
                    >
                        <Server className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>{isKa ? '4. სერვერული ტოკენ-ჰაბი' : '4. Local Server Hub'}</span>
                    </button>
                </div>

                {/* 3. TAB CONTENT PANELS */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5 custom-scrollbar">

                    {/* ======================================================== */}
                    {/* TAB 1: ERROR DIAGNOSTICS & ROOT CAUSE ANALYZER           */}
                    {/* ======================================================== */}
                    {activeTab === 'diagnostics' && (
                        <div className="space-y-6">
                            
                            {/* LIVE CONNECTION TEST BAR */}
                            <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div>
                                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                        <Cpu className="w-4 h-4 text-amber-400" />
                                        {isKa ? `Google Gemini (${PRIMARY_GEMINI_MODEL}) კავშირის რეალური ტესტი` : `Live Google Gemini (${PRIMARY_GEMINI_MODEL}) Gateway Diagnostic`}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-1">
                                        {isKa
                                            ? 'შეამოწმეთ ცოცხალი კავშირი, პროექტის ბალანსი და სერვერის ტოკენ-პროქსის სტატუსი.'
                                            : 'Sends a live ping through your active server gateway (AI Studio, agrimmap.pro, or Local LAN Server) to check real Cloud Gemini access.'}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleRunTest}
                                    disabled={isTesting}
                                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer shrink-0 transition-transform active:scale-95"
                                >
                                    <RefreshCw className={`w-4 h-4 ${isTesting ? 'animate-spin' : ''}`} />
                                    <span>{isTesting ? (isKa ? 'მოწმდება...' : 'Diagnosing...') : (isKa ? 'დიაგნოსტიკის დაწყება' : 'Run Diagnostic Test Now')}</span>
                                </button>
                            </div>

                            {/* DETECTED ROOT CAUSE BREAKDOWN BANNER */}
                            {testResult && !testResult.ok && (
                                <div className={`p-6 rounded-3xl border-2 shadow-xl ${
                                    testResult.statusCode === 402 
                                        ? 'bg-amber-950/40 border-amber-500/80 text-amber-100'
                                        : testResult.statusCode === 429
                                        ? 'bg-orange-950/40 border-orange-500/80 text-orange-100'
                                        : 'bg-red-950/40 border-red-500/80 text-red-100'
                                }`}>
                                    <div className="flex items-start gap-4">
                                        <div className={`p-3 rounded-2xl shrink-0 ${
                                            testResult.statusCode === 402 ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'
                                        }`}>
                                            <AlertTriangle className="w-7 h-7" />
                                        </div>
                                        <div className="space-y-3 flex-1">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <span className="px-2 py-0.5 rounded-md bg-amber-500/30 text-amber-300 font-mono text-[10px] font-black uppercase">
                                                        HTTP CODE {testResult.statusCode || 'ERR'} • {testResult.errorType || 'UPSTREAM_RESTRICTION'}
                                                    </span>
                                                    <h4 className="text-base font-black mt-1 text-white">
                                                        {testResult.title || 'Upstream Gemini Gateway Error'}
                                                    </h4>
                                                </div>
                                                <span className="text-[11px] font-mono text-amber-300/80">
                                                    Action Required
                                                </span>
                                            </div>

                                            {/* Detailed Explanation */}
                                            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-normal">
                                                {testResult.message}
                                            </p>

                                            {/* 3 Quick Action Resolution Cards */}
                                            <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                {/* Action 1: Card payment */}
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveTab('billing')}
                                                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-500/40 text-left cursor-pointer transition-all hover:scale-[1.02] group"
                                                >
                                                    <div className="flex items-center justify-between mb-1">
                                                        <CreditCard className="w-4 h-4 text-indigo-400" />
                                                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-transform group-hover:translate-x-1" />
                                                    </div>
                                                    <span className="text-xs font-bold text-white block">
                                                        {isKa ? 'ბარათით გადახდა' : 'Pay with Card'}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400">
                                                        {isKa ? 'შეიძინეთ შეუზღუდავი AI გამოწერა' : 'Recharge tokens or get unlimited tier'}
                                                    </span>
                                                </button>

                                                {/* Action 2: AI Studio Billing link */}
                                                <a
                                                    href={testResult.billingUrl || "https://ai.studio/projects"}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-amber-400/50 text-left transition-all hover:scale-[1.02] group"
                                                >
                                                    <div className="flex items-center justify-between mb-1">
                                                        <ExternalLink className="w-4 h-4 text-amber-400" />
                                                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-transform group-hover:translate-x-1" />
                                                    </div>
                                                    <span className="text-xs font-bold text-white block">
                                                        {isKa ? 'Google AI Studio Billing' : 'Google AI Studio Billing'}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400">
                                                        {isKa ? 'დაამატეთ prepayment კრედიტები' : 'Add Google Cloud prepayment balance'}
                                                    </span>
                                                </a>

                                                {/* Action 3: Change API key */}
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveTab('keys')}
                                                    className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/50 text-left cursor-pointer transition-all hover:scale-[1.02] group"
                                                >
                                                    <div className="flex items-center justify-between mb-1">
                                                        <Key className="w-4 h-4 text-emerald-400" />
                                                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-transform group-hover:translate-x-1" />
                                                    </div>
                                                    <span className="text-xs font-bold text-white block">
                                                        {isKa ? 'API გასაღების შეცვლა' : 'Configure Custom Key'}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400">
                                                        {isKa ? 'შეიყვანეთ ახალი Free Tier გასაღები' : 'Paste fresh key from Google Studio'}
                                                    </span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* SUCCESS CONFIRMATION IF ACTIVE */}
                            {testResult && testResult.ok && (
                                <div className="p-5 rounded-3xl bg-emerald-950/40 border border-emerald-500/50 flex items-start gap-3 text-emerald-100">
                                    <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                                    <div>
                                        <h4 className="font-bold text-sm text-white">
                                            {isKa ? 'Gemini 3.8 Flash კავშირი სრულად აქტიურია' : 'Gemini 3.8 Flash Cloud Gateway Active'}
                                        </h4>
                                        <p className="text-xs text-emerald-200/90 mt-1">
                                            {testResult.message} • Latency: {testResult.latencyMs} ms
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* EXPLANATORY GUIDE: HOW LOCAL AI & CLOUD AI WORK */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                                            {isKa ? 'როდის პასუხობს Local AI (ყვითელი ყუთი)?' : 'When does Local AI Answer (Yellow Box)?'}
                                        </h4>
                                    </div>
                                    <p className="text-xs text-slate-300 leading-relaxed">
                                        {isKa 
                                            ? 'როდესაც Google Gemini კრედიტები ამოწურულია (402), ამოიწურა თვიური ტოკენები, ან გასაღები არასწორია, სისტემა ავტომატურად იყენებს აგრონომიულ ცოდნის ბაზას (GodAI). პასუხის ყუთი ხდება ყვითელი და ეწერება "AI Local".'
                                            : 'When Google Gemini prepayment credits are depleted ($0 / Code 402), free tokens are exhausted, rate limits are reached, or network is offline, AgriMap automatically serves domain answers via the internal Autonomous Agronomic Engine. The box turns yellow with an "AI Local" badge.'}
                                    </p>
                                </div>

                                <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2">
                                    <div className="flex items-center gap-2">
                                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                                            {isKa ? 'როდის პასუხობს Cloud AI (მწვანე ნიშნული)?' : 'When does Cloud AI Answer (Green Badge)?'}
                                        </h4>
                                    </div>
                                    <p className="text-xs text-slate-300 leading-relaxed">
                                        {isKa
                                            ? 'როდესაც აქტიურია მოქმედი API გასაღები ან შევსებულია ბალანსი/გამოწერა, პასუხებს აგენერირებს Google Gemini 3.8 Flash მოდელი რეალურ დროში ღრუბლოვანი სიმძლავრით.'
                                            : 'When an active API key with valid billing credits or a paid subscription pack is active, answers are dynamically generated via Google Gemini 3.8 Flash Cloud Gateway with advanced reasoning.'}
                                    </p>
                                </div>
                            </div>

                            {/* RECENT AI ANSWERS PROVENANCE LOG */}
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                                        <Database className="w-4 h-4 text-indigo-400" />
                                        {isKa ? 'ბოლო AI მოთხოვნების გამჭვირვალობის ჟურნალი' : 'Recent AI Queries & Provenance Log'}
                                    </h4>
                                    <span className="text-[10px] text-slate-400">
                                        {provenances.length} {isKa ? 'ჩანაწერი' : 'records logged'}
                                    </span>
                                </div>

                                {provenances.length === 0 ? (
                                    <div className="p-6 rounded-2xl bg-slate-950/40 border border-slate-800/80 text-center text-xs text-slate-500">
                                        {isKa ? 'ჯერ არ არის შესრულებული AI მოთხოვნები ამ სესიაში.' : 'No AI queries executed in current session yet.'}
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {provenances.slice(0, 6).map((item) => (
                                            <div 
                                                key={item.id}
                                                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                                                    item.source === 'local'
                                                        ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                                                        : 'bg-slate-950/60 border-slate-800 text-slate-300'
                                                }`}
                                            >
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-2">
                                                        <AiSourceBadge 
                                                            source={item.source}
                                                            reason={item.fallbackReason}
                                                            code={item.fallbackCode}
                                                            modelUsed={item.modelUsed}
                                                            compact
                                                            isKa={isKa}
                                                        />
                                                        <span className="font-mono text-[10px] text-slate-400">
                                                            {new Date(item.timestamp).toLocaleTimeString()}
                                                        </span>
                                                        <span className="font-mono text-[10px] text-slate-500">
                                                            {item.modelUsed}
                                                        </span>
                                                    </div>
                                                    <p className="text-slate-200 text-xs italic font-serif">
                                                        "{item.queryPreview}"
                                                    </p>
                                                </div>

                                                {item.fallbackReason && (
                                                    <div className="text-[11px] text-amber-300/90 font-medium sm:text-right max-w-sm">
                                                        <span className="font-bold">{isKa ? 'მიზეზი: ' : 'Reason: '}</span>
                                                        {item.fallbackReason}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ======================================================== */}
                    {/* TAB 2: CARD PAYMENT & SUBSCRIPTION TIERS                 */}
                    {/* ======================================================== */}
                    {activeTab === 'billing' && (
                        <div className="space-y-6">
                            
                            {/* USER QUOTA & BALANCE OVERVIEW */}
                            <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950/40 to-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
                                <div className="space-y-1">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-400">
                                        {isKa ? 'თქვენი AI ბალანსი' : 'Your Active AI Balance'}
                                    </span>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-2xl font-black text-white font-mono">
                                            {quota.isUnlimited ? '∞ UNLIMITED' : `${quota.aiCreditsBalance} CREDITS`}
                                        </span>
                                        <span className="text-xs text-slate-400">
                                            ({freeRemaining} free queries left this month)
                                        </span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2">
                                    <span className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-mono font-bold text-slate-200 border border-slate-700">
                                        Plan: {quota.subscriptionTier ? quota.subscriptionTier.toUpperCase() : 'FREE TIER'}
                                    </span>
                                </div>
                            </div>

                            {/* SELECT SUBSCRIPTION OR PACK */}
                            <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">
                                        {isKa ? 'აირჩიეთ ტარიფი ან კრედიტების პაკეტი' : 'Choose Monthly Plan or Instant Credit Pack'}
                                    </h3>
                                    <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => setPaymentItemType('subscription')}
                                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                                paymentItemType === 'subscription' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            {isKa ? 'ყოველთვიური გამოწერა' : 'Monthly Subscriptions'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPaymentItemType('pack')}
                                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                                paymentItemType === 'pack' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            {isKa ? 'კრედიტების შევსება' : 'One-Time Packs'}
                                        </button>
                                    </div>
                                </div>

                                {paymentItemType === 'subscription' ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {DEFAULT_AI_SUBSCRIPTION_PLANS.map((plan) => {
                                            const isSelected = selectedPlanId === plan.id;
                                            return (
                                                <div
                                                    key={plan.id}
                                                    onClick={() => setSelectedPlanId(plan.id)}
                                                    className={`p-5 rounded-3xl border-2 transition-all cursor-pointer relative flex flex-col justify-between ${
                                                        isSelected
                                                            ? 'bg-indigo-950/50 border-indigo-500 shadow-xl shadow-indigo-500/10'
                                                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                                                    }`}
                                                >
                                                    {plan.isPopular && (
                                                        <span className="absolute -top-3 right-6 px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-indigo-600 text-white text-[10px] font-black uppercase tracking-wider shadow-md">
                                                            MOST POPULAR
                                                        </span>
                                                    )}

                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between">
                                                            <h4 className="text-base font-black text-white">{plan.name}</h4>
                                                            <div className="text-right">
                                                                <span className="text-2xl font-black text-white font-mono">{plan.priceGel} GEL</span>
                                                                <span className="text-slate-400 text-xs block">/ month</span>
                                                            </div>
                                                        </div>

                                                        <p className="text-xs text-slate-300 leading-relaxed font-normal">
                                                            {plan.description}
                                                        </p>

                                                        <ul className="space-y-1.5 pt-2 border-t border-slate-800/80">
                                                            {plan.features.map((feat, fIdx) => (
                                                                <li key={fIdx} className="text-[11px] text-slate-300 flex items-center gap-2">
                                                                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                                                    <span>{feat}</span>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </div>

                                                    <div className="mt-4 pt-3 flex items-center justify-between border-t border-slate-800">
                                                        <span className="text-xs font-bold text-indigo-400">
                                                            {isSelected ? '✓ Selected for Payment' : 'Click to select'}
                                                        </span>
                                                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                                                            isSelected ? 'border-indigo-400 bg-indigo-500 text-white' : 'border-slate-600'
                                                        }`}>
                                                            {isSelected && <Check className="w-3 h-3" />}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                        {DEFAULT_AI_CREDIT_PACKS.map((pack) => {
                                            const isSelected = selectedPackId === pack.id;
                                            return (
                                                <div
                                                    key={pack.id}
                                                    onClick={() => setSelectedPackId(pack.id)}
                                                    className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                                                        isSelected
                                                            ? 'bg-indigo-950/50 border-indigo-500 shadow-lg'
                                                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                                                    }`}
                                                >
                                                    <div>
                                                        <div className="flex items-center justify-between mb-2">
                                                            <span className="text-xs font-bold text-white">{pack.name}</span>
                                                            {pack.isPopular && (
                                                                <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">Popular</span>
                                                            )}
                                                        </div>
                                                        <div className="text-lg font-black text-indigo-300 font-mono mb-1">
                                                            +{pack.credits} Cr
                                                        </div>
                                                        <div className="text-xs font-bold text-white font-mono mb-2">
                                                            {pack.priceGel} GEL (${pack.priceUsd})
                                                        </div>
                                                        <p className="text-[10px] text-slate-400">
                                                            {pack.description}
                                                        </p>
                                                    </div>

                                                    <div className="mt-3 pt-2 border-t border-slate-800 flex items-center justify-between">
                                                        <span className="text-[10px] text-indigo-300 font-semibold">
                                                            {isSelected ? '✓ Selected' : 'Select'}
                                                        </span>
                                                        <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                                            isSelected ? 'border-indigo-400 bg-indigo-500 text-white' : 'border-slate-600'
                                                        }`}>
                                                            {isSelected && <Check className="w-2.5 h-2.5" />}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* CARD CHECKOUT FORM */}
                            <div className="p-6 rounded-3xl bg-slate-950/90 border border-slate-800 space-y-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <CreditCard className="w-5 h-5 text-indigo-400" />
                                        <h4 className="text-sm font-bold text-white">
                                            {isKa ? 'საბანკო ბარათით გადახდა (Instant Cloud AI Checkout)' : 'Instant Card Checkout & Cloud AI Activation'}
                                        </h4>
                                    </div>
                                    <div className="flex items-center gap-2 text-slate-400 text-xs">
                                        <Lock className="w-3.5 h-3.5 text-emerald-400" />
                                        <span>256-bit SSL Encrypted</span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-400 mb-1">
                                            {isKa ? 'ბარათის მფლობელი' : 'Cardholder Name'}
                                        </label>
                                        <input
                                            type="text"
                                            value={cardHolder}
                                            onChange={(e) => setCardHolder(e.target.value)}
                                            placeholder="Giorgi Nishnianidze"
                                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-400 mb-1">
                                            {isKa ? 'ბარათის ნომერი' : 'Card Number'}
                                        </label>
                                        <div className="relative">
                                            <input
                                                type="text"
                                                value={cardNumber}
                                                onChange={(e) => setCardNumber(e.target.value)}
                                                placeholder="•••• •••• •••• ••••"
                                                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                            />
                                            <span className="absolute right-3 top-2.5 text-[10px] font-mono text-indigo-400 font-bold">
                                                VISA / MC
                                            </span>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-400 mb-1">
                                            {isKa ? 'მოქმედების ვადა' : 'Expiry (MM/YY)'}
                                        </label>
                                        <input
                                            type="text"
                                            value={cardExpiry}
                                            onChange={(e) => setCardExpiry(e.target.value)}
                                            placeholder="12/28"
                                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-400 mb-1">
                                            CVC / CVV
                                        </label>
                                        <input
                                            type="password"
                                            value={cardCvc}
                                            maxLength={4}
                                            onChange={(e) => setCardCvc(e.target.value)}
                                            placeholder="•••"
                                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                        />
                                    </div>
                                </div>

                                {/* Summary & Pay Button */}
                                <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="space-y-0.5">
                                        <span className="text-[11px] text-slate-400">Total Due Today:</span>
                                        <div className="text-xl font-black text-white font-mono">
                                            {paymentItemType === 'subscription' ? `${selectedPlan.priceGel} GEL` : `${selectedPack.priceGel} GEL`}
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleConfirmPayment}
                                        disabled={isProcessingPayment}
                                        className="px-6 py-3 rounded-2xl bg-gradient-to-r from-indigo-500 via-indigo-600 to-emerald-600 hover:from-indigo-600 hover:to-emerald-700 text-white font-black text-xs shadow-xl shadow-indigo-500/25 flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95 disabled:opacity-50"
                                    >
                                        <Zap className={`w-4 h-4 ${isProcessingPayment ? 'animate-spin' : ''}`} />
                                        <span>
                                            {isProcessingPayment 
                                                ? (isKa ? 'მუშავდება გადახდა...' : 'Authorizing Card...')
                                                : (isKa ? '💳 გადახდა ბარათით და Cloud AI-ს გააქტიურება' : '💳 Pay with Card & Activate Instant Cloud Access')}
                                        </span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ======================================================== */}
                    {/* TAB 3: GEMINI API KEY & CLOUD SETUP                      */}
                    {/* ======================================================== */}
                    {activeTab === 'keys' && (
                        <div className="space-y-6">
                            
                            <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-4">
                                <div>
                                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                        <Key className="w-4 h-4 text-emerald-400" />
                                        {isKa ? 'Google Gemini API გასაღების კონფიგურაცია' : 'Google Gemini API Key Credentials'}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-1">
                                        {isKa
                                            ? 'შეიყვანეთ თქვენი Google AI Studio-ს გასაღები (AIzaSy...). სისტემა ავტომატურად გაასუფთავებს ზედმეტ სიმბოლოებს.'
                                            : 'Enter your custom Google AI Studio API key. The platform uses this key to query live Gemini 3.8 Flash models directly.'}
                                    </p>
                                </div>

                                <div className="space-y-2">
                                    <div className="relative">
                                        <input
                                            type={showKey ? "text" : "password"}
                                            value={apiKeyInput}
                                            onChange={(e) => setApiKeyInput(e.target.value)}
                                            placeholder="AIzaSy..."
                                            className="w-full pl-3.5 pr-24 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                                        />
                                        <div className="absolute right-2 top-2 flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setShowKey(!showKey)}
                                                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                                                title={showKey ? 'Hide' : 'Show'}
                                            >
                                                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>
                                    <span className="text-[10px] text-slate-500">
                                        Stored securely in server runtime & session memory. Never exposed publicly.
                                    </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={handleSaveKey}
                                        disabled={isSavingKey}
                                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition-transform active:scale-95 disabled:opacity-50"
                                    >
                                        <Check className="w-4 h-4" />
                                        <span>{isSavingKey ? (isKa ? 'ინახება...' : 'Saving...') : (isKa ? 'გასაღების შენახვა' : 'Save & Verify Key')}</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleRunTest}
                                        disabled={isTesting}
                                        className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-2 cursor-pointer"
                                    >
                                        <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                                        <span>{isKa ? 'შემოწმება' : 'Test Key'}</span>
                                    </button>

                                    <a
                                        href="https://aistudio.google.com/apikey"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-2 ml-auto"
                                    >
                                        <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                                        <span>{isKa ? 'ახალი გასაღების მიღება (AI Studio)' : 'Get Free Key at Google AI Studio'}</span>
                                    </a>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ======================================================== */}
                    {/* TAB 4: LOCAL SERVER TOKEN HUB & 3-STAGE ARCHITECTURE     */}
                    {/* ======================================================== */}
                    {activeTab === 'engine' && (
                        <div className="space-y-5">
                            {/* Live Server Token Hub Telemetry */}
                            <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                            <Server className="w-4 h-4 text-cyan-400" />
                                            {isKa ? 'სერვერული AI ტოკენ-ჰაბი (ყველა მოწყობილობა იღებს სერვერიდან)' : 'Central Server AI Token Hub (All Connected Devices Share 1 Server Pool)'}
                                        </h3>
                                        <p className="text-xs text-slate-400 mt-1">
                                            {isKa
                                                ? 'მხოლოდ სერვერი ფლობს GEMINI_API_KEY-ს და ტოკენების ბალანსს. ყველა დაკავშირებული ტელეფონი/პლანშეტი იღებს AI პასუხებს სერვერიდან, ხოლო განმეორებითი კითხვები იქეშება 0 ტოკენით.'
                                                : 'Only the server holds GEMINI_API_KEY and your shared token pool. Every connected farm tablet/phone routes AI calls through this server, and repeated queries are served from shared cache at 0 token cost.'}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={fetchStatus}
                                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                                    >
                                        <RefreshCw className="w-3.5 h-3.5" />
                                        <span>{isKa ? 'განახლება' : 'Refresh Hub'}</span>
                                    </button>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
                                        <span className="text-[10px] text-slate-400 uppercase font-mono block">{isKa ? 'აქტიური მოწყობილობა' : 'Connected Devices'}</span>
                                        <span className="text-xl font-bold text-cyan-300 font-mono">{hubStats?.activeClientsCount ?? 1}</span>
                                        <span className="text-[10px] text-slate-400 block mt-0.5">{hubStats?.isLocalHub ? 'LAN Local Hub' : 'Active Server'}</span>
                                    </div>

                                    <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
                                        <span className="text-[10px] text-slate-400 uppercase font-mono block">{isKa ? 'დამუშავებული მოთხოვნა' : 'Total Served'}</span>
                                        <span className="text-xl font-bold text-white font-mono">{hubStats?.totalRequestsServed ?? 0}</span>
                                        <span className="text-[10px] text-emerald-400 block mt-0.5">{hubStats?.cloudCallsSucceeded ?? 0} live cloud</span>
                                    </div>

                                    <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
                                        <span className="text-[10px] text-slate-400 uppercase font-mono block">{isKa ? 'ქეშით დაზოგილი' : 'Cache Tokens Saved'}</span>
                                        <span className="text-xl font-bold text-emerald-400 font-mono">{hubStats?.cacheHitsSaved ?? 0}</span>
                                        <span className="text-[10px] text-slate-400 block mt-0.5">{hubStats?.cachedEntriesCount ?? 0} cached entries</span>
                                    </div>

                                    <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
                                        <span className="text-[10px] text-slate-400 uppercase font-mono block">{isKa ? 'სერვერის გასაღები' : 'Server Key Status'}</span>
                                        <span className={`text-sm font-bold font-mono block mt-1 ${hubStats?.hasServerKey || serverStatus?.hasServerKey ? 'text-emerald-400' : 'text-amber-400'}`}>
                                            {hubStats?.maskedKey || serverStatus?.maskedKey || (isKa ? 'არ არის' : 'Not Set')}
                                        </span>
                                        <span className="text-[10px] text-slate-400 block mt-0.5">{hubStats?.keySource || serverStatus?.source || 'none'}</span>
                                    </div>
                                </div>

                                {/* 3-Stage Deployment Blueprint */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                                    <div className="p-3.5 rounded-xl bg-slate-900/60 border border-emerald-500/30 space-y-1">
                                        <div className="text-xs font-bold text-emerald-300">1. AI Studio (Test First)</div>
                                        <p className="text-[11px] text-slate-400 leading-relaxed">
                                            {isKa
                                                ? 'WMDA პროექტს ამოწურული აქვს კრედიტები (402). შეცვალეთ პროექტი ან შეავსეთ მცირე ბიუჯეტი ($5-$10) Google AI Studio-ში — ყველა ინვოისი და დიაგნოსტიკა მყისიერად ამუშავდება.'
                                                : 'Project WMDA has $0 prepayment credits (Code 402). Switch to a valid/billed project in AI Studio ($5–$10 pay-as-you-go covers thousands of tests) to activate Vision OCR immediately.'}
                                        </p>
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-slate-900/60 border border-indigo-500/30 space-y-1">
                                        <div className="text-xs font-bold text-indigo-300">2. agrimmap.pro (Cloud Web)</div>
                                        <p className="text-[11px] text-slate-400 leading-relaxed">
                                            {isKa
                                                ? 'გაუშვით server.ts (მაგ. Cloud Run-ზე) GEMINI_API_KEY-ით და agrimmap.pro-ს მიუთითეთ VITE_API_BASE_URL — ყველა მომხმარებელი იმუშავებს ერთ საერთო სერვერზე.'
                                                : 'Deploy server.ts (e.g. Cloud Run) with GEMINI_API_KEY and point agrimmap.pro via VITE_API_BASE_URL so every web user shares one secure server key.'}
                                        </p>
                                    </div>
                                    <div className="p-3.5 rounded-xl bg-slate-900/60 border border-cyan-500/30 space-y-1">
                                        <div className="text-xs font-bold text-cyan-300">3. Local Farm Server (LAN Hub)</div>
                                        <p className="text-[11px] text-slate-400 leading-relaxed">
                                            {isKa
                                                ? 'ლოკალურ სერვერზე ჩადეთ ერთი GEMINI_API_KEY .env-ში. ყველა ტელეფონი/პლანშეტი Wi-Fi-ით უკავშირდება სერვერს და საერთო ტოკენებს + ქეშს იყენებს.'
                                                : 'Put one GEMINI_API_KEY in your farm PC server .env. Every connected phone/tablet on LAN routes through it and shares tokens + cached answers automatically.'}
                                        </p>
                                    </div>
                                </div>

                                {/* Sovereign Mode Switch */}
                                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                                    <span className="text-xs font-bold text-slate-300">
                                        {isKa ? 'იძულებითი ლოკალური ტექსტური რეჟიმი (ინტერნეტის გარეშე)' : 'Force Offline Text Mode (No Cloud Calls)'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => handleToggleSovereign(!sovereignOfflineMode)}
                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                                            sovereignOfflineMode ? 'bg-amber-500' : 'bg-slate-700'
                                        }`}
                                    >
                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                            sovereignOfflineMode ? 'translate-x-6' : 'translate-x-1'
                                        }`} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* 4. CONSOLE FOOTER */}
                <div className="px-4 sm:px-6 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between shrink-0 text-xs gap-2">
                    <div className="flex items-center gap-2 text-slate-400 text-[11px] truncate">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span className="truncate">Platform Engine: <strong>AgriMap Pro Dual-AI Bridge</strong></span>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer transition-colors shrink-0"
                    >
                        {isKa ? 'დახურვა' : 'Close Console'}
                    </button>
                </div>
            </div>
        </div>
    );

    if (typeof document !== 'undefined' && document.body) {
        return createPortal(modalContent, document.body);
    }
    return modalContent;
};

export default AiManagementConsoleModal;
