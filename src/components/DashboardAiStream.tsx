import React, { useState, useMemo, useEffect } from 'react';
import {
    AiAnomalyAlert,
    AiAnalysisReport,
    AiAnalysisScheduleConfig,
    AnalysisIntervalCadence,
    AnalysisModuleScope,
    WorkAssignment,
    HarvestEvent,
    HarvestEntry,
    Employee,
    User,
    Organization,
    ForumPost,
} from '../types';
import {
    SparklesIcon,
    ArrowTrendingUpIcon,
    CheckIcon,
    CalendarDaysIcon,
    BeakerIcon,
    BriefcaseIcon,
    ChevronDownIcon,
    ChevronUpIcon,
    ArrowPathIcon,
    WrenchScrewdriverIcon,
    ChartBarIcon,
    UsersIcon,
    AlertTriangleIcon,
} from './Icons';
import { useLanguage } from '../contexts/LanguageContext';
import { computeProactiveStaffingPlan } from '../services/communicatorAiService';
import {
    ANALYSIS_MODULE_LABELS,
    computeReportFreshness,
} from '../services/crossModuleAnalysisService';
import { SacredGeometryCardOverlay } from './common/SacredGeometryVisuals';

interface DashboardAiStreamProps {
    anomalies: AiAnomalyAlert[];
    latestReport: AiAnalysisReport | null;
    config: AiAnalysisScheduleConfig;
    onOpenAiHub: (initialMode?: 'scheduled' | 'interval' | 'on_demand', preselectedModule?: AnalysisModuleScope) => void;
    onRefreshAnalysis: () => void;
    isLoading?: boolean;
    workAssignments?: WorkAssignment[];
    harvestEvents?: HarvestEvent[];
    harvestEntries?: HarvestEntry[];
    employees?: Employee[];
    allUsers?: User[];
    organizations?: Organization[];
    forumPosts?: ForumPost[];
    activeOrgId?: string | null;
    onNavigateMode?: (mode: string) => void;
}

const formatCadenceLabel = (cadence: AnalysisIntervalCadence | undefined, isKa: boolean): string => {
    switch (cadence) {
        case 'weekly':
            return isKa ? 'ყოველკვირეული' : 'Weekly';
        case 'monthly':
            return isKa ? 'ყოველთვიური' : 'Monthly';
        case 'annual':
            return isKa ? 'ყოველწლიური' : 'Annual';
        case 'custom':
            return isKa ? 'ინტერვალით' : 'Custom Range';
        default:
            return isKa ? 'ყოველკვირეული' : 'Weekly';
    }
};

const formatCadenceShort = (cadence: AnalysisIntervalCadence | undefined, isKa: boolean): string => {
    switch (cadence) {
        case 'weekly':
            return isKa ? 'კვირ.' : 'wk';
        case 'monthly':
            return isKa ? 'თვ.' : 'mo';
        case 'annual':
            return isKa ? 'წლ.' : 'yr';
        default:
            return isKa ? 'კვირ.' : 'wk';
    }
};

