import React, { useState, useEffect } from 'react';
import {
    InventoryItem,
    StockTransaction,
    NutritionPlan,
    PlanExecution,
    WorkAssignment,
    DailyLogEntry,
    HarvestEvent,
    Account,
    AiAnalysisReport,
    AiAnalysisScheduleConfig,
    AnalysisModuleScope,
    AnalysisTriggerMode,
    AnalysisIntervalCadence,
    PlantationFeature
} from '../types';
import {
    AlertTriangle,
    CalendarDays,
    Check,
    Clock,
    CloudRain,
    Coins,
    Leaf,
    Map as MapIcon,
    Package,
    RefreshCw,
    Scale,
    Search,
    ShoppingBag,
    Sparkles,
    Stethoscope,
    Tractor,
    Users,
    Wheat,
    Wrench,
    X
} from 'lucide-react';
import {
    getSavedAnalysisConfig,
    getShortestActiveCadenceDays,
    getStoredAnalysisReports,
    runMultiModuleAiAnalysis,
    saveAnalysisConfig
} from '../services/crossModuleAnalysisService';
import { useLanguage } from '../contexts/LanguageContext';
import { toast } from 'sonner';

export interface AiCrossModuleAnalysisModalProps {
    isOpen: boolean;
    onClose: () => void;
    variant?: 'modal' | 'inline';
    initialMode?: AnalysisTriggerMode;
    preselectedModule?: AnalysisModuleScope;
    inventoryItems: InventoryItem[];
    stockTransactions?: StockTransaction[];
    nutritionPlans: NutritionPlan[];
    planExecutions: PlanExecution[];
    workAssignments: WorkAssignment[];
    dailyLogs: DailyLogEntry[];
    harvestEvents?: HarvestEvent[];
    accounts?: Account[];
    plantationFeatures?: PlantationFeature[];
    config: AiAnalysisScheduleConfig;
    onUpdateConfig: (config: AiAnalysisScheduleConfig) => void;
    onAnalysisCompleted: (report: AiAnalysisReport) => void;
}

