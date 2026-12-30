import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronRight, LayoutGrid, Lock } from 'lucide-react';
import { useModuleSubNav } from '../../contexts/ModuleSubNavContext';
import { SacredGeometryCardOverlay } from './SacredGeometryVisuals';

export type ThematicTone =
    | 'emerald'
    | 'amber'
    | 'sky'
    | 'indigo'
    | 'violet'
    | 'teal'
    | 'rose'
    | 'slate';

export interface ThematicToneClasses {
    /** Calm translucent thematic inner wash + subtle matching border */
    cardSurface: string;
    /** Soft corner ambient wash inside the card (non-loud, subtle glass depth) */
    ambientGlow: string;
    /** Soft translucent watermark tint for corner icon */
    watermarkTint: string;
    /** Clean thematic icon badge */
    iconBox: string;
    /** Hover title color */
    titleHover: string;
    /** Subtle top workspace header badge */
    workspaceBadge: string;
    /** Quick action icon surface */
    quickIconBox: string;
}

/**
 * Calm, understated translucent thematic washes with refined hairline borders.
 * Differentiates widgets visually without loud or saturated solid fills.
 */
export const THEMATIC_TONE_STYLES: Record<ThematicTone, ThematicToneClasses> = {
    emerald: {
        cardSurface:
            'bg-gradient-to-br from-emerald-50/70 via-white/95 to-emerald-50/25 border-emerald-200/75 hover:border-emerald-400/80 hover:from-emerald-50/90 dark:from-emerald-950/35 dark:via-slate-900/90 dark:to-emerald-950/20 dark:border-emerald-800/50 dark:hover:border-emerald-600/70',
        ambientGlow: 'bg-emerald-400/12 dark:bg-emerald-400/10',
        watermarkTint: 'text-emerald-600/[0.07] dark:text-emerald-400/[0.08]',
        iconBox:
            'bg-emerald-50/90 border-emerald-200/80 text-emerald-700 dark:bg-emerald-900/40 dark:border-emerald-700/60 dark:text-emerald-300',
        titleHover: 'group-hover:text-emerald-800 dark:group-hover:text-emerald-300',
        workspaceBadge:
            'bg-emerald-50/90 border-emerald-200/80 text-emerald-700 dark:bg-emerald-900/40 dark:border-emerald-700/60 dark:text-emerald-300',
        quickIconBox:
            'bg-emerald-50/85 border-emerald-200/75 text-emerald-600 dark:bg-emerald-950/50 dark:border-emerald-800/60 dark:text-emerald-300'
    },
    amber: {
        cardSurface:
            'bg-gradient-to-br from-amber-50/70 via-white/95 to-amber-50/25 border-amber-200/80 hover:border-amber-400/80 hover:from-amber-50/90 dark:from-amber-950/35 dark:via-slate-900/90 dark:to-amber-950/20 dark:border-amber-800/50 dark:hover:border-amber-600/70',
        ambientGlow: 'bg-amber-400/12 dark:bg-amber-400/10',
        watermarkTint: 'text-amber-600/[0.08] dark:text-amber-400/[0.08]',
        iconBox:
            'bg-amber-50/90 border-amber-200/80 text-amber-700 dark:bg-amber-900/40 dark:border-amber-700/60 dark:text-amber-300',
        titleHover: 'group-hover:text-amber-800 dark:group-hover:text-amber-300',
        workspaceBadge:
            'bg-amber-50/90 border-amber-200/80 text-amber-700 dark:bg-amber-900/40 dark:border-amber-700/60 dark:text-amber-300',
        quickIconBox:
            'bg-amber-50/85 border-amber-200/75 text-amber-600 dark:bg-amber-950/50 dark:border-amber-800/60 dark:text-amber-300'
    },
    sky: {
        cardSurface:
            'bg-gradient-to-br from-sky-50/70 via-white/95 to-sky-50/25 border-sky-200/75 hover:border-sky-400/80 hover:from-sky-50/90 dark:from-sky-950/35 dark:via-slate-900/90 dark:to-sky-950/20 dark:border-sky-800/50 dark:hover:border-sky-600/70',
        ambientGlow: 'bg-sky-400/12 dark:bg-sky-400/10',
        watermarkTint: 'text-sky-600/[0.07] dark:text-sky-400/[0.08]',
        iconBox:
            'bg-sky-50/90 border-sky-200/80 text-sky-700 dark:bg-sky-900/40 dark:border-sky-700/60 dark:text-sky-300',
        titleHover: 'group-hover:text-sky-800 dark:group-hover:text-sky-300',
        workspaceBadge:
            'bg-sky-50/90 border-sky-200/80 text-sky-700 dark:bg-sky-900/40 dark:border-sky-700/60 dark:text-sky-300',
        quickIconBox:
            'bg-sky-50/85 border-sky-200/75 text-sky-600 dark:bg-sky-950/50 dark:border-sky-800/60 dark:text-sky-300'
    },
    indigo: {
        cardSurface:
            'bg-gradient-to-br from-indigo-50/65 via-white/95 to-indigo-50/25 border-indigo-200/75 hover:border-indigo-400/80 hover:from-indigo-50/85 dark:from-indigo-950/35 dark:via-slate-900/90 dark:to-indigo-950/20 dark:border-indigo-800/50 dark:hover:border-indigo-600/70',
        ambientGlow: 'bg-indigo-400/12 dark:bg-indigo-400/10',
        watermarkTint: 'text-indigo-600/[0.07] dark:text-indigo-400/[0.08]',
        iconBox:
            'bg-indigo-50/90 border-indigo-200/80 text-indigo-700 dark:bg-indigo-900/40 dark:border-indigo-700/60 dark:text-indigo-300',
        titleHover: 'group-hover:text-indigo-800 dark:group-hover:text-indigo-300',
        workspaceBadge:
            'bg-indigo-50/90 border-indigo-200/80 text-indigo-700 dark:bg-indigo-900/40 dark:border-indigo-700/60 dark:text-indigo-300',
        quickIconBox:
            'bg-indigo-50/85 border-indigo-200/75 text-indigo-600 dark:bg-indigo-950/50 dark:border-indigo-800/60 dark:text-indigo-300'
    },
    violet: {
        cardSurface:
            'bg-gradient-to-br from-violet-50/65 via-white/95 to-violet-50/25 border-violet-200/75 hover:border-violet-400/80 hover:from-violet-50/85 dark:from-violet-950/35 dark:via-slate-900/90 dark:to-violet-950/20 dark:border-violet-800/50 dark:hover:border-violet-600/70',
        ambientGlow: 'bg-violet-400/12 dark:bg-violet-400/10',
        watermarkTint: 'text-violet-600/[0.07] dark:text-violet-400/[0.08]',
        iconBox:
            'bg-violet-50/90 border-violet-200/80 text-violet-700 dark:bg-violet-900/40 dark:border-violet-700/60 dark:text-violet-300',
        titleHover: 'group-hover:text-violet-800 dark:group-hover:text-violet-300',
        workspaceBadge:
            'bg-violet-50/90 border-violet-200/80 text-violet-700 dark:bg-violet-900/40 dark:border-violet-700/60 dark:text-violet-300',
        quickIconBox:
            'bg-violet-50/85 border-violet-200/75 text-violet-600 dark:bg-violet-950/50 dark:border-violet-800/60 dark:text-violet-300'
    },
    teal: {
        cardSurface:
            'bg-gradient-to-br from-teal-50/70 via-white/95 to-teal-50/25 border-teal-200/75 hover:border-teal-400/80 hover:from-teal-50/90 dark:from-teal-950/35 dark:via-slate-900/90 dark:to-teal-950/20 dark:border-teal-800/50 dark:hover:border-teal-600/70',
        ambientGlow: 'bg-teal-400/12 dark:bg-teal-400/10',
        watermarkTint: 'text-teal-600/[0.07] dark:text-teal-400/[0.08]',
        iconBox:
            'bg-teal-50/90 border-teal-200/80 text-teal-700 dark:bg-teal-900/40 dark:border-teal-700/60 dark:text-teal-300',
        titleHover: 'group-hover:text-teal-800 dark:group-hover:text-teal-300',
        workspaceBadge:
            'bg-teal-50/90 border-teal-200/80 text-teal-700 dark:bg-teal-900/40 dark:border-teal-700/60 dark:text-teal-300',
        quickIconBox:
            'bg-teal-50/85 border-teal-200/75 text-teal-600 dark:bg-teal-950/50 dark:border-teal-800/60 dark:text-teal-300'
    },
    rose: {
        cardSurface:
            'bg-gradient-to-br from-rose-50/65 via-white/95 to-rose-50/20 border-rose-200/75 hover:border-rose-400/80 hover:from-rose-50/85 dark:from-rose-950/35 dark:via-slate-900/90 dark:to-rose-950/20 dark:border-rose-800/50 dark:hover:border-rose-600/70',
        ambientGlow: 'bg-rose-400/10 dark:bg-rose-400/10',
        watermarkTint: 'text-rose-600/[0.07] dark:text-rose-400/[0.08]',
        iconBox:
            'bg-rose-50/90 border-rose-200/80 text-rose-700 dark:bg-rose-900/40 dark:border-rose-700/60 dark:text-rose-300',
        titleHover: 'group-hover:text-rose-800 dark:group-hover:text-rose-300',
        workspaceBadge:
            'bg-rose-50/90 border-rose-200/80 text-rose-700 dark:bg-rose-900/40 dark:border-rose-700/60 dark:text-rose-300',
        quickIconBox:
            'bg-rose-50/85 border-rose-200/75 text-rose-600 dark:bg-rose-950/50 dark:border-rose-800/60 dark:text-rose-300'
    },
    slate: {
        cardSurface:
            'bg-gradient-to-br from-slate-100/70 via-white/95 to-slate-50/40 border-slate-200/90 hover:border-slate-400/80 hover:from-slate-100/90 dark:from-slate-800/50 dark:via-slate-900/90 dark:to-slate-900/80 dark:border-slate-700/70 dark:hover:border-slate-500/80',
        ambientGlow: 'bg-slate-400/10 dark:bg-slate-400/10',
        watermarkTint: 'text-slate-600/[0.06] dark:text-slate-400/[0.08]',
        iconBox:
            'bg-slate-100/90 border-slate-200/90 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-200',
        titleHover: 'group-hover:text-slate-950 dark:group-hover:text-white',
        workspaceBadge:
            'bg-slate-100/90 border-slate-200/90 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-200',
        quickIconBox:
            'bg-slate-100/85 border-slate-200/85 text-slate-600 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300'
    }
};

