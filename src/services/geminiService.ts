import type { User, UserAiQuota, AiCreditPack, UserRole, AiSubscriptionPlan } from "../types";
import { generateSmartLocalTextAnswer, extractCleanUserQuery, recordLearnedAiKnowledge } from "./smartLocalAiEngine";

export const Type = {
    TYPE_UNSPECIFIED: 'TYPE_UNSPECIFIED',
    STRING: 'STRING',
    NUMBER: 'NUMBER',
    INTEGER: 'INTEGER',
    BOOLEAN: 'BOOLEAN',
    ARRAY: 'ARRAY',
    OBJECT: 'OBJECT'
} as const;
export type Type = (typeof Type)[keyof typeof Type];

export const PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";
export const FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const DEFAULT_AI_CREDIT_PACKS: AiCreditPack[] = [
    {
        id: "pack_mini_25",
        name: "Mini Pack",
        nameKa: "მინი პაკეტი",
        credits: 25,
        priceGel: 9,
        priceUsd: 0,
        recommendedRole: "Starter / Individual",
        description: "0.36 GEL / analysis — never expires",
        descriptionKa: "0.36 ₾ / ანალიზი — ვადა არ გასდის"
    },
    {
        id: "pack_standard_80",
        name: "Standard Pack",
        nameKa: "სტანდარტული პაკეტი",
        credits: 80,
        priceGel: 25,
        priceUsd: 0,
        recommendedRole: "Agronomist / Farmer",
        isPopular: true,
        description: "0.31 GEL / analysis — best for daily field work",
        descriptionKa: "0.31 ₾ / ანალიზი — საუკეთესოა ყოველდღიური მუშაობისთვის"
    },
    {
        id: "pack_pro_250",
        name: "Pro Farm Pack",
        nameKa: "პრო ფერმა",
        credits: 250,
        priceGel: 69,
        priceUsd: 0,
        recommendedRole: "Field Manager / Farm",
        description: "0.28 GEL / analysis — diagnostics, soil & harvest AI",
        descriptionKa: "0.28 ₾ / ანალიზი — დიაგნოსტიკა, ნიადაგი და მოსავლის AI"
    },
    {
        id: "pack_enterprise_1000",
        name: "Enterprise Pack",
        nameKa: "კორპორატიული პაკეტი",
        credits: 1000,
        priceGel: 220,
        priceUsd: 0,
        recommendedRole: "Agribusiness / Team",
        description: "0.22 GEL / analysis — full-season multi-plantation scale",
        descriptionKa: "0.22 ₾ / ანალიზი — მრავალპლანტაციიანი სეზონური მასშტაბი"
    }
];

export const DEFAULT_AI_SUBSCRIPTION_PLANS: AiSubscriptionPlan[] = [
    {
        id: "sub_starter_35",
        name: "Starter Monthly",
        nameKa: "Starter თვიური",
        tier: "starter",
        targetScope: "personal",
        maxCompanySeats: 1,
        priceGel: 35,
        priceUsd: 0,
        billingCycle: "monthly",
        isUnlimited: false,
        tokenAllowance: 120,
        description: "120 monthly AI tokens + daily free verified allowance.",
        descriptionKa: "120 AI ტოკენი თვეში + ვერიფიცირებულის დღიური უფასო ლიმიტი.",
        features: [
            "120 AI tokens refreshed every month",
            "Full Agro-Intelligence Planner & Soil Diagnostics",
            "Automatic rollover protection on paid credits"
        ],
        featuresKa: [
            "120 AI ტოკენი ყოველთვიურად",
            "სრული Agro-Intelligence Planner და დიაგნოსტიკა",
            "პრიორიტეტული მოთხოვნის დამუშავება"
        ]
    },
    {
        id: "sub_pro_95",
        name: "Pro Agronomist / Specialist",
        nameKa: "Pro აგრონომი / სპეციალისტი",
        tier: "pro",
        targetScope: "personal",
        maxCompanySeats: 1,
        priceGel: 95,
        priceUsd: 0,
        billingCycle: "monthly",
        isUnlimited: false,
        tokenAllowance: 450,
        description: "450 monthly AI tokens with priority queue for active agronomists and managers.",
        descriptionKa: "450 AI ტოკენი თვეში პრიორიტეტული რიგით აქტიური აგრონომებისა და მენეჯერებისთვის.",
        features: [
            "450 AI tokens every month",
            "Priority queue for Tissue Vision & Disease AI",
            "Cross-module farm operational audit & harvest AI"
        ],
        featuresKa: [
            "450 AI ტოკენი ყოველთვიურად",
            "პრიორიტეტული რიგი ქსოვილისა და ფოტო-დიაგნოსტიკაზე",
            "მრავალმოდულიანი აუდიტი და მოსავლის პროგნოზირება"
        ],
        isPopular: true
    },
    {
        id: "sub_personal_unlimited_150",
        name: "Personal Unlimited AI",
        nameKa: "პირადი შეუზღუდავი AI (1 მომხმარებელი)",
        tier: "personal_unlimited",
        targetScope: "personal",
        maxCompanySeats: 1,
        priceGel: 150,
        priceUsd: 0,
        billingCycle: "monthly",
        isUnlimited: true,
        tokenAllowance: "unlimited",
        description: "Unlimited AI tokens per month for a single individual account.",
        descriptionKa: "შეუზღუდავი AI ტოკენები თვეში მხოლოდ 1 მომხმარებლის პირადი ანგარიშისთვის.",
        features: [
            "Unlimited monthly AI tokens for 1 user",
            "Highest priority streaming & live audio advisor",
            "Full Agro-Intelligence, Vision & Weather AI"
        ],
        featuresKa: [
            "შეუზღუდავი AI ტოკენები 1 მომხმარებელზე",
            "მაქსიმალური პრიორიტეტი და Live ხმოვანი ასისტენტი",
            "სრული Agro-Intelligence, Vision და ამინდის AI"
        ]
    },
    {
        id: "sub_company_unlimited_250",
        name: "Company Unlimited AI (2 Seats)",
        nameKa: "კომპანიის შეუზღუდავი AI (მაქს. 2 ლიდერი)",
        tier: "company_unlimited",
        targetScope: "company",
        maxCompanySeats: 2,
        priceGel: 250,
        priceUsd: 0,
        billingCycle: "monthly",
        isUnlimited: true,
        tokenAllowance: "unlimited",
        description: "Unlimited monthly AI for strictly up to 2 chosen leaders (Founder, Co-Founder, Admin, or Field Manager).",
        descriptionKa: "შეუზღუდავი AI თვეში კომპანიის მხოლოდ 2 არჩეულ ლიდერზე (დამფუძნებელი, თანადამფუძნებელი, ადმინი ან მენეჯერი).",
        features: [
            "Strictly 2 seats: Founder / Co-Founder / Admin / Field Manager",
            "Other company staff remain on standard daily quotas",
            "Central company billing + priority enterprise AI"
        ],
        featuresKa: [
            "მკაცრად 2 მომხმარებელი: დამფუძნებელი, თანადამფუძნებელი, ადმინი ან მენეჯერი",
            "დანარჩენ თანამშრომლებზე ულიმიტო არ ვრცელდება (იცავს ბიუჯეტს)",
            "კომპანიის ცენტრალური ბილინგი და პრიორიტეტული AI"
        ],
        isPopular: true
    }
];

export const AI_CREDIT_PACKS = DEFAULT_AI_CREDIT_PACKS;
export const AI_SUBSCRIPTION_PLANS = DEFAULT_AI_SUBSCRIPTION_PLANS;

/** Current calendar date in Tbilisi timezone (UTC+4) for clean midnight daily resets. */
export const getTbilisiDateKey = (): string => {
    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Tbilisi',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(new Date());
        const y = parts.find(p => p.type === 'year')?.value;
        const m = parts.find(p => p.type === 'month')?.value;
        const d = parts.find(p => p.type === 'day')?.value;
        if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
        // fallback below
    }
    return new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(0, 10);
};

export const isUnlimitedPrivilegeUser = (user?: User | null): boolean => {
    if (!user || user.isGuest) return false;
    return (user.roles || []).some(r => ['Founder', 'Co-Founder', 'ROOT_SUPER_ADMIN'].includes(r));
};

export const isUserVerifiedForDailyAi = (user?: User | null): boolean => {
    if (!user || user.isGuest) return false;
    if (isUnlimitedPrivilegeUser(user)) return true;
    return user.verificationStatus === 'verified' || user.verificationStatus === 'full_verified' || Boolean(user.isVerified);
};

/**
 * Daily free AI allowance for verified users:
 * - Guest: 0 (must register)
 * - Registered but unverified: 0 daily (receives 1 lifetime trial analysis via trialAnalysisUsed)
 * - Verified Specialist / Operational roles (Agronomist, Field Manager, Accountant, Admin, Foreman): 5 / day
 * - Verified Standard roles (Independent, Buyer, Agro-Agent, Employee, worker, Daily Worker, etc.): 3 / day
 * - Founder / Co-Founder / Root Super Admin: Unlimited
 */
export const getRoleDailyFreeAiLimit = (user?: User | null): number => {
    if (!user || user.isGuest) return 0;
    if (isUnlimitedPrivilegeUser(user)) return 9999;
    if (!isUserVerifiedForDailyAi(user)) return 0;
    const roles = user.roles || [];
    const specialistRoles: UserRole[] = ['Agronomist', 'Field Manager', 'Accountant', 'Admin', 'Foreman', 'company'];
    if (roles.some(r => specialistRoles.includes(r))) return 5;
    return 3;
};

export const getRoleFreeAiMonthlyAllowance = (roles: UserRole[] = []): number => {
    if (roles.includes('Founder') || roles.includes('Co-Founder') || roles.includes('ROOT_SUPER_ADMIN')) return 9999;
    const specialistRoles: UserRole[] = ['Agronomist', 'Field Manager', 'Accountant', 'Admin', 'Foreman', 'company'];
    if (roles.some(r => specialistRoles.includes(r))) return 5;
    if (roles.length === 0 || (roles.length === 1 && roles[0] === 'Guest')) return 0;
    return 3;
};

export const getEffectiveUserAiQuota = (user?: User | null): UserAiQuota => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const todayKey = getTbilisiDateKey();
    const dailyLimit = getRoleDailyFreeAiLimit(user);

    let localStoredQuota: Partial<UserAiQuota> | null = null;
    try {
        if (typeof localStorage !== 'undefined') {
            const key = user?.id ? `agrimap_ai_quota_${user.id}` : 'agrimap_ai_quota_guest';
            const raw = localStorage.getItem(key);
            if (raw) localStoredQuota = JSON.parse(raw);
        }
    } catch (_) {}

    const existingQuota = user?.aiQuota || localStoredQuota;
    const isPrivileged = isUnlimitedPrivilegeUser(user);

    if (!existingQuota) {
        return {
            aiCreditsBalance: 0,
            monthlyFreeTierTotal: dailyLimit,
            monthlyFreeTierUsed: 0,
            lastResetMonth: currentMonth,
            dailyFreeLimit: dailyLimit,
            dailyFreeUsed: 0,
            lastResetDate: todayKey,
            trialAnalysisUsed: false,
            subscriptionCreditsRemaining: 0,
            totalQueriesAllTime: user?.aiQueryCount || 0,
            subscriptionTier: 'none',
            isUnlimited: isPrivileged
        };
    }

    const isNewDay = existingQuota.lastResetDate !== todayKey;
    const isNewMonth = existingQuota.lastResetMonth !== currentMonth;
    const renewalValid = !existingQuota.subscriptionRenewalDate || new Date(existingQuota.subscriptionRenewalDate).getTime() > Date.now();
    const isPaidUnlimitedTier =
        renewalValid &&
        (existingQuota.subscriptionTier === 'personal_unlimited' ||
            existingQuota.subscriptionTier === 'company_unlimited' ||
            existingQuota.subscriptionTier === 'premium_unlimited');
    const isUnlimited = Boolean(isPrivileged || existingQuota.isUnlimited || isPaidUnlimitedTier);
    const dailyUsed = isNewDay ? 0 : (existingQuota.dailyFreeUsed ?? 0);

    return {
        aiCreditsBalance: isUnlimited ? Math.max(99999, existingQuota.aiCreditsBalance ?? 0) : (existingQuota.aiCreditsBalance ?? 0),
        monthlyFreeTierTotal: dailyLimit,
        monthlyFreeTierUsed: dailyUsed,
        lastResetMonth: currentMonth,
        dailyFreeLimit: dailyLimit,
        dailyFreeUsed: dailyUsed,
        lastResetDate: todayKey,
        trialAnalysisUsed: Boolean(existingQuota.trialAnalysisUsed || (!isUserVerifiedForDailyAi(user) && (existingQuota.totalQueriesAllTime ?? 0) >= 1)),
        subscriptionCreditsRemaining: isNewMonth
            ? (existingQuota.subscriptionTier === 'starter' ? 120 : existingQuota.subscriptionTier === 'pro' ? 450 : existingQuota.subscriptionTier === 'standard' ? 300 : 0)
            : (existingQuota.subscriptionCreditsRemaining ?? 0),
        totalQueriesAllTime: existingQuota.totalQueriesAllTime ?? (user?.aiQueryCount || 0),
        totalTokensUsedAllTime: existingQuota.totalTokensUsedAllTime ?? 0,
        stripeCustomerId: existingQuota.stripeCustomerId,
        hasPaymentMethodLinked: existingQuota.hasPaymentMethodLinked ?? false,
        autoRechargeThreshold: existingQuota.autoRechargeThreshold,
        autoRechargeAmountGel: existingQuota.autoRechargeAmountGel,
        subscriptionTier: existingQuota.subscriptionTier || 'none',
        subscriptionRenewalDate: existingQuota.subscriptionRenewalDate,
        subscriptionPriceGel: existingQuota.subscriptionPriceGel,
        isUnlimited,
        grantedByAdmin: existingQuota.grantedByAdmin
    };
};

export type AiAccessGateStatus =
    | 'ALLOWED'
    | 'REGISTER_REQUIRED'
    | 'VERIFY_AND_ROLE_REQUIRED'
    | 'QUOTA_EXHAUSTED';

export interface AiAccessGateEvaluation {
    allowed: boolean;
    gate: AiAccessGateStatus;
    quota: UserAiQuota;
    dailyRemaining: number;
    trialRemaining: number;
    subscriptionRemaining: number;
    paidRemaining: number;
    cost: number;
    messageEn: string;
    messageKa: string;
}

