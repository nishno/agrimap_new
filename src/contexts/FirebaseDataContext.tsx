import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { 
    User, Organization, Membership, PlantationFeature, Layer, 
    InventoryItem, HarvestEvent, Account, Transaction, 
    WorkAssignment, Employee, Machinery, Project,
    HarvestEntry, Pallet, HarvestLog, OperationalLog, InventoryTransaction,
    EmployeeGroup, DailyLogEntry, NutritionPlan, PlanExecution,
    ForumPost, Listing, Bid, Review, Alert, PurchaseOrder, Supplier,
    Note, Checkpoint, SystemLog, SubscriptionRequest, Crop, StockTransaction, HarvestedProduce
} from '../types';
import type {
    DeviceRegistryRecord,
    SystemNotificationRecord,
    AgronomistDiagnosisRecord,
} from '../types/hardwareContract';

interface FirebaseDataContextType {
    plantationFeatures: PlantationFeature[];
    setPlantationFeatures: React.Dispatch<React.SetStateAction<PlantationFeature[]>>;
    layers: Layer[];
    setLayers: React.Dispatch<React.SetStateAction<Layer[]>>;
    organizations: Organization[];
    setOrganizations: React.Dispatch<React.SetStateAction<Organization[]>>;
    memberships: Membership[];
    setMemberships: React.Dispatch<React.SetStateAction<Membership[]>>;
    inventoryItems: InventoryItem[];
    setInventoryItems: React.Dispatch<React.SetStateAction<InventoryItem[]>>;
    harvestEvents: HarvestEvent[];
    setHarvestEvents: React.Dispatch<React.SetStateAction<HarvestEvent[]>>;
    accounts: Account[];
    setAccounts: React.Dispatch<React.SetStateAction<Account[]>>;
    transactions: Transaction[];
    setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
    workAssignments: WorkAssignment[];
    setWorkAssignments: React.Dispatch<React.SetStateAction<WorkAssignment[]>>;
    employees: Employee[];
    setEmployees: React.Dispatch<React.SetStateAction<Employee[]>>;
    machinery: Machinery[];
    setMachinery: React.Dispatch<React.SetStateAction<Machinery[]>>;
    projects: Project[];
    setProjects: React.Dispatch<React.SetStateAction<Project[]>>;
    harvestEntries: HarvestEntry[];
    setHarvestEntries: React.Dispatch<React.SetStateAction<HarvestEntry[]>>;
    pallets: Pallet[];
    setPallets: React.Dispatch<React.SetStateAction<Pallet[]>>;
    harvestLogs: HarvestLog[];
    setHarvestLogs: React.Dispatch<React.SetStateAction<HarvestLog[]>>;
    inventoryTransactions: InventoryTransaction[];
    setInventoryTransactions: React.Dispatch<React.SetStateAction<InventoryTransaction[]>>;
    stockTransactions: StockTransaction[];
    setStockTransactions: React.Dispatch<React.SetStateAction<StockTransaction[]>>;
    harvestedProduce: HarvestedProduce[];
    setHarvestedProduce: React.Dispatch<React.SetStateAction<HarvestedProduce[]>>;
    employeeGroups: EmployeeGroup[];
    setEmployeeGroups: React.Dispatch<React.SetStateAction<EmployeeGroup[]>>;
    dailyLogs: DailyLogEntry[];
    setDailyLogs: React.Dispatch<React.SetStateAction<DailyLogEntry[]>>;
    nutritionPlans: NutritionPlan[];
    setNutritionPlans: React.Dispatch<React.SetStateAction<NutritionPlan[]>>;
    planExecutions: PlanExecution[];
    setPlanExecutions: React.Dispatch<React.SetStateAction<PlanExecution[]>>;
    forumPosts: ForumPost[];
    setForumPosts: React.Dispatch<React.SetStateAction<ForumPost[]>>;
    listings: Listing[];
    setListings: React.Dispatch<React.SetStateAction<Listing[]>>;
    bids: Bid[];
    setBids: React.Dispatch<React.SetStateAction<Bid[]>>;
    reviews: Review[];
    setReviews: React.Dispatch<React.SetStateAction<Review[]>>;
    alerts: Alert[];
    setAlerts: React.Dispatch<React.SetStateAction<Alert[]>>;
    purchaseOrders: PurchaseOrder[];
    setPurchaseOrders: React.Dispatch<React.SetStateAction<PurchaseOrder[]>>;
    suppliers: Supplier[];
    setSuppliers: React.Dispatch<React.SetStateAction<Supplier[]>>;
    operationalLogs: OperationalLog[];
    setOperationalLogs: React.Dispatch<React.SetStateAction<OperationalLog[]>>;
    notes: Note[];
    setNotes: React.Dispatch<React.SetStateAction<Note[]>>;
    checkpoints: Checkpoint[];
    setCheckpoints: React.Dispatch<React.SetStateAction<Checkpoint[]>>;
    systemLogs: SystemLog[];
    setSystemLogs: React.Dispatch<React.SetStateAction<SystemLog[]>>;
    allUsers: User[];
    setAllUsers: React.Dispatch<React.SetStateAction<User[]>>;
    discoverableOrganizations: Organization[];
    subscriptionRequests: SubscriptionRequest[];
    setSubscriptionRequests: React.Dispatch<React.SetStateAction<SubscriptionRequest[]>>;
    cropVarieties: string[];
    setCropVarieties: React.Dispatch<React.SetStateAction<string[]>>;
    crops: Crop[];
    setCrops: React.Dispatch<React.SetStateAction<Crop[]>>;
    deviceRegistry: DeviceRegistryRecord[];
    setDeviceRegistry: React.Dispatch<React.SetStateAction<DeviceRegistryRecord[]>>;
    systemNotifications: SystemNotificationRecord[];
    setSystemNotifications: React.Dispatch<React.SetStateAction<SystemNotificationRecord[]>>;
    agronomistDiagnoses: AgronomistDiagnosisRecord[];
    setAgronomistDiagnoses: React.Dispatch<React.SetStateAction<AgronomistDiagnosisRecord[]>>;

