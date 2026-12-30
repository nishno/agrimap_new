import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Phone,
  Mail,
  Copy,
  Check,
  MessageSquare,
  X,
  Wallet,
  BookOpen,
  Headphones,
  Minus,
  Plus,
  Wrench,
  Cpu,
  SlidersHorizontal,
  FileText,
  Shield,
  Menu,
  PanelLeftOpen
} from 'lucide-react';
import { toast } from 'sonner';
import { safeStorage } from '../services/storageService';
import {
  HomeIcon,
  AcademicCapIcon,
  PencilIcon,
  BriefcaseIcon,
  ArchiveBoxIcon,
  RectangleStackIcon,
  BanknotesIcon,
  BeakerIcon,
  BuildingStorefrontIcon,
  BellIcon,
  ShieldCheckIcon,
  ChatBubbleLeftRightIcon
} from './Icons';
import {
  canUseDraftPlanner,
  canUseManagementTools,
  type AppMode,
  type User,
  type Organization,
  type Membership
} from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { useAppTheme } from '../contexts/ThemeContext';
import { useRuntimeConfig } from '../contexts/RuntimeConfigContext';
import { getRoleLabelKa, resolveEffectiveRole } from '../utils/roleAccessPolicy';
import { AGRIMAP_LOGO_URL, AgriMapLogo } from './common/SacredGeometryVisuals';

interface SidebarProps {
  appMode: AppMode;
  onSetAppMode: (mode: AppMode) => void;
  checkPermission: (mode: AppMode) => boolean;
  currentUser: User | null;
  activeOrg: Organization | null;
  memberships: Membership[];
  isConnectionHealthy?: boolean;
  onOpenHomepage?: () => void;
}

interface SidebarNavItem {
  mode: AppMode;
  icon: React.ReactNode;
  label: React.ReactNode;
}

type SidebarSectionKey = 'workspace' | 'operations' | 'individual';

const NavRow: React.FC<{
  icon: React.ReactNode;
  label: React.ReactNode;
  active: boolean;
  onClick: () => void;
  isDark: boolean;
}> = ({ icon, label, active, onClick, isDark }) => (
  <button
    type="button"
    onClick={onClick}
    data-active={active ? 'true' : 'false'}
    className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[40px] rounded-xl text-left text-[13px] transition-colors duration-150 cursor-pointer ${
      active
        ? isDark
          ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
          : 'bg-emerald-50 text-emerald-800 font-semibold'
        : isDark
        ? 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 font-medium'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium'
    }`}
  >
    <span
      className={`shrink-0 transition-colors ${
        active
          ? isDark
            ? 'text-emerald-400'
            : 'text-emerald-700'
          : isDark
          ? 'text-slate-500'
          : 'text-slate-400'
      }`}
    >
      {icon}
    </span>
    <span className="truncate flex-1">{label}</span>
  </button>
);

const CollapsibleSectionHeader: React.FC<{
  title: string;
  isCollapsed: boolean;
  hasActiveItem: boolean;
  itemCount: number;
  onToggle: () => void;
  isDark: boolean;
  isKa: boolean;
}> = ({ title, isCollapsed, hasActiveItem, itemCount, onToggle, isDark, isKa }) => (
  <div className="flex items-center justify-between gap-2 px-2 mb-1">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!isCollapsed}
      className={`flex-1 min-w-0 flex items-center gap-2 py-1 px-1 rounded-lg text-left transition-colors cursor-pointer ${
        isDark ? 'hover:bg-slate-900' : 'hover:bg-slate-50'
      }`}
    >
      <span
        className={`text-[11px] font-semibold truncate ${
          hasActiveItem
            ? isDark
              ? 'text-emerald-400'
              : 'text-emerald-700'
            : isDark
            ? 'text-slate-400'
            : 'text-slate-500'
        }`}
      >
        {title}
      </span>
      {isCollapsed && (
        <span
          className={`text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded-md shrink-0 ${
            hasActiveItem
              ? isDark
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-emerald-100 text-emerald-700'
              : isDark
              ? 'bg-slate-800 text-slate-400'
              : 'bg-slate-100 text-slate-500'
          }`}
        >
          {itemCount}
        </span>
      )}
    </button>

    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!isCollapsed}
      aria-label={
        isCollapsed
          ? isKa
            ? `${title} — გაშლა`
            : `Expand ${title}`
          : isKa
          ? `${title} — შეკეცვა`
          : `Collapse ${title}`
      }
      title={isCollapsed ? (isKa ? 'გაშლა' : 'Expand') : isKa ? 'შეკეცვა' : 'Collapse'}
      className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
        isDark
          ? 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white hover:border-slate-700'
          : 'border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
      }`}
    >
      {isCollapsed ? <Plus className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
    </button>
  </div>
);

