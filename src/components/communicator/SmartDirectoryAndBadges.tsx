import React, { useMemo, useState } from 'react';
import {
    Hash,
    Sparkles,
    AtSign,
    Star,
    FolderOpen,
    CheckCircle2,
    Lightbulb,
    Pin,
    Brain,
    Loader2,
    X,
    Link2,
    BookOpen,
    Check
} from 'lucide-react';
import { toast } from 'sonner';
import type { ForumPost, User } from '../../types';
import { executeGeminiCall } from '../../services/geminiService';
import { enqueueZeroLagKnowledgeIndex } from '../../services/zeroLagKnowledgeIndexer';

export type SmartDirectoryKey = 'ALL' | '#' | '!' | '@' | '*' | '/';

export interface SmartDirectoryStats {
    allCount: number;
    topics: Array<{ tag: string; count: number }>;
    aiCount: number;
    mentions: Array<{ tag: string; count: number }>;
    importantCount: number;
    modules: Array<{ tag: string; count: number }>;
}

const HASHTAG_RE = /#[\p{L}\p{N}_-]+/gu;
const MODULE_RE = /(?:^|\s)(\/[\p{L}\p{N}_-]+)/gu;
const MENTION_RE = /(?:@[\p{L}\p{N}_.-]+|\b(?:C|I|W|Comp)-\d{3,8}\b)/gu;
const BANG_TRIGGER_RE = /(?:^|\s)![\p{L}\p{N}_-]*/u;

export function extractHashtags(text: string): string[] {
    if (!text) return [];
    const matches = text.match(HASHTAG_RE) || [];
    return Array.from(new Set(matches.map(m => m.trim())));
}

export function extractModuleRefs(text: string): string[] {
    if (!text) return [];
    const results: string[] = [];
    let match: RegExpExecArray | null;
    const regex = new RegExp(MODULE_RE.source, 'gu');
    while ((match = regex.exec(text)) !== null) {
        if (match[1]) results.push(match[1].trim());
    }
    return Array.from(new Set(results));
}

export function extractMentions(text: string): string[] {
    if (!text) return [];
    const matches = text.match(MENTION_RE) || [];
    return Array.from(new Set(matches.map(m => m.trim())));
}

export function hasAiBangTrigger(text: string): boolean {
    if (!text) return false;
    return BANG_TRIGGER_RE.test(text);
}

export function getPostSmartMetadata(post: ForumPost) {
    const combined = `${post.title || ''} ${post.content || ''}`;
    const topics = Array.from(new Set([...(post.extractedTopics || []), ...extractHashtags(combined)]));
    const modules = Array.from(
        new Set([
            ...(post.extractedModules || []),
            ...extractModuleRefs(combined),
            ...(post.decisionProtocol?.linkedModuleRef ? [post.decisionProtocol.linkedModuleRef] : [])
        ])
    );
    const mentions = Array.from(new Set([...(post.extractedMentions || []), ...extractMentions(combined)]));
    const isAiSignal = Boolean(post.aiAnalysis?.summary || hasAiBangTrigger(combined));
    const isImportantGroup = Boolean(
        post.isImportant || post.isProblemSolved || post.isDecisionFound || post.addedToKnowledgeBase
    );
    return { topics, modules, mentions, isAiSignal, isImportantGroup };
}

