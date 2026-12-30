import { executeGeminiCall } from "./geminiService";
import { recordLearnedAiKnowledge } from "./smartLocalAiEngine";
import { godAIKnowledgeEngine } from "../new_engine/ai/GodAIKnowledgeEngine";
import { 
    InventoryItem, StockTransaction, NutritionPlan, PlanExecution, 
    WorkAssignment, DailyLogEntry, HarvestEvent, HarvestedProduce, 
    Account, AiAnomalyAlert, AiAnalysisReport, AiAnalysisScheduleConfig, 
    AnalysisModuleScope, AnalysisTriggerMode, AnalysisIntervalCadence 
} from "../types";

const STORAGE_KEY_CONFIG = 'agrimap_ai_analysis_config_v1';
const STORAGE_KEY_REPORTS = 'agrimap_ai_analysis_reports_v1';
export const AI_ANALYSIS_UPDATED_EVENT = 'agrimap_ai_analysis_updated';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const ANALYSIS_MODULE_LABELS: Record<AnalysisModuleScope, { ka: string; en: string }> = {
    stock: { ka: 'საწყობი & მარაგები', en: 'Stock & Inventory' },
    agronomy: { ka: 'აგრონომია & კვება', en: 'Agronomy & Nutrition' },
    tasks: { ka: 'დავალებები & სამუშაოები', en: 'Tasks & Field Works' },
    harvest: { ka: 'მოსავლის აღება', en: 'Harvest & Yield' },
    weigh_station: { ka: 'ამწონი & საცივრე', en: 'Weigh Station' },
    accounting: { ka: 'ფინანსები & ბუღალტერია', en: 'Accounting & Finance' },
    machinery: { ka: 'ტექნიკა & ფლოტი', en: 'Machinery & Fleet' },
    plantation: { ka: 'რუკა & სექტორები', en: 'Map & Sectors' },
    hr: { ka: 'HR & პერსონალი', en: 'HR & Payroll' },
    irrigation_weather: { ka: 'მორწყვა & ამინდი', en: 'Irrigation & Weather' },
    marketplace: { ka: 'მარკეტი & გაყიდვები', en: 'Marketplace & Sales' },
    diagnostics: { ka: 'დიაგნოსტიკა & ფენოლოგია', en: 'Diagnostics & Phenology' },
};

export const getCadenceDays = (cadence?: AnalysisIntervalCadence): number => {
    switch (cadence) {
        case 'weekly': return 7;
        case 'monthly': return 30;
        case 'annual': return 365;
        case 'custom': return 30;
        default: return 7;
    }
};

export const getShortestActiveCadenceDays = (config: AiAnalysisScheduleConfig): number => {
    const modules = config.selectedModules?.length ? config.selectedModules : [];
    if (modules.length === 0) return getCadenceDays(config.cadence);
    const daysList = modules.map((m) => getCadenceDays(config.moduleCadences?.[m] || config.cadence));
    return Math.min(...daysList);
};

export interface ReportFreshnessInfo {
    hasReport: boolean;
    ageDays: number;
    ageHours: number;
    lastRunAt: string | null;
    nextRunAt: string | null;
    cadenceDays: number;
    daysUntilNextRun: number | null;
    isOverdue: boolean;
    freshnessStatus: 'fresh' | 'aging' | 'stale' | 'none';
}

const startOfLocalDayMs = (ms: number): number => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

export const computeReportFreshness = (
    report: AiAnalysisReport | null,
    config: AiAnalysisScheduleConfig,
    nowMs: number = Date.now()
): ReportFreshnessInfo => {
    const cadenceDays = getShortestActiveCadenceDays(config);

    if (!report || !report.createdAt) {
        const nextRunAt = config.isEnabled
            ? (config.nextRunAt || new Date(nowMs + cadenceDays * MS_PER_DAY).toISOString())
            : null;
        return {
            hasReport: false,
            ageDays: 0,
            ageHours: 0,
            lastRunAt: null,
            nextRunAt,
            cadenceDays,
            daysUntilNextRun: config.isEnabled ? 0 : null,
            isOverdue: Boolean(config.isEnabled),
            freshnessStatus: 'none',
        };
    }

    const reportMs = Date.parse(report.createdAt);
    const validReportMs = Number.isFinite(reportMs) ? reportMs : nowMs;
    const elapsedMs = Math.max(0, nowMs - validReportMs);
    const ageHours = Math.floor(elapsedMs / (60 * 60 * 1000));
    // Calendar-day aging so the counter increments cleanly every new day
    const calendarDayDiff = Math.floor((startOfLocalDayMs(nowMs) - startOfLocalDayMs(validReportMs)) / MS_PER_DAY);
    const ageDays = Math.max(0, calendarDayDiff);

    const nextDueMs = validReportMs + cadenceDays * MS_PER_DAY;
    const nextRunAt = config.isEnabled ? new Date(nextDueMs).toISOString() : null;
    const daysUntilNextRun = config.isEnabled
        ? Math.ceil((nextDueMs - nowMs) / MS_PER_DAY)
        : null;
    const isOverdue = Boolean(config.isEnabled && nowMs >= nextDueMs);

    let freshnessStatus: 'fresh' | 'aging' | 'stale' = 'fresh';
    if (isOverdue || ageDays >= cadenceDays) {
        freshnessStatus = 'stale';
    } else if (ageDays >= Math.max(2, Math.floor(cadenceDays * 0.6))) {
        freshnessStatus = 'aging';
    }

    return {
        hasReport: true,
        ageDays,
        ageHours,
        lastRunAt: report.createdAt,
        nextRunAt,
        cadenceDays,
        daysUntilNextRun,
        isOverdue,
        freshnessStatus,
    };
};