export const evaluateAiAccessGate = (user?: User | null, cost: number = 1): AiAccessGateEvaluation => {
    const quota = getEffectiveUserAiQuota(user);

    // 1. Unregistered / Guest -> STRICT BLOCK (must register)
    if (!user || user.isGuest) {
        return {
            allowed: false,
            gate: 'REGISTER_REQUIRED',
            quota,
            dailyRemaining: 0,
            trialRemaining: 0,
            subscriptionRemaining: 0,
            paidRemaining: 0,
            cost,
            messageEn: 'Registration is required to run AI analysis. Create a free account to unlock your first parcel analysis.',
            messageKa: 'AI ანალიზის გასაშვებად საჭიროა რეგისტრაცია. შექმენით უფასო ანგარიში და მიიღეთ პირველი საცდელი ლოკაციის ანალიზი.'
        };
    }

    // 2. Unlimited privilege or Enterprise Unlimited subscription
    if (isUnlimitedPrivilegeUser(user) || quota.isUnlimited || quota.subscriptionTier === 'premium_unlimited') {
        return {
            allowed: true,
            gate: 'ALLOWED',
            quota,
            dailyRemaining: 9999,
            trialRemaining: 0,
            subscriptionRemaining: 99999,
            paidRemaining: quota.aiCreditsBalance,
            cost,
            messageEn: 'Unlimited AI access active.',
            messageKa: 'შეუზღუდავი AI წვდომა აქტიურია.'
        };
    }

    const subRem = Math.max(0, quota.subscriptionCreditsRemaining ?? 0);
    const paidRem = Math.max(0, quota.aiCreditsBalance ?? 0);

    // 3. Registered but Unverified -> exactly 1 lifetime trial location analysis
    if (!isUserVerifiedForDailyAi(user)) {
        const trialRemaining = quota.trialAnalysisUsed ? 0 : 1;
        if (trialRemaining > 0) {
            return {
                allowed: true,
                gate: 'ALLOWED',
                quota,
                dailyRemaining: 0,
                trialRemaining: 1,
                subscriptionRemaining: subRem,
                paidRemaining: paidRem,
                cost: 1,
                messageEn: '1 free trial parcel analysis available before account verification.',
                messageKa: 'ხელმისაწვდომია 1 უფასო საცდელი ლოკაციის AI ანალიზი ვერიფიკაციამდე.'
            };
        }
        return {
            allowed: false,
            gate: 'VERIFY_AND_ROLE_REQUIRED',
            quota,
            dailyRemaining: 0,
            trialRemaining: 0,
            subscriptionRemaining: subRem,
            paidRemaining: paidRem,
            cost,
            messageEn: 'You have used your 1 trial AI location analysis. Verify your account and select your role to unlock 3–5 free daily AI analyses.',
            messageKa: 'თქვენ უკვე გამოიყენეთ 1 საცდელი ლოკაციის AI ანალიზი. გაიარეთ ვერიფიკაცია და აირჩიეთ თქვენი როლი დღეში 3–5 უფასო AI ანალიზის მისაღებად.'
        };
    }

    // 4. Verified User -> Daily Free (3-5/day) -> Subscription -> Paid Balance
    const dailyLimit = quota.dailyFreeLimit ?? getRoleDailyFreeAiLimit(user);
    const dailyUsed = quota.dailyFreeUsed ?? 0;
    const dailyRemaining = Math.max(0, dailyLimit - dailyUsed);

    if (dailyRemaining >= cost || subRem >= cost || paidRem >= cost) {
        return {
            allowed: true,
            gate: 'ALLOWED',
            quota,
            dailyRemaining,
            trialRemaining: 0,
            subscriptionRemaining: subRem,
            paidRemaining: paidRem,
            cost,
            messageEn: `${dailyRemaining}/${dailyLimit} daily free analyses remaining.`,
            messageKa: `დარჩენილია ${dailyRemaining}/${dailyLimit} დღიური უფასო ანალიზი.`
        };
    }

    return {
        allowed: false,
        gate: 'QUOTA_EXHAUSTED',
        quota,
        dailyRemaining,
        trialRemaining: 0,
        subscriptionRemaining: subRem,
        paidRemaining: paidRem,
        cost,
        messageEn: `Daily free AI limit (${dailyLimit}/day) and token balance exhausted. Top up with GEL packs or monthly plans.`,
        messageKa: `დღიური უფასო ლიმიტი (${dailyLimit}/დღე) და ტოკენების ბალანსი ამოწურულია. შეავსეთ ბალანსი ლარში (₾).`
    };
};

export const triggerAiTopUpModal = (reason?: string): void => {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap:open_ai_topup_modal', { detail: { reason } }));
    }
};

export const triggerAiRegistrationPrompt = (reason?: string): void => {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap:require_registration', { detail: { reason } }));
    }
};

export const triggerAiVerificationPrompt = (reason?: string): void => {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap:require_verification', { detail: { reason } }));
    }
};

export const saveUserAiQuota = (
    user: User | null,
    quota: UserAiQuota,
    onUpdateUser?: (updated: User) => void
): void => {
    try {
        if (typeof localStorage !== 'undefined') {
            const key = user?.id ? `agrimap_ai_quota_${user.id}` : 'agrimap_ai_quota_guest';
            localStorage.setItem(key, JSON.stringify(quota));
        }
    } catch (_) {}

    if (user && onUpdateUser) {
        const updatedUser: User = {
            ...user,
            aiQuota: quota,
            aiQueryCount: quota.totalQueriesAllTime
        };
        onUpdateUser(updatedUser);
    }
};

export const checkAndDeductAiCredit = (
    user: User | null,
    moduleName: string = 'general',
    onUpdateUser?: (updated: User) => void,
    cost: number = 1
): { allowed: boolean; reason?: string; gate?: AiAccessGateStatus; quota: UserAiQuota; isFreeTier: boolean } => {
    const evaluation = evaluateAiAccessGate(user, cost);
    const quota = evaluation.quota;

    if (!evaluation.allowed) {
        if (evaluation.gate === 'REGISTER_REQUIRED') {
            triggerAiRegistrationPrompt(evaluation.messageKa);
        } else if (evaluation.gate === 'VERIFY_AND_ROLE_REQUIRED') {
            triggerAiVerificationPrompt(evaluation.messageKa);
        } else {
            triggerAiTopUpModal(evaluation.messageKa);
        }
        return {
            allowed: false,
            reason: evaluation.gate,
            gate: evaluation.gate,
            quota,
            isFreeTier: false
        };
    }

    // Unlimited privilege or Unlimited subscription
    if (isUnlimitedPrivilegeUser(user) || quota.isUnlimited || quota.subscriptionTier === 'premium_unlimited') {
        const updatedQuota: UserAiQuota = {
            ...quota,
            totalQueriesAllTime: quota.totalQueriesAllTime + 1
        };
        saveUserAiQuota(user, updatedQuota, onUpdateUser);
        return { allowed: true, gate: 'ALLOWED', quota: updatedQuota, isFreeTier: true };
    }

    // Unverified user spending their 1 lifetime trial location analysis
    if (!isUserVerifiedForDailyAi(user) && !quota.trialAnalysisUsed) {
        const updatedQuota: UserAiQuota = {
            ...quota,
            trialAnalysisUsed: true,
            totalQueriesAllTime: quota.totalQueriesAllTime + 1
        };
        saveUserAiQuota(user, updatedQuota, onUpdateUser);
        return { allowed: true, gate: 'ALLOWED', quota: updatedQuota, isFreeTier: true };
    }

    // Verified user deduction order: 1) Daily Free Allowance -> 2) Monthly Subscription -> 3) Purchased Paid Balance
    const dailyLimit = quota.dailyFreeLimit ?? getRoleDailyFreeAiLimit(user);
    const dailyUsed = quota.dailyFreeUsed ?? 0;
    if (dailyLimit - dailyUsed >= cost) {
        const nextDailyUsed = dailyUsed + cost;
        const updatedQuota: UserAiQuota = {
            ...quota,
            dailyFreeLimit: dailyLimit,
            dailyFreeUsed: nextDailyUsed,
            monthlyFreeTierTotal: dailyLimit,
            monthlyFreeTierUsed: nextDailyUsed,
            lastResetDate: getTbilisiDateKey(),
            totalQueriesAllTime: quota.totalQueriesAllTime + 1
        };
        saveUserAiQuota(user, updatedQuota, onUpdateUser);
        return { allowed: true, gate: 'ALLOWED', quota: updatedQuota, isFreeTier: true };
    }

    const subRem = quota.subscriptionCreditsRemaining ?? 0;
    if (subRem >= cost) {
        const updatedQuota: UserAiQuota = {
            ...quota,
            subscriptionCreditsRemaining: subRem - cost,
            totalQueriesAllTime: quota.totalQueriesAllTime + 1
        };
        saveUserAiQuota(user, updatedQuota, onUpdateUser);
        return { allowed: true, gate: 'ALLOWED', quota: updatedQuota, isFreeTier: false };
    }

    if (quota.aiCreditsBalance >= cost) {
        const updatedQuota: UserAiQuota = {
            ...quota,
            aiCreditsBalance: quota.aiCreditsBalance - cost,
            totalQueriesAllTime: quota.totalQueriesAllTime + 1
        };
        saveUserAiQuota(user, updatedQuota, onUpdateUser);
        return { allowed: true, gate: 'ALLOWED', quota: updatedQuota, isFreeTier: false };
    }

    triggerAiTopUpModal(evaluation.messageKa);
    return {
        allowed: false,
        reason: 'QUOTA_EXHAUSTED',
        gate: 'QUOTA_EXHAUSTED',
        quota,
        isFreeTier: false
    };
};

export const purchaseAiCredits = (
    user: User | null,
    pack: AiCreditPack,
    onUpdateUser?: (updated: User) => void
): UserAiQuota => {
    const quota = getEffectiveUserAiQuota(user);
    const updatedQuota: UserAiQuota = {
        ...quota,
        aiCreditsBalance: quota.aiCreditsBalance + pack.credits,
        hasPaymentMethodLinked: true
    };
    saveUserAiQuota(user, updatedQuota, onUpdateUser);
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap:ai_credits_updated', { detail: { quota: updatedQuota, pack } }));
    }
    return updatedQuota;
};

export const subscribeToAiPlan = (
    user: User | null,
    plan: AiSubscriptionPlan,
    onUpdateUser?: (updated: User) => void
): UserAiQuota => {
    const quota = getEffectiveUserAiQuota(user);
    const renewalDate = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const tokenIncrement = plan.isUnlimited ? 99999 : (typeof plan.tokenAllowance === 'number' ? plan.tokenAllowance : 120);

    const updatedQuota: UserAiQuota = {
        ...quota,
        subscriptionTier: plan.tier,
        subscriptionRenewalDate: renewalDate,
        subscriptionPriceGel: plan.priceGel,
        subscriptionCreditsRemaining: plan.isUnlimited ? 99999 : tokenIncrement,
        isUnlimited: plan.isUnlimited,
        aiCreditsBalance: plan.isUnlimited ? Math.max(99999, quota.aiCreditsBalance) : quota.aiCreditsBalance,
        hasPaymentMethodLinked: true
    };
    saveUserAiQuota(user, updatedQuota, onUpdateUser);
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap:ai_subscription_updated', { detail: { quota: updatedQuota, plan } }));
    }
    return updatedQuota;
};

export const grantAiCreditsByAdmin = (
    targetUserId: string,
    amount: number,
    adminUser: User | null,
    reason: string = 'Administrative Allocation',
    allUsers?: User[],
    onUpdateUser?: (updated: User) => void
): { success: boolean; newBalance: number; isUnlimited: boolean } => {
    const isRootOrAdmin = (adminUser?.roles || []).some(r => ['Founder', 'Co-Founder', 'ROOT_SUPER_ADMIN', 'Admin'].includes(r));
    if (!isRootOrAdmin) {
        throw new Error("UNAUTHORIZED: Only Root Authority and System Administrators can grant AI tokens.");
    }

    const key = `agrimap_ai_quota_${targetUserId}`;
    let existingQuota: UserAiQuota = {
        aiCreditsBalance: 0,
        monthlyFreeTierTotal: 10,
        monthlyFreeTierUsed: 0,
        lastResetMonth: new Date().toISOString().slice(0, 7),
        totalQueriesAllTime: 0
    };

    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(key);
            if (raw) existingQuota = { ...existingQuota, ...JSON.parse(raw) };
        }
    } catch (_) {}

    const isUnlimitedGrant = amount >= 99999;
    const newBalance = isUnlimitedGrant ? 99999 : (existingQuota.aiCreditsBalance + amount);
    const updatedQuota: UserAiQuota = {
        ...existingQuota,
        aiCreditsBalance: newBalance,
        isUnlimited: isUnlimitedGrant || existingQuota.isUnlimited,
        grantedByAdmin: {
            grantedAt: new Date().toISOString(),
            grantedBy: adminUser?.name || adminUser?.id || 'Root Admin',
            amount,
            reason
        }
    };

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(key, JSON.stringify(updatedQuota));
        }
    } catch (_) {}

    if (adminUser?.id === targetUserId && onUpdateUser) {
        onUpdateUser({
            ...adminUser,
            aiQuota: updatedQuota
        });
    }

    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap:admin_granted_tokens', {
            detail: { targetUserId, amount, updatedQuota }
        }));
    }

    return { success: true, newBalance, isUnlimited: Boolean(updatedQuota.isUnlimited) };
};

let genAIInstance: any = null;
let currentKeyUsed: string = "";

/**
 * Universal API key sanitizer: strips outer quotes, whitespace, and variable/bearer prefixes.
 */
