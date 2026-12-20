
import React, { useState, useRef, useEffect, useCallback } from 'react';
import L from 'leaflet';
import type { 
    AnalysisResult, GroundingSource, SoilData, SoilAnalysisResult, 
    UploadedDocument, PlantDiseaseAnalysis, DashboardWidget, 
    AgroCultureAnalysis, SuitabilityItem, NutritionPlan, User, 
    Organization, PlantationFeature, Crop, InventoryItem,
    StockTransaction, PlanExecution, WorkAssignment, DailyLogEntry, HarvestEvent, Account,
    AnalysisModuleScope, AnalysisTriggerMode, AnalysisIntervalCadence, 
    AiAnomalyAlert, AiAnalysisReport, AiAnalysisScheduleConfig
} from '../types';
import { isValidCoordinate } from '../types';
import MapComponent from './MapComponent';
import { 
    SearchIcon, AlertTriangleIcon, BeakerIcon, ChartBarIcon, 
    ArrowsPointingInIcon, ArrowsPointingOutIcon, ClipboardDocumentIcon, 
    XCircleIcon, SparklesIcon, PlantIcon, ArrowUpTrayIcon, 
    MapPinIcon, PlusCircleIcon, CalendarDaysIcon, ClockIcon, 
    CheckIcon, ArrowPathIcon, BriefcaseIcon, BanknotesIcon, TractorIcon,
    MapIcon
} from './Icons';
import { Stethoscope, MessageSquare, HelpCircle, UserCheck, Compass, Send } from 'lucide-react';
import AiAnalysisSuite from './AiAnalysisSuite';
import AgronomistBookingModal, { isRegisteredAgronomist } from './Agronomy/AgronomistBookingModal';
import type { MapComponentProps } from './MapComponent';
import WidgetActionToolbar from './WidgetActionToolbar';
import { useLanguage } from '../contexts/LanguageContext';
import {
    generateAgroCultureAnalysis,
    evaluateAiAccessGate,
    checkAndDeductAiCredit,
    triggerAiRegistrationPrompt,
    triggerAiVerificationPrompt,
    triggerAiTopUpModal
} from '../services/geminiService';
import { recordLearnedAiKnowledge } from '../services/smartLocalAiEngine';
import { godAIKnowledgeEngine } from '../new_engine/ai/GodAIKnowledgeEngine';
import { 
    detectCrossModuleAnomalies, runMultiModuleAiAnalysis, 
    getSavedAnalysisConfig, saveAnalysisConfig 
} from '../services/crossModuleAnalysisService';
import { toast } from 'sonner';
import ResizableDivider from './common/ResizableDivider';
import { safeStorage } from '../services/storageService';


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
  initialTab?: 'agro' | 'global' | 'market' | 'cross_module' | 'diagnostics';
  onTabChange?: (tab: 'agro' | 'global' | 'market' | 'cross_module' | 'diagnostics') => void;
  inventoryItems?: InventoryItem[];
  stockTransactions?: StockTransaction[];
  nutritionPlans?: NutritionPlan[];
  planExecutions?: PlanExecution[];
  workAssignments?: WorkAssignment[];
  dailyLogs?: DailyLogEntry[];
  harvestEvents?: HarvestEvent[];
  accounts?: Account[];
  activeOrgId?: string | null;
  currentUser?: User | null;
  onAddTask?: (task: any) => void;
  onAddPost?: (post: Partial<import('../types').ForumPost>) => void;
  onNavigateToCommunicator?: () => void;
  onUpdateUser?: (updated: User) => void;
  onOpenRegistration?: () => void;
  onOpenVerification?: () => void;
  onOpenAiTopUp?: (reason?: string) => void;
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


const fileToText = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = error => reject(error);
        reader.readAsDataURL(file);
    });
};

