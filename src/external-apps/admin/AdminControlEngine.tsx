import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Shield,
  Users,
  Building2,
  UserPlus,
  CreditCard,
  Layers,
  Clock,
  RefreshCw,
  LogOut,
  Search,
  CheckCircle2,
  Trash2,
  Crown,
  Coins,
  Percent,
  ExternalLink,
  AlertTriangle,
  Database,
  Landmark,
  Activity,
  Wrench,
  Check,
  X,
  Lock,
  Play,
  Save,
  UserCheck,
  UserX,
  Ban,
  Globe,
  KeyRound,
  Pencil,
  Package,
  Scale,
  Filter,
  Send,
  Sliders
} from 'lucide-react';
import { toast } from 'sonner';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  GoogleAuthProvider,
  type User as FirebaseAuthUser
} from 'firebase/auth';
import {
  auth,
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  orderBy,
  finalFirebaseConfig
} from '../../firebase';
import {
  COMPANY_UNLIMITED_ELIGIBLE_ROLES,
  type User,
  type Organization,
  type Membership,
  type JoinRequest,
  type BillingOrder,
  type BillingBankSettings,
  type UserRole,
  type SystemLog
} from '../../types';
import {
  listBillingOrders,
  approveBillingOrder,
  rejectBillingOrder,
  loadBillingBankSettings,
  saveBillingBankSettings
} from '../../services/billingService';
import { getEffectiveUserAiQuota } from '../../services/geminiService';
import {
  AdminModuleEditorModal,
  type AdminModuleCollectionKey
} from './AdminModuleEditorModal';
import { AdminMessagingCenter } from './AdminMessagingCenter';
import { AdminRuntimeConfigPanel } from './AdminRuntimeConfigPanel';

const ROOT_ADMIN_EMAILS = new Set([
  'giorgi.nishno@gmail.com',
  'giorgi@agrimap.pro',
  'nishno@agrimap.pro',
  'admin@agrimap.io',
  'ggwall@yandex.com',
  'magrakvelidzesopio@gmail.com'
]);

const ALL_SYSTEM_ROLES: UserRole[] = [
  'Founder',
  'Co-Founder',
  'Admin',
  'Field Manager',
  'Agronomist',
  'Accountant',
  'Employee',
  'Daily Worker',
  'Guest',
  'ROOT_SUPER_ADMIN'
];

type AdminTab = 'users' | 'companies' | 'join_requests' | 'billing' | 'modules' | 'messaging' | 'runtime_config' | 'digest';

interface DigestSnapshot {
  id: string;
  dateKeyTbilisi: string;
  generatedAt: string;
  trigger: 'scheduled_0300' | 'manual';
  serverUptimeSec: number;
  memoryRssMb: number;
  billingProviders: {
    ibanGe: boolean;
    ibanIntl: boolean;
    tbcCard: boolean;
    bogCard: boolean;
    stripeIntl: boolean;
  };
  recentEventsCount: number;
  recentEvents: Array<{ at: string; type: string; summary: string }>;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

// Safe string converter (handles undefined, null, numbers, Firestore Timestamps, arrays)
const safeStr = (val: any, fallback = ''): string => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      try {
        return val.toDate().toISOString();
      } catch {
        return fallback;
      }
    }
    if (typeof val.seconds === 'number') {
      try {
        return new Date(val.seconds * 1000).toISOString();
      } catch {
        return fallback;
      }
    }
    if (Array.isArray(val)) return val.join(', ');
  }
  return fallback;
};

const safeNum = (val: any, fallback = 0): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const isUserRootAdmin = (authUser: FirebaseAuthUser | null, userDoc: User | null): boolean => {
  if (!authUser) return false;
  const email = safeStr(authUser.email).trim().toLowerCase();
  if (ROOT_ADMIN_EMAILS.has(email) || email.endsWith('@agrimap.pro') || email.endsWith('@agrimap.io')) {
    return true;
  }
  const roles = Array.isArray(userDoc?.roles) ? userDoc.roles : [];
  return roles.some(r =>
    ['ROOT_SUPER_ADMIN', 'Super Admin', 'System Admin', 'super_admin'].includes(safeStr(r))
  );
};

const isEligibleCompanyLeaderRole = (role?: any): boolean => {
  const normalized = safeStr(role).trim().toLowerCase();
  if (!normalized) return false;
  return (
    (COMPANY_UNLIMITED_ELIGIBLE_ROLES as readonly string[]).some(
      allowed => allowed.toLowerCase() === normalized
    ) || normalized === 'founder/ceo'
  );
};

const getApiBaseUrl = (): string => {
  const envBase = (import.meta as any).env?.VITE_API_BASE_URL;
  if (typeof envBase === 'string' && envBase.trim()) {
    return envBase.trim().replace(/\/+$/, '');
  }
  return '';
};

// Always prefer fresh server docs, falling back to cached getDocs cleanly
const fetchCollectionFresh = async (qRef: any): Promise<any[]> => {
  try {
    const serverSnap = await getDocsFromServer(qRef);
    if (serverSnap && Array.isArray(serverSnap.docs) && serverSnap.docs.length > 0) {
      return serverSnap.docs.map((d: any) => ({ id: d.id, ...(d.data ? d.data() : {}) }));
    }
    const cacheSnap = await getDocs(qRef);
    return (cacheSnap?.docs || []).map((d: any) => ({ id: d.id, ...(d.data ? d.data() : {}) }));
  } catch {
    const cacheSnap = await getDocs(qRef);
    return (cacheSnap?.docs || []).map((d: any) => ({ id: d.id, ...(d.data ? d.data() : {}) }));
  }
};