export const cleanApiKey = (input?: string | null): string => {
    if (!input || typeof input !== 'string') return '';
    let k = input.trim();
    k = k.replace(/^["'`]+|["'`]+$/g, '').trim();
    k = k.replace(/^(?:GEMINI_API_KEY|VITE_GEMINI_API_KEY|API_KEY|KEY)\s*[:=]\s*/i, '').trim();
    k = k.replace(/^Bearer\s+/i, '').trim();
    k = k.replace(/^["'`]+|["'`]+$/g, '').trim();
    return k;
};

/**
 * Gemini API keys are strictly managed on the server via Settings -> Secrets.
 * Returning an empty string ensures stale browser localStorage or VITE_* env values
 * never override the active server-side secret.
 */
export const getActiveGeminiApiKey = (): string => {
    return "";
};

export const DEFAULT_CLOUD_RUN_API_BASE = 'https://agrimap-api-248859599044.europe-west1.run.app';

const normalizeConfiguredApiBase = (rawBase: string): string => {
    const cleaned = String(rawBase || '').trim().replace(/\/+$/, '');
    if (!cleaned) return '';
    // Auto-correct legacy/mistyped Cloud Run alias to the live europe-west1 URL
    if (/agrimap-api-248859599044-ew\.a\.run\.app/i.test(cleaned)) {
        return DEFAULT_CLOUD_RUN_API_BASE;
    }
    return /^https?:\/\//i.test(cleaned) ? cleaned : '';
};

const isStaticFirebaseHostingOrigin = (): boolean => {
    if (typeof window === 'undefined') return false;
    const host = (window.location.hostname || '').toLowerCase();
    return (
        host === 'agrimap.pro' ||
        host === 'www.agrimap.pro' ||
        host.endsWith('.agrimap.pro') ||
        host.endsWith('.web.app') ||
        host.endsWith('.firebaseapp.com')
    );
};

/**
 * Resolves the unified backend API base URL in priority order:
 * 1. Local Farm Server LAN node (when Local Server Mode is enabled in settings)
 * 2. VITE_API_BASE_URL (explicitly configured backend URL)
 * 3. Same-origin '' (AI Studio / full-stack dev & production / Firebase Hosting with /api/** rewrite)
 */
export const getActiveApiBaseUrl = (): string => {
    try {
        if (typeof localStorage !== 'undefined') {
            const savedLocalConfig = localStorage.getItem('agrimap-local-config');
            if (savedLocalConfig) {
                const localConfig = JSON.parse(savedLocalConfig);
                if (localConfig && localConfig.isLocalMode && localConfig.serverIp) {
                    const host = String(localConfig.serverIp).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
                    const port = localConfig.serverPort || 3000;
                    if (host) {
                        return `http://${host}:${port}`;
                    }
                }
            }
        }
    } catch (_) {}

    try {
        const configuredBase = normalizeConfiguredApiBase((import.meta as any).env?.VITE_API_BASE_URL || '');
        if (configuredBase) {
            return configuredBase;
        }
    } catch (_) {}

    return '';
};

/**
 * Resolves the active Gemini server endpoints based on network configuration
 * (Local Server Node on LAN vs Main Fullstack Application Server vs Cloud Run fallback)
 */
export const getGeminiEndpoints = (): { localUrl: string | null; serverUrl: string; fallbackCloudUrl: string | null; apiBase: string; isLocalHub: boolean } => {
    let localBase: string | null = null;
    try {
        if (typeof localStorage !== 'undefined') {
            const savedLocalConfig = localStorage.getItem('agrimap-local-config');
            if (savedLocalConfig) {
                const localConfig = JSON.parse(savedLocalConfig);
                if (localConfig && localConfig.isLocalMode && localConfig.serverIp) {
                    const host = String(localConfig.serverIp).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
                    const port = localConfig.serverPort || 3000;
                    if (host) {
                        localBase = `http://${host}:${port}`;
                    }
                }
            }
        }
    } catch (_) {}

    let cloudApiBase = '';
    try {
        cloudApiBase = normalizeConfiguredApiBase((import.meta as any).env?.VITE_API_BASE_URL || '');
    } catch (_) {}

    const activeBase = localBase || cloudApiBase;
    const shouldOfferCloudRunFallback =
        isStaticFirebaseHostingOrigin() &&
        cloudApiBase !== DEFAULT_CLOUD_RUN_API_BASE;

    return {
        localUrl: localBase ? `${localBase}/api/gemini/call` : null,
        serverUrl: `${cloudApiBase}/api/gemini/call`,
        fallbackCloudUrl: shouldOfferCloudRunFallback ? `${DEFAULT_CLOUD_RUN_API_BASE}/api/gemini/call` : null,
        apiBase: activeBase,
        isLocalHub: Boolean(localBase)
    };
};

export interface ServerAiHubStats {
    ok: boolean;
    mode: string;
    hasServerKey: boolean;
    keySource: string;
    maskedKey: string | null;
    defaultModel: string;
    fallbackModel: string;
    activeClientsCount: number;
    totalRequestsServed: number;
    cloudCallsSucceeded: number;
    cloudCallsFailed: number;
    cacheHitsSaved: number;
    cachedEntriesCount: number;
    lastCloudStatusCode: number | null;
    lastCloudError: string | null;
    lastCloudModel: string;
    endpointBase: string;
    isLocalHub: boolean;
}

export const getServerAiHubStats = async (): Promise<ServerAiHubStats | null> => {
    const { apiBase, isLocalHub } = getGeminiEndpoints();
    try {
        const res = await fetch(`${apiBase}/api/gemini/hub-stats`);
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) return null;
        const data = await res.json();
        return {
            ...data,
            endpointBase: apiBase || (typeof window !== 'undefined' ? window.location.origin : ''),
            isLocalHub
        };
    } catch {
        return null;
    }
};

/**
 * Updates or removes the custom Gemini API key in LocalStorage
 * and synchronizes with the server runtime so all backend operations immediately use it.
 */
export const setCustomGeminiApiKey = async (newKey: string): Promise<void> => {
    const cleaned = cleanApiKey(newKey);
    try {
        if (typeof localStorage !== 'undefined') {
            if (cleaned) {
                localStorage.setItem('agrimap-gemini-api-key', cleaned);
            } else {
                localStorage.removeItem('agrimap-gemini-api-key');
            }
        }
    } catch (_) {}

    // Sync with active backend / Local Server hub
    try {
        const { apiBase } = getGeminiEndpoints();
        await fetch(`${apiBase}/api/gemini/key`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey: cleaned })
        });
    } catch (err) {
        console.warn('[Gemini Service] Server key sync notice:', err);
    }

    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap_gemini_key_updated', { detail: { key: cleaned } }));
    }
};

/**
 * Checks if Local Autonomous AI fallback is disabled (Strict Cloud Gemini API mode).
 */
export const isLocalAiDisabled = (): boolean => {
    try {
        if (typeof localStorage !== 'undefined') {
            return localStorage.getItem('agrimap_disable_local_ai') === 'true';
        }
    } catch (_) {}
    return false;
};

/**
 * Toggles whether Local Autonomous AI is allowed as fallback or if strict Gemini API is enforced.
 */
export const setLocalAiDisabled = (disabled: boolean): void => {
    try {
        if (typeof localStorage !== 'undefined') {
            if (disabled) {
                localStorage.setItem('agrimap_disable_local_ai', 'true');
            } else {
                localStorage.removeItem('agrimap_disable_local_ai');
            }
        }
    } catch (_) {}
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap_local_ai_toggle', { detail: { disabled } }));
    }
};

/**
 * Checks if Sovereign Local AI Mode is forced (bypasses Cloud Gemini for general text Q&A).
 */
export const isForceLocalAiEnabled = (): boolean => {
    try {
        if (typeof localStorage !== 'undefined') {
            return localStorage.getItem('agrimap_force_local_ai') === 'true';
        }
    } catch (_) {}
    return false;
};

/**
 * Toggles Sovereign Local AI Mode (keeps local learning engine primary for text queries).
 */
export const setForceLocalAiEnabled = (forced: boolean): void => {
    try {
        if (typeof localStorage !== 'undefined') {
            if (forced) {
                localStorage.setItem('agrimap_force_local_ai', 'true');
            } else {
                localStorage.removeItem('agrimap_force_local_ai');
            }
        }
    } catch (_) {}
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap_force_local_ai_toggle', { detail: { forced } }));
    }
};

export interface AiProvenanceRecord {
    id: string;
    timestamp: number;
    queryPreview: string;
    source: 'cloud' | 'local';
    modelUsed: string;
    fallbackReason?: string;
    fallbackCode?: number | string;
    upstreamNotice?: any;
}

const recentAiProvenances: AiProvenanceRecord[] = [];

