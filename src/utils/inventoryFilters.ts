import type { InventoryItem, InventoryCategory } from '../types';
import { CATEGORY_GROUPS } from '../types';

const PRODUCE_CATEGORY_ALIASES = new Set([
    'produce',
    'harvest',
    'yield',
    'harvested produce',
    'მოსავალი',
    'ნაყოფი',
    'პროდუქცია',
]);

const AGRONOMY_CATEGORY_ALIASES = new Set([
    ...CATEGORY_GROUPS.agroinputs.map(c => c.toLowerCase()),
    'fertilizer',
    'fertilizers',
    'pesticide',
    'pesticides',
    'fungicide',
    'fungicides',
    'herbicide',
    'herbicides',
    'insecticide',
    'insecticides',
    'biostimulant',
    'bio-stimulant',
    'biostimulants',
    'agrochemical',
    'agrochemicals',
    'chemical',
    'chemicals',
    'nutrition',
    'nutrients',
    'plant nutrition',
    'soil amendment',
    'soil amendments',
    'amendments',
    'acid',
    'acids',
    'foliar',
    'fertigation',
    'micronutrients',
    'microelements',
    'substrate',
    'სასუქი',
    'სასუქები',
    'პესტიციდი',
    'პესტიციდები',
    'ქიმიკატი',
    'ქიმიკატები',
    'აგროქიმიკატები',
    'ბიოსტიმულატორი',
    'ბიოსტიმულატორები',
    'კვება',
    'მინერალები',
    'მიკროელემენტები',
    'მჟავა',
    'მჟავები',
    'სუბსტრატი',
    'ნიადაგის გამაუმჯობესებელი',
    'თესლი',
    'შესაწამლი',
    'პრეპარატი',
    'პრეპარატები',
]);

const FIXED_ASSET_CATEGORY_ALIASES = new Set([
    'machinery',
    'fixed assets',
    'equipment',
    'vehicles',
    'ტექნიკა',
    'ძირითადი საშუალებები',
]);

/**
 * Identifies harvested produce / yield stock items that must stay isolated
 * inside Yield & Cold Storage and never appear in material consumption or Agronomy.
 */
export function isHarvestedProduceItem(item: InventoryItem | null | undefined): boolean {
    if (!item) return false;
    const cat = String(item.category || '').trim().toLowerCase();
    if (PRODUCE_CATEGORY_ALIASES.has(cat)) return true;
    if (item.relatedHarvestId) return true;
    if (item.status === 'COLD_STORAGE_RETURNED') return true;
    return false;
}

/**
 * Identifies true Agronomy inputs (Fertilizers, Pesticides, Chemicals, Bio-stimulants, Seeds).
 * Strictly excludes harvested produce, packaging, fuel, machinery, and private items.
 */
export function isAgronomyInputItem(item: InventoryItem | null | undefined): boolean {
    if (!item || item.isPrivate) return false;
    if (isHarvestedProduceItem(item)) return false;
    const cat = String(item.category || '').trim().toLowerCase();
    return AGRONOMY_CATEGORY_ALIASES.has(cat);
}

/**
 * Identifies machinery / fixed assets (not consumable materials).
 */
export function isFixedAssetItem(item: InventoryItem | null | undefined): boolean {
    if (!item) return false;
    const cat = String(item.category || '').trim().toLowerCase();
    return FIXED_ASSET_CATEGORY_ALIASES.has(cat);
}

/**
 * Returns ONLY agro-inputs for Agronomy modules (Nutrition Plans, Plan Execution,
 * Feeding Tanks, Agronomy QR Generator & Scanner). Never falls back to full warehouse.
 */
export function getAgronomyInventoryItems(items: InventoryItem[] = []): InventoryItem[] {
    if (!Array.isArray(items) || items.length === 0) return [];
    return items.filter(isAgronomyInputItem);
}

/**
 * Returns operational consumable materials (Supplies + Agro-Inputs) for Tasks & Works
 * material consumption. Strictly excludes Harvested Produce, Fixed Assets, Machinery, and private items.
 */
export function getConsumableInventoryItems(items: InventoryItem[] = []): InventoryItem[] {
    if (!Array.isArray(items) || items.length === 0) return [];
    return items.filter(item => {
        if (!item || item.isPrivate) return false;
        if (isHarvestedProduceItem(item)) return false;
        if (isFixedAssetItem(item)) return false;
        return true;
    });
}

/**
 * Returns items eligible for Direct Stock Charge.
 * Excludes Harvested Produce unless a specific produce item was explicitly preselected from Yield.
 */
