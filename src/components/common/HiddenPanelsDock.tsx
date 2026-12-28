import React, { useState } from 'react';
import { Eye, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';

export interface HiddenPanelDescriptor {
    id: string;
    label: string;
}

interface HiddenPanelsDockProps {
    hiddenPanels: HiddenPanelDescriptor[];
    onRestorePanel: (id: string) => void;
    onRestoreAll: () => void;
    isKa?: boolean;
}

/**
 * Single thin collapsed dock bar showing how many top sub-panels are hidden
 * via their Eye button, with 1-click individual or bulk restore.
 */
export const HiddenPanelsDock: React.FC<HiddenPanelsDockProps> = ({
    hiddenPanels,
    onRestorePanel,
    onRestoreAll,
    isKa = true
}) => {
    const [isExpanded, setIsExpanded] = useState(false);

    if (hiddenPanels.length === 0) return null;

    return (
        <div className="bg-slate-50 border-b border-slate-200/90 shrink-0">
            <div className="px-3.5 py-1.5 flex items-center justify-between gap-2">
                <button
                    type="button"
                    onClick={() => setIsExpanded(prev => !prev)}
                    className="flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-950 transition-colors cursor-pointer min-w-0"
                    title={isKa ? 'დამალული პანელების სია' : 'View hidden panels'}
                >
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold tabular-nums shrink-0">
                        <Eye className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{hiddenPanels.length}</span>
                    </span>
                    <span className="truncate text-[11px] font-semibold text-slate-600">
                        {isKa ? 'დამალული პანელი' : hiddenPanels.length === 1 ? 'hidden panel' : 'hidden panels'}
                    </span>
                    {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                </button>

                <button
                    type="button"
                    onClick={() => {
                        onRestoreAll();
                        setIsExpanded(false);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-300 hover:text-emerald-700 text-[11px] font-semibold text-slate-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isKa ? 'ყველას ჩვენება' : 'Show all'}</span>
                </button>
            </div>

            {isExpanded && (
                <div className="px-3.5 pb-2.5 pt-1 flex flex-wrap gap-1.5 border-t border-slate-200/60 bg-white/70">
                    {hiddenPanels.map(panel => (
                        <button
                            key={panel.id}
                            type="button"
                            onClick={() => onRestorePanel(panel.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/70 text-[11px] font-semibold text-slate-700 hover:text-emerald-800 transition-colors cursor-pointer"
                        >
                            <Eye className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{panel.label}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default HiddenPanelsDock;