export const ALL_OPERATIONAL_MODULES: {
    id: AnalysisModuleScope;
    labelKa: string;
    labelEn: string;
    descKa: string;
    descEn: string;
    icon: React.ComponentType<{ className?: string }>;
    tint: string;
}[] = [
    {
        id: 'stock',
        labelKa: 'საწყობი & ავტო-ჩამოწერა',
        labelEn: 'Stock & Auto-Deductions',
        descKa: 'მარაგები, მინ. ზღვარი, ჩამოწერები',
        descEn: 'Balances, thresholds, burn rate',
        icon: Package,
        tint: 'text-amber-600 bg-amber-50 border-amber-200'
    },
    {
        id: 'agronomy',
        labelKa: 'აგრონომია & კვება',
        labelEn: 'Agronomy & Nutrition',
        descKa: 'კვების გეგმები, შეწამვლა, დოზები',
        descEn: 'Nutrition plans, sprays, dosages',
        icon: Leaf,
        tint: 'text-emerald-600 bg-emerald-50 border-emerald-200'
    },
    {
        id: 'tasks',
        labelKa: 'სამუშაოები & დავალებები',
        labelEn: 'Tasks & Field Operations',
        descKa: 'ვადები, ბრიგადები, შესრულება',
        descEn: 'Due dates, crews, completion',
        icon: Wrench,
        tint: 'text-sky-600 bg-sky-50 border-sky-200'
    },
    {
        id: 'harvest',
        labelKa: 'მოსავლის აღება (Harvest)',
        labelEn: 'Harvest Operations',
        descKa: 'კრეფის სესიები, პარტიები, მოსავლიანობა',
        descEn: 'Picking sessions, lots, yields',
        icon: Wheat,
        tint: 'text-lime-700 bg-lime-50 border-lime-200'
    },
    {
        id: 'weigh_station',
        labelKa: 'ამწონი სადგური & საცივრე',
        labelEn: 'Weigh Station & Cold Chain',
        descKa: 'სასწორი, ტარა, ცივი ჯაჭვი',
        descEn: 'Scales, tare, cold storage',
        icon: Scale,
        tint: 'text-teal-600 bg-teal-50 border-teal-200'
    },
    {
        id: 'plantation',
        labelKa: 'რუკის დამგეგმავი (Map Planner)',
        labelEn: 'Map Planner & Sectors',
        descKa: 'სექტორები, ბაზოები, ნერგები',
        descEn: 'Sectors, rows, seedlings',
        icon: MapIcon,
        tint: 'text-indigo-600 bg-indigo-50 border-indigo-200'
    },
    {
        id: 'accounting',
        labelKa: 'ფინანსები & OPEX ხარჯები',
        labelEn: 'Finance & OPEX',
        descKa: 'ანგარიშები, ხარჯები, შემოსავალი',
        descEn: 'Ledgers, cash flow, OPEX',
        icon: Coins,
        tint: 'text-emerald-700 bg-emerald-50 border-emerald-200'
    },
    {
        id: 'machinery',
        labelKa: 'ტექნიკა & საწვავის ფლოტი',
        labelEn: 'Machinery & Fuel Fleet',
        descKa: 'ტრაქტორები, საწვავი, სერვისი',
        descEn: 'Tractors, fuel burn, upkeep',
        icon: Tractor,
        tint: 'text-orange-600 bg-orange-50 border-orange-200'
    },
    {
        id: 'hr',
        labelKa: 'HR & თანამშრომლები',
        labelEn: 'HR & Workforce',
        descKa: 'დასწრება, ხელფასი, გამომუშავება',
        descEn: 'Attendance, payroll, output',
        icon: Users,
        tint: 'text-violet-600 bg-violet-50 border-violet-200'
    },
    {
        id: 'irrigation_weather',
        labelKa: 'სარწყავი & AI ამინდი',
        labelEn: 'Irrigation & Weather',
        descKa: 'წვეთოვანი ხაზები, ყინვა, ნალექი',
        descEn: 'Drip lines, frost & rain risk',
        icon: CloudRain,
        tint: 'text-cyan-600 bg-cyan-50 border-cyan-200'
    },
    {
        id: 'diagnostics',
        labelKa: 'დიაგნოსტიკა & ფენოლოგია',
        labelEn: 'Diagnostics & Phenology',
        descKa: 'დაავადებები, ლაბ-ანალიზი, ქსოვილი',
        descEn: 'Disease, lab reports, tissue AI',
        icon: Stethoscope,
        tint: 'text-rose-600 bg-rose-50 border-rose-200'
    },
    {
        id: 'marketplace',
        labelKa: 'მარკეტი & გაყიდვები',
        labelEn: 'Marketplace & Sales',
        descKa: 'შეთავაზებები, ფასები, ექსპორტი',
        descEn: 'Listings, pricing, trade',
        icon: ShoppingBag,
        tint: 'text-fuchsia-600 bg-fuchsia-50 border-fuchsia-200'
    }
];

const CADENCE_OPTIONS: { id: AnalysisIntervalCadence; shortKa: string; shortEn: string; fullKa: string; fullEn: string }[] = [
    { id: 'weekly', shortKa: 'კვირა', shortEn: 'Weekly', fullKa: 'ყოველ კვირას', fullEn: 'Weekly' },
    { id: 'monthly', shortKa: 'თვე', shortEn: 'Monthly', fullKa: 'ყოველ თვეს', fullEn: 'Monthly' },
    { id: 'annual', shortKa: 'წელი', shortEn: 'Annual', fullKa: 'წლიური', fullEn: 'Annual' }
];

