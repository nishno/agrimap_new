import React, { useState, useRef, useEffect } from 'react';
import type { User, LocalServerConfig, AppMode } from '../types';
import { BellIcon, FolderIcon, SaveIcon, NetworkIcon, CloudIcon } from './Icons';
import { useLanguage } from '../contexts/LanguageContext';
import { useAppTheme } from '../contexts/ThemeContext';
import {
  ChevronDown,
  ChevronRight,
  BookOpen,
  Search,
  Sparkles,
  ArrowLeft,
  Menu,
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
  Coins
} from 'lucide-react';
import { getEffectiveUserAiQuota, isUnlimitedPrivilegeUser } from '../services/geminiService';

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
  onOpenGlobalSearch?: () => void;
  onOpenAiTopUp?: () => void;
  canGoBack?: boolean;
  previousScreenLabel?: string;
  onGoBack?: () => void;
  activeModuleTitle?: string;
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
  const [isTechSectionOpen, setIsTechSectionOpen] = useState(false);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const assistantHubRef = useRef<HTMLDivElement>(null);
  const quickMenuRef = useRef<HTMLDivElement>(null);

  const { language, setLanguage, setCurrency } = useLanguage();
  const { isDark } = useAppTheme();
  const isKa = language === 'ka';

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
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false);
        setIsAssistantHubOpen(false);
        setIsQuickMenuOpen(false);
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
    setLanguage(newLang);
    setCurrency(newLang === 'ka' ? 'GEL' : 'USD');
  };

  const userInitial = (currentUser?.name || currentUser?.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <>
      {/* =================================================================== */}
      {/* COMPACT 52PX MOBILE TOP BAR (< lg) — Strictly <= 15% sticky budget  */}
      {/* =================================================================== */}
      <header
        className={`lg:hidden relative flex-shrink-0 h-[52px] flex items-center justify-between px-3 z-[2400] border-b gap-2 transition-colors ${
          isDark
            ? 'bg-slate-950 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {canGoBack && onGoBack ? (
            <button
              type="button"
              onClick={onGoBack}
              className={`min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-xl shrink-0 cursor-pointer active:scale-95 ${
                isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
              }`}
              aria-label={isKa ? 'უკან' : 'Back'}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenHomepage}
              className="font-bold text-emerald-700 dark:text-emerald-400 text-sm tracking-tight shrink-0 cursor-pointer whitespace-nowrap"
            >
              AgriMap
            </button>
          )}

          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate leading-tight">
              {activeModuleTitle || activeOrgName || 'AgriMap Pro'}
            </p>
            {activeOrgName && !isGuest && activeModuleTitle && (
              <button
                type="button"
                onClick={onOpenTicketManager}
                className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-0.5 max-w-full cursor-pointer"
              >
                <span className="truncate">{activeOrgName}</span>
                <ChevronDown className="w-3 h-3 shrink-0" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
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
            className={`rounded-t-3xl border-t px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-3 max-h-[84dvh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={e => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />

            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {!isGuest ? currentUser?.name : isKa ? 'სტუმრის რეჟიმი' : 'Guest Mode'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activeOrgName || (isKa ? 'პირადი ანგარიში' : 'Personal Account')}
                  {currentUserRole ? ` · ${currentUserRole}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileSheetOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                    onOpenGlobalSearch();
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
        className={`hidden lg:flex relative flex-shrink-0 h-14 items-center justify-between gap-6 px-6 z-[2400] border-b transition-colors ${
          isDark
            ? 'bg-[#11231B] border-[#234033] text-[#ECF4F0]'
            : 'bg-white border-[#DCE7E1] text-slate-900'
        }`}
      >
        {/* Zone 1 (Left): Symmetrical Active Module Button + Separated Organization Switcher */}
        <div className="flex items-center gap-2 min-w-0">
          {canGoBack && onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              title={previousScreenLabel ? `${isKa ? 'უკან' : 'Back'}: ${previousScreenLabel}` : undefined}
              className={`h-9 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#152921] border-[#264638] text-[#C8E4D6] hover:border-[#34D399] hover:bg-[#1B352B]'
                  : 'bg-white border-[#D6E3DC] text-slate-700 hover:border-emerald-500 hover:bg-emerald-50/50'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isKa ? 'უკან' : 'Back'}</span>
            </button>
          )}

          {/* Clickable Module / Dashboard Button */}
          <button
            type="button"
            onClick={() => {
              if (onOpenHomepage) onOpenHomepage();
              else window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'dashboard' }));
            }}
            title={isKa ? 'მთავარ დაფაზე გადასვლა' : 'Go to Dashboard'}
            className={`h-9 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#152921] border-[#264638] text-[#EFF7F3] hover:border-[#34D399] hover:bg-[#1B352B]'
                : 'bg-[#F4F7F5] border-[#D6E3DC] text-[#14261E] hover:border-emerald-500 hover:bg-emerald-50/60'
            }`}
          >
            <Leaf className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate max-w-[180px]">
              {activeModuleTitle || (isKa ? 'დაფა' : 'Dashboard')}
            </span>
          </button>

          {/* Distinct Visual Separation for Organization / Enterprise Switcher */}
          {!isGuest && activeOrgName && (
            <>
              <span
                className={`h-5 w-px shrink-0 mx-0.5 ${isDark ? 'bg-[#264638]' : 'bg-[#DCE7E1]'}`}
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={onOpenTicketManager}
                className={`h-9 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold transition-colors max-w-[230px] cursor-pointer whitespace-nowrap ${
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
            </>
          )}
        </div>

        {/* Zone 2 (Center-Right): Quiet Search Bar Trigger */}
        {onOpenGlobalSearch && (
          <button
            type="button"
            onClick={onOpenGlobalSearch}
            className={`hidden xl:flex items-center gap-2 h-9 px-3.5 rounded-lg border text-xs w-64 transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#152921] border-[#264638] text-[#8CA89A] hover:border-[#34D399]'
                : 'bg-[#F4F7F5] border-[#D6E3DC] text-slate-500 hover:border-emerald-500'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate flex-1 text-left">
              {isKa ? 'ძიება მოდულებში...' : 'Search workspace...'}
            </span>
            <kbd className="text-[10px] font-mono opacity-75">⌘K</kbd>
          </button>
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
