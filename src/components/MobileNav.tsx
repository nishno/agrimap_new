import React, { useMemo, useState } from 'react';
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
  MoreHorizontal,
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

interface NavEntry {
  mode: AppMode;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
}

const MobileNav: React.FC<MobileNavProps> = ({
  appMode,
  onSetAppMode,
  checkPermission,
  currentUser = null,
  activeOrg = null,
  memberships = []
}) => {
  const { t, language } = useLanguage();
  const isKa = language === 'ka';
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const hasManagementTools = canUseManagementTools(currentUser, activeOrg?.id ?? null, memberships);
  const isDraftPlannerUser = canUseDraftPlanner(currentUser, memberships);
  const effectiveRole = useMemo(
    () => resolveEffectiveRole(currentUser, activeOrg, memberships),
    [currentUser, activeOrg, memberships]
  );

  const catalog: Record<string, NavEntry> = useMemo(() => ({
    dashboard: { mode: 'dashboard', icon: Home, label: isKa ? 'მთავარი' : 'Home' },
    my_work: { mode: 'my_work', icon: Wallet, label: isKa ? 'ჩემი საქმე' : 'My Work' },
    community: { mode: 'community', icon: MessageSquare, label: hasManagementTools ? (isKa ? 'ჩათი' : 'Chat') : (isKa ? 'ძიება' : 'Jobs') },
    ai: { mode: 'ai', icon: Sparkles, label: isKa ? 'AI გეგმა' : 'AI Plan' },
    agronomy: { mode: 'agronomy', icon: FlaskConical, label: isKa ? 'აგრონომია' : 'Agronomy' },
    accounting: { mode: 'accounting', icon: Landmark, label: isKa ? 'ბუღალტ.' : 'Accounts' },
    tasks: { mode: 'tasks', icon: CheckSquare, label: isKa ? 'დავალებ.' : 'Tasks' },
    design: { mode: 'design', icon: Map, label: isDraftPlannerUser && !hasManagementTools ? (isKa ? 'პრევიუ' : 'Preview') : (isKa ? 'რუკა' : 'Map') },
    harvesting: { mode: 'harvesting', icon: Package, label: isKa ? 'მოსავალი' : 'Harvest' },
    stock: { mode: 'stock', icon: Boxes, label: isKa ? 'საწყობი' : 'Stock' },
    system: { mode: 'system', icon: Briefcase, label: isKa ? 'ველი' : 'Field' },
    marketplace: { mode: 'marketplace', icon: Store, label: isKa ? 'მარკეტი' : 'Market' },
    tools: { mode: 'tools', icon: Wrench, label: isKa ? 'ხელსაწყო' : 'Tools' },
    labs: { mode: 'labs', icon: Cpu, label: isKa ? 'ლაბი' : 'Labs' },
    founders: { mode: 'founders', icon: ShieldCheck, label: isKa ? 'HR/სეიფი' : 'Founders' },
    guide: { mode: 'guide', icon: BookOpen, label: isKa ? 'დახმარება' : 'Guide' }
  }), [isKa, hasManagementTools, isDraftPlannerUser, t]);

  const { primaryTabs, overflowTabs } = useMemo(() => {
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
      'system',
      'marketplace',
      'founders',
      'tools',
      'labs',
      'guide'
    ];

    const permitted = orderedCandidates.filter((mode) => Boolean(catalog[mode]) && checkPermission(mode));
    const rolePrimary = getRolePrimaryMobileTabs(effectiveRole).filter((mode) => permitted.includes(mode));

    const primaries: AppMode[] = [...rolePrimary];
    for (const mode of permitted) {
      if (primaries.length >= 4) break;
      if (!primaries.includes(mode)) primaries.push(mode);
    }

    const overflow = permitted.filter((mode) => !primaries.includes(mode));

    // If only 1 overflow item exists, place it directly in slot 5 instead of an unnecessary "More" sheet
    if (overflow.length === 1 && primaries.length <= 4) {
      primaries.push(overflow[0]);
      return {
        primaryTabs: primaries.map((m) => catalog[m]),
        overflowTabs: [] as NavEntry[]
      };
    }

    return {
      primaryTabs: primaries.map((m) => catalog[m]),
      overflowTabs: overflow.map((m) => catalog[m])
    };
  }, [catalog, checkPermission, effectiveRole]);

  const isModeActive = (mode: AppMode) => {
    if (mode === 'my_work') return appMode === 'my_work' || appMode === 'profile';
    if (mode === 'tools') return appMode === 'tools' || appMode === 'logs' || appMode === 'admin';
    return appMode === mode;
  };

  const isOverflowActive = overflowTabs.some((entry) => isModeActive(entry.mode));

  const handleSelectMode = (mode: AppMode) => {
    setIsMoreOpen(false);
    onSetAppMode(mode);
  };

  return (
    <>
      {/* Slide-Up Bottom Sheet for Secondary Role Modules */}
      {isMoreOpen && overflowTabs.length > 0 && (
        <div
          className="lg:hidden fixed inset-0 z-[3200] flex flex-col justify-end bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setIsMoreOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 px-4 pt-3 pb-6 shadow-2xl max-h-[75dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-3" />
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {isKa ? 'დამატებითი მოდულები' : 'More Modules'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {getRoleLabelKa(effectiveRole, isKa)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMoreOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label={isKa ? 'დახურვა' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 mt-4">
              {overflowTabs.map((item) => {
                const Icon = item.icon;
                const active = isModeActive(item.mode);
                return (
                  <button
                    key={item.mode}
                    type="button"
                    onClick={() => handleSelectMode(item.mode)}
                    className={`min-h-[52px] px-3.5 py-2.5 rounded-2xl border flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:bg-emerald-50'
                    }`}
                  >
                    <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} strokeWidth={1.9} />
                    <span className="text-xs font-semibold truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Fixed 60px Clean Mobile Bottom Bar (<= 15% sticky cap together with 52px top bar) */}
      <nav
        role="navigation"
        aria-label={isKa ? 'მობილური ნავიგაცია' : 'Mobile Navigation'}
        className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-[#0d1527]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 z-[3000] pb-safe"
      >
        <div
          className="grid h-[60px] max-w-xl mx-auto px-1"
          style={{
            gridTemplateColumns: `repeat(${primaryTabs.length + (overflowTabs.length > 0 ? 1 : 0)}, minmax(0, 1fr))`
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
                className={`flex flex-col items-center justify-center min-h-[48px] px-1 rounded-xl transition-colors touch-manipulation select-none cursor-pointer relative ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-full bg-emerald-600 dark:bg-emerald-400" />
                )}
                <Icon className="w-5 h-5 shrink-0" strokeWidth={active ? 2.2 : 1.85} />
                <span className={`text-[10px] leading-tight mt-1 whitespace-nowrap truncate max-w-full ${active ? 'font-bold' : 'font-medium'}`}>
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
              className={`flex flex-col items-center justify-center min-h-[48px] px-1 rounded-xl transition-colors touch-manipulation select-none cursor-pointer relative ${
                isMoreOpen || isOverflowActive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {(isMoreOpen || isOverflowActive) && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-full bg-emerald-600 dark:bg-emerald-400" />
              )}
              <MoreHorizontal className="w-5 h-5 shrink-0" strokeWidth={2} />
              <span className={`text-[10px] leading-tight mt-1 whitespace-nowrap ${isMoreOpen || isOverflowActive ? 'font-bold' : 'font-medium'}`}>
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
