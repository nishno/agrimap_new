import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldCheck,
  GitCompare,
  Scale,
  ArrowLeft,
  RefreshCcw,
  CloudUpload,
  HardDrive,
  Trash2,
  Clock,
  Smartphone,
  User,
  Search,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Code,
  ChevronDown,
  ChevronUp,
  Globe,
  Database,
  Filter,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  SyncLogEntry,
  getDetailedSyncQueue,
  getRecentAuditHistory,
  keepSyncEntryLocallyFor30Days,
  deleteSyncLogEntries,
  db,
  getCloudDb,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  query,
  where,
  getDocs,
} from '../../firebase';
import { syncManager } from '../../services/SyncManager';
import {
  formatAuditEntryHuman,
  computeHumanDiff,
  formatGeorgianDateTime,
  getFriendlyDeviceLabel,
  runLocalCacheRetentionSweep,
  CACHE_RETENTION_DAYS,
} from '../../services/auditDiffService';
import { useLanguage } from '../../contexts/LanguageContext';
import type { HarvestEntry, HarvestEvent, Employee } from '../../types';

type AuditTab = 'journal' | 'diff' | 'harvest';

const readCachedArray = <T,>(key: string): T[] => {
  try {
    const raw = localStorage.getItem(`fb_cache_${key}`) || localStorage.getItem(`mock_${key}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const AuditJournalApp: React.FC = () => {
  const { language, setLanguage } = useLanguage();
  const isKa = language === 'ka';

  const initialTab = useMemo<AuditTab>(() => {
    if (typeof window === 'undefined') return 'journal';
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tab');
    if (t === 'diff' || t === 'harvest' || t === 'journal') return t;
    return 'journal';
  }, []);

  const [activeTab, setActiveTab] = useState<AuditTab>(initialTab);
  const [auditHistory, setAuditHistory] = useState<SyncLogEntry[]>([]);
  const [pendingQueue, setPendingQueue] = useState<SyncLogEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'local' | 'conflict' | 'synced'>('all');
  const [expandedRawId, setExpandedRawId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Visual Diff state
  const [selectedDiffId, setSelectedDiffId] = useState<string | null>(null);
  const [cloudDocCache, setCloudDocCache] = useState<Record<string, any>>({});
  const [loadingCloudId, setLoadingCloudId] = useState<string | null>(null);

  // Detailed Harvest History state (loaded on demand ONLY on /audit.html)
  const [harvestEntries, setHarvestEntries] = useState<HarvestEntry[]>([]);
  const [harvestEvents, setHarvestEvents] = useState<HarvestEvent[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoadingHarvestCloud, setIsLoadingHarvestCloud] = useState(false);
  const [harvestSearch, setHarvestSearch] = useState('');
  const [selectedEventFilter, setSelectedEventFilter] = useState<string>('all');
  const [selectedDeviceFilter, setSelectedDeviceFilter] = useState<string>('all');

  const refreshLocalQueues = useCallback(() => {
    runLocalCacheRetentionSweep();
    const queue = getDetailedSyncQueue();
    const history = getRecentAuditHistory();
    setPendingQueue([...queue].reverse());
    setAuditHistory([...history].reverse());
  }, []);

  useEffect(() => {
    refreshLocalQueues();
    const onQueueUpdate = () => refreshLocalQueues();
    window.addEventListener('agrimap-sync-queue-updated', onQueueUpdate);
    window.addEventListener('storage', onQueueUpdate);
    return () => {
      window.removeEventListener('agrimap-sync-queue-updated', onQueueUpdate);
      window.removeEventListener('storage', onQueueUpdate);
    };
  }, [refreshLocalQueues]);

  // Auto-select first pending item in Diff tab
  useEffect(() => {
    if (activeTab === 'diff' && pendingQueue.length > 0) {
      if (!selectedDiffId || !pendingQueue.some(i => i.id === selectedDiffId)) {
        setSelectedDiffId(pendingQueue[0].id);
      }
    }
  }, [activeTab, pendingQueue, selectedDiffId]);

  const selectedDiffItem = useMemo(
    () => pendingQueue.find(i => i.id === selectedDiffId) || null,
    [pendingQueue, selectedDiffId]
  );

  // Fetch Cloud snapshot for selected Diff item
  const fetchCloudSnapshot = useCallback(async (item: SyncLogEntry, forceRefresh = false) => {
    if (!item?.path) return;
    if (!forceRefresh && cloudDocCache[item.id] !== undefined) return;

    // If SyncManager already captured server snapshot during conflict check, display immediately
    if (!forceRefresh && item.conflictCloudData) {
      setCloudDocCache(prev => ({ ...prev, [item.id]: item.conflictCloudData }));
      return;
    }

    setLoadingCloudId(item.id);
    try {
      const targetDb = getCloudDb() || db;
      if (!targetDb || !navigator.onLine) {
        setCloudDocCache(prev => ({
          ...prev,
          [item.id]: { _notFound: true, _offline: true },
        }));
        return;
      }
      const parts = item.path.split('/');
      if (parts.length < 2) {
        setCloudDocCache(prev => ({ ...prev, [item.id]: { _notFound: true } }));
        return;
      }
      const ref = doc(targetDb, parts[0], parts[1]);
      let snap: any = null;
      try {
        snap = await getDocFromServer(ref);
      } catch {
        snap = await getDoc(ref);
      }
      if (snap && snap.exists()) {
        setCloudDocCache(prev => ({ ...prev, [item.id]: snap.data() }));
      } else {
        setCloudDocCache(prev => ({ ...prev, [item.id]: { _notFound: true } }));
      }
    } catch {
      setCloudDocCache(prev => ({ ...prev, [item.id]: { _notFound: true } }));
    } finally {
      setLoadingCloudId(null);
    }
  }, [cloudDocCache]);

  useEffect(() => {
    if (activeTab === 'diff' && selectedDiffItem) {
      fetchCloudSnapshot(selectedDiffItem);
    }
  }, [activeTab, selectedDiffItem, fetchCloudSnapshot]);

  // Load Harvest History (local cache first, then optional live Firestore refresh)
  const loadHarvestHistory = useCallback(async (fetchCloud = false) => {
    const localEntries = readCachedArray<HarvestEntry>('harvestEntries');
    const localEvents = readCachedArray<HarvestEvent>('harvestEvents');
    const localEmployees = readCachedArray<Employee>('employees');

    setHarvestEntries(localEntries);
    setHarvestEvents(localEvents);
    setEmployees(localEmployees);

    if (!fetchCloud || !navigator.onLine) return;

    const targetDb = getCloudDb() || db;
    if (!targetDb) return;

    setIsLoadingHarvestCloud(true);
    try {
      const activeOrgId = localStorage.getItem('agri-planter-active-org') || '';
      const hasOrgScope = Boolean(activeOrgId && activeOrgId !== 'ALL');

      const entriesQuery = hasOrgScope
        ? query(collection(targetDb, 'harvestEntries'), where('organizationId', '==', activeOrgId))
        : collection(targetDb, 'harvestEntries');
      const eventsQuery = hasOrgScope
        ? query(collection(targetDb, 'harvestEvents'), where('organizationId', '==', activeOrgId))
        : collection(targetDb, 'harvestEvents');

      const [entriesSnap, eventsSnap] = await Promise.all([
        getDocs(entriesQuery),
        getDocs(eventsQuery),
      ]);

      const mergedEntries = new Map<string, HarvestEntry>();
      entriesSnap.forEach(d => mergedEntries.set(d.id, { ...(d.data() as any), id: d.id }));
      // Keep local-only unsynced harvest entries visible too
      localEntries.forEach(le => {
        if (le?.id && !mergedEntries.has(le.id)) mergedEntries.set(le.id, le);
      });

      const mergedEvents = new Map<string, HarvestEvent>();
      eventsSnap.forEach(d => mergedEvents.set(d.id, { ...(d.data() as any), id: d.id }));
      localEvents.forEach(ev => {
        if (ev?.id && !mergedEvents.has(ev.id)) mergedEvents.set(ev.id, ev);
      });

      setHarvestEntries(Array.from(mergedEntries.values()));
      setHarvestEvents(Array.from(mergedEvents.values()));
    } catch (err) {
      console.warn('[AuditJournal] Cloud harvest history load fallback to local cache:', err);
    } finally {
      setIsLoadingHarvestCloud(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'harvest') {
      loadHarvestHistory(true);
    }
  }, [activeTab, loadHarvestHistory]);

  // Actions for the 3 mandatory buttons on every Diff/Audit entry
  const handleOverwriteCloud = async (item: SyncLogEntry) => {
    setBusyItemId(item.id);
    try {
      const ok = await syncManager.pushAllToCloud({
        includeErrored: true,
        forceOnline: true,
        forceOverwriteIds: [item.id],
        silent: false,
      });
      refreshLocalQueues();
      if (ok) {
        toast.success(
          isKa
            ? 'მონაცემი გადაიწერა ღრუბელზე და ლოკალური ქეშიდან გასუფთავდა'
            : 'Uploaded to Cloud and purged from local pending cache'
        );
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const handleKeepLocal30Days = (item: SyncLogEntry) => {
    keepSyncEntryLocallyFor30Days(item.id);
    runLocalCacheRetentionSweep();
    refreshLocalQueues();
    toast.info(
      isKa
        ? `ჩანაწერი დროებით დატოვებულია ლოკალურ მოწყობილობაზე (${CACHE_RETENTION_DAYS} დღით). შეტყობინება დაემატა ზარში.`
        : `Kept locally for ${CACHE_RETENTION_DAYS} days. Notice added to Notification Bell.`
    );
  };

  const handleDeleteLocalEntry = (id: string) => {
    deleteSyncLogEntries([id]);
    setConfirmDeleteId(null);
    refreshLocalQueues();
    toast.success(isKa ? 'ჩანაწერი წაიშალა ლოკალური ქეშიდან' : 'Removed from local cache');
  };

  const handleSyncAll = async () => {
    setIsSyncingAll(true);
    try {
      await syncManager.pushAllToCloud({ includeErrored: true, forceOnline: true });
      refreshLocalQueues();
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleRunCleanup = () => {
    const res = runLocalCacheRetentionSweep();
    refreshLocalQueues();
    toast.success(
      isKa
        ? `ქეშის შემოწმება დასრულდა — წაიშალა ${res.purgedCount}, 30-დღიან ლოკალურ ქეშშია ${res.retainedCount}, გადასამოწმებელია ${res.conflictCount}`
        : `Cache sweep done — purged ${res.purgedCount}, retained ${res.retainedCount}, conflicts ${res.conflictCount}`
    );
  };

  // Filtered audit journal cards
  const filteredAuditItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditHistory
      .map(item => ({ item, summary: formatAuditEntryHuman(item, isKa) }))
      .filter(({ item, summary }) => {
        if (statusFilter === 'local' && item.status !== 'pending' && item.status !== 'local_synced') return false;
        if (statusFilter === 'conflict' && item.status !== 'conflict' && item.status !== 'error') return false;
        if (statusFilter === 'synced' && item.status !== 'cloud_synced') return false;
        if (!q) return true;
        return (
          summary.headline.toLowerCase().includes(q) ||
          summary.sentence.toLowerCase().includes(q) ||
          summary.authorName.toLowerCase().includes(q) ||
          summary.deviceLabel.toLowerCase().includes(q) ||
          summary.moduleName.toLowerCase().includes(q)
        );
      });
  }, [auditHistory, isKa, searchQuery, statusFilter]);

  // Harvest history maps & filters
  const eventMap = useMemo(() => new Map(harvestEvents.map(e => [e.id, e])), [harvestEvents]);
  const employeeMap = useMemo(() => new Map(employees.map(e => [e.id, e])), [employees]);
  const pendingHarvestIdSet = useMemo(() => {
    const s = new Set<string>();
    pendingQueue.forEach(item => {
      if (item.path.startsWith('harvestEntries/')) {
        const docId = item.path.split('/')[1];
        if (docId) s.add(docId);
      }
    });
    return s;
  }, [pendingQueue]);

  const harvestDevices = useMemo(() => {
    const set = new Set<string>();
    harvestEntries.forEach(entry => {
      const label = entry.deviceName || (entry.deviceId ? getFriendlyDeviceLabel('', entry.deviceId) : '');
      if (label) set.add(label);
    });
    return Array.from(set).sort();
  }, [harvestEntries]);

  const filteredHarvestEntries = useMemo(() => {
    const q = harvestSearch.trim().toLowerCase();
    return harvestEntries
      .filter(e => !(e as any).isDeleted)
      .filter(entry => {
        if (selectedEventFilter !== 'all' && entry.harvestEventId !== selectedEventFilter) return false;
        const devLabel = entry.deviceName || (entry.deviceId ? getFriendlyDeviceLabel('', entry.deviceId) : '');
        if (selectedDeviceFilter !== 'all' && devLabel !== selectedDeviceFilter) return false;
        if (!q) return true;
        const evName = eventMap.get(entry.harvestEventId)?.name || '';
        const pickerName = employeeMap.get(entry.employeeId)?.name || (entry as any).pickerName || '';
        const enteredBy = entry.scannedByUserName || entry.scannedBy || entry.enteredByUserId || '';
        return (
          evName.toLowerCase().includes(q) ||
          pickerName.toLowerCase().includes(q) ||
          enteredBy.toLowerCase().includes(q) ||
          devLabel.toLowerCase().includes(q) ||
          String(entry.crateCode || '').toLowerCase().includes(q) ||
          String(entry.variety || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ta = new Date(a.scannedAt || a.timestamp || 0).getTime();
        const tb = new Date(b.scannedAt || b.timestamp || 0).getTime();
        return tb - ta;
      });
  }, [harvestEntries, selectedEventFilter, selectedDeviceFilter, harvestSearch, eventMap, employeeMap]);

  const conflictCount = pendingQueue.filter(i => i.status === 'conflict' || i.status === 'error').length;
  const retained30Count = pendingQueue.filter(i => i.status === 'local_synced').length;

  const selectedDiffReport = useMemo(() => {
    if (!selectedDiffItem) return null;
    const summary = formatAuditEntryHuman(selectedDiffItem, isKa);
    const cloudData = cloudDocCache[selectedDiffItem.id] ?? selectedDiffItem.conflictCloudData ?? null;
    return {
      summary,
      diff: computeHumanDiff(selectedDiffItem.data, cloudData, isKa, summary.headline),
    };
  }, [selectedDiffItem, cloudDocCache, isKa]);

  const renderToneBadge = (tone: 'emerald' | 'amber' | 'rose' | 'indigo', label: string) => {
    const styles = {
      emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      rose: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      indigo: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black border ${styles[tone]}`}>
        {label}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 md:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <a
              href="/"
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all flex items-center gap-2 text-xs font-bold"
              title={isKa ? 'მთავარ აპლიკაციაში დაბრუნება' : 'Back to AgriMap Pro'}
            >
              <ArrowLeft size={16} />
              <span className="hidden sm:inline">{isKa ? 'მთავარზე' : 'Main App'}</span>
            </a>
            <div className="p-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h1 className="text-lg md:text-xl font-black tracking-tight text-white">
                {isKa ? 'სისტემური აუდიტის ჟურნალი და კრეფის ისტორია' : 'System Audit Journal & Harvest History'}
              </h1>
              <p className="text-xs text-slate-400 font-medium">
                {isKa
                  ? 'დამოუკიდებელი მსუბუქი მოდული (/audit.html) — ტაბლეტის მთავარ აპლიკაციას არ ტვირთავს'
                  : 'Standalone lightweight console (/audit.html) — keeps main tablet app fast'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setLanguage(isKa ? 'en' : 'ka')}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-black text-slate-200 transition-all"
            >
              {isKa ? 'ENG' : 'ქარ'}
            </button>

            <button
              onClick={handleRunCleanup}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition-all"
            >
              <Sparkles size={14} className="text-amber-400" />
              {isKa ? '30-დღიანი ქეშის წმენდა' : 'Run 30d Cache Cleanup'}
            </button>

            <button
              onClick={handleSyncAll}
              disabled={isSyncingAll}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-emerald-950/50 transition-all"
            >
              <CloudUpload size={15} className={isSyncingAll ? 'animate-bounce' : ''} />
              {isSyncingAll
                ? (isKa ? 'მიმდინარეობს...' : 'Syncing...')
                : (isKa ? 'ღრუბელთან სინქრონიზაცია' : 'Sync with Cloud')}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 py-6 space-y-6">
        {/* KPI Overview Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
              <span>{isKa ? 'აუდიტის ჩანაწერები' : 'Audit Entries'}</span>
              <Database size={15} className="text-indigo-400" />
            </div>
            <p className="text-2xl font-black text-white">{auditHistory.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">{isKa ? 'ადამიანურ ენაზე ფორმატირებული' : 'Human-readable records'}</p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
              <span>{isKa ? 'Local vs Cloud Diff' : 'Pending / Diff'}</span>
              <GitCompare size={15} className={pendingQueue.length > 0 ? 'text-amber-400' : 'text-emerald-400'} />
            </div>
            <p className="text-2xl font-black text-white">{pendingQueue.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {conflictCount > 0
                ? (isKa ? `${conflictCount} საჭიროებს გადამოწმებას` : `${conflictCount} need review`)
                : (isKa ? 'ყველა გასუფთავებულია' : 'All clean')}
            </p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
              <span>{isKa ? '30-დღიანი ლოკალური ქეში' : '30-Day Retained'}</span>
              <HardDrive size={15} className="text-sky-400" />
            </div>
            <p className="text-2xl font-black text-white">{retained30Count}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isKa ? 'ავტო-წმენდა 30 დღეში' : 'Auto-purged after 30 days'}
            </p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
              <span>{isKa ? 'მიმდინარე მოწყობილობა' : 'This Device'}</span>
              <Smartphone size={15} className="text-emerald-400" />
            </div>
            <p className="text-sm font-black text-emerald-300 truncate mt-1">{getFriendlyDeviceLabel()}</p>
            <p className="text-[11px] text-slate-400 mt-1">
              {navigator.onLine ? (isKa ? 'ონლაინ კავშირი' : 'Online') : (isKa ? 'ოფლაინ რეჟიმი' : 'Offline')}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
          <button
            onClick={() => setActiveTab('journal')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              activeTab === 'journal'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950/50'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <ShieldCheck size={15} />
            {isKa ? 'სისტემური აუდიტის ჟურნალი' : 'Audit Journal'}
            <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-[10px]">{auditHistory.length}</span>
          </button>

          <button
            onClick={() => setActiveTab('diff')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              activeTab === 'diff'
                ? 'bg-amber-600 text-white shadow-lg shadow-amber-950/50'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <GitCompare size={15} />
            {isKa ? 'Local vs Cloud Diff (შედარება)' : 'Local vs Cloud Diff'}
            {pendingQueue.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px]">{pendingQueue.length}</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('harvest')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              activeTab === 'harvest'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/50'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Scale size={15} />
            {isKa ? 'კრეფის დეტალური ისტორია' : 'Detailed Harvest History'}
          </button>
        </div>

        {/* TAB 1: HUMAN-READABLE AUDIT JOURNAL */}
        {activeTab === 'journal' && (
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center bg-slate-900/70 p-4 rounded-2xl border border-slate-800">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={isKa ? 'ძებნა ავტორით, მუშით, სექტორით, მოწყობილობით...' : 'Search by author, worker, sector, device...'}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs font-medium text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', ka: 'ყველა', en: 'All' },
                  { id: 'local', ka: 'ლოკალურად', en: 'Local Only' },
                  { id: 'conflict', ka: 'კონფლიქტი / შეჩერებული', en: 'Conflicts' },
                  { id: 'synced', ka: 'ღრუბელზე', en: 'Synced' },
                ].map(opt => (
                  <button
                    key={opt.id}
                    onClick={() => setStatusFilter(opt.id as any)}
                    className={`px-3 py-2 rounded-xl text-[11px] font-bold transition-all ${
                      statusFilter === opt.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {isKa ? opt.ka : opt.en}
                  </button>
                ))}
              </div>
            </div>

            {filteredAuditItems.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-3xl py-16 text-center space-y-2">
                <CheckCircle2 size={38} className="mx-auto text-emerald-500/60" />
                <p className="text-sm font-bold text-slate-300">
                  {isKa ? 'არჩეულ ფილტრში აუდიტის ჩანაწერები არ მოიძებნა.' : 'No audit records match the current filter.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredAuditItems.map(({ item, summary }) => {
                  const isPending = item.status !== 'cloud_synced';
                  const showRaw = expandedRawId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 md:p-5 transition-all space-y-3"
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black border ${summary.badgeColor}`}>
                              {summary.badge}
                            </span>
                            {renderToneBadge(summary.statusTone, summary.statusLabel)}
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
                              <Clock size={12} /> {summary.formattedDateTime}
                            </span>
                            {summary.daysRemaining !== null && isPending && (
                              <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-bold">
                                {isKa ? `ქეშში დარჩა ${summary.daysRemaining} დღე` : `${summary.daysRemaining}d left in cache`}
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm md:text-base font-black text-white">{summary.headline}</h3>
                          <p className="text-xs md:text-sm text-slate-300 leading-relaxed">{summary.sentence}</p>
                        </div>

                        {isPending && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              onClick={() => {
                                setSelectedDiffId(item.id);
                                setActiveTab('diff');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-black flex items-center gap-1.5"
                            >
                              <GitCompare size={13} />
                              {isKa ? 'Diff შედარება' : 'Inspect Diff'}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Key Human Metrics */}
                      <div className="flex flex-wrap gap-2">
                        {summary.metrics.map((m, idx) => (
                          <div
                            key={idx}
                            className="px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-[11px]"
                          >
                            <span className="text-slate-500 font-bold mr-1.5">{m.label}:</span>
                            <span className="text-slate-200 font-bold">{m.value}</span>
                          </div>
                        ))}
                      </div>

                      {/* Action Footer for Pending/Local/Conflict Records */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                        <button
                          onClick={() => setExpandedRawId(showRaw ? null : item.id)}
                          className="text-[11px] font-bold text-slate-500 hover:text-slate-300 flex items-center gap-1"
                        >
                          <Code size={12} />
                          {showRaw ? (isKa ? 'ტექნიკური დეტალების დამალვა' : 'Hide Raw JSON') : (isKa ? 'ტექნიკური დეტალები (ადმინ)' : 'Technical JSON (Admin)')}
                          {showRaw ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>

                        {isPending && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              disabled={busyItemId === item.id}
                              onClick={() => handleOverwriteCloud(item)}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-black flex items-center gap-1.5"
                            >
                              <CloudUpload size={13} />
                              {isKa ? 'ღრუბელზე გადაწერა' : 'Overwrite Cloud'}
                            </button>

                            <button
                              onClick={() => handleKeepLocal30Days(item)}
                              className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 text-[11px] font-black flex items-center gap-1.5"
                            >
                              <HardDrive size={13} />
                              {isKa ? 'ლოკალურზე დატოვება (30 დღე)' : 'Keep Locally (30d)'}
                            </button>

                            {confirmDeleteId === item.id ? (
                              <div className="flex items-center gap-1.5 bg-rose-950/70 border border-rose-500/40 px-2.5 py-1 rounded-xl">
                                <span className="text-[10px] font-bold text-rose-200">{isKa ? 'დარწმუნებული ხართ?' : 'Confirm?'}</span>
                                <button
                                  onClick={() => handleDeleteLocalEntry(item.id)}
                                  className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-black"
                                >
                                  {isKa ? 'დიახ' : 'Yes'}
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 text-[10px] font-bold"
                                >
                                  {isKa ? 'არა' : 'No'}
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-[11px] font-black flex items-center gap-1.5 transition-all"
                              >
                                <Trash2 size={13} />
                                {isKa ? 'წაშლა' : 'Delete'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {showRaw && (
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-[11px] text-slate-400 overflow-x-auto">
                          <div className="text-[10px] text-slate-500 mb-1.5">
                            Path: {item.path} • Type: {item.type} • ID: {item.id}
                          </div>
                          <pre className="whitespace-pre-wrap">{JSON.stringify(item.data, null, 2)}</pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: VISUAL LOCAL VS CLOUD DIFF */}
        {activeTab === 'diff' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left List of Pending/Conflict/30d Items */}
            <div className="lg:col-span-4 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  {isKa ? `გადასამოწმებელი ჩანაწერები (${pendingQueue.length})` : `Pending / Disputed (${pendingQueue.length})`}
                </h2>
                <button
                  onClick={refreshLocalQueues}
                  className="text-xs text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-1"
                >
                  <RefreshCcw size={12} /> {isKa ? 'განახლება' : 'Refresh'}
                </button>
              </div>

              {pendingQueue.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
                  <CheckCircle2 size={34} className="mx-auto text-emerald-400" />
                  <p className="text-sm font-black text-white">
                    {isKa ? 'ყველა მონაცემი სინქრონიზებულია!' : 'Everything is synced!'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {isKa
                      ? 'ლოკალურ ქეშში არცერთი გადაუგზავნელი ან კონფლიქტური ჩანაწერი არ დარჩა.'
                      : 'No unsynced or conflicting entries remain in local cache.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
                  {pendingQueue.map(item => {
                    const summary = formatAuditEntryHuman(item, isKa);
                    const isSelected = selectedDiffId === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setSelectedDiffId(item.id)}
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all space-y-1.5 ${
                          isSelected
                            ? 'bg-indigo-950/50 border-indigo-500 shadow-lg shadow-indigo-950/40'
                            : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${summary.badgeColor}`}>
                            {summary.badge}
                          </span>
                          {renderToneBadge(summary.statusTone, summary.statusLabel)}
                        </div>
                        <p className="text-xs font-black text-white line-clamp-1">{summary.headline}</p>
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>{summary.authorName}</span>
                          <span>{summary.formattedDateTime}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Visual + / - Diff Inspector */}
            <div className="lg:col-span-8">
              {selectedDiffItem && selectedDiffReport ? (
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 md:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-800 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {renderToneBadge(selectedDiffReport.summary.statusTone, selectedDiffReport.summary.statusLabel)}
                        <span className="text-xs text-slate-400 font-bold">
                          {selectedDiffReport.summary.formattedDateTime} • {selectedDiffReport.summary.deviceLabel}
                        </span>
                      </div>
                      <h3 className="text-base md:text-lg font-black text-white">
                        {selectedDiffReport.summary.headline}
                      </h3>
                      <p className="text-xs text-slate-300">{selectedDiffReport.summary.sentence}</p>
                    </div>
                    <button
                      onClick={() => fetchCloudSnapshot(selectedDiffItem, true)}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 shrink-0"
                    >
                      <RefreshCcw size={13} className={loadingCloudId === selectedDiffItem.id ? 'animate-spin' : ''} />
                      {isKa ? 'Cloud-ის ხელახალი შემოწმება' : 'Recheck Cloud'}
                    </button>
                  </div>

                  {/* Color Legend */}
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      <span className="font-black text-sm">+</span>
                      {isKa ? 'არსებობს ლოკალურად (აკლია ღრუბელზე)' : 'Local Only (Missing in Cloud)'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/30">
                      <span className="font-black text-sm">−</span>
                      {isKa ? 'აკლია / წაშლილია / განსხვავებულია' : 'Missing / Deleted / Divergent'}
                    </span>
                  </div>

                  {/* Visual Field-by-Field Diff Table */}
                  {loadingCloudId === selectedDiffItem.id ? (
                    <div className="py-12 text-center text-xs text-slate-400 font-bold flex items-center justify-center gap-2">
                      <RefreshCcw size={16} className="animate-spin text-indigo-400" />
                      {isKa ? 'მიმდინარეობს ღრუბლის ვერსიასთან შედარება...' : 'Comparing with Cloud snapshot...'}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-800 overflow-hidden divide-y divide-slate-800/80">
                      <div className="grid grid-cols-12 bg-slate-950 px-4 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <div className="col-span-4">{isKa ? 'ველი' : 'Field'}</div>
                        <div className="col-span-4">{isKa ? 'ლოკალური (ეს მოწყობილობა)' : 'Local (This Device)'}</div>
                        <div className="col-span-4">{isKa ? 'ღრუბელი (Cloud)' : 'Cloud Server'}</div>
                      </div>

                      {selectedDiffReport.diff.rows.map(row => {
                        const isAdded = row.kind === 'local_only';
                        const isChanged = row.kind === 'changed';
                        const isCloudOnly = row.kind === 'cloud_only';

                        return (
                          <div
                            key={row.key}
                            className={`grid grid-cols-12 px-4 py-2.5 text-xs items-center gap-2 ${
                              isAdded
                                ? 'bg-emerald-500/10'
                                : isChanged || isCloudOnly
                                ? 'bg-rose-500/10'
                                : 'bg-slate-900/40'
                            }`}
                          >
                            <div className="col-span-4 font-bold text-slate-200 flex items-center gap-2">
                              {isAdded && (
                                <span className="w-5 h-5 rounded-md bg-emerald-500/25 text-emerald-300 font-black flex items-center justify-center shrink-0">
                                  +
                                </span>
                              )}
                              {(isChanged || isCloudOnly) && (
                                <span className="w-5 h-5 rounded-md bg-rose-500/25 text-rose-300 font-black flex items-center justify-center shrink-0">
                                  −
                                </span>
                              )}
                              {row.kind === 'same' && (
                                <span className="w-5 h-5 rounded-md bg-slate-800 text-slate-500 font-bold flex items-center justify-center shrink-0">
                                  =
                                </span>
                              )}
                              <span className="truncate">{row.label}</span>
                            </div>

                            <div
                              className={`col-span-4 font-semibold break-words ${
                                isAdded || isChanged ? 'text-emerald-300' : isCloudOnly ? 'text-rose-300' : 'text-slate-300'
                              }`}
                            >
                              {isAdded || isChanged ? `+ ${row.localValue}` : row.localValue}
                            </div>

                            <div
                              className={`col-span-4 font-semibold break-words ${
                                isChanged || isCloudOnly || isAdded ? 'text-rose-300' : 'text-slate-400'
                              }`}
                            >
                              {isAdded ? '− (არ არის ღრუბელზე)' : isChanged ? `− ${row.cloudValue}` : row.cloudValue}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Plain-Georgian Explanation Box */}
                  <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-start gap-3">
                    <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-black text-amber-300">
                        {isKa ? 'მარტივი ახსნა:' : 'Plain Explanation:'}
                      </p>
                      <p className="text-xs md:text-sm text-slate-200 leading-relaxed">
                        {selectedDiffReport.diff.summaryText}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {isKa ? 'მიზეზი:' : 'Reason:'} {selectedDiffReport.summary.reasonText}
                      </p>
                    </div>
                  </div>

                  {/* Mandatory 3 Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                    {confirmDeleteId === selectedDiffItem.id ? (
                      <div className="flex items-center gap-2 bg-rose-950/70 border border-rose-500/40 px-3 py-2 rounded-xl">
                        <span className="text-xs font-bold text-rose-200">
                          {isKa ? 'წაიშალოს ლოკალური ჩანაწერი?' : 'Delete local entry?'}
                        </span>
                        <button
                          onClick={() => handleDeleteLocalEntry(selectedDiffItem.id)}
                          className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black"
                        >
                          {isKa ? 'დიახ, წაშლა' : 'Yes, Delete'}
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold"
                        >
                          {isKa ? 'გაუქმება' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(selectedDiffItem.id)}
                        className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-black flex items-center gap-2 transition-all"
                      >
                        <Trash2 size={14} />
                        {isKa ? 'წაშლა' : 'Delete'}
                      </button>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        onClick={() => handleKeepLocal30Days(selectedDiffItem)}
                        className="px-4 py-2.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-500/35 text-xs font-black flex items-center gap-2 transition-all"
                      >
                        <HardDrive size={14} />
                        {isKa ? 'ლოკალურზე დროებით დატოვება (30 დღე)' : 'Keep Locally (30 Days)'}
                      </button>

                      <button
                        disabled={busyItemId === selectedDiffItem.id}
                        onClick={() => handleOverwriteCloud(selectedDiffItem)}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-emerald-950/60 transition-all"
                      >
                        <CloudUpload size={15} />
                        {busyItemId === selectedDiffItem.id
                          ? (isKa ? 'იტვირთება...' : 'Uploading...')
                          : (isKa ? 'ღრუბელზე გადაწერა' : 'Overwrite Cloud')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center text-slate-400 text-sm font-bold">
                  {isKa
                    ? 'აირჩიეთ ჩანაწერი მარცხენა სიიდან Local vs Cloud შედარების სანახავად.'
                    : 'Select an item on the left to inspect its Local vs Cloud Diff.'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: DETAILED HARVEST HISTORY (WHO, WHEN, WHICH DEVICE) */}
        {activeTab === 'harvest' && (
          <div className="space-y-4">
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={harvestSearch}
                  onChange={e => setHarvestSearch(e.target.value)}
                  placeholder={
                    isKa
                      ? 'ძებნა შემყვანი ოპერატორით, მკრეფავით, მოწყობილობით, QR კოდით...'
                      : 'Search by operator, picker, device, QR code...'
                  }
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedEventFilter}
                  onChange={e => setSelectedEventFilter(e.target.value)}
                  className="px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs font-bold text-slate-200 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">{isKa ? 'ყველა კრეფის ევენთი' : 'All Harvest Events'}</option>
                  {harvestEvents.map(ev => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} {ev.weightEntryLocked ? (isKa ? '🔒 (დახურული)' : '🔒 (Locked)') : ''}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedDeviceFilter}
                  onChange={e => setSelectedDeviceFilter(e.target.value)}
                  className="px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs font-bold text-slate-200 focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">{isKa ? 'ყველა მოწყობილობა' : 'All Devices'}</option>
                  {harvestDevices.map(dev => (
                    <option key={dev} value={dev}>
                      {dev}
                    </option>
                  ))}
                </select>

                <button
                  onClick={() => loadHarvestHistory(true)}
                  disabled={isLoadingHarvestCloud}
                  className="px-3.5 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-black flex items-center gap-1.5"
                >
                  <RefreshCcw size={13} className={isLoadingHarvestCloud ? 'animate-spin' : ''} />
                  {isKa ? 'განახლება' : 'Refresh'}
                </button>
              </div>
            </div>

            {/* Harvest History Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-black text-slate-300">
                  <Filter size={14} className="text-emerald-400" />
                  {isKa
                    ? `ნაჩვენებია ${filteredHarvestEntries.length} აწონვის ჩანაწერი`
                    : `Showing ${filteredHarvestEntries.length} weigh-in records`}
                </div>
                <div className="text-xs font-black text-emerald-400">
                  {isKa ? 'ჯამური წმინდა წონა:' : 'Total Net:'}{' '}
                  {filteredHarvestEntries.reduce((acc, e) => acc + (Number(e.netWeightKg) || 0), 0).toFixed(2)} {isKa ? 'კგ' : 'kg'}
                </div>
              </div>

              {filteredHarvestEntries.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs font-bold">
                  {isLoadingHarvestCloud
                    ? (isKa ? 'იტვირთება კრეფის ისტორია...' : 'Loading harvest history...')
                    : (isKa ? 'კრეფის ჩანაწერები არ მოიძებნა.' : 'No harvest records found.')}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-950 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <th className="px-4 py-3">{isKa ? 'თარიღი და დრო' : 'Date & Time'}</th>
                        <th className="px-4 py-3">{isKa ? 'ვინ შეიყვანა' : 'Entered By'}</th>
                        <th className="px-4 py-3">{isKa ? 'მოწყობილობა' : 'Device'}</th>
                        <th className="px-4 py-3">{isKa ? 'ევენთი' : 'Event'}</th>
                        <th className="px-4 py-3">{isKa ? 'მკრეფავი' : 'Picker'}</th>
                        <th className="px-4 py-3">{isKa ? 'ყუთი / QR' : 'Box / QR'}</th>
                        <th className="px-4 py-3 text-right">{isKa ? 'წმინდა / ბრუტო' : 'Net / Gross'}</th>
                        <th className="px-4 py-3 text-right">{isKa ? 'სტატუსი' : 'Sync'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredHarvestEntries.slice(0, 300).map(entry => {
                        const ev = eventMap.get(entry.harvestEventId);
                        const emp = employeeMap.get(entry.employeeId);
                        const enteredBy =
                          entry.scannedByUserName ||
                          entry.scannedBy ||
                          entry.enteredByUserId ||
                          (isKa ? 'ოპერატორი' : 'Operator');
                        const devName =
                          entry.deviceName ||
                          (entry.deviceId ? getFriendlyDeviceLabel('', entry.deviceId) : (isKa ? 'უცნობი მოწყობილობა' : 'Unknown Device'));
                        const isLocalPending = pendingHarvestIdSet.has(entry.id) || (entry as any).syncStatus === 'pending';

                        return (
                          <tr key={entry.id} className="hover:bg-slate-800/40 transition-colors">
                            <td className="px-4 py-3 whitespace-nowrap font-bold text-slate-200">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar size={12} className="text-slate-500" />
                                {formatGeorgianDateTime(entry.scannedAt || entry.timestamp)}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-bold text-indigo-300">
                              <span className="inline-flex items-center gap-1.5">
                                <User size={12} className="text-indigo-400" />
                                {enteredBy}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-300">
                              <div className="inline-flex items-center gap-1.5 font-semibold">
                                <Smartphone size={12} className="text-emerald-400 shrink-0" />
                                <span>{devName}</span>
                              </div>
                              {entry.deviceId && (
                                <div className="text-[10px] text-slate-500 font-mono">{entry.deviceId}</div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-white flex items-center gap-1.5">
                                <span>{ev?.name || entry.harvestEventId}</span>
                                {ev?.weightEntryLocked && (
                                  <span
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-black"
                                    title={isKa ? 'წონის შეყვანა დახურულია' : 'Weight entry locked'}
                                  >
                                    <Lock size={9} /> {isKa ? 'დახურული' : 'Locked'}
                                  </span>
                                )}
                              </div>
                              {entry.variety && (
                                <div className="text-[10px] text-slate-400">{entry.variety}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 font-bold text-slate-200">
                              {emp?.name || (entry as any).pickerName || entry.employeeId}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-200">
                                {entry.boxCount || 1} {isKa ? 'ყუთი' : 'box'}
                                {entry.sequentialBoxNo ? (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-black">
                                    #{entry.sequentialBoxNo}
                                  </span>
                                ) : null}
                              </div>
                              {entry.crateCode && (
                                <div className="text-[10px] text-sky-400 font-mono">QR: {entry.crateCode}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="font-black text-emerald-400">
                                {Number(entry.netWeightKg || 0).toFixed(2)} {isKa ? 'კგ' : 'kg'}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {isKa ? 'ბრუტო' : 'Gross'}: {Number(entry.grossWeightKg || entry.netWeightKg || 0).toFixed(2)}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {isLocalPending ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-black">
                                  <HardDrive size={10} /> {isKa ? 'ლოკალური' : 'Local'}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-black">
                                  <Globe size={10} /> {isKa ? 'ღრუბელზე' : 'Cloud'}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