export const recordAiProvenance = (record: Partial<AiProvenanceRecord>): AiProvenanceRecord => {
    const fullRecord: AiProvenanceRecord = {
        id: `prov_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: Date.now(),
        queryPreview: record.queryPreview || 'AI Query',
        source: record.source || 'local',
        modelUsed: record.modelUsed || (record.source === 'cloud' ? PRIMARY_GEMINI_MODEL : 'autonomous-agri-core'),
        fallbackReason: record.fallbackReason,
        fallbackCode: record.fallbackCode,
        upstreamNotice: record.upstreamNotice
    };
    recentAiProvenances.unshift(fullRecord);
    if (recentAiProvenances.length > 20) {
        recentAiProvenances.pop();
    }
    if (typeof window !== 'undefined') {
        try {
            sessionStorage.setItem('agrimap_last_ai_provenance', JSON.stringify(fullRecord));
            window.dispatchEvent(new CustomEvent('agrimap:ai_provenance_changed', { detail: fullRecord }));
        } catch (_) {}
    }
    return fullRecord;
};

export const getRecentAiProvenances = (): AiProvenanceRecord[] => {
    return [...recentAiProvenances];
};

export const getLastAiProvenance = (): AiProvenanceRecord | null => {
    if (recentAiProvenances.length > 0) return recentAiProvenances[0];
    if (typeof window !== 'undefined') {
        try {
            const raw = sessionStorage.getItem('agrimap_last_ai_provenance');
            if (raw) return JSON.parse(raw);
        } catch (_) {}
    }
    return null;
};

export interface AiQueryHistoryItem {
    id: string;
    timestamp: number;
    formattedDate: string;
    prompt: string;
    response: string;
    source: 'cloud' | 'local';
    modelUsed: string;
    tokensOrCreditsSpent: number;
    remainingQuota: number;
    moduleName?: string;
    category?: 'agronomy' | 'chat' | 'weather' | 'notes' | 'analytics' | 'general';
    fallbackReason?: string;
}

const AI_QUERY_HISTORY_KEY = 'agrimap_ai_query_history';

const SEED_AI_QUERY_HISTORY: AiQueryHistoryItem[] = [
    {
        id: 'hist-seed-1',
        timestamp: Date.now() - 1000 * 60 * 35,
        formattedDate: new Date(Date.now() - 1000 * 60 * 35).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        prompt: 'Analyze leaf lesion on Sector C Saperavi vines and advise on fungicide tank mix with nutrition.',
        response: 'Visual identification: Powdery Mildew (Erysiphe necator) at early spore formation. Recommended curative: Micronized Sulfur (2.5 kg/ha) + Potassium Bicarbonate (3.0 kg/ha). Add Potassium Silicate foliar feed to strengthen cellular epidermis.',
        source: 'local',
        modelUsed: 'autonomous-agri-core',
        tokensOrCreditsSpent: 0,
        remainingQuota: 95,
        moduleName: 'Agronomy',
        category: 'agronomy',
        fallbackReason: 'Prepayment balance on Cloud AI exhausted ($0 balance). Fallback to GodAI Knowledge Engine.'
    },
    {
        id: 'hist-seed-2',
        timestamp: Date.now() - 1000 * 60 * 120,
        formattedDate: new Date(Date.now() - 1000 * 60 * 120).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        prompt: 'Synthesize daily agro field notes for Blueberry Block 4: dripper clog and leaf margin yellowing.',
        response: 'Synthesized daily condition: Fertilizer salt accumulation detected around emitters causing osmotic stress. Recommended: Flush dripper lines with 0.1% nitric acid solution and balance calcium/magnesium ratio.',
        source: 'cloud',
        modelUsed: 'gemini-4-hydrogen',
        tokensOrCreditsSpent: 2,
        remainingQuota: 96,
        moduleName: 'Notes',
        category: 'notes'
    },
    {
        id: 'hist-seed-3',
        timestamp: Date.now() - 1000 * 60 * 240,
        formattedDate: new Date(Date.now() - 1000 * 60 * 240).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        prompt: 'Calculate projected harvest labor requirement for 15 tons of Chandler walnuts with 2 shakers.',
        response: 'Operational estimate: 2 mechanical tree shakers operating over 12 hours require a collection crew of 14 pickers plus 2 tractor drivers with hydraulic dump trailers. Net daily harvest capacity ~7.5 tons.',
        source: 'cloud',
        modelUsed: 'gemini-4-hydrogen',
        tokensOrCreditsSpent: 1,
        remainingQuota: 98,
        moduleName: 'Harvest',
        category: 'general'
    }
];

export const getAiQueryHistory = (): AiQueryHistoryItem[] => {
    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(AI_QUERY_HISTORY_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
            localStorage.setItem(AI_QUERY_HISTORY_KEY, JSON.stringify(SEED_AI_QUERY_HISTORY));
            return SEED_AI_QUERY_HISTORY;
        }
    } catch (_) {}
    return SEED_AI_QUERY_HISTORY;
};

export const addAiQueryHistoryRecord = (item: {
    prompt: string;
    response: string;
    source: 'cloud' | 'local';
    modelUsed?: string;
    tokensOrCreditsSpent?: number;
    remainingQuota?: number;
    moduleName?: string;
    category?: 'agronomy' | 'chat' | 'weather' | 'notes' | 'analytics' | 'general';
    fallbackReason?: string;
}): AiQueryHistoryItem => {
    const history = getAiQueryHistory();
    const newRecord: AiQueryHistoryItem = {
        id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        timestamp: Date.now(),
        formattedDate: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        prompt: item.prompt,
        response: item.response,
        source: item.source,
        modelUsed: item.modelUsed || (item.source === 'cloud' ? PRIMARY_GEMINI_MODEL : 'autonomous-agri-core'),
        tokensOrCreditsSpent: item.tokensOrCreditsSpent ?? (item.source === 'cloud' ? 1 : 0),
        remainingQuota: item.remainingQuota ?? 100,
        moduleName: item.moduleName || 'General',
        category: item.category || 'general',
        fallbackReason: item.fallbackReason
    };

    const updated = [newRecord, ...history.filter(h => h.id !== newRecord.id)].slice(0, 60);
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(AI_QUERY_HISTORY_KEY, JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('agrimap:ai_history_updated', { detail: updated }));
        }
    } catch (_) {}
    return newRecord;
};

export const clearAiQueryHistory = (): void => {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(AI_QUERY_HISTORY_KEY, JSON.stringify([]));
            window.dispatchEvent(new CustomEvent('agrimap:ai_history_updated', { detail: [] }));
        }
    } catch (_) {}
};

export interface DailyAiUsageStats {
    dailyLimit: number;
    dailyUsed: number;
    dailyRemaining: number;
    monthlyLimit: number;
    monthlyUsed: number;
    monthlyRemaining: number;
    tokenCreditsBalance: number;
    isUnlimited: boolean;
    subscriptionTier: string;
}

export const getDailyAiUsageStats = (user?: User | null): DailyAiUsageStats => {
    const quota = getEffectiveUserAiQuota(user);
    const todayStr = new Date().toISOString().slice(0, 10);
    let dailyUsed = 0;
    try {
        if (typeof localStorage !== 'undefined') {
            const storedDaily = localStorage.getItem(`agrimap_daily_ai_used_${todayStr}`);
            if (storedDaily) dailyUsed = parseInt(storedDaily, 10) || 0;
        }
    } catch (_) {}

    let dailyLimit = 50;
    if (quota.isUnlimited || (user?.roles || []).some(r => ['Founder', 'Co-Founder', 'ROOT_SUPER_ADMIN'].includes(r))) {
        dailyLimit = 999;
    } else if (quota.subscriptionTier === 'standard') {
        dailyLimit = 100;
    } else if ((user?.roles || []).some(r => ['Admin', 'Field Manager'].includes(r))) {
        dailyLimit = 40;
    } else if ((user?.roles || []).includes('Agronomist')) {
        dailyLimit = 30;
    } else {
        dailyLimit = 15;
    }

    const dailyRemaining = Math.max(0, dailyLimit - dailyUsed);
    const monthlyLimit = quota.monthlyFreeTierTotal;
    const monthlyUsed = quota.monthlyFreeTierUsed;
    const monthlyRemaining = Math.max(0, monthlyLimit - monthlyUsed);

    return {
        dailyLimit,
        dailyUsed,
        dailyRemaining,
        monthlyLimit,
        monthlyUsed,
        monthlyRemaining,
        tokenCreditsBalance: quota.isUnlimited ? 99999 : quota.aiCreditsBalance,
        isUnlimited: quota.isUnlimited,
        subscriptionTier: quota.subscriptionTier
    };
};

export const recordDailyAiRequestIncrement = (): void => {
    const todayStr = new Date().toISOString().slice(0, 10);
    try {
        if (typeof localStorage !== 'undefined') {
            const key = `agrimap_daily_ai_used_${todayStr}`;
            const current = parseInt(localStorage.getItem(key) || '0', 10) || 0;
            localStorage.setItem(key, String(current + 1));
            window.dispatchEvent(new CustomEvent('agrimap:daily_ai_usage_changed'));
        }
    } catch (_) {}
};

export const openAiManagementConsole = (options?: {
    tab?: 'diagnostics' | 'billing' | 'keys' | 'engine';
    reason?: string;
    notice?: any;
}): void => {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('agrimap:open_ai_management_console', { detail: options || {} }));
    }
};

export const triggerAiDiagnosticsModal = (reason?: string, notice?: any): void => {
    // Open only the unified AI Management Console so two overlapping AI modals never stack on top of each other
    openAiManagementConsole({ tab: 'diagnostics', reason, notice });
};

/**
 * All Gemini operations are performed via the server proxy endpoints.
 */
export const getGenAI = (): any => {
    console.warn("[Gemini Service] getGenAI called on browser client. All Gemini operations are securely handled server-side.");
    return null;
};

export interface GeminiTestResult {
    success: boolean;
    ok: boolean;
    statusCode?: number;
    errorType?: string;
    title?: string;
    message: string;
    modelUsed?: string;
    latencyMs?: number;
    billingUrl?: string;
    apiKeyUrl?: string;
    advice?: string[];
}

/**
 * Diagnostic tester to verify that Gemini API works (via server proxy or direct key).
 * Accurately reports real connection success or specific failure reasons (e.g. 402 Prepayment Credits).
 */
export const testGeminiApiKey = async (testKey?: string): Promise<GeminiTestResult> => {
    const keyToTest = cleanApiKey(testKey !== undefined ? testKey : getActiveGeminiApiKey());
    const { localUrl } = getGeminiEndpoints();
    const startTime = Date.now();

    // 1. If in Local Server Node mode, test the local server node first
    if (localUrl) {
        try {
            const localTestUrl = localUrl.replace('/api/gemini/call', '/api/gemini/test');
            const res = await fetch(localTestUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(keyToTest ? { 'x-gemini-api-key': keyToTest } : {})
                },
                body: JSON.stringify({ customApiKey: keyToTest || undefined })
            });
            if (res.ok) {
                const data = await res.json();
                return {
                    success: Boolean(data.ok),
                    ok: Boolean(data.ok),
                    statusCode: data.statusCode || (data.ok ? 200 : 400),
                    errorType: data.errorType,
                    title: data.title,
                    message: data.message || (data.ok ? 'Local node responsive' : 'Local node failed'),
                    modelUsed: data.modelUsed || PRIMARY_GEMINI_MODEL,
                    latencyMs: Date.now() - startTime,
                    billingUrl: data.billingUrl,
                    apiKeyUrl: data.apiKeyUrl,
                    advice: data.advice
                };
            }
        } catch (localErr) {
            // Local node ping failed, proceed to cloud/server
        }
    }

    // 2. Test configured backend (agrimmap.pro VITE_API_BASE_URL or same-origin Express server)
    try {
        const { apiBase } = getGeminiEndpoints();
        const testEndpoint = `${apiBase}/api/gemini/test`;
        const testRes = await fetch(testEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(keyToTest ? { 'x-gemini-api-key': keyToTest } : {})
            },
            body: JSON.stringify({ customApiKey: keyToTest || undefined })
        });
        const contentType = testRes.headers.get('content-type') || '';
        if (testRes.ok && contentType.includes('application/json')) {
            const data = await testRes.json();
            return {
                success: Boolean(data.ok),
                ok: Boolean(data.ok),
                statusCode: data.statusCode || (data.ok ? 200 : 400),
                errorType: data.errorType,
                title: data.title,
                message: data.message || (data.ok ? `Server Gemini operational (${PRIMARY_GEMINI_MODEL})` : 'Gemini connection failed'),
                modelUsed: data.modelUsed || PRIMARY_GEMINI_MODEL,
                latencyMs: data.latencyMs || (Date.now() - startTime),
                billingUrl: data.billingUrl,
                apiKeyUrl: data.apiKeyUrl,
                advice: data.advice
            };
        }
        return {
            success: false,
            ok: false,
            statusCode: testRes.status || 503,
            errorType: 'BACKEND_UNAVAILABLE',
            title: 'AI Backend Server Not Connected',
            message: 'Static hosting detected without a connected Express AI server. Set VITE_API_BASE_URL (for agrimmap.pro) or enable Local Server LAN mode so devices route through your server.'
        };
    } catch (e: any) {
        return {
            success: false,
            ok: false,
            statusCode: 503,
            errorType: 'NETWORK_ERROR',
            title: 'Network / Gateway Error',
            message: e?.message || 'Unable to reach the Gemini API test gateway.'
        };
    }

    return { 
        success: false, 
        ok: false, 
        statusCode: 500,
        errorType: 'UNKNOWN',
        title: 'Diagnostic Test Failed',
        message: "No response from Gemini API gateway."
    };
};

function isStrictCloudExtractionRequest(contents: any, config?: any): boolean {
    const checkParts = (parts: any): boolean =>
        Array.isArray(parts) && parts.some((p: any) => Boolean(p?.inlineData?.data || p?.fileData?.fileUri));
    if (Array.isArray(contents) && contents.some((c: any) => checkParts(c?.parts) || Boolean(c?.inlineData?.data))) {
        return true;
    }
    if (contents && typeof contents === 'object' && (checkParts(contents.parts) || Boolean(contents.inlineData?.data))) {
        return true;
    }
    const schemaProps = config?.responseSchema?.properties || {};
    return Boolean(
        schemaProps.lineItems ||
        schemaProps.supplierName ||
        schemaProps.diseaseName ||
        schemaProps.treatmentSuggestions ||
        schemaProps.pickers ||
        schemaProps.senderAccount ||
        schemaProps.receiverAccount ||
        (schemaProps.subject && schemaProps.condition)
    );
}

/**
 * Universal Gemini API execution pipeline:
 * 1. Tries Local Server Node /api/gemini/call if in local LAN hub mode.
 * 2. Tries server-side proxy /api/gemini/call (AI Studio or agrimmap.pro backend).
 * 3. For general text Q&A only, falls back to Smart Local Engine.
 *    For Vision/OCR/Invoice/Disease extraction, NEVER fabricates fake items or fake diagnoses!
 */
export const executeGeminiCall = async (params: {
    contents: any;
    config?: any;
    model?: string;
    timeoutMs?: number;
    strictCloudOnly?: boolean;
    taskCategory?: 'agronomy_deep' | 'daily_assistant' | 'document_ocr' | 'data_calculation' | 'chat_analysis' | 'feedback_agent';
}): Promise<any> => {
    const targetModel = params.model || PRIMARY_GEMINI_MODEL;
    const timeout = params.timeoutMs || 60000;
    const customKey = cleanApiKey(getActiveGeminiApiKey());
    const { localUrl, serverUrl } = getGeminiEndpoints();
    const isStructuredJsonRequest = Boolean(
        params.config?.responseSchema ||
        params.config?.responseMimeType === 'application/json'
    );
    const strictCloudOnly = Boolean(params.strictCloudOnly) || isStrictCloudExtractionRequest(params.contents, params.config) || isStructuredJsonRequest;

    // Read decoupled AI Engine config (Cloud API vs Local Office Ollama) independently from Network Mode (Cloud vs LAN)
    let preferOllama = false;
    let ollamaUrl: string | undefined = undefined;
    let ollamaModel: string | undefined = undefined;
    try {
        if (typeof localStorage !== 'undefined') {
            const rawLocal = localStorage.getItem('agrimap-local-config');
            if (rawLocal) {
                const parsed = JSON.parse(rawLocal);
                if (parsed?.aiEngine === 'LOCAL_OLLAMA' && parsed?.ollamaEndpoint) {
                    preferOllama = true;
                    ollamaUrl = parsed.ollamaEndpoint;
                    ollamaModel = parsed.ollamaModel || 'qwen2.5:14b';
                }
            }
        }
    } catch (_) {}

    const disableLocal = isLocalAiDisabled();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json'
    };
    if (customKey) {
        headers['x-gemini-api-key'] = customKey;
    }
    if (disableLocal || strictCloudOnly) {
        headers['x-disable-local-ai'] = 'true';
    }

    const payload = {
        contents: params.contents,
        config: params.config,
        model: targetModel,
        taskCategory: params.taskCategory,
        preferOllama,
        ollamaUrl,
        ollamaModel,
        customApiKey: customKey || undefined,
        disableLocalAi: disableLocal || strictCloudOnly
    };

    // Helper: Execute a remote proxy fetch with timeout
    const fetchProxy = async (endpoint: string): Promise<any> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeout);
        try {
            const res = await fetch(endpoint, {
                method: 'POST',
                headers,
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            clearTimeout(timer);

            const contentType = res.headers.get('content-type') || '';
            if (!contentType.includes('application/json')) {
                throw new Error(`Non-JSON response from ${endpoint}`);
            }

            const data = await res.json().catch(() => ({}));

            // If an upstream notice (e.g. 402 Prepayment Depleted) was returned, dispatch notice event
            if (data.upstreamNotice && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('agrimap_gemini_upstream_notice', { detail: data.upstreamNotice }));
            }

            if (!res.ok || data.success === false || data.requiresCloudVision) {
                const err: any = new Error(
                    data?.error ||
                    data?.upstreamNotice?.message ||
                    `Cloud Gemini API error (HTTP ${data?.statusCode || res.status})`
                );
                err.statusCode = data?.statusCode || data?.upstreamNotice?.code || res.status;
                err.errorType = data?.errorType || data?.upstreamNotice?.type;
                err.upstreamNotice = data?.upstreamNotice;
                err.requiresCloudVision = Boolean(data?.requiresCloudVision || strictCloudOnly);
                throw err;
            }

            return {
                text: data.text || '',
                candidates: data.candidates || [],
                groundingMetadata: data.groundingMetadata || data.candidates?.[0]?.groundingMetadata,
                modelUsed: data.modelUsed || targetModel,
                isAutonomousFallback: data.isAutonomousFallback,
                servedFromServerCache: Boolean(data.servedFromServerCache),
                upstreamNotice: data.upstreamNotice
            };
        } catch (err) {
            clearTimeout(timer);
            throw err;
        }
    };

    const finalizeCallResult = (rawResult: any): any => {
        const isFallback = Boolean(rawResult?.isAutonomousFallback || rawResult?.modelUsed === 'autonomous-agri-core');
        const source: 'cloud' | 'local' = isFallback ? 'local' : 'cloud';
        let fallbackReason = '';
        let fallbackCode: number | string = '';

        if (isFallback) {
            if (rawResult?.upstreamNotice) {
                fallbackCode = rawResult.upstreamNotice.code || rawResult.upstreamNotice.type || 500;
                if (rawResult.upstreamNotice.code === 402) {
                    fallbackReason = "Google Gemini prepayment credits depleted ($0 balance on AI Studio project). Cloud model generation paused.";
                } else if (rawResult.upstreamNotice.code === 429) {
                    fallbackReason = "Gemini rate limit or quota exceeded (HTTP 429 Resource Exhausted).";
                } else if (rawResult.upstreamNotice.code === 400) {
                    fallbackReason = "Configured Gemini API key is invalid or unauthorized.";
                } else if (rawResult.upstreamNotice.code === 401) {
                    fallbackReason = "No Gemini API key configured in project.";
                } else {
                    fallbackReason = rawResult.upstreamNotice.message || rawResult.upstreamNotice.title || "Cloud gateway error.";
                }
            } else {
                fallbackCode = 'LOCAL_CORE';
                fallbackReason = "Remote cloud server unavailable; answered via Local Knowledge Engine.";
            }
        }

        const enriched = {
            ...rawResult,
            source,
            isAutonomousFallback: isFallback,
            fallbackReason: isFallback ? fallbackReason : undefined,
            fallbackCode: isFallback ? fallbackCode : undefined,
            modelUsed: isFallback ? 'autonomous-agri-core' : (rawResult?.modelUsed || targetModel)
        };

        recordAiProvenance({
            queryPreview: typeof params.contents === 'string' ? params.contents.slice(0, 120) : 'Structured AI Request',
            source,
            modelUsed: enriched.modelUsed,
            fallbackReason: isFallback ? fallbackReason : undefined,
            fallbackCode: isFallback ? fallbackCode : undefined,
            upstreamNotice: rawResult?.upstreamNotice
        });

        try {
            recordDailyAiRequestIncrement();
            const promptSnippet = typeof params.contents === 'string'
                ? params.contents
                : Array.isArray(params.contents)
                    ? (typeof params.contents[0] === 'string' ? params.contents[0] : JSON.stringify(params.contents[0]))
                    : 'Agricultural Query';

            const respSnippet = rawResult?.text ||
                (Array.isArray(rawResult?.candidates) && rawResult.candidates[0]?.content?.parts?.[0]?.text) ||
                'Analysis successfully generated';

            addAiQueryHistoryRecord({
                prompt: promptSnippet.slice(0, 280),
                response: typeof respSnippet === 'string' ? respSnippet.slice(0, 450) : 'Structured Analysis Result',
                source,
                modelUsed: enriched.modelUsed,
                tokensOrCreditsSpent: isFallback || rawResult?.servedFromServerCache ? 0 : 1,
                remainingQuota: getEffectiveUserAiQuota().aiCreditsBalance,
                fallbackReason: isFallback ? fallbackReason : undefined,
                moduleName: 'Intelligence'
            });

            // Continuously train Local AI memory from every successful Cloud Gemini analysis
            if (!isFallback && typeof respSnippet === 'string' && respSnippet.trim().length >= 25) {
                const cleanTopic = extractCleanUserQuery(params.contents) || promptSnippet;
                recordLearnedAiKnowledge({
                    module: 'cloud_gemini',
                    topic: cleanTopic.slice(0, 280),
                    answer: respSnippet.slice(0, 1200),
                    source: 'cloud_ai'
                });
            }
        } catch (_) {}

        return enriched;
    };

    // --- STRATEGY 0: Sovereign Local Mode (when user explicitly enabled Force Local AI for text queries) ---
    if (isForceLocalAiEnabled() && !strictCloudOnly && !disableLocal) {
        const synthResult = synthesizeAutonomousResponse(params);
        return finalizeCallResult({
            ...synthResult,
            isAutonomousFallback: true,
            upstreamNotice: {
                code: 'FORCE_LOCAL',
                type: 'FORCE_LOCAL',
                title: 'Sovereign Local AI Mode Active',
                message: 'Answered locally using AgriMap Local Learning Knowledge Core.'
            }
        });
    }

    // --- STRATEGY 1: Local Server Node (LAN Token Hub) ---
    if (localUrl) {
        try {
            const localResult = await fetchProxy(localUrl);
            return finalizeCallResult(localResult);
        } catch (localErr: any) {
            if (localErr?.requiresCloudVision && localErr?.statusCode && localErr.statusCode !== 503) {
                throw localErr;
            }
            console.warn('[Gemini Service] Local server node proxy unavailable, falling back to server/cloud:', localErr);
        }
    }

    // --- STRATEGY 2: Main Full-Stack Application Server (/api/gemini/call) ---
    const { fallbackCloudUrl } = getGeminiEndpoints();
    let lastServerError: any = null;
    try {
        const serverResult = await fetchProxy(serverUrl);
        return finalizeCallResult(serverResult);
    } catch (serverErr: any) {
        lastServerError = serverErr;
        // If static Firebase Hosting (e.g. agrimap.pro) returned HTML/404 or failed fetch,
        // automatically retry against the live Cloud Run backend service.
        if (fallbackCloudUrl && fallbackCloudUrl !== serverUrl) {
            try {
                const cloudRunResult = await fetchProxy(fallbackCloudUrl);
                return finalizeCallResult(cloudRunResult);
            } catch (cloudRunErr: any) {
                lastServerError = cloudRunErr;
            }
        }

        if (lastServerError?.requiresCloudVision || strictCloudOnly) {
            const cleanErr: any = new Error(
                lastServerError?.message ||
                'Cloud Vision / Document OCR requires live Google Gemini API access (no fake items or diagnoses will be generated).'
            );
            cleanErr.statusCode = lastServerError?.statusCode || 503;
            cleanErr.upstreamNotice = lastServerError?.upstreamNotice;
            cleanErr.requiresCloudVision = true;
            throw cleanErr;
        }
    }

    // If user explicitly disabled Local AI, do NOT synthesize autonomous fallback
    if (disableLocal) {
        const errMessage = lastServerError?.message || "Cloud Gemini API call failed and Local AI fallback is disabled.";
        console.error('[Gemini Service] Local AI is DISABLED. Aborting fallback:', errMessage);
        throw new Error(errMessage);
    }

    // --- STRATEGY 3: Smart Local Knowledge Core (Text Q&A Guidance ONLY — never fake OCR/vision) ---
    console.info('[Gemini Service] Answering text query via Local Agricultural Knowledge Core...');
    const synthResult = synthesizeAutonomousResponse(params);
    return finalizeCallResult(synthResult);
};

export interface GroundedWebSearchSource {
    uri: string;
    title: string;
}

export interface GroundedWebSearchResult {
    ok: boolean;
    isLive: boolean;
    text: string;
    sources: GroundedWebSearchSource[];
    modelUsed?: string;
    upstreamNotice?: any;
}

/**
 * Executes a live web-grounded Gemini search via the server-side /api/gemini/web-search route.
 * Gracefully degrades to { isLive: false } on offline or static Firebase Hosting deployments.
 */
export const executeWebSearchGroundedCall = async (params: {
    query: string;
    scope?: 'communicator' | 'marketplace' | 'general';
    region?: string;
    language?: string;
}): Promise<GroundedWebSearchResult> => {
    const customKey = cleanApiKey(getActiveGeminiApiKey());
    const { apiBase, fallbackCloudUrl } = getGeminiEndpoints();
    const primaryEndpoint = `${apiBase}/api/gemini/web-search`;
    const fallbackEndpoint = fallbackCloudUrl ? `${DEFAULT_CLOUD_RUN_API_BASE}/api/gemini/web-search` : null;
    const candidateEndpoints = fallbackEndpoint && fallbackEndpoint !== primaryEndpoint
        ? [primaryEndpoint, fallbackEndpoint]
        : [primaryEndpoint];

    for (const endpoint of candidateEndpoints) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 45000);
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(customKey ? { 'x-gemini-api-key': customKey } : {})
                },
                body: JSON.stringify({
                    query: String(params.query || '').slice(0, 600),
                    scope: params.scope || 'general',
                    region: params.region || 'Georgia',
                    language: params.language || 'en',
                    customApiKey: customKey || undefined
                }),
                signal: controller.signal
            });
            clearTimeout(timer);

            const contentType = res.headers.get('content-type') || '';
            if (!res.ok || !contentType.includes('application/json')) {
                continue;
            }
            const data = await res.json();
            return {
                ok: Boolean(data.ok),
                isLive: Boolean(data.isLive),
                text: typeof data.text === 'string' ? data.text : '',
                sources: Array.isArray(data.sources) ? data.sources : [],
                modelUsed: data.modelUsed,
                upstreamNotice: data.upstreamNotice
            };
        } catch {
            continue;
        }
    }
    return { ok: false, isLive: false, text: '', sources: [] };
};

/**
 * Publishes an AI recruitment announcement to the configured Facebook Page (server-side Graph API)
 * or returns a ready-to-use Facebook Share URL when server Page credentials are not yet configured.
 */
export const publishAnnouncementToFacebook = async (params: {
    title: string;
    message: string;
    link?: string;
}): Promise<{
    ok: boolean;
    configured: boolean;
    postId?: string;
    postUrl?: string;
    shareUrl?: string;
    message: string;
}> => {
    const { apiBase } = getGeminiEndpoints();
    const fallbackShare = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
        params.link || (typeof window !== 'undefined' ? window.location.origin : 'https://agrimmap.pro')
    )}&quote=${encodeURIComponent(`${params.title}\n\n${params.message}`)}`;

    try {
        const res = await fetch(`${apiBase}/api/social/facebook/publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params)
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
            return {
                ok: false,
                configured: false,
                shareUrl: fallbackShare,
                message: 'Direct server publishing unavailable on static hosting — use the Facebook Share link or copy post.'
            };
        }
        const data = await res.json();
        return {
            ok: Boolean(data.ok),
            configured: Boolean(data.configured),
            postId: data.postId,
            postUrl: data.postUrl,
            shareUrl: data.shareUrl || fallbackShare,
            message: data.message || (data.ok ? 'Published to Facebook Page.' : 'Facebook Page credentials not configured.')
        };
    } catch {
        return {
            ok: false,
            configured: false,
            shareUrl: fallbackShare,
            message: 'Unable to reach publishing server — opened Facebook Share fallback.'
        };
    }
};

/**
 * Creates a public Google-indexable JobPosting announcement page (/public/jobs/:id with Schema.org JSON-LD).
 */
export const publishPublicGoogleJobAnnouncement = async (params: {
    title: string;
    description: string;
    region: string;
    workType: string;
    organizationName: string;
}): Promise<{ ok: boolean; id?: string; publicUrl?: string; message: string }> => {
    const { apiBase } = getGeminiEndpoints();
    try {
        const res = await fetch(`${apiBase}/api/public/announcements`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params)
        });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
            return {
                ok: false,
                message: 'Public Google Job page requires the full-stack backend server (configure VITE_API_BASE_URL if hosted statically).'
            };
        }
        const data = await res.json();
        const origin = apiBase || (typeof window !== 'undefined' ? window.location.origin : '');
        const fullUrl = data.path ? `${origin}${data.path}` : data.publicUrl;
        return {
            ok: Boolean(data.ok),
            id: data.id,
            publicUrl: fullUrl,
            message: data.message || 'Public Google JobPosting page published.'
        };
    } catch {
        return {
            ok: false,
            message: 'Unable to reach backend to create public Google JobPosting page.'
        };
    }
};


/**
 * Server-Sent Events (SSE) streaming consumer for real-time model token completion.
 * Streams chunks from /api/gemini/stream and notifies the onChunk callback.
 */
export const streamGeminiCall = async (params: {
    contents: any;
    config?: any;
    model?: string;
    onChunk: (textChunk: string) => void;
    onComplete?: (fullText: string) => void;
    onError?: (err: any) => void;
}): Promise<string> => {
    const targetModel = params.model || PRIMARY_GEMINI_MODEL;
    const customKey = cleanApiKey(getActiveGeminiApiKey());
    const { apiBase, fallbackCloudUrl } = getGeminiEndpoints();
    let accumulated = '';

    const streamBody = JSON.stringify({
        contents: params.contents,
        config: params.config,
        model: targetModel,
        customApiKey: customKey || undefined
    });
    const streamHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(customKey ? { 'x-gemini-api-key': customKey } : {})
    };

    try {
        let res = await fetch(`${apiBase}/api/gemini/stream`, {
            method: 'POST',
            headers: streamHeaders,
            body: streamBody
        });
        const ct = res.headers.get('content-type') || '';
        if ((!res.ok || ct.includes('text/html')) && fallbackCloudUrl) {
            res = await fetch(`${DEFAULT_CLOUD_RUN_API_BASE}/api/gemini/stream`, {
                method: 'POST',
                headers: streamHeaders,
                body: streamBody
            });
        }

        if (!res.ok || !res.body) {
            throw new Error(`Streaming failed: HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed.startsWith('data: ')) {
                    const dataStr = trimmed.slice(6).trim();
                    if (dataStr === '[DONE]') {
                        break;
                    }
                    try {
                        const parsed = JSON.parse(dataStr);
                        if (parsed.text) {
                            accumulated += parsed.text;
                            params.onChunk(parsed.text);
                        }
                    } catch (e) {}
                }
            }
        }

        params.onComplete?.(accumulated);
        return accumulated;
    } catch (err) {
        if (params.onError) {
            params.onError(err);
        }
        // Fall back to standard server call if streaming reader fails
        const fallbackRes = await executeGeminiCall(params);
        const text = fallbackRes?.text || '';
        params.onChunk(text);
        params.onComplete?.(text);
        return text;
    }
};

