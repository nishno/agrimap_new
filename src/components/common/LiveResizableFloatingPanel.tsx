import React, { useState, useRef, useEffect, useCallback } from 'react';
import { safeStorage } from '../../services/storageService';

export interface LiveResizableFloatingPanelProps {
    id?: string;
    storageKey: string;
    /** Side anchor when not dragged freely */
    anchor: 'left' | 'right' | 'bottom-right' | 'center-right';
    /** Reference width where internal content scale === 1.0 */
    baseWidth?: number;
    defaultWidthDesktop?: number;
    defaultWidthTablet?: number;
    defaultWidthMobile?: number;
    defaultHeightDesktop?: number;
    defaultHeightMobile?: number;
    minWidth?: number;
    maxWidth?: number;
    minHeight?: number;
    maxHeightRatio?: number;
    /** Allow dragging the panel around the map via the top drag handle or header */
    draggable?: boolean;
    /** Top offset when anchored left/right (px) */
    topOffset?: number;
    /** Bottom offset when anchored left/right (px) */
    bottomOffset?: number;
    /** Optional z-index class */
    zIndexClass?: string;
    /** Extra className for the outer panel frame */
    className?: string;
    /** Inline style overrides (e.g. transparency background) */
    panelStyle?: React.CSSProperties;
    /** Optional header rendered outside the scaled body (or inside) */
    header?: React.ReactNode;
    /** Optional footer rendered at bottom */
    footer?: React.ReactNode;
    /** Optional side fold tab rendered attached to the panel's edge */
    edgeAttachment?: React.ReactNode;
    /** Enable synchronized proportional scaling of body content when resizing */
    scaleContent?: boolean;
    children: React.ReactNode;
}

const getViewport = () => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800
});

