import { db, doc, getDoc, onSnapshot, setDoc } from '../firebase';
import { USE_FIREBASE } from '../config';

export type RuntimePopupSeverity = 'info' | 'success' | 'warning' | 'critical';
export type RuntimePopupDisplayMode = 'banner' | 'modal';

export interface RuntimePopupItem {
  id: string;
  title: string;
  message: string;
  targetRole: string; // 'all' | 'Founder' | 'Admin' | 'Super Admin' | 'Agronomist' | 'Field Manager' | 'Employee' | 'Daily Worker'
  enabled: boolean;
  severity?: RuntimePopupSeverity;
  displayMode?: RuntimePopupDisplayMode;
  ctaLabel?: string;
  ctaUrl?: string;
  updatedAt?: string;
}

export interface BridgeEndpointsConfig {
  edgeAgentUrl: string;
  mediaGatewayUrl: string;
  remotePrintEnabled: boolean;
}

export interface SystemRuntimeConfig {
  version: number;
  menuVisibility: Record<string, boolean>;
  menuOrder: string[];
  uiTexts: Record<string, string>;
  activePopups: RuntimePopupItem[];
  featureFlags: Record<string, boolean>;
  bridgeEndpoints: BridgeEndpointsConfig;
  updatedAt?: string;
  updatedBy?: string;
}

export type RemotePrintPayloadFormat = 'ZPL' | 'EPL2' | 'HTML' | 'TEXT';
export type RemotePrintJobStatus = 'queued' | 'printing' | 'printed' | 'failed';

export interface RemotePrintJob {
  id: string;
  printerName: string;
  format: RemotePrintPayloadFormat;
  payload: string;
  copies: number;
  labelSummary: string;
  requestedBy: string;
  orgId: string;
  status: RemotePrintJobStatus;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  printedAt?: string;
}

export const RUNTIME_CONFIG_COLLECTION = 'systemSettings';
export const RUNTIME_CONFIG_DOC_ID = 'system_runtime_config';

const LS_RUNTIME_CONFIG_KEY = 'agrimap_system_runtime_config_v1';
const LS_PRINT_QUEUE_KEY = 'agrimap_remote_print_queue_v1';
const IDB_NAME = 'agrimap_runtime_bridge_db';
const IDB_STORE = 'kv';
const IDB_CONFIG_KEY = 'system_runtime_config';
const CONFIG_CHANNEL_NAME = 'agrimap_runtime_config_channel';
const PRINT_CHANNEL_NAME = 'agrimap_remote_print_queue_channel';

export const DEFAULT_MENU_ORDER: string[] = [
  'dashboard',
  'ai',
  'community',
  'marketplace',
  'my_work',
  'design',
  'agronomy',
  'tasks',
  'harvesting',
  'stock',
  'accounting',
  'system',
  'founders',
  'tools',
  'labs',
  'personalization',
  'logs',
  'guide',
  'support',
];

export const DEFAULT_SYSTEM_RUNTIME_CONFIG: SystemRuntimeConfig = {
  version: 1,
  menuVisibility: {
    dashboard: true,
    ai: true,
    community: true,
    marketplace: true,
    my_work: true,
    design: true,
    agronomy: true,
    tasks: true,
    harvesting: true,
    stock: true,
    accounting: true,
    system: true,
    founders: true,
    tools: true,
    labs: true,
    personalization: true,
    logs: true,
    guide: true,
    support: true,
  },
  menuOrder: [...DEFAULT_MENU_ORDER],
  uiTexts: {},
  activePopups: [],
  featureFlags: {
    remotePrintQueue: true,
    visionWebRtcBridge: true,
    lorawanGpsBatching: true,
    talgilIrrigation: true,
    drone3dModeling: true,
    aiLeafDiagnostics: true,
    hardwareHubUnified: true,
  },
  bridgeEndpoints: {
    edgeAgentUrl: 'http://192.168.10.152:3000',
    mediaGatewayUrl: 'http://192.168.10.152:1984',
    remotePrintEnabled: true,
  },
  updatedAt: new Date(0).toISOString(),
  updatedBy: 'system-default',
};

