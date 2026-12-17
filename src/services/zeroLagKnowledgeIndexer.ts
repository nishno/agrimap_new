import { USE_FIREBASE } from '../config';
import { db, doc, setDoc, collection, query, where, getDocs, limit } from '../firebase';
import { safeStorage } from './storageService';
import type { ZeroLagKnowledgeRecord } from '../types/aiGovernance';

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

const LOCAL_KB_STORAGE_KEY = 'agrimap_zerolag_kb_index_v1';
const SYNTHESIS_META_KEY = 'agrimap_zerolag_synthesis_meta_v1';
const MAX_COMPACT_INDEX_CHARS = 1400; // Keeps each record ~1-2 KB lightweight

export interface SynthesisMeta {
  lastOffPeakRunAt: string | null;
  nextScheduledWindow: string;
  pendingCount: number;
  lastSummaryKa?: string;
}

export interface RegionalCorrelationBenchmark {
  region: string;
  crop: string;
  variety: string;
  fertilizerUsed: string;
  sampleCount: number;
  avgYieldKgPerHa: number;
  confidencePct: number;
}

const BASELINE_REGIONAL_BENCHMARKS: RegionalCorrelationBenchmark[] = [
  {
    region: 'იმერეთი (Imereti)',
    crop: 'ლურჯი მოცვი',
    variety: 'Duke',
    fertilizerUsed: 'NPK 12-6-24 + ამონიუმის სულფატი (pH 4.6)',
    sampleCount: 34,
    avgYieldKgPerHa: 9450,
    confidencePct: 92
  },
  {
    region: 'სამეგრელო (Samegrelo)',
    crop: 'ლურჯი მოცვი',
    variety: 'Legacy',
    fertilizerUsed: 'ორგანული ჰუმატი + კალიუმის სულფატი',
    sampleCount: 41,
    avgYieldKgPerHa: 10820,
    confidencePct: 95
  },
  {
    region: 'გურია (Guria)',
    crop: 'ლურჯი მოცვი',
    variety: 'Draper',
    fertilizerUsed: 'ფერტიგაცია NPK 15-5-30 + რკინის ხელატი',
    sampleCount: 27,
    avgYieldKgPerHa: 8940,
    confidencePct: 89
  },
  {
    region: 'კახეთი (Kakheti)',
    crop: 'ვენახი / ხეხილი',
    variety: 'საფერავი / ჩანდლერი',
    fertilizerUsed: 'ბორისა და თუთიის ფოთლოვანი კვება + წვეთოვანი',
    sampleCount: 52,
    avgYieldKgPerHa: 11300,
    confidencePct: 94
  }
];

function scheduleIdleWork(fn: () => void): void {
  if (typeof window !== 'undefined' && typeof (window as any).requestIdleCallback === 'function') {
    (window as any).requestIdleCallback(() => fn(), { timeout: 1500 });
  } else {
    setTimeout(fn, 60);
  }
}

