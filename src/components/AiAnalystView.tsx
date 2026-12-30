import React, { useState, useEffect, useMemo } from 'react';
import L from 'leaflet';
import type {
    AnalysisResult,
    GroundingSource,
    SoilData,
    SoilAnalysisResult,
    DashboardWidget,
    AgroCultureAnalysis,
    SuitabilityItem,
    NutritionPlan,
    User,
    Organization,
    Crop,
    InventoryItem,
    StockTransaction,
    PlanExecution,
    WorkAssignment,
    DailyLogEntry,
    HarvestEvent,
    HarvestEntry,
    Account,
    AiAnalysisScheduleConfig,
    AppMode,
    Note
} from '../types';
import { isValidCoordinate } from '../types';
import MapComponent, { type MapComponentProps } from './MapComponent';
import { ThematicWidgetCard, ThematicWorkspaceBar, type ThematicTone } from './common/ThematicWidgetHub';
import { useRegisterModuleSubNav } from '../contexts/ModuleSubNavContext';
import {
    SearchIcon,
    AlertTriangleIcon,
    BeakerIcon,
    ChartBarIcon,
    ArrowsPointingInIcon,
    ClipboardDocumentIcon,
    SparklesIcon,
    PlantIcon,
    MapPinIcon,
    PlusCircleIcon,
    ArrowPathIcon,
    MapIcon
} from './Icons';
import {
    Activity,
    ArrowLeft,
    ArrowUpRight,
    Bot,
    Brain,
    CheckCircle2,
    ChevronRight,
    CloudRain,
    Coins,
    Compass,
    Copy,
    Crosshair,
    HelpCircle,
    Layers,
    Leaf,
    Lock,
    MessageSquare,
    Send,
    ShieldCheck,
    Stethoscope,
    UserCheck,
    X
} from 'lucide-react';
import AiAnalysisSuite from './AiAnalysisSuite';
import AgronomistBookingModal, { isRegisteredAgronomist } from './Agronomy/AgronomistBookingModal';
import { AiPlantTissueAnalysisPanel } from './AiPlantTissueAnalysisPanel';
import { WeatherStationWidget } from './WeatherStationWidget';
import { AiRouterAndGodModePanel } from './AiRouterAndGodModePanel';
import { FeedbackAiAgentHub } from './FeedbackAiAgentHub';
import { AiCrossModuleAnalysisModal } from './AiCrossModuleAnalysisModal';
import { SpatialAnalysisModal } from '../new_engine/ui/SpatialAnalysisModal';

const AdvancedAnalytics = React.lazy(() =>
    import('../features/AdvancedAnalytics').then((m) => ({ default: m.AdvancedAnalytics }))
);
import MapContextMenu, { type MapContextMenuState, type MapContextMenuItem } from './common/MapContextMenu';
import { useLanguage } from '../contexts/LanguageContext';
import {
    generateAgroCultureAnalysis,
    evaluateAiAccessGate,
    checkAndDeductAiCredit,
    getEffectiveUserAiQuota,
    isUnlimitedPrivilegeUser,
    DEFAULT_AI_CREDIT_PACKS,
    DEFAULT_AI_SUBSCRIPTION_PLANS,
    triggerAiRegistrationPrompt,
    triggerAiVerificationPrompt,
    triggerAiTopUpModal
} from '../services/geminiService';
import { isRootSuperAdminEmail } from '../types/aiGovernance';
import { recordLearnedAiKnowledge } from '../services/smartLocalAiEngine';
import { godAIKnowledgeEngine } from '../new_engine/ai/GodAIKnowledgeEngine';
import { AI_ANALYSIS_UPDATED_EVENT, getSavedAnalysisConfig, saveAnalysisConfig } from '../services/crossModuleAnalysisService';
import { toast } from 'sonner';
import ResizableDivider from './common/ResizableDivider';
import { safeStorage } from '../services/storageService';

export type AiAnalystTab =
    | 'hub'
    | 'agro'
    | 'diagnostics'
    | 'phenology'
    | 'weather'
    | 'phenology_weather'
    | 'market'
    | 'cross_module'
    | 'intelligence_center'
    | 'credits'
    | 'god_mode'
    | 'feedback_agent';

export type AiAnalystInputTab = AiAnalystTab | 'global';

interface AiAnalystViewProps {
    onSearch: (query: string) => void;
    loading: boolean;
    error: string | null;
    analysisResult: AnalysisResult | null;
    sources: GroundingSource[];
    onSoilSearch: (data: SoilData) => void;
    isSoilLoading: boolean;
    soilError: string | null;
    soilAnalysisResult: SoilAnalysisResult | null;
    mapProps: MapComponentProps;
    isMapFullScreen: boolean;
    onSetIsMapFullScreen: (isFull: boolean) => void;
    onAddToDashboard?: (widget: Omit<DashboardWidget, 'id' | 'order' | 'isVisible'>) => void;
    onSetNutritionPlans?: React.Dispatch<React.SetStateAction<NutritionPlan[]>>;
    onUpsertNutritionPlan?: (plan: NutritionPlan) => void | Promise<void>;
    personalOnly?: boolean;
    allUsers?: User[];
    organizations?: Organization[];
    crops?: Crop[];
    forwardedPartnerData?: any;
    initialTab?: AiAnalystInputTab;
    onTabChange?: (tab: AiAnalystTab) => void;
    inventoryItems?: InventoryItem[];
    stockTransactions?: StockTransaction[];
    nutritionPlans?: NutritionPlan[];
    planExecutions?: PlanExecution[];
    workAssignments?: WorkAssignment[];
    dailyLogs?: DailyLogEntry[];
    harvestEvents?: HarvestEvent[];
    harvestEntries?: HarvestEntry[];
    accounts?: Account[];
    activeOrgId?: string | null;
    currentUser?: User | null;
    canSeeSuperAdminAi?: boolean;
    onAddTask?: (task: any) => void;
    onAddPost?: (post: Partial<import('../types').ForumPost>) => void;
    onNavigateToCommunicator?: () => void;
    onNavigateMode?: (mode: AppMode) => void;
    onOpenFeedbackModal?: () => void;
    onUpdateUser?: (updated: User) => void;
    onOpenRegistration?: () => void;
    onOpenVerification?: () => void;
    onOpenAiTopUp?: (reason?: string) => void;
    notes?: Note[];
    onUpdateNote?: (note: Note) => void;
}

