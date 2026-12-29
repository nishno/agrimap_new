import React, { useMemo, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, ExternalLink, Info, ShieldAlert, X } from 'lucide-react';
import { useRuntimeConfig } from '../contexts/RuntimeConfigContext';
import type { RuntimePopupItem, RuntimePopupSeverity } from '../services/runtimeConfigService';

interface RuntimePopupsOverlayProps {
  userRoles?: string[];
  activeOrgRole?: string;
}

const DISMISSED_STORAGE_KEY = 'agrimap_dismissed_runtime_popups_v1';

function readDismissedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeRoleToken(role: string): string {
  return role.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function matchesTargetRole(targetRole: string, userRoles: string[], activeOrgRole?: string): boolean {
  const normalizedTarget = normalizeRoleToken(targetRole || 'all');
  if (!normalizedTarget || normalizedTarget === 'all' || normalizedTarget === '*') {
    return true;
  }
  const candidateRoles = [...userRoles, ...(activeOrgRole ? [activeOrgRole] : [])].map(normalizeRoleToken);
  return candidateRoles.includes(normalizedTarget);
}

const SEVERITY_STYLES: Record<
  RuntimePopupSeverity,
  {
    banner: string;
    icon: React.ComponentType<{ className?: string }>;
    badge: string;
  }
> = {
  info: {
    banner:
      'bg-emerald-50/95 dark:bg-[#132920]/95 border-emerald-200 dark:border-emerald-800/80 text-emerald-950 dark:text-emerald-50',
    icon: Info,
    badge: 'text-emerald-600 dark:text-emerald-400',
  },
  success: {
    banner:
      'bg-teal-50/95 dark:bg-[#112a24]/95 border-teal-200 dark:border-teal-800/80 text-teal-950 dark:text-teal-50',
    icon: CheckCircle2,
    badge: 'text-teal-600 dark:text-teal-400',
  },
  warning: {
    banner:
      'bg-amber-50/95 dark:bg-[#2a2112]/95 border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-50',
    icon: AlertTriangle,
    badge: 'text-amber-600 dark:text-amber-400',
  },
  critical: {
    banner:
      'bg-rose-50/95 dark:bg-[#2c1317]/95 border-rose-300 dark:border-rose-700/80 text-rose-950 dark:text-rose-50',
    icon: ShieldAlert,
    badge: 'text-rose-600 dark:text-rose-400',
  },
};

export const RuntimePopupsOverlay: React.FC<RuntimePopupsOverlayProps> = ({ userRoles = [], activeOrgRole }) => {
  const { activePopups } = useRuntimeConfig();
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => readDismissedIds());

  const handleDismiss = (id: string) => {
    setDismissedIds(prev => {
      const next = Array.from(new Set([...prev, id]));
      try {
        window.sessionStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore sessionStorage errors
      }
      return next;
    });
  };

  const visiblePopups = useMemo<RuntimePopupItem[]>(() => {
    return activePopups.filter(
      p => p.enabled && !dismissedIds.includes(p.id) && matchesTargetRole(p.targetRole, userRoles, activeOrgRole)
    );
  }, [activePopups, dismissedIds, userRoles, activeOrgRole]);

  const banners = visiblePopups.filter(p => (p.displayMode || 'banner') !== 'modal');
  const modals = visiblePopups.filter(p => p.displayMode === 'modal');
  const topModal = modals[0] || null;

  if (banners.length === 0 && !topModal) return null;

  return (
    <>
      {/* Live Non-blocking Top Banners */}
      {banners.length > 0 && (
        <div className="px-3 pt-2 space-y-1.5 z-30 shrink-0">
          {banners.map(popup => {
            const sev = SEVERITY_STYLES[popup.severity || 'info'] || SEVERITY_STYLES.info;
            const Icon = sev.icon;
            return (
              <div
                key={popup.id}
                role="status"
                className={`flex items-start sm:items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border shadow-sm backdrop-blur-sm transition-all ${sev.banner}`}
              >
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${sev.badge}`} />
                  <div className="min-w-0">
                    <span className="text-xs font-bold mr-2">{popup.title}</span>
                    {popup.message && <span className="text-xs opacity-90">{popup.message}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {popup.ctaLabel && popup.ctaUrl && (
                    <a
                      href={popup.ctaUrl}
                      target={popup.ctaUrl.startsWith('http') ? '_blank' : undefined}
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                    >
                      <span>{popup.ctaLabel}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDismiss(popup.id)}
                    className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label="Close announcement"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Announcement Modal */}
      {topModal && (
        <div
          className="fixed inset-0 z-[99990] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#11241c] border border-slate-200 dark:border-emerald-900/70 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-emerald-900/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{topModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => handleDismiss(topModal.id)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
              {topModal.message}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0d1c16] border-t border-slate-100 dark:border-emerald-900/50 flex items-center justify-end gap-2">
              {topModal.ctaLabel && topModal.ctaUrl && (
                <a
                  href={topModal.ctaUrl}
                  target={topModal.ctaUrl.startsWith('http') ? '_blank' : undefined}
                  rel="noopener noreferrer"
                  onClick={() => handleDismiss(topModal.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                >
                  <span>{topModal.ctaLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => handleDismiss(topModal.id)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-200 hover:bg-slate-300 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-slate-800 dark:text-emerald-100 transition-colors cursor-pointer"
              >
                გასაგებია
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
