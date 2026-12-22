import {
    db,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    collection,
    query,
    where,
    getDocs,
    limit
} from '../firebase';
import type {
    AiCreditPack,
    AiSubscriptionPlan,
    BillingBankSettings,
    BillingLedgerEntry,
    BillingOrder,
    BillingPaymentMethod,
    User,
    UserAiQuota
} from '../types';
import {
    DEFAULT_AI_CREDIT_PACKS,
    DEFAULT_AI_SUBSCRIPTION_PLANS,
    getEffectiveUserAiQuota,
    saveUserAiQuota
} from './geminiService';
import { safeStorage } from './storageService';
import { dispatchAutomatedAlert } from './messagingService';

const getApiBaseUrl = (): string => {
    const envBase = String((import.meta as any).env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
    if (envBase) return envBase;
    return '';
};

const LOCAL_BANK_SETTINGS_KEY = 'agrimap_billing_bank_settings_v1';
const LOCAL_ORDERS_KEY = 'agrimap_billing_orders_v1';

export const DEFAULT_BILLING_BANK_SETTINGS: BillingBankSettings = {
    beneficiaryName: 'AgriMap Pro LLC',
    beneficiaryTaxId: '',
    tbcIbanGel: '',
    bogIbanGel: '',
    intlSwiftBic: '',
    intlBankName: 'TBC Bank / Bank of Georgia',
    intlIban: '',
    supportContact: 'billing@agrimap.pro'
};

export interface BillingProviderStatus {
    ibanGe: boolean;
    ibanIntl: boolean;
    tbcCard: boolean;
    bogCard: boolean;
    stripeIntl: boolean;
}

export const generateOrderReferenceCode = (): string => {
    const digits = Math.floor(10000 + Math.random() * 90000);
    return `AGRI-${digits}`;
};

const loadLocalOrders = (): BillingOrder[] => {
    try {
        const raw = safeStorage.getItem(LOCAL_ORDERS_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
        }
    } catch {
        // ignore
    }
    return [];
};

const saveLocalOrders = (orders: BillingOrder[]) => {
    try {
        safeStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders.slice(0, 100)));
    } catch {
        // ignore
    }
};

export const loadBillingBankSettings = async (): Promise<BillingBankSettings> => {
    try {
        const ref = doc(db, 'billing_settings', 'default');
        const snap = await getDoc(ref);
        if (snap.exists()) {
            const data = snap.data() as Partial<BillingBankSettings>;
            const merged = { ...DEFAULT_BILLING_BANK_SETTINGS, ...data };
            safeStorage.setItem(LOCAL_BANK_SETTINGS_KEY, JSON.stringify(merged));
            return merged;
        }
    } catch {
        // fallback to cached settings
    }
    try {
        const raw = safeStorage.getItem(LOCAL_BANK_SETTINGS_KEY);
        if (raw) return { ...DEFAULT_BILLING_BANK_SETTINGS, ...JSON.parse(raw) };
    } catch {
        // ignore
    }
    return { ...DEFAULT_BILLING_BANK_SETTINGS };
};

export const saveBillingBankSettings = async (
    settings: BillingBankSettings,
    adminUser: User | null
): Promise<BillingBankSettings> => {
    const payload: BillingBankSettings = {
        beneficiaryName: (settings.beneficiaryName || '').trim().slice(0, 140),
        beneficiaryTaxId: (settings.beneficiaryTaxId || '').trim().slice(0, 40),
        tbcIbanGel: (settings.tbcIbanGel || '').trim().toUpperCase().slice(0, 44),
        bogIbanGel: (settings.bogIbanGel || '').trim().toUpperCase().slice(0, 44),
        intlSwiftBic: (settings.intlSwiftBic || '').trim().toUpperCase().slice(0, 20),
        intlBankName: (settings.intlBankName || '').trim().slice(0, 120),
        intlIban: (settings.intlIban || '').trim().toUpperCase().slice(0, 44),
        supportContact: (settings.supportContact || '').trim().slice(0, 120),
        updatedAt: new Date().toISOString(),
        updatedBy: adminUser?.email || adminUser?.name || 'Admin'
    };

    safeStorage.setItem(LOCAL_BANK_SETTINGS_KEY, JSON.stringify(payload));
    try {
        const ref = doc(db, 'billing_settings', 'default');
        await setDoc(ref, payload, { merge: true });
    } catch (err) {
        console.warn('[BillingService] Could not sync bank settings to Firestore:', err);
    }
    return payload;
};

