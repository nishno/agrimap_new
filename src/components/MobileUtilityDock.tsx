import React, { useEffect, useRef, useState } from 'react';
import { Plus, X, Sparkles, MessageSquare, Video, StickyNote, Wallet } from 'lucide-react';
import type { RolePopupCapabilities } from '../utils/roleAccessPolicy';

interface MobileUtilityDockProps {
  isKa: boolean;
  capabilities: RolePopupCapabilities;
  isGuest: boolean;
  onOpenAssistant: () => void;
  onOpenChat: () => void;
  onOpenMeet: () => void;
  onOpenNotes: () => void;
  onOpenAiTopUp: () => void;
}

/**
 * Single Collapsible Mobile Utility FAB (< lg only).
 * - Consolidates role-permitted floating tools (AI Assistant, Chat, Meet, Voice Notes, GEL Top-Up)
 *   into one clean 44x44px button positioned neatly above the 60px bottom tab bar.
 * - Map-Aware Auto-Tuck: Automatically collapses and dims whenever the user interacts with
 *   any Leaflet map canvas (.leaflet-container) so map panning, zooming, and pinning are never blocked.
 */
export const MobileUtilityDock: React.FC<MobileUtilityDockProps> = ({
  isKa,
  capabilities,
  isGuest,
  onOpenAssistant,
  onOpenChat,
  onOpenMeet,
  onOpenNotes,
  onOpenAiTopUp
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMapInteracting, setIsMapInteracting] = useState(false);
  const restoreTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleMapPointerStart = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target || !target.closest('.leaflet-container')) return;
      setIsOpen(false);
      setIsMapInteracting(true);
      if (restoreTimerRef.current) {
        window.clearTimeout(restoreTimerRef.current);
      }
      restoreTimerRef.current = window.setTimeout(() => {
        setIsMapInteracting(false);
      }, 950);
    };

    const handleMapPointerEnd = () => {
      if (!isMapInteracting) return;
      if (restoreTimerRef.current) {
        window.clearTimeout(restoreTimerRef.current);
      }
      restoreTimerRef.current = window.setTimeout(() => {
        setIsMapInteracting(false);
      }, 750);
    };

    document.addEventListener('pointerdown', handleMapPointerStart, { passive: true });
    document.addEventListener('touchstart', handleMapPointerStart, { passive: true });
    document.addEventListener('pointerup', handleMapPointerEnd, { passive: true });
    document.addEventListener('touchend', handleMapPointerEnd, { passive: true });

    return () => {
      document.removeEventListener('pointerdown', handleMapPointerStart);
      document.removeEventListener('touchstart', handleMapPointerStart);
      document.removeEventListener('pointerup', handleMapPointerEnd);
      document.removeEventListener('touchend', handleMapPointerEnd);
      if (restoreTimerRef.current) window.clearTimeout(restoreTimerRef.current);
    };
  }, [isMapInteracting]);

  if (isGuest) return null;

  const actions: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    tone: string;
  }> = [];

  if (capabilities.canSeeGlobalAssistant) {
    actions.push({
      id: 'assistant',
      label: isKa ? 'AI ასისტენტი' : 'AI Copilot',
      icon: <Sparkles className="w-4 h-4" />,
      onClick: onOpenAssistant,
      tone: 'bg-emerald-600 text-white'
    });
  }

  if (capabilities.canSeeCommunicationHub) {
    actions.push({
      id: 'chat',
      label: isKa ? 'სწრაფი ჩათი' : 'Quick Chat',
      icon: <MessageSquare className="w-4 h-4" />,
      onClick: onOpenChat,
      tone: 'bg-slate-800 text-white'
    });
    actions.push({
      id: 'meet',
      label: isKa ? 'ვიდეო ზარი' : 'Video Meet',
      icon: <Video className="w-4 h-4" />,
      onClick: onOpenMeet,
      tone: 'bg-slate-800 text-white'
    });
    actions.push({
      id: 'notes',
      label: isKa ? 'ხმოვანი ჩანაწერი' : 'Voice Notes',
      icon: <StickyNote className="w-4 h-4" />,
      onClick: onOpenNotes,
      tone: 'bg-slate-800 text-white'
    });
  }

  actions.push({
    id: 'topup',
    label: isKa ? 'AI ტოკენები (₾)' : 'AI Tokens (₾)',
    icon: <Wallet className="w-4 h-4" />,
    onClick: onOpenAiTopUp,
    tone: 'bg-amber-500 text-slate-950'
  });

  if (actions.length === 0) return null;

  return (
    <div className="lg:hidden">
      {/* Dismiss backdrop when expanded */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[3080] bg-slate-950/25 backdrop-blur-[1px]"
          onClick={() => setIsOpen(false)}
        />
      )}

      <div
        className={`fixed right-3 bottom-[74px] z-[3100] flex flex-col items-end gap-2 transition-all duration-200 ${
          isMapInteracting ? 'opacity-40 scale-90' : 'opacity-100 scale-100'
        }`}
      >
        {isOpen && (
          <div className="flex flex-col items-end gap-2 mb-1">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  action.onClick();
                }}
                className="flex items-center gap-2.5 pl-3.5 pr-2 py-1.5 min-h-[44px] rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg text-slate-800 dark:text-slate-100 active:scale-95 transition-transform cursor-pointer"
              >
                <span className="text-xs font-semibold whitespace-nowrap">{action.label}</span>
                <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${action.tone}`}>
                  {action.icon}
                </span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label={isKa ? 'სწრაფი ხელსაწყოები' : 'Quick Utilities'}
          className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full shadow-lg border flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
            isOpen
              ? 'bg-slate-900 text-white border-slate-800'
              : 'bg-emerald-600 text-white border-emerald-500 hover:bg-emerald-700'
          }`}
        >
          {isOpen ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
};

export default MobileUtilityDock;