    // Connection Indicators
    isSyncing: boolean;
    onlineStatus: 'online' | 'switching-offline' | 'offline' | 'reconnecting';
    setOnlineStatus: (status: 'online' | 'switching-offline' | 'offline' | 'reconnecting') => void;
}

const GLOBAL_DATA_CONTEXT_KEY = '__AGRIMAP_FIREBASE_DATA_CONTEXT__';
let FirebaseDataContext: React.Context<FirebaseDataContextType | undefined>;
if (typeof window !== 'undefined') {
    if (!(window as any)[GLOBAL_DATA_CONTEXT_KEY]) {
        (window as any)[GLOBAL_DATA_CONTEXT_KEY] = createContext<FirebaseDataContextType | undefined>(undefined);
    }
    FirebaseDataContext = (window as any)[GLOBAL_DATA_CONTEXT_KEY];
} else {
    FirebaseDataContext = createContext<FirebaseDataContextType | undefined>(undefined);
}

// Global Defensive Helper: recursively sanitize any Firestore FieldValues, Timestamps, Sentinels, or raw Objects
export const sanitizeValue = (val: any): any => {
    if (val === null || val === undefined) return val;
    if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string') return val;
    
    if (typeof val === 'object') {
        // Firestore Timestamp
        if (typeof val.toDate === 'function') {
            try {
                return val.toDate().toISOString();
            } catch (e) {
                return new Date().toISOString();
            }
        }
        if (typeof val.seconds === 'number' && (val.nanoseconds !== undefined || val.seconds !== undefined)) {
            return new Date(val.seconds * 1000).toISOString();
        }

        // Firestore FieldValue / Sentinel (has _methodName or bc !== undefined or type === 'increment')
        if (val._methodName !== undefined || val.bc !== undefined || val.type === 'increment') {
            if (val._methodName === 'increment' || val.type === 'increment') {
                const num = typeof val.operand === 'number' ? val.operand : (typeof val.value === 'number' ? val.value : 0);
                return isNaN(num) ? 0 : num;
            }
            if (val._methodName === 'serverTimestamp') {
                return new Date().toISOString();
            }
            if (val._methodName === 'deleteField') {
                return undefined;
            }
            return '';
        }

        if (Array.isArray(val)) {
            return val.map(sanitizeValue);
        }

        // Plain object: recursively sanitize each key
        const cleaned: Record<string, any> = {};
        for (const k of Object.keys(val)) {
            cleaned[k] = sanitizeValue(val[k]);
        }
        return cleaned;
    }
    
    return val;
};

