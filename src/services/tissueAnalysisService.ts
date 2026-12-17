const Type = {
  OBJECT: 'OBJECT',
  ARRAY: 'ARRAY',
  STRING: 'STRING',
  NUMBER: 'NUMBER',
  INTEGER: 'INTEGER',
  BOOLEAN: 'BOOLEAN',
  NULL: 'NULL'
} as const;
import { USE_FIREBASE } from '../config';
import { db, doc, setDoc, getDocs, collection, query, where, limit, deleteDoc } from '../firebase';
import { safeStorage } from './storageService';
import { executeGeminiCall } from './geminiService';
import { enqueueZeroLagKnowledgeIndex } from './zeroLagKnowledgeIndexer';
import type {
  DailyLogEntry,
  HarvestEntry,
  HarvestEvent,
  NutritionPlan,
  PlanExecution,
  PlantationFeature,
  SoilAnalysisResult,
  WorkAssignment
} from '../types';
import type { PlantationCamera } from '../types/hardwareContract';
import type {
  DiscrepancyAlert,
  ManualAgronomyIntake,
  ModuleDigestKey,
  ModuleDigestRecord,
  ModuleFreshnessStatus,
  PhenologySeasonStage,
  PlantTissueAnalysisReport,
  PruningRecommendationType,
  TissueCorrelationContext,
  TissueMonitoredCamera,
  TissueTrendDirection,
  VariantCManualIntakeResult
} from '../types/tissueAnalysis';

const TISSUE_REPORTS_KEY_PREFIX = 'agrimap_tissue_reports_v1_';
const TISSUE_CAMERAS_KEY_PREFIX = 'agrimap_tissue_cameras_v1_';
const MODULE_DIGESTS_KEY_PREFIX = 'agrimap_module_digests_v1_';
const GOD_AI_LEARNING_FEED_KEY = 'agrimap_god_ai_learning_feed_v1';

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

function parseIsoDateOrNull(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // ISO YYYY-MM-DD or full ISO timestamp
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  // DD.MM.YYYY or DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    return `${dmyMatch[3]}-${mm}-${dd}`;
  }
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return null;
}

function daysBetweenIso(isoDate: string | null): number | null {
  if (!isoDate) return null;
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  const diffMs = Date.now() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
}

function computeFreshness(
  daysSince: number | null,
  freshMaxDays: number,
  agingMaxDays: number
): ModuleFreshnessStatus {
  if (daysSince === null) return 'MISSING';
  if (daysSince <= freshMaxDays) return 'FRESH';
  if (daysSince <= agingMaxDays) return 'AGING';
  return 'STALE';
}

export function formatGeorgianDate(isoDate: string | null | undefined, isKa: boolean): string {
  if (!isoDate) return isKa ? 'არ ფიქსირდება' : 'Not recorded';
  const normalized = parseIsoDateOrNull(isoDate);
  if (!normalized) return isoDate;
  const [y, m, d] = normalized.split('-');
  return `${d}.${m}.${y}`;
}

export function inferCurrentPhenologyStage(): Exclude<PhenologySeasonStage, 'auto_detect'> {
  const month = new Date().getMonth() + 1; // 1-12
  if (month === 12 || month === 1 || month === 2) return 'dormancy_winter';
  if (month === 3) return 'bud_break_early_spring';
  if (month === 4 || month === 5) return 'flowering_frost_risk';
  if (month === 6 || month === 7) return 'fruit_set_summer';
  if (month === 8 || month === 9) return 'harvest_maturation';
  return 'post_harvest_autumn';
}

// =========================================================================
// 1. CAMERA REGISTRY & MULTI-CAMERA ENROLLMENT STORAGE
// =========================================================================

export interface SystemCameraOption extends PlantationCamera {
  connectionMode: 'NVR_CHANNEL' | 'DIRECT_IP';
  nvrName?: string;
  username?: string;
  password?: string;
}

export interface SystemNvrGroup {
  groupId: string; // '__DIRECT__' or NVR name key
  groupType: 'NVR' | 'DIRECT_IP';
  label: string;
  ipAddress?: string;
  cameras: SystemCameraOption[];
}

export function isLegacyFabricatedCamera(raw: any): boolean {
  if (!raw) return true;
  const id = String(raw.id || raw.cameraId || '');
  const ip = String(raw.ipAddress || raw.ip || '');
  const name = String(raw.name || raw.cameraName || '');
  if (['cam-01', 'cam-02', 'cam-03', 'cam-04', 'sand-cam-01', 'sand-cam-02'].includes(id)) return true;
  if (
    ['192.168.1.121', '192.168.1.122', '192.168.1.123', '192.168.1.124'].includes(ip) &&
    /Main Plantation Gate|North Blueberry Field Block A|Cold Storage & Packing Facility|Irrigation Pump House/i.test(name)
  ) {
    return true;
  }
  return false;
}

function notifyCamerasRegistryChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('agrimap:cameras_updated'));
  }
}

export function loadSystemCamerasForTissue(
  installedDevices: any[] = [],
  externalCameras: PlantationCamera[] = []
): SystemCameraOption[] {
  const byId = new Map<string, SystemCameraOption>();

  const inferNvrInfo = (raw: any): { connectionMode: 'NVR_CHANNEL' | 'DIRECT_IP'; nvrName?: string } => {
    const explicitNvr =
      raw?.nvrName ||
      raw?.metadata?.nvrName ||
      raw?.metadata?.nvrHost ||
      raw?.parentNvrName;
    if (explicitNvr) {
      return { connectionMode: 'NVR_CHANNEL', nvrName: String(explicitNvr) };
    }
    const modelStr = String(raw?.model || '');
    const streamStr = String(raw?.streamUrl || '');
    const typeStr = String(raw?.type || '').toUpperCase();
    if (
      typeStr === 'NVR' ||
      /nvr|dvr/i.test(modelStr) ||
      /Streaming\/Channels|cam\/realmonitor\?channel=/i.test(streamStr)
    ) {
      const hostName = raw?.locationName && /nvr|dvr/i.test(String(raw.locationName))
        ? String(raw.locationName)
        : `NVR (${raw?.ipAddress || 'LAN'})`;
      return { connectionMode: 'NVR_CHANNEL', nvrName: hostName };
    }
    return { connectionMode: 'DIRECT_IP', nvrName: undefined };
  };

  try {
    const raw = safeStorage.getItem('agrimap_plantation_cameras');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter((c: any) => !isLegacyFabricatedCamera(c));
        if (cleaned.length !== parsed.length) {
          safeStorage.setItem('agrimap_plantation_cameras', JSON.stringify(cleaned));
        }
        cleaned.forEach((c: any) => {
          if (c?.id) {
            const nvrMeta = inferNvrInfo(c);
            byId.set(c.id, {
              ...c,
              rtspPort: Number(c.rtspPort || c.port || 554),
              connectionMode: c.connectionMode || nvrMeta.connectionMode,
              nvrName: c.nvrName || nvrMeta.nvrName,
              username: c.username,
              password: c.password
            });
          }
        });
      }
    }
  } catch {
    // non-fatal
  }

  (externalCameras || []).forEach((c: any) => {
    if (c?.id && !isLegacyFabricatedCamera(c)) {
      const nvrMeta = inferNvrInfo(c);
      byId.set(c.id, {
        ...c,
        rtspPort: Number(c.rtspPort || c.port || 554),
        connectionMode: c.connectionMode || nvrMeta.connectionMode,
        nvrName: c.nvrName || nvrMeta.nvrName,
        username: c.username,
        password: c.password
      });
    }
  });

  // Also inspect registered NVR hosts in installedDevices so real multi-channel NVRs appear cleanly
  const nvrDevicesByIp = new Map<string, string>();
  (installedDevices || []).forEach((d: any) => {
    const typeStr = String(d?.type || '').toUpperCase();
    if (typeStr === 'NVR' && d?.ipAddress && !isLegacyFabricatedCamera(d)) {
      nvrDevicesByIp.set(String(d.ipAddress), String(d.name || `NVR (${d.ipAddress})`));
    }
  });

  (installedDevices || []).forEach((d: any) => {
    const typeStr = String(d?.type || '').toUpperCase();
    if ((typeStr === 'CAMERA' || typeStr === 'NVR' || typeStr === 'IP_CAMERA') && !isLegacyFabricatedCamera(d)) {
      if (d?.id && !byId.has(d.id)) {
        const matchedNvrName = d?.metadata?.nvrName || (d?.ipAddress ? nvrDevicesByIp.get(String(d.ipAddress)) : undefined);
        const nvrMeta = matchedNvrName
          ? { connectionMode: 'NVR_CHANNEL' as const, nvrName: matchedNvrName }
          : inferNvrInfo(d);
        byId.set(d.id, {
          id: d.id,
          name: d.name || 'Field Camera',
          channel: Number(d.metadata?.channel || 1),
          model: d.model || 'IP Field Camera',
          ipAddress: d.ipAddress || '',
          rtspPort: Number(d.rtspPort || d.port || 554),
          streamUrl: d.streamUrl,
          locationName: d.sectorId || d.connectionInfo || 'Plantation Sector',
          lat: Number(d.coords?.lat || 41.9023),
          lng: Number(d.coords?.lng || 44.5),
          mountHeightM: Number(d.fovConfig?.mountHeightM || 2.2),
          azimuthDeg: Number(d.fovConfig?.azimuthDeg || 0),
          fovAngleDeg: Number(d.fovConfig?.fovAngleDeg || 45),
          rangeM: Number(d.fovConfig?.rangeM || 15),
          tiltAngleDeg: Number(d.fovConfig?.tiltAngleDeg || -15),
          isPtz: Boolean(d.fovConfig?.isPtz),
          isNightVision: Boolean(d.fovConfig?.isNightVision),
          status: (d.status || 'STANDBY') as any,
          connectionMode: nvrMeta.connectionMode,
          nvrName: nvrMeta.nvrName,
          username: d.metadata?.username || d.username,
          password: d.metadata?.password || d.password
        });
      }
    }
  });

  return Array.from(byId.values());
}

