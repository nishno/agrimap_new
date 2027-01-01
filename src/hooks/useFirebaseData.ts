import { useState, useEffect, useMemo, useRef } from 'react';
import { db, auth } from '../firebase';
import { onSnapshot, collection, query, where, limit, orderBy, doc, setDoc } from '../firebase';
import { 
    User, Organization, Membership, PlantationFeature, Layer, 
    InventoryItem, HarvestEvent, Account, Transaction, 
    WorkAssignment, Employee, Machinery, Project,
    HarvestEntry, Pallet, HarvestLog, OperationalLog, InventoryTransaction,
    EmployeeGroup, DailyLogEntry, NutritionPlan, PlanExecution,
    ForumPost, Listing, Bid, Review, Alert, PurchaseOrder, Supplier,
    Note, Checkpoint, SystemLog, SubscriptionRequest, Crop, StockTransaction, HarvestedProduce,
    isValidCoordinate
} from '../types';
import type {
    DeviceRegistryRecord,
    SystemNotificationRecord,
    AgronomistDiagnosisRecord,
} from '../types/hardwareContract';
import { handleFirestoreError } from '../lib/firebaseUtils';
import { safeStorage } from '../services/storageService';
import { USE_FIREBASE } from '../config';
import { toSafeLatLngTuple } from '../lib/leafletSafety';

const cleanGeometryLocal = (geometry: any): any => {
    if (geometry === null || geometry === undefined) return null;
    let parsed = geometry;
    if (typeof geometry === 'string') {
        try {
            parsed = JSON.parse(geometry);
        } catch (e) {
            return null;
        }
    }
    if (typeof parsed === 'string') {
        try {
            parsed = JSON.parse(parsed);
        } catch (e) {
            return null;
        }
    }

    // Check if it is a single point [lat, lng]
    if (Array.isArray(parsed) && parsed.length === 2 && !Array.isArray(parsed[0]) && typeof parsed[0] !== 'object') {
        const pt = toSafeLatLngTuple(parsed);
        return pt ? pt : null;
    }

    if (Array.isArray(parsed)) {
        const cleaned: any[] = [];
        for (const item of parsed) {
            if (!item) continue;
            // Single point inside array
            const pt = toSafeLatLngTuple(item);
            if (pt) {
                cleaned.push(pt);
            } else if (Array.isArray(item)) {
                // Nested array (e.g. polygon ring or multi-polygon)
                const nestedPts: [number, number][] = [];
                for (const sub of item) {
                    const subPt = toSafeLatLngTuple(sub);
                    if (subPt) nestedPts.push(subPt);
                }
                if (nestedPts.length > 0) {
                    cleaned.push(nestedPts);
                }
            }
        }
        return cleaned.length > 0 ? cleaned : null;
    }

    if (typeof parsed === 'object' && parsed !== null) {
        const pt = toSafeLatLngTuple(parsed);
        return pt ? pt : null;
    }

    return null;
};

export const DEFAULT_COMPANIES: Organization[] = [
    {
        id: 'org-agroland',
        uniqueId: 'COMP-77121',
        name: 'AgroLand Georgia',
        legalName: 'AgroLand LLC',
        registrationNumber: 'REG-205123456',
        taxNumber: 'TAX-205123456',
        agricultureType: 'Blueberry',
        type: 'Farm' as any,
        country: 'Georgia',
        region: 'Kakheti',
        location: [41.9198, 45.4731],
        areaHa: 42.5,
        phoneNumber: '+995 599 41 22 10',
        email: 'ops@agroland.ge',
        crops: ['Blueberry', 'Grape'],
        plantationCrops: ['Blueberry', 'Grape'],
        isDiscoverable: true,
        createdBy: 'system-seed',
        createdAt: new Date().toISOString(),
        status: 'active',
        trial_start_date: new Date().toISOString(),
        trialExpiry: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        isPaid: false,
        tier: 'Free',
        subscriptionStatus: 'Trial'
    },
    {
        id: 'org-geoberry',
        uniqueId: 'COMP-89102',
        name: 'GeoGeorgian Berries',
        legalName: 'Georgian Berries Group',
        registrationNumber: 'REG-206987654',
        taxNumber: 'TAX-206987654',
        agricultureType: 'Blueberry',
        type: 'Processor' as any,
        country: 'Georgia',
        region: 'Guria',
        location: [41.9269, 42.0005],
        areaHa: 64.0,
        phoneNumber: '+995 577 32 88 04',
        email: 'hr@geoberries.ge',
        crops: ['Blueberry', 'Hazelnut'],
        plantationCrops: ['Blueberry', 'Hazelnut'],
        isDiscoverable: true,
        createdBy: 'system-seed',
        createdAt: new Date().toISOString(),
        status: 'active',
        trial_start_date: new Date().toISOString(),
        trialExpiry: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        isPaid: false,
        tier: 'Free',
        subscriptionStatus: 'Trial'
    },
    {
        id: 'org-imereti',
        uniqueId: 'COMP-11029',
        name: 'Imereti Organic Fields',
        legalName: 'Imereti Agri LLC',
        registrationNumber: 'REG-212345678',
        taxNumber: 'TAX-212345678',
        agricultureType: 'Lemon',
        type: 'Cooperative' as any,
        country: 'Georgia',
        region: 'Imereti',
        location: [42.2679, 42.6946],
        areaHa: 28.4,
        phoneNumber: '+995 595 19 45 77',
        email: 'contact@imeretiorganic.ge',
        crops: ['Lemon', 'Hazelnut'],
        plantationCrops: ['Lemon', 'Hazelnut'],
        isDiscoverable: true,
        createdBy: 'system-seed',
        createdAt: new Date().toISOString(),
        status: 'active',
        trial_start_date: new Date().toISOString(),
        trialExpiry: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        isPaid: false,
        tier: 'Free',
        subscriptionStatus: 'Trial'
    },
    {
        id: 'org-kartli',
        uniqueId: 'COMP-55423',
        name: 'Shida Kartli Orchards',
        legalName: 'Kartli Fruits JSC',
        registrationNumber: 'REG-209876543',
        taxNumber: 'TAX-209876543',
        agricultureType: 'General',
        type: 'Farm' as any,
        country: 'Georgia',
        region: 'Shida Kartli',
        location: [41.9842, 44.1158],
        areaHa: 85.0,
        phoneNumber: '+995 591 60 11 93',
        email: 'info@kartliorchards.ge',
        crops: ['Apple', 'Walnut', 'Grape'],
        plantationCrops: ['Apple', 'Walnut', 'Grape'],
        isDiscoverable: true,
        createdBy: 'system-seed',
        createdAt: new Date().toISOString(),
        status: 'active',
        trial_start_date: new Date().toISOString(),
        trialExpiry: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        isPaid: false,
        tier: 'Free',
        subscriptionStatus: 'Trial'
    }
];

const SKIP_DEEP_SANITIZE_KEYS = new Set(['geometry', 'areaGeometry', 'coordinates']);

const isPrimitiveCoordArray = (arr: any[]): boolean => {
    if (arr.length === 0) return true;
    const first = arr[0];
    if (typeof first === 'number') return true;
    if (Array.isArray(first)) {
        if (first.length === 0) return true;
        if (typeof first[0] === 'number') return true;
        if (Array.isArray(first[0]) && (first[0].length === 0 || typeof first[0][0] === 'number')) return true;
    }
    return false;
};

const sanitizeValueLocal = (val: any, depth: number = 0): any => {
    if (val === null || val === undefined) return val;
    if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string') return val;
    if (depth > 5) return val;
    if (typeof val === 'object') {
        if (typeof val.toDate === 'function') {
            try { return val.toDate().toISOString(); } catch (e) { return new Date().toISOString(); }
        }
        if (typeof val.seconds === 'number' && (val.nanoseconds !== undefined || Object.keys(val).length <= 2)) {
            return new Date(val.seconds * 1000).toISOString();
        }
        if (val._methodName !== undefined || val.bc !== undefined || val.type === 'increment') {
            if (val._methodName === 'increment' || val.type === 'increment') {
                const num = typeof val.operand === 'number' ? val.operand : (typeof val.value === 'number' ? val.value : 0);
                return isNaN(num) ? 0 : num;
            }
            if (val._methodName === 'serverTimestamp') return new Date().toISOString();
            if (val._methodName === 'deleteField') return undefined;
            return '';
        }
        if (Array.isArray(val)) {
            // Fast path: coordinate / numeric arrays never contain Firestore Timestamps or FieldValues
            if (isPrimitiveCoordArray(val)) return val;
            let changed = false;
            const out = new Array(val.length);
            for (let i = 0; i < val.length; i++) {
                const next = sanitizeValueLocal(val[i], depth + 1);
                if (next !== val[i]) changed = true;
                out[i] = next;
            }
            return changed ? out : val;
        }
        let changed = false;
        const keys = Object.keys(val);
        const cleaned: Record<string, any> = {};
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (SKIP_DEEP_SANITIZE_KEYS.has(k)) {
                cleaned[k] = val[k];
                continue;
            }
            const orig = val[k];
            const next = sanitizeValueLocal(orig, depth + 1);
            if (next !== orig) changed = true;
            cleaned[k] = next;
        }
        return changed ? cleaned : val;
    }
    return val;
};