// Global Defensive Helper: ensure collection is always a valid list & objects have string fallbacks
export const sanitizeCollection = <T extends Record<string, any>>(list: T[] | undefined | null): T[] => {
    if (!list || !Array.isArray(list)) return []; // Always return a fresh mutable empty array
    const sanitized = list.map(rawItem => {
        if (!rawItem || typeof rawItem !== 'object') return rawItem;
        const item = sanitizeValue(rawItem);
        const copy = { ...item } as any;

        // Ensure common string properties that might accidentally hold object payloads are extracted cleanly
        const textProperties = [
            'workName', 'name', 'title', 'taskType', 'description', 'notes', 'status', 
            'label', 'issue', 'recommendedAction', 'prescribedChemical', 'dosage', 'syncStatus'
        ];
        textProperties.forEach(prop => {
            if (copy[prop] && typeof copy[prop] === 'object') {
                const inner = copy[prop];
                copy[prop] = inner.name || inner.workName || inner.title || inner.taskType || inner.issue || String(inner);
            }
        });
        
        // Normalize any existing null/undefined values or missing text properties to ''
        const keys = Object.keys(copy);
        keys.forEach(k => {
            if (copy[k] === null || copy[k] === undefined) {
                copy[k] = '';
            } else if (typeof copy[k] === 'string') {
                copy[k] = copy[k].trim();
            }
        });

        // Ensure standard string fields used extensively in views are never missing or undefined
        const stringFields = [
            'name', 'workName', 'taskType', 'email', 'personalNumber', 'verificationStatus', 'country', 'status',
            'subscriptionType', 'activeRole', 'idNumber', 'roleId', 'barcode', 'joinedAt',
            'employeeType', 'legalName', 'registrationNumber', 'taxNumber', 'agricultureType',
            'type', 'region', 'body', 'authorId', 'authorName', 'recipientId', 'subject',
            'title', 'content', 'hubType', 'projectName', 'description', 'variety', 'syncStatus'
        ];
        stringFields.forEach(field => {
            if (copy[field] && typeof copy[field] === 'object') {
                const inner = copy[field];
                copy[field] = inner.name || inner.workName || inner.title || String(inner);
            }
            if (!(field in copy) || copy[field] === null || copy[field] === undefined) {
                copy[field] = '';
            }
        });

        // Common numeric fields safety: ensure they are numbers, never objects or sentinels
        const numericFields = [
            'totalBoxes', 'totalNetWeightKg', 'totalGrossWeightKg', 'totalVerifiedWeightKg',
            'totalEstimatedWeightKg', 'totalPickerCost', 'totalPackagingCost', 'totalPallets',
            'totalVehicleCost', 'totalPunets', 'physicalPunets', 'punetsPerBox', 'currentStock',
            'quantity', 'cost', 'unitCost', 'defaultBoxWeightKg', 'price', 'salary'
        ];
        numericFields.forEach(numField => {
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
        });
        
        return copy as T;
    });

    // Global ID Deduplication safety: ensure no two items in any collection share the same ID
    const seenIds = new Set<string>();
    const uniqueResult: T[] = [];
    for (const item of sanitized) {
        if (item && typeof item === 'object' && item.id) {
            const strId = String(item.id);
            if (seenIds.has(strId)) continue;
            seenIds.add(strId);
        }
        uniqueResult.push(item);
    }
    return uniqueResult;
};