export const LiveResizableFloatingPanel: React.FC<LiveResizableFloatingPanelProps> = ({
    id,
    storageKey,
    anchor,
    baseWidth = 340,
    defaultWidthDesktop = 330,
    defaultWidthTablet = 268,
    defaultWidthMobile = 236,
    defaultHeightDesktop,
    defaultHeightMobile,
    minWidth = 205,
    maxWidth = 520,
    minHeight = 220,
    maxHeightRatio = 0.84,
    draggable = false,
    topOffset = 58,
    bottomOffset = 64,
    zIndexClass = 'z-[2150]',
    className = '',
    panelStyle,
    header,
    footer,
    edgeAttachment,
    scaleContent = true,
    children
}) => {
    const getResponsiveDefaults = useCallback(() => {
        const { w, h } = getViewport();
        let targetW = defaultWidthDesktop;
        if (w < 640) {
            // Mobile: keep compact so the live map stays visible alongside/behind
            targetW = Math.min(defaultWidthMobile, Math.floor(w * 0.66));
        } else if (w < 1024) {
            // Tablet: keep compact so >= 58% of the map stays uncovered
            targetW = Math.min(defaultWidthTablet, Math.floor(w * 0.40));
        }
        const maxAllowedW = Math.min(maxWidth, Math.floor(w * (w < 640 ? 0.82 : 0.62)));
        const clampedW = Math.max(minWidth, Math.min(maxAllowedW, targetW));

        const maxAllowedH = Math.max(minHeight, Math.floor(h * maxHeightRatio));
        const defaultH =
            w < 640
                ? Math.min(defaultHeightMobile ?? Math.floor(h * 0.56), maxAllowedH)
                : Math.min(defaultHeightDesktop ?? Math.max(360, h - topOffset - bottomOffset), maxAllowedH);

        return { width: clampedW, height: Math.max(minHeight, defaultH) };
    }, [
        defaultWidthDesktop,
        defaultWidthTablet,
        defaultWidthMobile,
        defaultHeightDesktop,
        defaultHeightMobile,
        minWidth,
        maxWidth,
        minHeight,
        maxHeightRatio,
        topOffset,
        bottomOffset
    ]);

    const [size, setSize] = useState<{ width: number; height: number }>(() => {
        const defaults = getResponsiveDefaults();
        try {
            const raw = safeStorage.getItem(`${storageKey}_size`);
            if (raw) {
                const parsed = JSON.parse(raw);
                const { w, h } = getViewport();
                const maxW = Math.min(maxWidth, Math.floor(w * (w < 640 ? 0.82 : 0.62)));
                const maxH = Math.max(minHeight, Math.floor(h * maxHeightRatio));
                if (typeof parsed.width === 'number' && typeof parsed.height === 'number') {
                    return {
                        width: Math.max(minWidth, Math.min(maxW, parsed.width)),
                        height: Math.max(minHeight, Math.min(maxH, parsed.height))
                    };
                }
            }
        } catch {
            // Ignore malformed persisted size
        }
        return defaults;
    });

    const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
        if (!draggable) return null;
        try {
            const raw = safeStorage.getItem(`${storageKey}_pos`);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
                    return parsed;
                }
            }
        } catch {}
        return null;
    });

    const [activeInteraction, setActiveInteraction] = useState<'none' | 'resize' | 'drag'>('none');
    const panelRef = useRef<HTMLDivElement>(null);

    // Keep clamped inside viewport if screen rotates or resizes
    useEffect(() => {
        const handleViewportResize = () => {
            const { w, h } = getViewport();
            const maxW = Math.min(maxWidth, Math.floor(w * (w < 640 ? 0.82 : 0.62)));
            const maxH = Math.max(minHeight, Math.floor(h * maxHeightRatio));
            setSize(prev => ({
                width: Math.max(minWidth, Math.min(maxW, prev.width)),
                height: Math.max(minHeight, Math.min(maxH, prev.height))
            }));
            setPos(prev => {
                if (!prev) return null;
                return {
                    x: Math.max(8, Math.min(w - 160, prev.x)),
                    y: Math.max(48, Math.min(h - 120, prev.y))
                };
            });
        };
        window.addEventListener('resize', handleViewportResize);
        return () => window.removeEventListener('resize', handleViewportResize);
    }, [minWidth, maxWidth, minHeight, maxHeightRatio]);

    // Synchronized proportional content scale derived smoothly from current panel width
    const contentScale = scaleContent
        ? Math.max(0.76, Math.min(1.08, Number((size.width / baseWidth).toFixed(3))))
        : 1;

    const startResize = (
        e: React.PointerEvent,
        axes: { left?: boolean; right?: boolean; top?: boolean; bottom?: boolean }
    ) => {
        e.preventDefault();
        e.stopPropagation();

        const startX = e.clientX;
        const startY = e.clientY;
        const startW = size.width;
        const startH = size.height;
        const startPos = pos;

        setActiveInteraction('resize');

        const onPointerMove = (moveEvt: PointerEvent) => {
            const dx = moveEvt.clientX - startX;
            const dy = moveEvt.clientY - startY;
            const { w: vw, h: vh } = getViewport();
            const maxAllowedW = Math.min(maxWidth, Math.floor(vw * (vw < 640 ? 0.86 : 0.68)));
            const maxAllowedH = Math.max(minHeight, Math.floor(vh * maxHeightRatio));

            let nextW = startW;
            let nextH = startH;

            if (axes.right) nextW = startW + dx;
            if (axes.left) nextW = startW - dx;
            if (axes.bottom) nextH = startH + dy;
            if (axes.top) nextH = startH - dy;

            nextW = Math.round(Math.max(minWidth, Math.min(maxAllowedW, nextW)));
            nextH = Math.round(Math.max(minHeight, Math.min(maxAllowedH, nextH)));

            setSize({ width: nextW, height: nextH });

            // Adjust top-left position when freely positioned and dragging top/left edges
            if (startPos && (axes.left || axes.top)) {
                setPos({
                    x: axes.left ? Math.max(8, startPos.x + (startW - nextW)) : startPos.x,
                    y: axes.top ? Math.max(48, startPos.y + (startH - nextH)) : startPos.y
                });
            }
        };

        const onPointerUp = () => {
            setActiveInteraction('none');
            document.removeEventListener('pointermove', onPointerMove);
            document.removeEventListener('pointerup', onPointerUp);
            setSize(latest => {
                try {
                    safeStorage.setItem(`${storageKey}_size`, JSON.stringify(latest));
                } catch {}
                return latest;
            });
        };

        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', onPointerUp);
    };

    const startDrag = (e: React.PointerEvent) => {
        if (!draggable) return;
        const target = e.target as HTMLElement;
        if (target.closest('button, input, select, textarea, a, label')) return;

        e.preventDefault();
        const rect = panelRef.current?.getBoundingClientRect();
        if (!rect) return;

        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        setActiveInteraction('drag');

        const onPointerMove = (moveEvt: PointerEvent) => {
            const { w: vw, h: vh } = getViewport();
            const nextX = Math.max(8, Math.min(vw - Math.min(size.width, 180), moveEvt.clientX - offsetX));
            const nextY = Math.max(48, Math.min(vh - 96, moveEvt.clientY - offsetY));
            setPos({ x: Math.round(nextX), y: Math.round(nextY) });
        };

        const onPointerUp = () => {
            setActiveInteraction('none');
            document.removeEventListener('pointermove', onPointerMove);
            document.removeEventListener('pointerup', onPointerUp);
            setPos(latest => {
                if (latest) {
                    try {
                        safeStorage.setItem(`${storageKey}_pos`, JSON.stringify(latest));
                    } catch {}
                }
                return latest;
            });
        };

        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', onPointerUp);
    };

    // Anchor positioning when not freely dragged
    const anchorStyle: React.CSSProperties = pos
        ? { position: 'fixed', left: `${pos.x}px`, top: `${pos.y}px` }
        : anchor === 'left'
          ? { position: 'absolute', left: '10px', top: `${topOffset}px` }
          : anchor === 'right'
            ? { position: 'absolute', right: '10px', top: `${topOffset}px` }
            : anchor === 'bottom-right'
              ? { position: 'fixed', right: '12px', bottom: '18px' }
              : { position: 'fixed', right: '14px', top: `${topOffset + 12}px` };

    const showLeftHandle = anchor === 'right' || anchor === 'bottom-right' || anchor === 'center-right' || !!pos;
    const showRightHandle = anchor === 'left' || !!pos;
    const showTopHandle = anchor === 'bottom-right' || !!pos;
    const showBottomHandle = anchor !== 'bottom-right' || !!pos;

    return (
        <div
            id={id}
            ref={panelRef}
            style={{
                ...anchorStyle,
                width: `${size.width}px`,
                height: `${size.height}px`,
                ...panelStyle
            }}
            className={`${zIndexClass} flex flex-col overflow-visible pointer-events-auto select-none ${
                activeInteraction === 'none' ? 'transition-[box-shadow] duration-150' : 'ring-2 ring-blue-500/60'
            } ${className}`}
        >
            {edgeAttachment}

            {/* Live scale readout pill shown ONLY while actively resizing */}
            {activeInteraction === 'resize' && (
                <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-slate-900/95 text-white text-[10px] font-mono font-bold tabular-nums shadow-lg whitespace-nowrap z-50">
                    {size.width}×{size.height} • {Math.round(contentScale * 100)}%
                </div>
            )}

            {/* Inner Clipped Frame */}
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-[inherit]">
                {header && (
                    <div
                        onPointerDown={draggable ? startDrag : undefined}
                        className={`shrink-0 ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                        style={scaleContent ? ({ zoom: Math.max(0.84, contentScale) } as React.CSSProperties) : undefined}
                    >
                        {header}
                    </div>
                )}

                {/* Synchronously scaled scrollable body */}
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar select-text">
                    <div
                        className="w-full min-w-0"
                        style={scaleContent ? ({ zoom: contentScale } as React.CSSProperties) : undefined}
                    >
                        {children}
                    </div>
                </div>

                {footer && (
                    <div
                        className="shrink-0"
                        style={scaleContent ? ({ zoom: Math.max(0.84, contentScale) } as React.CSSProperties) : undefined}
                    >
                        {footer}
                    </div>
                )}
            </div>

            {/* Interactive Edge & Corner Live-Resize Handles (Dashboard-widget style) */}
            {showLeftHandle && (
                <div
                    onPointerDown={e => startResize(e, { left: true })}
                    className="absolute top-3 bottom-3 -left-1.5 w-3 cursor-ew-resize z-40 group touch-none flex items-center justify-center"
                    title="Resize width"
                >
                    <span className="w-1 h-10 rounded-full bg-slate-400/40 group-hover:bg-blue-500 transition-colors" />
                </div>
            )}

            {showRightHandle && (
                <div
                    onPointerDown={e => startResize(e, { right: true })}
                    className="absolute top-3 bottom-3 -right-1.5 w-3 cursor-ew-resize z-40 group touch-none flex items-center justify-center"
                    title="Resize width"
                >
                    <span className="w-1 h-10 rounded-full bg-slate-400/40 group-hover:bg-blue-500 transition-colors" />
                </div>
            )}

            {showBottomHandle && (
                <div
                    onPointerDown={e => startResize(e, { bottom: true })}
                    className="absolute left-3 right-3 -bottom-1.5 h-3 cursor-ns-resize z-40 group touch-none flex items-center justify-center"
                    title="Resize height"
                >
                    <span className="h-1 w-12 rounded-full bg-slate-400/40 group-hover:bg-blue-500 transition-colors" />
                </div>
            )}

            {showTopHandle && (
                <div
                    onPointerDown={e => startResize(e, { top: true })}
                    className="absolute left-3 right-3 -top-1.5 h-3 cursor-ns-resize z-40 group touch-none flex items-center justify-center"
                    title="Resize height"
                >
                    <span className="h-1 w-12 rounded-full bg-slate-400/40 group-hover:bg-blue-500 transition-colors" />
                </div>
            )}

            {/* Corner Resize Grip (Bottom-Right or Bottom-Left depending on anchor) */}
            {anchor === 'left' ? (
                <div
                    onPointerDown={e => startResize(e, { right: true, bottom: true })}
                    className="absolute -right-1 -bottom-1 w-5 h-5 cursor-nwse-resize z-50 touch-none flex items-end justify-end p-1 group"
                    title="Drag corner to resize"
                >
                    <span className="w-2.5 h-2.5 border-r-2 border-b-2 border-slate-400/70 group-hover:border-blue-500 rounded-br-sm transition-colors" />
                </div>
            ) : anchor === 'bottom-right' ? (
                <div
                    onPointerDown={e => startResize(e, { left: true, top: true })}
                    className="absolute -left-1 -top-1 w-5 h-5 cursor-nwse-resize z-50 touch-none flex items-start justify-start p-1 group"
                    title="Drag corner to resize"
                >
                    <span className="w-2.5 h-2.5 border-l-2 border-t-2 border-amber-400/80 group-hover:border-blue-400 rounded-tl-sm transition-colors" />
                </div>
            ) : (
                <div
                    onPointerDown={e => startResize(e, { left: true, bottom: true })}
                    className="absolute -left-1 -bottom-1 w-5 h-5 cursor-nesw-resize z-50 touch-none flex items-end justify-start p-1 group"
                    title="Drag corner to resize"
                >
                    <span className="w-2.5 h-2.5 border-l-2 border-b-2 border-slate-400/70 group-hover:border-blue-500 rounded-bl-sm transition-colors" />
                </div>
            )}
        </div>
    );
};

export default LiveResizableFloatingPanel;