export const getBillingProviderAvailability = async (): Promise<BillingProviderStatus> => {
    const fallback: BillingProviderStatus = {
        ibanGe: true,
        ibanIntl: true,
        tbcCard: false,
        bogCard: false,
        stripeIntl: false
    };
    try {
        const base = getApiBaseUrl();
        const res = await fetch(`${base}/api/billing/providers`, { method: 'GET' });
        if (!res.ok) return fallback;
        const data = await res.json();
        return {
            ibanGe: true,
            ibanIntl: true,
            tbcCard: Boolean(data?.tbcCard),
            bogCard: Boolean(data?.bogCard),
            stripeIntl: Boolean(data?.stripeIntl)
        };
    } catch {
        return fallback;
    }
};

export const createBillingOrder = async (params: {
    user: User;
    itemType: 'pack' | 'subscription';
    item: AiCreditPack | AiSubscriptionPlan;
    paymentMethod: BillingPaymentMethod;
    bankChannel?: 'tbc' | 'bog' | 'intl_swift';
    targetScope?: 'personal' | 'company';
    targetOrgId?: string;
    targetOrgName?: string;
    companySeatUserIds?: string[];
    companySeatUserNames?: string[];
    discountPercent?: number;
}): Promise<BillingOrder> => {
    const now = new Date().toISOString();
    const isSub = params.itemType === 'subscription';
    const sub = isSub ? (params.item as AiSubscriptionPlan) : null;
    const pack = !isSub ? (params.item as AiCreditPack) : null;

    const targetScope = params.targetScope || sub?.targetScope || 'personal';
    const sanitizedSeats = targetScope === 'company'
        ? Array.from(new Set((params.companySeatUserIds || []).filter(Boolean))).slice(0, 2)
        : [params.user.id];

    const tokensToCredit = isSub
        ? sub!.isUnlimited
            ? 99999
            : typeof sub!.tokenAllowance === 'number'
                ? sub!.tokenAllowance
                : 120
        : pack!.credits;

    const discountPct = Math.max(0, Math.min(100, Number(params.discountPercent || 0)));
    const finalAmountGel = discountPct > 0
        ? Math.max(0, Math.round(params.item.priceGel * (1 - discountPct / 100)))
        : params.item.priceGel;

    const order: BillingOrder = {
        id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        referenceCode: generateOrderReferenceCode(),
        userId: params.user.id,
        userName: params.user.name || params.user.email || 'Member',
        userEmail: params.user.email || '',
        targetScope,
        targetOrgId: targetScope === 'company' ? params.targetOrgId : undefined,
        targetOrgName: targetScope === 'company' ? params.targetOrgName : undefined,
        companySeatUserIds: targetScope === 'company' ? sanitizedSeats : undefined,
        companySeatUserNames: targetScope === 'company' ? (params.companySeatUserNames || []).slice(0, 2) : undefined,
        itemType: params.itemType,
        itemId: params.item.id,
        itemName: params.item.nameKa || params.item.name,
        amountGel: finalAmountGel,
        discountPercent: discountPct > 0 ? discountPct : undefined,
        tokensToCredit,
        subscriptionTier: sub?.tier,
        isUnlimited: Boolean(sub?.isUnlimited),
        paymentMethod: params.paymentMethod,
        status: 'pending',
        bankChannel: params.bankChannel,
        createdAt: now,
        updatedAt: now
    };

    const existing = loadLocalOrders();
    saveLocalOrders([order, ...existing]);

    try {
        const ref = doc(db, 'billing_orders', order.id);
        await setDoc(ref, order);
    } catch (err) {
        console.warn('[BillingService] Could not persist order to Firestore:', err);
    }

    return order;
};

