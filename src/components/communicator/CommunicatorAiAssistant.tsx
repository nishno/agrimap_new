import React, { useState, useEffect, useCallback } from 'react';
import {
    Sparkles,
    Search,
    Users,
    Globe,
    Megaphone,
    CheckCircle2,
    Clock,
    Briefcase,
    Building2,
    MessageSquare,
    ExternalLink,
    Copy,
    Share2,
    Send,
    Loader2,
    TrendingUp,
    Calendar,
    Award,
    AlertCircle
} from 'lucide-react';
import { toast } from 'sonner';
import type {
    User,
    Employee,
    Organization,
    ForumPost,
    WorkAssignment,
    HarvestEvent,
    HarvestEntry
} from '../../types';
import {
    analyzeCommunicatorWithAi,
    type CommunicatorAiAnalysisResult,
    type RankedWorkerCandidate,
    type RankedPartnerOrPost,
    type MatchTier
} from '../../services/communicatorAiService';
import {
    publishAnnouncementToFacebook,
    publishPublicGoogleJobAnnouncement
} from '../../services/geminiService';

interface CommunicatorAiAssistantProps {
    currentUser: User | null;
    allUsers: User[];
    employees: Employee[];
    organizations: Organization[];
    forumPosts: ForumPost[];
    workAssignments: WorkAssignment[];
    harvestEvents: HarvestEvent[];
    harvestEntries?: HarvestEntry[];
    activeOrgId?: string | null;
    activeOrgName?: string;
    isKa: boolean;
    initialQuery?: string;
    onAddAnnouncement: (post: Partial<ForumPost>) => void;
    onContactWorker: (worker: RankedWorkerCandidate, mode: 'chat' | 'ticket') => void;
    onContactPartner: (partner: RankedPartnerOrPost) => void;
}

const QUICK_PROMPTS_EN = [
    'Find workers for pruning in Guria, Anaseuli',
    'Find blueberry harvest pickers available now',
    'Find agro partners & buyers for citrus in Adjara',
    'Find tractor driver & spraying crew'
];

const QUICK_PROMPTS_KA = [
    'იპოვე მუშები გასხვლისთვის გურიაში, ანასეულში',
    'იპოვე თავისუფალი მკრეფავები მოცვის მოსავლისთვის',
    'იპოვე აგრო პარტნიორები და მყიდველები აჭარაში',
    'იპოვე ტრაქტორისტი და შეწამვლის ბრიგადა'
];

const tierStyle = (tier: MatchTier) => {
    if (tier === 'best') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (tier === 'strong') return 'bg-sky-50 text-sky-700 border-sky-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
};

const tierLabel = (tier: MatchTier, isKa: boolean) => {
    if (tier === 'best') return isKa ? 'საუკეთესო ვარიანტი' : 'Best Match';
    if (tier === 'strong') return isKa ? 'ძლიერი ვარიანტი' : 'Strong Match';
    return isKa ? 'ნორმალური' : 'Normal';
};

const isSafeHttpUrl = (url?: string) => typeof url === 'string' && /^https?:\/\//i.test(url.trim());

