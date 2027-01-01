
import React, { useMemo, useState, useEffect, useRef } from 'react';
import type { 
  User, PlantationFeature, AreaPlantationFeature, NotePlantationFeature, 
  SeedlingPlantationFeature, WeatherData, AssistantMessage, DashboardWidget, 
  WorkAssignment, InventoryItem, HarvestEvent, NutritionPlan, Account, 
  DailyLogEntry, Listing, DashboardWidgetType, HarvestEntry, Crop, Employee,
  AiAnomalyAlert, AiAnalysisReport, AiAnalysisScheduleConfig, AnalysisModuleScope, AnalysisTriggerMode,
  Role, ForumPost, Machinery
} from '../types';
import {
  LeafIcon, TractorIcon, WaterDropIcon, ArrowTrendingUpIcon,
  SunIcon, SearchIcon, RectangleGroupIcon,
  ArrowsPointingOutIcon, ArrowsPointingInIcon, CheckIcon, AlertTriangleIcon, XCircleIcon, CameraIcon, MapPinIcon, WindIcon, WrenchScrewdriverIcon, BeakerIcon, BanknotesIcon, BriefcaseIcon, ChevronUpIcon, ChevronDownIcon, XIcon, ChartBarIcon, SparklesIcon, CalendarDaysIcon, ArrowPathIcon, UsersIcon, ShoppingBagIcon, HeartIcon,
  GripVerticalIcon, MapIcon, BuildingStorefrontIcon, PencilSquareIcon, PlusIcon
} from './Icons';
import { Video, MessageSquare, Mic, Sparkles, ArrowRight } from 'lucide-react';
import { DashboardWidgetHeader } from './common/DashboardWidgetHeader';
import { MapComponent, MapComponentProps } from './MapComponent';
import { getSphericalPolygonArea } from '../services/geospatialService';
import { useLanguage } from '../contexts/LanguageContext';
import { getDailyBriefing } from '../services/geminiService';
import CropManagementModal, { formatPlantationCrops } from './CropManagementModal';
import CreateOrganizationModal from './CreateOrganizationModal';
import DashboardAiStream from './DashboardAiStream';
const AiCrossModuleAnalysisModal = React.lazy(() => import('./AiCrossModuleAnalysisModal'));
import { 
  AI_ANALYSIS_UPDATED_EVENT,
  detectCrossModuleAnomalies, getSavedAnalysisConfig, 
  getStoredAnalysisReports, isScheduledAnalysisDue, runMultiModuleAiAnalysis 
} from '../services/crossModuleAnalysisService';
import {
  ProfileVerificationWidget,
  OnboardingNavigatorWidget,
  SystemCommandCenterWidget,
  getUserOnboardingStatus,
  UserOnboardingStatus
} from './DashboardProfileManager';
import { ChooseYourGoalWidget } from './ChooseYourGoalWidget';
import { AgronomyQuickAccessWidget } from './AgronomyQuickAccessWidget';
import { TasksQuickAccessWidget } from './TasksQuickAccessWidget';
import { FloatingWidgetWindow } from './FloatingWidgetWindow';
import { FieldSummaryWidget } from './FieldSummaryWidget';
import { SeedlingSummaryWidget } from './SeedlingSummaryWidget';
import { HarvestPulseWidget } from './HarvestPulseWidget';
import { MarketFeedWidget } from './MarketFeedWidget';
import { StaffAttendanceWidget } from './StaffAttendanceWidget';
import { PlannerScheduleWidget } from './PlannerScheduleWidget';
import { HardwareLabsWidget } from './HardwareLabsWidget';
import { WeatherStationWidget } from './WeatherStationWidget';
import { FloatingOnlineWeatherBadge } from './SystemManagement/HardwareLabs/FloatingOnlineWeatherBadge';
import { TeamHubsWidget } from './TeamHubsWidget';
import { IntercomPopUpModal } from './IntercomPopUpModal';
import { DashboardWidgetCard } from './DashboardWidgetCard';
import { getWidgetTitle } from '../lib/widgetLocalization';
import { getSavedDashboardLayout, saveDashboardLayout, normalizeDashboardLayout, DEFAULT_DASHBOARD_LAYOUT } from '../utils/dashboardLayoutStorage';
import { Maximize2, Cpu, Calendar, Grid, Sprout, ShoppingBag, Briefcase, Tractor, Users, ArrowUpToLine, ArrowUpDown, Move, ChevronUp, ChevronDown, Check, Compass, ExternalLink, Plane, Layers, CloudRain, ShieldCheck, Sliders, LayoutGrid } from 'lucide-react';
import { safeStorage } from '../services/storageService';
import { MapCanvasContextMenu } from './MapCanvasContextMenu';
import { MapWorkTaskModal } from './MapWorkTaskModal';
import { launchExternalModule } from '../services/ExternalModuleBridge';
import { toast } from 'sonner';
import {
  resolveEffectiveRole,
  getRoleAllowedDashboardWidgets,
  getRolePopupCapabilities,
  isWorkerRole,
  getRoleLabelKa
} from '../utils/roleAccessPolicy';
import AgronomistPlantationsOverviewWidget from './AgronomistPlantationsOverviewWidget';

export type DashboardMapPosition = 'top' | 'with_profile' | 'upper' | 'bottom' | 'floating';

interface DashboardProps extends Omit<MapComponentProps, 'onUpdateFeature' | 'activeDrawingTool' | 'onFeatureDrawn'> {
  currentUser?: User | null;
  personalOnly?: boolean;
  onNavigateMode?: (mode: string) => void;
  onOpenProfile?: () => void;
  onOpenHelp?: () => void;
  isMapFullScreen: boolean;
  onSetIsMapFullScreen: (isFull: boolean) => void;
  onUpdateFeature?: (feature: PlantationFeature) => void;
  onFeatureDrawn?: ((feature: PlantationFeature) => void) | ((type: any, geometry?: any) => void) | any;
  onDeleteFeature?: (ids: string[]) => void;
  onSaveWork?: (work: any) => void;
  onSaveTask?: (task: any) => void;
  onSaveNote?: (note: any) => void;
  plantationFeatures: PlantationFeature[];
  allPlantationFeatures?: PlantationFeature[];
  assistantMessages: AssistantMessage[];
  onSendCommand: (command: string) => void;
  isAssistantLoading: boolean;
  dashboardLayout: DashboardWidget[];
  onSetDashboardLayout: (layout: DashboardWidget[]) => void;
  workAssignments: WorkAssignment[];
  inventoryItems: InventoryItem[];
  harvestEvents: HarvestEvent[];
  nutritionPlans: NutritionPlan[];
  accounts: Account[];
  dailyLogs: DailyLogEntry[];
  onSetDailyLogs?: (logs: DailyLogEntry[]) => void;
  employees?: Employee[];
  machinery?: Machinery[];
  listings: Listing[];
  harvestEntries: HarvestEntry[];
  users: User[];
  organizations: any[];
  discoverableOrganizations?: any[];
  memberships?: any[];
  onAddOrg?: (org: any, mem: any, selectedCrops?: any[]) => void;
  onSwitchOrg?: (orgId: string) => void;
  onUpdateUser?: (user: User) => void;
  crops: Crop[];
  activeOrgId: string | null;
  onOpenMeet?: () => void;
  onOpenChat?: () => void;
  onOpenIntercom?: () => void;
  forumPosts?: ForumPost[];
  onAddPost?: (post: Partial<ForumPost>) => void;
  onAddReply?: (postId: string, content: string) => void;
  onUpdatePost?: (postId: string, updates: Partial<ForumPost>) => void;
  allUsers?: User[];
  roles?: Role[];
  onSetMemberships?: (memberships: any[]) => void;
  onSetEmployees?: (employees: Employee[]) => void;
  onSetUsers?: (users: User[]) => void;
  onOpenNotes?: () => void;
  onOpenAssistant?: () => void;
  notes?: any[];
  alerts?: any[];
}

const WidgetManagerModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    layout: DashboardWidget[];
    onUpdate: (layout: DashboardWidget[]) => void;
    userId?: string;
    mapPosition?: DashboardMapPosition;
    onUpdateMapPosition?: (pos: DashboardMapPosition) => void;
    onboardingStatus?: UserOnboardingStatus;
    allowedWidgetTypes?: DashboardWidgetType[];
}> = ({ isOpen, onClose, layout, onUpdate, userId, mapPosition = 'upper', onUpdateMapPosition, onboardingStatus, allowedWidgetTypes }) => {
    const { t, language } = useLanguage();
    const isKa = language === 'ka';
    const rawKnownTypes: { type: DashboardWidgetType; label: string; defaultSpan: 1 | 2 | 3 }[] = [
        { type: 'profile_verification', label: getWidgetTitle('profile_verification', 'Profile & KYC Verification', t), defaultSpan: 1 },
        { type: 'onboarding_navigator', label: getWidgetTitle('onboarding_navigator', 'Manage Profile & Onboarding', t), defaultSpan: 2 },
        { type: 'system_command_center', label: getWidgetTitle('system_command_center', 'System Command & Operations Center', t), defaultSpan: 3 },
        { type: 'ai_stream', label: getWidgetTitle('ai_stream', 'AI Autonomous Stream & Anomalies', t), defaultSpan: 3 },
        { type: 'choose_goal', label: getWidgetTitle('choose_goal', 'Choose Your Goal', t), defaultSpan: 3 },
        { type: 'agronomy_quick', label: getWidgetTitle('agronomy_quick', 'Agronomy Quick Access', t), defaultSpan: 1 },
        { type: 'tasks', label: getWidgetTitle('tasks', 'Work & Tasks Hub', t), defaultSpan: 1 },
        { type: 'planner', label: getWidgetTitle('planner', 'Agro Planner & Schedule', t), defaultSpan: 2 },
        { type: 'weather', label: getWidgetTitle('weather', 'Online Weather & Station', t), defaultSpan: 1 },
        { type: 'hardware_labs', label: getWidgetTitle('hardware_labs', 'Hardware Labs & Telemetry', t), defaultSpan: 1 },
        { type: 'team_hubs', label: getWidgetTitle('team_hubs', 'Team Hubs & Field Comms', t), defaultSpan: 2 },
        { type: 'field_summary', label: getWidgetTitle('field_summary', 'Field, Sectors & Trenches', t), defaultSpan: 3 },
        { type: 'seedling_summary', label: getWidgetTitle('seedling_summary', 'Seedling Census & Health', t), defaultSpan: 3 },
        { type: 'harvest_pulse', label: getWidgetTitle('harvest_pulse', 'Harvest Pulse & Scale Station', t), defaultSpan: 1 },
        { type: 'attendance', label: getWidgetTitle('attendance', 'Staff Attendance & HR', t), defaultSpan: 2 },
        { type: 'market_feed', label: getWidgetTitle('market_feed', 'Wholesale Marketplace Feed', t), defaultSpan: 1 },
        { type: 'daily_news', label: getWidgetTitle('daily_news', 'Daily Briefing', t), defaultSpan: 1 },
        { type: 'guest_stats', label: getWidgetTitle('guest_stats', 'Global Stats', t), defaultSpan: 2 },
        { type: 'crops_summary', label: getWidgetTitle('crops_summary', 'Crops & Varieties', t), defaultSpan: 1 },
    ];
    const allowedTypeSet = useMemo(
        () => (allowedWidgetTypes ? new Set<string>(allowedWidgetTypes) : null),
        [allowedWidgetTypes]
    );

    // Local working copy of layout for seamless reordering & sizing inside modal
    const [localLayout, setLocalLayout] = useState<DashboardWidget[]>([]);
    const wasOpenRef = useRef(false);

    useEffect(() => {
        if (isOpen && !wasOpenRef.current) {
            setLocalLayout(normalizeDashboardLayout(layout));
        }
        wasOpenRef.current = isOpen;
    }, [isOpen, layout]);

    if (!isOpen) return null;

    const modalLayout = allowedTypeSet
        ? localLayout.filter(w => allowedTypeSet.has(w.type))
        : localLayout;

    const getEffectiveVisible = (w: DashboardWidget): boolean => {
        if (w.manualVisibilityOverride) {
            return w.isVisible !== false;
        }
        if (w.type === 'profile_verification' && onboardingStatus) {
            if (onboardingStatus.isProfileVerified) return false;
        }
        if (w.type === 'onboarding_navigator' && onboardingStatus) {
            if (onboardingStatus.isRoleChosen || (onboardingStatus.isProfileVerified && onboardingStatus.isCompanyRegistered)) return false;
        }
        return w.isVisible !== false;
    };

    const commitLayout = (next: DashboardWidget[]) => {
        const finalized = normalizeDashboardLayout(next).map((w, idx) => ({ ...w, order: idx }));
        setLocalLayout(finalized);
        onUpdate(finalized);
        saveDashboardLayout(finalized, userId);
    };

    const toggleVisibility = (widgetId: string, widgetType: DashboardWidget['type']) => {
        const next = localLayout.map(w => {
            if (w.id !== widgetId && w.type !== widgetType) return w;
            const currentlyShown = getEffectiveVisible(w);
            return {
                ...w,
                isVisible: !currentlyShown,
                manualVisibilityOverride: true
            };
        });
        commitLayout(next);
    };

    const setColSpan = (widgetId: string, widgetType: DashboardWidget['type'], span: 1 | 2 | 3) => {
        const next = localLayout.map(w =>
            (w.id === widgetId || w.type === widgetType) ? { ...w, colSpan: span } : w
        );
        commitLayout(next);
    };

    const moveWidget = (modalIndex: number, direction: 'up' | 'down' | 'top') => {
        const visibleIds = modalLayout.map(w => w.id);
        if (modalIndex < 0 || modalIndex >= visibleIds.length) return;
        if (direction === 'top') {
            if (modalIndex === 0) return;
            const [id] = visibleIds.splice(modalIndex, 1);
            visibleIds.unshift(id);
        } else if (direction === 'up') {
            if (modalIndex === 0) return;
            const [id] = visibleIds.splice(modalIndex, 1);
            visibleIds.splice(modalIndex - 1, 0, id);
        } else if (direction === 'down') {
            if (modalIndex === visibleIds.length - 1) return;
            const [id] = visibleIds.splice(modalIndex, 1);
            visibleIds.splice(modalIndex + 1, 0, id);
        }
        const byId = new Map(localLayout.map(w => [w.id, w]));
        const reorderedVisible = visibleIds.map(id => byId.get(id)!).filter(Boolean);
        const visibleSet = new Set(visibleIds);
        const remaining = localLayout.filter(w => !visibleSet.has(w.id));
        commitLayout([...reorderedVisible, ...remaining]);
    };

    const handleHideAll = () => {
        const next = localLayout.map(w => ({
            ...w,
            isVisible: false,
            manualVisibilityOverride: true
        }));
        commitLayout(next);
        toast.success(isKa ? 'ყველა ვიჯეტი დაიმალა დაფიდან (რუკის გარდა)' : 'All widgets hidden from dashboard (except Map)');
    };

    const handleShowAll = () => {
        const next = localLayout.map(w => ({
            ...w,
            isVisible: true,
            manualVisibilityOverride: true
        }));
        commitLayout(next);
        toast.success(isKa ? 'ყველა ვიჯეტი გამოჩნდა დაფაზე' : 'All widgets shown on dashboard');
    };

    const handleResetDefaults = () => {
        const fresh = DEFAULT_DASHBOARD_LAYOUT.map((w, idx) => ({
            ...w,
            isVisible: true,
            manualVisibilityOverride: false,
            order: idx
        }));
        commitLayout(fresh);
        toast.success(isKa ? 'განლაგება დაბრუნდა საწყის პარამეტრებზე' : 'Dashboard layout reset to defaults');
    };

    const handleSaveAndApply = () => {
        commitLayout(localLayout);
        toast.success(isKa ? 'განლაგება შენახულია' : 'Dashboard layout saved');
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[4500] flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden max-h-[92vh] flex flex-col border border-slate-200 animate-in zoom-in-95 duration-150">
                {/* Header */}
                <div className="p-5 sm:p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/80">
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="font-black text-lg text-slate-800 uppercase tracking-tight">{t('dash.layout.title')}</h3>
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-700">{t('dash.layout.persistent')}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{t('dash.layout.desc')}</p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400 hover:text-slate-700 cursor-pointer">
                        <XIcon className="h-5 w-5" />
                    </button>
                </div>

                {/* Widget List */}
                <div className="p-4 sm:p-6 space-y-3 overflow-y-auto flex-1 custom-scrollbar bg-slate-50/40">
                    {/* Interactive Map Position Control */}
                    <div className="p-3.5 bg-emerald-50/70 border border-emerald-200/90 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                                <Compass className="w-4 h-4" />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h4 className="font-bold text-slate-800 text-xs sm:text-sm">
                                        {isKa ? 'ინტერაქტიული რუკის განლაგება' : 'Interactive Map Position'}
                                    </h4>
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                                        {mapPosition === 'top' ? (isKa ? 'სულ ზემოთ' : 'Top') : mapPosition === 'upper' ? (isKa ? 'ზემოთ' : 'Upper') : (isKa ? 'ქვემოთ' : 'Bottom')}
                                    </span>
                                </div>
                                <p className="text-[10px] text-slate-500">
                                    {isKa ? 'აირჩიეთ სად გამოჩნდეს რუკა დაფაზე' : 'Choose where the map appears on the dashboard'}
                                </p>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-emerald-200 shadow-2xs self-end sm:self-auto">
                            <button
                                type="button"
                                onClick={() => onUpdateMapPosition?.('top')}
                                className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                                    mapPosition === 'top'
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                                🔝 {isKa ? 'სულ ზემოთ' : 'Top'}
                            </button>
                            <button
                                type="button"
                                onClick={() => onUpdateMapPosition?.('with_profile')}
                                className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                                    mapPosition === 'with_profile'
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                                👤 {isKa ? 'პროფილის გვერდით' : 'With Profile'}
                            </button>
                            <button
                                type="button"
                                onClick={() => onUpdateMapPosition?.('upper')}
                                className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                                    mapPosition === 'upper'
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                                ⬆️ {isKa ? 'ზემოთ' : 'Upper'}
                            </button>
                            <button
                                type="button"
                                onClick={() => onUpdateMapPosition?.('bottom')}
                                className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                                    mapPosition === 'bottom'
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                                ⬇️ {isKa ? 'ქვემოთ' : 'Bottom'}
                            </button>
                            <button
                                type="button"
                                onClick={() => onUpdateMapPosition?.('floating')}
                                className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                                    mapPosition === 'floating'
                                        ? 'bg-emerald-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                                🪟 {isKa ? 'მოძრავი ფანჯარა' : 'Floating'}
                            </button>
                        </div>
                    </div>

                    {modalLayout.map((widget, idx) => {
                        const isVisible = getEffectiveVisible(widget);
                        const span = widget.colSpan ?? 1;
                        const statusNote =
                            widget.type === 'profile_verification' && onboardingStatus
                                ? (onboardingStatus.isProfileVerified
                                    ? (isKa ? 'ვერიფიცირებულია (ავტო-დამალული)' : 'Verified (Auto-hidden)')
                                    : (isKa ? 'ვერიფიკაცია საჭიროა (ციმციმებს)' : 'Verification Pending (Blinking)'))
                                : widget.type === 'onboarding_navigator' && onboardingStatus
                                    ? (onboardingStatus.isRoleChosen
                                        ? (isKa ? 'როლი არჩეულია (ავტო-დამალული)' : 'Role Chosen (Auto-hidden)')
                                        : (isKa ? 'როლი ასარჩევია (ციმციმებს)' : 'Role Pending (Blinking)'))
                                    : null;
                        return (
                            <div 
                                key={widget.id} 
                                className={`flex flex-col sm:flex-row sm:items-center justify-between p-3 sm:p-3.5 bg-white border rounded-2xl gap-3 transition-all ${isVisible ? 'border-slate-200 shadow-xs' : 'border-dashed border-slate-200 opacity-60'}`}
                            >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-500 text-xs font-black flex items-center justify-center shrink-0">
                                        {idx + 1}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h4 className="font-bold text-slate-800 text-xs sm:text-sm truncate">{getWidgetTitle(widget.type, widget.title, t)}</h4>
                                            {statusNote && (
                                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                                                    (widget.type === 'profile_verification' && !onboardingStatus?.isProfileVerified) ||
                                                    (widget.type === 'onboarding_navigator' && !onboardingStatus?.isRoleChosen)
                                                        ? 'bg-amber-100 text-amber-800'
                                                        : 'bg-emerald-100 text-emerald-700'
                                                }`}>
                                                    {statusNote}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[10px] text-slate-400 font-medium capitalize">{widget.type.replace(/_/g, ' ')}</span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-end">
                                    {/* Reorder controls */}
                                    <div className="flex items-center bg-slate-100 rounded-xl p-0.5 text-slate-600">
                                        <button
                                            type="button"
                                            onClick={() => moveWidget(idx, 'top')}
                                            disabled={idx === 0}
                                            title={t('dash.card.move_top')}
                                            className="px-2 py-1 hover:bg-white rounded-lg text-[10px] font-black disabled:opacity-30 disabled:hover:bg-transparent flex items-center gap-0.5 cursor-pointer text-indigo-600"
                                        >
                                            <ArrowUpToLine size={12} />
                                            <span>{t('dash.layout.top')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => moveWidget(idx, 'up')}
                                            disabled={idx === 0}
                                            title={t('dash.card.move_up')}
                                            className="p-1 hover:bg-white rounded-lg disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer"
                                        >
                                            <ChevronUpIcon className="w-4 h-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => moveWidget(idx, 'down')}
                                            disabled={idx === modalLayout.length - 1}
                                            title={t('dash.card.move_down')}
                                            className="p-1 hover:bg-white rounded-lg disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer"
                                        >
                                            <ChevronDownIcon className="w-4 h-4" />
                                        </button>
                                    </div>

                                    {/* Width selector pills */}
                                    <div className="flex items-center bg-slate-100 p-0.5 rounded-xl text-[10px] font-black text-slate-600">
                                        <button
                                            type="button"
                                            onClick={() => setColSpan(widget.id, widget.type, 1)}
                                            className={`px-2 py-1 rounded-lg transition-all cursor-pointer ${span === 1 ? 'bg-white text-indigo-600 shadow-xs' : 'hover:text-slate-900'}`}
                                            title="1 Column Width"
                                        >
                                            1x
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setColSpan(widget.id, widget.type, 2)}
                                            className={`px-2 py-1 rounded-lg transition-all cursor-pointer ${span === 2 ? 'bg-white text-indigo-600 shadow-xs' : 'hover:text-slate-900'}`}
                                            title="2 Columns Width"
                                        >
                                            2x
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setColSpan(widget.id, widget.type, 3)}
                                            className={`px-2 py-1 rounded-lg transition-all cursor-pointer ${span === 3 ? 'bg-white text-indigo-600 shadow-xs' : 'hover:text-slate-900'}`}
                                            title="3 Columns (Full Width)"
                                        >
                                            3x
                                        </button>
                                    </div>

                                    {/* Visibility Toggle button — Applies instantly */}
                                    <button 
                                        type="button"
                                        onClick={() => toggleVisibility(widget.id, widget.type)}
                                        className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${isVisible ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}
                                    >
                                        {isVisible ? t('dash.layout.visible') : t('dash.layout.hidden')}
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Footer Controls */}
                <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <button 
                            type="button"
                            onClick={handleResetDefaults}
                            className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-xl transition-all cursor-pointer"
                        >
                            {t('dash.layout.reset')}
                        </button>
                        <button
                            type="button"
                            onClick={handleHideAll}
                            className="px-3 py-2 text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-xl transition-all cursor-pointer"
                        >
                            {isKa ? 'ყველას დამალვა' : 'Hide All'}
                        </button>
                        <button
                            type="button"
                            onClick={handleShowAll}
                            className="px-3 py-2 text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border border-emerald-200 rounded-xl transition-all cursor-pointer"
                        >
                            {isKa ? 'ყველას ჩვენება' : 'Show All'}
                        </button>
                    </div>
                    <div className="flex items-center gap-2">
                        <button 
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-900 rounded-xl transition-all cursor-pointer"
                        >
                            {isKa ? 'დახურვა' : 'Close'}
                        </button>
                        <button 
                            type="button"
                            onClick={handleSaveAndApply}
                            className="px-6 py-2.5 bg-slate-900 hover:bg-black text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg active:scale-95 transition-all cursor-pointer"
                        >
                            {t('dash.layout.save')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

// All widgets imported from modular components

const DailyNewsWidget: React.FC = () => {
    const [news, setNews] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const { t, language } = useLanguage();
    const isKa = language === 'ka';
    const fetchNews = async () => {
        setLoading(true);
        try {
            const content = await getDailyBriefing(language);
            setNews(content);
        } catch (e) { setNews(t('dash.news.failed')); } finally { setLoading(false); }
    };
    return (
        <div className="bg-white dark:bg-[#14271F] p-6 rounded-[2.5rem] shadow-sm border border-[#DCE7E1] dark:border-[#244033] h-full flex flex-col">
            <DashboardWidgetHeader
                icon={<CalendarDaysIcon className="h-5 w-5" />}
                title={t('dash.widget.daily_news')}
                subtitle={isKa ? 'აგრო-სიახლეები და დღის ბრიფინგი' : 'Daily Agro Intelligence Briefing'}
                tone="sky"
                rightSlot={
                    <button
                        type="button"
                        onClick={fetchNews}
                        disabled={loading}
                        className={`p-2 text-slate-500 hover:text-sky-600 hover:bg-sky-50 rounded-xl border border-slate-200/80 transition-all cursor-pointer ${loading ? 'animate-spin' : ''}`}
                        title={isKa ? 'AI ბრიფინგის განახლება' : 'Generate AI Briefing'}
                    >
                        <ArrowPathIcon className="h-4 w-4" />
                    </button>
                }
            />
            <div className="flex-1 min-h-0 overflow-y-auto pr-2 custom-scrollbar">
                {loading && !news ? (
                    <div className="flex flex-col items-center justify-center h-full text-slate-300 space-y-4 py-12">
                        <SparklesIcon className="h-10 w-10 animate-pulse text-blue-400"/>
                        <p className="text-[10px] font-black uppercase tracking-widest">{t('dash.news.curating')}</p>
                    </div>
                ) : news ? (
                    <div className="prose prose-slate max-w-none text-slate-600 whitespace-pre-wrap text-sm leading-relaxed font-medium">
                        {news}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center h-full text-center py-8 space-y-3">
                        <p className="text-xs text-slate-500 font-medium max-w-xs">
                            {isKa ? 'AI დღის ბრიფინგი მზად არის მოთხოვნით გენერაციისთვის.' : 'Daily AI briefing stays idle until you request it.'}
                        </p>
                        <button
                            type="button"
                            onClick={fetchNews}
                            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                            <SparklesIcon className="h-4 w-4" />
                            <span>{isKa ? 'AI ბრიფინგის გენერაცია' : 'Generate Daily AI Briefing'}</span>
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

const GuestStatsWidget: React.FC<{ users: User[], organizations: any[] }> = ({ users, organizations }) => {
    const { t } = useLanguage();
    const stats = useMemo(() => {
        const roles = users.reduce((acc, u) => {
            const role = u.roles?.[0] || 'Guest';
            acc[role] = (acc[role] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);

        return {
            totalUsers: users.length,
            totalOrgs: organizations.length,
            roles
        };
    }, [users, organizations]);

    return (
        <div className="bg-white dark:bg-[#14271F] p-6 rounded-[2.5rem] shadow-sm border border-[#DCE7E1] dark:border-[#244033] h-full">
            <DashboardWidgetHeader
                icon={<UsersIcon className="h-5 w-5" />}
                title={t('dash.widget.guest_stats')}
                subtitle={`${stats.totalOrgs} ${t('dash.stats.plantations')} · ${stats.totalUsers} ${t('dash.stats.users')}`}
                tone="indigo"
            />
            <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="p-5 bg-indigo-50 rounded-2xl border border-indigo-100">
                    <p className="text-3xl font-black text-indigo-900 tracking-tighter">{stats.totalOrgs}</p>
                    <p className="text-[9px] font-bold text-indigo-400 uppercase tracking-widest">{t('dash.stats.plantations')}</p>
                </div>
                <div className="p-5 bg-emerald-50 rounded-2xl border border-emerald-100">
                    <p className="text-3xl font-black text-emerald-900 tracking-tighter">{stats.totalUsers}</p>
                    <p className="text-[9px] font-bold text-emerald-400 uppercase tracking-widest">{t('dash.stats.users')}</p>
                </div>
            </div>
            <div className="space-y-2">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-3">{t('dash.stats.roles')}</p>
                <div className="flex flex-wrap gap-2">
                    {Object.entries(stats.roles).map(([role, count]) => (
                        <div key={role} className="px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center gap-2">
                            <span className="text-[9px] font-black text-slate-600 uppercase">{role}</span>
                            <span className="text-[9px] font-black text-indigo-600 bg-white px-1.5 py-0.5 rounded-lg">{count}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export const Dashboard: React.FC<DashboardProps> = (props) => {
  const { isMapFullScreen, onSetIsMapFullScreen, dashboardLayout = [], onSetDashboardLayout, crops = [], activeOrgId } = props;
  const { t, language } = useLanguage();
  const isKa = language === 'ka';
  const [isManageModalOpen, setIsManageModalOpen] = useState(false);
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [expandedWidget, setExpandedWidget] = useState<DashboardWidget | null>(null);
  const [widgetColSpans, setWidgetColSpans] = useState<Record<string, number>>({});
  const [isIntercomPopUpOpen, setIsIntercomPopUpOpen] = useState(false);

  // Map Position State with safeStorage persistence - Default is moved UPPER WITH PROFILE TOOL!
  type MapPosition = DashboardMapPosition;
  const [mapPosition, setMapPosition] = useState<MapPosition>(() => {
    try {
      const saved = safeStorage.getItem('agrimap_dashboard_map_position');
      if (saved === 'top' || saved === 'with_profile' || saved === 'upper' || saved === 'bottom' || saved === 'floating') {
        return saved as MapPosition;
      }
    } catch (e) {
      console.warn('Error reading map position:', e);
    }
    return 'with_profile'; // Default is moved UPPER WITH PROFILE TOOL as requested!
  });

  const handleSetMapPosition = (pos: MapPosition) => {
    setMapPosition(pos);
    try {
      safeStorage.setItem('agrimap_dashboard_map_position', pos);
    } catch (e) {
      console.warn('Error saving map position:', e);
    }
  };

  const handleMoveMapStep = (direction: 'up' | 'down') => {
    const order: MapPosition[] = ['top', 'with_profile', 'upper', 'bottom'];
    const currentIndex = order.indexOf(mapPosition);
    if (currentIndex === -1) {
      handleSetMapPosition('with_profile');
      return;
    }
    if (direction === 'up' && currentIndex > 0) {
      handleSetMapPosition(order[currentIndex - 1]);
    } else if (direction === 'down' && currentIndex < order.length - 1) {
      handleSetMapPosition(order[currentIndex + 1]);
    }
  };

  const [isMapMoveMenuOpen, setIsMapMoveMenuOpen] = useState(false);
  const [isCreateOrgModalOpen, setIsCreateOrgModalOpen] = useState(false);

  useEffect(() => {
    const handleOpenCompanyReg = () => setIsCreateOrgModalOpen(true);
    window.addEventListener('agrimap_open_company_registration', handleOpenCompanyReg);
    return () => window.removeEventListener('agrimap_open_company_registration', handleOpenCompanyReg);
  }, []);

  // Ensure Leaflet recalculates viewport dimensions immediately when toggling fullscreen map
  useEffect(() => {
    const t1 = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
    const t2 = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 260);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isMapFullScreen]);

  const activeOrg = useMemo(() => {
    return props.organizations?.find(o => o.id === activeOrgId) || null;
  }, [props.organizations, activeOrgId]);

  // Movable Map Tools Dropdown (identical to Map Planner design)
  const [isDashboardMapToolsOpen, setIsDashboardMapToolsOpen] = useState(false);
  const [dashboardMapToolsPos, setDashboardMapToolsPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = safeStorage.getItem('agrimap_dash_map_tools_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) return parsed;
      }
    } catch (e) {}
    return null;
  });
  const dashboardMapToolsRef = useRef<HTMLDivElement>(null);
  const dashboardMapToolsDragRef = useRef<{ startX: number; startY: number; startLeft: number; startTop: number } | null>(null);

  useEffect(() => {
    if (!isDashboardMapToolsOpen) return;
    const handleClickOutside = (e: MouseEvent | PointerEvent) => {
      if (dashboardMapToolsRef.current && !dashboardMapToolsRef.current.contains(e.target as Node)) {
        setIsDashboardMapToolsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, [isDashboardMapToolsOpen]);

  const handleDashboardMapToolsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const targetEl = e.currentTarget;
    const pointerId = e.pointerId;
    try { targetEl.setPointerCapture(pointerId); } catch {}
    const rect = dashboardMapToolsRef.current?.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = rect ? rect.left : 24;
    const startTop = rect ? rect.top : (window.innerHeight - 80);
    const toolsWidth = rect?.width || 220;
    let rafId: number | null = null;
    let latestPos: { x: number; y: number } | null = null;

    const onPointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault();
      const deltaX = moveEvt.clientX - startX;
      const deltaY = moveEvt.clientY - startY;
      const newLeft = Math.max(10, Math.min(window.innerWidth - toolsWidth - 10, startLeft + deltaX));
      const newTop = Math.max(10, Math.min(window.innerHeight - 70, startTop + deltaY));
      latestPos = { x: Math.round(newLeft), y: Math.round(newTop) };
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (latestPos) setDashboardMapToolsPos(latestPos);
        });
      }
    };

    const cleanup = (upEvt?: Event) => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      try { targetEl.releasePointerCapture((upEvt as PointerEvent)?.pointerId ?? pointerId); } catch {}
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      if (latestPos) {
        setDashboardMapToolsPos(latestPos);
        safeStorage.setItem('agrimap_dash_map_tools_pos', JSON.stringify(latestPos));
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  };

  // Right-click context menu state on Dashboard map
  const [dashboardContextMenu, setDashboardContextMenu] = useState<{
    x: number;
    y: number;
    coords?: { lat: number; lng: number };
    feature?: PlantationFeature;
  } | null>(null);

  // Work, Task & Note creation modal state
  const [isWorkTaskModalOpen, setIsWorkTaskModalOpen] = useState(false);
  const [workTaskModalCoords, setWorkTaskModalCoords] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [workTaskInitialMode, setWorkTaskInitialMode] = useState<'work' | 'task' | 'note'>('work');

  useEffect(() => {
    const handleOpenIntercom = () => setIsIntercomPopUpOpen(true);
    window.addEventListener('agrimap_open_intercom', handleOpenIntercom);
    return () => window.removeEventListener('agrimap_open_intercom', handleOpenIntercom);
  }, []);

  const getWidgetIcon = (type: string) => {
    switch (type) {
      case 'profile_verification': return <ShieldCheck size={14} className="text-amber-600" />;
      case 'onboarding_navigator': return <Sparkles size={14} className="text-indigo-600" />;
      case 'system_command_center': return <Sliders size={14} className="text-emerald-600" />;
      case 'ai_stream': return <Cpu size={14} className="text-violet-600" />;
      case 'choose_goal': return <Users size={14} className="text-indigo-600" />;
      case 'agronomy_quick': return <Sprout size={14} className="text-emerald-600" />;
      case 'tasks': return <Briefcase size={14} className="text-amber-600" />;
      case 'planner': return <Calendar size={14} className="text-blue-600" />;
      case 'weather': return <CloudRain size={14} className="text-sky-600" />;
      case 'hardware_labs': return <Cpu size={14} className="text-purple-600" />;
      case 'team_hubs': return <Video size={14} className="text-cyan-600" />;
      case 'field_summary': return <Grid size={14} className="text-emerald-600" />;
      case 'seedling_summary':
      case 'seedling_health':
      case 'seedling_stats': return <Sprout size={14} className="text-teal-600" />;
      case 'harvest_pulse': return <Tractor size={14} className="text-orange-600" />;
      case 'attendance': return <Users size={14} className="text-indigo-600" />;
      case 'market_feed': return <ShoppingBag size={14} className="text-blue-600" />;
      default: return <Sparkles size={14} className="text-slate-400" />;
    }
  };

  // AI Stream & Anomaly Engine State
  const [aiConfig, setAiConfig] = useState<AiAnalysisScheduleConfig>(() => getSavedAnalysisConfig());
  const [latestReport, setLatestReport] = useState<AiAnalysisReport | null>(() => {
    const stored = getStoredAnalysisReports();
    return stored.length > 0 ? stored[0] : null;
  });
  const [anomalies, setAnomalies] = useState<AiAnomalyAlert[]>(() => {
    const stored = getStoredAnalysisReports();
    return stored.length > 0 ? (stored[0].anomalies || []) : [];
  });
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiModalMode, setAiModalMode] = useState<AnalysisTriggerMode>('scheduled');
  const [aiModalModule, setAiModalModule] = useState<AnalysisModuleScope | undefined>(undefined);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const autoScheduledRunKeyRef = useRef<string | null>(null);

  // Live sync whenever Operational Analyzer & Anomalies (in AI Analyst or Modal) updates schedule or runs an audit
  useEffect(() => {
    const syncAiAnalysisState = () => {
      const freshConfig = getSavedAnalysisConfig();
      const stored = getStoredAnalysisReports();
      const freshLatest = stored.length > 0 ? stored[0] : null;
      setAiConfig(freshConfig);
      setLatestReport(freshLatest);
      if (freshLatest) {
        setAnomalies(freshLatest.anomalies || []);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.includes('agrimap_ai_analysis_')) {
        syncAiAnalysisState();
      }
    };

    window.addEventListener(AI_ANALYSIS_UPDATED_EVENT, syncAiAnalysisState);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(AI_ANALYSIS_UPDATED_EVENT, syncAiAnalysisState);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const executeDashboardAnalysis = async (triggerMode: AnalysisTriggerMode = 'on_demand') => {
    setIsAiLoading(true);
    try {
      const activeConfig = getSavedAnalysisConfig();
      const report = await runMultiModuleAiAnalysis({
        triggerMode,
        cadence: activeConfig.cadence,
        moduleCadences: activeConfig.moduleCadences,
        selectedModules: activeConfig.selectedModules,
        inventoryItems: props.inventoryItems,
        nutritionPlans: props.nutritionPlans,
        planExecutions: [],
        workAssignments: props.workAssignments,
        dailyLogs: props.dailyLogs,
        harvests: props.harvestEvents,
        accounts: props.accounts,
        plantationFeatures: props.plantationFeatures,
        language: language === 'ka' ? 'ka' : 'en'
      });
      setLatestReport(report);
      setAnomalies(report.anomalies || []);
      setAiConfig(getSavedAnalysisConfig());
    } catch (e) {
      console.error("AI Analysis refresh error:", e);
    } finally {
      setIsAiLoading(false);
    }
  };

  // Automatically execute scheduled analysis on Dashboard when configured schedule is due.
  // Deferred by 2.5s so initial Dashboard boot & touch/scroll interactivity are never blocked.
  useEffect(() => {
    if (!aiConfig.isEnabled || aiConfig.autoDisplayOnDashboard === false) return;
    if (isAiLoading) return;
    if (!isScheduledAnalysisDue(latestReport, aiConfig)) return;

    const runKey = `${aiConfig.cadence}|${(aiConfig.selectedModules || []).join(',')}|${latestReport?.id || 'initial'}`;
    if (autoScheduledRunKeyRef.current === runKey) return;

    const timer = setTimeout(() => {
      autoScheduledRunKeyRef.current = runKey;
      executeDashboardAnalysis('scheduled');
    }, 2500);

    return () => clearTimeout(timer);
  }, [
    aiConfig.isEnabled,
    aiConfig.autoDisplayOnDashboard,
    aiConfig.cadence,
    aiConfig.selectedModules,
    latestReport?.id,
    latestReport?.createdAt,
  ]);

  const handleOpenAiHub = (mode: AnalysisTriggerMode = 'scheduled', preselectedModule?: AnalysisModuleScope) => {
    const detected = detectCrossModuleAnomalies({
      inventoryItems: props.inventoryItems,
      nutritionPlans: props.nutritionPlans,
      planExecutions: [],
      workAssignments: props.workAssignments,
      dailyLogs: props.dailyLogs,
      harvests: props.harvestEvents,
      accounts: props.accounts,
      language: language === 'ka' ? 'ka' : 'en'
    });
    if (detected.length > 0 || !latestReport) {
      setAnomalies(detected);
    }
    setAiModalMode(mode);
    setAiModalModule(preselectedModule);
    setIsAiModalOpen(true);
  };

  const handleRefreshAnalysis = async () => {
    await executeDashboardAnalysis('on_demand');
  };


  const onboardingStatus = useMemo(
      () => getUserOnboardingStatus(props.currentUser, props.activeOrgId, props.organizations, props.memberships),
      [props.currentUser, props.activeOrgId, props.organizations, props.memberships]
  );

  const normalizedLayout = useMemo(() => normalizeDashboardLayout(dashboardLayout), [dashboardLayout]);

  const isWidgetEffectivelyVisible = (w: DashboardWidget): boolean => {
      if (w.manualVisibilityOverride) {
          return w.isVisible !== false;
      }
      // Auto-remove verification widget after profile verification (or verified + company registered)
      if (w.type === 'profile_verification') {
          if (onboardingStatus.isProfileVerified) return false;
          return w.isVisible !== false;
      }
      // Auto-remove Manage Profile / Onboarding widget after role is chosen (or verified + company registered)
      if (w.type === 'onboarding_navigator') {
          if (onboardingStatus.isRoleChosen || (onboardingStatus.isProfileVerified && onboardingStatus.isCompanyRegistered)) return false;
          return w.isVisible !== false;
      }
      return w.isVisible !== false;
  };

  const activeOrgObj = useMemo(
      () => (props.organizations || []).find((o: any) => o.id === props.activeOrgId) || null,
      [props.organizations, props.activeOrgId]
  );
  const effectiveRole = useMemo(
      () => resolveEffectiveRole(props.currentUser, activeOrgObj, props.memberships),
      [props.currentUser, activeOrgObj, props.memberships]
  );
  const rolePopupCaps = useMemo(
      () => getRolePopupCapabilities(effectiveRole, props.currentUser),
      [effectiveRole, props.currentUser]
  );
  const allowedRoleWidgets = useMemo(
      () => getRoleAllowedDashboardWidgets(effectiveRole),
      [effectiveRole]
  );
  const effectiveAllowedWidgets = useMemo<DashboardWidgetType[]>(() => {
      if (!props.personalOnly) return allowedRoleWidgets;
      const personalAllowed = new Set<DashboardWidgetType>([
          'profile_verification',
          'onboarding_navigator',
          'choose_goal',
          'weather',
          'daily_news',
          'tasks',
          'planner',
          'team_hubs',
          'market_feed',
          'crops_summary',
          'guest_stats'
      ]);
      return allowedRoleWidgets.filter(type => personalAllowed.has(type));
  }, [allowedRoleWidgets, props.personalOnly]);

  const [showInlineMap, setShowInlineMap] = useState(false);
  const canShowDashboardMap = showInlineMap && !props.personalOnly && effectiveRole !== 'Accountant' && !isWorkerRole(effectiveRole);
  const canToggleInlineMap = !props.personalOnly && effectiveRole !== 'Accountant' && !isWorkerRole(effectiveRole);
  const roleDisplayLabel = useMemo(() => getRoleLabelKa(effectiveRole, isKa), [effectiveRole, isKa]);

  const sortedWidgets = useMemo(() => {
      const allowedSet = new Set<string>(effectiveAllowedWidgets);
      return normalizedLayout
          .filter(w => {
              if (!allowedSet.has(w.type)) return false;
              if (w.type === 'ai_stream' && props.personalOnly) return false;
              return isWidgetEffectivelyVisible(w);
          })
          .sort((a, b) => a.order - b.order);
  }, [normalizedLayout, props.personalOnly, onboardingStatus, effectiveAllowedWidgets]);

  // Progressive widget hydration: paint the first 6 above-the-fold widgets immediately,
  // then mount the rest smoothly in small chunks so Tablet & PC never freeze on Dashboard load.
  const [renderedWidgetCount, setRenderedWidgetCount] = useState<number>(6);
  useEffect(() => {
      if (renderedWidgetCount >= sortedWidgets.length) return;
      let cancelled = false;
      const timer = setTimeout(() => {
          if (!cancelled) {
              setRenderedWidgetCount(prev => Math.min(sortedWidgets.length, prev + 6));
          }
      }, 90);
      return () => {
          cancelled = true;
          clearTimeout(timer);
      };
  }, [renderedWidgetCount, sortedWidgets.length]);

  const visibleWidgetsToRender = useMemo(
      () => (renderedWidgetCount >= sortedWidgets.length ? sortedWidgets : sortedWidgets.slice(0, renderedWidgetCount)),
      [sortedWidgets, renderedWidgetCount]
  );

  // Smooth pointer-based drag-and-drop state for dashboard widgets (works across mouse, touch & iframes)
  const [draggedWidgetId, setDraggedWidgetId] = useState<string | null>(null);
  const [dragOverWidgetId, setDragOverWidgetId] = useState<string | null>(null);
  const [dragDropPosition, setDragDropPosition] = useState<'before' | 'after' | null>(null);
  const [dragGhost, setDragGhost] = useState<{ x: number; y: number; title: string } | null>(null);

  const commitVisibleOrder = (reorderedVisible: DashboardWidget[]) => {
      const visibleIds = new Set(reorderedVisible.map(w => w.id));
      const hiddenWidgets = normalizedLayout
          .filter(w => !visibleIds.has(w.id))
          .sort((a, b) => a.order - b.order);
      const updatedLayout = [...reorderedVisible, ...hiddenWidgets].map((w, index) => ({
          ...w,
          order: index
      }));

      if (onSetDashboardLayout) {
          onSetDashboardLayout(updatedLayout);
      }
      saveDashboardLayout(updatedLayout, props.currentUser?.id);
  };

  const handleOpenWidgetModule = (widget: DashboardWidget) => {
      const navigate = (mode: string) => {
          if (props.onNavigateMode) {
              props.onNavigateMode(mode as any);
          } else {
              window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: mode }));
          }
      };

      switch (widget.type) {
          case 'profile_verification':
          case 'onboarding_navigator':
          case 'choose_goal':
              if (props.onOpenProfile) props.onOpenProfile();
              else navigate('profile');
              return;
          case 'system_command_center':
              if (props.onOpenHelp) props.onOpenHelp();
              else navigate('guide');
              return;
          case 'ai_stream':
              navigate('ai');
              return;
          case 'agronomy_quick':
          case 'seedling_summary':
          case 'seedling_health':
          case 'seedling_stats':
          case 'crops_summary':
              navigate('agronomy');
              return;
          case 'tasks':
              navigate('tasks');
              return;
          case 'planner':
              navigate('system');
              return;
          case 'weather':
          case 'hardware_labs':
              navigate('labs');
              return;
          case 'team_hubs':
          case 'daily_news':
              navigate('community');
              return;
          case 'field_summary':
              navigate('design');
              return;
          case 'harvest_pulse':
              navigate('harvesting');
              return;
          case 'attendance':
          case 'guest_stats':
              navigate('founders');
              return;
          case 'market_feed':
              navigate('marketplace');
              return;
          default:
              navigate('dashboard');
      }
  };

  const handlePointerDragStart = (e: React.PointerEvent, sourceWidget: DashboardWidget) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();

      const dragHandleEl = e.currentTarget as HTMLElement;
      const pointerId = e.pointerId;
      try {
          dragHandleEl.setPointerCapture(pointerId);
      } catch {
          // Ignore pointer capture errors
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const title = getWidgetTitle(sourceWidget.type, sourceWidget.title, t);
      const snapshotList = [...sortedWidgets];

      let isDragging = false;
      let latestTargetId: string | null = null;
      let latestPosition: 'before' | 'after' = 'before';
      let scrollRafId: number | null = null;
      let lastClientY = startY;

      const findScrollContainer = (): HTMLElement | null => {
          const el = document.getElementById(`dashboard-widget-${sourceWidget.id}`);
          let parent = el?.parentElement || null;
          while (parent) {
              const style = window.getComputedStyle(parent);
              if (/(auto|scroll)/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight) {
                  return parent;
              }
              parent = parent.parentElement;
          }
          return null;
      };

      const scrollContainer = findScrollContainer();

      const runAutoScroll = () => {
          if (!isDragging) return;
          const edge = 85;
          const vh = window.innerHeight;
          let delta = 0;
          if (lastClientY < edge) {
              delta = -Math.ceil(((edge - lastClientY) / edge) * 16);
          } else if (lastClientY > vh - edge) {
              delta = Math.ceil(((lastClientY - (vh - edge)) / edge) * 16);
          }
          if (delta !== 0) {
              if (scrollContainer) scrollContainer.scrollBy(0, delta);
              else window.scrollBy(0, delta);
          }
          scrollRafId = window.requestAnimationFrame(runAutoScroll);
      };

      const onPointerMove = (moveEv: PointerEvent) => {
          const dx = moveEv.clientX - startX;
          const dy = moveEv.clientY - startY;
          lastClientY = moveEv.clientY;

          if (!isDragging) {
              if (Math.hypot(dx, dy) < 4) return;
              isDragging = true;
              setDraggedWidgetId(sourceWidget.id);
              document.body.style.userSelect = 'none';
              document.body.style.cursor = 'grabbing';
              scrollRafId = window.requestAnimationFrame(runAutoScroll);
          }

          setDragGhost({ x: moveEv.clientX, y: moveEv.clientY, title });

          // Detect which dashboard widget card is currently under the pointer
          const els = document.elementsFromPoint(moveEv.clientX, moveEv.clientY);
          let foundCard: HTMLElement | null = null;
          for (const el of els) {
              const cardEl = (el as HTMLElement).closest?.('[data-dashboard-widget-id]') as HTMLElement | null;
              if (cardEl && cardEl.dataset.dashboardWidgetId && cardEl.dataset.dashboardWidgetId !== sourceWidget.id) {
                  foundCard = cardEl;
                  break;
              }
          }

          if (foundCard && foundCard.dataset.dashboardWidgetId) {
              const rect = foundCard.getBoundingClientRect();
              const parentWidth = foundCard.parentElement?.getBoundingClientRect().width || window.innerWidth;
              const isSideBySideCard = rect.width < parentWidth * 0.72;
              const isAfter = isSideBySideCard
                  ? moveEv.clientX > rect.left + rect.width * 0.5
                  : moveEv.clientY > rect.top + rect.height * 0.52;
              const nextPos: 'before' | 'after' = isAfter ? 'after' : 'before';
              latestTargetId = foundCard.dataset.dashboardWidgetId;
              latestPosition = nextPos;
              setDragOverWidgetId(latestTargetId);
              setDragDropPosition(nextPos);
          } else {
              latestTargetId = null;
              setDragOverWidgetId(null);
              setDragDropPosition(null);
          }
      };

      const cleanup = () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', cleanup);
          window.removeEventListener('pointercancel', cleanup);
          window.removeEventListener('blur', cleanup);
          try {
              dragHandleEl.releasePointerCapture(pointerId);
          } catch {
              // Ignore pointer release errors
          }
          if (scrollRafId !== null) window.cancelAnimationFrame(scrollRafId);
          document.body.style.userSelect = '';
          document.body.style.cursor = '';

          if (isDragging && latestTargetId && latestTargetId !== sourceWidget.id) {
              const currentList = [...snapshotList];
              const sourceIdx = currentList.findIndex(w => w.id === sourceWidget.id);
              if (sourceIdx !== -1) {
                  const [moved] = currentList.splice(sourceIdx, 1);
                  const targetIdx = currentList.findIndex(w => w.id === latestTargetId);
                  if (targetIdx !== -1) {
                      const insertIdx = latestPosition === 'after' ? targetIdx + 1 : targetIdx;
                      currentList.splice(insertIdx, 0, moved);
                      commitVisibleOrder(currentList);
                  }
              }
          }

          setDraggedWidgetId(null);
          setDragOverWidgetId(null);
          setDragDropPosition(null);
          setDragGhost(null);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
      window.addEventListener('blur', cleanup);
  };

  const handleMoveToTop = (id: string) => {
      const currentList = [...sortedWidgets];
      const idx = currentList.findIndex(w => w.id === id);
      if (idx <= 0) return;
      const [item] = currentList.splice(idx, 1);
      currentList.unshift(item);
      commitVisibleOrder(currentList);
  };

  const handleMoveStep = (id: string, direction: 'up' | 'down') => {
      const currentList = [...sortedWidgets];
      const idx = currentList.findIndex(w => w.id === id);
      if (idx === -1) return;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= currentList.length) return;

      const [item] = currentList.splice(idx, 1);
      currentList.splice(targetIdx, 0, item);
      commitVisibleOrder(currentList);
  };

  const handleToggleWidgetVisible = (id: string) => {
      let targetWidget: DashboardWidget | undefined;
      const updated = normalizedLayout.map(w => {
          if (w.id === id || w.type === id) {
              targetWidget = w;
              const currentlyShown = isWidgetEffectivelyVisible(w);
              return { ...w, isVisible: !currentlyShown, manualVisibilityOverride: true };
          }
          return w;
      });
      if (onSetDashboardLayout) {
          onSetDashboardLayout(updated);
      }
      saveDashboardLayout(updated, props.currentUser?.id);
      if (targetWidget) {
          const title = getWidgetTitle(targetWidget.type, targetWidget.title, t);
          const wasShown = isWidgetEffectivelyVisible(targetWidget);
          toast.success(
              wasShown
                  ? (isKa ? `ვიჯეტი "${title}" დაიმალა დაფიდან` : `"${title}" hidden from dashboard`)
                  : (isKa ? `ვიჯეტი "${title}" გამოჩნდა დაფაზე` : `"${title}" shown on dashboard`)
          );
      }
  };

  const handleUpdateDimensions = (id: string, colSpan?: 1 | 2 | 3, heightPx?: number | null) => {
      const updated = normalizedLayout.map(w => {
          if (w.id === id || w.type === id) {
              return {
                  ...w,
                  colSpan: colSpan !== undefined ? colSpan : w.colSpan,
                  heightPx: heightPx === null ? undefined : (heightPx !== undefined ? heightPx : w.heightPx)
              };
          }
          return w;
      });
      if (onSetDashboardLayout) {
          onSetDashboardLayout(updated);
      }
      saveDashboardLayout(updated, props.currentUser?.id);
  };

  const profileWidgetSharedProps = {
      currentUser: props.currentUser,
      activeOrgId: props.activeOrgId,
      plantationFeatures: props.plantationFeatures,
      organizations: props.organizations,
      memberships: props.memberships,
      employees: props.employees,
      inventoryItems: props.inventoryItems,
      harvestEvents: props.harvestEvents,
      accounts: props.accounts,
      workAssignments: props.workAssignments,
      nutritionPlans: props.nutritionPlans,
      listings: props.listings,
      onNavigateMode: (mode: any) => {
          if (props.onNavigateMode) {
              props.onNavigateMode(mode);
          } else if (mode === 'profile' && props.onOpenProfile) {
              props.onOpenProfile();
          } else if (mode === 'guide' && props.onOpenHelp) {
              props.onOpenHelp();
          } else {
              window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: mode }));
          }
      },
      onOpenProfile: () => {
          if (props.onOpenProfile) props.onOpenProfile();
          else if (props.onNavigateMode) props.onNavigateMode('profile');
          else window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'profile' }));
      },
      onOpenHelp: () => {
          if (props.onOpenHelp) props.onOpenHelp();
          else if (props.onNavigateMode) props.onNavigateMode('guide');
          else window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'guide' }));
      }
  };

  const renderWidget = (widget: DashboardWidget) => {
      switch (widget.type) {
          case 'profile_verification': return <ProfileVerificationWidget {...profileWidgetSharedProps} />;
          case 'onboarding_navigator': return <OnboardingNavigatorWidget {...profileWidgetSharedProps} />;
          case 'system_command_center': return <SystemCommandCenterWidget {...profileWidgetSharedProps} />;
          case 'ai_stream': return (
              <DashboardAiStream
                  anomalies={anomalies}
                  latestReport={latestReport}
                  config={aiConfig}
                  onOpenAiHub={handleOpenAiHub}
                  onRefreshAnalysis={handleRefreshAnalysis}
                  isLoading={isAiLoading}
                  workAssignments={props.workAssignments}
                  harvestEvents={props.harvestEvents}
                  harvestEntries={props.harvestEntries}
                  employees={props.employees}
                  allUsers={props.allUsers || props.users}
                  organizations={props.organizations}
                  forumPosts={props.forumPosts}
                  activeOrgId={props.activeOrgId}
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'choose_goal': return (
              <ChooseYourGoalWidget
                  currentUser={props.currentUser}
                  organizations={props.organizations}
                  discoverableOrganizations={props.discoverableOrganizations}
                  memberships={props.memberships}
                  onUpdateUser={props.onUpdateUser}
                  onAddOrg={props.onAddOrg}
                  onSwitchOrg={props.onSwitchOrg}
                  onNavigateMode={props.onNavigateMode}
                  onOpenProfile={props.onOpenProfile}
              />
          );
          case 'agronomy_quick': return (
              <AgronomyQuickAccessWidget
                  nutritionPlans={props.nutritionPlans}
                  crops={props.crops}
                  plantationFeatures={props.plantationFeatures}
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'tasks': return (
              <TasksQuickAccessWidget
                  workAssignments={props.workAssignments}
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'planner': return (
              <PlannerScheduleWidget
                  workAssignments={props.workAssignments}
                  alerts={props.alerts}
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'weather': return (
              <WeatherStationWidget
                  onNavigateMode={props.onNavigateMode}
                  plantationFeatures={props.plantationFeatures}
                  activeOrgId={props.activeOrgId}
              />
          );
          case 'hardware_labs': return (
              <HardwareLabsWidget
                  onNavigateMode={props.onNavigateMode}
                  organizationId={props.activeOrgId || undefined}
              />
          );
          case 'team_hubs': return (
              <TeamHubsWidget
                  employees={props.employees}
                  onOpenMeet={props.onOpenMeet}
                  onOpenIntercom={() => setIsIntercomPopUpOpen(true)}
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'field_summary': return (
              <FieldSummaryWidget 
                  features={props.plantationFeatures} 
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'seedling_summary':
          case 'seedling_health':
          case 'seedling_stats': return (
              <SeedlingSummaryWidget 
                  features={props.plantationFeatures} 
                  crops={props.crops}
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'harvest_pulse': return (
              <HarvestPulseWidget 
                  events={props.harvestEvents} 
                  harvestEntries={props.harvestEntries}
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'attendance': return (
              <StaffAttendanceWidget 
                  logs={props.dailyLogs} 
                  employees={props.employees} 
                  roles={props.roles}
                  workAssignments={props.workAssignments}
                  harvestEvents={props.harvestEvents}
                  harvestEntries={props.harvestEntries}
                  plantationFeatures={props.plantationFeatures}
                  onSetEmployees={props.onSetEmployees}
                  onSetDailyLogs={props.onSetDailyLogs} 
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'market_feed': return (
              <MarketFeedWidget 
                  listings={props.listings} 
                  onNavigateMode={props.onNavigateMode}
              />
          );
          case 'daily_news': return <DailyNewsWidget />;
          case 'guest_stats': return <GuestStatsWidget users={props.users} organizations={props.organizations} />;
          case 'crops_summary': return (
              <div className="bg-white dark:bg-[#14271F] p-6 rounded-[2.5rem] shadow-sm border border-[#DCE7E1] dark:border-[#244033] h-full flex flex-col">
                  <DashboardWidgetHeader
                      icon={<LeafIcon className="h-5 w-5" />}
                      title={t('dash.widget.crops_summary')}
                      subtitle={`${crops.length} ${isKa ? 'კულტურა' : 'crops'}`}
                      tone="emerald"
                      rightSlot={
                          <button
                              type="button"
                              onClick={() => setIsCropModalOpen(true)}
                              className="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold hover:bg-emerald-100 transition-all cursor-pointer"
                          >
                              {t('dash.crops.manage')}
                          </button>
                      }
                  />
                  <div className="space-y-3 overflow-y-auto flex-1 min-h-0 custom-scrollbar pr-2">
                      {crops.map(c => (
                          <div key={c.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                              <p className="text-sm font-black text-slate-800 uppercase mb-2">{c.name}</p>
                              <div className="flex flex-wrap gap-1.5">
                                  {c.varieties?.map(v => (
                                      <span key={v} className="px-2 py-1 bg-white text-slate-500 text-[8px] font-black rounded-lg border border-slate-100 uppercase">{v}</span>
                                  ))}
                              </div>
                          </div>
                      ))}
                      {crops.length === 0 && <p className="text-center py-10 text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('dash.crops.empty')}</p>}
                  </div>
              </div>
          );
          default: return (
              <div className="bg-white dark:bg-[#14271F] p-6 rounded-[2.5rem] border border-[#DCE7E1] dark:border-[#244033] shadow-sm h-full flex flex-col">
                  <DashboardWidgetHeader
                      icon={<LayoutGrid className="h-5 w-5" />}
                      title={widget.title || 'Widget'}
                      tone="slate"
                  />
                  <div className="flex-1 flex items-center justify-center text-xs font-medium text-slate-400 py-8">
                      {widget.title || 'Widget'}
                  </div>
              </div>
          );
      }
  };

  const handleOpenMapPlanner = () => {
    if (isMapFullScreen) {
      onSetIsMapFullScreen(false);
    }
    if (props.onNavigateMode) {
      props.onNavigateMode('design');
    } else {
      window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'design' }));
    }
  };

  const renderMapSection = () => (
    <div className={`w-full transition-all ${isMapFullScreen ? 'm-0 p-0' : 'my-4 md:my-6'}`}>
      <div
        className={`bg-white dark:bg-slate-900 transition-all ${
          isMapFullScreen
            ? 'fixed inset-0 z-[3500] w-screen h-[100dvh] rounded-none p-0 border-0'
            : 'relative w-full h-[480px] md:h-[620px] rounded-[2.5rem] shadow-sm p-1.5 md:p-2 border border-slate-100 dark:border-slate-800'
        }`}
      >
        <div className={`h-full w-full relative overflow-hidden ${isMapFullScreen ? 'rounded-none' : 'rounded-[2rem]'}`}>
          <MapComponent
            {...props}
            onFeatureDrawn={props.onFeatureDrawn as any}
            onMapContextMenu={(screenPoint, coords) => {
              setDashboardContextMenu({ ...screenPoint, coords });
            }}
            onContextMenuFeature={(feature, screenPoint, coords) => {
              setDashboardContextMenu({ ...screenPoint, coords, feature });
            }}
            onDeleteFeature={(ids) => {
              if (props.onDeleteFeature) {
                props.onDeleteFeature(ids);
              } else {
                window.dispatchEvent(new CustomEvent('agrimap_delete_features', { detail: { ids } }));
              }
            }}
          />

          {/* Live Online Agro Weather Overlay Badge on Dashboard Map — Desktop only & Role-Permitted */}
          {rolePopupCaps.canSeeFloatingWeatherBadge && (
            <div className="hidden lg:block absolute top-16 left-4 sm:top-16 sm:left-6 z-[2500]">
              <FloatingOnlineWeatherBadge
                plantationFeatures={props.plantationFeatures}
                activeOrgId={props.activeOrgId}
                isKa={isKa}
                storageKey="agrimap_dash_weather_pos"
                onFlyToCoords={(coords, name) => {
                  if (props.center) {
                    window.dispatchEvent(new CustomEvent('agrimap:fly-to-location', { detail: { center: coords, name } }));
                  }
                }}
              />
            </div>
          )}

          {/* Top-Right Map Quick Controls: Open Map Planner + Reliable Fullscreen Toggle */}
          <div
            data-smart-floating="self"
            className="absolute top-3.5 right-14 sm:right-16 z-[1100] flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={handleOpenMapPlanner}
              title={isKa ? 'რუკის დამგეგმავში გახსნა (Map Planner)' : 'Open in Map Planner'}
              className="h-9 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-lg border border-emerald-400/50 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Compass className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{isKa ? 'Map Planner' : 'Map Planner'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetIsMapFullScreen(!isMapFullScreen)}
              title={isMapFullScreen ? (isKa ? 'სრული ეკრანიდან გამოსვლა' : 'Exit Fullscreen') : (isKa ? 'რუკის გაშლა სრულ ეკრანზე' : 'Expand Map Fullscreen')}
              aria-label={isMapFullScreen ? (isKa ? 'სრული ეკრანიდან გამოსვლა' : 'Exit Fullscreen') : (isKa ? 'სრული ეკრანი' : 'Fullscreen')}
              className={`h-9 px-2.5 backdrop-blur-md rounded-xl shadow-lg border transition-all cursor-pointer active:scale-95 flex items-center gap-1.5 text-xs font-semibold ${
                isMapFullScreen
                  ? 'bg-slate-900/95 hover:bg-slate-800 text-white border-slate-700'
                  : 'bg-white/95 hover:bg-white text-slate-700 hover:text-emerald-700 border-slate-200/90'
              }`}
            >
              {isMapFullScreen ? (
                <>
                  <ArrowsPointingInIcon className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{isKa ? 'დახურვა' : 'Exit'}</span>
                </>
              ) : (
                <ArrowsPointingOutIcon className="w-4 h-4 shrink-0" />
              )}
            </button>
          </div>

          {/* Unified Movable Map Tools Dropdown — Role-gated */}
          {rolePopupCaps.canSeeMapToolsOnDashboard && (
          <div
            ref={dashboardMapToolsRef}
            style={dashboardMapToolsPos ? {
              position: 'fixed',
              left: `${dashboardMapToolsPos.x}px`,
              top: `${dashboardMapToolsPos.y}px`,
              zIndex: 3100
            } : undefined}
            className={`${dashboardMapToolsPos ? '' : 'absolute bottom-4 left-4 sm:left-6 z-[1050]'} pointer-events-auto flex items-center gap-1.5`}
          >
            {/* Drag Handle */}
            <div
              onPointerDown={handleDashboardMapToolsPointerDown}
              className="bg-slate-900/95 border border-slate-700/80 p-3 rounded-2xl cursor-grab active:cursor-grabbing hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shadow-2xl backdrop-blur-md shrink-0 flex items-center justify-center select-none touch-none min-w-[40px] min-h-[40px]"
              title={isKa ? "გადაათრიეთ რუკის ხელსაწყოების პანელი ეკრანზე" : "Hold and drag to move Map Tools anywhere on screen"}
            >
              <GripVerticalIcon size={16} />
            </div>

            {/* Dropdown Menu Popup & Trigger */}
            <div className="relative">
              {isDashboardMapToolsOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-72 bg-slate-950/95 backdrop-blur-xl border border-slate-700/80 shadow-2xl rounded-2xl p-2 flex flex-col gap-1.5 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150">
                  <div className="px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-between border-b border-slate-800/80 mb-0.5">
                    <span>{isKa ? "რუკის ხელსაწყოები" : "Map Tools & Controls"}</span>
                    <span className="text-[8px] font-mono text-emerald-400">{isKa ? "სწრაფი მენიუ" : "Quick Menu"}</span>
                  </div>

                  {/* 1. Open in Map Planner */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsDashboardMapToolsOpen(false);
                      if (props.onNavigateMode) props.onNavigateMode('design');
                      else window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'design' }));
                    }}
                    className="flex items-center justify-between w-full px-3 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-950/60 to-teal-950/60 hover:from-emerald-900/80 hover:to-teal-900/80 border border-emerald-500/30 text-white transition-all text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                        <Compass className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="leading-tight text-[11px] font-bold text-slate-100">{isKa ? 'რუკის დამგეგმავში გახსნა' : 'Open in Map Planner'}</span>
                        <span className="text-[9px] text-emerald-400/90 font-medium">{isKa ? 'საკადასტრო ნაკვეთები & GPS' : 'Cadastre & Drawing Tools'}</span>
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-400 opacity-70 group-hover:opacity-100 shrink-0" />
                  </button>

                  {/* 2. Plantation Crops Management */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsCropModalOpen(true);
                      setIsDashboardMapToolsOpen(false);
                    }}
                    className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-bold hover:bg-slate-800/80 text-slate-200 transition-all text-left group cursor-pointer border border-emerald-500/20 bg-emerald-950/20"
                  >
                    <div className="flex items-center gap-2">
                      <LeafIcon size={15} className="text-emerald-400 group-hover:scale-110 transition-transform shrink-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="leading-tight text-[11px] font-bold text-slate-100">{isKa ? 'კულტურების მართვა' : 'Crops Management'}</span>
                        <span className="text-[9px] text-emerald-400 font-semibold truncate max-w-[150px]">
                          {formatPlantationCrops(activeOrg?.plantationCrops || activeOrg?.crops, isKa)}
                        </span>
                      </div>
                    </div>
                    <PencilSquareIcon className="w-3.5 h-3.5 text-emerald-400 opacity-60 group-hover:opacity-100 shrink-0" />
                  </button>

                  {/* 3. Company Registration */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreateOrgModalOpen(true);
                      setIsDashboardMapToolsOpen(false);
                    }}
                    className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-bold hover:bg-slate-800/80 text-slate-200 transition-all text-left group cursor-pointer border border-blue-500/20 bg-blue-950/20"
                  >
                    <div className="flex items-center gap-2">
                      <BuildingStorefrontIcon className="w-3.5 h-3.5 text-blue-400 group-hover:scale-110 transition-transform shrink-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="leading-tight text-[11px] font-bold text-slate-100">{isKa ? 'კომპანიის რეგისტრაცია' : 'Company Registration'}</span>
                        <span className="text-[9px] text-blue-400 font-semibold truncate max-w-[150px]">
                          {activeOrg?.name || (isKa ? '+ რეგისტრაცია' : '+ Register')}
                        </span>
                      </div>
                    </div>
                    <PlusIcon size={13} className="text-blue-400 opacity-60 group-hover:opacity-100 shrink-0" />
                  </button>

                  {/* 4. Drone Mission Simulation */}
                  <button
                    type="button"
                    onClick={() => {
                      launchExternalModule({
                        moduleId: 'drone',
                        orgId: props.activeOrgId || 'personal',
                        userId: props.currentUser?.id || 'operator',
                        userName: props.currentUser?.name,
                        center: props.center || [41.7151, 44.8271],
                        plantationFeatures: props.plantationFeatures,
                        employees: props.employees,
                        machinery: props.machinery,
                      });
                      setIsDashboardMapToolsOpen(false);
                    }}
                    className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-bold hover:bg-slate-800/80 text-slate-200 transition-all text-left group cursor-pointer border border-indigo-500/20 bg-indigo-950/20"
                  >
                    <div className="flex items-center gap-2">
                      <Plane className="w-3.5 h-3.5 text-indigo-400 group-hover:scale-110 transition-transform shrink-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="leading-tight text-[11px] font-bold text-slate-100">{isKa ? 'დრონის სიმულაცია & ფრენა' : 'Drone Mission Simulation'}</span>
                        <span className="text-[9px] text-indigo-400 font-semibold truncate">{isKa ? '3D / 2D ავტონომიური მისია' : 'Autonomous drone flight'}</span>
                      </div>
                    </div>
                    <Sparkles size={13} className="text-indigo-400 opacity-60 group-hover:opacity-100 shrink-0" />
                  </button>

                  <div className="w-full h-[1px] bg-slate-800/80 my-0.5" />

                  {/* 5. Dashboard Map Position Selector */}
                  <div className="px-2 py-1 flex flex-col gap-1">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{isKa ? 'რუკის პოზიცია დაფაზე:' : 'Map Position on Dashboard:'}</span>
                    <div className="grid grid-cols-2 gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => { handleSetMapPosition('top'); setIsDashboardMapToolsOpen(false); }}
                        className={`px-2 py-1.5 rounded-lg font-bold text-left transition-colors cursor-pointer flex items-center justify-between ${mapPosition === 'top' ? 'bg-emerald-600 text-white' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}
                      >
                        <span>{isKa ? '1. თავში' : '1. Top'}</span>
                        {mapPosition === 'top' && <Check size={11} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => { handleSetMapPosition('with_profile'); setIsDashboardMapToolsOpen(false); }}
                        className={`px-2 py-1.5 rounded-lg font-bold text-left transition-colors cursor-pointer flex items-center justify-between ${mapPosition === 'with_profile' ? 'bg-emerald-600 text-white' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}
                      >
                        <span>{isKa ? '2. პროფილით' : '2. Profile'}</span>
                        {mapPosition === 'with_profile' && <Check size={11} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => { handleSetMapPosition('upper'); setIsDashboardMapToolsOpen(false); }}
                        className={`px-2 py-1.5 rounded-lg font-bold text-left transition-colors cursor-pointer flex items-center justify-between ${mapPosition === 'upper' ? 'bg-emerald-600 text-white' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}
                      >
                        <span>{isKa ? '3. ზემოთ' : '3. Upper'}</span>
                        {mapPosition === 'upper' && <Check size={11} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => { handleSetMapPosition('bottom'); setIsDashboardMapToolsOpen(false); }}
                        className={`px-2 py-1.5 rounded-lg font-bold text-left transition-colors cursor-pointer flex items-center justify-between ${mapPosition === 'bottom' ? 'bg-emerald-600 text-white' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}
                      >
                        <span>{isKa ? '4. ქვემოთ' : '4. Bottom'}</span>
                        {mapPosition === 'bottom' && <Check size={11} />}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Trigger Pill Button */}
              <button
                type="button"
                onClick={() => setIsDashboardMapToolsOpen(!isDashboardMapToolsOpen)}
                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-2xl font-black text-xs shadow-2xl backdrop-blur-md transition-all cursor-pointer select-none border ${
                  isDashboardMapToolsOpen
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-emerald-900/30'
                    : 'bg-slate-900/90 hover:bg-slate-900 text-slate-200 hover:text-white border-slate-700/80 hover:border-slate-600'
                }`}
              >
                <MapIcon size={14} className={isDashboardMapToolsOpen ? 'text-white' : 'text-emerald-400'} />
                <span className="uppercase tracking-wider">{isKa ? 'რუკის ხელსაწყოები' : 'Map Tools'}</span>
                <ChevronDownIcon size={14} className={`text-slate-400 transition-transform ${isDashboardMapToolsOpen ? 'rotate-180 text-white' : ''}`} />
              </button>
            </div>
          </div>
          )}
        </div>
      </div>


    </div>
  );
    
  return (
      <main className={`module-dashboard flower-of-life-bg flex-1 bg-[#f4f7f4] dark:bg-[#0b1913] overflow-y-auto overflow-x-hidden ${isMapFullScreen ? 'p-0' : 'p-4 md:p-6 lg:p-8'} safe-area-bottom`}>
        <div className={isMapFullScreen ? "h-full w-full" : "max-w-6xl mx-auto space-y-5 pb-20 lg:pb-8"}>
          {isMapFullScreen ? (
            renderMapSection()
          ) : (
            <>
            <div className="relative z-[1150] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm min-h-[168px] md:min-h-[196px] flex flex-col justify-end">
                {/* Sunset plantation photography with measured contrast scrim */}
                <div className="absolute inset-0 rounded-2xl overflow-hidden bg-gradient-to-br from-emerald-950 via-slate-900 to-amber-950 pointer-events-none">
                    <img
                      src="/src/assets/images/dashboard_sunset_plantation_1797859765150.jpg"
                      alt={isKa ? 'პლანტაცია მზის ჩასვლისას' : 'Plantation at sunset'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/55 to-slate-950/40" />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/15" />
                </div>

                <div className="relative z-10 p-5 md:p-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-medium text-amber-200/90">
                            <span>{roleDisplayLabel}</span>
                            {activeOrgObj?.name && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{activeOrgObj.name}</span>
                              </>
                            )}
                        </div>
                        <h2 className="mt-1 text-2xl md:text-3xl font-bold tracking-tight text-white text-balance">
                            {props.currentUser && !props.currentUser.isGuest
                              ? (isKa ? `გამარჯობა, ${props.currentUser.name?.split(' ')[0] || ''}` : `Welcome back, ${props.currentUser.name?.split(' ')[0] || ''}`)
                              : t('dash.title')}
                        </h2>
                        <p className="mt-1 text-xs md:text-sm text-slate-200/85">
                            {isKa ? 'თქვენი პერსონალური სამუშაო გარემო და პლანტაციის მიმოხილვა' : 'Your personal workspace and plantation overview'}
                        </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                        {canToggleInlineMap && (
                          <button
                            type="button"
                            onClick={() => setShowInlineMap(v => !v)}
                            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer ${
                              showInlineMap
                                ? 'bg-white/25 border-white/40 text-white'
                                : 'bg-slate-950/45 border-white/20 text-white/90 hover:bg-slate-950/65 hover:text-white'
                            }`}
                          >
                            <Compass className="w-4 h-4 shrink-0" />
                            <span>{showInlineMap ? (isKa ? 'რუკის დამალვა' : 'Hide Map') : (isKa ? 'რუკის ჩვენება' : 'Show Map')}</span>
                          </button>
                        )}

                        <div className="relative group/ws">
                            <button
                              type="button"
                              onClick={() => setIsManageModalOpen(true)}
                              aria-describedby="workspace-builder-tooltip"
                              className="min-h-[42px] px-4.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white border border-emerald-400/50 shadow-lg shadow-slate-950/40 text-xs font-bold tracking-wide flex items-center gap-2 transition-all cursor-pointer"
                            >
                              <LayoutGrid className="w-4 h-4 shrink-0" />
                              <span>Workspace</span>
                            </button>

                            <div
                              id="workspace-builder-tooltip"
                              role="tooltip"
                              className="pointer-events-none opacity-0 translate-y-1 group-hover/ws:opacity-100 group-hover/ws:translate-y-0 group-focus-within/ws:opacity-100 group-focus-within/ws:translate-y-0 transition-all duration-150 absolute right-0 top-full mt-2.5 w-72 sm:w-80 z-[1200] rounded-xl bg-slate-950/95 text-slate-100 border border-slate-700/80 shadow-2xl p-3.5 text-left backdrop-blur-md"
                            >
                              <p className="text-xs font-bold text-emerald-400">
                                {isKa ? 'შექმენი შენი სამუშაო გარემო' : 'Build Your Personal Workspace'}
                              </p>
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-200/90">
                                {isKa
                                  ? 'აქედან ქმნით და აწყობთ თქვენს პერსონალურ დაშბორდს — ჩართეთ ან გამორთეთ ვიჯეტები, შეცვალეთ ზომები და დაალაგეთ სამუშაო ბლოკები.'
                                  : 'Create and tailor your own workspace here — show or hide widgets, adjust card widths, and arrange your daily tools.'}
                              </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* AGRONOMIST MULTI-PLANTATION READ-ONLY OVERVIEW */}
            {effectiveRole === 'Agronomist' && (
              <AgronomistPlantationsOverviewWidget
                currentUser={props.currentUser}
                activeOrgId={props.activeOrgId}
                organizations={props.organizations || []}
                memberships={props.memberships || []}
                allPlantationFeatures={props.allPlantationFeatures || props.plantationFeatures || []}
                nutritionPlans={props.nutritionPlans || []}
                workAssignments={props.workAssignments || []}
                crops={props.crops || []}
                isKa={isKa}
                onSwitchOrg={props.onSwitchOrg}
                onNavigateMode={props.onNavigateMode}
              />
            )}

            {/* OPT-IN INLINE MAP */}
            {canShowDashboardMap && renderMapSection()}

            {sortedWidgets.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center flex flex-col items-center justify-center gap-3">
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                        {isKa ? 'დაფაზე ამჟამად არცერთი ვიჯეტი არ არის ჩართული' : 'No widgets are currently visible on your dashboard'}
                    </p>
                    <p className="text-xs text-slate-500 max-w-md">
                        {isKa
                            ? 'გახსენით სამუშაო სივრცის პარამეტრები და ჩართეთ თქვენთვის სასურველი ვიჯეტები.'
                            : 'Open Workspace Manager to enable the widgets you want on your dashboard.'}
                    </p>
                    <button
                        type="button"
                        onClick={() => setIsManageModalOpen(true)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                        {isKa ? 'სამუშაო სივრცის გახსნა' : 'Open Workspace Manager'}
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 grid-flow-row-dense gap-4 md:gap-5 items-start">
                    {visibleWidgetsToRender.map((widget, idx) => (
                        <DashboardWidgetCard
                            key={widget.id}
                            widget={widget}
                            widgetLabel={getWidgetTitle(widget.type, widget.title, t)}
                            canMoveUp={idx > 0}
                            canMoveDown={idx < sortedWidgets.length - 1}
                            onOpenWindow={(w) => setExpandedWidget(w)}
                            onOpenModule={handleOpenWidgetModule}
                            onUpdateDimensions={handleUpdateDimensions}
                            onMoveToTop={handleMoveToTop}
                            onMoveStep={handleMoveStep}
                            onHideWidget={handleToggleWidgetVisible}
                            onPointerDragStart={handlePointerDragStart}
                            isDragOver={dragOverWidgetId === widget.id}
                            dropPosition={dragOverWidgetId === widget.id ? dragDropPosition : null}
                            isDragged={draggedWidgetId === widget.id}
                        >
                            {renderWidget(widget)}
                        </DashboardWidgetCard>
                    ))}
                </div>
            )}

            {/* Floating cursor preview while dragging a widget via 6-dots handle */}
            {dragGhost && (
                <div
                    style={{
                        left: `${dragGhost.x + 14}px`,
                        top: `${dragGhost.y + 14}px`
                    }}
                    className="fixed z-[9999] pointer-events-none px-3.5 py-2 rounded-2xl bg-slate-900/95 text-white text-xs font-bold shadow-2xl border border-emerald-400/50 flex items-center gap-2 backdrop-blur-md"
                >
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="max-w-[220px] truncate">{dragGhost.title}</span>
                </div>
            )}
            </>
          )}
        </div>
        
        {/* Detached Movable Floating Map Window */}
        {!props.personalOnly && mapPosition === 'floating' && !isMapFullScreen && (
          <FloatingWidgetWindow
            isOpen={mapPosition === 'floating'}
            onClose={() => handleSetMapPosition('with_profile')}
            title={isKa ? "რუკის სამუშაო სივრცე (მოძრავი)" : "Live Map Workspace (Floating)"}
            icon={<Compass className="w-4 h-4 text-emerald-600" />}
            badge={isKa ? "ცოცხალი რუკა" : "Live Map"}
            initialWidth={960}
            initialHeight={620}
          >
            <div className="h-full w-full p-2 relative">
              {renderMapSection()}
            </div>
          </FloatingWidgetWindow>
        )}

        {/* Floating, Draggable & Live-Resizable Window for expanded widget */}
        {expandedWidget && (
            <FloatingWidgetWindow
                isOpen={!!expandedWidget}
                onClose={() => setExpandedWidget(null)}
                title={getWidgetTitle(expandedWidget.type, expandedWidget.title, t)}
                icon={getWidgetIcon(expandedWidget.type)}
                badge={t('dash.window.live_widget')}
                initialWidth={920}
                initialHeight={620}
            >
                <div className="p-2 sm:p-4 min-h-full flex flex-col">
                    {renderWidget(expandedWidget)}
                </div>
            </FloatingWidgetWindow>
        )}

        {/* Right-click Context Menu on Dashboard Map */}
        {dashboardContextMenu && (
          <MapCanvasContextMenu
            position={dashboardContextMenu}
            coordinates={dashboardContextMenu.coords}
            onClose={() => setDashboardContextMenu(null)}
            onOpenCropModal={() => setIsCropModalOpen(true)}
            onOpenCompanyRegistration={() => {
              window.dispatchEvent(new CustomEvent('agrimap_open_company_registration'));
            }}
            onOpenMapPlanner={() => {
              if (props.onNavigateMode) props.onNavigateMode('design');
              else window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'design' }));
            }}
            onAddWork={(coords) => {
              setWorkTaskModalCoords(coords);
              setWorkTaskInitialMode('work');
              setIsWorkTaskModalOpen(true);
            }}
            onAddTask={(coords) => {
              setWorkTaskModalCoords(coords);
              setWorkTaskInitialMode('task');
              setIsWorkTaskModalOpen(true);
            }}
            onAddNote={(coords) => {
              setWorkTaskModalCoords(coords);
              setWorkTaskInitialMode('note');
              setIsWorkTaskModalOpen(true);
            }}
            onOpenDroneSimulation={(coords) => {
              launchExternalModule({
                moduleId: 'drone',
                orgId: props.activeOrgId || 'personal',
                userId: props.currentUser?.id || 'operator',
                userName: props.currentUser?.name,
                center: coords ? [coords.lat, coords.lng] : (props.center || [41.7151, 44.8271]),
                plantationFeatures: props.plantationFeatures,
                employees: props.employees,
                machinery: props.machinery,
              });
            }}
            onOpenAiAnalysis={() => {
              handleOpenAiHub('on_demand', 'plantation');
            }}
            activeOrgName={props.organizations?.find(o => o.id === props.activeOrgId)?.name}
          />
        )}

        {/* Map Work, Task & Note Creation Modal */}
        {isWorkTaskModalOpen && (
          <MapWorkTaskModal
            isOpen={isWorkTaskModalOpen}
            onClose={() => setIsWorkTaskModalOpen(false)}
            coordinates={workTaskModalCoords}
            initialMode={workTaskInitialMode}
            employees={props.employees || []}
            sectors={props.plantationFeatures?.filter(f => f.type === 'area') || []}
            crops={props.crops || []}
            onSaveWork={(work) => {
              if (props.onSaveWork) {
                props.onSaveWork(work);
              } else {
                window.dispatchEvent(new CustomEvent('agrimap_add_work_assignment', { detail: work }));
              }
              if (props.onFeatureDrawn && workTaskModalCoords && work.createMapMarker !== false) {
                props.onFeatureDrawn(
                  'checkpoint',
                  [workTaskModalCoords.lat, workTaskModalCoords.lng],
                  undefined,
                  {
                    id: work.linkedFeatureId || `work-marker-${Date.now()}`,
                    name: work.workName,
                    monitoringType: 'work',
                    taskType: work.taskType,
                    source: 'tasks',
                    status: 'pending',
                    priority: (work as any).priority || 'medium',
                    color: (work as any).color || '#f59e0b',
                    customColor: (work as any).color || '#f59e0b',
                    notes: work.notes || `${work.taskType} work assignment`,
                    organizationId: props.activeOrgId || 'personal',
                  }
                );
              }
              toast.success(isKa ? "სამუშაო დამატებულია და მონიშნულია რუკაზე!" : "Work assignment added & pinned to map!");
            }}
            onSaveTask={(task) => {
              if (props.onSaveTask) {
                props.onSaveTask(task);
              } else {
                window.dispatchEvent(new CustomEvent('agrimap_add_task', { detail: task }));
              }
              if (props.onFeatureDrawn && workTaskModalCoords && task.createMapMarker !== false) {
                props.onFeatureDrawn(
                  'checkpoint',
                  [workTaskModalCoords.lat, workTaskModalCoords.lng],
                  undefined,
                  {
                    id: task.linkedFeatureId || `task-marker-${Date.now()}`,
                    name: task.workName || task.title,
                    monitoringType: 'task',
                    source: 'planner',
                    status: 'pending',
                    priority: (task as any).priority || 'medium',
                    color: (task as any).color || '#f59e0b',
                    customColor: (task as any).color || '#f59e0b',
                    notes: task.notes || 'Planner task checkpoint',
                    organizationId: props.activeOrgId || 'personal',
                  }
                );
              }
              toast.success(isKa ? "დავალება დამატებულია დამგეგმავში და რუკაზე!" : "Task added to Planner & pinned to map!");
            }}
            onSaveNote={(note) => {
              if (props.onSaveNote) {
                props.onSaveNote(note);
              } else {
                window.dispatchEvent(new CustomEvent('agrimap_add_note', { detail: note }));
              }
              if (props.onFeatureDrawn && workTaskModalCoords && note.createMapMarker !== false) {
                props.onFeatureDrawn(
                  'note',
                  [workTaskModalCoords.lat, workTaskModalCoords.lng],
                  undefined,
                  {
                    id: note.linkedFeatureId || `note-marker-${Date.now()}`,
                    name: note.title,
                    monitoringType: 'note',
                    source: 'planner',
                    status: 'pending',
                    priority: (note as any).priority || 'medium',
                    color: (note as any).color || '#10b981',
                    customColor: (note as any).color || '#10b981',
                    notes: note.content,
                    organizationId: props.activeOrgId || 'personal',
                  }
                );
              }
              toast.success(isKa ? "შენიშვნა დამატებულია და დასმულია რუკაზე!" : "Field note created & pinned to map!");
            }}
            isKa={isKa}
          />
        )}

        {isManageModalOpen && (
          <WidgetManagerModal 
              isOpen={isManageModalOpen} 
              onClose={() => setIsManageModalOpen(false)} 
              layout={dashboardLayout} 
              onUpdate={onSetDashboardLayout} 
              userId={props.currentUser?.id}
              mapPosition={mapPosition}
              onUpdateMapPosition={handleSetMapPosition}
              onboardingStatus={onboardingStatus}
              allowedWidgetTypes={effectiveAllowedWidgets}
          />
        )}

        {isCropModalOpen && activeOrgId && (
            <CropManagementModal 
                isOpen={isCropModalOpen}
                onClose={() => setIsCropModalOpen(false)}
                crops={crops}
                organizationId={activeOrgId}
            />
        )}

        {isAiModalOpen && (
          <React.Suspense fallback={null}>
          <AiCrossModuleAnalysisModal
              isOpen={isAiModalOpen}
              onClose={() => setIsAiModalOpen(false)}
              initialMode={aiModalMode}
              preselectedModule={aiModalModule}
              inventoryItems={props.inventoryItems}
              nutritionPlans={props.nutritionPlans}
              planExecutions={[]}
              workAssignments={props.workAssignments}
              dailyLogs={props.dailyLogs}
              harvestEvents={props.harvestEvents}
              accounts={props.accounts}
              plantationFeatures={props.plantationFeatures}
              config={aiConfig}
              onUpdateConfig={setAiConfig}
              onAnalysisCompleted={(report) => {
                  setLatestReport(report);
                  setAnomalies(report.anomalies || []);
                  setAiConfig(getSavedAnalysisConfig());
              }}
          />
          </React.Suspense>
        )}

        {isIntercomPopUpOpen && rolePopupCaps.canSeeIntercomPopup && (
          <IntercomPopUpModal
              isOpen={isIntercomPopUpOpen}
              onClose={() => setIsIntercomPopUpOpen(false)}
              currentUser={props.currentUser || null}
              forumPosts={props.forumPosts || []}
              onAddPost={props.onAddPost || (() => {})}
              onAddReply={props.onAddReply}
              onUpdatePost={props.onUpdatePost || (() => {})}
              allUsers={props.allUsers || props.users || []}
              memberships={props.memberships || []}
              onSetMemberships={props.onSetMemberships}
              activeOrgId={props.activeOrgId}
              employees={props.employees}
              onSetEmployees={props.onSetEmployees}
              users={props.users || []}
              onSetUsers={props.onSetUsers}
              roles={props.roles || []}
              plantationFeatures={props.plantationFeatures}
              organizations={props.organizations || []}
              mapProps={props}
          />
        )}

        {isCreateOrgModalOpen && (
          <CreateOrganizationModal
              isOpen={isCreateOrgModalOpen}
              onClose={() => setIsCreateOrgModalOpen(false)}
              user={props.currentUser}
              organizations={props.organizations}
              memberships={props.memberships}
              onAddOrg={props.onAddOrg}
              onSwitchOrg={props.onSwitchOrg}
              onUpdateUser={props.onUpdateUser}
              onStartMapRegistration={(regData) => {
                  setIsCreateOrgModalOpen(false);
                  window.dispatchEvent(new CustomEvent('agrimap_start_map_registration', { detail: regData }));
              }}
          />
        )}
        
        <style>{`
            .custom-scrollbar::-webkit-scrollbar { width: 4px; }
            .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
            .custom-scrollbar::-webkit-scrollbar-thumb { background: #e2e8f0; border-radius: 10px; }
            .animate-slide-up { animation: slide-up 0.5s ease-out forwards; }
            @keyframes slide-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
            @keyframes agrimap-blink-ring {
                0%, 100% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.55), 0 12px 24px -8px rgba(244, 63, 94, 0.22); border-color: #f59e0b; }
                50% { box-shadow: 0 0 0 7px rgba(244, 63, 94, 0.25), 0 12px 28px -6px rgba(245, 158, 11, 0.35); border-color: #f43f5e; }
            }
            .agrimap-blink-alert {
                animation: agrimap-blink-ring 1.5s ease-in-out infinite;
            }
        `}</style>
      </main>
  );
};

export default React.memo(Dashboard);