export const startOnlineCardCheckout = async (params: {
    order: BillingOrder;
    provider: 'tbc' | 'bog' | 'stripe';
}): Promise<{ ok: boolean; configured: boolean; checkoutUrl?: string; message?: string }> => {
    try {
        const base = getApiBaseUrl();
        const res = await fetch(`${base}/api/billing/create-checkout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                orderId: params.order.id,
                referenceCode: params.order.referenceCode,
                itemType: params.order.itemType,
                itemId: params.order.itemId,
                provider: params.provider,
                userId: params.order.userId,
                userEmail: params.order.userEmail,
                targetScope: params.order.targetScope || 'personal',
                targetOrgId: params.order.targetOrgId,
                companySeatUserIds: params.order.companySeatUserIds || []
            })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.checkoutUrl) {
            return { ok: true, configured: true, checkoutUrl: data.checkoutUrl };
        }
        return {
            ok: false,
            configured: Boolean(data?.configured),
            message: data?.message || 'Online payment gateway is awaiting merchant API keys on the server.'
        };
    } catch {
        return {
            ok: false,
            configured: false,
            message: 'Unable to reach billing server right now. You can complete payment immediately via Bank IBAN.'
        };
    }
};

export const markOrderAwaitingReview = async (
    orderId: string,
    transferReference: string,
    userNote?: string
): Promise<void> => {
    const now = new Date().toISOString();
    const cleanRef = transferReference.trim().slice(0, 120);
    const cleanNote = (userNote || '').trim().slice(0, 300);

    const local = loadLocalOrders().map((o) =>
        o.id === orderId
            ? {
                  ...o,
                  status: 'awaiting_review' as const,
                  transferReference: cleanRef || o.referenceCode,
                  userNote: cleanNote,
                  updatedAt: now
              }
            : o
    );
    saveLocalOrders(local);

    try {
        const ref = doc(db, 'billing_orders', orderId);
        await updateDoc(ref, {
            status: 'awaiting_review',
            transferReference: cleanRef || undefined,
            userNote: cleanNote,
            updatedAt: now
        });
    } catch (err) {
        console.warn('[BillingService] Could not update order status in Firestore:', err);
    }
};

export const listBillingOrders = async (userId?: string, isAdminView: boolean = false): Promise<BillingOrder[]> => {
    try {
        const colRef = collection(db, 'billing_orders');
        const q = isAdminView
            ? query(colRef, limit(80))
            : userId
                ? query(colRef, where('userId', '==', userId), limit(40))
                : query(colRef, limit(20));
        const snap = await getDocs(q);
        const remote: BillingOrder[] = snap.docs.map((d) => d.data() as BillingOrder);
        remote.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        if (remote.length > 0) {
            if (isAdminView) saveLocalOrders(remote);
            return remote;
        }
    } catch (err) {
        console.warn('[BillingService] Falling back to local order cache:', err);
    }

    const local = loadLocalOrders();
    return isAdminView ? local : local.filter((o) => o.userId === userId);
};

export const approveBillingOrder = async (
    order: BillingOrder,
    adminUser: User,
    allUsers: User[] = [],
    onUpdateCurrentUser?: (updated: User) => void
): Promise<{ success: boolean; alreadyPaid?: boolean }> => {
    // Idempotency check
    if (order.status === 'paid') {
        return { success: true, alreadyPaid: true };
    }

    const now = new Date().toISOString();

    // Re-check Firestore state to prevent duplicate crediting
    try {
        const orderRef = doc(db, 'billing_orders', order.id);
        const orderSnap = await getDoc(orderRef);
        if (orderSnap.exists() && (orderSnap.data() as BillingOrder).status === 'paid') {
            return { success: true, alreadyPaid: true };
        }
        await updateDoc(orderRef, {
            status: 'paid',
            approvedAt: now,
            approvedBy: adminUser.email || adminUser.name || adminUser.id,
            updatedAt: now
        });
    } catch (err) {
        console.warn('[BillingService] Order status update warning:', err);
    }

    // Strictly resolve recipients:
    // - Company Unlimited (250 GEL): ONLY the selected 1-2 eligible leadership seats (NEVER all employees!)
    // - Company Token Pack: split evenly across selected seats (max 2) or assign to buyer
    // - Personal: buyer only
    const seatRecipients: string[] =
        order.targetScope === 'company' && Array.isArray(order.companySeatUserIds) && order.companySeatUserIds.length > 0
            ? Array.from(new Set(order.companySeatUserIds.filter(Boolean))).slice(0, 2)
            : [order.userId];

    const renewalDate = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const perSeatTokens =
        order.itemType === 'pack' && seatRecipients.length > 1
            ? Math.floor(order.tokensToCredit / seatRecipients.length)
            : order.tokensToCredit;

    for (const recipientId of seatRecipients) {
        const targetUser = allUsers.find((u) => u.id === recipientId) || (adminUser.id === recipientId ? adminUser : null);
        let currentQuota: UserAiQuota = getEffectiveUserAiQuota(targetUser);

        try {
            const userRef = doc(db, 'users', recipientId);
            const userSnap = await getDoc(userRef);
            if (userSnap.exists()) {
                const remoteUser = userSnap.data() as User;
                currentQuota = getEffectiveUserAiQuota(remoteUser);
            }
        } catch {
            // use local fallback
        }

        const updatedQuota: UserAiQuota =
            order.itemType === 'subscription'
                ? {
                      ...currentQuota,
                      subscriptionTier: order.subscriptionTier || (order.targetScope === 'company' ? 'company_unlimited' : 'personal_unlimited'),
                      subscriptionPriceGel: order.amountGel,
                      subscriptionRenewalDate: renewalDate,
                      subscriptionCreditsRemaining: order.isUnlimited ? 99999 : order.tokensToCredit,
                      companyUnlimitedOrgId: order.targetScope === 'company' ? order.targetOrgId : currentQuota.companyUnlimitedOrgId,
                      companyUnlimitedOrgName: order.targetScope === 'company' ? order.targetOrgName : currentQuota.companyUnlimitedOrgName,
                      isUnlimited: Boolean(order.isUnlimited || currentQuota.isUnlimited),
                      aiCreditsBalance: order.isUnlimited
                          ? Math.max(99999, currentQuota.aiCreditsBalance)
                          : currentQuota.aiCreditsBalance,
                      hasPaymentMethodLinked: true
                  }
                : {
                      ...currentQuota,
                      aiCreditsBalance: currentQuota.aiCreditsBalance + perSeatTokens,
                      hasPaymentMethodLinked: true
                  };

        try {
            const userRef = doc(db, 'users', recipientId);
            await updateDoc(userRef, { aiQuota: updatedQuota });
        } catch (err) {
            console.warn('[BillingService] Could not update target user aiQuota in Firestore:', err);
        }

        const ledgerEntry: BillingLedgerEntry = {
            id: `led_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            userId: recipientId,
            orderId: order.id,
            targetOrgId: order.targetOrgId,
            type: order.itemType === 'subscription' ? 'subscription_grant' : 'credit_purchase',
            tokensDelta: order.isUnlimited ? 99999 : perSeatTokens,
            amountGel: order.amountGel,
            description: `Approved ${order.itemName}${order.targetOrgName ? ` (${order.targetOrgName})` : ''} (${order.referenceCode}) — ${order.amountGel} GEL`,
            createdAt: now,
            actorId: adminUser.id
        };

        try {
            await setDoc(doc(db, 'billing_ledger', ledgerEntry.id), ledgerEntry);
        } catch {
            // non-fatal
        }

        if (targetUser && targetUser.id === adminUser.id && onUpdateCurrentUser) {
            saveUserAiQuota(targetUser, updatedQuota, onUpdateCurrentUser);
        } else if (typeof localStorage !== 'undefined') {
            try {
                localStorage.setItem(`agrimap_ai_quota_${recipientId}`, JSON.stringify(updatedQuota));
            } catch {
                // ignore
            }
        }
    }

    // Persist assigned 2-seat Unlimited metadata on Organization document
    if (order.targetScope === 'company' && order.targetOrgId && order.isUnlimited) {
        try {
            await setDoc(
                doc(db, 'organizations', order.targetOrgId),
                {
                    isPaid: true,
                    subscriptionStatus: 'Paid',
                    tier: 'Company Unlimited AI (2 Seats)',
                    price: order.amountGel,
                    subscriptionExpiry: renewalDate,
                    unlimitedAiSeatUserIds: seatRecipients,
                    unlimitedAiUpdatedAt: now
                },
                { merge: true }
            );
        } catch (err) {
            console.warn('[BillingService] Could not persist org unlimited seat list:', err);
        }
    }

    // Sync local caches
    const local = loadLocalOrders().map((o) =>
        o.id === order.id
            ? { ...o, status: 'paid' as const, approvedAt: now, approvedBy: adminUser.email || adminUser.name, updatedAt: now }
            : o
    );
    saveLocalOrders(local);

    // Non-blocking WhatsApp / Telegram billing confirmation notification
    const primaryRecipientUser =
        allUsers.find((u) => u.id === order.userId) ||
        allUsers.find((u) => seatRecipients.includes(u.id)) ||
        null;
    dispatchAutomatedAlert({
        organizationId: order.targetOrgId || null,
        category: 'billing',
        title: 'AgriMap Pro — შეკვეთა დადასტურდა',
        body: `პაკეტი: ${order.itemName}\nთანხა: ${order.amountGel} ₾\nკოდი: ${order.referenceCode}\n${order.isUnlimited ? 'სტატუსი: Unlimited AI გააქტიურებულია' : `დარიცხული AI კრედიტები: +${order.tokensToCredit}`}`,
        recipientUser: primaryRecipientUser
    }).catch(() => {});

    return { success: true };
};

