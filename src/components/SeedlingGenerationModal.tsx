import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { XIcon, PlusIcon, TrashIcon, SparklesIcon } from './Icons';
import { VarietyRule } from '../types';
import { toast } from 'sonner';
import { useLanguage } from '../contexts/LanguageContext';

interface SeedlingGenerationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onGenerate: (rules: VarietyRule[], spacing: number, replaceExisting?: boolean) => void;
    cropVarieties: string[];
    maxPlants: number;
    lineLength?: number;
    featureName: string;
    defaultSpacing?: number;
    existingSeedlingCount?: number;
    onAddCropVariety?: (variety: string) => void;
}

const MIN_SAFE_SPACING_M = 0.1;
const MAX_ROW_PLANTS = 2500;

const SeedlingGenerationModal: React.FC<SeedlingGenerationModalProps> = ({
    isOpen,
    onClose,
    onGenerate,
    cropVarieties,
    maxPlants,
    lineLength,
    featureName,
    defaultSpacing,
    existingSeedlingCount = 0,
    onAddCropVariety
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [rules, setRules] = useState<VarietyRule[]>([]);
    const [spacing, setSpacing] = useState<number>(0.5);
    const [spacingInput, setSpacingInput] = useState<string>('0.5');
    const [replaceExisting, setReplaceExisting] = useState<boolean>(true);
    const [customVarietyRuleId, setCustomVarietyRuleId] = useState<string | null>(null);
    const [customVarietyDraft, setCustomVarietyDraft] = useState<string>('');
    const [isGenerating, setIsGenerating] = useState<boolean>(false);

    const uniqueVarieties = useMemo(() => {
        const set = new Set<string>();
        cropVarieties.forEach(v => {
            const trimmed = (v || '').trim();
            if (trimmed) set.add(trimmed);
        });
        rules.forEach(r => {
            const trimmed = (r.variety || '').trim();
            if (trimmed) set.add(trimmed);
        });
        if (set.size === 0) {
            set.add(isKa ? 'სტანდარტული' : 'Standard');
        }
        return Array.from(set);
    }, [cropVarieties, rules, isKa]);

    const currentMaxPlants = useMemo(() => {
        const safeSpacing = Math.max(MIN_SAFE_SPACING_M, spacing || 0.5);
        const raw = lineLength && lineLength > 0 ? Math.max(1, Math.floor(lineLength / safeSpacing) + 1) : maxPlants;
        return Math.min(MAX_ROW_PLANTS, Math.max(1, raw));
    }, [lineLength, spacing, maxPlants]);

    useEffect(() => {
        if (isOpen) {
            const initialSpacing = Math.max(MIN_SAFE_SPACING_M, defaultSpacing || 0.5);
            setSpacing(initialSpacing);
            setSpacingInput(String(initialSpacing));
            setReplaceExisting(true);
            setCustomVarietyRuleId(null);
            setCustomVarietyDraft('');
            setIsGenerating(false);

            const initialMax = lineLength && lineLength > 0
                ? Math.min(MAX_ROW_PLANTS, Math.max(1, Math.floor(lineLength / initialSpacing) + 1))
                : Math.min(MAX_ROW_PLANTS, Math.max(1, maxPlants));

            setRules([
                {
                    id: '1',
                    variety: cropVarieties[0] || (isKa ? 'სტანდარტული' : 'Standard'),
                    from: 1,
                    to: initialMax
                }
            ]);
        }
    }, [isOpen, defaultSpacing, lineLength, maxPlants, cropVarieties, isKa]);

    if (!isOpen) return null;

    const handleSpacingChange = (rawStr: string) => {
        // Normalize comma to dot for Georgian/European mobile & tablet keyboards
        const normalized = rawStr.replace(/,/g, '.');
        setSpacingInput(normalized);

        const parsed = parseFloat(normalized);
        if (!isNaN(parsed) && parsed >= MIN_SAFE_SPACING_M) {
            setSpacing(parsed);
            const nextMax = lineLength && lineLength > 0
                ? Math.min(MAX_ROW_PLANTS, Math.max(1, Math.floor(lineLength / parsed) + 1))
                : Math.min(MAX_ROW_PLANTS, Math.max(1, maxPlants));

            setRules(prevRules => {
                if (prevRules.length === 0) return prevRules;
                let currentFrom = 1;
                const adjusted: VarietyRule[] = [];
                for (let i = 0; i < prevRules.length; i++) {
                    const rule = prevRules[i];
                    if (currentFrom > nextMax) break;
                    const ruleLength = Math.max(1, (Number(rule.to) || nextMax) - (Number(rule.from) || 1) + 1);
                    let ruleTo = currentFrom + ruleLength - 1;
                    if (i === prevRules.length - 1 || ruleTo > nextMax) ruleTo = nextMax;
                    adjusted.push({ ...rule, from: currentFrom, to: ruleTo });
                    currentFrom = ruleTo + 1;
                }
                if (adjusted.length === 0) {
                    return [{ id: '1', variety: uniqueVarieties[0], from: 1, to: nextMax }];
                }
                adjusted[adjusted.length - 1].to = nextMax;
                return adjusted;
            });
        }
    };

    const addRule = () => {
        const lastRule = rules[rules.length - 1];
        const nextFrom = lastRule ? Math.min(currentMaxPlants, (Number(lastRule.to) || 1) + 1) : 1;
        setRules([
            ...rules,
            {
                id: String(Date.now()),
                variety: uniqueVarieties[0],
                from: nextFrom,
                to: currentMaxPlants
            }
        ]);
    };

    const removeRule = (id: string) => {
        if (rules.length > 1) {
            setRules(rules.filter(r => r.id !== id));
            if (customVarietyRuleId === id) {
                setCustomVarietyRuleId(null);
                setCustomVarietyDraft('');
            }
        }
    };

    const updateRule = (id: string, field: keyof VarietyRule, value: any) => {
        setRules(prev => prev.map(r => (r.id === id ? { ...r, [field]: value } : r)));
    };

    const handleCommitCustomVariety = (ruleId: string) => {
        const cleaned = customVarietyDraft.trim();
        if (!cleaned) {
            setCustomVarietyRuleId(null);
            return;
        }
        updateRule(ruleId, 'variety', cleaned);
        if (onAddCropVariety && !cropVarieties.includes(cleaned)) {
            onAddCropVariety(cleaned);
            toast.success(isKa ? `დამატებულია ჯიში: ${cleaned}` : `Added variety: ${cleaned}`);
        }
        setCustomVarietyRuleId(null);
        setCustomVarietyDraft('');
    };

    const parsedInputVal = parseFloat(spacingInput);
    const isSpacingTooSmall = spacingInput.trim() !== '' && (!Number.isFinite(parsedInputVal) || parsedInputVal < MIN_SAFE_SPACING_M);

    const handleSubmit = () => {
        const finalSpacing = parseFloat(spacingInput);
        if (!Number.isFinite(finalSpacing) || finalSpacing < MIN_SAFE_SPACING_M) {
            toast.error(
                isKa
                    ? `ნერგებს შორის მინიმალური მანძილია ${MIN_SAFE_SPACING_M} მ.`
                    : `Minimum plant spacing is ${MIN_SAFE_SPACING_M} m.`
            );
            return;
        }

        const hasInvalid = rules.some(
            r => (r.from as any) === '' || (r.to as any) === '' || isNaN(Number(r.from)) || isNaN(Number(r.to))
        );
        if (hasInvalid) {
            toast.error(
                isKa
                    ? 'გთხოვთ შეავსოთ ყველა დიაპაზონი სწორი ციფრებით.'
                    : 'Please fill in all variety ranges with valid numbers.'
            );
            return;
        }

        const normalizedRules: VarietyRule[] = rules.map(r => ({
            ...r,
            from: Math.max(1, Number(r.from)),
            to: Math.max(1, Number(r.to)),
            variety: (r.variety || '').trim() || (isKa ? 'სტანდარტული' : 'Standard')
        }));

        setIsGenerating(true);
        // Yield a frame so button feedback paints cleanly on tablets before updating state
        requestAnimationFrame(() => {
            onGenerate(normalizedRules, finalSpacing, replaceExisting);
            setIsGenerating(false);
        });
    };

    const modalNode = (
        <div
            className="fixed inset-0 z-[5200] bg-slate-950/45 flex items-center justify-center p-3 sm:p-4"
            onClick={onClose}
        >
            <div
                onClick={e => e.stopPropagation()}
                className="w-full max-w-[390px] max-h-[88dvh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            >
                {/* Header */}
                <div className="px-4 py-3 border-b border-slate-200/80 flex justify-between items-center gap-2 bg-slate-50 shrink-0">
                    <div className="min-w-0">
                        <h2 className="text-sm font-black text-slate-900 tracking-tight leading-none truncate">
                            {isKa ? 'ნერგების ' : 'Seedling '}
                            <span className="text-blue-600">{isKa ? 'გენერირება' : 'Rules'}</span>
                        </h2>
                        <p className="text-[11px] font-bold text-slate-500 mt-1 truncate">
                            {featureName} • {currentMaxPlants} {isKa ? 'ძირი' : 'plants'}
                            {lineLength ? ` (${lineLength.toFixed(1)}${isKa ? 'მ' : 'm'})` : ''}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 min-h-0 flex items-center justify-center hover:bg-slate-200/80 rounded-xl transition-colors cursor-pointer shrink-0"
                        title={isKa ? 'დახურვა' : 'Close'}
                    >
                        <XIcon className="h-4 w-4 text-slate-500" />
                    </button>
                </div>

                {/* Scrollable Body (No CSS zoom -> zero tablet keyboard/select freeze) */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
                    {/* Spacing Control — placed prominently at the top for quick tablet adjustment */}
                    <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200/80 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <label className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">
                                {isKa ? 'ნერგებს შორის მანძილი (მ)' : 'Plant Spacing (m)'}
                            </label>
                            <span className="text-[10px] font-mono font-bold text-blue-700 bg-white px-2 py-0.5 rounded-md border border-blue-200/70">
                                ≈ {currentMaxPlants} {isKa ? 'ძირი' : 'pts'}
                            </span>
                        </div>

                        <input
                            type="text"
                            inputMode="decimal"
                            className={`w-full px-3 py-2 min-h-0 bg-white border rounded-xl text-sm font-bold font-mono text-center outline-none focus:ring-2 ${
                                isSpacingTooSmall
                                    ? 'border-rose-400 text-rose-700 focus:ring-rose-200'
                                    : 'border-blue-200 text-blue-800 focus:ring-blue-200'
                            }`}
                            value={spacingInput}
                            onChange={e => handleSpacingChange(e.target.value)}
                            placeholder="0.5"
                        />

                        {/* Quick spacing presets for effortless tablet tapping */}
                        <div className="flex flex-wrap gap-1.5">
                            {[0.5, 0.8, 1.0, 1.5, 2.0, 3.0].map(preset => (
                                <button
                                    key={preset}
                                    type="button"
                                    onClick={() => handleSpacingChange(String(preset))}
                                    className={`flex-1 min-w-[44px] py-1 px-1.5 min-h-0 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                                        Math.abs(spacing - preset) < 0.001
                                            ? 'bg-blue-600 text-white border-blue-600'
                                            : 'bg-white text-slate-600 border-blue-200/80 hover:border-blue-400'
                                    }`}
                                >
                                    {preset}m
                                </button>
                            ))}
                        </div>

                        {isSpacingTooSmall && (
                            <p className="text-[10px] font-bold text-rose-600">
                                {isKa
                                    ? `მინიმალური დასაშვები მანძილია ${MIN_SAFE_SPACING_M} მ.`
                                    : `Minimum allowed spacing is ${MIN_SAFE_SPACING_M} m.`}
                            </p>
                        )}
                    </div>

                    {/* Replace vs Append mode when seedlings already exist on this row */}
                    {existingSeedlingCount > 0 && (
                        <div className="p-2.5 bg-amber-50/90 rounded-xl border border-amber-200 space-y-2">
                            <p className="text-[11px] font-bold text-amber-900">
                                {isKa
                                    ? `ამ ბაზოზე უკვე არის ${existingSeedlingCount} ნერგი:`
                                    : `This row already has ${existingSeedlingCount} seedlings:`}
                            </p>
                            <div className="grid grid-cols-2 gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setReplaceExisting(true)}
                                    className={`py-1.5 px-2 min-h-0 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                        replaceExisting
                                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                            : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/60'
                                    }`}
                                >
                                    {isKa ? 'ჩანაცვლება (რეკ.)' : 'Replace (Rec.)'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setReplaceExisting(false)}
                                    className={`py-1.5 px-2 min-h-0 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                        !replaceExisting
                                            ? 'bg-slate-800 text-white border-slate-800 shadow-xs'
                                            : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/60'
                                    }`}
                                >
                                    {isKa ? 'ზედ დამატება' : 'Append'}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Variety Rules */}
                    <div className="space-y-2.5">
                        {rules.map((rule, index) => {
                            const isAddingCustom = customVarietyRuleId === rule.id;
                            return (
                                <div key={rule.id} className="p-3 bg-slate-50/90 rounded-xl border border-slate-200/90 space-y-2.5">
                                    <div className="flex justify-between items-center">
                                        <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                                            {isKa ? `წესი #${index + 1}` : `Rule #${index + 1}`}
                                        </span>
                                        {rules.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => removeRule(rule.id)}
                                                className="p-1 min-h-0 text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                                                title={isKa ? 'წესის წაშლა' : 'Remove rule'}
                                            >
                                                <TrashIcon className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>

                                    <div className="space-y-2">
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                                {isKa ? 'ჯიში' : 'Variety'}
                                            </label>
                                            {isAddingCustom ? (
                                                <div className="flex gap-1.5">
                                                    <input
                                                        type="text"
                                                        autoFocus
                                                        value={customVarietyDraft}
                                                        onChange={e => setCustomVarietyDraft(e.target.value)}
                                                        onKeyDown={e => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                handleCommitCustomVariety(rule.id);
                                                            }
                                                        }}
                                                        placeholder={isKa ? 'ახალი ჯიშის სახელი...' : 'New variety name...'}
                                                        className="flex-1 min-w-0 px-2.5 py-2 min-h-0 bg-white border border-blue-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCommitCustomVariety(rule.id)}
                                                        className="px-3 py-1.5 min-h-0 bg-blue-600 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
                                                    >
                                                        {isKa ? 'შენახვა' : 'Save'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setCustomVarietyRuleId(null);
                                                            setCustomVarietyDraft('');
                                                        }}
                                                        className="px-2 py-1.5 min-h-0 bg-white border border-slate-200 text-slate-500 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                                                    >
                                                        ✕
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex gap-1.5">
                                                    <select
                                                        value={rule.variety}
                                                        onChange={e => updateRule(rule.id, 'variety', e.target.value)}
                                                        className="flex-1 min-w-0 px-2.5 py-2 min-h-0 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-200 cursor-pointer"
                                                    >
                                                        {uniqueVarieties.map(v => (
                                                            <option key={v} value={v}>
                                                                {v}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setCustomVarietyRuleId(rule.id);
                                                            setCustomVarietyDraft('');
                                                        }}
                                                        className="px-2.5 py-2 min-h-0 bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-600 rounded-xl border border-slate-200 transition-colors cursor-pointer shrink-0 flex items-center gap-1 text-[11px] font-bold"
                                                        title={isKa ? 'ახალი ჯიშის დამატება' : 'Add custom variety'}
                                                    >
                                                        <PlusIcon className="h-3.5 w-3.5" />
                                                        <span className="hidden sm:inline">{isKa ? 'ახალი' : 'New'}</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                                    {isKa ? 'დან #' : 'From #'}
                                                </label>
                                                <input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={1}
                                                    max={currentMaxPlants}
                                                    className="w-full px-2.5 py-1.5 min-h-0 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono text-center outline-none focus:ring-2 focus:ring-blue-200"
                                                    value={rule.from}
                                                    onChange={e => {
                                                        const val = e.target.value;
                                                        updateRule(rule.id, 'from', val === '' ? '' : parseInt(val, 10));
                                                    }}
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                                    {isKa ? 'მდე #' : 'To #'}
                                                </label>
                                                <input
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={1}
                                                    max={currentMaxPlants}
                                                    className="w-full px-2.5 py-1.5 min-h-0 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono text-center outline-none focus:ring-2 focus:ring-blue-200"
                                                    value={rule.to}
                                                    onChange={e => {
                                                        const val = e.target.value;
                                                        updateRule(rule.id, 'to', val === '' ? '' : parseInt(val, 10));
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        onClick={addRule}
                        className="w-full py-2 min-h-0 border border-dashed border-slate-300 rounded-xl text-slate-600 hover:border-blue-400 hover:text-blue-600 font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                        <PlusIcon className="h-3.5 w-3.5" />
                        <span>{isKa ? 'ჯიშის დიაპაზონის დამატება' : 'Add Variety Range'}</span>
                    </button>
                </div>

                {/* Footer */}
                <div className="px-4 py-3 border-t border-slate-200/80 bg-slate-50 grid grid-cols-3 gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="py-2.5 px-3 min-h-0 text-xs font-bold text-slate-600 hover:bg-slate-200/70 bg-white border border-slate-200 rounded-xl transition-all cursor-pointer whitespace-nowrap"
                    >
                        {isKa ? 'გაუქმება' : 'Cancel'}
                    </button>
                    <button
                        type="button"
                        disabled={isGenerating || isSpacingTooSmall}
                        onClick={handleSubmit}
                        className="col-span-2 py-2.5 px-3 min-h-0 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-sm transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                        <SparklesIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>
                            {isGenerating
                                ? (isKa ? 'მუშავდება...' : 'Generating...')
                                : existingSeedlingCount > 0 && replaceExisting
                                    ? (isKa ? 'განახლება / ჩანაცვლება' : 'Update & Replace Row')
                                    : (isKa ? 'რიგის შევსება' : 'Populate Row')}
                        </span>
                    </button>
                </div>
            </div>
        </div>
    );

    if (typeof document !== 'undefined') {
        return createPortal(modalNode, document.body);
    }
    return modalNode;
};

export default SeedlingGenerationModal;
