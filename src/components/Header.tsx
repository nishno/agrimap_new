import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  canUseDraftPlanner,
  canUseManagementTools,
  type User,
  type LocalServerConfig,
  type AppMode,
  type Organization,
  type Membership
} from '../types';
import {
  BellIcon,
  FolderIcon,
  SaveIcon,
  NetworkIcon,
  CloudIcon,
  HomeIcon,
  AcademicCapIcon,
  PencilIcon,
  BriefcaseIcon,
  ArchiveBoxIcon,
  RectangleStackIcon,
  BanknotesIcon,
  BeakerIcon,
  BuildingStorefrontIcon,
  ShieldCheckIcon,
  ChatBubbleLeftRightIcon
} from './Icons';
import { useLanguage } from '../contexts/LanguageContext';
import { useAppTheme } from '../contexts/ThemeContext';
import { useRuntimeConfig } from '../contexts/RuntimeConfigContext';
import {
  ChevronDown,
  ChevronRight,
  Check,
  BookOpen,
  Search,
  Sparkles,
  ArrowLeft,
  Menu,
  LayoutGrid,
  X,
  Sun,
  Moon,
  Globe,
  LogOut,
  LogIn,
  UserPlus,
  MessageSquare,
  StickyNote,
  Wrench,
  Cpu,
  Database,
  User as UserIcon,
  Building2,
  FileText,
  Mic,
  Crown,
  Bot,
  Leaf,
  Video,
  WifiOff,
  CornerDownRight,
  CornerUpLeft,
  Coins,
  Wallet,
  SlidersHorizontal,
  Shield
} from 'lucide-react';
import { getEffectiveUserAiQuota, isUnlimitedPrivilegeUser } from '../services/geminiService';
import { AGRIMAP_LOGO_URL, AgriMapAppIcon, AgriMapLogo } from './common/SacredGeometryVisuals';

interface HeaderProps {
  currentUser: User | null;
  onRegister: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onOpenProjects: () => void;
  onSaveProject: () => void;
  activeOrgName?: string;
  currentUserRole?: string;
  onOpenTicketManager: () => void;
  onOpenProfile: () => void;
  onOpenNotifications: () => void;
  notificationsCount: number;
  isManualOffline?: boolean;
  onToggleOffline?: () => void;
  isCloudQuotaExceeded?: boolean;
  onOpenLocalServerConfig?: () => void;
  localServerConfig?: LocalServerConfig;
  onPushToCloud?: () => Promise<void>;
  pendingSyncCount?: number;
  onOpenDataAuditor: () => void;
  onOpenHomepage?: () => void;
  onOpenHelp?: () => void;
  onOpenChat?: () => void;
  onOpenMeet?: () => void;
  onOpenAssistant?: () => void;
  onOpenNotes?: () => void;
  notesCount?: number;
  onOpenThemeStudio?: () => void;
  onOpenGlobalSearch?: (initialQuery?: string) => void;
  onOpenAiTopUp?: () => void;
  canGoBack?: boolean;
  previousScreenLabel?: string;
  onGoBack?: () => void;
  activeModuleTitle?: string;
  appMode?: AppMode;
  onSetAppMode?: (mode: AppMode) => void;
  checkPermission?: (mode: AppMode) => boolean;
  activeOrg?: Organization | null;
  memberships?: Membership[];
  canSeeTechnicalSettings?: boolean;
  onOpenTechnicalMode?: (mode: AppMode) => void;
  onOpenGodAi?: () => void;
  onOpenGoogleHub?: () => void;
  onOpenAiDiagnostics?: () => void;
  onOpenFeedbackAgent?: () => void;
  canSeeGodAi?: boolean;
  isCornerDockPinned?: boolean;
  onToggleCornerDock?: () => void;
}

interface HeaderModuleNavItem {
  mode: AppMode;
  icon: React.ReactNode;
  label: React.ReactNode;
}