export function normalizeRuntimeConfig(raw?: Partial<SystemRuntimeConfig> | null): SystemRuntimeConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_SYSTEM_RUNTIME_CONFIG,
      menuVisibility: { ...DEFAULT_SYSTEM_RUNTIME_CONFIG.menuVisibility },
      menuOrder: [...DEFAULT_SYSTEM_RUNTIME_CONFIG.menuOrder],
      uiTexts: { ...DEFAULT_SYSTEM_RUNTIME_CONFIG.uiTexts },
      activePopups: [],
      featureFlags: { ...DEFAULT_SYSTEM_RUNTIME_CONFIG.featureFlags },
      bridgeEndpoints: { ...DEFAULT_SYSTEM_RUNTIME_CONFIG.bridgeEndpoints },
    };
  }

  const rawVisibility = raw.menuVisibility && typeof raw.menuVisibility === 'object' ? raw.menuVisibility : {};
  const mergedVisibility: Record<string, boolean> = {
    ...DEFAULT_SYSTEM_RUNTIME_CONFIG.menuVisibility,
    ...rawVisibility,
  };

  const rawOrder = Array.isArray(raw.menuOrder) ? raw.menuOrder.filter((x): x is string => typeof x === 'string') : [];
  const mergedOrder = Array.from(new Set([...rawOrder, ...DEFAULT_MENU_ORDER]));

  const rawTexts = raw.uiTexts && typeof raw.uiTexts === 'object' ? raw.uiTexts : {};
  const cleanTexts: Record<string, string> = {};
  Object.entries(rawTexts).forEach(([k, v]) => {
    if (typeof k === 'string' && typeof v === 'string') {
      cleanTexts[k] = v;
    }
  });

  const rawPopups = Array.isArray(raw.activePopups) ? raw.activePopups : [];
  const cleanPopups: RuntimePopupItem[] = rawPopups
    .filter((p): p is RuntimePopupItem => Boolean(p && typeof p === 'object' && p.id && p.title))
    .map(p => ({
      id: String(p.id),
      title: String(p.title),
      message: String(p.message || ''),
      targetRole: String(p.targetRole || 'all'),
      enabled: Boolean(p.enabled),
      severity: (p.severity as RuntimePopupSeverity) || 'info',
      displayMode: (p.displayMode as RuntimePopupDisplayMode) || 'banner',
      ctaLabel: p.ctaLabel ? String(p.ctaLabel) : undefined,
      ctaUrl: p.ctaUrl ? String(p.ctaUrl) : undefined,
      updatedAt: p.updatedAt,
    }));

  const rawFlags = raw.featureFlags && typeof raw.featureFlags === 'object' ? raw.featureFlags : {};
  const mergedFlags: Record<string, boolean> = {
    ...DEFAULT_SYSTEM_RUNTIME_CONFIG.featureFlags,
    ...rawFlags,
  };

  const rawEndpoints: Partial<BridgeEndpointsConfig> =
    raw.bridgeEndpoints && typeof raw.bridgeEndpoints === 'object' ? raw.bridgeEndpoints : {};

  return {
    version: typeof raw.version === 'number' ? raw.version : 1,
    menuVisibility: mergedVisibility,
    menuOrder: mergedOrder,
    uiTexts: cleanTexts,
    activePopups: cleanPopups,
    featureFlags: mergedFlags,
    bridgeEndpoints: {
      edgeAgentUrl:
        typeof rawEndpoints.edgeAgentUrl === 'string' && rawEndpoints.edgeAgentUrl.trim()
          ? rawEndpoints.edgeAgentUrl.trim().replace(/\/+$/, '')
          : DEFAULT_SYSTEM_RUNTIME_CONFIG.bridgeEndpoints.edgeAgentUrl,
      mediaGatewayUrl:
        typeof rawEndpoints.mediaGatewayUrl === 'string' && rawEndpoints.mediaGatewayUrl.trim()
          ? rawEndpoints.mediaGatewayUrl.trim().replace(/\/+$/, '')
          : DEFAULT_SYSTEM_RUNTIME_CONFIG.bridgeEndpoints.mediaGatewayUrl,
      remotePrintEnabled:
        typeof rawEndpoints.remotePrintEnabled === 'boolean'
          ? rawEndpoints.remotePrintEnabled
          : DEFAULT_SYSTEM_RUNTIME_CONFIG.bridgeEndpoints.remotePrintEnabled,
    },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

// --- IndexedDB + localStorage mirror ---

function openRuntimeIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeRuntimeConfigIdb(config: SystemRuntimeConfig): Promise<void> {
  try {
    const database = await openRuntimeIdb();
    if (!database) return;
    await new Promise<void>(resolve => {
      try {
        const tx = database.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(config, IDB_CONFIG_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    database.close();
  } catch {
    // Non-fatal IndexedDB fallback
  }
}

async function readRuntimeConfigIdb(): Promise<SystemRuntimeConfig | null> {
  try {
    const database = await openRuntimeIdb();
    if (!database) return null;
    const result = await new Promise<SystemRuntimeConfig | null>(resolve => {
      try {
        const tx = database.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_CONFIG_KEY);
        req.onsuccess = () => resolve(req.result ? normalizeRuntimeConfig(req.result) : null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    database.close();
    return result;
  } catch {
    return null;
  }
}

export function getCachedRuntimeConfigSync(): SystemRuntimeConfig {
  if (typeof window === 'undefined') return normalizeRuntimeConfig(null);
  try {
    const raw = window.localStorage.getItem(LS_RUNTIME_CONFIG_KEY);
    if (!raw) return normalizeRuntimeConfig(null);
    return normalizeRuntimeConfig(JSON.parse(raw));
  } catch {
    return normalizeRuntimeConfig(null);
  }
}

function cacheRuntimeConfigLocally(config: SystemRuntimeConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_RUNTIME_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
  void writeRuntimeConfigIdb(config);
}

function broadcastRuntimeConfig(config: SystemRuntimeConfig): void {
  if (typeof window === 'undefined') return;
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(CONFIG_CHANNEL_NAME);
      ch.postMessage({ type: 'RUNTIME_CONFIG_UPDATED', config });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }
  try {
    window.dispatchEvent(new CustomEvent('agrimap:runtime-config-updated', { detail: config }));
  } catch {
    // Ignore event dispatch failure
  }
}

function getLocalMirrorApiBase(edgeAgentUrl?: string): string {
  if (typeof window === 'undefined') return '';
  if (edgeAgentUrl && /^https?:\/\//i.test(edgeAgentUrl.trim())) {
    return edgeAgentUrl.trim().replace(/\/+$/, '');
  }
  return '';
}

async function fetchRuntimeConfigFromLocalServer(): Promise<SystemRuntimeConfig | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch('/api/runtime-config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    const payload = json?.config || json;
    if (!payload || typeof payload !== 'object' || (!payload.menuVisibility && !payload.bridgeEndpoints)) {
      return null;
    }
    return normalizeRuntimeConfig(payload);
  } catch {
    return null;
  }
}

async function pushRuntimeConfigToLocalServer(config: SystemRuntimeConfig): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const targets = new Set<string>(['/api/runtime-config']);
  const edgeBase = getLocalMirrorApiBase(config.bridgeEndpoints.edgeAgentUrl);
  if (edgeBase && edgeBase !== window.location.origin) {
    targets.add(`${edgeBase}/api/runtime-config`);
  }

  let anySucceeded = false;
  await Promise.all(
    Array.from(targets).map(async url => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) anySucceeded = true;
      } catch {
        // Optional mirror; local server or remote edge may be offline
      }
    })
  );
  return anySucceeded;
}

export async function loadRuntimeConfig(): Promise<SystemRuntimeConfig> {
  let best = getCachedRuntimeConfigSync();
  const idbCfg = await readRuntimeConfigIdb();
  if (idbCfg && (!best.updatedAt || (idbCfg.updatedAt && idbCfg.updatedAt > best.updatedAt))) {
    best = idbCfg;
  }

  if (USE_FIREBASE) {
    try {
      const snap = await getDoc(doc(db, RUNTIME_CONFIG_COLLECTION, RUNTIME_CONFIG_DOC_ID));
      if (snap && snap.exists()) {
        const fsCfg = normalizeRuntimeConfig(snap.data());
        cacheRuntimeConfigLocally(fsCfg);
        return fsCfg;
      }
    } catch {
      // Fall through to local server / cache
    }
  }

  const localServerCfg = await fetchRuntimeConfigFromLocalServer();
  if (localServerCfg) {
    cacheRuntimeConfigLocally(localServerCfg);
    return localServerCfg;
  }

  return best;
}

export type RuntimeConfigSource = 'default' | 'cache' | 'local-server' | 'firestore' | 'broadcast';

export function subscribeRuntimeConfig(
  callback: (config: SystemRuntimeConfig, source: RuntimeConfigSource) => void
): () => void {
  let active = true;
  let latestTimestamp = '';

  const emit = (cfg: SystemRuntimeConfig, source: RuntimeConfigSource, force = false) => {
    if (!active) return;
    const ts = cfg.updatedAt || '';
    if (!force && latestTimestamp && ts && ts < latestTimestamp) {
      return;
    }
    if (ts) latestTimestamp = ts;
    callback(cfg, source);
  };

  // 1. Immediate non-blocking cached emit
  const syncCached = getCachedRuntimeConfigSync();
  emit(syncCached, syncCached.updatedBy === 'system-default' ? 'default' : 'cache', true);

  // 2. Async IndexedDB hydrate (non-blocking)
  void readRuntimeConfigIdb().then(idbCfg => {
    if (idbCfg) emit(idbCfg, 'cache');
  });

  // 3. Async local server mirror hydrate (non-blocking)
  void fetchRuntimeConfigFromLocalServer().then(localCfg => {
    if (localCfg) {
      cacheRuntimeConfigLocally(localCfg);
      emit(localCfg, 'local-server');
    }
  });

  // 4. Live Firestore snapshot subscription (non-blocking)
  let unsubFirestore: (() => void) | null = null;
  if (USE_FIREBASE) {
    try {
      const ref = doc(db, RUNTIME_CONFIG_COLLECTION, RUNTIME_CONFIG_DOC_ID);
      unsubFirestore = onSnapshot(
        ref,
        (snap: any) => {
          if (snap && typeof snap.exists === 'function' && snap.exists()) {
            const fsCfg = normalizeRuntimeConfig(snap.data());
            cacheRuntimeConfigLocally(fsCfg);
            emit(fsCfg, 'firestore', true);
          }
        },
        () => {
          // Non-blocking: ignore offline/permission errors silently
        }
      );
    } catch {
      // Ignore setup errors
    }
  }

  // 5. Same-browser cross-tab BroadcastChannel + storage listener (instant sync from /admin.html)
  let channel: BroadcastChannel | null = null;
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      channel = new BroadcastChannel(CONFIG_CHANNEL_NAME);
      channel.onmessage = ev => {
        if (ev?.data?.type === 'RUNTIME_CONFIG_UPDATED' && ev.data.config) {
          const next = normalizeRuntimeConfig(ev.data.config);
          cacheRuntimeConfigLocally(next);
          emit(next, 'broadcast', true);
        }
      };
    } catch {
      channel = null;
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === LS_RUNTIME_CONFIG_KEY && e.newValue) {
      try {
        const parsed = normalizeRuntimeConfig(JSON.parse(e.newValue));
        emit(parsed, 'broadcast', true);
      } catch {
        // Ignore invalid JSON
      }
    }
  };

  const handleCustomEvent = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail) {
      emit(normalizeRuntimeConfig(detail), 'broadcast', true);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    window.addEventListener('agrimap:runtime-config-updated', handleCustomEvent);
  }

  return () => {
    active = false;
    if (unsubFirestore) {
      try {
        unsubFirestore();
      } catch {
        // Ignore teardown errors
      }
    }
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore teardown errors
      }
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('agrimap:runtime-config-updated', handleCustomEvent);
    }
  };
}

