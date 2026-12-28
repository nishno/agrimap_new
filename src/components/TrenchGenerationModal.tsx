import React, { useState, useMemo, useEffect } from 'react';
import { toast } from 'sonner';
import type { AreaPlantationFeature, Crop } from '../types';
import { XIcon, WrenchScrewdriverIcon, PlantIcon } from './Icons';
import {
  generateTrenchesForPolygons,
  getSphericalPolygonArea,
  calculateLineLength,
  getNextTrenchStartNumber,
} from '../services/geospatialService';
import { useLanguage } from '../contexts/LanguageContext';
import { LiveResizableFloatingPanel } from './common/LiveResizableFloatingPanel';

export interface TrenchGenerationSubmitParams {
  distance: number;
  angle: number;
  plantSpacing: number;
  from: number;
  to: number;
  startNumber: number;
  customPolygons?: [number, number][][];
  autoPopulateSeedlings?: boolean;
  seedVariety?: string;
  keepOpenForNextZone?: boolean;
}

interface TrenchGenerationModalProps {
  isOpen: boolean;
  onClose: () => void;
  feature: AreaPlantationFeature;
  crops?: Crop[];
  subzonePolygons?: [number, number][][] | null;
  isDrawingSubzone?: boolean;
  isSimulationMode?: boolean;
  onStartDrawSubzone?: () => void;
  onCancelDrawSubzone?: () => void;
  onClearSubzone?: () => void;
  onGenerate: (params: TrenchGenerationSubmitParams) => void;
  onPreviewChange?: (previewLines: [number, number][][] | null) => void;
}

