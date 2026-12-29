import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  Layers,
  Mountain,
  Plus,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { useBridgeSession } from '../shared/useBridgeSession';
import { ExternalBridgeHeader } from '../shared/ExternalBridgeHeader';
import { Terrain3DViewport } from './Terrain3DViewport';
import { TerrainSlopeSculptorModal } from '../../components/TerrainSlopeSculptorModal';
import {
  setActiveSlopesCache,
  type CustomTerrainSlope,
} from '../../utils/demTerrainViewshed';
import {
  fetchPublished3DTerrainModel,
  loadLocal3DTerrainModels,
  publish3DTerrainModelToAgriMap,
  type Published3DTerrainModel,
  type TerrainReliefPreset,
} from '../../services/terrain3DModelService';
import { useLanguage } from '../../contexts/LanguageContext';

type Studio3DTab = 'viewport_3d' | 'slope_sculptor' | 'publish_bridge';

const buildPresetSlopes = (
  preset: TerrainReliefPreset,
  baseLat: number,
  baseLng: number
): CustomTerrainSlope[] => {
  if (preset === 'flat_plateau') {
    return [
      {
        id: 'preset-plateau-1',
        name: 'Level Plantation Terrace Plateau',
        centerLat: baseLat,
        centerLng: baseLng,
        peakHeightM: 6,
        radiusM: 120,
        slopeType: 'plateau',
        sourceType: 'custom_point',
        enabled: true,
      },
    ];
  }
  if (preset === 'gentle_terrace') {
    return [
      {
        id: 'preset-terrace-1',
        name: 'North-West Gentle Orchard Slope',
        centerLat: baseLat + 0.0005,
        centerLng: baseLng - 0.0005,
        peakHeightM: 14,
        radiusM: 110,
        slopeType: 'cosine',
        sourceType: 'custom_point',
        enabled: true,
      },
      {
        id: 'preset-terrace-2',
        name: 'South Drainage Bench',
        centerLat: baseLat - 0.0005,
        centerLng: baseLng + 0.0006,
        peakHeightM: -6,
        radiusM: 70,
        slopeType: 'linear',
        sourceType: 'custom_point',
        enabled: true,
      },
    ];
  }
  if (preset === 'hill_ridge') {
    return [
      {
        id: 'preset-ridge-1',
        name: 'Primary Hill Crest',
        centerLat: baseLat + 0.0004,
        centerLng: baseLng + 0.0006,
        peakHeightM: 28,
        radiusM: 95,
        slopeType: 'cosine',
        sourceType: 'custom_point',
        enabled: true,
      },
      {
        id: 'preset-ridge-2',
        name: 'Secondary Shoulder Spur',
        centerLat: baseLat - 0.0003,
        centerLng: baseLng - 0.0006,
        peakHeightM: 16,
        radiusM: 75,
        slopeType: 'plateau',
        sourceType: 'custom_point',
        enabled: true,
      },
    ];
  }
  if (preset === 'valley_basin') {
    return [
      {
        id: 'preset-valley-1',
        name: 'Central Catchment Valley',
        centerLat: baseLat,
        centerLng: baseLng,
        peakHeightM: -18,
        radiusM: 90,
        slopeType: 'cosine',
        sourceType: 'custom_point',
        enabled: true,
      },
      {
        id: 'preset-valley-2',
        name: 'Eastern Rim Berm',
        centerLat: baseLat + 0.0006,
        centerLng: baseLng + 0.0009,
        peakHeightM: 20,
        radiusM: 80,
        slopeType: 'cosine',
        sourceType: 'custom_point',
        enabled: true,
      },
    ];
  }
  return [
    {
      id: 'slope-initial-1',
      name: 'Main Terrace Hill Ridge',
      centerLat: baseLat + 0.0005,
      centerLng: baseLng + 0.0007,
      peakHeightM: 18,
      radiusM: 80,
      slopeType: 'cosine',
      sourceType: 'custom_point',
      enabled: true,
    },
  ];
};