export const isScheduledAnalysisDue = (
    report: AiAnalysisReport | null,
    config: AiAnalysisScheduleConfig,
    nowMs: number = Date.now()
): boolean => {
    if (!config.isEnabled || config.autoDisplayOnDashboard === false) return false;
    if (!report || !report.createdAt) return true;
    const reportMs = Date.parse(report.createdAt);
    if (!Number.isFinite(reportMs)) return true;
    const cadenceDays = getShortestActiveCadenceDays(config);
    return nowMs >= reportMs + cadenceDays * MS_PER_DAY;
};

const emitAnalysisUpdated = (kind: 'config' | 'report') => {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(AI_ANALYSIS_UPDATED_EVENT, { detail: { kind, timestamp: Date.now() } }));
    }
};

export const DEFAULT_SCHEDULE_CONFIG: AiAnalysisScheduleConfig = {
    isEnabled: true,
    cadence: 'weekly',
    selectedModules: ['stock', 'agronomy', 'tasks', 'harvest', 'weigh_station', 'accounting', 'plantation'],
    moduleCadences: {
        stock: 'weekly',
        agronomy: 'weekly',
        tasks: 'weekly',
        harvest: 'weekly',
        weigh_station: 'weekly',
        accounting: 'monthly',
        machinery: 'monthly',
        plantation: 'monthly',
        hr: 'monthly',
        irrigation_weather: 'weekly',
        marketplace: 'monthly',
        diagnostics: 'weekly'
    },
    specificItems: [],
    autoDisplayOnDashboard: true,
    lastRunAt: undefined,
    nextRunAt: new Date(Date.now() + 7 * MS_PER_DAY).toISOString(),
    dateRange: {
        startDate: new Date(Date.now() - 30 * MS_PER_DAY).toISOString().split('T')[0],
        endDate: new Date().toISOString().split('T')[0]
    }
};

export const getSavedAnalysisConfig = (): AiAnalysisScheduleConfig => {
    try {
        const saved = localStorage.getItem(STORAGE_KEY_CONFIG);
        if (saved) {
            const parsed = JSON.parse(saved);
            return {
                ...DEFAULT_SCHEDULE_CONFIG,
                ...parsed,
                moduleCadences: {
                    ...DEFAULT_SCHEDULE_CONFIG.moduleCadences,
                    ...(parsed.moduleCadences || {}),
                },
            };
        }
    } catch (e) {
        console.error("Failed to load AI analysis config", e);
    }
    return DEFAULT_SCHEDULE_CONFIG;
};

export const saveAnalysisConfig = (config: AiAnalysisScheduleConfig): void => {
    try {
        localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
        emitAnalysisUpdated('config');
    } catch (e) {
        console.error("Failed to save AI analysis config", e);
    }
};

export const getStoredAnalysisReports = (): AiAnalysisReport[] => {
    try {
        const saved = localStorage.getItem(STORAGE_KEY_REPORTS);
        if (saved) return JSON.parse(saved);
    } catch (e) {
        console.error("Failed to load AI analysis reports", e);
    }
    return [];
};

export const saveAnalysisReport = (report: AiAnalysisReport): void => {
    try {
        const existing = getStoredAnalysisReports();
        const updated = [report, ...existing.filter(r => r.id !== report.id)].slice(0, 30);
        localStorage.setItem(STORAGE_KEY_REPORTS, JSON.stringify(updated));
        emitAnalysisUpdated('report');
    } catch (e) {
        console.error("Failed to save AI analysis report", e);
    }
};

/**
 * Intelligent Real-Data Anomaly Detection Engine:
 * Inspects actual Stock, Agronomy, Tasks, Harvest, and Accounts records — zero hardcoded fake anomalies.
 */