export interface ThematicWidgetItem {
    id: string;
    title: string;
    subtitle: string;
    metric?: string | number;
    metricSub?: string;
    icon: React.ReactNode;
    tone: ThematicTone;
    locked?: boolean;
    onClick: () => void;
}

export interface ThematicQuickAction {
    id: string;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    tone: ThematicTone;
    trailingText?: string;
    onClick: () => void;
}

interface ThematicWidgetCardProps {
    item: ThematicWidgetItem;
}

export const ThematicWidgetCard: React.FC<ThematicWidgetCardProps> = ({ item }) => {
    const styles = THEMATIC_TONE_STYLES[item.tone];
    return (
        <button
            type="button"
            onClick={item.onClick}
            className={`group relative overflow-hidden text-left border rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[148px] sm:min-h-[164px] transition-all duration-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-[#d4a03a] dark:hover:border-[#f0bd52] hover:ring-1 hover:ring-[#eab308]/40 dark:hover:ring-[#facc15]/45 hover:shadow-[0_14px_32px_-10px_rgba(212,160,58,0.34)] dark:hover:shadow-[0_16px_36px_-10px_rgba(234,179,8,0.36)] active:scale-[0.985] cursor-pointer ring-1 ring-inset ring-white/75 dark:ring-white/[0.04] backdrop-blur-xs ${styles.cardSurface}`}
        >
            {/* Sacred Geometry Layer: Left Semicircles + Right Half Germ of Life + Golden Hover Illumination */}
            <SacredGeometryCardOverlay geometry="germ" />

            {/* Subtle translucent thematic corner wash */}
            <div
                aria-hidden="true"
                className={`pointer-events-none absolute -left-8 -bottom-8 w-24 h-24 rounded-full blur-2xl transition-opacity duration-300 opacity-55 group-hover:opacity-0 ${styles.ambientGlow}`}
            />

            <div className="relative z-10 flex items-start justify-between gap-2 w-full">
                <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 backdrop-blur-xs transition-all duration-300 group-hover:border-[#d4a03a]/70 group-hover:shadow-[0_0_14px_rgba(234,179,8,0.28)] ${styles.iconBox}`}>
                    {item.icon}
                </div>
                <div className="flex flex-col items-end text-right min-w-0">
                    <div className="flex items-center gap-1.5">
                        {item.locked && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                        {item.metric !== undefined && item.metric !== '' && (
                            <span className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#8f6310] dark:group-hover:text-[#fde68a] transition-colors duration-300 tabular-nums leading-none">
                                {item.metric}
                            </span>
                        )}
                    </div>
                    {item.metricSub && (
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1 truncate max-w-[110px]">
                            {item.metricSub}
                        </span>
                    )}
                </div>
            </div>

            <div className="relative z-10 mt-4 space-y-1 pr-2">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#8c6010] dark:group-hover:text-[#fde047] leading-snug transition-colors duration-300">
                    {item.title}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300/85 leading-snug line-clamp-2">
                    {item.subtitle}
                </p>
            </div>
        </button>
    );
};

interface ThematicWidgetHubProps {
    title: string;
    subtitle: string;
    headerRight?: React.ReactNode;
    widgets: ThematicWidgetItem[];
    quickActionsTitle?: string;
    quickActions?: ThematicQuickAction[];
    columnsClassName?: string;
    topBanner?: React.ReactNode;
}

export const ThematicWidgetHub: React.FC<ThematicWidgetHubProps> = ({
    title,
    subtitle,
    headerRight,
    widgets,
    quickActionsTitle,
    quickActions = [],
    columnsClassName = 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
    topBanner
}) => {
    return (
        <div className="flower-of-life-bg flex-1 overflow-y-auto h-full">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
                {/* Clean Hub Header */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                            {title}
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                            {subtitle}
                        </p>
                    </div>
                    {headerRight && (
                        <div className="flex items-center flex-wrap gap-2.5 self-start sm:self-end">
                            {headerRight}
                        </div>
                    )}
                </div>

                {topBanner}

                {/* Thematic Widget Grid */}
                <div className={`grid ${columnsClassName} gap-3 sm:gap-4`}>
                    {widgets.map((widget) => (
                        <ThematicWidgetCard key={widget.id} item={widget} />
                    ))}
                </div>

                {/* Optional Grouped Quick Actions */}
                {quickActions.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                        {quickActionsTitle && (
                            <h2 className="text-xs font-bold text-slate-500 dark:text-slate-400 px-1">
                                {quickActionsTitle}
                            </h2>
                        )}
                        <div className="bg-white/95 dark:bg-slate-900/90 border border-slate-200/85 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                            {quickActions.map((action) => {
                                const styles = THEMATIC_TONE_STYLES[action.tone];
                                return (
                                    <button
                                        key={action.id}
                                        type="button"
                                        onClick={action.onClick}
                                        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-pointer text-left"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${styles.quickIconBox}`}>
                                                {action.icon}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                                    {action.title}
                                                </p>
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                                    {action.subtitle}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            {action.trailingText && (
                                                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                                                    {action.trailingText}
                                                </span>
                                            )}
                                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

interface ThematicWorkspaceBarProps {
    backLabel: string;
    onBack: () => void;
    title: string;
    subtitle?: string;
    icon?: React.ReactNode;
    tone?: ThematicTone;
    rightActions?: React.ReactNode;
    className?: string;
}

export const ThematicWorkspaceBar: React.FC<ThematicWorkspaceBarProps> = ({
    backLabel,
    onBack,
    title,
    subtitle,
    icon,
    tone = 'slate',
    rightActions,
    className = ''
}) => {
    const styles = THEMATIC_TONE_STYLES[tone];
    const moduleSubNav = useModuleSubNav();
    const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
    const switcherRef = useRef<HTMLDivElement>(null);

    const hasSiblingSwitcher = Boolean(moduleSubNav && moduleSubNav.items.length > 1);

    useEffect(() => {
        if (!isSwitcherOpen) return;
        const onDown = (e: MouseEvent) => {
            if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
                setIsSwitcherOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsSwitcherOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [isSwitcherOpen]);

    return (
        <div
            className={`sticky top-0 z-[1200] shrink-0 bg-white/95 dark:bg-[#11231B]/95 backdrop-blur-md border-b border-slate-200/85 dark:border-[#234033] shadow-[0_1px_3px_rgba(15,23,42,0.05)] px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 flex-wrap ${className}`}
        >
            <div className="flex items-center gap-2.5 min-w-0">
                <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/90 hover:bg-slate-200/90 dark:bg-[#152921] dark:hover:bg-[#1B352B] text-slate-700 dark:text-[#C8E4D6] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{backLabel}</span>
                </button>
                <div className="h-5 w-px bg-slate-200 dark:bg-[#264638] hidden sm:block shrink-0" />
                <div className="relative min-w-0" ref={switcherRef}>
                    {hasSiblingSwitcher && moduleSubNav ? (
                        <>
                            <button
                                type="button"
                                onClick={() => setIsSwitcherOpen(v => !v)}
                                aria-expanded={isSwitcherOpen}
                                className="flex items-center gap-2.5 min-w-0 px-2 py-1 -mx-2 -my-1 rounded-xl hover:bg-slate-100/80 dark:hover:bg-[#173025] transition-colors cursor-pointer text-left group"
                            >
                                {icon && (
                                    <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${styles.workspaceBadge}`}>
                                        {icon}
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <h2 className="text-sm font-bold text-slate-900 dark:text-[#ECF4F0] truncate leading-tight">
                                            {title}
                                        </h2>
                                        <ChevronDown
                                            className={`w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 shrink-0 transition-transform duration-150 ${
                                                isSwitcherOpen ? 'rotate-180 text-emerald-600' : ''
                                            }`}
                                        />
                                    </div>
                                    {subtitle && (
                                        <p className="text-[11px] text-slate-500 dark:text-[#8CA89A] truncate leading-tight hidden sm:block">
                                            {subtitle}
                                        </p>
                                    )}
                                </div>
                            </button>

                            {isSwitcherOpen && (
                                <div className="absolute left-0 top-full mt-2 w-80 max-w-[85vw] rounded-2xl border border-slate-200 dark:border-[#264638] bg-white dark:bg-[#11231B] shadow-2xl p-1.5 z-[2650]">
                                    <div className="px-2.5 py-1.5 mb-1 border-b border-slate-100 dark:border-[#234033] flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold text-slate-500 dark:text-[#8CA89A] truncate">
                                            {moduleSubNav.moduleTitle}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIsSwitcherOpen(false);
                                                onBack();
                                            }}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-[#193528] hover:bg-emerald-100 dark:hover:bg-[#214534] transition-colors cursor-pointer shrink-0"
                                        >
                                            <LayoutGrid className="w-3 h-3" />
                                            <span>{backLabel}</span>
                                        </button>
                                    </div>
                                    <div className="max-h-[60vh] overflow-y-auto space-y-0.5">
                                        {moduleSubNav.items.map(item => {
                                            const isActive = moduleSubNav.activeId === item.id;
                                            return (
                                                <button
                                                    key={item.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setIsSwitcherOpen(false);
                                                        item.onSelect();
                                                    }}
                                                    className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                                                        isActive
                                                            ? 'bg-emerald-50 dark:bg-[#193528] text-emerald-900 dark:text-emerald-300'
                                                            : 'hover:bg-slate-50 dark:hover:bg-[#173025] text-slate-700 dark:text-[#DCECE4]'
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        {item.icon && (
                                                            <span className="w-7 h-7 rounded-lg border border-slate-200/80 dark:border-[#264638] bg-slate-50 dark:bg-[#152921] flex items-center justify-center shrink-0">
                                                                {item.icon}
                                                            </span>
                                                        )}
                                                        <div className="min-w-0">
                                                            <div className="text-xs font-semibold truncate leading-snug">{item.title}</div>
                                                            {item.subtitle && (
                                                                <div className="text-[10px] text-slate-500 dark:text-[#8CA89A] truncate">
                                                                    {item.subtitle}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        {item.locked && <Lock className="w-3 h-3 text-slate-400" />}
                                                        {item.metric !== undefined && item.metric !== '' && (
                                                            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#152921] text-slate-600 dark:text-[#9CC0AF] text-[10px] font-mono font-semibold tabular-nums">
                                                                {item.metric}
                                                            </span>
                                                        )}
                                                        {isActive && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="flex items-center gap-2.5 min-w-0">
                            {icon && (
                                <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${styles.workspaceBadge}`}>
                                    {icon}
                                </div>
                            )}
                            <div className="min-w-0">
                                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate leading-tight">
                                    {title}
                                </h2>
                                {subtitle && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight hidden sm:block">
                                        {subtitle}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
            {rightActions && (
                <div className="flex items-center gap-2 flex-wrap">
                    {rightActions}
                </div>
            )}
        </div>
    );
};