export const Studio3DApp: React.FC = () => {
  const session = useBridgeSession('studio_3d');
  const { language } = useLanguage();
  const isKa = language === 'ka';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<Studio3DTab>('viewport_3d');
  const [modelName, setModelName] = useState('Plantation Relief & Slope Model v1');
  const [baseElevationM, setBaseElevationM] = useState<number>(480);
  const [verticalExaggeration, setVerticalExaggeration] = useState<number>(1.3);
  const [reliefPreset, setReliefPreset] = useState<TerrainReliefPreset>('custom');
  const [notes, setNotes] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [lastPublishedAt, setLastPublishedAt] = useState<string | null>(null);
  const [publishedHistory, setPublishedHistory] = useState<Published3DTerrainModel[]>([]);

  const [slopes, setSlopes] = useState<CustomTerrainSlope[]>(() => {
    try {
      const raw = localStorage.getItem('agrimap_custom_terrain_slopes');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return buildPresetSlopes('custom', session.center[0], session.center[1]);
  });

  useEffect(() => {
    setActiveSlopesCache(slopes);
    try {
      localStorage.setItem('agrimap_custom_terrain_slopes', JSON.stringify(slopes));
    } catch {}
  }, [slopes]);

  // Load previously published model for this organization
  useEffect(() => {
    let active = true;
    fetchPublished3DTerrainModel(session.orgId).then(existing => {
      if (!active) return;
      setPublishedHistory(loadLocal3DTerrainModels(session.orgId));
      if (existing) {
        setModelName(existing.name || 'Plantation Relief Model');
        setBaseElevationM(existing.baseElevationM || 480);
        setVerticalExaggeration(existing.verticalExaggeration || 1.3);
        setReliefPreset(existing.reliefPreset || 'custom');
        setNotes(existing.notes || '');
        setLastPublishedAt(existing.publishedAt || null);
        if (Array.isArray(existing.slopes) && existing.slopes.length > 0) {
          setSlopes(existing.slopes);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [session.orgId]);

  const enabledSlopeCount = useMemo(() => slopes.filter(s => s.enabled).length, [slopes]);

  const handleApplyReliefPreset = (preset: TerrainReliefPreset) => {
    const nextSlopes = buildPresetSlopes(preset, session.center[0], session.center[1]);
    setReliefPreset(preset);
    setSlopes(nextSlopes);
    toast.success(isKa ? 'რელიეფის შაბლონი გამოყენებულია' : `Applied "${preset}" terrain relief preset`);
  };

  const handleAddQuickSlope = (peakHeightM: number) => {
    const offsetLat = (Math.random() - 0.5) * 0.0012;
    const offsetLng = (Math.random() - 0.5) * 0.0014;
    const next: CustomTerrainSlope = {
      id: `slope-${Date.now()}`,
      name: peakHeightM >= 0 ? `Hill Mound #${slopes.length + 1}` : `Valley Cut #${slopes.length + 1}`,
      centerLat: Number((session.center[0] + offsetLat).toFixed(6)),
      centerLng: Number((session.center[1] + offsetLng).toFixed(6)),
      peakHeightM,
      radiusM: 75,
      slopeType: 'cosine',
      sourceType: 'custom_point',
      enabled: true,
    };
    setSlopes(prev => [...prev, next]);
    setReliefPreset('custom');
  };

  const handlePublishToAgriMap = async () => {
    setIsPublishing(true);
    try {
      const nextVersion = (publishedHistory[0]?.version || 0) + 1;
      const packageModel: Published3DTerrainModel = {
        id: `model3d_${session.orgId}_${Date.now()}`,
        orgId: session.orgId,
        name: modelName.trim() || `Plantation 3D Model v${nextVersion}`,
        version: nextVersion,
        center: session.center,
        baseElevationM,
        verticalExaggeration,
        reliefPreset,
        slopes,
        spineProfiles: [],
        perimeterSlopes: [],
        notes: notes.trim() || undefined,
        status: 'PUBLISHED_TO_AGRIMAP',
        publishedAt: new Date().toISOString(),
        publishedBy: session.payload.userName || session.payload.userId || '3D Studio Operator',
      };

      const res = await publish3DTerrainModelToAgriMap(packageModel);
      session.sendTelemetryReturn('DEVICE_STATUS', {
        type: 'TERRAIN_3D_MODEL_PUBLISHED',
        model: res.model,
      });
      setLastPublishedAt(res.model.publishedAt);
      setPublishedHistory(loadLocal3DTerrainModels(session.orgId));

      toast.success(
        res.syncedToCloud
          ? isKa
            ? '3D რელიეფი და ფერდობები წარმატებით გადაეგზავნა agrimap.pro-ს (Cloud + Live Sync)'
            : '3D terrain & slopes published to agrimap.pro (Cloud + Live Sync)'
          : isKa
            ? '3D რელიეფი შენახულია და სინქრონიზებულია agrimap.pro-სთან (Local Bridge)'
            : '3D terrain saved and synced to agrimap.pro (Local Bridge)'
      );
    } finally {
      setIsPublishing(false);
    }
  };

  const handleExportJson = () => {
    const payload: Published3DTerrainModel = {
      id: `export_${Date.now()}`,
      orgId: session.orgId,
      name: modelName,
      version: (publishedHistory[0]?.version || 0) + 1,
      center: session.center,
      baseElevationM,
      verticalExaggeration,
      reliefPreset,
      slopes,
      spineProfiles: [],
      perimeterSlopes: [],
      notes,
      status: 'DRAFT',
      publishedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${modelName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'plantation'}.agrimap3d.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(isKa ? '3D მოდელის ფაილი ჩამოიტვირთა' : 'Exported .agrimap3d.json model package');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as Published3DTerrainModel;
        if (!Array.isArray(parsed.slopes)) {
          toast.error(isKa ? 'არასწორი 3D მოდელის ფაილი' : 'Invalid 3D model JSON package');
          return;
        }
        setModelName(parsed.name || file.name.replace(/\.json$/i, ''));
        setBaseElevationM(parsed.baseElevationM || 480);
        setVerticalExaggeration(parsed.verticalExaggeration || 1.3);
        setReliefPreset(parsed.reliefPreset || 'custom');
        setSlopes(parsed.slopes);
        toast.success(isKa ? '3D მოდელი ჩაიტვირთა სტუდიაში' : 'Imported 3D terrain model into Studio');
      } catch {
        toast.error(isKa ? 'ფაილის წაკითხვა ვერ მოხერხდა' : 'Could not parse JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0b1220] text-slate-100">
      <Toaster position="top-right" richColors />
      <ExternalBridgeHeader
        title={isKa ? '3D რელიეფის და მოდელირების სტუდია' : '3D Terrain & Modeling Studio'}
        subtitle={`${enabledSlopeCount} ${isKa ? 'ფერდობი' : 'Slopes'} · ${baseElevationM}m ASL · Target: agrimap.pro`}
        session={session}
        tabs={[
          { id: 'viewport_3d', label: isKa ? '3D რელიეფის მოდელი' : '3D Relief Viewport' },
          { id: 'slope_sculptor', label: isKa ? 'ფერდობების სკულპტორი' : 'Slope Sculptor' },
          { id: 'publish_bridge', label: isKa ? 'გადატანა agrimap.pro-ში' : 'Publish to agrimap.pro' },
        ]}
        activeTab={activeTab}
        onSelectTab={id => setActiveTab(id as Studio3DTab)}
        rightActions={
          <div className="flex items-center gap-2">
            <a
              href="/drone.html"
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              <span>Drone</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="/gps.html"
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              <span>GPS ID</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              disabled={isPublishing}
              onClick={handlePublishToAgriMap}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{isPublishing ? (isKa ? 'იგზავნება...' : 'Publishing...') : (isKa ? 'გადატანა agrimap.pro-ში' : 'Publish to agrimap.pro')}</span>
            </button>
          </div>
        }
      />

      <main className="flex-1 overflow-auto p-3 sm:p-5 max-w-[1600px] w-full mx-auto space-y-4">
        {activeTab === 'viewport_3d' && (
          <div className="space-y-4">
            {/* Compact Model Controls Bar (Above 3D Viewport — never covers the 3D scene) */}
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  <Mountain className="w-4 h-4 text-emerald-400 shrink-0" />
                  <input
                    type="text"
                    value={modelName}
                    onChange={e => setModelName(e.target.value)}
                    aria-label="3D model name"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-white w-64 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-400">{isKa ? 'ბაზა (მ):' : 'Base ASL:'}</span>
                  <input
                    type="number"
                    value={baseElevationM}
                    onChange={e => setBaseElevationM(Number(e.target.value) || 0)}
                    className="w-20 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-emerald-300"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 'flat_plateau', label: isKa ? 'პლატო' : 'Plateau' },
                  { id: 'gentle_terrace', label: isKa ? 'ტერასა' : 'Terrace' },
                  { id: 'hill_ridge', label: isKa ? 'გორაკი' : 'Hill Ridge' },
                  { id: 'valley_basin', label: isKa ? 'ხეობა' : 'Valley' },
                ] as const).map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleApplyReliefPreset(p.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      reliefPreset === p.id
                        ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleAddQuickSlope(16)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-emerald-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isKa ? '+ ბორცვი' : '+ Hill'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuickSlope(-12)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-rose-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isKa ? '- ჩაღრმავება' : '- Cut'}</span>
                </button>
              </div>
            </div>

            {/* Full-Width Unobstructed 3D Viewport */}
            <Terrain3DViewport
              center={session.center}
              baseElevationM={baseElevationM}
              verticalExaggeration={verticalExaggeration}
              onChangeVerticalExaggeration={setVerticalExaggeration}
              slopes={slopes}
              plantationFeatures={session.plantationFeatures}
              isKa={isKa}
            />

            {/* Compact Slopes List Below Viewport */}
            <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  <span>
                    {isKa
                      ? `რელიეფის ფერდობები (${slopes.length})`
                      : `Sculpted Relief & Slope Elements (${slopes.length})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('slope_sculptor')}
                  className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  {isKa ? 'რუკაზე ზუსტი რედაქტირება →' : 'Open Map Slope Sculptor →'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {slopes.map(s => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{s.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                        H: {s.peakHeightM > 0 ? `+${s.peakHeightM}m` : `${s.peakHeightM}m`} · R: {s.radiusM}m · {s.slopeType}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setSlopes(prev => prev.map(x => (x.id === s.id ? { ...x, enabled: !x.enabled } : x)))
                        }
                        className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                          s.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {s.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlopes(prev => prev.filter(x => x.id !== s.id))}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                        aria-label="Remove slope"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'slope_sculptor' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden min-h-[720px] relative">
            <TerrainSlopeSculptorModal
              isOpen={true}
              onClose={() => setActiveTab('viewport_3d')}
              mapCenter={session.center}
              plantationFeatures={session.plantationFeatures}
              cameras={session.cameras}
              onSlopeUpdated={updated => setSlopes(updated)}
              isKa={isKa}
            />
          </div>
        )}

        {activeTab === 'publish_bridge' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CloudUpload className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">
                    {isKa ? 'გამზადებული 3D მოდელის გადატანა agrimap.pro-ში' : 'Publish Finished 3D Model to agrimap.pro'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {isKa
                      ? 'აქ აწყობილი რელიეფი და ფერდობები ავტომატურად აისახება ძირითადი აპლიკაციის რუკასა და DEM გათვლებში.'
                      : 'Publishes your finished terrain relief & slopes directly to agrimap.pro Firestore + Live Bridge.'}
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">{isKa ? 'მოდელის სახელი' : 'Model Package Name'}</label>
                  <input
                    type="text"
                    value={modelName}
                    onChange={e => setModelName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">{isKa ? 'ტექნიკური შენიშვნა (არასავალდებულო)' : 'Engineering Notes (optional)'}</label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder={isKa ? 'მაგ: ჩრდილოეთის ფერდობი +18მ, დრენაჟის არხი...' : 'e.g. North terrace +18m crest, west drainage ditch...'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isPublishing}
                  onClick={handlePublishToAgriMap}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  <CloudUpload className="w-4 h-4" />
                  <span>{isKa ? 'გამოქვეყნება agrimap.pro-ში' : 'Publish Model to agrimap.pro'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isKa ? 'JSON ექსპორტი' : 'Export .agrimap3d.json'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isKa ? 'JSON იმპორტი' : 'Import JSON'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.agrimap3d.json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </div>

              {lastPublishedAt && (
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-800/70 flex items-center justify-between gap-2 text-xs text-emerald-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isKa ? 'ბოლო სინქრონიზაცია agrimap.pro-სთან:' : 'Last published to agrimap.pro:'}{' '}
                      <span className="font-mono">{new Date(lastPublishedAt).toLocaleString()}</span>
                    </span>
                  </div>
                  <a
                    href="/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold underline hover:text-white shrink-0"
                  >
                    <span>agrimap.pro</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Layers className="w-4 h-4 text-sky-400" />
                <span>{isKa ? 'გამოქვეყნებული 3D მოდელების ისტორია' : 'Published 3D Model Packages'}</span>
              </div>

              {publishedHistory.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {isKa
                    ? 'ჯერ გამოქვეყნებული მოდელი არ არის. დააჭირეთ „გადატანა agrimap.pro-ში“.'
                    : 'No published models yet. Click "Publish to agrimap.pro" to sync your relief package.'}
                </p>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto">
                  {publishedHistory.map(m => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {m.name} <span className="text-emerald-400 font-mono">v{m.version}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          {m.slopes.length} slopes · {m.baseElevationM}m ASL · {new Date(m.publishedAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModelName(m.name);
                          setBaseElevationM(m.baseElevationM);
                          setVerticalExaggeration(m.verticalExaggeration);
                          setSlopes(m.slopes);
                          toast.info(isKa ? 'მოდელი ჩაიტვირთა სტუდიაში' : `Loaded ${m.name}`);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white font-semibold cursor-pointer shrink-0"
                      >
                        {isKa ? 'ჩატვირთვა' : 'Load'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