const formatReportDate = (isoDate: string | null, isKa: boolean): string => {
    if (!isoDate) return isKa ? 'ჯერ არ ჩატარებულა' : 'Not run yet';
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    try {
        return d.toLocaleDateString(isKa ? 'ka-GE' : 'en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return d.toISOString().slice(0, 16).replace('T', ' ');
    }
};

const formatShortDate = (isoDate: string | null, isKa: boolean): string => {
    if (!isoDate) return '—';
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    try {
        return d.toLocaleDateString(isKa ? 'ka-GE' : 'en-GB', {
            day: '2-digit',
            month: 'short',
        });
    } catch {
        return d.toISOString().slice(0, 10);
    }
};

export const DashboardAiStream: React.FC<DashboardAiStreamProps> = ({
    anomalies = [],
    latestReport,
    config,
    onOpenAiHub,
    onRefreshAnalysis,
    isLoading = false,
    workAssignments = [],
    harvestEvents = [],
    harvestEntries = [],
    employees = [],
    allUsers = [],
    organizations = [],
    forumPosts = [],
    activeOrgId = null,
    onNavigateMode,
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [isExpanded, setIsExpanded] = useState(true);
    const [showAllModules, setShowAllModules] = useState(false);
    const [isSummaryExpanded, setIsSummaryExpanded] = useState(false);
    const [nowMs, setNowMs] = useState<number>(() => Date.now());

    // Keep daily aging counter accurate automatically across days / tab wakes
    useEffect(() => {
        const tick = () => setNowMs(Date.now());
        const interval = window.setInterval(tick, 60_000);
        const handleVisibility = () => {
            if (!document.hidden) tick();
        };
        window.addEventListener('focus', tick);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            window.clearInterval(interval);
            window.removeEventListener('focus', tick);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, []);

    const freshness = useMemo(
        () => computeReportFreshness(latestReport, config, nowMs),
        [latestReport, config, nowMs]
    );

    const effectiveAnomalies = useMemo(() => {
        if (latestReport?.anomalies && latestReport.anomalies.length > 0) {
            return latestReport.anomalies;
        }
        return anomalies;
    }, [latestReport, anomalies]);

    const activeAnomalies = effectiveAnomalies.slice(0, 3);

    const analyzedModules: AnalysisModuleScope[] = useMemo(() => {
        if (latestReport?.selectedModules && latestReport.selectedModules.length > 0) {
            return latestReport.selectedModules;
        }
        return config.selectedModules || [];
    }, [latestReport, config.selectedModules]);

    const resolvedModuleCadences = useMemo(() => {
        return {
            ...(config.moduleCadences || {}),
            ...(latestReport?.moduleCadences || {}),
        };
    }, [config.moduleCadences, latestReport?.moduleCadences]);

    const cadenceBreakdownText = useMemo(() => {
        if (!config.isEnabled) {
            return isKa ? 'ხელით გაშვება (განრიგი გამორთულია)' : 'Manual only (Schedule paused)';
        }
        const counts = { weekly: 0, monthly: 0, annual: 0 };
        const mods = config.selectedModules?.length ? config.selectedModules : analyzedModules;
        mods.forEach((m) => {
            const c = config.moduleCadences?.[m] || config.cadence || 'weekly';
            if (c === 'weekly') counts.weekly += 1;
            else if (c === 'monthly') counts.monthly += 1;
            else if (c === 'annual') counts.annual += 1;
        });
        const activeBuckets = [
            counts.weekly > 0 ? (isKa ? `${counts.weekly} ყოველკვირ.` : `${counts.weekly} weekly`) : null,
            counts.monthly > 0 ? (isKa ? `${counts.monthly} ყოველთვ.` : `${counts.monthly} monthly`) : null,
            counts.annual > 0 ? (isKa ? `${counts.annual} წლიური` : `${counts.annual} annual`) : null,
        ].filter(Boolean);

        if (activeBuckets.length <= 1) {
            return `${formatCadenceLabel(config.cadence, isKa)} (${freshness.cadenceDays} ${isKa ? 'დღე' : 'd'})`;
        }
        return activeBuckets.join(' · ');
    }, [config, analyzedModules, freshness.cadenceDays, isKa]);

    const ageLabel = useMemo(() => {
        if (!freshness.hasReport) {
            return isKa ? 'მონაცემი არ არის' : 'No report yet';
        }
        if (freshness.ageDays === 0) {
            return isKa ? '0 დღე · დღევანდელი' : '0 days · Today';
        }
        if (freshness.ageDays === 1) {
            return isKa ? '1 დღის წინ (1 დღის მონაცემი)' : '1 day ago (1 day old)';
        }
        return isKa
            ? `${freshness.ageDays} დღის წინ (${freshness.ageDays} დღის მონაცემი)`
            : `${freshness.ageDays} days ago (${freshness.ageDays} days old)`;
    }, [freshness.hasReport, freshness.ageDays, isKa]);

    const triggerLabel = useMemo(() => {
        if (!latestReport) return isKa ? 'მოლოდინი' : 'Pending';
        switch (latestReport.triggerMode) {
            case 'scheduled':
                return isKa ? 'ავტო-განრიგით' : 'Scheduled';
            case 'interval':
                return latestReport.dateRange
                    ? `${latestReport.dateRange.startDate} → ${latestReport.dateRange.endDate}`
                    : (isKa ? 'ინტერვალით' : 'Date Range');
            case 'on_demand':
            default:
                return isKa ? 'ხელით გაშვებული' : 'Manual Run';
        }
    }, [latestReport, isKa]);

    const nextRunLabel = useMemo(() => {
        if (!config.isEnabled) return isKa ? 'გამორთულია' : 'Paused';
        if (!freshness.hasReport || freshness.isOverdue) {
            return isKa ? 'განახლება საჭიროა' : 'Due for refresh';
        }
        if (freshness.daysUntilNextRun !== null) {
            const d = Math.max(0, freshness.daysUntilNextRun);
            const dateStr = formatShortDate(freshness.nextRunAt, isKa);
            if (d === 0) return isKa ? `დღეს (${dateStr})` : `Today (${dateStr})`;
            return isKa ? `${d} დღეში (${dateStr})` : `In ${d}d (${dateStr})`;
        }
        return '—';
    }, [config.isEnabled, freshness, isKa]);

    const freshnessTone = useMemo(() => {
        switch (freshness.freshnessStatus) {
            case 'fresh':
                return {
                    dot: 'bg-emerald-500',
                    text: 'text-emerald-700 dark:text-emerald-300',
                    label: isKa ? 'აქტუალურია' : 'Fresh',
                };
            case 'aging':
                return {
                    dot: 'bg-amber-500',
                    text: 'text-amber-700 dark:text-amber-300',
                    label: isKa ? 'ძველდება' : 'Aging',
                };
            case 'stale':
                return {
                    dot: 'bg-rose-500',
                    text: 'text-rose-700 dark:text-rose-300',
                    label: isKa ? 'ვადაგადაცილებულია' : 'Overdue',
                };
            default:
                return {
                    dot: 'bg-slate-400',
                    text: 'text-[#5E7368] dark:text-[#8CA89A]',
                    label: isKa ? 'არ არის გაშვებული' : 'Not run',
                };
        }
    }, [freshness.freshnessStatus, isKa]);

    const proactiveStaffing = useMemo(() => {
        if (!isExpanded) return [];
        if (workAssignments.length === 0 && harvestEvents.length === 0) return [];
        return computeProactiveStaffingPlan({
            workAssignments,
            harvestEvents,
            harvestEntries,
            employees,
            allUsers,
            organizations,
            forumPosts,
            activeOrgId,
            language,
        }).slice(0, 3);
    }, [isExpanded, workAssignments, harvestEvents, harvestEntries, employees, allUsers, organizations, forumPosts, activeOrgId, language]);

    const handleOpenInCommunicatorAi = (searchQuery: string) => {
        try {
            sessionStorage.setItem('agrimap_pending_comm_ai_query', searchQuery);
        } catch (_) {}
        if (onNavigateMode) {
            onNavigateMode('community');
        } else if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'community' }));
        }
        setTimeout(() => {
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('agrimap_communicator_ai_query', { detail: { query: searchQuery } }));
            }
        }, 120);
    };

    const getModuleIcon = (module: AnalysisModuleScope) => {
        switch (module) {
            case 'stock':
                return <ChartBarIcon className="w-4 h-4 text-amber-500 dark:text-amber-400" />;
            case 'agronomy':
                return <BeakerIcon className="w-4 h-4 text-purple-500 dark:text-purple-400" />;
            case 'tasks':
                return <BriefcaseIcon className="w-4 h-4 text-sky-500 dark:text-sky-400" />;
            default:
                return <SparklesIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
        }
    };

    const getSeverityStyle = (severity: string) => {
        switch (severity) {
            case 'critical':
                return 'text-rose-700 dark:text-rose-300 bg-rose-500/12 border-rose-500/30';
            case 'high':
                return 'text-amber-700 dark:text-amber-300 bg-amber-500/12 border-amber-500/30';
            default:
                return 'text-sky-700 dark:text-sky-300 bg-sky-500/12 border-sky-500/30';
        }
    };

    const getInsightStatusMeta = (status: 'optimal' | 'warning' | 'anomaly_detected' | 'anomaly') => {
        switch (status) {
            case 'anomaly_detected':
            case 'anomaly':
                return {
                    dot: 'bg-rose-500',
                    text: 'text-rose-700 dark:text-rose-300',
                    label: isKa ? 'ანომალია' : 'Anomaly',
                };
            case 'warning':
                return {
                    dot: 'bg-amber-500',
                    text: 'text-amber-700 dark:text-amber-300',
                    label: isKa ? 'ყურადღება' : 'Warning',
                };
            default:
                return {
                    dot: 'bg-emerald-500',
                    text: 'text-emerald-700 dark:text-emerald-300',
                    label: isKa ? 'ოპტიმალური' : 'Optimal',
                };
        }
    };

    const moduleInsights = latestReport?.moduleInsights || [];
    const visibleModuleInsights = showAllModules ? moduleInsights : moduleInsights.slice(0, 6);
    const summaryText = latestReport?.executiveSummary || '';
    const isLongSummary = summaryText.length > 320;
    const displayedSummary = isLongSummary && !isSummaryExpanded
        ? `${summaryText.slice(0, 320).trimEnd()}…`
        : summaryText;

    return (
        <div
            className="group h-full flex flex-col bg-white dark:bg-[#14271F] border border-[#DCE7E1] dark:border-[#244033] hover:border-[#d4a03a] dark:hover:border-[#f0bd52] rounded-[1.75rem] p-5 sm:p-6 shadow-sm text-[#14261E] dark:text-[#ECF4F0] relative overflow-hidden transition-all duration-300"
        >
            {/* Sacred Geometry Layer: Left Semicircles + Right-Half Seed of Life + Golden Hover */}
            <SacredGeometryCardOverlay variant="panel" />

            {/* Header Bar */}
            <div
                className={`flex flex-wrap items-center justify-between gap-3 relative z-10 ${
                    isExpanded ? 'border-b border-[#DCE7E1] dark:border-[#244033] pb-4' : ''
                }`}
            >
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1 basis-[240px]">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-600 flex items-center justify-center shadow-sm shrink-0">
                        <SparklesIcon className="w-5 h-5 text-white" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                            <h3 className="text-sm sm:text-base font-extrabold tracking-tight text-[#14261E] dark:text-[#EFF7F3] leading-snug">
                                {isKa ? 'AI ოპერაციული ანალიზის ნაკადი & დაკომპლექტება' : 'AI Autonomous Stream & Proactive Staffing Hub'}
                            </h3>
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${freshnessTone.text}`}>
                                <span className={`w-2 h-2 rounded-full ${isLoading ? 'bg-emerald-500 animate-ping' : freshnessTone.dot}`} />
                                <span>
                                    {isLoading
                                        ? (isKa ? 'მიმდინარეობს ანალიზი...' : 'Analyzing...')
                                        : freshnessTone.label}
                                </span>
                            </span>
                        </div>
                        <p className="text-xs text-[#5E7368] dark:text-[#8CA89A] mt-0.5 leading-relaxed">
                            {isKa ? 'განრიგი: ' : 'Schedule: '}
                            <span className="font-semibold text-[#2C473B] dark:text-[#C8E4D6]">{cadenceBreakdownText}</span>
                            {' · '}
                            <span>
                                {analyzedModules.length} {isKa ? 'მოდული' : 'modules'}
                            </span>
                            {freshness.hasReport && (
                                <>
                                    {' · '}
                                    <span className="font-semibold tabular-nums text-[#2C473B] dark:text-[#C8E4D6]">
                                        {freshness.ageDays === 0
                                            ? (isKa ? 'განახლდა დღეს' : 'Updated today')
                                            : (isKa ? `${freshness.ageDays} დღის მონაცემი` : `${freshness.ageDays}d old`)}
                                    </span>
                                </>
                            )}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => {
                            setIsExpanded(true);
                            onRefreshAnalysis();
                        }}
                        disabled={isLoading}
                        className="h-9 px-3 rounded-lg bg-[#F4F7F5] dark:bg-[#193127] hover:bg-[#E7F2EC] dark:hover:bg-[#203D31] text-[#175B43] dark:text-[#B4E6CE] border border-[#CFE1D7] dark:border-[#2B4B3C] hover:border-[#10B981] text-xs font-semibold transition-colors flex items-center gap-1.5 active:scale-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        title={isKa ? 'ანალიზის განახლება ახლავე' : 'Run Operational Analysis Now'}
                    >
                        <ArrowPathIcon className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        <span>{isKa ? 'განახლება' : 'Scan Now'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => onOpenAiHub('scheduled')}
                        className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold shadow-xs transition-colors active:scale-95 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                        <WrenchScrewdriverIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{isKa ? 'AI ანალიზატორი' : 'Operational Analyzer'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsExpanded(!isExpanded)}
                        className="h-9 w-9 rounded-lg bg-[#F4F7F5] dark:bg-[#193127] hover:bg-[#E7F2EC] dark:hover:bg-[#203D31] text-[#4E695D] dark:text-[#94B2A3] hover:text-[#14261E] dark:hover:text-white border border-[#CFE1D7] dark:border-[#2B4B3C] inline-flex items-center justify-center transition-colors cursor-pointer"
                        aria-label="Toggle Panel"
                    >
                        {isExpanded ? <ChevronUpIcon className="w-4 h-4" /> : <ChevronDownIcon className="w-4 h-4" />}
                    </button>
                </div>
            </div>

            {/* Compact Summary Row when Collapsed (no dead blank space) */}
            {!isExpanded && (
                <div className="mt-3.5 pt-3 border-t border-[#E6EFEA] dark:border-[#20392E] grid grid-cols-1 sm:grid-cols-3 gap-2.5 relative z-10">
                    <div className="p-3 rounded-xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                            {isKa ? 'დაძველება' : 'Data Age'}
                        </span>
                        <span className={`text-xs font-extrabold tabular-nums ${freshnessTone.text}`}>
                            {ageLabel}
                        </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                            {isKa ? 'გაანალიზებული მოდულები' : 'Analyzed Modules'}
                        </span>
                        <span className="text-sm font-extrabold font-mono tabular-nums text-[#14261E] dark:text-[#EFF7F3]">
                            {analyzedModules.length}
                        </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                            {isKa ? 'აღმოჩენილი ანომალიები' : 'Detected Anomalies'}
                        </span>
                        <span className={`text-sm font-extrabold font-mono tabular-nums ${
                            effectiveAnomalies.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-300'
                        }`}>
                            {effectiveAnomalies.length}
                        </span>
                    </div>
                </div>
            )}

            {/* Expanded Operational Analysis & Staffing Body */}
            {isExpanded && (
                <div className="mt-4 space-y-4 relative z-10 animate-fade-in">
                    {/* 1. Freshness, Date & Schedule Telemetry Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {/* Last Analysis Date */}
                        <div className="p-3 rounded-xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033]">
                            <div className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                                {isKa ? 'ბოლო ანალიზის თარიღი' : 'Last Analysis Date'}
                            </div>
                            <div className="text-xs sm:text-sm font-extrabold text-[#14261E] dark:text-[#EFF7F3] mt-1 tabular-nums">
                                {formatReportDate(freshness.lastRunAt, isKa)}
                            </div>
                            <div className="text-[11px] text-[#5E7368] dark:text-[#8CA89A] mt-0.5">
                                {triggerLabel}
                            </div>
                        </div>

                        {/* Daily Aging Counter ("დაძველების დღეები") */}
                        <div className="p-3 rounded-xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033]">
                            <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                                    {isKa ? 'ინფორმაციის დაძველება' : 'Report Aging (Daily)'}
                                </span>
                                <span className={`w-2 h-2 rounded-full ${freshnessTone.dot}`} />
                            </div>
                            <div className={`text-xs sm:text-sm font-extrabold mt-1 tabular-nums ${freshnessTone.text}`}>
                                {ageLabel}
                            </div>
                            <div className="text-[11px] text-[#5E7368] dark:text-[#8CA89A] mt-0.5">
                                {freshness.hasReport
                                    ? (isKa
                                        ? `ციკლი: ${freshness.cadenceDays} დღე · ყოველდღიური ათვლა`
                                        : `Cycle: ${freshness.cadenceDays}d · Updated daily`)
                                    : (isKa ? 'დააჭირეთ განახლებას' : 'Run initial scan')}
                            </div>
                        </div>

                        {/* Active Schedule & Next Auto-Run */}
                        <div className="p-3 rounded-xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033]">
                            <div className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                                {isKa ? 'დაგეგმილი განრიგი' : 'Scheduled Cadence'}
                            </div>
                            <div className="text-xs sm:text-sm font-extrabold text-[#14261E] dark:text-[#EFF7F3] mt-1 truncate">
                                {cadenceBreakdownText}
                            </div>
                            <div className="text-[11px] text-[#5E7368] dark:text-[#8CA89A] mt-0.5 tabular-nums">
                                {isKa ? 'შემდეგი: ' : 'Next: '}
                                <span className="font-semibold text-[#2C473B] dark:text-[#C8E4D6]">{nextRunLabel}</span>
                            </div>
                        </div>

                        {/* Scope & Anomaly Count */}
                        <div className="p-3 rounded-xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033]">
                            <div className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                                {isKa ? 'აუდიტის დაფარვა' : 'Audit Coverage'}
                            </div>
                            <div className="flex items-baseline gap-2 mt-1">
                                <span className="text-sm font-extrabold font-mono tabular-nums text-[#14261E] dark:text-[#EFF7F3]">
                                    {analyzedModules.length} {isKa ? 'მოდული' : 'modules'}
                                </span>
                                <span className="text-[#9AB0A4]">·</span>
                                <span className={`text-xs font-extrabold tabular-nums ${
                                    effectiveAnomalies.length > 0
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-emerald-700 dark:text-emerald-300'
                                }`}>
                                    {effectiveAnomalies.length} {isKa ? 'ანომალია' : 'alerts'}
                                </span>
                            </div>
                            <div className="text-[11px] text-[#5E7368] dark:text-[#8CA89A] mt-0.5 tabular-nums">
                                {workAssignments.length} {isKa ? 'სამუშაო' : 'works'} · {harvestEvents.length} {isKa ? 'მოსავალი' : 'harvests'}
                            </div>
                        </div>
                    </div>

                    {/* 2. Analyzed Modules Line ("რაზე ჩატარდა ანალიზი") */}
                    {analyzedModules.length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs px-3.5 py-2.5 rounded-xl bg-[#F4F7F5]/85 dark:bg-[#193127]/85 border border-[#E2ECE6] dark:border-[#244033]">
                            <span className="font-bold text-[#14261E] dark:text-[#EFF7F3] shrink-0">
                                {isKa ? 'რაზე ჩატარდა ანალიზი:' : 'Analyzed modules:'}
                            </span>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#3B5448] dark:text-[#C8E4D6]">
                                {analyzedModules.map((modId, idx) => {
                                    const label = ANALYSIS_MODULE_LABELS[modId]?.[isKa ? 'ka' : 'en'] || modId;
                                    const modCadence = resolvedModuleCadences[modId] || latestReport?.cadence || config.cadence;
                                    return (
                                        <span key={modId} className="inline-flex items-center gap-1">
                                            {idx > 0 && <span className="text-[#9AB0A4] dark:text-[#4E6D5F]">·</span>}
                                            <span className="font-medium">{label}</span>
                                            <span className="text-[10px] text-[#6B8277] dark:text-[#7E9E8F]">
                                                ({formatCadenceShort(modCadence, isKa)})
                                            </span>
                                        </span>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Loading Banner if scanning for the first time */}
                    {isLoading && !latestReport && (
                        <div className="rounded-2xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-emerald-300/60 dark:border-emerald-500/35 p-5 flex items-center gap-3.5">
                            <ArrowPathIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400 animate-spin shrink-0" />
                            <div>
                                <p className="text-sm font-bold text-[#14261E] dark:text-[#EFF7F3]">
                                    {isKa
                                        ? 'მიმდინარეობს დაგეგმილი AI ოპერაციული ანალიზი...'
                                        : 'Running scheduled AI operational analysis...'}
                                </p>
                                <p className="text-xs text-[#5E7368] dark:text-[#8CA89A] mt-0.5">
                                    {isKa
                                        ? `მოწმდება ${analyzedModules.length} მონიშნული მოდულის რეალური მონაცემები`
                                        : `Auditing live farm records across ${analyzedModules.length} selected modules`}
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Empty State when no report exists yet */}
                    {!latestReport && !isLoading && (
                        <div className="rounded-2xl bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                            <div className="space-y-1">
                                <h4 className="text-sm font-bold text-[#14261E] dark:text-[#EFF7F3]">
                                    {isKa
                                        ? 'დაგეგმილი ან ხელით გაშვებული AI ანალიზი ჯერ არ არის შენახული'
                                        : 'No Operational AI Analysis report saved yet'}
                                </h4>
                                <p className="text-xs text-[#5E7368] dark:text-[#8CA89A] leading-relaxed max-w-2xl">
                                    {isKa
                                        ? 'გაუშვით ანალიზი ახლავე ან დააყენეთ ყოველკვირეული / ყოველთვიური / წლიური განრიგი Operational Analyzer-ში — შედეგები და დაძველების დღეები ავტომატურად გამოჩნდება აქ.'
                                        : 'Run an analysis now or set a weekly, monthly, or annual schedule in the Operational Analyzer — results and daily aging days will appear right here automatically.'}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={onRefreshAnalysis}
                                    className="h-9 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                >
                                    {isKa ? 'ანალიზის გაშვება ახლავე' : 'Run Analysis Now'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onOpenAiHub('scheduled')}
                                    className="h-9 px-3.5 rounded-lg bg-white dark:bg-[#14271F] hover:border-emerald-500 text-[#175B43] dark:text-[#B4E6CE] border border-[#CFE1D7] dark:border-[#2B4B3C] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                >
                                    {isKa ? 'განრიგის დაყენება' : 'Configure Schedule'}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* 3. Executive AI Audit Summary */}
                    {latestReport && (
                        <div className="bg-[#F4F7F5]/92 dark:bg-[#193127]/92 border border-[#DCE7E1] dark:border-[#244033] rounded-2xl p-4 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <div className="p-1.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-lg shrink-0">
                                        <CheckIcon className="w-3.5 h-3.5" />
                                    </div>
                                    <h4 className="text-xs sm:text-sm font-bold text-[#14261E] dark:text-[#EFF7F3]">
                                        {isKa ? 'ბოლო ოპერაციული AI შეჯამება' : 'Latest Operational AI Executive Summary'}
                                    </h4>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => onOpenAiHub('interval')}
                                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#14271F] text-[#175B43] dark:text-[#B4E6CE] hover:border-[#10B981] text-[11px] font-semibold border border-[#CFE1D7] dark:border-[#2B4B3C] transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                        <CalendarDaysIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                        <span>{isKa ? 'ინტერვალით ანალიზი' : 'Custom Date Range'}</span>
                                    </button>
                                </div>
                            </div>

                            <p className="text-xs sm:text-[13px] text-[#2B4539] dark:text-[#D5EAE0] leading-relaxed whitespace-pre-line">
                                {displayedSummary}
                            </p>

                            {isLongSummary && (
                                <button
                                    type="button"
                                    onClick={() => setIsSummaryExpanded(!isSummaryExpanded)}
                                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                >
                                    {isSummaryExpanded
                                        ? (isKa ? 'შეკეცვა' : 'Show less')
                                        : (isKa ? 'სრული დასკვნის ნახვა' : 'Read full summary')}
                                </button>
                            )}

                            {latestReport.correlationInsights && latestReport.correlationInsights.length > 0 && (
                                <div className="pt-2.5 border-t border-[#E2ECE6] dark:border-[#244033] space-y-1">
                                    {latestReport.correlationInsights.map((insight, idx) => (
                                        <div key={idx} className="text-[11px] text-[#4E695D] dark:text-[#9AB7A8] flex items-start gap-2">
                                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">•</span>
                                            <span>{insight}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 4. Per-Module Analysis Breakdown Grid */}
                    {moduleInsights.length > 0 && (
                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <h4 className="text-xs font-bold text-[#3B5448] dark:text-[#B9D9C9] uppercase tracking-wide">
                                    {isKa
                                        ? `მოდულების შედეგები (${moduleInsights.length})`
                                        : `Module Audit Results (${moduleInsights.length})`}
                                </h4>
                                {moduleInsights.length > 6 && (
                                    <button
                                        type="button"
                                        onClick={() => setShowAllModules(!showAllModules)}
                                        className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                    >
                                        {showAllModules
                                            ? (isKa ? 'მხოლოდ ძირითადი 6' : 'Show top 6')
                                            : (isKa ? `ყველა ${moduleInsights.length} მოდულის ნახვა` : `Show all ${moduleInsights.length} modules`)}
                                    </button>
                                )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                                {visibleModuleInsights.map((insight) => {
                                    const statusMeta = getInsightStatusMeta(insight.status);
                                    const modCadence = resolvedModuleCadences[insight.module] || latestReport?.cadence || config.cadence;
                                    return (
                                        <div
                                            key={insight.module}
                                            className="bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033] hover:border-emerald-500/60 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition-colors"
                                        >
                                            <div className="space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-bold text-[#14261E] dark:text-[#EFF7F3] truncate">
                                                        {insight.title}
                                                    </span>
                                                    <span className={`inline-flex items-center gap-1 text-[10px] font-bold shrink-0 ${statusMeta.text}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                                                        <span>{statusMeta.label}</span>
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-[#536D60] dark:text-[#98B4A6] leading-relaxed line-clamp-2">
                                                    {insight.summary}
                                                </p>
                                            </div>

                                            <div className="pt-2 border-t border-[#E2ECE6] dark:border-[#244033] flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-3 flex-wrap">
                                                    {(insight.keyMetrics || []).slice(0, 2).map((metric, mIdx) => (
                                                        <div key={mIdx} className="text-[10px]">
                                                            <span className="text-[#6B8277] dark:text-[#84A394]">{metric.label}: </span>
                                                            <span className="font-bold font-mono tabular-nums text-[#14261E] dark:text-[#EFF7F3]">
                                                                {metric.value}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                                <span className="text-[10px] text-[#6B8277] dark:text-[#84A394] shrink-0">
                                                    {formatCadenceLabel(modCadence, isKa)}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* 5. Detected Anomalies Grid */}
                    {activeAnomalies.length > 0 && (
                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                    <AlertTriangleIcon className="w-4 h-4 text-amber-500" />
                                    <h4 className="text-xs font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wide">
                                        {isKa
                                            ? `გამოვლენილი ანომალიები (${effectiveAnomalies.length})`
                                            : `Detected Operational Anomalies (${effectiveAnomalies.length})`}
                                    </h4>
                                </div>
                                {effectiveAnomalies.length > 3 && (
                                    <button
                                        type="button"
                                        onClick={() => onOpenAiHub('on_demand')}
                                        className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                    >
                                        {isKa ? 'ყველას ნახვა →' : 'View all →'}
                                    </button>
                                )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {activeAnomalies.map((anomaly) => (
                                    <div
                                        key={anomaly.id}
                                        className="bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033] hover:border-[#10B981] dark:hover:border-[#34D399] rounded-2xl p-4 transition-colors duration-200 flex flex-col justify-between group/card"
                                    >
                                        <div>
                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                <span className="flex items-center gap-1.5 text-xs font-bold text-[#3B5448] dark:text-[#C8E4D6]">
                                                    {getModuleIcon(anomaly.module)}
                                                    <span>
                                                        {ANALYSIS_MODULE_LABELS[anomaly.module]?.[isKa ? 'ka' : 'en'] || anomaly.module}
                                                    </span>
                                                </span>
                                                <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider border ${getSeverityStyle(anomaly.severity)}`}>
                                                    {anomaly.severity}
                                                </span>
                                            </div>
                                            <h4 className="text-sm font-bold text-[#14261E] dark:text-[#EFF7F3] group-hover/card:text-emerald-700 dark:group-hover/card:text-emerald-300 transition-colors line-clamp-1">
                                                {anomaly.title}
                                            </h4>
                                            <p className="text-xs text-[#5E7368] dark:text-[#8CA89A] mt-1.5 line-clamp-2 leading-relaxed">
                                                {anomaly.description}
                                            </p>
                                        </div>

                                        <div className="mt-3 pt-3 border-t border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between text-[11px]">
                                            <div className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                                                <ArrowTrendingUpIcon className="w-3.5 h-3.5" />
                                                <span>
                                                    {anomaly.variancePercentage > 0 ? '+' : ''}
                                                    {anomaly.variancePercentage}% {isKa ? 'გადახრა' : 'Variance'}
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => onOpenAiHub('on_demand', anomaly.module)}
                                                className="text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                            >
                                                {isKa ? 'დიაგნოსტიკა →' : 'Diagnose →'}
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* 6. Proactive AI Staffing Recommendations for Planned Works & Harvests */}
                    {proactiveStaffing.length > 0 && (
                        <div className="space-y-2.5 pt-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2">
                                    <UsersIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                    <h4 className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                        {isKa
                                            ? 'AI ავტო-რეკომენდაციები დაგეგმილი სამუშაოებისა და მოსავლისთვის'
                                            : 'Proactive AI Worker Recommendations for Planned Works & Harvests'}
                                    </h4>
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        handleOpenInCommunicatorAi(
                                            isKa
                                                ? 'იპოვე თავისუფალი მუშახელი დაგეგმილი სამუშაოებისთვის'
                                                : 'Find best available workers for planned field work and harvest'
                                        )
                                    }
                                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                >
                                    {isKa ? 'კომუნიკატორის AI-ში გახსნა →' : 'Open Communicator AI →'}
                                </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {proactiveStaffing.map((plan) => (
                                    <div
                                        key={plan.id}
                                        className="bg-[#F4F7F5]/90 dark:bg-[#193127]/90 border border-[#DCE7E1] dark:border-[#244033] rounded-2xl p-3.5 space-y-2.5 flex flex-col justify-between"
                                    >
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span
                                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                                        plan.kind === 'harvest'
                                                            ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                                                            : 'bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                                                    }`}
                                                >
                                                    {plan.kind === 'harvest'
                                                        ? (isKa ? 'მოსავალი' : 'Harvest')
                                                        : (isKa ? 'სამუშაო' : 'Planned Work')}
                                                </span>
                                                <span className="text-[10px] text-[#5E7368] dark:text-[#8CA89A] tabular-nums">{plan.date}</span>
                                            </div>
                                            <h5 className="text-sm font-bold text-[#14261E] dark:text-[#EFF7F3] line-clamp-1">{plan.title}</h5>

                                            <div className="space-y-1.5 pt-1">
                                                {plan.topCandidates.length > 0 ? (
                                                    plan.topCandidates.map((cand) => (
                                                        <div
                                                            key={cand.id}
                                                            className="flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-[#14271F] border border-[#E2ECE6] dark:border-[#244033] rounded-lg px-2.5 py-1.5"
                                                        >
                                                            <div className="min-w-0">
                                                                <span className="font-semibold text-[#14261E] dark:text-[#EFF7F3] truncate block">
                                                                    {cand.name}
                                                                </span>
                                                                <span className="text-[10px] text-[#5E7368] dark:text-[#8CA89A] truncate block">
                                                                    {cand.hrInsight.workedWithUsBefore
                                                                        ? (isKa
                                                                            ? `HR · ნამუშევარია (${cand.hrInsight.paymentRate || '—'}₾)`
                                                                            : `HR History (${cand.hrInsight.paymentRate || '—'} GEL)`)
                                                                        : cand.region}
                                                                </span>
                                                            </div>
                                                            <div className="text-right shrink-0">
                                                                <span
                                                                    className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                                                        cand.isFree
                                                                            ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                                                            : 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                                                    }`}
                                                                >
                                                                    {cand.isFree
                                                                        ? (isKa ? 'თავისუფალი' : 'Free')
                                                                        : cand.expectedFreeDate
                                                                            ? (isKa ? `თავ. ${cand.expectedFreeDate}` : `Free ${cand.expectedFreeDate}`)
                                                                            : (isKa ? 'დაკავ.' : 'Busy')}
                                                                </span>
                                                                <span className="block text-[9px] text-[#5E7368] dark:text-[#8CA89A] tabular-nums mt-0.5">
                                                                    {cand.score}%
                                                                </span>
                                                            </div>
                                                        </div>
                                                    ))
                                                ) : (
                                                    <p className="text-[11px] text-[#5E7368] dark:text-[#8CA89A]">
                                                        {isKa ? 'მუშაკების ძიება ვებში და კომუნიკატორში.' : 'Search internal & web workers in Communicator AI.'}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => handleOpenInCommunicatorAi(`Find workers for ${plan.title} in ${plan.region}`)}
                                            className="w-full py-1.5 px-3 rounded-lg bg-emerald-600/15 hover:bg-emerald-600 text-emerald-800 dark:text-emerald-300 hover:text-white border border-emerald-500/30 text-[11px] font-semibold transition-colors cursor-pointer"
                                        >
                                            {isKa ? 'სრული სია + ვებ-ძიება →' : 'View All Ranked + Web Search →'}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default DashboardAiStream;
