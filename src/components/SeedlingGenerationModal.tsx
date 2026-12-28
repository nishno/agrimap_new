import React, { useState, useEffect } from 'react';
import { XIcon, PlusIcon, TrashIcon, SparklesIcon } from './Icons';
import { VarietyRule } from '../types';
import { toast } from 'sonner';
import { useLanguage } from '../contexts/LanguageContext';
import { LiveResizableFloatingPanel } from './common/LiveResizableFloatingPanel';

interface SeedlingGenerationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onGenerate: (rules: VarietyRule[], spacing: number) => void;
    cropVarieties: string[];
    maxPlants: number;
    lineLength?: number;
    featureName: string;
    defaultSpacing?: number;
    onAddCropVariety?: (variety: string) => void;
}

const SeedlingGenerationModal: React.FC<SeedlingGenerationModalProps> = ({ 
    isOpen, 
    onClose, 
    onGenerate, 
    cropVarieties, 
    maxPlants, 
    lineLength,
    featureName, 
    defaultSpacing, 
    onAddCropVariety 
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [rules, setRules] = useState<VarietyRule[]>([]);
    const [spacing, setSpacing] = useState<number>(0.5);
    const [spacingInput, setSpacingInput] = useState<string>('0.5');

    const currentMaxPlants = lineLength ? Math.max(1, Math.floor(lineLength / spacing)) : maxPlants;

    useEffect(() => {
        if (isOpen) {
            const initialSpacing = defaultSpacing || 0.5;
            setSpacing(initialSpacing);
            setSpacingInput(initialSpacing.toString());
            const initialMax = lineLength ? Math.max(1, Math.floor(lineLength / initialSpacing)) : maxPlants;
            setRules([{ id: '1', variety: cropVarieties[0] || (isKa ? 'სტანდარტული' : 'Default'), from: 1, to: initialMax }]);
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleSpacingChange = (valStr: string) => {
        setSpacingInput(valStr);
        const parsed = parseFloat(valStr);
        if (!isNaN(parsed) && parsed > 0.001) {
            setSpacing(parsed);
            const nextMax = lineLength ? Math.max(1, Math.floor(lineLength / parsed)) : maxPlants;
            setRules(prevRules => {
                if (prevRules.length === 0) return prevRules;
                let currentFrom = 1;
                const adjusted = [];
                for (let i = 0; i < prevRules.length; i++) {
                    const rule = prevRules[i];
                    if (currentFrom > nextMax) break;
                    const ruleLength = Math.max(1, rule.to - rule.from + 1);
                    let ruleTo = currentFrom + ruleLength - 1;
                    if (i === prevRules.length - 1 || ruleTo > nextMax) ruleTo = nextMax;
                    adjusted.push({ ...rule, from: currentFrom, to: ruleTo });
                    currentFrom = ruleTo + 1;
                }
                if (adjusted.length === 0) {
                    return [{ id: '1', variety: cropVarieties[0] || (isKa ? 'სტანდარტული' : 'Default'), from: 1, to: nextMax }];
                }
                adjusted[adjusted.length - 1].to = nextMax;
                return adjusted;
            });
        }
    };

    const addRule = () => {
        const lastRule = rules[rules.length - 1];
        setRules([...rules, { 
            id: Date.now().toString(), 
            variety: cropVarieties[0] || (isKa ? 'სტანდარტული' : 'Default'), 
            from: lastRule ? lastRule.to + 1 : 1, 
            to: currentMaxPlants 
        }]);
    };

    const removeRule = (id: string) => {
        if (rules.length > 1) setRules(rules.filter(r => r.id !== id));
    };

    const updateRule = (id: string, field: keyof VarietyRule, value: any) => {
        setRules(rules.map(r => r.id === id ? { ...r, [field]: value } : r));
    };

    const handleSubmit = () => {
        if (spacing <= 0) {
            toast.error(isKa ? "მანძილი უნდა აღემატებოდეს ნულს." : "Spacing must be greater than zero.");
            return;
        }
        const hasEmpty = rules.some(r => (r.from as any) === '' || (r.to as any) === '' || isNaN(r.from) || isNaN(r.to));
        if (hasEmpty) {
            toast.error(isKa ? "გთხოვთ შეავსოთ ყველა დიაპაზონი სწორი ციფრებით." : "Please fill in all variety ranges with valid numbers.");
            return;
        }
        onGenerate(rules, spacing);
    };

    return (
        <LiveResizableFloatingPanel
            storageKey="seedling_generation_panel"
            anchor="center-right"
            draggable={true}
            baseWidth={332}
            defaultWidthDesktop={330}
            defaultWidthTablet={280}
            defaultWidthMobile={250}
            defaultHeightDesktop={440}
            defaultHeightMobile={340}
            minWidth={220}
            maxWidth={460}
            minHeight={250}
            zIndexClass="z-[4000]"
            className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-[0_18px_42px_rgba(15,23,42,0.22)] border border-slate-200 animate-in fade-in zoom-in-95"
            header={
                <div className="px-3.5 py-2.5 border-b border-slate-200/80 flex justify-between items-center gap-2 bg-slate-50/90">
                    <div className="min-w-0">
                        <h2 className="text-sm font-black text-slate-900 tracking-tight leading-none truncate">
                            {isKa ? 'ნერგების ' : 'Seedling '}
                            <span className="text-blue-600">{isKa ? 'წესები' : 'Rules'}</span>
                        </h2>
                        <p className="text-[10px] font-bold text-slate-500 mt-1 truncate">
                            {featureName} • {currentMaxPlants} {isKa ? 'ძირი' : 'plants'}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 hover:bg-slate-200/80 rounded-xl transition-colors cursor-pointer shrink-0"
                        title={isKa ? 'დახურვა' : 'Close'}
                    >
                        <XIcon className="h-4 w-4 text-slate-500" />
                    </button>
                </div>
            }
            footer={
                <div className="px-3 py-2.5 border-t border-slate-200/80 bg-slate-50/80 grid grid-cols-3 gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="py-2 px-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-200/70 bg-white border border-slate-200 rounded-xl transition-all cursor-pointer whitespace-nowrap"
                    >
                        {isKa ? 'გაუქმება' : 'Cancel'}
                    </button>
                    <button
                        type="button"
                        onClick={handleSubmit}
                        className="col-span-2 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-[11px] shadow-sm transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                        <SparklesIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>{isKa ? 'რიგის შევსება' : 'Populate Row'}</span>
                    </button>
                </div>
            }
        >
            <div className="p-3.5 space-y-3">
                <div className="space-y-2.5">
                    {rules.map((rule, index) => (
                        <div key={rule.id} className="p-3 bg-slate-50/80 rounded-xl border border-slate-200/80 space-y-2.5">
                            <div className="flex justify-between items-center">
                                <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                                    {isKa ? `წესი #${index + 1}` : `Rule #${index + 1}`}
                                </span>
                                {rules.length > 1 && (
                                    <button
                                        type="button"
                                        onClick={() => removeRule(rule.id)}
                                        className="p-1 text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                                    >
                                        <TrashIcon className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>

                            <div className="space-y-2">
                                <div>
                                    <label className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                        {isKa ? 'ჯიში' : 'Variety'}
                                    </label>
                                    <div className="flex gap-1.5">
                                        <input
                                            list={`varieties-${rule.id}`}
                                            className="flex-1 min-w-0 px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
                                            value={rule.variety}
                                            onChange={e => updateRule(rule.id, 'variety', e.target.value)}
                                            placeholder={isKa ? "აირჩიეთ ჯიში" : "Type or select variety"}
                                        />
                                        <datalist id={`varieties-${rule.id}`}>
                                            {cropVarieties.map(v => <option key={v} value={v} />)}
                                        </datalist>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (rule.variety && onAddCropVariety && !cropVarieties.includes(rule.variety)) {
                                                    onAddCropVariety(rule.variety);
                                                    toast.success(isKa ? `დამატებულია ჯიში: ${rule.variety}` : `Added variety: ${rule.variety}`);
                                                }
                                            }}
                                            className="p-2 bg-white hover:bg-blue-50 text-slate-500 hover:text-blue-600 rounded-xl border border-slate-200 transition-colors cursor-pointer shrink-0"
                                            title={isKa ? "ჯიშის რეგისტრაცია" : "Register Variety"}
                                        >
                                            <PlusIcon className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                            {isKa ? 'დან #' : 'From #'}
                                        </label>
                                        <input
                                            type="number"
                                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono text-center outline-none focus:ring-2 focus:ring-blue-200"
                                            value={rule.from}
                                            onChange={e => {
                                                const val = e.target.value;
                                                updateRule(rule.id, 'from', val === '' ? '' : parseInt(val));
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                                            {isKa ? 'მდე #' : 'To #'}
                                        </label>
                                        <input
                                            type="number"
                                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono text-center outline-none focus:ring-2 focus:ring-blue-200"
                                            value={rule.to}
                                            onChange={e => {
                                                const val = e.target.value;
                                                updateRule(rule.id, 'to', val === '' ? '' : parseInt(val));
                                            }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200/70 space-y-1.5">
                    <label className="text-[9.5px] font-bold text-blue-700 uppercase tracking-wider block">
                        {isKa ? 'ნერგებს შორის მანძილი (მ)' : 'Plant Spacing (m)'}
                    </label>
                    <input
                        type="text"
                        inputMode="decimal"
                        className="w-full px-3 py-2 bg-white border border-blue-200 rounded-xl text-xs font-bold font-mono text-center outline-none focus:ring-2 focus:ring-blue-200 text-blue-700"
                        value={spacingInput}
                        onChange={e => handleSpacingChange(e.target.value)}
                        placeholder="0.5"
                    />
                </div>

                <button
                    type="button"
                    onClick={addRule}
                    className="w-full py-2.5 border border-dashed border-slate-300 rounded-xl text-slate-600 hover:border-blue-400 hover:text-blue-600 font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                    <PlusIcon className="h-3.5 w-3.5" />
                    <span>{isKa ? 'ჯიშის დიაპაზონის დამატება' : 'Add Variety Range'}</span>
                </button>
            </div>
        </LiveResizableFloatingPanel>
    );
};

export default SeedlingGenerationModal;