export function computeSmartDirectoryStats(posts: ForumPost[]): SmartDirectoryStats {
    const topicMap = new Map<string, number>();
    const mentionMap = new Map<string, number>();
    const moduleMap = new Map<string, number>();
    let aiCount = 0;
    let importantCount = 0;

    for (const post of posts) {
        const meta = getPostSmartMetadata(post);
        meta.topics.forEach(t => topicMap.set(t, (topicMap.get(t) || 0) + 1));
        meta.mentions.forEach(m => mentionMap.set(m, (mentionMap.get(m) || 0) + 1));
        meta.modules.forEach(mod => moduleMap.set(mod, (moduleMap.get(mod) || 0) + 1));
        if (meta.isAiSignal) aiCount += 1;
        if (meta.isImportantGroup) importantCount += 1;
    }

    const sortEntries = (map: Map<string, number>) =>
        Array.from(map.entries())
            .map(([tag, count]) => ({ tag, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 12);

    return {
        allCount: posts.length,
        topics: sortEntries(topicMap),
        aiCount,
        mentions: sortEntries(mentionMap),
        importantCount,
        modules: sortEntries(moduleMap)
    };
}

export function filterPostsBySmartDirectory(
    posts: ForumPost[],
    activeKey: SmartDirectoryKey,
    subFilter: string | null
): ForumPost[] {
    if (activeKey === 'ALL') return posts;

    return posts.filter(post => {
        const meta = getPostSmartMetadata(post);
        if (activeKey === '#') {
            if (meta.topics.length === 0) return false;
            return subFilter ? meta.topics.includes(subFilter) : true;
        }
        if (activeKey === '!') {
            return meta.isAiSignal;
        }
        if (activeKey === '@') {
            if (meta.mentions.length === 0) return false;
            return subFilter ? meta.mentions.includes(subFilter) : true;
        }
        if (activeKey === '*') {
            if (!meta.isImportantGroup) return false;
            if (!subFilter) return true;
            if (subFilter === 'important') return Boolean(post.isImportant);
            if (subFilter === 'solved') return Boolean(post.isProblemSolved);
            if (subFilter === 'decision') return Boolean(post.isDecisionFound);
            if (subFilter === 'kb') return Boolean(post.addedToKnowledgeBase);
            return true;
        }
        if (activeKey === '/') {
            if (meta.modules.length === 0) return false;
            return subFilter ? meta.modules.includes(subFilter) : true;
        }
        return true;
    });
}

// ============================================================================
// SMART DIRECTORY BAR (BOTTOM NAVIGATION OF COMMUNICATOR & FORUM)
// ============================================================================
interface SmartDirectoryBarProps {
    posts: ForumPost[];
    activeKey: SmartDirectoryKey;
    subFilter: string | null;
    onSelectKey: (key: SmartDirectoryKey) => void;
    onSelectSubFilter: (value: string | null) => void;
    onQuickInsertToken?: (token: string) => void;
    isKa: boolean;
}

export const SmartDirectoryBar: React.FC<SmartDirectoryBarProps> = ({
    posts,
    activeKey,
    subFilter,
    onSelectKey,
    onSelectSubFilter,
    onQuickInsertToken,
    isKa
}) => {
    const stats = useMemo(() => computeSmartDirectoryStats(posts), [posts]);

    const tabs: Array<{
        key: SmartDirectoryKey;
        symbol: string;
        label: string;
        count: number;
        icon: React.ReactNode;
        accent: string;
    }> = [
        {
            key: 'ALL',
            symbol: 'All',
            label: isKa ? 'ყველა' : 'All',
            count: stats.allCount,
            icon: <BookOpen size={13} />,
            accent: 'text-slate-700 border-slate-900 bg-slate-100'
        },
        {
            key: '#',
            symbol: '#',
            label: isKa ? 'თემები' : 'Topics',
            count: stats.topics.reduce((s, t) => s + t.count, 0),
            icon: <Hash size={13} />,
            accent: 'text-emerald-700 border-emerald-600 bg-emerald-50'
        },
        {
            key: '!',
            symbol: '!',
            label: isKa ? 'AI ანალიზი' : 'AI Signals',
            count: stats.aiCount,
            icon: <Sparkles size={13} />,
            accent: 'text-indigo-700 border-indigo-600 bg-indigo-50'
        },
        {
            key: '@',
            symbol: '@',
            label: isKa ? 'ხალხი' : 'People',
            count: stats.mentions.reduce((s, m) => s + m.count, 0),
            icon: <AtSign size={13} />,
            accent: 'text-blue-700 border-blue-600 bg-blue-50'
        },
        {
            key: '*',
            symbol: '*',
            label: isKa ? 'მნიშვნელოვანი' : 'Decisions',
            count: stats.importantCount,
            icon: <Star size={13} />,
            accent: 'text-amber-700 border-amber-600 bg-amber-50'
        },
        {
            key: '/',
            symbol: '/',
            label: isKa ? 'მოდულები' : 'Modules',
            count: stats.modules.reduce((s, m) => s + m.count, 0),
            icon: <FolderOpen size={13} />,
            accent: 'text-cyan-700 border-cyan-600 bg-cyan-50'
        }
    ];

    const subItems = useMemo(() => {
        if (activeKey === '#') {
            const defaults = ['#მორწყვა', '#მოსავალი2026', '#წამლობა'];
            const existing = stats.topics.map(t => ({ value: t.tag, label: `${t.tag} (${t.count})` }));
            if (existing.length > 0) return existing;
            return defaults.map(d => ({ value: d, label: d, isSuggestion: true }));
        }
        if (activeKey === '@') {
            return stats.mentions.map(m => ({ value: m.tag, label: `${m.tag} (${m.count})` }));
        }
        if (activeKey === '/') {
            const defaults = ['/სექტორი-4', '/საწყობი', '/კრეფა', '/ტექნიკა'];
            const existing = stats.modules.map(m => ({ value: m.tag, label: `${m.tag} (${m.count})` }));
            if (existing.length > 0) return existing;
            return defaults.map(d => ({ value: d, label: d, isSuggestion: true }));
        }
        if (activeKey === '*') {
            return [
                { value: 'important', label: isKa ? '⭐ მნიშვნელოვანი' : '⭐ Important' },
                { value: 'decision', label: isKa ? '💡 გადაწყვეტილება' : '💡 Decisions' },
                { value: 'solved', label: isKa ? '✅ გადაჭრილი' : '✅ Solved' },
                { value: 'kb', label: isKa ? '📌 ცოდნის ბაზა' : '📌 Knowledge Base' }
            ];
        }
        return [];
    }, [activeKey, stats, isKa]);

    return (
        <div className="border-t border-slate-200 bg-slate-50/95 shrink-0">
            {/* Dynamic sub-filter strip when a symbol is selected */}
            {activeKey !== 'ALL' && (
                <div className="px-3 py-1.5 border-b border-slate-200/80 bg-white flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                    <button
                        type="button"
                        onClick={() => onSelectSubFilter(null)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            !subFilter
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                        }`}
                    >
                        {isKa ? 'ყველა' : 'All'}
                    </button>

                    {subItems.length === 0 ? (
                        <span className="text-[11px] text-slate-400 whitespace-nowrap">
                            {activeKey === '!'
                                ? (isKa ? 'გამოიყენეთ ! შეტყობინებაში ან ღილაკი „🧠 გააანალიზე AI-თ“' : 'Use ! trigger or 🧠 Analyze with AI')
                                : (isKa ? 'ჩანაწერები არ მოიძებნა — დაამატეთ შეტყობინებაში' : 'No tagged entries yet')}
                        </span>
                    ) : (
                        subItems.map((item: any) => (
                            <button
                                key={item.value}
                                type="button"
                                onClick={() => {
                                    if (item.isSuggestion && onQuickInsertToken) {
                                        onQuickInsertToken(`${item.value} `);
                                    } else {
                                        onSelectSubFilter(subFilter === item.value ? null : item.value);
                                    }
                                }}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                    subFilter === item.value
                                        ? 'bg-indigo-600 text-white'
                                        : item.isSuggestion
                                        ? 'text-slate-500 border border-dashed border-slate-300 hover:border-indigo-400 hover:text-indigo-700'
                                        : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                                }`}
                            >
                                {item.label}
                            </button>
                        ))
                    )}
                </div>
            )}

            {/* Main Smart Directory Symbol Tabs */}
            <div className="px-2 py-1.5 flex items-center gap-1 overflow-x-auto scrollbar-hide" role="tablist" aria-label="Smart Directory Bar">
                {tabs.map(tab => {
                    const isActive = activeKey === tab.key;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => {
                                onSelectKey(tab.key);
                                onSelectSubFilter(null);
                            }}
                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                isActive
                                    ? tab.accent
                                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white'
                            }`}
                            title={`${tab.symbol} ${tab.label}`}
                        >
                            {tab.icon}
                            <span>{tab.label}</span>
                            <span className="text-[10px] font-mono tabular-nums opacity-75">
                                {tab.count}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

// ============================================================================
// 5 MESSAGE ACTION BADGES + DECISION PROTOCOL MODAL
// ============================================================================
interface MessageActionBadgesProps {
    post: ForumPost;
    activeOrgId: string | null;
    currentUser: User | null;
    onUpdatePost?: (postId: string, updates: Partial<ForumPost>) => void;
    isKa: boolean;
}

export const MessageActionBadges: React.FC<MessageActionBadgesProps> = ({
    post,
    activeOrgId,
    currentUser,
    onUpdatePost,
    isKa
}) => {
    const [analyzing, setAnalyzing] = useState(false);
    const [decisionModalOpen, setDecisionModalOpen] = useState(false);
    const [protocolDetails, setProtocolDetails] = useState(post.decisionProtocol?.summary || '');
    const [linkedModule, setLinkedModule] = useState(post.decisionProtocol?.linkedModuleRef || '/სექტორი-4');

    const orgId = post.organizationId || activeOrgId || currentUser?.currentOrgId || 'personal';
    const meta = useMemo(() => getPostSmartMetadata(post), [post]);

    const persistPatch = (patch: Partial<ForumPost>) => {
        onUpdatePost?.(post.id, {
            ...patch,
            extractedTopics: meta.topics,
            extractedModules: meta.modules,
            extractedMentions: meta.mentions
        });
    };

    // 1. ⭐ მნიშვნელოვანია
    const handleToggleImportant = () => {
        const nextVal = !post.isImportant;
        persistPatch({ isImportant: nextVal });
        if (nextVal) {
            enqueueZeroLagKnowledgeIndex({
                organizationId: orgId,
                sourceModule: 'communicator',
                categoryTag: meta.topics[0] || '*important',
                title: post.title || (isKa ? 'მნიშვნელოვანი ჩანაწერი' : 'Important Record'),
                rawText: post.content,
                authorId: currentUser?.id || post.authorId,
                authorName: currentUser?.name || post.authorName
            });
            toast.success(isKa ? '⭐ აპინულია * კატეგორიაში მაღალი პრიორიტეტით' : '⭐ Pinned to * Important decisions');
        }
    };

    // 2. ✅ პრობლემა გადაჭრილია
    const handleToggleSolved = () => {
        const nextVal = !post.isProblemSolved;
        const solvedSummary = nextVal
            ? `${post.title ? `${post.title}: ` : ''}${post.content.slice(0, 260)}`
            : undefined;
        persistPatch({ isProblemSolved: nextVal, solvedSummary });
        if (nextVal) {
            enqueueZeroLagKnowledgeIndex({
                organizationId: orgId,
                sourceModule: 'communicator',
                categoryTag: meta.topics[0] || '*solved',
                title: `${isKa ? 'გადაჭრილი პრობლემა' : 'Solved Problem'}: ${post.title || post.content.slice(0, 48)}`,
                rawText: `Problem -> Solution Archive: ${post.content}`,
                problemSummary: post.content.slice(0, 300),
                authorId: currentUser?.id || post.authorId,
                authorName: currentUser?.name || post.authorName
            });
            toast.success(isKa ? '✅ შენახულია „პრობლემა → გადაწყვეტა“ გამოცდილების არქივში' : '✅ Saved to Problem -> Solution archive');
        }
    };

    // 3. 💡 გადაწყვეტილება ნაპოვნია
    const handleSaveDecisionProtocol = () => {
        if (!protocolDetails.trim()) {
            toast.error(isKa ? 'ჩაწერეთ გადაწყვეტილების პროტოკოლის დეტალები' : 'Please enter protocol details');
            return;
        }
        const normalizedModule = linkedModule.trim()
            ? (linkedModule.trim().startsWith('/') ? linkedModule.trim() : `/${linkedModule.trim()}`)
            : undefined;

        const protocol = {
            summary: protocolDetails.trim(),
            linkedModuleRef: normalizedModule,
            linkedReplyId: post.parentPostId,
            recordedAt: new Date().toISOString(),
            recordedBy: currentUser?.name || 'System'
        };

        const kbRec = enqueueZeroLagKnowledgeIndex({
            organizationId: orgId,
            sourceModule: 'protocol',
            categoryTag: meta.topics[0] || normalizedModule || '*protocol',
            title: `${isKa ? 'ოფიციალური პროტოკოლი' : 'Official Protocol'}: ${post.title || post.content.slice(0, 48)}`,
            rawText: `${post.content}\nProtocol: ${protocol.summary}${normalizedModule ? ` (${normalizedModule})` : ''}`,
            solutionProtocol: protocol.summary,
            linkedModuleRef: normalizedModule,
            authorId: currentUser?.id || post.authorId,
            authorName: currentUser?.name || post.authorName
        });

        persistPatch({
            isDecisionFound: true,
            decisionProtocol: protocol,
            addedToKnowledgeBase: true,
            knowledgeBaseId: kbRec.id,
            extractedModules: normalizedModule
                ? Array.from(new Set([...meta.modules, normalizedModule]))
                : meta.modules
        });

        setDecisionModalOpen(false);
        toast.success(isKa ? '💡 გადაწყვეტილება შენახულია ოფიციალურ პროტოკოლად (* და ცოდნის ბაზა)' : '💡 Official protocol saved to * & Knowledge Base');
    };

    // 4. 📌 დაამატე ცოდნის ბაზაში
    const handleAddToKnowledgeBase = () => {
        const kbRec = enqueueZeroLagKnowledgeIndex({
            organizationId: orgId,
            sourceModule: 'communicator',
            categoryTag: meta.topics[0] || meta.modules[0] || '#ცოდნა',
            title: post.title || post.content.slice(0, 60),
            rawText: `${post.content}${post.attachment ? ` [Attachment: ${(post.attachment as any).fileName || post.attachment.type || 'doc'}]` : ''}`,
            authorId: currentUser?.id || post.authorId,
            authorName: currentUser?.name || post.authorName
        });
        persistPatch({
            addedToKnowledgeBase: true,
            knowledgeBaseId: kbRec.id
        });
        toast.success(isKa ? '📌 დამატებულია კომპანიის იზოლირებულ Zero-Lag ცოდნის ბაზაში' : '📌 Indexed in isolated company Zero-Lag Knowledge Base');
    };

    // 5. 🧠 გააანალიზე AI-თ
    const handleAnalyzeWithAi = async () => {
        if (analyzing) return;
        setAnalyzing(true);
        try {
            const prompt = isKa
                ? `შენ ხარ AgriMap Pro-ს აგრონომიული და ოპერაციული ანალიტიკოსი. გააანალიზე გუნდის შეტყობინება მოკლედ და საქმიანად ქართულად (მაქსიმუმ 3-4 წინადადება + 2-3 კონკრეტული სამოქმედო ნაბიჯი).
სათაური: ${post.title || '—'}
ტექსტი: ${post.content}
მოდულები: ${meta.modules.join(', ') || '—'}
თემები: ${meta.topics.join(', ') || '—'}`
                : `You are AgriMap Pro's agronomic and operations analyst. Analyze this team message concisely (max 3-4 sentences + 2-3 clear action items).
Title: ${post.title || '—'}
Message: ${post.content}
Modules: ${meta.modules.join(', ') || '—'}
Topics: ${meta.topics.join(', ') || '—'}`;

            const res = await executeGeminiCall({
                contents: prompt,
                taskCategory: 'chat_analysis'
            });

            const text = (res.text || '').trim();
            if (!text) throw new Error('Empty AI analysis');

            const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
            const actionPlan = lines
                .filter(l => /^[-•*0-9]/.test(l))
                .map(l => l.replace(/^[-•*\d.)\s]+/, '').trim())
                .slice(0, 4)
                .join(' • ');

            persistPatch({
                aiAnalysis: {
                    summary: text,
                    actionPlan: actionPlan || undefined,
                    providerUsed: res.provenance?.label || 'AI Router',
                    modelUsed: res.modelUsed,
                    analyzedAt: new Date().toISOString()
                }
            });

            enqueueZeroLagKnowledgeIndex({
                organizationId: orgId,
                sourceModule: 'agronomy',
                categoryTag: meta.topics[0] || '!ai-analysis',
                title: `AI: ${post.title || post.content.slice(0, 48)}`,
                rawText: text,
                authorId: currentUser?.id || 'system',
                authorName: 'AgriMap AI Router'
            });

            toast.success(isKa ? '🧠 AI ანალიზი დაემატა და გადავიდა ! კატეგორიაში' : '🧠 AI analysis added & filed under ! Signals');
        } catch (err: any) {
            toast.error(err?.message || (isKa ? 'AI ანალიზი ვერ შესრულდა' : 'AI analysis failed'));
        } finally {
            setAnalyzing(false);
        }
    };

    return (
        <div className="space-y-2 pt-2 border-t border-slate-200/70">
            {/* Saved Decision Protocol summary */}
            {post.isDecisionFound && post.decisionProtocol && (
                <div className="p-2.5 rounded-lg bg-amber-50/90 border border-amber-200 text-xs text-amber-950 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-800">
                        <span className="flex items-center gap-1.5">
                            <Lightbulb size={13} />
                            {isKa ? 'ოფიციალური პროტოკოლი' : 'Official Protocol'}
                        </span>
                        {post.decisionProtocol.linkedModuleRef && (
                            <span className="font-mono text-[10px] text-cyan-800">
                                {post.decisionProtocol.linkedModuleRef}
                            </span>
                        )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-950/90">
                        {post.decisionProtocol.summary}
                    </p>
                </div>
            )}

            {/* Inline AI Analysis result */}
            {post.aiAnalysis?.summary && (
                <div className="p-2.5 rounded-lg bg-indigo-50/80 border border-indigo-200/80 text-xs text-slate-800 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-indigo-800">
                        <span className="flex items-center gap-1.5">
                            <Brain size={13} />
                            {isKa ? 'AI ანალიზი (!)' : 'AI Analysis (!)'}
                        </span>
                        <span className="text-[10px] font-mono text-indigo-600/80">
                            {post.aiAnalysis.modelUsed || post.aiAnalysis.providerUsed || 'AI Router'}
                        </span>
                    </div>
                    <p className="text-[11px] leading-relaxed whitespace-pre-wrap text-slate-700">
                        {post.aiAnalysis.summary}
                    </p>
                </div>
            )}

            {/* 5 Interactive Message Action Badges */}
            <div className="flex flex-wrap items-center gap-1">
                <button
                    type="button"
                    onClick={handleToggleImportant}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        post.isImportant
                            ? 'bg-amber-100 border-amber-300 text-amber-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-amber-50 hover:text-amber-800'
                    }`}
                    title={isKa ? 'აპინავს მესიჯს * კატეგორიაში' : 'Pin as Important (*)'}
                >
                    <Star size={12} className={post.isImportant ? 'fill-amber-500 text-amber-600' : ''} />
                    <span>{isKa ? 'მნიშვნელოვანია' : 'Important'}</span>
                </button>

                <button
                    type="button"
                    onClick={handleToggleSolved}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        post.isProblemSolved
                            ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
                    }`}
                    title={isKa ? 'ინახავს პრობლემა → გადაწყვეტა გამოცდილებად' : 'Mark Problem Solved'}
                >
                    <CheckCircle2 size={12} />
                    <span>{isKa ? 'გადაჭრილია' : 'Solved'}</span>
                </button>

                <button
                    type="button"
                    onClick={() => setDecisionModalOpen(true)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        post.isDecisionFound
                            ? 'bg-sky-100 border-sky-300 text-sky-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-sky-50 hover:text-sky-800'
                    }`}
                    title={isKa ? 'გადაწყვეტილების პროტოკოლის ჩაწერა' : 'Record Decision Protocol'}
                >
                    <Lightbulb size={12} />
                    <span>{isKa ? 'გადაწყვეტილება' : 'Decision'}</span>
                </button>

                <button
                    type="button"
                    onClick={handleAddToKnowledgeBase}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        post.addedToKnowledgeBase
                            ? 'bg-teal-100 border-teal-300 text-teal-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-teal-50 hover:text-teal-800'
                    }`}
                    title={isKa ? 'დაამატე კომპანიის ცოდნის ბაზაში' : 'Add to Knowledge Base'}
                >
                    {post.addedToKnowledgeBase ? <Check size={12} /> : <Pin size={12} />}
                    <span>{isKa ? 'ცოდნის ბაზა' : 'Add to KB'}</span>
                </button>

                <button
                    type="button"
                    disabled={analyzing}
                    onClick={handleAnalyzeWithAi}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                        post.aiAnalysis?.summary
                            ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                            : 'bg-white border-slate-200 text-indigo-700 hover:bg-indigo-50'
                    }`}
                    title={isKa ? 'გააანალიზე AI-თ (!)' : 'Analyze with AI (!)'}
                >
                    {analyzing ? <Loader2 size={12} className="animate-spin" /> : <Brain size={12} />}
                    <span>{isKa ? 'გააანალიზე AI-თ' : 'AI Analyze'}</span>
                </button>
            </div>

            {/* Decision Protocol Drawer/Modal */}
            {decisionModalOpen && (
                <div className="fixed inset-0 z-[100020] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
                        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Lightbulb size={16} className="text-amber-400" />
                                <h4 className="text-sm font-bold">
                                    {isKa ? '💡 გადაწყვეტილების პროტოკოლი' : '💡 Decision Protocol'}
                                </h4>
                            </div>
                            <button
                                type="button"
                                onClick={() => setDecisionModalOpen(false)}
                                className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <p className="text-xs text-slate-600 leading-relaxed">
                                {isKa
                                    ? 'ჩაწერეთ საბოლოო გადაწყვეტილება და მიაბით მოდული. ჩანაწერი შეინახება * გადაწყვეტილებების არქივსა და კომპანიის Zero-Lag ცოდნის ბაზაში.'
                                    : 'Record the agreed resolution and link a module. Saved as an official protocol in * Decisions and the isolated Zero-Lag Knowledge Base.'}
                            </p>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                    {isKa ? 'გადაწყვეტილების დეტალები / პროტოკოლი' : 'Protocol Details'}
                                </label>
                                <textarea
                                    rows={3}
                                    value={protocolDetails}
                                    onChange={e => setProtocolDetails(e.target.value)}
                                    placeholder={
                                        isKa
                                            ? 'მაგ. სექტორ-4-ში მორწყვის ციკლი შეიცვალა 2 საათით დილის 06:00-ზე...'
                                            : 'e.g. Irrigation cycle for Sector 4 adjusted to 2 hours at 06:00...'
                                    }
                                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-indigo-500 outline-none resize-none"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                                    <Link2 size={13} className="text-cyan-600" />
                                    {isKa ? 'დალინკული მოდული (/ობიექტი)' : 'Linked Module (/object)'}
                                </label>
                                <input
                                    type="text"
                                    value={linkedModule}
                                    onChange={e => setLinkedModule(e.target.value)}
                                    placeholder="/სექტორი-4"
                                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-indigo-500 outline-none font-mono"
                                />
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    {['/სექტორი-4', '/საწყობი', '/კრეფა', '/ტექნიკა'].map(m => (
                                        <button
                                            key={m}
                                            type="button"
                                            onClick={() => setLinkedModule(m)}
                                            className="px-2 py-0.5 text-[11px] font-mono bg-slate-100 hover:bg-cyan-50 text-slate-700 hover:text-cyan-800 rounded-md cursor-pointer"
                                        >
                                            {m}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setDecisionModalOpen(false)}
                                    className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                                >
                                    {isKa ? 'გაუქმება' : 'Cancel'}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSaveDecisionProtocol}
                                    className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg cursor-pointer"
                                >
                                    {isKa ? 'შეინახე პროტოკოლად' : 'Save Protocol'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
