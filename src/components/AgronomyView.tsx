import React, { useState, useMemo, useEffect } from 'react';
import type { 
    User, NutritionPlan, PlanExecution, InventoryItem, 
    PlantationFeature, Employee, AreaPlantationFeature, 
    DashboardWidget, PlanExecutionElement, StockTransaction
} from '../types';
import { 
    PlusCircleIcon, BeakerIcon, PencilSquareIcon, 
    CalendarDaysIcon, ArrowUturnLeftIcon, 
    SparklesIcon, EyeIcon 
} from './Icons';
import { Stethoscope, ScanLine, QrCode, UserCheck, FlaskConical, List, PanelLeft, X } from 'lucide-react';
import { AiAnalysisSuite } from './AiAnalysisSuite';
import AgronomistConsultationManager from './Agronomy/AgronomistConsultationManager';
import NutritionPlanModal from './NutritionPlanModal';
import PlanExecutionModal from './PlanExecutionModal';
import ExecutionDetailModal from './Agronomy/ExecutionDetailModal';
import { useLanguage } from '../contexts/LanguageContext';
import StatCard from './Agronomy/StatCard';
import CalendarView from './Agronomy/CalendarView';
import ListView from './Agronomy/ListView';
import SystemFeedingTankMonitor from './Agronomy/SystemFeedingTankMonitor';
import { AgronomicClinicalLabModal } from '../new_engine/ui/AgronomicClinicalLabModal';
import QrScannerModal, { ScannerCategory, ParsedScanResult } from './QrScannerModal';
import MaterialQrGeneratorModal from './MaterialQrGeneratorModal';
import { parseUniversalScan } from '../utils/universalScannerParser';
import { getAgronomyInventoryItems, applyStockAdjustmentsImmutable, type StockAdjustmentDelta } from '../utils/inventoryFilters';
import { getAgronomyEligibleEmployees } from '../utils/employeeFilters';
import { toast } from 'sonner';
import AdaptiveOverflowBar from './common/AdaptiveOverflowBar';
import { isRootOrSystemAdmin } from '../utils/roleAccessPolicy';

interface AgronomyViewProps {
    currentUser: User | null;
    nutritionPlans: NutritionPlan[];
    onSetNutritionPlans: (plans: NutritionPlan[]) => void;
    planExecutions: PlanExecution[];
    onSetPlanExecutions: (executions: PlanExecution[]) => void;
    inventoryItems: InventoryItem[];
    plantationFeatures: PlantationFeature[];
    employees: Employee[];
    onAddToDashboard?: (widget: Omit<DashboardWidget, 'id' | 'order' | 'isVisible'>) => void;
    onDeletePlanExecution: (id: string) => void;
    onSetInventoryItems?: (items: InventoryItem[]) => void;
    onSetStockTransactions?: (txs: StockTransaction[]) => void;
    activeOrgId?: string;
    onAddTask?: (task: any) => void;
    initialTab?: 'tanks' | 'calendar' | 'list' | 'ai_diagnostics' | 'consultations';
    onUpdateUser?: (user: User) => void;
    forumPosts?: import('../types').ForumPost[];
    onUpdatePost?: (postId: string, updates: Partial<import('../types').ForumPost>) => void;
    onNavigateCommunicator?: () => void;
}