export interface SaveRuntimeConfigResult {
  config: SystemRuntimeConfig;
  firestoreSaved: boolean;
  localMirrorSaved: boolean;
  firestoreError?: string;
}

export async function saveRuntimeConfig(
  partialOrFull: Partial<SystemRuntimeConfig>,
  updatedBy = 'admin'
): Promise<SaveRuntimeConfigResult> {
  const next = normalizeRuntimeConfig({
    ...partialOrFull,
    version: (partialOrFull.version || 1) + 1,
    updatedAt: new Date().toISOString(),
    updatedBy,
  });

  // Always update local cache & broadcast immediately so same-browser tabs reflect changes instantly
  cacheRuntimeConfigLocally(next);
  broadcastRuntimeConfig(next);

  let firestoreSaved = false;
  let firestoreError: string | undefined;

  if (USE_FIREBASE) {
    try {
      await setDoc(doc(db, RUNTIME_CONFIG_COLLECTION, RUNTIME_CONFIG_DOC_ID), next, { merge: false });
      firestoreSaved = true;
    } catch (err: any) {
      firestoreError = err?.message || 'Firestore write failed';
    }
  }

  const localMirrorSaved = await pushRuntimeConfigToLocalServer(next);

  return {
    config: next,
    firestoreSaved,
    localMirrorSaved,
    firestoreError,
  };
}