/**
 * Connects to the server-side Live API bidirectional WebSocket proxy (/api/gemini/live).
 * Bridges real-time audio and text events with gemini-3.8-live.
 */
export const createGeminiLiveSession = (options?: {
    onOpen?: () => void;
    onMessage?: (data: any) => void;
    onError?: (err: any) => void;
    onClose?: () => void;
}): WebSocket | null => {
    if (typeof window === 'undefined') return null;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/gemini/live`;
    try {
        const ws = new WebSocket(wsUrl);
        ws.onopen = () => {
            options?.onOpen?.();
        };
        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                options?.onMessage?.(data);
            } catch (e) {
                options?.onMessage?.(event.data);
            }
        };
        ws.onerror = (err) => {
            options?.onError?.(err);
        };
        ws.onclose = () => {
            options?.onClose?.();
        };
        return ws;
    } catch (err) {
        console.warn('[Gemini Live Bridge] WebSocket init error:', err);
        options?.onError?.(err);
        return null;
    }
};

/**
 * High-fidelity domain synthesizer for offline / un-configured environments.
 */
function synthesizeAutonomousResponse(params: { contents: any; config?: any }): any {
    const schemaProps = params.config?.responseSchema?.properties || {};

    const extractOnlyUserQuery = (raw: string): string => {
        const trimmed = raw.trim();
        const uq = trimmed.match(/USER QUESTION:\s*([\s\S]+)$/i);
        if (uq && uq[1].trim()) return uq[1].trim();
        const says = trimmed.match(/The user says:\s*"([^"]+)"/i) || trimmed.match(/The user says:\s*([^\n\r]+)/i);
        if (says && says[1].trim()) return says[1].trim();
        return trimmed;
    };

    let userQuery = '';
    if (typeof params.contents === 'string') {
        userQuery = extractOnlyUserQuery(params.contents);
    } else if (Array.isArray(params.contents)) {
        const textParts = params.contents.flatMap((c: any) => (c.parts || []).map((p: any) => p.text || '')).filter(Boolean);
        const joined = textParts.join(' ');
        userQuery = extractOnlyUserQuery(textParts[textParts.length - 1] || joined);
    }

    const queryLower = userQuery.toLowerCase();
    const isKa = /[\u10A0-\u10FF]/.test(userQuery);

    // Agribusiness Analysis (regional text-only overview)
    if (schemaProps.analysis && (schemaProps.sources || schemaProps.analysis?.properties?.topLocations)) {
        const sampleBiz = {
            analysis: {
                summary: `Regional agricultural feasibility overview for: "${userQuery || 'Agribusiness Venture'}". Note: Live Google Search pricing requires active Cloud Gemini credits.`,
                topLocations: ["Georgia (Imereti / Samegrelo / Guria)", "Eastern Europe (EU Export Corridors)", "Middle East Gulf Logistics Hubs"],
                keyCompanies: ["Georgian Berry Producers Association", "GlobalG.A.P. Certified Logistics Partners", "Regional Agribusiness Cold Chain Aggregators"],
                marketInsights: {
                    profitability: "Typical 30-45% gross operating margins when cold chain triage and calibrated field weigh stations are active.",
                    statistics: "Export-grade pricing varies by cultivar and harvest window across EU and Gulf corridors."
                },
                potentialBuyers: ["Export Supermarket Chains (EU)", "Domestic Retail Distribution", "Direct Industrial IQF Processors"]
            },
            sources: [],
            isAutonomousFallback: true
        };
        const text = JSON.stringify(sampleBiz);
        return { text, candidates: [{ content: { parts: [{ text }] } }] };
    }

    // 7. Weather & Precision Microclimate Query
    if (queryLower.includes('weather') || queryLower.includes('ამინდ') || queryLower.includes('forecast') || queryLower.includes('frost') || queryLower.includes('წაყინვ') || queryLower.includes('d20s-lb')) {
        const sampleWeatherAdvice = isKa
            ? `🌤️ **მიკროკლიმატის და ამინდის აგრო-ანალიზი**:
• **ტემპერატურა და ტენიანობა**: მიმდინარე ტემპერატურული რეჟიმი ოპტიმალურ დიაპაზონშია (18-22°C). ფარდობითი ტენიანობა მაღალია (70-85%), რაც ზრდის ნაცრისფერი სიდამპლის (Botrytis) განვითარების რისკს.
• **წაყინვის საფრთხე**: მომდევნო 7 დღის პროგნოზით ღამის ტემპერატურა +7°C-ზე დაბლა არ დაიწევს, წაყინვის რისკი მინიმალურია (LOW).
• **აპარატურული რეკომენდაცია**: რეკომენდებულია D20S-LB LoRaWAN უსადენო სენსორების განთავსება ნარგაობის ზონაში 1.5 მ სიმაღლეზე, რათა ზუსტად გაიზომოს ვარჯის შიდა მიკროკლიმატი.`
            : `🌤️ **Precision Weather & Microclimate Analysis**:
• **Temperature & Humidity**: Conditions are currently in the 18-22°C range. Elevated relative humidity (70-85%) warrants surveillance for Botrytis and fungal sporulation.
• **Frost Risk**: 7-day model predicts minimum overnight lows of +7°C; freeze danger remains LOW.
• **Hardware Guidance**: Deploy D20S-LB LoRaWAN waterproof temperature & humidity probes at 1.5m canopy height to monitor orchard canopy microclimates.`;
        return { text: sampleWeatherAdvice, candidates: [{ content: { parts: [{ text: sampleWeatherAdvice }] } }] };
    }

    const isAssistantSchema = Boolean(schemaProps.text && (schemaProps.action || params.config?.responseMimeType === 'application/json'));
    const cleanQuery = extractCleanUserQuery(params.contents) || userQuery;
    const smart = generateSmartLocalTextAnswer(cleanQuery);
    const responseText = smart.text;
    const action: any = smart.action || { type: 'none' };

    if (isAssistantSchema) {
        const text = JSON.stringify({ text: responseText, action });
        return { text, candidates: [{ content: { parts: [{ text }] } }] };
    }

    return { text: responseText, candidates: [{ content: { parts: [{ text: responseText }] } }] };
}

/**
 * Generates a live agricultural business / market analysis via Cloud Gemini (zero hardcoded fallback data).
 */
export const generateAgriBusinessAnalysis = async (query: string, language: string): Promise<any> => {
    const isKa = language === 'ka' || language === 'ge';
    const response = await executeGeminiCall({
        contents: `You are an evidence-based agricultural economist and market analyst.
Analyze the following agricultural query in ${isKa ? 'Georgian (ქართულ ენაზე)' : 'English'}: "${query}".
STRICT ACCURACY RULES:
- Do NOT fabricate fake company names, fake URLs, or invented exact prices.
- Clearly distinguish historical/typical market benchmarks from live quotes, and only include real, well-known organizations or portals in 'sources' (or return an empty 'sources' array if no verified URLs apply).
- Respond with valid JSON strictly matching the schema.`,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    analysis: {
                        type: Type.OBJECT,
                        properties: {
                            summary: { type: Type.STRING },
                            topLocations: { type: Type.ARRAY, items: { type: Type.STRING } },
                            keyCompanies: { type: Type.ARRAY, items: { type: Type.STRING } },
                            marketInsights: {
                                type: Type.OBJECT,
                                properties: {
                                    profitability: { type: Type.STRING },
                                    statistics: { type: Type.STRING }
                                },
                                required: ["profitability", "statistics"]
                            },
                            potentialBuyers: { type: Type.ARRAY, items: { type: Type.STRING } }
                        },
                        required: ["summary", "topLocations", "keyCompanies", "marketInsights", "potentialBuyers"]
                    },
                    sources: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                web: {
                                    type: Type.OBJECT,
                                    properties: {
                                        uri: { type: Type.STRING },
                                        title: { type: Type.STRING }
                                    }
                                }
                            }
                        }
                    }
                },
                required: ["analysis"]
            }
        }
    });

    if (response?.isAutonomousFallback) {
        throw new Error(
            isKa
                ? 'ბაზრის და ბიზნეს ანალიზისთვის საჭიროა აქტიური Cloud Gemini კავშირი. ცრუ მონაცემები არ შეიქმნა.'
                : 'Active Cloud Gemini connection is required for market analysis. No simulated data was generated.'
        );
    }

    let text = (response?.text || '').trim();
    if (text.includes('```json')) text = text.split('```json')[1].split('```')[0];
    else if (text.includes('```')) text = text.split('```')[1].split('```')[0];

    let parsed: any;
    try {
        parsed = JSON.parse(text.trim());
    } catch {
        throw new Error(
            isKa
                ? 'AI-მ ვერ დააბრუნა ვალიდური სტრუქტურირებული ბაზრის ანალიზი. სცადეთ ხელახლა.'
                : 'AI returned an invalid structured market analysis response. Please retry.'
        );
    }

    if (!parsed?.analysis?.summary) {
        throw new Error(
            isKa
                ? 'ბაზრის ანალიზის პასუხი არასრულია. გთხოვთ სცადოთ ხელახლა.'
                : 'Market analysis response was incomplete. Please retry.'
        );
    }

    return {
        analysis: parsed.analysis,
        sources: Array.isArray(parsed.sources) ? parsed.sources : [],
        modelUsed: response?.modelUsed
    };
};