export const AdminControlEngine: React.FC = () => {
  const [lang, setLang] = useState<'ka' | 'en'>(() =>
    typeof window !== 'undefined' && localStorage.getItem('agri-app-lang') === 'en' ? 'en' : 'ka'
  );
  const isKa = lang === 'ka';

  // Auth Gate State
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<FirebaseAuthUser | null>(null);
  const [adminProfile, setAdminProfile] = useState<User | null>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Navigation & Core Data (On-demand fetched — zero background listeners on main app)
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [loadingCore, setLoadingCore] = useState(false);
  const [coreLoadError, setCoreLoadError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [users, setUsers] = useState<User[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [orders, setOrders] = useState<BillingOrder[]>([]);
  const [bankSettings, setBankSettings] = useState<BillingBankSettings | null>(null);

  // In-app confirmation dialog (no window.confirm)
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Users Tab State
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'verified' | 'unverified' | 'unlimited' | 'suspended'>('all');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editUserProfileDraft, setEditUserProfileDraft] = useState<{
    name: string;
    firstName: string;
    lastName: string;
    phone: string;
    personalNumber: string;
    tier: string;
    subscriptionExpiry: string;
  }>({ name: '', firstName: '', lastName: '', phone: '', personalNumber: '', tier: 'Free', subscriptionExpiry: '' });
  const [editRolesDraft, setEditRolesDraft] = useState<UserRole[]>([]);
  const [editDiscountDraft, setEditDiscountDraft] = useState<number>(0);
  const [customTokensInput, setCustomTokensInput] = useState<string>('100');
  const [customUnlimitedDays, setCustomUnlimitedDays] = useState<string>('30');
  const [userActionBusyId, setUserActionBusyId] = useState<string | null>(null);

  // Companies Tab State
  const [companySearch, setCompanySearch] = useState('');
  const [seatManagerOrgId, setSeatManagerOrgId] = useState<string | null>(null);
  const [seatDraftIds, setSeatDraftIds] = useState<string[]>([]);
  const [seatDurationDays, setSeatDurationDays] = useState<string>('30');
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);
  const [editOrgDraft, setEditOrgDraft] = useState<Record<string, any>>({});
  const [assignOrgId, setAssignOrgId] = useState<string>('');
  const [assignUserId, setAssignUserId] = useState<string>('');
  const [assignRole, setAssignRole] = useState<UserRole>('Field Manager');
  const [companyDiscountDrafts, setCompanyDiscountDrafts] = useState<Record<string, string>>({});
  const [companyBusyId, setCompanyBusyId] = useState<string | null>(null);

  // Join Requests Tab State
  const [joinFilter, setJoinFilter] = useState<'all' | 'pending' | 'approved' | 'declined'>('pending');
  const [joinBusyId, setJoinBusyId] = useState<string | null>(null);

  // Billing Tab State
  const [orderFilter, setOrderFilter] = useState<'all' | 'awaiting_review' | 'pending' | 'paid' | 'rejected'>('all');
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);
  const [bankDraft, setBankDraft] = useState<BillingBankSettings | null>(null);
  const [savingBank, setSavingBank] = useState(false);

  // Deep Company Module Inspector State (Lazy-loaded per company & module)
  const [inspectOrgId, setInspectOrgId] = useState<string>('');
  const [inspectModule, setInspectModule] = useState<AdminModuleCollectionKey>('harvestEvents');
  const [inspectHarvestEventFilter, setInspectHarvestEventFilter] = useState<string>('');
  const [moduleDocs, setModuleDocs] = useState<any[]>([]);
  const [companyEmployeesCache, setCompanyEmployeesCache] = useState<Array<{ id: string; name?: string }>>([]);
  const [companyHarvestEventsCache, setCompanyHarvestEventsCache] = useState<Array<{ id: string; name?: string }>>([]);
  const [loadingModuleDocs, setLoadingModuleDocs] = useState(false);
  const [moduleSearch, setModuleSearch] = useState('');
  const [moduleActionBusyId, setModuleActionBusyId] = useState<string | null>(null);
  const [editingModuleDoc, setEditingModuleDoc] = useState<Record<string, any> | null>(null);

  // 03:00 Daily Digest & System Logs State
  const [digestLatest, setDigestLatest] = useState<DigestSnapshot | null>(null);
  const [digestHistory, setDigestHistory] = useState<DigestSnapshot[]>([]);
  const [loadingDigest, setLoadingDigest] = useState(false);
  const [systemLogs, setSystemLogs] = useState<SystemLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // 1. Firebase Auth & Strict Root Super Admin Check
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setAuthUser(fbUser);
      if (!fbUser) {
        setAdminProfile(null);
        setIsAuthorized(false);
        setAuthChecking(false);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', fbUser.uid));
        const profile = snap.exists() ? ({ id: snap.id, ...snap.data() } as User) : null;
        setAdminProfile(profile);
        setIsAuthorized(isUserRootAdmin(fbUser, profile));
      } catch (err) {
        console.error('[AdminEngine] Auth verification error:', err);
        setIsAuthorized(isUserRootAdmin(fbUser, null));
      } finally {
        setAuthChecking(false);
      }
    });
    return () => unsub();
  }, []);

  // 2. Bulletproof On-Demand Core Data Loader (Independent per collection — never blocks Companies!)
  const loadCoreData = useCallback(async () => {
    setLoadingCore(true);
    setCoreLoadError(null);
    const errors: string[] = [];

    try {
      const [usersRes, orgsRes, memsRes, joinsRes, ordersRes, bankRes] = await Promise.allSettled([
        fetchCollectionFresh(collection(db, 'users')),
        fetchCollectionFresh(collection(db, 'organizations')),
        fetchCollectionFresh(collection(db, 'memberships')),
        fetchCollectionFresh(collection(db, 'joinRequests')),
        listBillingOrders(undefined, true),
        loadBillingBankSettings()
      ]);

      if (usersRes.status === 'fulfilled') {
        const loadedUsers = (usersRes.value as User[]).sort((a, b) =>
          safeStr(b.createdAt).localeCompare(safeStr(a.createdAt))
        );
        setUsers(loadedUsers);
      } else {
        errors.push(`users: ${usersRes.reason?.message || 'failed'}`);
      }

      if (orgsRes.status === 'fulfilled') {
        const loadedOrgs = (orgsRes.value as Organization[]).sort((a, b) =>
          safeStr(a.name).localeCompare(safeStr(b.name))
        );
        setOrganizations(loadedOrgs);
        if (loadedOrgs.length > 0) {
          setInspectOrgId(prev => prev || loadedOrgs[0].id);
          setAssignOrgId(prev => prev || loadedOrgs[0].id);
        }
      } else {
        errors.push(`organizations: ${orgsRes.reason?.message || 'failed'}`);
      }

      if (memsRes.status === 'fulfilled') {
        setMemberships(memsRes.value as Membership[]);
      } else {
        errors.push(`memberships: ${memsRes.reason?.message || 'failed'}`);
      }

      if (joinsRes.status === 'fulfilled') {
        const loadedJoins = (joinsRes.value as JoinRequest[]).sort((a, b) =>
          safeStr(b.createdAt).localeCompare(safeStr(a.createdAt))
        );
        setJoinRequests(loadedJoins);
      }

      if (ordersRes.status === 'fulfilled') {
        setOrders(ordersRes.value);
      }

      if (bankRes.status === 'fulfilled' && bankRes.value) {
        setBankSettings(bankRes.value);
        setBankDraft(bankRes.value);
      }

      if (errors.length > 0) {
        setCoreLoadError(errors.join(' | '));
      }
      setLastSyncedAt(new Date().toLocaleTimeString());
    } catch (err: any) {
      console.error('[AdminEngine] Failed to load core data:', err);
      setCoreLoadError(err?.message || 'Load failed');
      toast.error(err?.message || (isKa ? 'მონაცემების ჩატვირთვა ვერ მოხერხდა' : 'Failed to load Firestore data'));
    } finally {
      setLoadingCore(false);
    }
  }, [isKa]);

  const fetchDigest = useCallback(async (triggerManual = false) => {
    setLoadingDigest(true);
    try {
      const apiBase = getApiBaseUrl();
      const res = await fetch(`${apiBase}${triggerManual ? '/api/admin/digest/run' : '/api/admin/digest/latest'}`, {
        method: triggerManual ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(authUser?.email ? { 'x-agrimap-user-email': authUser.email } : {})
        }
      });
      const data = await res.json();
      if (data?.ok) {
        setDigestLatest(data.latest || null);
        setDigestHistory(Array.isArray(data.history) ? data.history : []);
        if (triggerManual) {
          toast.success(isKa ? '03:00 დღიური სნეპშოტი გენერირებულია' : 'Daily audit snapshot generated');
        }
      }
    } catch (err: any) {
      console.warn('[AdminEngine] Digest fetch notice:', err?.message);
    } finally {
      setLoadingDigest(false);
    }
  }, [authUser?.email, isKa]);

  const fetchSystemLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const q = query(collection(db, 'systemLogs'), orderBy('timestamp', 'desc'), limit(80));
      const rows = await fetchCollectionFresh(q).catch(async () =>
        fetchCollectionFresh(query(collection(db, 'systemLogs'), limit(80)))
      );
      rows.sort((a, b) => safeStr(b.timestamp).localeCompare(safeStr(a.timestamp)));
      setSystemLogs(rows as SystemLog[]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load systemLogs');
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthorized) {
      loadCoreData();
      fetchDigest(false);
    }
  }, [isAuthorized]);

  // Lazy-fetch selected company module docs ONLY when viewing Modules tab
  const loadCompanyModuleDocs = useCallback(async (orgId: string, mod: AdminModuleCollectionKey) => {
    if (!orgId) {
      setModuleDocs([]);
      return;
    }
    setLoadingModuleDocs(true);
    try {
      const q = query(collection(db, mod), where('organizationId', '==', orgId), limit(250));
      const rows = await fetchCollectionFresh(q);
      rows.sort((a, b) => {
        const aTime = safeStr(a.scannedAt || a.plannedStartDate || a.date || a.createdAt || a.timestamp);
        const bTime = safeStr(b.scannedAt || b.plannedStartDate || b.date || b.createdAt || b.timestamp);
        return bTime.localeCompare(aTime);
      });
      setModuleDocs(rows);

      // Keep lightweight lookup lists for employees & harvestEvents so names resolve nicely
      if (mod === 'employees') {
        setCompanyEmployeesCache(rows.map(r => ({ id: r.id, name: r.name })));
      } else if (mod === 'harvestEvents' || mod === 'harvestEntries' || mod === 'harvestLogs' || mod === 'pallets') {
        if (mod === 'harvestEvents') {
          setCompanyHarvestEventsCache(rows.map(r => ({ id: r.id, name: r.name })));
        }
        const [emps, evs] = await Promise.all([
          fetchCollectionFresh(query(collection(db, 'employees'), where('organizationId', '==', orgId), limit(250))).catch(() => []),
          mod === 'harvestEvents'
            ? Promise.resolve(rows)
            : fetchCollectionFresh(query(collection(db, 'harvestEvents'), where('organizationId', '==', orgId), limit(150))).catch(() => [])
        ]);
        setCompanyEmployeesCache(emps.map((r: any) => ({ id: r.id, name: r.name })));
        setCompanyHarvestEventsCache(evs.map((r: any) => ({ id: r.id, name: r.name })));
      }
    } catch (err: any) {
      console.error(`[AdminEngine] Module ${mod} fetch failed:`, err);
      toast.error(err?.message || `Failed to load ${mod}`);
      setModuleDocs([]);
    } finally {
      setLoadingModuleDocs(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthorized && activeTab === 'modules' && inspectOrgId) {
      loadCompanyModuleDocs(inspectOrgId, inspectModule);
    }
  }, [isAuthorized, activeTab, inspectOrgId, inspectModule, loadCompanyModuleDocs]);

  const resolvedAdminUser = useMemo<User>(() => {
    if (adminProfile) return adminProfile;
    return {
      id: authUser?.uid || 'root_admin',
      name: authUser?.displayName || 'Root Super Admin',
      email: authUser?.email || 'giorgi.nishno@gmail.com',
      roles: ['ROOT_SUPER_ADMIN'],
      status: 'active',
      createdAt: new Date().toISOString()
    } as User;
  }, [adminProfile, authUser]);

  // Write immutable billing ledger entry
  const writeLedgerEntry = async (params: {
    userId: string;
    userEmail?: string;
    targetOrgId?: string;
    deltaTokens: number;
    balanceAfter: number;
    source: 'admin_grant' | 'admin_revoke';
    note: string;
  }) => {
    const id = `led_adm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'billing_ledger', id), {
        id,
        userId: params.userId,
        userEmail: params.userEmail || '',
        ...(params.targetOrgId ? { targetOrgId: params.targetOrgId } : {}),
        tokensDelta: params.deltaTokens,
        balanceAfter: params.balanceAfter,
        type: params.source,
        description: params.note,
        createdAt: new Date().toISOString(),
        actorId: authUser?.email || authUser?.uid || 'root_admin'
      });
    } catch (e) {
      console.warn('[AdminEngine] Ledger write warning:', e);
    }
  };

  // Sign-In Handlers
  const handleGoogleSignIn = async () => {
    setLoginBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      toast.error(err?.message || 'Google Sign-In failed');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    setLoginBusy(true);
    try {
      await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
    } catch (err: any) {
      toast.error(err?.message || 'Invalid credentials');
    } finally {
      setLoginBusy(false);
    }
  };

  // =====================================================================
  // USER ACTIONS (INCLUDING PASSWORD RESET & FULL PROFILE EDITOR)
  // =====================================================================
  const openUserEditor = (u: User) => {
    const quota = getEffectiveUserAiQuota(u);
    const discount = safeNum((u as any).discountPercent ?? quota.discountPercent ?? 0);
    setEditingUser(u);
    setEditRolesDraft(Array.isArray(u.roles) ? [...u.roles] : []);
    setEditDiscountDraft(discount);
    setEditUserProfileDraft({
      name: safeStr(u.name),
      firstName: safeStr(u.firstName || safeStr(u.name).split(' ')[0]),
      lastName: safeStr(u.lastName || safeStr(u.name).split(' ').slice(1).join(' ')),
      phone: safeStr(u.phone),
      personalNumber: safeStr(u.personalNumber),
      tier: safeStr(u.tier || 'Free'),
      subscriptionExpiry: safeStr(u.subscriptionExpiry).slice(0, 10)
    });
  };

  const updateUserRecord = async (userId: string, patch: Record<string, any>, successMsg: string) => {
    setUserActionBusyId(userId);
    try {
      await updateDoc(doc(db, 'users', userId), patch);
      setUsers(prev => prev.map(u => (u.id === userId ? { ...u, ...patch } : u)));
      if (editingUser?.id === userId) {
        setEditingUser(prev => (prev ? { ...prev, ...patch } : null));
      }
      toast.success(successMsg);
    } catch (err: any) {
      toast.error(err?.message || 'Update failed');
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleSendPasswordReset = async (target: User) => {
    const email = safeStr(target.email).trim();
    if (!email || !email.includes('@')) {
      toast.error(isKa ? 'მომხმარებელს არ აქვს მითითებული სწორი ელ-ფოსტა' : 'User has no valid email address');
      return;
    }
    setUserActionBusyId(target.id);
    try {
      await sendPasswordResetEmail(auth, email);
      toast.success(
        isKa
          ? `პაროლის შეცვლის ბმული გაიგზავნა: ${email}`
          : `Password reset email sent to ${email}`
      );
    } catch (err: any) {
      toast.error(err?.message || (isKa ? 'პაროლის ბმულის გაგზავნა ვერ მოხერხდა' : 'Failed to send password reset email'));
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleGrantTokensToUser = async (target: User, tokens: number) => {
    if (!Number.isFinite(tokens) || tokens <= 0) {
      toast.error(isKa ? 'მიუთითეთ დადებითი ტოკენების რაოდენობა' : 'Enter a positive token count');
      return;
    }
    const currentQuota = getEffectiveUserAiQuota(target);
    const nextBalance = (currentQuota.aiCreditsBalance || 0) + tokens;
    const nextQuota = { ...currentQuota, aiCreditsBalance: nextBalance };
    await updateUserRecord(
      target.id,
      { aiQuota: nextQuota },
      isKa ? `+${tokens} AI ტოკენი დაერიცხა (${target.name})` : `Granted +${tokens} AI tokens to ${target.name}`
    );
    await writeLedgerEntry({
      userId: target.id,
      userEmail: target.email,
      deltaTokens: tokens,
      balanceAfter: nextBalance,
      source: 'admin_grant',
      note: `Super Admin Engine free token grant (+${tokens})`
    });
  };

  const handleGrantPersonalUnlimited = async (target: User, days: number) => {
    const safeDays = Math.max(1, Math.min(3650, Math.round(days || 30)));
    const currentQuota = getEffectiveUserAiQuota(target);
    const renewal = new Date();
    renewal.setDate(renewal.getDate() + safeDays);
    const nextQuota = {
      ...currentQuota,
      subscriptionTier: 'personal_unlimited' as const,
      subscriptionPriceGel: 150,
      isUnlimited: true,
      subscriptionRenewalDate: renewal.toISOString(),
      companyUnlimitedOrgId: undefined,
      companyUnlimitedOrgName: undefined
    };
    await updateUserRecord(
      target.id,
      { aiQuota: JSON.parse(JSON.stringify(nextQuota)), tier: 'Enterprise', subscriptionExpiry: renewal.toISOString() },
      isKa ? `პირადი ულიმიტო (${safeDays} დღე) გააქტიურდა` : `Personal Unlimited (${safeDays}d) activated`
    );
    await writeLedgerEntry({
      userId: target.id,
      userEmail: target.email,
      deltaTokens: 0,
      balanceAfter: currentQuota.aiCreditsBalance || 0,
      source: 'admin_grant',
      note: `Super Admin Engine granted Personal Unlimited for ${safeDays} days`
    });
  };

  const handleRevokeUserAiBenefits = async (target: User, clearPaidTokens: boolean) => {
    const currentQuota = getEffectiveUserAiQuota(target);
    const removedTokens = clearPaidTokens ? (currentQuota.aiCreditsBalance || 0) : 0;
    const nextBalance = clearPaidTokens ? 0 : (currentQuota.aiCreditsBalance || 0);
    const nextQuota = {
      ...currentQuota,
      subscriptionTier: 'none' as const,
      isUnlimited: false,
      aiCreditsBalance: nextBalance
    };
    delete (nextQuota as any).subscriptionRenewalDate;
    delete (nextQuota as any).companyUnlimitedOrgId;
    delete (nextQuota as any).companyUnlimitedOrgName;

    await updateUserRecord(
      target.id,
      { aiQuota: nextQuota, tier: 'Free' },
      isKa
        ? (clearPaidTokens ? 'ულიმიტო და ფასიანი ტოკენები გაუქმდა' : 'ულიმიტო გამოწერა გაუქმდა')
        : (clearPaidTokens ? 'Unlimited & paid tokens revoked' : 'Unlimited subscription revoked')
    );
    await writeLedgerEntry({
      userId: target.id,
      userEmail: target.email,
      deltaTokens: -removedTokens,
      balanceAfter: nextBalance,
      source: 'admin_revoke',
      note: clearPaidTokens ? 'Super Admin revoked Unlimited & cleared paid tokens' : 'Super Admin revoked Unlimited plan'
    });
  };

  const handleSaveUserFullProfile = async () => {
    if (!editingUser) return;
    const clampedDiscount = Math.max(0, Math.min(100, Math.round(Number(editDiscountDraft) || 0)));
    const currentQuota = getEffectiveUserAiQuota(editingUser);
    const nextQuota = { ...currentQuota, discountPercent: clampedDiscount };
    const fullName =
      editUserProfileDraft.name.trim() ||
      `${editUserProfileDraft.firstName} ${editUserProfileDraft.lastName}`.trim() ||
      editingUser.name ||
      'User';

    const patch: Record<string, any> = {
      name: fullName,
      firstName: editUserProfileDraft.firstName.trim(),
      lastName: editUserProfileDraft.lastName.trim(),
      phone: editUserProfileDraft.phone.trim(),
      personalNumber: editUserProfileDraft.personalNumber.trim(),
      tier: editUserProfileDraft.tier,
      roles: editRolesDraft.length > 0 ? editRolesDraft : ['Guest'],
      discountPercent: clampedDiscount,
      aiQuota: nextQuota,
      updatedAt: new Date().toISOString()
    };
    if (editUserProfileDraft.subscriptionExpiry) {
      patch.subscriptionExpiry = new Date(editUserProfileDraft.subscriptionExpiry).toISOString();
    }

    await updateUserRecord(
      editingUser.id,
      patch,
      isKa ? 'მომხმარებლის მონაცემები, როლები და ფასდაკლება შენახულია!' : 'User profile, roles & discount saved!'
    );
    setEditingUser(null);
  };

  const handleDeleteUser = (target: User) => {
    setConfirmDialog({
      title: isKa ? 'მომხმარებლის წაშლა' : 'Delete User Account',
      message: isKa
        ? `დარწმუნებული ხართ, რომ გსურთ "${safeStr(target.name)}" (${safeStr(target.email)}) წაშლა Firestore-დან? ეს ქმედება შეუქცევადია.`
        : `Permanently delete "${safeStr(target.name)}" (${safeStr(target.email)}) from Firestore? This cannot be undone.`,
      confirmLabel: isKa ? 'წაშლა' : 'Delete Permanently',
      danger: true,
      onConfirm: async () => {
        await deleteDoc(doc(db, 'users', target.id));
        setUsers(prev => prev.filter(u => u.id !== target.id));
        toast.success(isKa ? 'მომხმარებელი წაიშალა' : 'User deleted');
      }
    });
  };

  // =====================================================================
  // COMPANY ACTIONS, PROFILE EDITOR & 2-SEAT UNLIMITED MANAGER
  // =====================================================================
  const updateOrgRecord = async (orgId: string, patch: Record<string, any>, successMsg: string) => {
    setCompanyBusyId(orgId);
    try {
      const cleanPatch = { ...patch, updatedAt: new Date().toISOString() };
      await updateDoc(doc(db, 'organizations', orgId), cleanPatch);
      setOrganizations(prev => prev.map(o => (o.id === orgId ? { ...o, ...cleanPatch } : o)));
      toast.success(successMsg);
    } catch (err: any) {
      toast.error(err?.message || 'Company update failed');
    } finally {
      setCompanyBusyId(null);
    }
  };

  const openCompanyProfileEditor = (org: Organization) => {
    setEditingOrg(org);
    setEditOrgDraft({
      name: safeStr(org.name),
      type: safeStr((org as any).type || 'Farm'),
      address: safeStr((org as any).address || (typeof org.location === 'string' ? org.location : '')),
      tier: safeStr((org as any).tier || 'Free'),
      price: safeNum((org as any).price, 0),
      discountPercent: safeNum((org as any).discountPercent, 0),
      isPaid: Boolean((org as any).isPaid || safeStr((org as any).subscriptionStatus).toLowerCase() === 'paid' || safeStr((org as any).subscriptionStatus).toLowerCase() === 'active'),
      status: safeStr((org as any).status || 'active'),
      subscriptionExpiry: safeStr((org as any).subscriptionExpiry).slice(0, 10),
      isDiscoverable: Boolean((org as any).isDiscoverable !== false)
    });
  };

  const handleSaveCompanyProfile = async () => {
    if (!editingOrg) return;
    const patch: Record<string, any> = {
      name: safeStr(editOrgDraft.name).trim() || editingOrg.name,
      type: safeStr(editOrgDraft.type),
      address: safeStr(editOrgDraft.address),
      tier: safeStr(editOrgDraft.tier),
      price: safeNum(editOrgDraft.price, 0),
      discountPercent: Math.max(0, Math.min(100, Math.round(safeNum(editOrgDraft.discountPercent, 0)))),
      isPaid: Boolean(editOrgDraft.isPaid),
      subscriptionStatus: editOrgDraft.isPaid ? 'Paid' : 'Free Trial',
      status: safeStr(editOrgDraft.status || 'active'),
      isDiscoverable: Boolean(editOrgDraft.isDiscoverable)
    };
    if (editOrgDraft.subscriptionExpiry) {
      patch.subscriptionExpiry = new Date(editOrgDraft.subscriptionExpiry).toISOString();
    }
    await updateOrgRecord(
      editingOrg.id,
      patch,
      isKa ? 'კომპანიის პროფილი განახლდა (ავტომატურად აისახა აპში)!' : 'Company profile updated live!'
    );
    setEditingOrg(null);
  };

  const openCompanySeatManager = (org: Organization) => {
    const existingSeats: string[] = Array.isArray((org as any).unlimitedAiSeatUserIds)
      ? (org as any).unlimitedAiSeatUserIds.filter((x: any) => typeof x === 'string')
      : users
          .filter(u => u.aiQuota?.subscriptionTier === 'company_unlimited' && u.aiQuota?.companyUnlimitedOrgId === org.id)
          .map(u => u.id);
    setSeatDraftIds(existingSeats.slice(0, 2));
    setSeatManagerOrgId(org.id);
  };

  const handleSaveCompanyUnlimitedSeats = async (org: Organization) => {
    const nextSeats = seatDraftIds.slice(0, 2);
    const days = Math.max(1, Math.min(3650, Math.round(Number(seatDurationDays) || 30)));
    const renewal = new Date();
    renewal.setDate(renewal.getDate() + days);
    const renewalIso = renewal.toISOString();

    setCompanyBusyId(org.id);
    try {
      const prevHolders = users.filter(
        u =>
          (Array.isArray((org as any).unlimitedAiSeatUserIds) && (org as any).unlimitedAiSeatUserIds.includes(u.id)) ||
          (u.aiQuota?.subscriptionTier === 'company_unlimited' && u.aiQuota?.companyUnlimitedOrgId === org.id)
      );

      for (const oldUser of prevHolders) {
        if (!nextSeats.includes(oldUser.id)) {
          const q = getEffectiveUserAiQuota(oldUser);
          const cleaned = { ...q, subscriptionTier: 'none' as const, isUnlimited: false };
          delete (cleaned as any).companyUnlimitedOrgId;
          delete (cleaned as any).companyUnlimitedOrgName;
          delete (cleaned as any).subscriptionRenewalDate;
          await updateDoc(doc(db, 'users', oldUser.id), { aiQuota: cleaned });
          setUsers(prev => prev.map(u => (u.id === oldUser.id ? { ...u, aiQuota: cleaned } : u)));
          await writeLedgerEntry({
            userId: oldUser.id,
            userEmail: oldUser.email,
            targetOrgId: org.id,
            deltaTokens: 0,
            balanceAfter: cleaned.aiCreditsBalance || 0,
            source: 'admin_revoke',
            note: `Removed from ${org.name} Company Unlimited (2-seat limit)`
          });
        }
      }

      for (const seatUid of nextSeats) {
        const target = users.find(u => u.id === seatUid);
        if (!target) continue;
        const q = getEffectiveUserAiQuota(target);
        const updatedQuota = {
          ...q,
          subscriptionTier: 'company_unlimited' as const,
          subscriptionPriceGel: 250,
          isUnlimited: true,
          subscriptionRenewalDate: renewalIso,
          companyUnlimitedOrgId: org.id,
          companyUnlimitedOrgName: org.name
        };
        await updateDoc(doc(db, 'users', target.id), { aiQuota: updatedQuota });
        setUsers(prev => prev.map(u => (u.id === target.id ? { ...u, aiQuota: updatedQuota } : u)));
        await writeLedgerEntry({
          userId: target.id,
          userEmail: target.email,
          targetOrgId: org.id,
          deltaTokens: 0,
          balanceAfter: updatedQuota.aiCreditsBalance || 0,
          source: 'admin_grant',
          note: `Assigned Company Unlimited seat (${org.name}, ${days}d)`
        });
      }

      const orgPatch = {
        unlimitedAiSeatUserIds: nextSeats,
        unlimitedAiRenewalDate: nextSeats.length > 0 ? renewalIso : null,
        isPaid: nextSeats.length > 0 ? true : Boolean((org as any).isPaid),
        subscriptionStatus: nextSeats.length > 0 ? 'Paid' : ((org as any).subscriptionStatus || 'Free Trial'),
        subscriptionExpiry: nextSeats.length > 0 ? renewalIso : ((org as any).subscriptionExpiry || null)
      };
      await updateDoc(doc(db, 'organizations', org.id), orgPatch);
      setOrganizations(prev => prev.map(o => (o.id === org.id ? ({ ...o, ...orgPatch } as any) : o)));

      toast.success(
        isKa
          ? `${org.name}: შენახულია ${nextSeats.length}/2 ხელმძღვანელის ულიმიტო სეატი`
          : `${org.name}: Saved ${nextSeats.length}/2 leadership unlimited seats`
      );
      setSeatManagerOrgId(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update company seats');
    } finally {
      setCompanyBusyId(null);
    }
  };

  const handleAssignUserToCompany = async () => {
    if (!assignOrgId || !assignUserId) {
      toast.error(isKa ? 'აირჩიეთ კომპანია და მომხმარებელი' : 'Select both a company and a user');
      return;
    }
    const u = users.find(x => x.id === assignUserId);
    const o = organizations.find(x => x.id === assignOrgId);
    if (!u || !o) return;
    setCompanyBusyId(o.id);
    try {
      const memId = `${u.id}_${o.id}`;
      const newMem: Membership = {
        id: memId,
        userId: u.id,
        organizationId: o.id,
        role: assignRole,
        permissionLevel: ['Founder', 'Co-Founder', 'Admin'].includes(assignRole) ? 'admin' : 'write',
        status: 'active',
        joinedAt: new Date().toISOString()
      };
      const empId = `emp-${u.id}-${o.id}`;
      await setDoc(doc(db, 'memberships', memId), newMem, { merge: true });
      await setDoc(
        doc(db, 'employees', empId),
        {
          id: empId,
          name: safeStr(u.name || u.email || 'Member'),
          email: safeStr(u.email),
          phone: safeStr(u.phone),
          idNumber: safeStr(u.personalNumber),
          roleId: assignRole,
          paymentType: 'hourly',
          paymentRate: 0,
          barcode: `BC-${Date.now()}`,
          employeeType: 'Permanent',
          accountType: 'Bank Account',
          status: 'active',
          joinedAt: new Date().toISOString(),
          organizationId: o.id
        },
        { merge: true }
      );
      setMemberships(prev => [...prev.filter(m => m.id !== memId), newMem]);
      toast.success(isKa ? `${u.name} დაემატა ${o.name}-ში (${assignRole})` : `Assigned ${u.name} to ${o.name} as ${assignRole}`);
    } catch (err: any) {
      toast.error(err?.message || 'Assignment failed');
    } finally {
      setCompanyBusyId(null);
    }
  };

  const handleChangeMemberRole = async (mem: Membership, nextRole: UserRole) => {
    try {
      const permissionLevel = ['Founder', 'Co-Founder', 'Admin'].includes(nextRole) ? 'admin' : 'write';
      await updateDoc(doc(db, 'memberships', mem.id), { role: nextRole, permissionLevel });
      await updateDoc(doc(db, 'employees', `emp-${mem.userId}-${mem.organizationId}`), { roleId: nextRole }).catch(() => {});
      setMemberships(prev => prev.map(m => (m.id === mem.id ? { ...m, role: nextRole, permissionLevel } : m)));
      toast.success(isKa ? `როლი შეიცვალა: ${nextRole}` : `Role updated to ${nextRole}`);
    } catch (err: any) {
      toast.error(err?.message || 'Role update failed');
    }
  };

  const handleRemoveMembership = (mem: Membership) => {
    const memberUser = users.find(u => u.id === mem.userId);
    const org = organizations.find(o => o.id === mem.organizationId);
    setConfirmDialog({
      title: isKa ? 'წევრის წაშლა კომპანიიდან' : 'Remove Member from Company',
      message: isKa
        ? `ამოშალოთ ${safeStr(memberUser?.name || mem.userId)} კომპანიიდან "${safeStr(org?.name || mem.organizationId)}"?`
        : `Remove ${safeStr(memberUser?.name || mem.userId)} from "${safeStr(org?.name || mem.organizationId)}"?`,
      confirmLabel: isKa ? 'ამოშლა' : 'Remove',
      danger: true,
      onConfirm: async () => {
        await deleteDoc(doc(db, 'memberships', mem.id));
        await deleteDoc(doc(db, 'employees', `emp-${mem.userId}-${mem.organizationId}`)).catch(() => {});
        setMemberships(prev => prev.filter(m => m.id !== mem.id));
        toast.success(isKa ? 'წევრი ამოიშალა' : 'Member removed');
      }
    });
  };

  const handleDeleteOrganization = (org: Organization) => {
    setConfirmDialog({
      title: isKa ? 'კომპანიის წაშლა' : 'Delete Company',
      message: isKa
        ? `წაიშალოს კომპანია "${safeStr(org.name)}"? ეს წაშლის კომპანიის დოკუმენტს Firestore-დან.`
        : `Permanently delete organization "${safeStr(org.name)}"?`,
      confirmLabel: isKa ? 'წაშლა' : 'Delete',
      danger: true,
      onConfirm: async () => {
        await deleteDoc(doc(db, 'organizations', org.id));
        setOrganizations(prev => prev.filter(o => o.id !== org.id));
        toast.success(isKa ? 'კომპანია წაიშალა' : 'Organization deleted');
      }
    });
  };

  // =====================================================================
  // JOIN REQUESTS ACTIONS
  // =====================================================================
  const handleApproveJoinRequest = async (req: JoinRequest) => {
    setJoinBusyId(req.id);
    try {
      const memId = `${req.userId}_${req.organizationId}`;
      const role = (req.requestedRole as UserRole) || 'Employee';
      const newMem: Membership = {
        id: memId,
        userId: req.userId,
        organizationId: req.organizationId,
        role,
        permissionLevel: ['Founder', 'Co-Founder', 'Admin'].includes(role) ? 'admin' : 'write',
        status: 'active',
        joinedAt: new Date().toISOString()
      };
      await setDoc(doc(db, 'memberships', memId), newMem, { merge: true });
      await setDoc(
        doc(db, 'employees', `emp-${req.userId}-${req.organizationId}`),
        {
          id: `emp-${req.userId}-${req.organizationId}`,
          name: safeStr(req.userName || req.userEmail || 'Member'),
          email: safeStr(req.userEmail),
          roleId: role,
          paymentType: 'hourly',
          paymentRate: 0,
          barcode: `BC-${Date.now()}`,
          employeeType: 'Permanent',
          accountType: 'Bank Account',
          status: 'active',
          joinedAt: new Date().toISOString(),
          organizationId: req.organizationId
        },
        { merge: true }
      );
      const reviewedAt = new Date().toISOString();
      const reviewedBy = authUser?.uid || 'root_admin';
      await updateDoc(doc(db, 'joinRequests', req.id), { status: 'approved', reviewedAt, reviewedBy });
      setJoinRequests(prev => prev.map(j => (j.id === req.id ? { ...j, status: 'approved', reviewedAt, reviewedBy } : j)));
      setMemberships(prev => [...prev.filter(m => m.id !== memId), newMem]);
      toast.success(isKa ? `მოთხოვნა დადასტურდა (${req.userName})` : `Join request approved (${req.userName})`);
    } catch (err: any) {
      toast.error(err?.message || 'Approval failed');
    } finally {
      setJoinBusyId(null);
    }
  };

  const handleDeclineJoinRequest = async (req: JoinRequest) => {
    setJoinBusyId(req.id);
    try {
      const reviewedAt = new Date().toISOString();
      const reviewedBy = authUser?.uid || 'root_admin';
      await updateDoc(doc(db, 'joinRequests', req.id), { status: 'declined', reviewedAt, reviewedBy });
      setJoinRequests(prev => prev.map(j => (j.id === req.id ? { ...j, status: 'declined', reviewedAt, reviewedBy } : j)));
      toast.info(isKa ? 'მოთხოვნა უარყოფილია' : 'Join request declined');
    } catch (err: any) {
      toast.error(err?.message || 'Decline failed');
    } finally {
      setJoinBusyId(null);
    }
  };

  const handleDeleteJoinRequest = (req: JoinRequest) => {
    setConfirmDialog({
      title: isKa ? 'მოთხოვნის წაშლა' : 'Delete Join Request',
      message: isKa ? `წაიშალოს ${safeStr(req.userName)}-ის მოთხოვნა?` : `Delete join request from ${safeStr(req.userName)}?`,
      confirmLabel: isKa ? 'წაშლა' : 'Delete',
      danger: true,
      onConfirm: async () => {
        await deleteDoc(doc(db, 'joinRequests', req.id));
        setJoinRequests(prev => prev.filter(j => j.id !== req.id));
        toast.success(isKa ? 'წაიშალა' : 'Deleted');
      }
    });
  };

  // =====================================================================
  // BILLING ORDERS & BANK SETTINGS ACTIONS
  // =====================================================================
  const handleApproveOrder = async (order: BillingOrder) => {
    setOrderBusyId(order.id);
    try {
      const res = await approveBillingOrder(order, resolvedAdminUser, users);
      if (res.success) {
        toast.success(
          res.alreadyPaid
            ? (isKa ? 'შეკვეთა უკვე დადასტურებულია' : 'Order was already paid')
            : (isKa ? `შეკვეთა ${order.referenceCode} დადასტურდა და ტოკენები დაირიცხა!` : `Order ${order.referenceCode} approved & credited!`)
        );
        await loadCoreData();
      } else {
        toast.error(isKa ? 'დადასტურება ვერ მოხერხდა' : 'Approval failed');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Approval failed');
    } finally {
      setOrderBusyId(null);
    }
  };

  const handleRejectOrder = async (order: BillingOrder) => {
    setOrderBusyId(order.id);
    try {
      await rejectBillingOrder(order.id, 'Rejected via Super Admin Engine', resolvedAdminUser);
      setOrders(prev => prev.map(o => (o.id === order.id ? { ...o, status: 'rejected' } : o)));
      toast.info(isKa ? 'შეკვეთა უარყოფილია' : 'Order rejected');
    } catch (err: any) {
      toast.error(err?.message || 'Reject failed');
    } finally {
      setOrderBusyId(null);
    }
  };

  const handleSaveBankSettings = async () => {
    if (!bankDraft) return;
    setSavingBank(true);
    try {
      const saved = await saveBillingBankSettings(bankDraft, resolvedAdminUser);
      setBankSettings(saved);
      setBankDraft(saved);
      toast.success(isKa ? 'საბანკო IBAN რეკვიზიტები შენახულია' : 'Company IBAN & SWIFT settings saved');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save IBAN settings');
    } finally {
      setSavingBank(false);
    }
  };

  // =====================================================================
  // DEEP MODULE INSPECTOR & LIVE RECORD EDITOR ACTIONS
  // =====================================================================
  const handleSaveModuleDoc = async (docId: string, patch: Record<string, any>) => {
    setModuleActionBusyId(docId);
    try {
      await updateDoc(doc(db, inspectModule, docId), patch);
      setModuleDocs(prev => prev.map(d => (d.id === docId ? { ...d, ...patch } : d)));
      toast.success(
        isKa
          ? 'ჩანაწერი შენახულია Firestore-ში — ავტომატურად აისახა აპში!'
          : 'Saved to Firestore — live synced to main app!'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
      throw err;
    } finally {
      setModuleActionBusyId(null);
    }
  };

  const handleDeleteModuleDoc = (docItem: any) => {
    setConfirmDialog({
      title: isKa ? 'ჩანაწერის წაშლა' : 'Delete Module Record',
      message: isKa
        ? `წაიშალოს ჩანაწერი (${safeStr(docItem.title || docItem.name || docItem.barcode || docItem.id)}) კოლექციიდან "${inspectModule}"?`
        : `Delete record (${safeStr(docItem.title || docItem.name || docItem.barcode || docItem.id)}) from "${inspectModule}"?`,
      confirmLabel: isKa ? 'წაშლა' : 'Delete',
      danger: true,
      onConfirm: async () => {
        await deleteDoc(doc(db, inspectModule, docItem.id));
        setModuleDocs(prev => prev.filter(d => d.id !== docItem.id));
        toast.success(isKa ? 'ჩანაწერი წაიშალა' : 'Record deleted');
      }
    });
  };

  // Derived Filtered Lists (100% null-safe)
  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter(u => {
      const quota = getEffectiveUserAiQuota(u);
      const roles = Array.isArray(u.roles) ? u.roles : [];
      const isVerified = Boolean(u.isVerified || (u as any).verificationStatus === 'verified' || roles.some(r => r !== 'Guest'));
      if (userFilter === 'verified' && !isVerified) return false;
      if (userFilter === 'unverified' && isVerified) return false;
      if (userFilter === 'unlimited' && !quota.isUnlimited) return false;
      if (userFilter === 'suspended' && u.status !== 'suspended') return false;
      if (!q) return true;
      return (
        safeStr(u.name).toLowerCase().includes(q) ||
        safeStr(u.email).toLowerCase().includes(q) ||
        safeStr(u.id).toLowerCase().includes(q) ||
        roles.join(' ').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userFilter]);

  const filteredOrgs = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    if (!q) return organizations;
    return organizations.filter(
      o =>
        safeStr(o.name).toLowerCase().includes(q) ||
        safeStr(o.id).toLowerCase().includes(q) ||
        safeStr((o as any).address || o.location).toLowerCase().includes(q)
    );
  }, [organizations, companySearch]);

  const filteredJoinRequests = useMemo(() => {
    return joinRequests.filter(j => joinFilter === 'all' || j.status === joinFilter);
  }, [joinRequests, joinFilter]);

  const filteredOrders = useMemo(() => {
    return orders.filter(o => orderFilter === 'all' || o.status === orderFilter);
  }, [orders, orderFilter]);

  const filteredModuleDocs = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    return moduleDocs.filter(d => {
      if (
        (inspectModule === 'harvestEntries' || inspectModule === 'harvestLogs' || inspectModule === 'pallets') &&
        inspectHarvestEventFilter &&
        d.harvestEventId !== inspectHarvestEventFilter
      ) {
        return false;
      }
      if (!q) return true;
      try {
        return JSON.stringify(d).toLowerCase().includes(q);
      } catch {
        return safeStr(d.id).toLowerCase().includes(q);
      }
    });
  }, [moduleDocs, moduleSearch, inspectModule, inspectHarvestEventFilter]);

  // Metrics
  const pendingOrdersCount = orders.filter(o => o.status === 'awaiting_review' || o.status === 'pending').length;
  const pendingJoinsCount = joinRequests.filter(j => j.status === 'pending').length;
  const unlimitedUsersCount = users.filter(u => getEffectiveUserAiQuota(u).isUnlimited).length;
  const paidOrdersTotalGel = orders.filter(o => o.status === 'paid').reduce((sum, o) => sum + safeNum(o.amountGel), 0);

  // Harvest entries summary when viewing harvestEntries
  const harvestEntriesSummary = useMemo(() => {
    if (inspectModule !== 'harvestEntries') return null;
    const totalNet = filteredModuleDocs.reduce((s, d) => s + safeNum(d.netWeightKg), 0);
    const totalGross = filteredModuleDocs.reduce((s, d) => s + safeNum(d.grossWeightKg), 0);
    const totalBoxes = filteredModuleDocs.reduce((s, d) => s + safeNum(d.boxCount, 1), 0);
    return {
      count: filteredModuleDocs.length,
      totalNet: Number(totalNet.toFixed(2)),
      totalGross: Number(totalGross.toFixed(2)),
      totalBoxes
    };
  }, [inspectModule, filteredModuleDocs]);

  // =====================================================================
  // RENDER: AUTH LOADING / LOGIN / ACCESS DENIED
  // =====================================================================
  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-400">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
          <span>{isKa ? 'ავტორიზაცია მოწმდება...' : 'Verifying Super Admin credentials...'}</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <Shield className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h1 className="text-base font-bold text-white tracking-tight">AgriMap Control Engine</h1>
                <p className="text-xs text-slate-400">Standalone Root Super Admin</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLang(l => (l === 'ka' ? 'en' : 'ka'))}
              className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              {isKa ? 'EN' : 'KA'}
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 leading-relaxed">
            {isKa
              ? 'ეს დამოუკიდებელი მართვის პანელი პირდაპირ უკავშირდება Firebase-ს და მთავარ აპლიკაციას არ ტვირთავს. შეცვლილი მონაცემები მომენტალურად აისახება AgriMap Pro-ში.'
              : 'This decoupled control engine connects directly to Firebase without adding overhead to AgriMap Pro. All edits sync live.'}
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loginBusy}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Globe className="w-4 h-4 text-emerald-600" />
            <span>{isKa ? 'შესვლა Google-ით (Root Admin)' : 'Sign in with Google (Root Admin)'}</span>
          </button>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-slate-800" />
            <span className="px-3 bg-slate-900 text-[11px] text-slate-500 uppercase tracking-wider absolute">
              {isKa ? 'ან ელ-ფოსტით' : 'or email'}
            </span>
          </div>

          <form onSubmit={handleEmailSignIn} className="space-y-3">
            <input
              type="email"
              value={loginEmail}
              onChange={e => setLoginEmail(e.target.value)}
              placeholder="giorgi.nishno@gmail.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              required
            />
            <input
              type="password"
              value={loginPassword}
              onChange={e => setLoginPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              required
            />
            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {loginBusy ? (isKa ? 'შესვლა...' : 'Signing in...') : (isKa ? 'შესვლა კონტროლ პანელში' : 'Enter Control Engine')}
            </button>
          </form>

          <div className="pt-2 flex items-center justify-between text-xs text-slate-500 border-t border-slate-800">
            <span className="font-mono truncate">{finalFirebaseConfig.projectId}</span>
            <a href="/" className="text-emerald-400 hover:underline">
              {isKa ? '← მთავარ აპში დაბრუნება' : '← Back to AgriMap'}
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-rose-500/30 rounded-2xl p-6 space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 mx-auto flex items-center justify-center">
            <Lock className="w-6 h-6 text-rose-400" />
          </div>
          <h1 className="text-lg font-bold text-white">
            {isKa ? 'წვდომა აკრძალულია' : 'Access Restricted'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            {isKa
              ? `ანგარიშს (${authUser.email}) არ აქვს ROOT_SUPER_ADMIN უფლება.`
              : `Account (${authUser.email}) does not hold ROOT_SUPER_ADMIN privileges.`}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
            >
              {isKa ? 'გასვლა' : 'Sign Out'}
            </button>
            <a href="/" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white">
              {isKa ? 'მთავარი აპლიკაცია' : 'Main App'}
            </a>
          </div>
        </div>
      </div>
    );
  }

  // =====================================================================
  // RENDER: AUTHENTICATED SUPER ADMIN CONTROL ENGINE
  // =====================================================================
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white tracking-tight truncate">
                AgriMap Control Engine
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono font-semibold text-emerald-300">
                LIVE FIRESTORE SYNC · ZERO-LOAD
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono truncate">
              {finalFirebaseConfig.projectId} · {authUser.email}
              {lastSyncedAt ? ` · synced ${lastSyncedAt}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              loadCoreData();
              if (activeTab === 'modules' && inspectOrgId) loadCompanyModuleDocs(inspectOrgId, inspectModule);
              if (activeTab === 'digest') fetchDigest(false);
            }}
            disabled={loadingCore}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCore ? 'animate-spin text-emerald-400' : 'text-slate-400'}`} />
            <span className="hidden sm:inline">{isKa ? 'განახლება' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLang(l => (l === 'ka' ? 'en' : 'ka'))}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            {isKa ? 'EN' : 'KA'}
          </button>

          <a
            href="/"
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{isKa ? 'მთავარი აპი' : 'Main App'}</span>
          </a>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 cursor-pointer"
            title={isKa ? 'გასვლა' : 'Sign Out'}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {coreLoadError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-3 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{coreLoadError}</span>
            </div>
            <button
              type="button"
              onClick={loadCoreData}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer shrink-0"
            >
              {isKa ? 'თავიდან ცდა' : 'Retry'}
            </button>
          </div>
        )}

        {/* Compact KPI Row */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-[11px] font-medium text-slate-400">{isKa ? 'მომხმარებლები' : 'Total Users'}</div>
            <div className="text-2xl font-bold text-white tabular-nums mt-0.5">{users.length}</div>
            <div className="text-[11px] text-emerald-400 tabular-nums mt-0.5">
              {unlimitedUsersCount} {isKa ? 'ულიმიტო' : 'unlimited'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-[11px] font-medium text-slate-400">{isKa ? 'კომპანიები' : 'Companies'}</div>
            <div className="text-2xl font-bold text-white tabular-nums mt-0.5">{organizations.length}</div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {memberships.length} {isKa ? 'წევრობა' : 'memberships'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-[11px] font-medium text-slate-400">{isKa ? 'მოთხოვნები' : 'Join Requests'}</div>
            <div className="text-2xl font-bold text-amber-300 tabular-nums mt-0.5">{pendingJoinsCount}</div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {joinRequests.length} {isKa ? 'სულ' : 'total'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-[11px] font-medium text-slate-400">{isKa ? 'დასადასტურებელი გადახდა' : 'Pending Payments'}</div>
            <div className="text-2xl font-bold text-indigo-300 tabular-nums mt-0.5">{pendingOrdersCount}</div>
            <div className="text-[11px] text-emerald-400 tabular-nums mt-0.5">
              {paidOrdersTotalGel.toLocaleString()} ₾ {isKa ? 'ჩარიცხული' : 'settled'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 col-span-2 md:col-span-1">
            <div className="text-[11px] font-medium text-slate-400">{isKa ? '03:00 Tbilisi რეპორტი' : '03:00 Tbilisi Digest'}</div>
            <div className="text-sm font-bold text-white tabular-nums mt-1.5">
              {digestLatest ? digestLatest.dateKeyTbilisi : '—'}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {digestLatest ? `RAM ${digestLatest.memoryRssMb} MB · ${digestLatest.recentEventsCount} events` : 'Standby'}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-900 border border-slate-800">
          {[
            { id: 'users' as AdminTab, label: isKa ? 'მომხმარებლები & AI' : 'Users & AI', icon: Users, badge: users.length },
            { id: 'companies' as AdminTab, label: isKa ? 'კომპანიები & 2-სეატი' : 'Companies & 2-Seat', icon: Building2, badge: organizations.length },
            { id: 'modules' as AdminTab, label: isKa ? 'კრეფა & მოდულების რედაქტორი' : 'Harvest & Modules Editor', icon: Layers },
            { id: 'join_requests' as AdminTab, label: isKa ? 'მოთხოვნები' : 'Join Requests', icon: UserPlus, badge: pendingJoinsCount, highlight: pendingJoinsCount > 0 },
            { id: 'billing' as AdminTab, label: isKa ? 'გადახდები & IBAN' : 'Billing & IBAN', icon: CreditCard, badge: pendingOrdersCount, highlight: pendingOrdersCount > 0 },
            { id: 'messaging' as AdminTab, label: 'WhatsApp & Telegram', icon: Send },
            { id: 'runtime_config' as AdminTab, label: isKa ? 'Live მართვა & Bridge' : 'Runtime Config & Bridges', icon: Sliders },
            { id: 'digest' as AdminTab, label: isKa ? '03:00 რეპორტი & ლოგები' : '03:00 Digest & Logs', icon: Clock }
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : tab.highlight
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* =============================================================== */}
        {/* TAB 1: USERS, PASSWORD RESET, PROFILE & AI PACKAGES             */}
        {/* =============================================================== */}
        {activeTab === 'users' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  placeholder={isKa ? 'ძებნა სახელით, ელ-ფოსტით, როლით...' : 'Search by name, email, role, UID...'}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'verified', 'unverified', 'unlimited', 'suspended'] as const).map(f => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setUserFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      userFilter === f
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {f === 'all' ? (isKa ? 'ყველა' : 'All') :
                     f === 'verified' ? (isKa ? 'ვერიფიცირებული' : 'Verified') :
                     f === 'unverified' ? (isKa ? 'არავერიფიცირებული' : 'Unverified') :
                     f === 'unlimited' ? (isKa ? 'ულიმიტო AI' : 'Unlimited AI') :
                     (isKa ? 'დაბლოკილი' : 'Suspended')}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[960px]">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">{isKa ? 'მომხმარებელი' : 'User'}</th>
                    <th className="py-3 px-3">{isKa ? 'როლები & სტატუსი' : 'Roles & Status'}</th>
                    <th className="py-3 px-3">{isKa ? 'AI ტოკენები / გეგმა' : 'AI Tokens / Plan'}</th>
                    <th className="py-3 px-3">{isKa ? 'ფასდაკლება' : 'Discount'}</th>
                    <th className="py-3 px-4 text-right">{isKa ? 'ქმედებები' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {filteredUsers.map(u => {
                    const quota = getEffectiveUserAiQuota(u);
                    const roles = Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : ['Guest'];
                    const isVerified = Boolean(u.isVerified || (u as any).verificationStatus === 'verified');
                    const isSuspended = u.status === 'suspended';
                    const discount = safeNum((u as any).discountPercent ?? quota.discountPercent ?? 0);
                    const busy = userActionBusyId === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-800/35">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{safeStr(u.name, 'Unnamed User')}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{safeStr(u.email || u.id)}</div>
                          {(u.phone || u.personalNumber) && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              {u.phone ? `📞 ${u.phone}` : ''} {u.personalNumber ? `· ID: ${u.personalNumber}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1 mb-1">
                            {roles.map(r => (
                              <span key={safeStr(r)} className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-medium">
                                {safeStr(r)}
                              </span>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <span className={isSuspended ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                              {isSuspended ? (isKa ? 'დაბლოკილია' : 'Suspended') : (isKa ? 'აქტიური' : 'Active')}
                            </span>
                            <span className="text-slate-600">•</span>
                            <span className={isVerified ? 'text-sky-400' : 'text-amber-400'}>
                              {isVerified ? (isKa ? 'ვერიფიცირებული' : 'Verified') : (isKa ? 'არავერიფიცირებული' : 'Unverified')}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums">
                          {quota.isUnlimited ? (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
                              <Crown className="w-3 h-3" />
                              <span>
                                {quota.subscriptionTier === 'company_unlimited'
                                  ? `CO UNLIMITED (${safeStr(quota.companyUnlimitedOrgName, '2-Seat')})`
                                  : 'PERSONAL UNLIMITED'}
                              </span>
                            </div>
                          ) : (
                            <div className="text-white font-semibold">{quota.aiCreditsBalance || 0} {isKa ? 'ტოკენი' : 'tokens'}</div>
                          )}
                          {quota.subscriptionRenewalDate && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {isKa ? 'ვადა:' : 'Until:'} {safeStr(quota.subscriptionRenewalDate).slice(0, 10)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums">
                          {discount > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                              -{discount}%
                            </span>
                          ) : (
                            <span className="text-slate-500">0%</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openUserEditor(u)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-200 text-[11px] font-semibold cursor-pointer"
                            >
                              {isKa ? 'რედაქტირება / AI' : 'Edit / AI'}
                            </button>
                            <button
                              type="button"
                              disabled={busy || !u.email}
                              onClick={() => handleSendPasswordReset(u)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-amber-300 cursor-pointer disabled:opacity-40"
                              title={isKa ? 'პაროლის შეცვლის ლინკის გაგზავნა' : 'Send Password Reset Email'}
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                updateUserRecord(
                                  u.id,
                                  { isVerified: !isVerified, verificationStatus: !isVerified ? 'verified' : 'unverified' },
                                  !isVerified ? (isKa ? 'ვერიფიცირებულია' : 'Verified') : (isKa ? 'ვერიფიკაცია მოხსნილია' : 'Unverified')
                                )
                              }
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                              title={isVerified ? (isKa ? 'ვერიფიკაციის მოხსნა' : 'Unverify') : (isKa ? 'ვერიფიკაცია' : 'Verify')}
                            >
                              {isVerified ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                updateUserRecord(
                                  u.id,
                                  { status: isSuspended ? 'active' : 'suspended' },
                                  isSuspended ? (isKa ? 'გააქტიურდა' : 'Activated') : (isKa ? 'დაიბლოკა' : 'Suspended')
                                )
                              }
                              className={`p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer ${
                                isSuspended ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                              title={isSuspended ? (isKa ? 'გააქტიურება' : 'Activate') : (isKa ? 'დაბლოკვა' : 'Suspend')}
                            >
                              {isSuspended ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteUser(u)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                              title={isKa ? 'წაშლა' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-500">
                        {loadingCore
                          ? (isKa ? 'მომხმარებლები იტვირთება...' : 'Loading users...')
                          : (isKa ? 'მომხმარებლები ვერ მოიძებნა' : 'No matching users found')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 2: COMPANIES, FULL EDITOR & 2-SEAT UNLIMITED MANAGER        */}
        {/* =============================================================== */}
        {activeTab === 'companies' && (
          <section className="space-y-5">
            {/* Quick Direct Member Assignment Bar */}
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-400" />
                <span>{isKa ? 'მომხმარებლის პირდაპირი დამატება კომპანიაში (როლის მინიჭებით)' : 'Direct Assign User to Any Company'}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <select
                  value={assignOrgId}
                  onChange={e => setAssignOrgId(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="">{isKa ? 'აირჩიეთ კომპანია...' : 'Select Company...'}</option>
                  {organizations.map(o => (
                    <option key={o.id} value={o.id}>{safeStr(o.name, o.id)}</option>
                  ))}
                </select>
                <select
                  value={assignUserId}
                  onChange={e => setAssignUserId(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="">{isKa ? 'აირჩიეთ მომხმარებელი...' : 'Select User...'}</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>{safeStr(u.name, 'User')} ({safeStr(u.email || u.id).slice(0, 28)})</option>
                  ))}
                </select>
                <select
                  value={assignRole}
                  onChange={e => setAssignRole(e.target.value as UserRole)}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {ALL_SYSTEM_ROLES.filter(r => r !== 'ROOT_SUPER_ADMIN').map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAssignUserToCompany}
                  disabled={!assignOrgId || !assignUserId || companyBusyId === assignOrgId}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isKa ? 'დამატება / როლის განახლება' : 'Assign / Update Role'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={companySearch}
                  onChange={e => setCompanySearch(e.target.value)}
                  placeholder={isKa ? 'კომპანიის ძებნა სახელით ან ID-ით...' : 'Search companies by name or ID...'}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="text-xs text-slate-400 font-mono">
                {isKa ? `ნაპოვნია ${filteredOrgs.length} / ${organizations.length} კომპანია` : `Showing ${filteredOrgs.length} of ${organizations.length} companies`}
              </div>
            </div>

            {loadingCore && organizations.length === 0 ? (
              <div className="p-10 rounded-xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                <span>{isKa ? 'კომპანიები იტვირთება Firestore-დან...' : 'Loading companies from Firestore...'}</span>
              </div>
            ) : filteredOrgs.length === 0 ? (
              <div className="p-10 rounded-xl bg-slate-900 border border-slate-800 text-center space-y-3">
                <p className="text-xs text-slate-400">
                  {isKa ? 'კომპანიები ვერ მოიძებნა.' : 'No organizations found.'}
                </p>
                <button
                  type="button"
                  onClick={loadCoreData}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {isKa ? 'თავიდან ჩატვირთვა' : 'Reload Companies'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrgs.map(org => {
                  const orgMems = memberships.filter(m => m && m.organizationId === org.id);
                  const eligibleLeaders = orgMems.filter(m => isEligibleCompanyLeaderRole(m.role));
                  const activeSeatIds: string[] = Array.isArray((org as any).unlimitedAiSeatUserIds)
                    ? (org as any).unlimitedAiSeatUserIds.filter((x: any) => typeof x === 'string')
                    : users
                        .filter(u => u.aiQuota?.subscriptionTier === 'company_unlimited' && u.aiQuota?.companyUnlimitedOrgId === org.id)
                        .map(u => u.id);
                  const subStatusLower = safeStr((org as any).subscriptionStatus).toLowerCase();
                  const isPaid = Boolean((org as any).isPaid || subStatusLower === 'paid' || subStatusLower === 'active');
                  const isSuspended = safeStr((org as any).status).toLowerCase() === 'suspended';
                  const currentDiscount = safeNum((org as any).discountPercent, 0);
                  const discountInput = companyDiscountDrafts[org.id] ?? String(currentDiscount);
                  const isManagingSeats = seatManagerOrgId === org.id;
                  const orgLocStr = safeStr((org as any).address || (typeof org.location === 'string' ? org.location : ''));

                  return (
                    <div key={org.id} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-bold text-white">{safeStr(org.name, org.id)}</h3>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              isSuspended ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'
                            }`}>
                              {isSuspended ? (isKa ? 'დაბლოკილია' : 'Suspended') : (isKa ? 'აქტიური' : 'Active')}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              isPaid ? 'bg-indigo-500/20 text-indigo-200' : 'bg-slate-800 text-slate-400'
                            }`}>
                              {isPaid ? (isKa ? 'ფასიანი (Paid)' : 'Paid') : (isKa ? 'უფასო / Trial' : 'Free / Trial')}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-semibold">
                              {isKa ? `ულიმიტო სეატები: ${activeSeatIds.length}/2` : `Unlimited Seats: ${activeSeatIds.length}/2`}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1 font-mono">
                            ID: {org.id} · {orgMems.length} {isKa ? 'წევრი' : 'members'} ({eligibleLeaders.length} {isKa ? 'ხელმძღვანელი' : 'leaders'})
                            {orgLocStr ? ` · ${orgLocStr}` : ''}
                            {(org as any).subscriptionExpiry ? ` · ვადა: ${safeStr((org as any).subscriptionExpiry).slice(0, 10)}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1">
                            <Percent className="w-3 h-3 text-slate-400" />
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={discountInput}
                              onChange={e => setCompanyDiscountDrafts(prev => ({ ...prev, [org.id]: e.target.value }))}
                              className="w-12 bg-transparent text-xs text-white font-mono text-center focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateOrgRecord(
                                  org.id,
                                  { discountPercent: Math.max(0, Math.min(100, Math.round(Number(discountInput) || 0))) },
                                  isKa ? 'კომპანიის ფასდაკლება შენახულია' : 'Company discount saved'
                                )
                              }
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-emerald-300 cursor-pointer"
                            >
                              OK
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => openCompanyProfileEditor(org)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-sky-400" />
                            <span>{isKa ? 'პროფილი' : 'Edit'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openCompanySeatManager(org)}
                            className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Crown className="w-3.5 h-3.5" />
                            <span>{isKa ? '2-სეატის მართვა (250₾)' : 'Manage 2 Seats (250₾)'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              updateOrgRecord(
                                org.id,
                                { isPaid: !isPaid, subscriptionStatus: !isPaid ? 'Paid' : 'Free Trial' },
                                !isPaid ? (isKa ? 'მონიშნულია ფასიანად' : 'Marked as Paid') : (isKa ? 'გადაყვანილია Trial-ზე' : 'Switched to Trial')
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                          >
                            {isPaid ? (isKa ? 'Trial-ზე გადაყვანა' : 'Set Trial') : (isKa ? 'Paid გააქტიურება' : 'Set Paid')}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              updateOrgRecord(
                                org.id,
                                { status: isSuspended ? 'active' : 'suspended' },
                                isSuspended ? (isKa ? 'კომპანია გააქტიურდა' : 'Company activated') : (isKa ? 'კომპანია დაიბლოკა' : 'Company suspended')
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              isSuspended
                                ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-amber-600/15 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {isSuspended ? (isKa ? 'გააქტიურება' : 'Activate') : (isKa ? 'დაბლოკვა' : 'Suspend')}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setInspectOrgId(org.id);
                              setInspectModule('harvestEvents');
                              setInspectHarvestEventFilter('');
                              setActiveTab('modules');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-200 text-xs font-semibold cursor-pointer"
                          >
                            {isKa ? 'კრეფა & მოდულები' : 'Harvest & Modules'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteOrganization(org)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                            title={isKa ? 'წაშლა' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Inline 2-Seat Company Unlimited Picker */}
                      {isManagingSeats && (
                        <div className="p-4 rounded-xl bg-slate-950 border border-amber-500/30 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-amber-300">
                                {isKa
                                  ? 'კომპანიის ულიმიტო AI — მაქსიმუმ 2 ხელმძღვანელი სეატი (250 ₾ / თვე)'
                                  : 'Company Unlimited AI — Strictly Max 2 Leadership Seats (250 GEL / mo)'}
                              </div>
                              <p className="text-[11px] text-slate-400">
                                {isKa
                                  ? 'დაშვებული როლები: Founder, Co-Founder, Admin, Field Manager. არჩეულია: '
                                  : 'Allowed roles: Founder, Co-Founder, Admin, Field Manager. Selected: '}
                                <span className="font-mono font-bold text-white">{seatDraftIds.length} / 2</span>
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-slate-400">{isKa ? 'ვადა (დღე):' : 'Days:'}</span>
                              <input
                                type="number"
                                min={1}
                                max={3650}
                                value={seatDurationDays}
                                onChange={e => setSeatDurationDays(e.target.value)}
                                className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                              />
                            </div>
                          </div>

                          {eligibleLeaders.length === 0 ? (
                            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg p-3">
                              {isKa
                                ? 'ამ კომპანიაში არ არის წევრი დაშვებული ხელმძღვანელის როლით (Founder / Co-Founder / Admin / Field Manager). შეცვალეთ წევრის როლი ქვემოთ ან დაამატეთ ზედა პანელიდან.'
                                : 'No members in this company hold an eligible leadership role (Founder / Co-Founder / Admin / Field Manager). Change a member role below or assign above.'}
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {eligibleLeaders.map(mem => {
                                const uid = safeStr(mem.userId);
                                const u = users.find(x => x.id === uid);
                                const checked = seatDraftIds.includes(uid);
                                const disabled = !checked && seatDraftIds.length >= 2;
                                return (
                                  <button
                                    key={mem.id}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => {
                                      setSeatDraftIds(prev =>
                                        prev.includes(uid)
                                          ? prev.filter(id => id !== uid)
                                          : prev.length < 2
                                            ? [...prev, uid]
                                            : prev
                                      );
                                    }}
                                    className={`p-2.5 rounded-lg border text-left flex items-center justify-between transition-colors cursor-pointer disabled:opacity-40 ${
                                      checked
                                        ? 'bg-amber-500/15 border-amber-500/50 text-white'
                                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                                    }`}
                                  >
                                    <div>
                                      <div className="text-xs font-semibold">{safeStr(u?.name, uid)}</div>
                                      <div className="text-[10px] text-slate-400 font-mono">
                                        {safeStr(mem.role)} · {safeStr(u?.email)}
                                      </div>
                                    </div>
                                    <div className={`w-5 h-5 rounded flex items-center justify-center border ${
                                      checked ? 'bg-amber-500 border-amber-400 text-slate-950' : 'border-slate-700'
                                    }`}>
                                      {checked && <Check className="w-3.5 h-3.5" />}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setSeatManagerOrgId(null)}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
                            >
                              {isKa ? 'გაუქმება' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              disabled={companyBusyId === org.id}
                              onClick={() => handleSaveCompanyUnlimitedSeats(org)}
                              className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {isKa ? 'სეატების შენახვა' : 'Save Leadership Seats'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Members strip with inline role switcher */}
                      {orgMems.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800/70">
                          {orgMems.slice(0, 18).map(m => {
                            const uid = safeStr(m.userId);
                            const memberUser = users.find(u => u.id === uid);
                            const hasSeat = activeSeatIds.includes(uid);
                            return (
                              <span
                                key={m.id}
                                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] border ${
                                  hasSeat
                                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                                    : 'bg-slate-950 border-slate-800 text-slate-300'
                                }`}
                              >
                                {hasSeat && <Crown className="w-3 h-3 text-amber-400" />}
                                <span className="font-medium">{safeStr(memberUser?.name, uid.slice(0, 8) || 'user')}</span>
                                <select
                                  value={safeStr(m.role, 'Employee')}
                                  onChange={e => handleChangeMemberRole(m, e.target.value as UserRole)}
                                  className="bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-[10px] text-slate-300 cursor-pointer"
                                >
                                  {ALL_SYSTEM_ROLES.filter(r => r !== 'ROOT_SUPER_ADMIN').map(r => (
                                    <option key={r} value={r}>{r}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMembership(m)}
                                  className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                  title={isKa ? 'ამოშლა' : 'Remove'}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}
                          {orgMems.length > 18 && (
                            <span className="px-2 py-1 text-[11px] text-slate-500">+{orgMems.length - 18} more</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 3: DETAILED HARVEST & 11-MODULE LIVE EDITOR                 */}
        {/* =============================================================== */}
        {activeTab === 'modules' && (
          <section className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Wrench className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold text-white">{isKa ? 'კომპანია:' : 'Company:'}</span>
                  <select
                    value={inspectOrgId}
                    onChange={e => {
                      setInspectOrgId(e.target.value);
                      setInspectHarvestEventFilter('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-semibold"
                  >
                    {organizations.map(o => (
                      <option key={o.id} value={o.id}>{safeStr(o.name, o.id)}</option>
                    ))}
                  </select>

                  {(inspectModule === 'harvestEntries' || inspectModule === 'harvestLogs' || inspectModule === 'pallets') && (
                    <div className="flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-amber-400" />
                      <select
                        value={inspectHarvestEventFilter}
                        onChange={e => setInspectHarvestEventFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-amber-500/30 text-xs text-amber-200"
                      >
                        <option value="">{isKa ? 'ყველა კრეფის ივენთი' : 'All Harvest Events'}</option>
                        {companyHarvestEventsCache.map(ev => (
                          <option key={ev.id} value={ev.id}>{safeStr(ev.name, ev.id)}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={moduleSearch}
                      onChange={e => setModuleSearch(e.target.value)}
                      placeholder={isKa ? 'ჩანაწერის ძებნა...' : 'Filter records...'}
                      className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                    />
                  </div>
                </div>

                <div className="text-[11px] text-emerald-400 font-medium">
                  {isKa ? '⚡ ყველა რედაქტირება მომენტალურად აისახება აპში' : '⚡ All edits sync live into AgriMap'}
                </div>
              </div>

              {/* All 11 Module Collection Buttons */}
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'harvestEvents', label: isKa ? '🍇 კრეფის ივენთები' : '🍇 Harvest Events' },
                  { id: 'harvestEntries', label: isKa ? '⚖️ კრეფის ყუთები / სკანები' : '⚖️ Harvest Entries (Boxes)' },
                  { id: 'harvestLogs', label: isKa ? '📋 კრეფის ლოგები' : '📋 Harvest Logs' },
                  { id: 'pallets', label: isKa ? '📦 პალეტები' : '📦 Pallets' },
                  { id: 'employees', label: isKa ? '👥 თანამშრომლები' : '👥 Employees' },
                  { id: 'workAssignments', label: isKa ? '🛠️ სამუშაოები' : '🛠️ Work & Tasks' },
                  { id: 'inventoryItems', label: isKa ? '🏭 საწყობი' : '🏭 Inventory' },
                  { id: 'transactions', label: isKa ? '💳 ფინანსები' : '💳 Transactions' },
                  { id: 'nutritionPlans', label: isKa ? '🌱 აგრონომია' : '🌱 Agronomy' },
                  { id: 'plantationFeatures', label: isKa ? '🗺️ ნაკვეთები / რუკა' : '🗺️ Plantation Sectors' },
                  { id: 'forumPosts', label: isKa ? '💬 კომუნიკატორი' : '💬 Communicator' }
                ] as Array<{ id: AdminModuleCollectionKey; label: string }>).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setInspectModule(m.id);
                      if (m.id !== 'harvestEntries' && m.id !== 'harvestLogs' && m.id !== 'pallets') {
                        setInspectHarvestEventFilter('');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      inspectModule === m.id
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Harvest Entries Totals Strip */}
            {harvestEntriesSummary && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[11px] text-slate-400">{isKa ? 'სკანების რაოდენობა' : 'Scan Entries'}</div>
                  <div className="text-lg font-bold text-white font-mono tabular-nums">{harvestEntriesSummary.count}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[11px] text-slate-400">{isKa ? 'ჯამური ყუთები' : 'Total Boxes'}</div>
                  <div className="text-lg font-bold text-amber-300 font-mono tabular-nums">{harvestEntriesSummary.totalBoxes}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[11px] text-slate-400">{isKa ? 'ჯამური ბრუტო (კგ)' : 'Total Gross (kg)'}</div>
                  <div className="text-lg font-bold text-slate-200 font-mono tabular-nums">{harvestEntriesSummary.totalGross} kg</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-emerald-500/30">
                  <div className="text-[11px] text-emerald-300">{isKa ? 'ჯამური ნეტო (კგ)' : 'Total Net (kg)'}</div>
                  <div className="text-lg font-bold text-emerald-300 font-mono tabular-nums">{harvestEntriesSummary.totalNet} kg</div>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
              {loadingModuleDocs ? (
                <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>{isKa ? 'იტვირთება არჩეული კომპანიის ჩანაწერები...' : 'Loading selected company module on demand...'}</span>
                </div>
              ) : (
                <table className="w-full text-left border-collapse min-w-[860px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-4">{isKa ? 'ჩანაწერი / სათაური' : 'Record / Title'}</th>
                      <th className="py-3 px-3">{isKa ? 'დეტალური მონაცემები' : 'Detailed Data'}</th>
                      <th className="py-3 px-3">{isKa ? 'სტატუსი / ჯამი' : 'Status / Totals'}</th>
                      <th className="py-3 px-4 text-right">{isKa ? 'რედაქტირება / წაშლა' : 'Edit / Delete'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {filteredModuleDocs.map(item => {
                      const pickerName =
                        inspectModule === 'harvestEntries'
                          ? companyEmployeesCache.find(e => e.id === item.employeeId)?.name || safeStr(item.employeeId)
                          : '';
                      const eventName =
                        inspectModule === 'harvestEntries' || inspectModule === 'harvestLogs' || inspectModule === 'pallets'
                          ? companyHarvestEventsCache.find(e => e.id === item.harvestEventId)?.name || safeStr(item.harvestEventId).slice(0, 12)
                          : '';
                      const title =
                        inspectModule === 'harvestEntries'
                          ? `${pickerName || 'Picker'} · ${safeStr(item.variety || 'Variety')} (${safeStr(item.crateCode || item.boxId || item.id).slice(0, 18)})`
                          : safeStr(item.name || item.title || item.barcode || item.description || item.content?.slice(0, 60) || item.id);
                      const busy = moduleActionBusyId === item.id;

                      return (
                        <tr key={item.id} className="hover:bg-slate-800/35">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-white truncate max-w-sm">{title}</div>
                            <div className="text-[10px] text-slate-500 font-mono">{item.id}</div>
                          </td>
                          <td className="py-3 px-3 text-[11px] text-slate-300 font-mono">
                            {inspectModule === 'harvestEvents' && (
                              <div>
                                <div>
                                  {safeStr(item.plannedStartDate).slice(0, 10)} · {safeNum(item.totalBoxes)} {isKa ? 'ყუთი' : 'boxes'} ·{' '}
                                  <span className="text-emerald-300 font-bold">{safeNum(item.totalNetWeightKg)} kg</span>
                                  {item.totalVerifiedWeightKg ? ` (ver: ${safeNum(item.totalVerifiedWeightKg)} kg)` : ''}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {isKa ? 'მკრეფავები:' : 'Pickers:'} {Array.isArray(item.assignedPickers) ? item.assignedPickers.length : 0} ·{' '}
                                  {isKa ? 'ხარჯი:' : 'Cost:'} {safeNum(item.totalPickerCost)} ₾ ·{' '}
                                  {item.payrollApproved ? '✓ Payroll OK' : '○ Payroll Pending'}
                                </div>
                              </div>
                            )}
                            {inspectModule === 'harvestEntries' && (
                              <div>
                                <div>
                                  {isKa ? 'ბრუტო:' : 'G:'} {safeNum(item.grossWeightKg)}kg · {isKa ? 'ტარა:' : 'T:'} {safeNum(item.tareWeightKg)}kg ·{' '}
                                  <span className="text-emerald-300 font-bold">{isKa ? 'ნეტო:' : 'Net:'} {safeNum(item.netWeightKg)}kg</span>
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {eventName} · {safeNum(item.boxCount, 1)} box · {safeStr(item.scannedAt || item.timestamp).slice(0, 19).replace('T', ' ')}
                                </div>
                              </div>
                            )}
                            {inspectModule === 'harvestLogs' && (
                              <span>{safeStr(item.date).slice(0, 10)} · {safeNum(item.areaHa)} ha · {eventName}</span>
                            )}
                            {inspectModule === 'pallets' && (
                              <span>{safeStr(item.variety)} · Net {safeNum(item.netWeightKg)} kg · {eventName}</span>
                            )}
                            {inspectModule === 'employees' && (
                              <span>{safeStr(item.roleId)} · {safeStr(item.paymentType)} ({safeNum(item.paymentRate)} ₾) · {safeStr(item.phone || item.email)}</span>
                            )}
                            {inspectModule === 'workAssignments' && (
                              <span>{safeStr(item.date || item.scheduledDate).slice(0, 10)} · {safeStr(item.workType)} · {safeNum(item.totalCost ?? item.cost)} ₾</span>
                            )}
                            {inspectModule === 'inventoryItems' && (
                              <span>{safeStr(item.category)} · {safeNum(item.quantity)} {safeStr(item.unit)} · {safeNum(item.unitPrice ?? item.costPerUnit)} ₾</span>
                            )}
                            {inspectModule === 'transactions' && (
                              <span>{safeStr(item.date).slice(0, 10)} · {safeStr(item.transactionType)} · <span className="text-emerald-300 font-bold">{safeNum(item.amount)} ₾</span></span>
                            )}
                            {inspectModule === 'nutritionPlans' && (
                              <span>{safeStr(item.crop)} · {safeStr(item.stage || item.season)}</span>
                            )}
                            {inspectModule === 'plantationFeatures' && (
                              <span>{safeStr(item.type)} · {safeNum(item.areaHa ?? item.area)} ha</span>
                            )}
                            {inspectModule === 'forumPosts' && (
                              <span>{safeStr(item.authorName)} · {safeStr(item.createdAt).slice(0, 10)}</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[11px] font-mono">
                              {inspectModule === 'harvestEntries'
                                ? (item.isVerified ? 'Verified' : 'Unverified')
                                : safeStr(item.status || item.category || 'active')}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              {inspectModule === 'harvestEvents' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectHarvestEventFilter(item.id);
                                    setInspectModule('harvestEntries');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <Scale className="w-3 h-3" />
                                  <span>{isKa ? 'ყუთები' : 'Entries'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setEditingModuleDoc(item)}
                                className="px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{isKa ? 'რედაქტირება' : 'Edit'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteModuleDoc(item)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                                title={isKa ? 'წაშლა' : 'Delete'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredModuleDocs.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-slate-500">
                          {isKa ? 'ამ მოდულში ჩანაწერები არ მოიძებნა' : 'No records found for this company module'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 4: JOIN REQUESTS                                            */}
        {/* =============================================================== */}
        {activeTab === 'join_requests' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['pending', 'approved', 'declined', 'all'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setJoinFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    joinFilter === f
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {f === 'pending' ? (isKa ? 'მოლოდინში' : 'Pending') :
                   f === 'approved' ? (isKa ? 'დადასტურებული' : 'Approved') :
                   f === 'declined' ? (isKa ? 'უარყოფილი' : 'Declined') :
                   (isKa ? 'ყველა' : 'All')}
                </button>
              ))}
            </div>

            <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">{isKa ? 'მომხმარებელი' : 'Applicant'}</th>
                    <th className="py-3 px-3">{isKa ? 'კომპანია' : 'Target Company'}</th>
                    <th className="py-3 px-3">{isKa ? 'მოთხოვნილი როლი' : 'Requested Role'}</th>
                    <th className="py-3 px-3">{isKa ? 'სტატუსი' : 'Status'}</th>
                    <th className="py-3 px-4 text-right">{isKa ? 'ქმედება' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {filteredJoinRequests.map(req => {
                    const orgName = safeStr(req.organizationName) || safeStr(organizations.find(o => o.id === req.organizationId)?.name) || safeStr(req.organizationId);
                    const busy = joinBusyId === req.id;
                    return (
                      <tr key={req.id} className="hover:bg-slate-800/35">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{safeStr(req.userName)}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{safeStr(req.userEmail || req.userId)}</div>
                          {req.message && <div className="text-[11px] text-slate-400 mt-0.5 italic">"{safeStr(req.message)}"</div>}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-200">{orgName}</td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[11px]">
                            {safeStr(req.requestedRole, 'Employee')}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            req.status === 'pending' ? 'bg-amber-500/15 text-amber-300' :
                            req.status === 'approved' ? 'bg-emerald-500/15 text-emerald-300' :
                            'bg-rose-500/15 text-rose-300'
                          }`}>
                            {safeStr(req.status)}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {req.status !== 'approved' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleApproveJoinRequest(req)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {isKa ? 'დადასტურება' : 'Approve'}
                              </button>
                            )}
                            {req.status === 'pending' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeclineJoinRequest(req)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {isKa ? 'უარყოფა' : 'Decline'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteJoinRequest(req)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredJoinRequests.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-500">
                        {isKa ? 'მოთხოვნები არ არის' : 'No join requests in this filter'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 5: GEL BILLING ORDERS & BANK IBAN SETTINGS                  */}
        {/* =============================================================== */}
        {activeTab === 'billing' && (
          <section className="space-y-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-emerald-400" />
                  <span>{isKa ? 'GEL გადახდის შეკვეთები (პირადი & კომპანიის 2-სეატი)' : 'GEL Billing Orders Queue'}</span>
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'awaiting_review', 'pending', 'paid', 'rejected'] as const).map(f => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setOrderFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        orderFilter === f
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[860px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-4">{isKa ? 'კოდი / თარიღი' : 'Code / Date'}</th>
                      <th className="py-3 px-3">{isKa ? 'მყიდველი' : 'Buyer'}</th>
                      <th className="py-3 px-3">{isKa ? 'პაკეტი & სამიზნე (სეატები)' : 'Item & Target (Seats)'}</th>
                      <th className="py-3 px-3">{isKa ? 'თანხა' : 'Amount'}</th>
                      <th className="py-3 px-3">{isKa ? 'სტატუსი' : 'Status'}</th>
                      <th className="py-3 px-4 text-right">{isKa ? 'ქმედება' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {filteredOrders.map(ord => {
                      const busy = orderBusyId === ord.id;
                      const isCompany = ord.targetScope === 'company' || ord.itemId === 'sub_company_unlimited_250';
                      return (
                        <tr key={ord.id} className="hover:bg-slate-800/35">
                          <td className="py-3 px-4 font-mono">
                            <div className="font-bold text-white">{safeStr(ord.referenceCode)}</div>
                            <div className="text-[10px] text-slate-400">{safeStr(ord.createdAt).slice(0, 16).replace('T', ' ')}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-white">{safeStr(ord.userName)}</div>
                            <div className="text-[10px] text-slate-400 font-mono">{safeStr(ord.userEmail)}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-200">{safeStr(ord.itemName)}</div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {isCompany
                                ? `🏢 ${safeStr(ord.targetOrgName || ord.targetOrgId, 'Company')} · ${
                                    (ord.companySeatUserNames || []).join(', ') || `${(ord.companySeatUserIds || []).length}/2 seats`
                                  }`
                                : `👤 ${isKa ? 'პირადი ანგარიში' : 'Personal'}`}{' '}
                              · {safeStr(ord.paymentMethod)}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-emerald-300 tabular-nums">
                            {safeNum(ord.amountGel)} ₾
                          </td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              ord.status === 'paid' ? 'bg-emerald-500/15 text-emerald-300' :
                              ord.status === 'awaiting_review' ? 'bg-amber-500/20 text-amber-300' :
                              ord.status === 'rejected' ? 'bg-rose-500/15 text-rose-300' :
                              'bg-slate-800 text-slate-300'
                            }`}>
                              {safeStr(ord.status)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {(ord.status === 'pending' || ord.status === 'awaiting_review') ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleApproveOrder(ord)}
                                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {isKa ? 'დადასტურება & დარიცხვა' : 'Approve & Credit'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleRejectOrder(ord)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-300 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {isKa ? 'უარყოფა' : 'Reject'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500 font-mono">{safeStr(ord.approvedBy, '—')}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredOrders.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-500">
                          {isKa ? 'შეკვეთები არ არის' : 'No billing orders found'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {bankDraft && (
              <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-sm font-bold text-white">
                      {isKa ? 'მიმღების საბანკო IBAN & SWIFT რეკვიზიტები (TBC / BOG)' : 'Beneficiary Bank IBAN & SWIFT Settings'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={savingBank}
                    onClick={handleSaveBankSettings}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingBank ? (isKa ? 'ინახება...' : 'Saving...') : (isKa ? 'შენახვა' : 'Save IBAN Settings')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'მიმღების სახელი (შპს / ი.მ. / ფიზ. პირი)' : 'Beneficiary Name'}</span>
                    <input
                      type="text"
                      value={bankDraft.beneficiaryName || ''}
                      onChange={e => setBankDraft({ ...bankDraft, beneficiaryName: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'საიდენტიფიკაციო / პ/ნ' : 'Tax ID'}</span>
                    <input
                      type="text"
                      value={bankDraft.beneficiaryTaxId || ''}
                      onChange={e => setBankDraft({ ...bankDraft, beneficiaryTaxId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">TBC Bank IBAN (GEL)</span>
                    <input
                      type="text"
                      value={bankDraft.tbcIbanGel || ''}
                      onChange={e => setBankDraft({ ...bankDraft, tbcIbanGel: e.target.value })}
                      placeholder="GE00TB0000000000000000"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Bank of Georgia IBAN (GEL)</span>
                    <input
                      type="text"
                      value={bankDraft.bogIbanGel || ''}
                      onChange={e => setBankDraft({ ...bankDraft, bogIbanGel: e.target.value })}
                      placeholder="GE00BG0000000000000000"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">SWIFT / BIC</span>
                    <input
                      type="text"
                      value={bankDraft.intlSwiftBic || ''}
                      onChange={e => setBankDraft({ ...bankDraft, intlSwiftBic: e.target.value })}
                      placeholder="TBCBGE22 / BAGAGE22"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'საერთაშორისო IBAN (SWIFT)' : 'International IBAN'}</span>
                    <input
                      type="text"
                      value={bankDraft.intlIban || ''}
                      onChange={e => setBankDraft({ ...bankDraft, intlIban: e.target.value })}
                      placeholder="GE00TB0000000000000000"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                </div>
              </div>
            )}
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 5.5: WHATSAPP & TELEGRAM CHANNELS, GROUPS & AD CAMPAIGNS    */}
        {/* =============================================================== */}
        {activeTab === 'messaging' && (
          <AdminMessagingCenter
            users={users}
            organizations={organizations}
            adminUid={authUser?.uid || ''}
            isKa={isKa}
          />
        )}

        {/* =============================================================== */}
        {/* TAB 5.75: LIVE RUNTIME CONFIG BRIDGE & 4-ENGINE CONTROL         */}
        {/* =============================================================== */}
        {activeTab === 'runtime_config' && (
          <AdminRuntimeConfigPanel
            adminEmail={authUser?.email || 'admin'}
            isKa={isKa}
          />
        )}

        {/* =============================================================== */}
        {/* TAB 6: 03:00 DAILY DIGEST & SYSTEM LOGS                         */}
        {/* =============================================================== */}
        {activeTab === 'digest' && (
          <section className="space-y-5">
            <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-emerald-400" />
                    <span>{isKa ? 'ავტომატური 03:00 (თბილისის დროით) დღიური აუდიტ-რეპორტი' : 'Automated 03:00 AM Tbilisi Daily Audit Digest'}</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isKa
                      ? 'მუშაობს როგორც ლოკალურ სერვერზე (localhost:3000/admin.html), ისე agrimap.pro-ზე (Firebase Hosting + Cloud Run).'
                      : 'Works seamlessly on local server (localhost:3000/admin.html) and production agrimap.pro (Firebase Hosting + Cloud Run).'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loadingDigest}
                  onClick={() => fetchDigest(true)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isKa ? 'რეპორტის გენერაცია ახლავე' : 'Run 03:00 Digest Now'}</span>
                </button>
              </div>

              {digestLatest && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                    <div className="text-slate-400">{isKa ? 'ბოლო სნეპშოტი' : 'Latest Snapshot'}</div>
                    <div className="font-mono font-bold text-white">{digestLatest.dateKeyTbilisi} ({digestLatest.trigger})</div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      Uptime: {Math.floor(digestLatest.serverUptimeSec / 60)}m · RAM: {digestLatest.memoryRssMb} MB
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 md:col-span-2 space-y-2">
                    <div className="text-slate-400">{isKa ? 'გადახდის არხების მზაობა (სერვერი)' : 'Payment Gateways Readiness'}</div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'IBAN GE (TBC/BOG)', ok: digestLatest.billingProviders.ibanGe },
                        { label: 'SWIFT Intl', ok: digestLatest.billingProviders.ibanIntl },
                        { label: 'TBC Card API', ok: digestLatest.billingProviders.tbcCard },
                        { label: 'BOG Card API', ok: digestLatest.billingProviders.bogCard },
                        { label: 'Stripe Intl', ok: digestLatest.billingProviders.stripeIntl }
                      ].map(gw => (
                        <span
                          key={gw.label}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                            gw.ok
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                              : 'bg-slate-900 border-slate-700 text-slate-400'
                          }`}
                        >
                          {gw.ok ? '✓ ' : '○ '}
                          {gw.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {digestLatest && digestLatest.recentEvents.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-300">{isKa ? 'ბოლო სერვერული აუდიტ-მოვლენები' : 'Recent Server Audit Events'}</div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/70 rounded-lg bg-slate-950 border border-slate-800">
                    {digestLatest.recentEvents.map((ev, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center justify-between gap-3 text-[11px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-mono shrink-0">{ev.type}</span>
                          <span className="text-slate-200 truncate">{ev.summary}</span>
                        </div>
                        <span className="text-slate-500 font-mono shrink-0">{safeStr(ev.at).slice(0, 19).replace('T', ' ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-sky-400" />
                  <h3 className="text-sm font-bold text-white">{isKa ? 'Firestore სისტემური ლოგები (On-Demand)' : 'Firestore System Logs (On-Demand)'}</h3>
                </div>
                <button
                  type="button"
                  disabled={loadingLogs}
                  onClick={fetchSystemLogs}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5 text-sky-400" />
                  <span>{loadingLogs ? (isKa ? 'იტვირთება...' : 'Loading...') : (isKa ? 'ბოლო 80 ლოგის ჩატვირთვა' : 'Load Latest 80 Logs')}</span>
                </button>
              </div>

              {systemLogs.length > 0 ? (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-800 rounded-lg bg-slate-950 border border-slate-800 text-[11px]">
                  {systemLogs.map(log => (
                    <div key={log.id} className="px-3 py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-semibold text-white">{safeStr(log.action, 'event')}</span>
                        <span className="text-slate-400 ml-2">{safeStr(log.report || log.userName)}</span>
                      </div>
                      <span className="font-mono text-slate-500 shrink-0">{safeStr(log.timestamp).slice(0, 19).replace('T', ' ')}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-4 text-center">
                  {isKa ? 'დააჭირეთ ღილაკს Firestore ლოგების ჩასატვირთად.' : 'Click the button above to load Firestore systemLogs on demand.'}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* ================================================================= */}
      {/* FULL USER PROFILE, PASSWORD RESET & AI GRANT MODAL                */}
      {/* ================================================================= */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">{safeStr(editingUser.name, 'User')}</h3>
                <p className="text-xs text-slate-400 font-mono">{safeStr(editingUser.email || editingUser.id)}</p>
              </div>
              <div className="flex items-center gap-2">
                {editingUser.email && (
                  <button
                    type="button"
                    disabled={userActionBusyId === editingUser.id}
                    onClick={() => handleSendPasswordReset(editingUser)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isKa ? 'პაროლის შეცვლის ლინკი' : 'Send Password Reset'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Profile Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'სახელი' : 'First Name'}</span>
                <input
                  type="text"
                  value={editUserProfileDraft.firstName}
                  onChange={e => setEditUserProfileDraft(p => ({ ...p, firstName: e.target.value, name: `${e.target.value} ${p.lastName}`.trim() }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'გვარი' : 'Last Name'}</span>
                <input
                  type="text"
                  value={editUserProfileDraft.lastName}
                  onChange={e => setEditUserProfileDraft(p => ({ ...p, lastName: e.target.value, name: `${p.firstName} ${e.target.value}`.trim() }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'ტელეფონი' : 'Phone'}</span>
                <input
                  type="text"
                  value={editUserProfileDraft.phone}
                  onChange={e => setEditUserProfileDraft(p => ({ ...p, phone: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'პირადი ნომერი (პ/ნ)' : 'Personal ID'}</span>
                <input
                  type="text"
                  value={editUserProfileDraft.personalNumber}
                  onChange={e => setEditUserProfileDraft(p => ({ ...p, personalNumber: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'სატარიფო დონე' : 'Subscription Tier'}</span>
                <select
                  value={editUserProfileDraft.tier}
                  onChange={e => setEditUserProfileDraft(p => ({ ...p, tier: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  <option value="Free">Free</option>
                  <option value="Pro">Pro</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'ვადა (Valid Until)' : 'Valid Until'}</span>
                <input
                  type="date"
                  value={editUserProfileDraft.subscriptionExpiry}
                  onChange={e => setEditUserProfileDraft(p => ({ ...p, subscriptionExpiry: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </label>
            </div>

            {/* Free Token Grants & Unlimited */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Coins className="w-4 h-4" />
                <span>{isKa ? 'AI ტოკენების უფასო დარიცხვა / ულიმიტო / გაუქმება' : 'Grant Free Token Packs / Unlimited / Revoke'}</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {[25, 80, 250, 1000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    disabled={userActionBusyId === editingUser.id}
                    onClick={() => handleGrantTokensToUser(editingUser, amt)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-mono font-bold cursor-pointer"
                  >
                    +{amt} {isKa ? 'ტოკენი' : 'tokens'}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  value={customTokensInput}
                  onChange={e => setCustomTokensInput(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  disabled={userActionBusyId === editingUser.id}
                  onClick={() => handleGrantTokensToUser(editingUser, Number(customTokensInput))}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                >
                  {isKa ? 'დამატება' : 'Grant'}
                </button>
              </div>

              <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={customUnlimitedDays}
                  onChange={e => setCustomUnlimitedDays(e.target.value)}
                  className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  disabled={userActionBusyId === editingUser.id}
                  onClick={() => handleGrantPersonalUnlimited(editingUser, Number(customUnlimitedDays))}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>{isKa ? 'პირადი ულიმიტო (დღე)' : 'Personal Unlimited (days)'}</span>
                </button>
                <button
                  type="button"
                  disabled={userActionBusyId === editingUser.id}
                  onClick={() => handleRevokeUserAiBenefits(editingUser, false)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold cursor-pointer"
                >
                  {isKa ? 'ულიმიტოს გაუქმება' : 'Revoke Unlimited'}
                </button>
                <button
                  type="button"
                  disabled={userActionBusyId === editingUser.id}
                  onClick={() => handleRevokeUserAiBenefits(editingUser, true)}
                  className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-rose-200 text-xs font-semibold cursor-pointer"
                >
                  {isKa ? 'ბალანსის განულება' : 'Revoke All Paid'}
                </button>
              </div>
            </div>

            {/* Roles & Discount */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">{isKa ? 'მომხმარებლის როლები' : 'User Roles'}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">{isKa ? 'ფასდაკლება (%):' : 'Discount (%):'}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={editDiscountDraft}
                    onChange={e => setEditDiscountDraft(Number(e.target.value))}
                    className="w-20 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_SYSTEM_ROLES.map(role => {
                  const active = editRolesDraft.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() =>
                        setEditRolesDraft(prev => (prev.includes(role) ? prev.filter(r => r !== role) : [...prev, role]))
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                {isKa ? 'დახურვა' : 'Close'}
              </button>
              <button
                type="button"
                onClick={handleSaveUserFullProfile}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
              >
                {isKa ? 'შენახვა (Live Sync)' : 'Save Profile (Live Sync)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* FULL COMPANY PROFILE EDIT MODAL                                   */}
      {/* ================================================================= */}
      {editingOrg && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingOrg(null)}
        >
          <div
            className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-2xl p-5 sm:p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">{isKa ? 'კომპანიის რედაქტირება' : 'Edit Company Profile'}</h3>
                <p className="text-[11px] text-slate-400 font-mono">ID: {editingOrg.id}</p>
              </div>
              <button type="button" onClick={() => setEditingOrg(null)} className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-400">{isKa ? 'კომპანიის სახელი' : 'Company Name'}</span>
                <input
                  type="text"
                  value={editOrgDraft.name || ''}
                  onChange={e => setEditOrgDraft(p => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'ტიპი' : 'Type'}</span>
                <input
                  type="text"
                  value={editOrgDraft.type || ''}
                  onChange={e => setEditOrgDraft(p => ({ ...p, type: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'მისამართი / რეგიონი' : 'Address / Region'}</span>
                <input
                  type="text"
                  value={editOrgDraft.address || ''}
                  onChange={e => setEditOrgDraft(p => ({ ...p, address: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'გამოწერის პაკეტი' : 'Tier'}</span>
                <input
                  type="text"
                  value={editOrgDraft.tier || ''}
                  onChange={e => setEditOrgDraft(p => ({ ...p, tier: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'ფასი (₾)' : 'Price (₾)'}</span>
                <input
                  type="number"
                  value={safeNum(editOrgDraft.price)}
                  onChange={e => setEditOrgDraft(p => ({ ...p, price: safeNum(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'ფასდაკლება (%)' : 'Discount (%)'}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={safeNum(editOrgDraft.discountPercent)}
                  onChange={e => setEditOrgDraft(p => ({ ...p, discountPercent: safeNum(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{isKa ? 'გამოწერის ვადა' : 'Expiry Date'}</span>
                <input
                  type="date"
                  value={editOrgDraft.subscriptionExpiry || ''}
                  onChange={e => setEditOrgDraft(p => ({ ...p, subscriptionExpiry: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                />
              </label>
              <label className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  checked={Boolean(editOrgDraft.isPaid)}
                  onChange={e => setEditOrgDraft(p => ({ ...p, isPaid: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-500"
                />
                <span className="text-slate-200 font-semibold">{isKa ? 'ფასიანი სტატუსი (Paid)' : 'Paid Subscription'}</span>
              </label>
              <label className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  checked={Boolean(editOrgDraft.isDiscoverable)}
                  onChange={e => setEditOrgDraft(p => ({ ...p, isDiscoverable: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-500"
                />
                <span className="text-slate-200 font-semibold">{isKa ? 'ძებნადი პორტალზე' : 'Discoverable'}</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setEditingOrg(null)} className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer">
                {isKa ? 'გაუქმება' : 'Cancel'}
              </button>
              <button type="button" onClick={handleSaveCompanyProfile} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer">
                {isKa ? 'შენახვა (Live Sync)' : 'Save Company'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DETAILED HARVEST & MODULE RECORD EDITOR MODAL                     */}
      {/* ================================================================= */}
      <AdminModuleEditorModal
        isOpen={Boolean(editingModuleDoc)}
        collectionName={inspectModule}
        record={editingModuleDoc}
        employees={companyEmployeesCache}
        isKa={isKa}
        onClose={() => setEditingModuleDoc(null)}
        onSave={handleSaveModuleDoc}
      />

      {/* ================================================================= */}
      {/* IN-APP CONFIRMATION DIALOG (NO window.confirm)                    */}
      {/* ================================================================= */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !confirmBusy && setConfirmDialog(null)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                confirmDialog.danger ? 'bg-rose-500/15 text-rose-400' : 'bg-emerald-500/15 text-emerald-400'
              }`}>
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white">{confirmDialog.title}</h4>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{confirmDialog.message}</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                {isKa ? 'გაუქმება' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmDialog.onConfirm();
                    setConfirmDialog(null);
                  } catch (err: any) {
                    toast.error(err?.message || 'Action failed');
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className={`px-4 py-2 rounded-lg text-xs font-bold text-white cursor-pointer disabled:opacity-50 ${
                  confirmDialog.danger ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {confirmBusy ? '...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