// =============================================================================
// REMOTE PRINT QUEUE (Hybrid Print Bridge: Core App -> Edge Agent -> /hardware.html)
// =============================================================================

function readLocalPrintQueue(): RemotePrintJob[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_PRINT_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPrintQueue(jobs: RemotePrintJob[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_PRINT_QUEUE_KEY, JSON.stringify(jobs.slice(0, 100)));
  } catch {
    // Ignore storage error
  }
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(PRINT_CHANNEL_NAME);
      ch.postMessage({ type: 'PRINT_QUEUE_UPDATED', jobs: jobs.slice(0, 100) });
      ch.close();
    }
  } catch {
    // Ignore channel errors
  }
  try {
    window.dispatchEvent(new CustomEvent('agrimap:print-queue-updated', { detail: jobs }));
  } catch {
    // Ignore
  }
}

function buildPrintQueueUrls(edgeAgentUrl?: string): string[] {
  const urls: string[] = [];
  const cfg = getCachedRuntimeConfigSync();
  const preferredEdge = (edgeAgentUrl || cfg.bridgeEndpoints.edgeAgentUrl || '').trim().replace(/\/+$/, '');
  if (preferredEdge && /^https?:\/\//i.test(preferredEdge)) {
    urls.push(`${preferredEdge}/api/hardware/print-queue`);
  }
  if (typeof window !== 'undefined') {
    const sameOriginUrl = `${window.location.origin}/api/hardware/print-queue`;
    if (!urls.includes(sameOriginUrl)) {
      urls.push('/api/hardware/print-queue');
    }
  }
  return urls;
}