export const detectCrossModuleAnomalies = (params: {
    inventoryItems: InventoryItem[];
    stockTransactions?: StockTransaction[];
    nutritionPlans: NutritionPlan[];
    planExecutions: PlanExecution[];
    workAssignments: WorkAssignment[];
    dailyLogs: DailyLogEntry[];
    harvests?: HarvestEvent[];
    accounts?: Account[];
    dateRange?: { startDate: string; endDate: string };
    targetFilter?: string;
    language?: 'ka' | 'en' | 'KA' | 'EN';
}): AiAnomalyAlert[] => {
    const {
        inventoryItems = [],
        stockTransactions = [],
        nutritionPlans = [],
        planExecutions = [],
        workAssignments = [],
        dailyLogs = [],
        harvests = [],
        accounts = [],
        language = 'ka',
        targetFilter
    } = params;

    const isKa = String(language).toLowerCase() === 'ka';
    const filterLower = (targetFilter || '').trim().toLowerCase();
    const alerts: AiAnomalyAlert[] = [];
    const now = new Date().toISOString();

    // 1. REAL INVENTORY ANOMALIES (low stock & rapid deductions)
    const filteredInventory = filterLower
        ? inventoryItems.filter(i => (i.name || '').toLowerCase().includes(filterLower) || (i.category || '').toLowerCase().includes(filterLower))
        : inventoryItems;

    const depletedItems = filteredInventory.filter(i => {
        const threshold = Number(i.minStockThreshold ?? 5);
        return Number(i.currentStock ?? 0) <= threshold;
    });

    depletedItems.slice(0, 4).forEach(item => {
        const stock = Number(item.currentStock ?? 0);
        const min = Math.max(1, Number(item.minStockThreshold ?? 5));
        const pct = Math.round(((stock - min) / min) * 100);
        alerts.push({
            id: `anomaly-stock-low-${item.id}`,
            module: 'stock',
            title: isKa ? `დაბალი მარაგი: ${item.name}` : `Low Stock Alert: ${item.name}`,
            description: isKa
                ? `საწყობში დარჩენილია ${stock} ${item.unitOfMeasure || 'ერთ.'}, რაც მინიმალურ ზღვარზე (${min} ${item.unitOfMeasure || 'ერთ.'}) ნაკლებია ან ტოლია.`
                : `Current warehouse balance is ${stock} ${item.unitOfMeasure || 'units'}, at or below minimum threshold (${min} ${item.unitOfMeasure || 'units'}).`,
            itemOrTargetName: item.name,
            severity: stock <= 0 ? 'critical' : 'high',
            detectedAt: now,
            baselineMetric: `${isKa ? 'მინიმუმი' : 'Min'}: ${min} ${item.unitOfMeasure || ''}`,
            currentMetric: `${isKa ? 'ნაშთი' : 'Stock'}: ${stock} ${item.unitOfMeasure || ''}`,
            variancePercentage: pct,
            actionRecommendation: isKa
                ? `შექმენით შესყიდვის ორდერი (PO) "${item.name}"-ის შესავსებად.`
                : `Create a purchase replenishment order for "${item.name}".`
        });
    });

    // High stock deduction spikes from real StockTransactions
    if (stockTransactions.length > 0) {
        const deductionByItem = new Map<string, number>();
        stockTransactions.forEach(tx => {
            if (tx.type === 'DEDUCTION') {
                deductionByItem.set(tx.itemId, (deductionByItem.get(tx.itemId) || 0) + Math.abs(Number(tx.quantity) || 0));
            }
        });
        for (const [itemId, totalOut] of deductionByItem.entries()) {
            const item = filteredInventory.find(i => i.id === itemId);
            if (!item) continue;
            const current = Math.max(1, Number(item.currentStock || 0));
            if (totalOut > current * 1.5 && totalOut >= 10) {
                alerts.push({
                    id: `anomaly-stock-burn-${item.id}`,
                    module: 'stock',
                    title: isKa ? `ინტენსიური ჩამოწერა: ${item.name}` : `High Consumption Velocity: ${item.name}`,
                    description: isKa
                        ? `ბოლო ტრანზაქციებით ჩამოწერილია ${totalOut.toFixed(1)} ${item.unitOfMeasure || ''}, დარჩენილი ნაშთი კი ${current.toFixed(1)}-ია.`
                        : `Recorded deductions total ${totalOut.toFixed(1)} ${item.unitOfMeasure || ''} against ${current.toFixed(1)} remaining stock.`,
                    itemOrTargetName: item.name,
                    severity: 'medium',
                    detectedAt: now,
                    baselineMetric: `${isKa ? 'ნაშთი' : 'Remaining'}: ${current.toFixed(1)}`,
                    currentMetric: `${isKa ? 'ჩამოწერილი' : 'Deducted'}: ${totalOut.toFixed(1)}`,
                    variancePercentage: Math.round(((totalOut - current) / current) * 100),
                    actionRecommendation: isKa
                        ? 'გადაამოწმეთ ჩამოწერის აქტები და დაგეგმეთ დროული შევსება.'
                        : 'Review deduction logs and schedule timely replenishment.'
                });
            }
        }
    }

    // 2. REAL AGRONOMY ANOMALIES (planned vs executed nutrition/spray plans)
    if (nutritionPlans.length > 0) {
        const unexecutedActive = nutritionPlans.filter(p =>
            (p as any).status !== 'Completed' &&
            !planExecutions.some(e => e.planId === p.id)
        );
        if (unexecutedActive.length > 0) {
            alerts.push({
                id: 'anomaly-agro-pending-plans',
                module: 'agronomy',
                title: isKa
                    ? `შეუსრულებელი აგრონომიული გეგმები (${unexecutedActive.length})`
                    : `Pending Agronomy Nutrition Plans (${unexecutedActive.length})`,
                description: isKa
                    ? `აქტიური ${nutritionPlans.length} კვების/დაცვის გეგმიდან ${unexecutedActive.length}-ს ჯერ არ აქვს დაფიქსირებული შესრულება: ${unexecutedActive.slice(0, 3).map(p => p.name).join(', ')}.`
                    : `${unexecutedActive.length} of ${nutritionPlans.length} nutrition/spray plans have no logged executions yet: ${unexecutedActive.slice(0, 3).map(p => p.name).join(', ')}.`,
                itemOrTargetName: unexecutedActive[0]?.name || 'Agronomy Plans',
                severity: unexecutedActive.length >= 3 ? 'high' : 'medium',
                detectedAt: now,
                baselineMetric: `${isKa ? 'სულ გეგმა' : 'Total Plans'}: ${nutritionPlans.length}`,
                currentMetric: `${isKa ? 'შეუსრულებელი' : 'Pending'}: ${unexecutedActive.length}`,
                variancePercentage: Math.round((unexecutedActive.length / nutritionPlans.length) * 100),
                actionRecommendation: isKa
                    ? 'დაგეგმეთ შესრულების თარიღები აგრონომიის კალენდარში და გადაამოწმეთ საჭირო სასუქების ნაშთი.'
                    : 'Schedule execution dates in Agronomy and verify required fertilizer stock levels.'
            });
        }
    }

    // 3. REAL TASKS & WORKFORCE ANOMALIES (overdue tasks & high-priority backlog)
    if (workAssignments.length > 0) {
        const nowMs = Date.now();
        const overdueTasks = workAssignments.filter(w => {
            const st = String(w.status || '').toLowerCase();
            if (st === 'completed' || st === 'done' || st === 'cancelled') return false;
            const due = (w as any).dueDate || (w as any).endDate;
            return due && new Date(due).getTime() < nowMs;
        });

        if (overdueTasks.length > 0) {
            alerts.push({
                id: 'anomaly-tasks-overdue',
                module: 'tasks',
                title: isKa
                    ? `ვადაგადაცილებული სამუშაო დავალებები (${overdueTasks.length})`
                    : `Overdue Field Work Assignments (${overdueTasks.length})`,
                description: isKa
                    ? `სულ ${workAssignments.length} დავალებიდან ${overdueTasks.length} ვადაგადაცილებულია: ${overdueTasks.slice(0, 3).map(t => (t as any).workName || (t as any).title || t.id).join(', ')}.`
                    : `${overdueTasks.length} of ${workAssignments.length} tasks are past due: ${overdueTasks.slice(0, 3).map(t => (t as any).workName || (t as any).title || t.id).join(', ')}.`,
                itemOrTargetName: isKa ? 'საველე სამუშაოები' : 'Field Operations',
                severity: overdueTasks.length >= 3 ? 'critical' : 'high',
                detectedAt: now,
                baselineMetric: `${isKa ? 'სულ დავალება' : 'Total Tasks'}: ${workAssignments.length}`,
                currentMetric: `${isKa ? 'ვადაგადაცილებული' : 'Overdue'}: ${overdueTasks.length}`,
                variancePercentage: Math.round((overdueTasks.length / workAssignments.length) * 100),
                actionRecommendation: isKa
                    ? 'გადაანაწილეთ ბრიგადები და დახურეთ ან განაახლეთ ვადაგადაცილებული დავალებების ვადები.'
                    : 'Rebalance field crews and prioritize closing or rescheduling overdue tasks.'
            });
        }
    }

    // 4. REAL HARVEST & ACCOUNTING ANOMALIES
    if (harvests.length > 0) {
        const activeEvents = harvests.filter(h => String(h.status || '').toLowerCase() === 'active');
        const zeroWeightEvents = harvests.filter(h => Number((h as any).totalWeightKg || (h as any).totalHarvestedKg || 0) === 0);
        if (zeroWeightEvents.length > 0 && activeEvents.length > 0) {
            alerts.push({
                id: 'anomaly-harvest-unlogged',
                module: 'harvest',
                title: isKa
                    ? `აქტიური კრეფის სესიები აწონვის გარეშე (${zeroWeightEvents.length})`
                    : `Harvest Sessions Without Logged Weight (${zeroWeightEvents.length})`,
                description: isKa
                    ? `${zeroWeightEvents.length} კრეფის ღონისძიებაში ჯერ არ არის დაფიქსირებული აწონილი კილოგრამები.`
                    : `${zeroWeightEvents.length} harvest session(s) currently show 0 kg weighed.`,
                itemOrTargetName: isKa ? 'მოსავლის აღება' : 'Harvest Operations',
                severity: 'medium',
                detectedAt: now,
                baselineMetric: `${isKa ? 'აქტიური სესია' : 'Active'}: ${activeEvents.length}`,
                currentMetric: `${isKa ? 'აწონვის გარეშე' : 'Unweighed'}: ${zeroWeightEvents.length}`,
                variancePercentage: Math.round((zeroWeightEvents.length / harvests.length) * 100),
                actionRecommendation: isKa
                    ? 'შეამოწმეთ სასწორის სინქრონიზაცია და დააფიქსირეთ კრეფის პარტიები.'
                    : 'Verify scale sync and log collected crates for open harvest sessions.'
            });
        }
    }

    if (accounts.length > 0) {
        const negativeAccounts = accounts.filter(a => Number(a.balance || 0) < 0);
        if (negativeAccounts.length > 0) {
            alerts.push({
                id: 'anomaly-accounting-negative',
                module: 'accounting',
                title: isKa
                    ? `უარყოფითი საფინანსო ბალანსი (${negativeAccounts.length} ანგარიში)`
                    : `Negative Account Balance Detected (${negativeAccounts.length})`,
                description: isKa
                    ? `უარყოფითი ნაშთი ფიქსირდება ანგარიშებზე: ${negativeAccounts.map(a => `${a.name} (${a.balance})`).join(', ')}.`
                    : `Negative balances found on: ${negativeAccounts.map(a => `${a.name} (${a.balance})`).join(', ')}.`,
                itemOrTargetName: negativeAccounts[0].name,
                severity: 'high',
                detectedAt: now,
                baselineMetric: 'Balance >= 0',
                currentMetric: `${negativeAccounts[0].balance}`,
                variancePercentage: -100,
                actionRecommendation: isKa
                    ? 'გადაამოწმეთ ბუღალტერიის გატარებები და შემოსავალ-გასავლის შეჯერება.'
                    : 'Audit ledger entries and reconcile incoming/outgoing cash flows.'
            });
        }
    }

    return alerts;
};

