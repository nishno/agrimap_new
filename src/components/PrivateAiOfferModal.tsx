import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ShieldCheck,
  Server,
  Cpu,
  Coins,
  CheckCircle2,
  Lock,
  Building2
} from 'lucide-react';
import { toast } from 'sonner';
import type { User, Organization } from '../types';
import type {
  NetworkTransportMode,
  OllamaModelOption,
  PrivateAiInstallRequest
} from '../types/aiGovernance';
import {
  isUserRootSuperAdmin,
  submitPrivateAiInstallRequest
} from '../services/aiGovernanceService';

interface PrivateAiOfferModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  activeOrganization?: Organization | null;
  networkMode: NetworkTransportMode;
  isKa?: boolean;
  onRootDirectUnlock?: (endpoint: string, model: OllamaModelOption) => void;
}

export const PrivateAiOfferModal: React.FC<PrivateAiOfferModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  activeOrganization,
  networkMode,
  isKa = true,
  onRootDirectUnlock
}) => {
  const isRoot = isUserRootSuperAdmin(currentUser);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [preferredModel, setPreferredModel] = useState<OllamaModelOption>('qwen2.5:14b');
  const [hardwareTier, setHardwareTier] = useState<PrivateAiInstallRequest['hardwareTier']>('64GB_GPU_RTX');
  const [contactPhone, setContactPhone] = useState(currentUser?.phone || '');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Root Admin direct on-premise unlock fields
  const [rootEndpoint, setRootEndpoint] = useState('http://192.168.1.100:11434');

  useEffect(() => {
    if (!isOpen) return;
    setShowRequestForm(false);
    setSubmitted(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmitInstallRequest = async () => {
    setIsSubmitting(true);
    try {
      const reqPayload: PrivateAiInstallRequest = {
        id: `privai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        organizationId: activeOrganization?.id || 'personal',
        organizationName: activeOrganization?.name || currentUser?.name || 'Enterprise Client',
        requesterUserId: currentUser?.id || 'guest',
        requesterName: currentUser?.name || 'Client Manager',
        requesterEmail: currentUser?.email || '',
        contactPhone: contactPhone.trim(),
        preferredModel,
        hardwareTier,
        networkMode,
        notes: notes.trim().slice(0, 600),
        status: 'requested',
        createdAt: new Date().toISOString()
      };
      await submitPrivateAiInstallRequest(reqPayload);
      setSubmitted(true);
      toast.success(
        isKa
          ? 'კორპორატიული Private AI ინსტალაციის მოთხოვნა გაგზავნილია!'
          : 'Enterprise Private AI installation request submitted!'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit installation request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[100000] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Private AI Offer"
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {isKa ? 'კორპორატიული Private AI · ლოკალური Ollama სერვერი' : 'Enterprise Private AI · On-Premise Ollama Server'}
            </p>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-1">
              {isKa
                ? 'საკუთარი ოფისის AI სერვერი (Gemma 2 / Qwen 2.5 / Llama 3.2 Vision)'
                : 'Dedicated Office AI Server (Gemma 2 / Qwen 2.5 / Llama 3.2 Vision)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isKa
                ? `ქსელური რეჟიმი (${networkMode}) სრულად გამიჯნულია AI ძრავისგან — შეგიძლიათ იმუშაოთ Cloud-ზე ან LAN-ზე და გამოიყენოთ თქვენი ოფისის ლოკალური Ollama.`
                : `Network transport (${networkMode}) is completely decoupled from AI execution — operate in Cloud or LAN while routing AI to your private office Ollama node.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {submitted ? (
            <div className="py-6 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isKa ? 'ინსტალაციის მოთხოვნა მიღებულია' : 'Installation Request Received'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                {isKa
                  ? 'AgriMap Pro-ს ინფრასტრუქტურის გუნდი დაგიკავშირდებათ სერვერის აპარატურის (32GB+ RAM / GPU) და ინდივიდუალური ინსტალაციის გეგმის შესათანხმებლად.'
                  : 'AgriMap Pro infrastructure engineers will contact you to finalize server hardware sizing (32GB+ RAM / GPU) and on-premise deployment.'}
              </p>
            </div>
          ) : (
            <>
              {/* 3 Core Enterprise Pillars */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                <div className="p-4 flex items-start gap-3.5">
                  <Lock className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isKa ? '1. 100% კონფიდენციალურობა ფიზიკურ სერვერზე' : '1. 100% On-Premise Data Confidentiality'}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {isKa
                        ? 'თქვენი კომპანიის ნიადაგის ანალიზები, ფინანსური ინვოისები, აგრონომიული პროტოკოლები და ჩატის ისტორია 100%-ით რჩება მხოლოდ თქვენს ფიზიკურ სერვერზე — გარე ღრუბელში მონაცემები არ იგზავნება.'
                        : 'All soil analyses, invoices, agronomic protocols, and chat records remain 100% inside your physical office server — zero data leaves your premises.'}
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3.5">
                  <Coins className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isKa ? '2. ნულოვანი AI ტოკენების საფასური ინსტალაციის შემდეგ' : '2. Zero Recurring AI Token Fees After Setup'}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {isKa
                        ? 'ლოკალური Ollama სერვერის (Gemma 2 / Qwen 2.5 / Llama 3.2 Vision) გამართვის შემდეგ აღარასოდეს იხდით AI ტოკენების ან მოთხოვნების საფასურს.'
                        : 'Once your local Ollama server (Gemma 2 / Qwen 2.5 / Llama 3.2 Vision) is installed, your organization pays zero per-token API fees forever.'}
                    </p>
                  </div>
                </div>

                <div className="p-4 flex items-start gap-3.5">
                  <Cpu className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isKa ? '3. აპარატურული გაძლიერება და კორპორატიული ინსტალაცია' : '3. Server Hardware Requirements & Custom Deployment'}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {isKa
                        ? 'სერვისი მოითხოვს სერვერის აპარატურულ გაძლიერებას (მინ. 32GB+ RAM და გამოყოფილი GPU), ინდივიდუალურ ინსტალაციას და ცალკე კორპორატიულ ფასს.'
                        : 'Requires dedicated server hardware (32GB+ RAM / Dedicated GPU), custom on-site or remote installation, and a separate enterprise licensing package.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Installation Request Form */}
              {showRequestForm && (
                <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Building2 className="w-4 h-4 text-emerald-600" />
                    <span>
                      {isKa ? 'კორპორატიული ინსტალაციის განაცხადი' : 'Enterprise Installation Application'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {isKa ? 'სასურველი Ollama მოდელი' : 'Preferred Ollama Model'}
                      </label>
                      <select
                        value={preferredModel}
                        onChange={(e) => setPreferredModel(e.target.value as OllamaModelOption)}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="qwen2.5:14b">Qwen 2.5 (14B) — მრავალენოვანი ანალიტიკა</option>
                        <option value="gemma2:9b">Gemma 2 (9B) — სწრაფი ასისტენტი</option>
                        <option value="llama3.2-vision:11b">Llama 3.2 Vision (11B) — ფოტო/OCR</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {isKa ? 'სერვერის აპარატურა' : 'Server Hardware Profile'}
                      </label>
                      <select
                        value={hardwareTier}
                        onChange={(e) => setHardwareTier(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="32GB_CPU">32GB+ RAM Workstation</option>
                        <option value="64GB_GPU_RTX">64GB RAM + RTX 4090 / A4000 GPU</option>
                        <option value="ENTERPRISE_A100">Enterprise Rack Server (A100 / H100)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {isKa ? 'საკონტაქტო ტელეფონი' : 'Contact Phone'}
                      </label>
                      <input
                        type="text"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="+995 5XX XX XX XX"
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {isKa ? 'დამატებითი შენიშვნა' : 'Additional Notes'}
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={isKa ? 'მომხმარებლების რაოდენობა / ლოკაცია' : 'Users count / office location'}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Root Super Admin Direct Unlock Override */}
              {isRoot && onRootDirectUnlock && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      {isKa ? 'Root Super Admin — პირდაპირი Ollama კავშირის გააქტიურება' : 'Root Super Admin — Direct Ollama Activation'}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={rootEndpoint}
                      onChange={(e) => setRootEndpoint(e.target.value)}
                      placeholder="http://192.168.1.100:11434"
                      className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onRootDirectUnlock(rootEndpoint.trim(), preferredModel);
                        onClose();
                      }}
                      className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {isKa ? 'გააქტიურება (Root)' : 'Unlock Now (Root)'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5" />
            {isKa ? 'თავსებადია: Cloud + Ollama / LAN + Ollama' : 'Supports: Cloud + Ollama & LAN + Ollama'}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              {submitted ? (isKa ? 'დახურვა' : 'Close') : isKa ? 'გაუქმება' : 'Cancel'}
            </button>

            {!submitted && !showRequestForm && (
              <button
                type="button"
                onClick={() => setShowRequestForm(true)}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {isKa ? 'მოითხოვეთ ინსტალაცია' : 'Request Installation'}
              </button>
            )}

            {!submitted && showRequestForm && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmitInstallRequest}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {isSubmitting
                  ? isKa
                    ? 'იგზავნება...'
                    : 'Submitting...'
                  : isKa
                    ? 'განაცხადის გაგზავნა'
                    : 'Submit Installation Request'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

export default PrivateAiOfferModal;