export function getDirectChargeableInventoryItems(
    items: InventoryItem[] = [],
    preselectedItem?: InventoryItem | null
): InventoryItem[] {
    if (!Array.isArray(items) || items.length === 0) return [];
    const allowProduce = preselectedItem ? isHarvestedProduceItem(preselectedItem) : false;
    return items.filter(item => {
        if (!item || item.isPrivate) return false;
        if (allowProduce) {
            return isHarvestedProduceItem(item);
        }
        return !isHarvestedProduceItem(item);
    });
}

/**
 * Converts a consumed mass/volume amount in base units (kg or L) into stock deduction units
 * accounting for container package sizes (e.g., 25kg bags, 500ml bottles) and unit conversions.
 */
export function convertBaseConsumptionToStockUnits(
    consumptionInBaseKgOrL: number,
    item: InventoryItem | undefined
): number {
    if (!item || !Number.isFinite(consumptionInBaseKgOrL) || consumptionInBaseKgOrL <= 0) {
        return Math.max(0, consumptionInBaseKgOrL || 0);
    }

    const stockUnit = String(item.unitOfMeasure || '').trim().toLowerCase();
    const containerUnits = new Set([
        'bag', 'bags', 'box', 'boxes', 'sack', 'sacks', 'bottle', 'bottles',
        'can', 'cans', 'drum', 'drums', 'pallet', 'pallets', 'unit', 'units',
        'pcs', 'pkg', 'pkgs', 'package', 'packages', 'ტომარა', 'ბოთლი', 'ყუთი', 'ცალი'
    ]);

    const hasPackageContent = typeof item.packageContent === 'number' && item.packageContent > 0;
    const isContainer = hasPackageContent || containerUnits.has(stockUnit);

    if (isContainer && hasPackageContent) {
        let contentInBase = Number(item.packageContent);
        const contentUnit = String(item.packageContentUnit || 'kg').trim().toLowerCase();
        if (contentUnit === 'g' || contentUnit === 'ml' || contentUnit === 'გრ' || contentUnit === 'მლ') {
            contentInBase /= 1000;
        } else if (contentUnit === 'mg' || contentUnit === 'მგ') {
            contentInBase /= 1_000_000;
        }
        if (contentInBase > 0) {
            return consumptionInBaseKgOrL / contentInBase;
        }
    }

    if (stockUnit === 'g' || stockUnit === 'ml' || stockUnit === 'გრ' || stockUnit === 'მლ') {
        return consumptionInBaseKgOrL * 1000;
    }
    if (stockUnit === 'mg' || stockUnit === 'მგ') {
        return consumptionInBaseKgOrL * 1_000_000;
    }

    return consumptionInBaseKgOrL;
}

export interface StockAdjustmentDelta {
    inventoryItemId?: string;
    itemName?: string;
    /** Positive = add/restore to stock, Negative = deduct from stock */
    delta: number;
}

export interface AppliedStockChange {
    item: InventoryItem;
    previousStock: number;
    newStock: number;
    delta: number;
}

/**
 * Immutably applies one or more stock deltas (deductions or restorations) to inventory items.
 * Never mutates the input array or item objects in-place so React/Firestore state sync stays consistent.
 */
export function applyStockAdjustmentsImmutable(
    items: InventoryItem[],
    adjustments: StockAdjustmentDelta[]
): {
    updatedItems: InventoryItem[];
    changed: boolean;
    appliedChanges: AppliedStockChange[];
} {
    if (!Array.isArray(items) || items.length === 0 || !adjustments || adjustments.length === 0) {
        return { updatedItems: items || [], changed: false, appliedChanges: [] };
    }

    const updatedItems = items.map(item => ({ ...item }));
    const appliedChanges: AppliedStockChange[] = [];
    let changed = false;

    for (const adj of adjustments) {
        if (!adj || !Number.isFinite(adj.delta) || adj.delta === 0) continue;

        const idx = updatedItems.findIndex(inv => {
            if (adj.inventoryItemId && inv.id === adj.inventoryItemId) return true;
            if (adj.itemName && inv.name.trim().toLowerCase() === adj.itemName.trim().toLowerCase()) return true;
            return false;
        });

        if (idx === -1) continue;

        const target = updatedItems[idx];
        const previousStock = Number(target.currentStock) || 0;
        const rawNext = previousStock + adj.delta;
        const newStock = Math.max(0, Math.round(rawNext * 100) / 100);

        if (newStock !== previousStock) {
            updatedItems[idx] = {
                ...target,
                currentStock: newStock,
            };
            changed = true;
            appliedChanges.push({
                item: updatedItems[idx],
                previousStock,
                newStock,
                delta: Math.round((newStock - previousStock) * 100) / 100,
            });
        }
    }

    return { updatedItems, changed, appliedChanges };
}

export const AGRONOMY_CATEGORY_LIST: InventoryCategory[] = CATEGORY_GROUPS.agroinputs;
