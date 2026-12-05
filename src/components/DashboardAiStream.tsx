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
            className="border rounded-[2rem] p-5 sm:p-6 shadow-2xl text-white backdrop-blur-xl relative overflow-hidden transition-all duration-300"
            style={{
                backgroundColor: 'var(--bg-surface, #0f172a)',
                borderColor: 'var(--border-color, #1e293b)'
            }}
        >
            {/* Ambient background glow */}
            <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

            {/* Header / Stream Bar */}
            <div 
                className="flex flex-wrap items-center justify-between gap-4 border-b pb-4 relative z-10"
                style={{ borderColor: 'var(--border-color, #1e293b)' }}
            >
                <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
                        <SparklesIcon className="w-5 h-5 text-white" />
                    </div>
                    <div>
                        <div className="flex items-center flex-wrap gap-2.5">
                            <h3 className="text-base sm:text-lg font-black tracking-tight text-white flex items-center gap-2">
                                {isKa ? 'AI ოპერაციული ნაკადი & მუშახელის რეკომენდაციები' : 'AI Autonomous Stream & Proactive Staffing Hub'}
                            </h3>
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                                isExpanded || isLoading
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : 'bg-slate-700/40 text-slate-300 border-slate-600/40'
                            }`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${isExpanded || isLoading ? 'bg-emerald-400 animate-ping' : 'bg-slate-400'}`} />
                                {isExpanded || isLoading
                                    ? (isKa ? 'AI ანალიზი აქტიურია' : 'AI Active')
                                    : (isKa ? 'მოლოდინის რეჟიმი • მოთხოვნით' : 'Standby • On-Demand')}
                            </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                            {isKa 
                                ? `AI ირთვება მხოლოდ თქვენი მოთხოვნისას | მარაგები, აგრონომია, დაგეგმილი სამუშაოები & მოსავლის მუშახელი`
                                : `Runs only when requested | Stock, Agronomy, Planned Works, Harvest Staffing & HR Payroll`}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        onClick={() => {
                            setIsExpanded(true);
                            onRefreshAnalysis();
                        }}
                        disabled={isLoading}
                        className="px-3.5 py-2 rounded-xl text-slate-300 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 border active:scale-95 disabled:opacity-50 cursor-pointer"
                        style={{
                            backgroundColor: 'var(--bg-subsurface, #070c18)',
                            borderColor: 'var(--border-color, #1e293b)'
                        }}
                        title={isKa ? 'AI ანალიზის გაშვება' : 'Run AI Analysis'}
                    >
                        <ArrowPathIcon className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        <span className="hidden sm:inline">{isKa ? 'გაშვება' : 'Scan Now'}</span>
                    </button>

                    <button
                        onClick={() => onOpenAiHub('scheduled')}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-500 hover:to-indigo-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95 flex items-center gap-1.5 cursor-pointer"
                    >
                        <WrenchScrewdriverIcon className="w-3.5 h-3.5" />
                        <span>{isKa ? 'AI კონფიგურატორი' : 'AI Analysis Hub'}</span>
                    </button>

                    <button
                        onClick={() => setIsExpanded(!isExpanded)}
                        className="p-2 rounded-xl text-slate-400 hover:text-white transition-colors border cursor-pointer"
                        style={{
                            backgroundColor: 'var(--bg-subsurface, #070c18)',
                            borderColor: 'var(--border-color, #1e293b)'
                        }}
                        aria-label="Toggle Panel"
                    >
                        {isExpanded ? <ChevronUpIcon className="w-4 h-4" /> : <ChevronDownIcon className="w-4 h-4" />}
                    </button>
                </div>
            </div>

            {/* Collapsible Content */}
            {isExpanded && (
                <div className="mt-4 space-y-4 relative z-10 animate-fade-in">
                    {/* Proactive AI Staffing Recommendations for Planned Works & Harvests */}
                    {proactiveStaffing.length > 0 && (
                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2">
                                    <UsersIcon className="w-4 h-4 text-emerald-400" />
                                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-300">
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
                                    className="text-[11px] font-bold text-indigo-300 hover:text-white underline cursor-pointer"
                                >
                                    {isKa ? 'კომუნიკატორის AI-ში გახსნა →' : 'Open Communicator AI →'}
                                </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {proactiveStaffing.map((plan) => (
                                    <div
                                        key={plan.id}
                                        className="border rounded-2xl p-3.5 space-y-2.5 flex flex-col justify-between"
                                        style={{
                                            backgroundColor: 'var(--bg-subsurface, #070c18)',
                                            borderColor: 'var(--border-color, #1e293b)'
                                        }}
                                    >
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                                    plan.kind === 'harvest'
                                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                                        : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                                }`}>
                                                    {plan.kind === 'harvest' ? (isKa ? 'მოსავალი' : 'Harvest') : (isKa ? 'სამუშაო' : 'Planned Work')}
                                                </span>
                                                <span className="text-[10px] text-slate-400 tabular-nums">{plan.date}</span>
                                            </div>
                                            <h5 className="text-sm font-bold text-white line-clamp-1">{plan.title}</h5>

                                            {/* Top Ranked Candidates (Best -> Normal) */}
                                            <div className="space-y-1.5 pt-1">
                                                {plan.topCandidates.length > 0 ? (
                                                    plan.topCandidates.map((cand) => (
                                                        <div key={cand.id} className="flex items-center justify-between gap-2 text-[11px] bg-white/5 rounded-lg px-2.5 py-1.5">
                                                            <div className="min-w-0">
                                                                <span className="font-semibold text-white truncate block">{cand.name}</span>
                                                                <span className="text-[10px] text-slate-400 truncate block">
                                                                    {cand.hrInsight.workedWithUsBefore
                                                                        ? (isKa ? `HR · ნამუშევარია (${cand.hrInsight.paymentRate || '—'}₾)` : `HR History (${cand.hrInsight.paymentRate || '—'} GEL)`)
                                                                        : cand.region}
                                                                </span>
                                                            </div>
                                                            <div className="text-right shrink-0">
                                                                <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                                                    cand.isFree
                                                                        ? 'bg-emerald-500/20 text-emerald-300'
                                                                        : 'bg-amber-500/20 text-amber-300'
                                                                }`}>
                                                                    {cand.isFree
                                                                        ? (isKa ? 'თავისუფალი' : 'Free')
                                                                        : (cand.expectedFreeDate ? (isKa ? `თავ. ${cand.expectedFreeDate}` : `Free ${cand.expectedFreeDate}`) : (isKa ? 'დაკავ.' : 'Busy'))}
                                                                </span>
                                                                <span className="block text-[9px] text-slate-400 tabular-nums mt-0.5">{cand.score}%</span>
                                                            </div>
                                                        </div>
                                                    ))
                                                ) : (
                                                    <p className="text-[11px] text-slate-400">
                                                        {isKa ? 'მუშაკების ძიება ვებში და კომუნიკატორში.' : 'Search internal & web workers in Communicator AI.'}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => handleOpenInCommunicatorAi(`Find workers for ${plan.title} in ${plan.region}`)}
                                            className="w-full py-1.5 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold transition-colors cursor-pointer"
                                        >
                                            {isKa ? 'სრული სია + ვებ-ძიება →' : 'View All Ranked + Web Search →'}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Anomaly Cards Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                        {activeAnomalies.map((anomaly) => (
                            <div 
                                key={anomaly.id}
                                className="border rounded-2xl p-4 transition-all duration-200 flex flex-col justify-between group hover:border-emerald-500/50"
                                style={{
                                    backgroundColor: 'var(--bg-subsurface, #070c18)',
                                    borderColor: 'var(--border-color, #1e293b)'
                                }}
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-2">
                                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                                            {getModuleIcon(anomaly.module)}
                                            <span className="capitalize">{anomaly.module}</span>
                                        </span>
                                        <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${getSeverityBadge(anomaly.severity)}`}>
                                            {anomaly.severity}
                                        </span>
                                    </div>
                                    <h4 className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-1">
                                        {anomaly.title}
                                    </h4>
                                    <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                                        {anomaly.description}
                                    </p>
                                </div>

                                <div 
                                    className="mt-3 pt-3 border-t flex items-center justify-between text-[11px]"
                                    style={{ borderColor: 'var(--border-color, #1e293b)' }}
                                >
                                    <div className="flex items-center gap-1.5 font-bold text-amber-400">
                                        <ArrowTrendingUpIcon className="w-3.5 h-3.5" />
                                        <span>+{anomaly.variancePercentage}% {isKa ? 'გადახრა' : 'Variance'}</span>
                                    </div>
                                    <button
                                        onClick={() => onOpenAiHub('on_demand', anomaly.module)}
                                        className="text-xs font-black text-indigo-400 hover:text-indigo-300 hover:underline cursor-pointer"
                                    >
                                        {isKa ? 'დიაგნოსტიკა →' : 'Diagnose →'}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Executive Summary & Fast Actions Footer */}
                    {latestReport && (
                        <div 
                            className="border rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                            style={{
                                backgroundColor: 'var(--bg-subsurface, #070c18)',
                                borderColor: 'var(--border-color, #1e293b)'
                            }}
                        >
                            <div className="flex items-start gap-2.5 text-slate-300">
                                <div className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg shrink-0 mt-0.5">
                                    <CheckIcon className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                    <span className="font-bold text-white mr-1.5">
                                        {isKa ? 'უახლესი AI დასკვნა:' : 'Executive AI Audit Summary:'}
                                    </span>
                                    <span className="text-slate-300 leading-relaxed">
                                        {latestReport.executiveSummary}
                                    </span>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                <button
                                    onClick={() => onOpenAiHub('interval')}
                                    className="px-3 py-1.5 rounded-xl text-slate-300 hover:text-white text-[11px] font-bold border transition-colors flex items-center gap-1 cursor-pointer"
                                    style={{
                                        backgroundColor: 'var(--bg-canvas, #090d16)',
                                        borderColor: 'var(--border-color, #1e293b)'
                                    }}
                                >
                                    <CalendarDaysIcon className="w-3.5 h-3.5 text-indigo-400" />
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

