import React, { useState, useRef, useMemo } from 'react';
import type { DashboardWidget } from '../types';
import {
    GripVertical, Maximize2, MoveHorizontal, MoveVertical,
    ArrowUpToLine, ChevronUp, ChevronDown, MoreVertical, X,
    ExternalLink, RotateCcw
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { computeSafeDropdownPlacement } from '../utils/smartCollisionLayout';

interface DashboardWidgetCardProps {
    widget: DashboardWidget;
    widgetLabel?: string;
    canMoveUp?: boolean;
    canMoveDown?: boolean;
    isDragged?: boolean;
    isDragOver?: boolean;
    dropPosition?: 'before' | 'after' | null;
    onPointerDragStart: (e: React.PointerEvent, widget: DashboardWidget) => void;
    onOpenWindow: (widget: DashboardWidget) => void;
    onOpenModule?: (widget: DashboardWidget) => void;
    onUpdateDimensions: (id: string, colSpan?: 1 | 2 | 3, heightPx?: number | null) => void;
    onMoveToTop?: (id: string) => void;
    onMoveStep?: (id: string, direction: 'up' | 'down') => void;
    onHideWidget?: (id: string) => void;
    children: React.ReactNode;
}

export const DashboardWidgetCard: React.FC<DashboardWidgetCardProps> = ({
    widget,
    canMoveUp = true,
    canMoveDown = true,
    isDragged,
    isDragOver,
    dropPosition,
    onPointerDragStart,
    onOpenWindow,
    onOpenModule,
    onUpdateDimensions,
    onMoveToTop,
    onMoveStep,
    onHideWidget,
    children
}) => {
    const { t, language } = useLanguage();
    const isKa = language === 'ka';
    const cardRef = useRef<HTMLDivElement>(null);
    const menuTriggerRef = useRef<HTMLButtonElement>(null);
    const didResizeDragRef = useRef(false);

    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [menuPlacement, setMenuPlacement] = useState<{ vertical: 'down' | 'up'; horizontal: 'left' | 'right' }>({
        vertical: 'down',
        horizontal: 'left',
    });
    const [isResizing, setIsResizing] = useState(false);
    const [activeHandle, setActiveHandle] = useState<'left' | 'right' | 'bottom' | 'top' | 'corner' | null>(null);
    const [liveDragHeight, setLiveDragHeight] = useState<number | null>(null);
    const [liveSizePreview, setLiveSizePreview] = useState<{ span: 1 | 2 | 3; height?: number } | null>(null);

    // Current persisted dimensions
    const colSpan = widget.colSpan || 1;
    const heightPx = widget.heightPx && widget.heightPx > 0 ? widget.heightPx : undefined;
    const effectiveHeight = liveDragHeight ?? heightPx ?? null;

    const dropdownPositionClass = useMemo(() => {
        const vert = menuPlacement.vertical === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5';
        return `right-0 ${vert}`;
    }, [menuPlacement]);

    // 3-column responsive grid span (matches Dashboard grid: grid-cols-1 md:grid-cols-2 lg:grid-cols-3)
    const colSpanClass =
        colSpan === 3 ? 'md:col-span-2 lg:col-span-3' :
        colSpan === 2 ? 'md:col-span-2 lg:col-span-2' :
        'col-span-1';

    // Live pointer-drag edge & corner resizing
    const handlePointerDown = (
        e: React.PointerEvent,
        edge: 'left' | 'right' | 'bottom' | 'top' | 'corner'
    ) => {
        e.preventDefault();
        e.stopPropagation();
        didResizeDragRef.current = false;
        setIsResizing(true);
        setActiveHandle(edge);

        const handleEl = e.currentTarget as HTMLElement;
        const pointerId = e.pointerId;
        try {
            handleEl.setPointerCapture(pointerId);
        } catch {
            // Ignore pointer capture errors on unsupported targets
        }

        const startX = e.clientX;
        const startY = e.clientY;
        const startColSpan = colSpan;
        const startHeight = cardRef.current ? Math.round(cardRef.current.getBoundingClientRect().height) : (heightPx || 340);
        const parentGridWidth = cardRef.current?.parentElement?.getBoundingClientRect().width || 960;
        const colUnit = Math.max(180, parentGridWidth / 3);
        const step1 = Math.max(55, Math.round(colUnit * 0.35));
        const step2 = Math.max(150, Math.round(colUnit * 1.15));

        let latestColSpan: 1 | 2 | 3 = startColSpan;
        let latestHeight: number | undefined = heightPx;
        let hasVerticalChange = false;

        setLiveSizePreview({ span: startColSpan, height: startHeight });

        const onPointerMove = (moveEv: PointerEvent) => {
            const deltaX = moveEv.clientX - startX;
            const deltaY = moveEv.clientY - startY;

            if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) {
                didResizeDragRef.current = true;
            }

            if (edge === 'right' || edge === 'corner') {
                let nextSpan = startColSpan;
                if (deltaX > step2) {
                    nextSpan = Math.min(3, startColSpan + 2) as 1 | 2 | 3;
                } else if (deltaX > step1) {
                    nextSpan = Math.min(3, startColSpan + 1) as 1 | 2 | 3;
                } else if (deltaX < -step2) {
                    nextSpan = Math.max(1, startColSpan - 2) as 1 | 2 | 3;
                } else if (deltaX < -step1) {
                    nextSpan = Math.max(1, startColSpan - 1) as 1 | 2 | 3;
                }
                if (nextSpan !== latestColSpan) {
                    latestColSpan = nextSpan;
                    onUpdateDimensions(widget.id, latestColSpan, hasVerticalChange ? latestHeight : heightPx);
                }
            } else if (edge === 'left') {
                let nextSpan = startColSpan;
                if (deltaX < -step2) {
                    nextSpan = Math.min(3, startColSpan + 2) as 1 | 2 | 3;
                } else if (deltaX < -step1) {
                    nextSpan = Math.min(3, startColSpan + 1) as 1 | 2 | 3;
                } else if (deltaX > step2) {
                    nextSpan = Math.max(1, startColSpan - 2) as 1 | 2 | 3;
                } else if (deltaX > step1) {
                    nextSpan = Math.max(1, startColSpan - 1) as 1 | 2 | 3;
                }
                if (nextSpan !== latestColSpan) {
                    latestColSpan = nextSpan;
                    onUpdateDimensions(widget.id, latestColSpan, heightPx);
                }
            }

            if ((edge === 'bottom' || edge === 'corner') && Math.abs(deltaY) > 3) {
                hasVerticalChange = true;
                const newH = Math.max(200, Math.min(960, Math.round(startHeight + deltaY)));
                latestHeight = newH;
                setLiveDragHeight(newH);
            } else if (edge === 'top' && Math.abs(deltaY) > 3) {
                hasVerticalChange = true;
                const newH = Math.max(200, Math.min(960, Math.round(startHeight - deltaY)));
                latestHeight = newH;
                setLiveDragHeight(newH);
            }

            setLiveSizePreview({
                span: latestColSpan,
                height: hasVerticalChange ? latestHeight : startHeight
            });
        };

        const cleanup = () => {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', cleanup);
            window.removeEventListener('pointercancel', cleanup);
            window.removeEventListener('blur', cleanup);
            try {
                handleEl.releasePointerCapture(pointerId);
            } catch {
                // Ignore pointer release errors
            }
            setIsResizing(false);
            setActiveHandle(null);
            setLiveSizePreview(null);
            setLiveDragHeight(null);
            if (didResizeDragRef.current) {
                onUpdateDimensions(widget.id, latestColSpan, hasVerticalChange ? latestHeight : heightPx);
            }
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', cleanup);
        window.addEventListener('pointercancel', cleanup);
        window.addEventListener('blur', cleanup);
    };

    const handleSideClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (didResizeDragRef.current) {
            didResizeDragRef.current = false;
            return;
        }
        const nextColSpan = ((colSpan % 3) + 1) as 1 | 2 | 3;
        onUpdateDimensions(widget.id, nextColSpan, heightPx);
    };

    const handleVerticalClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (didResizeDragRef.current) {
            didResizeDragRef.current = false;
            return;
        }
        const currentH = heightPx || (cardRef.current?.offsetHeight ?? 340);
        if (currentH < 300) {
            onUpdateDimensions(widget.id, colSpan, 400);
        } else if (currentH < 480) {
            onUpdateDimensions(widget.id, colSpan, 580);
        } else {
            onUpdateDimensions(widget.id, colSpan, null);
        }
    };

    const handleToggleMenu = (e: React.MouseEvent) => {
        e.stopPropagation();
        setIsMenuOpen((prev) => {
            const next = !prev;
            if (next && menuTriggerRef.current) {
                const safePos = computeSafeDropdownPlacement(
                    menuTriggerRef.current.getBoundingClientRect(),
                    224,
                    330,
                    'left'
                );
                setMenuPlacement(safePos);
            }
            return next;
        });
    };

    return (
        <div
            ref={cardRef}
            id={`dashboard-widget-${widget.id}`}
            data-dashboard-widget-id={widget.id}
            style={
                effectiveHeight
                    ? { height: `${effectiveHeight}px` }
                    : undefined
            }
            className={`relative group/card flex flex-col min-w-0 ${
                isResizing ? 'transition-none' : 'transition-[box-shadow,transform,opacity] duration-200'
            } ${colSpanClass} ${
                isMenuOpen ? 'z-40' : isResizing ? 'z-30' : 'hover:z-20'
            } ${
                isDragged ? 'opacity-40 scale-[0.98] ring-2 ring-dashed ring-emerald-500 rounded-[2.2rem]' : ''
            } ${
                isDragOver ? 'ring-4 ring-emerald-500 ring-offset-2 rounded-[2.2rem] scale-[1.01]' : ''
            } ${
                isResizing ? 'ring-2 ring-indigo-500/80 ring-offset-2 rounded-[2.2rem] select-none' : ''
            }`}
        >
            {/* DROP TARGET INDICATOR BADGE WHEN DRAGGING ANOTHER WIDGET OVER THIS CARD */}
            {isDragOver && (
                <div
                    className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-bold shadow-lg flex items-center gap-1.5 ${
                        dropPosition === 'after' ? 'bottom-3' : 'top-3'
                    }`}
                >
                    <span>
                        {dropPosition === 'after'
                            ? (isKa ? 'ჩასმა ამ ვიჯეტის შემდეგ' : 'Drop after this widget')
                            : (isKa ? 'ჩასმა ამ ადგილას' : 'Drop here')}
                    </span>
                </div>
            )}

            {/* COMPACT TOP-RIGHT CORNER CONTROLS: Single ⋮ menu on tablet/mobile; compact horizontal [X ⋮ ::] on desktop hover */}
            <div
                className={`absolute top-2.5 right-2.5 z-30 flex flex-row items-center gap-0.5 bg-white/90 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-900 backdrop-blur-md p-0.5 rounded-lg shadow-sm border border-slate-200/80 dark:border-slate-700/80 transition-opacity duration-150 touch-manipulation ${
                    isMenuOpen || isDragged
                        ? 'opacity-100'
                        : 'opacity-80 lg:opacity-0 lg:group-hover/card:opacity-100 lg:focus-within:opacity-100'
                }`}
            >
                {/* 1. Hide / Remove from Dashboard (X) — Desktop quick shortcut (also inside ⋮ menu for mobile/tablet) */}
                {onHideWidget && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsMenuOpen(false);
                            onHideWidget(widget.id);
                        }}
                        title={isKa ? 'დაშბორდიდან გაქრობა' : 'Hide from dashboard'}
                        aria-label={isKa ? 'დაშბორდიდან გაქრობა' : 'Hide from dashboard'}
                        className="hidden lg:flex w-6 h-6 min-h-0 items-center justify-center rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                        <X size={13} />
                    </button>
                )}

                {/* 2. 3-Dots Popover Menu (Width, Move, Open Window, Go to Module, Hide) */}
                <div className="relative">
                    <button
                        ref={menuTriggerRef}
                        type="button"
                        onClick={handleToggleMenu}
                        title={isKa ? 'პარამეტრები (ზომა, გადაადგილება, მოდული)' : 'Widget options (size, move, module)'}
                        aria-label={isKa ? 'ვიჯეტის პარამეტრები' : 'Widget options'}
                        aria-expanded={isMenuOpen}
                        className={`w-6 h-6 min-h-0 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                            isMenuOpen
                                ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                    >
                        <MoreVertical size={13} />
                    </button>

                    {isMenuOpen && (
                        <>
                            <div
                                data-smart-ignore="true"
                                className="fixed inset-0 z-40 bg-transparent"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setIsMenuOpen(false);
                                }}
                            />
                            <div
                                className={`absolute ${dropdownPositionClass} w-56 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-1.5 z-50 text-slate-700 dark:text-slate-200 text-xs font-semibold animate-in fade-in zoom-in-95 duration-100`}
                            >
                                {/* Width 1x / 2x / 3x */}
                                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    {isKa ? 'სიგანე' : t('dash.card.width')}
                                </div>
                                <div className="flex gap-1 px-1 pb-1.5">
                                    {([1, 2, 3] as const).map((w) => (
                                        <button
                                            key={w}
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onUpdateDimensions(widget.id, w, heightPx);
                                                setIsMenuOpen(false);
                                            }}
                                            className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                                colSpan === w
                                                    ? 'bg-emerald-600 text-white shadow-xs'
                                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {w}x
                                        </button>
                                    ))}
                                </div>

                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                                {/* Move Up / Down / Top */}
                                <button
                                    type="button"
                                    disabled={!canMoveUp}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onMoveStep?.(widget.id, 'up');
                                        setIsMenuOpen(false);
                                    }}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-35 cursor-pointer"
                                >
                                    <ChevronUp size={14} className="text-slate-500 shrink-0" />
                                    <span>{isKa ? 'ზემოთ აწევა' : t('dash.card.move_up')}</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={!canMoveDown}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onMoveStep?.(widget.id, 'down');
                                        setIsMenuOpen(false);
                                    }}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-35 cursor-pointer"
                                >
                                    <ChevronDown size={14} className="text-slate-500 shrink-0" />
                                    <span>{isKa ? 'ქვემოთ ჩამოწევა' : t('dash.card.move_down')}</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={!canMoveUp}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onMoveToTop?.(widget.id);
                                        setIsMenuOpen(false);
                                    }}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-35 cursor-pointer"
                                >
                                    <ArrowUpToLine size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                                    <span>{isKa ? 'თავში ატანა' : t('dash.card.move_top')}</span>
                                </button>

                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                                {/* Open in Big Floating Window */}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenWindow(widget);
                                        setIsMenuOpen(false);
                                    }}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 text-left hover:bg-emerald-50 dark:hover:bg-emerald-500/15 hover:text-emerald-700 dark:hover:text-emerald-300 rounded-xl transition-colors cursor-pointer"
                                >
                                    <Maximize2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <span>{isKa ? 'დიდ ფანჯარაში გამოტანა' : 'Open in Big Window'}</span>
                                </button>

                                {/* Go to Full Module */}
                                {onOpenModule && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenModule(widget);
                                            setIsMenuOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-2 text-left hover:bg-sky-50 dark:hover:bg-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300 rounded-xl transition-colors cursor-pointer"
                                    >
                                        <ExternalLink size={14} className="text-sky-600 dark:text-sky-400 shrink-0" />
                                        <span>{isKa ? 'მოდულში გადასვლა' : 'Go to Module'}</span>
                                    </button>
                                )}

                                {/* Reset Height if customized */}
                                {heightPx && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUpdateDimensions(widget.id, colSpan, null);
                                            setIsMenuOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2 px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                                    >
                                        <RotateCcw size={14} className="text-slate-500 shrink-0" />
                                        <span>{isKa ? 'ავტო-სიმაღლე' : 'Reset Auto Height'}</span>
                                    </button>
                                )}

                                {/* Hide Widget (accessible on mobile & tablet from ⋮ menu) */}
                                {onHideWidget && (
                                    <>
                                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setIsMenuOpen(false);
                                                onHideWidget(widget.id);
                                            }}
                                            className="w-full flex items-center gap-2 px-2.5 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 rounded-xl transition-colors cursor-pointer"
                                        >
                                            <X size={14} className="shrink-0" />
                                            <span>{isKa ? 'დაშბორდიდან გაქრობა' : 'Hide Widget'}</span>
                                        </button>
                                    </>
                                )}
                            </div>
                        </>
                    )}
                </div>

                {/* 3. 6-Dots Drag Handle — Desktop quick drag (mobile/tablet uses Up/Down/Top in ⋮ menu) */}
                <div
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => {
                        setIsMenuOpen(false);
                        onPointerDragStart(e, widget);
                    }}
                    title={isKa ? 'დააჭირეთ და გადაიტანეთ ნებისმიერ ადგილას დაშბორდზე' : 'Hold and drag anywhere on dashboard'}
                    aria-label={isKa ? 'ვიჯეტის გადატანა' : 'Drag widget'}
                    className={`hidden lg:flex w-6 h-6 min-h-0 items-center justify-center rounded-md cursor-grab active:cursor-grabbing touch-none select-none transition-colors ${
                        isDragged
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15'
                    }`}
                >
                    <GripVertical size={13} />
                </div>
            </div>

            {/* LIVE RESIZE DIMENSION BADGE */}
            {isResizing && liveSizePreview && (
                <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 px-2.5 py-1 rounded-full bg-slate-900/90 text-white text-[11px] font-bold shadow-lg flex items-center gap-1.5">
                    <span className="text-emerald-400">{liveSizePreview.span}x</span>
                    {liveSizePreview.height && (
                        <>
                            <span className="opacity-40">·</span>
                            <span>{liveSizePreview.height}px</span>
                        </>
                    )}
                </div>
            )}

            {/* LIVE RESIZING HANDLES ON ALL SIDES & CORNER */}
            <div
                title={isKa ? 'გაჭიმეთ სიგანის შესაცვლელად' : t('dash.card.resize_width')}
                onPointerDown={(e) => handlePointerDown(e, 'right')}
                onClick={handleSideClick}
                className="group/edge-r absolute -right-2 top-5 bottom-5 w-4 cursor-ew-resize z-20 flex items-center justify-center select-none touch-none"
            >
                <div className={`w-5 h-8 bg-indigo-600 text-white rounded-full shadow-md flex items-center justify-center transition-all duration-150 -mr-1 ${
                    activeHandle === 'right' ? 'opacity-100 scale-110' : 'opacity-0 group-hover/edge-r:opacity-100 hover:scale-110'
                }`}>
                    <MoveHorizontal size={12} className="stroke-[2.5]" />
                </div>
            </div>

            <div
                title={isKa ? 'გაჭიმეთ სიგანის შესაცვლელად' : t('dash.card.resize_width')}
                onPointerDown={(e) => handlePointerDown(e, 'left')}
                onClick={handleSideClick}
                className="group/edge-l absolute -left-2 top-5 bottom-5 w-4 cursor-ew-resize z-20 flex items-center justify-center select-none touch-none"
            >
                <div className={`w-5 h-8 bg-indigo-600 text-white rounded-full shadow-md flex items-center justify-center transition-all duration-150 -ml-1 ${
                    activeHandle === 'left' ? 'opacity-100 scale-110' : 'opacity-0 group-hover/edge-l:opacity-100 hover:scale-110'
                }`}>
                    <MoveHorizontal size={12} className="stroke-[2.5]" />
                </div>
            </div>

            <div
                title={isKa ? 'გაჭიმეთ სიმაღლის შესაცვლელად (ორმაგი კლიკი: ავტო-სიმაღლე)' : t('dash.card.resize_height')}
                onPointerDown={(e) => handlePointerDown(e, 'bottom')}
                onClick={handleVerticalClick}
                onDoubleClick={(e) => {
                    e.stopPropagation();
                    onUpdateDimensions(widget.id, colSpan, null);
                }}
                className="group/edge-b absolute -bottom-2 left-6 right-6 h-4 cursor-ns-resize z-20 flex items-center justify-center select-none touch-none"
            >
                <div className={`h-5 w-8 bg-indigo-600 text-white rounded-full shadow-md flex items-center justify-center transition-all duration-150 -mb-1 ${
                    activeHandle === 'bottom' ? 'opacity-100 scale-110' : 'opacity-0 group-hover/edge-b:opacity-100 hover:scale-110'
                }`}>
                    <MoveVertical size={12} className="stroke-[2.5]" />
                </div>
            </div>

            <div
                title={isKa ? 'გაჭიმეთ სიმაღლის შესაცვლელად (ორმაგი კლიკი: ავტო-სიმაღლე)' : t('dash.card.resize_height')}
                onPointerDown={(e) => handlePointerDown(e, 'top')}
                onClick={handleVerticalClick}
                onDoubleClick={(e) => {
                    e.stopPropagation();
                    onUpdateDimensions(widget.id, colSpan, null);
                }}
                className="group/edge-t absolute -top-2 left-6 right-14 h-3.5 cursor-ns-resize z-20 flex items-center justify-center select-none touch-none"
            >
                <div className={`h-5 w-8 bg-indigo-600 text-white rounded-full shadow-md flex items-center justify-center transition-all duration-150 -mt-1 ${
                    activeHandle === 'top' ? 'opacity-100 scale-110' : 'opacity-0 group-hover/edge-t:opacity-100 hover:scale-110'
                }`}>
                    <MoveVertical size={12} className="stroke-[2.5]" />
                </div>
            </div>

            <div
                title={isKa ? 'ზომის შეცვლა (სიგანე და სიმაღლე)' : t('dash.card.resize_corner')}
                onPointerDown={(e) => handlePointerDown(e, 'corner')}
                className="group/corner absolute -bottom-1.5 -right-1.5 w-6 h-6 cursor-nwse-resize z-30 flex items-center justify-center select-none touch-none"
            >
                <div className={`w-3.5 h-3.5 rounded-full bg-indigo-600/85 shadow-sm transition-all duration-150 ${
                    activeHandle === 'corner'
                        ? 'opacity-100 scale-125 bg-indigo-600 ring-2 ring-indigo-300'
                        : 'opacity-40 lg:opacity-0 lg:group-hover/card:opacity-80 group-hover/corner:opacity-100 group-hover/corner:scale-125'
                }`} />
            </div>

            {/* WIDGET BODY — Click/tap anywhere outside inner controls to open module */}
            <div
                onClick={(e) => {
                    if (!onOpenModule || isDragged || isResizing || isMenuOpen) return;
                    if (didResizeDragRef.current) {
                        didResizeDragRef.current = false;
                        return;
                    }
                    const selection = window.getSelection?.()?.toString().trim();
                    if (selection) return;
                    const target = e.target as HTMLElement | null;
                    if (
                        target?.closest(
                            'button, a, input, select, textarea, label, [role="button"], [role="option"], [role="menuitem"], [contenteditable="true"], [data-no-card-nav="true"]'
                        )
                    ) {
                        return;
                    }
                    onOpenModule(widget);
                }}
                className={`dash-widget-container w-full min-w-0 flex-1 flex flex-col min-h-0 overflow-x-hidden transition-shadow ${
                    onOpenModule ? 'cursor-pointer rounded-[2.2rem] hover:ring-2 hover:ring-emerald-500/25 active:scale-[0.995]' : ''
                } ${effectiveHeight ? 'h-full overflow-y-auto custom-scrollbar rounded-[2.2rem]' : ''}`}
            >
                {children}
            </div>
        </div>
    );
};
