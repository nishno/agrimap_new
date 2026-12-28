import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { AssistantMessage, Note, User, AppMode } from '../types';
import { SparklesIcon, CommandLineIcon, ArrowUpCircleIcon, MicrophoneIcon, XIcon, ChevronDownIcon, ChevronUpIcon, ChatBubbleLeftRightIcon, PaperAirplaneIcon, StopIcon, DocumentTextIcon } from './Icons';
import { 
  MessageSquare, Video, GripHorizontal, ChevronDown, Sparkles, Mic, 
  Settings, CheckCircle2, AlertTriangle, RefreshCw, Key, Trash2, ExternalLink, ShieldCheck,
  Crown, Leaf, Briefcase, TrendingUp, Layers, Eye, EyeOff, History, FileText, Stethoscope,
  Maximize2, Minimize2, Minus, X, ArrowLeftRight, ArrowUpDown, MoreHorizontal,
  Calendar, FileSpreadsheet, FolderOpen, Search, Server, BookOpen, Bot,
  ArrowRight, Send, Loader2, Terminal, Copy, ThumbsUp, ThumbsDown, BookmarkPlus, BookmarkCheck, CornerUpLeft,
  Cloud, Cpu, BarChart3
} from 'lucide-react';
import { extractAiNavigationLinks, navigateWithAiLink } from '../utils/aiModuleLinks';
import { getModuleSuggestedQuestions, type ModuleAiChatContext } from '../utils/moduleAiSuggestions';
const AiAnalysisModal = React.lazy(() => import('./AiAnalysisModal'));
const GlobalVoiceNotesModal = React.lazy(() => import('./GlobalVoiceNotesModal'));
const GodAIIntelligenceHubModal = React.lazy(() => import('../new_engine/ui/GodAIIntelligenceHubModal').then(m => ({ default: m.GodAIIntelligenceHubModal })));
import { AIAssistantMode } from '../new_engine/types';
import { safeStorage } from '../services/storageService';
import { useLanguage } from '../contexts/LanguageContext';
import { toast } from 'sonner';
import { 
  cleanApiKey,
  getActiveGeminiApiKey, 
  setCustomGeminiApiKey, 
  testGeminiApiKey, 
  triggerAiDiagnosticsModal,
  triggerAiTopUpModal,
  PRIMARY_GEMINI_MODEL,
  openAiManagementConsole,
  type GeminiTestResult
} from '../services/geminiService';
import { AiSourceBadge } from './AiSourceBadge';

// FIX: Add type definitions for the Web Speech API to resolve TS errors.
interface SpeechRecognitionEvent extends Event {
    results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
    error: string;
}

interface SpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

// Type assertion for SpeechRecognition
declare global {
  interface Window {
    SpeechRecognition: new () => SpeechRecognition;
    webkitSpeechRecognition: new () => SpeechRecognition;
  }
}

interface GlobalAssistantPanelProps {
  messages: AssistantMessage[];
  onSendCommand: (command: string, opts?: { engineMode?: 'cloud' | 'local' }) => void;
  onRequestLocalCrossAnalysis?: (messageId: string) => void;
  onRateMessage?: (messageId: string, rating: 'helpful' | 'needs_fix') => void;
  onSaveMessageToKnowledgeBase?: (messageId: string) => boolean;
  isLoading: boolean;
  activeModuleName?: string;
  notes?: Note[];
  onAddNote?: (
      content: string, 
      location?: { lat: number; lng: number }, 
      featureId?: string, 
      moduleName?: string, 
      tags?: string[], 
      isVoiceNote?: boolean, 
      language?: string
  ) => Promise<void>;
  onDeleteNote?: (noteId: string) => void;
  onDeleteMultipleNotes?: (noteIds: string[]) => void;
  activeOrgId?: string;
  activeOrgName?: string;
  currentUser?: User | null;
  isSystemAdmin?: boolean;
  isRoot?: boolean;
  activeOrgRole?: string;
  onOpenChat?: () => void;
  onOpenMeet?: () => void;
  currentAiMode?: AIAssistantMode;
  onSetAiMode?: (mode: AIAssistantMode) => void;
  organizations?: any[];
  workAssignments?: any[];
  harvestEntries?: any[];
  plantationFeatures?: any[];
  employees?: any[];
  machinery?: any[];
  nutritionPlans?: any[];
  onNavigateToTasks?: () => void;
  onNavigateMode?: (mode: AppMode) => void;
  onAddTask?: (task: any) => void;
  onAddNutritionPlan?: (plan: any) => void;
  onOpenFeedbackAgent?: () => void;
  hideFloatingLauncher?: boolean;
  onReturnDockToHeader?: () => void;
}