const parsePolygonGeometry = (geom: any): [number, number][] => {
  if (!geom) return [];
  if (typeof geom === 'string') {
    try {
      const parsed = JSON.parse(geom);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(geom) ? geom : [];
};

const TrenchGenerationModal: React.FC<TrenchGenerationModalProps> = ({
  isOpen,
  onClose,
  feature,
  crops = [],
  subzonePolygons = null,
  isDrawingSubzone = false,
  isSimulationMode = false,
  onStartDrawSubzone,
  onCancelDrawSubzone,
  onClearSubzone,
  onGenerate,
  onPreviewChange,
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';

  const existingRowCount = useMemo(() => {
    const lines = feature.bundledLines || [];
    return lines.filter(l => !l.lineType || l.lineType === 'row' || (l.lineType as any) === 'trench').length;
  }, [feature.bundledLines]);

  const autoNextStartNumber = useMemo(
    () => getNextTrenchStartNumber(feature.bundledLines),
    [feature.bundledLines]
  );

  const [zoneMode, setZoneMode] = useState<'full' | 'subzone'>('full');
  const [distance, setDistance] = useState(feature.defaultTrenchSpacing ?? 2.83);
  const [distanceInput, setDistanceInput] = useState((feature.defaultTrenchSpacing ?? 2.83).toString());
  const [plantSpacing, setPlantSpacing] = useState(feature.defaultPlantSpacing ?? 0.9);
  const [plantSpacingInput, setPlantSpacingInput] = useState((feature.defaultPlantSpacing ?? 0.9).toString());
  const [angle, setAngle] = useState(feature.defaultTrenchDirection ?? 90);
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(true);
  const [keepOpenForNextZone, setKeepOpenForNextZone] = useState(false);

  // Seedling Auto-population Option
  const [autoPopulateSeedlings, setAutoPopulateSeedlings] = useState(true);
  const [selectedVariety, setSelectedVariety] = useState<string>('Standard');

  const [potentialTrenches, setPotentialTrenches] = useState(0);
  const [totalEstimatedPlants, setTotalEstimatedPlants] = useState(0);
  const [fromTrench, setFromTrench] = useState<number | ''>(1);
  const [toTrench, setToTrench] = useState<number | ''>(100);
  const [startNumber, setStartNumber] = useState<number | ''>(autoNextStartNumber);

  // Sync auto-continuing start number whenever existing rows change (e.g. after generating Batch 1)
  useEffect(() => {
    setStartNumber(autoNextStartNumber);
  }, [autoNextStartNumber, feature.id]);

  // Switch to subzone mode automatically when a temporary subzone is drawn
  useEffect(() => {
    if (subzonePolygons && subzonePolygons.length > 0) {
      setZoneMode('subzone');
      setKeepOpenForNextZone(true);
      setFromTrench(1);
    }
  }, [subzonePolygons]);

  // Extract available varieties from crops
  const availableVarieties = useMemo(() => {
    const list = new Set<string>(['Standard', 'Chandler', 'Fernor', 'Franquette', 'Lara', 'Tulare']);
    crops?.forEach(c => {
      c.varieties?.forEach(v => list.add(v));
    });
    return Array.from(list);
  }, [crops]);

  const parentPolygon = useMemo(() => parsePolygonGeometry(feature.geometry), [feature.geometry]);

  const activeTargetPolygons = useMemo<[number, number][][]>(() => {
    if (zoneMode === 'subzone') {
      return subzonePolygons && subzonePolygons.length > 0 ? subzonePolygons : [];
    }
    return parentPolygon.length >= 3 ? [parentPolygon] : [];
  }, [zoneMode, subzonePolygons, parentPolygon]);

  const featureAreaHa = useMemo(() => {
    if (parentPolygon.length < 3) return 0;
    try {
      return getSphericalPolygonArea(parentPolygon) / 10000;
    } catch {
      return 0;
    }
  }, [parentPolygon]);

  const subzoneAreaHa = useMemo(() => {
    if (!subzonePolygons || subzonePolygons.length === 0) return 0;
    try {
      return (
        subzonePolygons.reduce((sum, ring) => sum + (ring.length >= 3 ? getSphericalPolygonArea(ring) : 0), 0) /
        10000
      );
    } catch {
      return 0;
    }
  }, [subzonePolygons]);

  // Compute all candidate trenches for the active target polygon(s)
  const candidateTrenches = useMemo<[number, number][][]>(() => {
    if (!isOpen || isDrawingSubzone) return [];
    if (activeTargetPolygons.length === 0 || distance <= 0) return [];
    try {
      return generateTrenchesForPolygons(activeTargetPolygons, distance, angle);
    } catch (e) {
      console.error('Error estimating trenches', e);
      return [];
    }
  }, [activeTargetPolygons, distance, angle, isOpen, isDrawingSubzone]);

  // Clamp/sync row range when candidate count changes
  useEffect(() => {
    if (!isOpen) return;
    const count = candidateTrenches.length;
    setPotentialTrenches(count);
    if (count > 0) {
      setFromTrench(prev => {
        if (prev === '') return 1;
        if (prev > count) return 1;
        return prev;
      });
      setToTrench(prev => {
        if (prev === '' || prev > count || prev === 100 || prev === 0) return count;
        return prev;
      });
    } else {
      setToTrench(0);
    }
  }, [candidateTrenches.length, isOpen, subzonePolygons, zoneMode]);

  // Slice active preview trenches to [fromTrench, toTrench] and calculate estimated seedlings
  const slicedPreviewTrenches = useMemo(() => {
    if (candidateTrenches.length === 0) return [];
    const safeFrom = Math.max(1, fromTrench === '' ? 1 : fromTrench);
    const safeTo = Math.min(candidateTrenches.length, toTrench === '' ? candidateTrenches.length : toTrench);
    if (safeTo < safeFrom) return [];
    return candidateTrenches.slice(safeFrom - 1, safeTo);
  }, [candidateTrenches, fromTrench, toTrench]);

  useEffect(() => {
    if (!isOpen) return;

    let estimatedPlants = 0;
    if (plantSpacing > 0) {
      slicedPreviewTrenches.forEach(geom => {
        const len = calculateLineLength(geom);
        estimatedPlants += Math.floor(len / plantSpacing);
      });
    }
    setTotalEstimatedPlants(estimatedPlants);

    if (livePreviewEnabled && !isDrawingSubzone && onPreviewChange) {
      onPreviewChange(slicedPreviewTrenches.length > 0 ? slicedPreviewTrenches : null);
    } else if (onPreviewChange) {
      onPreviewChange(null);
    }
  }, [slicedPreviewTrenches, plantSpacing, livePreviewEnabled, isDrawingSubzone, isOpen, onPreviewChange]);

  // Clean preview lines on unmount or close
  useEffect(() => {
    return () => {
      if (onPreviewChange) {
        onPreviewChange(null);
      }
    };
  }, [onPreviewChange]);

  if (!isOpen) {
    return null;
  }

  // Minimized floating instruction bar while the user draws a temporary sub-zone on the map
  if (isDrawingSubzone) {
    return (
      <div
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[2600] w-[94%] max-w-lg bg-slate-950/95 backdrop-blur-xl border border-cyan-400/50 text-white rounded-2xl shadow-[0_16px_40px_rgba(0,0,0,0.6)] p-3.5 sm:p-4 flex items-center justify-between gap-3 pointer-events-auto animate-in fade-in slide-in-from-bottom-4"
        id="trench-subzone-drawing-bar"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black text-cyan-300 uppercase tracking-widest block truncate">
              {isKa ? `დროებითი ზონა • ${feature.name}` : `Temp Sub-Zone • ${feature.name}`}
            </span>
            <p className="text-[11px] text-slate-300 leading-snug">
              {isKa
                ? 'მონიშნეთ წერტილები სექტორის შიგნით, დასასრულებლად — ორმაგი კლიკი (ან ღილაკი Finish).'
                : 'Click points inside the sector; double-click (or click Finish) to close.'}
            </p>
          </div>
        </div>
        <button
          onClick={() => onCancelDrawSubzone?.()}
          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-extrabold text-slate-200 hover:text-white shrink-0 cursor-pointer transition-colors"
        >
          {isKa ? 'გაუქმება' : 'Cancel'}
        </button>
      </div>
    );
  }

  const finalStartNumber = startNumber === '' || startNumber < 1 ? autoNextStartNumber : startNumber;
  const selectedBatchCount = slicedPreviewTrenches.length;
  const finalEndLabelNumber = selectedBatchCount > 0 ? finalStartNumber + selectedBatchCount - 1 : finalStartNumber;

  const canGenerate =
    distance > 0 &&
    plantSpacing >= 0 &&
    angle >= 0 &&
    angle < 360 &&
    selectedBatchCount > 0 &&
    (zoneMode === 'full' || (subzonePolygons && subzonePolygons.length > 0));

  const handleGenerate = () => {
    if (zoneMode === 'subzone' && (!subzonePolygons || subzonePolygons.length === 0)) {
      toast.error(
        isKa
          ? 'ჯერ შემოხაზეთ დროებითი ზონა სექტორის შიგნით.'
          : 'Please draw a temporary sub-zone inside the sector first.'
      );
      return;
    }

    const finalFrom = fromTrench === '' ? 1 : fromTrench;
    const finalTo = toTrench === '' ? potentialTrenches : toTrench;

    if (distance > 0 && plantSpacing >= 0 && angle >= 0 && angle < 360 && finalFrom > 0 && finalTo >= finalFrom && potentialTrenches > 0) {
      onGenerate({
        distance,
        plantSpacing,
        angle,
        from: finalFrom,
        to: Math.min(finalTo, potentialTrenches),
        startNumber: finalStartNumber,
        customPolygons: zoneMode === 'subzone' && subzonePolygons ? subzonePolygons : undefined,
        autoPopulateSeedlings,
        seedVariety: selectedVariety,
        keepOpenForNextZone,
      });
    } else {
      toast.error(
        isKa
          ? "გთხოვთ შეიყვანოთ სწორი პარამეტრები. 'საწყისი' უნდა იყოს ნაკლები ან ტოლი 'საბოლოო'-ზე."
          : "Please enter valid parameters. 'From' must be less than or equal to 'To'."
      );
    }
  };

  return (
    <LiveResizableFloatingPanel
      id="trench-generator-floating-panel"
      storageKey="trench_generator_panel"
      anchor="bottom-right"
      draggable={true}
      baseWidth={340}
      defaultWidthDesktop={336}
      defaultWidthTablet={288}
      defaultWidthMobile={256}
      defaultHeightDesktop={470}
      defaultHeightMobile={356}
      minWidth={224}
      maxWidth={480}
      minHeight={260}
      maxHeightRatio={0.82}
      zIndexClass="z-[2500]"
      className="bg-slate-950/90 backdrop-blur-xl border border-amber-500/35 text-white rounded-2xl shadow-[0_18px_42px_rgba(0,0,0,0.48)] font-sans animate-in fade-in zoom-in-95"
      header={
        <div className="px-3.5 py-2.5 border-b border-slate-800/80 flex justify-between items-center gap-2 bg-slate-900/85">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 text-xs font-black shrink-0">
              🚜
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[9.5px] font-black text-amber-400 uppercase tracking-wider leading-none truncate">
                  {isKa ? 'ბაზოებისა და ნერგების გენერირება' : 'Row & Seed Planner'}
                </span>
                {isSimulationMode && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/30 text-[8px] font-black uppercase text-indigo-300 shrink-0">
                    {isKa ? 'სიმულაცია' : 'Sim'}
                  </span>
                )}
              </div>
              <h2 className="text-xs font-extrabold text-slate-100 truncate">
                {feature.name}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer shrink-0"
            title={isKa ? 'დახურვა' : 'Close'}
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      }
      footer={
        <div className="px-3 py-2.5 border-t border-slate-800/80 bg-slate-900/75 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-[11px] font-bold text-slate-300 hover:text-white bg-slate-900/70 hover:bg-slate-800 border border-slate-700/80 rounded-xl transition-all cursor-pointer text-center whitespace-nowrap"
          >
            {isKa ? 'დახურვა' : 'Close'}
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!canGenerate}
            className="col-span-2 px-3 py-2 bg-gradient-to-r from-amber-600 via-orange-600 to-amber-600 hover:from-amber-500 hover:to-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-md shadow-orange-600/25 transition-all active:scale-95 cursor-pointer text-center whitespace-nowrap"
          >
            <WrenchScrewdriverIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {selectedBatchCount > 0
                ? isKa
                  ? `დამატება (#${finalStartNumber}–#${finalEndLabelNumber})`
                  : `Generate #${finalStartNumber}–#${finalEndLabelNumber}`
                : isKa
                  ? 'ბაზოების გენერირება'
                  : 'Generate Trenches'}
            </span>
          </button>
        </div>
      }
    >
      {/* Scrollable inputs space */}
      <div className="p-3.5 space-y-3 bg-slate-950/30 text-xs">
        {/* Generation Area Mode: Full Sector vs Temporary Sub-Zone */}
        <div className="p-2.5 bg-slate-900/70 rounded-2xl border border-slate-800 space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950/80 rounded-xl border border-slate-800/80">
            <button
              type="button"
              onClick={() => {
                setZoneMode('full');
                onClearSubzone?.();
              }}
              className={`py-2 px-2.5 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                zoneMode === 'full'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {isKa ? 'მთლიანი სექტორი' : 'Full Sector'}
            </button>
            <button
              type="button"
              onClick={() => setZoneMode('subzone')}
              className={`py-2 px-2.5 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                zoneMode === 'subzone'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {isKa ? 'დროებითი ქვეზონა' : 'Temp Sub-Zone'}
            </button>
          </div>

          {zoneMode === 'subzone' && (
            <div className="space-y-2 px-0.5">
              {!subzonePolygons || subzonePolygons.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onStartDrawSubzone?.()}
                  className="w-full py-2.5 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-dashed border-cyan-400/60 text-cyan-200 font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99]"
                >
                  <span>✏️</span>
                  <span>
                    {isKa ? 'შემოხაზეთ დროებითი ზონა სექტორში' : 'Draw Temp Sub-Zone Inside Sector'}
                  </span>
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cyan-950/40 border border-cyan-500/40">
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 block">
                      {isKa ? 'დროებითი ზონა აქტიურია' : 'Temp Sub-Zone Ready'}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-slate-200">
                      {subzoneAreaHa.toFixed(2)} HA • {isKa ? 'გენერაციის შემდეგ წაიშლება' : 'auto-deletes after generate'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartDrawSubzone?.()}
                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-[10px] font-extrabold cursor-pointer transition-colors"
                    >
                      {isKa ? 'თავიდან' : 'Redraw'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearSubzone?.();
                        setZoneMode('full');
                      }}
                      className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-extrabold cursor-pointer transition-colors"
                      title={isKa ? 'დროებითი ზონის წაშლა' : 'Clear temp sub-zone'}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}
              <p className="text-[9.5px] text-slate-400 leading-snug">
                {isKa
                  ? 'შემოხაზული ნაწილი ავტომატურად იჭრება სექტორის საზღვარზე, რიგები ემატება იმავე სექტორს და დროებითი ზონა მაშინვე იშლება.'
                  : 'Clipped strictly to the sector boundary. Rows append to this sector and the temp zone disappears right after generation.'}
              </p>
            </div>
          )}
        </div>

        {/* Quick Metrics Header */}
        <div className="p-3 bg-slate-900/80 rounded-2xl border border-slate-800 text-[11px] text-slate-300 leading-relaxed space-y-1.5 font-mono">
          <div className="flex justify-between items-center">
            <span>{isKa ? 'სექტორის ფართობი:' : 'Sector Area:'}</span>
            <span className="font-extrabold text-slate-100 italic">{(featureAreaHa || 0).toFixed(2)} HA</span>
          </div>
          {existingRowCount > 0 && (
            <div className="flex justify-between items-center text-cyan-300">
              <span>{isKa ? 'უკვე არსებული რიგები:' : 'Existing Rows in Sector:'}</span>
              <span className="font-extrabold">
                {existingRowCount} {isKa ? 'რიგი' : 'rows'}
              </span>
            </div>
          )}
          <div className="flex justify-between items-center">
            <span>
              {zoneMode === 'subzone'
                ? isKa
                  ? 'ამ ზონაში ეტევა:'
                  : 'Fits in Sub-Zone:'
                : isKa
                  ? 'სექტორში ეტევა:'
                  : 'Potential Rows:'}
            </span>
            <span className="font-extrabold text-amber-400">
              {potentialTrenches} {isKa ? 'რიგი' : 'lines'}
            </span>
          </div>
          {selectedBatchCount > 0 && (
            <div className="flex justify-between items-center text-indigo-300">
              <span>{isKa ? 'დაემატება ნუმერაციით:' : 'Will Add Row Labels:'}</span>
              <span className="font-extrabold">
                #{finalStartNumber} – #{finalEndLabelNumber} ({selectedBatchCount})
              </span>
            </div>
          )}
          {totalEstimatedPlants > 0 && (
            <div className="border-t border-slate-800/80 pt-1.5 mt-1.5 flex justify-between items-center text-emerald-400 font-bold uppercase tracking-wider text-[10px]">
              <span>{isKa ? '🌱 სავარაუდო ნერგები:' : '🌱 Est. Seedlings:'}</span>
              <span>
                {totalEstimatedPlants.toLocaleString()} {isKa ? 'ძირი' : 'UN'}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-3.5">
          {/* Inclination Angle */}
          <div className="space-y-2 p-3 bg-slate-900/40 rounded-2xl border border-slate-800/60">
            <div className="flex justify-between items-center gap-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                {isKa ? 'დახრის კუთხე (აზიმუტი)' : 'Inclination Angle'}
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={359}
                  value={angle}
                  onChange={e => {
                    const parsed = parseInt(e.target.value, 10);
                    if (Number.isNaN(parsed)) {
                      setAngle(0);
                    } else {
                      setAngle(((parsed % 360) + 360) % 360);
                    }
                  }}
                  className="w-16 px-2 py-0.5 bg-indigo-500/20 text-indigo-200 font-black rounded-lg text-xs font-mono border border-indigo-500/30 text-center outline-none focus:border-indigo-400"
                />
                <span className="text-indigo-300 font-black text-xs">°</span>
              </div>
            </div>
            <div className="relative flex items-center gap-3">
              <span className="text-[10px] font-extrabold text-slate-500">0°</span>
              <input
                type="range"
                min="0"
                max="359"
                className="flex-grow accent-indigo-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg appearance-none"
                value={angle}
                onChange={e => setAngle(parseInt(e.target.value, 10) || 0)}
              />
              <span className="text-[10px] font-extrabold text-slate-500">359°</span>
            </div>
            <p className="text-[9px] text-slate-500 leading-tight">
              {isKa
                ? 'შეცვალეთ კუთხე სლაიდერით ან ციფრით (0° = ჩ-ს, 90° = ა-დ) — რუკაზე მაშინვე ჩანს პრევიუ.'
                : 'Drag slider or type degrees (0° = N-S, 90° = E-W) to rotate dashed preview live.'}
            </p>
          </div>

          {/* Row range within current zone + auto-continuing start label number */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <span className="text-[9px] text-slate-400 font-extrabold uppercase tracking-wider block truncate">
                {isKa ? 'ზონის საწყისი' : 'Zone From'}
              </span>
              <input
                type="number"
                min={1}
                className="w-full p-2 bg-slate-900/75 border border-slate-800 focus:border-indigo-500/50 rounded-xl text-xs font-bold font-mono outline-none text-white focus:ring-1 focus:ring-indigo-500/30"
                value={fromTrench}
                onChange={e => {
                  const val = e.target.value;
                  setFromTrench(val === '' ? '' : Math.max(1, parseInt(val, 10) || 1));
                }}
              />
            </div>
            <div className="space-y-1">
              <span className="text-[9px] text-slate-400 font-extrabold uppercase tracking-wider block truncate">
                {isKa ? 'ზონის ბოლო' : 'Zone To'}
              </span>
              <input
                type="number"
                min={1}
                className="w-full p-2 bg-slate-900/75 border border-slate-800 focus:border-indigo-500/50 rounded-xl text-xs font-bold font-mono outline-none text-white focus:ring-1 focus:ring-indigo-500/30"
                value={toTrench}
                onChange={e => {
                  const val = e.target.value;
                  setToTrench(val === '' ? '' : Math.max(1, parseInt(val, 10) || 1));
                }}
              />
            </div>
            <div className="space-y-1">
              <span
                className="text-[9px] text-cyan-300 font-extrabold uppercase tracking-wider block truncate"
                title={isKa ? 'ავტომატურად გრძელდება არსებული რიგების შემდეგ' : 'Auto-continues after existing rows'}
              >
                {isKa ? 'ნუმერაცია #' : 'Start Label #'}
              </span>
              <input
                type="number"
                min={1}
                className="w-full p-2 bg-cyan-950/40 border border-cyan-500/40 focus:border-cyan-400 rounded-xl text-xs font-bold font-mono outline-none text-cyan-200 focus:ring-1 focus:ring-cyan-400/30"
                value={startNumber}
                onChange={e => {
                  const val = e.target.value;
                  setStartNumber(val === '' ? '' : Math.max(1, parseInt(val, 10) || 1));
                }}
              />
            </div>
          </div>

          {/* Spacing adjustments */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[9px] text-slate-400 font-extrabold uppercase tracking-wider">
                {isKa ? 'რიგებს შორის მანძილი' : 'Trench Spacing'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-full p-2.5 pr-8 bg-slate-900/75 border border-slate-800 focus:border-indigo-500/50 rounded-xl text-xs font-semibold outline-none text-white focus:ring-1 focus:ring-indigo-500/30"
                  value={distanceInput}
                  onChange={e => {
                    const valStr = e.target.value;
                    setDistanceInput(valStr);
                    const parsed = parseFloat(valStr);
                    if (!isNaN(parsed) && parsed > 0) {
                      setDistance(parsed);
                    }
                  }}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 font-bold font-mono">m</span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[9px] text-slate-400 font-extrabold uppercase tracking-wider">
                {isKa ? 'ნერგებს შორის მანძილი' : 'Seedling Spacing'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-full p-2.5 pr-8 bg-slate-900/75 border border-slate-800 focus:border-indigo-500/50 rounded-xl text-xs font-semibold outline-none text-white focus:ring-1 focus:ring-indigo-500/30"
                  value={plantSpacingInput}
                  onChange={e => {
                    const valStr = e.target.value;
                    setPlantSpacingInput(valStr);
                    const parsed = parseFloat(valStr);
                    if (!isNaN(parsed) && parsed >= 0) {
                      setPlantSpacing(parsed);
                    }
                  }}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 font-bold font-mono">m</span>
              </div>
            </div>
          </div>

          {/* Seedling Variety & Instant Auto-Populate Option */}
          <div className="p-3 bg-gradient-to-br from-emerald-950/40 to-slate-900/60 border border-emerald-500/30 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <PlantIcon className="h-4 w-4 text-emerald-400" />
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  {isKa ? 'ნერგების ავტომატური დათვლა' : 'Auto-Estimate Seeds in Trenches'}
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPopulateSeedlings}
                  onChange={e => setAutoPopulateSeedlings(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-300 after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600 peer-checked:after:bg-white"></div>
              </label>
            </div>

            {autoPopulateSeedlings && (
              <div className="space-y-1 pt-1 border-t border-white/5 animate-in fade-in duration-200">
                <label className="text-[9px] font-bold text-slate-400 uppercase">
                  {isKa ? 'აირჩიეთ ნერგის ჯიში' : 'Select Seed Variety'}
                </label>
                <select
                  value={selectedVariety}
                  onChange={e => setSelectedVariety(e.target.value)}
                  className="w-full bg-slate-900 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-emerald-300 font-bold outline-none focus:border-emerald-400"
                >
                  {availableVarieties.map(v => (
                    <option key={v} value={v}>
                      🌱 {v}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Toggles: Live Preview + Keep Open for Next Zone */}
          <div className="space-y-2">
            <div className="flex items-center justify-between p-2.5 bg-slate-900/40 rounded-2xl border border-slate-800/50 select-none">
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-bold text-slate-200">
                  {isKa ? 'ცოცხალი პრევიუ რუკაზე' : 'Live Map Ghost Lines'}
                </span>
                <span className="text-[9.5px] text-slate-500 leading-none">
                  {isKa ? 'ვირტუალური რიგების ჩვენება რეალურ დროში' : 'Renders non-persistent preview locally'}
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={livePreviewEnabled}
                  onChange={e => {
                    const enabled = e.target.checked;
                    setLivePreviewEnabled(enabled);
                    if (!enabled && onPreviewChange) onPreviewChange(null);
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-300 after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600 peer-checked:after:bg-white"></div>
              </label>
            </div>

            <div className="flex items-center justify-between p-2.5 bg-slate-900/40 rounded-2xl border border-slate-800/50 select-none">
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-bold text-slate-200">
                  {isKa ? 'შემდეგი ზონის დასამატებლად დატოვება' : 'Stay Open for Next Zone'}
                </span>
                <span className="text-[9.5px] text-slate-500 leading-none">
                  {isKa
                    ? 'დროებითი ზონა წაიშლება, ნუმერაცია გაგრძელდება ავტომატურად'
                    : 'Temp zone auto-deletes, row numbering continues automatically'}
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepOpenForNextZone}
                  onChange={e => setKeepOpenForNextZone(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-300 after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-600 peer-checked:after:bg-white"></div>
              </label>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; } 
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; } 
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
      `}</style>
    </LiveResizableFloatingPanel>
  );
};

export default TrenchGenerationModal;
