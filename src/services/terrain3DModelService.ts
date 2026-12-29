import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { USE_FIREBASE } from '../config';
import {
  setActivePerimeterSlopesCache,
  setActiveSlopesCache,
  setActiveSpineProfilesCache,
  type CustomTerrainSlope,
  type HillSpineProfile,
  type PerimeterSlopeObject,
} from '../utils/demTerrainViewshed';

export type TerrainReliefPreset = 'custom' | 'gentle_terrace' | 'hill_ridge' | 'valley_basin' | 'flat_plateau';

export interface Published3DTerrainModel {
  id: string;
  orgId: string;
  name: string;
  version: number;
  center: [number, number];
  baseElevationM: number;
  verticalExaggeration: number;
  reliefPreset: TerrainReliefPreset;
  slopes: CustomTerrainSlope[];
  spineProfiles: HillSpineProfile[];
  perimeterSlopes: PerimeterSlopeObject[];
  notes?: string;
  status: 'DRAFT' | 'PUBLISHED_TO_AGRIMAP';
  publishedAt: string;
  publishedBy?: string;
}

const STORAGE_MODELS_KEY = 'agrimap_published_3d_models_v1';
const STORAGE_SLOPES_KEY = 'agrimap_custom_terrain_slopes';
const STORAGE_SPINES_KEY = 'agrimap_custom_spine_profiles';
const STORAGE_PERIMETERS_KEY = 'agrimap_custom_perimeter_slopes';
const BROADCAST_CHANNEL_NAME = 'agrimap_3d_terrain_model_sync_v1';

const getDocIdForOrg = (orgId: string) =>
  `terrain_3d_model_${(orgId || 'personal').replace(/[^a-zA-Z0-9_-]/g, '_')}`;

export function apply3DTerrainModelToRuntime(model: Published3DTerrainModel): void {
  if (!model) return;
  try {
    setActiveSlopesCache(Array.isArray(model.slopes) ? model.slopes : []);
    setActiveSpineProfilesCache(Array.isArray(model.spineProfiles) ? model.spineProfiles : []);
    setActivePerimeterSlopesCache(Array.isArray(model.perimeterSlopes) ? model.perimeterSlopes : []);

    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_SLOPES_KEY, JSON.stringify(model.slopes || []));
      localStorage.setItem(STORAGE_SPINES_KEY, JSON.stringify(model.spineProfiles || []));
      localStorage.setItem(STORAGE_PERIMETERS_KEY, JSON.stringify(model.perimeterSlopes || []));
      window.dispatchEvent(new CustomEvent('agrimap:3d-model-applied', { detail: model }));
    }
  } catch (err) {
    console.warn('[Terrain3DModelService] Failed to apply model to runtime caches:', err);
  }
}

export function loadLocal3DTerrainModels(orgId?: string): Published3DTerrainModel[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_MODELS_KEY);
    const parsed: Published3DTerrainModel[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return orgId ? parsed.filter(m => !m.orgId || m.orgId === orgId) : parsed;
  } catch {
    return [];
  }
}

export function loadActiveLocal3DTerrainModel(orgId: string): Published3DTerrainModel | null {
  const models = loadLocal3DTerrainModels(orgId);
  const published = models.find(m => m.status === 'PUBLISHED_TO_AGRIMAP');
  return published || models[0] || null;
}

export async function publish3DTerrainModelToAgriMap(
  model: Published3DTerrainModel
): Promise<{ ok: boolean; syncedToCloud: boolean; syncedLocally: boolean; model: Published3DTerrainModel }> {
  const stamped: Published3DTerrainModel = {
    ...model,
    status: 'PUBLISHED_TO_AGRIMAP',
    publishedAt: new Date().toISOString(),
  };

  let syncedLocally = false;
  let syncedToCloud = false;

  try {
    if (typeof window !== 'undefined') {
      const existing = loadLocal3DTerrainModels();
      const filtered = existing.filter(m => m.id !== stamped.id);
      const next = [stamped, ...filtered].slice(0, 20);
      localStorage.setItem(STORAGE_MODELS_KEY, JSON.stringify(next));
    }
    apply3DTerrainModelToRuntime(stamped);
    syncedLocally = true;

    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.postMessage({ type: 'TERRAIN_3D_MODEL_PUBLISHED', model: stamped });
      channel.close();
    }
  } catch (err) {
    console.warn('[Terrain3DModelService] Local publish warning:', err);
  }

  if (USE_FIREBASE && db) {
    try {
      const docId = getDocIdForOrg(stamped.orgId);
      await setDoc(
        doc(db, 'systemSettings', docId),
        {
          id: docId,
          type: 'TERRAIN_3D_MODEL',
          organizationId: stamped.orgId,
          model: stamped,
          updatedAt: stamped.publishedAt,
        },
        { merge: true }
      );
      syncedToCloud = true;
    } catch (err) {
      console.warn('[Terrain3DModelService] Cloud publish skipped (offline or rules):', err);
    }
  }

  return { ok: syncedLocally || syncedToCloud, syncedToCloud, syncedLocally, model: stamped };
}

export async function fetchPublished3DTerrainModel(orgId: string): Promise<Published3DTerrainModel | null> {
  if (USE_FIREBASE && db && orgId) {
    try {
      const snap = await getDoc(doc(db, 'systemSettings', getDocIdForOrg(orgId)));
      if (snap.exists()) {
        const data = snap.data() as any;
        if (data?.model) {
          apply3DTerrainModelToRuntime(data.model as Published3DTerrainModel);
          return data.model as Published3DTerrainModel;
        }
      }
    } catch {
      // Fallback to local mirror
    }
  }
  const local = loadActiveLocal3DTerrainModel(orgId);
  if (local) {
    apply3DTerrainModelToRuntime(local);
  }
  return local;
}

export function subscribeToPublished3DTerrainModel(
  orgId: string,
  onUpdate: (model: Published3DTerrainModel) => void
): () => void {
  const unsubs: (() => void)[] = [];

  // 1. Hydrate from local mirror immediately
  const local = loadActiveLocal3DTerrainModel(orgId);
  if (local) {
    apply3DTerrainModelToRuntime(local);
    onUpdate(local);
  }

  // 2. Listen to same-browser cross-tab BroadcastChannel (live updates from /3d.html)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.onmessage = (evt) => {
        const msg = evt.data;
        if (msg?.type === 'TERRAIN_3D_MODEL_PUBLISHED' && msg.model) {
          const incoming = msg.model as Published3DTerrainModel;
          if (!orgId || incoming.orgId === orgId || orgId === 'ALL') {
            apply3DTerrainModelToRuntime(incoming);
            onUpdate(incoming);
          }
        }
      };
      unsubs.push(() => channel.close());
    } catch {}
  }

  // 3. Listen to Firestore live document for cross-device publishing from /3d.html -> agrimap.pro
  if (USE_FIREBASE && db && orgId && orgId !== 'ALL') {
    try {
      const unsub = onSnapshot(
        doc(db, 'systemSettings', getDocIdForOrg(orgId)),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as any;
          if (data?.model) {
            const incoming = data.model as Published3DTerrainModel;
            apply3DTerrainModelToRuntime(incoming);
            onUpdate(incoming);
          }
        },
        () => {
          // Suppress permission/offline snapshot noise
        }
      );
      unsubs.push(unsub);
    } catch {}
  }

  return () => {
    unsubs.forEach(fn => {
      try {
        fn();
      } catch {}
    });
  };
}