const SANITIZE_STRING_FIELDS = [
    'name', 'email', 'personalNumber', 'verificationStatus', 'country', 'status',
    'subscriptionType', 'activeRole', 'idNumber', 'roleId', 'barcode', 'joinedAt',
    'employeeType', 'legalName', 'registrationNumber', 'taxNumber', 'agricultureType',
    'type', 'region', 'body', 'authorId', 'authorName', 'recipientId', 'subject',
    'title', 'content', 'hubType', 'projectName', 'description', 'variety', 'syncStatus'
];

const SANITIZE_NUMERIC_FIELDS = [
    'totalBoxes', 'totalNetWeightKg', 'totalGrossWeightKg', 'totalVerifiedWeightKg',
    'totalEstimatedWeightKg', 'totalPickerCost', 'totalPackagingCost', 'totalPallets',
    'totalVehicleCost', 'totalPunets', 'physicalPunets', 'punetsPerBox', 'currentStock',
    'quantity', 'cost', 'unitCost', 'defaultBoxWeightKg'
];

const sanitizedItemCache = new WeakMap<object, any>();

const sanitizeCollection = <T extends Record<string, any>>(list: T[] | undefined | null): T[] => {
    if (!Array.isArray(list) || list.length === 0) return [];
    const result: T[] = [];
    for (let i = 0; i < list.length; i++) {
        const rawItem = list[i];
        if (!rawItem) continue;
        if (rawItem.isDeleted === true || rawItem.status === 'deleted') continue;
        if (typeof rawItem !== 'object') {
            result.push(rawItem);
            continue;
        }
        const cached = sanitizedItemCache.get(rawItem);
        if (cached) {
            result.push(cached);
            continue;
        }

        const item = sanitizeValueLocal(rawItem, 0);
        const copy = { ...item } as any;
        for (let s = 0; s < SANITIZE_STRING_FIELDS.length; s++) {
            const field = SANITIZE_STRING_FIELDS[s];
            const val = copy[field];
            if (val && typeof val === 'object') {
                copy[field] = val.name || val.workName || val.title || String(val);
            } else if (val === null || val === undefined) {
                copy[field] = '';
            }
        }

        for (let n = 0; n < SANITIZE_NUMERIC_FIELDS.length; n++) {
            const numField = SANITIZE_NUMERIC_FIELDS[n];
            if (numField in copy) {
                const val = copy[numField];
                if (typeof val === 'number') {
                    // valid number
                } else if (typeof val === 'string' && val.trim() !== '') {
                    const parsed = parseFloat(val);
                    copy[numField] = isNaN(parsed) ? 0 : parsed;
                } else if (typeof val === 'object' && val !== null) {
                    if (val._methodName === 'increment' || val.type === 'increment') {
                        const num = typeof val.operand === 'number' ? val.operand : (typeof val.value === 'number' ? val.value : 0);
                        copy[numField] = isNaN(num) ? 0 : num;
                    } else {
                        copy[numField] = 0;
                    }
                } else if (val === '' || val === null || val === undefined) {
                    copy[numField] = 0;
                }
            }
        }

        sanitizedItemCache.set(rawItem, copy);
        result.push(copy as T);
    }
    return result;
};

const isShallowRecordEqual = (a: any, b: any): boolean => {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (let i = 0; i < keysA.length; i++) {
        const k = keysA[i];
        if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
        const va = a[k];
        const vb = b[k];
        if (va === vb) continue;
        if (va === null || vb === null || typeof va !== 'object' || typeof vb !== 'object') {
            if (!(Number.isNaN(va) && Number.isNaN(vb))) return false;
            continue;
        }
        // For nested arrays (geometry, bundledLines, bundledSeedlings, etc.) compare length & boundary items fast
        if (Array.isArray(va) && Array.isArray(vb)) {
            if (va.length !== vb.length) return false;
            if (va.length > 0) {
                const a0 = va[0];
                const b0 = vb[0];
                if (typeof a0 === 'object' && a0 !== null && typeof b0 === 'object' && b0 !== null) {
                    if (a0.id !== b0.id || a0.updatedAt !== b0.updatedAt || a0.status !== b0.status) return false;
                } else if (a0 !== b0 && (!Array.isArray(a0) || !Array.isArray(b0) || a0[0] !== b0[0] || a0[1] !== b0[1])) {
                    return false;
                }
                const last = va.length - 1;
                if (last > 0) {
                    const al = va[last];
                    const bl = vb[last];
                    if (typeof al === 'object' && al !== null && typeof bl === 'object' && bl !== null) {
                        if (al.id !== bl.id || al.updatedAt !== bl.updatedAt || al.status !== bl.status) return false;
                    }
                }
            }
            continue;
        }
        if (Array.isArray(va) !== Array.isArray(vb)) return false;
        // Shallow check for small nested objects (avoid deep recursive traversal of huge feature graphs)
        const subKeysA = Object.keys(va);
        const subKeysB = Object.keys(vb);
        if (subKeysA.length !== subKeysB.length) return false;
        for (let j = 0; j < subKeysA.length; j++) {
            const sk = subKeysA[j];
            if (va[sk] !== vb[sk] && (typeof va[sk] !== 'object' || typeof vb[sk] !== 'object')) {
                return false;
            }
        }
    }
    return true;
};

// Ignore pure presence-heartbeat jitter (lastActive/lastSeen) so periodic heartbeats never re-render the whole app
const computeUsersFingerprint = (list: User[]): string =>
    list
        .map(u => `${u.id}|${u.name || ''}|${u.status || ''}|${u.verificationStatus || ''}|${u.activeRole || ''}|${u.currentOrgId || ''}|${(u.roles || []).join(',')}|${u.isProfileDiscoverable ? 1 : 0}|${u.availability || ''}`)
        .sort()
        .join(';;');

export function areCollectionsEqual(prev: any[], next: any[]): boolean {
    if (prev === next) return true;
    if (!prev || !next) return false;
    if (prev.length !== next.length) return false;
    for (let i = 0; i < prev.length; i++) {
        const a = prev[i];
        const b = next[i];
        if (a === b) continue;
        if (!a || !b) return false;
        if (a.id !== b.id) return false;
        if (a.updatedAt !== b.updatedAt) return false;
        if (a.currentStock !== b.currentStock) return false;
        if (a.quantity !== b.quantity) return false;
        if (a.status !== b.status) return false;
        if (a.netWeightKg !== b.netWeightKg) return false;
        if (a.totalNetWeightKg !== b.totalNetWeightKg) return false;
        if (a.totalBoxes !== b.totalBoxes) return false;
        if (a.name !== b.name) return false;
        if (a.isDeleted !== b.isDeleted) return false;
        if (a.isPendingSync !== b.isPendingSync) return false;
        if (a.bundledLines?.length !== b.bundledLines?.length) return false;
        if (a.bundledSeedlings?.length !== b.bundledSeedlings?.length) return false;
        // Fast path: when both records carry the exact same updatedAt timestamp and key fields match, skip deep check
        if (a.updatedAt && b.updatedAt && a.updatedAt === b.updatedAt) continue;
        if (!isShallowRecordEqual(a, b)) return false;
    }
    return true;
}

// Module-level memoized parser for agrimap-pending-sync so we never JSON.parse it 30-60x during startup
let cachedPendingSyncRaw: string | null = '__INIT__';
let cachedPendingSyncList: any[] = [];

const getCachedPendingSyncQueue = (): any[] => {
    try {
        const raw = localStorage.getItem('agrimap-pending-sync');
        if (raw === cachedPendingSyncRaw) return cachedPendingSyncList;
        cachedPendingSyncRaw = raw;
        if (!raw || raw === '[]') {
            cachedPendingSyncList = [];
            return cachedPendingSyncList;
        }
        const parsed = JSON.parse(raw);
        cachedPendingSyncList = Array.isArray(parsed) ? parsed : [];
        return cachedPendingSyncList;
    } catch {
        cachedPendingSyncList = [];
        return cachedPendingSyncList;
    }
};