interface FirebaseDataProviderProps {
    children: React.ReactNode;
    rawData: any; // Raw output of useFirebaseData
    isConnectionHealthy: boolean;
}

export const FirebaseDataProvider: React.FC<FirebaseDataProviderProps> = ({ children, rawData, isConnectionHealthy }) => {
    const [browserOnline, setBrowserOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
    const [onlineStatus, setOnlineStatus] = useState<'online' | 'switching-offline' | 'offline' | 'reconnecting'>(() =>
        (typeof navigator !== 'undefined' && !navigator.onLine) || !isConnectionHealthy ? 'offline' : 'online'
    );
    const [isSyncing, setIsSyncing] = useState(false);
    const wasOfflineRef = React.useRef<boolean>(false);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const onOnline = () => setBrowserOnline(true);
        const onOffline = () => setBrowserOnline(false);
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        return () => {
            window.removeEventListener('online', onOnline);
            window.removeEventListener('offline', onOffline);
        };
    }, []);

    // Track actual network/offline transitions without flashing on initial healthy render
    useEffect(() => {
        if (!browserOnline || !isConnectionHealthy) {
            wasOfflineRef.current = true;
            setOnlineStatus('offline');
            setIsSyncing(false);
        } else if (wasOfflineRef.current) {
            wasOfflineRef.current = false;
            setOnlineStatus('reconnecting');
            setIsSyncing(true);
            const timer = setTimeout(() => {
                setOnlineStatus('online');
                setIsSyncing(false);
            }, 900);
            return () => clearTimeout(timer);
        } else {
            setOnlineStatus('online');
            setIsSyncing(false);
        }
    }, [browserOnline, isConnectionHealthy]);

    // Reuse already per-collection-sanitized arrays from useFirebaseData to avoid
    // deep-cloning all 39 collections a second time on every render.
    const sanitizedData = useMemo(() => {
        const d = rawData || {};
        if (d.__preSanitized === true) {
            return {
                plantationFeatures: (d.plantationFeatures || []) as PlantationFeature[],
                layers: (d.layers || []) as Layer[],
                organizations: (d.organizations || []) as Organization[],
                memberships: (d.memberships || []) as Membership[],
                inventoryItems: (d.inventoryItems || []) as InventoryItem[],
                harvestEvents: (d.harvestEvents || []) as HarvestEvent[],
                accounts: (d.accounts || []) as Account[],
                transactions: (d.transactions || []) as Transaction[],
                workAssignments: (d.workAssignments || []) as WorkAssignment[],
                employees: (d.employees || []) as Employee[],
                machinery: (d.machinery || []) as Machinery[],
                projects: (d.projects || []) as Project[],
                harvestEntries: (d.harvestEntries || []) as HarvestEntry[],
                pallets: (d.pallets || []) as Pallet[],
                harvestLogs: (d.harvestLogs || []) as HarvestLog[],
                inventoryTransactions: (d.inventoryTransactions || []) as InventoryTransaction[],
                stockTransactions: (d.stockTransactions || []) as StockTransaction[],
                harvestedProduce: (d.harvestedProduce || []) as HarvestedProduce[],
                employeeGroups: (d.employeeGroups || []) as EmployeeGroup[],
                dailyLogs: (d.dailyLogs || []) as DailyLogEntry[],
                nutritionPlans: (d.nutritionPlans || []) as NutritionPlan[],
                planExecutions: (d.planExecutions || []) as PlanExecution[],
                forumPosts: (d.forumPosts || []) as ForumPost[],
                listings: (d.listings || []) as Listing[],
                bids: (d.bids || []) as Bid[],
                reviews: (d.reviews || []) as Review[],
                alerts: (d.alerts || []) as Alert[],
                purchaseOrders: (d.purchaseOrders || []) as PurchaseOrder[],
                suppliers: (d.suppliers || []) as Supplier[],
                operationalLogs: (d.operationalLogs || []) as OperationalLog[],
                notes: (d.notes || []) as Note[],
                checkpoints: (d.checkpoints || []) as Checkpoint[],
                systemLogs: (d.systemLogs || []) as SystemLog[],
                allUsers: (d.allUsers || []) as User[],
                discoverableOrganizations: (d.discoverableOrganizations || []) as Organization[],
                subscriptionRequests: (d.subscriptionRequests || []) as SubscriptionRequest[],
                cropVarieties: Array.isArray(d.cropVarieties) ? d.cropVarieties : [],
                crops: (d.crops || []) as Crop[],
                deviceRegistry: (d.deviceRegistry || []) as DeviceRegistryRecord[],
                systemNotifications: (d.systemNotifications || []) as SystemNotificationRecord[],
                agronomistDiagnoses: (d.agronomistDiagnoses || []) as AgronomistDiagnosisRecord[],
            };
        }
        return {
            plantationFeatures: sanitizeCollection<PlantationFeature>(d.plantationFeatures),
            layers: sanitizeCollection<Layer>(d.layers),
            organizations: sanitizeCollection<Organization>(d.organizations),
            memberships: sanitizeCollection<Membership>(d.memberships),
            inventoryItems: sanitizeCollection<InventoryItem>(d.inventoryItems),
            harvestEvents: sanitizeCollection<HarvestEvent>(d.harvestEvents),
            accounts: sanitizeCollection<Account>(d.accounts),
            transactions: sanitizeCollection<Transaction>(d.transactions),
            workAssignments: sanitizeCollection<WorkAssignment>(d.workAssignments),
            employees: sanitizeCollection<Employee>(d.employees),
            machinery: sanitizeCollection<Machinery>(d.machinery),
            projects: sanitizeCollection<Project>(d.projects),
            harvestEntries: sanitizeCollection<HarvestEntry>(d.harvestEntries),
            pallets: sanitizeCollection<Pallet>(d.pallets),
            harvestLogs: sanitizeCollection<HarvestLog>(d.harvestLogs),
            inventoryTransactions: sanitizeCollection<InventoryTransaction>(d.inventoryTransactions),
            stockTransactions: sanitizeCollection<StockTransaction>(d.stockTransactions),
            harvestedProduce: sanitizeCollection<HarvestedProduce>(d.harvestedProduce),
            employeeGroups: sanitizeCollection<EmployeeGroup>(d.employeeGroups),
            dailyLogs: sanitizeCollection<DailyLogEntry>(d.dailyLogs),
            nutritionPlans: sanitizeCollection<NutritionPlan>(d.nutritionPlans),
            planExecutions: sanitizeCollection<PlanExecution>(d.planExecutions),
            forumPosts: sanitizeCollection<ForumPost>(d.forumPosts),
            listings: sanitizeCollection<Listing>(d.listings),
            bids: sanitizeCollection<Bid>(d.bids),
            reviews: sanitizeCollection<Review>(d.reviews),
            alerts: sanitizeCollection<Alert>(d.alerts),
            purchaseOrders: sanitizeCollection<PurchaseOrder>(d.purchaseOrders),
            suppliers: sanitizeCollection<Supplier>(d.suppliers),
            operationalLogs: sanitizeCollection<OperationalLog>(d.operationalLogs),
            notes: sanitizeCollection<Note>(d.notes),
            checkpoints: sanitizeCollection<Checkpoint>(d.checkpoints),
            systemLogs: sanitizeCollection<SystemLog>(d.systemLogs),
            allUsers: sanitizeCollection<User>(d.allUsers),
            discoverableOrganizations: sanitizeCollection<Organization>(d.discoverableOrganizations),
            subscriptionRequests: sanitizeCollection<SubscriptionRequest>(d.subscriptionRequests),
            cropVarieties: Array.isArray(d.cropVarieties) ? d.cropVarieties : [],
            crops: sanitizeCollection<Crop>(d.crops),
            deviceRegistry: sanitizeCollection<DeviceRegistryRecord>(d.deviceRegistry),
            systemNotifications: sanitizeCollection<SystemNotificationRecord>(d.systemNotifications),
            agronomistDiagnoses: sanitizeCollection<AgronomistDiagnosisRecord>(d.agronomistDiagnoses),
        };
    }, [rawData]);

    const noop = React.useCallback(() => {}, []);

    const contextValue: FirebaseDataContextType = useMemo(() => ({
        ...sanitizedData,
        setPlantationFeatures: rawData?.setPlantationFeatures || noop,
        setLayers: rawData?.setLayers || noop,
        setOrganizations: rawData?.setOrganizations || noop,
        setMemberships: rawData?.setMemberships || noop,
        setInventoryItems: rawData?.setInventoryItems || noop,
        setHarvestEvents: rawData?.setHarvestEvents || noop,
        setAccounts: rawData?.setAccounts || noop,
        setTransactions: rawData?.setTransactions || noop,
        setWorkAssignments: rawData?.setWorkAssignments || noop,
        setEmployees: rawData?.setEmployees || noop,
        setMachinery: rawData?.setMachinery || noop,
        setProjects: rawData?.setProjects || noop,
        setHarvestEntries: rawData?.setHarvestEntries || noop,
        setPallets: rawData?.setPallets || noop,
        setHarvestLogs: rawData?.setHarvestLogs || noop,
        setInventoryTransactions: rawData?.setInventoryTransactions || noop,
        setStockTransactions: rawData?.setStockTransactions || noop,
        setHarvestedProduce: rawData?.setHarvestedProduce || noop,
        setEmployeeGroups: rawData?.setEmployeeGroups || noop,
        setDailyLogs: rawData?.setDailyLogs || noop,
        setNutritionPlans: rawData?.setNutritionPlans || noop,
        setPlanExecutions: rawData?.setPlanExecutions || noop,
        setForumPosts: rawData?.setForumPosts || noop,
        setListings: rawData?.setListings || noop,
        setBids: rawData?.setBids || noop,
        setReviews: rawData?.setReviews || noop,
        setAlerts: rawData?.setAlerts || noop,
        setPurchaseOrders: rawData?.setPurchaseOrders || noop,
        setSuppliers: rawData?.setSuppliers || noop,
        setOperationalLogs: rawData?.setOperationalLogs || noop,
        setNotes: rawData?.setNotes || noop,
        setCheckpoints: rawData?.setCheckpoints || noop,
        setSystemLogs: rawData?.setSystemLogs || noop,
        setAllUsers: rawData?.setAllUsers || noop,
        setSubscriptionRequests: rawData?.setSubscriptionRequests || noop,
        setCropVarieties: rawData?.setCropVarieties || noop,
        setCrops: rawData?.setCrops || noop,
        setDeviceRegistry: rawData?.setDeviceRegistry || noop,
        setSystemNotifications: rawData?.setSystemNotifications || noop,
        setAgronomistDiagnoses: rawData?.setAgronomistDiagnoses || noop,
        isSyncing,
        onlineStatus,
        setOnlineStatus
    }), [sanitizedData, rawData, noop, isSyncing, onlineStatus]);

    return (
        <FirebaseDataContext.Provider value={contextValue}>
            {children}
            <SynchronizingOverlay />
        </FirebaseDataContext.Provider>
    );
};

const SynchronizingOverlay: React.FC = () => {
    const { isSyncing, onlineStatus } = useFirebaseDataContext();
    
    if (!isSyncing && onlineStatus !== 'reconnecting') return null;
    
    return (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[99999] bg-indigo-600/95 backdrop-blur-md text-white px-5 py-3 rounded-full shadow-2xl flex items-center gap-3 border border-indigo-400 text-xs font-black uppercase tracking-widest animate-bounce">
            <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/40 border-t-white" />
            <span>Synchronizing Cloud Data...</span>
        </div>
    );
};

export const useFirebaseDataContext = () => {
    const context = useContext(FirebaseDataContext);
    if (!context) {
        throw new Error('useFirebaseDataContext must be used within a FirebaseDataProvider');
    }
    return context;
};
