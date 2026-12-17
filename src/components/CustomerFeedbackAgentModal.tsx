import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Send,
  Bug,
  Lightbulb,
  Wrench,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  Terminal,
  ShieldCheck
} from 'lucide-react';
import { toast } from 'sonner';
import type { User, Organization } from '../types';
import type { FeedbackContextSnapshot, FeedbackTicket } from '../types/aiGovernance';
import {
  buildFeedbackContextSnapshot,
  callFeedbackAgent,
  saveFeedbackTicket
} from '../services/aiGovernanceService';

interface CustomerFeedbackAgentModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  activeOrgId?: string | null;
  organizations?: Organization[];
  currentModule: string;
  isKa?: boolean;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export const CustomerFeedbackAgentModal: React.FC<CustomerFeedbackAgentModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  activeOrgId,
  organizations = [],
  currentModule,
  isKa = true
}) => {
  const [contextSnap, setContextSnap] = useState<FeedbackContextSnapshot | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [readyToGenerate, setReadyToGenerate] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<FeedbackTicket | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const snap = buildFeedbackContextSnapshot({
      currentUser,
      activeOrgId,
      organizations,
      currentModule
    });
    setContextSnap(snap);
    setSubmittedTicket(null);
    setReadyToGenerate(false);
    setInput('');
    setMessages([
      {
        role: 'assistant',
        text: isKa
          ? `გამარჯობა${currentUser?.name ? `, ${currentUser.name}` : ''}. მე ვარ AgriMap Pro-ს Customer Feedback აგენტი (უფასო სისტემური სერვისი — კრედიტებს არ აჭრის). ფონურად უკვე მივაბი თქვენი კონტექსტი (${snap.currentModule} · ${snap.deviceType}). აღწერეთ ხარვეზი ან ახალი ფუნქციის იდეა.`
          : `Hello${currentUser?.name ? `, ${currentUser.name}` : ''}. I am AgriMap Pro's Customer Feedback Agent (free system service — 0 credits deducted). Your background context (${snap.currentModule} · ${snap.deviceType}) is already attached. Describe any issue or feature idea.`
      }
    ]);
  }, [isOpen, currentModule, activeOrgId, currentUser, isKa]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, submittedTicket]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !contextSnap) return null;

  const userTurnsCount = messages.filter((m) => m.role === 'user').length;

  const handleSendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    const nextHistory: ChatTurn[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);

    try {
      const res = await callFeedbackAgent({
        mode: 'chat',
        messages: nextHistory,
        context: contextSnap,
        language: isKa ? 'ka' : 'en'
      });
      if (!res?.ok || !res?.reply) {
        const errMsg =
          res?.error ||
          (isKa
            ? 'AI აგენტთან დაკავშირება ვერ მოხერხდა. შეგიძლიათ მაინც შექმნათ ბარათი ღილაკით „რეპორტის გენერირება და გაგზავნა“.'
            : 'Could not reach live AI Agent. You can still submit your ticket directly using "Generate & Submit Report".');
        toast.error(errMsg);
        setMessages((prev) => [...prev, { role: 'assistant', text: `⚠️ ${errMsg}` }]);
        setReadyToGenerate(true);
        return;
      }
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply }]);
      if (res?.readyToGenerate || nextHistory.filter((m) => m.role === 'user').length >= 2) {
        setReadyToGenerate(true);
      }
    } catch (err: any) {
      const errMsg =
        err?.message ||
        (isKa
          ? 'ქსელური შეცდომა AI აგენტთან დაკავშირებისას. სცადეთ ხელახლა ან გააგზავნეთ რეპორტი პირდაპირ.'
          : 'Network error reaching AI Agent. Retry or click "Generate & Submit Report" directly.');
      toast.error(errMsg);
      setMessages((prev) => [...prev, { role: 'assistant', text: `⚠️ ${errMsg}` }]);
      setReadyToGenerate(true);
    } finally {
      setIsSending(false);
    }
  };

  const handleGenerateAndSubmitTicket = async () => {
    if (userTurnsCount === 0 || isGenerating) return;
    setIsGenerating(true);
    try {
      const res = await callFeedbackAgent({
        mode: 'generate_report',
        messages,
        context: contextSnap,
        language: isKa ? 'ka' : 'en'
      });

      const report = res?.report || {};
      const ticketId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const transcript = messages
        .map((m) => `${m.role === 'user' ? 'User' : 'Agent'}: ${m.text}`)
        .join('\n')
        .slice(0, 2800);

      const newTicket: FeedbackTicket = {
        id: ticketId,
        organizationId: contextSnap.orgId || 'personal',
        userId: contextSnap.userId || 'guest',
        userName: contextSnap.userName || 'Team Member',
        userEmail: contextSnap.userEmail || '',
        type: ['Bug', 'Feature Request', 'UX Improvement'].includes(report.type)
          ? report.type
          : 'Bug',
        priority: ['Low', 'Medium', 'Critical'].includes(report.priority)
          ? report.priority
          : 'Medium',
        status: 'open',
        title: String(report.title || `${contextSnap.currentModule} Feedback`).slice(0, 140),
        userTranscript: transcript,
        aiSummary: String(report.aiSummary || transcript.slice(0, 280)).slice(0, 1000),
        technicalResolutionPath: String(
          report.technicalResolutionPath || `Inspect ${contextSnap.currentModule} module.`
        ).slice(0, 1200),
        module: contextSnap.currentModule,
        deviceType: contextSnap.deviceType,
        lastErrorLog: contextSnap.lastSystemLog || '',
        createdAt: new Date().toISOString()
      };

      await saveFeedbackTicket(newTicket);
      setSubmittedTicket(newTicket);
      toast.success(
        isKa
          ? 'ტექნიკური რეპორტი შეინახა feedbackTickets კოლექციაში (0 კრედიტი)'
          : 'Structured report saved to feedbackTickets (0 credits charged)'
      );
    } catch (err: any) {
      toast.error(err?.message || (isKa ? 'რეპორტის გენერირება ვერ მოხერხდა' : 'Failed to generate report'));
    } finally {
      setIsGenerating(false);
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[99998] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Customer Feedback Agent"
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate flex items-center gap-2">
              <MessageSquarePlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{isKa ? 'Customer Feedback აგენტი' : 'Customer Feedback Agent'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isKa
                ? 'უფასო სისტემური სერვისი · 0 კრედიტი · კონტექსტი და ლოგები ავტომატურად მიბმულია'
                : 'Free System Service · 0 Credits · Context & logs attached automatically'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auto-attached background telemetry bar */}
        <div className="px-6 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0 font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-semibold">
            <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {isKa ? 'მიბმული კონტექსტი:' : 'Attached Context:'}
          </span>
          <span>orgId: {contextSnap.orgId}</span>
          <span aria-hidden="true">·</span>
          <span>user: {contextSnap.userUniqueId || contextSnap.userId.slice(0, 10)}</span>
          <span aria-hidden="true">·</span>
          <span>module: {contextSnap.currentModule}</span>
          <span aria-hidden="true">·</span>
          <span>{contextSnap.deviceType}</span>
          <span aria-hidden="true">·</span>
          <span>log: {contextSnap.lastErrorCode || 'OK'}</span>
        </div>

        {/* Body */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-4 min-h-[260px]">
          {submittedTicket ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isKa
                      ? 'ტექნიკური ბარათი წარმატებით შეიქმნა (feedbackTickets)'
                      : 'Structured Engineering Ticket Created (feedbackTickets)'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isKa
                      ? `ID: ${submittedTicket.id} · შეინახა ინდივიდუალურ ხელსაწყოებში → Feedback AI აგენტი (და AgrimapAi Agents რიგში)`
                      : `ID: ${submittedTicket.id} · Routed to Individual Tools → Feedback AI Agent Hub & AgrimapAi Agents queue`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-2 text-xs border-b border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {isKa ? 'ტიპი' : 'Type'}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5 mt-1">
                    {submittedTicket.type === 'Bug' ? (
                      <Bug className="w-3.5 h-3.5 text-rose-600" />
                    ) : submittedTicket.type === 'Feature Request' ? (
                      <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5 text-indigo-600" />
                    )}
                    {submittedTicket.type}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {isKa ? 'პრიორიტეტი' : 'Priority'}
                  </span>
                  <span
                    className={`font-semibold mt-1 block ${
                      submittedTicket.priority === 'Critical'
                        ? 'text-rose-600 dark:text-rose-400'
                        : submittedTicket.priority === 'Medium'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {submittedTicket.priority}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {isKa ? 'მოდული / მოწყობილობა' : 'Module / Device'}
                  </span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 mt-1 block">
                    {submittedTicket.module} · {submittedTicket.deviceType}
                  </span>
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {isKa ? 'სათაური და AI რეზიუმე' : 'Title & AI Summary'}
                  </div>
                  <p className="font-semibold text-slate-900 dark:text-white">{submittedTicket.title}</p>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed text-xs">
                    {submittedTicket.aiSummary}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isKa
                      ? 'გადაჭრის ტექნიკური გზა (დეველოპერების გუნდისთვის)'
                      : 'Recommended Technical Resolution Path'}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-mono">
                    {submittedTicket.technicalResolutionPath}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] px-4 py-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))
          )}
          {isSending && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{isKa ? 'აგენტი აანალიზებს კონტექსტს...' : 'Agent analyzing context...'}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 shrink-0 space-y-3">
          {submittedTicket ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                {isKa ? 'დახარჯული კრედიტი: 0 (უფასო სისტემური სერვისი)' : 'Credits charged: 0 (Free System Service)'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {isKa ? 'დახურვა' : 'Close'}
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={
                    isKa
                      ? 'აღწერეთ პრობლემა ან ახალი ფუნქციის იდეა...'
                      : 'Describe the issue or feature request...'
                  }
                  className="flex-1 px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSendMessage}
                  disabled={!input.trim() || isSending}
                  className="px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isKa ? 'გაგზავნა' : 'Send'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {isKa
                    ? 'სისტემა ავტომატურად განსაზღვრავს: Bug / Feature / UX + პრიორიტეტს'
                    : 'Auto-classifies Bug / Feature / UX + Priority & Dev fix path'}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateAndSubmitTicket}
                  disabled={userTurnsCount === 0 || isGenerating}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                    readyToGenerate
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {isGenerating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isGenerating
                      ? isKa
                        ? 'გენერირდება ბარათი...'
                        : 'Generating Report...'
                      : isKa
                        ? 'რეპორტის გენერირება და გაგზავნა'
                        : 'Generate & Submit Report'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

export default CustomerFeedbackAgentModal;