export const CommunicatorAiAssistant: React.FC<CommunicatorAiAssistantProps> = ({
    currentUser,
    allUsers,
    employees,
    organizations,
    forumPosts,
    workAssignments,
    harvestEvents,
    harvestEntries = [],
    activeOrgId = null,
    activeOrgName,
    isKa,
    initialQuery,
    onAddAnnouncement,
    onContactWorker,
    onContactPartner
}) => {
    const [query, setQuery] = useState(initialQuery || '');
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [result, setResult] = useState<CommunicatorAiAnalysisResult | null>(null);
    const [resultTab, setResultTab] = useState<'INTERNAL' | 'WEB' | 'PUBLISH'>('INTERNAL');

    // Editable announcement publish state
    const [draftTitle, setDraftTitle] = useState('');
    const [draftBody, setDraftBody] = useState('');
    const [draftRegion, setDraftRegion] = useState('');
    const [draftWorkType, setDraftWorkType] = useState('');

    // External publish feedback
    const [isPublishingFb, setIsPublishingFb] = useState(false);
    const [fbResult, setFbResult] = useState<{
        ok: boolean;
        configured: boolean;
        postUrl?: string;
        shareUrl?: string;
        message: string;
    } | null>(null);

    const [isPublishingGoogle, setIsPublishingGoogle] = useState(false);
    const [googleJobResult, setGoogleJobResult] = useState<{
        ok: boolean;
        publicUrl?: string;
        message: string;
    } | null>(null);

    const runAnalysis = useCallback(
        async (rawInput: string) => {
            const clean = rawInput.trim();
            if (!clean) return;
            setIsAnalyzing(true);
            setFbResult(null);
            setGoogleJobResult(null);
            try {
                const analysis = await analyzeCommunicatorWithAi({
                    query: clean,
                    allUsers,
                    employees,
                    organizations,
                    forumPosts,
                    workAssignments,
                    harvestEvents,
                    harvestEntries,
                    activeOrgId,
                    activeOrgName,
                    language: isKa ? 'ka' : 'en'
                });
                setResult(analysis);
                setDraftTitle(isKa ? analysis.draftAnnouncement.titleKa : analysis.draftAnnouncement.titleEn);
                setDraftBody(isKa ? analysis.draftAnnouncement.bodyKa : analysis.draftAnnouncement.bodyEn);
                setDraftRegion(analysis.draftAnnouncement.region);
                setDraftWorkType(analysis.draftAnnouncement.workType);
            } catch (err: any) {
                toast.error(err?.message || (isKa ? 'AI ანალიზის შეცდომა' : 'AI analysis error'));
            } finally {
                setIsAnalyzing(false);
            }
        },
        [allUsers, employees, organizations, forumPosts, workAssignments, harvestEvents, harvestEntries, activeOrgId, activeOrgName, isKa]
    );

    useEffect(() => {
        if (initialQuery && initialQuery.trim()) {
            setQuery(initialQuery);
            runAnalysis(initialQuery);
        }
    }, [initialQuery, runAnalysis]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        runAnalysis(query);
    };

    const handlePublishToAgriMap = () => {
        if (!draftTitle.trim() || !draftBody.trim()) return;
        onAddAnnouncement({
            title: draftTitle.trim(),
            content: `${draftBody.trim()}\n\n[${draftWorkType || 'Work'} · ${draftRegion || 'Georgia'}]`,
            authorId: currentUser?.id,
            authorName: currentUser?.name || activeOrgName || 'AgriMapPro',
            organizationId: activeOrgId || undefined,
            isAnnouncement: true,
            tags: ['AI-Recruitment', draftWorkType || 'Work', draftRegion || 'Georgia'].filter(Boolean)
        } as unknown as Partial<ForumPost>);
        toast.success(isKa ? 'განცხადება გამოქვეყნდა AgriMap-ზე!' : 'Announcement published to AgriMap!');
    };

    const handlePublishToFacebook = async () => {
        if (!draftBody.trim()) return;
        setIsPublishingFb(true);
        try {
            const res = await publishAnnouncementToFacebook({
                title: draftTitle.trim(),
                message: draftBody.trim(),
                link: googleJobResult?.publicUrl || (typeof window !== 'undefined' ? window.location.origin : undefined)
            });
            setFbResult(res);
            if (res.ok) {
                toast.success(isKa ? 'გამოქვეყნდა Facebook გვერდზე!' : 'Published to AgriMapPro Facebook Page!');
            } else {
                toast.info(res.message);
            }
        } finally {
            setIsPublishingFb(false);
        }
    };

    const handlePublishGoogleJob = async () => {
        if (!draftTitle.trim() || !draftBody.trim()) return;
        setIsPublishingGoogle(true);
        try {
            const res = await publishPublicGoogleJobAnnouncement({
                title: draftTitle.trim(),
                description: draftBody.trim(),
                region: draftRegion.trim() || 'Georgia',
                workType: draftWorkType.trim() || 'Agricultural Work',
                organizationName: activeOrgName && activeOrgName !== 'Personal Account' ? activeOrgName : 'AgriMapPro'
            });
            setGoogleJobResult(res);
            if (res.ok) {
                toast.success(isKa ? 'Google Jobs საჯარო გვერდი შეიქმნა!' : 'Google JobPosting public page created!');
            } else {
                toast.info(res.message);
            }
        } finally {
            setIsPublishingGoogle(false);
        }
    };

    const handleCopyPost = async (textToCopy: string) => {
        try {
            await navigator.clipboard.writeText(textToCopy);
            toast.success(isKa ? 'ტექსტი დაკოპირდა!' : 'Copied to clipboard!');
        } catch {
            toast.error(isKa ? 'კოპირება ვერ მოხერხდა' : 'Copy failed');
        }
    };

    const prompts = isKa ? QUICK_PROMPTS_KA : QUICK_PROMPTS_EN;

    return (
        <div className="flex flex-col h-full bg-slate-50/70 overflow-hidden">
            {/* Search & Prompt Header */}
            <div className="p-4 bg-white border-b border-slate-200 space-y-3 shrink-0">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>{isKa ? 'AI მუშახელის და პარტნიორების ძიება' : 'AI Worker & Partner Finder'}</span>
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {isKa
                                ? 'აანალიზებს პროფილებს, სტატუსს (თავისუფალი/დაკავებული + გათავისუფლების თარიღი), HR ხელფასებს, განცხადებებს, ფორუმს და ვებ-ძიებას.'
                                : 'Analyzes profiles, Free/Busy status & free dates, HR payroll history, announcements, partners, forum, and external web portals.'}
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder={
                                isKa
                                    ? 'მაგ: იპოვე მუშები გასხვლისთვის გურიაში, ანასეულში...'
                                    : 'e.g. Find workers for pruning in Guria, Anaseuli...'
                            }
                            className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition-all"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={isAnalyzing || !query.trim()}
                        className="px-4 py-2.5 bg-slate-900 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                    >
                        {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        <span>{isKa ? 'ძიება' : 'Analyze'}</span>
                    </button>
                </form>

                {/* Quick Example Prompts */}
                <div className="flex flex-wrap gap-1.5">
                    {prompts.map((p, idx) => (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => {
                                setQuery(p);
                                runAnalysis(p);
                            }}
                            className="text-[11px] font-medium px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg border border-slate-200/80 transition-colors text-left cursor-pointer"
                        >
                            {p}
                        </button>
                    ))}
                </div>
            </div>

            {/* Results Sub-Navigation (Internal System vs External Web vs Publish) */}
            {result && (
                <div className="px-4 pt-2.5 bg-white border-b border-slate-200 flex gap-1.5 shrink-0 overflow-x-auto scrollbar-hide">
                    <button
                        type="button"
                        onClick={() => setResultTab('INTERNAL')}
                        className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                            resultTab === 'INTERNAL'
                                ? 'border-emerald-600 text-emerald-700'
                                : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                    >
                        <Users className="w-3.5 h-3.5" />
                        <span>
                            {isKa ? 'სისტემა + HR' : 'Internal System'} ({result.internalWorkers.length + result.internalPartnersAndPosts.length})
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setResultTab('WEB')}
                        className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                            resultTab === 'WEB'
                                ? 'border-indigo-600 text-indigo-700'
                                : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                    >
                        <Globe className="w-3.5 h-3.5" />
                        <span>
                            {isKa ? 'ვებ-ძიება (service.ge / hr.ge / FB)' : 'External Web'} ({result.webLeads.length})
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setResultTab('PUBLISH')}
                        className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                            resultTab === 'PUBLISH'
                                ? 'border-slate-900 text-slate-900'
                                : 'border-transparent text-slate-500 hover:text-slate-900'
                        }`}
                    >
                        <Megaphone className="w-3.5 h-3.5" />
                        <span>{isKa ? 'გამოქვეყნება (FB / Google)' : 'Publish Web / FB'}</span>
                    </button>
                </div>
            )}

            {/* Main Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {!result && !isAnalyzing && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
                        <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                            <Sparkles className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                            <h4 className="text-sm font-bold text-slate-900">
                                {isKa ? 'დაუსვით AI-ს დავალება მუშახელის ან პარტნიორების მოსაძებნად' : 'Ask AI to find workers, crews, or agricultural partners'}
                            </h4>
                            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                                {isKa
                                    ? 'AI დაალაგებს ვარიანტებს საუკეთესოდან ნორმალურამდე, შეამოწმებს „თავისუფალი“ სტატუსს, დაკავებული საუკეთესო კანდიდატების გათავისუფლების თარიღს, HR-ში ნამუშევარ ისტორიასა და ხელფასს, ასევე მოძებნის service.ge, hr.ge და Facebook-ზე.'
                                    : 'AI ranks candidates from Best to Normal, checks Free status, shows expected free dates for top busy workers, compares HR payroll & work history, searches external portals (service.ge, hr.ge, Facebook), and drafts publish-ready announcements.'}
                            </p>
                        </div>
                    </div>
                )}

                {isAnalyzing && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col items-center justify-center gap-3">
                        <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
                        <p className="text-xs font-semibold text-slate-600">
                            {isKa
                                ? 'მიმდინარეობს პროფილების, HR ხელფასების, განცხადებების და ვებ-ძიების ანალიზი...'
                                : 'Analyzing profiles, availability schedules, HR payroll history, partners & web portals...'}
                        </p>
                    </div>
                )}

                {/* TAB 1: INTERNAL SYSTEM (SORTED BEST -> NORMAL) */}
                {result && !isAnalyzing && resultTab === 'INTERNAL' && (
                    <div className="space-y-4">
                        {/* Context Summary Strip */}
                        <div className="grid grid-cols-3 gap-2">
                            <div className="bg-white border border-slate-200 rounded-xl p-2.5">
                                <p className="text-[10px] font-semibold text-slate-400 uppercase">{isKa ? 'სამუშაო' : 'Detected Task'}</p>
                                <p className="text-xs font-bold text-slate-900 truncate mt-0.5">{result.detectedTask}</p>
                            </div>
                            <div className="bg-white border border-slate-200 rounded-xl p-2.5">
                                <p className="text-[10px] font-semibold text-slate-400 uppercase">{isKa ? 'რეგიონი' : 'Region'}</p>
                                <p className="text-xs font-bold text-slate-900 truncate mt-0.5">{result.detectedRegion}</p>
                            </div>
                            <div className="bg-white border border-slate-200 rounded-xl p-2.5">
                                <p className="text-[10px] font-semibold text-slate-400 uppercase">{isKa ? 'ნაპოვნი' : 'Matched'}</p>
                                <p className="text-xs font-bold text-emerald-700 tabular-nums mt-0.5">
                                    {result.internalWorkers.length} {isKa ? 'მუშაკი' : 'Workers'} · {result.internalPartnersAndPosts.length} {isKa ? 'პარტნიორი' : 'Partners'}
                                </p>
                            </div>
                        </div>

                        {/* Workers List (Best -> Normal) */}
                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                                    <Award className="w-3.5 h-3.5 text-emerald-600" />
                                    {isKa ? 'მუშახელი და სპეციალისტები (საუკეთესო → ნორმალური)' : 'Ranked Workers & Specialists (Best → Normal)'}
                                </h4>
                            </div>

                            {result.internalWorkers.length === 0 ? (
                                <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs text-slate-500">
                                    {isKa
                                        ? 'სისტემაში შესაბამისი მუშაკი არ მოიძებნა — შეამოწმეთ „ვებ-ძიება“ ან გამოაქვეყნეთ განცხადება Facebook/Google-ზე.'
                                        : 'No internal worker profiles matched yet — switch to External Web or publish an announcement to Facebook/Google.'}
                                </div>
                            ) : (
                                result.internalWorkers.map((w) => (
                                    <div key={w.id} className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-xs hover:border-emerald-300 transition-colors">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center flex-wrap gap-1.5">
                                                    <span className="text-sm font-bold text-slate-900 truncate">{w.name}</span>
                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${tierStyle(w.tier)}`}>
                                                        {tierLabel(w.tier, isKa)} · {w.score}%
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-500 mt-0.5">
                                                    {w.region}{w.roles.length > 0 ? ` · ${w.roles.slice(0, 2).join(', ')}` : ''}
                                                    {w.phone ? ` · ${w.phone}` : ''}
                                                </p>
                                            </div>
                                            {/* Availability Status */}
                                            {w.isFree ? (
                                                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                    {isKa ? 'თავისუფალია' : 'Free Now'}
                                                </span>
                                            ) : (
                                                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                                                    <Clock className="w-3.5 h-3.5" />
                                                    {w.expectedFreeDate
                                                        ? (isKa ? `თავისუფალი: ${w.expectedFreeDate}` : `Free on ${w.expectedFreeDate}`)
                                                        : (isKa ? 'დაკავებულია' : 'Currently Busy')}
                                                </span>
                                            )}
                                        </div>

                                        {/* Busy Explanation if Top Candidate is Busy */}
                                        {!w.isFree && (w.busyReason || w.expectedFreeDate) && (
                                            <div className="px-3 py-2 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2">
                                                <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                                <span>
                                                    {w.busyReason ? `${w.busyReason}. ` : ''}
                                                    {w.expectedFreeDate
                                                        ? (isKa
                                                            ? `მოსალოდნელი გათავისუფლების თარიღი: ${w.expectedFreeDate} (დაგეგმილი სამუშაოს/მოსავლის მიხედვით).`
                                                            : `Estimated free date: ${w.expectedFreeDate} based on active schedule.`)
                                                        : (isKa
                                                            ? 'დაკავებულია, თუმცა მაღალი შეთავსების გამო შეგიძლიათ წინასწარ დაჯავშნოთ.'
                                                            : 'Currently occupied, surfaced because of strong skill/history match.')}
                                                </span>
                                            </div>
                                        )}

                                        {/* HR Payroll & Work History Cross-Check */}
                                        <div className={`p-2.5 rounded-xl border text-xs ${
                                            w.hrInsight.workedWithUsBefore
                                                ? 'bg-indigo-50/60 border-indigo-200/80 text-indigo-950'
                                                : 'bg-slate-50 border-slate-200/80 text-slate-600'
                                        }`}>
                                            <div className="flex items-center justify-between gap-2 font-semibold mb-1">
                                                <span className="flex items-center gap-1.5">
                                                    <Briefcase className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                                    {w.hrInsight.workedWithUsBefore
                                                        ? (isKa ? 'HR შედარება: ნამუშევარია ჩვენს კომპანიაში' : 'HR Cross-Check: Worked With Our Company')
                                                        : (isKa ? 'HR შედარება: ახალი კანდიდატი' : 'HR Cross-Check: New to Company')}
                                                </span>
                                                {w.hrInsight.paymentRate ? (
                                                    <span className="tabular-nums text-[11px] font-bold text-indigo-700">
                                                        {w.hrInsight.paymentRate} ₾/{w.hrInsight.paymentType || 'unit'}
                                                        {w.hrInsight.companyAvgRate ? ` (avg ${w.hrInsight.companyAvgRate} ₾)` : ''}
                                                    </span>
                                                ) : null}
                                            </div>
                                            <p className="text-[11px] leading-relaxed">{w.hrInsight.recommendation}</p>
                                            {w.hrInsight.workedWithUsBefore && (
                                                <div className="flex flex-wrap gap-3 mt-1.5 text-[11px] font-medium text-indigo-800 tabular-nums">
                                                    <span>{isKa ? 'დავალებები' : 'Tasks'}: {w.hrInsight.completedTasksCount}</span>
                                                    <span>{isKa ? 'მოსავალი' : 'Harvest'}: {w.hrInsight.totalHarvestKg.toFixed(1)} kg</span>
                                                    {w.hrInsight.totalEarned > 0 && (
                                                        <span>{isKa ? 'გამომუშავება' : 'Earned'}: {w.hrInsight.totalEarned.toFixed(0)} ₾</span>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* Match Reasons & Quick Contact */}
                                        <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                                            <div className="flex flex-wrap gap-1">
                                                {w.reasons.slice(0, 3).map((r, i) => (
                                                    <span key={i} className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                                        {r}
                                                    </span>
                                                ))}
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => onContactWorker(w, 'chat')}
                                                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                                >
                                                    <MessageSquare className="w-3 h-3" />
                                                    <span>{isKa ? 'მიწერა' : 'Message'}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onContactWorker(w, 'ticket')}
                                                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer transition-colors"
                                                >
                                                    {isKa ? 'შეთავაზება' : 'Send Offer'}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Partners, Announcements & Forum Matches */}
                        {result.internalPartnersAndPosts.length > 0 && (
                            <div className="space-y-2 pt-2">
                                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                                    <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                                    {isKa ? 'პარტნიორები, განცხადებები და ფორუმი' : 'Matched Partners, Announcements & Forum'}
                                </h4>
                                {result.internalPartnersAndPosts.map((item) => (
                                    <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-3 flex items-start justify-between gap-3">
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex items-center flex-wrap gap-1.5">
                                                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                                    {item.kind}
                                                </span>
                                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${tierStyle(item.tier)}`}>
                                                    {tierLabel(item.tier, isKa)} · {item.score}%
                                                </span>
                                                <span className="text-xs font-bold text-slate-900 truncate">{item.title}</span>
                                            </div>
                                            <p className="text-[11px] text-slate-500">{item.subtitle} · {item.region}</p>
                                            <p className="text-xs text-slate-700 line-clamp-2">{item.summary}</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => onContactPartner(item)}
                                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold shrink-0 cursor-pointer"
                                        >
                                            {isKa ? 'კონტაქტი' : 'Contact'}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 2: EXTERNAL WEB SEARCH (service.ge, hr.ge, jobs.ge, Facebook) */}
                {result && !isAnalyzing && resultTab === 'WEB' && (
                    <div className="space-y-3">
                        <div className="bg-white border border-indigo-200 rounded-2xl p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                                    <Globe className="w-4 h-4 text-indigo-600" />
                                    {result.webSearchMode === 'live_google_search'
                                        ? (isKa ? 'პირდაპირი Google Search AI შედეგი' : 'Live Google Search Grounded AI Result')
                                        : (isKa ? 'გარე ვებ-პორტალები (საქართველო)' : 'External Web Recruitment Portals (Georgia)')}
                                </span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                    result.webSearchMode === 'live_google_search'
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                }`}>
                                    {result.webSearchMode === 'live_google_search' ? 'LIVE WEB' : 'PORTALS'}
                                </span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">{result.webAiSummary}</p>
                            {result.upstreamNotice && result.webSearchMode !== 'live_google_search' && (
                                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>{result.upstreamNotice.message}</span>
                                </p>
                            )}
                        </div>

                        <div className="space-y-2">
                            {result.webLeads.map((lead, idx) => (
                                <div key={`${lead.source}-${idx}`} className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-start justify-between gap-3 hover:border-indigo-300 transition-colors">
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                                lead.kind === 'grounded'
                                                    ? 'bg-emerald-50 text-emerald-700'
                                                    : 'bg-slate-100 text-slate-600'
                                            }`}>
                                                {lead.source}
                                            </span>
                                            <h5 className="text-xs font-bold text-slate-900">{lead.title}</h5>
                                        </div>
                                        <p className="text-xs text-slate-600 leading-relaxed">{lead.snippet}</p>
                                    </div>
                                    {isSafeHttpUrl(lead.url) && (
                                        <a
                                            href={lead.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors"
                                        >
                                            <span>{isKa ? 'გახსნა' : 'Open'}</span>
                                            <ExternalLink className="w-3 h-3" />
                                        </a>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* TAB 3: PUBLISH ANNOUNCEMENT (AgriMap + Facebook Page AgriMapPro + Google Jobs) */}
                {result && !isAnalyzing && resultTab === 'PUBLISH' && (
                    <div className="space-y-3">
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                                    <Megaphone className="w-4 h-4 text-emerald-600" />
                                    {isKa ? 'AI-ს მომზადებული განცხადება (AgriMap + Facebook + Google)' : 'AI-Drafted Recruitment Post (AgriMap + Facebook + Google)'}
                                </h4>
                                <button
                                    type="button"
                                    onClick={() => handleCopyPost(result.draftAnnouncement.socialPostText)}
                                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 cursor-pointer"
                                >
                                    <Copy className="w-3 h-3" />
                                    <span>{isKa ? 'ორენოვანი კოპირება' : 'Copy KA+EN'}</span>
                                </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label className="text-[10px] font-semibold text-slate-500 uppercase">{isKa ? 'სამუშაოს ტიპი' : 'Work Type'}</label>
                                    <input
                                        type="text"
                                        value={draftWorkType}
                                        onChange={e => setDraftWorkType(e.target.value)}
                                        className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:bg-white focus:border-emerald-500"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-semibold text-slate-500 uppercase">{isKa ? 'ლოკაცია / რეგიონი' : 'Region / Village'}</label>
                                    <input
                                        type="text"
                                        value={draftRegion}
                                        onChange={e => setDraftRegion(e.target.value)}
                                        className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 outline-none focus:bg-white focus:border-emerald-500"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-semibold text-slate-500 uppercase">{isKa ? 'სათაური' : 'Announcement Title'}</label>
                                <input
                                    type="text"
                                    value={draftTitle}
                                    onChange={e => setDraftTitle(e.target.value)}
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 outline-none focus:bg-white focus:border-emerald-500"
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-semibold text-slate-500 uppercase">{isKa ? 'ტექსტი' : 'Announcement Description'}</label>
                                <textarea
                                    rows={4}
                                    value={draftBody}
                                    onChange={e => setDraftBody(e.target.value)}
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:bg-white focus:border-emerald-500 resize-none"
                                />
                            </div>

                            {/* 3 Publishing Channels */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={handlePublishToAgriMap}
                                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                >
                                    <Send className="w-3.5 h-3.5" />
                                    <span>{isKa ? 'AgriMap-ზე დამატება' : 'Post to AgriMap'}</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={isPublishingFb}
                                    onClick={handlePublishToFacebook}
                                    className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                >
                                    {isPublishingFb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Share2 className="w-3.5 h-3.5" />}
                                    <span>{isKa ? 'Facebook გვერდზე' : 'Publish Facebook'}</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={isPublishingGoogle}
                                    onClick={handlePublishGoogleJob}
                                    className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                >
                                    {isPublishingGoogle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <TrendingUp className="w-3.5 h-3.5" />}
                                    <span>{isKa ? 'Google Jobs გვერდი' : 'Google Job Page'}</span>
                                </button>
                            </div>

                            {/* Feedback Banners */}
                            {fbResult && (
                                <div className={`p-3 rounded-xl border text-xs space-y-2 ${
                                    fbResult.ok
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                        : 'bg-blue-50 border-blue-200 text-blue-900'
                                }`}>
                                    <p className="font-medium">{fbResult.message}</p>
                                    <div className="flex flex-wrap gap-2">
                                        {fbResult.postUrl && isSafeHttpUrl(fbResult.postUrl) && (
                                            <a
                                                href={fbResult.postUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold text-[11px]"
                                            >
                                                <span>{isKa ? 'პოსტის ნახვა' : 'View Facebook Post'}</span>
                                                <ExternalLink className="w-3 h-3" />
                                            </a>
                                        )}
                                        {fbResult.shareUrl && isSafeHttpUrl(fbResult.shareUrl) && (
                                            <a
                                                href={fbResult.shareUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 text-white font-semibold text-[11px]"
                                            >
                                                <span>{isKa ? 'გაზიარება Facebook-ზე' : 'Open Facebook Share'}</span>
                                                <ExternalLink className="w-3 h-3" />
                                            </a>
                                        )}
                                    </div>
                                </div>
                            )}

                            {googleJobResult && (
                                <div className={`p-3 rounded-xl border text-xs space-y-2 ${
                                    googleJobResult.ok
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                        : 'bg-amber-50 border-amber-200 text-amber-900'
                                }`}>
                                    <p className="font-medium">{googleJobResult.message}</p>
                                    {googleJobResult.publicUrl && (
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <a
                                                href={googleJobResult.publicUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold text-[11px]"
                                            >
                                                <span>{isKa ? 'საჯარო გვერდის გახსნა' : 'Open Google Job Page'}</span>
                                                <ExternalLink className="w-3 h-3" />
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() => handleCopyPost(googleJobResult.publicUrl || '')}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold text-[11px] cursor-pointer"
                                            >
                                                <Copy className="w-3 h-3" />
                                                <span>{isKa ? 'ბმულის კოპირება' : 'Copy Link'}</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default CommunicatorAiAssistant;
