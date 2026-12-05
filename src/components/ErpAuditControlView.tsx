import React, { useMemo, useState } from 'react';
import {
    BanknotesIcon,
    ArrowTrendingUpIcon,
    LeafIcon,
    UsersIcon,
    ChartBarIcon,
    ArchiveBoxIcon,
    TractorIcon,
    SparklesIcon,
    PlusIcon,
    TrashIcon,
    SearchIcon,
    BuildingStorefrontIcon
} from './Icons';
import { Download, Calendar, Layers, Briefcase, Beaker, ShoppingCart, Receipt, Wallet, Calculator, Filter } from 'lucide-react';
import { toast } from 'sonner';
import type {
    Account,
    Crop,
    DailyLogEntry,
    Employee,
    HarvestEntry,
    HarvestEvent,
    HarvestedProduce,
    InventoryItem,
    InventoryTransaction,
    Machinery,
    NutritionPlan,
    PlanExecution,
    PurchaseOrder,
    StockTransaction,
    Transaction,
    WorkAssignment
} from '../types';
import { useLanguage } from '../contexts/LanguageContext';

export type ErpPeriodMode = 'season' | 'month' | 'week' | 'day' | 'custom';
export type ErpSubSection = 'overview' | 'harvest' | 'modules' | 'payroll' | 'indirect';

export interface ErpAuditControlViewProps {
    activeOrgId: string | null;
    inventoryItems: InventoryItem[];
    harvestEvents: HarvestEvent[];
    harvestEntries: HarvestEntry[];
    harvestedProduce: HarvestedProduce[];
    workAssignments: WorkAssignment[];
    dailyLogs: DailyLogEntry[];
    nutritionPlans: NutritionPlan[];
    planExecutions: PlanExecution[];
    purchaseOrders: PurchaseOrder[];
    stockTransactions: StockTransaction[];
    inventoryTransactions: InventoryTransaction[];
    accounts: Account[];
    transactions: Transaction[];
    onSetTransactions: (txns: Transaction[]) => void;
    employees: Employee[];
    machinery: Machinery[];
    crops: Crop[];
    vaultItems?: InventoryItem[];
    onOpenSettlement?: (harvestEventId: string) => void;
}

const INDIRECT_CATEGORIES = [
    { key: 'Electricity & Utilities', en: 'Electricity & Utilities', ka: 'ელექტროენერგია და კომუნალურები' },
    { key: 'Fuel & Transport', en: 'Fuel & Logistics', ka: 'საწვავი და ტრანსპორტირება' },
    { key: 'Rent & Land Lease', en: 'Rent & Land Lease', ka: 'მიწის / ობიექტის იჯარა' },
    { key: 'Cold Storage', en: 'Cold Storage & Cooling', ka: 'სამაცივრე შენახვა' },
    { key: 'Taxes & Insurance', en: 'Taxes & Insurance', ka: 'გადასახადები და დაზღვევა' },
    { key: 'Bank Fees & Interest', en: 'Bank Fees & Loan Interest', ka: 'საბანკო საკომისიო და პროცენტი' },
    { key: 'Maintenance & Repairs', en: 'Equipment Maintenance & Repairs', ka: 'ტექნიკის რემონტი და სერვისი' },
    { key: 'Admin & Security', en: 'Admin, Office & Security', ka: 'ადმინისტრაცია და დაცვა' },
    { key: 'Other Indirect', en: 'Other Indirect Overhead', ka: 'სხვა არაპირდაპირი ხარჯი' },
];

const toSafeText = (val: unknown, fallback = ''): string => {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
    if (typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        if (typeof obj.toDate === 'function') {
            try {
                const dt = (obj.toDate as () => Date)();
                if (dt instanceof Date && !Number.isNaN(dt.getTime())) return dt.toISOString();
            } catch { /* ignore */ }
        }
        if (typeof obj.seconds === 'number') {
            const dt = new Date(obj.seconds * 1000);
            if (!Number.isNaN(dt.getTime())) return dt.toISOString();
        }
        const candidate =
            obj.name ?? obj.workName ?? obj.title ?? obj.label ?? obj.description ?? obj.taskType ?? obj.category ?? obj.id;
        if (typeof candidate === 'string' && candidate.trim()) return candidate;
        if (typeof candidate === 'number') return String(candidate);
        return fallback;
    }
    return fallback;
};

const parseSafeDate = (raw?: unknown): Date | null => {
    if (!raw) return null;
    if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
    if (typeof raw === 'object') {
        const obj = raw as Record<string, unknown>;
        if (typeof obj.toDate === 'function') {
            try {
                const dt = (obj.toDate as () => Date)();
                return dt instanceof Date && !Number.isNaN(dt.getTime()) ? dt : null;
            } catch {
                return null;
            }
        }
        if (typeof obj.seconds === 'number') {
            const dt = new Date(obj.seconds * 1000);
            return Number.isNaN(dt.getTime()) ? null : dt;
        }
        return null;
    }
    const d = new Date(String(raw));
    return Number.isNaN(d.getTime()) ? null : d;
};

const toSafeDateString = (raw?: unknown): string => {
    const d = parseSafeDate(raw);
    if (d) return d.toISOString();
    return typeof raw === 'string' ? raw : '';
};

const toYmd = (d: Date): string => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
};