export function loadSystemCamerasGroupedByNvr(
  installedDevices: any[] = [],
  externalCameras: PlantationCamera[] = []
): SystemNvrGroup[] {
  const all = loadSystemCamerasForTissue(installedDevices, externalCameras);
  const nvrMap = new Map<string, SystemNvrGroup>();
  const directCams: SystemCameraOption[] = [];

  all.forEach((cam) => {
    if (cam.connectionMode === 'NVR_CHANNEL' && cam.nvrName) {
      const key = `nvr:${cam.nvrName.toLowerCase()}`;
      const existing = nvrMap.get(key);
      if (existing) {
        existing.cameras.push(cam);
      } else {
        nvrMap.set(key, {
          groupId: key,
          groupType: 'NVR',
          label: cam.nvrName,
          ipAddress: cam.ipAddress,
          cameras: [cam]
        });
      }
    } else {
      directCams.push(cam);
    }
  });

  const groups: SystemNvrGroup[] = Array.from(nvrMap.values());
  groups.push({
    groupId: '__DIRECT__',
    groupType: 'DIRECT_IP',
    label: 'Direct IP Cameras (No NVR)',
    cameras: directCams
  });

  return groups;
}

export function registerCameraToSystemRegistry(cam: SystemCameraOption): void {
  try {
    const raw = safeStorage.getItem('agrimap_plantation_cameras');
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed.filter((c: any) => !isLegacyFabricatedCamera(c)) : [];
    const next = [...list.filter((c: any) => c?.id !== cam.id), cam];
    safeStorage.setItem('agrimap_plantation_cameras', JSON.stringify(next));
    notifyCamerasRegistryChanged();
  } catch {
    // non-fatal
  }
}

export function updateCameraInSystemRegistry(cameraId: string, patch: Partial<SystemCameraOption>): void {
  try {
    const raw = safeStorage.getItem('agrimap_plantation_cameras');
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed.filter((c: any) => !isLegacyFabricatedCamera(c)) : [];
    const exists = list.some((c: any) => c?.id === cameraId);
    const next = exists
      ? list.map((c: any) => (c?.id === cameraId ? { ...c, ...patch } : c))
      : list;
    safeStorage.setItem('agrimap_plantation_cameras', JSON.stringify(next));
    notifyCamerasRegistryChanged();
  } catch {
    // non-fatal
  }
}

export function removeCameraFromSystemRegistry(cameraId: string): void {
  try {
    const raw = safeStorage.getItem('agrimap_plantation_cameras');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const next = parsed.filter((c: any) => c?.id !== cameraId && !isLegacyFabricatedCamera(c));
        safeStorage.setItem('agrimap_plantation_cameras', JSON.stringify(next));
      }
    }
    notifyCamerasRegistryChanged();
  } catch {
    // non-fatal
  }
}

export function loadEnrolledTissueCameras(orgId: string): TissueMonitoredCamera[] {
  try {
    const key = `${TISSUE_CAMERAS_KEY_PREFIX}${orgId || 'personal'}`;
    const raw = safeStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const realOnly = parsed.filter((c: any) => !isLegacyFabricatedCamera(c));
    if (realOnly.length !== parsed.length) {
      safeStorage.setItem(key, JSON.stringify(realOnly));
    }
    return realOnly;
  } catch {
    return [];
  }
}

export function saveEnrolledTissueCameras(orgId: string, cameras: TissueMonitoredCamera[]): void {
  try {
    safeStorage.setItem(`${TISSUE_CAMERAS_KEY_PREFIX}${orgId || 'personal'}`, JSON.stringify(cameras));
  } catch {
    // non-fatal
  }
}

// =========================================================================
// 2. MODULE DIGESTS STORAGE (WEEKLY / MONTHLY COMPACT SUMMARIES)
// =========================================================================

