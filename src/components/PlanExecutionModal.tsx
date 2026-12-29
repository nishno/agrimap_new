import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type { PlanExecution, NutritionPlan, AreaPlantationFeature, Employee, PlanExecutionElement, InventoryItem } from '../types';
import { XCircleIcon, BeakerIcon, AlertTriangleIcon, ChartBarIcon } from './Icons';
import { getSphericalPolygonArea } from '../services/geospatialService';
import { useLanguage } from '../contexts/LanguageContext';
import { getAgronomyEligibleEmployees } from '../utils/employeeFilters';
import { getAgronomyInventoryItems, getConsumableInventoryItems, isAgronomyInputItem } from '../utils/inventoryFilters';
import { ScanLine, Plus, Trash2, Link2, AlertCircle } from 'lucide-react';
import QrScannerModal from './QrScannerModal';
import { parseUniversalScan } from '../utils/universalScannerParser';
import { findMatchingEmployee } from '../utils/employeeMatching';
import { toast } from 'sonner';

interface PlanExecutionModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (execution: PlanExecution) => void;
    execution: PlanExecution | null;
    plans: NutritionPlan[];
    sectors: AreaPlantationFeature[];
    employees: Employee[];
    inventoryItems: InventoryItem[];
}

const normalizeMaterialName = (val?: string | null): string =>
    String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');