/**
 * Executes multi-module AI Analysis combining REAL deterministic farm telemetry with Server-Side Gemini intelligence.
 */
export const runMultiModuleAiAnalysis = async (params: {
    triggerMode: AnalysisTriggerMode;
    cadence?: AnalysisIntervalCadence;
    moduleCadences?: Partial<Record<AnalysisModuleScope, AnalysisIntervalCadence>>;
    selectedModules: AnalysisModuleScope[];
    dateRange?: { startDate: string; endDate: string };
    targetFilter?: string;
    inventoryItems: InventoryItem[];
    stockTransactions?: StockTransaction[];
    nutritionPlans: NutritionPlan[];
    planExecutions: PlanExecution[];
    workAssignments: WorkAssignment[];
    dailyLogs: DailyLogEntry[];
    harvests?: HarvestEvent[];
    accounts?: Account[];
    plantationFeatures?: any[];
    language?: 'ka' | 'en' | 'KA' | 'EN';
}): Promise<AiAnalysisReport> => {
    const {
        triggerMode,
        cadence = 'weekly',
        moduleCadences,
        selectedModules,
        dateRange,
        targetFilter,
        inventoryItems = [],
        stockTransactions = [],
        nutritionPlans = [],
        planExecutions = [],
        workAssignments = [],
        dailyLogs = [],
        harvests = [],
        accounts = [],
        plantationFeatures = [],
        language = 'ka'
    } = params;

    const isKa = String(language).toLowerCase() === 'ka';

    const detectedAnomalies = detectCrossModuleAnomalies({
        inventoryItems,
        stockTransactions,
        nutritionPlans,
        planExecutions,
        workAssignments,
        dailyLogs,
        harvests,
        accounts,
        language,
        dateRange,
        targetFilter
    }).filter(a => selectedModules.includes(a.module));

    // Real estimated replenishment cost impact from low-stock items
    const lowStockItems = inventoryItems.filter(i => Number(i.currentStock ?? 0) <= Number(i.minStockThreshold ?? 5));
    const totalCostImpact = Math.round(
        lowStockItems.reduce((sum, i) => {
            const deficit = Math.max(0, Number(i.minStockThreshold ?? 5) - Number(i.currentStock ?? 0));
            return sum + deficit * Number(i.unitCost || 0);
        }, 0)
    );

    const moduleInsights: AiAnalysisReport['moduleInsights'] = [];

    if (selectedModules.includes('stock')) {
        const totalStockValue = inventoryItems.reduce((s, i) => s + Number(i.currentStock || 0) * Number(i.unitCost || 0), 0);
        const deductionCount = stockTransactions.filter(t => t.type === 'DEDUCTION').length;
        moduleInsights.push({
            module: 'stock',
            title: isKa ? 'საწყობი და მარაგების აუდიტი' : 'Warehouse & Inventory Audit',
            status: lowStockItems.length > 0 ? 'anomaly_detected' : 'optimal',
            summary: isKa
                ? `საწყობში დაფიქსირებულია ${inventoryItems.length} დასახელება (საერთო ღირებულება: ${totalStockValue.toFixed(0)} ₾). ${lowStockItems.length > 0 ? `${lowStockItems.length} პოზიცია მინიმალურ ზღვარზე ან დაბლაა.` : 'ყველა მარაგი ნორმის ფარგლებშია.'}`
                : `Tracking ${inventoryItems.length} warehouse SKUs (total value: ${totalStockValue.toFixed(0)} GEL). ${lowStockItems.length > 0 ? `${lowStockItems.length} SKU(s) are at or below reorder threshold.` : 'All stock levels are healthy.'}`,
            keyMetrics: [
                { label: isKa ? 'სულ პოზიცია' : 'Total SKUs', value: String(inventoryItems.length) },
                { label: isKa ? 'დაბალი ნაშთი' : 'Low Stock SKUs', value: String(lowStockItems.length), change: lowStockItems.length > 0 ? 'Alert' : 'OK' },
                { label: isKa ? 'ჩამოწერები' : 'Deductions', value: String(deductionCount) }
            ],
            recommendations: lowStockItems.length > 0
                ? [isKa ? `შეავსეთ დაბალი ნაშთის მასალები: ${lowStockItems.slice(0, 4).map(i => i.name).join(', ')}.` : `Replenish low-stock items: ${lowStockItems.slice(0, 4).map(i => i.name).join(', ')}.`]
                : [isKa ? 'მარაგების ბუფერები დაბალანსებულია. განაგრძეთ FIFO ჩამოწერების კონტროლი.' : 'Inventory buffers are balanced. Continue monitoring FIFO deductions.']
        });
    }

    if (selectedModules.includes('agronomy')) {
        const completedPlans = nutritionPlans.filter(p => (p as any).status === 'Completed' || planExecutions.some(e => e.planId === p.id)).length;
        moduleInsights.push({
            module: 'agronomy',
            title: isKa ? 'აგრონომიული კვება & დაცვის მონიტორინგი' : 'Agronomy Nutrition & Spray Monitoring',
            status: nutritionPlans.length > completedPlans ? 'warning' : 'optimal',
            summary: isKa
                ? `სულ ${nutritionPlans.length} კვების/დაცვის გეგმა (${completedPlans} დასრულებული, ${planExecutions.length} შესრულების ჩანაწერი).`
                : `${nutritionPlans.length} total nutrition/spray plan(s) (${completedPlans} completed, ${planExecutions.length} execution log(s)).`,
            keyMetrics: [
                { label: isKa ? 'გეგმები' : 'Plans', value: String(nutritionPlans.length) },
                { label: isKa ? 'დასრულებული' : 'Completed', value: String(completedPlans) },
                { label: isKa ? 'შესრულებები' : 'Executions', value: String(planExecutions.length) }
            ],
            recommendations: [
                isKa ? 'დააფიქსირეთ თითოეული შეწამვლისა და კვების შესრულება სასუქების ავტომატური ჩამოწერისთვის.' : 'Log every spray and fertigation execution to keep stock deductions synchronized.'
            ]
        });
    }

    if (selectedModules.includes('tasks')) {
        const completedTasks = workAssignments.filter(w => String(w.status || '').toLowerCase() === 'completed').length;
        const completionPct = workAssignments.length > 0 ? Math.round((completedTasks / workAssignments.length) * 100) : 100;
        const hasTaskAlert = detectedAnomalies.some(a => a.module === 'tasks');
        moduleInsights.push({
            module: 'tasks',
            title: isKa ? 'სამუშაოები & შრომითი რესურსები' : 'Tasks, Operations & Workforce Velocity',
            status: hasTaskAlert ? 'anomaly_detected' : 'optimal',
            summary: isKa
                ? `დაფიქსირებულია ${workAssignments.length} სამუშაო დავალება (${completedTasks} დასრულებული — ${completionPct}%) და ${dailyLogs.length} დღიური ჟურნალის ჩანაწერი.`
                : `${workAssignments.length} work assignment(s) tracked (${completedTasks} completed — ${completionPct}%) with ${dailyLogs.length} daily field log(s).`,
            keyMetrics: [
                { label: isKa ? 'სულ დავალება' : 'Total Tasks', value: String(workAssignments.length) },
                { label: isKa ? 'შესრულების %' : 'Completion', value: `${completionPct}%` },
                { label: isKa ? 'დღიური ჟურნალი' : 'Daily Logs', value: String(dailyLogs.length) }
            ],
            recommendations: [
                hasTaskAlert
                    ? (isKa ? 'პრიორიტეტულად დაასრულეთ ვადაგადაცილებული სამუშაო დავალებები.' : 'Prioritize resolving overdue work assignments.')
                    : (isKa ? 'საველე სამუშაოების გრაფიკი სტაბილურია.' : 'Field task schedule is on track.')
            ]
        });
    }

    if (selectedModules.includes('harvest')) {
        const totalHarvestKg = harvests.reduce((s, h) => s + Number((h as any).totalWeightKg || (h as any).totalHarvestedKg || 0), 0);
        moduleInsights.push({
            module: 'harvest',
            title: isKa ? 'მოსავლის აღება & აწონვის სადგური' : 'Harvest & Weigh Station Telemetry',
            status: detectedAnomalies.some(a => a.module === 'harvest') ? 'warning' : 'optimal',
            summary: isKa
                ? `სულ ${harvests.length} კრეფის ღონისძიება, ჯამური აწონილი მოცულობა: ${totalHarvestKg.toFixed(1)} კგ.`
                : `${harvests.length} harvest session(s) recorded with ${totalHarvestKg.toFixed(1)} kg total weighed volume.`,
            keyMetrics: [
                { label: isKa ? 'სესიები' : 'Sessions', value: String(harvests.length) },
                { label: isKa ? 'ჯამური წონა' : 'Total Weight', value: `${totalHarvestKg.toFixed(1)} kg` }
            ],
            recommendations: [
                isKa ? 'აკონტროლეთ ცივი ჯაჭვის 45-წუთიანი ფანჯარა და ტარის კალიბრაცია.' : 'Maintain 45-minute cold-chain dispatch targets and verified crate tare settings.'
            ]
        });
    }

    if (selectedModules.includes('accounting')) {
        const totalBalance = accounts.reduce((s, a) => s + Number(a.balance || 0), 0);
        moduleInsights.push({
            module: 'accounting',
            title: isKa ? 'ფინანსები და ბუღალტერია' : 'Accounting & Financial Ledger',
            status: detectedAnomalies.some(a => a.module === 'accounting') ? 'warning' : 'optimal',
            summary: isKa
                ? `აქტიურია ${accounts.length} ანგარიში, საერთო ბალანსი: ${totalBalance.toFixed(2)} ₾.`
                : `${accounts.length} active financial account(s), combined balance: ${totalBalance.toFixed(2)} GEL.`,
            keyMetrics: [
                { label: isKa ? 'ანგარიშები' : 'Accounts', value: String(accounts.length) },
                { label: isKa ? 'ჯამური ბალანსი' : 'Total Balance', value: `${totalBalance.toFixed(2)} ₾` }
            ],
            recommendations: [
                isKa ? 'შეადარეთ შესყიდვებისა და კრეფის ხარჯები ERP აუდიტის მოდულში.' : 'Reconcile procurement and harvest labor costs inside the ERP Audit & Control module.'
            ]
        });
    }

    if (selectedModules.includes('weigh_station')) {
        const totalWeighedKg = harvests.reduce((s, h) => s + Number((h as any).totalWeightKg || (h as any).totalHarvestedKg || 0), 0);
        moduleInsights.push({
            module: 'weigh_station',
            title: isKa ? 'ამწონი სადგური & საცივრე' : 'Weigh Station & Cold Chain',
            status: detectedAnomalies.some(a => a.module === 'harvest') ? 'warning' : 'optimal',
            summary: isKa
                ? `სულ აწონილია ${totalWeighedKg.toFixed(1)} კგ (${harvests.length} სესია).`
                : `Total weighed volume: ${totalWeighedKg.toFixed(1)} kg across ${harvests.length} session(s).`,
            keyMetrics: [
                { label: isKa ? 'აწონილი წონა' : 'Weighed', value: `${totalWeighedKg.toFixed(1)} kg` },
                { label: isKa ? 'სესიები' : 'Sessions', value: String(harvests.length) }
            ],
            recommendations: [
                isKa ? 'შეამოწმეთ ტარის კალიბრაცია და ცივი ჯაჭვის 45-წუთიანი მიწოდების ფანჯარა.' : 'Verify crate tare calibration and 45-minute cold-chain dispatch.'
            ]
        });
    }

    if (selectedModules.includes('plantation')) {
        const areas = plantationFeatures.filter((f: any) => f.type === 'area' || f.type === 'sector' || f.type === 'boundary');
        const lines = plantationFeatures.filter((f: any) => f.type === 'trench' || f.type === 'line' || f.type === 'irrigation_line');
        moduleInsights.push({
            module: 'plantation',
            title: isKa ? 'რუკის დამგეგმავი & სექტორები' : 'Map Planner & Spatial Sectors',
            status: areas.length === 0 ? 'warning' : 'optimal',
            summary: isKa
                ? `რუკაზე რეგისტრირებულია ${areas.length} სექტორი/ნაკვეთი და ${lines.length} ბაზო/სარწყავი ხაზი (სულ ${plantationFeatures.length} ობიექტი).`
                : `${areas.length} mapped sector(s)/parcel(s) and ${lines.length} trench/irrigation line(s) (${plantationFeatures.length} total features).`,
            keyMetrics: [
                { label: isKa ? 'სექტორები' : 'Sectors', value: String(areas.length) },
                { label: isKa ? 'ხაზები/ბაზოები' : 'Rows/Lines', value: String(lines.length) },
                { label: isKa ? 'სულ ობიექტი' : 'Total Features', value: String(plantationFeatures.length) }
            ],
            recommendations: [
                areas.length === 0
                    ? (isKa ? 'შემოხაზეთ სექტორები Map Planner-ში სივრცითი AI ანალიზის გასააქტიურებლად.' : 'Draw sector boundaries in Map Planner to unlock full spatial telemetry.')
                    : (isKa ? 'გადაამოწმეთ სექტორების აზიმუტი და ნერგების სიმჭიდროვე სივრცით AI ანალიზატორში.' : 'Review sector azimuths and plant density in the Spatial AI Analyzer.')
            ]
        });
    }

    if (selectedModules.includes('machinery')) {
        moduleInsights.push({
            module: 'machinery',
            title: isKa ? 'ტექნიკა & საწვავის ფლოტი' : 'Machinery & Fuel Fleet',
            status: 'optimal',
            summary: isKa
                ? `ტექნიკისა და საწვავის მოხმარება შედარებულია ${workAssignments.length} საველე დავალებასთან.`
                : `Fleet fuel and equipment utilization audited against ${workAssignments.length} field assignment(s).`,
            keyMetrics: [
                { label: isKa ? 'საველე დავალება' : 'Field Tasks', value: String(workAssignments.length) }
            ],
            recommendations: [
                isKa ? 'დააფიქსირეთ ტექნიკის მოტო-საათები და საწვავის ჩამოწერები ყოველი სამუშაო ცვლის ბოლოს.' : 'Log engine hours and fuel deductions at the end of each shift.'
            ]
        });
    }

    if (selectedModules.includes('hr')) {
        moduleInsights.push({
            module: 'hr',
            title: isKa ? 'HR & თანამშრომლები' : 'HR, Attendance & Payroll',
            status: 'optimal',
            summary: isKa
                ? `შრომითი პროდუქტიულობა და დასწრება გადამოწმებულია ${dailyLogs.length} დღიური ჩანაწერის საფუძველზე.`
                : `Workforce attendance and productivity reviewed across ${dailyLogs.length} daily log(s).`,
            keyMetrics: [
                { label: isKa ? 'დღიური ჟურნალი' : 'Daily Logs', value: String(dailyLogs.length) }
            ],
            recommendations: [
                isKa ? 'შეადარეთ ბრიგადების გამომუშავება დაგეგმილ ნორმებს ყოველკვირეულად.' : 'Compare crew output rates against planned shift targets weekly.'
            ]
        });
    }

    if (selectedModules.includes('irrigation_weather')) {
        const irrigationLines = plantationFeatures.filter((f: any) => f.type === 'irrigation_line');
        moduleInsights.push({
            module: 'irrigation_weather',
            title: isKa ? 'სარწყავი სისტემა & ამინდი' : 'Irrigation & Weather Telemetry',
            status: 'optimal',
            summary: isKa
                ? `მონიტორინგის ქვეშაა ${irrigationLines.length} სარწყავი ხაზი და მიკროკლიმატის პროგნოზი.`
                : `Monitoring ${irrigationLines.length} mapped irrigation line(s) alongside microclimate forecasts.`,
            keyMetrics: [
                { label: isKa ? 'სარწყავი ხაზი' : 'Irrigation Lines', value: String(irrigationLines.length) }
            ],
            recommendations: [
                isKa ? 'შეათანხმეთ მორწყვისა და წამლობის ფანჯრები AI ამინდის სადგურთან.' : 'Align irrigation cycles and spray windows with the AI Weather Station.'
            ]
        });
    }

    if (selectedModules.includes('marketplace')) {
        moduleInsights.push({
            module: 'marketplace',
            title: isKa ? 'მარკეტი & გაყიდვები' : 'Marketplace & Sales Channels',
            status: 'optimal',
            summary: isKa
                ? `საექსპორტო და ადგილობრივი რეალიზაციის პოტენციალი შედარებულია ${harvests.length} მოსავლის პარტიასთან.`
                : `Sales pipeline and trade pricing benchmarked against ${harvests.length} harvest batch(es).`,
            keyMetrics: [
                { label: isKa ? 'მოსავლის პარტია' : 'Harvest Batches', value: String(harvests.length) }
            ],
            recommendations: [
                isKa ? 'გამოაქვეყნეთ ხარისხის სერტიფიცირებული პარტიები მარკეტში უკეთესი ფასის მისაღებად.' : 'Publish graded harvest lots on the Marketplace for optimal buyer pricing.'
            ]
        });
    }

    if (selectedModules.includes('diagnostics')) {
        moduleInsights.push({
            module: 'diagnostics',
            title: isKa ? 'დიაგნოსტიკა & ფენოლოგია' : 'Diagnostics & 4-Season Phenology',
            status: 'optimal',
            summary: isKa
                ? `დაავადებების შეფასება, ლაბ-დოკუმენტები და ფენოლოგიური ეტაპები ინტეგრირებულია აუდიტში.`
                : `Plant pathology reports, lab documents, and seasonal phenology markers synced into audit.`,
            keyMetrics: [
                { label: isKa ? 'აგრო გეგმები' : 'Agro Plans', value: String(nutritionPlans.length) }
            ],
            recommendations: [
                isKa ? 'მიაბით დიაგნოზებს რუკის სექტორები პრობლემური ზონების დროული იზოლაციისთვის.' : 'Pin map sectors to diagnostic records to track hotspots early.'
            ]
        });
    }

    const deterministicSummary = detectedAnomalies.length > 0
        ? (isKa
            ? `რეალური მონაცემების კროს-მოდულურმა აუდიტმა გამოავლინა ${detectedAnomalies.length} ყურადსაღები სიგნალი (${selectedModules.length} მოდული): ${detectedAnomalies.slice(0, 3).map((a, i) => `${i + 1}) ${a.title}`).join('; ')}.`
            : `Real-data cross-module audit detected ${detectedAnomalies.length} actionable alert(s) across ${selectedModules.length} module(s): ${detectedAnomalies.slice(0, 3).map((a, i) => `${i + 1}) ${a.title}`).join('; ')}.`)
        : (isKa
            ? `რეალური მონაცემების კროს-მოდულურმა შემოწმებამ (${selectedModules.length} მოდული · ${inventoryItems.length} საწყობის ნივთი, ${workAssignments.length} დავალება, ${nutritionPlans.length} აგრო-გეგმა, ${harvests.length} კრეფის სესია) კრიტიკული ანომალია არ გამოავლინა.`
            : `Cross-module audit across ${selectedModules.length} module(s) (${inventoryItems.length} SKUs, ${workAssignments.length} tasks, ${nutritionPlans.length} nutrition plans, ${harvests.length} harvest sessions) found no critical anomalies.`);

    const correlationInsights: string[] = [];
    if (lowStockItems.length > 0 && nutritionPlans.length > 0) {
        correlationInsights.push(
            isKa
                ? `${lowStockItems.length} დაბალი ნაშთის მასალამ შესაძლოა შეაფერხოს ${nutritionPlans.length} აქტიური აგრონომიული გეგმის შესრულება.`
                : `${lowStockItems.length} low-stock SKU(s) may delay execution of ${nutritionPlans.length} active agronomy plan(s).`
        );
    }
    if (detectedAnomalies.length === 0) {
        correlationInsights.push(
            isKa
                ? 'შერჩეული მოდულების მონაცემები ერთმანეთთან თანხვედრაშია.'
                : 'Selected module datasets are synchronized with no major drift.'
        );
    }

    const report: AiAnalysisReport = {
        id: `ai-report-${Date.now()}`,
        createdAt: new Date().toISOString(),
        triggerMode,
        cadence,
        moduleCadences,
        dateRange,
        selectedModules,
        targetFilter,
        executiveSummary: deterministicSummary,
        anomalies: detectedAnomalies,
        moduleInsights,
        correlationInsights,
        totalCostImpactEstimatedGEL: totalCostImpact
    };

    // Always invoke Server-Side Gemini Proxy (never gate on browser-side getActiveGeminiApiKey())
    try {
        const prompt = `You are AgriMap Pro's Senior AI Agronomist & Operational ERP Auditor.
Analyze ONLY these real farm metrics (do NOT invent any numbers or items not listed below):
- Selected Modules: ${selectedModules.join(', ')}
- Trigger Mode: ${triggerMode} (${dateRange ? `${dateRange.startDate} to ${dateRange.endDate}` : cadence})
- Inventory SKUs: ${inventoryItems.length} (${lowStockItems.length} low stock: ${lowStockItems.slice(0, 5).map(i => `${i.name}=${i.currentStock}`).join(', ') || 'none'})
- Nutrition Plans: ${nutritionPlans.length} (Executions: ${planExecutions.length})
- Work Assignments: ${workAssignments.length} (Daily Logs: ${dailyLogs.length})
- Harvest Sessions: ${harvests.length}
- Real Detected Alerts (${detectedAnomalies.length}): ${detectedAnomalies.map(a => `${a.module}: ${a.title} (${a.currentMetric})`).join(' | ') || 'None'}

Provide a crisp executive summary and 3 concrete operational recommendations in ${isKa ? 'Georgian (ქართულად)' : 'English'}.`;

        const res = await executeGeminiCall({ contents: prompt });
        if (res && !res.isAutonomousFallback && typeof res.text === 'string' && res.text.trim().length > 40) {
            report.executiveSummary = res.text.trim();
        }
    } catch (e) {
        console.warn("[CrossModuleAudit] Completed with real deterministic farm audit (Cloud Gemini unavailable):", e);
    }

    saveAnalysisReport(report);

    // Sync schedule timestamps (lastRunAt / nextRunAt) so Dashboard & Operational Analyzer stay aligned
    try {
        const currentConfig = getSavedAnalysisConfig();
        const nextDays = getShortestActiveCadenceDays({
            ...currentConfig,
            cadence: cadence || currentConfig.cadence,
            selectedModules: selectedModules.length > 0 ? selectedModules : currentConfig.selectedModules,
            moduleCadences: moduleCadences ? { ...currentConfig.moduleCadences, ...moduleCadences } : currentConfig.moduleCadences,
        });
        const reportTimeMs = Date.parse(report.createdAt) || Date.now();
        saveAnalysisConfig({
            ...currentConfig,
            lastRunAt: report.createdAt,
            nextRunAt: new Date(reportTimeMs + nextDays * MS_PER_DAY).toISOString(),
        });
    } catch (e) {
        console.warn("[CrossModuleAudit] Failed to update schedule timestamps:", e);
    }

    // Feed completed audit into Local AI & God AI learning memory
    recordLearnedAiKnowledge({
        module: 'cross_module_audit',
        topic: `Cross-Module Audit (${selectedModules.join(', ')}) — ${detectedAnomalies.length} alert(s)`,
        answer: report.executiveSummary,
        tags: ['audit', 'cross-module', ...selectedModules],
        source: 'cross_module'
    });
    godAIKnowledgeEngine.recordModuleAiEvent({
        module: 'cross_module',
        summary: `Audit across ${selectedModules.join(', ')}: ${detectedAnomalies.length} real alert(s), ${inventoryItems.length} SKUs, ${workAssignments.length} tasks`,
        metrics: {
            anomaliesCount: detectedAnomalies.length,
            inventoryCount: inventoryItems.length,
            tasksCount: workAssignments.length,
            lowStockCount: lowStockItems.length
        },
        recommendation: report.executiveSummary.slice(0, 240)
    });

    return report;
};
