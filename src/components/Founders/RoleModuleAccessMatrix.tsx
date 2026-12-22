import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save, Shield, Check } from 'lucide-react';
import { toast } from 'sonner';
import {
  getDefaultRoleModuleAccess,
  type AppMode,
  type Organization,
  type UserRole
} from '../../types';
import {
  FOUNDER_CONFIGURABLE_MODULES,
  FOUNDER_CONFIGURABLE_ROLES,
  getRoleLabelKa
} from '../../utils/roleAccessPolicy';
import { db, doc, setDoc } from '../../firebase';
import { USE_FIREBASE } from '../../config';

interface RoleModuleAccessMatrixProps {
  activeOrg: Organization | null;
  onUpdateOrg?: (org: Organization) => void;
  isKa: boolean;
}

type OverridesMap = Partial<Record<UserRole, Partial<Record<AppMode, boolean>>>>;

export const RoleModuleAccessMatrix: React.FC<RoleModuleAccessMatrixProps> = ({
  activeOrg,
  onUpdateOrg,
  isKa
}) => {
  const [draft, setDraft] = useState<OverridesMap>({});
  const [selectedMobileRole, setSelectedMobileRole] = useState<UserRole>(FOUNDER_CONFIGURABLE_ROLES[0]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(activeOrg?.roleModuleOverrides ? JSON.parse(JSON.stringify(activeOrg.roleModuleOverrides)) : {});
  }, [activeOrg?.id, activeOrg?.roleModuleOverrides]);

  const isDirty = useMemo(() => {
    const baseline = activeOrg?.roleModuleOverrides || {};
    return JSON.stringify(draft) !== JSON.stringify(baseline);
  }, [draft, activeOrg?.roleModuleOverrides]);

  const getEffectiveValue = (role: UserRole, mode: AppMode): { enabled: boolean; isOverridden: boolean; defaultEnabled: boolean } => {
    const defaultEnabled = getDefaultRoleModuleAccess(role, mode) !== 'none';
    const override = draft[role]?.[mode];
    if (typeof override === 'boolean') {
      return {
        enabled: override,
        isOverridden: override !== defaultEnabled,
        defaultEnabled
      };
    }
    return { enabled: defaultEnabled, isOverridden: false, defaultEnabled };
  };

  const toggleCell = (role: UserRole, mode: AppMode) => {
    const { enabled, defaultEnabled } = getEffectiveValue(role, mode);
    const nextEnabled = !enabled;
    setDraft(prev => {
      const next: OverridesMap = { ...prev };
      const roleMap: Partial<Record<AppMode, boolean>> = { ...(next[role] || {}) };
      if (nextEnabled === defaultEnabled) {
        delete roleMap[mode];
      } else {
        roleMap[mode] = nextEnabled;
      }
      if (Object.keys(roleMap).length === 0) {
        delete next[role];
      } else {
        next[role] = roleMap;
      }
      return next;
    });
  };

  const resetAllToDefaults = () => {
    setDraft({});
  };

  const handleSave = async () => {
    if (!activeOrg) return;
    setSaving(true);
    try {
      const updatedOrg: Organization = {
        ...activeOrg,
        roleModuleOverrides: draft
      };
      if (USE_FIREBASE) {
        await setDoc(
          doc(db, 'organizations', activeOrg.id),
          { roleModuleOverrides: draft },
          { merge: true }
        );
      }
      onUpdateOrg?.(updatedOrg);
      toast.success(
        isKa
          ? 'როლების მოდულების წვდომა შეინახა'
          : 'Role module visibility saved'
      );
    } catch (err) {
      console.error('[RoleModuleAccessMatrix] Failed to save overrides:', err);
      toast.error(
        isKa
          ? 'შენახვა ვერ მოხერხდა, სცადეთ თავიდან'
          : 'Could not save role module settings'
      );
    } finally {
      setSaving(false);
    }
  };

  if (!activeOrg) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 text-sm text-slate-500">
        {isKa
          ? 'აირჩიეთ აქტიური კომპანია როლების მოდულების სამართავად.'
          : 'Select an active company to customize per-role module visibility.'}
      </div>
    );
  }

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {isKa ? 'როლების სამუშაო მოდულების მართვა' : 'Role Workspace Module Access'}
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isKa
              ? `${activeOrg.name} · თითოეული როლი ხედავს მხოლოდ მონიშნულ მოდულებს (დესკტოპზეც და მობილურზეც).`
              : `${activeOrg.name} · Each role only sees the enabled modules across desktop and mobile.`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={resetAllToDefaults}
            disabled={Object.keys(draft).length === 0 || saving}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isKa ? 'სტანდარტზე დაბრუნება' : 'Reset Defaults'}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!isDirty || saving}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? (isKa ? 'ინახება...' : 'Saving...') : isKa ? 'შენახვა' : 'Save Access'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Role Selector + Checklist (< md) */}
      <div className="md:hidden space-y-3">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {FOUNDER_CONFIGURABLE_ROLES.map(role => {
            const active = selectedMobileRole === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => setSelectedMobileRole(role)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                {getRoleLabelKa(role, isKa)}
              </button>
            );
          })}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {FOUNDER_CONFIGURABLE_MODULES.map(mod => {
            const state = getEffectiveValue(selectedMobileRole, mod.mode);
            return (
              <button
                key={mod.mode}
                type="button"
                onClick={() => toggleCell(selectedMobileRole, mod.mode)}
                className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {isKa ? mod.labelKa : mod.labelEn}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {state.isOverridden
                      ? (isKa ? 'შეცვლილია დამფუძნებლის მიერ' : 'Custom override')
                      : (isKa ? 'როლის სტანდარტი' : 'Role default')}
                  </p>
                </div>
                <span
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    state.enabled ? 'bg-emerald-600 justify-end' : 'bg-slate-200 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Matrix Table (>= md) */}
      <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 px-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300 sticky left-0 bg-slate-50 dark:bg-slate-950 z-10 min-w-[160px]">
                {isKa ? 'მოდული' : 'Module'}
              </th>
              {FOUNDER_CONFIGURABLE_ROLES.map(role => (
                <th
                  key={role}
                  className="py-2.5 px-2.5 text-center text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  {getRoleLabelKa(role, isKa)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {FOUNDER_CONFIGURABLE_MODULES.map(mod => (
              <tr
                key={mod.mode}
                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td className="py-2.5 px-3.5 text-xs font-medium text-slate-800 dark:text-slate-200 sticky left-0 bg-white dark:bg-slate-900 whitespace-nowrap">
                  {isKa ? mod.labelKa : mod.labelEn}
                </td>
                {FOUNDER_CONFIGURABLE_ROLES.map(role => {
                  const state = getEffectiveValue(role, mod.mode);
                  return (
                    <td key={role} className="py-2 px-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => toggleCell(role, mod.mode)}
                        aria-pressed={state.enabled}
                        title={
                          state.isOverridden
                            ? isKa
                              ? 'შეცვლილია (დააჭირეთ გადასართავად)'
                              : 'Custom override (click to toggle)'
                            : isKa
                            ? 'როლის სტანდარტი (დააჭირეთ გადასართავად)'
                            : 'Role default (click to toggle)'
                        }
                        className={`w-8 h-8 mx-auto rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                          state.enabled
                            ? state.isOverridden
                              ? 'bg-emerald-600 border-emerald-600 text-white ring-2 ring-emerald-200 dark:ring-emerald-900'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : state.isOverridden
                            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-400'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        {state.enabled ? <Check className="w-4 h-4" /> : <span className="w-2 h-0.5 bg-current rounded-full" />}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default RoleModuleAccessMatrix;
