import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Menu, Check } from 'lucide-react';

export interface AdaptiveBarItem {
    id: string;
    label: string;
    icon?: React.ReactNode;
    badge?: string | number;
    active?: boolean;
    disabled?: boolean;
    title?: string;
    onClick: () => void;
    activeClassName?: string;
    inactiveClassName?: string;
    /** Optional compact label or icon-only display when inside toolbar */
    compactToolbar?: boolean;
    /** Optional badge tone when active/inactive */
    badgeClassName?: string;
}

type DensityTier = 'normal' | 'compact' | 'tight';

interface AdaptiveOverflowBarProps {
    items: AdaptiveBarItem[];
    variant?: 'underline' | 'pills' | 'segmented' | 'toolbar';
    className?: string;
    gap?: number;
    menuButtonTitle?: string;
    /** Stretch visible underline tabs to fill bar width when all fit */
    stretch?: boolean;
    /** Minimum items to keep visible if space allows */
    minVisible?: number;
    /**
     * When true, progressively shrinks padding/text -> icon-only BEFORE folding
     * non-fitting items into the 3-line overflow menu. Full collapse happens only
     * as the absolute last resort when space is exhausted.
     */
    progressiveCompact?: boolean;
    /**
     * For floating shrink-to-fit toolbars (w-auto): prevents self-shrinking feedback
     * loops by measuring against `maxAvailableWidth` instead of the bar's own collapsed width.
     */
    fitContent?: boolean;
    /** Explicit maximum width in pixels available to this bar when `fitContent` is true */
    maxAvailableWidth?: number;
    /** Dynamic horizontal reserve subtracted from window.innerWidth when `fitContent` is true */
    viewportReservePx?: number;
}