const getIsoWeekKey = (d: Date): string => {
    const copy = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = copy.getUTCDay() || 7;
    copy.setUTCDate(copy.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((copy.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return `${copy.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
};

const getWeekRangeFromKey = (weekKey: string): { start: Date; end: Date } | null => {
    const match = weekKey.match(/^(\d{4})-W(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const week = Number(match[2]);
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const dayOfWeek = jan4.getUTCDay() || 7;
    const week1Monday = new Date(jan4);
    week1Monday.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1);
    const start = new Date(week1Monday);
    start.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    end.setUTCHours(23, 59, 59, 999);
    return { start, end };
};

const isIndirectExpenseTx = (tx: Transaction): boolean => {
    const cat = String(tx.category || '').toLowerCase();
    return (
        cat.startsWith('indirect') ||
        cat.includes('არაპირდაპირი') ||
        cat.includes('overhead') ||
        cat.includes('utilities') ||
        cat.includes('rent') ||
        cat.includes('insurance') ||
        cat.includes('cold storage')
    );
};

const isPayrollTx = (tx: Transaction): boolean => {
    if (tx.employeeId) return true;
    const cat = String(tx.category || '').toLowerCase();
    const desc = String(tx.description || '').toLowerCase();
    return (
        cat.includes('payroll') ||
        cat.includes('salary') ||
        cat.includes('wage') ||
        cat.includes('ხელფას') ||
        desc.includes('salary') ||
        desc.includes('payroll') ||
        desc.includes('ხელფას')
    );
};

const isPurchaseTx = (tx: Transaction): boolean => {
    if (tx.relatedPurchaseId) return true;
    const cat = String(tx.category || '').toLowerCase();
    return cat.includes('purchase') || cat.includes('procurement') || cat.includes('შესყიდვ');
};

const isAgronomyTx = (tx: Transaction): boolean => {
    const cat = String(tx.category || '').toLowerCase();
    return (
        cat.includes('agronom') ||
        cat.includes('fertiliz') ||
        cat.includes('pesticid') ||
        cat.includes('treatment') ||
        cat.includes('აგრონომ') ||
        cat.includes('სასუქ') ||
        cat.includes('წამლობ')
    );
};

const isFieldWorkTx = (tx: Transaction): boolean => {
    const cat = String(tx.category || '').toLowerCase();
    return cat.includes('field') || cat.includes('task') || cat.includes('საველე') || cat.includes('სამუშაო');
};

const isHarvestSaleRevenueTx = (tx: Transaction): boolean => {
    if (tx.transactionType !== 'Incoming Payment') return false;
    const cat = String(tx.category || '').toLowerCase();
    const desc = String(tx.description || '').toLowerCase();
    return (
        cat.includes('harvest') ||
        cat.includes('sale') ||
        cat.includes('revenue') ||
        cat.includes('produce') ||
        cat.includes('მოსავ') ||
        cat.includes('გაყიდვ') ||
        desc.includes('harvest') ||
        desc.includes('blueberry') ||
        desc.includes('მოცვ')
    );
};

export const ErpAuditControlView: React.FC<ErpAuditControlViewProps> = ({
    activeOrgId,
    inventoryItems,
    harvestEvents,
    harvestEntries,
    harvestedProduce,
    workAssignments,
    dailyLogs,
    nutritionPlans,
    planExecutions,
    purchaseOrders,
    stockTransactions,
    accounts,
    transactions,
    onSetTransactions,
    employees,
    machinery,
    crops,
    vaultItems = [],
    onOpenSettlement,
}) => {
    const { language, formatCurrency } = useLanguage();
    const isKa = language === 'ka';

    const now = useMemo(() => new Date(), []);
    const [periodMode, setPeriodMode] = useState<ErpPeriodMode>('season');
    const [selectedYear, setSelectedYear] = useState<string>('ALL');
    const [selectedMonth, setSelectedMonth] = useState<string>(() => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    const [selectedWeek, setSelectedWeek] = useState<string>(() => getIsoWeekKey(now));
    const [selectedDay, setSelectedDay] = useState<string>(() => toYmd(now));
    const [customStart, setCustomStart] = useState<string>(() => `${now.getFullYear()}-01-01`);
    const [customEnd, setCustomEnd] = useState<string>(() => toYmd(now));
    const [selectedCropFilter, setSelectedCropFilter] = useState<string>('ALL');
    const [subSection, setSubSection] = useState<ErpSubSection>('overview');
    const [moduleDrilldown, setModuleDrilldown] = useState<'field' | 'agronomy' | 'purchases'>('field');
    const [payrollSearch, setPayrollSearch] = useState('');
    const [showAddIndirectForm, setShowAddIndirectForm] = useState(false);

    // Indirect expense creation form
    const [indirectTitle, setIndirectTitle] = useState('');
    const [indirectCategory, setIndirectCategory] = useState(INDIRECT_CATEGORIES[0].key);
    const [indirectAmount, setIndirectAmount] = useState('');
    const [indirectDate, setIndirectDate] = useState(() => toYmd(new Date()));
    const [indirectFrequency, setIndirectFrequency] = useState<'one_time' | 'monthly' | 'seasonal'>('monthly');
    const [indirectNotes, setIndirectNotes] = useState('');

    // Available years from all datasets
    const availableYears = useMemo(() => {
        const years = new Set<string>([String(now.getFullYear())]);
        const collect = (raw?: string) => {
            const d = parseSafeDate(raw);
            if (d) years.add(String(d.getFullYear()));
        };
        harvestEvents.forEach(e => collect(e.actualStartDate || e.plannedStartDate));
        workAssignments.forEach(w => collect(w.date));
        planExecutions.forEach(p => collect(p.date));
        purchaseOrders.forEach(p => collect(p.date));
        transactions.forEach(t => collect(t.date));
        dailyLogs.forEach(l => collect(l.date));
        return Array.from(years).sort((a, b) => Number(b) - Number(a));
    }, [harvestEvents, workAssignments, planExecutions, purchaseOrders, transactions, dailyLogs, now]);

    // Available crops/varieties for unit cost filtering (e.g., Blueberry / მოცვი)
    const availableCrops = useMemo(() => {
        const set = new Set<string>();
        const addVal = (raw: unknown) => {
            const txt = toSafeText(raw).trim();
            if (txt) set.add(txt);
        };
        crops.forEach(c => addVal(c?.name));
        harvestedProduce.forEach(p => addVal(p?.crop));
        harvestEvents.forEach(e => {
            (e.varieties || []).forEach(v => addVal(v));
            (e.yieldByVariety || []).forEach(v => addVal(v?.variety));
        });
        return Array.from(set).sort();
    }, [crops, harvestedProduce, harvestEvents]);

    // Date range matcher
    const isInSelectedPeriod = useMemo(() => {
        return (rawDate?: string | null): boolean => {
            const d = parseSafeDate(rawDate);
            if (!d) return periodMode === 'season' && selectedYear === 'ALL';
            if (periodMode === 'season') {
                if (selectedYear === 'ALL') return true;
                return String(d.getFullYear()) === selectedYear;
            }
            if (periodMode === 'month') {
                const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                return ym === selectedMonth;
            }
            if (periodMode === 'week') {
                const range = getWeekRangeFromKey(selectedWeek);
                if (!range) return true;
                return d.getTime() >= range.start.getTime() && d.getTime() <= range.end.getTime();
            }
            if (periodMode === 'day') {
                return toYmd(d) === selectedDay;
            }
            if (periodMode === 'custom') {
                const s = parseSafeDate(customStart);
                const e = parseSafeDate(customEnd);
                if (s && d < s) return false;
                if (e) {
                    const endOfDay = new Date(e);
                    endOfDay.setHours(23, 59, 59, 999);
                    if (d > endOfDay) return false;
                }
                return true;
            }
            return true;
        };
    }, [periodMode, selectedYear, selectedMonth, selectedWeek, selectedDay, customStart, customEnd]);

    const itemMap = useMemo(() => {
        const m = new Map<string, InventoryItem>();
        inventoryItems.forEach(i => m.set(i.id, i));
        return m;
    }, [inventoryItems]);

    const employeeMap = useMemo(() => {
        const m = new Map<string, Employee>();
        employees.forEach(e => m.set(e.id, e));
        return m;
    }, [employees]);

    const machineryMap = useMemo(() => {
        const m = new Map<string, Machinery>();
        machinery.forEach(v => m.set(v.id, v));
        return m;
    }, [machinery]);

    const nutritionPlanMap = useMemo(() => {
        const m = new Map<string, NutritionPlan>();
        nutritionPlans.forEach(p => m.set(p.id, p));
        return m;
    }, [nutritionPlans]);

    // Scope helper for org-level records
    const matchesActiveOrg = (orgId?: string) => {
        if (!activeOrgId || activeOrgId === 'ALL') return true;
        if (!orgId) return true;
        return orgId === activeOrgId;
    };

    // =========================================================================
    // 1. HARVESTING AGGREGATION (Per session, per crop, and totals)
    // =========================================================================
    const harvestAnalytics = useMemo(() => {
        const entriesByEvent = new Map<string, HarvestEntry[]>();
        harvestEntries.forEach(en => {
            if (!matchesActiveOrg(en.organizationId)) return;
            const arr = entriesByEvent.get(en.harvestEventId) || [];
            arr.push(en);
            entriesByEvent.set(en.harvestEventId, arr);
        });

        const produceBySession = new Map<string, HarvestedProduce[]>();
        harvestedProduce.forEach(p => {
            if (!matchesActiveOrg(p.organizationId)) return;
            const arr = produceBySession.get(p.session_id) || [];
            arr.push(p);
            produceBySession.set(p.session_id, arr);
        });

        const sessions: Array<{
            id: string;
            name: string;
            date: string;
            cropLabel: string;
            weightKg: number;
            pickerCost: number;
            packagingCost: number;
            vehicleCost: number;
            otherOpex: number;
            totalCost: number;
            directCostPerKg: number;
            soldKg: number;
            revenue: number;
            avgPricePerKg: number;
            netProfit: number;
            status: string;
            hasVaultItem: boolean;
        }> = [];

        const cropBuckets = new Map<string, {
            crop: string;
            sessionsCount: number;
            weightKg: number;
            directCost: number;
            soldKg: number;
            revenue: number;
        }>();

        const pickerEarningsByEmp = new Map<string, { amount: number; kg: number }>();

        harvestEvents.forEach(ev => {
            if (ev.isDeleted || !matchesActiveOrg(ev.organizationId)) return;
            const evDate = toSafeDateString(ev.actualStartDate || ev.plannedStartDate || ev.actualEndDate || '');
            if (!isInSelectedPeriod(evDate)) return;

            const evEntries = entriesByEvent.get(ev.id) || [];
            const evProduce = produceBySession.get(ev.id) || [];

            const cropLabel = toSafeText(
                evProduce[0]?.crop ||
                ev.varieties?.[0] ||
                ev.yieldByVariety?.[0]?.variety ||
                evEntries.find(e => e.variety)?.variety,
                isKa ? 'ზოგადი მოსავალი' : 'General Harvest'
            );

            if (selectedCropFilter !== 'ALL') {
                const needle = selectedCropFilter.toLowerCase();
                const matchesCrop =
                    cropLabel.toLowerCase().includes(needle) ||
                    toSafeText(ev.name).toLowerCase().includes(needle) ||
                    (ev.varieties || []).some(v => toSafeText(v).toLowerCase().includes(needle)) ||
                    (ev.yieldByVariety || []).some(v => toSafeText(v?.variety).toLowerCase().includes(needle));
                if (!matchesCrop) return;
            }

            const entriesNetKg = evEntries.reduce((s, e) => s + Number(e.verifiedWeightKg ?? e.netWeightKg ?? 0), 0);
            const produceKg = evProduce.reduce((s, p) => s + Number(p.total_kg || 0), 0);
            const weightKg = Number(
                ev.finalNetYieldKg ||
                ev.correctedWeight ||
                ev.totalVerifiedWeightKg ||
                ev.totalNetWeightKg ||
                ev.reweighTotalWeight ||
                entriesNetKg ||
                produceKg ||
                0
            );

            // Compute picker costs (and per-employee earnings)
            let computedPickerCost = 0;
            if ((ev.assignedPickers || []).length > 0) {
                ev.assignedPickers.forEach(ap => {
                    const empEntries = evEntries.filter(e => e.employeeId === ap.employeeId);
                    const empKg = Number(
                        ap.payableNetWeight ??
                        ap.manualNetWeight ??
                        empEntries.reduce((s, e) => s + Number(e.verifiedWeightKg ?? e.netWeightKg ?? 0), 0)
                    );
                    const empBoxes = Number(
                        ap.manualBoxes ??
                        empEntries.reduce((s, e) => s + Number(e.boxCount || 1), 0)
                    );
                    let pay = 0;
                    const model = String(ap.paymentModel || '').toLowerCase();
                    if (model === 'per_weight' || model === 'per_kg') {
                        pay = empKg * Number(ap.rate || 0);
                    } else if (model === 'per_box') {
                        pay = empBoxes * Number(ap.rate || 0);
                    } else if (model === 'hourly') {
                        pay = Number(ap.manualHours || 8) * Number(ap.rate || 0);
                    } else if (model === 'daily') {
                        pay = Number(ap.manualDays || 1) * Number(ap.rate || 0);
                    } else if (model === 'salary') {
                        pay = Number(ap.rate || 0);
                    } else if (model === 'combined') {
                        pay =
                            Number(ap.combinedBaseRate || ap.rate || 0) * Number(ap.combinedShiftFraction || 1) +
                            empKg * Number(ap.combinedPerKgRate || 0);
                    } else {
                        pay = Number(ap.rate || 0);
                    }
                    pay += Number(ap.bonus || 0);
                    computedPickerCost += pay;
                    const existing = pickerEarningsByEmp.get(ap.employeeId) || { amount: 0, kg: 0 };
                    pickerEarningsByEmp.set(ap.employeeId, {
                        amount: existing.amount + pay,
                        kg: existing.kg + empKg,
                    });
                });
            } else if ((ev.reweighRecords || []).length > 0) {
                ev.reweighRecords!.forEach(rr => {
                    const sal = Number(rr.salary || 0);
                    computedPickerCost += sal;
                    if (rr.workerId) {
                        const existing = pickerEarningsByEmp.get(rr.workerId) || { amount: 0, kg: 0 };
                        pickerEarningsByEmp.set(rr.workerId, {
                            amount: existing.amount + sal,
                            kg: existing.kg + Number(rr.weight || 0),
                        });
                    }
                });
            }

            const produceSalary = evProduce.reduce((s, p) => s + Number(p.worker_salary_total || 0), 0);
            const pickerCost = Number(ev.totalPickerCost || ev.reweighTotalSalary || computedPickerCost || produceSalary || 0);
            const produceMaterial = evProduce.reduce((s, p) => s + Number(p.stock_material_charge || 0), 0);
            const packagingCost = Number(ev.totalPackagingCost || produceMaterial || 0);
            const vehicleCost = Number(
                ev.manualVehicleCost ??
                (ev.totalVehicleCost ||
                    (ev.assignedVehicles || []).reduce((s, v) => s + Number(v.hiredCost || 0), 0))
            );
            const otherOpex =
                Number(ev.manualOpex || 0) +
                (ev.otherOpexItems || []).reduce((s, o) => s + Number(o.cost || 0), 0);
            const totalCost = pickerCost + packagingCost + vehicleCost + otherOpex;

            // Revenue from saleDetails or harvestedProduce
            let revenue = 0;
            let soldKg = 0;
            if (ev.saleDetails) {
                const val = Number(ev.saleDetails.totalValue || 0) ||
                    (Number(ev.saleDetails.soldQuantity || 0) * Number(ev.saleDetails.pricePerUnit || 0));
                revenue += val;
                soldKg += Number(ev.saleDetails.soldQuantity || (val > 0 ? weightKg : 0));
            }
            if (revenue === 0 && evProduce.length > 0) {
                evProduce.forEach(p => {
                    if (p.final_sale_price && p.final_sale_price > 0) {
                        // final_sale_price may represent per-kg or total depending on scale; treat values > 500 with kg as total else per-kg if <= 100
                        const kg = Number(p.total_kg || 0);
                        const estVal = p.final_sale_price <= 150 && kg > 0 ? p.final_sale_price * kg : p.final_sale_price;
                        revenue += estVal;
                        soldKg += kg;
                    }
                });
            }

            const directCostPerKg = weightKg > 0 ? totalCost / weightKg : 0;
            const avgPricePerKg = soldKg > 0 ? revenue / soldKg : (weightKg > 0 && revenue > 0 ? revenue / weightKg : 0);
            const hasVaultItem = vaultItems.some(vi => vi.relatedHarvestId === ev.id);

            sessions.push({
                id: ev.id,
                name: toSafeText(ev.name, isKa ? 'კრეფის სესია' : 'Harvest Session'),
                date: evDate,
                cropLabel,
                weightKg,
                pickerCost,
                packagingCost,
                vehicleCost,
                otherOpex,
                totalCost,
                directCostPerKg,
                soldKg,
                revenue,
                avgPricePerKg,
                netProfit: revenue - totalCost,
                status: toSafeText(ev.status, 'planned'),
                hasVaultItem,
            });

            const existingCrop = cropBuckets.get(cropLabel) || {
                crop: cropLabel,
                sessionsCount: 0,
                weightKg: 0,
                directCost: 0,
                soldKg: 0,
                revenue: 0,
            };
            existingCrop.sessionsCount += 1;
            existingCrop.weightKg += weightKg;
            existingCrop.directCost += totalCost;
            existingCrop.soldKg += soldKg;
            existingCrop.revenue += revenue;
            cropBuckets.set(cropLabel, existingCrop);
        });

        sessions.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        const totalWeightKg = sessions.reduce((s, r) => s + r.weightKg, 0);
        const totalPickerCost = sessions.reduce((s, r) => s + r.pickerCost, 0);
        const totalPackagingCost = sessions.reduce((s, r) => s + r.packagingCost, 0);
        const totalVehicleCost = sessions.reduce((s, r) => s + r.vehicleCost, 0);
        const totalOtherOpex = sessions.reduce((s, r) => s + r.otherOpex, 0);
        const totalHarvestCost = sessions.reduce((s, r) => s + r.totalCost, 0);
        const totalSoldKg = sessions.reduce((s, r) => s + r.soldKg, 0);
        const totalSessionRevenue = sessions.reduce((s, r) => s + r.revenue, 0);

        return {
            sessions,
            crops: Array.from(cropBuckets.values()).sort((a, b) => b.weightKg - a.weightKg),
            totalWeightKg,
            totalPickerCost,
            totalPackagingCost,
            totalVehicleCost,
            totalOtherOpex,
            totalHarvestCost,
            totalSoldKg,
            totalSessionRevenue,
            pickerEarningsByEmp,
        };
    }, [harvestEvents, harvestEntries, harvestedProduce, activeOrgId, isInSelectedPeriod, selectedCropFilter, vaultItems, isKa]);

    // =========================================================================
    // 2. FIELD WORKS / TASKS AGGREGATION (საველე სამუშაოები)
    // =========================================================================
    const fieldWorksAnalytics = useMemo(() => {
        const taskEarningsByEmp = new Map<string, number>();
        const rows: Array<{
            id: string;
            date: string;
            workName: string;
            taskType: string;
            status: string;
            laborCost: number;
            materialCost: number;
            vehicleCost: number;
            totalCost: number;
        }> = [];

        workAssignments.forEach(wa => {
            if (!matchesActiveOrg(wa.organizationId)) return;
            if (!isInSelectedPeriod(wa.date)) return;

            let laborCost = 0;
            if ((wa.employeeHours || []).length > 0) {
                wa.employeeHours!.forEach(eh => {
                    const emp = employeeMap.get(eh.employeeId);
                    const rate = Number(eh.rate ?? emp?.paymentRate ?? 0);
                    const pay = Number(eh.totalPay ?? (Number(eh.hours || 0) * rate + Number(eh.bonus || 0)));
                    laborCost += pay;
                    taskEarningsByEmp.set(eh.employeeId, (taskEarningsByEmp.get(eh.employeeId) || 0) + pay);
                });
            }
            if (wa.totalLaborCost && wa.totalLaborCost > laborCost) {
                laborCost = Number(wa.totalLaborCost);
            }

            const materialCost = Number(
                wa.totalMaterialCost ??
                (wa.materialsUsed || []).reduce((s, m) => {
                    const item = itemMap.get(m.inventoryItemId);
                    const unitCost = Number(m.unitCost ?? item?.unitCost ?? 0);
                    return s + Number(m.cost ?? (Number(m.quantity || 0) * unitCost));
                }, 0)
            );

            const vehicleCost = (wa.assignedVehicles || []).reduce((s, v) => {
                if (v.hiredCost) return s + Number(v.hiredCost);
                const mach = v.machineryId ? machineryMap.get(v.machineryId) : undefined;
                const rate = Number(v.rateAmount ?? mach?.hourlyRate ?? mach?.baseCostRate ?? 0);
                return s + (Number(v.usageHours || 0) * rate);
            }, 0);

            const totalCost = Math.max(Number(wa.totalCost || 0), laborCost + materialCost + vehicleCost);

            const rawWorkNameObj =
                wa.workName && typeof wa.workName === 'object' ? (wa.workName as Record<string, unknown>) : null;

            rows.push({
                id: toSafeText(wa.id, `wa-${rows.length}`),
                date: toSafeDateString(wa.date || rawWorkNameObj?.createdAt),
                workName: toSafeText(
                    wa.workName,
                    toSafeText(wa.taskType, isKa ? 'საველე სამუშაო' : 'Field Work')
                ),
                taskType: toSafeText(wa.taskType, toSafeText(rawWorkNameObj?.taskType, 'Other')),
                status: toSafeText(wa.status, toSafeText(rawWorkNameObj?.status, 'planned')),
                laborCost,
                materialCost,
                vehicleCost,
                totalCost,
            });
        });

        // Also capture direct field-work transactions not already in assignments
        transactions.forEach(tx => {
            if (!matchesActiveOrg(tx.organizationId)) return;
            if (tx.transactionType !== 'Outgoing Payment') return;
            if (!isInSelectedPeriod(tx.date)) return;
            if (isFieldWorkTx(tx) && !isIndirectExpenseTx(tx) && !isPayrollTx(tx)) {
                rows.push({
                    id: `tx-${tx.id}`,
                    date: toSafeDateString(tx.date),
                    workName: toSafeText(tx.description, isKa ? 'საველე ხარჯი' : 'Field Operation Expense'),
                    taskType: toSafeText(tx.category, 'Field Work'),
                    status: 'completed',
                    laborCost: 0,
                    materialCost: Number(tx.amount || 0),
                    vehicleCost: 0,
                    totalCost: Number(tx.amount || 0),
                });
            }
        });

        rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        return {
            rows,
            totalLabor: rows.reduce((s, r) => s + r.laborCost, 0),
            totalMaterial: rows.reduce((s, r) => s + r.materialCost, 0),
            totalVehicle: rows.reduce((s, r) => s + r.vehicleCost, 0),
            totalCost: rows.reduce((s, r) => s + r.totalCost, 0),
            taskEarningsByEmp,
        };
    }, [workAssignments, transactions, employeeMap, itemMap, machineryMap, activeOrgId, isInSelectedPeriod, isKa]);

    // =========================================================================
    // 3. AGRONOMY AGGREGATION (აგრონომია)
    // =========================================================================
    const agronomyAnalytics = useMemo(() => {
        const rows: Array<{
            id: string;
            date: string;
            name: string;
            purpose: string;
            waterLiters: number;
            cost: number;
            source: string;
        }> = [];

        const seenExecutionIds = new Set<string>();

        planExecutions.forEach(pe => {
            if (pe.isReverted) return;
            if (!matchesActiveOrg((pe as any).organizationId)) return;
            if (!isInSelectedPeriod(pe.date)) return;
            seenExecutionIds.add(pe.id);

            const plan = nutritionPlanMap.get(pe.planId);
            const computedElemCost = (pe.actualElements || []).reduce((s, el) => {
                const item = itemMap.get(el.inventoryItemId);
                const qty = Number(el.actualQuantity ?? el.quantity ?? 0);
                return s + qty * Number(item?.unitCost || 0);
            }, 0);
            const cost = Number(pe.totalCost || computedElemCost || 0);

            rows.push({
                id: toSafeText(pe.id, `pe-${rows.length}`),
                date: toSafeDateString(pe.date),
                name: toSafeText(plan?.name, isKa ? 'აგრონომიული აქტი' : 'Agronomy Execution'),
                purpose: toSafeText(plan?.purpose, 'Treatment'),
                waterLiters: Number(pe.actualWaterLiters || 0),
                cost,
                source: 'Agronomy Plan',
            });
        });

        // Include stock deductions tagged AGRONOMY that aren't already counted via planExecutions
        stockTransactions.forEach(st => {
            if (!matchesActiveOrg(st.organizationId)) return;
            if (st.sourceModule !== 'AGRONOMY' || st.type !== 'DEDUCTION') return;
            if (!isInSelectedPeriod(st.date)) return;
            if (st.referenceId && seenExecutionIds.has(st.referenceId)) return;

            const item = itemMap.get(st.itemId);
            const cost = Number(st.totalCostCharged ?? (Number(st.quantity || 0) * Number(st.unitPriceAtCharge ?? item?.unitCost ?? 0)));
            rows.push({
                id: `st-${st.id}`,
                date: toSafeDateString(st.date),
                name: toSafeText(item?.name || st.reason, isKa ? 'აგრო-მასალის გახარჯვა' : 'Agro Material Charge'),
                purpose: toSafeText(st.chargeCategory, 'Stock Deduction'),
                waterLiters: 0,
                cost,
                source: 'Stock -> Agronomy',
            });
        });

        // Include accounting transactions categorized as Agronomy
        transactions.forEach(tx => {
            if (!matchesActiveOrg(tx.organizationId)) return;
            if (tx.transactionType !== 'Outgoing Payment') return;
            if (!isInSelectedPeriod(tx.date)) return;
            if (isAgronomyTx(tx) && !isIndirectExpenseTx(tx)) {
                rows.push({
                    id: `tx-${tx.id}`,
                    date: toSafeDateString(tx.date),
                    name: toSafeText(tx.description, isKa ? 'აგრონომიული ხარჯი' : 'Agronomy Expense'),
                    purpose: toSafeText(tx.category, 'Agronomy'),
                    waterLiters: 0,
                    cost: Number(tx.amount || 0),
                    source: 'Accounting',
                });
            }
        });

        rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        return {
            rows,
            totalCost: rows.reduce((s, r) => s + r.cost, 0),
        };
    }, [planExecutions, stockTransactions, transactions, nutritionPlanMap, itemMap, activeOrgId, isInSelectedPeriod, isKa]);

    // =========================================================================
    // 4. PURCHASES / PROCUREMENT AGGREGATION (შესყიდვები)
    // =========================================================================
    const purchasesAnalytics = useMemo(() => {
        const rows: Array<{
            id: string;
            date: string;
            supplier: string;
            documentType: string;
            status: string;
            itemsCount: number;
            totalCost: number;
        }> = [];
        const poIds = new Set<string>();

        purchaseOrders.forEach(po => {
            if (!matchesActiveOrg((po as any).organizationId)) return;
            if (po.status === 'Cancelled' || po.status === 'Returned') return;
            if (!isInSelectedPeriod(po.date)) return;
            poIds.add(po.id);

            const itemsSum = (po.items || []).reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unitCost || 0), 0);
            const totalCost = Number(po.totalCost || itemsSum || 0);

            rows.push({
                id: toSafeText(po.id, `po-${rows.length}`),
                date: toSafeDateString(po.date),
                supplier: toSafeText(po.supplierName || po.supplierId, isKa ? 'მომწოდებელი' : 'Supplier'),
                documentType: toSafeText(po.documentType, 'Invoice'),
                status: toSafeText(po.status, 'Completed'),
                itemsCount: (po.items || []).length,
                totalCost,
            });
        });

        transactions.forEach(tx => {
            if (!matchesActiveOrg(tx.organizationId)) return;
            if (tx.transactionType !== 'Outgoing Payment') return;
            if (!isInSelectedPeriod(tx.date)) return;
            if (tx.relatedPurchaseId && poIds.has(tx.relatedPurchaseId)) return;
            if (isPurchaseTx(tx) && !isIndirectExpenseTx(tx)) {
                rows.push({
                    id: `tx-${tx.id}`,
                    date: toSafeDateString(tx.date),
                    supplier: toSafeText(tx.receiverName || tx.description, isKa ? 'შესყიდვა' : 'Purchase'),
                    documentType: toSafeText(tx.paymentMode, 'Payment'),
                    status: 'Paid',
                    itemsCount: 1,
                    totalCost: Number(tx.amount || 0),
                });
            }
        });

        rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        return {
            rows,
            totalCost: rows.reduce((s, r) => s + r.totalCost, 0),
        };
    }, [purchaseOrders, transactions, activeOrgId, isInSelectedPeriod, isKa]);

    // =========================================================================
    // 5. PAYROLL BREAKDOWN (ხელფასები — ცალ-ცალკე და ჯამურად)
    // =========================================================================
    const payrollAnalytics = useMemo(() => {
        const attendanceByEmp = new Map<string, { days: number; wage: number }>();
        dailyLogs.forEach(dl => {
            if (dl.logType !== 'Present' && dl.logType !== 'Late') return;
            if (!isInSelectedPeriod(dl.date)) return;
            const emp = employeeMap.get(dl.employeeId);
            if (!emp || !matchesActiveOrg(emp.organizationId)) return;
            let dailyRate = 0;
            const pType = String(emp.paymentType || '').toLowerCase();
            if (pType === 'daily' || pType === 'combined') dailyRate = Number(emp.paymentRate || 0);
            else if (pType === 'hourly') dailyRate = Number(emp.paymentRate || 0) * 8;
            else if (pType === 'salary' || pType === 'monthly') dailyRate = Number(emp.paymentRate || 0) / 22;
            const cur = attendanceByEmp.get(dl.employeeId) || { days: 0, wage: 0 };
            attendanceByEmp.set(dl.employeeId, { days: cur.days + 1, wage: cur.wage + dailyRate });
        });

        const accountingPaidByEmp = new Map<string, number>();
        let unallocatedPayrollTxTotal = 0;
        transactions.forEach(tx => {
            if (!matchesActiveOrg(tx.organizationId)) return;
            if (tx.transactionType !== 'Outgoing Payment') return;
            if (!isInSelectedPeriod(tx.date)) return;
            if (isPayrollTx(tx) && !isIndirectExpenseTx(tx)) {
                const amt = Number(tx.amount || 0);
                if (tx.employeeId) {
                    accountingPaidByEmp.set(tx.employeeId, (accountingPaidByEmp.get(tx.employeeId) || 0) + amt);
                } else {
                    unallocatedPayrollTxTotal += amt;
                }
            }
        });

        const empIds = new Set<string>();
        employees.filter(e => matchesActiveOrg(e.organizationId)).forEach(e => empIds.add(e.id));
        harvestAnalytics.pickerEarningsByEmp.forEach((_, id) => empIds.add(id));
        fieldWorksAnalytics.taskEarningsByEmp.forEach((_, id) => empIds.add(id));
        attendanceByEmp.forEach((_, id) => empIds.add(id));
        accountingPaidByEmp.forEach((_, id) => empIds.add(id));

        const rows = Array.from(empIds).map(id => {
            const emp = employeeMap.get(id);
            const harvest = harvestAnalytics.pickerEarningsByEmp.get(id) || { amount: 0, kg: 0 };
            const fieldPay = fieldWorksAnalytics.taskEarningsByEmp.get(id) || 0;
            const att = attendanceByEmp.get(id) || { days: 0, wage: 0 };
            const acctPaid = accountingPaidByEmp.get(id) || 0;
            const accruedTotal = harvest.amount + fieldPay + att.wage;
            const effectiveTotal = Math.max(accruedTotal, acctPaid);
            return {
                id,
                name: toSafeText(emp?.name, id),
                role: toSafeText(emp?.role || emp?.employeeType, isKa ? 'თანამშრომელი' : 'Worker'),
                paymentType: toSafeText(emp?.paymentType, '-'),
                paymentRate: Number(emp?.paymentRate || 0),
                pickedKg: harvest.kg,
                daysWorked: att.days,
                harvestPay: harvest.amount,
                fieldPay,
                attendancePay: att.wage,
                accountingPaid: acctPaid,
                totalEarned: effectiveTotal,
            };
        }).sort((a, b) => b.totalEarned - a.totalEarned);

        const totalHarvestPayroll = rows.reduce((s, r) => s + r.harvestPay, 0);
        const totalFieldPayroll = rows.reduce((s, r) => s + r.fieldPay, 0);
        const totalAttendancePayroll = rows.reduce((s, r) => s + r.attendancePay, 0);
        const totalAccountingPaid = rows.reduce((s, r) => s + r.accountingPaid, 0) + unallocatedPayrollTxTotal;
        const grandTotalPayroll = rows.reduce((s, r) => s + r.totalEarned, 0) + unallocatedPayrollTxTotal;

        // Extra payroll beyond what's already inside harvest & field works (so we never double-count in Grand ERP Expenses!)
        const extraStandalonePayroll =
            rows.reduce((s, r) => s + Math.max(0, r.totalEarned - (r.harvestPay + r.fieldPay)), 0) +
            unallocatedPayrollTxTotal;

        return {
            rows,
            totalHarvestPayroll,
            totalFieldPayroll,
            totalAttendancePayroll,
            totalAccountingPaid,
            grandTotalPayroll,
            extraStandalonePayroll,
            unallocatedPayrollTxTotal,
        };
    }, [employees, dailyLogs, transactions, employeeMap, harvestAnalytics.pickerEarningsByEmp, fieldWorksAnalytics.taskEarningsByEmp, activeOrgId, isInSelectedPeriod, isKa]);

    // =========================================================================
    // 6. INDIRECT / OVERHEAD EXPENSES (არაპირდაპირი ხარჯები)
    // =========================================================================
    const indirectAnalytics = useMemo(() => {
        const rows = transactions
            .filter(tx => matchesActiveOrg(tx.organizationId))
            .filter(tx => tx.transactionType === 'Outgoing Payment' && isIndirectExpenseTx(tx))
            .filter(tx => isInSelectedPeriod(tx.date))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        const byCategory = new Map<string, number>();
        rows.forEach(r => {
            const rawCat = String(r.category || 'Other Indirect').replace(/^Indirect Expense:\s*/i, '');
            byCategory.set(rawCat, (byCategory.get(rawCat) || 0) + Number(r.amount || 0));
        });

        return {
            rows,
            totalCost: rows.reduce((s, r) => s + Number(r.amount || 0), 0),
            byCategory: Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1]),
        };
    }, [transactions, activeOrgId, isInSelectedPeriod]);

    // =========================================================================
    // 7. REVENUE & GRAND ERP KPI SUMMARY (Cost per KG, Avg Price per KG, Net Profit)
    // =========================================================================
    const erpSummary = useMemo(() => {
        const incomingTxRevenue = transactions
            .filter(tx => matchesActiveOrg(tx.organizationId))
            .filter(tx => tx.transactionType === 'Incoming Payment')
            .filter(tx => isInSelectedPeriod(tx.date))
            .reduce((s, tx) => s + Number(tx.amount || 0), 0);

        const harvestSaleTxRevenue = transactions
            .filter(tx => matchesActiveOrg(tx.organizationId))
            .filter(tx => isHarvestSaleRevenueTx(tx))
            .filter(tx => isInSelectedPeriod(tx.date))
            .reduce((s, tx) => s + Number(tx.amount || 0), 0);

        // Avoid double-counting when harvest sale is recorded both in HarvestEvent.saleDetails and Incoming Payment
        const harvestRevenue = Math.max(harvestAnalytics.totalSessionRevenue, harvestSaleTxRevenue);
        const otherRevenue = Math.max(0, incomingTxRevenue - harvestSaleTxRevenue);
        const totalRevenue = harvestRevenue + otherRevenue;

        // Operational Expenses (avoiding double counting between payroll inside harvest/field works and standalone payroll)
        const totalDirectOperations =
            harvestAnalytics.totalHarvestCost +
            fieldWorksAnalytics.totalCost +
            agronomyAnalytics.totalCost +
            purchasesAnalytics.totalCost +
            payrollAnalytics.extraStandalonePayroll;

        const totalExpenses = totalDirectOperations + indirectAnalytics.totalCost;
        const netProfit = totalRevenue - totalExpenses;
        const marginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

        const totalKg = harvestAnalytics.totalWeightKg;
        const directHarvestCostPerKg = totalKg > 0 ? harvestAnalytics.totalHarvestCost / totalKg : 0;
        const allInCostPerKg = totalKg > 0 ? totalExpenses / totalKg : 0;
        const avgPricePerKg =
            harvestAnalytics.totalSoldKg > 0
                ? harvestRevenue / harvestAnalytics.totalSoldKg
                : (totalKg > 0 && harvestRevenue > 0 ? harvestRevenue / totalKg : 0);
        const profitPerKg = avgPricePerKg > 0 ? avgPricePerKg - allInCostPerKg : 0;

        return {
            totalRevenue,
            harvestRevenue,
            otherRevenue,
            totalDirectOperations,
            totalExpenses,
            netProfit,
            marginPct,
            totalKg,
            directHarvestCostPerKg,
            allInCostPerKg,
            avgPricePerKg,
            profitPerKg,
        };
    }, [
        transactions,
        harvestAnalytics,
        fieldWorksAnalytics,
        agronomyAnalytics,
        purchasesAnalytics,
        payrollAnalytics,
        indirectAnalytics,
        activeOrgId,
        isInSelectedPeriod,
    ]);

    // =========================================================================
    // 8. TIME-BUCKET TIMELINE BREAKDOWN (Monthly / Weekly / Daily)
    // =========================================================================
    const periodTimeline = useMemo(() => {
        const bucketKeyOf = (raw?: string): string => {
            const d = parseSafeDate(raw);
            if (!d) return 'Unknown';
            if (periodMode === 'season') return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            if (periodMode === 'month') return getIsoWeekKey(d);
            return toYmd(d);
        };

        const buckets = new Map<string, {
            key: string;
            kg: number;
            harvestCost: number;
            fieldCost: number;
            agronomyCost: number;
            purchaseCost: number;
            indirectCost: number;
            revenue: number;
        }>();

        const getB = (raw?: string) => {
            const key = bucketKeyOf(raw);
            let b = buckets.get(key);
            if (!b) {
                b = { key, kg: 0, harvestCost: 0, fieldCost: 0, agronomyCost: 0, purchaseCost: 0, indirectCost: 0, revenue: 0 };
                buckets.set(key, b);
            }
            return b;
        };

        harvestAnalytics.sessions.forEach(s => {
            const b = getB(s.date);
            b.kg += s.weightKg;
            b.harvestCost += s.totalCost;
            b.revenue += s.revenue;
        });
        fieldWorksAnalytics.rows.forEach(r => { getB(r.date).fieldCost += r.totalCost; });
        agronomyAnalytics.rows.forEach(r => { getB(r.date).agronomyCost += r.cost; });
        purchasesAnalytics.rows.forEach(r => { getB(r.date).purchaseCost += r.totalCost; });
        indirectAnalytics.rows.forEach(r => { getB(r.date).indirectCost += Number(r.amount || 0); });
        transactions
            .filter(tx => matchesActiveOrg(tx.organizationId) && tx.transactionType === 'Incoming Payment' && isInSelectedPeriod(tx.date))
            .forEach(tx => {
                const b = getB(tx.date);
                if (!isHarvestSaleRevenueTx(tx) || b.revenue === 0) {
                    b.revenue += Number(tx.amount || 0);
                }
            });

        return Array.from(buckets.values())
            .filter(b => b.key !== 'Unknown')
            .sort((a, b) => b.key.localeCompare(a.key));
    }, [periodMode, harvestAnalytics.sessions, fieldWorksAnalytics.rows, agronomyAnalytics.rows, purchasesAnalytics.rows, indirectAnalytics.rows, transactions, activeOrgId, isInSelectedPeriod]);

    // Add Indirect Expense handler
    const handleAddIndirectExpense = (e: React.FormEvent) => {
        e.preventDefault();
        const amountNum = parseFloat(indirectAmount);
        if (!indirectTitle.trim() || !Number.isFinite(amountNum) || amountNum <= 0) {
            toast.error(isKa ? 'მიუთითეთ დასახელება და სწორი თანხა' : 'Please enter a title and valid positive amount');
            return;
        }
        const expenseAcct = accounts.find(a => a.type === 'Expense')?.id || 'indirect-expense';
        const cashAcct = accounts.find(a => a.type === 'Asset')?.id || 'cash-main';
        const freqLabel =
            indirectFrequency === 'monthly'
                ? (isKa ? 'თვიური' : 'Monthly')
                : indirectFrequency === 'seasonal'
                    ? (isKa ? 'სეზონური' : 'Seasonal')
                    : (isKa ? 'ერთჯერადი' : 'One-time');

        const newTx: Transaction = {
            id: `indirect-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            date: indirectDate || toYmd(new Date()),
            description: `${indirectTitle.trim()}${indirectNotes.trim() ? ` — ${indirectNotes.trim()}` : ''} [${freqLabel}]`,
            debitAccountId: expenseAcct,
            creditAccountId: cashAcct,
            amount: amountNum,
            transactionType: 'Outgoing Payment',
            organizationId: activeOrgId && activeOrgId !== 'ALL' ? activeOrgId : undefined,
            category: `Indirect Expense: ${indirectCategory}`,
        };

        onSetTransactions([newTx, ...transactions]);
        setIndirectTitle('');
        setIndirectAmount('');
        setIndirectNotes('');
        setShowAddIndirectForm(false);
        toast.success(isKa ? 'არაპირდაპირი ხარჯი დაემატა ERP-ში' : 'Indirect expense added to ERP ledger');
    };

    const handleDeleteIndirectExpense = (txId: string) => {
        onSetTransactions(transactions.filter(t => t.id !== txId));
        toast.success(isKa ? 'არაპირდაპირი ხარჯი წაიშალა' : 'Indirect expense removed');
    };

    const handleExportErpCsv = () => {
        const lines = [
            ['Section', 'Metric', 'Value'].join(','),
            ['Summary', 'Total Revenue', erpSummary.totalRevenue.toFixed(2)].join(','),
            ['Summary', 'Total Expenses', erpSummary.totalExpenses.toFixed(2)].join(','),
            ['Summary', 'Net Profit', erpSummary.netProfit.toFixed(2)].join(','),
            ['Summary', 'Harvested KG', erpSummary.totalKg.toFixed(2)].join(','),
            ['Summary', 'Direct Harvest Cost per KG', erpSummary.directHarvestCostPerKg.toFixed(2)].join(','),
            ['Summary', 'All-in Cost per KG', erpSummary.allInCostPerKg.toFixed(2)].join(','),
            ['Summary', 'Average Selling Price per KG', erpSummary.avgPricePerKg.toFixed(2)].join(','),
            ['Modules', 'Harvesting Cost', harvestAnalytics.totalHarvestCost.toFixed(2)].join(','),
            ['Modules', 'Field Works Cost', fieldWorksAnalytics.totalCost.toFixed(2)].join(','),
            ['Modules', 'Agronomy Cost', agronomyAnalytics.totalCost.toFixed(2)].join(','),
            ['Modules', 'Purchases Cost', purchasesAnalytics.totalCost.toFixed(2)].join(','),
            ['Modules', 'Total Payroll', payrollAnalytics.grandTotalPayroll.toFixed(2)].join(','),
            ['Modules', 'Indirect Overhead Cost', indirectAnalytics.totalCost.toFixed(2)].join(','),
        ];
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `agrimap-erp-report-${toYmd(new Date())}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success(isKa ? 'ERP ანგარიში ექსპორტირებულია (CSV)' : 'ERP report exported (CSV)');
    };

    const filteredPayrollRows = useMemo(() => {
        const q = payrollSearch.trim().toLowerCase();
        if (!q) return payrollAnalytics.rows;
        return payrollAnalytics.rows.filter(
            r => r.name.toLowerCase().includes(q) || r.role.toLowerCase().includes(q)
        );
    }, [payrollAnalytics.rows, payrollSearch]);

    const moduleBreakdownCards = [
        {
            id: 'harvest',
            label: isKa ? 'კრეფა და მოსავალი' : 'Harvesting',
            cost: harvestAnalytics.totalHarvestCost,
            extra: `${harvestAnalytics.totalWeightKg.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg · ${isKa ? 'შემოსავალი' : 'Rev'}: ${formatCurrency(erpSummary.harvestRevenue)}`,
            color: 'bg-emerald-500',
            badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            icon: <LeafIcon className="w-4 h-4" />,
            onClick: () => setSubSection('harvest'),
        },
        {
            id: 'field',
            label: isKa ? 'საველე სამუშაოები' : 'Field Works',
            cost: fieldWorksAnalytics.totalCost,
            extra: `${fieldWorksAnalytics.rows.length} ${isKa ? 'ოპერაცია' : 'operations'}`,
            color: 'bg-blue-500',
            badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
            icon: <Briefcase className="w-4 h-4" />,
            onClick: () => { setModuleDrilldown('field'); setSubSection('modules'); },
        },
        {
            id: 'agronomy',
            label: isKa ? 'აგრონომია' : 'Agronomy',
            cost: agronomyAnalytics.totalCost,
            extra: `${agronomyAnalytics.rows.length} ${isKa ? 'აქტი / კვება' : 'treatments / feeds'}`,
            color: 'bg-teal-500',
            badgeBg: 'bg-teal-50 text-teal-700 border-teal-200',
            icon: <Beaker className="w-4 h-4" />,
            onClick: () => { setModuleDrilldown('agronomy'); setSubSection('modules'); },
        },
        {
            id: 'purchases',
            label: isKa ? 'შესყიდვები' : 'Purchases',
            cost: purchasesAnalytics.totalCost,
            extra: `${purchasesAnalytics.rows.length} ${isKa ? 'ინვოისი / შეკვეთა' : 'orders / invoices'}`,
            color: 'bg-amber-500',
            badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
            icon: <ShoppingCart className="w-4 h-4" />,
            onClick: () => { setModuleDrilldown('purchases'); setSubSection('modules'); },
        },
        {
            id: 'payroll',
            label: isKa ? 'ხელფასები (ჯამური)' : 'Total Payroll',
            cost: payrollAnalytics.grandTotalPayroll,
            extra: `${payrollAnalytics.rows.filter(r => r.totalEarned > 0).length} ${isKa ? 'თანამშრომელი' : 'employees'}`,
            color: 'bg-indigo-500',
            badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
            icon: <Wallet className="w-4 h-4" />,
            onClick: () => setSubSection('payroll'),
        },
        {
            id: 'indirect',
            label: isKa ? 'არაპირდაპირი ხარჯები' : 'Indirect Overhead',
            cost: indirectAnalytics.totalCost,
            extra: `${indirectAnalytics.rows.length} ${isKa ? 'ჩანაწერი' : 'entries'}`,
            color: 'bg-rose-500',
            badgeBg: 'bg-rose-50 text-rose-700 border-rose-200',
            icon: <Receipt className="w-4 h-4" />,
            onClick: () => setSubSection('indirect'),
        },
    ];

    const maxModuleCost = Math.max(1, ...moduleBreakdownCards.map(c => c.cost));

    return (
        <div className="space-y-6 animate-fade-in">
            {/* ERP Command & Filter Bar */}
            <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
                            <Calculator className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight uppercase">
                                    {isKa ? 'პლატფორმის ERP · აუდიტი და ფინანსური კონტროლი' : 'Platform ERP · Audit & Cost Control'}
                                </h2>
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-black uppercase tracking-wider">
                                    {isKa ? 'ყველა მოდული' : 'Live All-Modules'}
                                </span>
                            </div>
                            <p className="text-xs text-slate-500 font-medium">
                                {isKa
                                    ? 'კრეფა, საველე სამუშაოები, აგრონომია, შესყიდვები, ხელფასები, არაპირდაპირი ხარჯები და თვითღირებულება/კგ'
                                    : 'Harvesting, Field Works, Agronomy, Purchases, Payroll, Indirect Overhead & Unit Cost/KG'}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={() => {
                                setSubSection('indirect');
                                setShowAddIndirectForm(true);
                            }}
                            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95"
                        >
                            <PlusIcon className="w-3.5 h-3.5" />
                            <span>{isKa ? 'არაპირდაპირი ხარჯი' : 'Add Indirect Cost'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleExportErpCsv}
                            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                            <Download className="w-3.5 h-3.5" />
                            <span>CSV</span>
                        </button>
                    </div>
                </div>

                {/* Period & Crop Filters */}
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <Calendar className="w-4 h-4 text-slate-400 mr-1 hidden sm:block" />
                        {(
                            [
                                { id: 'season', en: 'Seasonal / Year', ka: 'სეზონური' },
                                { id: 'month', en: 'Monthly', ka: 'თვიური' },
                                { id: 'week', en: 'Weekly', ka: 'კვირეული' },
                                { id: 'day', en: 'Daily / Single', ka: 'დღიური / ცალკეული' },
                                { id: 'custom', en: 'Custom Range', ka: 'პერიოდი' },
                            ] as const
                        ).map(p => (
                            <button
                                key={p.id}
                                type="button"
                                onClick={() => setPeriodMode(p.id)}
                                className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                                    periodMode === p.id
                                        ? 'bg-slate-900 text-white shadow-sm'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                {isKa ? p.ka : p.en}
                            </button>
                        ))}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        {periodMode === 'season' && (
                            <select
                                value={selectedYear}
                                onChange={e => setSelectedYear(e.target.value)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                                <option value="ALL">{isKa ? 'ყველა სეზონი (სრული)' : 'All Seasons (All-Time)'}</option>
                                {availableYears.map(y => (
                                    <option key={y} value={y}>{y} {isKa ? 'სეზონი' : 'Season'}</option>
                                ))}
                            </select>
                        )}
                        {periodMode === 'month' && (
                            <input
                                type="month"
                                value={selectedMonth}
                                onChange={e => setSelectedMonth(e.target.value)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        )}
                        {periodMode === 'week' && (
                            <input
                                type="week"
                                value={selectedWeek}
                                onChange={e => setSelectedWeek(e.target.value)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        )}
                        {periodMode === 'day' && (
                            <input
                                type="date"
                                value={selectedDay}
                                onChange={e => setSelectedDay(e.target.value)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        )}
                        {periodMode === 'custom' && (
                            <div className="flex items-center gap-1.5">
                                <input
                                    type="date"
                                    value={customStart}
                                    onChange={e => setCustomStart(e.target.value)}
                                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
                                />
                                <span className="text-xs text-slate-400 font-bold">→</span>
                                <input
                                    type="date"
                                    value={customEnd}
                                    onChange={e => setCustomEnd(e.target.value)}
                                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
                                />
                            </div>
                        )}

                        {/* Crop / Variety Filter */}
                        <div className="flex items-center gap-1.5">
                            <Filter className="w-3.5 h-3.5 text-slate-400" />
                            <select
                                value={selectedCropFilter}
                                onChange={e => setSelectedCropFilter(e.target.value)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                                <option value="ALL">{isKa ? 'ყველა კულტურა / ჯიში' : 'All Crops / Varieties'}</option>
                                {availableCrops.map(c => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>
            </div>

            {/* Executive 6-KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <span>{isKa ? 'სულ შემოსავალი' : 'Total Revenue'}</span>
                        <BanknotesIcon className="w-4 h-4 text-emerald-600" />
                    </div>
                    <p className="text-xl font-black text-emerald-700 mt-2 tabular-nums">{formatCurrency(erpSummary.totalRevenue)}</p>
                    <p className="text-[10px] text-slate-500 mt-1 truncate">
                        {isKa ? 'კრეფა:' : 'Harvest:'} {formatCurrency(erpSummary.harvestRevenue)}
                    </p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <span>{isKa ? 'სულ ხარჯები' : 'Total Expenses'}</span>
                        <Receipt className="w-4 h-4 text-rose-500" />
                    </div>
                    <p className="text-xl font-black text-slate-900 mt-2 tabular-nums">{formatCurrency(erpSummary.totalExpenses)}</p>
                    <p className="text-[10px] text-slate-500 mt-1 truncate">
                        {isKa ? 'არაპირდ.:' : 'Indirect:'} {formatCurrency(indirectAnalytics.totalCost)}
                    </p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <span>{isKa ? 'წმინდა მოგება' : 'Net Profit'}</span>
                        <ArrowTrendingUpIcon className={`w-4 h-4 ${erpSummary.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`} />
                    </div>
                    <p className={`text-xl font-black mt-2 tabular-nums ${erpSummary.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {erpSummary.netProfit >= 0 ? '+' : ''}{formatCurrency(erpSummary.netProfit)}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1 tabular-nums">
                        {isKa ? 'მარჟა:' : 'Margin:'} {erpSummary.marginPct.toFixed(1)}%
                    </p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <span>{isKa ? 'მოსავალი (კგ)' : 'Harvest Volume'}</span>
                        <LeafIcon className="w-4 h-4 text-emerald-600" />
                    </div>
                    <p className="text-xl font-black text-slate-900 mt-2 tabular-nums">
                        {erpSummary.totalKg.toLocaleString(undefined, { maximumFractionDigits: 1 })} <span className="text-xs font-bold text-slate-400">kg</span>
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1">
                        {harvestAnalytics.sessions.length} {isKa ? 'კრეფის სესია' : 'harvest sessions'}
                    </p>
                </div>

                <div className="bg-indigo-950 text-white p-4 rounded-2xl border border-indigo-900 shadow-sm">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-indigo-300">
                        <span>{isKa ? 'თვითღირებულება / კგ' : 'All-in Cost / KG'}</span>
                        <Calculator className="w-4 h-4 text-cyan-300" />
                    </div>
                    <p className="text-xl font-black text-white mt-2 tabular-nums">
                        {formatCurrency(erpSummary.allInCostPerKg)} <span className="text-[11px] font-bold text-indigo-300">/kg</span>
                    </p>
                    <p className="text-[10px] text-indigo-200 mt-1 tabular-nums">
                        {isKa ? 'მხოლოდ კრეფა:' : 'Harvest only:'} {formatCurrency(erpSummary.directHarvestCostPerKg)}/kg
                    </p>
                </div>

                <div className="bg-emerald-950 text-white p-4 rounded-2xl border border-emerald-900 shadow-sm">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        <span>{isKa ? 'საშუალო ფასი / კგ' : 'Avg Sale Price / KG'}</span>
                        <BuildingStorefrontIcon className="w-4 h-4 text-emerald-300" />
                    </div>
                    <p className="text-xl font-black text-white mt-2 tabular-nums">
                        {formatCurrency(erpSummary.avgPricePerKg)} <span className="text-[11px] font-bold text-emerald-300">/kg</span>
                    </p>
                    <p className={`text-[10px] mt-1 font-bold tabular-nums ${erpSummary.profitPerKg >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {isKa ? 'მოგება/კგ:' : 'Profit/kg:'} {erpSummary.profitPerKg >= 0 ? '+' : ''}{formatCurrency(erpSummary.profitPerKg)}
                    </p>
                </div>
            </div>

            {/* ERP Section Tabs */}
            <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs overflow-x-auto scrollbar-hide">
                {(
                    [
                        { id: 'overview', en: 'Overview & Timeline', ka: 'მიმოხილვა და დინამიკა' },
                        { id: 'harvest', en: 'Harvesting & Cost/KG', ka: 'კრეფა და თვითღირებულება/კგ' },
                        { id: 'modules', en: 'Field, Agronomy & Purchases', ka: 'საველე, აგრონომია, შესყიდვები' },
                        { id: 'payroll', en: 'Payroll (Individual & Total)', ka: 'ხელფასები (ცალ-ცალკე / ჯამური)' },
                        { id: 'indirect', en: `Indirect Expenses (${indirectAnalytics.rows.length})`, ka: `არაპირდაპირი ხარჯები (${indirectAnalytics.rows.length})` },
                    ] as const
                ).map(tab => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSubSection(tab.id)}
                        className={`px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                            subSection === tab.id
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                    >
                        {isKa ? tab.ka : tab.en}
                    </button>
                ))}
            </div>

            {/* ============================================================== */}
            {/* SUB-SECTION 1: OVERVIEW & MODULE COST STRUCTURE                */}
            {/* ============================================================== */}
            {subSection === 'overview' && (
                <div className="space-y-6">
                    {/* 6-Module Cost Breakdown Grid */}
                    <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs">
                        <div className="flex items-center justify-between mb-4">
                            <div>
                                <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                                    <Layers className="w-4 h-4 text-indigo-600" />
                                    {isKa ? 'ხარჯების განაწილება მოდულების მიხედვით' : 'Cross-Module Expense Breakdown'}
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {isKa ? 'დააჭირეთ ნებისმიერ მოდულს დეტალური ჩაშლის სანახავად' : 'Click any module card to inspect itemized expenses'}
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {moduleBreakdownCards.map(card => {
                                const pct = Math.min(100, Math.round((card.cost / maxModuleCost) * 100));
                                const shareOfTotal = erpSummary.totalExpenses > 0
                                    ? ((card.cost / erpSummary.totalExpenses) * 100).toFixed(1)
                                    : '0.0';
                                return (
                                    <button
                                        key={card.id}
                                        type="button"
                                        onClick={card.onClick}
                                        className="text-left p-4 rounded-2xl border border-slate-200 hover:border-indigo-300 hover:shadow-md transition-all bg-slate-50/40 hover:bg-white cursor-pointer group"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider ${card.badgeBg}`}>
                                                {card.icon}
                                                {card.label}
                                            </span>
                                            <span className="text-[11px] font-black text-slate-400 tabular-nums">{shareOfTotal}%</span>
                                        </div>
                                        <div className="text-xl font-black text-slate-900 mt-3 tabular-nums">
                                            {formatCurrency(card.cost)}
                                        </div>
                                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">{card.extra}</p>
                                        <div className="w-full h-1.5 bg-slate-200/70 rounded-full mt-3 overflow-hidden">
                                            <div className={`h-full rounded-full ${card.color} transition-all`} style={{ width: `${pct}%` }} />
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Period Timeline Breakdown Table */}
                    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
                        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                                    <ChartBarIcon className="w-4 h-4 text-indigo-600" />
                                    {isKa ? 'პერიოდული დინამიკა (ხარჯები, შემოსავალი და თვითღირებულება/კგ)' : 'Period-by-Period ERP Timeline'}
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {periodMode === 'season'
                                        ? (isKa ? 'თვეების მიხედვით ჩაშლა' : 'Grouped by month')
                                        : periodMode === 'month'
                                            ? (isKa ? 'კვირების მიხედვით ჩაშლა' : 'Grouped by week')
                                            : (isKa ? 'დღეების მიხედვით ჩაშლა' : 'Grouped by day')}
                                </p>
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'პერიოდი' : 'Period'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'კრეფა (კგ)' : 'Harvest KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'კრეფის ხარჯი' : 'Harvest'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'საველე' : 'Field Works'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'აგრონომია' : 'Agronomy'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'შესყიდვები' : 'Purchases'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'არაპირდაპირი' : 'Indirect'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'თვითღირ./კგ' : 'Cost/KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'შემოსავალი' : 'Revenue'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'წმინდა მოგება' : 'Net Profit'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {periodTimeline.length === 0 ? (
                                        <tr>
                                            <td colSpan={10} className="px-4 py-10 text-center text-slate-400 font-semibold">
                                                {isKa ? 'არჩეულ პერიოდში ფინანსური ან ოპერაციული ჩანაწერები არ არის.' : 'No financial or operational records in the selected period.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        periodTimeline.map(b => {
                                            const totalBExp = b.harvestCost + b.fieldCost + b.agronomyCost + b.purchaseCost + b.indirectCost;
                                            const costPerKg = b.kg > 0 ? totalBExp / b.kg : 0;
                                            const net = b.revenue - totalBExp;
                                            return (
                                                <tr key={b.key} className="hover:bg-slate-50/80 transition-colors">
                                                    <td className="px-4 py-3 font-black text-slate-900 whitespace-nowrap">{b.key}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-700">{b.kg.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(b.harvestCost)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(b.fieldCost)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(b.agronomyCost)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(b.purchaseCost)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums text-rose-600 font-semibold">{formatCurrency(b.indirectCost)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-black text-indigo-700">{b.kg > 0 ? formatCurrency(costPerKg) : '—'}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">{formatCurrency(b.revenue)}</td>
                                                    <td className={`px-4 py-3 text-right tabular-nums font-black ${net >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                                        {net >= 0 ? '+' : ''}{formatCurrency(net)}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-SECTION 2: HARVESTING & UNIT COST PER KG (BY CROP & EACH)  */}
            {/* ============================================================== */}
            {subSection === 'harvest' && (
                <div className="space-y-6">
                    {/* Per-Crop Unit Economics Table (e.g., Blueberry Cost/KG & Avg Price) */}
                    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
                        <div className="p-5 border-b border-slate-100">
                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                                <LeafIcon className="w-4 h-4 text-emerald-600" />
                                {isKa ? 'კულტურების თვითღირებულება და საშუალო გასაყიდი ფასი (1 კგ-ზე)' : 'Crop Unit Economics — Cost per KG vs Average Selling Price'}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                {isKa
                                    ? 'სრული თვითღირებულება მოიცავს კრეფის პირდაპირ ხარჯს + წონის მიხედვით განაწილებულ საველე, აგრონომიულ და არაპირდაპირ ხარჯებს.'
                                    : 'All-in cost/kg includes direct harvest costs plus weight-allocated field works, agronomy, and indirect overhead.'}
                            </p>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'კულტურა / ჯიში' : 'Crop / Variety'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'სესიები' : 'Sessions'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'დაკრეფილი (კგ)' : 'Picked KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'კრეფის ხარჯი' : 'Direct Harvest Cost'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'კრეფა / კგ' : 'Harvest / KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'სრული თვითღირ. / კგ' : 'All-in Cost / KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'საშუალო ფასი / კგ' : 'Avg Price / KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'შემოსავალი' : 'Revenue'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'მოგება / კგ' : 'Profit / KG'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {harvestAnalytics.crops.length === 0 ? (
                                        <tr>
                                            <td colSpan={9} className="px-4 py-8 text-center text-slate-400 font-semibold">
                                                {isKa ? 'არჩეულ პერიოდში კრეფის ჩანაწერები არ მოიძებნა.' : 'No harvest records found in the selected period.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        harvestAnalytics.crops.map(c => {
                                            const sharedPool = Math.max(0, erpSummary.totalExpenses - harvestAnalytics.totalHarvestCost);
                                            const weightShare = harvestAnalytics.totalWeightKg > 0 ? c.weightKg / harvestAnalytics.totalWeightKg : 0;
                                            const allocatedShared = sharedPool * weightShare;
                                            const directPerKg = c.weightKg > 0 ? c.directCost / c.weightKg : 0;
                                            const allInPerKg = c.weightKg > 0 ? (c.directCost + allocatedShared) / c.weightKg : 0;
                                            const avgPrice = c.soldKg > 0 ? c.revenue / c.soldKg : (c.weightKg > 0 && c.revenue > 0 ? c.revenue / c.weightKg : 0);
                                            const profitPerKg = avgPrice > 0 ? avgPrice - allInPerKg : 0;
                                            return (
                                                <tr key={c.crop} className="hover:bg-slate-50/80">
                                                    <td className="px-4 py-3 font-black text-slate-900">{c.crop}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums">{c.sessionsCount}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-bold">{c.weightKg.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg</td>
                                                    <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(c.directCost)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">{formatCurrency(directPerKg)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-black text-indigo-700">{formatCurrency(allInPerKg)}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-black text-emerald-700">{avgPrice > 0 ? formatCurrency(avgPrice) : '—'}</td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">{formatCurrency(c.revenue)}</td>
                                                    <td className={`px-4 py-3 text-right tabular-nums font-black ${profitPerKg >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                                        {avgPrice > 0 ? `${profitPerKg >= 0 ? '+' : ''}${formatCurrency(profitPerKg)}` : '—'}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Individual Harvest Sessions Table (ასთითაოდ) */}
                    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
                        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                                    <TractorIcon className="w-4 h-4 text-indigo-600" />
                                    {isKa ? 'თითოეული კრეფის სესია (ასთითაოდ)' : 'Individual Harvest Sessions Breakdown'}
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {isKa ? 'მკრეფავების, შეფუთვის, ტრანსპორტის ხარჯი და სესიის შემოსავალი' : 'Picker wages, packaging, transport OPEX, unit cost, and session revenue'}
                                </p>
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'თარიღი' : 'Date'}</th>
                                        <th className="px-4 py-3">{isKa ? 'სესია / კულტურა' : 'Session / Crop'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'წონა (კგ)' : 'Net KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'მკრეფავები' : 'Pickers'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'ტარა / ტრანსპ.' : 'Pack / Fleet'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'სულ ხარჯი' : 'Total Cost'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'ხარჯი / კგ' : 'Cost / KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'ფასი / კგ' : 'Price / KG'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'შემოსავალი' : 'Revenue'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'შედეგი' : 'Net'}</th>
                                        {onOpenSettlement && <th className="px-4 py-3 text-right">{isKa ? 'ქმედება' : 'Action'}</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {harvestAnalytics.sessions.length === 0 ? (
                                        <tr>
                                            <td colSpan={onOpenSettlement ? 11 : 10} className="px-4 py-8 text-center text-slate-400 font-semibold">
                                                {isKa ? 'ამ პერიოდში კრეფის სესიები არ არის.' : 'No harvest sessions in this period.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        harvestAnalytics.sessions.map(s => (
                                            <tr key={s.id} className="hover:bg-slate-50/80">
                                                <td className="px-4 py-3 whitespace-nowrap font-semibold text-slate-600">{s.date ? s.date.slice(0, 10) : '—'}</td>
                                                <td className="px-4 py-3">
                                                    <div className="font-black text-slate-900">{s.name}</div>
                                                    <div className="text-[10px] font-bold text-emerald-700">{s.cropLabel}</div>
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums font-bold">{s.weightKg.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(s.pickerCost)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(s.packagingCost + s.vehicleCost + s.otherOpex)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-900">{formatCurrency(s.totalCost)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-black text-indigo-700">{formatCurrency(s.directCostPerKg)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">{s.avgPricePerKg > 0 ? formatCurrency(s.avgPricePerKg) : '—'}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-700">{formatCurrency(s.revenue)}</td>
                                                <td className={`px-4 py-3 text-right tabular-nums font-black ${s.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                                    {s.netProfit >= 0 ? '+' : ''}{formatCurrency(s.netProfit)}
                                                </td>
                                                {onOpenSettlement && (
                                                    <td className="px-4 py-3 text-right">
                                                        {s.hasVaultItem ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => onOpenSettlement(s.id)}
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 hover:bg-indigo-600 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer"
                                                            >
                                                                <SparklesIcon className="w-3 h-3" />
                                                                {isKa ? 'ანგარიშსწ.' : 'Settle'}
                                                            </button>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400">{s.status}</span>
                                                        )}
                                                    </td>
                                                )}
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-SECTION 3: FIELD WORKS, AGRONOMY & PURCHASES DRILLDOWN     */}
            {/* ============================================================== */}
            {subSection === 'modules' && (
                <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
                    <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setModuleDrilldown('field')}
                                className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer ${moduleDrilldown === 'field' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                            >
                                {isKa ? 'საველე სამუშაოები' : 'Field Works'} ({formatCurrency(fieldWorksAnalytics.totalCost)})
                            </button>
                            <button
                                type="button"
                                onClick={() => setModuleDrilldown('agronomy')}
                                className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer ${moduleDrilldown === 'agronomy' ? 'bg-teal-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                            >
                                {isKa ? 'აგრონომია' : 'Agronomy'} ({formatCurrency(agronomyAnalytics.totalCost)})
                            </button>
                            <button
                                type="button"
                                onClick={() => setModuleDrilldown('purchases')}
                                className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer ${moduleDrilldown === 'purchases' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                            >
                                {isKa ? 'შესყიდვები' : 'Purchases'} ({formatCurrency(purchasesAnalytics.totalCost)})
                            </button>
                        </div>
                    </div>

                    {moduleDrilldown === 'field' && (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'თარიღი' : 'Date'}</th>
                                        <th className="px-4 py-3">{isKa ? 'სამუშაო' : 'Operation'}</th>
                                        <th className="px-4 py-3">{isKa ? 'ტიპი' : 'Type'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'მუშახელი' : 'Labor'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'მასალები' : 'Materials'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'ტექნიკა' : 'Machinery'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'ჯამი' : 'Total Cost'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {fieldWorksAnalytics.rows.length === 0 ? (
                                        <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400 font-semibold">{isKa ? 'საველე სამუშაოების ხარჯები არ მოიძებნა.' : 'No field work costs found in this period.'}</td></tr>
                                    ) : (
                                        fieldWorksAnalytics.rows.map(r => (
                                            <tr key={r.id} className="hover:bg-slate-50/80">
                                                <td className="px-4 py-3 whitespace-nowrap text-slate-600">{r.date?.slice(0, 10) || '—'}</td>
                                                <td className="px-4 py-3 font-bold text-slate-900">{r.workName}</td>
                                                <td className="px-4 py-3 text-slate-500">{r.taskType}</td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(r.laborCost)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(r.materialCost)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(r.vehicleCost)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-black text-slate-900">{formatCurrency(r.totalCost)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {moduleDrilldown === 'agronomy' && (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'თარიღი' : 'Date'}</th>
                                        <th className="px-4 py-3">{isKa ? 'გეგმა / მასალა' : 'Plan / Material'}</th>
                                        <th className="px-4 py-3">{isKa ? 'დანიშნულება' : 'Purpose'}</th>
                                        <th className="px-4 py-3">{isKa ? 'წყარო' : 'Source'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'წყალი (ლ)' : 'Water (L)'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'ხარჯი' : 'Cost'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {agronomyAnalytics.rows.length === 0 ? (
                                        <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 font-semibold">{isKa ? 'აგრონომიული ხარჯები არ მოიძებნა.' : 'No agronomy expenses found in this period.'}</td></tr>
                                    ) : (
                                        agronomyAnalytics.rows.map(r => (
                                            <tr key={r.id} className="hover:bg-slate-50/80">
                                                <td className="px-4 py-3 whitespace-nowrap text-slate-600">{r.date?.slice(0, 10) || '—'}</td>
                                                <td className="px-4 py-3 font-bold text-slate-900">{r.name}</td>
                                                <td className="px-4 py-3 text-slate-500">{r.purpose}</td>
                                                <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 font-bold text-[10px]">{r.source}</span></td>
                                                <td className="px-4 py-3 text-right tabular-nums">{r.waterLiters > 0 ? r.waterLiters.toLocaleString() : '—'}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-black text-slate-900">{formatCurrency(r.cost)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {moduleDrilldown === 'purchases' && (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'თარიღი' : 'Date'}</th>
                                        <th className="px-4 py-3">{isKa ? 'მომწოდებელი' : 'Supplier'}</th>
                                        <th className="px-4 py-3">{isKa ? 'დოკუმენტი' : 'Document Type'}</th>
                                        <th className="px-4 py-3">{isKa ? 'სტატუსი' : 'Status'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'პოზიციები' : 'Items'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'ჯამური თანხა' : 'Total Cost'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {purchasesAnalytics.rows.length === 0 ? (
                                        <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 font-semibold">{isKa ? 'შესყიდვების ჩანაწერები არ მოიძებნა.' : 'No purchase records found in this period.'}</td></tr>
                                    ) : (
                                        purchasesAnalytics.rows.map(r => (
                                            <tr key={r.id} className="hover:bg-slate-50/80">
                                                <td className="px-4 py-3 whitespace-nowrap text-slate-600">{r.date?.slice(0, 10) || '—'}</td>
                                                <td className="px-4 py-3 font-bold text-slate-900">{r.supplier}</td>
                                                <td className="px-4 py-3 text-slate-500">{r.documentType}</td>
                                                <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bold text-[10px]">{r.status}</span></td>
                                                <td className="px-4 py-3 text-right tabular-nums">{r.itemsCount}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-black text-slate-900">{formatCurrency(r.totalCost)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-SECTION 4: PAYROLL (INDIVIDUAL & GRAND TOTAL)              */}
            {/* ============================================================== */}
            {subSection === 'payroll' && (
                <div className="space-y-4">
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                        <div className="bg-indigo-600 text-white p-4 rounded-2xl shadow-sm">
                            <div className="text-[10px] font-black uppercase tracking-wider text-indigo-200">{isKa ? 'ჯამური ხელფასები' : 'Grand Total Payroll'}</div>
                            <div className="text-xl font-black mt-1 tabular-nums">{formatCurrency(payrollAnalytics.grandTotalPayroll)}</div>
                        </div>
                        <div className="bg-white p-4 rounded-2xl border border-slate-200">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{isKa ? 'კრეფის ანაზღაურება' : 'Harvest Wages'}</div>
                            <div className="text-lg font-black text-slate-900 mt-1 tabular-nums">{formatCurrency(payrollAnalytics.totalHarvestPayroll)}</div>
                        </div>
                        <div className="bg-white p-4 rounded-2xl border border-slate-200">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{isKa ? 'საველე სამუშაოები' : 'Field Task Wages'}</div>
                            <div className="text-lg font-black text-slate-900 mt-1 tabular-nums">{formatCurrency(payrollAnalytics.totalFieldPayroll)}</div>
                        </div>
                        <div className="bg-white p-4 rounded-2xl border border-slate-200">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{isKa ? 'ყოველდღიური დასწრება' : 'Attendance Base'}</div>
                            <div className="text-lg font-black text-slate-900 mt-1 tabular-nums">{formatCurrency(payrollAnalytics.totalAttendancePayroll)}</div>
                        </div>
                        <div className="bg-white p-4 rounded-2xl border border-slate-200">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{isKa ? 'ბუღალტერიით გაცემული' : 'Accounting Paid'}</div>
                            <div className="text-lg font-black text-emerald-700 mt-1 tabular-nums">{formatCurrency(payrollAnalytics.totalAccountingPaid)}</div>
                        </div>
                    </div>

                    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
                        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                                <UsersIcon className="w-4 h-4 text-indigo-600" />
                                {isKa ? 'თანამშრომელთა ხელფასები (ცალ-ცალკე)' : 'Individual Employee Payroll Breakdown'}
                            </h3>
                            <div className="relative w-full sm:w-64">
                                <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={payrollSearch}
                                    onChange={e => setPayrollSearch(e.target.value)}
                                    placeholder={isKa ? 'თანამშრომლის ძებნა...' : 'Search employee...'}
                                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'თანამშრომელი' : 'Employee'}</th>
                                        <th className="px-4 py-3">{isKa ? 'ტარიფი' : 'Rate'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'დაკრეფილი კგ / დღე' : 'Picked KG / Days'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'კრეფა' : 'Harvest Pay'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'საველე' : 'Task Pay'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'დასწრება' : 'Attendance'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'გაცემული' : 'Paid (Acct)'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'სულ ჯამი' : 'Total Earned'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredPayrollRows.length === 0 ? (
                                        <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400 font-semibold">{isKa ? 'თანამშრომლები ვერ მოიძებნა.' : 'No employees found.'}</td></tr>
                                    ) : (
                                        filteredPayrollRows.map(r => (
                                            <tr key={r.id} className="hover:bg-slate-50/80">
                                                <td className="px-4 py-3">
                                                    <div className="font-black text-slate-900">{r.name}</div>
                                                    <div className="text-[10px] text-slate-400 font-bold">{r.role}</div>
                                                </td>
                                                <td className="px-4 py-3 text-slate-600">{r.paymentType} · {formatCurrency(r.paymentRate)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                                                    {r.pickedKg > 0 ? `${r.pickedKg.toFixed(1)} kg` : '—'} / {r.daysWorked}d
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(r.harvestPay)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(r.fieldPay)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(r.attendancePay)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-semibold">{formatCurrency(r.accountingPaid)}</td>
                                                <td className="px-4 py-3 text-right tabular-nums font-black text-indigo-700">{formatCurrency(r.totalEarned)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                                {filteredPayrollRows.length > 0 && (
                                    <tfoot>
                                        <tr className="bg-slate-900 text-white font-black">
                                            <td colSpan={3} className="px-4 py-3 uppercase text-[10px] tracking-wider">{isKa ? 'სულ ჯამი' : 'Grand Total'}</td>
                                            <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(payrollAnalytics.totalHarvestPayroll)}</td>
                                            <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(payrollAnalytics.totalFieldPayroll)}</td>
                                            <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(payrollAnalytics.totalAttendancePayroll)}</td>
                                            <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(payrollAnalytics.totalAccountingPaid)}</td>
                                            <td className="px-4 py-3 text-right tabular-nums text-cyan-300">{formatCurrency(payrollAnalytics.grandTotalPayroll)}</td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* ============================================================== */}
            {/* SUB-SECTION 5: INDIRECT / OVERHEAD EXPENSES MANAGEMENT         */}
            {/* ============================================================== */}
            {subSection === 'indirect' && (
                <div className="space-y-5">
                    <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                            <div>
                                <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                                    <Receipt className="w-4 h-4 text-rose-600" />
                                    {isKa ? 'არაპირდაპირი ხარჯები (Overhead)' : 'Indirect Overhead Expenses'}
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {isKa
                                        ? 'დაამატეთ ელექტროენერგიის, იჯარის, სამაცივრის, საწვავის, გადასახადების ან სხვა არაპირდაპირი ხარჯი — ავტომატურად აისახება თვითღირებულებაში.'
                                        : 'Add utilities, rent, cold storage, fuel, taxes, or admin overhead — automatically included in All-in Cost/KG and Net Profit.'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowAddIndirectForm(v => !v)}
                                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                            >
                                <PlusIcon className="w-3.5 h-3.5" />
                                <span>{showAddIndirectForm ? (isKa ? 'დახურვა' : 'Close Form') : (isKa ? 'ხარჯის დამატება' : 'Add Indirect Expense')}</span>
                            </button>
                        </div>

                        {showAddIndirectForm && (
                            <form onSubmit={handleAddIndirectExpense} className="mb-6 p-4 sm:p-5 rounded-2xl bg-rose-50/50 border border-rose-200 space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                                            {isKa ? 'ხარჯის დასახელება *' : 'Expense Title *'}
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            value={indirectTitle}
                                            onChange={e => setIndirectTitle(e.target.value)}
                                            placeholder={isKa ? 'მაგ. სამაცივრე ელექტროენერგია' : 'e.g. Cold storage electricity'}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-rose-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                                            {isKa ? 'კატეგორია' : 'Category'}
                                        </label>
                                        <select
                                            value={indirectCategory}
                                            onChange={e => setIndirectCategory(e.target.value)}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-rose-500"
                                        >
                                            {INDIRECT_CATEGORIES.map(c => (
                                                <option key={c.key} value={c.key}>{isKa ? c.ka : c.en}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                                            {isKa ? 'თანხა *' : 'Amount *'}
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            required
                                            value={indirectAmount}
                                            onChange={e => setIndirectAmount(e.target.value)}
                                            placeholder="0.00"
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold outline-none focus:ring-2 focus:ring-rose-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                                            {isKa ? 'თარიღი' : 'Date'}
                                        </label>
                                        <input
                                            type="date"
                                            value={indirectDate}
                                            onChange={e => setIndirectDate(e.target.value)}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-rose-500"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                                            {isKa ? 'პერიოდულობა' : 'Frequency'}
                                        </label>
                                        <select
                                            value={indirectFrequency}
                                            onChange={e => setIndirectFrequency(e.target.value as any)}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-rose-500"
                                        >
                                            <option value="one_time">{isKa ? 'ერთჯერადი' : 'One-time'}</option>
                                            <option value="monthly">{isKa ? 'თვიური' : 'Monthly'}</option>
                                            <option value="seasonal">{isKa ? 'სეზონური' : 'Seasonal'}</option>
                                        </select>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                                            {isKa ? 'შენიშვნა (არასავალდებულო)' : 'Notes (Optional)'}
                                        </label>
                                        <input
                                            type="text"
                                            value={indirectNotes}
                                            onChange={e => setIndirectNotes(e.target.value)}
                                            placeholder={isKa ? 'დამატებითი დეტალები, ქვითრის ნომერი...' : 'Additional details, invoice ref...'}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-rose-500"
                                        />
                                    </div>
                                </div>
                                <div className="flex justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowAddIndirectForm(false)}
                                        className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                                    >
                                        {isKa ? 'გაუქმება' : 'Cancel'}
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider shadow-sm cursor-pointer"
                                    >
                                        {isKa ? 'შენახვა ERP-ში' : 'Save to ERP'}
                                    </button>
                                </div>
                            </form>
                        )}

                        {/* Category Summary Chips */}
                        {indirectAnalytics.byCategory.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-4">
                                {indirectAnalytics.byCategory.map(([cat, amt]) => {
                                    const meta = INDIRECT_CATEGORIES.find(c => c.key === cat);
                                    return (
                                        <div key={cat} className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs flex items-center gap-2">
                                            <span className="font-bold text-slate-600">{meta ? (isKa ? meta.ka : meta.en) : cat}</span>
                                            <span className="font-black text-rose-600 tabular-nums">{formatCurrency(amt)}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Indirect Ledger Table */}
                        <div className="overflow-x-auto border border-slate-100 rounded-2xl">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                        <th className="px-4 py-3">{isKa ? 'თარიღი' : 'Date'}</th>
                                        <th className="px-4 py-3">{isKa ? 'აღწერა' : 'Description'}</th>
                                        <th className="px-4 py-3">{isKa ? 'კატეგორია' : 'Category'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'თანხა' : 'Amount'}</th>
                                        <th className="px-4 py-3 text-right">{isKa ? 'წაშლა' : 'Action'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {indirectAnalytics.rows.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="px-4 py-8 text-center text-slate-400 font-semibold">
                                                {isKa ? 'არაპირდაპირი ხარჯები ჯერ არ არის დამატებული. დააჭირეთ „ხარჯის დამატება“.' : 'No indirect expenses recorded yet. Click "Add Indirect Expense" above.'}
                                            </td>
                                        </tr>
                                    ) : (
                                        indirectAnalytics.rows.map(tx => {
                                            const rawCat = toSafeText(tx.category, 'Other Indirect').replace(/^Indirect Expense:\s*/i, '');
                                            const meta = INDIRECT_CATEGORIES.find(c => c.key === rawCat);
                                            return (
                                                <tr key={tx.id} className="hover:bg-slate-50/80">
                                                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{toSafeDateString(tx.date).slice(0, 10) || '—'}</td>
                                                    <td className="px-4 py-3 font-bold text-slate-900">{toSafeText(tx.description, '—')}</td>
                                                    <td className="px-4 py-3">
                                                        <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-bold text-[10px]">
                                                            {meta ? (isKa ? meta.ka : meta.en) : rawCat}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3 text-right tabular-nums font-black text-rose-600">{formatCurrency(Number(tx.amount || 0))}</td>
                                                    <td className="px-4 py-3 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteIndirectExpense(tx.id)}
                                                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                                            title={isKa ? 'წაშლა' : 'Delete'}
                                                        >
                                                            <TrashIcon className="w-3.5 h-3.5" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                                {indirectAnalytics.rows.length > 0 && (
                                    <tfoot>
                                        <tr className="bg-slate-50 border-t border-slate-200 font-black">
                                            <td colSpan={3} className="px-4 py-3 uppercase text-[10px] tracking-wider text-slate-600">
                                                {isKa ? 'არაპირდაპირი ხარჯების ჯამი' : 'Total Indirect Expenses'}
                                            </td>
                                            <td className="px-4 py-3 text-right tabular-nums text-rose-600">{formatCurrency(indirectAnalytics.totalCost)}</td>
                                            <td />
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ErpAuditControlView;