export async function enqueueRemotePrintJob(
  input: Omit<RemotePrintJob, 'id' | 'status' | 'createdAt' | 'updatedAt'>,
  edgeAgentUrl?: string
): Promise<{ job: RemotePrintJob; deliveredToEdge: boolean; endpointUsed: string }> {
  const now = new Date().toISOString();
  const job: RemotePrintJob = {
    ...input,
    id: `pjob_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    copies: Math.max(1, Math.min(99, Number(input.copies) || 1)),
    status: 'queued',
    createdAt: now,
    updatedAt: now,
  };

  // Optimistically store in local browser mirror so /hardware.html on the same machine sees it instantly
  const existing = readLocalPrintQueue();
  writeLocalPrintQueue([job, ...existing.filter(j => j.id !== job.id)]);

  const endpoints = buildPrintQueueUrls(edgeAgentUrl);
  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(job),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const serverJob: RemotePrintJob = json?.job || job;
        const merged = [serverJob, ...readLocalPrintQueue().filter(j => j.id !== serverJob.id)];
        writeLocalPrintQueue(merged);
        return { job: serverJob, deliveredToEdge: true, endpointUsed: url };
      }
    } catch {
      // Try next endpoint
    }
  }

  return { job, deliveredToEdge: false, endpointUsed: 'local-browser-mirror' };
}

export async function fetchRemotePrintQueue(edgeAgentUrl?: string): Promise<{ jobs: RemotePrintJob[]; online: boolean }> {
  const localJobs = readLocalPrintQueue();
  const endpoints = buildPrintQueueUrls(edgeAgentUrl);

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const serverJobs: RemotePrintJob[] = Array.isArray(json?.jobs) ? json.jobs : [];
        // Merge server jobs with any unsent local jobs
        const byId = new Map<string, RemotePrintJob>();
        localJobs.forEach(j => byId.set(j.id, j));
        serverJobs.forEach(j => byId.set(j.id, j));
        const merged = Array.from(byId.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        writeLocalPrintQueue(merged);
        return { jobs: merged, online: true };
      }
    } catch {
      // Try next endpoint
    }
  }

  return { jobs: localJobs, online: false };
}

export async function updateRemotePrintJobStatus(
  id: string,
  status: RemotePrintJobStatus,
  errorMessage?: string,
  edgeAgentUrl?: string
): Promise<void> {
  const now = new Date().toISOString();
  const updatedLocal = readLocalPrintQueue().map(j =>
    j.id === id
      ? {
          ...j,
          status,
          errorMessage,
          updatedAt: now,
          printedAt: status === 'printed' ? now : j.printedAt,
        }
      : j
  );
  writeLocalPrintQueue(updatedLocal);

  const endpoints = buildPrintQueueUrls(edgeAgentUrl);
  for (const base of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${base}/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, errorMessage }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) return;
    } catch {
      // Try next endpoint
    }
  }
}

export async function deleteRemotePrintJob(id: string, edgeAgentUrl?: string): Promise<void> {
  const filtered = readLocalPrintQueue().filter(j => j.id !== id);
  writeLocalPrintQueue(filtered);

  const endpoints = buildPrintQueueUrls(edgeAgentUrl);
  for (const base of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${base}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) return;
    } catch {
      // Try next endpoint
    }
  }
}

export function subscribeRemotePrintQueue(cb: (jobs: RemotePrintJob[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  let channel: BroadcastChannel | null = null;
  if ('BroadcastChannel' in window) {
    try {
      channel = new BroadcastChannel(PRINT_CHANNEL_NAME);
      channel.onmessage = ev => {
        if (ev?.data?.type === 'PRINT_QUEUE_UPDATED' && Array.isArray(ev.data.jobs)) {
          cb(ev.data.jobs);
        }
      };
    } catch {
      channel = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key === LS_PRINT_QUEUE_KEY) {
      cb(readLocalPrintQueue());
    }
  };
  const onCustom = () => cb(readLocalPrintQueue());

  window.addEventListener('storage', onStorage);
  window.addEventListener('agrimap:print-queue-updated', onCustom);

  return () => {
    if (channel) {
      try {
        channel.close();
      } catch {}
    }
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('agrimap:print-queue-updated', onCustom);
  };
}