export const AdaptiveOverflowBar: React.FC<AdaptiveOverflowBarProps> = ({
    items,
    variant = 'underline',
    className = '',
    gap = 4,
    menuButtonTitle = 'More options',
    stretch = false,
    minVisible = 1,
    progressiveCompact,
    fitContent = false,
    maxAvailableWidth,
    viewportReservePx
}) => {
    const useProgressive = progressiveCompact ?? variant === 'toolbar';

    const containerRef = useRef<HTMLDivElement>(null);
    const measureNormalRef = useRef<HTMLDivElement>(null);
    const measureCompactRef = useRef<HTMLDivElement>(null);
    const measureTightRef = useRef<HTMLDivElement>(null);
    const menuBtnRef = useRef<HTMLButtonElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const [density, setDensity] = useState<DensityTier>('normal');
    const [visibleCount, setVisibleCount] = useState<number>(items.length);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [dropdownCoords, setDropdownCoords] = useState<{ top: number; left: number; minWidth: number } | null>(null);

    const itemsSignature = items
        .map(it => `${it.id}:${it.label}:${it.badge ?? ''}:${it.active ? '1' : '0'}`)
        .join('|');

    const getEffectiveGap = (tier: DensityTier) => {
        if (tier === 'tight') return Math.max(1, Math.min(gap, 2));
        if (tier === 'compact') return Math.max(2, Math.min(gap, 3));
        return gap;
    };

    const measureRowWidths = (el: HTMLDivElement | null, tierGap: number) => {
        if (!el) return { widths: [] as number[], total: Infinity };
        const children = Array.from(el.children) as HTMLElement[];
        if (children.length === 0) return { widths: [] as number[], total: 0 };
        const widths = children.map(c => Math.ceil(c.getBoundingClientRect().width));
        const total = widths.reduce((sum, w) => sum + w, 0) + tierGap * Math.max(0, widths.length - 1);
        return { widths, total };
    };

    const recalculate = useCallback(() => {
        const container = containerRef.current;
        if (!container) return;

        // Determine true available space without falling into a shrink-to-fit loop
        let availableWidth = container.clientWidth;
        if (fitContent) {
            if (typeof maxAvailableWidth === 'number' && maxAvailableWidth > 0) {
                availableWidth = maxAvailableWidth;
            } else if (typeof window !== 'undefined') {
                const vw = window.innerWidth;
                const reserve =
                    typeof viewportReservePx === 'number'
                        ? viewportReservePx
                        : vw >= 1024
                          ? 300
                          : vw >= 640
                            ? 200
                            : 136;
                availableWidth = Math.max(96, vw - reserve);
            }
        }
        if (availableWidth <= 0) return;

        const normalGap = getEffectiveGap('normal');
        const normalMetrics = measureRowWidths(measureNormalRef.current, normalGap);
        if (normalMetrics.widths.length === 0) {
            setDensity('normal');
            setVisibleCount(0);
            return;
        }

        // Tier 1: All items fit cleanly at normal full size
        if (normalMetrics.total <= availableWidth - 2) {
            setDensity('normal');
            setVisibleCount(items.length);
            return;
        }

        if (useProgressive) {
            // Tier 2: Shrink padding & text slightly so ALL items stay visible without collapsing
            const compactGap = getEffectiveGap('compact');
            const compactMetrics = measureRowWidths(measureCompactRef.current, compactGap);
            if (compactMetrics.total <= availableWidth - 2) {
                setDensity('compact');
                setVisibleCount(items.length);
                return;
            }

            // Tier 3: Tight icon-only compact buttons so ALL items stay visible before folding any
            const tightGap = getEffectiveGap('tight');
            const tightMetrics = measureRowWidths(measureTightRef.current, tightGap);
            if (tightMetrics.total <= availableWidth - 2) {
                setDensity('tight');
                setVisibleCount(items.length);
                return;
            }

            // Tier 4: Even tight icon-only overflows — keep as many tight buttons visible as fit,
            // and ONLY move the remaining tail into the 3-line menu.
            const menuReserve = 36;
            const availForItems = Math.max(0, availableWidth - menuReserve - tightGap - 2);
            let used = 0;
            let count = 0;
            for (let i = 0; i < tightMetrics.widths.length; i++) {
                const nextWidth = tightMetrics.widths[i] + (i > 0 ? tightGap : 0);
                if (used + nextWidth <= availForItems) {
                    used += nextWidth;
                    count++;
                } else {
                    break;
                }
            }

            setDensity('tight');
            // Absolute last resort: full collapse (0 visible) ONLY when literally not even 1 compact icon fits
            if (count === 0 && (tightMetrics.widths[0] ?? 32) > availForItems + 4) {
                setVisibleCount(0);
            } else {
                setVisibleCount(Math.max(Math.min(minVisible, items.length), count));
            }
            return;
        }

        // Non-progressive standard Priority+ overflow (underline / pills / segmented tabs)
        const menuReserve = variant === 'toolbar' ? 38 : 46;
        const available = Math.max(0, availableWidth - menuReserve - normalGap - 4);

        let used = 0;
        let count = 0;
        for (let i = 0; i < normalMetrics.widths.length; i++) {
            const nextWidth = normalMetrics.widths[i] + (i > 0 ? normalGap : 0);
            if (used + nextWidth <= available) {
                used += nextWidth;
                count++;
            } else {
                break;
            }
        }

        const clamped = Math.max(Math.min(minVisible, items.length), count);
        setDensity('normal');
        if (clamped === 1 && normalMetrics.widths[0] > available + 16 && availableWidth < 120) {
            setVisibleCount(0);
        } else {
            setVisibleCount(clamped);
        }
    }, [items.length, gap, variant, minVisible, useProgressive, fitContent, maxAvailableWidth, viewportReservePx]);

    useLayoutEffect(() => {
        recalculate();
    }, [recalculate, itemsSignature]);

    useEffect(() => {
        const container = containerRef.current;
        const measureNormal = measureNormalRef.current;
        if (!container) return;

        const ro = new ResizeObserver(() => {
            recalculate();
        });
        if (!fitContent) {
            ro.observe(container);
        }
        if (measureNormal) {
            ro.observe(measureNormal);
        }

        const handleWinResize = () => recalculate();
        window.addEventListener('resize', handleWinResize);

        let mo: MutationObserver | null = null;
        if (measureNormal && typeof MutationObserver !== 'undefined') {
            mo = new MutationObserver(() => {
                recalculate();
            });
            mo.observe(measureNormal, { subtree: true, childList: true, characterData: true });
        }

        if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
            (document as any).fonts.ready.then(() => recalculate()).catch(() => {});
        }

        return () => {
            ro.disconnect();
            window.removeEventListener('resize', handleWinResize);
            if (mo) mo.disconnect();
        };
    }, [recalculate, fitContent]);

    const visibleItems = items.slice(0, visibleCount);
    const overflowItems = items.slice(visibleCount);
    const hasOverflow = overflowItems.length > 0;
    const hasActiveInOverflow = overflowItems.some(it => it.active);

    useEffect(() => {
        if (!hasOverflow && isMenuOpen) {
            setIsMenuOpen(false);
        }
    }, [hasOverflow, isMenuOpen]);

    const updateDropdownPosition = useCallback(() => {
        const btn = menuBtnRef.current;
        if (!btn) return;
        const rect = btn.getBoundingClientRect();
        const menuWidth = 228;
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        let left = rect.left;
        if (left < 8) left = 8;
        if (left + menuWidth > vw - 8) left = Math.max(8, vw - menuWidth - 8);

        const estimatedHeight = Math.min(340, overflowItems.length * 42 + 16);
        let top = rect.bottom + 6;
        if (top + estimatedHeight > vh - 8 && rect.top - estimatedHeight - 6 > 8) {
            top = rect.top - estimatedHeight - 6;
        }

        setDropdownCoords({ top, left, minWidth: menuWidth });
    }, [overflowItems.length]);

    useEffect(() => {
        if (!isMenuOpen) return;
        updateDropdownPosition();

        const handleOutside = (e: MouseEvent | TouchEvent) => {
            const target = e.target as Node;
            if (
                dropdownRef.current &&
                !dropdownRef.current.contains(target) &&
                menuBtnRef.current &&
                !menuBtnRef.current.contains(target)
            ) {
                setIsMenuOpen(false);
            }
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsMenuOpen(false);
        };
        const handleReposition = () => updateDropdownPosition();

        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('touchstart', handleOutside);
        document.addEventListener('keydown', handleKey);
        window.addEventListener('resize', handleReposition);
        window.addEventListener('scroll', handleReposition, true);

        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('touchstart', handleOutside);
            document.removeEventListener('keydown', handleKey);
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', handleReposition, true);
        };
    }, [isMenuOpen, updateDropdownPosition]);

    const getButtonClass = (item: AdaptiveBarItem, isMeasuring: boolean, tier: DensityTier) => {
        const baseStretch = !isMeasuring && stretch && !hasOverflow ? 'flex-1' : '';

        if (variant === 'underline') {
            const stateClass = item.active
                ? item.activeClassName || 'border-emerald-600 text-emerald-700 bg-white'
                : item.inactiveClassName || 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50/70';
            const padClass = tier === 'compact' ? 'py-2.5 px-2 text-[11px] gap-1' : 'py-3 px-3 text-xs gap-1.5';
            return `${baseStretch} ${padClass} flex items-center justify-center font-semibold transition-colors border-b-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
        }

        if (variant === 'segmented') {
            const stateClass = item.active
                ? item.activeClassName || 'bg-white text-slate-900 shadow-xs font-semibold'
                : item.inactiveClassName || 'text-slate-600 hover:text-slate-900 font-medium';
            const padClass = tier === 'compact' ? 'py-1 px-2 text-[11px] gap-1' : 'py-1.5 px-2.5 text-xs gap-1.5';
            return `${baseStretch} ${padClass} rounded-md flex items-center justify-center transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
        }

        if (variant === 'toolbar') {
            const stateClass = item.active
                ? item.activeClassName || 'bg-blue-600 text-white shadow-sm'
                : item.inactiveClassName || 'hover:bg-slate-100 text-slate-600 hover:text-slate-900';
            const padClass =
                tier === 'tight'
                    ? 'p-1.5 rounded-lg text-[10px] gap-0.5'
                    : tier === 'compact'
                      ? 'px-1.5 py-1.5 rounded-xl text-[11px] font-semibold gap-1'
                      : 'px-2 py-1.5 md:px-2.5 md:py-2 rounded-xl text-xs font-semibold gap-1.5';
            return `${padClass} transition-all flex items-center justify-center border border-transparent whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
        }

        const stateClass = item.active
            ? item.activeClassName || 'bg-slate-900 text-white border-slate-900'
            : item.inactiveClassName || 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900';
        const padClass = tier === 'compact' ? 'px-2 py-1 text-[11px] gap-1' : 'px-3 py-1.5 text-xs gap-1.5';
        return `${baseStretch} ${padClass} rounded-xl font-bold border flex items-center justify-center transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
    };

    const renderButtonContent = (item: AdaptiveBarItem, tier: DensityTier) => {
        const showLabel =
            !item.icon ||
            (tier === 'tight' ? false : !item.compactToolbar);

        return (
            <>
                {item.icon && <span className="shrink-0 flex items-center">{item.icon}</span>}
                {showLabel && <span>{item.label}</span>}
                {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
                    <span
                        className={
                            item.badgeClassName ||
                            `text-[9.5px] font-bold tabular-nums px-1 py-0.2 rounded-md ${
                                item.active ? 'bg-white/20 text-current' : 'bg-slate-200/80 text-slate-700'
                            }`
                        }
                    >
                        {item.badge}
                    </span>
                )}
            </>
        );
    };

    const menuButtonClass = (() => {
        if (variant === 'underline') {
            return `relative px-3 h-full min-h-[42px] flex items-center justify-center gap-1 border-b-2 border-r border-r-slate-200/80 transition-colors shrink-0 cursor-pointer ${
                isMenuOpen || hasActiveInOverflow
                    ? 'border-b-emerald-600 text-emerald-700 bg-emerald-50/60'
                    : 'border-b-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
            }`;
        }
        if (variant === 'segmented') {
            return `relative px-2 py-1.5 rounded-md flex items-center justify-center gap-1 transition-colors shrink-0 cursor-pointer ${
                isMenuOpen || hasActiveInOverflow
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`;
        }
        if (variant === 'toolbar') {
            return `relative ${density === 'tight' ? 'p-1.5 rounded-lg' : 'p-1.5 md:p-2 rounded-xl'} flex items-center justify-center gap-1 border transition-colors shrink-0 cursor-pointer ${
                isMenuOpen || hasActiveInOverflow
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-100/90 hover:bg-slate-200/80 text-slate-700 border-slate-200/80'
            }`;
        }
        return `relative px-2.5 py-1.5 rounded-xl border flex items-center justify-center gap-1 transition-colors shrink-0 cursor-pointer ${
            isMenuOpen || hasActiveInOverflow
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
        }`;
    })();

    const activeGap = getEffectiveGap(density);

    return (
        <div
            ref={containerRef}
            className={`relative flex items-center min-w-0 ${fitContent ? 'w-max max-w-full' : 'w-full'} overflow-hidden ${className}`}
            style={{ gap: `${activeGap}px` }}
        >
            {/* Invisible measurement strip: Normal tier */}
            <div
                ref={measureNormalRef}
                aria-hidden="true"
                className="fixed -top-[9999px] left-0 w-max invisible pointer-events-none flex items-center whitespace-nowrap"
                style={{ gap: `${getEffectiveGap('normal')}px` }}
            >
                {items.map(item => (
                    <div key={`m-n-${item.id}`} className={getButtonClass(item, true, 'normal')}>
                        {renderButtonContent(item, 'normal')}
                    </div>
                ))}
            </div>

            {/* Invisible measurement strips for progressive compact & tight tiers */}
            {useProgressive && (
                <>
                    <div
                        ref={measureCompactRef}
                        aria-hidden="true"
                        className="fixed -top-[9999px] left-0 w-max invisible pointer-events-none flex items-center whitespace-nowrap"
                        style={{ gap: `${getEffectiveGap('compact')}px` }}
                    >
                        {items.map(item => (
                            <div key={`m-c-${item.id}`} className={getButtonClass(item, true, 'compact')}>
                                {renderButtonContent(item, 'compact')}
                            </div>
                        ))}
                    </div>
                    <div
                        ref={measureTightRef}
                        aria-hidden="true"
                        className="fixed -top-[9999px] left-0 w-max invisible pointer-events-none flex items-center whitespace-nowrap"
                        style={{ gap: `${getEffectiveGap('tight')}px` }}
                    >
                        {items.map(item => (
                            <div key={`m-t-${item.id}`} className={getButtonClass(item, true, 'tight')}>
                                {renderButtonContent(item, 'tight')}
                            </div>
                        ))}
                    </div>
                </>
            )}

            {/* 3-line Hamburger Overflow Trigger on the LEFT side (only appears when even tight compact buttons cannot all fit) */}
            {hasOverflow && (
                <button
                    ref={menuBtnRef}
                    type="button"
                    onClick={e => {
                        e.stopPropagation();
                        setIsMenuOpen(prev => !prev);
                    }}
                    aria-expanded={isMenuOpen}
                    aria-haspopup="menu"
                    title={menuButtonTitle}
                    className={menuButtonClass}
                >
                    <Menu className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                    {hasActiveInOverflow && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    )}
                </button>
            )}

            {/* Visible items that cleanly fit at the chosen density tier */}
            {visibleItems.map(item => (
                <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    onClick={item.onClick}
                    title={item.title || item.label}
                    className={getButtonClass(item, false, density)}
                >
                    {renderButtonContent(item, density)}
                </button>
            ))}

            {/* Portal Dropdown Menu for Hidden / Overflowing Items */}
            {isMenuOpen &&
                hasOverflow &&
                dropdownCoords &&
                typeof document !== 'undefined' &&
                createPortal(
                    <div
                        ref={dropdownRef}
                        role="menu"
                        style={{
                            position: 'fixed',
                            top: `${dropdownCoords.top}px`,
                            left: `${dropdownCoords.left}px`,
                            minWidth: `${dropdownCoords.minWidth}px`
                        }}
                        className="z-[9500] bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 max-h-[340px] overflow-y-auto"
                    >
                        {overflowItems.map(item => (
                            <button
                                key={`overflow-${item.id}`}
                                type="button"
                                role="menuitem"
                                disabled={item.disabled}
                                onClick={e => {
                                    e.stopPropagation();
                                    setIsMenuOpen(false);
                                    item.onClick();
                                }}
                                title={item.title || item.label}
                                className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-50 ${
                                    item.active
                                        ? 'bg-emerald-50 text-emerald-800'
                                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950'
                                }`}
                            >
                                <span className="flex items-center gap-2 min-w-0">
                                    {item.icon && <span className="shrink-0 flex items-center">{item.icon}</span>}
                                    <span className="truncate">{item.label}</span>
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                    {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
                                        <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                            {item.badge}
                                        </span>
                                    )}
                                    {item.active && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                                </span>
                            </button>
                        ))}
                    </div>,
                    document.body
                )}
        </div>
    );
};

export default AdaptiveOverflowBar;