export function loadCachedModuleDigests(orgId: string): ModuleDigestRecord[] {
  try {
    const raw = safeStorage.getItem(`${MODULE_DIGESTS_KEY_PREFIX}${orgId || 'personal'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedModuleDigests(orgId: string, digests: ModuleDigestRecord[]): void {
  try {
    safeStorage.setItem(`${MODULE_DIGESTS_KEY_PREFIX}${orgId || 'personal'}`, JSON.stringify(digests));
  } catch {
    // non-fatal
  }
}

// =========================================================================
// 3. REPORTS PERSISTENCE (STRICTLY ZERO IMAGE BYTES STORED) + GOD AI FEED
// =========================================================================

export function loadTissueReportsLocal(orgId: string): PlantTissueAnalysisReport[] {
  try {
    const raw = safeStorage.getItem(`${TISSUE_REPORTS_KEY_PREFIX}${orgId || 'personal'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      : [];
  } catch {
    return [];
  }
}

export async function loadTissueReports(orgId: string): Promise<PlantTissueAnalysisReport[]> {
  const local = loadTissueReportsLocal(orgId);
  if (!USE_FIREBASE) return local;
  try {
    const q = query(
      collection(db, 'plantTissueReports'),
      where('organizationId', '==', orgId || 'personal'),
      limit(60)
    );
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote = snap.docs.map((d) => d.data() as PlantTissueAnalysisReport);
    const mergedMap = new Map<string, PlantTissueAnalysisReport>();
    [...local, ...remote].forEach((r) => {
      if (r?.id) mergedMap.set(r.id, r);
    });
    const sorted = Array.from(mergedMap.values())
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 60);
    safeStorage.setItem(`${TISSUE_REPORTS_KEY_PREFIX}${orgId || 'personal'}`, JSON.stringify(sorted));
    return sorted;
  } catch {
    return local;
  }
}

export interface GodAiLearningSample {
  id: string;
  organizationId: string;
  createdAt: string;
  captureSource: 'INTEGRATED_CAMERA' | 'MANUAL_UPLOAD_GUIDED';
  cropName: string;
  sectorName: string;
  plantAgeYears?: number | null;
  phenologyStage: string;
  healthScore: number;
  pruningAction: PruningRecommendationType;
  estimatedAutumnBuds?: number | null;
  postPruningBuds?: number | null;
  springFrostLossPct: number;
  predictedYieldKgPerHa: number;
  confidencePct: number;
  hadManualIntake: boolean;
  manualIntakeFacts: string;
  provenanceSummary: string;
  discrepancyCount: number;
}

export function loadGodAiLearningSamples(): GodAiLearningSample[] {
  try {
    const raw = safeStorage.getItem(GOD_AI_LEARNING_FEED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function recordGodAiAgronomyLearningSample(report: PlantTissueAnalysisReport): string {
  const sampleId = `godai_sample_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const manualFacts = report.manualIntakeSnapshot?.enabled
    ? [
        report.manualIntakeSnapshot.plantAgeYears ? `Age:${report.manualIntakeSnapshot.plantAgeYears}y` : '',
        report.manualIntakeSnapshot.prePruningBudsPerPlant ? `PreBuds:${report.manualIntakeSnapshot.prePruningBudsPerPlant}` : '',
        report.manualIntakeSnapshot.postPruningBudsPerPlant ? `PostBuds:${report.manualIntakeSnapshot.postPruningBudsPerPlant}` : '',
        report.manualIntakeSnapshot.lastPruningDate ? `Pruned:${report.manualIntakeSnapshot.lastPruningDate}(${report.manualIntakeSnapshot.lastPruningType || ''})` : '',
        report.manualIntakeSnapshot.soilPh ? `SoilPH:${report.manualIntakeSnapshot.soilPh}` : '',
        report.manualIntakeSnapshot.minFrostTempC !== null && report.manualIntakeSnapshot.minFrostTempC !== undefined
          ? `MinFrost:${report.manualIntakeSnapshot.minFrostTempC}C`
          : '',
        report.manualIntakeSnapshot.estimatedFrostLossPct ? `FrostLoss:${report.manualIntakeSnapshot.estimatedFrostLossPct}%` : '',
        report.manualIntakeSnapshot.nutritionNotes ? `Nutr:${report.manualIntakeSnapshot.nutritionNotes.slice(0, 80)}` : '',
        report.manualIntakeSnapshot.treatmentNotes ? `Treat:${report.manualIntakeSnapshot.treatmentNotes.slice(0, 80)}` : ''
      ]
        .filter(Boolean)
        .join(' | ')
    : 'System-only telemetry';

  const provenanceSummary = (report.variantB?.dataProvenanceLedger || [])
    .map((m) => `${m.moduleKey}:${m.lastRecordDate || 'NONE'}(${m.freshness})`)
    .join(', ');

  const sample: GodAiLearningSample = {
    id: sampleId,
    organizationId: report.organizationId || 'personal',
    createdAt: report.createdAt,
    captureSource: report.captureSource,
    cropName: report.cropName,
    sectorName: report.sectorName,
    plantAgeYears: report.plantAgeYears ?? null,
    phenologyStage: report.budFrostFunnel?.detectedPhenologyStage || 'unknown',
    healthScore: report.healthScore,
    pruningAction: report.pruningAdvice?.action || 'NO_PRUNING_NEEDED',
    estimatedAutumnBuds: report.budFrostFunnel?.estimatedAutumnBudsPerPlant ?? null,
    postPruningBuds: report.budFrostFunnel?.postPruningRemainingBudsPerPlant ?? null,
    springFrostLossPct: report.budFrostFunnel?.estimatedSpringFrostLossPct ?? 0,
    predictedYieldKgPerHa: report.yieldPrediction.estimatedYieldKgPerHa,
    confidencePct: report.yieldPrediction.confidencePct,
    hadManualIntake: Boolean(report.manualIntakeSnapshot?.enabled),
    manualIntakeFacts: manualFacts,
    provenanceSummary,
    discrepancyCount: report.variantB?.discrepancies?.length || 0
  };

  try {
    const existing = loadGodAiLearningSamples();
    safeStorage.setItem(GOD_AI_LEARNING_FEED_KEY, JSON.stringify([sample, ...existing].slice(0, 200)));
  } catch {
    // non-fatal
  }

  return sampleId;
}

export async function emitPhenologySystemNotification(params: {
  orgId: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  sectorId?: string;
  deviceId?: string;
}): Promise<void> {
  const safeOrgId = (params.orgId || '').trim();
  const notifId = `notif_pheno_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const payload = {
    id: notifId,
    organizationId: safeOrgId || 'personal',
    sourceApp: 'vision' as const,
    severity: params.severity,
    title: params.title.slice(0, 175),
    message: params.message.slice(0, 980),
    ...(params.sectorId ? { sectorId: params.sectorId.slice(0, 120) } : {}),
    ...(params.deviceId ? { deviceId: params.deviceId.slice(0, 120) } : {}),
    isRead: false,
    createdAt: new Date().toISOString()
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('agrimap:phenology_alert', { detail: payload }));
  }

  if (USE_FIREBASE && safeOrgId && safeOrgId !== 'personal') {
    try {
      await setDoc(doc(db, 'systemNotifications', notifId), payload);
    } catch {
      // non-fatal if user is offline or personal scope
    }
  }
}

export async function saveTissueReport(report: PlantTissueAnalysisReport): Promise<PlantTissueAnalysisReport> {
  const godAiSampleId = recordGodAiAgronomyLearningSample(report);

  // Enforce zero stored image bytes defensively before any persistence
  const sanitizedReport: PlantTissueAnalysisReport = stripUndefined({
    ...report,
    fedToGodAiTraining: true,
    godAiSampleId,
    imagePurgedAfterAnalysis: true,
    storedImageBytes: 0,
    purgedAt: report.purgedAt || new Date().toISOString()
  });
  delete (sanitizedReport as any).imageDataUrl;
  delete (sanitizedReport as any).base64Image;

  const orgId = sanitizedReport.organizationId || 'personal';
  const existing = loadTissueReportsLocal(orgId);
  const next = [sanitizedReport, ...existing.filter((r) => r.id !== sanitizedReport.id)].slice(0, 60);
  try {
    safeStorage.setItem(`${TISSUE_REPORTS_KEY_PREFIX}${orgId}`, JSON.stringify(next));
  } catch {
    // non-fatal
  }

  if (USE_FIREBASE) {
    setDoc(doc(db, 'plantTissueReports', sanitizedReport.id), sanitizedReport).catch(() => {});
  }

  // Feed compact multi-variant + manual intake insight into Zero-Lag Knowledge Base for God AI learning
  try {
    const manualSnippet = sanitizedReport.variantC?.intakeUsed
      ? `Manual Intake (Variant C): ${sanitizedReport.variantC.intakeBasedDiagnosis.slice(0, 220)} | Intake Yield: ${sanitizedReport.variantC.intakeBasedYieldKgPerHa} kg/ha.`
      : '';
    const pruningSnippet = `Pruning Advice: ${sanitizedReport.pruningAdvice.action} (${sanitizedReport.pruningAdvice.urgency}) — ${sanitizedReport.pruningAdvice.rationale.slice(0, 160)}`;
    const funnelSnippet = `Phenology: ${sanitizedReport.budFrostFunnel.detectedPhenologyStage}, Post-Pruning Buds: ${sanitizedReport.budFrostFunnel.postPruningRemainingBudsPerPlant ?? 'n/a'}, Frost Loss: ${sanitizedReport.budFrostFunnel.estimatedSpringFrostLossPct}%.`;

    enqueueZeroLagKnowledgeIndex({
      organizationId: orgId,
      crop: sanitizedReport.cropName,
      yieldKgPerHa: sanitizedReport.yieldPrediction.estimatedYieldKgPerHa,
      sourceModule: 'agronomy',
      categoryTag: '#phenology_tissue_god_ai',
      title: `AI Tissue & Phenology: ${sanitizedReport.sectorName} (${sanitizedReport.healthScore}/100 · ${sanitizedReport.budFrostFunnel.detectedPhenologyStage})`,
      rawText: [
        `Source: ${sanitizedReport.captureSource}. Sector: ${sanitizedReport.sectorName}, Crop: ${sanitizedReport.cropName}, Age: ${sanitizedReport.plantAgeYears ?? 'n/a'}y.`,
        `Variant A (Vision Only): ${sanitizedReport.variantA.visualHealthScore}/100 — ${sanitizedReport.variantA.visualOnlyDiagnosis.slice(0, 220)}`,
        `Variant B (System Correlated): ${sanitizedReport.variantB.correlatedHealthScore}/100 — ${sanitizedReport.variantB.correlatedDiagnosis.slice(0, 220)}`,
        manualSnippet,
        funnelSnippet,
        pruningSnippet,
        `Yield Forecast: ${sanitizedReport.yieldPrediction.estimatedYieldKgPerHa} kg/ha (${sanitizedReport.yieldPrediction.estimatedTotalTons} t, ${sanitizedReport.yieldPrediction.confidencePct}% confidence).`
      ]
        .filter(Boolean)
        .join(' '),
      problemSummary: sanitizedReport.overallDiagnosis.slice(0, 320),
      solutionProtocol: [
        pruningSnippet,
        ...sanitizedReport.nutritionRecommendations.slice(0, 2),
        ...sanitizedReport.treatmentRecommendations.slice(0, 2)
      ]
        .join('; ')
        .slice(0, 480),
      linkedModuleRef: `/tissue-analysis/${sanitizedReport.sectorName}`,
      authorId: sanitizedReport.createdByUserId || 'system',
      authorName: sanitizedReport.createdByName || 'AI Tissue & Phenology Engine'
    });
  } catch {
    // non-fatal
  }

  // Emit automatic Notification Hub alert for urgent pruning or critical discrepancies
  if (sanitizedReport.pruningAdvice?.shouldEmitNotification) {
    emitPhenologySystemNotification({
      orgId,
      severity: sanitizedReport.pruningAdvice.urgency === 'HIGH' ? 'critical' : 'warning',
      title: `AI Pruning Advisory — ${sanitizedReport.sectorName}`,
      message: sanitizedReport.pruningAdvice.notificationMessage || sanitizedReport.pruningAdvice.rationale,
      sectorId: sanitizedReport.sectorId,
      deviceId: sanitizedReport.cameraIds[0]
    }).catch(() => {});
  }

  const criticalDiscrepancy = (sanitizedReport.variantB?.discrepancies || []).find(
    (d) => d.severity === 'CRITICAL' || d.severity === 'WARNING'
  );
  if (criticalDiscrepancy) {
    emitPhenologySystemNotification({
      orgId,
      severity: criticalDiscrepancy.severity === 'CRITICAL' ? 'critical' : 'warning',
      title: `Data Discrepancy — ${sanitizedReport.sectorName}`,
      message: `${criticalDiscrepancy.title}: ${criticalDiscrepancy.recommendedUserAction}`,
      sectorId: sanitizedReport.sectorId,
      deviceId: sanitizedReport.cameraIds[0]
    }).catch(() => {});
  }

  return sanitizedReport;
}

export async function deleteTissueReport(orgId: string, reportId: string): Promise<void> {
  const existing = loadTissueReportsLocal(orgId);
  const next = existing.filter((r) => r.id !== reportId);
  safeStorage.setItem(`${TISSUE_REPORTS_KEY_PREFIX}${orgId || 'personal'}`, JSON.stringify(next));
  if (USE_FIREBASE) {
    deleteDoc(doc(db, 'plantTissueReports', reportId)).catch(() => {});
  }
}

// =========================================================================
// 4. MODULE DIGEST & PROVENANCE BUILDER (6 MODULES WITH EXACT DATES)
// =========================================================================

export function buildTissueCorrelationContext(params: {
  orgId: string;
  sectorId?: string;
  sectorName: string;
  cropName: string;
  areaHa?: number;
  plantAgeYears?: number | null;
  phenologyStage?: PhenologySeasonStage;
  plantationFeatures?: PlantationFeature[];
  soilAnalysisResult?: SoilAnalysisResult | null;
  nutritionPlans?: NutritionPlan[];
  planExecutions?: PlanExecution[];
  workAssignments?: WorkAssignment[];
  dailyLogs?: DailyLogEntry[];
  harvestEvents?: HarvestEvent[];
  harvestEntries?: HarvestEntry[];
  installedDevices?: any[];
  historicalReports: PlantTissueAnalysisReport[];
  manualIntake?: ManualAgronomyIntake | null;
}): TissueCorrelationContext {
  const nowIso = new Date().toISOString();
  const features = params.plantationFeatures || [];
  const sectorFeature = features.find(
    (f) => f.id === params.sectorId || f.name?.toLowerCase() === params.sectorName.toLowerCase()
  );
  const detectedAreaHa =
    Number(params.areaHa) ||
    Number((sectorFeature as any)?.areaHectares) ||
    Number((sectorFeature as any)?.area) ||
    Math.max(
      1,
      features
        .filter((f) => f.type === 'area' || f.type === 'sector' || f.type === 'boundary')
        .reduce((acc, f) => acc + (Number((f as any).areaHectares || (f as any).area) || 0), 0)
    ) ||
    2.5;

  // --- MODULE 1: SOIL ANALYSIS ---
  const soilLines: string[] = [];
  let soilLastDate: string | null = null;
  if (params.soilAnalysisResult) {
    const s: any = params.soilAnalysisResult;
    soilLastDate = parseIsoDateOrNull(s.date || s.analyzedAt || s.createdAt || s.sampleDate) || nowIso.slice(0, 10);
    if (s.summary || s.soilSummary) soilLines.push(String(s.summary || s.soilSummary).slice(0, 320));
    if (s.ph || s.soilPh) soilLines.push(`pH: ${s.ph || s.soilPh}`);
    if (Array.isArray(s.parameters)) {
      soilLines.push(
        s.parameters
          .slice(0, 8)
          .map((p: any) => `${p.name || p.parameter}: ${p.value} ${p.unit || ''} (${p.status || ''})`)
          .join('; ')
      );
    }
    if (Array.isArray(s.recommendations)) {
      soilLines.push(`Soil Recs: ${s.recommendations.slice(0, 3).join('; ')}`);
    }
  }
  const hasSoilData = soilLines.length > 0;
  const soilDays = daysBetweenIso(soilLastDate);
  const soilDigest: ModuleDigestRecord = {
    moduleKey: 'soil',
    labelKa: 'ნიადაგის ანალიზი',
    labelEn: 'Soil Analysis',
    lastRecordDate: soilLastDate,
    daysSinceUpdate: soilDays,
    freshness: hasSoilData ? computeFreshness(soilDays, 180, 365) : 'MISSING',
    digestSummary: hasSoilData
      ? soilLines.join(' | ').slice(0, 420)
      : 'No lab soil analysis uploaded in system.',
    recordCount: hasSoilData ? 1 : 0,
    sourceType: hasSoilData ? 'SYSTEM_AUTO' : 'NONE',
    computedAt: nowIso
  };

  // --- MODULE 2: NUTRITION PLANS & EXECUTIONS ---
  const nutritionLines: string[] = [];
  const nutritionDates: string[] = [];
  (params.nutritionPlans || []).slice(0, 6).forEach((plan: any) => {
    const d = parseIsoDateOrNull(plan.updatedAt || plan.createdAt || plan.startDate);
    if (d) nutritionDates.push(d);
    const elements = Array.isArray(plan.elements)
      ? plan.elements.slice(0, 5).map((e: any) => `${e.name || e.nutrient} ${e.dosage || e.amount || ''}`).join(', ')
      : '';
    nutritionLines.push(
      `Plan "${plan.name || plan.title || 'Nutrition'}" (${plan.stage || plan.crop || params.cropName}, status: ${plan.status || 'active'}): ${elements || plan.notes || ''}`
    );
  });
  (params.planExecutions || []).slice(0, 10).forEach((exec: any) => {
    const d = parseIsoDateOrNull(exec.date || exec.executedAt || exec.createdAt);
    if (d) nutritionDates.push(d);
    nutritionLines.push(
      `Applied [${d || 'undated'}] ${exec.planName || exec.title || ''}: ${exec.status || 'completed'} ${exec.notes ? `(${String(exec.notes).slice(0, 70)})` : ''}`
    );
  });
  nutritionDates.sort((a, b) => b.localeCompare(a));
  const nutritionLastDate = nutritionDates[0] || null;
  const nutritionDays = daysBetweenIso(nutritionLastDate);
  const hasNutritionData = nutritionLines.length > 0;
  const nutritionDigest: ModuleDigestRecord = {
    moduleKey: 'nutrition',
    labelKa: 'კვება და ფერტიგაცია',
    labelEn: 'Nutrition & Fertigation',
    lastRecordDate: nutritionLastDate,
    daysSinceUpdate: nutritionDays,
    freshness: hasNutritionData ? computeFreshness(nutritionDays, 30, 90) : 'MISSING',
    digestSummary: hasNutritionData
      ? nutritionLines.slice(0, 4).join(' | ').slice(0, 420)
      : 'No prescribed or executed nutrition plans logged.',
    recordCount: (params.nutritionPlans?.length || 0) + (params.planExecutions?.length || 0),
    sourceType: hasNutritionData ? 'SYSTEM_AUTO' : 'NONE',
    computedAt: nowIso
  };

  // --- MODULE 3: FIELD WORK, PRUNING & TREATMENTS ---
  const workLines: string[] = [];
  const workDates: string[] = [];
  let lastPruningDateFound: string | null = null;
  (params.workAssignments || []).slice(0, 14).forEach((w: any) => {
    const d = parseIsoDateOrNull(w.completedAt || w.date || w.scheduledDate || w.createdAt);
    if (d) workDates.push(d);
    const titleStr = String(w.title || w.workType || 'Field Work');
    if (/prun|გასხვლ|გამოხშირ/i.test(titleStr + ' ' + String(w.notes || '')) && d && (!lastPruningDateFound || d > lastPruningDateFound)) {
      lastPruningDateFound = d;
    }
    workLines.push(
      `Work [${d || 'undated'}] ${titleStr} (${w.status || 'scheduled'}) — ${w.sectorName || w.location || params.sectorName}${w.notes ? ` | ${String(w.notes).slice(0, 70)}` : ''}`
    );
  });
  (params.dailyLogs || []).slice(0, 10).forEach((log: any) => {
    const d = parseIsoDateOrNull(log.date || log.createdAt);
    if (d) workDates.push(d);
    const textStr = String(log.content || log.notes || '');
    if (/prun|გასხვლ|გამოხშირ/i.test(textStr + ' ' + String(log.category || '')) && d && (!lastPruningDateFound || d > lastPruningDateFound)) {
      lastPruningDateFound = d;
    }
    if (textStr || log.category) {
      workLines.push(`Log [${d || 'undated'}] ${log.category || 'Agronomy'}: ${textStr.slice(0, 100)}`);
    }
  });
  workDates.sort((a, b) => b.localeCompare(a));
  const workLastDate = workDates[0] || null;
  const workDays = daysBetweenIso(workLastDate);
  const hasWorkData = workLines.length > 0;
  const workDigest: ModuleDigestRecord = {
    moduleKey: 'work_pruning',
    labelKa: 'სამუშაოები, გასხვლა და წამლობა',
    labelEn: 'Field Work, Pruning & Spraying',
    lastRecordDate: workLastDate,
    daysSinceUpdate: workDays,
    freshness: hasWorkData ? computeFreshness(workDays, 21, 60) : 'MISSING',
    digestSummary: hasWorkData
      ? `${lastPruningDateFound ? `Last Pruning Log: ${lastPruningDateFound}. ` : 'No pruning log recorded recently. '}${workLines.slice(0, 3).join(' | ')}`.slice(0, 420)
      : 'No spraying, pruning, or field work logs recorded in system.',
    recordCount: (params.workAssignments?.length || 0) + (params.dailyLogs?.length || 0),
    sourceType: hasWorkData ? 'SYSTEM_AUTO' : 'NONE',
    computedAt: nowIso
  };

  // --- MODULE 4: WEATHER, CHILL HOURS & FROST LOGS ---
  const weatherLines: string[] = [];
  let weatherLastDate: string | null = null;
  let weatherCount = 0;
  try {
    const rawCachedWeather = safeStorage.getItem('agrimap_cached_weather_data');
    if (rawCachedWeather) {
      const cw = JSON.parse(rawCachedWeather);
      weatherLastDate = parseIsoDateOrNull(cw.updatedAt || cw.timestamp) || nowIso.slice(0, 10);
      weatherCount += 1;
      weatherLines.push(
        `Current Weather [${weatherLastDate}]: ${cw.tempC ?? 'n/a'}°C, Humidity ${cw.humidityPct ?? 'n/a'}%, Rain ${cw.dailyRainTotalMm ?? 0}mm, Frost Risk: ${cw.frostRisk || 'LOW'}`
      );
    }
    const rawWeatherLogs = safeStorage.getItem('agrimap_weather_history_logs');
    if (rawWeatherLogs) {
      const logs = JSON.parse(rawWeatherLogs);
      if (Array.isArray(logs) && logs.length > 0) {
        weatherCount += logs.length;
        const sortedLogs = [...logs].sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));
        const latestLogDate = parseIsoDateOrNull(sortedLogs[0]?.date);
        if (latestLogDate && (!weatherLastDate || latestLogDate > weatherLastDate)) {
          weatherLastDate = latestLogDate;
        }
        const recent30 = sortedLogs.slice(0, 30);
        const minTemp = Math.min(...recent30.map((l: any) => Number(l.minTempC ?? 99)));
        const frostDays = recent30.filter((l: any) => l.frostRecorded || Number(l.minTempC ?? 99) <= 0).length;
        const totalChill = sortedLogs.reduce((acc: number, l: any) => acc + (Number(l.chillHours) || 0), 0);
        const rain30 = recent30.reduce((acc: number, l: any) => acc + (Number(l.rainMm) || 0), 0);
        weatherLines.push(
          `30d Weather Digest: MinTemp ${Number.isFinite(minTemp) && minTemp < 90 ? `${minTemp.toFixed(1)}°C` : 'n/a'}, Frost Days: ${frostDays}, Cumulative Chill Hours: ${Math.round(totalChill)}h, 30d Rain: ${rain30.toFixed(1)}mm`
        );
      }
    }
  } catch {
    // ignore
  }
  const hasWeatherData = weatherLines.length > 0;
  const weatherDays = daysBetweenIso(weatherLastDate);
  const weatherDigest: ModuleDigestRecord = {
    moduleKey: 'weather_frost',
    labelKa: 'ამინდი, ყინვები და Chill Hours',
    labelEn: 'Weather, Frost & Chill Hours',
    lastRecordDate: weatherLastDate,
    daysSinceUpdate: weatherDays,
    freshness: hasWeatherData ? computeFreshness(weatherDays, 7, 30) : 'MISSING',
    digestSummary: hasWeatherData
      ? weatherLines.join(' | ').slice(0, 420)
      : 'No live or historical weather/frost statistics cached yet.',
    recordCount: weatherCount,
    sourceType: hasWeatherData ? 'SYSTEM_AUTO' : 'NONE',
    computedAt: nowIso
  };

  // --- MODULE 5: IOT SOIL / FIELD SENSORS ---
  const sensorLines: string[] = [];
  let sensorLastDate: string | null = null;
  let sensorCount = 0;
  try {
    const rawSoilTele = safeStorage.getItem('agrimap_soil_telemetry_latest');
    if (rawSoilTele) {
      const st = JSON.parse(rawSoilTele);
      sensorLastDate = parseIsoDateOrNull(st.timestamp || st.updatedAt || st.recordedAt) || nowIso.slice(0, 10);
      sensorCount += 1;
      sensorLines.push(
        `Soil Probe [${sensorLastDate}]: pH ${st.soil_ph ?? st.ph ?? 'n/a'}, EC ${st.soil_ec ?? st.ec ?? 'n/a'} dS/m, Moisture ${st.moisture ?? 'n/a'}%, Temp ${st.temp_c ?? 'n/a'}°C`
      );
    }
  } catch {
    // ignore
  }
  const activeIoTSensors = (params.installedDevices || []).filter((d: any) =>
    ['SOIL_SENSOR', 'WEATHER_STATION', 'IOT_SENSOR', 'MOISTURE_PROBE'].includes(String(d?.type || '').toUpperCase())
  );
  if (activeIoTSensors.length > 0) {
    sensorCount += activeIoTSensors.length;
    sensorLines.push(
      `Connected IoT Probes (${activeIoTSensors.length}): ${activeIoTSensors.slice(0, 3).map((d: any) => `${d.name} (${d.status || 'ONLINE'})`).join(', ')}`
    );
    if (!sensorLastDate) sensorLastDate = nowIso.slice(0, 10);
  }
  const hasSensorData = sensorLines.length > 0;
  const sensorDays = daysBetweenIso(sensorLastDate);
  const sensorDigest: ModuleDigestRecord = {
    moduleKey: 'sensors',
    labelKa: 'IoT სენსორები (ნიადაგი/მიკროკლიმატი)',
    labelEn: 'IoT Soil & Microclimate Sensors',
    lastRecordDate: sensorLastDate,
    daysSinceUpdate: sensorDays,
    freshness: hasSensorData ? computeFreshness(sensorDays, 3, 14) : 'MISSING',
    digestSummary: hasSensorData
      ? sensorLines.join(' | ').slice(0, 420)
      : 'No field IoT sensors connected or reporting.',
    recordCount: sensorCount,
    sourceType: hasSensorData ? 'SYSTEM_AUTO' : 'NONE',
    computedAt: nowIso
  };

  // --- MODULE 6: HISTORICAL TISSUE & PHENOLOGY SCANS ---
  const histReports = (params.historicalReports || []).slice(0, 6);
  const histLastDate = histReports[0]?.analysisDate || null;
  const histDays = daysBetweenIso(histLastDate);
  const historyDigest: ModuleDigestRecord = {
    moduleKey: 'history',
    labelKa: 'წინა ვიზუალური/ფენოლოგიური ისტორია',
    labelEn: 'Prior Visual & Phenology History',
    lastRecordDate: histLastDate,
    daysSinceUpdate: histDays,
    freshness: histReports.length > 0 ? computeFreshness(histDays, 14, 45) : 'MISSING',
    digestSummary:
      histReports.length > 0
        ? `Last scan [${histLastDate}]: Health ${histReports[0].healthScore}/100, Trend ${histReports[0].trendDirection}, Forecast ${histReports[0].yieldPrediction.estimatedYieldKgPerHa} kg/ha (${histReports.length} total scans).`
        : 'Baseline scan — no prior phenology/tissue history yet.',
    recordCount: histReports.length,
    sourceType: histReports.length > 0 ? 'SYSTEM_AUTO' : 'NONE',
    computedAt: nowIso
  };

  const moduleDigests: ModuleDigestRecord[] = [
    soilDigest,
    nutritionDigest,
    workDigest,
    weatherDigest,
    sensorDigest,
    historyDigest
  ];

  // Persist compact weekly/monthly module digest cache for this org
  saveCachedModuleDigests(params.orgId || 'personal', moduleDigests);

  return {
    organizationId: params.orgId || 'personal',
    soilAnalysisSummary: hasSoilData ? soilLines.join('\n') : 'MISSING: No lab soil report recorded in system.',
    hasSoilData,
    nutritionSummary: hasNutritionData ? nutritionLines.join('\n') : 'MISSING: No nutrition plans or executions logged.',
    hasNutritionData,
    treatmentsAndWorkSummary: hasWorkData ? workLines.join('\n') : 'MISSING: No field work, pruning, or spraying logs recorded.',
    hasWorkData,
    weatherAndFrostSummary: hasWeatherData ? weatherLines.join('\n') : 'MISSING: No weather or frost logs recorded.',
    hasWeatherData,
    sensorsSummary: hasSensorData ? sensorLines.join('\n') : 'MISSING: No IoT sensors connected.',
    hasSensorData,
    moduleDigests,
    orchardAreaHa: Number(detectedAreaHa.toFixed(2)),
    cropName: params.cropName || 'Blueberry / Orchard Crop',
    sectorName: params.sectorName || 'All Monitored Sectors',
    plantAgeYears: params.plantAgeYears ?? params.manualIntake?.plantAgeYears ?? null,
    phenologyStage: params.phenologyStage || params.manualIntake?.phenologyStage || 'auto_detect',
    historicalReports: histReports,
    manualIntake: params.manualIntake || null
  };
}

// =========================================================================
// 5. LIVE EPHEMERAL 4-SEASON AI VISION & A/B/C CORRELATION ENGINE
// =========================================================================

export interface EphemeralCameraFrame {
  cameraId: string;
  cameraName: string;
  sectorName: string;
  base64Data: string; // Raw base64 without data:... prefix — PURGED immediately after call
  mimeType: string;
}

function buildManualIntakePromptBlock(intake?: ManualAgronomyIntake | null): string {
  if (!intake || !intake.enabled) return 'NO MANUAL USER INTAKE PROVIDED.';
  const lines: string[] = [];
  if (intake.plantAgeYears !== null && intake.plantAgeYears !== undefined) {
    lines.push(`- Plant Age: ${intake.plantAgeYears} years`);
  }
  lines.push(`- User Selected Phenology Stage: ${intake.phenologyStage}`);
  if (intake.knowsBudCount) {
    lines.push(`- Pre-Pruning Bud Count (Autumn/Winter): ${intake.prePruningBudsPerPlant ?? 'not specified'} buds/plant`);
    lines.push(`- Post-Pruning Remaining Buds: ${intake.postPruningBudsPerPlant ?? 'not specified'} buds/plant`);
  } else {
    lines.push('- User does NOT know exact bud count (estimate visually from photo).');
  }
  if (intake.lastPruningDate || (intake.lastPruningType && intake.lastPruningType !== 'unknown')) {
    lines.push(`- Last Pruning: ${intake.lastPruningDate || 'date unknown'} (Type: ${intake.lastPruningType || 'unspecified'})`);
  }
  if (intake.soilAnalysisDate || intake.soilPh || intake.soilNotes) {
    lines.push(`- Manual Soil Info [${intake.soilAnalysisDate || 'date unspecified'}]: pH=${intake.soilPh ?? 'n/a'}, Notes: ${intake.soilNotes || 'none'}`);
  }
  if (intake.lastNutritionDate || intake.nutritionNotes) {
    lines.push(`- Manual Nutrition Info [${intake.lastNutritionDate || 'date unspecified'}]: ${intake.nutritionNotes || 'none'}`);
  }
  if (intake.lastTreatmentDate || intake.treatmentNotes) {
    lines.push(`- Manual Treatment/Spraying Info [${intake.lastTreatmentDate || 'date unspecified'}]: ${intake.treatmentNotes || 'none'}`);
  }
  if (intake.weatherSummary || intake.minFrostTempC !== null || intake.estimatedFrostLossPct !== null) {
    lines.push(
      `- Manual Weather & Frost Info: MinTemp=${intake.minFrostTempC ?? 'n/a'}°C, Observed Frost Loss=${intake.estimatedFrostLossPct ?? 'n/a'}%, Notes=${intake.weatherSummary || 'none'}`
    );
  }
  if (intake.manualSensorNotes) {
    lines.push(`- Manual Handheld/Sensor Readings: ${intake.manualSensorNotes}`);
  }
  if (intake.farmerObservations) {
    lines.push(`- Farmer Direct Observations: ${intake.farmerObservations}`);
  }
  return lines.join('\n');
}

export async function runEphemeralPlantTissueAnalysis(params: {
  frames: EphemeralCameraFrame[];
  context: TissueCorrelationContext;
  language: 'ka' | 'en';
  captureSource: 'INTEGRATED_CAMERA' | 'MANUAL_UPLOAD_GUIDED';
  sectorId?: string;
  currentUserId?: string;
  currentUserName?: string;
}): Promise<PlantTissueAnalysisReport> {
  const isKa = params.language === 'ka';
  const prevReport = params.context.historicalReports[0] || null;
  const effectiveStage =
    params.context.phenologyStage === 'auto_detect'
      ? inferCurrentPhenologyStage()
      : params.context.phenologyStage;

  const provenanceBlock = params.context.moduleDigests
    .map(
      (d) =>
        `- ${d.moduleKey} (${d.labelEn}): Last Date=${d.lastRecordDate || 'NONE'}, DaysOld=${d.daysSinceUpdate ?? 'N/A'}, Status=${d.freshness} | Digest: ${d.digestSummary}`
    )
    .join('\n');

  const historySummary =
    params.context.historicalReports.length > 0
      ? params.context.historicalReports
          .slice(0, 4)
          .map(
            (r) =>
              `- [${r.analysisDate}] Stage:${r.budFrostFunnel?.detectedPhenologyStage || 'leaf'}, Health:${r.healthScore}/100, PostPruningBuds:${r.budFrostFunnel?.postPruningRemainingBudsPerPlant ?? 'n/a'}, FrostLoss:${r.budFrostFunnel?.estimatedSpringFrostLossPct ?? 0}%, Yield:${r.yieldPrediction.estimatedYieldKgPerHa} kg/ha, Diagnosis:${r.overallDiagnosis.slice(0, 120)}`
          )
          .join('\n')
      : 'No prior visual/phenology scans yet (baseline scan).';

  const cameraListText = params.frames
    .map((f, idx) => `Image ${idx + 1}: "${f.cameraName}" (Sector: ${f.sectorName})`)
    .join('\n');

  const hasManualIntake = Boolean(params.context.manualIntake?.enabled);

  const promptText = `You are a precision 4-season orchard agronomist, pomologist, plant pathologist, and yield forecasting specialist.
Analyze the attached close-up plant image(s) — which may depict WINTER DORMANT STEMS & BUDS, SPRING BUD-BREAK / FLOWERING / FROST DAMAGE, SUMMER LEAVES & FRUIT, or AUTUMN BUD-SET.

RESPOND STRICTLY IN ${isKa ? 'GEORGIAN (ქართულ ენაზე)' : 'ENGLISH'} inside valid JSON matching the schema.

TODAY'S DATE: ${new Date().toISOString().slice(0, 10)}
EXPECTED / HINTED PHENOLOGY STAGE: ${effectiveStage} (override if photo visually shows a different stage!)
PLANT AGE: ${params.context.plantAgeYears ? `${params.context.plantAgeYears} years` : 'not explicitly stated — infer carefully from wood thickness/architecture if visible'}
ORCHARD: Sector "${params.context.sectorName}", Crop "${params.context.cropName}", Area ${params.context.orchardAreaHa} ha
IMAGES (${params.frames.length}):
${cameraListText}

=================================================================
SYSTEM MODULE DIGESTS & DATA PROVENANCE (WITH EXACT DATES):
=================================================================
${provenanceBlock}

DETAILED SYSTEM RECORDS:
1) SOIL: ${params.context.soilAnalysisSummary}
2) NUTRITION: ${params.context.nutritionSummary}
3) WORK / PRUNING / TREATMENTS: ${params.context.treatmentsAndWorkSummary}
4) WEATHER & FROST: ${params.context.weatherAndFrostSummary}
5) IOT SENSORS: ${params.context.sensorsSummary}
6) PRIOR SCANS:
${historySummary}

=================================================================
USER MANUAL QUESTIONNAIRE INTAKE (FOR SEPARATE VARIANT C OUTPUT):
=================================================================
${buildManualIntakePromptBlock(params.context.manualIntake)}

=================================================================
STRICT ANALYTICAL RULES (MUST FOLLOW ALL 5):
=================================================================
1. SEPARATE VARIANT A (PURE VISION GROUND TRUTH):
   - Analyze ONLY what is visible in the photo(s) without relying on old/missing logs.
   - Inspect: leaves (if present), dormant stems/canes/bark, fruiting vs vegetative buds, flowers/frost necrosis, visible pruning cuts, pests/diseases. Never fabricate symptoms absent from the image(s).
2. SEPARATE VARIANT B (VISION + SYSTEM MODULE DIGESTS & DISCREPANCY CHECK):
   - Correlate Variant A with ONLY the available system digests above. Explicitly acknowledge which modules are FRESH vs STALE vs MISSING.
   - CRITICAL DISCREPANCY DETECTION: If the photo visually shows an event (e.g., fresh pruning cuts, reduced canopy/branches, severe frost burn, or fresh spray residue) that is NOT recorded in the system logs (or the log is stale/months old), explicitly report it in "discrepancies" with a clear recommendation to confirm/log it!
3. SEPARATE VARIANT C (MANUAL USER INTAKE OUTPUT — ONLY WHEN MANUAL INTAKE IS PROVIDED):
   - If Manual Intake was provided, compute a dedicated, independent Variant C diagnosis and yield forecast based specifically on the photo(s) + the user's questionnaire answers (bud counts, pruning date, soil pH, frost loss, nutrition/treatments).
4. PRUNING DECISION ENGINE (PLANT AGE + WOOD + BUD LOAD):
   - Based on plant age, stem density, bud load, and phenology, decide action: HEAVY_REJUVENATION_CUT (მძიმე გასხვლა / გადაჭრა), HALF_THINNING (ნახევრად გამოხშირვა), LIGHT_SANITARY (მსუბუქი/სანიტარული), or NO_PRUNING_NEEDED.
   - Set shouldEmitNotification=true if pruning action or frost protection requires immediate grower attention, and craft a concise alert message.
5. BUD -> PRUNING -> SPRING FROST -> YIELD FUNNEL:
   - Estimate/track: baseline autumn buds/plant, post-pruning remaining buds/plant, spring frost damage %, surviving productive buds/plant, stem & wood health score (0-100), and final orchard yield forecast (kg/ha, total kg for ${params.context.orchardAreaHa} ha).
   - Compare trend vs previous scan (${prevReport ? prevReport.healthScore : 'none'}) -> IMPROVING / REGRESSING / STABLE / BASELINE.`;

  const parts: any[] = [{ text: promptText }];
  params.frames.slice(0, 4).forEach((frame) => {
    parts.push({
      inlineData: {
        mimeType: frame.mimeType || 'image/jpeg',
        data: frame.base64Data
      }
    });
  });

  const response = await executeGeminiCall({
    taskCategory: 'agronomy_deep',
    contents: [{ role: 'user', parts }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          healthScore: { type: Type.NUMBER },
          chlorophyllIndex: { type: Type.NUMBER },
          trendDirection: { type: Type.STRING },
          trendDeltaScore: { type: Type.NUMBER },
          progressRegressionSummary: { type: Type.STRING },
          overallDiagnosis: { type: Type.STRING },
          detectedDiseasesOrPests: { type: Type.ARRAY, items: { type: Type.STRING } },
          abioticStressFactors: { type: Type.ARRAY, items: { type: Type.STRING } },
          nutrientFindings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                element: { type: Type.STRING },
                status: { type: Type.STRING },
                severity: { type: Type.STRING },
                visualEvidence: { type: Type.STRING }
              }
            }
          },
          // 4-Season Bud / Stem / Frost Funnel
          detectedPhenologyStage: { type: Type.STRING },
          estimatedAutumnBudsPerPlant: { type: Type.NUMBER },
          postPruningRemainingBudsPerPlant: { type: Type.NUMBER },
          estimatedSpringFrostLossPct: { type: Type.NUMBER },
          survivingProductiveBudsPerPlant: { type: Type.NUMBER },
          stemAndWoodHealthScore: { type: Type.NUMBER },
          budDensityAssessment: { type: Type.STRING },
          frostImpactSummary: { type: Type.STRING },
          // Pruning Decision
          pruningAction: { type: Type.STRING },
          pruningUrgency: { type: Type.STRING },
          pruningPlantAgeContext: { type: Type.STRING },
          pruningRationale: { type: Type.STRING },
          targetBudRetentionPct: { type: Type.NUMBER },
          shouldEmitPruningNotification: { type: Type.BOOLEAN },
          pruningNotificationMessage: { type: Type.STRING },
          // Variant A (Pure Vision)
          variantAVisualHealthScore: { type: Type.NUMBER },
          variantADetectedPhenologyLabel: { type: Type.STRING },
          variantAVisualOnlyDiagnosis: { type: Type.STRING },
          variantAVisibleStructuralSigns: { type: Type.ARRAY, items: { type: Type.STRING } },
          variantAVisualOnlyYieldRangeKgPerHa: { type: Type.STRING },
          // Variant B (System-Correlated + Discrepancies)
          variantBCorrelatedHealthScore: { type: Type.NUMBER },
          variantBCorrelatedDiagnosis: { type: Type.STRING },
          discrepancies: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                severity: { type: Type.STRING },
                moduleKey: { type: Type.STRING },
                title: { type: Type.STRING },
                visualEvidence: { type: Type.STRING },
                systemRecordState: { type: Type.STRING },
                recommendedUserAction: { type: Type.STRING }
              }
            }
          },
          // Variant C (Manual Intake Separate Output)
          variantCIntakeHealthScore: { type: Type.NUMBER },
          variantCIntakeBasedDiagnosis: { type: Type.STRING },
          variantCIntakeBasedYieldKgPerHa: { type: Type.NUMBER },
          variantCKeyFactorsFromUserInput: { type: Type.ARRAY, items: { type: Type.STRING } },
          variantCRecommendedNextLogs: { type: Type.ARRAY, items: { type: Type.STRING } },
          // Cross-correlation
          soilComparison: { type: Type.STRING },
          nutritionComparison: { type: Type.STRING },
          treatmentWorkComparison: { type: Type.STRING },
          weatherAndFrostComparison: { type: Type.STRING },
          sensorComparison: { type: Type.STRING },
          nutritionRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          treatmentRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          // Yield prediction
          estimatedYieldKgPerHa: { type: Type.NUMBER },
          estimatedTotalOrchardKg: { type: Type.NUMBER },
          varianceVsBaselinePct: { type: Type.NUMBER },
          projectedQualityGrade: { type: Type.STRING },
          confidencePct: { type: Type.NUMBER },
          confidenceExplanation: { type: Type.STRING },
          harvestWindowEstimate: { type: Type.STRING },
          keyYieldDrivers: { type: Type.ARRAY, items: { type: Type.STRING } }
        }
      }
    }
  });

  if (response?.isAutonomousFallback) {
    throw new Error(
      isKa
        ? 'AI ქსოვილისა და ფენოლოგიის ანალიზისთვის საჭიროა აქტიური Cloud Vision AI გასაღები (Settings → Secrets → GEMINI_API_KEY). ცრუ დიაგნოზი არ დაგენერირდა.'
        : 'Live Cloud Vision AI is required for Plant Tissue & Phenology Analysis (check GEMINI_API_KEY in Settings → Secrets). No fabricated diagnosis was generated.'
    );
  }

  let rawText = (response?.text || '').trim();
  if (rawText.includes('```json')) {
    rawText = rawText.split('```json')[1].split('```')[0];
  } else if (rawText.includes('```')) {
    rawText = rawText.split('```')[1].split('```')[0];
  }

  const parsed = JSON.parse(rawText.trim());
  const nowIso = new Date().toISOString();

  const healthScore = Math.min(100, Math.max(0, Math.round(Number(parsed.healthScore) || 76)));
  const chlorophyllIndex = Math.min(100, Math.max(0, Math.round(Number(parsed.chlorophyllIndex) || healthScore)));
  const rawTrend = String(parsed.trendDirection || '').toUpperCase();
  const trendDirection: TissueTrendDirection =
    rawTrend === 'IMPROVING' || rawTrend === 'REGRESSING' || rawTrend === 'STABLE' || rawTrend === 'BASELINE'
      ? (rawTrend as TissueTrendDirection)
      : prevReport
        ? healthScore > prevReport.healthScore + 2
          ? 'IMPROVING'
          : healthScore < prevReport.healthScore - 2
            ? 'REGRESSING'
            : 'STABLE'
        : 'BASELINE';

  const trendDeltaScore =
    prevReport && Number.isFinite(Number(parsed.trendDeltaScore))
      ? Math.round(Number(parsed.trendDeltaScore))
      : prevReport
        ? healthScore - prevReport.healthScore
        : 0;

  const estKgPerHa = Math.max(0, Math.round(Number(parsed.estimatedYieldKgPerHa) || 6800));
  const estTotalKg = Math.max(
    0,
    Math.round(Number(parsed.estimatedTotalOrchardKg) || estKgPerHa * params.context.orchardAreaHa)
  );

  // Transparent multi-pillar confidence calculation based on actual fresh/available modules
  const freshOrAgingModules = params.context.moduleDigests.filter(
    (m) => m.freshness === 'FRESH' || m.freshness === 'AGING'
  );
  const staleOrMissingList = params.context.moduleDigests
    .filter((m) => m.freshness === 'STALE' || m.freshness === 'MISSING')
    .map((m) => (isKa ? `${m.labelKa} (${m.freshness === 'MISSING' ? 'აკლია' : 'მოძველებულია'})` : `${m.labelEn} (${m.freshness})`));

  const variantAConf = Math.min(76, 62 + (params.frames.length > 1 ? 6 : 0) + (params.frames.length > 2 ? 4 : 0));
  const variantBMaxConf = Math.min(
    94,
    60 + freshOrAgingModules.length * 5 + (params.frames.length > 1 ? 3 : 0)
  );
  const variantBConf = Math.min(
    variantBMaxConf,
    Math.max(58, Math.round(Number(parsed.confidencePct) || variantBMaxConf))
  );

  const manualFilledFieldsCount = hasManualIntake && params.context.manualIntake
    ? [
        params.context.manualIntake.plantAgeYears,
        params.context.manualIntake.knowsBudCount ? params.context.manualIntake.postPruningBudsPerPlant || params.context.manualIntake.prePruningBudsPerPlant : null,
        params.context.manualIntake.lastPruningDate,
        params.context.manualIntake.soilPh || params.context.manualIntake.soilNotes,
        params.context.manualIntake.nutritionNotes,
        params.context.manualIntake.treatmentNotes,
        params.context.manualIntake.weatherSummary || params.context.manualIntake.minFrostTempC,
        params.context.manualIntake.manualSensorNotes
      ].filter((v) => v !== null && v !== undefined && String(v).trim() !== '').length
    : 0;

  const variantCConf = hasManualIntake ? Math.min(92, 66 + manualFilledFieldsCount * 3 + (params.frames.length > 1 ? 2 : 0)) : 0;
  const finalConfidencePct = Math.max(variantBConf, variantCConf);

  const allowedStages: Array<Exclude<PhenologySeasonStage, 'auto_detect'>> = [
    'dormancy_winter',
    'bud_break_early_spring',
    'flowering_frost_risk',
    'fruit_set_summer',
    'harvest_maturation',
    'post_harvest_autumn'
  ];
  const rawStage = String(parsed.detectedPhenologyStage || '').toLowerCase();
  const detectedPhenologyStage = (allowedStages.includes(rawStage as any)
    ? rawStage
    : effectiveStage) as Exclude<PhenologySeasonStage, 'auto_detect'>;

  const allowedPruning: PruningRecommendationType[] = [
    'HEAVY_REJUVENATION_CUT',
    'HALF_THINNING',
    'LIGHT_SANITARY',
    'NO_PRUNING_NEEDED'
  ];
  const rawPruning = String(parsed.pruningAction || '').toUpperCase();
  const pruningAction: PruningRecommendationType = allowedPruning.includes(rawPruning as any)
    ? (rawPruning as PruningRecommendationType)
    : 'LIGHT_SANITARY';

  const rawUrgency = String(parsed.pruningUrgency || '').toUpperCase();
  const pruningUrgency: 'LOW' | 'MEDIUM' | 'HIGH' =
    rawUrgency === 'HIGH' || rawUrgency === 'MEDIUM' || rawUrgency === 'LOW' ? rawUrgency : 'MEDIUM';

  const parsedDiscrepancies: DiscrepancyAlert[] = Array.isArray(parsed.discrepancies)
    ? parsed.discrepancies
        .filter((d: any) => d && (d.title || d.visualEvidence))
        .slice(0, 6)
        .map((d: any, idx: number) => {
          const sev = String(d.severity || 'WARNING').toUpperCase();
          const mod = String(d.moduleKey || 'work_pruning') as ModuleDigestKey;
          return {
            id: `disc_${Date.now()}_${idx}`,
            severity: (sev === 'CRITICAL' || sev === 'WARNING' || sev === 'INFO' ? sev : 'WARNING') as any,
            moduleKey: ['soil', 'nutrition', 'work_pruning', 'weather_frost', 'sensors', 'history'].includes(mod)
              ? mod
              : 'work_pruning',
            title: String(d.title || (isKa ? 'ვიზუალური და სისტემური მონაცემის შეუსაბამობა' : 'Visual vs System Log Discrepancy')),
            visualEvidence: String(d.visualEvidence || ''),
            systemRecordState: String(d.systemRecordState || ''),
            recommendedUserAction: String(d.recommendedUserAction || '')
          };
        })
    : [];

  const variantC: VariantCManualIntakeResult | null = hasManualIntake
    ? (() => {
        const intakeYieldHa = Math.max(
          0,
          Math.round(Number(parsed.variantCIntakeBasedYieldKgPerHa) || estKgPerHa)
        );
        const intakeTotalTons = Number(((intakeYieldHa * params.context.orchardAreaHa) / 1000).toFixed(2));
        return {
          intakeUsed: true,
          intakeHealthScore: Math.min(100, Math.max(0, Math.round(Number(parsed.variantCIntakeHealthScore) || healthScore))),
          intakeBasedDiagnosis:
            String(parsed.variantCIntakeBasedDiagnosis || '').trim() ||
            (isKa
              ? 'მომხმარებლის მიერ შეყვანილი კითხვარისა და ატვირთული ფოტოების მიხედვით შედგენილი დამოუკიდებელი დიაგნოზი.'
              : 'Independent diagnosis built from uploaded photos and user-provided manual agronomic intake.'),
          intakeBasedYieldKgPerHa: intakeYieldHa,
          intakeBasedTotalTons: intakeTotalTons,
          intakeConfidencePct: variantCConf,
          keyFactorsFromUserInput: Array.isArray(parsed.variantCKeyFactorsFromUserInput)
            ? parsed.variantCKeyFactorsFromUserInput.map(String).filter(Boolean)
            : [],
          recommendedNextLogs: Array.isArray(parsed.variantCRecommendedNextLogs)
            ? parsed.variantCRecommendedNextLogs.map(String).filter(Boolean)
            : []
        };
      })()
    : null;

  const preBudsVal =
    Number.isFinite(Number(parsed.estimatedAutumnBudsPerPlant)) && Number(parsed.estimatedAutumnBudsPerPlant) > 0
      ? Math.round(Number(parsed.estimatedAutumnBudsPerPlant))
      : params.context.manualIntake?.prePruningBudsPerPlant ?? null;

  const postBudsVal =
    Number.isFinite(Number(parsed.postPruningRemainingBudsPerPlant)) && Number(parsed.postPruningRemainingBudsPerPlant) > 0
      ? Math.round(Number(parsed.postPruningRemainingBudsPerPlant))
      : params.context.manualIntake?.postPruningBudsPerPlant ?? null;

  const frostLossPct = Math.min(
    100,
    Math.max(
      0,
      Number.isFinite(Number(parsed.estimatedSpringFrostLossPct))
        ? Math.round(Number(parsed.estimatedSpringFrostLossPct))
        : Number(params.context.manualIntake?.estimatedFrostLossPct || 0)
    )
  );

  const survivingBudsVal =
    Number.isFinite(Number(parsed.survivingProductiveBudsPerPlant)) && Number(parsed.survivingProductiveBudsPerPlant) > 0
      ? Math.round(Number(parsed.survivingProductiveBudsPerPlant))
      : postBudsVal !== null
        ? Math.round(postBudsVal * (1 - frostLossPct / 100))
        : null;

  const report: PlantTissueAnalysisReport = {
    id: `tissue_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    organizationId: params.context.organizationId || 'personal',
    createdAt: nowIso,
    analysisDate: nowIso.slice(0, 10),
    captureSource: params.captureSource,
    cameraIds: params.frames.map((f) => f.cameraId),
    cameraNames: params.frames.map((f) => f.cameraName),
    sectorId: params.sectorId,
    sectorName: params.context.sectorName,
    cropName: params.context.cropName,
    areaHa: params.context.orchardAreaHa,
    plantAgeYears: params.context.plantAgeYears ?? null,
    healthScore,
    chlorophyllIndex,
    trendDirection,
    trendDeltaScore,
    progressRegressionSummary:
      String(parsed.progressRegressionSummary || '').trim() ||
      (isKa
        ? 'საწყისი ფენოლოგიური/ქსოვილის სკანირება დაფიქსირდა შემდგომი დინამიკის შესადარებლად.'
        : 'Baseline phenology/tissue scan recorded for subsequent progress/regression tracking.'),
    overallDiagnosis:
      String(parsed.overallDiagnosis || '').trim() ||
      (isKa ? 'ვიზუალური და კომპლექსური დიაგნოზი დასრულებულია.' : 'Visual and multi-module diagnosis complete.'),
    detectedDiseasesOrPests: Array.isArray(parsed.detectedDiseasesOrPests)
      ? parsed.detectedDiseasesOrPests.map(String).filter(Boolean)
      : [],
    abioticStressFactors: Array.isArray(parsed.abioticStressFactors)
      ? parsed.abioticStressFactors.map(String).filter(Boolean)
      : [],
    nutrientFindings: Array.isArray(parsed.nutrientFindings)
      ? parsed.nutrientFindings.slice(0, 8).map((n: any) => ({
          element: String(n?.element || 'Macro/Micro'),
          status: (['OPTIMAL', 'DEFICIENT', 'EXCESS', 'MONITOR'].includes(String(n?.status).toUpperCase())
            ? String(n.status).toUpperCase()
            : 'MONITOR') as any,
          severity: (['LOW', 'MEDIUM', 'HIGH'].includes(String(n?.severity).toUpperCase())
            ? String(n.severity).toUpperCase()
            : 'LOW') as any,
          visualEvidence: String(n?.visualEvidence || '')
        }))
      : [],
    budFrostFunnel: {
      detectedPhenologyStage,
      estimatedAutumnBudsPerPlant: preBudsVal,
      postPruningRemainingBudsPerPlant: postBudsVal,
      estimatedSpringFrostLossPct: frostLossPct,
      survivingProductiveBudsPerPlant: survivingBudsVal,
      stemAndWoodHealthScore: Math.min(100, Math.max(0, Math.round(Number(parsed.stemAndWoodHealthScore) || healthScore))),
      budDensityAssessment:
        String(parsed.budDensityAssessment || '').trim() ||
        (isKa ? 'კვირტებისა და ღეროების ვიზუალური შეფასება შესრულებულია.' : 'Bud density and stem wood structure evaluated.'),
      frostImpactSummary:
        String(parsed.frostImpactSummary || '').trim() ||
        (isKa ? 'ყინვის დაზიანება ამ ეტაპზე შეფასებულია ამინდისა და ვიზუალური ნიშნებით.' : 'Frost risk and damage assessed from visual and weather indicators.')
    },
    pruningAdvice: {
      action: pruningAction,
      urgency: pruningUrgency,
      plantAgeContext:
        String(parsed.pruningPlantAgeContext || '').trim() ||
        (params.context.plantAgeYears
          ? isKa
            ? `მცენარის ასაკი: ${params.context.plantAgeYears} წელი`
            : `Plant age: ${params.context.plantAgeYears} years`
          : isKa
            ? 'ასაკი შეფასებულია ვიზუალურად'
            : 'Age inferred visually'),
      rationale:
        String(parsed.pruningRationale || '').trim() ||
        (isKa ? 'გასხვლის გადაწყვეტილება დაფუძნებულია ღეროების სიმჭიდროვესა და კვირტების დატვირთვაზე.' : 'Pruning decision derived from cane density and fruiting bud load.'),
      targetBudRetentionPct: Math.min(100, Math.max(20, Math.round(Number(parsed.targetBudRetentionPct) || 70))),
      shouldEmitNotification:
        Boolean(parsed.shouldEmitPruningNotification) ||
        pruningAction === 'HEAVY_REJUVENATION_CUT' ||
        pruningAction === 'HALF_THINNING',
      notificationMessage:
        String(parsed.pruningNotificationMessage || '').trim() ||
        String(parsed.pruningRationale || '').trim()
    },
    variantA: {
      visualHealthScore: Math.min(100, Math.max(0, Math.round(Number(parsed.variantAVisualHealthScore) || healthScore))),
      detectedPhenology: String(parsed.variantADetectedPhenologyLabel || detectedPhenologyStage),
      visualOnlyDiagnosis:
        String(parsed.variantAVisualOnlyDiagnosis || '').trim() ||
        String(parsed.overallDiagnosis || '').trim(),
      visibleStructuralSigns: Array.isArray(parsed.variantAVisibleStructuralSigns)
        ? parsed.variantAVisibleStructuralSigns.map(String).filter(Boolean)
        : [],
      visualOnlyYieldRangeKgPerHa:
        String(parsed.variantAVisualOnlyYieldRangeKgPerHa || '').trim() ||
        `${Math.round(estKgPerHa * 0.85)} – ${Math.round(estKgPerHa * 1.15)} kg/ha`,
      confidencePct: variantAConf
    },
    variantB: {
      correlatedHealthScore: Math.min(100, Math.max(0, Math.round(Number(parsed.variantBCorrelatedHealthScore) || healthScore))),
      correlatedDiagnosis:
        String(parsed.variantBCorrelatedDiagnosis || '').trim() ||
        String(parsed.overallDiagnosis || '').trim(),
      usedModulesCount: freshOrAgingModules.length,
      totalModulesCount: params.context.moduleDigests.length,
      staleOrMissingModules: staleOrMissingList,
      dataProvenanceLedger: params.context.moduleDigests,
      discrepancies: parsedDiscrepancies,
      confidencePct: variantBConf
    },
    variantC,
    manualIntakeSnapshot: hasManualIntake ? params.context.manualIntake : null,
    crossCorrelation: {
      soilComparison:
        String(parsed.soilComparison || '').trim() ||
        (isKa
          ? 'ნიადაგის ანალიზთან შედარება შესრულებულია არსებული მონაცემების საფუძველზე.'
          : 'Compared against available orchard soil parameters.'),
      nutritionComparison:
        String(parsed.nutritionComparison || '').trim() ||
        (isKa
          ? 'შედარებულია დანიშნულ და შესრულებულ კვების პროგრამებთან.'
          : 'Cross-checked against prescribed and applied nutrition plans.'),
      treatmentWorkComparison:
        String(parsed.treatmentWorkComparison || '').trim() ||
        (isKa
          ? 'შედარებულია ჩატარებულ სამუშაოებთან, გასხვლასა და წამლობის ჟურნალთან.'
          : 'Cross-checked against field work, pruning, and spraying logs.'),
      weatherAndFrostComparison:
        String(parsed.weatherAndFrostComparison || '').trim() ||
        (isKa
          ? 'გათვალისწინებულია ამინდის, ყინვებისა და Chill Hours-ის მონაცემები.'
          : 'Weather, chill hours, and frost exposure evaluated.'),
      sensorComparison:
        String(parsed.sensorComparison || '').trim() ||
        (params.context.hasSensorData
          ? isKa
            ? 'სენსორული ტელემეტრია შედარებულია ვიზუალურ მდგომარეობასთან.'
            : 'IoT sensor telemetry correlated with visual plant status.'
          : isKa
            ? 'IoT სენსორები ამ სექტორზე არ არის დაკავშირებული (გამოტოვებულია).'
            : 'No IoT field sensors connected (omitted from score).'),
      dataPillarsUsed: {
        leafVision: true,
        soilAnalysis: params.context.hasSoilData,
        nutritionPlans: params.context.hasNutritionData,
        workAndTreatments: params.context.hasWorkData,
        weatherAndFrost: params.context.hasWeatherData,
        sensors: params.context.hasSensorData,
        historicalTrend: params.context.historicalReports.length > 0,
        manualIntake: hasManualIntake
      }
    },
    nutritionRecommendations: Array.isArray(parsed.nutritionRecommendations)
      ? parsed.nutritionRecommendations.map(String).filter(Boolean)
      : [],
    treatmentRecommendations: Array.isArray(parsed.treatmentRecommendations)
      ? parsed.treatmentRecommendations.map(String).filter(Boolean)
      : [],
    yieldPrediction: {
      estimatedYieldKgPerHa: estKgPerHa,
      estimatedTotalOrchardKg: estTotalKg,
      estimatedTotalTons: Number((estTotalKg / 1000).toFixed(2)),
      varianceVsBaselinePct: Number((Number(parsed.varianceVsBaselinePct) || 0).toFixed(1)),
      projectedQualityGrade:
        String(parsed.projectedQualityGrade || '').trim() ||
        (isKa ? 'I კატეგორია (ექსპორტი)' : 'Class I / Export'),
      confidencePct: finalConfidencePct,
      confidenceExplanation:
        String(parsed.confidenceExplanation || '').trim() ||
        (staleOrMissingList.length > 0
          ? isKa
            ? `სიზუსტე ${finalConfidencePct}% — სისტემაში აკლია ან მოძველებულია: ${staleOrMissingList.slice(0, 3).join(', ')}.`
            : `Confidence ${finalConfidencePct}% — missing or stale modules: ${staleOrMissingList.slice(0, 3).join(', ')}.`
          : isKa
            ? `მაღალი სიზუსტე (${finalConfidencePct}%) — ყველა ძირითადი მოდული აქტუალურია.`
            : `High precision (${finalConfidencePct}%) — all primary data modules are fresh.`),
      harvestWindowEstimate:
        String(parsed.harvestWindowEstimate || '').trim() ||
        (isKa ? 'მიმდინარე სეზონი' : 'Current harvest cycle'),
      keyYieldDrivers: Array.isArray(parsed.keyYieldDrivers)
        ? parsed.keyYieldDrivers.map(String).filter(Boolean)
        : []
    },
    fedToGodAiTraining: true,
    imagePurgedAfterAnalysis: true,
    storedImageBytes: 0,
    purgedAt: nowIso,
    createdByUserId: params.currentUserId,
    createdByName: params.currentUserName
  };

  return report;
}
