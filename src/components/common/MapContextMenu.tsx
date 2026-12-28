import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface MapContextMenuItem {
    id: string;
    label: string;
    description?: string;
    icon?: React.ReactNode;
    danger?: boolean;
    disabled?: boolean;
    onClick: () => void;
}

export interface MapContextMenuState {
    x: number;
    y: number;
    coordinates?: { lat: number; lng: number };
}

interface MapContextMenuProps {
    state: MapContextMenuState | null;
    title: string;
    items: MapContextMenuItem[];
    onClose: () => void;
}

/**
 * Clean viewport-clamped floating context menu triggered by desktop Right-Click
 * or mobile/tablet Touch Long-Press on any Leaflet map.
 */
export const MapContextMenu: React.FC<MapContextMenuProps> = ({
    state,
    title,
    items,
    onClose
}) => {
    const menuRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!state) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        const handleOutside = (e: MouseEvent | TouchEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKey);
        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('touchstart', handleOutside);
        return () => {
            window.removeEventListener('keydown', handleKey);
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('touchstart', handleOutside);
        };
    }, [state, onClose]);

    if (!state || typeof document === 'undefined') return null;

    const menuWidth = 264;
    const estimatedHeight = Math.min(420, 68 + items.length * 48);
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

    const clampedLeft = Math.max(12, Math.min(state.x, vw - menuWidth - 12));
    const clampedTop = Math.max(12, Math.min(state.y, vh - estimatedHeight - 12));

    return createPortal(
        <div
            ref={menuRef}
            onContextMenu={(e) => e.preventDefault()}
            style={{ left: `${clampedLeft}px`, top: `${clampedTop}px`, width: `${menuWidth}px` }}
            className="fixed z-[9500] bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl shadow-2xl overflow-hidden animate-fade-in"
        >
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/90">
                <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{title}</p>
                    {state.coordinates && (
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            {state.coordinates.lat.toFixed(5)}, {state.coordinates.lng.toFixed(5)}
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                    aria-label="Close menu"
                >
                    <X className="w-3.5 h-3.5" />
                </button>
            </div>

            <div className="p-1.5 space-y-0.5 max-h-[340px] overflow-y-auto">
                {items.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        disabled={item.disabled}
                        onClick={() => {
                            onClose();
                            item.onClick();
                        }}
                        className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-left flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            item.danger
                                ? 'text-rose-700 hover:bg-rose-50'
                                : 'text-slate-800 hover:bg-slate-100'
                        }`}
                    >
                        {item.icon && <span className="shrink-0">{item.icon}</span>}
                        <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold leading-tight truncate">{item.label}</p>
                            {item.description && (
                                <p className="text-[11px] text-slate-500 leading-tight truncate mt-0.5">
                                    {item.description}
                                </p>
                            )}
                        </div>
                    </button>
                ))}
            </div>
        </div>,
        document.body
    );
};

export default MapContextMenu;