export const useFirebaseData = (
    currentUser: User | null, 
    isAuthReady: boolean, 
    activeOrgId: string | null, 
    isSystemAdmin: boolean = false, 
    isConnectionHealthy: boolean = true
) => {
    const [plantationFeatures, setPlantationFeatures] = useState<PlantationFeature[]>([]);
    const [layers, setLayers] = useState<Layer[]>([]);
    const [organizations, setOrganizations] = useState<Organization[]>([]);
    const [memberships, setMemberships] = useState<Membership[]>([]);
    const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
    const [harvestEvents, setHarvestEvents] = useState<HarvestEvent[]>([]);
    const [accounts, setAccounts] = useState<Account[]>([]);
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [workAssignments, setWorkAssignments] = useState<WorkAssignment[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [machinery, setMachinery] = useState<Machinery[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [harvestEntries, setHarvestEntries] = useState<HarvestEntry[]>([]);
    const [pallets, setPallets] = useState<Pallet[]>([]);
    const [harvestLogs, setHarvestLogs] = useState<HarvestLog[]>([]);
    const [inventoryTransactions, setInventoryTransactions] = useState<InventoryTransaction[]>([]);
    const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
    const [harvestedProduce, setHarvestedProduce] = useState<HarvestedProduce[]>([]);
    const [employeeGroups, setEmployeeGroups] = useState<EmployeeGroup[]>([]);
    const [dailyLogs, setDailyLogs] = useState<DailyLogEntry[]>([]);
    const [nutritionPlans, setNutritionPlans] = useState<NutritionPlan[]>([]);
    const [planExecutions, setPlanExecutions] = useState<PlanExecution[]>([]);
    const [forumPosts, setForumPosts] = useState<ForumPost[]>([]);
    const [listings, setListings] = useState<Listing[]>([]);
    const [bids, setBids] = useState<Bid[]>([]);
    const [reviews, setReviews] = useState<Review[]>([]);
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
    const [suppliers, setSuppliers] = useState<Supplier[]>([]);
    const [operationalLogs, setOperationalLogs] = useState<OperationalLog[]>([]);
    const [notes, setNotes] = useState<Note[]>([]);
    const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
    const [systemLogs, setSystemLogs] = useState<SystemLog[]>([]);

    const [discoverableOrganizations, setDiscoverableOrganizations] = useState<Organization[]>([]);
    const [subscriptionRequests, setSubscriptionRequests] = useState<SubscriptionRequest[]>([]);
    const [cropVarieties, setCropVarieties] = useState<string[]>([]);
    const [crops, setCrops] = useState<Crop[]>([]);
    const [allUsers, setAllUsers] = useState<User[]>([]);
    const [deviceRegistry, setDeviceRegistry] = useState<DeviceRegistryRecord[]>([]);
    const [systemNotifications, setSystemNotifications] = useState<SystemNotificationRecord[]>([]);
    const [agronomistDiagnoses, setAgronomistDiagnoses] = useState<AgronomistDiagnosisRecord[]>([]);

    const membershipIdsHash = memberships.map(m => m.id).sort().join(',');

    const mergePendingLocalSyncs = (colName: string, cloudList: any[]): any[] => {
        try {
            const queue = getCachedPendingSyncQueue();
            if (queue.length === 0) return cloudList;
            const pendingForCol = queue.filter(item => 
                (item.status === 'pending' || item.status === 'error' || item.status === 'conflict' || item.status === 'local_synced') && 
                (
                    (item.path && (item.path.startsWith(`${colName}/`) || item.path === colName)) ||
                    (item.category && item.category === colName)
                )
            );
            
            if (pendingForCol.length === 0) return cloudList;
            
            const mergedList = [...cloudList];
            
            pendingForCol.forEach(item => {
                const parts = item.path ? item.path.split('/') : [];
                const docId = parts[1] || item.data?.id || item.id;
                if (!docId) return;
                
                if (item.type === 'delete') {
                    const index = mergedList.findIndex(e => e.id === docId);
                    if (index !== -1) {
                        mergedList.splice(index, 1);
                    }
                } else if (item.type === 'set' || item.type === 'update' || item.type === 'add') {
                    const index = mergedList.findIndex(e => e.id === docId);
                    const rawMerged = { 
                        ...(item.data || {}), 
                        id: docId,
                        isPendingSync: true
                    };
                    const mergedData = sanitizeValueLocal(rawMerged);
                    if (index !== -1) {
                        mergedList[index] = { ...mergedList[index], ...mergedData };
                    } else {
                        mergedList.push(mergedData);
                    }
                }
            });
            
            return mergedList;
        } catch (e) {
            console.warn("Failed to merge pending syncs:", e);
            return cloudList;
        }
    };

    const currentUserId = currentUser?.id ?? null;
    const currentUserIsGuest = Boolean(currentUser?.isGuest);
    const cacheTimerMap = useRef<Map<string, any>>(new Map());

    useEffect(() => {
        return () => {
            cacheTimerMap.current.forEach((timer) => clearTimeout(timer));
            cacheTimerMap.current.clear();
        };
    }, []);

    const saveToCache = (key: string, data: any[]) => {
        if (cacheTimerMap.current.has(key)) {
            clearTimeout(cacheTimerMap.current.get(key));
        }
        const timer = setTimeout(() => {
            cacheTimerMap.current.delete(key);
            const persist = () => {
                try {
                    // Defensive guard: do not wipe local cache with an empty array if cached data exists
                    if (Array.isArray(data) && data.length === 0) {
                        const existingStr = safeStorage.getItem(`fb_cache_${key}`);
                        if (existingStr && existingStr.length > 2) {
                            return;
                        }
                    }
                    safeStorage.setItem(`fb_cache_${key}`, JSON.stringify(data));
                } catch (e) {
                    console.warn(`Failed to save ${key} to cache:`, e);
                }
            };
            if (typeof window !== 'undefined' && typeof (window as any).requestIdleCallback === 'function') {
                (window as any).requestIdleCallback(persist, { timeout: 2000 });
            } else {
                persist();
            }
        }, 1500);
        cacheTimerMap.current.set(key, timer);
    };

    useEffect(() => {
        // Lightweight initial hydration ONLY for top-level org/membership context so the header & org switcher
        // paint immediately without synchronously parsing all 30 collections twice on boot.
        const bootMap: { [key: string]: React.Dispatch<React.SetStateAction<any[]>> } = {
            'organizations': setOrganizations,
            'memberships': setMemberships,
            'discoverableOrganizations': setDiscoverableOrganizations
        };

        Object.entries(bootMap).forEach(([key, setter]) => {
            try {
                const cached = safeStorage.getItem(`fb_cache_${key}`);
                if (cached) {
                    const data = JSON.parse(cached);
                    if (Array.isArray(data) && data.length > 0) {
                        setter(mergePendingLocalSyncs(key, data));
                    }
                }
            } catch (e) {
                console.warn(`Failed to recover ${key} from cache:`, e);
            }
        });
    }, []);

    useEffect(() => {
        if (!USE_FIREBASE || currentUser?.id === 'root-system') {
            const savedOrgs = safeStorage.safeParse(localStorage.getItem('mock_organizations'), []);
            const savedMemberships = safeStorage.safeParse(localStorage.getItem('mock_memberships'), []);
            const savedUsers = safeStorage.safeParse(localStorage.getItem('mock_users'), []);
            const savedCrops = safeStorage.safeParse(localStorage.getItem('mock_crops'), []);
            
            // Filter organizations and memberships for non-admins in mock mode
            if (!isSystemAdmin) {
                const userMems = savedMemberships.filter((m: any) => m.userId === currentUser?.id);
                // Deduplicate by id
                const uniqueMems = Array.from(new Map(userMems.map((m: any) => [m.id, m])).values()) as Membership[];
                const userOrgIds = uniqueMems.map((m: any) => m.organizationId);
                setMemberships(uniqueMems);
                setOrganizations(savedOrgs.filter((o: any) => userOrgIds.includes(o.id)));
                setCrops(savedCrops.filter((c: any) => userOrgIds.includes(c.organizationId)));
                setAllUsers([]);
            } else {
                setOrganizations(savedOrgs);
                const uniqueAllMems = Array.from(new Map(savedMemberships.map((m: any) => [m.id, m])).values()) as Membership[];
                setMemberships(uniqueAllMems);
                setCrops(savedCrops);
                setAllUsers(savedUsers.length > 0 ? savedUsers : [
                    { id: 'mock-root', name: 'Nishno Root', globalUniqueId: 'G-001', individualUniqueId: 'I-001', activeRole: 'individual', email: 'nishno@agrimap.pro', roles: ['ROOT_SUPER_ADMIN'], status: 'active', createdAt: new Date().toISOString(), verificationStatus: 'verified', country: 'Georgia', subscriptionType: 'Enterprise', aiQueryCount: 0, isProfileDiscoverable: true },
                    { id: 'mock-user', name: 'Test User', globalUniqueId: 'G-002', individualUniqueId: 'I-002', activeRole: 'individual', email: 'test@example.com', roles: ['Guest'], status: 'active', createdAt: new Date().toISOString(), verificationStatus: 'unverified', country: 'Georgia', subscriptionType: 'Free', aiQueryCount: 0, isProfileDiscoverable: true }
                ]);
            }
            return;
        }

        if (!isAuthReady || !currentUser || currentUser.isGuest || !auth.currentUser) {
            // Optimization: If we have cached data, don't clear it immediately to prevent jumpy UI
            // Only clear if auth is ready and we confirmed the user is truly a guest or signed out
            if (isAuthReady) {
                setOrganizations([]);
                setMemberships([]);
                setPlantationFeatures([]);
                setLayers([]);
                setInventoryItems([]);
                setHarvestEvents([]);
                setAccounts([]);
                setTransactions([]);
                setWorkAssignments([]);
                setEmployees([]);
                setMachinery([]);
                setProjects([]);
                setHarvestEntries([]);
                setPallets([]);
                setHarvestLogs([]);
                setInventoryTransactions([]);
                setEmployeeGroups([]);
                setDailyLogs([]);
                setNutritionPlans([]);
                setPlanExecutions([]);
                setForumPosts([]);
                setListings([]);
                setBids([]);
                setReviews([]);
                setAlerts([]);
                setPurchaseOrders([]);
                setSuppliers([]);
                setOperationalLogs([]);
                setNotes([]);
                setCheckpoints([]);
                setSystemLogs([]);
                setCropVarieties([]);
            }
            return;
        }

        // 1. Memberships (to know which orgs the user belongs to)
        const membershipsQuery = isSystemAdmin 
            ? query(collection(db, 'memberships'))
            : query(collection(db, 'memberships'), where('userId', '==', currentUser.id));
        
        const unsubscribeMemberships = onSnapshot(membershipsQuery, (snapshot) => {
            const mems = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as unknown as Membership));
            // Deduplicate memberships by id
            const uniqueMems = Array.from(new Map(mems.map(m => [m.id, m])).values()) as Membership[];
            
            // Only update if IDs have changed to prevent downstream listener cycles
            setMemberships(prev => {
                const prevIds = prev.map(m => m.id).sort().join(',');
                const nextIds = uniqueMems.map(m => m.id).sort().join(',');
                if (prevIds === nextIds) return prev;
                saveToCache('memberships', uniqueMems);
                return uniqueMems;
            });
        }, (error) => {
            const msg = String(error instanceof Error ? error.message : error).toLowerCase();
            if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                handleFirestoreError(error, 'list', 'memberships');
            }
        });

        // 1.1 Discoverable Professional Users, Projects & Admin Scans — staggered (+900ms) so initial
        // Dashboard render and primary Firestore listeners never contend for IndexedDB or main-thread CPU
        let isCancelled = false;
        let unsubscribePublicUsers = () => {};
        let unsubscribeProjects = () => {};
        let unsubscribeAdminUsers = () => {};

        const deferredMetaTimer = setTimeout(() => {
            if (isCancelled) return;

            const publicUsersQuery = query(
                collection(db, 'users'), 
                where('isProfileDiscoverable', '==', true),
                limit(200)
            );
            unsubscribePublicUsers = onSnapshot(publicUsersQuery, (snapshot) => {
                const users = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as User));
                setAllUsers(prev => {
                    if (prev.length === users.length && computeUsersFingerprint(prev) === computeUsersFingerprint(users)) {
                        return prev;
                    }
                    return users;
                });
            }, (error) => {
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', 'users_discoverable');
                }
            });

            // 2. User Projects (Saved across logins)
            const projectsQuery = query(
                collection(db, 'projects'), 
                where('userId', '==', currentUser.id)
            );
            unsubscribeProjects = onSnapshot(projectsQuery, (snapshot) => {
                const ps = snapshot.docs.map(doc => {
                    const data = doc.data() as Project;
                    if (data.data) {
                        if (data.data.plantationFeatures) {
                            data.data.plantationFeatures = data.data.plantationFeatures.map(f => {
                                if (typeof f.geometry === 'string') {
                                    try { f.geometry = JSON.parse(f.geometry); } catch (e) {}
                                }
                                return f;
                            });
                        }
                        if (data.data.harvestLogs) {
                            data.data.harvestLogs = data.data.harvestLogs.map(l => {
                                if (typeof l.geometry === 'string') {
                                    try { l.geometry = JSON.parse(l.geometry); } catch (e) {}
                                }
                                return l;
                            });
                        }
                        if (data.data.operationalLogs) {
                            data.data.operationalLogs = data.data.operationalLogs.map(l => {
                                if (typeof l.geometry === 'string') {
                                    try { l.geometry = JSON.parse(l.geometry); } catch (e) {}
                                }
                                return l;
                            });
                        }
                    }
                    return { ...data, id: doc.id } as Project;
                });
                setProjects(prev => areCollectionsEqual(prev, ps) ? prev : ps);
            }, (error) => {
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', 'projects');
                }
            });

            // 3. All Users (for Root Admin - Full Scan)
            if (isSystemAdmin) {
                const adminUsersQuery = query(collection(db, 'users'));
                const unsubAdminAll = onSnapshot(adminUsersQuery, (snapshot) => {
                    const adminAllUsers = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as User));
                    setAllUsers(prev => {
                        const map = new Map(prev.map(u => [u.id, u]));
                        adminAllUsers.forEach(u => map.set(u.id, u));
                        const merged = Array.from(map.values());
                        if (prev.length === merged.length && computeUsersFingerprint(prev) === computeUsersFingerprint(merged)) {
                            return prev;
                        }
                        return merged;
                    });
                }, (error) => {
                    const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                    if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                        handleFirestoreError(error, 'list', 'users');
                    }
                });

                const subReqUnsub = onSnapshot(collection(db, 'subscriptionRequests'), (snapshot) => {
                    const nextReqs = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as SubscriptionRequest));
                    setSubscriptionRequests(prev => areCollectionsEqual(prev, nextReqs) ? prev : nextReqs);
                }, (error) => {
                    const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                    if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                        handleFirestoreError(error, 'list', 'subscriptionRequests');
                    }
                });

                unsubscribeAdminUsers = () => {
                    unsubAdminAll();
                    subReqUnsub();
                };
            }
        }, 900);

        return () => {
            isCancelled = true;
            clearTimeout(deferredMetaTimer);
            unsubscribeMemberships();
            unsubscribeProjects();
            unsubscribePublicUsers();
            unsubscribeAdminUsers();
        };
    }, [currentUserId, currentUserIsGuest, isAuthReady, isSystemAdmin]);

    const userOrgIds = useMemo(() => {
        return Array.from(new Set(memberships.map(m => m.organizationId))).sort();
    }, [memberships]);

    const userOrgIdsHash = useMemo(() => {
        return userOrgIds.join(',');
    }, [userOrgIds]);

    // Stabilized org scope key: only depends on userOrgIdsHash when viewing 'ALL' as a non-admin.
    // Prevents tearing down & re-subscribing 30+ Firestore listeners when memberships arrive on startup!
    const effectiveOrgScopeKey = useMemo(() => {
        if (activeOrgId === 'ALL' && !isSystemAdmin) {
            return `ALL:${userOrgIdsHash}`;
        }
        return activeOrgId || 'personal';
    }, [activeOrgId, isSystemAdmin, userOrgIdsHash]);

    const lastHydratedScopeRef = useRef<string | null>(null);

    useEffect(() => {
        if (!USE_FIREBASE || currentUserId === 'root-system') return;
        if (!isAuthReady || !currentUserId || currentUserIsGuest || !auth.currentUser) return;

        // 3. Derive user organizations from discoverableOrganizations (preventing duplicate onSnapshot assertion failures)
        const nextOrgs = isSystemAdmin
            ? discoverableOrganizations
            : discoverableOrganizations.filter(o => userOrgIds.includes(o.id));
        setOrganizations(prev => {
            if (areCollectionsEqual(prev, nextOrgs)) return prev;
            saveToCache('organizations', nextOrgs);
            return nextOrgs;
        });
    }, [discoverableOrganizations, userOrgIdsHash, isSystemAdmin, isAuthReady, currentUserId, currentUserIsGuest]);

    useEffect(() => {
        if (currentUser?.id === 'root-system') return;
        if (!isAuthReady) return;

        if (!USE_FIREBASE) {
            // Mock mode: Filter from local storage
            const mockOrgsStr = localStorage.getItem('mock_organizations') || '[]';
            try {
                const orgs: Organization[] = JSON.parse(mockOrgsStr);
                setDiscoverableOrganizations(orgs);
            } catch (e) {
                setDiscoverableOrganizations([]);
            }
            return;
        }

        // 4. Discoverable Organizations (for Communication/Partners module & Registration Search)
        const discoverableQuery = collection(db, 'organizations');
        const unsubscribeDiscoverable = onSnapshot(discoverableQuery, (snapshot) => {
            const orgs = snapshot.docs.map(doc => {
                const data = doc.data() as any;
                if (typeof data.areaGeometry === 'string') {
                    try { data.areaGeometry = JSON.parse(data.areaGeometry); } catch (e) {}
                }
                return { ...data, id: doc.id } as Organization;
            });
            
            if (orgs.length === 0) {
                console.log("[useFirebaseData] organizations empty in Cloud. Launching auto-seed with default companies...");
                setDiscoverableOrganizations(DEFAULT_COMPANIES);
                saveToCache('discoverableOrganizations', DEFAULT_COMPANIES);
                
                // Seed them in the background
                DEFAULT_COMPANIES.forEach((c) => {
                    setDoc(doc(db, 'organizations', c.id), c).catch(e => {
                        console.warn("[useFirebaseData] Failed to seed default organization doc", c.id, e);
                    });
                });
            } else {
                setDiscoverableOrganizations(prev => {
                    if (areCollectionsEqual(prev, orgs)) return prev;
                    saveToCache('discoverableOrganizations', orgs);
                    return orgs;
                });
            }
        }, (error) => {
            const msg = String(error instanceof Error ? error.message : error).toLowerCase();
            if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                handleFirestoreError(error, 'list', 'organizations_discoverable');
            }
            // Fallback to cache or fallback list so search fields are populated even with restriction/error
            try {
                const cached = localStorage.getItem('fb_cache_discoverableOrganizations');
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        setDiscoverableOrganizations(parsed);
                        return;
                    }
                }
            } catch (e) {}
            setDiscoverableOrganizations(DEFAULT_COMPANIES);
        });

        return () => unsubscribeDiscoverable();
    }, [currentUserId, isAuthReady]);

    useEffect(() => {
        // Only reset company-specific data when switching from one org scope to a DIFFERENT org scope
        const isSwitchingOrg = lastHydratedScopeRef.current !== null && lastHydratedScopeRef.current !== effectiveOrgScopeKey;
        if (isSwitchingOrg) {
            setInventoryItems([]);
            setHarvestEvents([]);
            setAccounts([]);
            setTransactions([]);
            setWorkAssignments([]);
            setEmployees([]);
            setMachinery([]);
            setPlantationFeatures([]);
            setLayers([{ id: 'root', name: 'ROOT', isFolder: true, isVisible: true }]);
            setHarvestEntries([]);
            setPallets([]);
            setHarvestLogs([]);
            setInventoryTransactions([]);
            setEmployeeGroups([]);
            setDailyLogs([]);
            setNutritionPlans([]);
            setPlanExecutions([]);
            setForumPosts([]);
            setListings([]);
            setBids([]);
            setReviews([]);
            setAlerts([]);
            setPurchaseOrders([]);
            setSuppliers([]);
            setOperationalLogs([]);
            setNotes([]);
            setCheckpoints([]);
            setSystemLogs([]);
        }

        if (!isAuthReady || !currentUser || currentUser.isGuest) return;
        lastHydratedScopeRef.current = effectiveOrgScopeKey;

        let isCancelled = false;

        const hydrateFromCache = (key: string, setter: (data: any[]) => void, transform?: (data: any) => any) => {
            if (isCancelled) return;
            let all = safeStorage.safeParse(safeStorage.getItem(`fb_cache_${key}`), []);
            if (!Array.isArray(all) || all.length === 0) {
                all = safeStorage.safeParse(localStorage.getItem(`mock_${key}`), []);
            }
            let filtered = Array.isArray(all) ? all.filter((item: any) => {
                if (activeOrgId === 'ALL' && isSystemAdmin) return true;
                if (activeOrgId === 'ALL') {
                    return userOrgIds.includes(item.organizationId);
                }
                const itemOrgId = item.organizationId || null;
                const activeId = activeOrgId || null;
                return itemOrgId === activeId || !itemOrgId;
            }) : [];

            if (['plantationFeatures', 'notes', 'checkpoints', 'harvestLogs', 'operationalLogs'].includes(key)) {
                filtered = filtered.map(item => {
                    const parsed = transform ? transform(item) : item;
                    if (parsed && 'geometry' in parsed) {
                        parsed.geometry = cleanGeometryLocal(parsed.geometry);
                    }
                    return parsed;
                }).filter(item => {
                    if (item && 'geometry' in item) {
                        return item.geometry !== null;
                    }
                    return true;
                });
                const merged = mergePendingLocalSyncs(key, filtered);
                if (merged.length > 0 || isSwitchingOrg) {
                    setter(merged);
                }
            } else {
                const transformed = transform ? filtered.map(transform) : filtered;
                const merged = mergePendingLocalSyncs(key, transformed);
                if (merged.length > 0 || isSwitchingOrg) {
                    setter(merged);
                }
            }
        };

        // Tier 0 cache hydration (immediate Dashboard essentials)
        hydrateFromCache('workAssignments', setWorkAssignments);
        hydrateFromCache('harvestEvents', setHarvestEvents);
        hydrateFromCache('employees', setEmployees);
        hydrateFromCache('crops', setCrops);
        hydrateFromCache('alerts', setAlerts);
        hydrateFromCache('plantationFeatures', setPlantationFeatures, (data) => {
            if (typeof data.geometry === 'string') {
                try { data.geometry = JSON.parse(data.geometry); } catch (e) {}
            }
            return data;
        });

        // Tier 1/2 cache hydration deferred slightly so first Dashboard paint is instant (<16ms)
        const deferredCacheTimer = setTimeout(() => {
            if (isCancelled) return;
            hydrateFromCache('inventoryItems', setInventoryItems);
            hydrateFromCache('accounts', setAccounts);
            hydrateFromCache('transactions', setTransactions);
            hydrateFromCache('employeeGroups', setEmployeeGroups);
            hydrateFromCache('machinery', setMachinery);
            hydrateFromCache('layers', (data) => setLayers(prev => [...prev.filter(l => l.id === 'root'), ...data]));
            hydrateFromCache('harvestEntries', setHarvestEntries);
            hydrateFromCache('pallets', setPallets);
            hydrateFromCache('harvestLogs', setHarvestLogs);
            hydrateFromCache('inventoryTransactions', setInventoryTransactions);
            hydrateFromCache('stockTransactions', setStockTransactions);
            hydrateFromCache('harvestedProduce', setHarvestedProduce);
            hydrateFromCache('dailyLogs', setDailyLogs);
            hydrateFromCache('nutritionPlans', setNutritionPlans);
            hydrateFromCache('planExecutions', setPlanExecutions);
            hydrateFromCache('forumPosts', setForumPosts);
            hydrateFromCache('listings', setListings);
            hydrateFromCache('bids', setBids);
            hydrateFromCache('reviews', setReviews);
            hydrateFromCache('purchaseOrders', setPurchaseOrders);
            hydrateFromCache('suppliers', setSuppliers);
            hydrateFromCache('operationalLogs', setOperationalLogs);
            hydrateFromCache('notes', setNotes);
            hydrateFromCache('checkpoints', setCheckpoints);
            hydrateFromCache('systemLogs', setSystemLogs);
        }, 120);

        if (!USE_FIREBASE || currentUser?.id === 'root-system') {
            return () => {
                isCancelled = true;
                clearTimeout(deferredCacheTimer);
            };
        }

        if (!auth.currentUser) {
            return () => {
                isCancelled = true;
                clearTimeout(deferredCacheTimer);
            };
        }

        // Chunked setup for stability
        const unsubscribes: (() => void)[] = [];

        const orgFilter = (activeOrgId === 'ALL' && isSystemAdmin)
            ? null 
            : activeOrgId === 'ALL' 
                ? where('organizationId', 'in', userOrgIds.length > 0 ? userOrgIds.slice(0, 10) : ['none']) 
                : where('organizationId', '==', activeOrgId);

        const isFastValidPoint = (g: any): boolean =>
            Array.isArray(g) && g.length === 2 && typeof g[0] === 'number' && typeof g[1] === 'number' && Number.isFinite(g[0]) && Number.isFinite(g[1]);

        const parseItemGeometries = (item: any): any => {
            if (!item || typeof item !== 'object') return item;
            let docData = item;
            let cloned = false;

            if ('geometry' in docData && !isFastValidPoint(docData.geometry)) {
                const cleaned = cleanGeometryLocal(docData.geometry);
                if (cleaned !== docData.geometry) {
                    docData = { ...docData, geometry: cleaned };
                    cloned = true;
                }
            }

            // Fast-path bundled arrays: only clone elements whose geometry actually needs string parsing / cleaning
            if (docData.bundledLines && Array.isArray(docData.bundledLines)) {
                let anyLineChanged = false;
                const nextLines = docData.bundledLines.map((ln: any) => {
                    const parsedLn = parseItemGeometries(ln);
                    if (parsedLn !== ln) anyLineChanged = true;
                    return parsedLn;
                });
                if (anyLineChanged) {
                    docData = cloned ? docData : { ...docData };
                    docData.bundledLines = nextLines;
                    cloned = true;
                }
            }
            if (docData.bundledSeedlings && Array.isArray(docData.bundledSeedlings)) {
                let anySeedChanged = false;
                const nextSeedlings = docData.bundledSeedlings.map((sd: any) => {
                    if (sd && typeof sd === 'object' && isFastValidPoint(sd.geometry)) return sd;
                    const parsedSd = parseItemGeometries(sd);
                    if (parsedSd !== sd) anySeedChanged = true;
                    return parsedSd;
                });
                if (anySeedChanged) {
                    docData = cloned ? docData : { ...docData };
                    docData.bundledSeedlings = nextSeedlings;
                    cloned = true;
                }
            }

            return docData;
        };

        const setupListener = (colName: string, setter: React.Dispatch<React.SetStateAction<any[]>>, transform?: (doc: any) => any, bypassOrgFilter: boolean = false) => {
            if (isCancelled) return;
            const q = (orgFilter && !bypassOrgFilter)
                ? query(collection(db, colName), orgFilter) 
                : query(collection(db, colName));

            const unsub = onSnapshot(q, (snapshot) => {
                const data = snapshot.docs.map(doc => {
                    const rawData = { ...doc.data(), id: doc.id };
                    const parsedData = parseItemGeometries(rawData);
                    return transform ? transform(parsedData) : parsedData;
                }).filter(item => {
                    if (item && 'geometry' in item) {
                        return item.geometry !== null;
                    }
                    return true;
                });
                
                if (data.length > 0) {
                    setter(prev => {
                        if (areCollectionsEqual(prev, data)) return prev;
                        saveToCache(colName, data);
                        return data;
                    });
                } else {
                    const cached = safeStorage.safeParse(safeStorage.getItem(`fb_cache_${colName}`), []);
                    let fallback = Array.isArray(cached) && cached.length > 0 ? cached : safeStorage.safeParse(localStorage.getItem(`mock_${colName}`), []);
                    if (activeOrgId && activeOrgId !== 'ALL') {
                        fallback = fallback.filter((i: any) => (i.organizationId || 'personal') === activeOrgId || !i.organizationId);
                    }
                    const merged = mergePendingLocalSyncs(colName, fallback);
                    if (merged.length > 0) {
                        setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                    }
                }
            }, (error) => {
                console.warn(`Firestore listener error on ${colName}, falling back to cache:`, error);
                const cached = safeStorage.safeParse(safeStorage.getItem(`fb_cache_${colName}`), []);
                let fallback = Array.isArray(cached) && cached.length > 0 ? cached : safeStorage.safeParse(localStorage.getItem(`mock_${colName}`), []);
                if (activeOrgId && activeOrgId !== 'ALL') {
                    fallback = fallback.filter((i: any) => (i.organizationId || 'personal') === activeOrgId || !i.organizationId);
                }
                const merged = mergePendingLocalSyncs(colName, fallback);
                if (merged.length > 0) {
                    setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                }
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', colName);
                }
            });
            unsubscribes.push(unsub);
        };

        // GROUP 1: Map Core Data — plantationFeatures immediately; secondary map layers staggered (+350ms)
        setupListener('plantationFeatures', setPlantationFeatures);

        const deferredMapTimer = setTimeout(() => {
            if (isCancelled) return;
            setupListener('layers', setLayers);
            setupListener('notes', setNotes);
            setupListener('checkpoints', setCheckpoints);

            // Fetch org-scoped users for non-admin HR visibility (admins already subscribe to full users collection above)
            if (!isSystemAdmin && activeOrgId && activeOrgId !== 'ALL') {
                const usersQ = query(collection(db, 'users'), where('organizationId', '==', activeOrgId));
                
                const unsubUsers = onSnapshot(usersQ, (snapshot) => {
                    const orgUsers = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as User));
                    setAllUsers(prev => {
                        const map = new Map(prev.map(u => [u.id, u]));
                        orgUsers.forEach(u => map.set(u.id, u));
                        const merged = Array.from(map.values());
                        if (prev.length === merged.length && computeUsersFingerprint(prev) === computeUsersFingerprint(merged)) {
                            return prev;
                        }
                        return merged;
                    });
                }, (error) => {
                    console.warn("Failed to sync users - check security rules:", error);
                });
                unsubscribes.push(unsubUsers);
            }
        }, 350);

        return () => {
            isCancelled = true;
            clearTimeout(deferredCacheTimer);
            clearTimeout(deferredMapTimer);
            unsubscribes.forEach(u => u());
        };
    }, [currentUserId, isAuthReady, effectiveOrgScopeKey, isSystemAdmin]);

    useEffect(() => {
        if (!USE_FIREBASE || currentUser?.id === 'root-system' || !isAuthReady || !currentUser || currentUser.isGuest || !auth.currentUser) return;

        let isCancelled = false;
        const unsubscribes: (() => void)[] = [];
        const orgFilter = (activeOrgId === 'ALL' && isSystemAdmin)
            ? null 
            : activeOrgId === 'ALL' 
                ? where('organizationId', 'in', userOrgIds.length > 0 ? userOrgIds.slice(0, 10) : ['none']) 
                : where('organizationId', '==', activeOrgId);

        const setupListener = (colName: string, setter: React.Dispatch<React.SetStateAction<any[]>>) => {
            if (isCancelled) return;
            const q = orgFilter ? query(collection(db, colName), orgFilter) : query(collection(db, colName));
            const unsub = onSnapshot(q, (snapshot) => {
                const data = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
                if (data.length > 0) {
                    const merged = mergePendingLocalSyncs(colName, data);
                    setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                    saveToCache(colName, merged);
                } else {
                    const cached = safeStorage.safeParse(safeStorage.getItem(`fb_cache_${colName}`), []);
                    let fallback = Array.isArray(cached) && cached.length > 0 ? cached : safeStorage.safeParse(localStorage.getItem(`mock_${colName}`), []);
                    if (activeOrgId && activeOrgId !== 'ALL') {
                        fallback = fallback.filter((i: any) => (i.organizationId || 'personal') === activeOrgId || !i.organizationId);
                    }
                    const merged = mergePendingLocalSyncs(colName, fallback);
                    if (merged.length > 0) {
                        setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                    }
                }
            }, (error) => {
                console.warn(`Firestore listener error on ${colName}, falling back to cache:`, error);
                const cached = safeStorage.safeParse(safeStorage.getItem(`fb_cache_${colName}`), []);
                let fallback = Array.isArray(cached) && cached.length > 0 ? cached : safeStorage.safeParse(localStorage.getItem(`mock_${colName}`), []);
                if (activeOrgId && activeOrgId !== 'ALL') {
                    fallback = fallback.filter((i: any) => (i.organizationId || 'personal') === activeOrgId || !i.organizationId);
                }
                const merged = mergePendingLocalSyncs(colName, fallback);
                if (merged.length > 0) {
                    setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                }
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', colName);
                }
            });
            unsubscribes.push(unsub);
        };

        // GROUP 2: Primary Operational Data (Tier 0 immediate for Dashboard widgets)
        setupListener('workAssignments', setWorkAssignments);
        setupListener('harvestEvents', setHarvestEvents);
        setupListener('employees', setEmployees);
        setupListener('crops', setCrops);

        // Secondary Operational Data (Tier 1 staggered +300ms)
        const tier1Timer = setTimeout(() => {
            if (isCancelled) return;
            setupListener('inventoryItems', setInventoryItems);
            setupListener('accounts', setAccounts);
            setupListener('transactions', setTransactions);
            setupListener('machinery', setMachinery);
        }, 300);

        return () => {
            isCancelled = true;
            clearTimeout(tier1Timer);
            unsubscribes.forEach(u => u());
        };
    }, [currentUserId, isAuthReady, effectiveOrgScopeKey, isSystemAdmin]);

    useEffect(() => {
        if (!USE_FIREBASE || currentUser?.id === 'root-system' || !isAuthReady || !currentUser || currentUser.isGuest || !auth.currentUser) return;

        let isCancelled = false;
        const unsubscribes: (() => void)[] = [];
        const orgFilter = (activeOrgId === 'ALL' && isSystemAdmin)
            ? null 
            : activeOrgId === 'ALL' 
                ? where('organizationId', 'in', userOrgIds.length > 0 ? userOrgIds.slice(0, 10) : ['none']) 
                : where('organizationId', '==', activeOrgId);

        const setupListener = (colName: string, setter: React.Dispatch<React.SetStateAction<any[]>>, useFilter: boolean = true) => {
            if (isCancelled) return;
            const filter = useFilter ? orgFilter : null;
            const q = filter ? query(collection(db, colName), filter) : query(collection(db, colName));
            const unsub = onSnapshot(q, (snapshot) => {
                const data = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
                if (data.length > 0) {
                    const merged = mergePendingLocalSyncs(colName, data);
                    setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                    saveToCache(colName, merged);
                } else {
                    const cached = safeStorage.safeParse(safeStorage.getItem(`fb_cache_${colName}`), []);
                    let fallback = Array.isArray(cached) && cached.length > 0 ? cached : safeStorage.safeParse(localStorage.getItem(`mock_${colName}`), []);
                    if (activeOrgId && activeOrgId !== 'ALL') {
                        fallback = fallback.filter((i: any) => (i.organizationId || 'personal') === activeOrgId || !i.organizationId);
                    }
                    const merged = mergePendingLocalSyncs(colName, fallback);
                    if (merged.length > 0) {
                        setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                    }
                }
            }, (error) => {
                console.warn(`Firestore listener error on ${colName}, falling back to cache:`, error);
                const cached = safeStorage.safeParse(safeStorage.getItem(`fb_cache_${colName}`), []);
                let fallback = Array.isArray(cached) && cached.length > 0 ? cached : safeStorage.safeParse(localStorage.getItem(`mock_${colName}`), []);
                if (activeOrgId && activeOrgId !== 'ALL') {
                    fallback = fallback.filter((i: any) => (i.organizationId || 'personal') === activeOrgId || !i.organizationId);
                }
                const merged = mergePendingLocalSyncs(colName, fallback);
                if (merged.length > 0) {
                    setter(prev => areCollectionsEqual(prev, merged) ? prev : merged);
                }
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', colName);
                }
            });
            unsubscribes.push(unsub);
        };

        // GROUP 3: Agri-Science & Planning — staggered (+550ms) so initial Dashboard frame never stalls
        const tier2Timer = setTimeout(() => {
            if (isCancelled) return;
            setupListener('harvestEntries', setHarvestEntries);
            setupListener('nutritionPlans', setNutritionPlans);
            setupListener('pallets', setPallets);
            setupListener('employeeGroups', setEmployeeGroups);
        }, 550);

        const tier3Timer = setTimeout(() => {
            if (isCancelled) return;
            setupListener('inventoryTransactions', setInventoryTransactions);
            setupListener('stockTransactions', setStockTransactions);
            setupListener('harvestedProduce', setHarvestedProduce);
            setupListener('planExecutions', setPlanExecutions);
        }, 1050);

        return () => {
            isCancelled = true;
            clearTimeout(tier2Timer);
            clearTimeout(tier3Timer);
            unsubscribes.forEach(u => u());
        };
    }, [currentUserId, isAuthReady, effectiveOrgScopeKey, isSystemAdmin]);

    useEffect(() => {
        if (!USE_FIREBASE || currentUser?.id === 'root-system' || !isAuthReady || !currentUser || currentUser.isGuest || !auth.currentUser) return;

        let isCancelled = false;
        const unsubscribes: (() => void)[] = [];

        const orgFilter = (activeOrgId === 'ALL' && isSystemAdmin)
            ? null 
            : activeOrgId === 'ALL' 
                ? where('organizationId', 'in', userOrgIds.length > 0 ? userOrgIds.slice(0, 10) : ['none']) 
                : where('organizationId', '==', activeOrgId);

        const setupListener = (colName: string, setter: React.Dispatch<React.SetStateAction<any[]>>, useFilter: boolean = true) => {
            if (isCancelled) return;
            const filter = useFilter ? orgFilter : null;
            const q = filter ? query(collection(db, colName), filter) : query(collection(db, colName));
            const unsub = onSnapshot(q, (snapshot) => {
                const data = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
                if (colName === 'alerts') {
                    setter(prev => {
                        const map = new Map(prev.filter((a: any) => a?.recipientId === currentUser.id).map((a: any) => [a.id, a]));
                        data.forEach((a: any) => map.set(a.id, a));
                        const merged = Array.from(map.values());
                        if (areCollectionsEqual(prev, merged)) return prev;
                        saveToCache(colName, merged);
                        return merged;
                    });
                } else {
                    setter(prev => {
                        if (areCollectionsEqual(prev, data)) return prev;
                        saveToCache(colName, data);
                        return data;
                    });
                }
            }, (error) => {
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', colName);
                }
            });
            unsubscribes.push(unsub);
        };

        // Alerts load early (+180ms) for header bell & planner widget
        const alertsTimer = setTimeout(() => {
            if (isCancelled) return;
            const personalAlertsQuery = query(collection(db, 'alerts'), where('recipientId', '==', currentUser.id));
            const unsubscribePersonalAlerts = onSnapshot(personalAlertsQuery, (snapshot) => {
                const personalAlerts = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Alert));
                setAlerts(prev => {
                    const map = new Map(prev.map(a => [a.id, a]));
                    personalAlerts.forEach(a => map.set(a.id, a));
                    const merged = Array.from(map.values());
                    return areCollectionsEqual(prev, merged) ? prev : merged;
                });
            }, (error) => {
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', 'alerts_personal');
                }
            });
            unsubscribes.push(unsubscribePersonalAlerts);
            setupListener('alerts', setAlerts);
        }, 180);

        // GROUP 4: Social, Marketplace, Procurement & Device Streams — staggered (+1200ms) with bounded forumPosts
        const socialTimer = setTimeout(() => {
            if (isCancelled) return;

            const chatChannelsQuery = query(
                collection(db, 'forumPosts'), 
                orderBy('timestamp', 'desc'),
                limit(150)
            );
            const unsubscribeGlobalChats = onSnapshot(chatChannelsQuery, (snapshot) => {
                const posts = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as ForumPost));
                setForumPosts(prev => {
                    const map = new Map(prev.map(p => [p.id, p]));
                    posts.forEach(p => {
                        const isDM = p.isDirectMessage;
                        const hubType = p.hubType || 'regional';
                        const isMyDM = isDM && (p.authorId === currentUser.id || p.recipientId === currentUser.id);
                        const isInternalForMyOrg = hubType === 'internal' && (userOrgIds.includes(p.organizationId || '') || (p.organizationId === 'personal' && p.authorId === currentUser.id));
                        const isPublicHub = hubType === 'global' || hubType === 'regional';
                        if (isMyDM || isInternalForMyOrg || isPublicHub) map.set(p.id, p);
                    });
                    const sorted = Array.from(map.values()).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
                    return areCollectionsEqual(prev, sorted) ? prev : sorted;
                });
            }, (error) => {
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', 'forumPosts');
                }
            });
            unsubscribes.push(unsubscribeGlobalChats);

            setupListener('listings', setListings, false);
            setupListener('bids', setBids, false);
            setupListener('reviews', setReviews, false);
            setupListener('purchaseOrders', setPurchaseOrders);
            setupListener('suppliers', setSuppliers);
            setupListener('deviceRegistry', setDeviceRegistry);
            setupListener('systemNotifications', setSystemNotifications);
            setupListener('agronomistDiagnoses', setAgronomistDiagnoses);

            const qVarieties = orgFilter 
                ? query(collection(db, 'cropVarieties'), orgFilter) 
                : query(collection(db, 'cropVarieties'));
            const unsubVarieties = onSnapshot(qVarieties, (snapshot) => {
                const names = snapshot.docs.map(doc => doc.data().name as string);
                setCropVarieties(prev => {
                    const prevStr = [...prev].sort().join(',');
                    const nextStr = [...names].sort().join(',');
                    if (prevStr === nextStr) return prev;
                    saveToCache('cropVarieties', names);
                    return names;
                });
            }, (error) => {
                const msg = String(error instanceof Error ? error.message : error).toLowerCase();
                if (!msg.includes('permission-denied') && !msg.includes('insufficient permissions')) {
                    handleFirestoreError(error, 'list', 'cropVarieties');
                }
            });
            unsubscribes.push(unsubVarieties);
        }, 1200);

        return () => {
            isCancelled = true;
            clearTimeout(alertsTimer);
            clearTimeout(socialTimer);
            unsubscribes.forEach(u => u());
        };
    }, [currentUserId, isAuthReady, effectiveOrgScopeKey, isSystemAdmin]);

    // Per-collection memoized sanitization: each collection is only sanitized when THAT collection changes,
    // preserving referential equality across renders so downstream memoized components/maps don't recompute.
    const sPlantationFeatures = useMemo(() => sanitizeCollection(plantationFeatures), [plantationFeatures]);
    const sLayers = useMemo(() => sanitizeCollection(layers), [layers]);
    const sOrganizations = useMemo(() => sanitizeCollection(organizations), [organizations]);
    const sMemberships = useMemo(() => sanitizeCollection(memberships), [memberships]);
    const sInventoryItems = useMemo(() => sanitizeCollection(inventoryItems), [inventoryItems]);
    const sHarvestEvents = useMemo(() => sanitizeCollection(harvestEvents), [harvestEvents]);
    const sAccounts = useMemo(() => sanitizeCollection(accounts), [accounts]);
    const sTransactions = useMemo(() => sanitizeCollection(transactions), [transactions]);
    const sWorkAssignments = useMemo(() => sanitizeCollection(workAssignments), [workAssignments]);
    const sEmployees = useMemo(() => sanitizeCollection(employees), [employees]);
    const sMachinery = useMemo(() => sanitizeCollection(machinery), [machinery]);
    const sProjects = useMemo(() => sanitizeCollection(projects), [projects]);
    const sHarvestEntries = useMemo(() => sanitizeCollection(harvestEntries), [harvestEntries]);
    const sPallets = useMemo(() => sanitizeCollection(pallets), [pallets]);
    const sHarvestLogs = useMemo(() => sanitizeCollection(harvestLogs), [harvestLogs]);
    const sInventoryTransactions = useMemo(() => sanitizeCollection(inventoryTransactions), [inventoryTransactions]);
    const sStockTransactions = useMemo(() => sanitizeCollection(stockTransactions), [stockTransactions]);
    const sHarvestedProduce = useMemo(() => sanitizeCollection(harvestedProduce), [harvestedProduce]);
    const sEmployeeGroups = useMemo(() => sanitizeCollection(employeeGroups), [employeeGroups]);
    const sDailyLogs = useMemo(() => sanitizeCollection(dailyLogs), [dailyLogs]);
    const sNutritionPlans = useMemo(() => sanitizeCollection(nutritionPlans), [nutritionPlans]);
    const sPlanExecutions = useMemo(() => sanitizeCollection(planExecutions), [planExecutions]);
    const sForumPosts = useMemo(() => sanitizeCollection(forumPosts), [forumPosts]);
    const sListings = useMemo(() => sanitizeCollection(listings), [listings]);
    const sBids = useMemo(() => sanitizeCollection(bids), [bids]);
    const sReviews = useMemo(() => sanitizeCollection(reviews), [reviews]);
    const sAlerts = useMemo(() => sanitizeCollection(alerts), [alerts]);
    const sPurchaseOrders = useMemo(() => sanitizeCollection(purchaseOrders), [purchaseOrders]);
    const sSuppliers = useMemo(() => sanitizeCollection(suppliers), [suppliers]);
    const sOperationalLogs = useMemo(() => sanitizeCollection(operationalLogs), [operationalLogs]);
    const sNotes = useMemo(() => sanitizeCollection(notes), [notes]);
    const sCheckpoints = useMemo(() => sanitizeCollection(checkpoints), [checkpoints]);
    const sSystemLogs = useMemo(() => sanitizeCollection(systemLogs), [systemLogs]);
    const sAllUsers = useMemo(() => sanitizeCollection(allUsers), [allUsers]);
    const sDiscoverableOrganizations = useMemo(() => sanitizeCollection(discoverableOrganizations), [discoverableOrganizations]);
    const sSubscriptionRequests = useMemo(() => sanitizeCollection(subscriptionRequests), [subscriptionRequests]);
    const sCropVarieties = useMemo(() => (Array.isArray(cropVarieties) ? cropVarieties : []), [cropVarieties]);
    const sCrops = useMemo(() => sanitizeCollection(crops), [crops]);
    const sDeviceRegistry = useMemo(() => sanitizeCollection(deviceRegistry), [deviceRegistry]);
    const sSystemNotifications = useMemo(() => sanitizeCollection(systemNotifications), [systemNotifications]);
    const sAgronomistDiagnoses = useMemo(() => sanitizeCollection(agronomistDiagnoses), [agronomistDiagnoses]);

    return useMemo(() => ({
        __preSanitized: true as const,
        plantationFeatures: sPlantationFeatures,
        setPlantationFeatures,
        layers: sLayers,
        setLayers,
        organizations: sOrganizations,
        setOrganizations,
        memberships: sMemberships,
        setMemberships,
        inventoryItems: sInventoryItems,
        setInventoryItems,
        harvestEvents: sHarvestEvents,
        setHarvestEvents,
        accounts: sAccounts,
        setAccounts,
        transactions: sTransactions,
        setTransactions,
        workAssignments: sWorkAssignments,
        setWorkAssignments,
        employees: sEmployees,
        setEmployees,
        machinery: sMachinery,
        setMachinery,
        projects: sProjects,
        setProjects,
        harvestEntries: sHarvestEntries,
        setHarvestEntries,
        pallets: sPallets,
        setPallets,
        harvestLogs: sHarvestLogs,
        setHarvestLogs,
        inventoryTransactions: sInventoryTransactions,
        setInventoryTransactions,
        stockTransactions: sStockTransactions,
        setStockTransactions,
        harvestedProduce: sHarvestedProduce,
        setHarvestedProduce,
        employeeGroups: sEmployeeGroups,
        setEmployeeGroups,
        dailyLogs: sDailyLogs,
        setDailyLogs,
        nutritionPlans: sNutritionPlans,
        setNutritionPlans,
        planExecutions: sPlanExecutions,
        setPlanExecutions,
        forumPosts: sForumPosts,
        setForumPosts,
        listings: sListings,
        setListings,
        bids: sBids,
        setBids,
        reviews: sReviews,
        setReviews,
        alerts: sAlerts,
        setAlerts,
        purchaseOrders: sPurchaseOrders,
        setPurchaseOrders,
        suppliers: sSuppliers,
        setSuppliers,
        operationalLogs: sOperationalLogs,
        setOperationalLogs,
        notes: sNotes,
        setNotes,
        checkpoints: sCheckpoints,
        setCheckpoints,
        systemLogs: sSystemLogs,
        setSystemLogs,
        allUsers: sAllUsers,
        setAllUsers,
        discoverableOrganizations: sDiscoverableOrganizations,
        subscriptionRequests: sSubscriptionRequests,
        setSubscriptionRequests,
        cropVarieties: sCropVarieties,
        setCropVarieties,
        crops: sCrops,
        setCrops,
        deviceRegistry: sDeviceRegistry,
        setDeviceRegistry,
        systemNotifications: sSystemNotifications,
        setSystemNotifications,
        agronomistDiagnoses: sAgronomistDiagnoses,
        setAgronomistDiagnoses
    }), [
        sPlantationFeatures, sLayers, sOrganizations, sMemberships, sInventoryItems,
        sHarvestEvents, sAccounts, sTransactions, sWorkAssignments, sEmployees,
        sMachinery, sProjects, sHarvestEntries, sPallets, sHarvestLogs,
        sInventoryTransactions, sStockTransactions, sHarvestedProduce, sEmployeeGroups,
        sDailyLogs, sNutritionPlans, sPlanExecutions, sForumPosts, sListings, sBids,
        sReviews, sAlerts, sPurchaseOrders, sSuppliers, sOperationalLogs, sNotes,
        sCheckpoints, sSystemLogs, sAllUsers, sDiscoverableOrganizations,
        sSubscriptionRequests, sCropVarieties, sCrops, sDeviceRegistry,
        sSystemNotifications, sAgronomistDiagnoses
    ]);
};
