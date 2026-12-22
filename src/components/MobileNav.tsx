import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Wallet,
  MessageSquare,
  Sparkles,
  CheckSquare,
  Map,
  FlaskConical,
  Package,
  Boxes,
  Landmark,
  Briefcase,
  Store,
  Wrench,
  BookOpen,
  Cpu,
  ShieldCheck,
  SlidersHorizontal,
  FileText,
  Shield,
  Plus,
  Minus,
  X
} from 'lucide-react';
import { canUseDraftPlanner, canUseManagementTools, type AppMode, type Membership, type Organization, type User } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { getRoleLabelKa, getRolePrimaryMobileTabs, resolveEffectiveRole } from '../utils/roleAccessPolicy';

interface MobileNavProps {
  appMode: AppMode;
  onSetAppMode: (mode: AppMode) => void;
  checkPermission: (mode: AppMode) => boolean;
  currentUser?: User | null;
  activeOrg?: Organization | null;
  memberships?: Membership[];
}

type MobileGroupKey = 'workspace' | 'operations' | 'individual';

interface NavEntry {
  mode: AppMode;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  group: MobileGroupKey;
}

const MobileNav: React.FC<MobileNavProps> = ({
  appMode,
  onSetAppMode,
  checkPermission,
  currentUser = null,
  activeOrg = null,
  memberships = []
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const hasManagementTools = canUseManagementTools(currentUser, activeOrg?.id ?? null, memberships);
  const isDraftPlannerUser = canUseDraftPlanner(currentUser, memberships);
  const effectiveRole = useMemo(
    () => resolveEffectiveRole(currentUser, activeOrg, memberships),
    [currentUser, activeOrg, memberships]
  );

  const catalog: Record<string, NavEntry> = useMemo(() => ({
    dashboard: { mode: 'dashboard', icon: Home, label: isKa ? 'მთავარი' : 'Home', group: 'workspace' },
    ai: { mode: 'ai', icon: Sparkles, label: isKa ? 'AI გეგმა' : 'AI Plan', group: 'workspace' },
    community: {
      mode: 'community',
      icon: MessageSquare,
      label: hasManagementTools ? (isKa ? 'ჩათი' : 'Chat') : (isKa ? 'კავშირი' : 'Connect'),
      group: 'workspace'
    },
    marketplace: { mode: 'marketplace', icon: Store, label: isKa ? 'მარკეტი' : 'Market', group: 'workspace' },
    my_work: { mode: 'my_work', icon: Wallet, label: isKa ? 'ჩემი საქმე' : 'My Work', group: 'workspace' },

    design: {
      mode: 'design',
      icon: Map,
      label: isDraftPlannerUser && !hasManagementTools ? (isKa ? 'პრევიუ' : 'Preview') : (isKa ? 'რუკა' : 'Map'),
      group: 'operations'
    },
    agronomy: { mode: 'agronomy', icon: FlaskConical, label: isKa ? 'აგრონომია' : 'Agronomy', group: 'operations' },
    tasks: { mode: 'tasks', icon: CheckSquare, label: isKa ? 'დავალებ.' : 'Tasks', group: 'operations' },
    harvesting: { mode: 'harvesting', icon: Package, label: isKa ? 'მოსავალი' : 'Harvest', group: 'operations' },
    stock: { mode: 'stock', icon: Boxes, label: isKa ? 'საწყობი' : 'Stock', group: 'operations' },
    accounting: { mode: 'accounting', icon: Landmark, label: isKa ? 'ბუღალტ.' : 'Accounts', group: 'operations' },
    system: { mode: 'system', icon: Briefcase, label: isKa ? 'ველი' : 'Field', group: 'operations' },
    founders: { mode: 'founders', icon: ShieldCheck, label: isKa ? 'კომპანია' : 'Founders', group: 'operations' },

    tools: { mode: 'tools', icon: Wrench, label: isKa ? 'ხელსაწყო' : 'Tools', group: 'individual' },
    labs: { mode: 'labs', icon: Cpu, label: isKa ? 'ლაბი' : 'Labs', group: 'individual' },
    personalization: { mode: 'personalization', icon: SlidersHorizontal, label: isKa ? 'თემები' : 'Themes', group: 'individual' },
    logs: { mode: 'logs', icon: FileText, label: isKa ? 'ლოგები' : 'Logs', group: 'individual' },
    admin: { mode: 'admin', icon: Shield, label: isKa ? 'ადმინი' : 'Admin', group: 'individual' },
    guide: { mode: 'guide', icon: BookOpen, label: isKa ? 'დახმარება' : 'Guide', group: 'individual' }
  }), [isKa, hasManagementTools, isDraftPlannerUser]);

  const { primaryTabs, overflowTabs, groupedOverflow } = useMemo(() => {
    const orderedCandidates: AppMode[] = [
      'dashboard',
      'agronomy',
      'accounting',
      'my_work',
      'design',
      'tasks',
      'harvesting',
      'stock',
      'ai',
      'community',
      'marketplace',
      'system',
      'founders',
      'tools',
      'labs',
      'personalization',
      'logs',
      'admin',
      'guide'
    ];

    const permitted = orderedCandidates.filter((mode) => Boolean(catalog[mode]) && checkPermission(mode));
    const rolePrimary = getRolePrimaryMobileTabs(effectiveRole).filter((mode) => permitted.includes(mode));

    const primaries: AppMode[] = [...rolePrimary];
    for (const mode of permitted) {
      if (primaries.length >= 4) break;
      if (!primaries.includes(mode)) primaries.push(mode);
    }

    const overflowModes = permitted.filter((mode) => !primaries.includes(mode));

    if (overflowModes.length === 1 && primaries.length <= 4) {
      primaries.push(overflowModes[0]);
      return {
        primaryTabs: primaries.map((m) => catalog[m]),
        overflowTabs: [] as NavEntry[],
        groupedOverflow: { workspace: [] as NavEntry[], operations: [] as NavEntry[], individual: [] as NavEntry[] }
      };
    }

    const overflowEntries = overflowModes.map((m) => catalog[m]);
    return {
      primaryTabs: primaries.map((m) => catalog[m]),
      overflowTabs: overflowEntries,
      groupedOverflow: {
        workspace: overflowEntries.filter((e) => e.group === 'workspace'),
        operations: overflowEntries.filter((e) => e.group === 'operations'),
        individual: overflowEntries.filter((e) => e.group === 'individual')
      }
    };
  }, [catalog, checkPermission, effectiveRole]);

  const isModeActive = (mode: AppMode) => {
    if (mode === 'my_work') return appMode === 'my_work' || appMode === 'profile';
    if (mode === 'founders') return appMode === 'founders' || appMode === 'invitations';
    return appMode === mode;
  };

  const resolveActiveGroup = (mode: AppMode): MobileGroupKey => {
    const normalized = mode === 'profile' ? 'my_work' : mode === 'invitations' ? 'founders' : mode;
    return catalog[normalized]?.group || 'workspace';
  };

  const [collapsedGroups, setCollapsedGroups] = useState<Record<MobileGroupKey, boolean>>({
    workspace: false,
    operations: false,
    individual: true
  });

  const prevModeRef = useRef<AppMode>(appMode);
  useEffect(() => {
    if (prevModeRef.current === appMode) return;
    prevModeRef.current = appMode;
    const targetGroup = resolveActiveGroup(appMode);
    setCollapsedGroups((prev) => (prev[targetGroup] ? { ...prev, [targetGroup]: false } : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appMode]);

  const toggleGroup = (key: MobileGroupKey) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isOverflowActive = overflowTabs.some((entry) => isModeActive(entry.mode));

  const handleSelectMode = (mode: AppMode) => {
    setIsMoreOpen(false);
    onSetAppMode(mode);
  };

  const allSheetSections: Array<{ key: MobileGroupKey; title: string; items: NavEntry[] }> = [
    { key: 'workspace', title: isKa ? 'ძირითადი (Workspace)' : 'Workspace', items: groupedOverflow.workspace },
    { key: 'operations', title: isKa ? 'სამუშაო მოდულები' : 'Operations', items: groupedOverflow.operations },
    { key: 'individual', title: isKa ? 'ინდივიდუალური ხელსაწყოები' : 'Individual Tools', items: groupedOverflow.individual }
  ];
  const sheetSections = allSheetSections.filter((s) => s.items.length > 0);

  const totalBarSlots = primaryTabs.length + (overflowTabs.length > 0 ? 1 : 0);

  return (
    <>
      {/* Slide-Up "+" More Sheet — Symmetrical responsive 2-col (phone) / 3-col (tablet) layout */}
      {isMoreOpen && overflowTabs.length > 0 && (
        <div
          className="lg:hidden fixed inset-0 z-[3200] flex flex-col justify-end bg-slate-950/50 backdrop-blur-[2px]"
          onClick={() => setIsMoreOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 px-4 sm:px-6 pt-3 pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.75rem))] shadow-2xl max-h-[82dvh] overflow-y-auto w-full max-w-3xl mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-3" />

            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {isKa ? 'ყველა მოდული და ხელსაწყო' : 'All Modules & Tools'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {getRoleLabelKa(effectiveRole, isKa)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMoreOpen(false)}
                className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label={isKa ? 'დახურვა' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 mt-4">
              {sheetSections.map((section) => {
                const isCollapsed = collapsedGroups[section.key];
                const hasActive = section.items.some((item) => isModeActive(item.mode));
                return (
                  <div key={section.key} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleGroup(section.key)}
                        aria-expanded={!isCollapsed}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left py-1 cursor-pointer"
                      >
                        <span
                          className={`text-xs font-semibold truncate ${
                            hasActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {section.title}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                          {section.items.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleGroup(section.key)}
                        aria-expanded={!isCollapsed}
                        aria-label={isCollapsed ? (isKa ? 'გაშლა' : 'Expand') : (isKa ? 'შეკეცვა' : 'Collapse')}
                        className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        {isCollapsed ? <Plus className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {!isCollapsed && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {section.items.map((item) => {
                          const Icon = item.icon;
                          const active = isModeActive(item.mode);
                          return (
                            <button
                              key={item.mode}
                              type="button"
                              onClick={() => handleSelectMode(item.mode)}
                              className={`h-[56px] w-full min-w-0 px-3 rounded-2xl border flex items-center gap-2.5 text-left transition-colors cursor-pointer overflow-hidden ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                  : 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Icon
                                className={`w-5 h-5 shrink-0 ${
                                  active ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                                strokeWidth={1.9}
                              />
                              <span className="text-xs font-semibold truncate flex-1 leading-tight">
                                {item.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Symmetrical Fixed Bottom Bar (Phones & Tablets < lg) */}
      <nav
        role="navigation"
        aria-label={isKa ? 'მობილური ნავიგაცია' : 'Mobile Navigation'}
        className={`lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-[#0d1527]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 pb-[env(safe-area-inset-bottom)] ${
          isMoreOpen ? 'z-[3250]' : 'z-[3000]'
        }`}
      >
        <div
          className="grid h-[64px] w-full max-w-2xl mx-auto px-1.5 sm:px-3 gap-1 items-center"
          style={{
            gridTemplateColumns: `repeat(${totalBarSlots}, minmax(0, 1fr))`
          }}
        >
          {primaryTabs.map((item) => {
            const Icon = item.icon;
            const active = isModeActive(item.mode);
            return (
              <button
                key={item.mode}
                type="button"
                data-mobile-nav-mode={item.mode}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelectMode(item.mode)}
                className={`min-w-0 w-full h-[52px] px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors touch-manipulation select-none cursor-pointer relative overflow-hidden ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-500/10'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-full bg-emerald-600 dark:bg-emerald-400" />
                )}
                <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.2 : 1.85} />
                <span
                  className={`text-[10px] sm:text-[11px] leading-none w-full text-center truncate px-0.5 ${
                    active ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}

          {overflowTabs.length > 0 && (
            <button
              type="button"
              onClick={() => setIsMoreOpen((prev) => !prev)}
              aria-expanded={isMoreOpen}
              aria-label={isKa ? 'მეტი მოდულები' : 'More modules'}
              className={`min-w-0 w-full h-[52px] px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors touch-manipulation select-none cursor-pointer relative overflow-hidden ${
                isMoreOpen || isOverflowActive
                  ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-500/10'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {(isMoreOpen || isOverflowActive) && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-full bg-emerald-600 dark:bg-emerald-400" />
              )}
              <span
                className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-transform duration-150 ${
                  isMoreOpen
                    ? 'bg-emerald-600 text-white rotate-45'
                    : isOverflowActive
                    ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
              </span>
              <span
                className={`text-[10px] sm:text-[11px] leading-none w-full text-center truncate px-0.5 ${
                  isMoreOpen || isOverflowActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {isKa ? 'მეტი' : 'More'}
              </span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
};

export default MobileNav;
