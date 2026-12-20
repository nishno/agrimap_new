import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    X,
    Sparkles,
    CreditCard,
    Check,
    Building2,
    Globe,
    Copy,
    CheckCircle2,
    Clock,
    ShieldCheck,
    RefreshCw,
    AlertCircle,
    Gift,
    XCircle,
    Users,
    User as UserIcon
} from 'lucide-react';
import { toast } from 'sonner';
import {
    COMPANY_UNLIMITED_ELIGIBLE_ROLES,
    type AiCreditPack,
    type AiSubscriptionPlan,
    type BillingBankSettings,
    type BillingOrder,
    type BillingPaymentMethod,
    type BillingTargetScope,
    type Membership,
    type Organization,
    type User
} from '../types';
import {
    DEFAULT_AI_CREDIT_PACKS,
    DEFAULT_AI_SUBSCRIPTION_PLANS,
    evaluateAiAccessGate,
    getEffectiveUserAiQuota,
    grantAiCreditsByAdmin,
    purchaseAiCredits
} from '../services/geminiService';
import {
    DEFAULT_BILLING_BANK_SETTINGS,
    approveBillingOrder,
    createBillingOrder,
    getBillingProviderAvailability,
    listBillingOrders,
    loadBillingBankSettings,
    markOrderAwaitingReview,
    rejectBillingOrder,
    saveBillingBankSettings,
    startOnlineCardCheckout,
    type BillingProviderStatus
} from '../services/billingService';

interface AiBalanceTopUpModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: User | null;
    onUpdateUser?: (updated: User) => void;
    reasonNotice?: string;
    isKa?: boolean;
    allUsers?: User[];
    organizations?: Organization[];
    activeOrgId?: string | null;
    memberships?: Membership[];
    initialTab?: 'packs' | 'subscriptions' | 'orders' | 'admin';
}