const AiAnalystView: React.FC<AiAnalystViewProps> = (props) => {
    const { t, language } = useLanguage();
    const { 
        onSearch, loading, error, analysisResult, sources = [],
        mapProps, isMapFullScreen, onSetIsMapFullScreen,
        onAddToDashboard, onSetNutritionPlans,
        allUsers = [], organizations = [], crops = [], forwardedPartnerData,
        initialTab, onTabChange
    } = props;

    const [activeTab, setActiveTab] = useState<'agro' | 'global' | 'market' | 'cross_module' | 'diagnostics'>(() => {
        if (props.personalOnly && initialTab && ['cross_module', 'global', 'market'].includes(initialTab)) {
            return 'diagnostics';
        }
        return initialTab || 'agro';
    });

    useEffect(() => {
        if (props.personalOnly && ['cross_module', 'global', 'market'].includes(activeTab)) {
            setActiveTab('diagnostics');
        }
    }, [props.personalOnly, activeTab]);

    useEffect(() => {
        if (initialTab) {
            if (props.personalOnly && ['cross_module', 'global', 'market'].includes(initialTab)) {
                setActiveTab('diagnostics');
            } else {
                setActiveTab(initialTab);
            }
        }
    }, [initialTab, props.personalOnly]);

    const handleTabChange = (tab: 'agro' | 'global' | 'market' | 'cross_module' | 'diagnostics') => {
        setActiveTab(tab);
        if (onTabChange) onTabChange(tab);
    };

    // Operational Cross-Module State
    const [crossConfig, setCrossConfig] = useState<AiAnalysisScheduleConfig>(getSavedAnalysisConfig());
    const [crossSelectedModules, setCrossSelectedModules] = useState<AnalysisModuleScope[]>(['stock', 'agronomy', 'tasks', 'harvest', 'accounting']);
    const [crossCadence, setCrossCadence] = useState<AnalysisIntervalCadence>('weekly');
    const [crossStartDate, setCrossStartDate] = useState('2026-05-14');
    const [crossEndDate, setCrossEndDate] = useState('2026-07-10');
    const [crossTarget, setCrossTarget] = useState('');
    const [crossReport, setCrossReport] = useState<AiAnalysisReport | null>(null);
    const [isCrossAnalyzing, setIsCrossAnalyzing] = useState(false);

    const isKa = language === 'ka';

    // Map vs Panel View State for Tablet & Mobile (and desktop)
    const [viewMode, setViewMode] = useState<'panel' | 'map'>('panel');
    const [isDesktop, setIsDesktop] = useState<boolean>(() => typeof window !== 'undefined' && window.innerWidth >= 1024);

    useEffect(() => {
        const handleResize = () => {
            setIsDesktop(window.innerWidth >= 1024);
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const handleToggleViewMode = () => {
        const next = viewMode === 'map' ? 'panel' : 'map';
        setViewMode(next);
        if (onSetIsMapFullScreen) {
            onSetIsMapFullScreen(next === 'map');
        }
    };

    const handleExecuteCrossAnalysis = async (mode: AnalysisTriggerMode) => {
        setIsCrossAnalyzing(true);
        try {
            const report = await runMultiModuleAiAnalysis({
                triggerMode: mode,
                cadence: crossCadence,
                selectedModules: crossSelectedModules,
                dateRange: mode === 'interval' ? { startDate: crossStartDate, endDate: crossEndDate } : undefined,
                targetFilter: mode === 'on_demand' ? crossTarget : undefined,
                inventoryItems: props.inventoryItems || [],
                stockTransactions: props.stockTransactions || [],
                nutritionPlans: props.nutritionPlans || [],
                planExecutions: props.planExecutions || [],
                workAssignments: props.workAssignments || [],
                dailyLogs: props.dailyLogs || [],
                harvests: props.harvestEvents || [],
                accounts: props.accounts || [],
                language: isKa ? 'ka' : 'en'
            });
            setCrossReport(report);
            toast.success(isKa ? 'ოპერაციული AI ანალიზი დასრულდა' : 'Cross-Module AI Audit Complete');
        } catch (e) {
            toast.error(isKa ? 'ანალიზის შესრულება ვერ მოხერხდა' : 'Failed to execute cross-module analysis');
        } finally {
            setIsCrossAnalyzing(false);
        }
    };


    const [searchQuery, setSearchQuery] = useState('');
    const [regionSearch, setRegionSearch] = useState('');

    // Resizable Edge Handle state
    const [analystPanelWidth, setAnalystPanelWidth] = useState<number>(() => {
        const saved = safeStorage.getItem('ai_analyst_panel_width');
        const parsed = saved ? parseInt(saved, 10) : 480;
        return Number.isFinite(parsed) && parsed >= 280 ? parsed : 480;
    });
    const [regionalData, setRegionalData] = useState<{
        plantations: number;
        crops: { name: string, area: number }[];
        workers: { total: number, free: number };
        companies: Organization[];
    } | null>(null);

    useEffect(() => {
        if (forwardedPartnerData) {
            const targetTab = forwardedPartnerData.type === 'market' ? 'market' : 'global';
            handleTabChange(targetTab);
            if (forwardedPartnerData.type === 'market') {
                setSearchQuery("Provide comprehensive market intelligence and trade analytics for local and export corridors.");
            } else {
                setSearchQuery(`Analyze strategic partnership viability with ${forwardedPartnerData.name || 'identified entity'} in ${forwardedPartnerData.region || 'the target region'}. Crops: ${forwardedPartnerData.crops?.join(', ') || 'N/A'}.`);
            }
        }
    }, [forwardedPartnerData]);

    const handleRegionalSearch = () => {
        const query = regionSearch.toLowerCase();
        const regionOrgs = organizations.filter(o => o.region?.toLowerCase().includes(query) || o.name.toLowerCase().includes(query));
        const orgIds = regionOrgs.map(o => o.id);
        const regionCrops = crops.filter(c => orgIds.includes(c.organizationId));
        
        const cropSummary = regionCrops.reduce((acc, c) => {
            const existing = acc.find(a => a.name === c.name);
            if (existing) {
                existing.area += (c as any).plannedArea || 10;
            } else {
                acc.push({ name: c.name, area: (c as any).plannedArea || 10 });
            }
            return acc;
        }, [] as { name: string, area: number }[]);

        const regionWorkers = allUsers.filter(u => u.roles?.includes('worker') && (u.region?.toLowerCase().includes(query) || u.name.toLowerCase().includes(query)));

        setRegionalData({
            plantations: regionOrgs.length,
            crops: cropSummary,
            workers: {
                total: regionWorkers.length,
                free: regionWorkers.filter(w => (w as any).status === 'active' || (w as any).status === 'verified').length
            },
            companies: regionOrgs
        });

        // Combined analysis: Internal registry + Global AI
        onSearch(`Agricultural Market Analysis for ${regionSearch}:
        - Our registry shows ${regionOrgs.length} local companies and ${regionWorkers.length} available workers. 
        - Provide a cross-border price analysis and global trend report for this region. 
        - Synchronize with internal crops: ${cropSummary.map(c => c.name).join(', ')}.`);
    };

    const handleExportReport = () => {
        if (!regionalData) return;
        const report = [
            `Regional Intelligence Report: ${regionSearch}`,
            `Generated: ${new Date().toLocaleString()}`,
            '',
            `Plantations Registered: ${regionalData.plantations}`,
            `Global Workers Detected: ${regionalData.workers.total} (${regionalData.workers.free} Free)`,
            '',
            'Crop Distribution:',
            ...regionalData.crops.map(c => `- ${c.name}: ${c.area} ha`),
            '',
            'Registered Companies:',
            ...regionalData.companies.map(o => `- ${o.name} (${o.region})`)
        ].join('\n');

        const blob = new Blob([report], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Market_Report_${regionSearch.replace(/\s+/g, '_')}.txt`;
        link.click();
    };
    
    // Agro-Intelligence State
    const [agroInput, setAgroInput] = useState<AgroCultureAnalysis>(() => {
        const initLat = Array.isArray(props.mapProps?.center) && Number.isFinite(Number(props.mapProps.center[0]))
            ? Number(props.mapProps.center[0])
            : 41.9023;
        const initLng = Array.isArray(props.mapProps?.center) && Number.isFinite(Number(props.mapProps.center[1]))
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
    const [latInput, setLatInput] = useState(Number.isFinite(agroInput.locationGeo.lat) ? agroInput.locationGeo.lat.toFixed(4) : '');
    const [lngInput, setLngInput] = useState(Number.isFinite(agroInput.locationGeo.lng) ? agroInput.locationGeo.lng.toFixed(4) : '');
    const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
    const [isForumHelpOpen, setIsForumHelpOpen] = useState(false);
    const [forumHelpNote, setForumHelpNote] = useState('');

    const registeredAgronomistsCount = React.useMemo(
        () => (allUsers || []).filter((u) => isRegisteredAgronomist(u)).length,
        [allUsers]
    );

    const nearby50KmSummary = React.useMemo(() => {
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
        
        onSetNutritionPlans(prev => [...prev, newPlan]);
        toast.success(isKa ? `კვების გეგმა შეიქმნა კულტურისთვის: ${crop}` : `Created nutrition plan for ${crop}! You can find it in the Nutrition section.`);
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


    const fileInputRef = useRef<HTMLInputElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);

    const handleMapClick = (latlng: L.LatLng) => {
        if (isPickingLocation) {
            setAgroInput(prev => ({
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
            setAgroInput(prev => ({
                ...prev,
                locationGeo: {
                    ...prev.locationGeo,
                    [field]: numValue
                }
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
            setAgroInput(prev => ({ ...prev, locationGeo: { lat, lng } }));
            props.mapProps.onSetMapCenter([lat, lng]);
            toast.success(isKa ? 'რუკა გადაადგილდა მითითებულ კოორდინატებზე' : 'Map centered on coordinates');
        } else {
            toast.error(isKa ? 'არასწორი GPS კოორდინატები.' : 'Invalid coordinates entered.');
        }
    };

    const aiAccessGate = evaluateAiAccessGate(props.currentUser, 1);

    const handleAgroAnalyze = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        setAgroError(null);

        // Enforce 3-tier AI access gate: Guest -> Register | Unverified (>1) -> Verify & Role | Verified (0 left) -> GEL Top-Up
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
        if (!deduction.allowed) {
            return;
        }

        setIsAgroAnalyzing(true);
        const effectiveQuestion = agroInput.targetCultureQuestion.trim() || (
            isKa
                ? 'რომელი კულტურებია ყველაზე მომგებიანი და შესაფერისი ამ მიწისთვის 50 კმ რადიუსის სტატისტიკის მიხედვით (მოყვანა, მოვლა, გაყიდვა)?'
                : 'Which crops are most suitable and profitable for this parcel based on 50 km radius statistics (cultivation, care, sales)?'
        );

        const payload = {
            ...agroInput,
            locationGeo: effectiveGeo,
            searchRadiusKm: 50,
            noSoilLabData,
            pHLevel: noSoilLabData ? 0 : (Number.isFinite(agroInput.pHLevel) ? agroInput.pHLevel : 0),
            nitrogenLevel: noSoilLabData ? 0 : (Number.isFinite(agroInput.nitrogenLevel) ? agroInput.nitrogenLevel : 0),
            phosphorusLevel: noSoilLabData ? 0 : (Number.isFinite(agroInput.phosphorusLevel) ? agroInput.phosphorusLevel : 0),
            potassiumLevel: noSoilLabData ? 0 : (Number.isFinite(agroInput.potassiumLevel) ? agroInput.potassiumLevel : 0),
            targetCultureQuestion: effectiveQuestion,
            nearbyRegistrySummary: nearby50KmSummary.summaryLines
        };

        try {
            const report = await generateAgroCultureAnalysis(payload, nearby50KmSummary.cropNames, language);
            setAgroInput(prev => ({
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
                summary: `Agro-Culture Analysis: Top suitable crop "${topCrop}" (${noSoilLabData ? 'No Soil Lab / 50km Regional' : `pH ${payload.pHLevel}`})`,
                metrics: { pH: payload.pHLevel, nearbyCultures: nearby50KmSummary.cropNames.length, radiusKm: 50 },
                recommendation: String(recSummary).slice(0, 240),
                orgId: props.activeOrgId || undefined
            });
            toast.success(isKa ? 'აგრო-კულტურული AI ანალიზი დასრულდა' : 'Agro-Culture AI Analysis Complete');
        } catch (err: any) {
            console.error('[Agro-Intelligence] Analysis failed:', err);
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
            ? (isKa ? 'ნიადაგის ლაბორატორიული კვლევა არ მაქვს' : 'No soil lab test yet')
            : `pH: ${Number.isFinite(agroInput.pHLevel) ? agroInput.pHLevel : 0}, N: ${Number.isFinite(agroInput.nitrogenLevel) ? agroInput.nitrogenLevel : 0}, P: ${Number.isFinite(agroInput.phosphorusLevel) ? agroInput.phosphorusLevel : 0}, K: ${Number.isFinite(agroInput.potassiumLevel) ? agroInput.potassiumLevel : 0}`;
        const aiTop = agroInput.aiReport?.suitabilityRanking?.slice(0, 3).map((s: any) => s?.crop || s).join(', ');
        const bodyNote =
            forumHelpNote.trim() ||
            agroInput.targetCultureQuestion.trim() ||
            (isKa
                ? 'გამარჯობა, გთხოვთ გამოცდილება გამიზიაროთ — რომელი კულტურის გაშენებაა ყველაზე ეფექტური ამ ლოკაციაზე?'
                : 'Hi community, looking for advice on the best crop and care practices for this land location.');

        props.onAddPost({
            title: isKa
                ? `აგრო-დახმარება ლოკაციით (${lat.toFixed(4)}, ${lng.toFixed(4)})`
                : `Agro Advice Needed (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
            content: `${bodyNote}\n\n📍 GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}\n🧪 ${soilText}${aiTop ? `\n✨ AI Top Matches: ${aiTop}` : ''}\n#agronomy #help #location`,
            hubType: 'global',
            channelId: 'general',
            locationGeo: { lat, lng, label: isKa ? 'მონიშნული ნაკვეთი' : 'Pinned Land Parcel' },
            extractedTopics: ['agronomy', 'help', 'location']
        });

        setIsForumHelpOpen(false);
        setForumHelpNote('');
        toast.success(
            isKa
                ? 'კითხვა ლოკაციის მიბმით გამოქვეყნდა კომუნიკატორის ფორუმში!'
                : 'Question with GPS location posted to Communicator Forum!'
        );
        if (props.onNavigateToCommunicator) {
            props.onNavigateToCommunicator();
        }
    };

    const handleSearchSubmit = (e: React.FormEvent) => { e.preventDefault(); if (searchQuery.trim()) onSearch(searchQuery); };
    
    const TabButton = ({ id, label, icon }: { id: typeof activeTab, label: string, icon: React.ReactNode }) => (
        <button
            onClick={() => handleTabChange(id)}
            className={`flex-1 flex items-center justify-center gap-2 p-3 text-sm font-semibold transition-colors border-b-2 ${activeTab === id ? 'border-green-600 text-green-700' : 'border-transparent text-gray-500 hover:bg-gray-100'}`}
        >
            {icon}
            <span className="hidden sm:inline">{label}</span>
        </button>
    );

    return (
        <div className="flex flex-col h-full relative">
            {/* Switcher Button: 100% Map vs 100% Panel (Mobile & Tablet only) */}
            <div className="lg:hidden absolute top-2.5 right-2.5 z-[1005] flex items-center gap-1.5">
                <button 
                    type="button"
                    onClick={handleToggleViewMode}
                    className="px-3.5 py-2 bg-slate-900/95 hover:bg-black text-white rounded-2xl shadow-xl flex items-center gap-2 border border-slate-700/80 backdrop-blur-md active:scale-95 transition-all text-xs font-black uppercase tracking-wider cursor-pointer"
                    title={viewMode === 'map' ? (isKa ? "პანელზე დაბრუნება" : "Back to Panel") : (isKa ? "მხოლოდ რუკის ჩვენება" : "Switch to Map View")}
                >
                    {viewMode === 'map' ? (
                        <>
                            <SparklesIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>{isKa ? 'პანელი' : 'Only Panel'}</span>
                        </>
                    ) : (
                        <>
                            <MapIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>{isKa ? 'მხოლოდ რუკა' : 'Only Map'}</span>
                        </>
                    )}
                </button>
            </div>

            <div className="bg-white border-b flex-shrink-0">
                <div className="flex items-center">
                    <TabButton id="agro" label={t('ai.agro_intel')} icon={<BeakerIcon className="h-5 w-5" />} />
                    <TabButton id="diagnostics" label={isKa ? 'დიაგნოსტიკა & კლინიკა' : 'Diagnostics & Clinical Tools'} icon={<Stethoscope className="h-5 w-5 text-emerald-600" />} />
                    {!props.personalOnly && (
                        <>
                            <TabButton id="cross_module" label={isKa ? 'ოპერაციული ანალიზი & განრიგი' : 'Operational Anomaly & Schedule'} icon={<ClockIcon className="h-5 w-5 text-emerald-600" />} />
                            <TabButton id="global" label={t('ai.global_intel')} icon={<SparklesIcon className="h-5 w-5" />} />
                            <TabButton id="market" label={t('ai.market_analysis')} icon={<ChartBarIcon className="h-5 w-5" />} />
                        </>
                    )}

                    {/* Tablet/Mobile Map / Panel Switcher Button - Hidden on PC */}
                    <button 
                        type="button"
                        onClick={handleToggleViewMode}
                        className="flex lg:hidden items-center gap-1.5 px-3 py-1.5 my-1.5 mr-2 rounded-xl text-[10px] font-black uppercase tracking-wider bg-slate-900 hover:bg-black text-white border border-slate-700 active:scale-95 transition-all shrink-0 cursor-pointer self-center"
                        title={viewMode === 'map' ? (isKa ? "პანელზე დაბრუნება" : "Back to Panel") : (isKa ? "მხოლოდ რუკის ჩვენება" : "Switch to Map View")}
                    >
                        {viewMode === 'map' ? (
                            <>
                                <SparklesIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span>{isKa ? 'პანელი' : 'Only Panel'}</span>
                            </>
                        ) : (
                            <>
                                <MapIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span>{isKa ? 'მხოლოდ რუკა' : 'Only Map'}</span>
                            </>
                        )}
                    </button>
                </div>
            </div>

            {activeTab === 'diagnostics' ? (
                <div className="flex-1 overflow-hidden h-full flex flex-col bg-slate-50">
                    <AiAnalysisSuite
                        mode="full"
                        activeOrgId={props.personalOnly ? '' : (props.activeOrgId || '')}
                        currentUser={props.currentUser}
                        sectorOptions={props.personalOnly ? [] : (Array.from(new Set((props.mapProps?.plantationFeatures || []).map((f: any) => f?.name).filter(Boolean))) as string[])}
                        onAddTask={props.personalOnly ? undefined : props.onAddTask}
                        onAddNutritionPlan={
                            props.personalOnly
                                ? undefined
                                : props.onUpsertNutritionPlan
                                    ? props.onUpsertNutritionPlan
                                    : props.onSetNutritionPlans
                                        ? (p) => props.onSetNutritionPlans!(prev => {
                                            const list = prev || [];
                                            const idx = list.findIndex(item => item.id === p.id);
                                            return idx >= 0 ? list.map(item => item.id === p.id ? p : item) : [p, ...list];
                                        })
                                        : undefined
                        }
                    />
                </div>
            ) : (
            <div className="flex-1 overflow-hidden flex flex-col lg:flex-row h-full w-full bg-gray-100 relative">
                {/* Control Panel - side-by-side on PC, full toggle on mobile/tablet */}
                {(isDesktop || !(viewMode === 'map' || isMapFullScreen)) && (
                    <div 
                        className={`h-full overflow-y-auto bg-white flex flex-col flex-shrink-0 ${isDesktop ? 'border-r border-slate-200 shadow-xs' : 'w-full flex-1'}`}
                        style={{ width: isDesktop ? `${analystPanelWidth}px` : undefined }}
                    >
                    
                    {activeTab === 'cross_module' && (
                        <div className="p-6 space-y-6 animate-fade-in">
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight">
                                        {isKa ? 'ოპერაციული AI აუდიტი & განრიგი' : 'Operational AI Audit & Scheduler'}
                                    </h2>
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200">
                                        Auto-Sync
                                    </span>
                                </div>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-4">
                                    {isKa ? 'მარაგების ავტო-ჩამოწერა, აგრონომია, სამუშაოები & ინტერვალები' : 'Continuous Anomaly Engine & Multi-Module Intervals'}
                                </p>

                                {/* Module Selector Box */}
                                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 mb-4">
                                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-700">
                                        {isKa ? '1. ანალიზის მოდულები (Multi-Module Scope):' : '1. Select Target Modules:'}
                                    </p>
                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                        {[
                                            { id: 'stock', label: isKa ? '📦 საწყობი & ავტო-ჩამოწერა' : '📦 Stock & Deductions' },
                                            { id: 'agronomy', label: isKa ? '🧪 აგრონომიული კვება' : '🧪 Agronomy Nutrition' },
                                            { id: 'tasks', label: isKa ? '🛠️ სამუშაოები & შრომა' : '🛠️ Tasks & Labor Skew' },
                                            { id: 'harvest', label: isKa ? '⚖️ ამწონი & საცივრე' : '⚖️ Weight & Cold Chain' },
                                            { id: 'accounting', label: isKa ? '💰 ფინანსები & OPEX' : '💰 Finance & OPEX' },
                                            { id: 'machinery', label: isKa ? '🚜 ტექნიკა & ფლოტი' : '🚜 Machinery & Fuel' }
                                        ].map(m => (
                                            <label key={m.id} className="flex items-center gap-2 p-2 bg-white rounded-xl border border-slate-200 cursor-pointer text-[11px] font-bold text-slate-800">
                                                <input 
                                                    type="checkbox"
                                                    checked={crossSelectedModules.includes(m.id as AnalysisModuleScope)}
                                                    onChange={() => {
                                                        const id = m.id as AnalysisModuleScope;
                                                        setCrossSelectedModules(prev => prev.includes(id) ? (prev.length > 1 ? prev.filter(x => x !== id) : prev) : [...prev, id]);
                                                    }}
                                                    className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500"
                                                />
                                                <span className="truncate">{m.label}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>

                                {/* Cadence & Precision Date Range Box */}
                                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 mb-4">
                                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-700">
                                        {isKa ? '2. პერიოდულობა / დროის ინტერვალი:' : '2. Cadence & Custom Date Range:'}
                                    </p>
                                    <div className="grid grid-cols-3 gap-2">
                                        {['weekly', 'monthly', 'annual'].map(c => (
                                            <button
                                                key={c}
                                                onClick={() => setCrossCadence(c as AnalysisIntervalCadence)}
                                                className={`py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                                                    crossCadence === c ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                                }`}
                                            >
                                                {c}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 pt-1">
                                        <div>
                                            <span className="text-[9px] font-bold text-slate-400 block mb-1">
                                                {isKa ? 'საწყისი (Start):' : 'Start Date:'}
                                            </span>
                                            <input 
                                                type="date"
                                                value={crossStartDate}
                                                onChange={e => setCrossStartDate(e.target.value)}
                                                className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs font-bold text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <span className="text-[9px] font-bold text-slate-400 block mb-1">
                                                {isKa ? 'საბოლოო (End):' : 'End Date:'}
                                            </span>
                                            <input 
                                                type="date"
                                                value={crossEndDate}
                                                onChange={e => setCrossEndDate(e.target.value)}
                                                className="w-full bg-white border border-slate-200 rounded-xl p-2 text-xs font-bold text-slate-800"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Target Search & Trigger */}
                                <div className="space-y-3">
                                    <input 
                                        type="text"
                                        placeholder={isKa ? "საძიებო ობიექტი (მაგ. Nails, მონოკალიუმი, ჭრა)..." : "Specific target item (e.g. Nails, MKP)..."}
                                        value={crossTarget}
                                        onChange={e => setCrossTarget(e.target.value)}
                                        className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white outline-none"
                                    />
                                    
                                    <div className="flex gap-2">
                                        <button
                                            onClick={() => handleExecuteCrossAnalysis('scheduled')}
                                            disabled={isCrossAnalyzing}
                                            className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                                        >
                                            {isCrossAnalyzing ? <ArrowPathIcon className="w-4 h-4 animate-spin" /> : <ClockIcon className="w-4 h-4" />}
                                            <span>{isKa ? 'პერიოდული აუდიტი' : 'Run Scheduled'}</span>
                                        </button>
                                        <button
                                            onClick={() => handleExecuteCrossAnalysis('interval')}
                                            disabled={isCrossAnalyzing}
                                            className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                                        >
                                            {isCrossAnalyzing ? <ArrowPathIcon className="w-4 h-4 animate-spin" /> : <CalendarDaysIcon className="w-4 h-4" />}
                                            <span>{isKa ? 'ინტერვალის ანალიზი' : 'Analyze Range'}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Report Output Display */}
                                {crossReport && (
                                    <div className="mt-6 space-y-4 animate-slide-up">
                                        <div className="p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-black text-emerald-400 uppercase tracking-widest">
                                                    Executive AI Summary
                                                </span>
                                                <span className="text-[10px] text-slate-400">
                                                    {new Date(crossReport.createdAt).toLocaleTimeString()}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-200 leading-relaxed">
                                                {crossReport.executiveSummary}
                                            </p>
                                        </div>

                                        <div className="space-y-2">
                                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                                {isKa ? 'გამოვლენილი ანომალიები:' : 'Detected Anomalies:'}
                                            </p>
                                            {crossReport.anomalies.map(anom => (
                                                <div key={anom.id} className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5">
                                                    <div className="flex justify-between items-center">
                                                        <span className="text-xs font-bold text-slate-900">{anom.title}</span>
                                                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-red-100 text-red-700">
                                                            +{anom.variancePercentage}%
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-slate-600">{anom.description}</p>
                                                    <p className="text-[10px] font-bold text-emerald-700 bg-emerald-50 p-2 rounded-lg">
                                                        💡 {anom.actionRecommendation}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    
                    {activeTab === 'global' && (
                        <div className="p-6 space-y-6 animate-fade-in">
                            <div>
                                <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight mb-1">{t('ai.global_intel')}</h2>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-6">{t('ai.regional_distribution')}</p>
                                
                                <div className="space-y-4">
                                    <form onSubmit={(e) => { e.preventDefault(); onSearch(searchQuery); }} className="relative">
                                        <input
                                            type="text"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder="Ask global AI about trends, prices..."
                                            className="w-full p-4 pr-12 bg-slate-50 border border-slate-100 rounded-2xl text-xs font-bold focus:ring-2 focus:ring-indigo-100 outline-none transition-all shadow-sm"
                                        />
                                        <button type="submit" className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600">
                                            <SearchIcon size={20} />
                                        </button>
                                    </form>
                                    
                                    <p className="text-[9px] text-slate-400 italic">This analysis uses global data sources independently of internal registries.</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'market' && (
                        <div className="p-6 space-y-6 animate-fade-in">
                            <div>
                                <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight mb-1">{t('ai.market_analysis')}</h2>
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-6">Internal Registry + Global AI Synthesis</p>
                                
                                <div className="relative mb-6">
                                    <input 
                                        type="text"
                                        placeholder="Search Region for Combined Analysis..."
                                        value={regionSearch}
                                        onChange={e => setRegionSearch(e.target.value)}
                                        className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-100 rounded-[1.5rem] text-xs font-black text-slate-800 focus:bg-white focus:ring-2 focus:ring-indigo-100 outline-none transition-all"
                                    />
                                    <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" size={20} />
                                    <button 
                                        onClick={handleRegionalSearch}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 bg-indigo-600 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                                    >
                                        Analyze Hybrid
                                    </button>
                                </div>
                            </div>

                            {regionalData && (
                                <div className="space-y-6 animate-slide-up">
                                    {/* Hybrid Intelligence UI elements */}
                                    <div className="p-4 bg-indigo-900 text-white rounded-[2rem] border border-indigo-100 shadow-xl relative overflow-hidden">
                                        <div className="absolute -right-4 -top-4 opacity-10">
                                            <SparklesIcon size={80} />
                                        </div>
                                        <div className="flex justify-between items-end relative z-10">
                                            <div>
                                                <p className="text-[8px] font-black text-indigo-300 uppercase tracking-widest mb-1">Internal Pulse</p>
                                                <div className="flex gap-4">
                                                    <div>
                                                        <p className="text-xl font-black">{regionalData.plantations}</p>
                                                        <p className="text-[8px] uppercase tracking-tighter opacity-70">Companies</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-xl font-black">{regionalData.workers.total}</p>
                                                        <p className="text-[8px] uppercase tracking-tighter opacity-70">Workers</p>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-[8px] font-black text-indigo-300 uppercase tracking-widest mb-1">AI Match</p>
                                                <p className="text-sm font-black text-emerald-400">HIGH DEMAND</p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Crop Distribution */}
                                    <div className="bg-slate-50 p-4 rounded-[2rem] border border-slate-100">
                                        <h4 className="text-[10px] font-black text-slate-800 uppercase tracking-widest mb-3 flex items-center gap-2">
                                            <PlantIcon size={12} /> Registry Context
                                        </h4>
                                        <div className="flex flex-wrap gap-2">
                                            {regionalData.crops.slice(0, 5).map((c, i) => (
                                                <span key={i} className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[9px] font-bold text-slate-600">
                                                    {c.name}: {c.area}ha
                                                </span>
                                            ))}
                                        </div>
                                    </div>

                                    {/* AI Chat-like Assistant Trigger */}
                                    <div className="border-t pt-6">
                                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-4">Deep Intelligence Query</p>
                                        <form onSubmit={(e) => {
                                            e.preventDefault();
                                            if (searchQuery.trim()) {
                                                let contextQuery = `[HYBRID ANALYSIS REQUEST]\nRegion: ${regionSearch}\nInternal Data: ${regionalData.plantations} companies, ${regionalData.workers.total} workers.\nLocal Crops: ${regionalData.crops.map(c => c.name).join(', ')}\n\nUser Question: ${searchQuery}`;
                                                onSearch(contextQuery);
                                            }
                                        }} className="relative">
                                            <input
                                                type="text"
                                                value={searchQuery}
                                                onChange={(e) => setSearchQuery(e.target.value)}
                                                placeholder="Ask specifically about this hybrid context..."
                                                className="w-full p-4 pr-12 bg-indigo-50/50 border border-indigo-100 rounded-2xl text-[10px] font-bold focus:ring-2 focus:ring-indigo-200 outline-none transition-all shadow-inner"
                                            />
                                            <button type="submit" className="absolute right-4 top-1/2 -translate-y-1/2 text-indigo-600 hover:text-indigo-800">
                                                <SearchIcon size={18} />
                                            </button>
                                        </form>
                                    </div>

                                    <button 
                                        onClick={handleExportReport}
                                        className="w-full py-4 bg-white border border-slate-200 text-slate-800 rounded-[2rem] font-black text-[10px] uppercase tracking-widest hover:bg-slate-50 transition-all flex items-center justify-center gap-2"
                                    >
                                        <ClipboardDocumentIcon size={14} /> Full Intel Export
                                    </button>
                                </div>
                            )}

                            {analysisResult && (
                                <div className="space-y-4 animate-slide-up bg-indigo-50/20 p-6 rounded-[2.5rem] border border-indigo-100/50">
                                    <div className="flex items-center gap-2 mb-2">
                                        <div className="p-1.5 bg-indigo-600 rounded-lg text-white">
                                            <SparklesIcon size={14} />
                                        </div>
                                        <span className="text-[10px] font-black text-indigo-900 uppercase tracking-widest">{t('ai.strategic_synthesis')}</span>
                                    </div>
                                    <p className="text-xs font-semibold text-slate-700 leading-relaxed whitespace-pre-wrap">{analysisResult.summary}</p>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'agro' && (
                        <div className="p-5 sm:p-6 space-y-5">
                            <div className="space-y-2.5">
                                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                                    <SparklesIcon className="h-5 w-5 text-purple-600 shrink-0"/>
                                    <span>{t('ai.agro_planner')}</span>
                                </h2>

                                {/* Clear "How it works" concise guide right under the title */}
                                <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 space-y-1.5">
                                    <p className="text-[11px] font-black uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                                        <HelpCircle className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                        <span>{isKa ? 'როგორ მუშაობს Agro-Intelligence Planner?' : 'How Agro-Intelligence Planner Works'}</span>
                                    </p>
                                    <p className="text-xs text-slate-700 leading-relaxed">
                                        {isKa
                                            ? '1) მონიშნეთ ან მოძებნეთ ნაკვეთი რუკაზე. 2) ჩაწერეთ ნიადაგის კვლევის შედეგები ან მონიშნეთ „არ მაქვს ნიადაგის კვლევა“ (0-ების შეყვანა საჭირო აღარ არის). 3) AI გააანალიზებს 50 კმ რადიუსში არსებულ პლანტაციებს, მოყვანის, მოვლისა და გაყიდვის სტატისტიკას და შემოგთავაზებთ საუკეთესო კულტურებს.'
                                            : '1) Pin or search your land parcel on the map. 2) Enter soil lab results OR check "No soil lab test" (no need to type zeros). 3) AI analyzes plantations within a 50 km radius—covering cultivation, care, yield, and market sales statistics—to recommend the best crops.'}
                                    </p>
                                </div>
                            </div>
                            
                            <form onSubmit={handleAgroAnalyze} noValidate className="space-y-4 border border-slate-200 p-4 rounded-2xl bg-slate-50/80">
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-1.5">
                                        <label className="text-xs font-bold text-slate-700">
                                            {isKa ? '1. ნაკვეთის GPS კოორდინატები' : '1. Parcel GPS Coordinates'}
                                        </label>
                                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md flex items-center gap-1">
                                            <Compass className="w-3 h-3" />
                                            {isKa ? '50 კმ რადიუსი' : '50 km radius'}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <input
                                                type="text"
                                                placeholder="Latitude"
                                                value={latInput}
                                                onChange={e => handleCoordChange('lat', e.target.value)}
                                                onBlur={e => handleCoordBlur('lat', e.target.value)}
                                                className="w-full p-2 bg-white border border-slate-200 rounded-xl text-sm text-center font-semibold"
                                            />
                                        </div>
                                        <div>
                                            <input
                                                type="text"
                                                placeholder="Longitude"
                                                value={lngInput}
                                                onChange={e => handleCoordChange('lng', e.target.value)}
                                                onBlur={e => handleCoordBlur('lng', e.target.value)}
                                                className="w-full p-2 bg-white border border-slate-200 rounded-xl text-sm text-center font-semibold"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex gap-2 mt-2">
                                        <button
                                            type="button"
                                            onClick={handleFindOnMap}
                                            className="text-xs px-3 py-2 rounded-xl font-bold flex-grow bg-slate-200 text-slate-700 hover:bg-slate-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                        >
                                            <SearchIcon className="h-4 w-4" /> {isKa ? 'რუკაზე ჩვენება' : 'Find on Map'}
                                        </button>
                                        <button 
                                            type="button" 
                                            onClick={() => {
                                                const nextPicking = !isPickingLocation;
                                                setIsPickingLocation(nextPicking);
                                                if (nextPicking && !isDesktop) {
                                                    setViewMode('map');
                                                }
                                            }} 
                                            className={`text-xs px-3 py-2 rounded-xl font-bold flex-grow flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${isPickingLocation ? 'bg-blue-600 text-white animate-pulse' : 'bg-blue-100 text-blue-700 hover:bg-blue-200'}`}
                                        >
                                            <MapPinIcon className="h-4 w-4"/> {isPickingLocation ? (isKa ? 'მონიშნეთ რუკაზე...' : 'Picking...') : (isKa ? 'რუკიდან არჩევა' : 'Pick from Map')}
                                        </button>
                                    </div>
                                    {nearby50KmSummary.orgCount > 0 && (
                                        <p className="text-[11px] text-emerald-700 font-semibold mt-2">
                                            {isKa
                                                ? `✓ 50 კმ რადიუსში ნაპოვნია ${nearby50KmSummary.orgCount} რეგისტრირებული მეურნეობა`
                                                : `✓ Found ${nearby50KmSummary.orgCount} registered farms within 50 km`}
                                            {nearby50KmSummary.cropNames.length > 0 ? ` (${nearby50KmSummary.cropNames.slice(0, 4).join(', ')})` : ''}
                                        </p>
                                    )}
                                </div>

                                {isPickingLocation && (
                                    <p className="text-xs text-blue-600 font-semibold text-center bg-blue-50 border border-blue-200 rounded-xl py-1.5 px-2">
                                        {isKa ? 'დააწკაპუნეთ რუკაზე სასურველი წერტილის მოსანიშნად.' : 'Click on the map to set location.'}
                                    </p>
                                )}

                                {/* No Soil Lab Test Checkbox */}
                                <div className="space-y-2.5">
                                    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 cursor-pointer hover:bg-emerald-50 transition-colors">
                                        <input
                                            type="checkbox"
                                            checked={noSoilLabData}
                                            onChange={(e) => setNoSoilLabData(e.target.checked)}
                                            className="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                                        />
                                        <div className="min-w-0">
                                            <span className="text-xs font-black text-emerald-950 block">
                                                {isKa ? 'არ მაქვს ნიადაგის კვლევა / პასუხები არ ვიცი' : 'No soil lab test / I don’t know the soil values'}
                                            </span>
                                            <span className="text-[11px] text-emerald-800/90 leading-snug block mt-0.5">
                                                {isKa
                                                    ? '0-ების ჩაწერის გარეშე AI დაიწყებს ანალიზს 50 კმ რადიუსის პლანტაციების, მოყვანის, მოვლისა და გაყიდვების სტატისტიკაზე დაყრდნობით.'
                                                    : 'Skip manual soil values — AI will run analysis based on 50 km nearby plantations, cultivation, care, and market sales statistics.'}
                                            </span>
                                        </div>
                                    </label>

                                    {!noSoilLabData && (
                                        <div className="grid grid-cols-4 gap-2">
                                            <div>
                                                <label className="text-[11px] font-bold text-slate-600 block mb-0.5">pH</label>
                                                <input type="number" step="0.1" value={Number.isNaN(agroInput.pHLevel) ? '' : agroInput.pHLevel} onChange={e => setAgroInput({...agroInput, pHLevel: e.target.value === '' ? NaN : parseFloat(e.target.value)})} className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-sm text-center font-semibold" />
                                            </div>
                                            <div>
                                                <label className="text-[11px] font-bold text-slate-600 block mb-0.5">N</label>
                                                <input type="number" value={Number.isNaN(agroInput.nitrogenLevel) ? '' : agroInput.nitrogenLevel} onChange={e => setAgroInput({...agroInput, nitrogenLevel: e.target.value === '' ? NaN : parseFloat(e.target.value)})} className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-sm text-center font-semibold" />
                                            </div>
                                            <div>
                                                <label className="text-[11px] font-bold text-slate-600 block mb-0.5">P</label>
                                                <input type="number" value={Number.isNaN(agroInput.phosphorusLevel) ? '' : agroInput.phosphorusLevel} onChange={e => setAgroInput({...agroInput, phosphorusLevel: e.target.value === '' ? NaN : parseFloat(e.target.value)})} className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-sm text-center font-semibold" />
                                            </div>
                                            <div>
                                                <label className="text-[11px] font-bold text-slate-600 block mb-0.5">K</label>
                                                <input type="number" value={Number.isNaN(agroInput.potassiumLevel) ? '' : agroInput.potassiumLevel} onChange={e => setAgroInput({...agroInput, potassiumLevel: e.target.value === '' ? NaN : parseFloat(e.target.value)})} className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-sm text-center font-semibold" />
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <label className="text-xs font-bold text-slate-700 block mb-1">
                                        {isKa ? 'დამატებითი კითხვა (არასავალდებულო)' : 'Your Question (Optional)'}
                                    </label>
                                    <input 
                                        type="text" 
                                        value={agroInput.targetCultureQuestion} 
                                        onChange={e => setAgroInput({...agroInput, targetCultureQuestion: e.target.value})}
                                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-sm"
                                        placeholder={isKa ? 'მაგ. რომელი კულტურაა ყველაზე მომგებიანი ამ მიწაზე?' : 'e.g. Which crop is best and most profitable for this land?'}
                                    />
                                </div>

                                {agroError && (
                                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                                        <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
                                        <span>{agroError}</span>
                                    </div>
                                )}

                                {/* Tiered AI Quota & Gate Status Strip */}
                                {aiAccessGate.gate === 'REGISTER_REQUIRED' ? (
                                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                                        <p className="text-xs font-bold text-amber-950">
                                            {isKa ? 'AI ანალიზისთვის საჭიროა რეგისტრაცია' : 'Registration Required for AI Analysis'}
                                        </p>
                                        <p className="text-xs text-amber-900/90 leading-relaxed">
                                            {isKa
                                                ? 'დაურეგისტრირებელ მომხმარებლებს AI ანალიზზე წვდომა შეზღუდული აქვთ. გაიარეთ უფასო რეგისტრაცია 1 საცდელი ლოკაციის ანალიზის მისაღებად.'
                                                : 'Unregistered guests cannot run AI analysis. Create a free account to unlock 1 free trial parcel analysis.'}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => (props.onOpenRegistration ? props.onOpenRegistration() : triggerAiRegistrationPrompt())}
                                            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors"
                                        >
                                            {isKa ? 'რეგისტრაცია / შესვლა' : 'Register / Sign In'}
                                        </button>
                                    </div>
                                ) : aiAccessGate.gate === 'VERIFY_AND_ROLE_REQUIRED' ? (
                                    <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2.5">
                                        <p className="text-xs font-bold text-indigo-950">
                                            {isKa ? '1 საცდელი ლოკაციის ანალიზი გამოყენებულია' : '1 Free Trial Location Analysis Used'}
                                        </p>
                                        <p className="text-xs text-indigo-900/90 leading-relaxed">
                                            {isKa
                                                ? 'გაიარეთ ანგარიშის ვერიფიკაცია და აირჩიეთ თქვენი როლი (ფერმერი, აგრონომი, მენეჯერი...), რათა ყოველდღე მიიღოთ 3–5 უფასო AI ანალიზი.'
                                                : 'Verify your account and choose your role to unlock 3–5 free daily AI analyses.'}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => (props.onOpenVerification ? props.onOpenVerification() : triggerAiVerificationPrompt())}
                                            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition-colors"
                                        >
                                            {isKa ? 'ვერიფიკაცია და როლის არჩევა' : 'Verify Account & Select Role'}
                                        </button>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 px-1 font-mono tabular-nums">
                                            <span>
                                                {aiAccessGate.trialRemaining > 0
                                                    ? (isKa ? 'საცდელი ლიმიტი: 1/1 ლოკაცია (ვერიფიკაციამდე)' : 'Trial: 1/1 parcel before verification')
                                                    : aiAccessGate.quota.isUnlimited
                                                        ? (isKa ? 'AI წვდომა: შეუზღუდავი' : 'AI Access: Unlimited')
                                                        : (isKa
                                                            ? `დღიური უფასო: ${aiAccessGate.dailyRemaining}/${aiAccessGate.quota.dailyFreeLimit ?? 3} · ბალანსი: ${aiAccessGate.paidRemaining + aiAccessGate.subscriptionRemaining} ტოკენი`
                                                            : `Daily free: ${aiAccessGate.dailyRemaining}/${aiAccessGate.quota.dailyFreeLimit ?? 3} · Balance: ${aiAccessGate.paidRemaining + aiAccessGate.subscriptionRemaining} tokens`)}
                                            </span>
                                            {!aiAccessGate.quota.isUnlimited && aiAccessGate.trialRemaining === 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => (props.onOpenAiTopUp ? props.onOpenAiTopUp() : triggerAiTopUpModal())}
                                                    className="font-sans font-bold text-emerald-700 hover:underline cursor-pointer shrink-0"
                                                >
                                                    {isKa ? 'შევსება (₾)' : 'Top up (₾)'}
                                                </button>
                                            )}
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={isAgroAnalyzing}
                                            className="w-full min-h-[46px] py-3 bg-emerald-600 text-white rounded-xl font-bold text-xs tracking-wide hover:bg-emerald-700 disabled:opacity-50 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-all"
                                        >
                                            {isAgroAnalyzing ? <ArrowPathIcon className="w-4 h-4 animate-spin" /> : <SparklesIcon className="w-4 h-4" />}
                                            <span>
                                                {isAgroAnalyzing
                                                    ? (isKa ? 'მიმდინარეობს 50 კმ AI ანალიზი...' : 'Analyzing 50 km Regional Intelligence...')
                                                    : aiAccessGate.gate === 'QUOTA_EXHAUSTED'
                                                        ? (isKa ? 'ლიმიტი ამოიწურა — ბალანსის შევსება (₾)' : 'Limit Reached — Top Up (₾)')
                                                        : (isKa ? 'ანალიზის გაშვება (1 ტოკენი)' : 'Run Analysis (1 token)')}
                                            </span>
                                        </button>
                                    </>
                                )}
                            </form>

                            {/* Community Help (with Location) + Professional Agronomist Consultation Bar */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setIsForumHelpOpen((prev) => !prev)}
                                    className="p-3 rounded-xl border border-sky-200 bg-sky-50/70 hover:bg-sky-100/80 text-sky-900 transition-all text-left flex items-center gap-2.5 cursor-pointer"
                                >
                                    <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                                        <MessageSquare className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-black truncate">
                                            {isKa ? 'ფორუმში კითხვა (ლოკაციით)' : 'Ask Forum (Attach Location)'}
                                        </p>
                                        <p className="text-[10px] text-sky-800/80 truncate">
                                            {isKa ? 'მიიღე დახმარება სხვა წევრებისგან' : 'Get community advice on this pin'}
                                        </p>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setIsBookingModalOpen(true)}
                                    className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-950 transition-all text-left flex items-center gap-2.5 cursor-pointer"
                                >
                                    <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                        <UserCheck className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-black truncate">
                                            {isKa ? `აგრონომის კონსულტაცია (${registeredAgronomistsCount})` : `Book Agronomist (${registeredAgronomistsCount})`}
                                        </p>
                                        <p className="text-[10px] text-emerald-800/80 truncate">
                                            {isKa ? 'ფასიანი ან უფასო ჯავშანი' : 'Free or paid expert session'}
                                        </p>
                                    </div>
                                </button>
                            </div>

                            {/* Inline Forum Help Composer */}
                            {isForumHelpOpen && (
                                <div className="p-4 rounded-2xl bg-sky-50/60 border border-sky-200 space-y-3 animate-fade-in">
                                    <div className="flex items-center justify-between">
                                        <p className="text-xs font-black text-sky-950 flex items-center gap-1.5">
                                            <MapPinIcon className="w-4 h-4 text-sky-600" />
                                            <span>
                                                {isKa ? 'კომუნიკატორის ფორუმში დამატება (GPS მიბმით)' : 'Post to Communicator Forum (GPS Attached)'}
                                            </span>
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setIsForumHelpOpen(false)}
                                            className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                                        >
                                            ×
                                        </button>
                                    </div>
                                    <p className="text-[11px] text-sky-800 font-semibold">
                                        📍 {Number.isFinite(agroInput.locationGeo.lat) ? agroInput.locationGeo.lat.toFixed(5) : '41.90230'}, {Number.isFinite(agroInput.locationGeo.lng) ? agroInput.locationGeo.lng.toFixed(5) : '44.50000'} ·{' '}
                                        {noSoilLabData
                                            ? (isKa ? 'ნიადაგის კვლევის გარეშე' : 'Without soil test')
                                            : `pH ${Number.isFinite(agroInput.pHLevel) ? agroInput.pHLevel : 0}`}
                                    </p>
                                    <textarea
                                        rows={3}
                                        value={forumHelpNote}
                                        onChange={(e) => setForumHelpNote(e.target.value)}
                                        placeholder={
                                            isKa
                                                ? 'აღწერეთ თქვენი ნაკვეთი ან კითხვა — ფორუმის წევრები ნახავენ მონიშნულ ლოკაციას და გაგიზიარებენ გამოცდილებას...'
                                                : 'Describe your parcel or question — forum members will see your attached location pin and share local advice...'
                                        }
                                        className="w-full p-2.5 bg-white border border-sky-200 rounded-xl text-xs text-slate-800 outline-none resize-none"
                                    />
                                    <div className="flex justify-end gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setIsForumHelpOpen(false)}
                                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                                        >
                                            {isKa ? 'გაუქმება' : 'Cancel'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handlePostToForumWithLocation}
                                            className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                        >
                                            <Send className="w-3.5 h-3.5" />
                                            <span>{isKa ? 'ფორუმში გამოქვეყნება' : 'Post to Forum'}</span>
                                        </button>
                                    </div>
                                </div>
                            )}

                            {agroInput.aiReport && (
                                <div className="space-y-4 animate-fade-in">
                                    <div className="p-4 bg-white rounded-2xl border border-purple-200 shadow-sm">
                                         <div className="flex justify-between items-center mb-4">
                                             <h4 className="font-bold text-purple-900 flex items-center gap-2"><ChartBarIcon className="h-4 w-4"/> {t('ai.suitability_ranking')}</h4>
                                             <span className="text-[10px] uppercase font-bold text-purple-500 tracking-wider">
                                                 {noSoilLabData ? (isKa ? '50 კმ სტატისტიკა' : '50 km Regional') : 'AI Planner'}
                                             </span>
                                         </div>
                                         <div className="space-y-3">
                                             {agroInput.aiReport.suitabilityRanking?.map((item: any, i) => {
                                                 const isObject = typeof item === 'object' && item !== null;
                                                 const label = isObject ? (item as SuitabilityItem).crop : String(item);
                                                 const suitability = isObject ? (item as SuitabilityItem).suitability : null;
                                                 const reason = isObject ? (item as SuitabilityItem).reason : null;

                                                 return (
                                                     <div key={i} className="group p-3 rounded-xl border border-slate-100 hover:border-purple-200 hover:bg-purple-50/30 transition-all duration-200">
                                                         <div className="flex justify-between items-start gap-2 mb-1">
                                                             <div>
                                                                 <span className="text-sm font-bold text-slate-800">{label}</span>
                                                                 {suitability && (
                                                                     <span className="ml-2 text-[10px] bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-bold uppercase">
                                                                         {suitability}
                                                                     </span>
                                                                 )}
                                                             </div>
                                                             {onSetNutritionPlans && (
                                                                 <button 
                                                                     type="button"
                                                                     onClick={() => handleCreatePlanFromAi(label)}
                                                                     className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 text-[10px] font-bold text-purple-600 hover:text-purple-800 flex items-center gap-1 transition-all shrink-0 cursor-pointer"
                                                                 >
                                                                     <PlusCircleIcon className="h-3.5 w-3.5" /> {isKa ? 'გეგმა' : 'Create Plan'}
                                                                 </button>
                                                             )}
                                                         </div>
                                                         {reason && <p className="text-xs text-slate-600 leading-relaxed">{reason}</p>}
                                                     </div>
                                                 );
                                             })}
                                         </div>
                                     </div>
                                     <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200/80 shadow-sm">
                                         <h4 className="font-bold text-emerald-900 mb-2 flex items-center gap-2">
                                             <SparklesIcon className="h-4 w-4 text-emerald-600" /> {t('ai.strategic_recommendation')}
                                         </h4>
                                         <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                                             {agroInput.aiReport.agroCultureRecommendation}
                                         </p>
                                     </div>
                                     <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                         <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70">
                                             <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">{t('ai.climate_analysis')}</span>
                                             <p className="text-xs text-slate-700 leading-relaxed">{agroInput.aiReport.climateAnalysis || (isKa ? 'რეგიონული კლიმატური შეფასება დასრულებულია.' : 'Optimal conditions detected for regional patterns.')}</p>
                                         </div>
                                         <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70">
                                             <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">{t('ai.soil_summary')}</span>
                                             <p className="text-xs text-slate-700 leading-relaxed">{agroInput.aiReport.soilAnalysis || (isKa ? 'ნიადაგის შეფასება მომზადებულია.' : 'Chemical balance suitable for diverse agriculture.')}</p>
                                         </div>
                                     </div>
                                </div>
                            )}

                            {/* Agronomist Consultation Directory Modal */}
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
                                        ? (isKa
                                            ? `კონსულტაცია კულტურაზე: ${agroInput.aiReport.suitabilityRanking[0].crop}`
                                            : `Consultation about: ${agroInput.aiReport.suitabilityRanking[0].crop}`)
                                        : '')
                                }
                                onBookConsultation={(post) => {
                                    if (props.onAddPost) props.onAddPost(post);
                                }}
                                onNavigateCommunicator={props.onNavigateToCommunicator}
                            />
                        </div>
                    )}
                </div>
                )}

                {/* Resizable Edge Divider (PC Desktop) */}
                <ResizableDivider 
                    direction="horizontal" 
                    currentSize={analystPanelWidth} 
                    onResize={setAnalystPanelWidth} 
                    minSize={340} 
                    maxSize={typeof window !== 'undefined' ? Math.max(window.innerWidth - 300, 700) : 800} 
                    storageKey="ai_analyst_panel_width" 
                    isKa={isKa} 
                    className="hidden lg:flex" 
                />

                {/* Map View - side-by-side flex-1 on PC, full toggle on tablet/mobile */}
                {(isDesktop || viewMode === 'map' || isMapFullScreen) && (
                    <div className="w-full lg:w-auto h-full flex-1 relative overflow-hidden bg-slate-100 min-w-0">
                        {/* Floating Return to Panel Button when in Map View (Mobile / Tablet only) */}
                        <div className="lg:hidden absolute top-4 left-4 z-[1005]">
                            <button
                                type="button"
                                onClick={handleToggleViewMode}
                                className="px-4 py-2.5 bg-slate-900/95 hover:bg-black text-white rounded-2xl shadow-2xl flex items-center gap-2 border border-slate-700/80 backdrop-blur-md active:scale-95 transition-all text-xs font-black uppercase tracking-wider cursor-pointer"
                                title={isKa ? "პანელზე დაბრუნება" : "Back to Panel"}
                            >
                                <SparklesIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span>{isKa ? 'პანელზე დაბრუნება' : 'Back to Panel'}</span>
                            </button>
                        </div>
                        <MapComponent 
                            {...mapProps} 
                            showSearch={true} 
                            onMapClick={handleMapClick}
                        />
                        <button 
                           onClick={handleToggleViewMode} 
                           className="lg:hidden absolute top-4 right-4 z-[1000] bg-white p-2 rounded-full shadow-md hover:bg-gray-100 transition cursor-pointer"
                           title={isKa ? "პანელზე დაბრუნება" : "Back to Panel"}
                        >
                            <ArrowsPointingInIcon className="h-5 w-5 text-gray-700" />
                        </button>
                        {isPickingLocation && (
                            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] bg-blue-600 text-white px-4 py-2 rounded-full shadow-lg text-sm font-bold animate-bounce">
                                Click map to select location
                            </div>
                        )}
                    </div>
                )}
            </div>
            )}
        </div>
    );
};

export default AiAnalystView;