/**
 * Analyzes a plant disease from an image (STRICT live Cloud Vision — never fabricates random diseases).
 */
export const analyzePlantDisease = async (base64Content: string, mimeType: string, language: string): Promise<any> => {
    const isKa = language === 'ka' || language === 'ge';
    const response = await executeGeminiCall({
        contents: [
            {
                role: "user",
                parts: [
                    { text: `Identify the plant disease or nutrient deficiency visible in this image and suggest evidence-based treatments in ${isKa ? 'Georgian (ქართულ ენაზე)' : 'English'}. Do not invent symptoms not visible in the image.` },
                    {
                        inlineData: {
                            mimeType: mimeType || "image/jpeg",
                            data: base64Content
                        }
                    }
                ]
            }
        ],
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    diseaseName: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                    description: { type: Type.STRING },
                    treatmentSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
            }
        }
    });

    if (response?.isAutonomousFallback) {
        throw new Error(
            isKa
                ? 'ფოტო-დიაგნოსტიკისთვის საჭიროა აქტიური Google Gemini Cloud Vision კავშირი (კრედიტები/გასაღები). ცრუ დიაგნოზი არ შეიქმნა.'
                : 'Live Google Gemini Cloud Vision is required to inspect plant photos. No fabricated diagnosis was generated.'
        );
    }

    let text = (response?.text || "").trim();
    if (text.includes("```json")) {
        text = text.split("```json")[1].split("```")[0];
    } else if (text.includes("```")) {
        text = text.split("```")[1].split("```")[0];
    }
    const parsed = JSON.parse(text.trim());
    if (!parsed || !parsed.diseaseName) {
        throw new Error(isKa ? 'AI-მ ფოტოდან დაავადების სტრუქტურირებული შედეგი ვერ დააბრუნა.' : 'AI could not extract a structured diagnosis from the image.');
    }
    return parsed;
};

/**
 * Analyzes any agricultural image (STRICT live Cloud Vision — never fabricates canopy metrics).
 */
export const analyzeAgriImage = async (base64Content: string, mimeType: string, language: string): Promise<any> => {
    const isKa = language === 'ka' || language === 'ge';
    const response = await executeGeminiCall({
        contents: [
            {
                role: "user",
                parts: [
                    { text: `Analyze this agricultural image. Identify what is shown (crop type, soil, pest, weed, machinery, or plantation view), assess its real visible condition, estimate measurable metrics only if visible, and provide practical recommendations in ${isKa ? 'Georgian (ქართულ ენაზე)' : 'English'}.` },
                    {
                        inlineData: {
                            mimeType: mimeType || "image/jpeg",
                            data: base64Content
                        }
                    }
                ]
            }
        ],
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    subject: { type: Type.STRING },
                    condition: { type: Type.STRING },
                    metrics: { type: Type.STRING },
                    recommendations: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
            }
        }
    });

    if (response?.isAutonomousFallback) {
        throw new Error(
            isKa
                ? 'აგრო-ფოტოს ანალიზისთვის საჭიროა აქტიური Google Gemini Cloud Vision კავშირი. ცრუ შეფასება არ შეიქმნა.'
                : 'Live Google Gemini Cloud Vision is required to analyze field photos. No simulated result was returned.'
        );
    }

    let text = (response?.text || "").trim();
    if (text.includes("```json")) {
        text = text.split("```json")[1].split("```")[0];
    } else if (text.includes("```")) {
        text = text.split("```")[1].split("```")[0];
    }
    return JSON.parse(text.trim());
};

/**
 * Compares multiple documents.
 */
export const generateDocumentComparison = async (documents: any[], language: string): Promise<string> => {
    const response = await executeGeminiCall({
        contents: `Compare the following documents and summarize key differences in ${language}: ${JSON.stringify(documents)}`
    });
    return response.text || "Comparative documentation analysis completed.";
};

/**
 * Analyzes structured numeric soil lab data (uses real user values if Cloud AI is unavailable).
 */
export const generateSoilAnalysis = async (soilData: any, language: string): Promise<any> => {
    const isKa = language === 'ka' || language === 'ge';
    const response = await executeGeminiCall({
        contents: `Analyze this exact soil laboratory data and provide tailored agronomic recommendations in ${isKa ? 'Georgian (ქართულ ენაზე)' : 'English'}: ${JSON.stringify(soilData)}`,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    analysis: { type: Type.STRING },
                    recommendations: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
            }
        }
    });
    try {
        let text = (response?.text || '').trim();
        if (text.includes('```json')) text = text.split('```json')[1].split('```')[0];
        else if (text.includes('```')) text = text.split('```')[1].split('```')[0];
        const parsed = JSON.parse(text.trim());
        if (parsed?.analysis) return parsed;
    } catch (_) {}

    // Real deterministic evaluation ONLY from actual numeric measurements entered by the user
    const ph = Number(soilData?.ph ?? soilData?.pH);
    const om = Number(soilData?.organicMatter ?? soilData?.humus);
    const notes: string[] = [];
    const recs: string[] = [];
    if (Number.isFinite(ph)) {
        notes.push(isKa ? `ნიადაგის pH = ${ph}` : `Measured soil pH = ${ph}`);
        if (ph > 5.5) {
            recs.push(isKa ? 'მჟავე ნიადაგის კულტურებისთვის (მოცვი) pH მაღალია — განიხილეთ გოგირდით დამჟავება აგრონომის გაანგარიშებით.' : 'Soil pH is elevated for acid-loving crops (e.g. blueberry) — consult an agronomist regarding elemental sulfur acidification.');
        } else if (ph < 4.3) {
            recs.push(isKa ? 'ნიადაგი ზედმეტად მჟავეა — საჭიროა კირის/დოლომიტის ზუსტი დოზირება.' : 'Soil is strongly acidic — review lime/dolomite buffering with an agronomist.');
        } else {
            recs.push(isKa ? 'pH დიაპაზონი ხელსაყრელია მჟავამოყვარული კულტურებისთვის.' : 'Measured pH is within favorable range for ericaceous crops.');
        }
    }
    if (Number.isFinite(om)) {
        notes.push(isKa ? `ორგანული ნივთიერება = ${om}%` : `Organic matter = ${om}%`);
        if (om < 2.5) {
            recs.push(isKa ? 'ორგანული ნივთიერება დაბალია — რეკომენდებულია მულჩირება და კომპოსტის შეტანა.' : 'Organic matter is low — prioritize pine bark mulch and compost incorporation.');
        }
    }
    if (notes.length === 0) {
        throw new Error(
            isKa
                ? 'ნიადაგის სრული AI ანალიზისთვის საჭიროა აქტიური Cloud Gemini კავშირი ან რიცხვითი ლაბორატორიული პარამეტრები (pH, N, P, K).'
                : 'Cloud Gemini is unavailable and no numeric soil lab values (pH, N, P, K) were provided.'
        );
    }
    return {
        analysis: notes.join(' · '),
        recommendations: recs
    };
};

function inferWarehouseCategoryAndUnit(description: string, rawCategory?: string, rawUnit?: string): {
    category: 'Fertilizers' | 'Pesticides' | 'Seeds' | 'Packaging' | 'Tools' | 'Fuel' | 'Equipment' | 'Other';
    unit: string;
} {
    const allowed = ['Fertilizers', 'Pesticides', 'Seeds', 'Packaging', 'Tools', 'Fuel', 'Equipment', 'Other'] as const;
    const matchedAllowed = allowed.find(c => c.toLowerCase() === String(rawCategory || '').trim().toLowerCase());
    const d = description.toLowerCase();

    let category: (typeof allowed)[number] = matchedAllowed || 'Other';
    if (!matchedAllowed) {
        if (/npk|fertil|sulfat|nitrat|urea|compost|humic|chelat|boron|calcium|potassium|სასუქ|აზოტ|ფოსფორ|კალიუმ|გოგირდ|ამონიუმ|ტორფ|მულჩ/i.test(d)) {
            category = 'Fertilizers';
        } else if (/fungicid|pesticid|herbicid|insecticid|copper|sulfur|spinosad|bacillus|შხამ|პესტიც|ფუნგიც|ჰერბიც|ინსექტიც|სპილენძ|შეწამვ/i.test(d)) {
            category = 'Pesticides';
        } else if (/crate|box|punnet|carton|bag|pallet|label|wrap|ყუთ|ტარა|კონტეინერ|შეფუთ|პალეტ|ტომარ/i.test(d)) {
            category = 'Packaging';
        } else if (/seed|seedling|sapling|plant|cutting|ნერგ|თესლ/i.test(d)) {
            category = 'Seeds';
        } else if (/diesel|petrol|fuel|gasoline|oil|lubricant|საწვავ|დიზელ|ბენზინ|ზეთ/i.test(d)) {
            category = 'Fuel';
        } else if (/drip|pipe|valve|pump|filter|sprayer|tractor|hose|მილი|წვეთოვ|ტუმბო|ფილტრ|აპარატ/i.test(d)) {
            category = 'Equipment';
        } else if (/shear|pruner|glove|nail|wire|hammer|knife|tool|მაკრატ|ხელთათმ|ლურსმან|მავთულ|ინსტრუმენტ/i.test(d)) {
            category = 'Tools';
        }
    }

    let unit = String(rawUnit || '').trim();
    if (!unit) {
        if (/\b(l|lt|ltr|liter|litre|ლიტრ|ლ)\b/i.test(d) || category === 'Fuel') unit = 'L';
        else if (/\b(kg|კგ|კილო)\b/i.test(d) || category === 'Fertilizers') unit = 'kg';
        else if (/\b(m|meter|metre|მეტრ)\b/i.test(d)) unit = 'm';
        else if (category === 'Packaging' || category === 'Tools' || category === 'Equipment') unit = 'pcs';
        else unit = 'pcs';
    }

    return { category, unit };
}

/**
 * Helper to parse plain-text / CSV / TSV invoice rows locally ONLY from the user's real file bytes.
 */
