import React, { useState, useMemo } from 'react';
import { 
    AiAnomalyAlert, AiAnalysisReport, AiAnalysisScheduleConfig, 
    AnalysisModuleScope, WorkAssignment, HarvestEvent, HarvestEntry,
    Employee, User, Organization, ForumPost
} from '../types';
import { 
    SparklesIcon, ArrowTrendingUpIcon, 
    CheckIcon, CalendarDaysIcon, BeakerIcon, 
    BriefcaseIcon, ChevronDownIcon, ChevronUpIcon, 
    ArrowPathIcon, WrenchScrewdriverIcon, ChartBarIcon, UsersIcon
} from './Icons';
import { useLanguage } from '../contexts/LanguageContext';
import { computeProactiveStaffingPlan } from '../services/communicatorAiService';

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
    onNavigateMode
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [isExpanded, setIsExpanded] = useState(false);

    const activeAnomalies = anomalies.slice(0, 3);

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
            language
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
            case 'stock': return <ChartBarIcon className="w-4 h-4 text-amber-400" />;
            case 'agronomy': return <BeakerIcon className="w-4 h-4 text-purple-400" />;
            case 'tasks': return <BriefcaseIcon className="w-4 h-4 text-sky-400" />;
            default: return <SparklesIcon className="w-4 h-4 text-emerald-400" />;
        }
    };

    const getSeverityBadge = (severity: string) => {
        switch (severity) {
            case 'critical':
                return 'bg-red-500/20 text-red-400 border-red-500/40 animate-pulse';
            case 'high':
                return 'bg-amber-500/20 text-amber-400 border-amber-500/40';
            default:
                return 'bg-blue-500/20 text-blue-400 border-blue-500/40';
        }
    };

    return (
        <div
            className="h-full min-h-full flex-1 flex flex-col justify-between bg-white dark:bg-[#14271F] border border-[#DCE7E1] dark:border-[#244033] hover:border-[#10B981] dark:hover:border-[#34D399] rounded-[1.75rem] p-5 sm:p-6 shadow-sm text-[#14261E] dark:text-[#ECF4F0] relative overflow-hidden transition-all duration-200"
        >
            {/* Subtle ambient glow */}
            <div className="absolute -top-10 -right-10 w-64 h-64 bg-emerald-500/8 dark:bg-emerald-400/8 rounded-full blur-3xl pointer-events-none" />

            {/* Header / Stream Bar */}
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
                                {isKa ? 'AI ოპერაციული ნაკადი & მუშახელის რეკომენდაციები' : 'AI Autonomous Stream & Proactive Staffing Hub'}
                            </h3>
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${
                                isExpanded || isLoading
                                    ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35'
                                    : 'bg-[#F4F7F5] dark:bg-[#193127] text-[#4E695D] dark:text-[#94B2A3] border-[#DCE7E1] dark:border-[#28483A]'
                            }`}>
                                {isExpanded || isLoading
                                    ? (isKa ? 'AI ანალიზი აქტიურია' : 'AI Active')
                                    : (isKa ? 'მოლოდინის რეჟიმი · მოთხოვნით' : 'Standby · On-Demand')}
                            </span>
                        </div>
                        <p className="text-xs text-[#5E7368] dark:text-[#8CA89A] mt-1 leading-relaxed">
                            {isKa
                                ? 'AI ირთვება მხოლოდ თქვენი მოთხოვნისას · მარაგები, აგრონომია, დაგეგმილი სამუშაოები და მოსავლის მუშახელი'
                                : 'Runs only when requested · Stock, Agronomy, Planned Works, Harvest Staffing & HR Payroll'}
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
                        title={isKa ? 'AI ანალიზის გაშვება' : 'Run AI Analysis'}
                    >
                        <ArrowPathIcon className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        <span>{isKa ? 'გაშვება' : 'Scan Now'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => onOpenAiHub('scheduled')}
                        className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold shadow-xs transition-colors active:scale-95 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                        <WrenchScrewdriverIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{isKa ? 'AI კონფიგურატორი' : 'AI Analysis Hub'}</span>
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

            {/* Compact Live Scope Summary when Collapsed (scales cleanly when card height grows) */}
            {!isExpanded && (
                <div className="mt-4 pt-3.5 border-t border-[#E6EFEA] dark:border-[#20392E] grid grid-cols-1 sm:grid-cols-3 gap-2.5 relative z-10 flex-1 items-end">
                    <div className="p-3 rounded-xl bg-[#F4F7F5] dark:bg-[#193127] border border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                            {isKa ? 'დაგეგმილი სამუშაოები' : 'Planned Works'}
                        </span>
                        <span className="text-sm font-extrabold font-mono tabular-nums text-[#14261E] dark:text-[#EFF7F3]">
                            {workAssignments.length}
                        </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F4F7F5] dark:bg-[#193127] border border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                            {isKa ? 'მოსავლის სესიები' : 'Harvest Sessions'}
                        </span>
                        <span className="text-sm font-extrabold font-mono tabular-nums text-[#14261E] dark:text-[#EFF7F3]">
                            {harvestEvents.length}
                        </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F4F7F5] dark:bg-[#193127] border border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5E7368] dark:text-[#8CA89A]">
                            {isKa ? 'აღმოჩენილი ანომალიები' : 'Detected Anomalies'}
                        </span>
                        <span className="text-sm font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                            {anomalies.length}
                        </span>
                    </div>
                </div>
            )}

            {/* Collapsible Content */}
            {isExpanded && (
                <div className="mt-4 space-y-4 relative z-10 flex-1 flex flex-col justify-between animate-fade-in">
                    {/* Proactive AI Staffing Recommendations for Planned Works & Harvests */}
                    {proactiveStaffing.length > 0 && (
                        <div className="space-y-2.5">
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
                                    onClick={() => handleOpenInCommunicatorAi(
                                        isKa ? 'იპოვე თავისუფალი მუშახელი დაგეგმილი სამუშაოებისთვის' : 'Find best available workers for planned field work and harvest'
                                    )}
                                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                >
                                    {isKa ? 'კომუნიკატორის AI-ში გახსნა →' : 'Open Communicator AI →'}
                                </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {proactiveStaffing.map((plan) => (
                                    <div
                                        key={plan.id}
                                        className="bg-[#F4F7F5] dark:bg-[#193127] border border-[#DCE7E1] dark:border-[#244033] rounded-2xl p-3.5 space-y-2.5 flex flex-col justify-between"
                                    >
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                                    plan.kind === 'harvest'
                                                        ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                                                        : 'bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                                                }`}>
                                                    {plan.kind === 'harvest' ? (isKa ? 'მოსავალი' : 'Harvest') : (isKa ? 'სამუშაო' : 'Planned Work')}
                                                </span>
                                                <span className="text-[10px] text-[#5E7368] dark:text-[#8CA89A] tabular-nums">{plan.date}</span>
                                            </div>
                                            <h5 className="text-sm font-bold text-[#14261E] dark:text-[#EFF7F3] line-clamp-1">{plan.title}</h5>

                                            <div className="space-y-1.5 pt-1">
                                                {plan.topCandidates.length > 0 ? (
                                                    plan.topCandidates.map((cand) => (
                                                        <div key={cand.id} className="flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-[#14271F] border border-[#E2ECE6] dark:border-[#244033] rounded-lg px-2.5 py-1.5">
                                                            <div className="min-w-0">
                                                                <span className="font-semibold text-[#14261E] dark:text-[#EFF7F3] truncate block">{cand.name}</span>
                                                                <span className="text-[10px] text-[#5E7368] dark:text-[#8CA89A] truncate block">
                                                                    {cand.hrInsight.workedWithUsBefore
                                                                        ? (isKa ? `HR · ნამუშევარია (${cand.hrInsight.paymentRate || '—'}₾)` : `HR History (${cand.hrInsight.paymentRate || '—'} GEL)`)
                                                                        : cand.region}
                                                                </span>
                                                            </div>
                                                            <div className="text-right shrink-0">
                                                                <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                                                    cand.isFree
                                                                        ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                                                        : 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                                                }`}>
                                                                    {cand.isFree
                                                                        ? (isKa ? 'თავისუფალი' : 'Free')
                                                                        : (cand.expectedFreeDate ? (isKa ? `თავ. ${cand.expectedFreeDate}` : `Free ${cand.expectedFreeDate}`) : (isKa ? 'დაკავ.' : 'Busy'))}
                                                                </span>
                                                                <span className="block text-[9px] text-[#5E7368] dark:text-[#8CA89A] tabular-nums mt-0.5">{cand.score}%</span>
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

                    {/* Anomaly Cards Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {activeAnomalies.map((anomaly) => (
                            <div
                                key={anomaly.id}
                                className="bg-[#F4F7F5] dark:bg-[#193127] border border-[#DCE7E1] dark:border-[#244033] hover:border-[#10B981] dark:hover:border-[#34D399] rounded-2xl p-4 transition-colors duration-200 flex flex-col justify-between group"
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <span className="flex items-center gap-1.5 text-xs font-bold text-[#3B5448] dark:text-[#C8E4D6]">
                                            {getModuleIcon(anomaly.module)}
                                            <span className="capitalize">{anomaly.module}</span>
                                        </span>
                                        <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider border ${getSeverityBadge(anomaly.severity)}`}>
                                            {anomaly.severity}
                                        </span>
                                    </div>
                                    <h4 className="text-sm font-bold text-[#14261E] dark:text-[#EFF7F3] group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors line-clamp-1">
                                        {anomaly.title}
                                    </h4>
                                    <p className="text-xs text-[#5E7368] dark:text-[#8CA89A] mt-1.5 line-clamp-2 leading-relaxed">
                                        {anomaly.description}
                                    </p>
                                </div>

                                <div className="mt-3 pt-3 border-t border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between text-[11px]">
                                    <div className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400">
                                        <ArrowTrendingUpIcon className="w-3.5 h-3.5" />
                                        <span>+{anomaly.variancePercentage}% {isKa ? 'გადახრა' : 'Variance'}</span>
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

                    {/* Executive Summary & Fast Actions Footer */}
                    {latestReport && (
                        <div className="bg-[#F4F7F5] dark:bg-[#193127] border border-[#DCE7E1] dark:border-[#244033] rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                            <div className="flex items-start gap-2.5 text-[#3B5448] dark:text-[#C8E4D6]">
                                <div className="p-1.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-lg shrink-0 mt-0.5">
                                    <CheckIcon className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                    <span className="font-bold text-[#14261E] dark:text-[#EFF7F3] mr-1.5">
                                        {isKa ? 'უახლესი AI დასკვნა:' : 'Executive AI Audit Summary:'}
                                    </span>
                                    <span className="leading-relaxed">
                                        {latestReport.executiveSummary}
                                    </span>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                <button
                                    type="button"
                                    onClick={() => onOpenAiHub('interval')}
                                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#14271F] text-[#175B43] dark:text-[#B4E6CE] hover:border-[#10B981] text-[11px] font-semibold border border-[#CFE1D7] dark:border-[#2B4B3C] transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                    <CalendarDaysIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    <span>{isKa ? 'ინტერვალის შერჩევა' : 'Custom Date Range'}</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default DashboardAiStream;