const calcHaversineKm = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const AiAnalystView: React.FC<AiAnalystViewProps> = (props) => {
    const { t, language } = useLanguage();
    const isKa = language === 'ka';
    const {
        onSearch,
        loading,
        error,
        analysisResult,
        sources = [],
        mapProps,
        isMapFullScreen,
        onSetIsMapFullScreen,
        onSetNutritionPlans,
        allUsers = [],
        organizations = [],
        crops = [],
        forwardedPartnerData,
        initialTab,
        onTabChange
    } = props;

    // Role & Package access permissions
    const isSuperAdmin = useMemo(() => {
        if (props.canSeeSuperAdminAi) return true;
        if (isRootSuperAdminEmail(props.currentUser?.email)) return true;
        const userRoles = props.currentUser?.roles || [];
        return userRoles.some((r) => {
            const upper = String(r).toUpperCase();
            return upper === 'ROOT_SUPER_ADMIN' || upper === 'SUPER_ADMIN' || upper === 'SYSTEM_ADMIN';
        });
    }, [props.canSeeSuperAdminAi, props.currentUser]);

    const hasEnterpriseAccess = !props.personalOnly || isSuperAdmin;
    const isGuestUser = !props.currentUser || Boolean(props.currentUser.isGuest);
    const aiQuota = useMemo(() => getEffectiveUserAiQuota(props.currentUser), [props.currentUser]);
    const isUnlimitedUser = useMemo(
        () => isUnlimitedPrivilegeUser(props.currentUser) || Boolean(aiQuota.isUnlimited),
        [props.currentUser, aiQuota]
    );

    const normalizeTab = (tab?: AiAnalystInputTab): AiAnalystTab => {
        if (!tab || tab === 'hub') return 'hub';
        if (tab === 'global') return hasEnterpriseAccess ? 'market' : 'hub';
        if (tab === 'phenology_weather') return 'phenology';
        if ((tab === 'god_mode' || tab === 'feedback_agent') && !isSuperAdmin) {
            return 'hub';
        }
        if (!hasEnterpriseAccess && (tab === 'cross_module' || tab === 'market')) {
            return 'hub';
        }
        return tab;
    };

    const [activeTab, setActiveTab] = useState<AiAnalystTab>(() => normalizeTab(initialTab));
    const [isSpatialModalOpen, setIsSpatialModalOpen] = useState(false);
    const [selectedSpatialSectorId, setSelectedSpatialSectorId] = useState<string>('ALL');
    const [mapContextMenu, setMapContextMenu] = useState<MapContextMenuState | null>(null);

    const sectorFeatures = useMemo(
        () =>
            (mapProps?.plantationFeatures || []).filter(
                (f) => f.type === 'area' || f.type === 'sector' || f.type === 'boundary'
            ),
        [mapProps?.plantationFeatures]
    );

    useEffect(() => {
        if (!isSuperAdmin && (activeTab === 'god_mode' || activeTab === 'feedback_agent')) {
            setActiveTab('hub');
        } else if (!hasEnterpriseAccess && (activeTab === 'cross_module' || activeTab === 'market')) {
            setActiveTab('hub');
        }
    }, [hasEnterpriseAccess, isSuperAdmin, activeTab]);

    useEffect(() => {
        if (initialTab) {
            setActiveTab(normalizeTab(initialTab));
        }
    }, [initialTab, hasEnterpriseAccess, isSuperAdmin]);

    const handleTabChange = (tab: AiAnalystInputTab) => {
        const normalized = normalizeTab(tab);
        setActiveTab(normalized);
        setViewMode('panel');
        if (onTabChange) onTabChange(normalized);
    };

    const handleBackToHub = () => {
        handleTabChange('hub');
    };

    // Operational Cross-Module Config State
    const [crossConfig, setCrossConfig] = useState<AiAnalysisScheduleConfig>(() => getSavedAnalysisConfig());

    useEffect(() => {
        const handleSync = () => setCrossConfig(getSavedAnalysisConfig());
        window.addEventListener(AI_ANALYSIS_UPDATED_EVENT, handleSync);
        return () => window.removeEventListener(AI_ANALYSIS_UPDATED_EVENT, handleSync);
    }, []);

    // Map vs Panel View State (only relevant for 'agro' and 'market')
    const [viewMode, setViewMode] = useState<'panel' | 'map'>('panel');
    const [isDesktop, setIsDesktop] = useState<boolean>(
        () => typeof window !== 'undefined' && window.innerWidth >= 1024
    );

    useEffect(() => {
        const handleResize = () => setIsDesktop(window.innerWidth >= 1024);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const handleToggleViewMode = () => {
        const next = viewMode === 'map' ? 'panel' : 'map';
        setViewMode(next);
        if (onSetIsMapFullScreen) onSetIsMapFullScreen(next === 'map');
    };

    // Market & Regional Search State
    const [searchQuery, setSearchQuery] = useState('');
    const [regionSearch, setRegionSearch] = useState('');
    const [analystPanelWidth, setAnalystPanelWidth] = useState<number>(() => {
        const saved = safeStorage.getItem('ai_analyst_panel_width');
        const parsed = saved ? parseInt(saved, 10) : 460;
        return Number.isFinite(parsed) && parsed >= 300 ? parsed : 460;
    });
    const [regionalData, setRegionalData] = useState<{
        plantations: number;
        crops: { name: string; area: number }[];
        workers: { total: number; free: number };
        companies: Organization[];
    } | null>(null);

    useEffect(() => {
        if (forwardedPartnerData) {
            handleTabChange('market');
            if (forwardedPartnerData.type === 'market') {
                setSearchQuery(
                    isKa
                        ? 'მიაწოდე სრული ბაზრისა და საექსპორტო მიმართულებების ანალიზი.'
                        : 'Provide comprehensive market intelligence and trade analytics for local and export corridors.'
                );
            } else {
                if (forwardedPartnerData.region) setRegionSearch(forwardedPartnerData.region);
                setSearchQuery(
                    isKa
                        ? `გააანალიზე ბაზრისა და პარტნიორობის პერსპექტივა: ${forwardedPartnerData.name || 'კომპანია'} (${forwardedPartnerData.region || 'საქართველო'}). კულტურები: ${forwardedPartnerData.crops?.join(', ') || 'ზოგადი'}.`
                        : `Analyze market & strategic partnership viability with ${forwardedPartnerData.name || 'identified entity'} in ${forwardedPartnerData.region || 'the target region'}. Crops: ${forwardedPartnerData.crops?.join(', ') || 'N/A'}.`
                );
            }
        }
    }, [forwardedPartnerData]);

    const handleRegionalSearch = (overrideRegion?: string) => {
        const term = (overrideRegion ?? regionSearch).trim();
        if (!term) return;
        const query = term.toLowerCase();
        const regionOrgs = organizations.filter(
            (o) => o.region?.toLowerCase().includes(query) || o.name.toLowerCase().includes(query)
        );
        const orgIds = regionOrgs.map((o) => o.id);
        const regionCrops = crops.filter((c) => orgIds.includes(c.organizationId));

        const cropSummary = regionCrops.reduce((acc, c) => {
            const existing = acc.find((a) => a.name === c.name);
            if (existing) existing.area += (c as any).plannedArea || 10;
            else acc.push({ name: c.name, area: (c as any).plannedArea || 10 });
            return acc;
        }, [] as { name: string; area: number }[]);

        const regionWorkers = allUsers.filter(
            (u) =>
                u.roles?.includes('worker') &&
                (u.region?.toLowerCase().includes(query) || u.name.toLowerCase().includes(query))
        );

        setRegionalData({
            plantations: regionOrgs.length,
            crops: cropSummary,
            workers: {
                total: regionWorkers.length,
                free: regionWorkers.filter((w) => (w as any).status === 'active' || (w as any).status === 'verified')
                    .length
            },
            companies: regionOrgs
        });

        // Center map on first analyzed plantation if it has coordinates
        const firstLocated = regionOrgs.find((o) => Array.isArray((o as any).location) && (o as any).location.length === 2);
        if (firstLocated && mapProps.onSetMapCenter) {
            const loc = (firstLocated as any).location as [number, number];
            if (isValidCoordinate(loc)) mapProps.onSetMapCenter(loc);
        }

        onSearch(`Agricultural Market Analysis for ${term}:
- Registry shows ${regionOrgs.length} local companies and ${regionWorkers.length} available workers.
- Provide cross-border price analysis and global trend report for this region.
- Synchronize with internal crops: ${cropSummary.map((c) => c.name).join(', ') || 'General'}.`);
    };

    const handleExportReport = () => {
        if (!regionalData) {
            toast.info(isKa ? 'ჯერ ჩაატარეთ რეგიონის ანალიზი ექსპორტისთვის' : 'Run a regional analysis first to export');
            return;
        }
        const report = [
            `Regional Intelligence Report: ${regionSearch}`,
            `Generated: ${new Date().toLocaleString()}`,
            '',
            `Plantations Registered: ${regionalData.plantations}`,
            `Workers Detected: ${regionalData.workers.total} (${regionalData.workers.free} Available)`,
            '',
            'Crop Distribution:',
            ...regionalData.crops.map((c) => `- ${c.name}: ${c.area} ha`),
            '',
            'Registered Companies:',
            ...regionalData.companies.map((o) => `- ${o.name} (${o.region || 'Georgia'})`)
        ].join('\n');

        const blob = new Blob([report], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Market_Report_${(regionSearch || 'Georgia').replace(/\s+/g, '_')}.txt`;
        link.click();
    };

    // Agro-Intelligence State
    const [agroInput, setAgroInput] = useState<AgroCultureAnalysis>(() => {
        const initLat =
            Array.isArray(props.mapProps?.center) && Number.isFinite(Number(props.mapProps.center[0]))
                ? Number(props.mapProps.center[0])
                : 41.9023;
        const initLng =
            Array.isArray(props.mapProps?.center) && Number.isFinite(Number(props.mapProps.center[1]))
                ? Number(props.mapProps.center[1])
                : 44.5;
        return {
            analysisId: '',
            userId: 'current',
            locationGeo: { lat: initLat, lng: initLng },
            searchRadiusKm: 50,
            noSoilLabData: false,
            pHLevel: 6.5,
            nitrogenLevel: 50,
            phosphorusLevel: 30,
            potassiumLevel: 40,
            targetCultureQuestion: '',
            timestamp: '',
            aiReport: null
        };
    });
    const [noSoilLabData, setNoSoilLabData] = useState<boolean>(false);
    const [agroError, setAgroError] = useState<string | null>(null);
    const [isAgroAnalyzing, setIsAgroAnalyzing] = useState(false);
    const [isPickingLocation, setIsPickingLocation] = useState(false);
    const [latInput, setLatInput] = useState(
        Number.isFinite(agroInput.locationGeo.lat) ? agroInput.locationGeo.lat.toFixed(4) : ''
    );
    const [lngInput, setLngInput] = useState(
        Number.isFinite(agroInput.locationGeo.lng) ? agroInput.locationGeo.lng.toFixed(4) : ''
    );
    const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
    const [isForumHelpOpen, setIsForumHelpOpen] = useState(false);
    const [forumHelpNote, setForumHelpNote] = useState('');

    const registeredAgronomistsCount = useMemo(
        () => (allUsers || []).filter((u) => isRegisteredAgronomist(u)).length,
        [allUsers]
    );

    const nearby50KmSummary = useMemo(() => {
        const { lat, lng } = agroInput.locationGeo;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            return { orgCount: 0, cropNames: [] as string[], summaryLines: [] as string[] };
        }
        const matchedOrgs = (organizations || []).filter((org) => {
            const loc = (org as any)?.location;
            if (Array.isArray(loc) && loc.length === 2 && Number.isFinite(loc[0]) && Number.isFinite(loc[1])) {
                return calcHaversineKm(lat, lng, Number(loc[0]), Number(loc[1])) <= 50;
            }
            return false;
        });
        const matchedOrgIds = new Set(matchedOrgs.map((o) => o.id));
        const orgCrops = (crops || [])
            .filter((c) => matchedOrgIds.has(c.organizationId))
            .map((c) => c.name)
            .filter(Boolean);
        const featureCrops = (props.mapProps.plantationFeatures || [])
            .filter((f) => f.type === 'area' && (f as any).cropType)
            .map((f) => String((f as any).cropType));
        const cropNames = Array.from(new Set([...orgCrops, ...featureCrops]));
        const summaryLines = matchedOrgs.slice(0, 12).map((o) => `${o.name}${o.region ? ` (${o.region})` : ''}`);
        return { orgCount: matchedOrgs.length, cropNames, summaryLines };
    }, [agroInput.locationGeo, organizations, crops, props.mapProps.plantationFeatures]);

    const handleCreatePlanFromAi = (crop: string) => {
        if (!onSetNutritionPlans) return;
        const newPlan: NutritionPlan = {
            id: `ai-plan-${Date.now()}`,
            name: `AI Recommended: ${crop}`,
            elements: [
                { inventoryItemId: 'nitrogen', newItemName: 'Nitrogen (N)', quantity: 50, unit: 'kg/ha' },
                { inventoryItemId: 'phosphorus', newItemName: 'Phosphorus (P)', quantity: 30, unit: 'kg/ha' },
                { inventoryItemId: 'potassium', newItemName: 'Potassium (K)', quantity: 40, unit: 'kg/ha' }
            ],
            purpose: 'Feeding',
            startDate: new Date().toISOString().split('T')[0],
            targetPH: agroInput.pHLevel
        };
        onSetNutritionPlans((prev) => [...prev, newPlan]);
        toast.success(
            isKa
                ? `კვების გეგმა შეიქმნა კულტურისთვის: ${crop}`
                : `Created nutrition plan for ${crop} in Agronomy.`
        );
    };

    useEffect(() => {
        const currentLat = parseFloat(latInput);
        if (Number.isNaN(currentLat) || Math.abs(currentLat - agroInput.locationGeo.lat) > 1e-6) {
            setLatInput(Number.isFinite(agroInput.locationGeo.lat) ? agroInput.locationGeo.lat.toFixed(4) : '');
        }
        const currentLng = parseFloat(lngInput);
        if (Number.isNaN(currentLng) || Math.abs(currentLng - agroInput.locationGeo.lng) > 1e-6) {
            setLngInput(Number.isFinite(agroInput.locationGeo.lng) ? agroInput.locationGeo.lng.toFixed(4) : '');
        }
    }, [agroInput.locationGeo]);

    const handleMapClick = (latlng: L.LatLng) => {
        if (activeTab === 'agro' && isPickingLocation) {
            setAgroInput((prev) => ({
                ...prev,
                locationGeo: { lat: latlng.lat, lng: latlng.lng }
            }));
            setIsPickingLocation(false);
            if (!isDesktop) {
                setViewMode('panel');
                if (onSetIsMapFullScreen) onSetIsMapFullScreen(false);
            }
            toast.success(
                isKa
                    ? `ლოკაცია მოინიშნა: ${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`
                    : `Location pinned: ${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`
            );
        }
    };

    const handleCoordChange = (field: 'lat' | 'lng', value: string) => {
        if (field === 'lat') setLatInput(value);
        else setLngInput(value);
    };

    const handleCoordBlur = (field: 'lat' | 'lng', value: string) => {
        const numValue = parseFloat(value);
        if (!Number.isNaN(numValue)) {
            setAgroInput((prev) => ({
                ...prev,
                locationGeo: { ...prev.locationGeo, [field]: numValue }
            }));
        } else {
            if (field === 'lat') setLatInput(Number.isFinite(agroInput.locationGeo.lat) ? agroInput.locationGeo.lat.toFixed(4) : '');
            else setLngInput(Number.isFinite(agroInput.locationGeo.lng) ? agroInput.locationGeo.lng.toFixed(4) : '');
        }
    };

    const handleFindOnMap = () => {
        const lat = parseFloat(latInput);
        const lng = parseFloat(lngInput);
        if (isValidCoordinate([lat, lng])) {
            setAgroInput((prev) => ({ ...prev, locationGeo: { lat, lng } }));
            props.mapProps.onSetMapCenter?.([lat, lng]);
            if (!isDesktop) setViewMode('map');
            toast.success(isKa ? 'რუკა გადაადგილდა მითითებულ კოორდინატებზე' : 'Map centered on coordinates');
        } else {
            toast.error(isKa ? 'არასწორი GPS კოორდინატები.' : 'Invalid coordinates entered.');
        }
    };

    const aiAccessGate = evaluateAiAccessGate(props.currentUser, 1);

    const handleAgroAnalyze = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        setAgroError(null);

        const gateCheck = evaluateAiAccessGate(props.currentUser, 1);
        if (!gateCheck.allowed) {
            const msg = isKa ? gateCheck.messageKa : gateCheck.messageEn;
            setAgroError(msg);
            if (gateCheck.gate === 'REGISTER_REQUIRED') {
                toast.info(msg);
                if (props.onOpenRegistration) props.onOpenRegistration();
                else triggerAiRegistrationPrompt(msg);
            } else if (gateCheck.gate === 'VERIFY_AND_ROLE_REQUIRED') {
                toast.info(msg);
                if (props.onOpenVerification) props.onOpenVerification();
                else triggerAiVerificationPrompt(msg);
            } else {
                toast.error(msg);
                if (props.onOpenAiTopUp) props.onOpenAiTopUp(msg);
                else triggerAiTopUpModal(msg);
            }
            return;
        }

        const parsedLat = parseFloat(latInput);
        const parsedLng = parseFloat(lngInput);
        const effectiveGeo = isValidCoordinate([parsedLat, parsedLng])
            ? { lat: parsedLat, lng: parsedLng }
            : agroInput.locationGeo;

        if (!isValidCoordinate([effectiveGeo.lat, effectiveGeo.lng])) {
            const msg = isKa
                ? 'გთხოვთ მიუთითოთ ან რუკაზე მონიშნოთ სწორი GPS კოორდინატები.'
                : 'Please enter or pin valid GPS coordinates on the map.';
            setAgroError(msg);
            toast.error(msg);
            return;
        }

        const deduction = checkAndDeductAiCredit(props.currentUser || null, 'agro_intelligence_planner', props.onUpdateUser, 1);
        if (!deduction.allowed) return;

        setIsAgroAnalyzing(true);
        const effectiveQuestion =
            agroInput.targetCultureQuestion.trim() ||
            (isKa
                ? 'რომელი კულტურებია ყველაზე მომგებიანი და შესაფერისი ამ მიწისთვის 50 კმ რადიუსის სტატისტიკის მიხედვით?'
                : 'Which crops are most suitable and profitable for this parcel based on 50 km radius statistics?');

        const payload = {
            ...agroInput,
            locationGeo: effectiveGeo,
            searchRadiusKm: 50,
            noSoilLabData,
            pHLevel: noSoilLabData ? 0 : Number.isFinite(agroInput.pHLevel) ? agroInput.pHLevel : 0,
            nitrogenLevel: noSoilLabData ? 0 : Number.isFinite(agroInput.nitrogenLevel) ? agroInput.nitrogenLevel : 0,
            phosphorusLevel: noSoilLabData ? 0 : Number.isFinite(agroInput.phosphorusLevel) ? agroInput.phosphorusLevel : 0,
            potassiumLevel: noSoilLabData ? 0 : Number.isFinite(agroInput.potassiumLevel) ? agroInput.potassiumLevel : 0,
            targetCultureQuestion: effectiveQuestion,
            nearbyRegistrySummary: nearby50KmSummary.summaryLines
        };

        try {
            const report = await generateAgroCultureAnalysis(payload, nearby50KmSummary.cropNames, language);
            setAgroInput((prev) => ({
                ...prev,
                locationGeo: effectiveGeo,
                noSoilLabData,
                aiReport: report,
                timestamp: new Date().toISOString()
            }));
            const topCrop = report?.suitabilityRanking?.[0]?.crop || nearby50KmSummary.cropNames[0] || 'Crop';
            const recSummary = report?.agroCultureRecommendation || report?.soilAnalysis || 'Agro-culture report completed';
            recordLearnedAiKnowledge({
                module: 'agro_analysis',
                topic: `Agro Suitability (${noSoilLabData ? '50km Regional Mode' : `pH ${payload.pHLevel}`}) — ${topCrop}`,
                answer: `${recSummary}${report?.climateAnalysis ? ` | Climate: ${report.climateAnalysis}` : ''}`,
                tags: ['agronomy', 'soil', 'suitability', topCrop, ...nearby50KmSummary.cropNames],
                source: 'agro_analysis'
            });
            godAIKnowledgeEngine.recordModuleAiEvent({
                module: 'agro_analysis',
                summary: `Agro-Culture Analysis: Top suitable crop "${topCrop}"`,
                metrics: { pH: payload.pHLevel, nearbyCultures: nearby50KmSummary.cropNames.length, radiusKm: 50 },
                recommendation: String(recSummary).slice(0, 240),
                orgId: props.activeOrgId || undefined
            });
            toast.success(isKa ? 'აგრო-კულტურული AI ანალიზი დასრულდა' : 'Agro-Culture AI Analysis Complete');
        } catch (err: any) {
            const message = err?.message || (isKa ? 'AI ანალიზი ვერ შესრულდა.' : 'AI analysis failed.');
            setAgroError(message);
            toast.error(message);
        } finally {
            setIsAgroAnalyzing(false);
        }
    };

    const handlePostToForumWithLocation = () => {
        if (!props.onAddPost) {
            toast.error(isKa ? 'ფორუმში გამოქვეყნება დროებით მიუწვდომელია' : 'Forum posting is unavailable');
            return;
        }
        const { lat, lng } = agroInput.locationGeo;
        const soilText = noSoilLabData
            ? isKa ? 'ნიადაგის ლაბორატორიული კვლევა არ მაქვს' : 'No soil lab test yet'
            : `pH: ${agroInput.pHLevel}, N: ${agroInput.nitrogenLevel}, P: ${agroInput.phosphorusLevel}, K: ${agroInput.potassiumLevel}`;
        const aiTop = agroInput.aiReport?.suitabilityRanking?.slice(0, 3).map((s: any) => s?.crop || s).join(', ');
        const bodyNote =
            forumHelpNote.trim() ||
            agroInput.targetCultureQuestion.trim() ||
            (isKa
                ? 'გამარჯობა, გთხოვთ გამოცდილება გამიზიაროთ — რომელი კულტურის გაშენებაა ყველაზე ეფექტური ამ ლოკაციაზე?'
                : 'Hi community, looking for advice on the best crop for this location.');

        props.onAddPost({
            title: isKa
                ? `აგრო-დახმარება ლოკაციით (${lat.toFixed(4)}, ${lng.toFixed(4)})`
                : `Agro Advice Needed (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
            content: `${bodyNote}\n\nGPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}\n${soilText}${aiTop ? `\nAI Top Matches: ${aiTop}` : ''}\n#agronomy #help #location`,
            hubType: 'global',
            channelId: 'general',
            locationGeo: { lat, lng, label: isKa ? 'მონიშნული ნაკვეთი' : 'Pinned Land Parcel' },
            extractedTopics: ['agronomy', 'help', 'location']
        });

        setIsForumHelpOpen(false);
        setForumHelpNote('');
        toast.success(isKa ? 'კითხვა ლოკაციით გამოქვეყნდა ფორუმში!' : 'Question with GPS posted to Forum!');
        props.onNavigateToCommunicator?.();
    };

    const totalRemainingCredits = isUnlimitedUser
        ? Infinity
        : (aiAccessGate.dailyRemaining || 0) +
          (aiAccessGate.subscriptionRemaining || 0) +
          (aiAccessGate.paidRemaining || 0);

    const activeTierLabel = isSuperAdmin
        ? isKa ? 'სუპერ ადმინი · სრული წვდომა' : 'Super Admin · Full Access'
        : isUnlimitedUser
            ? isKa ? 'შეუზღუდავი პაკეტი' : 'Unlimited Tier'
            : aiQuota.subscriptionTier && aiQuota.subscriptionTier !== 'none'
                ? aiQuota.subscriptionTier.replace(/_/g, ' ').toUpperCase()
                : (aiQuota.aiCreditsBalance || 0) > 0
                    ? isKa ? 'კრედიტ პაკეტი' : 'Credit Pack'
                    : isGuestUser
                        ? isKa ? 'სტუმარი (შეზღუდული)' : 'Guest (Limited)'
                        : isKa ? 'სტანდარტული უფასო' : 'Standard Free';

    // Widget definitions for the clean tactile Hub
    const widgets = useMemo(() => {
        const list: {
            id: AiAnalystTab;
            title: string;
            subtitle: string;
            metric: string | number;
            icon: React.ReactNode;
            tone: ThematicTone;
            locked?: boolean;
            hasMap?: boolean;
        }[] = [
            {
                id: 'agro',
                title: isKa ? 'აგრო დამგეგმავი & სექტორები' : 'Agro Planner & Sectors',
                subtitle: isKa ? '50 კმ კულტურის შერჩევა და სივრცითი AI' : '50 km crop suitability & spatial AI',
                metric: sectorFeatures.length,
                icon: <Compass className="w-5 h-5" />,
                tone: 'emerald',
                hasMap: true
            },
            {
                id: 'diagnostics',
                title: isKa ? 'დიაგნოსტიკა & აგრონომი' : 'Diagnostics & Agronomist',
                subtitle: isKa ? 'დაავადება, ლაბ-დოკუმენტი, ფოტო და რუკაზე მიბმა' : 'Disease, labs, photos & map pin',
                metric: isKa ? 'AI' : 'AI',
                icon: <Stethoscope className="w-5 h-5" />,
                tone: 'teal',
                hasMap: true
            },
            ...(hasEnterpriseAccess
                ? [
                      {
                          id: 'cross_module' as AiAnalystTab,
                          title: isKa ? 'ოპერაციული ანალიზატორი & ანომალიები' : 'Operational Analyzer & Anomalies',
                          subtitle: isKa ? '12 მოდულის აუდიტი და ინდივიდუალური განრიგი' : '12-module audit & custom schedules',
                          metric: crossConfig.selectedModules?.length || 7,
                          icon: <Activity className="w-5 h-5" />,
                          tone: 'indigo' as ThematicTone
                      },
                      {
                          id: 'market' as AiAnalystTab,
                          title: isKa ? 'ბაზრისა და გლობალური ანალიტიკა' : 'Market & Global Intel',
                          subtitle: isKa ? 'საექსპორტო ფასები და პლანტაციების რუკა' : 'Export trends & plantation map',
                          metric: organizations.length,
                          icon: <ChartBarIcon className="w-5 h-5" />,
                          tone: 'sky' as ThematicTone,
                          hasMap: true
                      }
                  ]
                : []),
            {
                id: 'phenology',
                title: isKa ? '4-სეზონიანი ფენოლოგია' : '4-Season Phenology AI',
                subtitle: isKa ? 'მცენარის ქსოვილის ხედვა და სეზონის ეტაპები' : 'Plant tissue vision & seasonal stages',
                metric: '4S',
                icon: <Leaf className="w-5 h-5" />,
                tone: 'emerald',
                locked: !hasEnterpriseAccess
            },
            {
                id: 'weather',
                title: isKa ? 'AI ამინდის სადგური' : 'AI Weather Station',
                subtitle: isKa ? 'მიკროკლიმატი, ყინვისა და წამლობის ფანჯარა' : 'Microclimate, frost & spray windows',
                metric: '24h',
                icon: <CloudRain className="w-5 h-5" />,
                tone: 'sky'
            },
            {
                id: 'intelligence_center',
                title: isKa ? 'AI ინტელექტი & მართვის ცენტრი' : 'AI Intelligence & Control Center',
                subtitle: isKa
                    ? 'AI მოდელების მართვა, ფასების რეგულატორი, შენიშვნების სწავლება და დიაგნოსტიკა'
                    : 'AI engine control, pricing regulator, notes learning & clinical archive',
                metric: 'AI',
                icon: <Brain className="w-5 h-5" />,
                tone: 'violet'
            },
            {
                id: 'credits',
                title: isKa ? 'AI კრედიტები & პაკეტები' : 'AI Credits & Packages',
                subtitle: isKa ? 'ბალანსი, როლები და მოდულების წვდომა' : 'Balance, roles & module access',
                metric: isUnlimitedUser ? '∞' : isGuestUser ? 0 : totalRemainingCredits,
                icon: <Coins className="w-5 h-5" />,
                tone: 'amber'
            },
            ...(isSuperAdmin
                ? [
                      {
                          id: 'god_mode' as AiAnalystTab,
                          title: 'AI Router & God Mode',
                          subtitle: isKa ? 'მოდელების როუტერი, ცოდნის ბაზა და არქივი' : 'Model router, knowledge base & archive',
                          metric: 'Root',
                          icon: <ShieldCheck className="w-5 h-5" />,
                          tone: 'violet' as ThematicTone
                      },
                      {
                          id: 'feedback_agent' as AiAnalystTab,
                          title: isKa ? 'Feedback AI აგენტი' : 'Feedback AI Agent',
                          subtitle: isKa ? 'შეტყობინებების ცენტრი და უკუკავშირის AI' : 'Feedback message hub & AI triage',
                          metric: 'Hub',
                          icon: <Bot className="w-5 h-5" />,
                          tone: 'rose' as ThematicTone
                      }
                  ]
                : [])
        ];
        return list;
    }, [
        isKa,
        sectorFeatures.length,
        hasEnterpriseAccess,
        crossConfig.selectedModules,
        organizations.length,
        isUnlimitedUser,
        isGuestUser,
        totalRemainingCredits,
        isSuperAdmin
    ]);

    const activeWidgetMeta = widgets.find((w) => w.id === activeTab);
    const isSplitMapTab = activeTab === 'agro' || activeTab === 'market';

    useRegisterModuleSubNav({
        moduleTitle: isKa ? 'AI ანალიტიკოსი' : 'AI Analyst',
        activeId: activeTab === 'hub' ? null : activeTab,
        hubLabel: isKa ? 'ყველა ვიჯეტი' : 'All Widgets',
        onBackToHub: handleBackToHub,
        items: widgets.map((w) => ({
            id: w.id,
            title: w.title,
            subtitle: w.subtitle,
            icon: w.icon,
            metric: w.metric,
            tone: w.tone,
            locked: w.locked,
            onSelect: () => handleTabChange(w.id)
        }))
    });

    // Map Organizations to display on Market map (analyzed companies OR all geolocated orgs)
    const marketMapOrganizations = useMemo(() => {
        if (activeTab !== 'market') return [];
        const list = regionalData?.companies?.length ? regionalData.companies : organizations;
        return list.filter((o) => (o as any).location || (o as any).areaGeometry);
    }, [activeTab, regionalData, organizations]);

    // Contextual Map Menu Items (tailored per Agro Planner vs Market Intelligence)
    const contextMenuItems: MapContextMenuItem[] = useMemo(() => {
        const coords = mapContextMenu?.coordinates;
        if (activeTab === 'market') {
            return [
                {
                    id: 'market_run_here',
                    label: isKa ? 'ბაზრის ანალიტიკის გაშვება' : 'Run Market Analytics',
                    description: isKa ? 'ფასები და საექსპორტო მიმართულებები' : 'Prices & export corridors',
                    icon: <ChartBarIcon className="w-4 h-4 text-indigo-600" />,
                    onClick: () => {
                        const locStr = coords ? `${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)}` : regionSearch || 'Georgia';
                        const prompt = isKa
                            ? `ბაზრის ანალიტიკა ლოკაციისთვის (${locStr}): მიმდინარე აგრო-ფასები, საექსპორტო კორიდორები და მოთხოვნა.`
                            : `Market Analytics for (${locStr}): current agricultural commodity prices, export corridors, and demand.`;
                        setSearchQuery(prompt);
                        setViewMode('panel');
                        onSearch(prompt);
                    }
                },
                {
                    id: 'market_open_panel',
                    label: isKa ? 'ბაზრის კვლევის პანელი' : 'Open Market Research Panel',
                    icon: <SearchIcon className="w-4 h-4 text-slate-700" />,
                    onClick: () => setViewMode('panel')
                },
                ...(hasEnterpriseAccess
                    ? [
                          {
                              id: 'market_spatial',
                              label: isKa ? 'სექტორის სივრცითი AI ანალიზი' : 'Sector Spatial AI Analyzer',
                              icon: <Layers className="w-4 h-4 text-emerald-600" />,
                              onClick: () => setIsSpatialModalOpen(true)
                          }
                      ]
                    : []),
                {
                    id: 'market_export',
                    label: isKa ? 'რეგიონული ანგარიშის ექსპორტი' : 'Export Regional Report',
                    icon: <ClipboardDocumentIcon className="w-4 h-4 text-emerald-600" />,
                    onClick: handleExportReport
                },
                {
                    id: 'market_copy_gps',
                    label: isKa ? 'GPS კოორდინატის კოპირება' : 'Copy GPS Coordinates',
                    icon: <Copy className="w-4 h-4 text-slate-500" />,
                    onClick: () => {
                        if (!coords) return;
                        navigator.clipboard?.writeText(`${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
                        toast.success(isKa ? 'კოორდინატი დაკოპირდა' : 'Coordinates copied');
                    }
                },
                {
                    id: 'market_back_hub',
                    label: isKa ? 'AI ჰაბზე დაბრუნება' : 'Back to AI Widget Hub',
                    icon: <ArrowLeft className="w-4 h-4 text-slate-600" />,
                    onClick: handleBackToHub
                }
            ];
        }

        // Agro Planner map menu
        return [
            {
                id: 'agro_pin_here',
                label: isKa ? 'ამ ლოკაციის არჩევა (50 კმ ანალიზი)' : 'Select Location for 50 km Analysis',
                description: isKa ? 'ჩასვამს GPS კოორდინატებს დამგეგმავში' : 'Sets parcel GPS in Agro Planner',
                icon: <Crosshair className="w-4 h-4 text-emerald-600" />,
                onClick: () => {
                    if (!coords) return;
                    setAgroInput((prev) => ({ ...prev, locationGeo: coords }));
                    setIsPickingLocation(false);
                    setViewMode('panel');
                    toast.success(
                        isKa
                            ? `ლოკაცია მოინიშნა: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`
                            : `Location pinned: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`
                    );
                }
            },
            {
                id: 'agro_book',
                label: isKa ? 'აგრონომის კონსულტაციის ჯავშანი' : 'Book Agronomist Consultation',
                icon: <UserCheck className="w-4 h-4 text-emerald-700" />,
                onClick: () => {
                    if (coords) setAgroInput((prev) => ({ ...prev, locationGeo: coords }));
                    setIsBookingModalOpen(true);
                }
            },
            {
                id: 'agro_forum',
                label: isKa ? 'ფორუმში კითხვა ამ ლოკაციით' : 'Ask Forum With This Location',
                icon: <MessageSquare className="w-4 h-4 text-sky-600" />,
                onClick: () => {
                    if (coords) setAgroInput((prev) => ({ ...prev, locationGeo: coords }));
                    setIsForumHelpOpen(true);
                    setViewMode('panel');
                }
            },
            {
                id: 'agro_copy_gps',
                label: isKa ? 'GPS კოორდინატის კოპირება' : 'Copy GPS Coordinates',
                icon: <Copy className="w-4 h-4 text-slate-500" />,
                onClick: () => {
                    if (!coords) return;
                    navigator.clipboard?.writeText(`${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
                    toast.success(isKa ? 'კოორდინატი დაკოპირდა' : 'Coordinates copied');
                }
            },
            {
                id: 'agro_back_hub',
                label: isKa ? 'AI ჰაბზე დაბრუნება' : 'Back to AI Widget Hub',
                icon: <ArrowLeft className="w-4 h-4 text-slate-600" />,
                onClick: handleBackToHub
            }
        ];
    }, [activeTab, mapContextMenu, isKa, regionSearch, hasEnterpriseAccess]);

    return (
        <div className="flex flex-col h-full relative bg-slate-50/70">
            {/* ============================================================== */}
            {/* DEFAULT VIEW: CLEAN WIDGET LAUNCHER HUB (INSPIRED BY USER UI)  */}
            {/* ============================================================== */}
            {activeTab === 'hub' ? (
                <div className="flower-of-life-bg flex-1 overflow-y-auto">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
                        {/* Clean Minimalist Hub Header */}
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                            <div>
                                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                                    {isKa ? 'AI აგრო ანალიტიკოსი' : 'AI Agro Analyst'}
                                </h1>
                                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                                    {isKa
                                        ? 'აირჩიეთ სასურველი AI მოდული — თითოეული იხსნება ცალკე ფანჯარაში.'
                                        : 'Select any AI module below to open its dedicated workspace.'}
                                </p>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-slate-600 self-start sm:self-end">
                                <span className="tabular-nums">
                                    {isKa ? 'ბალანსი:' : 'Balance:'}{' '}
                                    <strong className="text-slate-900">
                                        {isUnlimitedUser ? '∞' : isGuestUser ? '0' : `${totalRemainingCredits} AI`}
                                    </strong>
                                </span>
                                <span aria-hidden="true" className="text-slate-300">·</span>
                                <button
                                    type="button"
                                    onClick={() => handleTabChange('credits')}
                                    className="font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap"
                                >
                                    {isKa ? 'პაკეტები და წვდომა' : 'Plans & Access'}
                                </button>
                            </div>
                        </div>

                        {/* Tactile Widget Grid (2-col mobile, 3-col tablet, 4-col desktop) */}
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                            {widgets.map((widget) => (
                                <ThematicWidgetCard
                                    key={widget.id}
                                    item={{
                                        id: widget.id,
                                        title: widget.title,
                                        subtitle: widget.subtitle,
                                        metric: widget.metric,
                                        icon: widget.icon,
                                        tone: widget.tone,
                                        locked: widget.locked,
                                        onClick: () => handleTabChange(widget.id)
                                    }}
                                />
                            ))}
                        </div>

                        {/* Quick Actions List (Clean iOS-style grouped list rows below widget grid) */}
                        <div className="space-y-2.5 pt-1">
                            <h2 className="text-xs font-bold text-slate-500 px-1">
                                {isKa ? 'სწრაფი მოქმედებები' : 'Quick Actions'}
                            </h2>
                            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                                {hasEnterpriseAccess && sectorFeatures.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setIsSpatialModalOpen(true)}
                                        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer text-left"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0">
                                                <Layers className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                                    {isKa ? 'სექტორის სივრცითი AI ანალიზატორი' : 'Sector Spatial AI Analyzer'}
                                                </p>
                                                <p className="text-[11px] text-slate-500 truncate">
                                                    {isKa
                                                        ? `აზიმუტის, რიგებისა და ნერგების ანალიზი (${sectorFeatures.length} სექტორი)`
                                                        : `Azimuth, row layout & seedling density (${sectorFeatures.length} sectors)`}
                                                </p>
                                            </div>
                                        </div>
                                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setIsBookingModalOpen(true)}
                                    className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer text-left"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200/80 text-teal-600 flex items-center justify-center shrink-0">
                                            <UserCheck className="w-4 h-4" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                                {isKa ? 'აგრონომის კონსულტაციის ჯავშანი' : 'Book Agronomist Consultation'}
                                            </p>
                                            <p className="text-[11px] text-slate-500 truncate tabular-nums">
                                                {isKa
                                                    ? `ხელმისაწვდომია ${registeredAgronomistsCount} რეგისტრირებული სპეციალისტი`
                                                    : `${registeredAgronomistsCount} registered specialists available`}
                                            </p>
                                        </div>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            ) : (
                /* ============================================================== */
                /* OPENED WIDGET WINDOW WITH BACK & CLOSE RETURN TO HUB           */
                /* ============================================================== */
                <div className="flex flex-col flex-1 min-h-0">
                    {/* Clean Focused Window Header with Direct Component Switcher */}
                    <ThematicWorkspaceBar
                        backLabel={isKa ? 'უკან' : 'Back'}
                        onBack={handleBackToHub}
                        title={activeWidgetMeta?.title || (isKa ? 'AI მოდული' : 'AI Module')}
                        subtitle={activeWidgetMeta?.subtitle}
                        icon={activeWidgetMeta?.icon}
                        tone={activeWidgetMeta?.tone || 'teal'}
                        rightActions={
                            <>
                                {/* Tablet/Mobile Map Toggle ONLY for map-enabled modules (agro & market) */}
                                {isSplitMapTab && (
                                    <button
                                        type="button"
                                        onClick={handleToggleViewMode}
                                        className="flex lg:hidden items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-black text-white transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                        {viewMode === 'map' ? (
                                            <>
                                                <SparklesIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                                <span>{isKa ? 'პანელი' : 'Panel'}</span>
                                            </>
                                        ) : (
                                            <>
                                                <MapIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                                <span>{isKa ? 'რუკა' : 'Map'}</span>
                                            </>
                                        )}
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={handleBackToHub}
                                    title={isKa ? 'დახურვა და ვიჯეტებზე დაბრუნება' : 'Close and return to widgets'}
                                    className="w-9 h-9 rounded-xl border border-slate-200 dark:border-[#264638] hover:bg-slate-100 dark:hover:bg-[#1B352B] text-slate-500 dark:text-[#A9C9BA] hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </>
                        }
                    />

                    {/* 1. DIAGNOSTICS (Full workspace + interactive Map Sector/GPS Picker) */}
                    {activeTab === 'diagnostics' ? (
                        <div className="flex-1 overflow-hidden h-full flex flex-col bg-slate-50">
                            <AiAnalysisSuite
                                mode="full"
                                activeOrgId={props.personalOnly ? '' : (props.activeOrgId || '')}
                                currentUser={props.currentUser}
                                mapProps={mapProps}
                                sectorOptions={
                                    props.personalOnly
                                        ? []
                                        : (Array.from(
                                              new Set((props.mapProps?.plantationFeatures || []).map((f: any) => f?.name).filter(Boolean))
                                          ) as string[])
                                }
                                onAddTask={props.personalOnly ? undefined : props.onAddTask}
                                onRequestConsultation={() => setIsBookingModalOpen(true)}
                                onAddNutritionPlan={
                                    props.personalOnly
                                        ? undefined
                                        : props.onUpsertNutritionPlan
                                            ? props.onUpsertNutritionPlan
                                            : props.onSetNutritionPlans
                                                ? (p) =>
                                                      props.onSetNutritionPlans!((prev) => {
                                                          const list = prev || [];
                                                          const idx = list.findIndex((item) => item.id === p.id);
                                                          return idx >= 0
                                                              ? list.map((item) => (item.id === p.id ? p : item))
                                                              : [p, ...list];
                                                      })
                                                : undefined
                                }
                            />
                        </div>
                    ) : activeTab === 'cross_module' ? (
                        /* 2. OPERATIONAL ANALYZER & ANOMALY CENTER (Full-width, ALL 12 modules, NO unnecessary map!) */
                        <div className="flex-1 overflow-y-auto bg-slate-50">
                            <div className="max-w-6xl mx-auto p-4 sm:p-6">
                                <AiCrossModuleAnalysisModal
                                    isOpen={true}
                                    variant="inline"
                                    onClose={handleBackToHub}
                                    inventoryItems={props.inventoryItems || []}
                                    stockTransactions={props.stockTransactions || []}
                                    nutritionPlans={props.nutritionPlans || []}
                                    planExecutions={props.planExecutions || []}
                                    workAssignments={props.workAssignments || []}
                                    dailyLogs={props.dailyLogs || []}
                                    harvestEvents={props.harvestEvents || []}
                                    accounts={props.accounts || []}
                                    plantationFeatures={mapProps?.plantationFeatures || []}
                                    config={crossConfig}
                                    onUpdateConfig={(next) => {
                                        setCrossConfig(next);
                                        saveAnalysisConfig(next);
                                    }}
                                    onAnalysisCompleted={() => {
                                        setCrossConfig(getSavedAnalysisConfig());
                                    }}
                                />
                            </div>
                        </div>
                    ) : activeTab === 'phenology' || activeTab === 'phenology_weather' ? (
                        /* 3. 4-SEASON PHENOLOGY & PLANT TISSUE AI (Full-width, NO map!) */
                        <div className="flex-1 overflow-y-auto bg-slate-50">
                            <div className="max-w-6xl mx-auto p-4 sm:p-6">
                                {hasEnterpriseAccess ? (
                                    <AiPlantTissueAnalysisPanel
                                        orgId={props.activeOrgId || 'global'}
                                        currentUser={props.currentUser}
                                        plantationFeatures={mapProps?.plantationFeatures || []}
                                        soilAnalysisResult={props.soilAnalysisResult}
                                        nutritionPlans={props.nutritionPlans || []}
                                        planExecutions={props.planExecutions || []}
                                        workAssignments={props.workAssignments || []}
                                        dailyLogs={props.dailyLogs || []}
                                        harvestEvents={props.harvestEvents || []}
                                        harvestEntries={props.harvestEntries || []}
                                        variant="inline"
                                        theme="light"
                                    />
                                ) : (
                                    <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center max-w-xl mx-auto space-y-3">
                                        <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center mx-auto">
                                            <Lock className="w-5 h-5" />
                                        </div>
                                        <h3 className="text-base font-bold text-slate-900">
                                            {isKa ? 'საჭიროა აქტიური მეურნეობა ან პაკეტი' : 'Active Farm Workspace or Package Required'}
                                        </h3>
                                        <p className="text-xs text-slate-600 leading-relaxed">
                                            {isKa
                                                ? '4-სეზონიანი ფენოლოგიისა და ქსოვილის AI ანალიზი უკავშირდება თქვენი მეურნეობის სექტორებსა და კამერებს.'
                                                : '4-Season Phenology & Plant Tissue AI connects to your farm sectors and cameras.'}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => handleTabChange('credits')}
                                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                        >
                                            {isKa ? 'პაკეტების ნახვა' : 'View Packages'}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : activeTab === 'weather' ? (
                        /* 4. AI WEATHER STATION (with interactive Map Location Picker & Stations/Sensors Map) */
                        <div className="flex-1 overflow-y-auto bg-slate-50">
                            <div className="max-w-6xl mx-auto p-4 sm:p-6">
                                <WeatherStationWidget
                                    onNavigateMode={(mode) => props.onNavigateMode?.(mode as AppMode)}
                                    plantationFeatures={mapProps?.plantationFeatures || []}
                                    activeOrgId={props.activeOrgId}
                                    mapProps={mapProps}
                                />
                            </div>
                        </div>
                    ) : activeTab === 'intelligence_center' ? (
                        /* 4.5 AI INTELLIGENCE & CONTROL CENTER */
                        <div className="flex-1 overflow-y-auto bg-slate-50 p-4 sm:p-6">
                            <div className="max-w-7xl mx-auto">
                                <React.Suspense
                                    fallback={
                                        <div className="p-10 text-center text-sm font-medium text-slate-500">
                                            {isKa ? 'იტვირთება AI ინტელექტისა და მართვის ცენტრი...' : 'Loading AI Intelligence & Control Center...'}
                                        </div>
                                    }
                                >
                                    <AdvancedAnalytics
                                        currentUser={props.currentUser}
                                        onUpdateUser={props.onUpdateUser}
                                        notes={props.notes || []}
                                        onUpdateNote={props.onUpdateNote}
                                        activeOrgId={props.activeOrgId || undefined}
                                    />
                                </React.Suspense>
                            </div>
                        </div>
                    ) : activeTab === 'credits' ? (
                        /* 5. AI CREDITS & PACKAGES (Full-width, NO map!) */
                        <div className="flex-1 overflow-y-auto bg-slate-50">
                            <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
                                <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                        <div>
                                            <h3 className="text-lg font-bold text-slate-900">
                                                {isKa ? 'AI კრედიტები და წვდომის ცენტრი' : 'AI Credits & Access Center'}
                                            </h3>
                                            <p className="text-xs text-slate-500 mt-1">
                                                {isKa
                                                    ? 'მართეთ AI ტოკენები და ნახეთ თქვენი როლისა და პაკეტის მიხედვით გახსნილი მოდულები.'
                                                    : 'Manage AI tokens and view tools enabled for your role and active plan.'}
                                            </p>
                                        </div>
                                        {isGuestUser ? (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    props.onOpenRegistration
                                                        ? props.onOpenRegistration()
                                                        : triggerAiRegistrationPrompt()
                                                }
                                                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                                            >
                                                {isKa ? 'რეგისტრაცია / შესვლა' : 'Register / Sign In'}
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    props.onOpenAiTopUp ? props.onOpenAiTopUp() : triggerAiTopUpModal()
                                                }
                                                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                                            >
                                                <Coins className="w-4 h-4" />
                                                <span>{isKa ? 'ბალანსის შევსება / პაკეტები' : 'Top Up / Plans'}</span>
                                            </button>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                                            <p className="text-[11px] font-medium text-slate-500">
                                                {isKa ? 'ხელმისაწვდომი ბალანსი' : 'Available Balance'}
                                            </p>
                                            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                                                {isUnlimitedUser ? '∞' : isGuestUser ? '0' : totalRemainingCredits}
                                            </p>
                                            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                                                {isUnlimitedUser
                                                    ? isKa ? 'შეუზღუდავი წვდომა' : 'Unlimited access'
                                                    : isGuestUser
                                                        ? isKa ? 'საჭიროა რეგისტრაცია' : 'Registration required'
                                                        : isKa
                                                            ? `დღიური: ${aiAccessGate.dailyRemaining} · პაკეტი: ${aiAccessGate.subscriptionRemaining + aiAccessGate.paidRemaining}`
                                                            : `Daily: ${aiAccessGate.dailyRemaining} · Pack: ${aiAccessGate.subscriptionRemaining + aiAccessGate.paidRemaining}`}
                                            </p>
                                        </div>
                                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                                            <p className="text-[11px] font-medium text-slate-500">
                                                {isKa ? 'აქტიური პაკეტი / როლი' : 'Active Plan / Role'}
                                            </p>
                                            <p className="text-sm font-bold text-slate-900 mt-1.5 truncate">{activeTierLabel}</p>
                                            <p className="text-[11px] text-slate-500 mt-1 truncate">
                                                {(props.currentUser?.roles || []).join(', ') || (isKa ? 'როლი არ არის არჩეული' : 'No role assigned')}
                                            </p>
                                        </div>
                                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                                            <p className="text-[11px] font-medium text-slate-500">
                                                {isKa ? 'დღიური უფასო ლიმიტი' : 'Daily Free Allowance'}
                                            </p>
                                            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                                                {isUnlimitedUser ? '∞' : `${aiAccessGate.dailyRemaining}/${aiQuota.dailyFreeLimit ?? 3}`}
                                            </p>
                                            <p className="text-[11px] text-slate-500 mt-1">
                                                {isKa ? 'ივსება ყოველდღე 00:00-ზე' : 'Resets daily at 00:00'}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {!isUnlimitedUser && (
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                                            <h4 className="text-sm font-bold text-slate-900">
                                                {isKa ? 'ერთჯერადი კრედიტ პაკეტები' : 'One-Time Credit Packs'}
                                            </h4>
                                            <div className="space-y-2">
                                                {DEFAULT_AI_CREDIT_PACKS.map((pack) => (
                                                    <div
                                                        key={pack.id}
                                                        className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 bg-slate-50/60"
                                                    >
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-bold text-slate-900">
                                                                {isKa ? pack.nameKa : pack.name} ·{' '}
                                                                <span className="text-emerald-700 tabular-nums">{pack.credits} AI</span>
                                                            </p>
                                                            <p className="text-[11px] text-slate-500 truncate">
                                                                {isKa ? pack.descriptionKa : pack.description}
                                                            </p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => (props.onOpenAiTopUp ? props.onOpenAiTopUp() : triggerAiTopUpModal())}
                                                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold tabular-nums shrink-0 cursor-pointer"
                                                        >
                                                            {pack.priceGel} ₾
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                                            <h4 className="text-sm font-bold text-slate-900">
                                                {isKa ? 'თვიური გამოწერის პაკეტები' : 'Monthly AI Subscriptions'}
                                            </h4>
                                            <div className="space-y-2">
                                                {DEFAULT_AI_SUBSCRIPTION_PLANS.slice(0, 4).map((plan) => (
                                                    <div
                                                        key={plan.id}
                                                        className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 bg-slate-50/60"
                                                    >
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-bold text-slate-900 truncate">
                                                                {isKa ? plan.nameKa : plan.name} ·{' '}
                                                                <span className="text-indigo-700 tabular-nums">
                                                                    {plan.isUnlimited ? '∞' : `${plan.tokenAllowance} AI`}
                                                                </span>
                                                            </p>
                                                            <p className="text-[11px] text-slate-500 truncate">
                                                                {isKa ? plan.descriptionKa : plan.description}
                                                            </p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => (props.onOpenAiTopUp ? props.onOpenAiTopUp() : triggerAiTopUpModal())}
                                                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold tabular-nums shrink-0 cursor-pointer"
                                                        >
                                                            {plan.priceGel} ₾/{isKa ? 'თვე' : 'mo'}
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : activeTab === 'god_mode' && isSuperAdmin ? (
                        /* 6. SUPER ADMIN ONLY: AI ROUTER & GOD MODE (NO map) */
                        <div className="flex-1 overflow-y-auto bg-slate-50 p-4 sm:p-6">
                            <div className="max-w-7xl mx-auto">
                                <AiRouterAndGodModePanel
                                    currentUser={props.currentUser || null}
                                    organizations={organizations}
                                    variant="root_god_mode"
                                    isKa={isKa}
                                />
                            </div>
                        </div>
                    ) : activeTab === 'feedback_agent' && isSuperAdmin ? (
                        /* 7. SUPER ADMIN ONLY: FEEDBACK AI AGENT (NO map) */
                        <div className="flex-1 overflow-y-auto bg-slate-50 p-4 sm:p-6">
                            <div className="max-w-7xl mx-auto">
                                <FeedbackAiAgentHub
                                    currentUser={props.currentUser || null}
                                    onNavigateMode={props.onNavigateMode}
                                    onOpenFeedbackModal={props.onOpenFeedbackModal}
                                />
                            </div>
                        </div>
                    ) : (
                        /* 8. MAP-ENABLED WORKSPACES ONLY ('agro' & 'market') */
                        <div className="flex-1 overflow-hidden flex flex-col lg:flex-row h-full w-full bg-slate-100 relative">
                            {(isDesktop || !(viewMode === 'map' || isMapFullScreen)) && (
                                <div
                                    className={`h-full overflow-y-auto bg-white flex flex-col flex-shrink-0 ${
                                        isDesktop ? 'border-r border-slate-200' : 'w-full flex-1'
                                    }`}
                                    style={{ width: isDesktop ? `${analystPanelWidth}px` : undefined }}
                                >
                                    {activeTab === 'market' && (
                                        <div className="p-5 space-y-5">
                                            <div className="flex flex-wrap items-start justify-between gap-3">
                                                <div className="min-w-0 flex-1">
                                                    <h3 className="text-base font-bold text-slate-900">
                                                        {isKa ? 'ბაზრისა და გლობალური ანალიტიკა' : 'Market & Global Intelligence'}
                                                    </h3>
                                                    <p className="text-xs text-slate-500 mt-0.5">
                                                        {isKa
                                                            ? 'გაანალიზებული პლანტაციები გამოჩნდება რუკაზე · მარჯვენა კლიკით გახსენით ბაზრის მენიუ.'
                                                            : 'Analyzed plantations are plotted on the map · Right-click map for quick market actions.'}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    disabled={loading}
                                                    onClick={() => {
                                                        const regionLabel = regionSearch.trim() || (isKa ? 'საქართველო' : 'Georgia');
                                                        const marketPrompt = isKa
                                                            ? `ბაზრის ანალიტიკა (${regionLabel}): მიმდინარე აგრო-ბაზრის ფასები, საექსპორტო კორიდორები და სეზონური რეკომენდაციები.`
                                                            : `Market Analytics (${regionLabel}): Current commodity prices, export corridors, and trade recommendations.`;
                                                        setSearchQuery(marketPrompt);
                                                        onSearch(marketPrompt);
                                                    }}
                                                    className="px-3 py-2 rounded-xl text-xs font-semibold border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                                                >
                                                    <ChartBarIcon className="w-4 h-4 shrink-0" />
                                                    <span>{isKa ? 'ბაზრის ანალიტიკა' : 'Market Analytics'}</span>
                                                </button>
                                            </div>

                                            <form
                                                onSubmit={(e) => {
                                                    e.preventDefault();
                                                    if (!searchQuery.trim()) return;
                                                    if (regionalData && regionSearch.trim()) {
                                                        onSearch(
                                                            `[HYBRID MARKET ANALYSIS]\nRegion: ${regionSearch}\nRegistry: ${regionalData.plantations} companies, ${regionalData.workers.total} workers.\nQuestion: ${searchQuery}`
                                                        );
                                                    } else {
                                                        onSearch(searchQuery);
                                                    }
                                                }}
                                                className="flex gap-2"
                                            >
                                                <div className="relative flex-1 min-w-0">
                                                    <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                                                    <input
                                                        type="text"
                                                        value={searchQuery}
                                                        onChange={(e) => setSearchQuery(e.target.value)}
                                                        placeholder={
                                                            isKa
                                                                ? 'მაგ: მოცვის საექსპორტო ფასები ევროპაში...'
                                                                : 'Ask about export prices, demand trends...'
                                                        }
                                                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-indigo-500 outline-none"
                                                    />
                                                </div>
                                                <button
                                                    type="submit"
                                                    disabled={loading || !searchQuery.trim()}
                                                    className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                                                >
                                                    {loading ? <ArrowPathIcon className="w-4 h-4 animate-spin" /> : <SparklesIcon size={14} />}
                                                    <span>{isKa ? 'ანალიზი' : 'Analyze'}</span>
                                                </button>
                                            </form>

                                            <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
                                                <h4 className="text-xs font-bold text-slate-800">
                                                    {isKa ? 'რეგიონის პლანტაციების სინთეზი რუკაზე' : 'Regional Plantation Synthesis on Map'}
                                                </h4>
                                                <div className="flex gap-2">
                                                    <div className="relative flex-1 min-w-0">
                                                        <MapPinIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                                                        <input
                                                            type="text"
                                                            placeholder={isKa ? 'მაგ: გურია, კახეთი, აჭარა...' : 'e.g. Guria, Kakheti...'}
                                                            value={regionSearch}
                                                            onChange={(e) => setRegionSearch(e.target.value)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter' && regionSearch.trim()) {
                                                                    e.preventDefault();
                                                                    handleRegionalSearch();
                                                                }
                                                            }}
                                                            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:border-indigo-500 outline-none"
                                                        />
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRegionalSearch()}
                                                        disabled={loading || !regionSearch.trim()}
                                                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                                                    >
                                                        {isKa ? 'რუკაზე ჩვენება' : 'Analyze & Plot'}
                                                    </button>
                                                </div>

                                                {regionalData && (
                                                    <div className="pt-2 space-y-3 border-t border-slate-200/70">
                                                        <div className="grid grid-cols-3 gap-2">
                                                            <div className="p-2.5 bg-white rounded-xl border border-slate-200">
                                                                <p className="text-[11px] text-slate-500">{isKa ? 'კომპანიები' : 'Companies'}</p>
                                                                <p className="text-base font-bold text-slate-900 tabular-nums">{regionalData.plantations}</p>
                                                            </div>
                                                            <div className="p-2.5 bg-white rounded-xl border border-slate-200">
                                                                <p className="text-[11px] text-slate-500">{isKa ? 'მუშახელი' : 'Workers'}</p>
                                                                <p className="text-base font-bold text-slate-900 tabular-nums">{regionalData.workers.total}</p>
                                                            </div>
                                                            <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-200">
                                                                <p className="text-[11px] text-emerald-700">{isKa ? 'თავისუფალი' : 'Available'}</p>
                                                                <p className="text-base font-bold text-emerald-800 tabular-nums">{regionalData.workers.free}</p>
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={handleExportReport}
                                                            className="w-full py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                                                        >
                                                            <ClipboardDocumentIcon size={14} />
                                                            <span>{isKa ? 'ანგარიშის ექსპორტი (.txt)' : 'Export Report'}</span>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Map Sector Spatial AI Analyzer Card (moved here from Agro Planner) */}
                                            {hasEnterpriseAccess && sectorFeatures.length > 0 && (
                                                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                                            <Layers className="w-4 h-4 text-emerald-600 shrink-0" />
                                                            {isKa ? 'სექტორის სივრცითი AI ანალიზი' : 'Sector Spatial AI Analyzer'}
                                                        </span>
                                                        <span className="text-[11px] text-slate-400 tabular-nums">
                                                            {sectorFeatures.length} {isKa ? 'სექტორი' : 'sectors'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <select
                                                            value={selectedSpatialSectorId}
                                                            onChange={(e) => setSelectedSpatialSectorId(e.target.value)}
                                                            className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:border-emerald-500"
                                                        >
                                                            <option value="ALL">{isKa ? 'ყველა სექტორი' : 'All Sectors'}</option>
                                                            {sectorFeatures.map((sf) => (
                                                                <option key={sf.id} value={sf.id}>
                                                                    {sf.name || sf.id}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <button
                                                            type="button"
                                                            onClick={() => setIsSpatialModalOpen(true)}
                                                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                                                        >
                                                            <SparklesIcon className="w-3.5 h-3.5" />
                                                            <span>{isKa ? 'ანალიზი' : 'Analyze'}</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {loading && (
                                                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-slate-600">
                                                    <ArrowPathIcon className="w-4 h-4 text-indigo-600 animate-spin" />
                                                    <span>{isKa ? 'მიმდინარეობს ბაზრის ანალიზი...' : 'Running market analysis...'}</span>
                                                </div>
                                            )}

                                            {error && (
                                                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
                                                    <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
                                                    <span>{error}</span>
                                                </div>
                                            )}

                                            {analysisResult && !loading && (
                                                <div className="space-y-3 bg-indigo-50/40 p-4 rounded-2xl border border-indigo-200/70">
                                                    <h4 className="text-xs font-bold text-indigo-950">
                                                        {isKa ? 'სტრატეგიული დასკვნა' : 'Strategic Synthesis'}
                                                    </h4>
                                                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                                                        {analysisResult.summary}
                                                    </p>
                                                    {sources.length > 0 && (
                                                        <div className="pt-2 border-t border-indigo-200/60 flex flex-wrap gap-1.5">
                                                            {sources.slice(0, 5).map((src, idx) =>
                                                                src.web?.uri ? (
                                                                    <a
                                                                        key={idx}
                                                                        href={src.web.uri}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="text-[11px] font-medium text-indigo-700 hover:underline bg-white px-2 py-1 rounded-lg border border-indigo-200/70 truncate max-w-[200px]"
                                                                    >
                                                                        {src.web.title || src.web.uri}
                                                                    </a>
                                                                ) : null
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {activeTab === 'agro' && (
                                        <div className="p-5 space-y-5">
                                            {/* 50km Agro Planner Form */}
                                            <form onSubmit={handleAgroAnalyze} noValidate className="space-y-4 border border-slate-200 p-4 rounded-2xl bg-slate-50/70">
                                                <div>
                                                    <div className="flex items-center justify-between gap-2 mb-1.5">
                                                        <label className="text-xs font-bold text-slate-700">
                                                            {isKa ? '1. ნაკვეთის GPS კოორდინატები (50 კმ რადიუსი)' : '1. Parcel GPS (50 km radius)'}
                                                        </label>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <input
                                                            type="text"
                                                            placeholder="Latitude"
                                                            value={latInput}
                                                            onChange={(e) => handleCoordChange('lat', e.target.value)}
                                                            onBlur={(e) => handleCoordBlur('lat', e.target.value)}
                                                            className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs text-center font-mono tabular-nums font-semibold"
                                                        />
                                                        <input
                                                            type="text"
                                                            placeholder="Longitude"
                                                            value={lngInput}
                                                            onChange={(e) => handleCoordChange('lng', e.target.value)}
                                                            onBlur={(e) => handleCoordBlur('lng', e.target.value)}
                                                            className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs text-center font-mono tabular-nums font-semibold"
                                                        />
                                                    </div>
                                                    <div className="flex gap-2 mt-2">
                                                        <button
                                                            type="button"
                                                            onClick={handleFindOnMap}
                                                            className="text-xs px-3 py-2 rounded-xl font-semibold flex-1 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                                                        >
                                                            <SearchIcon className="h-3.5 w-3.5" />
                                                            <span>{isKa ? 'რუკაზე ჩვენება' : 'Find on Map'}</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const next = !isPickingLocation;
                                                                setIsPickingLocation(next);
                                                                if (next && !isDesktop) setViewMode('map');
                                                            }}
                                                            className={`text-xs px-3 py-2 rounded-xl font-semibold flex-1 flex items-center justify-center gap-1.5 cursor-pointer ${
                                                                isPickingLocation
                                                                    ? 'bg-emerald-600 text-white'
                                                                    : 'bg-slate-900 text-white hover:bg-slate-800'
                                                            }`}
                                                        >
                                                            <MapPinIcon className="h-3.5 w-3.5" />
                                                            <span>{isPickingLocation ? (isKa ? 'მონიშნეთ...' : 'Picking...') : (isKa ? 'რუკიდან არჩევა' : 'Pick on Map')}</span>
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="space-y-2.5">
                                                    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={noSoilLabData}
                                                            onChange={(e) => setNoSoilLabData(e.target.checked)}
                                                            className="mt-0.5 w-4 h-4 rounded text-emerald-600 cursor-pointer shrink-0"
                                                        />
                                                        <div className="min-w-0">
                                                            <span className="text-xs font-bold text-emerald-950 block">
                                                                {isKa ? 'არ მაქვს ნიადაგის კვლევა' : 'No soil lab test'}
                                                            </span>
                                                            <span className="text-[11px] text-emerald-800/90 leading-snug block mt-0.5">
                                                                {isKa
                                                                    ? 'AI გამოიყენებს 50 კმ რადიუსის მეურნეობებისა და კლიმატის სტატისტიკას.'
                                                                    : 'AI will use 50 km nearby farms and regional climate statistics.'}
                                                            </span>
                                                        </div>
                                                    </label>

                                                    {!noSoilLabData && (
                                                        <div className="grid grid-cols-4 gap-2">
                                                            {[
                                                                { label: 'pH', val: agroInput.pHLevel, step: '0.1', key: 'pHLevel' },
                                                                { label: 'N', val: agroInput.nitrogenLevel, step: '1', key: 'nitrogenLevel' },
                                                                { label: 'P', val: agroInput.phosphorusLevel, step: '1', key: 'phosphorusLevel' },
                                                                { label: 'K', val: agroInput.potassiumLevel, step: '1', key: 'potassiumLevel' }
                                                            ].map((f) => (
                                                                <div key={f.key}>
                                                                    <label className="text-[11px] font-semibold text-slate-600 block mb-0.5">{f.label}</label>
                                                                    <input
                                                                        type="number"
                                                                        step={f.step}
                                                                        value={Number.isNaN(f.val) ? '' : f.val}
                                                                        onChange={(e) =>
                                                                            setAgroInput({
                                                                                ...agroInput,
                                                                                [f.key]: e.target.value === '' ? NaN : parseFloat(e.target.value)
                                                                            })
                                                                        }
                                                                        className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs text-center font-mono tabular-nums font-semibold"
                                                                    />
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>

                                                <div>
                                                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                                                        {isKa ? 'დამატებითი კითხვა (არასავალდებულო)' : 'Your Question (Optional)'}
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={agroInput.targetCultureQuestion}
                                                        onChange={(e) => setAgroInput({ ...agroInput, targetCultureQuestion: e.target.value })}
                                                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs"
                                                        placeholder={isKa ? 'მაგ: რომელი კულტურაა ყველაზე მომგებიანი?' : 'e.g. Most profitable crop for this land?'}
                                                    />
                                                </div>

                                                {agroError && (
                                                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                                                        <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
                                                        <span>{agroError}</span>
                                                    </div>
                                                )}

                                                <button
                                                    type="submit"
                                                    disabled={isAgroAnalyzing}
                                                    className="w-full min-h-[44px] py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                                                >
                                                    {isAgroAnalyzing ? (
                                                        <ArrowPathIcon className="w-4 h-4 animate-spin" />
                                                    ) : (
                                                        <SparklesIcon className="w-4 h-4" />
                                                    )}
                                                    <span>
                                                        {isAgroAnalyzing
                                                            ? isKa ? 'მიმდინარეობს 50 კმ ანალიზი...' : 'Analyzing 50 km Region...'
                                                            : isKa ? 'ანალიზის გაშვება (1 ტოკენი)' : 'Run Analysis (1 token)'}
                                                    </span>
                                                </button>
                                            </form>

                                            {/* Quick Forum & Agronomist Bar */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setIsForumHelpOpen((prev) => !prev)}
                                                    className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left flex items-center gap-2.5 cursor-pointer"
                                                >
                                                    <MessageSquare className="w-4 h-4 text-sky-600 shrink-0" />
                                                    <span className="text-xs font-semibold text-slate-800 truncate">
                                                        {isKa ? 'ფორუმში კითხვა (ლოკაციით)' : 'Ask Forum (GPS)'}
                                                    </span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setIsBookingModalOpen(true)}
                                                    className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left flex items-center gap-2.5 cursor-pointer"
                                                >
                                                    <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                                                    <span className="text-xs font-semibold text-slate-800 truncate">
                                                        {isKa ? `აგრონომის ჯავშანი (${registeredAgronomistsCount})` : `Book Agronomist (${registeredAgronomistsCount})`}
                                                    </span>
                                                </button>
                                            </div>

                                            {isForumHelpOpen && (
                                                <div className="p-4 rounded-2xl bg-sky-50/60 border border-sky-200 space-y-2.5">
                                                    <textarea
                                                        rows={3}
                                                        value={forumHelpNote}
                                                        onChange={(e) => setForumHelpNote(e.target.value)}
                                                        placeholder={isKa ? 'აღწერეთ თქვენი კითხვა...' : 'Describe your question...'}
                                                        className="w-full p-2.5 bg-white border border-sky-200 rounded-xl text-xs text-slate-800 outline-none resize-none"
                                                    />
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setIsForumHelpOpen(false)}
                                                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                                                        >
                                                            {isKa ? 'გაუქმება' : 'Cancel'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={handlePostToForumWithLocation}
                                                            className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                                        >
                                                            <Send className="w-3.5 h-3.5" />
                                                            <span>{isKa ? 'გამოქვეყნება' : 'Post'}</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {agroInput.aiReport && (
                                                <div className="space-y-3">
                                                    <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-3">
                                                        <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                                            <ChartBarIcon className="h-4 w-4 text-emerald-600" />
                                                            {t('ai.suitability_ranking')}
                                                        </h4>
                                                        <div className="space-y-2">
                                                            {agroInput.aiReport.suitabilityRanking?.map((item: any, i) => {
                                                                const isObject = typeof item === 'object' && item !== null;
                                                                const label = isObject ? (item as SuitabilityItem).crop : String(item);
                                                                const suitability = isObject ? (item as SuitabilityItem).suitability : null;
                                                                const reason = isObject ? (item as SuitabilityItem).reason : null;
                                                                return (
                                                                    <div key={i} className="p-3 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1">
                                                                        <div className="flex justify-between items-center gap-2">
                                                                            <span className="text-xs font-bold text-slate-900">
                                                                                {label}
                                                                                {suitability ? (
                                                                                    <span className="ml-2 text-[11px] font-medium text-emerald-700">
                                                                                        · {suitability}
                                                                                    </span>
                                                                                ) : null}
                                                                            </span>
                                                                            {onSetNutritionPlans && (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleCreatePlanFromAi(label)}
                                                                                    className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                                                                                >
                                                                                    <PlusCircleIcon className="h-3.5 w-3.5" />
                                                                                    {isKa ? 'გეგმა' : 'Plan'}
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                        {reason && <p className="text-xs text-slate-600 leading-relaxed">{reason}</p>}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                    <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200/80 space-y-1.5">
                                                        <h4 className="text-xs font-bold text-emerald-950">{t('ai.strategic_recommendation')}</h4>
                                                        <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                                                            {agroInput.aiReport.agroCultureRecommendation}
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            <ResizableDivider
                                direction="horizontal"
                                currentSize={analystPanelWidth}
                                onResize={setAnalystPanelWidth}
                                minSize={320}
                                maxSize={typeof window !== 'undefined' ? Math.max(window.innerWidth - 300, 700) : 800}
                                storageKey="ai_analyst_panel_width"
                                isKa={isKa}
                                className="hidden lg:flex"
                            />

                            {(isDesktop || viewMode === 'map' || isMapFullScreen) && (
                                <div className="w-full lg:w-auto h-full flex-1 relative overflow-hidden bg-slate-100 min-w-0">
                                    <div className="lg:hidden absolute top-3 left-3 z-[1005]">
                                        <button
                                            type="button"
                                            onClick={handleToggleViewMode}
                                            className="px-3.5 py-2 bg-slate-900/95 hover:bg-black text-white rounded-xl shadow-lg flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                                        >
                                            <ArrowsPointingInIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                                            <span>{isKa ? 'პანელზე დაბრუნება' : 'Back to Panel'}</span>
                                        </button>
                                    </div>
                                    <MapComponent
                                        {...mapProps}
                                        showSearch={true}
                                        externalOrganizations={marketMapOrganizations}
                                        onMapClick={handleMapClick}
                                        onMapContextMenu={(pt, coords) => {
                                            setMapContextMenu({ x: pt.x, y: pt.y, coordinates: coords });
                                        }}
                                    />
                                    {isPickingLocation && activeTab === 'agro' && (
                                        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] bg-slate-900 text-white px-4 py-2 rounded-xl shadow-lg text-xs font-semibold">
                                            {isKa ? 'დააწკაპუნეთ რუკაზე ლოკაციის მოსანიშნად' : 'Click map to select parcel location'}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Right-Click / Touch Long-Press Contextual Map Menu for Agro & Market Maps */}
            <MapContextMenu
                state={mapContextMenu}
                title={
                    activeTab === 'market'
                        ? isKa ? 'ბაზრის ანალიტიკის მენიუ' : 'Market Intelligence Menu'
                        : isKa ? 'აგრო დამგეგმავის მენიუ' : 'Agro Planner Menu'
                }
                items={contextMenuItems}
                onClose={() => setMapContextMenu(null)}
            />

            {/* Shared Agronomist Consultation Modal */}
            <AgronomistBookingModal
                isOpen={isBookingModalOpen}
                onClose={() => setIsBookingModalOpen(false)}
                allUsers={allUsers}
                currentUser={props.currentUser}
                locationGeo={{
                    lat: agroInput.locationGeo.lat,
                    lng: agroInput.locationGeo.lng,
                    label: isKa ? 'Agro-Intelligence ლოკაცია' : 'Agro-Intelligence Pin'
                }}
                initialTopic={
                    agroInput.targetCultureQuestion.trim() ||
                    (agroInput.aiReport?.suitabilityRanking?.[0]?.crop
                        ? isKa
                            ? `კონსულტაცია კულტურაზე: ${agroInput.aiReport.suitabilityRanking[0].crop}`
                            : `Consultation about: ${agroInput.aiReport.suitabilityRanking[0].crop}`
                        : '')
                }
                onBookConsultation={(post) => {
                    if (props.onAddPost) props.onAddPost(post);
                }}
                onNavigateCommunicator={props.onNavigateToCommunicator}
            />

            {/* Sector Spatial AI Analysis Modal */}
            <SpatialAnalysisModal
                isOpen={isSpatialModalOpen}
                onClose={() => setIsSpatialModalOpen(false)}
                activeOrgId={props.activeOrgId || null}
                features={mapProps?.plantationFeatures || []}
                activeSectorId={selectedSpatialSectorId === 'ALL' ? undefined : selectedSpatialSectorId}
                isKa={isKa}
            />
        </div>
    );
};

export default AiAnalystView;