export const AiCrossModuleAnalysisModal: React.FC<AiCrossModuleAnalysisModalProps> = ({
    isOpen,
    onClose,
    variant = 'modal',
    initialMode = 'scheduled',
    preselectedModule,
    inventoryItems,
    stockTransactions,
    nutritionPlans,
    planExecutions,
    workAssignments,
    dailyLogs,
    harvestEvents,
    accounts,
    plantationFeatures = [],
    config,
    onUpdateConfig,
    onAnalysisCompleted
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const isInline = variant === 'inline';

    const [activeTab, setActiveTab] = useState<AnalysisTriggerMode>(initialMode);
    const [selectedModules, setSelectedModules] = useState<AnalysisModuleScope[]>(
        preselectedModule
            ? [preselectedModule]
            : config.selectedModules?.length
                ? config.selectedModules
                : ['stock', 'agronomy', 'tasks', 'harvest', 'weigh_station', 'plantation', 'accounting']
    );
    const [cadence, setCadence] = useState<AnalysisIntervalCadence>(config.cadence || 'weekly');
    const [moduleCadences, setModuleCadences] = useState<Partial<Record<AnalysisModuleScope, AnalysisIntervalCadence>>>(
        () => config.moduleCadences || {}
    );
    const [startDate, setStartDate] = useState(
        config.dateRange?.startDate || new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().split('T')[0]
    );
    const [endDate, setEndDate] = useState(config.dateRange?.endDate || new Date().toISOString().split('T')[0]);
    const [targetFilter, setTargetFilter] = useState('');
    const [autoDisplay, setAutoDisplay] = useState(config.autoDisplayOnDashboard ?? true);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [currentReport, setCurrentReport] = useState<AiAnalysisReport | null>(() => {
        const stored = getStoredAnalysisReports();
        return stored.length > 0 ? stored[0] : null;
    });

    useEffect(() => {
        setCadence(config.cadence || 'weekly');
        if (config.selectedModules?.length) {
            setSelectedModules(config.selectedModules);
        }
        if (config.moduleCadences) {
            setModuleCadences(config.moduleCadences);
        }
        setAutoDisplay(config.autoDisplayOnDashboard ?? true);
    }, [config.cadence, config.autoDisplayOnDashboard, config.lastRunAt]);

    useEffect(() => {
        if (preselectedModule && !selectedModules.includes(preselectedModule)) {
            setSelectedModules((prev) => [...prev, preselectedModule]);
        }
    }, [preselectedModule]);

    if (!isOpen && !isInline) return null;

    const getEffectiveModuleCadence = (id: AnalysisModuleScope): AnalysisIntervalCadence =>
        moduleCadences[id] || cadence || 'weekly';

    const toggleModule = (id: AnalysisModuleScope) => {
        setSelectedModules((prev) =>
            prev.includes(id)
                ? prev.length > 1
                    ? prev.filter((m) => m !== id)
                    : prev
                : [...prev, id]
        );
    };

    const setSingleModuleCadence = (id: AnalysisModuleScope, nextCadence: AnalysisIntervalCadence) => {
        setModuleCadences((prev) => ({ ...prev, [id]: nextCadence }));
        if (!selectedModules.includes(id)) {
            setSelectedModules((prev) => [...prev, id]);
        }
    };

    const applyGlobalCadenceToAll = (nextCadence: AnalysisIntervalCadence) => {
        setCadence(nextCadence);
        const updatedMap: Partial<Record<AnalysisModuleScope, AnalysisIntervalCadence>> = {};
        selectedModules.forEach((m) => {
            updatedMap[m] = nextCadence;
        });
        setModuleCadences((prev) => ({ ...prev, ...updatedMap }));
    };

    const toggleSelectAllModules = () => {
        if (selectedModules.length === ALL_OPERATIONAL_MODULES.length) {
            setSelectedModules(['stock', 'agronomy', 'tasks', 'harvest', 'plantation']);
        } else {
            setSelectedModules(ALL_OPERATIONAL_MODULES.map((m) => m.id));
        }
    };

    const handleSaveSchedule = () => {
        const resolvedCadences: Partial<Record<AnalysisModuleScope, AnalysisIntervalCadence>> = {};
        selectedModules.forEach((m) => {
            resolvedCadences[m] = getEffectiveModuleCadence(m);
        });
        const draftConfig: AiAnalysisScheduleConfig = {
            ...config,
            isEnabled: true,
            cadence,
            selectedModules,
            moduleCadences: resolvedCadences,
            autoDisplayOnDashboard: autoDisplay,
            dateRange: { startDate, endDate },
        };
        const shortestDays = getShortestActiveCadenceDays(draftConfig);
        const updatedConfig: AiAnalysisScheduleConfig = {
            ...draftConfig,
            nextRunAt: new Date(Date.now() + 3600 * 1000 * 24 * shortestDays).toISOString()
        };
        onUpdateConfig(updatedConfig);
        saveAnalysisConfig(updatedConfig);
        toast.success(
            isKa
                ? `განრიგი შენახულია (${selectedModules.length} მოდული ინდივიდუალური პერიოდულობით)`
                : `Schedule saved (${selectedModules.length} modules with custom cadences)`
        );
    };

    const handleRunAnalysis = async (mode: AnalysisTriggerMode) => {
        setIsAnalyzing(true);
        try {
            const resolvedCadences: Partial<Record<AnalysisModuleScope, AnalysisIntervalCadence>> = {};
            selectedModules.forEach((m) => {
                resolvedCadences[m] = getEffectiveModuleCadence(m);
            });
            // Persist selected modules & cadences before running so Dashboard reflects the latest scope immediately
            const preRunConfig: AiAnalysisScheduleConfig = {
                ...config,
                cadence,
                selectedModules,
                moduleCadences: resolvedCadences,
                autoDisplayOnDashboard: autoDisplay,
                dateRange: { startDate, endDate },
            };
            saveAnalysisConfig(preRunConfig);

            const report = await runMultiModuleAiAnalysis({
                triggerMode: mode,
                cadence,
                moduleCadences: resolvedCadences,
                selectedModules,
                dateRange: mode === 'interval' ? { startDate, endDate } : undefined,
                targetFilter: mode === 'on_demand' ? targetFilter : undefined,
                inventoryItems,
                stockTransactions,
                nutritionPlans,
                planExecutions,
                workAssignments,
                dailyLogs,
                harvests: harvestEvents,
                accounts,
                plantationFeatures,
                language: isKa ? 'KA' : 'EN'
            });

            setCurrentReport(report);
            onUpdateConfig(getSavedAnalysisConfig());
            onAnalysisCompleted(report);
            toast.success(isKa ? 'ოპერაციული AI ანალიზი დასრულდა' : 'Operational AI Analysis Complete');
        } catch (error) {
            console.error('AI Analysis failed:', error);
            toast.error(isKa ? 'ანალიზის შესრულება ვერ მოხერხდა' : 'Failed to execute AI analysis');
        } finally {
            setIsAnalyzing(false);
        }
    };

    const cadenceCounts = selectedModules.reduce(
        (acc, m) => {
            const c = getEffectiveModuleCadence(m);
            if (c === 'weekly') acc.weekly += 1;
            else if (c === 'monthly') acc.monthly += 1;
            else acc.annual += 1;
            return acc;
        },
        { weekly: 0, monthly: 0, annual: 0 }
    );

    const content = (
        <div className={isInline ? 'space-y-5' : 'flex flex-col flex-1 min-h-0'}>
            {/* Header (Modal only; Inline uses the AI Hub's clean top bar) */}
            {!isInline && (
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-white shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                            <Sparkles className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                                {isKa ? 'AI ოპერაციული ანალიზატორი & ანომალიების ცენტრი' : 'AI Operational Analyzer & Anomaly Hub'}
                            </h2>
                            <p className="text-xs text-slate-500 truncate">
                                {isKa
                                    ? 'ყველა მოდულის ერთიანი აუდიტი და ინდივიდუალური პერიოდული განრიგი'
                                    : 'Unified multi-module audit with per-module scheduling'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
            )}

            {/* Mode Switcher */}
            <div className={isInline ? 'flex flex-wrap items-center justify-between gap-3' : 'px-6 pt-4 pb-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0'}>
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
                    {[
                        { id: 'scheduled' as const, icon: Clock, labelKa: '1. პერიოდული განრიგი', labelEn: '1. Scheduled Routine' },
                        { id: 'interval' as const, icon: CalendarDays, labelKa: '2. დროის ინტერვალი', labelEn: '2. Date Range' },
                        { id: 'on_demand' as const, icon: Search, labelKa: '3. ექსპრეს-დიაგნოსტიკა', labelEn: '3. Express Audit' }
                    ].map((tab) => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                    active
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <Icon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{isKa ? tab.labelKa : tab.labelEn}</span>
                            </button>
                        );
                    })}
                </div>

                <div className="text-xs text-slate-500 tabular-nums">
                    {isKa
                        ? `არჩეულია ${selectedModules.length}/${ALL_OPERATIONAL_MODULES.length} მოდული · კვირა: ${cadenceCounts.weekly} · თვე: ${cadenceCounts.monthly} · წელი: ${cadenceCounts.annual}`
                        : `${selectedModules.length}/${ALL_OPERATIONAL_MODULES.length} selected · W: ${cadenceCounts.weekly} · M: ${cadenceCounts.monthly} · Y: ${cadenceCounts.annual}`}
                </div>
            </div>

            {/* Main Scrollable Body */}
            <div className={isInline ? 'space-y-5' : 'p-6 space-y-5 overflow-y-auto flex-1 custom-scrollbar bg-slate-50/50'}>
                {/* Section 1: All 12 Modules + Per-Module Cadence Selector */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div>
                            <h3 className="text-sm font-bold text-slate-900">
                                {isKa ? 'ანალიზის მოდულების შერჩევა და ინდივიდუალური პერიოდულობა' : 'Select Modules & Individual Cadence'}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                {isKa
                                    ? 'მონიშნეთ სასურველი მოდულები და თითოეულს დამოუკიდებლად დაუყენეთ ყოველკვირეული, თვიური ან წლიური ანალიზი.'
                                    : 'Choose any modules to audit and configure Weekly, Monthly, or Annual cadence independently per module.'}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={toggleSelectAllModules}
                            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline cursor-pointer self-start sm:self-center whitespace-nowrap shrink-0"
                        >
                            {selectedModules.length === ALL_OPERATIONAL_MODULES.length
                                ? (isKa ? 'ძირითადის დატოვება' : 'Reset to Core')
                                : (isKa ? 'ყველას მონიშვნა (12)' : 'Select All (12)')}
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {ALL_OPERATIONAL_MODULES.map((mod) => {
                            const isSelected = selectedModules.includes(mod.id);
                            const Icon = mod.icon;
                            const modCadence = getEffectiveModuleCadence(mod.id);
                            return (
                                <div
                                    key={mod.id}
                                    className={`rounded-xl border p-3 transition-colors flex flex-col justify-between gap-2.5 ${
                                        isSelected
                                            ? 'bg-white border-emerald-500/70 ring-1 ring-emerald-500/15'
                                            : 'bg-slate-50/70 border-slate-200 opacity-75 hover:opacity-100'
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => toggleModule(mod.id)}
                                        className="flex items-start justify-between gap-2.5 text-left w-full cursor-pointer"
                                    >
                                        <div className="flex items-start gap-2.5 min-w-0">
                                            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${mod.tint}`}>
                                                <Icon className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-slate-900 leading-snug">
                                                    {isKa ? mod.labelKa : mod.labelEn}
                                                </p>
                                                <p className="text-[11px] text-slate-500 leading-snug mt-0.5 truncate">
                                                    {isKa ? mod.descKa : mod.descEn}
                                                </p>
                                            </div>
                                        </div>
                                        <span
                                            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 mt-0.5 ${
                                                isSelected
                                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                                    : 'bg-white border-slate-300 text-transparent'
                                            }`}
                                        >
                                            <Check className="w-3.5 h-3.5" />
                                        </span>
                                    </button>

                                    {/* Per-Module Cadence Pills (visible when selected in scheduled mode) */}
                                    {activeTab === 'scheduled' && isSelected && (
                                        <div className="flex items-center justify-between gap-1 pt-2 border-t border-slate-100">
                                            <span className="text-[11px] text-slate-400">
                                                {isKa ? 'სიხშირე:' : 'Cadence:'}
                                            </span>
                                            <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                                                {CADENCE_OPTIONS.map((opt) => (
                                                    <button
                                                        key={opt.id}
                                                        type="button"
                                                        onClick={() => setSingleModuleCadence(mod.id, opt.id)}
                                                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                                            modCadence === opt.id
                                                                ? 'bg-slate-900 text-white'
                                                                : 'text-slate-600 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        {isKa ? opt.shortKa : opt.shortEn}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Section 2: Mode-Specific Controls */}
                {activeTab === 'scheduled' && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    {isKa ? 'ავტომატური განრიგის საერთო პარამეტრები' : 'Global Schedule Defaults'}
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {isKa
                                        ? 'შეგიძლიათ ერთი დაჭერით მიანიჭოთ ერთი სიხშირე ყველას ან დატოვოთ მოდულების ინდივიდუალური განრიგი.'
                                        : 'Apply one cadence across all selected modules, or keep your individual per-module settings above.'}
                                </p>
                            </div>
                            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/80 shrink-0 self-start sm:self-center">
                                {CADENCE_OPTIONS.map((opt) => (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => applyGlobalCadenceToAll(opt.id)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                            cadence === opt.id
                                                ? 'bg-emerald-600 text-white'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {isKa ? opt.fullKa : opt.fullEn}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                            <label className="flex items-center gap-2.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={autoDisplay}
                                    onChange={(e) => setAutoDisplay(e.target.checked)}
                                    className="w-4 h-4 rounded text-emerald-600 border-slate-300 focus:ring-emerald-500 cursor-pointer"
                                />
                                <span className="text-xs font-medium text-slate-700">
                                    {isKa
                                        ? 'შედეგების ავტომატურად გამოტანა მთავარ მართვის პანელზე (Dashboard)'
                                        : 'Automatically display fresh anomaly alerts on Dashboard'}
                                </span>
                            </label>

                            <button
                                type="button"
                                onClick={handleSaveSchedule}
                                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                                {isKa ? 'განრიგის შენახვა' : 'Save Schedule'}
                            </button>
                        </div>
                    </div>
                )}

                {activeTab === 'interval' && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                        <h3 className="text-sm font-bold text-slate-900">
                            {isKa ? 'ზუსტი დროითი ინტერვალის შერჩევა' : 'Precision Date Range Audit'}
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">
                                    {isKa ? 'საწყისი თარიღი' : 'Start Date'}
                                </label>
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">
                                    {isKa ? 'საბოლოო თარიღი' : 'End Date'}
                                </label>
                                <input
                                    type="date"
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:bg-white focus:border-emerald-500 outline-none"
                                />
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'on_demand' && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
                        <h3 className="text-sm font-bold text-slate-900">
                            {isKa ? 'კონკრეტული პოზიციის ან ანომალიის ექსპრეს-ძიება' : 'Express Target Diagnostics'}
                        </h3>
                        <div className="relative">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={targetFilter}
                                onChange={(e) => setTargetFilter(e.target.value)}
                                placeholder={
                                    isKa
                                        ? 'მაგ: მონოკალიუმი (MKP), საწვავი, სექტორი 2, კრეფა...'
                                        : 'e.g. Monopotassium (MKP), fuel, Sector 2, harvest...'
                                }
                                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs font-medium text-slate-900 focus:bg-white focus:border-emerald-500 outline-none"
                            />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {(isKa
                                ? ['მონოკალიუმი (MKP)', 'დაბალი მარაგები', 'ვადაგადაცილებული დავალებები', 'კრეფის აწონვა', 'სექტორების სიმჭიდროვე']
                                : ['Monopotassium (MKP)', 'Low Stock Alerts', 'Overdue Tasks', 'Harvest Weighing', 'Sector Density']
                            ).map((quick) => (
                                <button
                                    key={quick}
                                    type="button"
                                    onClick={() => setTargetFilter(quick)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                                >
                                    {quick}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Primary Execute CTA */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={() => handleRunAnalysis(activeTab)}
                        disabled={isAnalyzing}
                        className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                        {isAnalyzing ? (
                            <>
                                <RefreshCw className="w-4 h-4 animate-spin" />
                                <span>{isKa ? 'მიმდინარეობს ანალიზი...' : 'Running Operational Audit...'}</span>
                            </>
                        ) : (
                            <>
                                <Sparkles className="w-4 h-4" />
                                <span>
                                    {activeTab === 'scheduled'
                                        ? (isKa ? 'ანალიზის გაშვება & განრიგის სინქრონიზაცია' : 'Run Audit & Sync Schedule')
                                        : activeTab === 'interval'
                                            ? (isKa ? `ინტერვალის ანალიზი (${startDate} – ${endDate})` : `Analyze (${startDate} – ${endDate})`)
                                            : (isKa ? 'ექსპრეს-დიაგნოსტიკის გაშვება' : 'Run Express Diagnostic')}
                                </span>
                            </>
                        )}
                    </button>
                </div>

                {/* Analysis Results Display */}
                {currentReport && (
                    <div className="space-y-4 pt-2 animate-fade-in">
                        <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                                    <Check className="w-4 h-4" />
                                    {isKa ? 'AI ოპერაციული დასკვნა' : 'Executive AI Audit Summary'}
                                </span>
                                <span className="text-xs text-slate-400 tabular-nums">
                                    {new Date(currentReport.createdAt).toLocaleTimeString()}
                                </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                                {currentReport.executiveSummary}
                            </p>
                        </div>

                        {currentReport.anomalies.length > 0 && (
                            <div className="space-y-2.5">
                                <h4 className="text-xs font-bold text-slate-700">
                                    {isKa
                                        ? `გამოვლენილი ანომალიები (${currentReport.anomalies.length})`
                                        : `Detected Anomalies (${currentReport.anomalies.length})`}
                                </h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {currentReport.anomalies.map((anomaly) => (
                                        <div
                                            key={anomaly.id}
                                            className="bg-white border border-slate-200 rounded-xl p-4 space-y-2"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                    <span>{anomaly.title}</span>
                                                </span>
                                                <span className="text-[11px] font-semibold text-rose-700 tabular-nums shrink-0">
                                                    {anomaly.variancePercentage > 0 ? `+${anomaly.variancePercentage}%` : `${anomaly.variancePercentage}%`}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-600 leading-relaxed">{anomaly.description}</p>
                                            <p className="text-xs font-medium text-emerald-800 bg-emerald-50/70 border border-emerald-200/70 p-2.5 rounded-lg">
                                                {anomaly.actionRecommendation}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {currentReport.moduleInsights.length > 0 && (
                            <div className="space-y-2.5">
                                <h4 className="text-xs font-bold text-slate-700">
                                    {isKa ? 'მოდულების შეჯამება' : 'Module Breakdown'}
                                </h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                    {currentReport.moduleInsights.map((ins) => (
                                        <div
                                            key={ins.module}
                                            className="bg-white border border-slate-200 rounded-xl p-4 space-y-2"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-bold text-slate-900 truncate">{ins.title}</span>
                                                <span className="text-[11px] font-medium text-slate-500 shrink-0">
                                                    {CADENCE_OPTIONS.find((c) => c.id === getEffectiveModuleCadence(ins.module))?.[isKa ? 'shortKa' : 'shortEn']}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-600 leading-relaxed">{ins.summary}</p>
                                            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 border-t border-slate-100 text-[11px] text-slate-500 tabular-nums">
                                                {ins.keyMetrics.map((km, idx) => (
                                                    <span key={idx}>
                                                        {km.label}: <strong className="text-slate-800">{km.value}</strong>
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {!isInline && (
                <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
                    <span>
                        {isKa
                            ? 'მარაგების, აგრონომიის, რუკისა და კრეფის სინქრონიზაცია აქტიურია'
                            : 'Cross-module synchronization active'}
                    </span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                        {isKa ? 'დახურვა' : 'Close'}
                    </button>
                </div>
            )}
        </div>
    );

    if (isInline) {
        return content;
    }

    return (
        <div className="fixed inset-0 z-[6000] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden relative">
                {content}
            </div>
        </div>
    );
};

export default AiCrossModuleAnalysisModal;