export const rejectBillingOrder = async (
    orderId: string,
    reason: string,
    adminUser: User
): Promise<void> => {
    const now = new Date().toISOString();
    const cleanReason = reason.trim().slice(0, 240) || 'Transfer not received / invalid reference';

    const local = loadLocalOrders().map((o) =>
        o.id === orderId
            ? { ...o, status: 'rejected' as const, rejectedReason: cleanReason, approvedBy: adminUser.email || adminUser.name, updatedAt: now }
            : o
    );
    saveLocalOrders(local);

    try {
        await updateDoc(doc(db, 'billing_orders', orderId), {
            status: 'rejected',
            rejectedReason: cleanReason,
            approvedBy: adminUser.email || adminUser.name || adminUser.id,
            updatedAt: now
        });
    } catch (err) {
        console.warn('[BillingService] Could not reject order in Firestore:', err);
    }
};

export const resolveCatalogItemById = (
    itemType: 'pack' | 'subscription',
    itemId: string
): AiCreditPack | AiSubscriptionPlan | undefined => {
    if (itemType === 'pack') {
        return DEFAULT_AI_CREDIT_PACKS.find((p) => p.id === itemId);
    }
    return DEFAULT_AI_SUBSCRIPTION_PLANS.find((p) => p.id === itemId);
};
