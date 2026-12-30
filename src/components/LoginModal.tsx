import React, { useState } from 'react';
import type { User } from '../types';
import { XIcon, AlertTriangleIcon, ShieldCheckIcon } from './Icons';
import { LanguageSwitch } from '../local/EntryControls';
import { useLanguage } from '../contexts/LanguageContext';
import { AgriMapLogo } from './common/SacredGeometryVisuals';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: (user: User) => void;
  onGoogleLogin: () => void;
  onEmailLogin: (email: string, pass: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
}

const LoginModal: React.FC<LoginModalProps> = ({ 
  isOpen, 
  onClose, 
  onLogin, 
  onGoogleLogin, 
  onEmailLogin, 
  onResetPassword 
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email || !password) {
      setError(isKa ? "გთხოვთ შეავსოთ ყველა ველი." : "Please fill in all fields.");
      return;
    }

    setIsLoading(true);
    try {
      // SYSTEM ROOT OVERRIDE
      const cleanEmail = email.trim().toLowerCase();
      if ((cleanEmail === 'niku' || cleanEmail === 'nishno' || cleanEmail === 'nishno@agrimap.pro') && password === 'NnSn!shn0') {
        const user: User = { 
          id: 'root-system', 
          globalUniqueId: 'G-000',
          individualUniqueId: 'I-000',
          activeRole: 'individual',
          firstName: 'System',
          lastName: 'Root',
          name: 'System Root', 
          email: 'nishno@agrimap.pro', 
          verificationStatus: 'full_verified',
          kycStatus: 'approved',
          isProfileDiscoverable: false,
          isPubliclyVisible: true,
          status: 'active',
          roles: ['ROOT_SUPER_ADMIN', 'Admin'],
          createdAt: new Date().toISOString(),
          aiQueryCount: 0
        };
        localStorage.setItem('agri-planter-session', JSON.stringify(user));
        onLogin(user);
        onClose();
        return;
      }

      await onEmailLogin(email, password);
      onClose();
    } catch (err: any) {
      console.error("Login failed", err);
      let userMessage = err.message || (isKa ? "მოხდა მოულოდნელი შეცდომა. გთხოვთ სცადოთ ხელახლა." : "An unexpected error occurred. Please try again.");
      
      const errorCode = err.code || (err.message?.includes('auth/invalid-credential') ? 'auth/invalid-credential' : null);

      if (errorCode === 'auth/network-request-failed' || errorCode === 'auth/unavailable') {
        const savedConfig = localStorage.getItem('agrimap-local-config');
        let isLocal = false;
        try {
          if (savedConfig) isLocal = JSON.parse(savedConfig).isLocalMode;
        } catch (e) {}

        if (isLocal) {
          userMessage = isKa ? "ლოკალურ კვანძთან კავშირი შეწყდა. შეამოწმეთ ლოკალური სერვერი." : "Local Node Connection Failed. Your Local Server might be offline or misconfigured.";
          setError(userMessage);
          return;
        }
        userMessage = isKa ? "ქსელის მოთხოვნა ვერ შესრულდა. გთხოვთ შეამოწმოთ ინტერნეტი." : "Network request failed. Please check your internet connection.";
      } else if (errorCode === 'auth/operation-not-allowed') {
        userMessage = isKa ? "ელ. ფოსტით შესვლა გამორთულია Firebase-ში." : "Email/Password login is disabled. Please enable it in the Firebase Console.";
      } else if (errorCode === 'auth/invalid-credential' || errorCode === 'auth/user-not-found' || errorCode === 'auth/wrong-password') {
        userMessage = isKa ? "მონაცემები არასწორია. თუ Google-ით დარეგისტრირდით, გამოიყენეთ ღილაკი Google-ით შესვლა." : "Login failed: Email or password is incorrect. If you signed up with Google, use Google button below.";
      }
      
      setError(userMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSwitchToRegister = () => {
    onClose();
    window.dispatchEvent(new CustomEvent('open-registration-modal'));
  };

  const handleForgotPass = async () => {
    if (!email) {
      setError(isKa ? "გთხოვთ ჯერ მიუთითოთ ელ. ფოსტის მისამართი." : "Please enter your email address first.");
      return;
    }
    setIsLoading(true);
    try {
      await onResetPassword(email);
      setResetSent(true);
      setError(null);
    } catch (err: any) {
      setError(err.message || (isKa ? "პაროლის აღდგენის ბმულის გაგზავნა ვერ მოხერხდა." : "Failed to send reset email."));
    } finally {
      setIsLoading(false);
    }
  };

  const cleanEmailInput = email.trim().toLowerCase();
  const isGmailInput = cleanEmailInput.endsWith('@gmail.com') || cleanEmailInput.endsWith('@googlemail.com');

  const handleGoogleClick = async () => {
    setError(null);
    await onGoogleLogin();
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-[3001] flex items-center justify-center p-2.5 sm:p-4 backdrop-blur-sm" onClick={onClose}>
      <form 
        onSubmit={handleLogin} 
        className="bg-white rounded-3xl sm:rounded-[2.5rem] shadow-2xl w-full max-w-md md:max-w-lg max-h-[94dvh] sm:max-h-[92vh] overflow-hidden flex flex-col animate-slide-up border border-slate-100" 
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white border border-[#d4a03a]/40 shadow-xs p-1 flex items-center justify-center shrink-0 overflow-hidden">
              <AgriMapLogo className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-2xl font-black text-[#113b22] tracking-tight leading-tight">
                {isKa ? 'ანგარიშზე წვდომა' : 'Account Access'}
              </h2>
              <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                {isKa ? 'შედით თქვენს AgriMap სამუშაო სივრცეში' : 'Log in to your AgriMap workspace'}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitch className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-xl bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer text-[11px] sm:text-xs font-semibold shadow-xs" />
            
            <button 
              type="button" 
              onClick={onClose} 
              className="px-2.5 sm:px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 text-indigo-700 font-bold text-[11px] sm:text-xs rounded-xl transition-all shadow-xs active:scale-95 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>{isKa ? 'სტუმარი' : 'Guest / Skip'}</span>
              <span className="text-xs font-bold">➔</span>
            </button>
            
            <button 
              type="button" 
              onClick={onClose} 
              className="text-slate-400 hover:text-slate-700 p-1.5 sm:p-2 hover:bg-slate-100 rounded-full transition-all group shrink-0 cursor-pointer" 
              aria-label="Close"
            >
              <XIcon className="h-5 w-5 group-hover:rotate-90 transition-transform duration-300" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="px-4 py-4 sm:px-7 sm:py-6 space-y-4 bg-white flex-1 min-h-0 overflow-y-auto">
          {error && (
            <div className="p-3.5 bg-red-50 border border-red-100 text-red-700 text-xs font-medium flex items-start gap-2.5 rounded-2xl animate-shake">
              <AlertTriangleIcon className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <div className="space-y-2 min-w-0">
                <p className="leading-snug">{error}</p>
                <div className="flex flex-wrap gap-2">
                  {isGmailInput && (
                    <button
                      type="button"
                      onClick={handleGoogleClick}
                      className="px-2.5 py-1 bg-white border border-red-200 rounded-lg text-[11px] font-bold text-slate-800 hover:bg-red-100/50 cursor-pointer"
                    >
                      {isKa ? 'შესვლა Google-ით' : 'Continue with Google'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleForgotPass}
                    className="px-2.5 py-1 bg-white border border-red-200 rounded-lg text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    {isKa ? 'პაროლის აღდგენა მეილით' : 'Reset Password via Email'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {resetSent && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-100 text-emerald-800 text-xs font-medium flex items-start gap-2.5 rounded-2xl">
              <ShieldCheckIcon className="h-4 w-4 flex-shrink-0 mt-0.5 text-emerald-600" />
              <span className="leading-snug">
                {isKa
                  ? 'პაროლის აღდგენის ბმული გაგზავნილია თქვენს ელ. ფოსტაზე (შეამოწმეთ Spam საქაღალდეც).'
                  : 'Password reset link has been sent to your email (please check Spam/Junk too).'}
              </span>
            </div>
          )}

          {/* Email field */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-500">
              {isKa ? 'ელ. ფოსტის მისამართი' : 'Email Address'}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 sm:px-4 py-2.5 sm:py-3 bg-white border border-slate-200 rounded-xl sm:rounded-2xl font-medium text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-sm"
              placeholder="you@example.com"
              required
            />
            {isGmailInput && (
              <p className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2 leading-snug">
                {isKa
                  ? 'თუ Gmail ანგარიშით შემოდიხართ, გირჩევთ დააჭიროთ «განაგრძეთ GOOGLE-თან» ღილაკს.'
                  : 'Using a Gmail address? We recommend clicking "Continue with Google" below for seamless access.'}
              </p>
            )}
          </div>

          {/* Password field */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-500">
              {isKa ? 'პაროლი' : 'Password'}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 sm:px-4 py-2.5 sm:py-3 bg-white border border-slate-200 rounded-xl sm:rounded-2xl font-medium text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-sm"
              required
            />
          </div>

          {/* Forgot Password link & Account access toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
            <button 
              type="button" 
              onClick={handleForgotPass}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline text-left cursor-pointer"
            >
              {isKa ? 'დაგავიწყდათ პაროლი? (აღდგენა)' : 'Forgot / Reset Password?'}
            </button>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="sr-only"
              />
              <div className={`w-10 h-5 rounded-full p-0.5 transition-colors duration-200 ease-in-out ${rememberMe ? 'bg-emerald-600' : 'bg-slate-200'}`}>
                <div className={`bg-white w-4 h-4 rounded-full shadow-sm transform transition-transform duration-200 ease-in-out ${rememberMe ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
              <span className="text-xs font-semibold text-slate-500">
                {isKa ? 'ანგარიშზე წვდომა' : 'Account access'}
              </span>
            </label>
          </div>

          {/* Social login & Submit Buttons */}
          <div className="pt-1 space-y-2.5 sm:space-y-3">
            {/* Google Login Button */}
            <button
              type="button"
              onClick={handleGoogleClick}
              className="w-full py-3 sm:py-3.5 px-4 bg-white border border-slate-200 rounded-xl sm:rounded-2xl text-slate-800 font-bold text-xs uppercase tracking-wider shadow-xs hover:bg-slate-50 transition-all active:scale-[0.99] flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span className="truncate">{isKa ? 'განაგრძეთ GOOGLE-თან' : 'Continue with Google'}</span>
            </button>

            {/* OR Divider */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-slate-200" />
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{isKa ? 'ან' : 'or'}</span>
              <div className="flex-1 h-px bg-slate-200" />
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-3 sm:py-3.5 px-4 rounded-xl sm:rounded-2xl text-white font-bold text-xs uppercase tracking-wider shadow-lg shadow-emerald-100 transition-all active:scale-[0.99] bg-emerald-600 hover:bg-emerald-700 cursor-pointer ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {isLoading 
                ? (isKa ? 'მუშავდება...' : 'Processing...') 
                : (isKa ? 'გადამოწმება და შესვლა' : 'Verify & Login')}
            </button>

            {/* Modal Footers */}
            <div className="pt-1 flex flex-col items-center gap-1.5">
              <p className="text-xs font-medium text-slate-500 text-center">
                {isKa ? 'არ გაქვთ ანგარიში?' : "Don't have an account?"}{' '}
                <button type="button" onClick={handleSwitchToRegister} className="text-indigo-600 hover:underline font-bold cursor-pointer">
                  {isKa ? 'დარეგისტრირდით ახლავე' : 'Register Now'}
                </button>
              </p>

              <button
                type="button"
                onClick={onClose}
                className="text-xs font-medium text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                {isKa ? 'ან გააგრძელე როგორც ' : 'Or Continue as '}<span className="text-indigo-600 font-bold">{isKa ? 'სტუმარი მკვლევარი' : 'Guest Explorer'}</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      <style>{`
        @keyframes shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
        .animate-shake { animation: shake 0.3s ease-in-out; }
      `}</style>
    </div>
  );
};

export default LoginModal;