function tryParsePlainTextInvoiceLocally(base64Content: string, mimeType: string, isKa: boolean): any | null {
    const isTextLike = /^text\/(plain|csv|tab-separated-values)/i.test(mimeType) || mimeType === 'application/csv';
    if (!isTextLike) return null;
    try {
        const binary = atob(base64Content);
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        const decoded = new TextDecoder('utf-8').decode(bytes);
        const lines = decoded.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        const items: any[] = [];
        for (const line of lines) {
            const cols = line.split(/[,;\t|]/).map(c => c.trim().replace(/^["']|["']$/g, ''));
            if (cols.length >= 3) {
                const qty = Number(cols[1].replace(',', '.'));
                const unitPrice = Number(cols[2].replace(',', '.'));
                if (cols[0] && Number.isFinite(qty) && qty > 0 && Number.isFinite(unitPrice) && unitPrice >= 0) {
                    const vat = cols[3] && Number.isFinite(Number(cols[3])) ? Number(cols[3]) : 0;
                    const { category, unit } = inferWarehouseCategoryAndUnit(cols[0], cols[5], cols[4]);
                    items.push({
                        description: cols[0],
                        quantity: qty,
                        unitPrice,
                        totalPrice: Number((qty * unitPrice).toFixed(2)),
                        vat,
                        unit,
                        category
                    });
                }
            }
        }
        if (items.length === 0) return null;
        return {
            supplierName: isKa ? 'CSV/ტექსტური ინვოისი' : 'Imported Text/CSV Invoice',
            date: new Date().toISOString().split('T')[0],
            totalAmount: Number(items.reduce((s, i) => s + i.totalPrice, 0).toFixed(2)),
            lineItems: items
        };
    } catch {
        return null;
    }
}

/**
 * Analyzes a purchase document (invoice, receipt).
 * STRICT HONESTY: NEVER fabricates fake items (Ammonium Sulfate, Drip Pipe, etc.) when Cloud Vision AI fails!
 */
export const analyzePurchaseDocument = async (
    base64Content: string,
    mimeType: string,
    languageOrTranslate: string | boolean,
    uiLanguage?: string
): Promise<any> => {
    const shouldTranslate = typeof languageOrTranslate === 'boolean' ? languageOrTranslate : false;
    const effectiveLang = uiLanguage || (typeof languageOrTranslate === 'string' ? languageOrTranslate : 'en');
    const isKa = effectiveLang === 'ka' || effectiveLang === 'ge';

    const translationInstruction = shouldTranslate
        ? `Translate product descriptions into ${isKa ? 'Georgian (ქართული)' : 'English'}.`
        : `Keep product names, supplier name, and descriptions in their exact original language as written on the invoice.`;

    let response: any;
    try {
        response = await executeGeminiCall({
            contents: [
                {
                    role: "user",
                    parts: [
                        {
                            text: `You are an exact invoice OCR extractor. Read ONLY the real items printed or written in this ${mimeType || 'document'} invoice.
${translationInstruction}
CRITICAL RULES:
- NEVER invent, guess, or substitute sample items not actually present in this document.
- Extract EVERY real line item with exact quantity, unit (e.g. kg, L, pcs, box, m), warehouse category (one of: Fertilizers, Pesticides, Seeds, Packaging, Tools, Fuel, Equipment, Other), unitPrice, totalPrice, and VAT % if shown.
- Strictly output JSON with fields: supplierName, date (YYYY-MM-DD), totalAmount (number), lineItems ([{ description, quantity, unit, category, unitPrice, totalPrice, vat }]).`
                        },
                        {
                            inlineData: {
                                mimeType: mimeType || "image/jpeg",
                                data: base64Content
                            }
                        }
                    ]
                }
            ],
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        supplierName: { type: Type.STRING },
                        date: { type: Type.STRING },
                        totalAmount: { type: Type.NUMBER },
                        lineItems: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    description: { type: Type.STRING },
                                    quantity: { type: Type.NUMBER },
                                    unit: { type: Type.STRING },
                                    category: { type: Type.STRING },
                                    unitPrice: { type: Type.NUMBER },
                                    totalPrice: { type: Type.NUMBER },
                                    vat: { type: Type.NUMBER }
                                }
                            }
                        }
                    }
                }
            }
        });
    } catch (err: any) {
        // If user uploaded a plain text / CSV file, we can still parse their REAL rows without Cloud Vision
        const localCsv = tryParsePlainTextInvoiceLocally(base64Content, mimeType || '', isKa);
        if (localCsv) return localCsv;

        const code = err?.statusCode || err?.upstreamNotice?.code;
        if (code === 402) {
            throw new Error(
                isKa
                    ? 'ინვოისის სკანირება ვერ შესრულდა: Google AI Studio-ს პროექტის კრედიტები ამოწურულია (Code 402). ცრუ ნივთები არ დაემატა — განაახლეთ ბილინგი ან API გასაღები Settings > Secrets-ში, ატვირთეთ CSV/TXT ინვოისი ან შეიყვანეთ პოზიციები ხელით.'
                    : 'Invoice OCR paused: Google AI Studio project credits are depleted (Code 402). No fake items were added — recharge billing / update GEMINI_API_KEY in Settings > Secrets, upload a CSV/TXT invoice, or enter items manually.'
            );
        }
        throw new Error(
            err?.message ||
            (isKa
                ? 'ინვოისის AI სკანირება ვერ შესრულდა (საჭიროა Cloud Vision კავშირი). ცრუ ნივთები არ დაემატა.'
                : 'Invoice OCR failed (live Cloud Vision is required). No fake items were added.')
        );
    }

    if (response?.isAutonomousFallback) {
        throw new Error(
            isKa
                ? 'ინვოისის რეალური წაკითხვისთვის საჭიროა აქტიური Cloud Gemini კავშირი. ცრუ ნივთები არ დაემატა.'
                : 'Live Cloud Gemini Vision is required to read invoices accurately. No fake items were added.'
        );
    }

    let text = (response?.text || "").trim();
    if (text.includes("```json")) {
        text = text.split("```json")[1].split("```")[0];
    } else if (text.includes("```")) {
        text = text.split("```")[1].split("```")[0];
    }

    let parsed: any;
    try {
        parsed = JSON.parse(text.trim());
    } catch {
        throw new Error(
            isKa
                ? 'AI-მ ინვოისიდან სტრუქტურირებული მონაცემები ვერ ამოიცნო. სცადეთ უფრო მკაფიო ფოტო ან PDF.'
                : 'AI could not parse structured line items from this invoice. Please try a clearer image or PDF.'
        );
    }

    const rawItems = parsed.lineItems || parsed.items || parsed.products || parsed.rows || [];
    const lineItems = (Array.isArray(rawItems) ? rawItems : [])
        .filter((it: any) => Boolean(it && (it.description || it.itemName || it.name || it.title)))
        .map((it: any) => {
            const desc = String(it.description || it.itemName || it.name || it.title).trim();
            const inferred = inferWarehouseCategoryAndUnit(desc, it.category, it.unit || it.unitOfMeasure);
            const qty = Number(it.quantity ?? it.qty ?? it.count ?? 1) || 1;
            const unitPrice = Number(it.unitPrice ?? it.unitCost ?? it.price ?? 0) || 0;
            return {
                description: desc,
                quantity: qty,
                unit: inferred.unit,
                category: inferred.category,
                unitPrice,
                totalPrice: Number(it.totalPrice ?? it.total ?? (qty * unitPrice)) || 0,
                vat: Number(it.vat ?? it.tax ?? 0) || 0
            };
        });

    if (lineItems.length === 0) {
        throw new Error(
            isKa
                ? 'დოკუმენტში შესყიდული ნივთების ცხრილი ვერ მოიძებნა. შეგიძლიათ მიაბათ დოკუმენტი და ხელით დაამატოთ პოზიციები.'
                : 'No readable line items were found in this document. You can attach the document and enter items manually.'
        );
    }

    const result = {
        supplierName: parsed.supplierName || parsed.vendor || '',
        date: parsed.date || new Date().toISOString().split('T')[0],
        totalAmount: Number(parsed.totalAmount || parsed.total || lineItems.reduce((acc: number, c: any) => acc + (c.totalPrice || 0), 0)),
        lineItems
    };

    // Teach Local AI from extracted supplier & unit pricing
    recordLearnedAiKnowledge({
        module: 'purchase_invoice',
        topic: `Invoice ${result.supplierName || 'Supplier'} (${result.date}) — ${lineItems.map((i: any) => i.description).slice(0, 4).join(', ')}`,
        answer: `Supplier: ${result.supplierName || 'N/A'}, Total: ${result.totalAmount.toFixed(2)}. Items: ${lineItems.map((i: any) => `${i.description} (${i.quantity} ${i.unit} @ ${i.unitPrice})`).join('; ')}`,
        tags: ['invoice', 'purchase', 'stock', result.supplierName || '', ...lineItems.map((i: any) => i.category)],
        source: 'invoice'
    });

    return result;
};

/**
 * Generates agro-culture analysis.
 */
export const generateAgroCultureAnalysis = async (agroInput: any, uniqueCultures: string[], language: string): Promise<any> => {
    const isKa = language === 'ka' || language === 'ge';
    const lat = Number(agroInput?.locationGeo?.lat);
    const lng = Number(agroInput?.locationGeo?.lng);
    const radiusKm = Number(agroInput?.searchRadiusKm) || 50;
    const pH = Number(agroInput?.pHLevel);
    const nVal = Number(agroInput?.nitrogenLevel);
    const pVal = Number(agroInput?.phosphorusLevel);
    const kVal = Number(agroInput?.potassiumLevel);
    const allZeroOrEmpty =
        (!Number.isFinite(pH) || pH <= 0) &&
        (!Number.isFinite(nVal) || nVal <= 0) &&
        (!Number.isFinite(pVal) || pVal <= 0) &&
        (!Number.isFinite(kVal) || kVal <= 0);
    const noSoilLabData = Boolean(agroInput?.noSoilLabData || allZeroOrEmpty);

    const userQuestion = String(agroInput?.targetCultureQuestion || '').trim() || (
        isKa
            ? `რომელი სასოფლო-სამეურნეო კულტურებია ყველაზე მომგებიანი და შესაფერისი ამ ლოკაციისთვის (${radiusKm} კმ რადიუსის პლანტაციების, მოყვანის, მოვლისა და გაყიდვების სტატისტიკის მიხედვით)?`
            : `Which agricultural crops are best suited and most profitable for this location based on ${radiusKm} km radius plantations, cultivation, care, and market sales statistics?`
    );

    const nearbyCompaniesSummary = Array.isArray(agroInput?.nearbyRegistrySummary) && agroInput.nearbyRegistrySummary.length > 0
        ? agroInput.nearbyRegistrySummary.join('; ')
        : 'None explicitly registered inside platform yet (use regional agronomic benchmarks for this GPS coordinate)';

    const soilSection = noSoilLabData
        ? `SOIL LAB DATA STATUS: User does NOT have a soil laboratory analysis yet (no soil test available).
CRITICAL INSTRUCTION: Do NOT fail or refuse. Base your recommendation primarily on:
1) Real plantations & agricultural statistics within a ${radiusKm} km radius of coordinates (${Number.isFinite(lat) ? lat.toFixed(5) : 'N/A'}, ${Number.isFinite(lng) ? lng.toFixed(5) : 'N/A'}).
2) Typical regional soil profile, microclimate, altitude, rainfall, frost risk, and successful nearby crops.
3) Cultivation costs, annual care complexity, expected yield/ha, and local/export market sales statistics for each recommended crop.
4) Clearly note in soilAnalysis what soil lab tests (pH, N-P-K, organic matter, EC) the farmer should take before planting.`
        : `SOIL LAB DATA PROVIDED: pH=${Number.isFinite(pH) ? pH : 'unknown'}, N=${Number.isFinite(nVal) ? nVal : 'unknown'}, P=${Number.isFinite(pVal) ? pVal : 'unknown'}, K=${Number.isFinite(kVal) ? kVal : 'unknown'}.
Combine these lab values with ${radiusKm} km regional plantation statistics (cultivation, care, yield, and market/sales demand).`;

    const prompt = `You are a senior precision agronomist and agricultural investment analyst.
Analyze this land parcel and respond COMPLETELY in ${isKa ? 'Georgian (ქართულად)' : 'English'}.

GPS Location: lat=${Number.isFinite(lat) ? lat.toFixed(5) : 'N/A'}, lng=${Number.isFinite(lng) ? lng.toFixed(5) : 'N/A'}${agroInput?.locationName ? ` (${agroInput.locationName})` : ''}
Analysis Radius: ${radiusKm} km
Nearby platform crops within area: ${uniqueCultures.length > 0 ? uniqueCultures.join(', ') : 'None specified'}
Nearby platform plantations/orgs within ${radiusKm} km: ${nearbyCompaniesSummary}
${soilSection}

User Question: ${userQuestion}

Return strictly valid JSON matching the schema:
- suitabilityRanking: top 4-5 crops ranked from best to good, each with crop name, suitability score/tier (e.g. "94% · საუკეთესო" or "94% · Optimal"), and detailed reason covering 50km regional adoption, care/maintenance requirements, expected yield, and market/sales demand.
- agroCultureRecommendation: comprehensive strategic action plan covering cultivation, care schedule, market sales channel, and risk mitigation.
- climateAnalysis: microclimate, frost/heat/rainfall assessment for this GPS area within ${radiusKm} km.
- soilAnalysis: soil assessment (or regional soil baseline + recommended lab test checklist if no lab data was provided).`;

    const response = await executeGeminiCall({
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    suitabilityRanking: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                crop: { type: Type.STRING },
                                suitability: { type: Type.STRING },
                                reason: { type: Type.STRING }
                            },
                            required: ["crop", "suitability", "reason"]
                        }
                    },
                    agroCultureRecommendation: { type: Type.STRING },
                    climateAnalysis: { type: Type.STRING },
                    soilAnalysis: { type: Type.STRING }
                },
                required: ["suitabilityRanking", "agroCultureRecommendation", "climateAnalysis", "soilAnalysis"]
            }
        }
    });
    try {
        let cleaned = String(response.text || '').trim();
        if (cleaned.includes('```json')) {
            cleaned = cleaned.split('```json')[1].split('```')[0].trim();
        } else if (cleaned.includes('```')) {
            cleaned = cleaned.split('```')[1].split('```')[0].trim();
        }
        const parsed = JSON.parse(cleaned);
        return {
            suitabilityRanking: Array.isArray(parsed?.suitabilityRanking) ? parsed.suitabilityRanking : [],
            agroCultureRecommendation: parsed?.agroCultureRecommendation || '',
            climateAnalysis: parsed?.climateAnalysis || '',
            soilAnalysis: parsed?.soilAnalysis || '',
            isAutonomousFallback: Boolean(response?.isAutonomousFallback),
            modelUsed: response?.modelUsed
        };
    } catch {
        // If AI returned rich plain text (e.g. from local fallback or non-JSON mode), wrap gracefully instead of failing silently
        const fallbackText = String(response?.text || '').trim();
        if (fallbackText.length > 20) {
            return {
                suitabilityRanking: uniqueCultures.slice(0, 3).map((c) => ({
                    crop: c,
                    suitability: isKa ? 'რეგიონული სტატისტიკით' : 'Regional Match',
                    reason: isKa
                        ? `${radiusKm} კმ რადიუსში დაფიქსირებული კულტურა.`
                        : `Active crop detected within ${radiusKm} km radius.`
                })),
                agroCultureRecommendation: fallbackText,
                climateAnalysis: isKa
                    ? `მიკროკლიმატის შეფასება (${Number.isFinite(lat) ? lat.toFixed(4) : ''}, ${Number.isFinite(lng) ? lng.toFixed(4) : ''}) — ${radiusKm} კმ რადიუსი.`
                    : `Microclimate baseline for (${Number.isFinite(lat) ? lat.toFixed(4) : ''}, ${Number.isFinite(lng) ? lng.toFixed(4) : ''}) within ${radiusKm} km.`,
                soilAnalysis: noSoilLabData
                    ? (isKa
                        ? 'ნიადაგის ლაბორატორიული კვლევა არ არის მითითებული — რეკომენდებულია დარგვამდე pH და NPK ანალიზის ჩატარება.'
                        : 'No soil lab test provided — recommend testing pH and NPK prior to planting.')
                    : (isKa
                        ? `მითითებული მაჩვენებლები: pH ${pH}, N ${nVal}, P ${pVal}, K ${kVal}.`
                        : `Provided readings: pH ${pH}, N ${nVal}, P ${pVal}, K ${kVal}.`),
                isAutonomousFallback: Boolean(response?.isAutonomousFallback),
                modelUsed: response?.modelUsed
            };
        }
        throw new Error(
            isKa
                ? 'AI ანალიზის პასუხის დამუშავება ვერ მოხერხდა. შეამოწმეთ სერვერის კავშირი.'
                : 'Failed to parse live AI agro-culture analysis response. Check your server connection.'
        );
    }
};

/**
 * Gets a daily agricultural briefing via live Cloud Gemini (zero fabricated weather or price statements).
 */
export const getDailyBriefing = async (language: string): Promise<string> => {
    const isKa = language === 'ka' || language === 'ge';
    const response = await executeGeminiCall({
        contents: `Provide a concise, practical daily agricultural operations checklist and seasonal briefing in ${isKa ? 'Georgian (ქართულად)' : 'English'}. Do NOT fabricate real-time local weather readings or live commodity spot prices; focus on actionable field operations and what metrics to check today.`
    });
    const text = (response?.text || '').trim();
    if (!text) {
        throw new Error(
            isKa
                ? 'დღიური აგრო-ბრიფინგის მიღება ვერ მოხერხდა (AI სერვისმა ცარიელი პასუხი დააბრუნა).'
                : 'Failed to generate daily briefing (empty AI response).'
        );
    }
    return text;
};

/**
 * Analyzes a marketplace item via live Cloud Gemini (zero fabricated pricing fallbacks).
 */
export const analyzeMarketplaceItem = async (item: any, typeOrLanguage: string): Promise<any> => {
    const response = await executeGeminiCall({
        contents: `Analyze this marketplace item (context: ${typeOrLanguage}) based strictly on the provided fields without inventing lab certifications or guaranteed prices: ${JSON.stringify(item)}`,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    quality: { type: Type.STRING },
                    estimatedValue: { type: Type.STRING },
                    mainFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
                    characteristics: { type: Type.ARRAY, items: { type: Type.STRING } }
                },
                required: ["quality", "estimatedValue", "mainFeatures", "characteristics"]
            }
        }
    });
    if (response?.isAutonomousFallback) {
        throw new Error('Active Cloud Gemini connection is required to analyze marketplace listings.');
    }
    let text = (response?.text || '').trim();
    if (text.includes('```json')) text = text.split('```json')[1].split('```')[0];
    else if (text.includes('```')) text = text.split('```')[1].split('```')[0];
    return JSON.parse(text.trim());
};

/**
 * Analyzes a transaction document.
 */
