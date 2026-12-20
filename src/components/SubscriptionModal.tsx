import React, { useState } from 'react';
import { X, Check, ShieldCheck, Sparkles, Building2, User as UserIcon, CreditCard, Coins } from 'lucide-react';
import type { Organization, User } from '../types';
import {
    DEFAULT_AI_CREDIT_PACKS,
    DEFAULT_AI_SUBSCRIPTION_PLANS,
    getEffectiveUserAiQuota,
    isUnlimitedPrivilegeUser
} from '../services/geminiService';
import { useLanguage } from '../contexts/LanguageContext';

interface SubscriptionModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: User;
    activeOrg?: Organization;
    onUpdateOrg?: (org: Organization) => void;
    isSystemAdmin?: boolean;
}

const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
    isOpen,
    onClose,
    currentUser,
    activeOrg
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [activeSection, setActiveSection] = useState<'subscriptions' | 'tokens'>('subscriptions');

    if (!isOpen) return null;

    const quota = getEffectiveUserAiQuota(currentUser);
    const isUnlimited = isUnlimitedPrivilegeUser(currentUser) || Boolean(quota.isUnlimited);
    const dailyFreeLeft = Math.max(0, (quota.dailyFreeLimit ?? 0) - (quota.dailyFreeUsed ?? 0));

    const openBillingCheckout = (tab: 'packs' | 'subscriptions', reason: string) => {
        onClose();
        window.dispatchEvent(
            new CustomEvent('agrimap:open_ai_topup_modal', {
                detail: { reason, tab }
            })
        );
    };

    return (
        <div
            className="fixed inset-0 bg-slate-950/75 z-[8000] flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm"
            onClick={onClose}
        >
            <div
                className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92dvh]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                            {isKa ? 'გამოწერის გეგმები და AI ტოკენები (₾)' : 'Subscription Plans & AI Token Packs (₾)'}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {activeOrg
                                ? `${isKa ? 'აქტიური კომპანია' : 'Active Company'}: ${activeOrg.name}`
                                : (isKa ? 'პირადი და კომპანიის პაკეტები ლარში' : 'Personal & Company GEL plans')}
                            {' · '}
                            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {isUnlimited
                                    ? (isKa ? 'ულიმიტო AI' : 'Unlimited AI')
                                    : `${isKa ? 'დღეს უფასო' : 'Daily'}: ${dailyFreeLeft} · ${isKa ? 'ბალანსი' : 'Paid'}: ${quota.aiCreditsBalance}`}
                            </span>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label={isKa ? 'დახურვა' : 'Close'}
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Section Tabs */}
                <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setActiveSection('subscriptions')}
                        className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
                            activeSection === 'subscriptions'
                                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                    >
                        <Sparkles className="w-4 h-4" />
                        <span>{isKa ? 'თვიური გამოწერები (150 ₾ / 250 ₾)' : 'Monthly Subscriptions (150 ₾ / 250 ₾)'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSection('tokens')}
                        className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
                            activeSection === 'tokens'
                                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                    >
                        <Coins className="w-4 h-4" />
                        <span>{isKa ? 'ტოკენების პაკეტების შეძენა' : 'Buy One-Time Token Packs'}</span>
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                    {activeSection === 'subscriptions' ? (
                        <div className="space-y-4">
                            <div className="p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                <p>
                                    {isKa
                                        ? 'პირადი ულიმიტო (150 ₾/თვე) მოქმედებს მხოლოდ 1 მომხმარებელზე. კომპანიის ულიმიტო (250 ₾/თვე) აქტიურდება მხოლოდ თქვენ მიერ არჩეულ 2 ლიდერზე (დამფუძნებელი, თანადამფუძნებელი, ადმინისტრატორი ან მენეჯერი) — დანარჩენ თანამშრომლებზე არ ვრცელდება.'
                                        : 'Personal Unlimited (150 ₾/mo) covers 1 user. Company Unlimited (250 ₾/mo) activates strictly for up to 2 chosen leaders (Founder, Co-Founder, Admin, or Field Manager) — regular staff remain on standard daily limits.'}
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {DEFAULT_AI_SUBSCRIPTION_PLANS.map((plan) => {
                                    const isCompany = plan.targetScope === 'company';
                                    const features = isKa ? (plan.featuresKa || plan.features) : plan.features;
                                    const isCurrent = quota.subscriptionTier === plan.tier;
                                    return (
                                        <div
                                            key={plan.id}
                                            className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 ${
                                                plan.isUnlimited
                                                    ? 'border-emerald-500/80 bg-emerald-50/25 dark:bg-emerald-950/20'
                                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                                            }`}
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                                                            {isCompany ? (
                                                                <>
                                                                    <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                                                                    <span>{isKa ? 'კომპანია · მაქს. 2 ლიდერი' : 'Company · Max 2 Leaders'}</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                                                                    <span>{isKa ? 'პირადი ანგარიში · 1 მომხმ.' : 'Personal · 1 User'}</span>
                                                                </>
                                                            )}
                                                        </div>
                                                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                                                            {isKa ? (plan.nameKa || plan.name) : plan.name}
                                                        </h3>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                                            {plan.priceGel} ₾
                                                        </p>
                                                        <p className="text-[11px] text-slate-500">/ {isKa ? 'თვე' : 'month'}</p>
                                                    </div>
                                                </div>

                                                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                                                    {features.map((f, i) => (
                                                        <li key={i} className="flex items-start gap-2">
                                                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                                            <span>{f}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openBillingCheckout(
                                                        'subscriptions',
                                                        isKa
                                                            ? `არჩეული გეგმა: ${plan.nameKa || plan.name} (${plan.priceGel} ₾/თვე)`
                                                            : `Selected plan: ${plan.name} (${plan.priceGel} ₾/mo)`
                                                    )
                                                }
                                                className={`w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                                                    isCurrent
                                                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                }`}
                                            >
                                                <CreditCard className="w-4 h-4" />
                                                <span>
                                                    {isCurrent
                                                        ? (isKa ? 'აქტიური გეგმა · განახლება' : 'Active Plan · Renew')
                                                        : (isKa ? `გადახდა — ${plan.priceGel} ₾ / თვე` : `Subscribe — ${plan.priceGel} ₾ / mo`)}
                                                </span>
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                {isKa
                                    ? 'ერთჯერადი AI ტოკენების პაკეტებს ვადა არ გასდის — შეგიძლიათ შეიძინოთ როგორც პირადი ანგარიშისთვის, ისე კომპანიის არჩეული ლიდერებისთვის (IBAN, ქართული ბარათი ან საერთაშორისო ბარათი/SWIFT).'
                                    : 'One-time AI token packs never expire. Purchase for yourself or allocate to selected company leaders via Georgian IBAN, local card, or international card/SWIFT.'}
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                {DEFAULT_AI_CREDIT_PACKS.map((pack) => (
                                    <div
                                        key={pack.id}
                                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                                    {isKa ? (pack.nameKa || pack.name) : pack.name}
                                                </h3>
                                                <p className="text-xs text-slate-500 mt-1">
                                                    {isKa ? (pack.descriptionKa || pack.description) : pack.description}
                                                </p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                                    {pack.priceGel} ₾
                                                </p>
                                                <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                                    {pack.credits} {isKa ? 'ტოკენი' : 'tokens'}
                                                </p>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                openBillingCheckout(
                                                    'packs',
                                                    isKa
                                                        ? `ტოკენების პაკეტი: ${pack.nameKa || pack.name} (${pack.credits} ტოკენი · ${pack.priceGel} ₾)`
                                                        : `Token pack: ${pack.name} (${pack.credits} tokens · ${pack.priceGel} ₾)`
                                                )
                                            }
                                            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                                        >
                                            <Coins className="w-4 h-4" />
                                            <span>{isKa ? `შეძენა — ${pack.priceGel} ₾` : `Buy Pack — ${pack.priceGel} ₾`}</span>
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3 flex-wrap text-xs text-slate-500">
                    <span>
                        {isKa
                            ? 'გადახდის მეთოდები: TBC / BOG IBAN · ქართული ბარათი · საერთაშორისო ბარათი / SWIFT'
                            : 'Payment methods: TBC / BOG IBAN · Georgian Card · International Card / SWIFT'}
                    </span>
                    <button
                        type="button"
                        onClick={() => openBillingCheckout(activeSection === 'tokens' ? 'packs' : 'subscriptions', '')}
                        className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                        {isKa ? 'გადახდის კაბინეტის გახსნა →' : 'Open Full Billing Desk →'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default SubscriptionModal;
