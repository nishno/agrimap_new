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
}

export const AdaptiveOverflowBar: React.FC<AdaptiveOverflowBarProps> = ({
    items,
    variant = 'underline',
    className = '',
    gap = 4,
    menuButtonTitle = 'More options',
    stretch = false,
    minVisible = 1
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const measureRef = useRef<HTMLDivElement>(null);
    const menuBtnRef = useRef<HTMLButtonElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const [visibleCount, setVisibleCount] = useState<number>(items.length);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [dropdownCoords, setDropdownCoords] = useState<{ top: number; left: number; minWidth: number } | null>(null);

    const itemsSignature = items
        .map(it => `${it.id}:${it.label}:${it.badge ?? ''}:${it.active ? '1' : '0'}`)
        .join('|');

    const recalculate = useCallback(() => {
        const container = containerRef.current;
        const measure = measureRef.current;
        if (!container || !measure) return;

        const containerWidth = container.clientWidth;
        if (containerWidth <= 0) return;

        const children = Array.from(measure.children) as HTMLElement[];
        if (children.length === 0) {
            setVisibleCount(0);
            return;
        }

        const widths = children.map(el => Math.ceil(el.getBoundingClientRect().width));
        const totalAll = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);

        if (totalAll <= containerWidth - 2) {
            setVisibleCount(items.length);
            return;
        }

        // Reserve space for the 3-line hamburger trigger button on the left + gap
        const menuReserve = variant === 'toolbar' ? 42 : 48;
        const available = Math.max(0, containerWidth - menuReserve - gap - 4);

        let used = 0;
        let count = 0;
        for (let i = 0; i < widths.length; i++) {
            const nextWidth = widths[i] + (i > 0 ? gap : 0);
            if (used + nextWidth <= available) {
                used += nextWidth;
                count++;
            } else {
                break;
            }
        }

        const clamped = Math.max(Math.min(minVisible, items.length), count);
        // If even minVisible items overflow badly on ultra-narrow container, allow 0 visible (all in menu)
        if (clamped === 1 && widths[0] > available + 16 && containerWidth < 120) {
            setVisibleCount(0);
        } else {
            setVisibleCount(clamped);
        }
    }, [items.length, gap, variant, minVisible]);

    useLayoutEffect(() => {
        recalculate();
    }, [recalculate, itemsSignature]);

    useEffect(() => {
        const container = containerRef.current;
        const measure = measureRef.current;
        if (!container) return;

        const ro = new ResizeObserver(() => {
            recalculate();
        });
        ro.observe(container);
        if (measure) {
            ro.observe(measure);
        }

        // Also react to text mutations (e.g., browser auto-translate changing label widths)
        let mo: MutationObserver | null = null;
        if (measure && typeof MutationObserver !== 'undefined') {
            mo = new MutationObserver(() => {
                recalculate();
            });
            mo.observe(measure, { subtree: true, childList: true, characterData: true });
        }

        // Also recalc after web fonts finish loading
        if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
            (document as any).fonts.ready.then(() => recalculate()).catch(() => {});
        }

        return () => {
            ro.disconnect();
            if (mo) mo.disconnect();
        };
    }, [recalculate]);

    const visibleItems = items.slice(0, visibleCount);
    const overflowItems = items.slice(visibleCount);
    const hasOverflow = overflowItems.length > 0;
    const hasActiveInOverflow = overflowItems.some(it => it.active);

    // Close menu if overflow disappears
    useEffect(() => {
        if (!hasOverflow && isMenuOpen) {
            setIsMenuOpen(false);
        }
    }, [hasOverflow, isMenuOpen]);

    // Position dropdown anchored to the left-side 3-line button via portal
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

    const getButtonClass = (item: AdaptiveBarItem, isMeasuring: boolean) => {
        const baseStretch = !isMeasuring && stretch && !hasOverflow ? 'flex-1' : '';

        if (variant === 'underline') {
            const stateClass = item.active
                ? item.activeClassName || 'border-emerald-600 text-emerald-700 bg-white'
                : item.inactiveClassName || 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50/70';
            return `${baseStretch} py-3 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors border-b-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
        }

        if (variant === 'segmented') {
            const stateClass = item.active
                ? item.activeClassName || 'bg-white text-slate-900 shadow-xs font-semibold'
                : item.inactiveClassName || 'text-slate-600 hover:text-slate-900 font-medium';
            return `${baseStretch} py-1.5 px-2.5 text-xs rounded-md flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
        }

        if (variant === 'toolbar') {
            const stateClass = item.active
                ? item.activeClassName || 'bg-blue-600 text-white shadow-sm'
                : item.inactiveClassName || 'hover:bg-slate-100 text-slate-600 hover:text-slate-900';
            return `p-1.5 md:p-2 rounded-xl transition-all flex items-center justify-center gap-1 border border-transparent whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
        }

        // 'pills'
        const stateClass = item.active
            ? item.activeClassName || 'bg-slate-900 text-white border-slate-900'
            : item.inactiveClassName || 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900';
        return `${baseStretch} px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${stateClass}`;
    };

    const renderButtonContent = (item: AdaptiveBarItem) => (
        <>
            {item.icon && <span className="shrink-0 flex items-center">{item.icon}</span>}
            {(!item.compactToolbar || !item.icon) && <span>{item.label}</span>}
            {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
                <span
                    className={
                        item.badgeClassName ||
                        `text-[10px] font-bold tabular-nums px-1.5 py-0.2 rounded-md ${
                            item.active ? 'bg-white/20 text-current' : 'bg-slate-200/80 text-slate-700'
                        }`
                    }
                >
                    {item.badge}
                </span>
            )}
        </>
    );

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
            return `relative p-1.5 md:p-2 rounded-xl flex items-center justify-center gap-1 border transition-colors shrink-0 cursor-pointer ${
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

    return (
        <div
            ref={containerRef}
            className={`relative flex items-center min-w-0 w-full overflow-hidden ${className}`}
            style={{ gap: `${gap}px` }}
        >
            {/* Invisible measurement clone to read exact natural widths */}
            <div
                ref={measureRef}
                aria-hidden="true"
                className="absolute left-0 top-0 w-max invisible pointer-events-none flex items-center whitespace-nowrap"
                style={{ gap: `${gap}px` }}
            >
                {items.map(item => (
                    <div key={`measure-${item.id}`} className={getButtonClass(item, true)}>
                        {renderButtonContent(item)}
                    </div>
                ))}
            </div>

            {/* 3-line Hamburger Overflow Trigger on the LEFT side (only appears when items don't fit!) */}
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

            {/* Visible items that cleanly fit */}
            {visibleItems.map(item => (
                <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    onClick={item.onClick}
                    title={item.title || item.label}
                    className={getButtonClass(item, false)}
                >
                    {renderButtonContent(item)}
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