const AgronomyView: React.FC<AgronomyViewProps> = (props) => {
    const { 
        currentUser,
        nutritionPlans, onSetNutritionPlans, 
        planExecutions, onSetPlanExecutions, 
        inventoryItems, plantationFeatures, employees,
        onAddToDashboard,
        onDeletePlanExecution,
        onSetInventoryItems,
        onSetStockTransactions,
        activeOrgId,
        onAddTask,
        initialTab,
        onUpdateUser,
        forumPosts = [],
        onUpdatePost,
        onNavigateCommunicator
    } = props;
    const { t, language } = useLanguage();
    const isKa = language === 'ka';

    const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
    const [isExecModalOpen, setIsExecModalOpen] = useState(false);
    const [editingPlan, setEditingPlan] = useState<NutritionPlan | null>(null);
    const [editingExec, setEditingExec] = useState<PlanExecution | null>(null);

    // Detailed Log View Modal state
    const [selectedDetailExec, setSelectedDetailExec] = useState<PlanExecution | null>(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

    const [viewMode, setViewMode] = useState<'tanks' | 'calendar' | 'list' | 'ai_diagnostics' | 'consultations'>(initialTab || 'tanks');
    const [lastScheduleView, setLastScheduleView] = useState<'calendar' | 'list'>(initialTab === 'list' ? 'list' : 'calendar');
    const [aiInitialTool] = useState<'disease' | 'document' | 'agro_image' | 'history'>('disease');
    const [currentDate, setCurrentDate] = useState(new Date());
    const [isClinicalLabOpen, setIsClinicalLabOpen] = useState(false);
    const [isScanModalOpen, setIsScanModalOpen] = useState(false);
    const [isQrGenModalOpen, setIsQrGenModalOpen] = useState(false);
    const [scannerCategory, setScannerCategory] = useState<ScannerCategory>('supplies');
    const [scannerAction, setScannerAction] = useState<'charge' | 'add'>('charge');

    const agronomyMaterials = useMemo(
        () => getAgronomyInventoryItems(inventoryItems),
        [inventoryItems]
    );

    const agronomyEligibleEmployees = useMemo(
        () => getAgronomyEligibleEmployees(employees),
        [employees]
    );

    const recordAgroStockTransactions = (
        appliedChanges: ReturnType<typeof applyStockAdjustmentsImmutable>['appliedChanges'],
        reason: string,
        referenceId?: string
    ) => {
        if (!onSetStockTransactions || appliedChanges.length === 0) return;
        const orgId = activeOrgId || (currentUser as any)?.currentOrganizationId || (currentUser as any)?.organizationId || 'org-default';
        const now = new Date().toISOString();
        const actorName = currentUser?.name || currentUser?.firstName || currentUser?.email?.split('@')[0] || 'Agronomist';
        const txs: StockTransaction[] = appliedChanges.map((chg, idx) => ({
            id: `stx-agro-${Date.now()}-${idx}`,
            organizationId: orgId,
            itemId: chg.item.id,
            date: now,
            type: chg.delta < 0 ? 'DEDUCTION' : 'REFUND',
            quantity: Math.abs(chg.delta),
            sourceModule: 'AGRONOMY',
            referenceId,
            reason,
            chargedByUserId: currentUser?.id,
            chargedByUserName: actorName,
            unitPriceAtCharge: chg.item.unitCost || 0,
            totalCostCharged: Math.round(Math.abs(chg.delta) * (chg.item.unitCost || 0) * 100) / 100,
        }));
        onSetStockTransactions(txs);
    };

    const handleAgroScan = (rawCode: string, targetCategory?: ScannerCategory, parsed?: ParsedScanResult) => {
        const scanData = parsed || parseUniversalScan(rawCode, agronomyEligibleEmployees, agronomyMaterials, targetCategory || 'supplies', scannerAction);
        const isKa = t('language') === 'ka' || localStorage.getItem('agri-app-lang') === 'ka';

        // 1. Worker Identification
        if (scanData.detectedType === 'worker' || scanData.employee) {
            const emp = scanData.employee;
            toast.info(isKa ? `✓ აგრო-თანამშრომელი: ${emp?.name || rawCode}` : `✓ Agronomy Worker: ${emp?.name || rawCode}`);
            return;
        }

        // 2. Material / Chemical Scanned (strictly agro-inputs)
        const mat = scanData.material;
        const item = mat?.item || agronomyMaterials.find(i => 
            i.id === (mat?.materialId || rawCode) ||
            (i as any).sku === (mat?.sku || rawCode) ||
            i.name.toLowerCase() === (mat?.materialName || rawCode).toLowerCase()
        );

        const qty = mat?.quantity || 1;
        const action = mat?.action || scannerAction;
        const unit = mat?.unit || item?.unitOfMeasure || 'კგ';
        const name = mat?.materialName || item?.name || rawCode;

        if (action === 'add') {
            if (item && onSetInventoryItems) {
                const { updatedItems, changed, appliedChanges } = applyStockAdjustmentsImmutable(inventoryItems, [
                    { inventoryItemId: item.id, delta: qty }
                ]);
                if (changed) {
                    onSetInventoryItems(updatedItems);
                    recordAgroStockTransactions(appliedChanges, `QR Intake: ${name}`);
                }
                toast.success(isKa ? `✓ მიღებულია საწყობში: +${qty} ${unit} ${name}` : `✓ Ingested to stock: +${qty} ${unit} ${name}`);
            } else {
                toast.info(isKa ? `✓ სკანირებულია: ${name} (+${qty} ${unit})` : `✓ Scanned: ${name} (+${qty} ${unit})`);
            }
        } else {
            // Charge / Apply to treatment & record in Charged Execution List
            const execId = `exec-scan-${Date.now()}`;
            if (item && onSetInventoryItems) {
                const { updatedItems, changed, appliedChanges } = applyStockAdjustmentsImmutable(inventoryItems, [
                    { inventoryItemId: item.id, delta: -qty }
                ]);
                if (changed) {
                    onSetInventoryItems(updatedItems);
                    recordAgroStockTransactions(appliedChanges, `QR Treatment Charge: ${name}`, execId);
                }
            }

            const defaultSectorId = plantationFeatures.find(f => f.type === 'area' || f.type === 'sector')?.id || '';
            const newExecution: PlanExecution = {
                id: execId,
                planId: nutritionPlans[0]?.id || 'direct-charge',
                date: new Date().toISOString(),
                sectorIds: defaultSectorId ? [defaultSectorId] : [],
                actualWaterLiters: 0,
                actualElements: [{
                    inventoryItemId: item?.id || mat?.materialId || `item-${Date.now()}`,
                    newItemName: name,
                    quantity: qty,
                    actualQuantity: qty,
                    unit: unit,
                    stockDeduction: qty
                }],
                notes: isKa ? `ჩამოწერილია QR სკანერით: ${name} (${qty} ${unit})` : `Charged via QR scan: ${name} (${qty} ${unit})`
            };

            if (onSetPlanExecutions) {
                onSetPlanExecutions([newExecution, ...(planExecutions || [])]);
            }

            toast.success(
                isKa 
                    ? `✓ ${name} (-${qty} ${unit}) ჩამოიწერა და დაემატა ჩამოწერილების რეესტრში!` 
                    : `✓ Charged ${name} (-${qty} ${unit}) and added to charged history list!`
            );
        }
    };

    const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
    );

    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth < 1024) {
                setIsSidebarOpen(false);
            } else {
                setIsSidebarOpen(true);
            }
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    useEffect(() => {
        if (initialTab) {
            setViewMode(initialTab);
            if (initialTab === 'calendar' || initialTab === 'list') {
                setLastScheduleView(initialTab);
            }
        }
    }, [initialTab]);

    const closeSidebarOnCompact = () => {
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setIsSidebarOpen(false);
        }
    };

    const sectors = useMemo(() =>
        plantationFeatures.filter(f => f.type === 'area') as AreaPlantationFeature[],
    [plantationFeatures]);

    const handleSavePlan = (planData: NutritionPlan) => {
        if (editingPlan) {
            onSetNutritionPlans(nutritionPlans.map(p => p.id === planData.id ? planData : p));
        } else {
            onSetNutritionPlans([...nutritionPlans, { ...planData, id: `nutriplan-${Date.now()}` }]);
        }
        setIsPlanModalOpen(false);
        setEditingPlan(null);
    };

    const buildDiffAdjustments = (oldMats: PlanExecutionElement[] = [], newMats: PlanExecutionElement[] = []): StockAdjustmentDelta[] => {
        const deltas: StockAdjustmentDelta[] = [];
        // Re-add old materials
        oldMats.forEach(om => {
            const amount = Number(om.stockDeduction ?? om.actualQuantity ?? om.quantity ?? 0);
            if (amount > 0) {
                deltas.push({ inventoryItemId: om.inventoryItemId, itemName: om.newItemName, delta: amount });
            }
        });
        // Deduct new materials
        newMats.forEach(nm => {
            const amount = Number(nm.stockDeduction ?? nm.actualQuantity ?? nm.quantity ?? 0);
            if (amount > 0) {
                deltas.push({ inventoryItemId: nm.inventoryItemId, itemName: nm.newItemName, delta: -amount });
            }
        });
        return deltas;
    };

    const handleSaveExecution = (execData: PlanExecution) => {
        const isEditingExisting = !!(editingExec && editingExec.id);
        const finalExecId = isEditingExisting ? execData.id : `nutriexec-${Date.now()}`;
        const savedExec: PlanExecution = { ...execData, id: finalExecId };

        const deltas = isEditingExisting
            ? buildDiffAdjustments(editingExec?.isReverted ? [] : editingExec?.actualElements, execData.actualElements)
            : buildDiffAdjustments([], execData.actualElements);

        const { updatedItems, changed, appliedChanges } = applyStockAdjustmentsImmutable(inventoryItems || [], deltas);

        const newExecutions = isEditingExisting
            ? planExecutions.map(e => e.id === savedExec.id ? savedExec : e)
            : [...planExecutions, savedExec];
        
        onSetPlanExecutions(newExecutions);
        if (changed && onSetInventoryItems) {
            onSetInventoryItems(updatedItems);
            const planName = nutritionPlans.find(p => p.id === savedExec.planId)?.name || 'Agronomy Plan';
            recordAgroStockTransactions(appliedChanges, `Plan Execution: ${planName}`, finalExecId);
            toast.success(
                isKa
                    ? `კვების შესრულება შენახულია — საწყობიდან ჩამოიწერა ${appliedChanges.length} პოზიცია`
                    : `Feeding execution saved — ${appliedChanges.length} warehouse stock item(s) updated`
            );
        } else {
            toast.success(
                isKa ? 'კვების შესრულება შენახულია' : 'Feeding execution saved'
            );
        }

        setIsExecModalOpen(false);
        setEditingExec(null);
    };

    // Save edited execution from Detailed Log Modal with Audit Record
    const handleSaveExecutionWithAudit = (updatedExecution: PlanExecution, editReason?: string) => {
        const oldExec = planExecutions.find(e => e.id === updatedExecution.id);
        const deltas = oldExec
            ? buildDiffAdjustments(oldExec.isReverted ? [] : oldExec.actualElements, updatedExecution.actualElements)
            : [];

        const { updatedItems, changed, appliedChanges } = applyStockAdjustmentsImmutable(inventoryItems || [], deltas);

        const newExecutions = planExecutions.map(e => e.id === updatedExecution.id ? updatedExecution : e);
        onSetPlanExecutions(newExecutions);

        if (changed && onSetInventoryItems) {
            onSetInventoryItems(updatedItems);
            recordAgroStockTransactions(
                appliedChanges,
                `Execution Audit Edit${editReason ? `: ${editReason}` : ''}`,
                updatedExecution.id
            );
        }

        setSelectedDetailExec(updatedExecution);
    };

    // Restore Fully: Return fertilizers to warehouse stock and mark execution as reverted
    const handleRestoreExecution = (id: string) => {
        const exec = planExecutions.find(e => e.id === id);
        if (!exec || exec.isReverted) return;

        const deltas = buildDiffAdjustments(exec.actualElements, []);
        const { updatedItems, changed, appliedChanges } = applyStockAdjustmentsImmutable(inventoryItems || [], deltas);

        if (changed && onSetInventoryItems) {
            onSetInventoryItems(updatedItems);
            recordAgroStockTransactions(appliedChanges, 'Agronomy Execution Reverted / Restored', id);
        }

        const editorName = currentUser?.name || currentUser?.firstName || currentUser?.email?.split('@')[0] || 'Administrator';
        const updatedExecutions = planExecutions.map(e => e.id === id ? {
            ...e,
            isReverted: true,
            revertedAt: new Date().toISOString(),
            revertedBy: editorName
        } : e);

        onSetPlanExecutions(updatedExecutions);
    };

    const handleDeleteExecution = (id: string) => {
        if (onDeletePlanExecution) {
            const exec = planExecutions.find(e => e.id === id);
            if (exec && !exec.isReverted && onSetInventoryItems) {
                const deltas = buildDiffAdjustments(exec.actualElements, []);
                const { updatedItems, changed, appliedChanges } = applyStockAdjustmentsImmutable(inventoryItems || [], deltas);
                if (changed) {
                    onSetInventoryItems(updatedItems);
                    recordAgroStockTransactions(appliedChanges, 'Agronomy Execution Deleted / Stock Restored', id);
                }
            }
            onDeletePlanExecution(id);
        }
    };

    const isScheduleView = viewMode === 'calendar' || viewMode === 'list';

    return (
        <main className="flex-1 bg-slate-50 flex flex-col lg:flex-row overflow-hidden h-full relative">
            {/* Mobile/Tablet Backdrop when Sidebar Drawer is Open */}
            {isSidebarOpen && (
                <div
                    className="lg:hidden fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] z-[1003]"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Sidebar: Operational Quick Actions, Recipe Registry & Recent History */}
            {isSidebarOpen && (
                <aside className="fixed inset-y-0 left-0 lg:relative lg:inset-auto z-[1004] lg:z-[1001] w-[86vw] max-w-[320px] lg:w-[300px] xl:w-[330px] flex-shrink-0 border-r border-slate-200 overflow-hidden flex flex-col bg-white shadow-2xl lg:shadow-none">
                    <div className="p-5 border-b border-slate-200 bg-white flex-shrink-0">
                        <div className="flex items-start justify-between gap-2 mb-4">
                            <div className="min-w-0">
                                <h1 className="text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                    {isKa ? 'აგრონომია' : 'Agronomy'}
                                </h1>
                                <p className="text-xs font-medium text-slate-500 mt-0.5 truncate">
                                    {isKa ? 'კვებისა და მორწყვის რეესტრი' : 'Nutrition & treatment registry'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsSidebarOpen(false)}
                                className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                                aria-label="Close sidebar"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3 mb-4">
                            <StatCard 
                                title={isKa ? 'რეცეპტები' : 'Recipes'} 
                                value={nutritionPlans.length} 
                                color="text-indigo-600 tabular-nums" 
                                onAddToDashboard={onAddToDashboard ? () => onAddToDashboard({
                                    title: isKa ? 'აგრონომიის რეცეპტები' : 'Agronomy Recipes',
                                    type: 'custom_stat',
                                    content: { value: nutritionPlans.length, label: isKa ? 'რეცეპტი' : 'Recipes' }
                                }) : undefined}
                            />
                            <StatCard 
                                title={isKa ? 'ციკლები' : 'Cycles'} 
                                value={planExecutions.length} 
                                color="text-emerald-600 tabular-nums" 
                                onAddToDashboard={onAddToDashboard ? () => onAddToDashboard({
                                    title: isKa ? 'აგრონომიის ციკლები' : 'Agronomy Cycles',
                                    type: 'custom_stat',
                                    content: { value: planExecutions.length, label: isKa ? 'ციკლი' : 'Cycles' }
                                }) : undefined}
                            />
                        </div>

                        <div className="flex flex-col gap-2">
                            <button 
                                type="button"
                                onClick={() => { setEditingExec(null); setIsExecModalOpen(true); closeSidebarOnCompact(); }} 
                                disabled={currentUser?.isGuest}
                                className="w-full px-3.5 py-2.5 bg-slate-900 text-white rounded-xl font-bold text-xs shadow-sm hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                                title={currentUser?.isGuest ? (isKa ? 'საჭიროებს ვერიფიკაციას' : 'Verification required') : (isKa ? 'მორწყვის ან კვების ჩაწერა' : 'Log treatment execution')}
                            >
                                <PlusCircleIcon size={16} />
                                <span>{isKa ? 'მორწყვის ჩაწერა' : 'Log Treatment'}</span>
                            </button>
                            <button 
                                type="button"
                                onClick={() => { setEditingPlan(null); setIsPlanModalOpen(true); closeSidebarOnCompact(); }} 
                                disabled={currentUser?.isGuest}
                                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-xs hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                                title={currentUser?.isGuest ? (isKa ? 'საჭიროებს ვერიფიკაციას' : 'Verification required') : (isKa ? 'ახალი კვების რეცეპტი' : 'Create nutrition recipe')}
                            >
                                <BeakerIcon size={15} />
                                <span>{isKa ? 'ახალი რეცეპტი' : 'New Recipe'}</span>
                            </button>

                            <div className="grid grid-cols-2 gap-2 pt-0.5">
                                <button 
                                    type="button"
                                    onClick={() => {
                                        setScannerCategory('supplies');
                                        setScannerAction('charge');
                                        setIsScanModalOpen(true);
                                        closeSidebarOnCompact();
                                    }}
                                    className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                                    title={isKa ? 'აგრო-ინპუტების QR სკანირება' : 'Scan agro-input QR codes'}
                                >
                                    <ScanLine size={14} className="text-emerald-600 shrink-0" />
                                    <span>{isKa ? 'სკანერი' : 'Scanner'}</span>
                                </button>
                                <button 
                                    type="button"
                                    onClick={() => { setIsQrGenModalOpen(true); closeSidebarOnCompact(); }}
                                    className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 rounded-xl font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                                    title={isKa ? 'აგრო-ინპუტების QR ეტიკეტების შექმნა' : 'Generate QR labels for agro-inputs'}
                                >
                                    <QrCode size={14} className="text-indigo-600 shrink-0" />
                                    <span>{isKa ? 'QR ეტიკეტი' : 'QR Labels'}</span>
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="flex-grow overflow-y-auto p-5 space-y-6 no-scrollbar">
                        {/* Recipe Registry Section */}
                        <section>
                            <div className="flex items-center justify-between mb-3">
                                <h2 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                    {isKa ? 'რეცეპტები' : 'Recipes'}
                                </h2>
                                <span className="text-[11px] font-semibold text-slate-400 tabular-nums">{nutritionPlans.length}</span>
                            </div>
                            <div className="space-y-2">
                                {nutritionPlans.map(plan => (
                                    <div key={plan.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200/70 flex justify-between items-center group hover:border-indigo-200 hover:bg-white transition-all">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500 group-hover:text-indigo-600 transition-colors flex-shrink-0">
                                                <BeakerIcon size={16}/>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="font-bold text-slate-800 text-xs truncate">{plan.name}</p>
                                                <p className="text-[11px] text-slate-500 truncate tabular-nums">
                                                    {plan.elements.length} {isKa ? 'კომპონენტი' : 'components'}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => { setEditingPlan(plan); setIsPlanModalOpen(true); closeSidebarOnCompact(); }}
                                            className="p-1.5 bg-white border border-slate-200 text-slate-400 hover:text-indigo-600 rounded-lg transition-all opacity-100 lg:opacity-0 lg:group-hover:opacity-100 cursor-pointer shrink-0"
                                            title={isKa ? 'რედაქტირება' : 'Edit recipe'}
                                        >
                                            <PencilSquareIcon size={14} />
                                        </button>
                                    </div>
                                ))}
                                {nutritionPlans.length === 0 && (
                                    <p className="text-center text-xs text-slate-400 py-4 border border-dashed border-slate-200 rounded-xl">
                                        {isKa ? 'რეცეპტები ჯერ არ არის' : 'No recipes yet'}
                                    </p>
                                )}
                            </div>
                        </section>

                        {/* Recent History Section */}
                        <section>
                            <div className="flex justify-between items-center mb-3">
                                <h2 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                                    {isKa ? 'ბოლო ჩანაწერები' : 'Recent History'}
                                </h2>
                                <span className="text-[11px] text-slate-400 tabular-nums">{planExecutions.length}</span>
                            </div>
                            <div className="space-y-2">
                                {planExecutions.slice(0, 15).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(exec => {
                                    const plan = nutritionPlans.find(p => p.id === exec.planId);
                                    return (
                                        <div 
                                            key={exec.id} 
                                            onClick={() => { setSelectedDetailExec(exec); setIsDetailModalOpen(true); closeSidebarOnCompact(); }}
                                            className={`p-3 rounded-xl border flex justify-between items-center group cursor-pointer transition-all ${
                                                exec.isReverted
                                                    ? 'bg-amber-50/70 border-amber-200 opacity-80'
                                                    : 'bg-slate-50 border-slate-200/70 hover:bg-white hover:border-indigo-200'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                                                    exec.isReverted
                                                        ? 'bg-amber-100 text-amber-700 border border-amber-200'
                                                        : 'bg-white border border-slate-200 text-emerald-600'
                                                }`}>
                                                    <CalendarDaysIcon size={16}/>
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5">
                                                        <p className="font-bold text-slate-800 text-xs truncate">
                                                            {plan?.name || (isKa ? 'მორწყვა / კვება' : 'Treatment')}
                                                        </p>
                                                        {exec.cycleFeedingNumber && (
                                                            <span className="text-[10px] font-bold text-indigo-700 tabular-nums shrink-0">
                                                                #{exec.cycleFeedingNumber}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] text-slate-500 tabular-nums truncate">
                                                        {new Date(exec.date).toLocaleDateString()}
                                                        {exec.isReverted && (isKa ? ' · გაუქმებული' : ' · Reverted')}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-all shrink-0" onClick={e => e.stopPropagation()}>
                                                <button 
                                                    type="button"
                                                    onClick={() => { setSelectedDetailExec(exec); setIsDetailModalOpen(true); closeSidebarOnCompact(); }} 
                                                    className="p-1.5 bg-white border border-slate-200 text-slate-500 hover:text-indigo-600 rounded-lg cursor-pointer"
                                                    title={isKa ? 'დეტალების ნახვა' : 'View details'}
                                                >
                                                    <EyeIcon size={13} />
                                                </button>
                                                <button 
                                                    type="button"
                                                    onClick={() => handleDeleteExecution(exec.id)} 
                                                    className="p-1.5 bg-white border border-slate-200 text-rose-500 hover:text-rose-700 rounded-lg cursor-pointer"
                                                    title={isKa ? 'გაუქმება და წაშლა' : 'Revert & delete'}
                                                >
                                                    <ArrowUturnLeftIcon size={13} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                                {planExecutions.length === 0 && (
                                    <p className="text-center text-xs text-slate-400 py-4 border border-dashed border-slate-200 rounded-xl">
                                        {isKa ? 'ჩანაწერები ჯერ არ არის' : 'No treatments logged yet'}
                                    </p>
                                )}
                            </div>
                        </section>
                    </div>
                </aside>
            )}

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col overflow-hidden h-full min-w-0">
                {/* Clean Single-Row Navigation Header */}
                <div className="bg-white border-b border-slate-200 px-3 sm:px-6 py-3 flex-shrink-0">
                    <div className="max-w-6xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                                type="button"
                                onClick={() => setIsSidebarOpen(prev => !prev)}
                                className="lg:hidden px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                                title={isKa ? 'რეცეპტებისა და ისტორიის პანელი' : 'Toggle recipes & history'}
                            >
                                <PanelLeft size={15} />
                                <span className="hidden sm:inline">{isKa ? 'რეესტრი' : 'Registry'}</span>
                            </button>

                            <nav className="flex-1 min-w-0 max-w-full bg-slate-100 p-1 rounded-xl border border-slate-200/80">
                                <AdaptiveOverflowBar
                                    variant="segmented"
                                    gap={4}
                                    menuButtonTitle={isKa ? 'აგრონომიის სხვა განყოფილებები' : 'More agronomy sections'}
                                    items={[
                                        {
                                            id: 'tanks',
                                            label: isKa ? 'სისტემური კვება' : 'Feeding & Tanks',
                                            icon: <SparklesIcon size={14} className={viewMode === 'tanks' ? 'text-indigo-600' : 'text-slate-400'} />,
                                            active: viewMode === 'tanks',
                                            onClick: () => setViewMode('tanks')
                                        },
                                        {
                                            id: 'schedule',
                                            label: isKa ? 'ჟურნალი' : 'Schedule & Log',
                                            icon: <CalendarDaysIcon size={14} className={isScheduleView ? 'text-indigo-600' : 'text-slate-400'} />,
                                            active: isScheduleView,
                                            onClick: () => setViewMode(lastScheduleView)
                                        },
                                        {
                                            id: 'consultations',
                                            label: isKa ? 'კონსულტაციები' : 'Consultations',
                                            icon: <UserCheck size={14} className={viewMode === 'consultations' ? 'text-indigo-600' : 'text-slate-400'} />,
                                            active: viewMode === 'consultations',
                                            activeClassName: 'bg-white text-indigo-700 shadow-xs font-semibold',
                                            onClick: () => setViewMode('consultations')
                                        },
                                        {
                                            id: 'ai_diagnostics',
                                            label: isKa ? 'AI კლინიკა' : 'AI Clinic',
                                            icon: <Stethoscope size={14} className={viewMode === 'ai_diagnostics' ? 'text-white' : 'text-emerald-600'} />,
                                            active: viewMode === 'ai_diagnostics',
                                            activeClassName: 'bg-emerald-700 text-white shadow-xs font-semibold',
                                            inactiveClassName: 'text-emerald-800 hover:bg-emerald-50 font-semibold',
                                            onClick: () => setViewMode('ai_diagnostics')
                                        }
                                    ]}
                                />
                            </nav>
                        </div>

                        <button 
                            type="button"
                            onClick={() => setIsClinicalLabOpen(true)} 
                            className="px-3 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer bg-slate-900 hover:bg-slate-800 text-white whitespace-nowrap shrink-0"
                            title={isKa ? 'კლინიკური ლაბორატორია და Bt აუდიტი' : 'Clinical Lab & Bt Audit'}
                        >
                            <FlaskConical size={14} className="text-emerald-400" />
                            <span className="hidden sm:inline">{isKa ? 'Bt ლაბი' : 'Clinical Lab'}</span>
                        </button>
                    </div>
                </div>

                <div className="p-3 sm:p-6 flex-grow overflow-y-auto no-scrollbar">
                    <div className="max-w-6xl mx-auto space-y-5">
                        {/* Inline Calendar / List Switcher when viewing Schedule & Log */}
                        {isScheduleView && (
                            <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-2xl border border-slate-200/80">
                                <div>
                                    <h2 className="text-sm font-bold text-slate-900">
                                        {isKa ? 'მორწყვისა და კვების ჟურნალი' : 'Treatment Schedule & Execution Log'}
                                    </h2>
                                    <p className="text-xs text-slate-500">
                                        {isKa ? 'დაგეგმილი და შესრულებული აგრონომიული სამუშაოები' : 'Planned and completed agronomic applications'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                                    <button
                                        type="button"
                                        onClick={() => { setLastScheduleView('calendar'); setViewMode('calendar'); }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                                            viewMode === 'calendar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                                        }`}
                                    >
                                        <CalendarDaysIcon size={14} />
                                        <span>{isKa ? 'კალენდარი' : 'Calendar'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setLastScheduleView('list'); setViewMode('list'); }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                                            viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                                        }`}
                                    >
                                        <List size={14} />
                                        <span>{isKa ? 'სია' : 'List'}</span>
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="animate-fade-in">
                            {viewMode === 'tanks' ? (
                                <SystemFeedingTankMonitor
                                    currentUser={currentUser}
                                    nutritionPlans={nutritionPlans}
                                    planExecutions={planExecutions}
                                    onSetPlanExecutions={onSetPlanExecutions}
                                    inventoryItems={inventoryItems}
                                    onSetInventoryItems={onSetInventoryItems}
                                    onLogStockTransactions={recordAgroStockTransactions}
                                    sectors={sectors}
                                    employees={employees}
                                    onOpenExecutionDetail={(exec) => {
                                        setSelectedDetailExec(exec);
                                        setIsDetailModalOpen(true);
                                    }}
                                />
                            ) : viewMode === 'calendar' ? (
                                <div className="overflow-x-auto no-scrollbar -mx-3 sm:mx-0">
                                    <div className="min-w-[680px] px-3 sm:px-0">
                                        <CalendarView 
                                            currentDate={currentDate}
                                            setCurrentDate={setCurrentDate}
                                            planExecutions={planExecutions}
                                            nutritionPlans={nutritionPlans}
                                            onAddLog={(dateStr) => { setEditingExec({ date: dateStr } as any); setIsExecModalOpen(true); }}
                                            onEditExec={(exec) => { setEditingExec(exec); setIsExecModalOpen(true); }}
                                            onViewDetail={(exec) => { setSelectedDetailExec(exec); setIsDetailModalOpen(true); }}
                                            onDeleteExecution={handleDeleteExecution}
                                        />
                                    </div>
                                </div>
                            ) : viewMode === 'consultations' ? (
                                <AgronomistConsultationManager
                                    currentUser={currentUser}
                                    onUpdateUser={onUpdateUser}
                                    forumPosts={forumPosts}
                                    onUpdatePost={onUpdatePost}
                                    onNavigateCommunicator={onNavigateCommunicator}
                                />
                            ) : viewMode === 'ai_diagnostics' ? (
                                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden p-2 sm:p-5">
                                    <AiAnalysisSuite
                                        mode="full"
                                        initialTool={aiInitialTool}
                                        activeOrgId={activeOrgId || (currentUser as any)?.currentOrganizationId || (currentUser as any)?.organizationId || (plantationFeatures[0] as any)?.organizationId || null}
                                        currentUser={currentUser}
                                        onAddTask={onAddTask}
                                        onAddNutritionPlan={(plan) => {
                                            onSetNutritionPlans([plan, ...(nutritionPlans || [])]);
                                        }}
                                    />
                                </div>
                            ) : (
                                <ListView 
                                    planExecutions={planExecutions}
                                    nutritionPlans={nutritionPlans}
                                    employees={employees}
                                    onEditExec={(exec) => { setEditingExec(exec); setIsExecModalOpen(true); }}
                                    onViewDetail={(exec) => { setSelectedDetailExec(exec); setIsDetailModalOpen(true); }}
                                    onDeleteExecution={handleDeleteExecution}
                                />
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Recipe Registry Modal */}
            {isPlanModalOpen && (
                <NutritionPlanModal
                    isOpen={isPlanModalOpen}
                    onClose={() => setIsPlanModalOpen(false)}
                    onSave={handleSavePlan}
                    plan={editingPlan}
                    materials={agronomyMaterials}
                />
            )}

            {/* Standard Plan Execution Modal */}
            {isExecModalOpen && (
                <PlanExecutionModal
                    isOpen={isExecModalOpen}
                    onClose={() => setIsExecModalOpen(false)}
                    onSave={handleSaveExecution}
                    execution={editingExec}
                    plans={nutritionPlans}
                    sectors={sectors}
                    employees={agronomyEligibleEmployees}
                    inventoryItems={inventoryItems}
                />
            )}

            {/* Detailed Execution Log & Audit Trail Pop-up Modal */}
            {isDetailModalOpen && (
                <ExecutionDetailModal
                    isOpen={isDetailModalOpen}
                    onClose={() => {
                        setIsDetailModalOpen(false);
                        setSelectedDetailExec(null);
                    }}
                    execution={selectedDetailExec}
                    plans={nutritionPlans}
                    sectors={sectors}
                    employees={employees}
                    inventoryItems={inventoryItems}
                    currentUser={currentUser}
                    onSaveExecution={handleSaveExecutionWithAudit}
                    onRestoreExecution={handleRestoreExecution}
                    onDeleteExecution={handleDeleteExecution}
                />
            )}

            {/* Agronomic Clinical Lab & Historical Bt Audit Modal */}
            <AgronomicClinicalLabModal
                isOpen={isClinicalLabOpen}
                onClose={() => setIsClinicalLabOpen(false)}
                activeOrgId={(currentUser as any)?.currentOrganizationId || (currentUser as any)?.organizationId || (plantationFeatures[0] as any)?.organizationId || null}
                currentUser={currentUser}
                isSystemAdmin={isRootOrSystemAdmin(currentUser)}
                isKa={isKa}
            />
            
            {/* Agronomy Universal Scanner Modal */}
            {isScanModalOpen && (
                <QrScannerModal
                    isOpen={isScanModalOpen}
                    onClose={() => setIsScanModalOpen(false)}
                    onScan={handleAgroScan}
                    initialCategory={scannerCategory}
                    initialAction={scannerAction}
                    mockEmployees={agronomyEligibleEmployees}
                    inventoryItems={agronomyMaterials}
                    onOpenGenerator={() => setIsQrGenModalOpen(true)}
                    title="აგრონომიის QR / შტრიხკოდის სკანერი"
                    description="დაასკანერეთ სასუქების, პესტიციდების და აგრო-ინპუტების QR კოდები"
                />
            )}

            {/* Agro-Input QR Code Generator Modal (Strictly Agro-Inputs — never falls back to full warehouse) */}
            {isQrGenModalOpen && (
                <MaterialQrGeneratorModal
                    isOpen={isQrGenModalOpen}
                    onClose={() => setIsQrGenModalOpen(false)}
                    inventoryItems={agronomyMaterials}
                    defaultCategory="supplies"
                />
            )}
            
            <style>{`
                .no-scrollbar::-webkit-scrollbar { display: none; }
            `}</style>
        </main>
    );
};

export default AgronomyView;