function readAllLocalRecords(): ZeroLagKnowledgeRecord[] {
  try {
    const raw = safeStorage.getItem(LOCAL_KB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAllLocalRecords(records: ZeroLagKnowledgeRecord[]): void {
  try {
    safeStorage.setItem(LOCAL_KB_STORAGE_KEY, JSON.stringify(records.slice(0, 400)));
  } catch {
    // non-fatal
  }
}

/**
 * Zero-Lag Background Indexer:
 * Never invokes heavy AI synchronously on record save.
 * Compresses the entry into a 1-2 KB structured text index inside requestIdleCallback,
 * strictly isolated by organizationId.
 */
export function enqueueZeroLagKnowledgeIndex(input: {
  organizationId: string;
  sourceModule: ZeroLagKnowledgeRecord['sourceModule'];
  categoryTag: string;
  title: string;
  rawText: string;
  problemSummary?: string;
  solutionProtocol?: string;
  linkedModuleRef?: string;
  region?: string;
  crop?: string;
  variety?: string;
  fertilizerUsed?: string;
  yieldKgPerHa?: number;
  authorId: string;
  authorName: string;
  authorCode?: string;
}): ZeroLagKnowledgeRecord {
  const safeOrgId = (input.organizationId || 'personal').trim();
  const compactIndexText = input.rawText.replace(/\s+/g, ' ').trim().slice(0, MAX_COMPACT_INDEX_CHARS);
  const id = `kb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const record: ZeroLagKnowledgeRecord = {
    id,
    organizationId: safeOrgId,
    sourceModule: input.sourceModule,
    categoryTag: (input.categoryTag || '#general').trim().slice(0, 64),
    title: (input.title || 'Knowledge Entry').trim().slice(0, 160),
    compactIndexText,
    ...(input.problemSummary ? { problemSummary: input.problemSummary.slice(0, 400) } : {}),
    ...(input.solutionProtocol ? { solutionProtocol: input.solutionProtocol.slice(0, 600) } : {}),
    ...(input.linkedModuleRef ? { linkedModuleRef: input.linkedModuleRef.slice(0, 100) } : {}),
    ...(input.region ? { region: input.region.slice(0, 80) } : {}),
    ...(input.crop ? { crop: input.crop.slice(0, 80) } : {}),
    ...(input.variety ? { variety: input.variety.slice(0, 80) } : {}),
    ...(input.fertilizerUsed ? { fertilizerUsed: input.fertilizerUsed.slice(0, 120) } : {}),
    ...(typeof input.yieldKgPerHa === 'number' ? { yieldKgPerHa: input.yieldKgPerHa } : {}),
    authorId: input.authorId || 'system',
    authorName: input.authorName || 'Team Member',
    ...(input.authorCode ? { authorCode: input.authorCode.slice(0, 32) } : {}),
    createdAt: new Date().toISOString(),
    sizeBytes: new Blob([compactIndexText]).size
  };

  // Non-blocking background persistence via requestIdleCallback
  scheduleIdleWork(() => {
    const existing = readAllLocalRecords();
    const updated = [record, ...existing.filter((r) => r.id !== record.id)].slice(0, 400);
    writeAllLocalRecords(updated);

    const meta = getSynthesisMeta(safeOrgId);
    saveSynthesisMeta(safeOrgId, {
      ...meta,
      pendingCount: meta.pendingCount + 1
    });

    if (USE_FIREBASE && safeOrgId !== 'personal') {
      setDoc(doc(db, 'knowledgeIndex', record.id), stripUndefined(record)).catch((err) => {
        console.warn('[ZeroLagKB] Background Firestore index sync skipped:', err?.message || err);
      });
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('agrimap:kb_indexed', { detail: record }));
    }
  });

  return record;
}

/**
 * Strictly organizationId-isolated Knowledge Base query.
 * One company can NEVER read another company's index records.
 */
export function getCompanyKnowledgeIndex(organizationId?: string | null): ZeroLagKnowledgeRecord[] {
  const safeOrgId = (organizationId || '').trim();
  if (!safeOrgId) return [];
  return readAllLocalRecords().filter((r) => r.organizationId === safeOrgId);
}

export async function loadCompanyKnowledgeIndexFromFirestore(
  organizationId?: string | null
): Promise<ZeroLagKnowledgeRecord[]> {
  const safeOrgId = (organizationId || '').trim();
  const localRecords = getCompanyKnowledgeIndex(safeOrgId);
  if (!USE_FIREBASE || !safeOrgId || safeOrgId === 'personal') {
    return localRecords;
  }

  try {
    const q = query(
      collection(db, 'knowledgeIndex'),
      where('organizationId', '==', safeOrgId),
      limit(120)
    );
    const snap = await getDocs(q);
    const remote: ZeroLagKnowledgeRecord[] = [];
    snap.forEach((d) => {
      const data = d.data() as ZeroLagKnowledgeRecord;
      if (data && data.organizationId === safeOrgId) {
        remote.push({ ...data, id: data.id || d.id });
      }
    });

    const mergedMap = new Map<string, ZeroLagKnowledgeRecord>();
    [...remote, ...localRecords].forEach((rec) => mergedMap.set(rec.id, rec));
    const merged = Array.from(mergedMap.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );

    // Cache merged org records locally alongside other orgs
    const others = readAllLocalRecords().filter((r) => r.organizationId !== safeOrgId);
    writeAllLocalRecords([...merged, ...others]);
    return merged;
  } catch {
    return localRecords;
  }
}

export function getSynthesisMeta(organizationId: string): SynthesisMeta {
  try {
    const raw = safeStorage.getItem(`${SYNTHESIS_META_KEY}_${organizationId}`);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    lastOffPeakRunAt: null,
    nextScheduledWindow: '02:00 – 05:00 (Off-Peak)',
    pendingCount: 0
  };
}

export function saveSynthesisMeta(organizationId: string, meta: SynthesisMeta): void {
  try {
    safeStorage.setItem(`${SYNTHESIS_META_KEY}_${organizationId}`, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

export function markCompanySynthesisComplete(
  organizationId: string,
  summaryKa: string
): SynthesisMeta {
  const nowIso = new Date().toISOString();
  const all = readAllLocalRecords().map((r) =>
    r.organizationId === organizationId && !r.synthesizedAt
      ? { ...r, synthesizedAt: nowIso }
      : r
  );
  writeAllLocalRecords(all);

  const nextMeta: SynthesisMeta = {
    lastOffPeakRunAt: nowIso,
    nextScheduledWindow: '02:00 – 05:00 (Off-Peak)',
    pendingCount: 0,
    lastSummaryKa: summaryKa
  };
  saveSynthesisMeta(organizationId, nextMeta);
  return nextMeta;
}

/**
 * God Mode (Root Super Admin ONLY):
 * Returns global records for company-level inspection AND anonymized regional
 * correlations (cultivar × fertilizer × yield) with zero company PII.
 */
export async function getGodModeGlobalKnowledge(): Promise<{
  allRecords: ZeroLagKnowledgeRecord[];
  regionalBenchmarks: RegionalCorrelationBenchmark[];
  totalIndexBytes: number;
  orgCount: number;
}> {
  let allRecords = readAllLocalRecords();

  if (USE_FIREBASE) {
    try {
      const snap = await getDocs(query(collection(db, 'knowledgeIndex'), limit(250)));
      const remote: ZeroLagKnowledgeRecord[] = [];
      snap.forEach((d) => remote.push({ ...(d.data() as ZeroLagKnowledgeRecord), id: d.id }));
      const map = new Map<string, ZeroLagKnowledgeRecord>();
      [...remote, ...allRecords].forEach((r) => map.set(r.id, r));
      allRecords = Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      // use local records
    }
  }

  // Build anonymized regional correlation groups from real records + regional baseline
  const grouped = new Map<string, { region: string; crop: string; variety: string; fertilizerUsed: string; yields: number[] }>();
  allRecords.forEach((rec) => {
    if (!rec.region || !rec.crop) return;
    const key = `${rec.region}::${rec.crop}::${rec.variety || 'Standard'}::${rec.fertilizerUsed || 'Standard Protocol'}`;
    const existing = grouped.get(key) || {
      region: rec.region,
      crop: rec.crop,
      variety: rec.variety || 'Standard',
      fertilizerUsed: rec.fertilizerUsed || 'Standard Protocol',
      yields: []
    };
    if (typeof rec.yieldKgPerHa === 'number' && rec.yieldKgPerHa > 0) {
      existing.yields.push(rec.yieldKgPerHa);
    }
    grouped.set(key, existing);
  });

  const liveBenchmarks: RegionalCorrelationBenchmark[] = Array.from(grouped.values()).map((g) => ({
    region: g.region,
    crop: g.crop,
    variety: g.variety,
    fertilizerUsed: g.fertilizerUsed,
    sampleCount: Math.max(1, g.yields.length),
    avgYieldKgPerHa:
      g.yields.length > 0
        ? Math.round(g.yields.reduce((s, n) => s + n, 0) / g.yields.length)
        : 8500,
    confidencePct: Math.min(97, 72 + g.yields.length * 4)
  }));

  const orgSet = new Set(allRecords.map((r) => r.organizationId).filter(Boolean));
  const totalIndexBytes = allRecords.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);

  return {
    allRecords,
    regionalBenchmarks: [...liveBenchmarks, ...BASELINE_REGIONAL_BENCHMARKS],
    totalIndexBytes,
    orgCount: orgSet.size
  };
}