const Header: React.FC<HeaderProps> = ({
  currentUser,
  onRegister,
  onLogin,
  onLogout,
  onOpenProjects,
  onSaveProject,
  activeOrgName,
  onOpenTicketManager,
  onOpenProfile,
  currentUserRole,
  onOpenNotifications,
  notificationsCount,
  isManualOffline,
  onToggleOffline,
  isCloudQuotaExceeded = false,
  onOpenLocalServerConfig,
  localServerConfig,
  onPushToCloud,
  pendingSyncCount = 0,
  onOpenDataAuditor,
  onOpenHomepage,
  onOpenHelp,
  onOpenChat,
  onOpenMeet,
  onOpenAssistant,
  onOpenNotes,
  notesCount = 0,
  onOpenThemeStudio,
  onOpenGlobalSearch,
  onOpenAiTopUp,
  canGoBack = false,
  previousScreenLabel,
  onGoBack,
  activeModuleTitle,
  appMode = 'dashboard',
  onSetAppMode,
  checkPermission,
  activeOrg = null,
  memberships = [],
  canSeeTechnicalSettings = false,
  onOpenTechnicalMode,
  onOpenGodAi,
  onOpenGoogleHub,
  onOpenAiDiagnostics,
  onOpenFeedbackAgent,
  canSeeGodAi = false,
  isCornerDockPinned = false,
  onToggleCornerDock
}) => {
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isAssistantHubOpen, setIsAssistantHubOpen] = useState(false);
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [isModuleMenuOpen, setIsModuleMenuOpen] = useState(false);
  const [isTechSectionOpen, setIsTechSectionOpen] = useState(false);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const assistantHubRef = useRef<HTMLDivElement>(null);
  const quickMenuRef = useRef<HTMLDivElement>(null);
  const moduleMenuDesktopRef = useRef<HTMLDivElement>(null);
  const moduleMenuMobileRef = useRef<HTMLDivElement>(null);

  const { t, language, setLanguage, setCurrency } = useLanguage();
  const { isDark } = useAppTheme();
  const { isMenuVisible, getMenuOrderIndex, getUiText } = useRuntimeConfig();
  const isKa = language === 'ka';

  const hasManagementTools = canUseManagementTools(currentUser, activeOrg?.id ?? null, memberships);
  const isDraftPlannerUser = canUseDraftPlanner(currentUser, memberships);

  const moduleSections = useMemo(() => {
    const allow = (mode: AppMode) => (checkPermission ? checkPermission(mode) : true);
    const applyOverrides = (items: HeaderModuleNavItem[]): HeaderModuleNavItem[] =>
      items
        .filter(item => isMenuVisible(item.mode))
        .map(item => {
          const overrideLabel = getUiText(`nav.${item.mode}`, '');
          return overrideLabel ? { ...item, label: overrideLabel } : item;
        })
        .sort((a, b) => getMenuOrderIndex(a.mode) - getMenuOrderIndex(b.mode));

    const aiLabel = isKa ? (
      <>
        <span translate="no" className="notranslate">AI</span> აგრონომი
      </>
    ) : (
      t('nav.ai_analyst')
    );

    const coreRaw: HeaderModuleNavItem[] = hasManagementTools
      ? [
          { mode: 'dashboard', icon: <HomeIcon className="w-4 h-4" />, label: isKa ? 'მთავარი' : t('nav.dashboard') },
          { mode: 'ai', icon: <AcademicCapIcon className="w-4 h-4" />, label: aiLabel },
          { mode: 'community', icon: <ChatBubbleLeftRightIcon className="w-4 h-4" />, label: isKa ? 'კომუნიკატორი' : t('nav.communicator') },
          { mode: 'marketplace', icon: <BuildingStorefrontIcon className="w-4 h-4" />, label: isKa ? 'მარკეტი' : t('nav.market') },
          ...(currentUser && !currentUser.isGuest
            ? [{ mode: 'my_work' as AppMode, icon: <Wallet className="w-4 h-4" />, label: isKa ? 'ჩემი საქმე' : 'My Work' }]
            : [])
        ]
      : [
          { mode: 'dashboard', icon: <HomeIcon className="w-4 h-4" />, label: isKa ? 'მთავარი' : t('nav.dashboard') },
          ...(currentUser && !currentUser.isGuest
            ? [{ mode: 'my_work' as AppMode, icon: <Wallet className="w-4 h-4" />, label: isKa ? 'ჩემი საქმე' : 'My Work' }]
            : []),
          { mode: 'community', icon: <ChatBubbleLeftRightIcon className="w-4 h-4" />, label: isKa ? 'კომუნიკატორი' : 'Communicator' },
          { mode: 'ai', icon: <AcademicCapIcon className="w-4 h-4" />, label: aiLabel },
          { mode: 'marketplace', icon: <BuildingStorefrontIcon className="w-4 h-4" />, label: isKa ? 'მარკეტი' : t('nav.market') },
          ...(isDraftPlannerUser
            ? [{ mode: 'design' as AppMode, icon: <PencilIcon className="w-4 h-4" />, label: isKa ? 'რუკა' : 'Map Planner' }]
            : [])
        ];

    const opsRaw: HeaderModuleNavItem[] = [
      { mode: 'design', icon: <PencilIcon className="w-4 h-4" />, label: isKa ? 'რუკა' : t('nav.map_planner') },
      { mode: 'agronomy', icon: <BeakerIcon className="w-4 h-4" />, label: isKa ? 'აგრონომია' : t('nav.agronomy') },
      { mode: 'tasks', icon: <BellIcon className="w-4 h-4" />, label: isKa ? 'დავალებები' : t('nav.tasks') },
      { mode: 'harvesting', icon: <ArchiveBoxIcon className="w-4 h-4" />, label: isKa ? 'მოსავალი' : t('nav.harvest') },
      { mode: 'stock', icon: <RectangleStackIcon className="w-4 h-4" />, label: isKa ? 'საწყობი' : t('nav.stock') },
      { mode: 'accounting', icon: <BanknotesIcon className="w-4 h-4" />, label: isKa ? 'ბუღალტერია' : t('nav.accounts') },
      { mode: 'system', icon: <BriefcaseIcon className="w-4 h-4" />, label: isKa ? 'ველი' : t('nav.field_manager') },
      { mode: 'founders', icon: <ShieldCheckIcon className="w-4 h-4" />, label: isKa ? 'კომპანია' : t('nav.founders') }
    ];

    const toolsRaw: HeaderModuleNavItem[] = [
      { mode: 'tools', icon: <Wrench className="w-4 h-4" />, label: isKa ? 'ხელსაწყოები' : 'Tools' },
      { mode: 'labs', icon: <Cpu className="w-4 h-4" />, label: isKa ? 'ლაბორატორია' : 'Hardware Labs' },
      { mode: 'personalization', icon: <SlidersHorizontal className="w-4 h-4" />, label: isKa ? 'თემები' : 'Personalization' },
      { mode: 'logs', icon: <FileText className="w-4 h-4" />, label: isKa ? 'ლოგები' : 'System Logs' },
      { mode: 'admin', icon: <Shield className="w-4 h-4" />, label: isKa ? 'ადმინი' : 'Super Admin' },
      { mode: 'guide', icon: <BookOpen className="w-4 h-4" />, label: isKa ? 'გზამკვლევი' : 'Help & Guide' }
    ];

    const visibleCore = applyOverrides(coreRaw.filter(item => allow(item.mode)));
    const coreModes = new Set(visibleCore.map(i => i.mode));
    const visibleOps = applyOverrides(opsRaw.filter(item => !coreModes.has(item.mode) && allow(item.mode)));
    const usedModes = new Set([...coreModes, ...visibleOps.map(i => i.mode)]);
    const visibleTools = applyOverrides(toolsRaw.filter(item => !usedModes.has(item.mode) && allow(item.mode)));

    return [
      { key: 'workspace', title: isKa ? 'ძირითადი' : 'Workspace', items: visibleCore },
      { key: 'operations', title: isKa ? 'ოპერაციები' : 'Operations', items: visibleOps },
      { key: 'tools', title: isKa ? 'ინსტრუმენტები' : 'Tools', items: visibleTools }
    ].filter(section => section.items.length > 0);
  }, [
    checkPermission,
    isMenuVisible,
    getMenuOrderIndex,
    getUiText,
    hasManagementTools,
    isDraftPlannerUser,
    currentUser,
    isKa,
    t
  ]);

  const handleSelectModule = (mode: AppMode) => {
    setIsModuleMenuOpen(false);
    if (onSetAppMode) {
      onSetAppMode(mode);
    } else {
      window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: mode }));
    }
  };

  const isModuleModeActive = (mode: AppMode) => {
    if (mode === 'my_work') return appMode === 'my_work' || appMode === 'profile';
    if (mode === 'founders') return appMode === 'founders' || appMode === 'invitations';
    return appMode === mode;
  };

  const aiQuota = getEffectiveUserAiQuota(currentUser);
  const dailyFreeLeft = Math.max(0, (aiQuota.dailyFreeLimit ?? 0) - (aiQuota.dailyFreeUsed ?? 0));
  const subLeft = Math.max(0, aiQuota.subscriptionCreditsRemaining ?? 0);
  const paidLeft = Math.max(0, aiQuota.aiCreditsBalance ?? 0);
  const totalAvailableTokens = dailyFreeLeft + subLeft + paidLeft;
  const isUnlimited = isUnlimitedPrivilegeUser(currentUser);
  const isGuest = !currentUser || Boolean(currentUser.isGuest);

  const showTechnicalTools =
    canSeeTechnicalSettings ||
    Boolean(currentUser?.roles?.some(r => r === 'Founder' || r === 'Co-Founder' || r === 'Admin' || r === 'ROOT_SUPER_ADMIN'));

  const handleSyncClick = async () => {
    if (!onPushToCloud || isSyncing) return;
    setIsSyncing(true);
    try {
      await onPushToCloud();
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    setIsModuleMenuOpen(false);
  }, [activeModuleTitle, appMode]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
      if (assistantHubRef.current && !assistantHubRef.current.contains(event.target as Node)) {
        setIsAssistantHubOpen(false);
      }
      if (quickMenuRef.current && !quickMenuRef.current.contains(event.target as Node)) {
        setIsQuickMenuOpen(false);
      }
      const clickedInsideDesktopMod = moduleMenuDesktopRef.current?.contains(event.target as Node);
      const clickedInsideMobileMod = moduleMenuMobileRef.current?.contains(event.target as Node);
      if (!clickedInsideDesktopMod && !clickedInsideMobileMod) {
        setIsModuleMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false);
        setIsAssistantHubOpen(false);
        setIsQuickMenuOpen(false);
        setIsModuleMenuOpen(false);
        setIsMobileSheetOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const toggleLanguage = () => {
    const newLang = language === 'en' ? 'ka' : 'en';
    setIsModuleMenuOpen(false);
    setIsQuickMenuOpen(false);
    setIsAccountMenuOpen(false);
    setIsMobileSheetOpen(false);
    setLanguage(newLang);
  };

  const userInitial = (currentUser?.name || currentUser?.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <>
      {/* =================================================================== */}
      {/* COMPACT 52PX MOBILE TOP BAR (< lg) — Strictly <= 15% sticky budget  */}
      {/* =================================================================== */}
      <header
        className={`lg:hidden relative flex-shrink-0 h-[56px] sm:h-[60px] flex items-center justify-between px-2.5 sm:px-4 z-[2400] border-b gap-2 transition-colors ${
          isDark
            ? 'bg-slate-950 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 h-full">
          {canGoBack && onGoBack ? (
            <button
              type="button"
              onClick={onGoBack}
              className={`w-9 h-9 min-h-0 -ml-1 flex items-center justify-center rounded-xl shrink-0 cursor-pointer active:scale-95 ${
                isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
              }`}
              aria-label={isKa ? 'უკან' : 'Back'}
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenHomepage}
              translate="no"
              className="notranslate min-h-0 h-9 px-1 inline-flex items-center gap-1.5 font-extrabold text-[#113b22] dark:text-[#e8f4ed] text-sm tracking-tight shrink-0 cursor-pointer whitespace-nowrap rounded-lg hover:bg-emerald-50/60 dark:hover:bg-slate-800/70 transition-colors"
            >
              <AgriMapAppIcon sizeClass="w-7 h-7 sm:w-8 sm:h-8" roundedClass="rounded-lg" />
              <span translate="no" className="notranslate text-[14px] sm:text-[15px] leading-none">
                Agri<span className="text-[#c58f2b] dark:text-[#eab308]">Map</span>
              </span>
            </button>
          )}

          <span
            className={`hidden sm:block h-5 w-px shrink-0 ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}
            aria-hidden="true"
          />

          {/* Side-by-side crisp buttons beside AgriMap: Module Menu Dropdown + Company Switcher */}
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <div className="relative min-w-0 shrink" ref={moduleMenuMobileRef}>
              {moduleSections.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setIsModuleMenuOpen(v => !v)}
                  aria-expanded={isModuleMenuOpen}
                  title={isKa ? 'მოდულების მენიუ' : 'Modules menu'}
                  className={`h-9 px-2 sm:px-2.5 rounded-lg border inline-flex items-center gap-1.5 max-w-full text-left cursor-pointer transition-colors ${
                    isModuleMenuOpen
                      ? isDark
                        ? 'bg-[#1B352B] border-[#34D399] text-white'
                        : 'bg-emerald-50 border-emerald-500 text-emerald-900'
                      : isDark
                        ? 'bg-[#152921] border-[#264638] text-[#EFF7F3] hover:border-[#34D399]'
                        : 'bg-[#F4F7F5] border-[#D6E3DC] text-[#14261E] hover:border-emerald-500'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-semibold truncate max-w-[92px] sm:max-w-[165px] leading-tight">
                    {activeModuleTitle || (isKa ? 'მენიუ' : 'Menu')}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 opacity-75 transition-transform duration-150 ${
                      isModuleMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              ) : (
                <span className="text-xs sm:text-sm font-bold truncate leading-tight px-1">
                  {activeModuleTitle || ''}
                </span>
              )}

              {moduleSections.length > 0 && isModuleMenuOpen && (
                <div
                  className={`absolute left-0 top-full mt-2 w-72 max-w-[85vw] rounded-2xl border shadow-2xl p-1.5 z-[2700] ${
                    isDark
                      ? 'bg-[#11231B] border-[#264638] text-[#ECF4F0]'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className={`px-2.5 py-1.5 mb-1 border-b ${isDark ? 'border-[#234033]' : 'border-slate-100'}`}>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-[#8CA89A] truncate">
                      {isKa ? 'მოდულები' : 'Modules'}
                    </span>
                  </div>
                  <div className="max-h-[62vh] overflow-y-auto space-y-2 py-0.5">
                    {moduleSections.map(section => (
                      <div key={section.key}>
                        <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#7DA08E]">
                          {section.title}
                        </div>
                        <div className="space-y-0.5">
                          {section.items.map(item => {
                            const isActive = isModuleModeActive(item.mode);
                            return (
                              <button
                                key={item.mode}
                                type="button"
                                onClick={() => handleSelectModule(item.mode)}
                                className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                                  isActive
                                    ? isDark
                                      ? 'bg-[#193528] text-emerald-300'
                                      : 'bg-emerald-50 text-emerald-800'
                                    : isDark
                                      ? 'hover:bg-[#173025] text-[#DCECE4]'
                                      : 'hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                                      isActive
                                        ? isDark
                                          ? 'bg-[#132920] border-emerald-500/50 text-emerald-300'
                                          : 'bg-white border-emerald-200 text-emerald-700'
                                        : isDark
                                          ? 'bg-[#152921] border-[#264638] text-[#A9C9BA]'
                                          : 'bg-slate-50 border-slate-200/80 text-slate-500'
                                    }`}
                                  >
                                    {item.icon}
                                  </span>
                                  <span className="text-xs font-semibold truncate">{item.label}</span>
                                </div>
                                {isActive && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {activeOrgName && !isGuest && (
              <button
                type="button"
                onClick={onOpenTicketManager}
                title={isKa ? 'კომპანიის შეცვლა' : 'Switch company'}
                className={`h-9 px-2 sm:px-2.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold min-w-0 shrink cursor-pointer transition-colors whitespace-nowrap ${
                  isDark
                    ? 'bg-[#152921] border-[#264638] text-[#B4E6CE] hover:border-[#34D399]'
                    : 'bg-white border-[#D6E3DC] text-[#175B43] hover:border-emerald-500 hover:bg-emerald-50/50'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate max-w-[74px] sm:max-w-[150px]">{activeOrgName}</span>
                <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {onOpenGlobalSearch && (
            <button
              type="button"
              onClick={() => onOpenGlobalSearch('')}
              className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl cursor-pointer transition-colors ${
                isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
              }`}
              aria-label={isKa ? 'ძიება' : 'Search'}
              title={isKa ? 'სწრაფი ძიება (⌘K)' : 'Quick Search (⌘K)'}
            >
              <Search className="w-5 h-5" />
            </button>
          )}
          {isGuest ? (
            <button
              type="button"
              onClick={onRegister}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              {isKa ? 'შესვლა' : 'Sign Up'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenNotifications}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl relative cursor-pointer ${
                isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
              }`}
              aria-label={isKa ? 'შეტყობინებები' : 'Notifications'}
            >
              <BellIcon className="w-5 h-5" />
              {notificationsCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center">
                  {notificationsCount > 99 ? '99+' : notificationsCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsMobileSheetOpen(true)}
            className={`min-w-[44px] min-h-[44px] -mr-1 flex items-center justify-center rounded-xl cursor-pointer ${
              isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
            }`}
            aria-label={isKa ? 'მენიუ' : 'Menu'}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Up Action Sheet (consolidates Account, AI Assistant, Chat, Search, Settings — zero floating FABs) */}
      {isMobileSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[3300] flex flex-col justify-end bg-slate-950/50 backdrop-blur-[2px]"
          onClick={() => setIsMobileSheetOpen(false)}
        >
          <div
            className={`relative overflow-hidden rounded-t-3xl border-t px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-3 max-h-[84dvh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={e => e.stopPropagation()}
          >
            {/* Subtle AgriMap logo watermark background inside collapsible mobile menu */}
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden"
            >
              <img
                src={AGRIMAP_LOGO_URL}
                alt=""
                referrerPolicy="no-referrer"
                className={`w-[240px] max-w-[75%] h-auto object-contain ${
                  isDark ? 'opacity-[0.065]' : 'opacity-[0.085] mix-blend-multiply'
                }`}
              />
            </div>

            <div className="relative z-10 w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />

            <div className="relative z-10 flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-0.5 ${isDark ? 'bg-white/95 ring-1 ring-[#d4a03a]/50' : ''}`}>
                  <AgriMapLogo className={`w-full h-full object-contain ${!isDark ? 'mix-blend-multiply' : ''}`} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">
                    {!isGuest ? currentUser?.name : isKa ? 'სტუმრის რეჟიმი' : 'Guest Mode'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {activeOrgName || (isKa ? 'პირადი ანგარიში' : 'Personal Account')}
                    {currentUserRole ? ` · ${currentUserRole}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileSheetOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isGuest && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenTicketManager();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <Building2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">{isKa ? 'კომპანია' : 'Company'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenAiTopUp?.();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-medium cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="truncate">{isKa ? 'AI ბალანსი' : 'AI Credits'}</span>
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {isUnlimited ? '∞' : totalAvailableTokens}
                  </span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {!isGuest && onOpenAssistant && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenAssistant();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">{isKa ? 'AI ასისტენტი' : 'AI Assistant'}</span>
                </button>
              )}
              {!isGuest && onOpenNotes && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenNotes();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-medium cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Mic className="w-4 h-4 text-purple-600 shrink-0" />
                    <span className="truncate">{isKa ? 'ჩანაწერები' : 'Notes'}</span>
                  </span>
                  {notesCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 text-[10px] font-mono font-bold tabular-nums">
                      {notesCount}
                    </span>
                  )}
                </button>
              )}
              {!isGuest && (canSeeGodAi || showTechnicalTools) && onOpenGodAi && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenGodAi();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                >
                  <Crown className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="truncate">God AI</span>
                </button>
              )}
              {!isGuest && onOpenChat && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenChat();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">WhatsApp</span>
                </button>
              )}
              {onOpenGlobalSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenGlobalSearch('');
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <Search className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">{isKa ? 'ძიება' : 'Search'}</span>
                </button>
              )}
              {!isGuest && onOpenProfile && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenProfile();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  <UserIcon className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">{isKa ? 'ჩემი პროფილი' : 'Profile'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleLanguage}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
              >
                <Globe className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">{language === 'ka' ? 'ქართული' : 'English'}</span>
              </button>
              {onOpenThemeStudio && (
                <button
                  type="button"
                  onClick={onOpenThemeStudio}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                >
                  {isDark ? <Sun className="w-4 h-4 text-amber-500 shrink-0" /> : <Moon className="w-4 h-4 text-slate-500 shrink-0" />}
                  <span className="truncate">{isDark ? (isKa ? 'ღია თემა' : 'Light Mode') : (isKa ? 'მუქი თემა' : 'Dark Mode')}</span>
                </button>
              )}
              {onOpenHelp && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onOpenHelp();
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer col-span-2"
                >
                  <BookOpen className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">{isKa ? 'დახმარება და ინსტრუქცია' : 'Help & Guide'}</span>
                </button>
              )}
            </div>

            {showTechnicalTools && !isGuest && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsTechSectionOpen(v => !v)}
                  className="w-full min-h-[44px] px-2 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
                >
                  <span>{isKa ? 'ტექნიკური პარამეტრები (ადმინი)' : 'Technical Settings (Admin)'}</span>
                  <ChevronRight className={`w-4 h-4 transition-transform ${isTechSectionOpen ? 'rotate-90' : ''}`} />
                </button>
                {isTechSectionOpen && (
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    {onOpenTechnicalMode && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileSheetOpen(false);
                            onOpenTechnicalMode('tools');
                          }}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                        >
                          <Wrench className="w-4 h-4 text-slate-500" />
                          <span>{isKa ? 'ხელსაწყოები' : 'System Tools'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileSheetOpen(false);
                            onOpenTechnicalMode('labs');
                          }}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                        >
                          <Cpu className="w-4 h-4 text-slate-500" />
                          <span>Labs</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileSheetOpen(false);
                            onOpenTechnicalMode('logs');
                          }}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                        >
                          <FileText className="w-4 h-4 text-slate-500" />
                          <span>{isKa ? 'ლოგები' : 'Logs'}</span>
                        </button>
                      </>
                    )}
                    {onOpenLocalServerConfig && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileSheetOpen(false);
                          onOpenLocalServerConfig();
                        }}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer"
                      >
                        <NetworkIcon className="w-4 h-4 text-slate-500" />
                        <span>{isKa ? 'ლოკალური სერვერი' : 'Local Server'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              {isGuest ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileSheetOpen(false);
                      onLogin();
                    }}
                    className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{isKa ? 'შესვლა' : 'Sign In'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileSheetOpen(false);
                      onRegister();
                    }}
                    className="min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{isKa ? 'რეგისტრაცია' : 'Sign Up'}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    onLogout();
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{isKa ? 'გასვლა' : 'Sign Out'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* CLEAN DESKTOP 3-ZONE TOP BAR (>= lg) — Zero scrollable toolbar mess */}
      {/* =================================================================== */}
      <header
        className={`hidden lg:flex relative flex-shrink-0 h-14 items-center justify-between gap-3 xl:gap-5 px-4 xl:px-6 z-[2400] border-b transition-colors ${
          isDark
            ? 'bg-[#11231B] border-[#234033] text-[#ECF4F0]'
            : 'bg-white border-[#DCE7E1] text-slate-900'
        }`}
      >
        {/* Zone 1 (Left): AgriMap Brand + Module Menu Dropdown + Company Switcher */}
        <div className="flex items-center gap-2 min-w-0">
          {canGoBack && onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              title={previousScreenLabel ? `${isKa ? 'უკან' : 'Back'}: ${previousScreenLabel}` : undefined}
              className={`h-9 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#152921] border-[#264638] text-[#C8E4D6] hover:border-[#34D399] hover:bg-[#1B352B]'
                  : 'bg-white border-[#D6E3DC] text-slate-700 hover:border-emerald-500 hover:bg-emerald-50/50'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isKa ? 'უკან' : 'Back'}</span>
            </button>
          )}

          {/* Brand Lockup — never translated */}
          <button
            type="button"
            onClick={() => {
              if (onOpenHomepage) {
                onOpenHomepage();
              } else {
                window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'dashboard' }));
              }
            }}
            translate="no"
            className="notranslate h-9 px-1.5 rounded-lg inline-flex items-center gap-2 font-extrabold text-[#113b22] dark:text-[#e8f4ed] tracking-tight shrink-0 cursor-pointer whitespace-nowrap hover:bg-emerald-50/60 dark:hover:bg-[#1B352B]/70 transition-colors"
            title={isKa ? 'მთავარ დაფაზე გადასვლა' : 'Go to Dashboard'}
          >
            <AgriMapAppIcon sizeClass="w-7 h-7" roundedClass="rounded-lg" />
            <span translate="no" className="notranslate text-[15px] leading-none">
              Agri<span className="text-[#c58f2b] dark:text-[#eab308]">Map</span>
            </span>
          </button>

          <span
            className={`h-5 w-px shrink-0 ${isDark ? 'bg-[#264638]' : 'bg-[#DCE7E1]'}`}
            aria-hidden="true"
          />

          {/* Top-level Module Switcher Dropdown — switch directly to any permitted module */}
          <div className="relative" ref={moduleMenuDesktopRef}>
            <button
              type="button"
              onClick={() => {
                if (moduleSections.length > 0) {
                  setIsModuleMenuOpen(v => !v);
                  setIsQuickMenuOpen(false);
                  setIsAssistantHubOpen(false);
                  setIsAccountMenuOpen(false);
                } else if (onOpenHomepage) {
                  onOpenHomepage();
                } else {
                  window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'dashboard' }));
                }
              }}
              aria-expanded={moduleSections.length > 0 ? isModuleMenuOpen : undefined}
              title={isKa ? 'მოდულების ჩამონათვალი — სხვა მოდულზე გადასვლა' : 'Switch module'}
              className={`h-9 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isModuleMenuOpen
                  ? isDark
                    ? 'bg-[#1B352B] border-[#34D399] text-white'
                    : 'bg-emerald-50 border-emerald-500 text-emerald-900'
                  : isDark
                    ? 'bg-[#152921] border-[#264638] text-[#EFF7F3] hover:border-[#34D399] hover:bg-[#1B352B]'
                    : 'bg-[#F4F7F5] border-[#D6E3DC] text-[#14261E] hover:border-emerald-500 hover:bg-emerald-50/60'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate max-w-[125px] xl:max-w-[175px]">
                {activeModuleTitle || (isKa ? 'მართვის პანელი' : 'Dashboard')}
              </span>
              {moduleSections.length > 0 && (
                <ChevronDown
                  className={`w-3.5 h-3.5 opacity-75 shrink-0 transition-transform duration-150 ${
                    isModuleMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              )}
            </button>

            {moduleSections.length > 0 && isModuleMenuOpen && (
              <div
                className={`absolute left-0 mt-2 w-72 rounded-2xl border shadow-2xl p-1.5 z-[2700] ${
                  isDark
                    ? 'bg-[#11231B] border-[#264638] text-[#ECF4F0]'
                    : 'bg-white border-[#D6E3DC] text-slate-800'
                }`}
              >
                <div
                  className={`px-2.5 py-2 mb-1 border-b flex items-center justify-between gap-2 ${
                    isDark ? 'border-[#234033]' : 'border-slate-100'
                  }`}
                >
                  <span className="text-[11px] font-bold text-slate-500 dark:text-[#8CA89A] truncate">
                    {isKa ? 'მოდულების ჩამონათვალი' : 'All Modules'}
                  </span>
                </div>

                <div className="max-h-[68vh] overflow-y-auto space-y-2 py-0.5">
                  {moduleSections.map(section => (
                    <div key={section.key}>
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#7DA08E]">
                        {section.title}
                      </div>
                      <div className="space-y-0.5">
                        {section.items.map(item => {
                          const isActive = isModuleModeActive(item.mode);
                          return (
                            <button
                              key={item.mode}
                              type="button"
                              onClick={() => handleSelectModule(item.mode)}
                              className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                                isActive
                                  ? isDark
                                    ? 'bg-[#193528] text-emerald-300'
                                    : 'bg-emerald-50 text-emerald-900'
                                  : isDark
                                    ? 'hover:bg-[#173025] text-[#DCECE4]'
                                    : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                                    isActive
                                      ? isDark
                                        ? 'bg-[#132920] border-emerald-500/50 text-emerald-300'
                                        : 'bg-white border-emerald-200 text-emerald-700'
                                      : isDark
                                        ? 'bg-[#152921] border-[#264638] text-[#A9C9BA]'
                                        : 'bg-slate-50 border-slate-200/80 text-slate-600'
                                  }`}
                                >
                                  {item.icon}
                                </span>
                                <span className="text-xs font-semibold truncate leading-snug">{item.label}</span>
                              </div>
                              {isActive && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Organization / Enterprise Switcher */}
          {!isGuest && activeOrgName && (
            <button
              type="button"
              onClick={onOpenTicketManager}
              className={`h-9 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold transition-colors max-w-[165px] xl:max-w-[220px] cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? 'bg-[#152921] border-[#264638] text-[#B4E6CE] hover:border-[#34D399] hover:bg-[#1B352B]'
                  : 'bg-white border-[#D6E3DC] text-[#175B43] hover:border-emerald-500 hover:bg-emerald-50/50'
              }`}
              title={isKa ? 'კომპანიის / სამუშაო სივრცის შეცვლა' : 'Switch organization / workspace'}
            >
              <Building2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{activeOrgName}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
            </button>
          )}
        </div>

        {/* Zone 2 (Center): Always-Visible Live Search Input (1-character instant trigger) */}
        {onOpenGlobalSearch && (
          <div
            onClick={() => onOpenGlobalSearch('')}
            className={`flex items-center gap-2 h-9 px-3 rounded-lg border text-xs w-44 md:w-52 lg:w-60 xl:w-72 shrink min-w-[150px] transition-colors cursor-text ${
              isDark
                ? 'bg-[#152921] border-[#264638] text-[#DCECE4] hover:border-[#34D399] focus-within:border-[#34D399]'
                : 'bg-[#F4F7F5] border-[#D6E3DC] text-slate-700 hover:border-emerald-500 focus-within:border-emerald-500 focus-within:bg-white'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <input
              type="text"
              value=""
              onChange={(e) => {
                const val = e.target.value;
                onOpenGlobalSearch(val);
              }}
              onClick={(e) => {
                e.stopPropagation();
                onOpenGlobalSearch('');
              }}
              placeholder={isKa ? 'ძიება სისტემაში...' : 'Search anything...'}
              aria-label={isKa ? 'ძიება სისტემაში' : 'Search workspace'}
              className="bg-transparent w-full min-w-0 outline-none text-xs placeholder:text-slate-400 dark:placeholder:text-[#8CA89A] cursor-text"
            />
            <kbd className="hidden xl:inline-block text-[10px] font-mono opacity-70 shrink-0">⌘K</kbd>
          </div>
        )}

        {/* Zone 3 (Right): Quick Utilities Dropdown, AI Assistant Hub, AI Balance, Alerts, Profile */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Quick Utilities Dropdown (Help, Cloud Sync, Local LAN, Offline, Quota, Projects, Theme/Lang) */}
          <div className="relative" ref={quickMenuRef}>
            <button
              type="button"
              onClick={() => {
                setIsQuickMenuOpen(v => !v);
                setIsAssistantHubOpen(false);
                setIsAccountMenuOpen(false);
              }}
              aria-expanded={isQuickMenuOpen}
              aria-label={isKa ? 'სისტემის და დახმარების მენიუ' : 'System & Help Menu'}
              title={isKa ? 'დახმარება, Cloud, LAN, კვოტა და ხელსაწყოები' : 'Help, Cloud, Local LAN, Quota & Utilities'}
              className={`h-9 w-9 rounded-lg border flex items-center justify-center relative transition-colors cursor-pointer shrink-0 ${
                isQuickMenuOpen
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                  : isDark
                  ? 'border-slate-800 text-slate-200 hover:bg-slate-800'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Menu className="w-4 h-4" />
              {(isCloudQuotaExceeded || isManualOffline || pendingSyncCount > 0) && !isQuickMenuOpen && (
                <span
                  className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                    isCloudQuotaExceeded ? 'bg-rose-500' : 'bg-amber-500'
                  }`}
                />
              )}
            </button>

            {isQuickMenuOpen && (
              <div
                className={`absolute right-0 mt-2 w-72 rounded-2xl border shadow-2xl p-2 z-[2600] animate-in fade-in zoom-in-95 duration-150 ${
                  isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-800 mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isKa ? 'სისტემა, Cloud & დახმარება' : 'System, Cloud & Help'}
                  </span>
                  <span
                    className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md ${
                      isManualOffline
                        ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                        : isCloudQuotaExceeded
                        ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {isManualOffline ? 'OFFLINE' : isCloudQuotaExceeded ? 'QUOTA' : 'CLOUD'}
                  </span>
                </div>

                <div className="space-y-0.5">
                  {/* 1. Help & Guide */}
                  {onOpenHelp && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onOpenHelp();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate flex-1 text-left">
                        {isKa ? 'დახმარება & ინსტრუქცია' : 'Help & Guide'}
                      </span>
                    </button>
                  )}

                  {/* 2. Cloud Sync */}
                  {!isGuest && onPushToCloud && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSyncClick();
                      }}
                      disabled={isSyncing}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <CloudIcon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                        <span className="truncate">
                          {isSyncing
                            ? isKa
                              ? 'Cloud სინქრონიზაცია...'
                              : 'Syncing Cloud...'
                            : isKa
                            ? 'Cloud ღრუბელთან სინქი'
                            : 'Cloud Sync'}
                        </span>
                      </span>
                      {pendingSyncCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-mono font-bold tabular-nums shrink-0">
                          {pendingSyncCount}
                        </span>
                      )}
                    </button>
                  )}

                  {/* 3. Local LAN Server */}
                  {!isGuest && onOpenLocalServerConfig && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onOpenLocalServerConfig();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <NetworkIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="truncate">
                          {isKa ? 'ლოკალური LAN სერვერი' : 'Local LAN Server'}
                        </span>
                      </span>
                      <span
                        className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
                          localServerConfig?.isLocalMode || localServerConfig?.networkMode === 'LAN'
                            ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {localServerConfig?.isLocalMode || localServerConfig?.networkMode === 'LAN' ? 'LAN ON' : 'LAN'}
                      </span>
                    </button>
                  )}

                  {/* 4. Offline Mode Toggle */}
                  {!isGuest && onToggleOffline && (
                    <button
                      type="button"
                      onClick={onToggleOffline}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="truncate">{isKa ? 'ოფლაინ რეჟიმი' : 'Offline Mode'}</span>
                      </span>
                      <span
                        className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
                          isManualOffline
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {isManualOffline ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}

                  {/* 5. Cloud Quota & Data Auditor */}
                  {!isGuest && showTechnicalTools && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onOpenDataAuditor();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Database className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                        <span className="truncate">
                          {isKa ? 'Cloud კვოტა & მონაცემთა აუდიტი' : 'Cloud Quota & Data Auditor'}
                        </span>
                      </span>
                      {isCloudQuotaExceeded && (
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-700 shrink-0">
                          LIMIT
                        </span>
                      )}
                    </button>
                  )}

                  {/* 6. AI Credits / Quota */}
                  {!isGuest && onOpenAiTopUp && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onOpenAiTopUp();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">{isKa ? 'AI კვოტა & ბალანსი' : 'AI Quota & Balance'}</span>
                      </span>
                      <span className="text-[11px] font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                        {isUnlimited ? '∞ AI' : `${totalAvailableTokens} AI`}
                      </span>
                    </button>
                  )}
                </div>

                {/* Projects Save / Open */}
                {!isGuest && showTechnicalTools && (
                  <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onOpenProjects();
                      }}
                      className="py-1.5 px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FolderIcon className="w-3.5 h-3.5 text-slate-500" />
                      <span className="truncate">{isKa ? 'გახსნა' : 'Open'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onSaveProject();
                      }}
                      className="py-1.5 px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <SaveIcon className="w-3.5 h-3.5 text-slate-500" />
                      <span className="truncate">{isKa ? 'შენახვა' : 'Save'}</span>
                    </button>
                  </div>
                )}

                {/* Language & Theme Quick Row */}
                <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={toggleLanguage}
                    className="py-1.5 px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 text-slate-500" />
                    <span>{language === 'ka' ? 'ქართული' : 'English'}</span>
                  </button>
                  {onOpenThemeStudio && (
                    <button
                      type="button"
                      onClick={onOpenThemeStudio}
                      className="py-1.5 px-2.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {isDark ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5 text-slate-500" />}
                      <span>{isDark ? (isKa ? 'ღია' : 'Light') : isKa ? 'მუქი' : 'Dark'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {!isGuest && onOpenAssistant && (
            <div className="relative" ref={assistantHubRef}>
              <button
                type="button"
                onClick={() => {
                  setIsAssistantHubOpen(v => !v);
                  setIsQuickMenuOpen(false);
                  setIsAccountMenuOpen(false);
                }}
                aria-expanded={isAssistantHubOpen}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isAssistantHubOpen
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                    : isDark
                    ? 'border-slate-800 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-200 text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Sparkles className={`w-3.5 h-3.5 ${isAssistantHubOpen ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
                <span><span translate="no" className="notranslate">AI</span> {isKa ? 'ასისტენტი' : 'Assistant'}</span>
                {notesCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                      isAssistantHubOpen
                        ? 'bg-white/20 text-white'
                        : 'bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300'
                    }`}
                  >
                    {notesCount}
                  </span>
                )}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isAssistantHubOpen ? 'rotate-180 text-white' : 'text-slate-400'}`} />
              </button>

              {isAssistantHubOpen && (
                <div
                  className={`absolute right-0 mt-2 w-68 rounded-2xl border shadow-2xl p-2 z-[2600] animate-in fade-in zoom-in-95 duration-150 ${
                    isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-800 mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <span translate="no" className="notranslate">AI</span> {isKa ? 'ხელსაწყოები' : 'Tools'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {onToggleCornerDock && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAssistantHubOpen(false);
                            onToggleCornerDock();
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                            isCornerDockPinned
                              ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 hover:text-emerald-700'
                          }`}
                          title={
                            isCornerDockPinned
                              ? (isKa ? 'პანელის ზემოთ დაბრუნება' : 'Return panel to header')
                              : (isKa ? 'პანელის დაშბორდის კუთხეში გამოტანა' : 'Pop panel to dashboard corner')
                          }
                        >
                          {isCornerDockPinned ? (
                            <>
                              <CornerUpLeft className="w-3 h-3 shrink-0" />
                              <span>{isKa ? 'უკან დაბრუნება' : 'Return'}</span>
                            </>
                          ) : (
                            <>
                              <CornerDownRight className="w-3 h-3 shrink-0" />
                              <span>{isKa ? 'კუთხეში' : 'To Corner'}</span>
                            </>
                          )}
                        </button>
                      )}
                      <span translate="no" className="notranslate text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                        {isUnlimited ? '∞ AI' : `${totalAvailableTokens} AI`}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    {/* 1. AI Assistant Chat */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsAssistantHubOpen(false);
                        onOpenAssistant();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-3 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer group"
                    >
                      <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold">
                          <span translate="no" className="notranslate">AI</span> {isKa ? 'ასისტენტი' : 'Assistant'}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {isKa ? 'ჩატი და კომპანიის სტატისტიკა' : 'Chat & company analytics'}
                        </span>
                      </span>
                    </button>

                    {/* 2. Voice & Field Notes */}
                    {onOpenNotes && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAssistantHubOpen(false);
                          onOpenNotes();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-3 hover:bg-purple-50 dark:hover:bg-purple-500/15 transition-colors cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0">
                          <Mic className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">
                              {isKa ? 'ჩანაწერები' : 'Voice Notes'}
                            </span>
                            {notesCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/25 text-purple-700 dark:text-purple-300 text-[10px] font-mono font-bold tabular-nums">
                                {notesCount}
                              </span>
                            )}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {isKa ? 'აუდიო და ტექსტური შენიშვნები' : 'Audio & quick field notes'}
                          </span>
                        </span>
                      </button>
                    )}

                    {/* 3. God AI Console — STRICTLY Super Root Admin only */}
                    {canSeeGodAi && onOpenGodAi && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAssistantHubOpen(false);
                          onOpenGodAi();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-3 hover:bg-amber-50 dark:hover:bg-amber-500/15 transition-colors cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                          <Crown className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold">
                            <span translate="no" className="notranslate">God AI</span>
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {isKa ? 'სუპერ ადმინის კონსოლი' : 'Super root intelligence hub'}
                          </span>
                        </span>
                      </button>
                    )}

                    {/* 4. AI Diagnostics */}
                    {onOpenAiDiagnostics && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAssistantHubOpen(false);
                          onOpenAiDiagnostics();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-3 hover:bg-teal-50 dark:hover:bg-teal-500/15 transition-colors cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                          <Leaf className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold">
                            {isKa ? 'დიაგნოსტიკა' : 'Diagnostics'}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {isKa ? 'ფოტო, ნიადაგი და დოკუმენტები' : 'Plant photo, soil & documents'}
                          </span>
                        </span>
                      </button>
                    )}

                    {/* 5. Feedback AI Agent */}
                    {onOpenFeedbackAgent && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAssistantHubOpen(false);
                          onOpenFeedbackAgent();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center shrink-0">
                          <Bot className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold">
                            {isKa ? 'უკუკავშირი' : 'Feedback Agent'}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {isKa ? 'ხარვეზები და იდეები' : 'Report bugs & ideas'}
                          </span>
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Quick Team & Google Services Row */}
                  {(onOpenGoogleHub || onOpenMeet || onOpenChat) && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-1.5">
                      {onOpenGoogleHub && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAssistantHubOpen(false);
                            onOpenGoogleHub();
                          }}
                          className="py-1.5 px-2 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Google Workspace"
                        >
                          <Globe className="w-3.5 h-3.5 text-blue-600" />
                          <span>Google</span>
                        </button>
                      )}
                      {onOpenMeet && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAssistantHubOpen(false);
                            onOpenMeet();
                          }}
                          className="py-1.5 px-2 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 cursor-pointer"
                          title="Google Meet"
                        >
                          <Video className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Meet</span>
                        </button>
                      )}
                      {onOpenChat && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAssistantHubOpen(false);
                            onOpenChat();
                          }}
                          className="py-1.5 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 cursor-pointer"
                          title={isKa ? 'WhatsApp შეტყობინებები' : 'WhatsApp Messaging'}
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">WhatsApp</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Last Component: AI Credits & Packages */}
                  {onOpenAiTopUp && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAssistantHubOpen(false);
                          onOpenAiTopUp();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-3 bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20 border border-emerald-200/70 dark:border-emerald-800/60 transition-colors cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Coins className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                              <span translate="no" className="notranslate">AI</span> {isKa ? 'კრედიტები' : 'Credits'}
                            </span>
                            <span translate="no" className="notranslate text-[11px] font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                              {isUnlimited ? '∞ AI' : `${totalAvailableTokens} AI`}
                            </span>
                          </span>
                          <span className="block text-[11px] text-emerald-800/75 dark:text-emerald-300/75 truncate">
                            {isKa ? 'ბალანსი, შევსება და პაკეტები' : 'Balance, top-up & packages'}
                          </span>
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Pop-out / Return Quick Tools Panel to Dashboard Corner */}
          {!isGuest && onToggleCornerDock && (
            <button
              type="button"
              onClick={onToggleCornerDock}
              aria-pressed={isCornerDockPinned}
              title={
                isCornerDockPinned
                  ? (isKa ? 'ხელსაწყოების პანელის ზემოთ დაბრუნება' : 'Return quick tools panel to top bar')
                  : (isKa ? 'ხელსაწყოების პანელის დაშბორდის კუთხეში გამოტანა' : 'Pop quick tools panel to dashboard corner')
              }
              aria-label={
                isCornerDockPinned
                  ? (isKa ? 'პანელის უკან დაბრუნება' : 'Return panel to top bar')
                  : (isKa ? 'პანელის კუთხეში გამოტანა' : 'Pop panel to dashboard corner')
              }
              className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isCornerDockPinned
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                  : isDark
                  ? 'border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-emerald-400'
                  : 'border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
              }`}
            >
              {isCornerDockPinned ? (
                <CornerUpLeft className="w-4 h-4" />
              ) : (
                <CornerDownRight className="w-4 h-4" />
              )}
            </button>
          )}

          {!isGuest && (
            <button
              type="button"
              onClick={onOpenNotifications}
              className={`w-9 h-9 rounded-lg flex items-center justify-center relative transition-colors cursor-pointer ${
                isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
              }`}
              aria-label={isKa ? 'შეტყობინებები' : 'Notifications'}
            >
              <BellIcon className="w-4 h-4" />
              {notificationsCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-mono font-bold tabular-nums flex items-center justify-center">
                  {notificationsCount > 99 ? '99+' : notificationsCount}
                </span>
              )}
            </button>
          )}

          {isGuest ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onLogin}
                className={`h-9 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isKa ? 'შესვლა' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={onRegister}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                {isKa ? 'რეგისტრაცია' : 'Sign Up'}
              </button>
            </div>
          ) : (
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setIsAccountMenuOpen(v => !v);
                  setIsQuickMenuOpen(false);
                  setIsAssistantHubOpen(false);
                }}
                className={`h-9 pl-1.5 pr-2.5 rounded-lg border flex items-center gap-2 transition-colors cursor-pointer ${
                  isDark
                    ? 'border-slate-800 hover:bg-slate-800'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="w-6 h-6 rounded-md bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitial}
                </span>
                <span className="text-xs font-medium max-w-[110px] truncate">
                  {currentUser?.name || currentUser?.email}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {isAccountMenuOpen && (
                <div
                  className={`absolute right-0 mt-2 w-64 rounded-2xl border shadow-xl py-2 z-[2500] ${
                    isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-semibold truncate">{currentUser?.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {currentUser?.email}
                    </p>
                  </div>

                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        onOpenProfile();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <UserIcon className="w-4 h-4 text-slate-400" />
                      <span>{isKa ? 'პროფილი & ვერიფიკაცია' : 'Profile & Verification'}</span>
                    </button>

                    {onOpenChat && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          onOpenChat();
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>WhatsApp</span>
                      </button>
                    )}

                    {onOpenNotes && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          onOpenNotes();
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <StickyNote className="w-4 h-4 text-slate-400" />
                        <span>{isKa ? 'ხმოვანი ჩანაწერები' : 'Voice Notes'}</span>
                      </button>
                    )}

                    {showTechnicalTools && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            onOpenProjects();
                          }}
                          className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <FolderIcon className="w-4 h-4 text-slate-400" />
                          <span>{isKa ? 'პროექტების გახსნა' : 'Open Projects'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            onSaveProject();
                          }}
                          className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <SaveIcon className="w-4 h-4 text-slate-400" />
                          <span>{isKa ? 'პროექტის შენახვა' : 'Save Project'}</span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Preferences: Language + Theme */}
                  <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 space-y-0.5">
                    <button
                      type="button"
                      onClick={toggleLanguage}
                      className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Globe className="w-4 h-4 text-slate-400" />
                        <span>{isKa ? 'ენა' : 'Language'}</span>
                      </span>
                      <span className="text-[11px] text-slate-500">{language === 'ka' ? 'ქართული' : 'English'}</span>
                    </button>

                    {onOpenThemeStudio && (
                      <button
                        type="button"
                        onClick={onOpenThemeStudio}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5">
                          {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-400" />}
                          <span>{isKa ? 'თემა' : 'Theme'}</span>
                        </span>
                        <span className="text-[11px] text-slate-500">{isDark ? (isKa ? 'მუქი' : 'Dark') : (isKa ? 'ღია' : 'Light')}</span>
                      </button>
                    )}
                  </div>

                  {/* Founder / Root ONLY Technical Settings (hidden from daily nav) */}
                  {showTechnicalTools && (
                    <div className="p-1.5 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setIsTechSectionOpen(v => !v)}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <span>{isKa ? 'ტექნიკური პარამეტრები' : 'Technical Settings'}</span>
                        <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isTechSectionOpen ? 'rotate-90' : ''}`} />
                      </button>

                      {isTechSectionOpen && (
                        <div className="mt-1 pl-2 space-y-0.5">
                          {onOpenTechnicalMode && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsAccountMenuOpen(false);
                                  onOpenTechnicalMode('tools');
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Wrench className="w-3.5 h-3.5 text-slate-400" />
                                <span>{isKa ? 'სისტემის ხელსაწყოები' : 'System Tools'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsAccountMenuOpen(false);
                                  onOpenTechnicalMode('labs');
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Cpu className="w-3.5 h-3.5 text-slate-400" />
                                <span>Hardware Labs</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsAccountMenuOpen(false);
                                  onOpenTechnicalMode('logs');
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5 text-slate-400" />
                                <span>{isKa ? 'სისტემის ლოგები' : 'System Logs'}</span>
                              </button>
                            </>
                          )}
                          {onOpenLocalServerConfig && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAccountMenuOpen(false);
                                onOpenLocalServerConfig();
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <NetworkIcon className="w-3.5 h-3.5 text-slate-400" />
                              <span>{isKa ? 'ლოკალური სერვერი' : 'Local Server'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsAccountMenuOpen(false);
                              onOpenDataAuditor();
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Database className="w-3.5 h-3.5 text-slate-400" />
                            <span>{isKa ? 'მონაცემთა აუდიტი' : 'Data Auditor'}</span>
                          </button>
                          {onPushToCloud && (
                            <button
                              type="button"
                              onClick={handleSyncClick}
                              disabled={isSyncing}
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                            >
                              <span className="flex items-center gap-2">
                                <CloudIcon className="w-3.5 h-3.5 text-slate-400" />
                                <span>{isSyncing ? (isKa ? 'სინქი...' : 'Syncing...') : isKa ? 'Cloud სინქი' : 'Sync Cloud'}</span>
                              </span>
                              {pendingSyncCount > 0 && (
                                <span className="font-mono text-[10px] tabular-nums text-amber-600">{pendingSyncCount}</span>
                              )}
                            </button>
                          )}
                          {onToggleOffline && (
                            <button
                              type="button"
                              onClick={onToggleOffline}
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <span>{isKa ? 'ოფლაინ რეჟიმი' : 'Offline Mode'}</span>
                              <span className="text-[11px] text-slate-500">{isManualOffline ? 'ON' : 'OFF'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="p-1.5 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-2.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{isKa ? 'გასვლა' : 'Sign Out'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
    </>
  );
};

export default Header;
