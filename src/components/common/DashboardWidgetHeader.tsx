import React from 'react';

export type WidgetAccentTone =
    | 'emerald'
    | 'teal'
    | 'orange'
    | 'amber'
    | 'sky'
    | 'blue'
    | 'indigo'
    | 'purple'
    | 'rose'
    | 'slate';

const ICON_TONE_CLASSES: Record<WidgetAccentTone, string> = {
    emerald:
        'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30',
    teal:
        'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-500/30',
    orange:
        'bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-200/80 dark:border-orange-500/30',
    amber:
        'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30',
    sky:
        'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/30',
    blue:
        'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-500/30',
    indigo:
        'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-500/30',
    purple:
        'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200/80 dark:border-purple-500/30',
    rose:
        'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-500/30',
    slate:
        'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
};

const DARK_SURFACE_ICON_CLASSES: Record<WidgetAccentTone, string> = {
    emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
    teal: 'bg-teal-500/20 text-teal-300 border-teal-400/35',
    orange: 'bg-orange-500/20 text-orange-300 border-orange-400/35',
    amber: 'bg-amber-500/20 text-amber-300 border-amber-400/35',
    sky: 'bg-sky-500/20 text-sky-300 border-sky-400/35',
    blue: 'bg-blue-500/20 text-blue-300 border-blue-400/35',
    indigo: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/35',
    purple: 'bg-purple-500/20 text-purple-300 border-purple-400/35',
    rose: 'bg-rose-500/20 text-rose-300 border-rose-400/35',
    slate: 'bg-slate-700/60 text-slate-200 border-slate-600/60',
};

export interface DashboardWidgetHeaderProps {
    icon: React.ReactNode;
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    tone?: WidgetAccentTone;
    rightSlot?: React.ReactNode;
    /** Set true when rendered inside an always-dark card surface (e.g. Onboarding Navigator). */
    darkSurface?: boolean;
    /** Hide bottom divider & bottom margin when the widget is collapsed. */
    noDivider?: boolean;
    className?: string;
}

/**
 * Unified Dashboard Widget Identity Header.
 * Guarantees every Dashboard widget displays its own distinct emblem icon + crisp, uniform,
 * unmistakable bold title clearly separated from informational body copy.
 */
export const DashboardWidgetHeader: React.FC<DashboardWidgetHeaderProps> = ({
    icon,
    title,
    subtitle,
    tone = 'emerald',
    rightSlot,
    darkSurface = false,
    noDivider = false,
    className = '',
}) => {
    const iconBoxClass = darkSurface ? DARK_SURFACE_ICON_CLASSES[tone] : ICON_TONE_CLASSES[tone];
    const titleClass = darkSurface
        ? 'text-[15px] sm:text-base font-extrabold tracking-tight text-white leading-snug'
        : 'text-[15px] sm:text-base font-extrabold tracking-tight text-[#0E241A] dark:text-[#F2FAF6] leading-snug';
    const subtitleClass = darkSurface
        ? 'text-xs font-medium text-slate-300 leading-snug mt-0.5'
        : 'text-xs font-medium text-[#5A7266] dark:text-[#8CA89A] leading-snug mt-0.5';
    const dividerClass = noDivider
        ? ''
        : darkSurface
            ? 'pb-3.5 mb-4 border-b border-slate-800'
            : 'pb-3.5 mb-4 border-b border-[#DCE7E1] dark:border-[#244033]';

    return (
        <div
            className={`flex flex-wrap items-start sm:items-center justify-between gap-2.5 pr-8 sm:pr-9 ${dividerClass} ${className}`}
        >
            <div className="flex items-center gap-3 min-w-0 flex-1 basis-[180px]">
                <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${iconBoxClass}`}
                >
                    {icon}
                </div>
                <div className="min-w-0 flex-1">
                    <h3 className={`${titleClass} truncate`}>{title}</h3>
                    {subtitle && <div className={`${subtitleClass} truncate`}>{subtitle}</div>}
                </div>
            </div>

            {rightSlot && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {rightSlot}
                </div>
            )}
        </div>
    );
};

export default DashboardWidgetHeader;