export const AiBalanceTopUpModal: React.FC<AiBalanceTopUpModalProps> = ({
    isOpen,
    onClose,
    currentUser,
    onUpdateUser,
    reasonNotice,
    isKa = true,
    allUsers = [],
    organizations = [],
    activeOrgId = null,
    memberships = [],
    initialTab
}) => {
    const quota = getEffectiveUserAiQuota(currentUser);
    const gateEval = evaluateAiAccessGate(currentUser, 1);
    const isRootOrAdmin = Boolean(
        currentUser?.roles?.some((r) => ['ROOT_SUPER_ADMIN', 'Founder', 'Co-Founder', 'Admin'].includes(r))
    );

    const [activeTab, setActiveTab] = useState<'packs' | 'subscriptions' | 'orders' | 'admin'>(initialTab || 'packs');
    const [targetScope, setTargetScope] = useState<BillingTargetScope>('personal');
    const [selectedOrgId, setSelectedOrgId] = useState<string>(activeOrgId || organizations[0]?.id || '');
    const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>(currentUser?.id ? [currentUser.id] : []);
    const [selectedPackId, setSelectedPackId] = useState<string>(DEFAULT_AI_CREDIT_PACKS[1].id);
    const [selectedPlanId, setSelectedPlanId] = useState<string>(DEFAULT_AI_SUBSCRIPTION_PLANS[2].id);

    useEffect(() => {
        if (isOpen && initialTab) {
            setActiveTab(initialTab);
        }
    }, [isOpen, initialTab]);

    const myManagedOrgs = organizations.filter((org) => {
        if (isRootOrAdmin && currentUser?.roles?.includes('ROOT_SUPER_ADMIN')) return true;
        return memberships.some(
            (m) =>
                m.organizationId === org.id &&
                m.userId === currentUser?.id &&
                (m.status === 'active' || !m.status) &&
                COMPANY_UNLIMITED_ELIGIBLE_ROLES.includes(m.role)
        );
    });

    const activeTargetOrg = myManagedOrgs.find((o) => o.id === selectedOrgId) || myManagedOrgs[0] || null;

    // Eligible leadership seats for the selected company: STRICTLY Founder, Co-Founder, Admin, or Field Manager
    const eligibleCompanyLeaders = React.useMemo(() => {
        if (!activeTargetOrg) return [] as Array<{ userId: string; name: string; email: string; role: string }>;
        const orgMembers = memberships.filter(
            (m) =>
                m.organizationId === activeTargetOrg.id &&
                (m.status === 'active' || !m.status) &&
                COMPANY_UNLIMITED_ELIGIBLE_ROLES.includes(m.role)
        );
        const list = orgMembers.map((m) => {
            const u = allUsers.find((usr) => usr.id === m.userId) || (currentUser?.id === m.userId ? currentUser : null);
            return {
                userId: m.userId,
                name: u?.name || u?.email || m.userId,
                email: u?.email || '',
                role: m.role
            };
        });
        if (list.length === 0 && currentUser && !currentUser.isGuest) {
            list.push({
                userId: currentUser.id,
                name: currentUser.name || currentUser.email,
                email: currentUser.email,
                role: currentUser.roles?.[0] || 'Founder'
            });
        }
        return list;
    }, [activeTargetOrg, memberships, allUsers, currentUser]);

    useEffect(() => {
        if (activeTargetOrg && !selectedOrgId) {
            setSelectedOrgId(activeTargetOrg.id);
        }
    }, [activeTargetOrg, selectedOrgId]);

    const toggleCompanySeat = (uid: string) => {
        setSelectedSeatIds((prev) => {
            if (prev.includes(uid)) {
                return prev.filter((id) => id !== uid);
            }
            if (prev.length >= 2) {
                toast.warning(
                    isKa
                        ? 'კომპანიის ულიმიტო პაკეტზე შესაძლებელია მაქსიმუმ 2 ლიდერის არჩევა.'
                        : 'Company Unlimited supports strictly up to 2 leadership seats.'
                );
                return prev;
            }
            return [...prev, uid];
        });
    };

    // Combined Checkout State
    const [checkoutItem, setCheckoutItem] = useState<{
        type: 'pack' | 'subscription';
        item: AiCreditPack | AiSubscriptionPlan;
    } | null>(null);
    const [paymentMethod, setPaymentMethod] = useState<BillingPaymentMethod>('iban_ge');
    const [geBankChannel, setGeBankChannel] = useState<'tbc' | 'bog'>('tbc');
    const [activeOrder, setActiveOrder] = useState<BillingOrder | null>(null);
    const [transferRefInput, setTransferRefInput] = useState('');
    const [transferNoteInput, setTransferNoteInput] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Provider status, bank settings & orders
    const [providers, setProviders] = useState<BillingProviderStatus>({
        ibanGe: true,
        ibanIntl: true,
        tbcCard: false,
        bogCard: false,
        stripeIntl: false
    });
    const [bankSettings, setBankSettings] = useState<BillingBankSettings>(DEFAULT_BILLING_BANK_SETTINGS);
    const [orders, setOrders] = useState<BillingOrder[]>([]);
    const [loadingOrders, setLoadingOrders] = useState(false);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Promo code
    const [promoCode, setPromoCode] = useState('');

    // Admin direct grant + settings editor
    const [grantTargetUserId, setGrantTargetUserId] = useState<string>(allUsers[0]?.id || currentUser?.id || '');
    const [grantAmount, setGrantAmount] = useState<number>(100);
    const [grantIsUnlimited, setGrantIsUnlimited] = useState<boolean>(false);
    const [grantReason, setGrantReason] = useState<string>('Bank Transfer / Field Allocation');
    const [savingSettings, setSavingSettings] = useState(false);

    const refreshData = async () => {
        setLoadingOrders(true);
        try {
            const [settings, prov, orderList] = await Promise.all([
                loadBillingBankSettings(),
                getBillingProviderAvailability(),
                listBillingOrders(currentUser?.id, isRootOrAdmin)
            ]);
            setBankSettings(settings);
            setProviders(prov);
            setOrders(orderList);
        } finally {
            setLoadingOrders(false);
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        refreshData();
    }, [isOpen, currentUser?.id, isRootOrAdmin]);

    if (!isOpen) return null;

    const handleCopy = (key: string, val: string) => {
        if (!val) return;
        navigator.clipboard?.writeText(val).catch(() => {});
        setCopiedKey(key);
        toast.success(isKa ? 'დაკოპირდა' : 'Copied');
        setTimeout(() => setCopiedKey(null), 1800);
    };

    const handleBeginCheckout = async (type: 'pack' | 'subscription', item: AiCreditPack | AiSubscriptionPlan) => {
        if (!currentUser || currentUser.isGuest) {
            toast.error(isKa ? 'შესაძენად გთხოვთ გაიაროთ რეგისტრაცია ან ავტორიზაცია.' : 'Please register or sign in first.');
            return;
        }
        setCheckoutItem({ type, item });
        setActiveOrder(null);
        setTransferRefInput('');
        setTransferNoteInput('');
    };

    const handleCreateOrderAndProceed = async () => {
        if (!checkoutItem || !currentUser || currentUser.isGuest) return;
        const effectiveScope: BillingTargetScope =
            checkoutItem.type === 'subscription' && (checkoutItem.item as AiSubscriptionPlan).targetScope
                ? (checkoutItem.item as AiSubscriptionPlan).targetScope!
                : targetScope;

        if (effectiveScope === 'company') {
            if (!activeTargetOrg) {
                toast.error(isKa ? 'კომპანიის პაკეტისთვის აირჩიეთ კომპანია.' : 'Please select a company first.');
                return;
            }
            const validSeats = selectedSeatIds.filter((id) => eligibleCompanyLeaders.some((l) => l.userId === id)).slice(0, 2);
            if (validSeats.length === 0) {
                toast.error(
                    isKa
                        ? 'აირჩიეთ 1 ან 2 ლიდერი (დამფუძნებელი, თანადამფუძნებელი, ადმინი ან მენეჯერი).'
                        : 'Select 1 or 2 eligible leadership users (Founder, Co-Founder, Admin, or Field Manager).'
                );
                return;
            }
        }

        setIsSubmitting(true);
        try {
            const bankChannel =
                paymentMethod === 'iban_ge' || paymentMethod === 'card_ge'
                    ? geBankChannel
                    : paymentMethod === 'iban_intl'
                        ? 'intl_swift'
                        : undefined;

            const validSeatIds =
                effectiveScope === 'company'
                    ? selectedSeatIds.filter((id) => eligibleCompanyLeaders.some((l) => l.userId === id)).slice(0, 2)
                    : [currentUser.id];
            const validSeatNames = validSeatIds.map(
                (id) => eligibleCompanyLeaders.find((l) => l.userId === id)?.name || currentUser.name || id
            );

            const order = await createBillingOrder({
                user: currentUser,
                itemType: checkoutItem.type,
                item: checkoutItem.item,
                paymentMethod,
                bankChannel,
                targetScope: effectiveScope,
                targetOrgId: effectiveScope === 'company' ? activeTargetOrg?.id : undefined,
                targetOrgName: effectiveScope === 'company' ? activeTargetOrg?.name : undefined,
                companySeatUserIds: effectiveScope === 'company' ? validSeatIds : undefined,
                companySeatUserNames: effectiveScope === 'company' ? validSeatNames : undefined,
                discountPercent: quota.discountPercent || 0
            });
            setActiveOrder(order);

            if (paymentMethod === 'card_ge' || paymentMethod === 'stripe_intl') {
                const provider: 'tbc' | 'bog' | 'stripe' =
                    paymentMethod === 'stripe_intl' ? 'stripe' : geBankChannel;
                const checkout = await startOnlineCardCheckout({ order, provider });
                if (checkout.ok && checkout.checkoutUrl) {
                    toast.success(isKa ? 'გადამისამართება დაცულ გადახდის გვერდზე...' : 'Redirecting to secure checkout...');
                    window.location.assign(checkout.checkoutUrl);
                    return;
                }
                toast.info(
                    checkout.message ||
                        (isKa
                            ? 'ონლაინ ბარათის კარიბჭე ჯერ არ არის გააქტიურებული — შეგიძლიათ მყისიერად გადაიხადოთ IBAN-ით.'
                            : 'Online card gateway is not configured yet — switch to IBAN transfer.')
                );
            } else {
                toast.success(
                    isKa
                        ? `შეკვეთა შეიქმნა: ${order.referenceCode}. ჩარიცხეთ თანხა და დააჭირეთ „გადავიხადე“.`
                        : `Order ${order.referenceCode} created. Complete bank transfer and click Confirm.`
                );
            }
            await refreshData();
        } catch (err: any) {
            toast.error(err?.message || (isKa ? 'შეკვეთის შექმნა ვერ მოხერხდა' : 'Failed to create order'));
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleConfirmIbanSent = async () => {
        if (!activeOrder) return;
        setIsSubmitting(true);
        try {
            await markOrderAwaitingReview(
                activeOrder.id,
                transferRefInput || activeOrder.referenceCode,
                transferNoteInput
            );
            toast.success(
                isKa
                    ? `ჩარიცხვა გაგზავნილია დასადასტურებლად (${activeOrder.referenceCode}). დადასტურებისთანავე ტოკენები დაგერიცხებათ.`
                    : `Transfer submitted for review (${activeOrder.referenceCode}). Tokens will be credited upon confirmation.`
            );
            setCheckoutItem(null);
            setActiveOrder(null);
            setActiveTab('orders');
            await refreshData();
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleApproveOrder = async (order: BillingOrder) => {
        if (!currentUser || !isRootOrAdmin) return;
        const res = await approveBillingOrder(order, currentUser, allUsers, onUpdateUser);
        if (res.alreadyPaid) {
            toast.info(isKa ? 'ეს შეკვეთა უკვე დადასტურებულია.' : 'Order is already approved.');
        } else {
            toast.success(
                isKa
                    ? `დადასტურდა! ${order.userName}-ს დაერიცხა ${order.isUnlimited ? 'შეუზღუდავი' : order.tokensToCredit} ტოკენი (${order.amountGel} ₾).`
                    : `Approved! Credited ${order.isUnlimited ? 'Unlimited' : order.tokensToCredit} tokens to ${order.userName}.`
            );
        }
        await refreshData();
    };

    const handleRejectOrder = async (order: BillingOrder) => {
        if (!currentUser || !isRootOrAdmin) return;
        await rejectBillingOrder(order.id, isKa ? 'ჩარიცხვა ვერ დადასტურდა' : 'Transfer not confirmed', currentUser);
        toast.info(isKa ? `შეკვეთა ${order.referenceCode} უარყოფილია.` : `Order ${order.referenceCode} rejected.`);
        await refreshData();
    };

    const handleSaveBankSettings = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isRootOrAdmin) return;
        setSavingSettings(true);
        try {
            const saved = await saveBillingBankSettings(bankSettings, currentUser);
            setBankSettings(saved);
            toast.success(isKa ? 'საბანკო რეკვიზიტები შენახულია!' : 'Bank settlement details saved!');
        } finally {
            setSavingSettings(false);
        }
    };

    const handleAdminDirectGrant = () => {
        if (!isRootOrAdmin) return;
        const targetId = grantTargetUserId || currentUser?.id || '';
        if (!targetId) return;
        const amountToGrant = grantIsUnlimited ? 99999 : Math.max(1, Number(grantAmount) || 50);
        try {
            const res = grantAiCreditsByAdmin(targetId, amountToGrant, currentUser, grantReason, allUsers, onUpdateUser);
            toast.success(
                isKa
                    ? `წარმატებით დაერიცხა ${res.isUnlimited ? 'შეუზღუდავი' : `+${amountToGrant}`} ტოკენი!`
                    : `Granted ${res.isUnlimited ? 'Unlimited' : `+${amountToGrant}`} tokens!`
            );
        } catch (err: any) {
            toast.error(err?.message || 'Grant failed');
        }
    };

    const handleApplyPromo = () => {
        const clean = promoCode.trim().toUpperCase();
        if (clean === 'AGRIMAP2026' || clean === 'GEORGIA') {
            purchaseAiCredits(
                currentUser,
                {
                    id: 'promo_bonus',
                    name: 'Promo Bonus',
                    credits: 20,
                    priceGel: 0,
                    priceUsd: 0
                },
                onUpdateUser
            );
            toast.success(isKa ? 'პრომო-კოდი გააქტიურდა: +20 AI ტოკენი!' : 'Promo code redeemed: +20 AI tokens!');
            setPromoCode('');
        } else {
            toast.error(isKa ? 'პრომო-კოდი არასწორია.' : 'Invalid promo code.');
        }
    };

    const pendingAdminOrdersCount = orders.filter((o) => o.status === 'awaiting_review' || o.status === 'pending').length;
    const myOrders = orders.filter((o) => o.userId === currentUser?.id);

    const statusBadgeText = (status: BillingOrder['status']) => {
        if (status === 'paid') return { label: isKa ? 'დადასტურებული' : 'Paid', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
        if (status === 'awaiting_review') return { label: isKa ? 'მოწმდება' : 'In Review', cls: 'text-amber-700 bg-amber-50 border-amber-200' };
        if (status === 'rejected') return { label: isKa ? 'უარყოფილი' : 'Rejected', cls: 'text-rose-700 bg-rose-50 border-rose-200' };
        return { label: isKa ? 'ელოდება ჩარიცხვას' : 'Pending Transfer', cls: 'text-slate-600 bg-slate-100 border-slate-200' };
    };

    return createPortal(
        <div className="fixed inset-0 z-[10050] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full max-w-4xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-bold tracking-tight flex items-center gap-2">
                            <Sparkles className="w-5 h-5 text-emerald-600 shrink-0" />
                            <span className="truncate">{isKa ? 'AI ტოკენები და ლარის ტარიფები (₾)' : 'AI Tokens & GEL Billing (₾)'}</span>
                        </h2>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            <span>
                                {isKa ? 'დღიური უფასო:' : 'Daily Free:'}{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                    {quota.isUnlimited ? '∞' : `${gateEval.dailyRemaining}/${quota.dailyFreeLimit ?? 0}`}
                                </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                                {isKa ? 'გამოწერა:' : 'Plan:'}{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                    {quota.isUnlimited ? '∞' : gateEval.subscriptionRemaining}
                                </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                                {isKa ? 'ნაყიდი ბალანსი:' : 'Paid Balance:'}{' '}
                                <strong className="text-emerald-700 dark:text-emerald-400">
                                    {quota.isUnlimited ? '∞' : quota.aiCreditsBalance}
                                </strong>
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                        aria-label="Close"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Reason banner if triggered by quota gate */}
                {reasonNotice && (
                    <div className="mx-5 mt-4 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs font-medium flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                        <span>{reasonNotice}</span>
                    </div>
                )}

                {/* Navigation Tabs */}
                {!checkoutItem && (
                    <div className="px-5 pt-4 flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
                        {[
                            { id: 'packs', label: isKa ? 'ტოკენ-პაკეტები (₾)' : 'Token Packs (₾)' },
                            { id: 'subscriptions', label: isKa ? 'თვიური გამოწერა (₾)' : 'Monthly Plans (₾)' },
                            { id: 'orders', label: isKa ? `ჩემი შეკვეთები (${myOrders.length})` : `My Orders (${myOrders.length})` },
                            ...(isRootOrAdmin
                                ? [
                                      {
                                          id: 'admin',
                                          label: isKa
                                              ? `ადმინის ბილინგი (${pendingAdminOrdersCount})`
                                              : `Admin Billing (${pendingAdminOrdersCount})`
                                      }
                                  ]
                                : [])
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id as any)}
                                className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                                    activeTab === tab.id
                                        ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                )}

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                    {checkoutItem ? (
                        <div className="space-y-5">
                            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                                <div>
                                    <p className="text-xs text-slate-500">{isKa ? 'არჩეული პაკეტი' : 'Selected Item'}</p>
                                    <h3 className="text-base font-bold">
                                        {checkoutItem.item.nameKa || checkoutItem.item.name} —{' '}
                                        <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                            {checkoutItem.item.priceGel} ₾
                                        </span>
                                    </h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCheckoutItem(null);
                                        setActiveOrder(null);
                                    }}
                                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    {isKa ? '← პაკეტებზე დაბრუნება' : '← Back to Plans'}
                                </button>
                            </div>

                            {/* 3 Combined Payment Methods Selector */}
                            <div className="space-y-2">
                                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                    {isKa ? '1. აირჩიეთ გადახდის მეთოდი (3 არხი)' : '1. Choose Payment Method'}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {[
                                        {
                                            id: 'iban_ge' as BillingPaymentMethod,
                                            icon: <Building2 className="w-4 h-4 text-emerald-600" />,
                                            title: isKa ? 'საბანკო გადმორიცხვა (TBC / BOG IBAN)' : 'Georgian Bank IBAN (TBC / BOG)',
                                            sub: isKa ? '0% საკომისიო · მყისიერი რეკვიზიტები და 1-კლიკიანი დადასტურება' : '0% fee · Instant IBAN & reference code'
                                        },
                                        {
                                            id: 'card_ge' as BillingPaymentMethod,
                                            icon: <CreditCard className="w-4 h-4 text-sky-600" />,
                                            title: isKa ? 'ქართული ბარათით გადახდა (TBC / BOG)' : 'Georgian Card Payment (TBC / BOG)',
                                            sub: providers.tbcCard || providers.bogCard
                                                ? (isKa ? 'ავტომატური დარიცხვა ბარათით (GEL)' : 'Instant card settlement (GEL)')
                                                : (isKa ? 'მზადაა API გასაღების ჩასმისთანავე' : 'Ready once merchant API key is set')
                                        },
                                        {
                                            id: 'stripe_intl' as BillingPaymentMethod,
                                            icon: <Globe className="w-4 h-4 text-indigo-600" />,
                                            title: isKa ? 'საერთაშორისო ბარათი (Visa / MC / Apple Pay)' : 'International Card (Stripe)',
                                            sub: providers.stripeIntl
                                                ? (isKa ? 'ავტომატური კონვერტაცია ლარში' : 'Auto-converted to GEL')
                                                : (isKa ? 'Stripe Checkout · მზადაა გასაღებისთვის' : 'Stripe Checkout · Awaiting server key')
                                        },
                                        {
                                            id: 'iban_intl' as BillingPaymentMethod,
                                            icon: <Building2 className="w-4 h-4 text-violet-600" />,
                                            title: isKa ? 'საერთაშორისო გადმორიცხვა (SWIFT / IBAN)' : 'International Wire (SWIFT / IBAN)',
                                            sub: isKa ? 'უცხოური ბანკებიდან პირდაპირ ანგარიშზე' : 'Direct wire from international banks'
                                        }
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => {
                                                setPaymentMethod(opt.id);
                                                setActiveOrder(null);
                                            }}
                                            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                                                paymentMethod === opt.id
                                                    ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30'
                                                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                                            }`}
                                        >
                                            <div className="mt-0.5 shrink-0">{opt.icon}</div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold">{opt.title}</p>
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.sub}</p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Georgian Bank Choice (TBC vs BOG) */}
                            {(paymentMethod === 'iban_ge' || paymentMethod === 'card_ge') && (
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                        {isKa ? 'აირჩიეთ ბანკი:' : 'Select Bank:'}
                                    </span>
                                    <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1">
                                        {(['tbc', 'bog'] as const).map((b) => (
                                            <button
                                                key={b}
                                                type="button"
                                                onClick={() => setGeBankChannel(b)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                                    geBankChannel === b
                                                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                                                        : 'text-slate-500'
                                                }`}
                                            >
                                                {b === 'tbc' ? 'TBC Bank' : 'Bank of Georgia (BOG)'}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Step 2: Create Order OR Display Bank Transfer Instructions */}
                            {!activeOrder ? (
                                <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={handleCreateOrderAndProceed}
                                    className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    {isSubmitting
                                        ? (isKa ? 'მუშავდება...' : 'Processing...')
                                        : paymentMethod === 'card_ge' || paymentMethod === 'stripe_intl'
                                            ? (isKa ? `გადახდა ბარათით — ${checkoutItem.item.priceGel} ₾` : `Pay by Card — ${checkoutItem.item.priceGel} ₾`)
                                            : (isKa ? `შეკვეთის შექმნა და რეკვიზიტების ნახვა — ${checkoutItem.item.priceGel} ₾` : `Generate Transfer Code — ${checkoutItem.item.priceGel} ₾`)}
                                </button>
                            ) : (
                                <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-4">
                                    <div className="flex items-center justify-between flex-wrap gap-2">
                                        <div>
                                            <p className="text-xs text-slate-500">{isKa ? 'დანიშნულების უნიკალური კოდი' : 'Unique Payment Reference'}</p>
                                            <p className="text-lg font-mono font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                                                {activeOrder.referenceCode}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleCopy('ref', activeOrder.referenceCode)}
                                            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                        >
                                            {copiedKey === 'ref' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                            <span>{isKa ? 'კოდის კოპირება' : 'Copy Code'}</span>
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                            <p className="text-slate-500">{isKa ? 'მიმღები (Beneficiary)' : 'Beneficiary'}</p>
                                            <p className="font-bold mt-0.5">{bankSettings.beneficiaryName || 'AgriMap Pro LLC'}</p>
                                            {bankSettings.beneficiaryTaxId && (
                                                <p className="text-slate-500 mt-0.5 font-mono">ID: {bankSettings.beneficiaryTaxId}</p>
                                            )}
                                        </div>
                                        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                            <p className="text-slate-500">{isKa ? 'გადასარიცხი თანხა' : 'Amount Due'}</p>
                                            <p className="font-mono font-bold text-base tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                                                {activeOrder.amountGel} ₾ (GEL)
                                            </p>
                                        </div>
                                    </div>

                                    {/* Bank IBAN Display */}
                                    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                                        {paymentMethod === 'iban_intl' ? (
                                            <>
                                                <div className="flex items-center justify-between gap-2">
                                                    <div>
                                                        <p className="text-slate-500">SWIFT / BIC · {bankSettings.intlBankName || 'Bank'}</p>
                                                        <p className="font-mono font-bold">{bankSettings.intlSwiftBic || (isKa ? 'დაამატეთ ადმინის პანელიდან' : 'Configure in Admin Billing')}</p>
                                                    </div>
                                                    {bankSettings.intlSwiftBic && (
                                                        <button type="button" onClick={() => handleCopy('swift', bankSettings.intlSwiftBic)} className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer">
                                                            <Copy className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                                    <div className="min-w-0">
                                                        <p className="text-slate-500">International IBAN</p>
                                                        <p className="font-mono font-bold break-all">{bankSettings.intlIban || bankSettings.tbcIbanGel || (isKa ? 'დაამატეთ ადმინის პანელიდან' : 'Configure in Admin Billing')}</p>
                                                    </div>
                                                    {(bankSettings.intlIban || bankSettings.tbcIbanGel) && (
                                                        <button type="button" onClick={() => handleCopy('intlIban', bankSettings.intlIban || bankSettings.tbcIbanGel)} className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0">
                                                            <Copy className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                </div>
                                            </>
                                        ) : (
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="text-slate-500">
                                                        {geBankChannel === 'tbc' ? 'TBC Bank GEL IBAN' : 'Bank of Georgia (BOG) GEL IBAN'}
                                                    </p>
                                                    <p className="font-mono font-bold text-sm break-all mt-0.5">
                                                        {(geBankChannel === 'tbc' ? bankSettings.tbcIbanGel : bankSettings.bogIbanGel) ||
                                                            (isKa ? 'IBAN დაამატეთ ადმინის ბილინგის პარამეტრებში' : 'Set IBAN in Admin Billing Settings')}
                                                    </p>
                                                </div>
                                                {(geBankChannel === 'tbc' ? bankSettings.tbcIbanGel : bankSettings.bogIbanGel) && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleCopy(
                                                                'iban',
                                                                geBankChannel === 'tbc' ? bankSettings.tbcIbanGel : bankSettings.bogIbanGel
                                                            )
                                                        }
                                                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-bold flex items-center gap-1 cursor-pointer shrink-0"
                                                    >
                                                        {copiedKey === 'iban' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                                        <span>IBAN</span>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <input
                                            type="text"
                                            value={transferRefInput}
                                            onChange={(e) => setTransferRefInput(e.target.value)}
                                            placeholder={isKa ? 'ტრანზაქციის N ან გამგზავნის სახელი (არასავალდ.)' : 'Bank transfer ref / sender name (optional)'}
                                            className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                                        />
                                        <input
                                            type="text"
                                            value={transferNoteInput}
                                            onChange={(e) => setTransferNoteInput(e.target.value)}
                                            placeholder={isKa ? 'კომენტარი (არასავალდებულო)' : 'Optional note'}
                                            className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                                        />
                                    </div>

                                    <button
                                        type="button"
                                        disabled={isSubmitting}
                                        onClick={handleConfirmIbanSent}
                                        className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                        <CheckCircle2 className="w-4 h-4" />
                                        <span>{isKa ? 'გადავიხადე — შემოწმებაზე გაგზავნა' : 'I Have Transferred — Submit for Verification'}</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* PERSONAL vs COMPANY PURCHASE TARGET SELECTOR (with Strict 2-Seat Leadership Picker) */}
                            {(activeTab === 'packs' || activeTab === 'subscriptions') && (
                                <div className="mb-4 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-3">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <div>
                                            <p className="text-xs font-bold text-slate-900 dark:text-white">
                                                {isKa ? 'ვისთვის ყიდულობთ ტოკენებს / გამოწერას?' : 'Who are you purchasing for?'}
                                            </p>
                                            <p className="text-[11px] text-slate-500">
                                                {isKa
                                                    ? 'პირადი ულიმიტო: 150 ₾ (1 მომხმ.) · კომპანიის ულიმიტო: 250 ₾ (მაქს. 2 ლიდერი).'
                                                    : 'Personal Unlimited: 150 ₾ (1 user) · Company Unlimited: 250 ₾ (max 2 leaders).'}
                                            </p>
                                        </div>
                                        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-1 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => setTargetScope('personal')}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                                                    targetScope === 'personal'
                                                        ? 'bg-emerald-600 text-white'
                                                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                }`}
                                            >
                                                <UserIcon className="w-3.5 h-3.5" />
                                                <span>{isKa ? 'პირადი' : 'Personal'}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setTargetScope('company')}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                                                    targetScope === 'company'
                                                        ? 'bg-emerald-600 text-white'
                                                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                }`}
                                            >
                                                <Building2 className="w-3.5 h-3.5" />
                                                <span>{isKa ? 'კომპანია' : 'Company'}</span>
                                            </button>
                                        </div>
                                    </div>

                                    {targetScope === 'company' && (
                                        <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                                            {myManagedOrgs.length === 0 ? (
                                                <p className="text-xs text-amber-700 dark:text-amber-400">
                                                    {isKa
                                                        ? 'კომპანიის პაკეტის შესაძენად საჭიროა დამფუძნებლის, თანადამფუძნებლის, ადმინის ან ველის მენეჯერის როლი კომპანიაში.'
                                                        : 'You must hold Founder, Co-Founder, Admin, or Field Manager role in a company to purchase a Company plan.'}
                                                </p>
                                            ) : (
                                                <>
                                                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                                        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                                                            {isKa ? 'კომპანია:' : 'Company:'}
                                                        </label>
                                                        <select
                                                            value={activeTargetOrg?.id || ''}
                                                            onChange={(e) => {
                                                                setSelectedOrgId(e.target.value);
                                                                setSelectedSeatIds(currentUser?.id ? [currentUser.id] : []);
                                                            }}
                                                            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                                                        >
                                                            {myManagedOrgs.map((org) => (
                                                                <option key={org.id} value={org.id}>
                                                                    {org.name}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </div>

                                                    <div>
                                                        <div className="flex items-center justify-between text-[11px] mb-1.5">
                                                            <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                                                <Users className="w-3.5 h-3.5 text-emerald-600" />
                                                                {isKa
                                                                    ? 'აირჩიეთ მაქსიმუმ 2 ლიდერი (ადმინი / მენეჯერი / დამფუძნებელი):'
                                                                    : 'Select strictly up to 2 leadership users (Admin / Manager / Founder):'}
                                                            </span>
                                                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                                                {selectedSeatIds.filter((id) => eligibleCompanyLeaders.some((l) => l.userId === id)).length} / 2
                                                            </span>
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                            {eligibleCompanyLeaders.map((leader) => {
                                                                const checked = selectedSeatIds.includes(leader.userId);
                                                                return (
                                                                    <button
                                                                        key={leader.userId}
                                                                        type="button"
                                                                        onClick={() => toggleCompanySeat(leader.userId)}
                                                                        className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                                                            checked
                                                                                ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 text-slate-900 dark:text-white'
                                                                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                                                                        }`}
                                                                    >
                                                                        <div className="min-w-0">
                                                                            <p className="font-semibold truncate">{leader.name}</p>
                                                                            <p className="text-[10px] text-slate-500 truncate">{leader.role}</p>
                                                                        </div>
                                                                        <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${checked ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                                                                            {checked && <Check className="w-3.5 h-3.5" />}
                                                                        </span>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* TAB 1: GEL ONE-TIME PACKS */}
                            {activeTab === 'packs' && (
                                <div className="space-y-4">
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        {isKa
                                            ? 'ერთჯერად ტოკენებს ვადა არ გასდის. 1 სტანდარტული AI ანალიზი = 1 ტოკენი (ფოტო/მრავალმოდულიანი აუდიტი = 2 ტოკენი). ჯერ იხარჯება დღიური უფასო ლიმიტი.'
                                            : 'One-time tokens never expire. 1 standard AI analysis = 1 token (vision/multi-module audit = 2 tokens). Daily free allowance is always used first.'}
                                    </p>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {DEFAULT_AI_CREDIT_PACKS.map((pack) => {
                                            const selected = selectedPackId === pack.id;
                                            return (
                                                <div
                                                    key={pack.id}
                                                    onClick={() => setSelectedPackId(pack.id)}
                                                    className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                                                        selected
                                                            ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20'
                                                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                                                    }`}
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <h3 className="text-sm font-bold">{isKa ? (pack.nameKa || pack.name) : pack.name}</h3>
                                                                {pack.isPopular && (
                                                                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                                                        · {isKa ? 'პოპულარული' : 'Popular'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                                                {isKa ? (pack.descriptionKa || pack.description) : pack.description}
                                                            </p>
                                                        </div>
                                                        <div className="text-right shrink-0">
                                                            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                                                {pack.priceGel} ₾
                                                            </p>
                                                            <p className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                                                                {pack.credits} {isKa ? 'ტოკენი' : 'tokens'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleBeginCheckout('pack', pack);
                                                        }}
                                                        className="w-full min-h-[42px] py-2 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors"
                                                    >
                                                        {isKa ? `შეძენა — ${pack.priceGel} ₾` : `Buy Now — ${pack.priceGel} ₾`}
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Promo code row */}
                                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                                        <Gift className="w-4 h-4 text-slate-400 shrink-0" />
                                        <input
                                            type="text"
                                            value={promoCode}
                                            onChange={(e) => setPromoCode(e.target.value)}
                                            placeholder={isKa ? 'პრომო-კოდი (არასავალდებულო)' : 'Promo code (optional)'}
                                            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleApplyPromo}
                                            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                        >
                                            {isKa ? 'გააქტიურება' : 'Apply'}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* TAB 2: GEL MONTHLY SUBSCRIPTIONS */}
                            {activeTab === 'subscriptions' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {DEFAULT_AI_SUBSCRIPTION_PLANS.filter((plan) =>
                                        targetScope === 'company' ? plan.targetScope === 'company' || plan.tier === 'pro' : plan.targetScope !== 'company'
                                    ).map((plan) => {
                                        const selected = selectedPlanId === plan.id;
                                        const features = isKa ? (plan.featuresKa || plan.features) : plan.features;
                                        const isCompanyPlan = plan.targetScope === 'company';
                                        return (
                                            <div
                                                key={plan.id}
                                                onClick={() => setSelectedPlanId(plan.id)}
                                                className={`p-4 rounded-2xl border flex flex-col justify-between gap-4 cursor-pointer transition-all ${
                                                    selected
                                                        ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20'
                                                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                                                }`}
                                            >
                                                <div className="space-y-3">
                                                    <div>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <h3 className="text-sm font-bold">{isKa ? (plan.nameKa || plan.name) : plan.name}</h3>
                                                            {isCompanyPlan && (
                                                                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                                                    {isKa ? 'მაქს. 2 ადგილი' : 'Max 2 Seats'}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                                                            {plan.priceGel} ₾
                                                            <span className="text-xs font-sans font-normal text-slate-500">
                                                                {' '}
                                                                / {isKa ? 'თვე' : 'mo'}
                                                            </span>
                                                        </p>
                                                        <p className="text-xs text-slate-500 mt-1">
                                                            {isKa ? (plan.descriptionKa || plan.description) : plan.description}
                                                        </p>
                                                    </div>
                                                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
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
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (isCompanyPlan) setTargetScope('company');
                                                        handleBeginCheckout('subscription', plan);
                                                    }}
                                                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                                >
                                                    {isKa ? `გამოწერა — ${plan.priceGel} ₾` : `Subscribe — ${plan.priceGel} ₾`}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {/* TAB 3: MY ORDERS */}
                            {activeTab === 'orders' && (
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-sm font-bold">{isKa ? 'ჩემი შეკვეთების ისტორია' : 'My Payment Orders'}</h3>
                                        <button
                                            type="button"
                                            onClick={refreshData}
                                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                        >
                                            <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
                                            <span>{isKa ? 'განახლება' : 'Refresh'}</span>
                                        </button>
                                    </div>
                                    {myOrders.length === 0 ? (
                                        <div className="p-8 text-center rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                                            {isKa ? 'ჯერ შეკვეთები არ გაქვთ.' : 'No payment orders yet.'}
                                        </div>
                                    ) : (
                                        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                                            {myOrders.map((ord) => {
                                                const st = statusBadgeText(ord.status);
                                                return (
                                                    <div key={ord.id} className="p-3.5 flex items-center justify-between gap-3 flex-wrap">
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-bold">
                                                                {ord.itemName} · <span className="font-mono">{ord.referenceCode}</span>
                                                            </p>
                                                            <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                                                                {ord.amountGel} ₾ · {ord.isUnlimited ? '∞' : `${ord.tokensToCredit} ტოკენი`} ·{' '}
                                                                {new Date(ord.createdAt).toLocaleDateString()}
                                                            </p>
                                                        </div>
                                                        <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${st.cls}`}>
                                                            {st.label}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* TAB 4: ADMIN BILLING APPROVAL QUEUE + BANK SETTINGS + DIRECT GRANT */}
                            {activeTab === 'admin' && isRootOrAdmin && (
                                <div className="space-y-6">
                                    {/* Pending & Recent Orders Approval Queue */}
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-sm font-bold flex items-center gap-2">
                                                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                                <span>{isKa ? 'ჩარიცხვების დადასტურების რიგი (IBAN / SWIFT)' : 'Bank Transfer Approval Queue'}</span>
                                            </h3>
                                            <button
                                                type="button"
                                                onClick={refreshData}
                                                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                            >
                                                <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
                                                <span>{isKa ? 'განახლება' : 'Refresh'}</span>
                                            </button>
                                        </div>

                                        {orders.length === 0 ? (
                                            <p className="text-xs text-slate-500 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                                                {isKa ? 'ჩარიცხვების შეკვეთები ჯერ არ შემოსულა.' : 'No orders submitted yet.'}
                                            </p>
                                        ) : (
                                            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                                                {orders.slice(0, 20).map((ord) => {
                                                    const st = statusBadgeText(ord.status);
                                                    const canAct = ord.status === 'pending' || ord.status === 'awaiting_review';
                                                    return (
                                                        <div key={ord.id} className="p-3.5 flex items-center justify-between gap-3 flex-wrap">
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-bold">
                                                                    {ord.userName} ({ord.userEmail}) · <span className="font-mono text-emerald-700">{ord.referenceCode}</span>
                                                                </p>
                                                                <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                                                                    {ord.itemName} · {ord.amountGel} ₾ · {ord.isUnlimited ? '∞' : `${ord.tokensToCredit} ტოკენი`}
                                                                    {ord.targetScope === 'company' && ord.targetOrgName ? ` · 🏢 ${ord.targetOrgName}` : ''}
                                                                    {ord.companySeatUserNames?.length ? ` · ლიდერები (${ord.companySeatUserNames.length}/2): ${ord.companySeatUserNames.join(', ')}` : ''}
                                                                    {ord.transferReference ? ` · Ref: ${ord.transferReference}` : ''}
                                                                </p>
                                                            </div>
                                                            <div className="flex items-center gap-2 shrink-0">
                                                                <span className={`px-2 py-1 rounded-lg border text-[11px] font-semibold ${st.cls}`}>
                                                                    {st.label}
                                                                </span>
                                                                {canAct && (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleApproveOrder(ord)}
                                                                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                                                        >
                                                                            <Check className="w-3.5 h-3.5" />
                                                                            <span>{isKa ? 'დადასტურება' : 'Approve'}</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleRejectOrder(ord)}
                                                                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                                                            title={isKa ? 'უარყოფა' : 'Reject'}
                                                                        >
                                                                            <XCircle className="w-4 h-4" />
                                                                        </button>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>

                                    {/* Company Settlement Bank Accounts Form */}
                                    <form onSubmit={handleSaveBankSettings} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                                        <h3 className="text-sm font-bold">
                                            {isKa ? 'კომპანიის საბანკო ანგარიშები (IBAN & SWIFT)' : 'Company Settlement Bank Accounts'}
                                        </h3>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                            <label className="space-y-1">
                                                <span className="font-semibold text-slate-600 dark:text-slate-300">{isKa ? 'მიმღების დასახელება' : 'Beneficiary Name'}</span>
                                                <input
                                                    type="text"
                                                    value={bankSettings.beneficiaryName}
                                                    onChange={(e) => setBankSettings({ ...bankSettings, beneficiaryName: e.target.value })}
                                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
                                                />
                                            </label>
                                            <label className="space-y-1">
                                                <span className="font-semibold text-slate-600 dark:text-slate-300">{isKa ? 'საიდენტიფიკაციო კოდი' : 'Tax / Company ID'}</span>
                                                <input
                                                    type="text"
                                                    value={bankSettings.beneficiaryTaxId || ''}
                                                    onChange={(e) => setBankSettings({ ...bankSettings, beneficiaryTaxId: e.target.value })}
                                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-mono"
                                                />
                                            </label>
                                            <label className="space-y-1">
                                                <span className="font-semibold text-slate-600 dark:text-slate-300">TBC Bank GEL IBAN</span>
                                                <input
                                                    type="text"
                                                    placeholder="GE00TB0000000000000000"
                                                    value={bankSettings.tbcIbanGel}
                                                    onChange={(e) => setBankSettings({ ...bankSettings, tbcIbanGel: e.target.value })}
                                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-mono"
                                                />
                                            </label>
                                            <label className="space-y-1">
                                                <span className="font-semibold text-slate-600 dark:text-slate-300">Bank of Georgia (BOG) GEL IBAN</span>
                                                <input
                                                    type="text"
                                                    placeholder="GE00BG0000000000000000"
                                                    value={bankSettings.bogIbanGel}
                                                    onChange={(e) => setBankSettings({ ...bankSettings, bogIbanGel: e.target.value })}
                                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-mono"
                                                />
                                            </label>
                                            <label className="space-y-1">
                                                <span className="font-semibold text-slate-600 dark:text-slate-300">International SWIFT / BIC</span>
                                                <input
                                                    type="text"
                                                    placeholder="TBCBGE22 / BAGAGE22"
                                                    value={bankSettings.intlSwiftBic}
                                                    onChange={(e) => setBankSettings({ ...bankSettings, intlSwiftBic: e.target.value })}
                                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-mono"
                                                />
                                            </label>
                                            <label className="space-y-1">
                                                <span className="font-semibold text-slate-600 dark:text-slate-300">International IBAN</span>
                                                <input
                                                    type="text"
                                                    placeholder="GE..."
                                                    value={bankSettings.intlIban}
                                                    onChange={(e) => setBankSettings({ ...bankSettings, intlIban: e.target.value })}
                                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-mono"
                                                />
                                            </label>
                                        </div>
                                        <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                                            <span className="text-[11px] text-slate-500">
                                                {isKa
                                                    ? `ბარათის API: TBC (${providers.tbcCard ? 'აქტიური' : 'მოსამზადებელი'}) · BOG (${providers.bogCard ? 'აქტიური' : 'მოსამზადებელი'}) · Stripe (${providers.stripeIntl ? 'აქტიური' : 'მოსამზადებელი'})`
                                                    : `Card APIs: TBC (${providers.tbcCard ? 'Active' : 'Env needed'}) · BOG (${providers.bogCard ? 'Active' : 'Env needed'}) · Stripe (${providers.stripeIntl ? 'Active' : 'Env needed'})`}
                                            </span>
                                            <button
                                                type="submit"
                                                disabled={savingSettings}
                                                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                                            >
                                                {savingSettings ? '...' : (isKa ? 'რეკვიზიტების შენახვა' : 'Save Bank Details')}
                                            </button>
                                        </div>
                                    </form>

                                    {/* Direct Admin Token Grant */}
                                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                                        <h3 className="text-sm font-bold">{isKa ? 'პირდაპირი ტოკენების დარიცხვა (Admin Grant)' : 'Direct Admin Token Grant'}</h3>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                                            <select
                                                value={grantTargetUserId}
                                                onChange={(e) => setGrantTargetUserId(e.target.value)}
                                                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent"
                                            >
                                                {(allUsers.length > 0 ? allUsers : currentUser ? [currentUser] : []).map((u) => (
                                                    <option key={u.id} value={u.id}>
                                                        {u.name} ({u.email})
                                                    </option>
                                                ))}
                                            </select>
                                            <input
                                                type="number"
                                                min={1}
                                                disabled={grantIsUnlimited}
                                                value={grantAmount}
                                                onChange={(e) => setGrantAmount(Number(e.target.value))}
                                                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent font-mono"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleAdminDirectGrant}
                                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                                            >
                                                {isKa ? 'ტოკენების დარიცხვა' : 'Grant Tokens'}
                                            </button>
                                        </div>
                                        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={grantIsUnlimited}
                                                onChange={(e) => setGrantIsUnlimited(e.target.checked)}
                                            />
                                            <span>{isKa ? 'შეუზღუდავი წვდომის მინიჭება' : 'Grant Unlimited AI Access'}</span>
                                        </label>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {isKa ? 'დღიური უფასო ლიმიტი განახლდება ყოველდღე 00:00 (თბილისის დროით)' : 'Daily free allowance resets at 00:00 Asia/Tbilisi'}
                    </span>
                    <span className="font-mono">GEL (₾)</span>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default AiBalanceTopUpModal;