const Sidebar: React.FC<SidebarProps> = ({
  appMode,
  onSetAppMode,
  checkPermission,
  currentUser,
  activeOrg,
  memberships,
  onOpenHomepage
}) => {
  const { t, language } = useLanguage();
  const { isDark, currentTheme } = useAppTheme();
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [copiedType, setCopiedType] = useState<'phone' | 'email' | null>(null);
  const [isAutoHidden, setIsAutoHidden] = useState<boolean>(() => {
    try {
      return safeStorage.getItem('agrimap_sidebar_autohide') === 'true';
    } catch {
      return false;
    }
  });
  const [isPeekOpen, setIsPeekOpen] = useState(false);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const toggleAutoHide = () => {
    setIsAutoHidden(prev => {
      const next = !prev;
      try {
        safeStorage.setItem('agrimap_sidebar_autohide', String(next));
      } catch {}
      setIsPeekOpen(false);
      // Trigger window resize so maps & adaptive bars expand smoothly into reclaimed width
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 240);
      return next;
    });
  };

  const handlePeekEnter = () => {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setIsPeekOpen(true);
  };

  const handlePeekLeave = () => {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setIsPeekOpen(false);
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) {
        window.clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, []);

  const isKa = language === 'ka';
  const hasManagementTools = canUseManagementTools(currentUser, activeOrg?.id ?? null, memberships);
  const isDraftPlannerUser = canUseDraftPlanner(currentUser, memberships);
  const effectiveRole = useMemo(
    () => resolveEffectiveRole(currentUser, activeOrg, memberships),
    [currentUser, activeOrg, memberships]
  );
  const roleLabel = useMemo(() => getRoleLabelKa(effectiveRole, isKa), [effectiveRole, isKa]);

  const coreWorkspaceItems: SidebarNavItem[] = useMemo(() => {
    const aiLabel = isKa ? <><span translate="no" className="notranslate">AI</span> აგრონომი</> : t('nav.ai_analyst');
    if (hasManagementTools) {
      return [
        { mode: 'dashboard', icon: <HomeIcon className="h-[18px] w-[18px]" />, label: isKa ? 'მთავარი' : t('nav.dashboard') },
        { mode: 'ai', icon: <AcademicCapIcon className="h-[18px] w-[18px]" />, label: aiLabel },
        { mode: 'community', icon: <ChatBubbleLeftRightIcon className="h-[18px] w-[18px]" />, label: isKa ? 'კომუნიკატორი' : t('nav.communicator') },
        { mode: 'marketplace', icon: <BuildingStorefrontIcon className="h-[18px] w-[18px]" />, label: isKa ? 'მარკეტი' : t('nav.market') },
        ...(currentUser && !currentUser.isGuest
          ? [{ mode: 'my_work' as AppMode, icon: <Wallet className="h-[18px] w-[18px]" />, label: isKa ? 'ჩემი საქმე' : 'My Work' }]
          : [])
      ];
    }

    return [
      { mode: 'dashboard', icon: <HomeIcon className="h-[18px] w-[18px]" />, label: isKa ? 'მთავარი' : t('nav.dashboard') },
      ...(currentUser && !currentUser.isGuest
        ? [{ mode: 'my_work' as AppMode, icon: <Wallet className="h-[18px] w-[18px]" />, label: isKa ? 'ჩემი საქმე' : 'My Work' }]
        : []),
      { mode: 'community', icon: <ChatBubbleLeftRightIcon className="h-[18px] w-[18px]" />, label: isKa ? 'კომუნიკატორი' : 'Communicator' },
      { mode: 'ai', icon: <AcademicCapIcon className="h-[18px] w-[18px]" />, label: aiLabel },
      { mode: 'marketplace', icon: <BuildingStorefrontIcon className="h-[18px] w-[18px]" />, label: isKa ? 'მარკეტი' : t('nav.market') },
      ...(isDraftPlannerUser
        ? [{ mode: 'design' as AppMode, icon: <PencilIcon className="h-[18px] w-[18px]" />, label: isKa ? 'რუკა' : 'Map Planner' }]
        : [])
    ];
  }, [hasManagementTools, isKa, t, currentUser, isDraftPlannerUser]);

  // Company operations — strictly filtered by role + Founder overrides
  const operationsItems: SidebarNavItem[] = useMemo(
    () => [
      { mode: 'design', icon: <PencilIcon className="h-[18px] w-[18px]" />, label: isKa ? 'რუკა' : t('nav.map_planner') },
      { mode: 'agronomy', icon: <BeakerIcon className="h-[18px] w-[18px]" />, label: isKa ? 'აგრონომია' : t('nav.agronomy') },
      { mode: 'tasks', icon: <BellIcon className="h-[18px] w-[18px]" />, label: isKa ? 'დავალებები' : t('nav.tasks') },
      { mode: 'harvesting', icon: <ArchiveBoxIcon className="h-[18px] w-[18px]" />, label: isKa ? 'მოსავალი' : t('nav.harvest') },
      { mode: 'stock', icon: <RectangleStackIcon className="h-[18px] w-[18px]" />, label: isKa ? 'საწყობი' : t('nav.stock') },
      { mode: 'accounting', icon: <BanknotesIcon className="h-[18px] w-[18px]" />, label: isKa ? 'ბუღალტერია' : t('nav.accounts') },
      { mode: 'system', icon: <BriefcaseIcon className="h-[18px] w-[18px]" />, label: isKa ? 'ველი' : t('nav.field_manager') },
      { mode: 'founders', icon: <ShieldCheckIcon className="h-[18px] w-[18px]" />, label: isKa ? 'კომპანია' : t('nav.founders') }
    ],
    [isKa, t]
  );

  // Individual Tools & Hardware Labs — collapsed by default, auto-expands on navigation
  const individualToolsItems: SidebarNavItem[] = useMemo(
    () => [
      { mode: 'tools', icon: <Wrench className="h-[18px] w-[18px]" />, label: isKa ? 'ხელსაწყოები' : 'Tools' },
      { mode: 'labs', icon: <Cpu className="h-[18px] w-[18px]" />, label: isKa ? 'ლაბორატორია' : 'Hardware Labs' },
      { mode: 'personalization', icon: <SlidersHorizontal className="h-[18px] w-[18px]" />, label: isKa ? 'თემები' : 'Personalization' },
      { mode: 'logs', icon: <FileText className="h-[18px] w-[18px]" />, label: isKa ? 'ლოგები' : 'System Logs' },
      { mode: 'admin', icon: <Shield className="h-[18px] w-[18px]" />, label: isKa ? 'ადმინი' : 'Super Admin' }
    ],
    [isKa]
  );

  const { isMenuVisible, getMenuOrderIndex, getUiText } = useRuntimeConfig();

  const applyRuntimeOverrides = (items: SidebarNavItem[]): SidebarNavItem[] =>
    items
      .filter(item => isMenuVisible(item.mode))
      .map(item => {
        const overrideLabel = getUiText(`nav.${item.mode}`, '');
        return overrideLabel ? { ...item, label: overrideLabel } : item;
      })
      .sort((a, b) => getMenuOrderIndex(a.mode) - getMenuOrderIndex(b.mode));

  const visibleCore = useMemo(
    () => applyRuntimeOverrides(coreWorkspaceItems.filter(item => checkPermission(item.mode))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coreWorkspaceItems, checkPermission, isMenuVisible, getMenuOrderIndex, getUiText]
  );

  const visibleOperations = useMemo(() => {
    const coreModes = new Set(visibleCore.map(i => i.mode));
    return applyRuntimeOverrides(operationsItems.filter(item => !coreModes.has(item.mode) && checkPermission(item.mode)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operationsItems, visibleCore, checkPermission, isMenuVisible, getMenuOrderIndex, getUiText]);

  const visibleIndividual = useMemo(() => {
    const usedModes = new Set([...visibleCore.map(i => i.mode), ...visibleOperations.map(i => i.mode)]);
    return applyRuntimeOverrides(individualToolsItems.filter(item => !usedModes.has(item.mode) && checkPermission(item.mode)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [individualToolsItems, visibleCore, visibleOperations, checkPermission, isMenuVisible, getMenuOrderIndex, getUiText]);

  const customBrandTitle = getUiText('brand.title', '');

  const resolveOwnerSection = (mode: AppMode): SidebarSectionKey | null => {
    const normalizedMode: AppMode = mode === 'profile' ? 'my_work' : mode === 'invitations' ? 'founders' : mode;
    if (visibleCore.some(i => i.mode === normalizedMode)) return 'workspace';
    if (visibleOperations.some(i => i.mode === normalizedMode)) return 'operations';
    if (visibleIndividual.some(i => i.mode === normalizedMode)) return 'individual';
    return null;
  };

  // Collapsed by default except the section containing the current active module
  const [collapsedSections, setCollapsedSections] = useState<Record<SidebarSectionKey, boolean>>(() => {
    const initialOwner = resolveOwnerSection(appMode) || 'workspace';
    return {
      workspace: initialOwner !== 'workspace',
      operations: initialOwner !== 'operations',
      individual: initialOwner !== 'individual'
    };
  });

  // Auto-expand the owning section whenever the user navigates across modules
  // (e.g. Operations -> Market auto-expands Workspace; Profile -> Map Planner auto-expands Operations)
  const prevAppModeRef = useRef<AppMode>(appMode);
  useEffect(() => {
    if (prevAppModeRef.current === appMode) return;
    prevAppModeRef.current = appMode;
    const owner = resolveOwnerSection(appMode);
    if (owner) {
      setCollapsedSections(prev => (prev[owner] ? { ...prev, [owner]: false } : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appMode, visibleCore, visibleOperations, visibleIndividual]);

  const toggleSection = (key: SidebarSectionKey) => {
    setCollapsedSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const isCoreItemActive = (mode: AppMode) =>
    mode === 'my_work' ? appMode === 'my_work' || appMode === 'profile' : appMode === mode;

  const isCoreSectionActive = visibleCore.some(item => isCoreItemActive(item.mode));
  const isOpsSectionActive = visibleOperations.some(
    item => appMode === item.mode || (item.mode === 'founders' && appMode === 'invitations')
  );
  const isIndividualSectionActive = visibleIndividual.some(item => appMode === item.mode);

  const handleCopy = (text: string, type: 'phone' | 'email') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedType(type);
    toast.success(isKa ? 'დაკოპირდა' : 'Copied');
    window.setTimeout(() => setCopiedType(null), 1800);
  };

  const handleNavClick = (mode: AppMode) => {
    onSetAppMode(mode);
    if (isAutoHidden) {
      setIsPeekOpen(false);
    }
  };

  return (
    <>
      {/* Left-edge hover & touch reveal strip when sidebar is auto-hidden */}
      {isAutoHidden && !isPeekOpen && (
        <div
          onMouseEnter={handlePeekEnter}
          className="hidden lg:flex fixed left-0 top-0 bottom-0 w-3.5 z-[2550] items-start pt-2.5 group"
          aria-label={isKa ? 'მენიუს ჩვენება' : 'Reveal navigation sidebar'}
        >
          <button
            type="button"
            onClick={() => setIsPeekOpen(true)}
            onTouchStart={() => setIsPeekOpen(true)}
            title={isKa ? 'მენიუს გახსნა' : 'Open navigation menu'}
            className={`ml-1 w-8 h-9 rounded-lg border shadow-md flex items-center justify-center transition-all cursor-pointer opacity-85 hover:opacity-100 hover:scale-105 ${
              isDark
                ? 'bg-slate-900/95 border-slate-700 text-slate-200 hover:bg-emerald-600 hover:text-white hover:border-emerald-500'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600'
            }`}
          >
            <Menu className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>
      )}

      {/* Touch backdrop when peeking in auto-hide mode */}
      {isAutoHidden && isPeekOpen && (
        <div
          className="hidden lg:block fixed inset-0 z-[2490] bg-slate-950/15"
          onClick={() => setIsPeekOpen(false)}
        />
      )}

      <aside
        onMouseEnter={isAutoHidden ? handlePeekEnter : undefined}
        onMouseLeave={isAutoHidden ? handlePeekLeave : undefined}
        className={`module-sidebar hidden lg:flex w-60 flex-shrink-0 flex-col border-r overflow-hidden transition-transform duration-200 ease-out ${
          isAutoHidden
            ? `fixed left-0 top-0 bottom-0 z-[2560] shadow-2xl ${
                isPeekOpen ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none'
              }`
            : 'relative z-[2000] translate-x-0'
        } ${
          isDark
            ? 'bg-slate-950 text-slate-100 border-slate-800'
            : 'bg-white text-slate-800 border-slate-200'
        }`}
        style={{
          backgroundColor: currentTheme.bgSidebar || undefined,
          borderColor: currentTheme.borderColor || undefined
        }}
      >
      {/* Subtle Full-Bleed AgriMap Emblem Watermark Background inside Collapsible Sidebar */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden flex items-end justify-center pb-14"
      >
        <img
          src={AGRIMAP_LOGO_URL}
          alt=""
          referrerPolicy="no-referrer"
          className={`w-[225px] max-w-none h-auto object-contain transition-opacity duration-300 ${
            isDark
              ? 'opacity-[0.075] brightness-110 contrast-110 rounded-3xl'
              : 'opacity-[0.10] mix-blend-multiply'
          }`}
        />
      </div>

      {/* Prominent Main AgriMap Logo Showcase + Collapsible Toggle + Quiet Role Context */}
      <div
        className={`relative z-10 px-4 pt-3.5 pb-3 border-b ${
          isDark ? 'border-slate-800/90' : 'border-slate-100'
        }`}
      >
        <div className="relative flex flex-col items-center">
          <button
            type="button"
            onClick={toggleAutoHide}
            title={
              isAutoHidden
                ? isKa
                  ? 'მენიუს დამაგრება'
                  : 'Pin navigation sidebar'
                : isKa
                ? 'მენიუს დამალვა (გამოჩნდება მაუსის მიტანით)'
                : 'Auto-hide sidebar (hover left edge to reveal)'
            }
            aria-label={isAutoHidden ? 'Pin sidebar' : 'Hide sidebar'}
            className={`absolute top-0 right-0 w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer z-20 ${
              isAutoHidden
                ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                : isDark
                ? 'border-slate-800 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white'
                : 'border-slate-200 bg-slate-50/90 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {isAutoHidden ? <PanelLeftOpen className="w-4 h-4" /> : <Menu className="w-4 h-4" strokeWidth={2.2} />}
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenHomepage?.();
              if (isAutoHidden) setIsPeekOpen(false);
            }}
            className="cursor-pointer group flex flex-col items-center justify-center w-full pr-8"
            title={isKa ? 'მთავარ დაფაზე გადასვლა' : 'Go to Dashboard'}
          >
            <div
              className={`w-[138px] h-[126px] rounded-2xl flex items-center justify-center overflow-hidden transition-transform duration-200 group-hover:scale-[1.03] ${
                isDark
                  ? 'bg-white/95 p-2 ring-1 ring-[#d4a03a]/60 shadow-md'
                  : 'bg-transparent p-0.5'
              }`}
            >
              <AgriMapLogo
                className={`w-full h-full object-contain ${!isDark ? 'mix-blend-multiply' : ''}`}
              />
            </div>
            {customBrandTitle && (
              <span
                translate="no"
                className={`notranslate mt-1 text-xs font-extrabold tracking-tight truncate max-w-full ${
                  isDark ? 'text-white' : 'text-[#113b22]'
                }`}
              >
                {customBrandTitle}
              </span>
            )}
          </button>
        </div>

        <div className="mt-2 pt-2 border-t border-slate-100/80 dark:border-slate-800/80 flex items-center justify-center gap-1.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
          <span className="truncate">{roleLabel}</span>
          {activeOrg?.name && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate font-semibold text-slate-700 dark:text-slate-300">{activeOrg.name}</span>
            </>
          )}
        </div>
      </div>

      {/* Role-scoped collapsible module navigation */}
      <nav className="relative z-10 flex-1 px-3 py-4 overflow-y-auto space-y-4">
        {/* 1. Workspace */}
        {visibleCore.length > 0 && (
          <div>
            <CollapsibleSectionHeader
              title={isKa ? 'ძირითადი' : 'Workspace'}
              isCollapsed={collapsedSections.workspace}
              hasActiveItem={isCoreSectionActive}
              itemCount={visibleCore.length}
              onToggle={() => toggleSection('workspace')}
              isDark={isDark}
              isKa={isKa}
            />
            {!collapsedSections.workspace && (
              <div className="space-y-0.5">
                {visibleCore.map(item => (
                  <NavRow
                    key={item.mode}
                    icon={item.icon}
                    label={item.label}
                    active={isCoreItemActive(item.mode)}
                    onClick={() => handleNavClick(item.mode)}
                    isDark={isDark}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* 2. Operations */}
        {visibleOperations.length > 0 && (
          <div>
            <CollapsibleSectionHeader
              title={isKa ? 'ოპერაციები' : 'Operations'}
              isCollapsed={collapsedSections.operations}
              hasActiveItem={isOpsSectionActive}
              itemCount={visibleOperations.length}
              onToggle={() => toggleSection('operations')}
              isDark={isDark}
              isKa={isKa}
            />
            {!collapsedSections.operations && (
              <div className="space-y-0.5">
                {visibleOperations.map(item => (
                  <NavRow
                    key={item.mode}
                    icon={item.icon}
                    label={item.label}
                    active={appMode === item.mode || (item.mode === 'founders' && appMode === 'invitations')}
                    onClick={() => handleNavClick(item.mode)}
                    isDark={isDark}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. Individual Tools & Labs */}
        {visibleIndividual.length > 0 && (
          <div>
            <CollapsibleSectionHeader
              title={isKa ? 'ინსტრუმენტები' : 'Tools'}
              isCollapsed={collapsedSections.individual}
              hasActiveItem={isIndividualSectionActive}
              itemCount={visibleIndividual.length}
              onToggle={() => toggleSection('individual')}
              isDark={isDark}
              isKa={isKa}
            />
            {!collapsedSections.individual && (
              <div className="space-y-0.5">
                {visibleIndividual.map(item => (
                  <NavRow
                    key={item.mode}
                    icon={item.icon}
                    label={item.label}
                    active={appMode === item.mode}
                    onClick={() => handleNavClick(item.mode)}
                    isDark={isDark}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </nav>

      {/* Quiet footer actions — Guide + Support */}
      {(isMenuVisible('guide') || isMenuVisible('support')) && (
        <div
          className={`relative z-10 px-3 py-3 border-t space-y-0.5 ${
            isDark ? 'border-slate-800/90' : 'border-slate-100'
          }`}
        >
          {isMenuVisible('guide') && (
            <NavRow
              icon={<BookOpen className="h-[18px] w-[18px]" />}
              label={getUiText('nav.guide', isKa ? 'გზამკვლევი' : 'Help & Guide')}
              active={appMode === 'guide'}
              onClick={() => handleNavClick('guide')}
              isDark={isDark}
            />
          )}
          {isMenuVisible('support') && (
            <NavRow
              icon={<Headphones className="h-[18px] w-[18px]" />}
              label={getUiText('nav.support', isKa ? 'მხარდაჭერა' : 'Support')}
              active={false}
              onClick={() => setIsContactOpen(true)}
              isDark={isDark}
            />
          )}
        </div>
      )}

      {isContactOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          onClick={() => setIsContactOpen(false)}
        >
          <div
            className={`rounded-2xl p-6 max-w-md w-full border shadow-xl relative ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={e => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsContactOpen(false)}
              className="absolute top-4 right-4 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold">
                  {isKa ? 'მხარდაჭერის ცენტრი' : 'Support Center'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isKa ? 'პირდაპირი კავშირი გუნდთან' : 'Direct technical support'}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className={`p-3.5 rounded-xl border flex items-center justify-between ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center gap-3">
                  <Phone className="h-4 w-4 text-emerald-600" />
                  <div>
                    <p className="text-[11px] text-slate-500">{isKa ? 'ტელეფონი' : 'Phone'}</p>
                    <a href="tel:+995595124747" className="text-sm font-semibold tabular-nums hover:text-emerald-600">
                      +995 595 124 747
                    </a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('+995595124747', 'phone')}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Copy phone"
                >
                  {copiedType === 'phone' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-slate-400" />}
                </button>
              </div>

              <div className={`p-3.5 rounded-xl border flex items-center justify-between ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <Mail className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500">{isKa ? 'ელ-ფოსტა' : 'Email'}</p>
                    <a href="mailto:support@agrimap.pro" className="text-sm font-semibold truncate block hover:text-emerald-600">
                      support@agrimap.pro
                    </a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('support@agrimap.pro', 'email')}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  aria-label="Copy email"
                >
                  {copiedType === 'email' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-slate-400" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
    </>
  );
};

export default Sidebar;