const Message: React.FC<{
  message: AssistantMessage;
  isKa?: boolean;
  onOpenSettings?: () => void;
  onNavigateMode?: (mode: AppMode) => void;
  onAfterNavigate?: () => void;
  onRequestLocalCrossAnalysis?: (messageId: string) => void;
  onRetryCloud?: (command: string) => void;
  onRateMessage?: (messageId: string, rating: 'helpful' | 'needs_fix') => void;
  onSaveMessageToKnowledgeBase?: (messageId: string) => boolean;
}> = ({
  message,
  isKa = true,
  onOpenSettings,
  onNavigateMode,
  onAfterNavigate,
  onRequestLocalCrossAnalysis,
  onRetryCloud,
  onRateMessage,
  onSaveMessageToKnowledgeBase
}) => {
    const [showTouchLocalPrompt, setShowTouchLocalPrompt] = useState(false);
    const isUser = message.type === 'user';
    const isError = message.type === 'error';
    const isLocal = !isUser && !isError && (
        message.source === 'local' || 
        message.isAutonomousFallback || 
        message.modelUsed === 'autonomous-agri-core' ||
        message.text.includes('Autonomous Agronomic') ||
        message.text.includes('Autonomous Agricultural') ||
        message.text.includes('Knowledge Engine Local Core')
    );

    const parsed = useMemo(() => {
        if (isUser || isError) {
            return { cleanText: message.text, links: [] };
        }
        return extractAiNavigationLinks(message.text, isKa);
    }, [message.text, isUser, isError, isKa]);

    const isKeyIssue = isError && (message.text.includes("Key") || message.text.includes("Quota") || message.text.includes("429") || message.text.includes("Settings"));
    const isSubstantiveBotAnswer = !isUser && !isError && !message.awaitingLocalConfirmation && message.id !== '1';
    const showOrangeLocalBadge = isSubstantiveBotAnswer && !isLocal && Boolean(onRequestLocalCrossAnalysis);
    const showFeedbackBar = isSubstantiveBotAnswer && (isLocal || Boolean(message.userPrompt));

    const handleCopy = () => {
        navigator.clipboard?.writeText(parsed.cleanText);
        toast.success(isKa ? 'პასუხი კოპირებულია' : 'Response copied');
    };

    const handleLocalBadgeClick = () => {
        if (!onRequestLocalCrossAnalysis) return;
        const isCoarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
        if (isCoarsePointer && !showTouchLocalPrompt) {
            setShowTouchLocalPrompt(true);
            return;
        }
        setShowTouchLocalPrompt(false);
        onRequestLocalCrossAnalysis(message.id);
    };

    const handleSaveToKb = () => {
        if (!onSaveMessageToKnowledgeBase) return;
        const ok = onSaveMessageToKnowledgeBase(message.id);
        if (ok) {
            toast.success(isKa ? 'პასუხი შენახულია Local AI ცოდნის ბაზაში' : 'Saved to Local AI Knowledge Base');
        }
    };

    const engineTagText = isLocal ? 'Local AI' : 'Cloud AI';
    const localBadgeText = message.localAnalysisChecked ? 'Local AI ✓' : 'Local AI';

    return (
        <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
            <div
                className={`max-w-[92%] px-3.5 py-2.5 rounded-xl whitespace-pre-wrap ${
                    isUser
                        ? 'bg-[#145B42] dark:bg-emerald-700 text-white'
                        : isError
                        ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-100'
                        : isLocal
                        ? 'bg-amber-50/75 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-700/50 text-slate-900 dark:text-amber-50'
                        : 'bg-[#F4F7F5] dark:bg-[#193127] border border-[#DCE7E1] dark:border-[#264638] text-slate-800 dark:text-[#E5F2EC]'
                }`}
            >
                <div className="ai-msg-text font-sans">{parsed.cleanText}</div>

                {/* Offline / Provider-unavailable explicit confirmation buttons */}
                {message.awaitingLocalConfirmation && (
                    <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-[#28483A] flex flex-wrap items-center gap-1.5">
                        {onRequestLocalCrossAnalysis && (
                            <button
                                type="button"
                                onClick={() => onRequestLocalCrossAnalysis(message.id)}
                                className="ai-panel-btn bg-orange-500 hover:bg-orange-600 text-white font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                                <Cpu className="w-3 h-3 shrink-0" />
                                <span>{isKa ? 'Local AI პასუხი' : 'Get Local Answer'}</span>
                            </button>
                        )}
                        {onRetryCloud && (message.pendingCommand || message.userPrompt) && (
                            <button
                                type="button"
                                onClick={() => onRetryCloud(message.pendingCommand || message.userPrompt || '')}
                                className="ai-panel-btn bg-white dark:bg-[#14271F] hover:bg-slate-100 dark:hover:bg-[#203D31] text-slate-700 dark:text-[#C8E4D6] border border-slate-300 dark:border-[#2B4B3C] font-medium transition-colors cursor-pointer"
                            >
                                {isKa ? 'ხელახლა ცდა' : 'Retry Cloud'}
                            </button>
                        )}
                    </div>
                )}

                {/* Compact Footer with Engine Label, Mini Icon LOCAL AI Trigger & Copy */}
                {!isUser && !isError && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 mt-2 border-t border-slate-200/75 dark:border-[#28483A] text-[10px] text-slate-500 dark:text-[#8CA89A] font-mono tabular-nums">
                        <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate inline-flex items-center gap-1">
                                <span>
                                    {message.timestamp
                                        ? new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                        : ''}
                                </span>
                                <span>·</span>
                                {isLocal ? <Cpu className="w-2.5 h-2.5 text-orange-500 shrink-0" /> : <Cloud className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                                <span translate="no" className="notranslate font-sans font-medium">
                                    {engineTagText}
                                </span>
                            </span>

                            {/* Compact Icon Badge for Local AI Cross-Check */}
                            {showOrangeLocalBadge && (
                                <div className="relative group/local inline-flex items-center">
                                    <button
                                        type="button"
                                        onClick={handleLocalBadgeClick}
                                        onBlur={() => setTimeout(() => setShowTouchLocalPrompt(false), 180)}
                                        className="ai-local-mini-badge notranslate inline-flex items-center gap-1 bg-orange-50 dark:bg-orange-500/15 hover:bg-orange-100 dark:hover:bg-orange-500/25 border border-orange-200/90 dark:border-orange-500/40 font-sans font-semibold text-orange-700 dark:text-orange-300 transition-colors cursor-pointer"
                                        translate="no"
                                        title={isKa ? 'გსურთ მიიღოთ ლოკალური AI პასუხიც? (0 ტოკენი)' : 'Get Local AI answer too? (0 tokens)'}
                                        aria-label={isKa ? 'ლოკალური AI გადამოწმება' : 'Local AI cross-check'}
                                    >
                                        <Cpu className="w-2.5 h-2.5 text-orange-500 shrink-0" />
                                        <span>{localBadgeText}</span>
                                    </button>
                                    <div
                                        className={`absolute bottom-full left-0 mb-1.5 px-2 py-1 rounded-lg bg-slate-900 dark:bg-[#0D1B15] border border-slate-700/60 dark:border-[#2B4B3C] text-white text-[10px] font-sans font-medium whitespace-nowrap shadow-lg z-30 transition-opacity duration-150 ${
                                            showTouchLocalPrompt
                                                ? 'opacity-100 pointer-events-auto'
                                                : 'opacity-0 group-hover/local:opacity-100 pointer-events-none'
                                        }`}
                                    >
                                        <span>{isKa ? 'გსურთ მიიღოთ ლოკალური AI პასუხიც?' : 'Get Local AI answer too?'}</span>
                                        {showTouchLocalPrompt && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setShowTouchLocalPrompt(false);
                                                    onRequestLocalCrossAnalysis?.(message.id);
                                                }}
                                                className="ai-micro-btn ml-1.5 bg-orange-500 text-white font-semibold cursor-pointer"
                                            >
                                                {isKa ? 'დიახ' : 'Yes'}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={handleCopy}
                            className="ai-micro-btn hover:text-slate-900 dark:hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer font-sans shrink-0 text-slate-500 dark:text-[#8CA89A]"
                            title={isKa ? 'კოპირება' : 'Copy'}
                        >
                            <Copy className="w-2.5 h-2.5" />
                            <span>{isKa ? 'კოპირება' : 'Copy'}</span>
                        </button>
                    </div>
                )}

                {/* Post-Answer Accuracy & Save to Local AI Knowledge Base Bar */}
                {showFeedbackBar && (onRateMessage || onSaveMessageToKnowledgeBase) && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 mt-1.5 border-t border-slate-200/60 dark:border-[#28483A] text-[10px] font-sans">
                        <div className="flex items-center gap-1 text-slate-500 dark:text-[#8CA89A]">
                            <span>{isKa ? 'სწორია?' : 'Accurate?'}</span>
                            {onRateMessage && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => onRateMessage(message.id, 'helpful')}
                                        className={`ai-micro-btn inline-flex items-center gap-0.5 transition-colors cursor-pointer ${
                                            message.userSatisfaction === 'helpful'
                                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-semibold'
                                                : 'text-slate-500 dark:text-[#8CA89A] hover:bg-slate-200/70 dark:hover:bg-[#224235] hover:text-slate-800 dark:hover:text-white'
                                        }`}
                                        title={isKa ? 'სწორია / კმაყოფილი ვარ' : 'Accurate / Helpful'}
                                    >
                                        <ThumbsUp className="w-2.5 h-2.5" />
                                        <span>{isKa ? 'დიახ' : 'Yes'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onRateMessage(message.id, 'needs_fix')}
                                        className={`ai-micro-btn inline-flex items-center gap-0.5 transition-colors cursor-pointer ${
                                            message.userSatisfaction === 'needs_fix'
                                                ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 font-semibold'
                                                : 'text-slate-500 dark:text-[#8CA89A] hover:bg-slate-200/70 dark:hover:bg-[#224235] hover:text-slate-800 dark:hover:text-white'
                                        }`}
                                        title={isKa ? 'დასაზუსტებელია' : 'Needs improvement'}
                                    >
                                        <ThumbsDown className="w-2.5 h-2.5" />
                                        <span>{isKa ? 'არა' : 'No'}</span>
                                    </button>
                                </>
                            )}
                        </div>

                        {onSaveMessageToKnowledgeBase && (
                            <button
                                type="button"
                                onClick={handleSaveToKb}
                                disabled={Boolean(message.savedToKnowledgeBase)}
                                className={`ai-micro-btn inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                                    message.savedToKnowledgeBase
                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold cursor-default'
                                        : 'bg-white dark:bg-[#14271F] hover:bg-orange-50 dark:hover:bg-orange-500/15 text-slate-600 dark:text-[#B4D1C2] hover:text-orange-700 dark:hover:text-orange-300 border border-slate-200 dark:border-[#2B4B3C] hover:border-orange-200 font-medium'
                                }`}
                                title={isKa ? 'შეინახეთ ცოდნის ბაზაში მომავალი Local AI ანალიზებისთვის' : 'Save to Local AI Knowledge Base'}
                            >
                                {message.savedToKnowledgeBase ? (
                                    <>
                                        <BookmarkCheck className="w-2.5 h-2.5" />
                                        <span>{isKa ? 'შენახულია' : 'Saved'}</span>
                                    </>
                                ) : (
                                    <>
                                        <BookmarkPlus className="w-2.5 h-2.5" />
                                        <span>{isKa ? 'ბაზაში შენახვა' : 'Save to KB'}</span>
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                )}

                {isKeyIssue && onOpenSettings && (
                    <button
                        type="button"
                        onClick={onOpenSettings}
                        className="mt-2 ai-panel-btn font-semibold text-slate-900 dark:text-white bg-white dark:bg-[#14271F] hover:bg-slate-50 dark:hover:bg-[#203D31] border border-slate-300 dark:border-[#2B4B3C] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                        <Settings className="w-3 h-3 text-slate-600 dark:text-emerald-300" />
                        <span>{isKa ? 'Gemini API პარამეტრები' : 'Configure Gemini API Key'}</span>
                    </button>
                )}
            </div>

            {/* Sleek Oval Module Action Chips — smaller than message text, scaling synchronously with window */}
            {!isUser && !isError && parsed.links.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5 max-w-[92%]">
                    {parsed.links.map((link, idx) => (
                        <button
                            key={`${link.mode}-${link.subTab || ''}-${idx}`}
                            type="button"
                            onClick={() => {
                                navigateWithAiLink(link, onNavigateMode);
                                onAfterNavigate?.();
                            }}
                            className="ai-panel-nav-chip bg-white dark:bg-[#193127] hover:bg-[#145B42] dark:hover:bg-emerald-600 text-[#1F3A2E] dark:text-[#CFE6DA] hover:text-white border border-[#CFE1D7] dark:border-[#2B4B3C] hover:border-[#145B42] dark:hover:border-emerald-500 font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                            <span>{link.label}</span>
                            <ArrowRight className="w-2.5 h-2.5 shrink-0 opacity-75" />
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

const GlobalAssistantPanel: React.FC<GlobalAssistantPanelProps> = ({ 
  messages, 
  onSendCommand, 
  onRequestLocalCrossAnalysis,
  onRateMessage,
  onSaveMessageToKnowledgeBase,
  isLoading,
  activeModuleName = 'Dashboard',
  notes = [],
  onAddNote,
  onDeleteNote,
  onDeleteMultipleNotes,
  activeOrgId = '',
  activeOrgName = '',
  currentUser = null,
  isSystemAdmin: isSystemAdminProp = false,
  isRoot: isRootProp = false,
  activeOrgRole = '',
  onOpenChat,
  onOpenMeet,
  currentAiMode = 'standard',
  onSetAiMode,
  organizations = [],
  workAssignments = [],
  harvestEntries = [],
  plantationFeatures = [],
  employees = [],
  machinery = [],
  nutritionPlans = [],
  onNavigateToTasks,
  onNavigateMode,
  onAddTask,
  onAddNutritionPlan,
  onOpenFeedbackAgent,
  hideFloatingLauncher = false,
  onReturnDockToHeader
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';
  const [inputValue, setInputValue] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [engineMode, setEngineMode] = useState<'cloud' | 'local'>(() => {
    return safeStorage.getItem('agrimap_assistant_engine') === 'local' ? 'local' : 'cloud';
  });
  const [dismissedSessionSaveId, setDismissedSessionSaveId] = useState<string | null>(null);
  const [analysisInitialTool, setAnalysisInitialTool] = useState<'disease' | 'document' | 'agro_image' | 'history'>('disease');
  const [isAnalysisModalOpen, setIsAnalysisModalOpen] = useState(false);
  const [isEnlarged, setIsEnlarged] = useState<boolean>(() => {
    return safeStorage.getItem('agrimap_assistant_enlarged') === 'true';
  });

  const handleEngineSwitch = (nextEngine: 'cloud' | 'local') => {
    setEngineMode(nextEngine);
    safeStorage.setItem('agrimap_assistant_engine', nextEngine);
  };

  // Live viewport dimensions so the AI Assistant scales dynamically across phones, tablets, laptops & desktops
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? (window.visualViewport?.height || window.innerHeight) : 800
  }));

  // Window Custom Dimensions (Live Resizing) — generous height so chat viewport stays spacious
  const [panelSize, setPanelSize] = useState<{ width: number; height: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? (window.visualViewport?.height || window.innerHeight) : 800;
    const stored = safeStorage.getItem('agrimap_assistant_custom_size');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Number.isFinite(parsed?.width) && Number.isFinite(parsed?.height)) {
          return {
            width: Math.max(320, Math.min(vw - 16, parsed.width)),
            height: Math.max(420, Math.min(vh - 20, parsed.height)),
          };
        }
      } catch (e) {}
    }
    const defaultW = vw < 640 ? Math.max(296, vw - 16) : Math.min(480, vw - 24);
    const defaultH = Math.min(640, vh - 24);
    return { width: defaultW, height: defaultH };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleViewportResize = () => {
      const vw = window.innerWidth;
      const vh = Math.round(window.visualViewport?.height || window.innerHeight);
      setViewport({ width: vw, height: vh });
      setPanelSize(prev => ({
        width: Math.max(280, Math.min(prev.width, vw - 16)),
        height: Math.max(320, Math.min(prev.height, vh - 20))
      }));
    };
    window.addEventListener('resize', handleViewportResize);
    window.visualViewport?.addEventListener('resize', handleViewportResize);
    return () => {
      window.removeEventListener('resize', handleViewportResize);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  const toggleEnlarged = () => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : viewport.width;
    const vh = typeof window !== 'undefined' ? Math.round(window.visualViewport?.height || window.innerHeight) : viewport.height;
    setIsEnlarged(prev => {
      const next = !prev;
      safeStorage.setItem('agrimap_assistant_enlarged', next ? 'true' : 'false');
      if (next) {
        setPanelSize({
          width: Math.min(940, vw - 16),
          height: Math.min(820, vh - 20)
        });
      } else {
        setPanelSize({
          width: Math.min(460, vw - 16),
          height: Math.min(580, vh - 24)
        });
      }
      return next;
    });
  };
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isVoiceNotesOpen, setIsVoiceNotesOpen] = useState(false);
  const [isGodAIHubOpen, setIsGodAIHubOpen] = useState(false);
  const [isGoogleHubOpen, setIsGoogleHubOpen] = useState(false);

  const hasOpenBlockingModal =
    isAnalysisModalOpen || isVoiceNotesOpen || isGodAIHubOpen || isGoogleHubOpen;

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('agrimap_overlay_state', { detail: { isOpen: hasOpenBlockingModal } }));
  }, [hasOpenBlockingModal]);

  useEffect(() => {
    const handleCloseTopOverlay = () => {
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
      } else if (isGoogleHubOpen) {
        setIsGoogleHubOpen(false);
      } else if (isGodAIHubOpen) {
        setIsGodAIHubOpen(false);
      } else if (isVoiceNotesOpen) {
        setIsVoiceNotesOpen(false);
      } else if (isAnalysisModalOpen) {
        setIsAnalysisModalOpen(false);
      } else if (!isCollapsed) {
        setIsCollapsed(true);
      }
    };
    window.addEventListener('agrimap_close_top_overlay', handleCloseTopOverlay);
    return () => window.removeEventListener('agrimap_close_top_overlay', handleCloseTopOverlay);
  }, [isSettingsOpen, isGoogleHubOpen, isGodAIHubOpen, isVoiceNotesOpen, isAnalysisModalOpen, isCollapsed]);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [testStatus, setTestStatus] = useState<(GeminiTestResult & { model?: string }) | null>(null);
  const [saveStatus, setSaveStatus] = useState<{ type: 'success' | 'info'; message: string } | null>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const chatViewportRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const [focusedModuleContext, setFocusedModuleContext] = useState<ModuleAiChatContext | null>(null);
  const [isModuleSuggestionsExpanded, setIsModuleSuggestionsExpanded] = useState(true);

  const moduleSuggestedQuestions = useMemo(() => {
    if (!focusedModuleContext) return [];
    return getModuleSuggestedQuestions(
      focusedModuleContext.moduleId,
      focusedModuleContext.moduleTitle,
      isKa
    );
  }, [focusedModuleContext, isKa]);

  // Floating Tools Dock Minimized & Enabled State
  const [isDockMinimized, setIsDockMinimized] = useState<boolean>(() => {
    return safeStorage.getItem('agrimap_floating_dock_minimized') === 'true';
  });

  const [isDockVisible, setIsDockVisible] = useState<boolean>(() => {
    return safeStorage.getItem('agrimap_floating_dock_enabled') !== 'false';
  });

  useEffect(() => {
    const handleShowCornerDock = () => {
      setIsDockVisible(true);
      setIsDockMinimized(false);
      safeStorage.setItem('agrimap_floating_dock_enabled', 'true');
      safeStorage.setItem('agrimap_floating_dock_minimized', 'false');
    };
    window.addEventListener('agrimap_show_corner_dock', handleShowCornerDock);
    return () => window.removeEventListener('agrimap_show_corner_dock', handleShowCornerDock);
  }, []);

  const toggleDockMinimized = useCallback((explicit?: boolean) => {
    setIsDockMinimized(prev => {
      const next = typeof explicit === 'boolean' ? explicit : !prev;
      safeStorage.setItem('agrimap_floating_dock_minimized', String(next));
      toast.info(
        next 
          ? (isKa ? 'ხელსაწყოების პანელი ჩაიკეცა ... ღილაკში' : 'Tools dock minimized to ... button') 
          : (isKa ? 'ხელსაწყოების პანელი გაიშალა' : 'Floating tools dock expanded')
      );
      return next;
    });
  }, [isKa]);

  const toggleDockVisibility = useCallback((explicit?: boolean) => {
    setIsDockVisible(prev => {
      const next = typeof explicit === 'boolean' ? explicit : !prev;
      safeStorage.setItem('agrimap_floating_dock_enabled', String(next));
      toast.info(
        next 
          ? (isKa ? 'მცურავი ხელსაწყოების პანელი ჩართულია' : 'Floating tools enabled') 
          : (isKa ? 'მცურავი ხელსაწყოების პანელი დამალულია' : 'Floating tools hidden')
      );
      return next;
    });
  }, [isKa]);

  useEffect(() => {
    const handleToggle = (e: any) => {
      if (typeof e.detail?.visible === 'boolean') {
        toggleDockVisibility(e.detail.visible);
      } else if (typeof e.detail?.minimized === 'boolean') {
        toggleDockMinimized(e.detail.minimized);
      } else {
        toggleDockVisibility();
      }
    };
    window.addEventListener('agrimap_toggle_floating_dock', handleToggle);
    return () => window.removeEventListener('agrimap_toggle_floating_dock', handleToggle);
  }, [toggleDockVisibility, toggleDockMinimized]);

  const { isSystemAdmin, isSuperRootAdmin, hasPrivilegedGoogleAiAccess } = useMemo(() => {
    if (!currentUser || currentUser.isGuest) {
      return { isSystemAdmin: false, isSuperRootAdmin: false, hasPrivilegedGoogleAiAccess: false };
    }

    const normalizedEmail = (currentUser.email || '').trim().toLowerCase();
    const systemAdminEmails = [
      'admin@agrimap.io',
      'nishno@agrimap.pro',
      'giorgi.nishno@gmail.com',
      'giorgi@agrimap.pro',
    ];
    const isSysEmail =
      systemAdminEmails.includes(normalizedEmail) ||
      normalizedEmail.endsWith('.agrimap.pro') ||
      normalizedEmail.endsWith('@agrimap.pro');

    const rawRoles: string[] = [
      ...(Array.isArray(currentUser.roles) ? currentUser.roles : []),
      typeof (currentUser as any)?.role === 'string' ? (currentUser as any).role : '',
      typeof activeOrgRole === 'string' ? activeOrgRole : '',
    ]
      .filter(Boolean)
      .map((r) => r.trim().toLowerCase());

    const isNonAdminAgrimapIoAccount =
      normalizedEmail.endsWith('@agrimap.io') && normalizedEmail !== 'admin@agrimap.io';

    const sysAdminDetected = Boolean(
      (isSystemAdminProp && !isNonAdminAgrimapIoAccount) ||
      (currentUser as any)?.isSystemAdmin ||
      isSysEmail ||
      rawRoles.some((r) => r === 'system_admin' || r === 'system-admin' || r === 'system administrator')
    );

    const rootDetected = Boolean(
      (isRootProp && !isNonAdminAgrimapIoAccount) ||
      (currentUser as any)?.isRoot ||
      rawRoles.some((r) => r === 'root_super_admin' || r === 'root') ||
      currentUser.individualUniqueId?.startsWith('I-001') ||
      currentUser.globalUniqueId?.startsWith('G-001')
    );

    const privilegedRoleDetected = rawRoles.some(
      (r) =>
        r === 'admin' ||
        r === 'founder' ||
        r === 'co-founder' ||
        r === 'cofounder' ||
        r === 'co_founder' ||
        r === 'root_super_admin' ||
        r === 'root' ||
        r === 'system_admin' ||
        r === 'system-admin' ||
        r === 'system administrator'
    );

    const activeOrg = activeOrgId
      ? organizations?.find((o) => o?.id === activeOrgId)
      : null;
    const isOrgCreator = Boolean(
      activeOrg && currentUser.id && activeOrg.createdBy === currentUser.id
    );

    return {
      isSystemAdmin: sysAdminDetected,
      isSuperRootAdmin: Boolean(sysAdminDetected || rootDetected),
      hasPrivilegedGoogleAiAccess: Boolean(
        sysAdminDetected || rootDetected || privilegedRoleDetected || isOrgCreator
      ),
    };
  }, [currentUser, isSystemAdminProp, isRootProp, activeOrgRole, activeOrgId, organizations]);

  // Load currently active key only when settings panel is explicitly opened
  useEffect(() => {
    if (!isSettingsOpen) return;
    const key = getActiveGeminiApiKey();
    setApiKeyInput(key);
  }, [isSettingsOpen]);

  const handleSaveApiKey = async () => {
    const cleaned = cleanApiKey(apiKeyInput);
    await setCustomGeminiApiKey(cleaned);
    setSaveStatus({
      type: 'success',
      message: cleaned 
        ? (isKa ? 'Gemini API გასაღები შეინახა და სერვერზე გააქტიურდა!' : 'Gemini API Key saved and synced to server runtime!') 
        : (isKa ? 'პერსონალური გასაღები წაიშალა.' : 'Custom API key removed. Reverted to server default.')
    });
    setTestStatus(null);
    setTimeout(() => setSaveStatus(null), 3500);
    // Automatically test the newly saved key
    handleTestConnection();
  };

  const handleClearApiKey = async () => {
    await setCustomGeminiApiKey('');
    setApiKeyInput('');
    setSaveStatus({
      type: 'info',
      message: isKa ? 'პერსონალური გასაღები გასუფთავდა.' : 'Custom API key cleared. Reverted to environment configuration.'
    });
    setTestStatus(null);
    setTimeout(() => setSaveStatus(null), 3500);
  };

  const handleTestConnection = async () => {
    setIsTestingKey(true);
    setTestStatus(null);
    try {
      const cleaned = cleanApiKey(apiKeyInput);
      const result = await testGeminiApiKey(cleaned || undefined);
      setTestStatus(result);
      if (result.ok) {
        toast.success(isKa ? 'კავშირი დადასტურებულია!' : 'Gemini API connection confirmed!');
      } else if (result.statusCode === 402) {
        toast.warning(isKa ? 'პროექტს ამოეწურა კრედიტები (Code 402)' : 'Project prepayment credits depleted (Code 402)');
      }
    } catch (e: any) {
      setTestStatus({
        ok: false,
        success: false,
        statusCode: 500,
        message: e?.message || 'Failed to complete test.'
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  useEffect(() => {
    const handleOpenNotes = () => setIsVoiceNotesOpen(true);
    const handleOpenAssistant = (ev?: Event) => {
      setIsCollapsed(false);
      const detail = (ev as CustomEvent | undefined)?.detail as Partial<ModuleAiChatContext> | undefined;
      if (detail && detail.moduleId && detail.moduleTitle) {
        setFocusedModuleContext({
          moduleId: detail.moduleId,
          moduleTitle: detail.moduleTitle,
          moduleDesc: detail.moduleDesc,
        });
        setIsModuleSuggestionsExpanded(true);
      }
      window.setTimeout(() => chatInputRef.current?.focus(), 80);
    };
    const handleOpenGodAi = () => {
      if (isSuperRootAdmin) {
        setIsGodAIHubOpen(true);
      }
    };
    const handleOpenGoogleHub = () => setIsGoogleHubOpen(true);
    const handleOpenDiagnostics = () => {
      setAnalysisInitialTool('disease');
      setIsAnalysisModalOpen(true);
    };
    window.addEventListener('agrimap_open_voice_notes', handleOpenNotes);
    window.addEventListener('agrimap_open_assistant', handleOpenAssistant);
    window.addEventListener('agrimap_open_god_ai', handleOpenGodAi);
    window.addEventListener('agrimap_open_google_hub', handleOpenGoogleHub);
    window.addEventListener('agrimap_open_ai_diagnostics', handleOpenDiagnostics);
    return () => {
      window.removeEventListener('agrimap_open_voice_notes', handleOpenNotes);
      window.removeEventListener('agrimap_open_assistant', handleOpenAssistant);
      window.removeEventListener('agrimap_open_god_ai', handleOpenGodAi);
      window.removeEventListener('agrimap_open_google_hub', handleOpenGoogleHub);
      window.removeEventListener('agrimap_open_ai_diagnostics', handleOpenDiagnostics);
    };
  }, [isSuperRootAdmin]);

  // Viewport resize clamping to ensure chat never slips off-screen or becomes inaccessible
  useEffect(() => {
    const handleWindowResize = () => {
      const availW = typeof window !== 'undefined' ? window.innerWidth : 1200;
      const availH = typeof window !== 'undefined' ? window.innerHeight : 800;

      setPanelSize(prev => {
        const maxW = Math.max(280, availW - 16);
        const maxH = Math.max(240, availH - 24);
        return {
          width: Math.max(280, Math.min(prev.width, maxW)),
          height: Math.max(240, Math.min(prev.height, maxH))
        };
      });

      setCommsPos(prev => {
        if (!prev) return prev;
        const dockHeight = commsContainerRef.current?.offsetHeight || 420;
        const clampedX = Math.max(8, Math.min(availW - 64, prev.x));
        const clampedY = Math.max(8, Math.min(Math.max(8, availH - dockHeight - 12), prev.y));
        return { x: clampedX, y: clampedY };
      });
    };

    const handleWindowBlur = () => {
      if (isListening) {
        recognitionRef.current?.stop();
        setIsListening(false);
      }
    };

    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleWindowBlur);
    return () => {
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleWindowBlur);
    };
  }, [isListening]);

  // Movable Floating Comms Hub State
  const [commsPos, setCommsPos] = useState<{ x: number; y: number } | null>(() => {
      const stored = safeStorage.getItem('agrimap_floating_fabs_pos');
      if (stored) {
          try {
              const parsed = JSON.parse(stored);
              if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
                  if (parsed.x < window.innerWidth - 50 && parsed.y < window.innerHeight - 50 && parsed.x >= 0 && parsed.y >= 0) {
                      return parsed;
                  }
              }
          } catch (e) {}
      }
      return null;
  });

  const commsContainerRef = useRef<HTMLDivElement | null>(null);
  const commsDragRef = useRef<{ startX: number; startY: number; startLeft: number; startTop: number } | null>(null);
  const hasCommsDraggedRef = useRef<boolean>(false);

  const handleCommsPointerDown = (e: React.PointerEvent<HTMLDivElement | HTMLButtonElement>) => {
      const target = e.target as HTMLElement;
      // Allow dragging on drag handle or drag-target buttons (like the minimized ... button), but exclude other buttons
      if (!target.closest('[data-drag-target="true"]') && target.closest('button, input, a, textarea')) return;
      e.preventDefault();
      try {
          e.currentTarget.setPointerCapture(e.pointerId);
      } catch (err) {}

      hasCommsDraggedRef.current = false;
      const rect = commsContainerRef.current?.getBoundingClientRect();
      const currentLeft = rect ? rect.left : (window.innerWidth - 80);
      const currentTop = rect ? rect.top : (window.innerHeight - 280);

      commsDragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          startLeft: currentLeft,
          startTop: currentTop
      };
  };

  const handleCommsPointerMove = (e: React.PointerEvent<HTMLDivElement | HTMLButtonElement>) => {
      if (!commsDragRef.current) return;
      e.preventDefault();
      const deltaX = e.clientX - commsDragRef.current.startX;
      const deltaY = e.clientY - commsDragRef.current.startY;
      if (Math.hypot(deltaX, deltaY) > 5) {
          hasCommsDraggedRef.current = true;
      }
      const newLeft = Math.max(8, Math.min(window.innerWidth - 65, commsDragRef.current.startLeft + deltaX));
      const newTop = Math.max(8, Math.min(window.innerHeight - 80, commsDragRef.current.startTop + deltaY));
      setCommsPos({ x: Math.round(newLeft), y: Math.round(newTop) });
  };

  const handleCommsPointerUp = (e: React.PointerEvent<HTMLDivElement | HTMLButtonElement>) => {
      if (!commsDragRef.current) return;
      try {
          e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (err) {}
      commsDragRef.current = null;
      setCommsPos(curr => {
          if (curr) safeStorage.setItem('agrimap_floating_fabs_pos', JSON.stringify(curr));
          return curr;
      });
  };

  // Live Window Resizing Handlers
  const [isResizing, setIsResizing] = useState<string | null>(null);
  const resizeRef = useRef<{
    direction: string;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    startLeft: number;
    startTop: number;
  } | null>(null);

  const startResize = (e: React.PointerEvent<HTMLDivElement>, direction: string) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {}

    const rect = commsContainerRef.current?.getBoundingClientRect();
    const currentLeft = rect ? rect.left : 80;
    const currentTop = rect ? rect.top : 80;
    const currentWidth = rect ? rect.width : panelSize.width;
    const currentHeight = rect ? rect.height : panelSize.height;

    setIsResizing(direction);
    resizeRef.current = {
      direction,
      startX: e.clientX,
      startY: e.clientY,
      startWidth: currentWidth,
      startHeight: currentHeight,
      startLeft: currentLeft,
      startTop: currentTop
    };
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    e.preventDefault();
    const { direction, startX, startY, startWidth, startHeight, startLeft, startTop } = resizeRef.current;
    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;

    let newWidth = startWidth;
    let newHeight = startHeight;
    let newLeft = startLeft;
    let newTop = startTop;

    const minW = Math.min(340, window.innerWidth - 20);
    const maxW = Math.min(1300, window.innerWidth - 16);
    const minH = Math.min(380, window.innerHeight - 20);
    const maxH = window.innerHeight - 16;

    if (direction.includes('right')) {
      newWidth = Math.max(minW, Math.min(maxW, startWidth + deltaX));
    }
    if (direction.includes('left')) {
      const candidateWidth = startWidth - deltaX;
      if (candidateWidth >= minW && candidateWidth <= maxW) {
        newWidth = candidateWidth;
        newLeft = startLeft + deltaX;
      } else if (candidateWidth < minW) {
        newWidth = minW;
        newLeft = startLeft + (startWidth - minW);
      } else {
        newWidth = maxW;
        newLeft = startLeft + (startWidth - maxW);
      }
    }
    if (direction.includes('bottom')) {
      newHeight = Math.max(minH, Math.min(maxH, startHeight + deltaY));
    }
    if (direction.includes('top')) {
      const candidateHeight = startHeight - deltaY;
      if (candidateHeight >= minH && candidateHeight <= maxH) {
        newHeight = candidateHeight;
        newTop = startTop + deltaY;
      } else if (candidateHeight < minH) {
        newHeight = minH;
        newTop = startTop + (startHeight - minH);
      } else {
        newHeight = maxH;
        newTop = startTop + (startHeight - maxH);
      }
    }

    newLeft = Math.max(8, Math.min(window.innerWidth - newWidth - 8, newLeft));
    newTop = Math.max(8, Math.min(window.innerHeight - newHeight - 8, newTop));

    setPanelSize({ width: Math.round(newWidth), height: Math.round(newHeight) });
    setCommsPos({ x: Math.round(newLeft), y: Math.round(newTop) });
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (err) {}
    resizeRef.current = null;
    setIsResizing(null);
    safeStorage.setItem('agrimap_assistant_custom_size', JSON.stringify(panelSize));
    if (commsPos) {
      safeStorage.setItem('agrimap_floating_fabs_pos', JSON.stringify(commsPos));
    }
  };

  // Close dropdown menu on outside click
  useEffect(() => {
      const handleClickOutside = (e: MouseEvent) => {
          if (commsContainerRef.current && !commsContainerRef.current.contains(e.target as Node)) {
              setIsMenuOpen(false);
          }
      };
      if (isMenuOpen) {
          document.addEventListener('pointerdown', handleClickOutside);
      }
      return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, [isMenuOpen]);

  const scrollToBottom = () => {
    const vp = chatViewportRef.current;
    if (vp) {
      vp.scrollTo({ top: vp.scrollHeight, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (!isCollapsed && messages.length > 1) {
      scrollToBottom();
    }
  }, [messages, isCollapsed]);
  
  const handleVoiceCommand = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice commands are not supported by your browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;

    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    
    recognition.onstart = () => {
        setIsListening(true);
        setInputValue("Listening...");
    };

    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        setInputValue(transcript);
        onSendCommand(transcript, { engineMode });
    };
    
    recognition.onerror = (event) => {
        console.error("Speech recognition error:", event.error);
        if (event.error === 'not-allowed') {
            toast.error(isKa ? "მიკროფონზე წვდომა აკრძალულია." : "Microphone access denied.");
        }
        setInputValue("");
    };

    recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        if (inputValue === "Listening...") {
             setInputValue("");
        }
    };

    recognition.start();
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (trimmed && !isLoading) {
      const contextualPrompt =
        focusedModuleContext && !trimmed.toLowerCase().includes(focusedModuleContext.moduleTitle.toLowerCase())
          ? `[${focusedModuleContext.moduleTitle}] ${trimmed}`
          : trimmed;
      onSendCommand(contextualPrompt, { engineMode });
      setInputValue('');
      if (focusedModuleContext) {
        setIsModuleSuggestionsExpanded(false);
      }
    }
  };

  if (isCollapsed) {
    return (
      <>
        {!hideFloatingLauncher && (
        <>
        {/* Discreet Edge Restorer when floating dock is completely hidden/disabled */}
        {!isDockVisible && (
          <div 
            style={{ position: 'fixed', right: '0px', bottom: '90px', zIndex: 8500 }}
            className="block select-none pointer-events-auto"
          >
            <button
              type="button"
              onClick={() => {
                toggleDockVisibility(true);
                toggleDockMinimized(false);
              }}
              className="group flex items-center gap-1.5 px-2.5 py-2 bg-[#FAFBF8] border-l-2 border-y border-[#D8E3D4] hover:border-emerald-600 rounded-l-2xl shadow-xl hover:bg-emerald-50 text-stone-700 hover:text-emerald-800 transition-all cursor-pointer font-bold"
              title={isKa ? "ხელსაწყოების პანელის ჩვენება (ჩართვა)" : "Show Floating Tools Dock (Enable)"}
            >
              <MoreHorizontal size={16} className="text-emerald-700 group-hover:scale-110 transition-transform" />
              <span className="text-[11px] font-black hidden group-hover:inline transition-all tracking-wider">
                {isKa ? "ხელსაწყოები" : "Tools"}
              </span>
            </button>
          </div>
        )}

        {/* MINIMIZED STATE: Sleek compact ... (three dots) floating button */}
        {isDockVisible && isDockMinimized && (
          <div 
            ref={commsContainerRef}
            style={{
                position: 'fixed',
                ...(commsPos ? { left: `${commsPos.x}px`, top: `${commsPos.y}px` } : {}),
                zIndex: 8500
            }}
            className={`block select-none pointer-events-auto ${!commsPos ? 'right-3 sm:right-4 bottom-24 lg:bottom-20' : ''}`}
          >
            <div className="relative group/dots">
              <button
                type="button"
                data-drag-target="true"
                onPointerDown={handleCommsPointerDown}
                onPointerMove={handleCommsPointerMove}
                onPointerUp={handleCommsPointerUp}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!hasCommsDraggedRef.current) {
                    toggleDockMinimized(false);
                  }
                }}
                className="w-12 h-12 rounded-full bg-[#FAFBF8] hover:bg-white text-stone-800 hover:text-emerald-700 border-2 border-[#D8E3D4] hover:border-emerald-500 shadow-2xl flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer relative touch-none"
                title={isKa ? "ხელსაწყოების პანელის გაშლა (დააჭირეთ გასაშლელად)" : "Expand Floating Tools (Click to expand)"}
              >
                <MoreHorizontal className="w-6 h-6 transition-transform group-hover/dots:scale-110 text-emerald-800" />
                {notes && notes.length > 0 && (
                  <span className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-4 h-4 rounded-full bg-rose-500 text-white font-mono text-[9px] font-black flex items-center justify-center border border-white shadow-sm">
                    {notes.length}
                  </span>
                )}
              </button>

              {/* Tooltip on hover */}
              <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-3 py-1.5 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-2xl border border-stone-200 opacity-0 group-hover/dots:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/dots:translate-x-0 z-50 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>{isKa ? "ხელსაწყოების პანელი (...) • დააჭირეთ გასაშლელად" : "Floating Tools (...) • Click to expand"}</span>
              </div>
            </div>
          </div>
        )}

        {/* EXPANDED STATE: Floating Action Buttons: Two-Piece Segmented Dock */}
        {isDockVisible && !isDockMinimized && (
          <div 
            ref={commsContainerRef}
            style={{
                position: 'fixed',
                ...(commsPos ? { left: `${commsPos.x}px`, top: `${commsPos.y}px` } : {}),
                zIndex: 8500
            }}
            className={`block select-none pointer-events-auto max-h-[calc(100dvh-7rem)] lg:max-h-[calc(100vh-1.5rem)] ${!commsPos ? 'right-3 sm:right-3.5 bottom-24 lg:bottom-5' : ''}`}
          >
            <div className="flex flex-col items-center gap-1.5 group">
                {/* Piece 0: Drag Handle, Minimize to ..., Alignment Correction, & Return to Top Bar */}
                <div className="flex items-center gap-1 p-1 bg-[#FAFBF8] rounded-full border border-stone-200/90 shadow-md backdrop-blur-md transition-opacity">
                    {/* Drag Handle */}
                    <div 
                        data-drag-target="true"
                        onPointerDown={handleCommsPointerDown}
                        onPointerMove={handleCommsPointerMove}
                        onPointerUp={handleCommsPointerUp}
                        className="p-1 text-stone-400 hover:text-stone-800 rounded-full transition-all cursor-move flex items-center justify-center touch-none"
                        title={isKa ? "გადაადგილება ეკრანზე" : "Drag to reposition floating tools"}
                    >
                        <GripHorizontal size={13} />
                    </div>

                    {/* Minimize to ... button */}
                    <button
                        type="button"
                        onClick={() => toggleDockMinimized(true)}
                        className="p-1 text-stone-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-full transition-all cursor-pointer flex items-center justify-center"
                        title={isKa ? "ჩაკეცვა ... ღილაკში (მეორე დაწკაპუნებით გაიშლება)" : "Minimize to ... button (click again to expand)"}
                    >
                        <MoreHorizontal size={13} className="hover:scale-110 transition-transform" />
                    </button>

                    {/* Dedicated Correction / Position Reset Tool */}
                    <button
                        type="button"
                        onClick={() => {
                            setCommsPos(null);
                            safeStorage.removeItem('agrimap_floating_fabs_pos');
                            safeStorage.removeItem('agrimap_comms_tools_pos');
                            safeStorage.removeItem('agrimap_comms_hub_pos');
                            toast.success(isKa ? "ღილაკების პოზიცია და გასწორება აღდგენილია!" : "Floating tools position and alignment corrected!");
                        }}
                        className="p-1 text-teal-600 hover:text-teal-800 hover:bg-teal-50 rounded-full transition-all cursor-pointer flex items-center justify-center"
                        title={isKa ? "კორექციის ხელსაწყო: პოზიციის და გასწორების აღდგენა" : "Correction Tool: Reset & Align Floating Tools Position"}
                    >
                        <RefreshCw size={11} className="hover:rotate-180 transition-transform duration-300" />
                    </button>

                    {/* Return to Top Bar / Hide Floating Dock */}
                    <button
                        type="button"
                        onClick={() => {
                            if (onReturnDockToHeader) {
                                onReturnDockToHeader();
                            } else {
                                toggleDockVisibility(false);
                            }
                        }}
                        className="p-1 text-emerald-700 hover:text-white hover:bg-emerald-600 rounded-full transition-all cursor-pointer flex items-center justify-center"
                        title={isKa ? "პანელის ზემოთ მენიუში დაბრუნება" : "Return panel back to top bar"}
                    >
                        <CornerUpLeft size={12} />
                    </button>
                </div>

                {/* PIECE 1: Google & Team Communication Hub (Google Suite, Meet, Chat) */}
                <div className="p-1.5 bg-[#FAFBF8] backdrop-blur-md rounded-full border border-stone-200/90 shadow-xl flex flex-col items-center gap-1.5">
                    {/* 1. Google Workspace & Farm Suite Button */}
                    <div className="relative group/btn">
                        <button
                            type="button"
                            onClick={() => setIsGoogleHubOpen(true)}
                            className="w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-white hover:bg-slate-50 text-slate-800 shadow-lg shadow-slate-900/10 flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer border-2 border-stone-200/90 relative"
                            title={isKa ? "Google Workspace & საველე სერვისები" : "Google Workspace Suite & Farm Tools"}
                        >
                            <svg className="w-[18px] h-[18px] xl:w-5 xl:h-5" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
                                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"/>
                                <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/>
                                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
                            </svg>
                        </button>
                        <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-xl border border-stone-200 opacity-0 group-hover/btn:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/btn:translate-x-0 z-50">
                            {isKa ? 'Google ხელსაწყოები' : 'Google Workspace'}
                        </div>
                    </div>

                    {/* 2. Google Meet Video Button (Admins, Founders, Co-Founders, Root & System Admins only) */}
                    {hasPrivilegedGoogleAiAccess && (
                      <div className="relative group/btn">
                          <button
                              type="button"
                              onClick={() => {
                                  if (onOpenMeet) onOpenMeet();
                                  else window.dispatchEvent(new CustomEvent('agrimap_open_meet'));
                              }}
                              className="w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white shadow-lg shadow-emerald-950/20 flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer border border-emerald-300/40 relative"
                              title={isKa ? "Google Meet - ვიდეო ოთახი & ეკრანის გაზიარება" : "Google Meet - Live Field Video Room & Screen Share"}
                          >
                              <Video className="w-[18px] h-[18px] xl:w-5 xl:h-5 text-white" />
                          </button>
                          <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-xl border border-stone-200 opacity-0 group-hover/btn:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/btn:translate-x-0 z-50">
                              Google Meet
                          </div>
                      </div>
                    )}

                    {/* 3. WhatsApp Messaging Button */}
                    {hasPrivilegedGoogleAiAccess && (
                      <div className="relative group/btn">
                          <button
                              type="button"
                              onClick={() => {
                                  if (onOpenChat) onOpenChat();
                                  else window.dispatchEvent(new CustomEvent('agrimap_open_chat'));
                              }}
                              className="w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-gradient-to-tr from-emerald-600 to-green-500 hover:from-emerald-500 hover:to-green-400 text-white shadow-lg shadow-emerald-950/20 flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer border border-emerald-300/40 relative"
                              title={isKa ? "WhatsApp & გუნდის შეტყობინებები" : "WhatsApp - Business & Team Messaging"}
                          >
                              <MessageSquare className="w-[18px] h-[18px] xl:w-5 xl:h-5 text-white" />
                          </button>
                          <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-xl border border-stone-200 opacity-0 group-hover/btn:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/btn:translate-x-0 z-50">
                              WhatsApp
                          </div>
                      </div>
                    )}
                </div>

                {/* PIECE 2: AI Intelligence & Field Operations (Notes, AI Assistant, AI Agent, God AI) */}
                <div className="p-1.5 bg-[#FAFBF8] backdrop-blur-md rounded-full border border-stone-200/90 shadow-xl flex flex-col items-center gap-1.5">
                    {/* 4. AI Voice Notes Button */}
                    <div className="relative group/btn">
                        <button
                            type="button"
                            onClick={() => setIsVoiceNotesOpen(true)}
                            className="w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-gradient-to-tr from-purple-600 to-pink-500 hover:from-purple-500 hover:to-pink-400 text-white shadow-lg shadow-purple-950/20 flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer border border-purple-300/40 relative"
                            title={isKa ? "AI ხმოვანი & საველე ჩანაწერები" : "AI Voice & Audio Field Notes"}
                        >
                            <Mic className="w-[18px] h-[18px] xl:w-5 xl:h-5 text-white" />
                            {notes && notes.length > 0 && (
                                <span className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-4 h-4 rounded-full bg-rose-500 text-white font-mono text-[9px] font-black flex items-center justify-center border border-white shadow-sm">
                                    {notes.length}
                                </span>
                            )}
                        </button>
                        <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-xl border border-stone-200 opacity-0 group-hover/btn:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/btn:translate-x-0 z-50">
                            {isKa ? `ხმოვანი ჩანაწერები (${notes?.length || 0})` : `Voice Notes (${notes?.length || 0})`}
                        </div>
                    </div>

                    {/* 5. AI Assistant */}
                    <div className="relative group/btn">
                        <button
                            type="button"
                            onClick={() => {
                                setIsCollapsed(false);
                            }}
                            className="w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-gradient-to-tr from-cyan-600 via-teal-500 to-emerald-500 hover:from-cyan-500 hover:to-emerald-400 text-white shadow-lg shadow-cyan-950/20 flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer border border-cyan-300/40 relative"
                            title={isKa ? "AI ასისტენტი" : "AI Assistant"}
                        >
                            <Sparkles className="w-[18px] h-[18px] xl:w-5 xl:h-5 text-white" />
                        </button>
                        <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-xl border border-stone-200 opacity-0 group-hover/btn:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/btn:translate-x-0 z-50">
                            <span translate="no">AI</span> {isKa ? 'ასისტენტი' : 'Assistant'}
                        </div>
                    </div>

                    {/* 6. AI Agent (Customer Feedback & Support Agent — Placed Directly Below AI Assistant) */}
                    {onOpenFeedbackAgent && (
                      <div className="relative group/btn">
                          <button
                              type="button"
                              onClick={onOpenFeedbackAgent}
                              className="w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-gradient-to-tr from-slate-900 via-indigo-700 to-emerald-600 hover:from-slate-800 hover:via-indigo-600 hover:to-emerald-500 text-white shadow-lg shadow-indigo-950/25 flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer border border-emerald-400/50 relative"
                              title={isKa ? "AI აგენტი (Feedback & ტექნიკური მხარდაჭერა · უფასო)" : "AI Agent (Feedback & Technical Support · FREE)"}
                              aria-label={isKa ? "AI აგენტი" : "AI Agent"}
                          >
                              <Bot className="w-[18px] h-[18px] xl:w-5 xl:h-5 text-white" />
                              <span className="absolute -bottom-0.5 -right-0.5 px-1 h-3.5 rounded-full bg-emerald-500 text-white font-mono text-[7px] font-black flex items-center justify-center border border-white shadow-xs">
                                  AI
                              </span>
                          </button>
                          <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-xl border border-stone-200 opacity-0 group-hover/btn:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/btn:translate-x-0 z-50 flex items-center gap-1.5">
                              <span>{isKa ? 'AI აგენტი (Feedback)' : 'AI Agent (Feedback)'}</span>
                              <span className="text-[9px] font-mono font-black text-emerald-600">FREE</span>
                          </div>
                      </div>
                    )}

                    {/* 7. God AI Hub / Root Console Button — STRICTLY Super Root Admin only */}
                    {isSuperRootAdmin && (
                      <div className="relative group/btn">
                          <button
                              type="button"
                              onClick={() => setIsGodAIHubOpen(true)}
                              className="w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-gradient-to-tr from-amber-600 via-amber-500 to-yellow-500 hover:from-amber-500 hover:to-yellow-400 text-white shadow-lg shadow-amber-950/30 flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 cursor-pointer border-2 border-amber-300/50 relative"
                              title="God AI (Super Root)"
                          >
                              <Crown className="w-[18px] h-[18px] xl:w-5 xl:h-5 text-white" />
                              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500 border border-white"></span>
                              </span>
                          </button>
                          <div className="absolute right-full mr-3 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#FAFBF8] text-stone-800 text-[11px] font-bold rounded-xl whitespace-nowrap shadow-xl border border-stone-200 opacity-0 group-hover/btn:opacity-100 pointer-events-none transition-all duration-150 transform translate-x-2 group-hover/btn:translate-x-0 z-50">
                              <span translate="no">God AI</span>
                          </div>
                      </div>
                    )}
                </div>
            </div>
          </div>
        )}
        </>
        )}

        {/* Global Voice Notes Modal (mounted strictly on demand) */}
        {onAddNote && isVoiceNotesOpen && (
            <React.Suspense fallback={null}>
            <GlobalVoiceNotesModal
                isOpen={isVoiceNotesOpen}
                onClose={() => setIsVoiceNotesOpen(false)}
                activeModuleName={activeModuleName}
                activeOrgId={activeOrgId}
                currentUser={currentUser}
                notes={notes}
                onAddNote={onAddNote}
                onDeleteNote={onDeleteNote}
                onDeleteMultipleNotes={onDeleteMultipleNotes}
            />
            </React.Suspense>
        )}

        {/* God AI & Agronomy PM Intelligence Hub Modal — STRICTLY Super Root Admin only */}
        {isSuperRootAdmin && isGodAIHubOpen && (
          <React.Suspense fallback={null}>
          <GodAIIntelligenceHubModal
              isOpen={isGodAIHubOpen}
              onClose={() => setIsGodAIHubOpen(false)}
              activeOrgId={activeOrgId}
              activeOrgName={activeOrgName}
              currentUser={currentUser}
              isSystemAdmin={isSuperRootAdmin}
              currentAiMode={currentAiMode}
              onSetAiMode={(mode) => {
                  if (onSetAiMode) onSetAiMode(mode);
              }}
              organizations={organizations}
              workAssignments={workAssignments}
              harvestEntries={harvestEntries}
              plantationFeatures={plantationFeatures}
              employees={employees}
              machinery={machinery}
              nutritionPlans={nutritionPlans}
              notes={notes}
              onNavigateToTasks={onNavigateToTasks}
          />
          </React.Suspense>
        )}

        {/* AI Analysis Suite Dedicated Pop-up Modal (mounted strictly on demand) */}
        {isAnalysisModalOpen && (
          <React.Suspense fallback={null}>
          <AiAnalysisModal
              isOpen={isAnalysisModalOpen}
              onClose={() => setIsAnalysisModalOpen(false)}
              initialTool={analysisInitialTool}
              activeOrgId={activeOrgId}
              activeOrgName={activeOrgName}
              currentUser={currentUser}
              onAddTask={onAddTask}
              onAddNutritionPlan={onAddNutritionPlan}
          />
          </React.Suspense>
        )}

        {/* Dedicated Google Workspace & Farm Services Modal */}
        {isGoogleHubOpen && (
            <div className="fixed inset-0 z-[9900] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 select-none">
                <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-lg w-full p-6 shadow-2xl text-white space-y-5 animate-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-white rounded-2xl shadow-md flex items-center justify-center">
                                <svg className="w-6 h-6" viewBox="0 0 24 24">
                                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
                                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"/>
                                    <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/>
                                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
                                </svg>
                            </div>
                            <div>
                                <h3 className="text-base font-black uppercase tracking-wider text-white">
                                    {isKa ? 'Google Workspace & საველე სერვისები' : 'Google Workspace & Farm Suite'}
                                </h3>
                                <p className="text-xs text-slate-400">
                                    {isKa
                                      ? (hasPrivilegedGoogleAiAccess ? 'ინტეგრირებული Google Meet, Chat, Sheets & Drive' : 'ინტეგრირებული Google Sheets, Drive & Calendar')
                                      : (hasPrivilegedGoogleAiAccess ? 'Integrated Google Meet, Chat, Sheets, Drive & Research' : 'Integrated Google Sheets, Drive, Calendar & Research')}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsGoogleHubOpen(false)}
                            className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {/* Google Meet (Admins, Founders, Co-Founders, Root & System Admins only) */}
                        {hasPrivilegedGoogleAiAccess && (
                          <button
                              type="button"
                              onClick={() => {
                                  setIsGoogleHubOpen(false);
                                  if (onOpenMeet) onOpenMeet();
                                  else window.dispatchEvent(new CustomEvent('agrimap_open_meet'));
                              }}
                              className="p-3.5 bg-slate-950 hover:bg-emerald-950/40 border border-slate-800 hover:border-emerald-500/50 rounded-2xl flex flex-col gap-2 transition-all text-left cursor-pointer group"
                          >
                              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 w-fit group-hover:scale-110 transition-transform">
                                  <Video size={18} />
                              </div>
                              <div>
                                  <span className="font-bold text-white block">Google Meet</span>
                                  <span className="text-[10px] text-slate-400">Live video conference & map screen share</span>
                              </div>
                          </button>
                        )}

                        {/* WhatsApp Business & Team Messaging */}
                        {hasPrivilegedGoogleAiAccess && (
                          <button
                              type="button"
                              onClick={() => {
                                  setIsGoogleHubOpen(false);
                                  if (onOpenChat) onOpenChat();
                                  else window.dispatchEvent(new CustomEvent('agrimap_open_chat'));
                              }}
                              className="p-3.5 bg-slate-950 hover:bg-emerald-950/40 border border-slate-800 hover:border-emerald-500/50 rounded-2xl flex flex-col gap-2 transition-all text-left cursor-pointer group"
                          >
                              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 w-fit group-hover:scale-110 transition-transform">
                                  <MessageSquare size={18} />
                              </div>
                              <div>
                                  <span className="font-bold text-white block">WhatsApp</span>
                                  <span className="text-[10px] text-slate-400">
                                      {isKa ? 'WhatsApp ბიზნეს შეტყობინებები და ალერტები' : 'Direct WhatsApp messaging & field alerts'}
                                  </span>
                              </div>
                          </button>
                        )}

                        {/* Google Sheets */}
                        <button
                            type="button"
                            onClick={() => {
                                setIsGoogleHubOpen(false);
                                window.open('https://docs.google.com/spreadsheets/', '_blank');
                            }}
                            className="p-3.5 bg-slate-950 hover:bg-green-950/40 border border-slate-800 hover:border-green-500/50 rounded-2xl flex flex-col gap-2 transition-all text-left cursor-pointer group"
                        >
                            <div className="p-2 rounded-xl bg-green-500/20 text-green-400 w-fit group-hover:scale-110 transition-transform">
                                <FileSpreadsheet size={18} />
                            </div>
                            <div>
                                <span className="font-bold text-white block">Google Sheets</span>
                                <span className="text-[10px] text-slate-400">Harvest, yield & finance export</span>
                            </div>
                        </button>

                        {/* Google Drive & Docs */}
                        <button
                            type="button"
                            onClick={() => {
                                setIsGoogleHubOpen(false);
                                window.open('https://drive.google.com/', '_blank');
                            }}
                            className="p-3.5 bg-slate-950 hover:bg-amber-950/40 border border-slate-800 hover:border-amber-500/50 rounded-2xl flex flex-col gap-2 transition-all text-left cursor-pointer group"
                        >
                            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 w-fit group-hover:scale-110 transition-transform">
                                <FolderOpen size={18} />
                            </div>
                            <div>
                                <span className="font-bold text-white block">Google Drive & Docs</span>
                                <span className="text-[10px] text-slate-400">Agronomy SOPs & field logs</span>
                            </div>
                        </button>

                        {/* Google Calendar */}
                        <button
                            type="button"
                            onClick={() => {
                                setIsGoogleHubOpen(false);
                                window.open('https://calendar.google.com/', '_blank');
                            }}
                            className="p-3.5 bg-slate-950 hover:bg-indigo-950/40 border border-slate-800 hover:border-indigo-500/50 rounded-2xl flex flex-col gap-2 transition-all text-left cursor-pointer group"
                        >
                            <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 w-fit group-hover:scale-110 transition-transform">
                                <Calendar size={18} />
                            </div>
                            <div>
                                <span className="font-bold text-white block">Google Calendar</span>
                                <span className="text-[10px] text-slate-400">Spraying & harvest schedule</span>
                            </div>
                        </button>

                        {/* Google Search Grounding */}
                        <button
                            type="button"
                            onClick={() => {
                                setIsGoogleHubOpen(false);
                                setEngineMode('cloud');
                                setIsCollapsed(false);
                            }}
                            className="p-3.5 bg-slate-950 hover:bg-cyan-950/40 border border-slate-800 hover:border-cyan-500/50 rounded-2xl flex flex-col gap-2 transition-all text-left cursor-pointer group"
                        >
                            <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-400 w-fit group-hover:scale-110 transition-transform">
                                <Search size={18} />
                            </div>
                            <div>
                                <span className="font-bold text-white block">Google Grounding</span>
                                <span className="text-[10px] text-slate-400">Live agronomic market & web research</span>
                            </div>
                        </button>
                    </div>

                    <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
                        <span className="text-slate-400 font-mono text-[10px]">
                            {currentUser?.email ? `User: ${currentUser.email}` : 'Google Services Active'}
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsGoogleHubOpen(false)}
                            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold cursor-pointer transition-colors"
                        >
                            Close
                        </button>
                    </div>
                </div>
            </div>
        )}
      </>
    );
  }

  const isCompactScreen = viewport.width < 640;
  const effectiveWidth = isCompactScreen
    ? Math.max(280, viewport.width - 16)
    : Math.max(320, Math.min(panelSize.width, viewport.width - 16));
  const effectiveHeight = isCompactScreen
    ? Math.max(320, viewport.height - 16)
    : Math.max(320, Math.min(panelSize.height, viewport.height - 20));
  const clampedLeft = !isCompactScreen && commsPos
    ? Math.max(8, Math.min(Math.max(8, viewport.width - effectiveWidth - 8), commsPos.x))
    : undefined;
  const clampedTop = !isCompactScreen && commsPos
    ? Math.max(8, Math.min(Math.max(8, viewport.height - effectiveHeight - 8), commsPos.y))
    : undefined;
  const activeEngineName = currentAiMode === 'god_ai' ? 'Root AI' : engineMode === 'local' ? 'Local AI' : 'Cloud AI';
  const assistantHeaderTitle = isKa ? 'AI ასისტენტი' : 'AI Assistant';

  return (
    <>
      <div 
        ref={commsContainerRef}
        style={isCompactScreen ? {
          position: 'fixed',
          inset: '8px',
          width: 'calc(100vw - 16px)',
          height: 'calc(100dvh - 16px)',
          maxWidth: 'calc(100vw - 16px)',
          maxHeight: 'calc(100dvh - 16px)',
          zIndex: 8500
        } : {
          position: 'fixed',
          left: clampedLeft !== undefined ? `${clampedLeft}px` : undefined,
          top: clampedTop !== undefined ? `${clampedTop}px` : undefined,
          right: clampedLeft === undefined ? '12px' : undefined,
          bottom: clampedTop === undefined ? '12px' : undefined,
          width: `${effectiveWidth}px`,
          height: `${effectiveHeight}px`,
          maxWidth: 'calc(100vw - 16px)',
          maxHeight: 'calc(100dvh - 16px)',
          zIndex: 8500
        }}
        className="ai-assistant-window bg-white dark:bg-[#14271F] text-slate-900 dark:text-[#ECF4F0] flex flex-col rounded-2xl shadow-2xl border border-[#DCE7E1] dark:border-[#244033] hover:border-[#10B981] dark:hover:border-[#34D399] overflow-hidden relative pointer-events-auto transition-[box-shadow,border-color] duration-150"
      >
        {/* Compact Single-Row Header — concise "AI ასისტენტი" + symmetrical icon controls */}
        <div className="px-3 py-1.5 border-b border-[#DCE7E1] dark:border-[#244033] bg-white dark:bg-[#11231B] flex items-center justify-between select-none shrink-0 gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {!isCompactScreen && (
                <div 
                  onPointerDown={handleCommsPointerDown}
                  onPointerMove={handleCommsPointerMove}
                  onPointerUp={handleCommsPointerUp}
                  className="cursor-move p-0.5 text-slate-400 dark:text-[#7FA090] hover:text-slate-700 dark:hover:text-white rounded transition-colors shrink-0"
                  title={isKa ? "გადაადგილება" : "Drag window"}
                >
                  <GripHorizontal size={13} />
                </div>
              )}
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <h3
                  translate="no"
                  className="notranslate font-bold text-slate-900 dark:text-[#EFF7F3] truncate text-[clamp(12px,2.6cqi,13.5px)]"
                >
                  {assistantHeaderTitle}
                </h3>
                {activeOrgName && (
                  <span className="hidden sm:inline text-[10.5px] text-slate-400 dark:text-[#8CA89A] truncate max-w-[100px]">
                    · {activeOrgName}
                  </span>
                )}
              </div>
          </div>

          {/* Symmetrical Compact Header Controls */}
          <div className="flex items-center gap-0.5 shrink-0">
              {onAddNote && (
                <button
                    type="button"
                    onClick={() => setIsVoiceNotesOpen(true)}
                    className="ai-header-icon-btn w-auto! px-1.5! text-slate-500 dark:text-[#94B2A3] hover:text-purple-700 dark:hover:text-purple-300 hover:bg-purple-50 dark:hover:bg-[#1E3A2F] transition-colors cursor-pointer inline-flex items-center justify-center gap-0.5 font-medium"
                    title={isKa ? "ხმოვანი ჩანაწერები" : "Voice Notes"}
                >
                    <Mic className="w-3.5 h-3.5 shrink-0" />
                    {notes.length > 0 && <span className="font-mono text-[9.5px] tabular-nums">{notes.length}</span>}
                </button>
              )}
              <button
                  type="button"
                  onClick={() => {
                    if (onNavigateMode) onNavigateMode('guide');
                    else window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: 'guide' }));
                    setIsCollapsed(true);
                  }}
                  className="ai-header-icon-btn text-slate-500 dark:text-[#94B2A3] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E3A2F] transition-colors cursor-pointer inline-flex items-center justify-center"
                  title={isKa ? "გზამკვლევი და SOP ინსტრუქცია" : "Open Guide Module"}
                  aria-label={isKa ? "გზამკვლევი" : "Guide"}
              >
                  <BookOpen className="w-3.5 h-3.5" />
              </button>
              {isSuperRootAdmin && (
                <button
                    type="button"
                    onClick={() => setIsGodAIHubOpen(true)}
                    className="ai-header-icon-btn text-amber-600 dark:text-amber-400 hover:text-amber-800 hover:bg-amber-50 dark:hover:bg-amber-500/15 transition-colors cursor-pointer inline-flex items-center justify-center"
                    title={isKa ? "Root AI კონსოლი (სუპერ ადმინი)" : "Root AI Hub (Super Root)"}
                    aria-label="Root AI Hub"
                >
                    <Crown className="w-3.5 h-3.5" />
                </button>
              )}
              {!isCompactScreen && (
                <button
                    type="button"
                    onClick={toggleEnlarged}
                    className="ai-header-icon-btn text-slate-500 dark:text-[#94B2A3] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E3A2F] transition-colors cursor-pointer inline-flex items-center justify-center"
                    title={isEnlarged ? (isKa ? "სტანდარტული ზომა" : "Standard size") : (isKa ? "ფანჯრის გაფართოება" : "Enlarge")}
                    aria-label="Resize AI Assistant"
                >
                    {isEnlarged ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
              )}
              <button 
                  type="button"
                  onClick={() => setIsCollapsed(true)}
                  className="ai-header-icon-btn text-slate-500 dark:text-[#94B2A3] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E3A2F] transition-colors cursor-pointer inline-flex items-center justify-center"
                  title={isKa ? "დახურვა" : "Close"}
                  aria-label="Close AI Assistant"
              >
                 <X size={14} />
              </button>
          </div>
        </div>

        {/* Sleek Icon-Only AI Engine & Mode Toolbar with Hover Descriptions */}
        <div className="px-3 py-1.5 bg-[#F4F7F5] dark:bg-[#0F1F18] border-b border-[#DCE7E1] dark:border-[#244033] flex items-center justify-between gap-2 select-none shrink-0 overflow-visible relative z-20">
          <div className="flex items-center gap-1">
            {/* Subtle AI prefix badge */}
            <span
              translate="no"
              className="notranslate inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-[#193127] border border-[#CFE1D7] dark:border-[#2B4B3C] text-[10px] font-bold text-[#145B42] dark:text-[#6EE7B7] mr-1"
            >
              <Bot className="w-3 h-3" />
              <span>AI</span>
            </span>

            {/* Cloud AI Icon Button */}
            <div className="relative group/tip">
              <button
                type="button"
                onClick={() => handleEngineSwitch('cloud')}
                className={`ai-mode-icon-btn inline-flex items-center justify-center border transition-colors cursor-pointer ${
                  engineMode === 'cloud'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white dark:bg-[#193127] text-slate-600 dark:text-[#94B2A3] border-[#DCE7E1] dark:border-[#2B4B3C] hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300'
                }`}
                title={isKa ? 'Cloud AI — ღრუბლოვანი AI კომპანიის რეალური მონაცემებით' : 'Cloud AI — Live company data & Gemini cloud'}
                aria-label="Cloud AI"
              >
                <Cloud className="w-3.5 h-3.5" />
              </button>
              <div className="pointer-events-none opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 absolute left-0 top-full mt-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-[#0B1712] border border-slate-700/60 dark:border-[#2B4B3C] text-white text-[10.5px] font-medium whitespace-nowrap shadow-lg z-40">
                {isKa ? 'Cloud AI — ღრუბლოვანი AI კომპანიის მონაცემებით' : 'Cloud AI — Live cloud provider'}
              </div>
            </div>

            {/* Local AI Icon Button */}
            <div className="relative group/tip">
              <button
                type="button"
                onClick={() => handleEngineSwitch('local')}
                className={`ai-mode-icon-btn inline-flex items-center justify-center border transition-colors cursor-pointer ${
                  engineMode === 'local'
                    ? 'bg-orange-500 text-white border-orange-500 shadow-xs'
                    : 'bg-white dark:bg-[#193127] text-slate-600 dark:text-[#94B2A3] border-[#DCE7E1] dark:border-[#2B4B3C] hover:border-orange-400 hover:text-orange-600 dark:hover:text-orange-300'
                }`}
                title={isKa ? 'Local AI — ლოკალური ცოდნის ბაზა (0 ტოკენი)' : 'Local AI — Local Knowledge Core (0 tokens)'}
                aria-label="Local AI"
              >
                <Cpu className="w-3.5 h-3.5" />
              </button>
              <div className="pointer-events-none opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 absolute left-0 top-full mt-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-[#0B1712] border border-slate-700/60 dark:border-[#2B4B3C] text-white text-[10.5px] font-medium whitespace-nowrap shadow-lg z-40">
                {isKa ? 'Local AI — ლოკალური ცოდნის ბაზა (0 ტოკენი)' : 'Local AI — Offline knowledge core'}
              </div>
            </div>

            {/* Root / God AI Icon Button (Super Root Only) */}
            {isSuperRootAdmin && onSetAiMode && (
              <div className="relative group/tip">
                <button
                  type="button"
                  onClick={() => onSetAiMode(currentAiMode === 'god_ai' ? 'standard' : 'god_ai')}
                  className={`ai-mode-icon-btn inline-flex items-center justify-center border transition-colors cursor-pointer ${
                    currentAiMode === 'god_ai'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-white dark:bg-[#193127] text-amber-600 dark:text-amber-400 border-[#DCE7E1] dark:border-[#2B4B3C] hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/15'
                  }`}
                  title={isKa ? 'Root AI — მულტი-კომპანიის სუპერ-ადმინის რეჟიმი' : 'Root AI — Multi-company super admin scope'}
                  aria-label="Root AI Mode"
                >
                  <Crown className="w-3.5 h-3.5" />
                </button>
                <div className="pointer-events-none opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 top-full mt-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-[#0B1712] border border-slate-700/60 dark:border-[#2B4B3C] text-white text-[10.5px] font-medium whitespace-nowrap shadow-lg z-40">
                  {isKa ? 'Root AI — სუპერ-ადმინის სრული წვდომა' : 'Root AI — Super admin scope'}
                </div>
              </div>
            )}

            {/* Company Statistics Quick Action Icon */}
            <div className="relative group/tip">
              <button
                type="button"
                onClick={() => onSendCommand(
                  isKa
                    ? `მომეცი კომპანიის (${activeOrgName || 'მიმდინარე'}) მოკლე სტატისტიკა: ნაკვეთები, მოსავალი, დავალებები და მარაგები.`
                    : `Give me a concise statistics summary for ${activeOrgName || 'our company'}: parcels, harvest, tasks, and stock.`,
                  { engineMode }
                )}
                disabled={isLoading}
                className="ai-mode-icon-btn inline-flex items-center justify-center bg-white dark:bg-[#193127] text-emerald-700 dark:text-emerald-300 border border-[#DCE7E1] dark:border-[#2B4B3C] hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-[#203D31] transition-colors cursor-pointer disabled:opacity-50"
                title={isKa ? 'სტატისტიკა — ნაკვეთები, მოსავალი, დავალებები და მარაგები' : 'Company Stats — Parcels, harvest, tasks & stock'}
                aria-label={isKa ? 'კომპანიის სტატისტიკა' : 'Company Statistics'}
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </button>
              <div className="pointer-events-none opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 top-full mt-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-[#0B1712] border border-slate-700/60 dark:border-[#2B4B3C] text-white text-[10.5px] font-medium whitespace-nowrap shadow-lg z-40">
                {isKa ? 'სტატისტიკა — ნაკვეთები, მოსავალი და მარაგები' : 'Quick stats — Parcels, harvest & stock'}
              </div>
            </div>
          </div>

          {/* Compact Active Mode Indicator */}
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 dark:text-[#8CA89A] shrink-0">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                currentAiMode === 'god_ai'
                  ? 'bg-amber-500'
                  : engineMode === 'local'
                  ? 'bg-orange-500'
                  : 'bg-emerald-500'
              }`}
            />
            <span translate="no" className="notranslate">
              {activeEngineName}
            </span>
          </div>
        </div>

        {/* Module-Scoped Contextual Question Suggestions Drawer */}
        {focusedModuleContext && (
          <div className="px-3 py-2 bg-indigo-50/75 border-b border-indigo-200/80 shrink-0 space-y-2">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-indigo-600 text-white shrink-0">
                  <Sparkles className="w-3 h-3" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-indigo-950 truncate leading-tight">
                    {focusedModuleContext.moduleTitle}
                  </p>
                  {focusedModuleContext.moduleDesc && (
                    <p className="text-[10px] text-indigo-700/80 truncate leading-tight">
                      {focusedModuleContext.moduleDesc}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModuleSuggestionsExpanded((prev) => !prev)}
                  className="h-6 px-2 rounded-md bg-white/90 hover:bg-white text-indigo-700 border border-indigo-200/80 text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>{isKa ? 'კითხვები' : 'Prompts'}</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${isModuleSuggestionsExpanded ? 'rotate-180' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setFocusedModuleContext(null)}
                  className="h-6 w-6 rounded-md text-indigo-500 hover:text-indigo-900 hover:bg-indigo-100/80 inline-flex items-center justify-center transition-colors cursor-pointer"
                  title={isKa ? 'მოდულის კონტექსტის დახურვა' : 'Clear module context'}
                  aria-label={isKa ? 'დახურვა' : 'Clear'}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {isModuleSuggestionsExpanded && moduleSuggestedQuestions.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold text-indigo-700/85">
                  {isKa
                    ? 'აირჩიეთ კითხვა ამ მოდულის ფუნქციებიდან ან დაწერეთ ქვემოთ:'
                    : 'Choose a question tailored to this module or type below:'}
                </p>
                <div className="grid grid-cols-1 gap-1">
                  {moduleSuggestedQuestions.map((question, qIdx) => (
                    <button
                      key={qIdx}
                      type="button"
                      disabled={isLoading}
                      onClick={() => {
                        onSendCommand(`[${focusedModuleContext.moduleTitle}] ${question}`, { engineMode });
                        setIsModuleSuggestionsExpanded(false);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white hover:bg-indigo-600 text-slate-700 hover:text-white border border-indigo-200/80 hover:border-indigo-600 text-[11px] font-medium leading-snug flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 group/q"
                    >
                      <span className="min-w-0 flex-1">{question}</span>
                      <ArrowRight className="w-3 h-3 shrink-0 text-indigo-400 group-hover/q:text-white group-hover/q:translate-x-0.5 transition-all" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        
        {isSettingsOpen && (
            <div className="absolute inset-0 bg-white z-20 p-5 flex flex-col overflow-y-auto">
                 <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-4">
                     <div className="flex items-center gap-2">
                         <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                             <Settings className="w-4 h-4" />
                         </div>
                         <div>
                             <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">AI & Gemini Configuration</h3>
                             <p className="text-[10px] text-slate-400">Settings for agrimap.pro & local servers</p>
                         </div>
                     </div>
                     <button 
                        onClick={() => setIsSettingsOpen(false)}
                        className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700"
                     >
                        <XIcon className="h-5 w-5" />
                     </button>
                 </div>
                 
                 <div className="space-y-4 text-xs">
                     {/* Active Status Card */}
                     <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                         <div className="flex items-center justify-between">
                             <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Current Status</span>
                             {getActiveGeminiApiKey() ? (
                                 <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                     <ShieldCheck className="w-3 h-3" /> Key Detected
                                 </span>
                             ) : (
                                 <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                     <AlertTriangle className="w-3 h-3" /> No Key
                                 </span>
                             )}
                         </div>
                         <div className="text-[11px] text-slate-600 flex items-center justify-between">
                             <span>Model Tier:</span>
                             <span className="font-mono text-slate-800 font-medium">gemini-4-hydrogen (auto-fallback)</span>
                         </div>
                     </div>

                     {/* API Key Input */}
                     <div className="space-y-1.5">
                         <div className="flex items-center justify-between">
                             <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                                 Gemini API Key
                             </label>
                             <a 
                                 href="https://aistudio.google.com/apikey" 
                                 target="_blank" 
                                 rel="noopener noreferrer"
                                 className="text-[10px] font-semibold text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1"
                             >
                                 Get Free Key <ExternalLink className="w-2.5 h-2.5" />
                             </a>
                         </div>
                         <input 
                             type="password"
                             value={apiKeyInput}
                             onChange={(e) => setApiKeyInput(e.target.value)}
                             className="w-full p-2.5 text-xs font-mono border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none bg-slate-50/50"
                             placeholder="AIzaSy..."
                         />
                         <p className="text-[10px] text-slate-400 leading-relaxed">
                             Stored securely in your local browser storage. Allows AI assistance even on custom domains or offline testing servers.
                         </p>
                     </div>

                     {/* Test Result Message */}
                     {testStatus && (
                         <div className={`p-3 rounded-xl border text-xs leading-relaxed ${
                             testStatus.ok 
                                 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                                 : testStatus.statusCode === 402
                                 ? 'bg-amber-50 border-amber-300 text-amber-900'
                                 : 'bg-red-50 border-red-200 text-red-800'
                         }`}>
                             <div className="flex items-start gap-2">
                                 {testStatus.ok ? (
                                     <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                 ) : testStatus.statusCode === 402 ? (
                                     <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                 ) : (
                                     <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                                 )}
                                 <div className="flex-1">
                                     <div className="font-bold flex items-center justify-between">
                                         <span>{testStatus.ok ? 'Connection Successful' : (testStatus.title || 'Connection Failed')}</span>
                                         {testStatus.statusCode && (
                                             <span className="font-mono text-[10px] px-1.5 py-0.2 bg-black/5 rounded">
                                                 HTTP {testStatus.statusCode}
                                             </span>
                                         )}
                                     </div>
                                     <div className="mt-0.5 text-[11px] whitespace-pre-wrap">{testStatus.message}</div>
                                     {testStatus.latencyMs && (
                                         <div className="mt-1 text-[10px] text-emerald-700 font-mono">
                                             Model: {testStatus.modelUsed || testStatus.model || PRIMARY_GEMINI_MODEL} | Latency: {testStatus.latencyMs}ms
                                         </div>
                                     )}
                                     {testStatus.statusCode === 402 && (
                                         <div className="mt-2 pt-2 border-t border-amber-200 flex flex-wrap gap-1.5">
                                             <a
                                                 href={testStatus.billingUrl || 'https://ai.studio/projects'}
                                                 target="_blank"
                                                 rel="noopener noreferrer"
                                                 className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-[10px]"
                                             >
                                                 <ExternalLink className="w-3 h-3" /> Manage Credits
                                             </a>
                                             <button
                                                 type="button"
                                                 onClick={() => triggerAiDiagnosticsModal('402 Prepayment Credits Depleted')}
                                                 className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold rounded-lg text-[10px] cursor-pointer"
                                             >
                                                 Resolution Guide
                                             </button>
                                         </div>
                                     )}
                                 </div>
                             </div>
                         </div>
                     )}

                     {/* Save Status Alert */}
                     {saveStatus && (
                         <div className={`p-2.5 rounded-xl border text-xs ${
                             saveStatus.type === 'success' 
                                 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                                 : 'bg-blue-50 border-blue-200 text-blue-800'
                         }`}>
                             {saveStatus.message}
                         </div>
                     )}

                      {/* Action Buttons */}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                          <button 
                              onClick={handleTestConnection}
                              disabled={isTestingKey}
                              className="py-2.5 px-3 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
                          >
                              <RefreshCw className={`w-3.5 h-3.5 ${isTestingKey ? 'animate-spin text-emerald-600' : ''}`} />
                              {isTestingKey ? 'Testing...' : 'Test Connection'}
                          </button>
                          <button 
                              onClick={handleSaveApiKey}
                              className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition shadow-sm cursor-pointer"
                          >
                              <Key className="w-3.5 h-3.5" />
                              Save Key
                          </button>
                      </div>

                      {/* AI Diagnostics & Token Top-Up Shortcuts */}
                      <div className="space-y-1.5 pt-1">
                          <button
                              type="button"
                              onClick={() => {
                                  setIsSettingsOpen(false);
                                  triggerAiDiagnosticsModal();
                              }}
                              className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm"
                          >
                              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                              <span>AI Diagnostics & Prepayment Manager</span>
                          </button>
                          <button
                              type="button"
                              onClick={() => {
                                  setIsSettingsOpen(false);
                                  triggerAiTopUpModal();
                              }}
                              className="w-full py-1.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                          >
                              <Crown className="w-3.5 h-3.5 text-amber-500" />
                              <span>Buy Tokens or Unlimited Subscription</span>
                          </button>
                      </div>

                     {/* Clear Key Option */}
                     {apiKeyInput && (
                         <button 
                             onClick={handleClearApiKey}
                             className="w-full py-1.5 text-center text-[11px] text-slate-400 hover:text-red-600 transition flex items-center justify-center gap-1"
                         >
                             <Trash2 className="w-3 h-3" /> Remove Browser Key & Reset
                         </button>
                     )}

                     {/* Server Deployment Note */}
                     <div className="mt-3 pt-3 border-t border-slate-100 text-[10px] text-slate-400 leading-relaxed space-y-1">
                         <div className="font-semibold text-slate-600">Production / Local Server Tip:</div>
                         <div>Add <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-700">GEMINI_API_KEY=your_key</code> to your server <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-700">.env</code> so you do not have to enter it in each browser.</div>
                     </div>
                 </div>
            </div>
        )}

        {/* Spacious Dedicated AI Chat Viewport (~84% of window height) */}
        <div ref={chatViewportRef} className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-2.5 bg-white dark:bg-[#14271F]">
          {messages.map((msg) => (
              <Message 
                  key={msg.id} 
                  message={msg}
                  isKa={isKa}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                  onNavigateMode={onNavigateMode}
                  onAfterNavigate={() => setIsCollapsed(true)}
                  onRequestLocalCrossAnalysis={onRequestLocalCrossAnalysis}
                  onRetryCloud={(cmd) => {
                      if (cmd.trim()) onSendCommand(cmd, { engineMode: 'cloud' });
                  }}
                  onRateMessage={onRateMessage}
                  onSaveMessageToKnowledgeBase={onSaveMessageToKnowledgeBase}
              />
          ))}
          {isLoading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#8CA89A] py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {engineMode === 'local'
                      ? (isKa ? 'ლოკალური გათვლა...' : 'Computing locally...')
                      : (isKa ? 'მუშავდება...' : 'Thinking...')}
                  </span>
              </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Compact End-of-Conversation Save to Local AI Knowledge Base Prompt */}
        {(() => {
          const substantiveBotMsgs = messages.filter(m => m.type === 'bot' && m.id !== '1' && !m.awaitingLocalConfirmation);
          const latestBot = substantiveBotMsgs[substantiveBotMsgs.length - 1];
          if (!latestBot || latestBot.savedToKnowledgeBase || dismissedSessionSaveId === latestBot.id || !onSaveMessageToKnowledgeBase) {
            return null;
          }
          return (
            <div className="px-3 py-1.5 bg-orange-50/75 dark:bg-orange-950/30 border-t border-orange-200/70 dark:border-orange-800/40 flex items-center justify-between gap-2 shrink-0 text-[10.5px]">
              <span className="text-slate-700 dark:text-orange-100 truncate">
                {isKa ? 'კმაყოფილი ხართ პასუხით? შევინახო ბაზაში?' : 'Satisfied with this answer? Save to KB?'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onRateMessage?.(latestBot.id, 'helpful');
                    const ok = onSaveMessageToKnowledgeBase(latestBot.id);
                    if (ok) toast.success(isKa ? 'შენახულია Local AI ბაზაში' : 'Saved to Local AI Knowledge Base');
                  }}
                  className="ai-panel-btn bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <BookmarkPlus className="w-2.5 h-2.5 shrink-0" />
                  <span>{isKa ? 'დიახ · შენახვა' : 'Yes · Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedSessionSaveId(latestBot.id)}
                  className="ai-micro-btn text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  aria-label={isKa ? 'დახურვა' : 'Dismiss'}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })()}
        
        {/* Clean Symmetrical Bottom Composer — container-synchronized scale */}
        <form onSubmit={handleSend} className="px-3 py-2 border-t border-[#DCE7E1] dark:border-[#244033] bg-[#F4F7F5] dark:bg-[#0F1F18] flex items-center gap-1.5 shrink-0">
          <input
            ref={chatInputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={
              focusedModuleContext
                ? (isKa ? `ჰკითხე AI-ს (${focusedModuleContext.moduleTitle})...` : `Ask AI about ${focusedModuleContext.moduleTitle}...`)
                : (isKa ? "დაწერეთ კითხვა..." : "Ask a question...")
            }
            className="ai-composer-input flex-1 min-w-0 px-3 bg-white dark:bg-[#193127] border border-[#CFE1D7] dark:border-[#2B4B3C] text-slate-900 dark:text-[#ECF4F0] placeholder-slate-400 dark:placeholder-[#7B9A8A] focus:border-emerald-600 dark:focus:border-emerald-400 focus:outline-none"
            disabled={isListening}
          />
          <button
            type="button"
            onClick={handleVoiceCommand}
            disabled={isListening}
            className={`ai-composer-icon-btn border transition-colors cursor-pointer inline-flex items-center justify-center shrink-0 ${
              isListening
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300'
                : 'bg-white dark:bg-[#193127] border-[#CFE1D7] dark:border-[#2B4B3C] text-slate-500 dark:text-[#94B2A3] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#203D31]'
            }`}
            title={isKa ? "ხმოვანი შეყვანა" : "Voice"}
          >
            <MicrophoneIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="submit"
            disabled={!inputValue.trim() || isListening || isLoading}
            className="ai-composer-send-btn bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title={isKa ? "გაგზავნა" : "Send"}
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">{isKa ? 'გაგზავნა' : 'Send'}</span>
          </button>
        </form>
         <style>{`
          @keyframes pulse {
            50% { opacity: .5; }
          }
          .animate-pulse {
            animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
          }
        `}</style>

        {/* Live Window Resize Edge Handles with Hover Arrows */}
        {/* Left Edge */}
        <div
          onPointerDown={(e) => startResize(e, 'left')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/edge-left absolute -left-1.5 top-3 bottom-3 w-4 cursor-ew-resize z-[3550] flex items-center justify-center select-none touch-none"
          title={isKa ? "ზომის გაზრდა / შემცირება (გაჭიმეთ მარცხნივ/მარჯვნივ)" : "Live resize width (drag left/right)"}
        >
          <div className="w-1 h-full bg-emerald-500/0 group-hover/edge-left:bg-emerald-500/50 rounded-full transition-colors" />
          <div className="absolute left-0.5 bg-emerald-600 text-white rounded-full p-1 shadow-lg border border-emerald-300 opacity-0 group-hover/edge-left:opacity-100 transition-opacity pointer-events-none flex items-center justify-center scale-90">
            <ArrowLeftRight size={12} />
          </div>
        </div>

        {/* Right Edge */}
        <div
          onPointerDown={(e) => startResize(e, 'right')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/edge-right absolute -right-1.5 top-3 bottom-3 w-4 cursor-ew-resize z-[3550] flex items-center justify-center select-none touch-none"
          title={isKa ? "ზომის გაზრდა / შემცირება (გაჭიმეთ მარცხნივ/მარჯვნივ)" : "Live resize width (drag left/right)"}
        >
          <div className="w-1 h-full bg-emerald-500/0 group-hover/edge-right:bg-emerald-500/50 rounded-full transition-colors" />
          <div className="absolute right-0.5 bg-emerald-600 text-white rounded-full p-1 shadow-lg border border-emerald-300 opacity-0 group-hover/edge-right:opacity-100 transition-opacity pointer-events-none flex items-center justify-center scale-90">
            <ArrowLeftRight size={12} />
          </div>
        </div>

        {/* Top Edge */}
        <div
          onPointerDown={(e) => startResize(e, 'top')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/edge-top absolute -top-1.5 left-3 right-3 h-4 cursor-ns-resize z-[3550] flex items-center justify-center select-none touch-none"
          title={isKa ? "ზომის გაზრდა / შემცირება (გაჭიმეთ ზემოთ/ქვემოთ)" : "Live resize height (drag up/down)"}
        >
          <div className="h-1 w-full bg-emerald-500/0 group-hover/edge-top:bg-emerald-500/50 rounded-full transition-colors" />
          <div className="absolute top-0.5 bg-emerald-600 text-white rounded-full p-1 shadow-lg border border-emerald-300 opacity-0 group-hover/edge-top:opacity-100 transition-opacity pointer-events-none flex items-center justify-center scale-90">
            <ArrowUpDown size={12} />
          </div>
        </div>

        {/* Bottom Edge */}
        <div
          onPointerDown={(e) => startResize(e, 'bottom')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/edge-bottom absolute -bottom-1.5 left-3 right-3 h-4 cursor-ns-resize z-[3550] flex items-center justify-center select-none touch-none"
          title={isKa ? "ზომის გაზრდა / შემცირება (გაჭიმეთ ზემოთ/ქვემოთ)" : "Live resize height (drag up/down)"}
        >
          <div className="h-1 w-full bg-emerald-500/0 group-hover/edge-bottom:bg-emerald-500/50 rounded-full transition-colors" />
          <div className="absolute bottom-0.5 bg-emerald-600 text-white rounded-full p-1 shadow-lg border border-emerald-300 opacity-0 group-hover/edge-bottom:opacity-100 transition-opacity pointer-events-none flex items-center justify-center scale-90">
            <ArrowUpDown size={12} />
          </div>
        </div>

        {/* Corner Handles */}
        <div
          onPointerDown={(e) => startResize(e, 'bottom-right')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/corner-br absolute -bottom-2 -right-2 w-6 h-6 cursor-nwse-resize z-[3560] flex items-center justify-center select-none touch-none"
          title={isKa ? "დიაგონალური ზომის შეცვლა" : "Diagonal resize"}
        >
          <div className="w-3.5 h-3.5 border-r-2 border-b-2 border-slate-400 group-hover/corner-br:border-emerald-500 rounded-br transition-colors" />
        </div>
        <div
          onPointerDown={(e) => startResize(e, 'bottom-left')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/corner-bl absolute -bottom-2 -left-2 w-6 h-6 cursor-nesw-resize z-[3560] flex items-center justify-center select-none touch-none"
          title={isKa ? "დიაგონალური ზომის შეცვლა" : "Diagonal resize"}
        >
          <div className="w-3.5 h-3.5 border-l-2 border-b-2 border-slate-400 group-hover/corner-bl:border-emerald-500 rounded-bl transition-colors" />
        </div>
        <div
          onPointerDown={(e) => startResize(e, 'top-right')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/corner-tr absolute -top-2 -right-2 w-6 h-6 cursor-nesw-resize z-[3560] flex items-center justify-center select-none touch-none"
          title={isKa ? "დიაგონალური ზომის შეცვლა" : "Diagonal resize"}
        >
          <div className="w-3.5 h-3.5 border-r-2 border-t-2 border-slate-400 group-hover/corner-tr:border-emerald-500 rounded-tr transition-colors" />
        </div>
        <div
          onPointerDown={(e) => startResize(e, 'top-left')}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="group/corner-tl absolute -top-2 -left-2 w-6 h-6 cursor-nwse-resize z-[3560] flex items-center justify-center select-none touch-none"
          title={isKa ? "დიაგონალური ზომის შეცვლა" : "Diagonal resize"}
        >
          <div className="w-3.5 h-3.5 border-l-2 border-t-2 border-slate-400 group-hover/corner-tl:border-emerald-500 rounded-tl transition-colors" />
        </div>

        {/* Live Resizing Dimension Overlay Badge */}
        {isResizing && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[3600] px-4 py-2 bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-emerald-500/80 text-xs font-mono font-bold flex items-center gap-2.5 pointer-events-none animate-in fade-in zoom-in-95 duration-150">
            <ArrowLeftRight size={14} className="text-emerald-400 animate-pulse" />
            <span>{Math.round(panelSize.width)} × {Math.round(panelSize.height)} px</span>
            <span className="text-[10px] text-emerald-300 font-sans font-medium">
              {isKa ? 'რეალურ დროში ზომა' : 'Live Size'}
            </span>
          </div>
        )}
      </div>

      {onAddNote && isVoiceNotesOpen && (
          <React.Suspense fallback={null}>
          <GlobalVoiceNotesModal
              isOpen={isVoiceNotesOpen}
              onClose={() => setIsVoiceNotesOpen(false)}
              activeModuleName={activeModuleName}
              activeOrgId={activeOrgId}
              currentUser={currentUser}
              notes={notes}
              onAddNote={onAddNote}
              onDeleteNote={onDeleteNote}
              onDeleteMultipleNotes={onDeleteMultipleNotes}
          />
          </React.Suspense>
      )}

      {/* God AI Console Modal — STRICTLY Super Root Admin only */}
      {isSuperRootAdmin && isGodAIHubOpen && (
        <React.Suspense fallback={null}>
        <GodAIIntelligenceHubModal
            isOpen={isGodAIHubOpen}
            onClose={() => setIsGodAIHubOpen(false)}
            activeOrgId={activeOrgId}
            activeOrgName={activeOrgName}
            currentUser={currentUser}
            isSystemAdmin={isSuperRootAdmin}
            currentAiMode={currentAiMode}
            onSetAiMode={(mode) => {
                if (onSetAiMode) onSetAiMode(mode);
            }}
            organizations={organizations}
            workAssignments={workAssignments}
            harvestEntries={harvestEntries}
            plantationFeatures={plantationFeatures}
            employees={employees}
            machinery={machinery}
            nutritionPlans={nutritionPlans}
            notes={notes}
            onNavigateToTasks={onNavigateToTasks}
        />
        </React.Suspense>
      )}

      {/* AI Analysis Suite Dedicated Pop-up Modal (mounted strictly on demand) */}
      {isAnalysisModalOpen && (
        <React.Suspense fallback={null}>
        <AiAnalysisModal
            isOpen={isAnalysisModalOpen}
            onClose={() => setIsAnalysisModalOpen(false)}
            initialTool={analysisInitialTool}
            activeOrgId={activeOrgId}
            activeOrgName={activeOrgName}
            currentUser={currentUser}
            onAddTask={onAddTask}
            onAddNutritionPlan={onAddNutritionPlan}
        />
        </React.Suspense>
      )}
    </>
  );
};

export default GlobalAssistantPanel;