const PlanExecutionModal: React.FC<PlanExecutionModalProps> = ({ isOpen, onClose, onSave, execution, plans, sectors, employees, inventoryItems }) => {
    const { formatCurrency, language } = useLanguage();
    const isKa = language === 'ka';

    const [isScannerOpen, setIsScannerOpen] = useState(false);

    // Calendar date clicks pass `{ date: dateStr }` without an `id` — only treat as editing when `execution.id` exists!
    const isEditingExisting = Boolean(execution && execution.id);

    const [formState, setFormState] = useState<Omit<PlanExecution, 'id'>>({
        planId: execution?.planId || '',
        date: execution?.date ? new Date(execution.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        sectorIds: execution?.sectorIds || [],
        executedByEmployeeId: execution?.executedByEmployeeId || undefined,
        actualElements: execution?.actualElements || [],
        actualWaterLiters: execution?.actualWaterLiters || 0,
        notes: execution?.notes || '',
    });

    // Prioritize agronomy inputs first, then include all other consumable warehouse supplies so feeding items are never lost
    const selectableStockItems = useMemo(() => {
        const consumables = getConsumableInventoryItems(inventoryItems);
        const agroFirst = consumables.filter(isAgronomyInputItem);
        const agroIds = new Set(agroFirst.map(i => i.id));
        const otherSupplies = consumables.filter(i => !agroIds.has(i.id));
        return [...agroFirst, ...otherSupplies];
    }, [inventoryItems]);

    const agronomyItems = useMemo(() => {
        const strict = getAgronomyInventoryItems(inventoryItems);
        return strict.length > 0 ? strict : selectableStockItems;
    }, [inventoryItems, selectableStockItems]);

    const eligibleEmployees = useMemo(() => getAgronomyEligibleEmployees(employees), [employees]);

    // Smart warehouse lookup: ID -> exact name -> partial normalized name match across all warehouse stock
    const findWarehouseMaterial = useCallback(
        (el: { inventoryItemId?: string; newItemName?: string }): InventoryItem | undefined => {
            if (!inventoryItems || inventoryItems.length === 0) return undefined;
            if (el.inventoryItemId) {
                const byId = inventoryItems.find(i => i.id === el.inventoryItemId);
                if (byId) return byId;
            }
            const targetName = normalizeMaterialName(el.newItemName);
            if (!targetName) return undefined;
            const exact = inventoryItems.find(i => normalizeMaterialName(i.name) === targetName);
            if (exact) return exact;
            return inventoryItems.find(i => {
                const candidate = normalizeMaterialName(i.name);
                return candidate && (candidate.includes(targetName) || targetName.includes(candidate));
            });
        },
        [inventoryItems]
    );

    // Sync initial form state whenever the modal opens with a different execution / calendar date
    useEffect(() => {
        if (!isOpen) return;
        const resolvedElements = (execution?.actualElements || []).map(el => {
            const matched = findWarehouseMaterial(el);
            return {
                ...el,
                inventoryItemId: matched?.id || el.inventoryItemId || '',
                newItemName: el.newItemName || matched?.name || '',
                actualQuantity: el.actualQuantity !== undefined ? el.actualQuantity : el.quantity,
            };
        });
        setFormState({
            planId: execution?.planId || '',
            date: execution?.date ? new Date(execution.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
            sectorIds: execution?.sectorIds || [],
            executedByEmployeeId: execution?.executedByEmployeeId || undefined,
            actualElements: resolvedElements,
            actualWaterLiters: execution?.actualWaterLiters || 0,
            notes: execution?.notes || '',
        });
    }, [isOpen, execution, findWarehouseMaterial]);

    const handleScanResult = (result: string, category?: any, parsedData?: any) => {
        const code = result.trim();
        if (!code) return;
        const parsed = parsedData || parseUniversalScan(code, eligibleEmployees, selectableStockItems, 'supplies', 'charge');
        setIsScannerOpen(false);

        // 1. Material detected
        if (parsed.detectedType === 'material' || parsed.material) {
            const mat = parsed.material?.item || selectableStockItems.find(i => 
                i.id === code || (i as any).sku === code || (i as any).barcode === code
            );
            if (mat) {
                const qty = parsed.material?.quantity || 1;
                const existingIdx = (formState.actualElements || []).findIndex(el => el.inventoryItemId === mat.id);
                if (existingIdx >= 0) {
                    const list = [...formState.actualElements];
                    const currentActual = list[existingIdx].actualQuantity !== undefined ? list[existingIdx].actualQuantity! : list[existingIdx].quantity;
                    list[existingIdx] = {
                        ...list[existingIdx],
                        actualQuantity: currentActual + qty
                    };
                    setFormState(prev => ({ ...prev, actualElements: list }));
                    toast.success(isKa ? `✓ დოზა გაიზარდა: +${qty} (${mat.name})` : `✓ Added dose: +${qty} (${mat.name})`);
                } else {
                    const defaultUnit = (mat.unitOfMeasure === 'L' || mat.unitOfMeasure === 'liter' || mat.unitOfMeasure === 'litre') ? 'L/ha' : 'kg/ha';
                    const newEl: PlanExecutionElement = {
                        inventoryItemId: mat.id,
                        newItemName: mat.name,
                        quantity: qty,
                        actualQuantity: qty,
                        unit: defaultUnit
                    };
                    setFormState(prev => ({ ...prev, actualElements: [...(prev.actualElements || []), newEl] }));
                    toast.success(isKa ? `✓ დაემატა აგრო-ინპუტი: ${mat.name}` : `✓ Added agro-input: ${mat.name}`);
                }
                return;
            }
        }

        // 2. Personnel / Agronomist detected
        if (parsed.detectedType === 'worker' || parsed.employee) {
            const emp = parsed.employee || findMatchingEmployee(eligibleEmployees, code);
            if (emp) {
                setFormState(prev => ({ ...prev, executedByEmployeeId: emp.id }));
                toast.success(isKa ? `✓ შემსრულებელი: ${emp.name}` : `✓ Agronomist: ${emp.name}`);
                return;
            }
        }

        toast.warning(isKa ? `კოდი ვერ მოიძებნა: ${code}` : `Unrecognized scan code: ${code}`);
    };

    // Populate prescribed materials & auto-link warehouse stock whenever a Recipe/Plan is selected
    useEffect(() => {
        if (!formState.planId) return;
        // Skip overwriting only when opening an existing saved execution with its original plan & already-recorded elements
        if (isEditingExisting && formState.planId === execution?.planId && (execution?.actualElements?.length || 0) > 0) {
            return;
        }
        const selectedPlan = plans.find(p => p.id === formState.planId);
        if (selectedPlan) {
            const mappedElements: PlanExecutionElement[] = (selectedPlan.elements || []).map(el => {
                const matched = findWarehouseMaterial(el);
                return {
                    ...el,
                    inventoryItemId: matched?.id || el.inventoryItemId || '',
                    newItemName: matched?.name || el.newItemName || '',
                    actualQuantity: el.quantity,
                    actualEC: selectedPlan.targetEC,
                    actualPH: selectedPlan.targetPH,
                };
            });
            setFormState(prev => ({
                ...prev,
                actualElements: mappedElements,
                actualWaterLiters: selectedPlan.targetWaterLiters || prev.actualWaterLiters || 0,
            }));
        }
    }, [formState.planId, isEditingExisting, execution, plans, findWarehouseMaterial]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.currentTarget;
        setFormState(prev => ({ ...prev, [name]: type === 'number' ? parseFloat(value) || 0 : value }));
    };
    
    const toggleSector = (id: string) => {
        setFormState(prev => {
            const current = prev.sectorIds || [];
            const newIds = current.includes(id) ? current.filter(s => s !== id) : [...current, id];
            return { ...prev, sectorIds: newIds };
        });
    };

    const handleElementChange = (index: number, field: keyof PlanExecutionElement, value: string | number | undefined) => {
        const newElements = [...formState.actualElements];
        (newElements[index] as any)[field] = value;
        setFormState(prev => ({ ...prev, actualElements: newElements }));
    };

    const handleLinkWarehouseItem = (index: number, itemId: string) => {
        const matched = inventoryItems.find(i => i.id === itemId);
        setFormState(prev => {
            const next = [...(prev.actualElements || [])];
            if (!next[index]) return prev;
            next[index] = {
                ...next[index],
                inventoryItemId: itemId,
                newItemName: matched ? matched.name : next[index].newItemName
            };
            return { ...prev, actualElements: next };
        });
    };

    const handleAddManualElement = () => {
        const firstStock = selectableStockItems[0];
        const defaultUnit = firstStock && (firstStock.unitOfMeasure === 'L' || firstStock.unitOfMeasure === 'liter' || firstStock.unitOfMeasure === 'litre') ? 'L/ha' : 'kg/ha';
        const newEl: PlanExecutionElement = {
            inventoryItemId: firstStock?.id || '',
            newItemName: firstStock?.name || '',
            quantity: 1,
            actualQuantity: 1,
            unit: defaultUnit
        };
        setFormState(prev => ({ ...prev, actualElements: [...(prev.actualElements || []), newEl] }));
    };

    const handleRemoveElement = (index: number) => {
        setFormState(prev => ({
            ...prev,
            actualElements: (prev.actualElements || []).filter((_, i) => i !== index)
        }));
    };

    const totalAreaHa = useMemo(() => {
        return formState.sectorIds.reduce((totalArea, sectorId) => {
            const sector = sectors.find(f => f.id === sectorId);
            if (sector && sector.geometry) {
                try {
                    return totalArea + (getSphericalPolygonArea(sector.geometry) / 10000);
                } catch (e) { return totalArea; }
            }
            return totalArea;
        }, 0);
    }, [formState.sectorIds, sectors]);

    const waterUsedTons = (formState.actualWaterLiters || 0) / 1000;

    const calculationData = useMemo(() => {
        return (formState.actualElements || []).map(el => {
            const material = findWarehouseMaterial(el);
            const rate = el.actualQuantity ?? el.quantity ?? 0;
            const unit = el.unit || 'kg/ha';
            
            let totalConsumption = 0; 
            let basis = '';

            if (unit.includes('/ha')) {
                totalConsumption = rate * totalAreaHa;
                basis = isKa ? `ფართობი (${totalAreaHa.toFixed(2)} ჰა)` : `Area (${totalAreaHa.toFixed(2)} ha)`;
            } else if (unit.includes('/1000L') || unit.includes('/ton')) {
                totalConsumption = rate * waterUsedTons;
                basis = isKa ? `წყალი (${waterUsedTons.toFixed(2)} ტონა)` : `Water (${waterUsedTons.toFixed(2)} tons)`;
            } else {
                totalConsumption = rate;
                basis = isKa ? 'ფიქსირებული ჯამი' : 'Fixed Total';
            }
            
            // Normalize Total to Standard Units (kg / L)
            let consumptionInBase = totalConsumption;
            const lowerUnit = unit.toLowerCase();
            if (lowerUnit.startsWith('g') || lowerUnit.startsWith('ml')) consumptionInBase /= 1000;
            else if (lowerUnit.startsWith('mg')) consumptionInBase /= 1000000;

            let stockDeduction = consumptionInBase;
            let stockUnit = material?.unitOfMeasure || (isKa ? 'ერთეული' : 'unit');
            let warning = null;

            const isContainer = (material?.packageContent && material.packageContent > 0) || ['bag', 'bags', 'box', 'boxes', 'sack', 'sacks', 'bottle', 'bottles', 'can', 'drum', 'drums', 'pallet', 'unit', 'pcs', 'pkg', 'pkgs', 'package', 'packages', 'ტომარა', 'ბოთლი', 'ყუთი', 'ცალი'].includes(stockUnit.toLowerCase());

            if (isContainer && material?.packageContent && material.packageContent > 0) {
                let contentSize = material.packageContent;
                const contentUnit = (material.packageContentUnit || 'kg').toLowerCase();
                if (contentUnit === 'g' || contentUnit === 'ml') contentSize /= 1000;
                else if (contentUnit === 'mg') contentSize /= 1000000;
                
                stockDeduction = consumptionInBase / contentSize;
            } else if (isContainer) {
                warning = isKa ? "შეფუთვის ზომა მითითებული არაა. ჩამოიწერება 1:1" : "Unit Size not set. Deducting 1:1";
                stockDeduction = totalConsumption; 
            } else {
                if (stockUnit.toLowerCase() === 'g' || stockUnit.toLowerCase() === 'ml') stockDeduction = consumptionInBase * 1000;
                else if (stockUnit.toLowerCase() === 'mg') stockDeduction = consumptionInBase * 1000000;
                else stockDeduction = consumptionInBase;
            }

            if (!material) {
                warning = isKa ? 'საწყობის მარაგთან არ არის მიბმული — აირჩიეთ საწყობის ნივთი მარცხნივ ჩამოწერისთვის' : 'Not linked to a Warehouse SKU — select a stock item on the left to deduct';
            }

            const currentStock = material?.currentStock || 0;
            const remainingStock = currentStock - stockDeduction;
            const isInsufficient = Boolean(material && remainingStock < 0);
            const estimatedCost = stockDeduction * (material?.unitCost || 0);

            return {
                materialId: material?.id || el.inventoryItemId || '',
                name: material?.name || el.newItemName || (isKa ? 'უცნობი მასალა' : 'Unknown'),
                isLinked: Boolean(material),
                stock: material ? `${material.currentStock.toFixed(2)} ${material.unitOfMeasure}` : (isKa ? 'არაა მიბმული' : 'Unlinked'),
                dose: `${rate} ${unit}`,
                basis,
                totalConsumptionDisplay: `${totalConsumption.toFixed(2)} ${unit.split('/')[0]}`,
                stockDeductionDisplay: `${stockDeduction.toFixed(2)} ${stockUnit}`,
                stockDeduction,
                remainingStockDisplay: material ? `${remainingStock.toFixed(2)} ${stockUnit}` : 'N/A',
                isInsufficient,
                warning,
                estimatedCost
            };
        });
    }, [formState.actualElements, findWarehouseMaterial, totalAreaHa, waterUsedTons, isKa]);

    const totalEstimatedCost = calculationData.reduce((sum, item) => sum + (item.estimatedCost || 0), 0);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const finalElements = formState.actualElements.map((el, i) => {
            const matched = findWarehouseMaterial(el);
            return {
                ...el,
                inventoryItemId: matched?.id || el.inventoryItemId || '',
                newItemName: matched?.name || el.newItemName || '',
                stockDeduction: calculationData[i]?.stockDeduction ?? el.actualQuantity ?? el.quantity ?? 0
            };
        });
        onSave({ id: isEditingExisting ? execution!.id : '', ...formState, actualElements: finalElements });
    };

    if (!isOpen) return null;
    
    return (
        <div className="fixed inset-0 bg-gray-100 z-[5000] flex flex-col overflow-hidden">
            <div className="bg-white border-b px-6 py-4 flex justify-between items-center shadow-sm flex-shrink-0">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-100 rounded-2xl text-emerald-700">
                        <BeakerIcon className="h-6 w-6" />
                    </div>
                    <div>
                        <h2 className="text-xl font-black text-slate-900 tracking-tight">
                            {isEditingExisting 
                                ? (isKa ? 'შესრულების ჟურნალის რედაქტირება' : 'Edit Execution Log') 
                                : (isKa ? 'გეგმის შესრულების აღრიცხვა' : 'Log Plan Execution')}
                        </h2>
                        <p className="text-xs text-slate-500 font-medium">
                            {isKa 
                                ? 'ფაქტობრივი გამოყენების აღრიცხვა და საწყობიდან ავტომატური ჩამოწერა' 
                                : 'Record actual usage for automated inventory deduction'}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => setIsScannerOpen(true)}
                        className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-white text-[#244130] border border-[#CFDCCB] hover:bg-[#163022] hover:text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-2xs transition-all cursor-pointer"
                        title={isKa ? "აგრო-ინპუტის QR / შტრიხკოდის სკანირება" : "Scan Agro-Input QR / Barcode"}
                    >
                        <ScanLine className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{isKa ? 'QR სკანერი' : 'Scan QR'}</span>
                    </button>
                    <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full text-slate-500 transition-colors cursor-pointer">
                        <XCircleIcon className="h-8 w-8 md:h-6 md:w-6" />
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto md:overflow-hidden flex flex-col md:flex-row min-h-0">
                <form id="execution-form" onSubmit={handleSubmit} className="flex-shrink-0 md:flex-1 md:overflow-y-auto p-6 md:p-8 space-y-8 bg-white md:mr-1 min-h-0">
                    <section>
                        <h3 className="text-sm font-black text-slate-900 mb-4 pb-2 border-b uppercase tracking-wider">
                            {isKa ? '1. კონფიგურაცია' : '1. Configuration'}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    {isKa ? 'აირჩიეთ რეცეპტი (დანიშნულება / გეგმა)' : 'Select Recipe (Plan)'} <span className="text-rose-500">*</span>
                                </label>
                                <select name="planId" value={formState.planId} onChange={handleChange} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer" required>
                                    <option value="">-- {isKa ? 'აირჩიეთ რეცეპტი' : 'Select Recipe'} --</option>
                                    {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    {isKa ? 'თარიღი' : 'Date'} <span className="text-rose-500">*</span>
                                </label>
                                <input name="date" type="date" value={formState.date} onChange={handleChange} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none" required />
                            </div>
                            <div className="md:col-span-2">
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    {isKa ? 'დამუშავებული სექტორები' : 'Sectors Applied'} <span className="text-rose-500">*</span>
                                </label>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 border border-slate-200 p-3 rounded-xl bg-slate-50 max-h-40 overflow-y-auto">
                                    {sectors.map(s => (
                                         <label key={s.id} className="flex items-center gap-2 cursor-pointer p-1.5 hover:bg-white rounded-lg border border-transparent hover:border-slate-200 transition-colors">
                                            <input 
                                                type="checkbox" 
                                                checked={formState.sectorIds.includes(s.id)} 
                                                onChange={() => toggleSector(s.id)} 
                                                className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                                            />
                                            <span className="text-xs font-bold text-slate-800">{s.name}</span>
                                        </label>
                                    ))}
                                </div>
                                <p className="text-xs text-indigo-600 mt-1.5 font-bold italic">
                                    {isKa ? `ჯამური ფართობი: ${totalAreaHa.toFixed(2)} ჰა` : `Total Calculated Area: ${totalAreaHa.toFixed(2)} ha`}
                                </p>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    {isKa ? 'გამოყენებული წყალი (ლიტრი)' : 'Total Water Used (Liters)'}
                                </label>
                                <div className="relative">
                                    <input name="actualWaterLiters" type="number" value={formState.actualWaterLiters} onChange={handleChange} className="w-full p-2.5 pl-4 pr-16 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none text-sm font-mono font-bold" />
                                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-bold">{isKa ? 'ლ' : 'Liters'}</span>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-2 border-b">
                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                                {isKa ? '2. დოზები და საწყობის მარაგები' : '2. Doses & Warehouse Supplies'}
                            </h3>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleAddManualElement}
                                    className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    <span>{isKa ? 'საწყობიდან დამატება' : 'Add from Stock'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsScannerOpen(true)}
                                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer whitespace-nowrap"
                                    title={isKa ? "აგრო-ინპუტის QR / შტრიხკოდის სკანირება" : "Scan Agro-Input QR / Barcode"}
                                >
                                    <ScanLine className="h-3.5 w-3.5 text-emerald-400" />
                                    <span>{isKa ? 'QR სკანირება' : 'Scan QR'}</span>
                                </button>
                            </div>
                        </div>
                        <div className="space-y-3">
                            {(formState.actualElements || []).map((el, index) => {
                                const material = findWarehouseMaterial(el);
                                return (
                                    <div key={index} className={`p-4 rounded-2xl border space-y-3 ${material ? 'bg-slate-50 border-slate-200' : 'bg-amber-50/50 border-amber-300'}`}>
                                        <div className="flex flex-col md:flex-row items-start md:items-center gap-3">
                                            <div className="flex-1 w-full min-w-0">
                                                <div className="flex items-center justify-between gap-2 mb-1">
                                                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                                                        {isKa ? 'სასუქი / საწყობის მარაგი' : 'Material / Warehouse SKU'}
                                                    </label>
                                                    <span className={`text-[10px] font-semibold flex items-center gap-1 ${material ? 'text-emerald-700' : 'text-amber-700'}`}>
                                                        {material ? <Link2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                                                        {material
                                                            ? (isKa ? `ნაშთი: ${material.currentStock} ${material.unitOfMeasure}` : `Stock: ${material.currentStock} ${material.unitOfMeasure}`)
                                                            : (isKa ? 'მიაბით საწყობის მარაგს' : 'Link to Warehouse SKU')}
                                                    </span>
                                                </div>
                                                <select
                                                    value={material?.id || el.inventoryItemId || ''}
                                                    onChange={e => handleLinkWarehouseItem(index, e.target.value)}
                                                    className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                                                >
                                                    <option value="">
                                                        {el.newItemName
                                                            ? `${el.newItemName} (${isKa ? 'აირჩიეთ საწყობიდან' : 'Link Warehouse Item'})`
                                                            : (isKa ? '-- აირჩიეთ საწყობის მარაგი --' : '-- Select Warehouse Stock --')}
                                                    </option>
                                                    {selectableStockItems.map(item => (
                                                        <option key={item.id} value={item.id}>
                                                            {item.name} · {item.currentStock} {item.unitOfMeasure} ({item.category})
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="w-full md:w-32">
                                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">{isKa ? 'ფაქტობრივი დოზა' : 'Actual Dose'}</label>
                                                <input type="number" step="0.01" value={el.actualQuantity ?? el.quantity ?? 0} onChange={e => handleElementChange(index, 'actualQuantity', parseFloat(e.currentTarget.value) || 0)} className="w-full p-2 border border-slate-300 rounded-xl font-black text-center text-xs bg-white focus:ring-2 focus:ring-emerald-500 tabular-nums" />
                                            </div>
                                            <div className="w-full md:w-36">
                                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">{isKa ? 'ერთეული / ბაზა' : 'Unit / Basis'}</label>
                                                <select
                                                    value={el.unit || 'kg/ha'}
                                                    onChange={e => handleElementChange(index, 'unit', e.target.value)}
                                                    className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-700 font-mono font-bold text-center cursor-pointer"
                                                >
                                                    <option value="kg/ha">kg/ha</option>
                                                    <option value="L/ha">L/ha</option>
                                                    <option value="g/ha">g/ha</option>
                                                    <option value="ml/ha">ml/ha</option>
                                                    <option value="kg/1000L">kg/1000L</option>
                                                    <option value="L/1000L">L/1000L</option>
                                                    <option value="g/1000L">g/1000L</option>
                                                    <option value="ml/1000L">ml/1000L</option>
                                                    <option value="kg">kg (Total)</option>
                                                    <option value="L">L (Total)</option>
                                                </select>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveElement(index)}
                                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer md:mt-5"
                                                title={isKa ? 'წაშლა' : 'Remove'}
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                            {(formState.actualElements || []).length === 0 && (
                                <div className="p-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-2">
                                    <p className="text-xs font-semibold text-slate-600">
                                        {formState.planId
                                            ? (isKa ? 'არჩეულ რეცეპტში მასალები არ არის დამატებული — დაამატეთ საწყობიდან ქვემოთ.' : 'Selected recipe has no ingredients yet — add supplies from Warehouse below.')
                                            : (isKa ? 'აირჩიეთ რეცეპტი ზემოთ, რათა დანიშნული კვების მარაგები ავტომატურად ჩაიტვირთოს საწყობიდან.' : 'Select a recipe above to automatically load prescribed supplies from Warehouse.')}
                                    </p>
                                </div>
                            )}
                        </div>
                    </section>

                    <section>
                        <h3 className="text-sm font-black text-slate-900 mb-4 pb-2 border-b uppercase tracking-wider">
                            {isKa ? '3. ოპერაციის დეტალები' : '3. Operation Details'}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    {isKa ? 'შემსრულებელი (აგრონომი / პერსონალი)' : 'Executed By'}
                                </label>
                                <select name="executedByEmployeeId" value={formState.executedByEmployeeId || ''} onChange={handleChange} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-xs text-slate-800 cursor-pointer">
                                    <option value="">{isKa ? 'აირჩიეთ პერსონალი' : 'Select Agronomist / Manager'}</option>
                                    {eligibleEmployees.map(e => (
                                        <option key={e.id} value={e.id}>
                                            {e.name} {e.role ? `(${e.role})` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    {isKa ? 'შენიშვნები' : 'Operational Notes'}
                                </label>
                                <textarea name="notes" value={formState.notes} onChange={handleChange} className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium" rows={2} placeholder={isKa ? "დაკვირვებები ან შენიშვნები..." : "Any deviations or observations..."}></textarea>
                            </div>
                        </div>
                    </section>
                </form>

                <div className="w-full md:w-[420px] bg-[#EEF3EA] text-[#163022] p-6 md:p-8 flex flex-col shadow-lg border-t md:border-t-0 md:border-l border-[#D8E3D4] flex-shrink-0 min-h-0">
                    <div className="flex items-center gap-2 mb-1">
                         <ChartBarIcon className="h-5 w-5 text-[#2D5A27]" />
                         <h3 className="text-lg font-black text-[#2D5A27]">{isKa ? 'ჩამოწერის წინასწარი გადახედვა' : 'Consumption Preview'}</h3>
                    </div>
                    <p className="text-xs text-[#5C7867] mb-6 font-medium">
                        {isKa ? 'საწყობის ცვლილება რეალურ დროში ფართობისა და დოზის მიხედვით.' : 'Real-time inventory deduction based on area and dosing.'}
                    </p>

                    <div className="space-y-4 md:flex-1 md:overflow-y-auto pr-2 md:custom-scrollbar mb-6 md:mb-0">
                        {calculationData.map((item, idx) => (
                            <div key={idx} className={`bg-white p-4 rounded-2xl border ${item.isInsufficient ? 'border-rose-400 bg-rose-50/60' : 'border-[#D8E3D4]'} shadow-2xs relative transition-all`}>
                                {item.isInsufficient && (
                                    <div className="absolute top-2 right-2 text-rose-700 text-[9px] font-black uppercase flex items-center gap-1 bg-rose-100 border border-rose-300 px-2 py-0.5 rounded-lg">
                                        <AlertTriangleIcon className="h-3 w-3" /> {isKa ? 'არასაკმარისი ნაშთი' : 'Insufficient Stock'}
                                    </div>
                                )}
                                <div className="flex justify-between items-start mb-2">
                                    <div className="flex-1 pr-16">
                                        <span className="font-black text-sm block truncate text-[#163022]">{item.name}</span>
                                        <span className="text-[10px] text-[#5C7867] uppercase font-bold">{isKa ? 'ნაშთი:' : 'Stock:'} {item.stock}</span>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4 text-xs mb-3 border-t border-[#EEF3EA] pt-2">
                                    <div>
                                        <div className="text-[#5C7867] text-[9px] uppercase font-black tracking-wider">{isKa ? 'საჭირო რაოდენობა' : 'Required'}</div>
                                        <div className="font-mono text-indigo-700 font-bold">{item.totalConsumptionDisplay}</div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-[#5C7867] text-[9px] uppercase font-black tracking-wider">{isKa ? 'ჩამოწერა' : 'Impact'}</div>
                                        <div className="font-mono text-emerald-700 font-bold">-{item.stockDeductionDisplay}</div>
                                    </div>
                                </div>
                                <div className="border-t border-[#EEF3EA] pt-2.5 flex justify-between items-center">
                                    <span className={`font-bold text-xs ${item.isInsufficient ? 'text-rose-600' : 'text-[#4F6A5B]'}`}>
                                        {isKa ? 'დარჩება:' : 'Remaining:'} {item.remainingStockDisplay}
                                    </span>
                                    <span className="text-amber-800 font-black text-sm">{formatCurrency(item.estimatedCost)}</span>
                                </div>
                                {item.warning && <p className="text-[10px] text-amber-700 mt-2 italic font-semibold">* {item.warning}</p>}
                            </div>
                        ))}
                        {calculationData.length === 0 && (
                            <div className="flex flex-col items-center justify-center h-40 text-[#5C7867] border-2 border-dashed border-[#CFDCCB] bg-white/60 rounded-2xl">
                                <BeakerIcon className="h-10 w-10 mb-2 opacity-40 text-[#2D5A27]" />
                                <p className="text-xs font-bold">{isKa ? 'აირჩიეთ რეცეპტი მონაცემების სანახავად' : 'Select a recipe to view impact'}</p>
                            </div>
                        )}
                    </div>

                    <div className="mt-6 pt-6 border-t border-[#D8E3D4] flex flex-col gap-4">
                        <div className="flex justify-between items-center text-lg font-black text-amber-900">
                            <span className="uppercase text-xs tracking-wider text-[#5C7867]">{isKa ? 'ჯამური ღირებულება' : 'TOTAL COST'}</span>
                            <span>{formatCurrency(totalEstimatedCost)}</span>
                        </div>
                        <div className="flex gap-3 mt-2">
                            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl border border-[#CFDCCB] bg-white text-[#244130] hover:bg-[#F0F5EE] transition-all font-bold text-xs uppercase tracking-wider cursor-pointer shadow-2xs">
                                {isKa ? 'გაუქმება' : 'Cancel'}
                            </button>
                            <button type="submit" form="execution-form" className="flex-[2] py-3 rounded-xl bg-white text-[#244130] border border-[#2D5A27] hover:bg-[#2D5A27] hover:text-white transition-all font-black shadow-2xs text-xs uppercase tracking-wider cursor-pointer">
                                {isKa ? 'შესრულების დადასტურება' : 'Confirm Log'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {isScannerOpen && (
                <QrScannerModal
                    isOpen={isScannerOpen}
                    onClose={() => setIsScannerOpen(false)}
                    onScan={handleScanResult}
                    mockEmployees={eligibleEmployees}
                    inventoryItems={agronomyItems}
                    initialCategory="supplies"
                    title={isKa ? "აგრო-ინპუტების სკანერი (სასუქები, პრეპარატები)" : "Agro-Input Scanner (Fertilizers, Chemicals)"}
                    description={isKa ? "დაასკანირეთ აგრო-ინპუტის შეფუთვის QR ან შტრიხკოდი" : "Scan agro-input container QR or barcode to log dosage"}
                />
            )}

            <style>{`
                .custom-scrollbar::-webkit-scrollbar { width: 4px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: #374151; border-radius: 10px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #4b5563; }
            `}</style>
        </div>
    );
};

export default PlanExecutionModal;