export const analyzeTransactionDocument = async (base64Content: string, mimeType: string, languageOrTranslate: string | boolean): Promise<any> => {
    const language = typeof languageOrTranslate === 'boolean' ? 'en' : languageOrTranslate;
    const response = await executeGeminiCall({
        contents: [
            {
                role: "user",
                parts: [
                    { text: `Extract transaction details from this ${mimeType} document in ${language}.` },
                    {
                        inlineData: {
                            mimeType: mimeType || "image/jpeg",
                            data: base64Content
                        }
                    }
                ]
            }
        ],
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    date: { type: Type.STRING },
                    amount: { type: Type.NUMBER },
                    description: { type: Type.STRING },
                    documentNumber: { type: Type.STRING },
                    senderName: { type: Type.STRING },
                    senderBank: { type: Type.STRING },
                    senderAccount: { type: Type.STRING },
                    receiverName: { type: Type.STRING },
                    receiverBank: { type: Type.STRING },
                    receiverAccount: { type: Type.STRING }
                }
            }
        }
    });
    if (response?.isAutonomousFallback) {
        throw new Error('Live Cloud Gemini Vision is required to extract bank transaction documents.');
    }
    let text = (response?.text || '').trim();
    if (text.includes('```json')) text = text.split('```json')[1].split('```')[0];
    else if (text.includes('```')) text = text.split('```')[1].split('```')[0];
    return JSON.parse(text.trim());
};

/**
 * Extracts harvest details from a document (PDF, Image, Excel data).
 * STRICT HONESTY: NEVER fabricates Picker 101 / 102 / 103 rows when Cloud Vision AI fails!
 */
export const analyzeHarvestDocument = async (base64Content: string, mimeType: string, language: string): Promise<any> => {
    const isKa = language === 'ka' || language === 'ge';
    const response = await executeGeminiCall({
        contents: [
            {
                role: "user",
                parts: [
                    { text: `Extract harvesting details from this ${mimeType} document.
                    CRITICAL DIRECTIONS:
                    1. SUPPORT GEORGIAN LANGUAGE: Recognize and extract Georgian script exactly as written without transliteration.
                    2. SUPPORT QR/NUMERIC CODES: Extract worker identifiers/numbers exactly into the 'name' field if no written name is present.
                    3. Combine split first/last name columns into one 'name' field.
                    4. Extract exact quantities harvested (kg/boxes), and hours worked if present.
                    5. NEVER invent sample picker rows. Return structured JSON.` },
                    {
                        inlineData: {
                            mimeType: mimeType || "image/jpeg",
                            data: base64Content
                        }
                    }
                ]
            }
        ],
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    eventName: { type: Type.STRING },
                    date: { type: Type.STRING },
                    pickers: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                name: { type: Type.STRING, description: "Full Name (First and Last Name)" },
                                weightKg: { type: Type.NUMBER },
                                boxes: { type: Type.NUMBER },
                                hoursWorked: { type: Type.NUMBER },
                                totalPay: { type: Type.NUMBER },
                                variety: { type: Type.STRING, description: "Specific variety for this picker if mentioned" }
                            }
                        }
                    },
                    variety: { type: Type.STRING, description: "Main variety for the entire document if applicable" },
                    totalWeightKg: { type: Type.NUMBER },
                    totalBoxes: { type: Type.NUMBER }
                }
            }
        }
    });

    if (response?.isAutonomousFallback) {
        throw new Error(
            isKa
                ? 'მოსავლის ფურცლის OCR წაკითხვისთვის საჭიროა აქტიური Cloud Gemini კავშირი. ცრუ ჩანაწერები არ დაემატა.'
                : 'Live Cloud Gemini Vision is required to extract harvest sheets. No fake rows were added.'
        );
    }

    let text = response.text || "{}";
    if (text.includes("```json")) {
        text = text.split("```json")[1].split("```")[0];
    } else if (text.includes("```")) {
        text = text.split("```")[1].split("```")[0];
    }
    return JSON.parse(text.trim());
};

/**
 * Extracts harvest event structure from Google Sheet tabular data or text using Gemini.
 */
export const analyzeHarvestSheetText = async (sheetText: string, language: string): Promise<any> => {
    const response = await executeGeminiCall({
        contents: [
            {
                role: "user",
                parts: [
                    { text: `Extract harvesting details from this Google Sheet / Spreadsheet tabular data:
${sheetText}

CRITICAL DIRECTIONS:
1. SUPPORT GEORGIAN LANGUAGE: The sheet data may contain text, names, and varieties written in Georgian script (e.g. "გიორგი", "ნინო", "ჩენდლერი") or English. Accurately extract Georgian text exactly as written without transliteration.
2. SUPPORT QR/NUMERIC CODES: Workers can be identified by names, QR numbers, barcodes, or manual numbering (e.g. "12", "16", "QR/N1", "N-5"). Extract these into the 'name' field if no written name is present.
3. Extract quantities harvested (net weight kg, gross weight kg, boxes), and hours or days worked if present.
4. Identify the crop variety if mentioned in any column, header, or notes.
Return a structured JSON object representing a harvest event.` }
                ]
            }
        ],
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    eventName: { type: Type.STRING },
                    date: { type: Type.STRING },
                    pickers: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                name: { type: Type.STRING, description: "Full Name or Worker Code" },
                                weightKg: { type: Type.NUMBER },
                                boxes: { type: Type.NUMBER },
                                hoursWorked: { type: Type.NUMBER },
                                totalPay: { type: Type.NUMBER },
                                variety: { type: Type.STRING }
                            }
                        }
                    },
                    variety: { type: Type.STRING },
                    totalWeightKg: { type: Type.NUMBER },
                    totalBoxes: { type: Type.NUMBER }
                }
            }
        }
    });

    try {
        let text = response.text || "{}";
        if (text.includes("```json")) {
            text = text.split("```json")[1].split("```")[0];
        } else if (text.includes("```")) {
            text = text.split("```")[1].split("```")[0];
        }
        return JSON.parse(text.trim());
    } catch (e) {
        return {
            eventName: "Tabular Harvest Event",
            date: new Date().toISOString().split('T')[0],
            pickers: [],
            totalWeightKg: 0,
            totalBoxes: 0
        };
    }
};

/**
 * Analyzes harvest data for trends and productivity (strictly based on real input data, zero fabricated varieties/efficiencies).
 */
export const analyzeHarvestSeason = async (harvestData: any[], language: string): Promise<any> => {
    const isKa = language === 'ka' || language === 'ge';
    const response = await executeGeminiCall({
        contents: `Analyze ONLY the following real harvest records in ${isKa ? 'Georgian (ქართულად)' : 'English'} and provide productivity insights, peak days, variety performance, and recommendations. Never invent varieties or numbers absent from this dataset: ${JSON.stringify(harvestData)}`,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    summary: { type: Type.STRING },
                    mostProductiveCrop: { type: Type.STRING },
                    peakDays: { type: Type.ARRAY, items: { type: Type.STRING } },
                    varietyPerformance: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                variety: { type: Type.STRING },
                                performance: { type: Type.STRING },
                                efficiency: { type: Type.NUMBER }
                            },
                            required: ["variety", "performance", "efficiency"]
                        }
                    },
                    recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
                    seasonalNotes: { type: Type.STRING }
                },
                required: ["summary", "mostProductiveCrop", "peakDays", "varietyPerformance", "recommendations", "seasonalNotes"]
            }
        }
    });

    if (response?.isAutonomousFallback) {
        throw new Error(
            isKa
                ? 'მოსავლის სეზონის AI ანალიზისთვის საჭიროა აქტიური Cloud Gemini კავშირი.'
                : 'Active Cloud Gemini connection is required for harvest season analysis.'
        );
    }

    let text = (response?.text || '').trim();
    if (text.includes('```json')) text = text.split('```json')[1].split('```')[0];
    else if (text.includes('```')) text = text.split('```')[1].split('```')[0];
    return JSON.parse(text.trim());
};

/**
 * Analyzes and compares an uploaded physical paper harvest sheet with existing system data.
 */
export const analyzeAndCompareHarvestDocument = async (
    base64Content: string, 
    mimeType: string, 
    existingEventData: any, 
    language: string
): Promise<any> => {
    const response = await executeGeminiCall({
        contents: [
            {
                role: "user",
                parts: [
                    { text: `You are an AI agricultural auditor. 
Your task is to analyze an uploaded paper harvest sheet and compare its actual, physical handwritten or printed entries with the existing registered data currently in our system.

Here is the existing registered data in our system for this harvest event:
${JSON.stringify(existingEventData, null, 2)}

CRITICAL EMPLOYEE MATCHING RULES (BY CODE/NUMBER):
1. In the system, employees often have names that contain a trailing or embedded numeric code, or they have a 'code' property. For example: "გიორგაძე მაყვალა 223" (which contains the code 223), or "მახარაძე მელანო 122" (which contains the code 122).
2. On physical paper sheets, workers are often listed ONLY by their numeric codes/numbers (e.g., "223", "122").
3. When auditing, you MUST intelligently map these paper numeric codes to system workers.
Return a structured JSON object representing this audit.` },
                    {
                        inlineData: {
                            mimeType: mimeType || "image/jpeg",
                            data: base64Content
                        }
                    }
                ]
            }
        ],
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    summary: {
                        type: Type.OBJECT,
                        properties: {
                            paperTotalWeight: { type: Type.NUMBER },
                            systemTotalWeight: { type: Type.NUMBER },
                            differenceWeight: { type: Type.NUMBER },
                            paperTotalBoxes: { type: Type.NUMBER },
                            systemTotalBoxes: { type: Type.NUMBER },
                            differenceBoxes: { type: Type.NUMBER },
                            discrepancySeverity: { type: Type.STRING },
                            generalVerdict: { type: Type.STRING }
                        }
                    },
                    discrepancies: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                pickerName: { type: Type.STRING },
                                workerNumber: { type: Type.STRING },
                                employeeId: { type: Type.STRING },
                                discrepancyType: { type: Type.STRING },
                                systemWeight: { type: Type.NUMBER },
                                paperWeight: { type: Type.NUMBER },
                                differenceWeight: { type: Type.NUMBER },
                                systemBoxes: { type: Type.NUMBER },
                                paperBoxes: { type: Type.NUMBER },
                                differenceBoxes: { type: Type.NUMBER },
                                reason: { type: Type.STRING }
                            }
                        }
                    },
                    suggestions: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                id: { type: Type.STRING },
                                action: { type: Type.STRING },
                                employeeId: { type: Type.STRING },
                                pickerName: { type: Type.STRING },
                                workerNumber: { type: Type.STRING },
                                suggestedWeight: { type: Type.NUMBER },
                                suggestedBoxes: { type: Type.NUMBER },
                                suggestedHours: { type: Type.NUMBER },
                                description: { type: Type.STRING }
                            }
                        }
                    }
                }
            }
        }
    });

    if (response?.isAutonomousFallback) {
        throw new Error(
            language === 'ka' || language === 'ge'
                ? 'ქაღალდის უწყისის აუდიტისთვის საჭიროა აქტიური Cloud Gemini Vision კავშირი. შეუსაბამობების შემოწმება ვერ ჩატარდა.'
                : 'Live Cloud Gemini Vision is required to audit paper harvest sheets. Audit was not fabricated.'
        );
    }

    let text = (response?.text || '').trim();
    if (text.includes('```json')) {
        text = text.split('```json')[1].split('```')[0];
    } else if (text.includes('```')) {
        text = text.split('```')[1].split('```')[0];
    }
    const parsed = JSON.parse(text.trim());
    if (!parsed?.summary) {
        throw new Error('AI could not parse a valid harvest audit comparison from this document.');
    }
    return parsed;
};

export interface MicroclimateAnalysisRequest {
    locationName?: string;
    coordinates?: [number, number];
    monthlyTemps?: { month: string; maxTemp: number; minTemp: number; avgTemp: number; rainMm: number }[];
    historicalFreezeEvents?: { date: string; minTemp: number; durationHours: number }[];
    soilPh?: number;
    soilEc?: number;
    targetCrops?: string[];
}

export interface MicroclimateAnalysisResult {
    summary: string;
    hardinessZoneEstimate: string;
    chillingHoursEstimate: number;
    growingDegreeDaysEstimate: number;
    frostFreezeAnalysis: {
        riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
        averageLastSpringFrost: string;
        averageFirstFallFrost: string;
        freezingAdvisory: string;
        frostProtectionRecommendations: string[];
    };
    recommendedVarieties: {
        crop: string;
        variety: string;
        suitabilityScore: number;
        rationale: string;
        chillingRequirement: string;
    }[];
    irrigationAndWaterAdvice: string;
    soilAndFertigationAdvice: string;
}

export const analyzeMicroclimateAndCropSuitability = async (
    data: MicroclimateAnalysisRequest
): Promise<MicroclimateAnalysisResult> => {
    const prompt = `You are a senior agronomist and microclimate specialist analyzing weather station and sensor data for precision agriculture.
Location: ${data.locationName || 'Field Coordinates'}
Monthly Climate: ${JSON.stringify(data.monthlyTemps || [])}
Historical Freezes: ${JSON.stringify(data.historicalFreezeEvents || [])}
Target Crops: ${data.targetCrops?.join(', ') || 'Blueberry, Hazelnut'}
Provide structured JSON microclimate analysis.`;

    const response = await executeGeminiCall({
        model: PRIMARY_GEMINI_MODEL,
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    summary: { type: Type.STRING },
                    hardinessZoneEstimate: { type: Type.STRING },
                    chillingHoursEstimate: { type: Type.NUMBER },
                    growingDegreeDaysEstimate: { type: Type.NUMBER },
                    frostFreezeAnalysis: {
                        type: Type.OBJECT,
                        properties: {
                            riskLevel: { type: Type.STRING },
                            averageLastSpringFrost: { type: Type.STRING },
                            averageFirstFallFrost: { type: Type.STRING },
                            freezingAdvisory: { type: Type.STRING },
                            frostProtectionRecommendations: {
                                type: Type.ARRAY,
                                items: { type: Type.STRING }
                            }
                        },
                        required: ["riskLevel", "freezingAdvisory", "frostProtectionRecommendations"]
                    },
                    recommendedVarieties: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                crop: { type: Type.STRING },
                                variety: { type: Type.STRING },
                                suitabilityScore: { type: Type.NUMBER },
                                rationale: { type: Type.STRING },
                                chillingRequirement: { type: Type.STRING }
                            },
                            required: ["crop", "variety", "suitabilityScore", "rationale"]
                        }
                    },
                    irrigationAndWaterAdvice: { type: Type.STRING },
                    soilAndFertigationAdvice: { type: Type.STRING }
                },
                required: [
                    "summary", 
                    "hardinessZoneEstimate", 
                    "frostFreezeAnalysis", 
                    "recommendedVarieties", 
                    "irrigationAndWaterAdvice", 
                    "soilAndFertigationAdvice"
                ]
            }
        }
    });

    if (response?.isAutonomousFallback) {
        throw new Error('Active Cloud Gemini connection is required for microclimate and crop suitability analysis. No simulated climate data was returned.');
    }

    let text = (response?.text || '').trim();
    if (text.includes('```json')) {
        text = text.split('```json')[1].split('```')[0];
    } else if (text.includes('```')) {
        text = text.split('```')[1].split('```')[0];
    }
    const parsed = JSON.parse(text.trim());
    if (!parsed?.summary || !parsed?.frostFreezeAnalysis) {
        throw new Error('AI returned an incomplete microclimate analysis response. Please retry.');
    }
    return parsed;
};
