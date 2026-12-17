import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BellRing,
  Brain,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudSnow,
  Cpu,
  Database,
  Edit3,
  Eye,
  EyeOff,
  Check,
  KeyRound,
  Layers,
  Leaf,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Server,
  ShieldCheck,
  Sprout,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Wifi,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../contexts/LanguageContext';
import type {
  DailyLogEntry,
  HarvestEntry,
  HarvestEvent,
  NutritionPlan,
  PlanExecution,
  PlantationFeature,
  SoilAnalysisResult,
  User,
  WorkAssignment
} from '../types';
import type { PlantationCamera } from '../types/hardwareContract';
import type {
  ManualAgronomyIntake,
  ModuleFreshnessStatus,
  PhenologySeasonStage,
  PlantTissueAnalysisReport,
  PruningRecommendationType,
  TissueMonitoredCamera,
  TissueTrendDirection
} from '../types/tissueAnalysis';
import {
  buildTissueCorrelationContext,
  deleteTissueReport,
  formatGeorgianDate,
  inferCurrentPhenologyStage,
  loadEnrolledTissueCameras,
  loadGodAiLearningSamples,
  loadSystemCamerasForTissue,
  loadSystemCamerasGroupedByNvr,
  loadTissueReports,
  registerCameraToSystemRegistry,
  removeCameraFromSystemRegistry,
  runEphemeralPlantTissueAnalysis,
  saveEnrolledTissueCameras,
  saveTissueReport,
  updateCameraInSystemRegistry,
  type EphemeralCameraFrame,
  type SystemCameraOption
} from '../services/tissueAnalysisService';

export interface AiPlantTissueAnalysisPanelProps {
  orgId: string;
  currentUser?: User | null;
  cameras?: PlantationCamera[];
  installedDevices?: any[];
  plantationFeatures?: PlantationFeature[];
  soilAnalysisResult?: SoilAnalysisResult | null;
  nutritionPlans?: NutritionPlan[];
  planExecutions?: PlanExecution[];
  workAssignments?: WorkAssignment[];
  dailyLogs?: DailyLogEntry[];
  harvestEvents?: HarvestEvent[];
  harvestEntries?: HarvestEntry[];
  variant?: 'inline' | 'modal';
  theme?: 'light' | 'dark';
  onClose?: () => void;
  defaultSectorId?: string;
}

interface StagedTransientFrame {
  cameraId: string;
  cameraName: string;
  sectorName: string;
  fileName: string;
  sizeKb: number;
  mimeType: string;
  base64Data: string;
  objectUrl: string; // Revoked immediately after AI call
}

function readFileAsTransientFrame(
  file: File,
  meta: { cameraId: string; cameraName: string; sectorName: string }
): Promise<StagedTransientFrame> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      resolve({
        cameraId: meta.cameraId,
        cameraName: meta.cameraName,
        sectorName: meta.sectorName,
        fileName: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        mimeType: file.type || 'image/jpeg',
        base64Data,
        objectUrl: URL.createObjectURL(file)
      });
    };
    reader.readAsDataURL(file);
  });
}

function getPhenologyLabel(stage: string, isKa: boolean): string {
  const map: Record<string, { ka: string; en: string }> = {
    auto_detect: { ka: 'ავტომატური (სეზონით/ფოტოთი)', en: 'Auto-Detect (Season + Vision)' },
    dormancy_winter: { ka: 'ზამთრის მოსვენება (კვირტები და ღეროები)', en: 'Winter Dormancy (Buds & Stems)' },
    bud_break_early_spring: { ka: 'გაზაფხულის გამოღვიძება (კვირტის გაშლა)', en: 'Early Spring Bud-Break' },
    flowering_frost_risk: { ka: 'ყვავილობა და წაყინვის რისკი', en: 'Flowering & Frost Risk' },
    fruit_set_summer: { ka: 'ვეგეტაცია, ფოთოლი და ნაყოფის ნასკვი', en: 'Summer Foliage & Fruit Set' },
    harvest_maturation: { ka: 'დამწიფება და მოსავლის პერიოდი', en: 'Maturation & Harvest' },
    post_harvest_autumn: { ka: 'შემოდგომა (კვირტების ჩასახვა)', en: 'Autumn Bud-Set' }
  };
  const found = map[stage];
  return found ? (isKa ? found.ka : found.en) : stage;
}

function getPruningLabel(action: PruningRecommendationType | undefined, isKa: boolean): string {
  switch (action) {
    case 'HEAVY_REJUVENATION_CUT':
      return isKa ? 'მძიმე გასხვლა / გადაჭრა' : 'Heavy Rejuvenation Cut';
    case 'HALF_THINNING':
      return isKa ? 'ნახევრად გამოხშირვა' : 'Half / Selective Thinning';
    case 'LIGHT_SANITARY':
      return isKa ? 'მსუბუქი სანიტარული გასხვლა' : 'Light Sanitary Pruning';
    default:
      return isKa ? 'გასხვლა არ საჭიროებს' : 'No Pruning Needed';
  }
}

function getFreshnessMeta(status: ModuleFreshnessStatus, isKa: boolean, isDark: boolean) {
  switch (status) {
    case 'FRESH':
      return {
        label: isKa ? 'აქტუალური' : 'Fresh',
        cls: isDark ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' : 'text-emerald-700 bg-emerald-50 border-emerald-200'
      };
    case 'AGING':
      return {
        label: isKa ? 'ძველდება' : 'Aging',
        cls: isDark ? 'text-amber-300 bg-amber-500/15 border-amber-500/30' : 'text-amber-700 bg-amber-50 border-amber-200'
      };
    case 'STALE':
      return {
        label: isKa ? 'მოძველებულია' : 'Stale',
        cls: isDark ? 'text-orange-300 bg-orange-500/15 border-orange-500/30' : 'text-orange-700 bg-orange-50 border-orange-200'
      };
    default:
      return {
        label: isKa ? 'არ არის შეყვანილი' : 'Missing',
        cls: isDark ? 'text-rose-300 bg-rose-500/15 border-rose-500/30' : 'text-rose-700 bg-rose-50 border-rose-200'
      };
  }
}

export const AiPlantTissueAnalysisPanel: React.FC<AiPlantTissueAnalysisPanelProps> = ({
  orgId,
  currentUser,
  cameras = [],
  installedDevices = [],
  plantationFeatures = [],
  soilAnalysisResult,
  nutritionPlans = [],
  planExecutions = [],
  workAssignments = [],
  dailyLogs = [],
  harvestEvents = [],
  harvestEntries = [],
  variant = 'inline',
  theme = 'light',
  onClose,
  defaultSectorId
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'cameras' | 'manual_intake' | 'report' | 'history'>('cameras');
  const [reportVariantFilter, setReportVariantFilter] = useState<'all' | 'A' | 'B' | 'C'>('all');
  const [reports, setReports] = useState<PlantTissueAnalysisReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [enrolledCameras, setEnrolledCameras] = useState<TissueMonitoredCamera[]>([]);
  const [selectedCameraIds, setSelectedCameraIds] = useState<string[]>([]);
  const [stagedFrames, setStagedFrames] = useState<Record<string, StagedTransientFrame>>({});
  const [manualFrames, setManualFrames] = useState<StagedTransientFrame[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [lastPurgeBanner, setLastPurgeBanner] = useState<string | null>(null);
  const [godAiSamplesCount, setGodAiSamplesCount] = useState<number>(0);

  // Phenology & Plant Age context for camera scan
  const [cameraPhenologyStage, setCameraPhenologyStage] = useState<PhenologySeasonStage>('auto_detect');
  const [cameraPlantAgeYears, setCameraPlantAgeYears] = useState<string>('');

  // System Camera Picker (NVR Name -> Camera, or Direct IP without NVR)
  const [registryRevision, setRegistryRevision] = useState(0);
  const [selectedNvrGroupId, setSelectedNvrGroupId] = useState<string>('__ALL__');
  const [selectedPickerCameraId, setSelectedPickerCameraId] = useState<string>('');
  const [cameraSearchQuery, setCameraSearchQuery] = useState<string>('');

  // Add New Camera Form (Direct IP or NVR Channel with IP, Port, User, Password)
  const [isAddingMacroCam, setIsAddingMacroCam] = useState(false);
  const [newCamConnMode, setNewCamConnMode] = useState<'DIRECT_IP' | 'NVR_CHANNEL'>('DIRECT_IP');
  const [newCamNvrName, setNewCamNvrName] = useState('');
  const [newCamChannel, setNewCamChannel] = useState('1');
  const [newCamName, setNewCamName] = useState('');
  const [newCamSector, setNewCamSector] = useState('');
  const [newCamCrop, setNewCamCrop] = useState('');
  const [newCamIp, setNewCamIp] = useState('');
  const [newCamPort, setNewCamPort] = useState('554');
  const [newCamUsername, setNewCamUsername] = useState('admin');
  const [newCamPassword, setNewCamPassword] = useState('');
  const [showNewCamPassword, setShowNewCamPassword] = useState(false);
  const [newCamTime, setNewCamTime] = useState('07:30');
  const [newCamFrequency, setNewCamFrequency] = useState<'daily' | 'every_3_days' | 'weekly'>('daily');
  const [newCamAge, setNewCamAge] = useState('');

  // Inline Edit ("Change Camera") State for Enrolled Camera Cards
  const [editingCameraId, setEditingCameraId] = useState<string | null>(null);
  const [editCamDraft, setEditCamDraft] = useState<{
    cameraName: string;
    connectionMode: 'DIRECT_IP' | 'NVR_CHANNEL';
    nvrName: string;
    channel: string;
    ipAddress: string;
    port: string;
    username: string;
    password: string;
    sectorName: string;
    cropName: string;
  } | null>(null);
  const [showEditCamPassword, setShowEditCamPassword] = useState(false);

  // Guided No-Camera Intake State
  const [manualSectorName, setManualSectorName] = useState('');
  const [manualCropName, setManualCropName] = useState('');
  const [manualAreaHa, setManualAreaHa] = useState('2.5');
  const [intake, setIntake] = useState<ManualAgronomyIntake>({
    enabled: true,
    plantAgeYears: null,
    phenologyStage: inferCurrentPhenologyStage(),
    knowsBudCount: false,
    prePruningBudsPerPlant: null,
    postPruningBudsPerPlant: null,
    lastPruningDate: '',
    lastPruningType: 'unknown',
    soilAnalysisDate: '',
    soilPh: null,
    soilNotes: '',
    lastNutritionDate: '',
    nutritionNotes: '',
    lastTreatmentDate: '',
    treatmentNotes: '',
    weatherSummary: '',
    minFrostTempC: null,
    estimatedFrostLossPct: null,
    manualSensorNotes: '',
    farmerObservations: ''
  });

  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const batchInputRef = useRef<HTMLInputElement | null>(null);
  const manualPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const sectors = useMemo(() => {
    return (plantationFeatures || [])
      .filter((f) => f.type === 'area' || f.type === 'sector' || f.type === 'boundary')
      .map((f) => ({
        id: f.id,
        name: f.name || 'Plantation Sector',
        crop: (f as any).crop || (f as any).variety || (isKa ? 'მოცვი / ბაღის კულტურა' : 'Blueberry / Orchard Crop'),
        areaHa: Number((f as any).areaHectares || (f as any).area || 1.5)
      }));
  }, [plantationFeatures, isKa]);

  const systemCameras = useMemo(
    () => loadSystemCamerasForTissue(installedDevices, cameras),
    [installedDevices, cameras, registryRevision]
  );

  const nvrGroups = useMemo(
    () => loadSystemCamerasGroupedByNvr(installedDevices, cameras),
    [installedDevices, cameras, registryRevision]
  );

  const pickerFilteredCameras = useMemo(() => {
    const q = cameraSearchQuery.trim().toLowerCase();
    let pool: SystemCameraOption[] = [];
    if (selectedNvrGroupId === '__ALL__') {
      pool = systemCameras;
    } else {
      const grp = nvrGroups.find((g) => g.groupId === selectedNvrGroupId);
      pool = grp ? grp.cameras : [];
    }
    if (!q) return pool;
    return pool.filter((c) =>
      `${c.name} ${c.ipAddress} ${c.nvrName || ''} CH-${c.channel} ${c.locationName || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [systemCameras, nvrGroups, selectedNvrGroupId, cameraSearchQuery]);

  useEffect(() => {
    if (pickerFilteredCameras.length > 0 && !pickerFilteredCameras.some((c) => c.id === selectedPickerCameraId)) {
      const firstUnenrolled = pickerFilteredCameras.find(
        (c) => !enrolledCameras.some((ec) => ec.cameraId === c.id)
      );
      setSelectedPickerCameraId((firstUnenrolled || pickerFilteredCameras[0]).id);
    } else if (pickerFilteredCameras.length === 0) {
      setSelectedPickerCameraId('');
    }
  }, [pickerFilteredCameras, enrolledCameras]);

  useEffect(() => {
    if (!manualSectorName && sectors[0]) {
      setManualSectorName(sectors[0].name);
      setManualCropName(sectors[0].crop);
      setManualAreaHa(String(sectors[0].areaHa || 2.5));
    }
  }, [sectors]);

  useEffect(() => {
    // Load ONLY real user-enrolled cameras (never auto-seed fake/demo cameras)
    const savedCams = loadEnrolledTissueCameras(orgId || 'personal');
    setEnrolledCameras(savedCams);
    setSelectedCameraIds(savedCams.filter((c) => c.dailyCaptureEnabled).map((c) => c.cameraId));

    loadTissueReports(orgId || 'personal').then((loaded) => {
      setReports(loaded);
      if (loaded.length > 0) {
        setSelectedReportId((prev) => prev || loaded[0].id);
      }
    });
    setGodAiSamplesCount(loadGodAiLearningSamples().length);
  }, [orgId]);

  useEffect(() => {
    if (variant !== 'modal' || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [variant, onClose]);

  // Ensure all RAM object URLs are revoked on unmount
  useEffect(() => {
    return () => {
      Object.values(stagedFrames).forEach((f) => {
        try {
          URL.revokeObjectURL(f.objectUrl);
        } catch {
          // ignore
        }
      });
      manualFrames.forEach((f) => {
        try {
          URL.revokeObjectURL(f.objectUrl);
        } catch {
          // ignore
        }
      });
    };
  }, []);

  const persistCameras = (next: TissueMonitoredCamera[]) => {
    setEnrolledCameras(next);
    saveEnrolledTissueCameras(orgId || 'personal', next);
  };

  const handleEnrollSystemCamera = (cam: SystemCameraOption) => {
    if (enrolledCameras.some((c) => c.cameraId === cam.id)) {
      if (!selectedCameraIds.includes(cam.id)) {
        setSelectedCameraIds((prev) => [...prev, cam.id]);
      }
      toast.info(isKa ? 'ეს კამერა უკვე აყვანილია ანალიზში და მონიშნულია' : 'Camera already enrolled and selected');
      return;
    }
    const defaultSector = sectors.find((s) => s.id === defaultSectorId) || sectors[0];
    const entry: TissueMonitoredCamera = {
      cameraId: cam.id,
      cameraName: cam.name || `Camera CH-${cam.channel}`,
      connectionMode: cam.connectionMode || 'DIRECT_IP',
      nvrName: cam.nvrName,
      channel: cam.channel || 1,
      model: cam.model,
      ipAddress: cam.ipAddress,
      port: cam.rtspPort || 554,
      username: cam.username,
      password: cam.password,
      streamUrl: cam.streamUrl,
      sectorId: defaultSector?.id,
      sectorName: cam.locationName || defaultSector?.name || (isKa ? 'სექტორი 1' : 'Sector 1'),
      cropName: defaultSector?.crop || (isKa ? 'მოცვი (Blueberry)' : 'Blueberry'),
      areaHa: defaultSector?.areaHa || 2.0,
      dailyCaptureEnabled: true,
      captureTime: '07:30',
      captureFrequency: 'daily',
      macroFocusMode: inferCurrentPhenologyStage() === 'dormancy_winter' ? 'winter_buds_stems' : 'close_up_leaf'
    };
    const next = [...enrolledCameras, entry];
    persistCameras(next);
    setSelectedCameraIds((prev) => [...prev, entry.cameraId]);
    toast.success(
      isKa
        ? `კამერა „${entry.cameraName}“ (${entry.nvrName ? `NVR: ${entry.nvrName}` : `IP: ${entry.ipAddress}:${entry.port}`}) აყვანილია ანალიზის სისტემაში`
        : `Enrolled "${entry.cameraName}" into tissue analysis`
    );
  };

  const handleAddCustomMacroCamera = (e: React.FormEvent) => {
    e.preventDefault();
    const ipClean = newCamIp.trim();
    if (!ipClean) {
      toast.warning(isKa ? 'მიუთითეთ კამერის ან NVR-ის IP მისამართი' : 'Please enter camera or NVR IP address');
      return;
    }
    const portNum = Math.max(1, Math.min(65535, Number(newCamPort) || 554));
    const channelNum = Math.max(1, Number(newCamChannel) || 1);
    const name =
      newCamName.trim() ||
      (newCamConnMode === 'NVR_CHANNEL'
        ? `${newCamNvrName.trim() || 'NVR'} — CH-${String(channelNum).padStart(2, '0')}`
        : isKa
          ? `პირდაპირი IP კამერა (${ipClean})`
          : `Direct IP Camera (${ipClean})`);
    const sectorObj = sectors.find((s) => s.id === newCamSector || s.name === newCamSector);
    const camId = `cam_${Date.now().toString(36)}`;
    const authPrefix = newCamUsername.trim()
      ? `${encodeURIComponent(newCamUsername.trim())}${newCamPassword ? ':****' : ''}@`
      : '';
    const rtspPreviewUrl =
      newCamConnMode === 'NVR_CHANNEL'
        ? `rtsp://${authPrefix}${ipClean}:${portNum}/Streaming/Channels/${channelNum}01`
        : `rtsp://${authPrefix}${ipClean}:${portNum}/stream1`;

    const entry: TissueMonitoredCamera = {
      cameraId: camId,
      cameraName: name,
      connectionMode: newCamConnMode,
      nvrName: newCamConnMode === 'NVR_CHANNEL' ? newCamNvrName.trim() || `NVR (${ipClean})` : undefined,
      channel: channelNum,
      model:
        newCamConnMode === 'NVR_CHANNEL'
          ? `NVR Channel ${channelNum} Macro Camera`
          : 'Direct IP Optical Camera (No NVR)',
      ipAddress: ipClean,
      port: portNum,
      username: newCamUsername.trim() || undefined,
      password: newCamPassword || undefined,
      streamUrl: rtspPreviewUrl,
      sectorId: sectorObj?.id,
      sectorName: sectorObj?.name || newCamSector.trim() || (isKa ? 'სექტორი 1' : 'Sector 1'),
      cropName: newCamCrop.trim() || sectorObj?.crop || (isKa ? 'მოცვი (Blueberry)' : 'Blueberry'),
      areaHa: sectorObj?.areaHa || 2.0,
      plantAgeYears: newCamAge ? Number(newCamAge) : undefined,
      dailyCaptureEnabled: true,
      captureTime: newCamTime || '07:30',
      captureFrequency: newCamFrequency,
      macroFocusMode: inferCurrentPhenologyStage() === 'dormancy_winter' ? 'winter_buds_stems' : 'close_up_leaf'
    };

    // Persist into BOTH AI Tissue monitoring list AND global system camera registry
    registerCameraToSystemRegistry({
      id: camId,
      name,
      channel: channelNum,
      model: entry.model || 'IP Field Camera',
      ipAddress: ipClean,
      rtspPort: portNum,
      streamUrl: rtspPreviewUrl,
      locationName: entry.sectorName,
      lat: 41.9023,
      lng: 44.5,
      mountHeightM: 2.2,
      azimuthDeg: 0,
      fovAngleDeg: 55,
      rangeM: 18,
      tiltAngleDeg: -15,
      isPtz: false,
      isNightVision: true,
      status: 'ONLINE',
      connectionMode: newCamConnMode,
      nvrName: entry.nvrName,
      username: entry.username,
      password: entry.password
    });

    const next = [...enrolledCameras, entry];
    persistCameras(next);
    setSelectedCameraIds((prev) => [...prev, entry.cameraId]);
    setRegistryRevision((r) => r + 1);
    setNewCamName('');
    setNewCamIp('');
    setNewCamPort('554');
    setNewCamPassword('');
    setNewCamAge('');
    setIsAddingMacroCam(false);
    toast.success(
      isKa
        ? `ახალი კამერა „${name}“ (${ipClean}:${portNum}) დაემატა სისტემაში და ჩაირთო ანალიზში`
        : `Added "${name}" (${ipClean}:${portNum}) to system & tissue analysis`
    );
  };

  const handleToggleCameraSelect = (cameraId: string) => {
    setSelectedCameraIds((prev) =>
      prev.includes(cameraId) ? prev.filter((id) => id !== cameraId) : [...prev, cameraId]
    );
  };

  const handleUpdateCameraField = (cameraId: string, patch: Partial<TissueMonitoredCamera>) => {
    persistCameras(enrolledCameras.map((c) => (c.cameraId === cameraId ? { ...c, ...patch } : c)));
  };

  const handleRemoveEnrolledCamera = (cameraId: string) => {
    persistCameras(enrolledCameras.filter((c) => c.cameraId !== cameraId));
    setSelectedCameraIds((prev) => prev.filter((id) => id !== cameraId));
    if (editingCameraId === cameraId) {
      setEditingCameraId(null);
      setEditCamDraft(null);
    }
    setStagedFrames((prev) => {
      const next = { ...prev };
      if (next[cameraId]) {
        URL.revokeObjectURL(next[cameraId].objectUrl);
        delete next[cameraId];
      }
      return next;
    });
  };

  const handleDeleteCameraFromSystemList = (cameraId: string) => {
    const target = systemCameras.find((c) => c.id === cameraId);
    removeCameraFromSystemRegistry(cameraId);
    if (enrolledCameras.some((ec) => ec.cameraId === cameraId)) {
      handleRemoveEnrolledCamera(cameraId);
    }
    setRegistryRevision((r) => r + 1);
    toast.success(
      isKa
        ? `კამერა „${target?.name || cameraId}“ წაიშალა სისტემის სიიდან`
        : `Camera "${target?.name || cameraId}" removed from system list`
    );
  };

  const handleStartEditCamera = (cam: TissueMonitoredCamera) => {
    setEditingCameraId(cam.cameraId);
    setShowEditCamPassword(false);
    setEditCamDraft({
      cameraName: cam.cameraName || '',
      connectionMode: cam.connectionMode || (cam.nvrName ? 'NVR_CHANNEL' : 'DIRECT_IP'),
      nvrName: cam.nvrName || '',
      channel: String(cam.channel || 1),
      ipAddress: cam.ipAddress || '',
      port: String(cam.port || 554),
      username: cam.username || '',
      password: cam.password || '',
      sectorName: cam.sectorName || '',
      cropName: cam.cropName || ''
    });
  };

  const handleSaveEditCamera = (cameraId: string) => {
    if (!editCamDraft) return;
    const ipClean = editCamDraft.ipAddress.trim();
    if (!ipClean) {
      toast.warning(isKa ? 'მიუთითეთ კამერის ან NVR-ის IP მისამართი' : 'Please enter IP address');
      return;
    }
    const portNum = Math.max(1, Math.min(65535, Number(editCamDraft.port) || 554));
    const channelNum = Math.max(1, Number(editCamDraft.channel) || 1);
    const nvrClean = editCamDraft.connectionMode === 'NVR_CHANNEL' ? editCamDraft.nvrName.trim() || `NVR (${ipClean})` : undefined;
    const authPrefix = editCamDraft.username.trim()
      ? `${encodeURIComponent(editCamDraft.username.trim())}${editCamDraft.password ? ':****' : ''}@`
      : '';
    const rtspPreviewUrl =
      editCamDraft.connectionMode === 'NVR_CHANNEL'
        ? `rtsp://${authPrefix}${ipClean}:${portNum}/Streaming/Channels/${channelNum}01`
        : `rtsp://${authPrefix}${ipClean}:${portNum}/stream1`;

    const updatedName =
      editCamDraft.cameraName.trim() ||
      (nvrClean ? `${nvrClean} — CH-${String(channelNum).padStart(2, '0')}` : `Direct IP (${ipClean})`);

    handleUpdateCameraField(cameraId, {
      cameraName: updatedName,
      connectionMode: editCamDraft.connectionMode,
      nvrName: nvrClean,
      channel: channelNum,
      ipAddress: ipClean,
      port: portNum,
      username: editCamDraft.username.trim() || undefined,
      password: editCamDraft.password || undefined,
      streamUrl: rtspPreviewUrl,
      sectorName: editCamDraft.sectorName.trim() || (isKa ? 'სექტორი 1' : 'Sector 1'),
      cropName: editCamDraft.cropName.trim() || (isKa ? 'მოცვი (Blueberry)' : 'Blueberry')
    });

    updateCameraInSystemRegistry(cameraId, {
      name: updatedName,
      connectionMode: editCamDraft.connectionMode,
      nvrName: nvrClean,
      channel: channelNum,
      ipAddress: ipClean,
      rtspPort: portNum,
      username: editCamDraft.username.trim() || undefined,
      password: editCamDraft.password || undefined,
      streamUrl: rtspPreviewUrl,
      locationName: editCamDraft.sectorName.trim() || undefined
    });

    setRegistryRevision((r) => r + 1);
    setEditingCameraId(null);
    setEditCamDraft(null);
    toast.success(isKa ? `კამერა „${updatedName}“ განახლდა` : `Camera "${updatedName}" updated`);
  };

  const handleStageCameraFile = async (camera: TissueMonitoredCamera, file?: File) => {
    if (!file) return;
    try {
      const frame = await readFileAsTransientFrame(file, {
        cameraId: camera.cameraId,
        cameraName: camera.cameraName,
        sectorName: camera.sectorName
      });
      setStagedFrames((prev) => {
        if (prev[camera.cameraId]) URL.revokeObjectURL(prev[camera.cameraId].objectUrl);
        return { ...prev, [camera.cameraId]: frame };
      });
      if (!selectedCameraIds.includes(camera.cameraId)) {
        setSelectedCameraIds((prev) => [...prev, camera.cameraId]);
      }
      setAnalysisError(null);
      toast.success(
        isKa
          ? `კადრი დროებით ჩატვირთულია RAM-ში (${frame.sizeKb} KB) — ანალიზისთანავე წაიშლება`
          : `Frame staged in RAM (${frame.sizeKb} KB) — auto-deleted after analysis`
      );
    } catch {
      toast.error(isKa ? 'სურათის წაკითხვა ვერ მოხერხდა' : 'Failed to read image');
    }
  };

  const handleBatchFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    let targetCams = enrolledCameras.filter((c) => selectedCameraIds.includes(c.cameraId));
    if (targetCams.length === 0) {
      const defaultSector = sectors[0];
      const fallbackCam: TissueMonitoredCamera = {
        cameraId: `direct_cam_${Date.now().toString(36)}`,
        cameraName: isKa ? 'მაკრო-კამერა #1' : 'Macro Camera #1',
        sectorId: defaultSector?.id,
        sectorName: defaultSector?.name || (isKa ? 'სექტორი 1' : 'Sector 1'),
        cropName: defaultSector?.crop || (isKa ? 'მოცვი (Blueberry)' : 'Blueberry'),
        areaHa: defaultSector?.areaHa || 2.5,
        dailyCaptureEnabled: true,
        captureTime: '07:30',
        macroFocusMode: inferCurrentPhenologyStage() === 'dormancy_winter' ? 'winter_buds_stems' : 'close_up_leaf'
      };
      persistCameras([fallbackCam]);
      setSelectedCameraIds([fallbackCam.cameraId]);
      targetCams = [fallbackCam];
    }

    const updated: Record<string, StagedTransientFrame> = { ...stagedFrames };
    for (let i = 0; i < files.length; i++) {
      const cam = targetCams[i % targetCams.length];
      const key = i < targetCams.length ? cam.cameraId : `${cam.cameraId}_extra_${i}`;
      const frame = await readFileAsTransientFrame(files[i], {
        cameraId: key,
        cameraName: i < targetCams.length ? cam.cameraName : `${cam.cameraName} (${i + 1})`,
        sectorName: cam.sectorName
      });
      if (updated[key]) URL.revokeObjectURL(updated[key].objectUrl);
      updated[key] = frame;
    }
    setStagedFrames(updated);
    setAnalysisError(null);
    e.target.value = '';
  };

  const handleManualPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const secName = manualSectorName.trim() || sectors[0]?.name || (isKa ? 'სექტორი 1' : 'Sector 1');
    const added: StagedTransientFrame[] = [];
    for (let i = 0; i < Math.min(files.length, 4 - manualFrames.length); i++) {
      const frame = await readFileAsTransientFrame(files[i], {
        cameraId: `manual_photo_${Date.now()}_${i}`,
        cameraName: isKa ? `ატვირთული ფოტო #${manualFrames.length + i + 1}` : `Uploaded Photo #${manualFrames.length + i + 1}`,
        sectorName: secName
      });
      added.push(frame);
    }
    setManualFrames((prev) => [...prev, ...added].slice(0, 4));
    setAnalysisError(null);
    e.target.value = '';
  };

  const purgeAllStagedFrames = () => {
    setStagedFrames((prev) => {
      Object.values(prev).forEach((f) => {
        try {
          URL.revokeObjectURL(f.objectUrl);
        } catch {
          // ignore
        }
      });
      return {};
    });
  };

  const purgeAllManualFrames = () => {
    setManualFrames((prev) => {
      prev.forEach((f) => {
        try {
          URL.revokeObjectURL(f.objectUrl);
        } catch {
          // ignore
        }
      });
      return [];
    });
  };

  const activeCamerasForRun = useMemo(() => {
    const selected = enrolledCameras.filter((c) => selectedCameraIds.includes(c.cameraId));
    return selected.length > 0 ? selected : enrolledCameras.slice(0, 1);
  }, [enrolledCameras, selectedCameraIds]);

  const combinedSectorName = useMemo(() => {
    const names = Array.from(new Set(activeCamerasForRun.map((c) => c.sectorName).filter(Boolean)));
    if (names.length === 0) return sectors[0]?.name || (isKa ? 'ბაღის სექტორი' : 'Orchard Sector');
    return names.join(' + ');
  }, [activeCamerasForRun, sectors, isKa]);

  const combinedCropName = useMemo(() => {
    return activeCamerasForRun[0]?.cropName || sectors[0]?.crop || (isKa ? 'მოცვი (Blueberry)' : 'Blueberry');
  }, [activeCamerasForRun, sectors, isKa]);

  const combinedAreaHa = useMemo(() => {
    const sum = activeCamerasForRun.reduce((acc, c) => acc + (Number(c.areaHa) || 0), 0);
    return sum > 0 ? Number(sum.toFixed(2)) : sectors[0]?.areaHa || 2.5;
  }, [activeCamerasForRun, sectors]);

  const correlationPreview = useMemo(
    () =>
      buildTissueCorrelationContext({
        orgId: orgId || 'personal',
        sectorId: activeCamerasForRun[0]?.sectorId,
        sectorName: combinedSectorName,
        cropName: combinedCropName,
        areaHa: combinedAreaHa,
        plantAgeYears: cameraPlantAgeYears
          ? Number(cameraPlantAgeYears)
          : activeCamerasForRun[0]?.plantAgeYears ?? null,
        phenologyStage: cameraPhenologyStage,
        plantationFeatures,
        soilAnalysisResult,
        nutritionPlans,
        planExecutions,
        workAssignments,
        dailyLogs,
        harvestEvents,
        harvestEntries,
        installedDevices,
        historicalReports: reports
      }),
    [
      orgId,
      activeCamerasForRun,
      combinedSectorName,
      combinedCropName,
      combinedAreaHa,
      cameraPlantAgeYears,
      cameraPhenologyStage,
      plantationFeatures,
      soilAnalysisResult,
      nutritionPlans,
      planExecutions,
      workAssignments,
      dailyLogs,
      harvestEvents,
      harvestEntries,
      installedDevices,
      reports
    ]
  );

  const stagedList = Object.values(stagedFrames);

  // Unified runner supporting BOTH Integrated Camera Scan AND No-Camera Manual Guided Intake
  const executeAnalysisRun = async (mode: 'INTEGRATED_CAMERA' | 'MANUAL_UPLOAD_GUIDED') => {
    const activeFrames = mode === 'INTEGRATED_CAMERA' ? stagedList : manualFrames;
    if (activeFrames.length === 0) {
      toast.warning(
        isKa
          ? 'ატვირთეთ მინიმუმ 1 ფოტო (ფოთოლი, კვირტი, ღერო ან ყვავილი) ანალიზის დასაწყებად.'
          : 'Upload at least 1 close-up photo (leaf, bud, stem, or flower) to run analysis.'
      );
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    const totalBytesKb = activeFrames.reduce((acc, f) => acc + f.sizeKb, 0);

    try {
      const framesPayload: EphemeralCameraFrame[] = activeFrames.map((f) => ({
        cameraId: f.cameraId,
        cameraName: f.cameraName,
        sectorName: f.sectorName,
        base64Data: f.base64Data,
        mimeType: f.mimeType
      }));

      const context =
        mode === 'MANUAL_UPLOAD_GUIDED'
          ? buildTissueCorrelationContext({
              orgId: orgId || 'personal',
              sectorName: manualSectorName.trim() || combinedSectorName,
              cropName: manualCropName.trim() || combinedCropName,
              areaHa: Number(manualAreaHa) || combinedAreaHa,
              plantAgeYears: intake.plantAgeYears ?? null,
              phenologyStage: intake.phenologyStage,
              plantationFeatures,
              soilAnalysisResult,
              nutritionPlans,
              planExecutions,
              workAssignments,
              dailyLogs,
              harvestEvents,
              harvestEntries,
              installedDevices,
              historicalReports: reports,
              manualIntake: { ...intake, enabled: true }
            })
          : correlationPreview;

      const report = await runEphemeralPlantTissueAnalysis({
        frames: framesPayload,
        context,
        language: isKa ? 'ka' : 'en',
        captureSource: mode,
        sectorId: activeCamerasForRun[0]?.sectorId,
        currentUserId: currentUser?.id,
        currentUserName: currentUser?.name
      });

      const saved = await saveTissueReport(report);
      setReports((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      setSelectedReportId(saved.id);
      setGodAiSamplesCount(loadGodAiLearningSamples().length);

      if (mode === 'INTEGRATED_CAMERA') {
        const analyzedCamIds = new Set(activeFrames.map((f) => f.cameraId));
        persistCameras(
          enrolledCameras.map((c) =>
            analyzedCamIds.has(c.cameraId)
              ? {
                  ...c,
                  lastCapturedAt: saved.createdAt,
                  lastHealthScore: saved.healthScore,
                  lastTrend: saved.trendDirection
                }
              : c
          )
        );
      }

      setLastPurgeBanner(
        isKa
          ? `${activeFrames.length} ფოტო (${totalBytesKb} KB) მყისიერად წაიშალა RAM-იდან (0 KB შენახულია). შედეგი დაემატა God AI სწავლების ბაზას.`
          : `${activeFrames.length} frame(s) (${totalBytesKb} KB) purged from RAM (0 KB stored). Full dataset indexed for God AI learning.`
      );
      setReportVariantFilter('all');
      setActiveTab('report');

      if (saved.pruningAdvice?.shouldEmitNotification) {
        toast.info(
          isKa
            ? `გასხვლის შეტყობინება გაიგზავნა: ${getPruningLabel(saved.pruningAdvice.action, true)}`
            : `Pruning advisory alert sent: ${getPruningLabel(saved.pruningAdvice.action, false)}`
        );
      } else {
        toast.success(
          isKa
            ? 'ანალიზი (A + B' + (saved.variantC ? ' + C' : '') + ') დასრულებულია და ფოტოები წაიშალა'
            : 'Analysis complete and images auto-purged'
        );
      }
    } catch (err: any) {
      const msg = err?.message || (isKa ? 'ანალიზი ვერ შესრულდა' : 'Analysis failed');
      setAnalysisError(msg);
      toast.error(msg);
    } finally {
      // STRICT ZERO-STORAGE PURGE: Always clear transient RAM images even on error
      if (mode === 'INTEGRATED_CAMERA') {
        purgeAllStagedFrames();
      } else {
        purgeAllManualFrames();
      }
      setIsAnalyzing(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    await deleteTissueReport(orgId || 'personal', reportId);
    setReports((prev) => {
      const next = prev.filter((r) => r.id !== reportId);
      if (selectedReportId === reportId) {
        setSelectedReportId(next[0]?.id || null);
      }
      return next;
    });
    toast.success(isKa ? 'რეპორტი წაიშალა' : 'Report deleted');
  };

  const activeReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) || reports[0] || null,
    [reports, selectedReportId]
  );

  // Crisp, light-first theme tokens (high readability & low visual heaviness)
  const surface = isDark
    ? 'bg-[#0E1621] text-slate-100 border-slate-700'
    : 'bg-white text-slate-900 border-slate-200 shadow-2xl';
  const cardBg = isDark
    ? 'bg-[#142030] border-slate-700/80'
    : 'bg-slate-50 border-slate-200';
  const subCardBg = isDark
    ? 'bg-[#0F1926] border-slate-700/80'
    : 'bg-white border-slate-200';
  const mutedText = isDark ? 'text-slate-300/80' : 'text-slate-600';
  const inputCls = isDark
    ? 'h-9 px-3 py-1 text-[13px] leading-snug bg-slate-900 border-slate-600 text-slate-100 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none'
    : 'h-9 px-3 py-1 text-[13px] leading-snug bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none';
  const compactInputCls = isDark
    ? 'h-8 px-2 py-1 text-xs leading-snug bg-slate-900 border-slate-600 text-slate-100 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none'
    : 'h-8 px-2 py-1 text-xs leading-snug bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none';

  const renderTrendBadge = (trend: TissueTrendDirection, delta: number) => {
    if (trend === 'IMPROVING') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500">
          <TrendingUp className="w-3.5 h-3.5" />
          {isKa ? 'პროგრესი' : 'Progress'} ({delta >= 0 ? `+${delta}` : delta})
        </span>
      );
    }
    if (trend === 'REGRESSING') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-500">
          <TrendingDown className="w-3.5 h-3.5" />
          {isKa ? 'რეგრესი' : 'Regression'} ({delta})
        </span>
      );
    }
    if (trend === 'STABLE') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-500">
          <Minus className="w-3.5 h-3.5" />
          {isKa ? 'სტაბილური' : 'Stable'} ({delta >= 0 ? `+${delta}` : delta})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-500">
        <Sprout className="w-3.5 h-3.5" />
        {isKa ? 'ბაზისური სკანი' : 'Baseline Scan'}
      </span>
    );
  };

  const missingOrStaleCount = correlationPreview.moduleDigests.filter(
    (m) => m.freshness === 'MISSING' || m.freshness === 'STALE'
  ).length;

  const content = (
    <div className={`flex flex-col h-full w-full overflow-hidden rounded-xl border ${surface}`}>
      {/* HEADER — Title flex-1 min-w-0 + Prominent Top-Right Close (X) Button */}
      <div className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 flex-nowrap ${isDark ? 'border-slate-800 bg-[#0C1420]' : 'border-slate-200 bg-slate-50'}`}>
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${isDark ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
            <Leaf className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold tracking-tight truncate">
              {isKa ? 'AI მცენარის ქსოვილის და ფენოლოგიის ანალიზი (4-სეზონიანი)' : 'AI Plant Tissue & 4-Season Phenology Analysis'}
            </h2>
            <p className={`text-xs truncate ${mutedText}`}>
              {isKa
                ? 'ფოთოლი · ზამთრის კვირტები & ღეროები · გასხვლის გადაწყვეტილება · ყინვის ძაბრი · ვარიანტი A / B / C · 0 KB ფოტო'
                : 'Leaves · Dormant Buds & Stems · Pruning Alerts · Frost Yield Funnel · Separated A / B / C · 0 KB Storage'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded border ${isDark ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300' : 'bg-indigo-50 border-indigo-200 text-indigo-700'}`}>
            <Brain className="w-3.5 h-3.5" />
            God AI: {godAiSamplesCount}
          </span>
          <span className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded border ${isDark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
            <ShieldCheck className="w-3.5 h-3.5" />
            0 KB
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={isKa ? 'დახურვა' : 'Close'}
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isDark
                  ? 'border-slate-600 bg-slate-800 hover:bg-rose-500/20 hover:border-rose-400 text-slate-200 hover:text-rose-300'
                  : 'border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-700 hover:text-rose-600 shadow-xs'
              }`}
              title={isKa ? 'დახურვა (Esc)' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* 4-TAB NAVIGATION */}
      <div className={`px-5 border-b flex items-center justify-between gap-2 overflow-x-auto ${isDark ? 'border-slate-800 bg-[#0A111B]' : 'border-slate-200 bg-white'}`}>
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'cameras', icon: Camera, label: isKa ? `კამერები (${enrolledCameras.length})` : `Cameras (${enrolledCameras.length})` },
              {
                id: 'manual_intake',
                icon: ClipboardList,
                label: isKa ? 'კამერის გარეშე · ფოტო + გამოკითხვა' : 'No-Camera Upload & Intake'
              },
              { id: 'report', icon: Layers, label: isKa ? 'რეპორტი A / B / C და პროგნოზი' : 'Report A / B / C & Yield' },
              { id: 'history', icon: Database, label: isKa ? `ისტორია და Digest (${reports.length})` : `History & Digests (${reports.length})` }
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  active
                    ? isDark
                      ? 'border-emerald-400 text-emerald-300'
                      : 'border-emerald-600 text-emerald-700'
                    : `border-transparent ${mutedText} hover:text-emerald-500`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ZERO-STORAGE PURGE / ERROR BANNERS */}
      {lastPurgeBanner && (
        <div className={`mx-5 mt-3 px-3.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${isDark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {lastPurgeBanner}
          </span>
          <button onClick={() => setLastPurgeBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {analysisError && (
        <div className={`mx-5 mt-3 px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${isDark ? 'bg-rose-500/10 border-rose-500/30 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {analysisError}
          </span>
          <button onClick={() => setAnalysisError(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MAIN BODY */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* =============================================================== */}
        {/* TAB 1: INTEGRATED CAMERAS & 4-SEASON AUTO-SCAN                  */}
        {/* =============================================================== */}
        {activeTab === 'cameras' && (
          <>
            {/* Live 6-Module Digest & Provenance Bar */}
            <div className={`p-4 rounded-xl border ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                    {isKa ? 'პროგრამული მოდულების სტატუსი და თარიღები (ვარიანტი B-ს ბაზა)' : 'System Module Digests & Freshness (Variant B Source)'}
                  </div>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    {missingOrStaleCount > 0
                      ? isKa
                        ? `${missingOrStaleCount} მოდული აკლია ან მოძველებულია — სისტემა მკაფიოდ გამიჯნავს ვიზუალურ (A) და პროგრამულ (B) პასუხს, ან შეგიძლიათ შეავსოთ კითხვარი.`
                        : `${missingOrStaleCount} module(s) missing or stale — Variant A & B will be clearly separated, or switch to Guided Intake.`
                      : isKa
                        ? 'ყველა მოდული აქტუალურია — მზადაა მაღალი სიზუსტის (90%+) კომპლექსური პროგნოზისთვის.'
                        : 'All modules fresh — ready for 90%+ multi-pillar correlation.'}
                  </p>
                </div>
                {missingOrStaleCount > 0 && (
                  <button
                    onClick={() => setActiveTab('manual_intake')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${isDark ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/25' : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'}`}
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    {isKa ? 'შეავსე ნაკლული მონაცემები ხელით' : 'Fill Missing Info Manually'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {correlationPreview.moduleDigests.map((m) => {
                  const fm = getFreshnessMeta(m.freshness, isKa, isDark);
                  return (
                    <div key={m.moduleKey} className={`p-2.5 rounded-lg border ${subCardBg}`}>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[11px] font-semibold truncate">{isKa ? m.labelKa : m.labelEn}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums flex items-center gap-1 opacity-80">
                        <Calendar className="w-3 h-3 shrink-0" />
                        {formatGeorgianDate(m.lastRecordDate, isKa)}
                      </div>
                      <span className={`inline-block mt-1.5 px-1.5 py-0.5 text-[10px] font-semibold rounded border ${fm.cls}`}>
                        {fm.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Season / Phenology & Plant Age Bar + Batch Upload & Run */}
            <div className={`p-4 rounded-xl border ${cardBg} flex flex-wrap items-end justify-between gap-3`}>
              <div className="flex flex-wrap items-end gap-3 flex-1 min-w-[260px]">
                <div className="min-w-[210px] flex-1">
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    {isKa ? 'მიმდინარე ფენოფაზა (სეზონი)' : 'Phenology Stage (Season)'}
                  </label>
                  <select
                    value={cameraPhenologyStage}
                    onChange={(e) => setCameraPhenologyStage(e.target.value as PhenologySeasonStage)}
                    className={`w-full rounded-lg border ${inputCls}`}
                  >
                    {(
                      [
                        'auto_detect',
                        'dormancy_winter',
                        'bud_break_early_spring',
                        'flowering_frost_risk',
                        'fruit_set_summer',
                        'harvest_maturation',
                        'post_harvest_autumn'
                      ] as PhenologySeasonStage[]
                    ).map((st) => (
                      <option key={st} value={st}>
                        {getPhenologyLabel(st, isKa)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-32">
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    {isKa ? 'მცენარის ასაკი (წ.)' : 'Plant Age (yrs)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    placeholder={isKa ? 'მაგ. 5' : 'e.g. 5'}
                    value={cameraPlantAgeYears}
                    onChange={(e) => setCameraPlantAgeYears(e.target.value)}
                    className={`w-full rounded-lg border tabular-nums ${inputCls}`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={batchInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleBatchFileUpload}
                />
                <button
                  onClick={() => batchInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${isDark ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-100' : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'}`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {isKa ? `კადრების ჩატვირთვა (${stagedList.length})` : `Stage Frames (${stagedList.length})`}
                </button>

                <button
                  onClick={() => executeAnalysisRun('INTEGRATED_CAMERA')}
                  disabled={isAnalyzing || stagedList.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
                >
                  {isAnalyzing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  {isAnalyzing
                    ? isKa
                      ? 'მიმდინარეობს ანალიზი...'
                      : 'Analyzing...'
                    : isKa
                      ? 'გაუშვი ანალიზი (A + B)'
                      : 'Run Analysis (A + B)'}
                </button>
              </div>
            </div>

            {/* Staged RAM Preview Strip */}
            {stagedList.length > 0 && (
              <div className={`p-3.5 rounded-xl border ${isDark ? 'bg-amber-500/10 border-amber-500/30' : 'bg-amber-50 border-amber-200'}`}>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className={`text-xs font-semibold ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
                    {isKa
                      ? `RAM-ში დროებით ჩატვირთულია ${stagedList.length} კადრი — ანალიზის შემდეგ ავტომატურად წაიშლება`
                      : `${stagedList.length} transient frame(s) in RAM — auto-purged after analysis`}
                  </span>
                  <button
                    onClick={purgeAllStagedFrames}
                    className="text-xs font-semibold text-rose-500 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    {isKa ? 'გასუფთავება' : 'Clear'}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {stagedList.map((f) => (
                    <div key={f.cameraId} className={`rounded-lg overflow-hidden border ${subCardBg}`}>
                      <img src={f.objectUrl} alt={f.cameraName} className="w-full h-24 object-cover" />
                      <div className="p-2 text-[11px] flex items-center justify-between gap-1">
                        <span className="font-semibold truncate">{f.cameraName}</span>
                        <span className={`tabular-nums ${mutedText}`}>{f.sizeKb} KB</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* CAMERA SELECTOR (NVR -> CAMERA OR DIRECT IP) + ADD NEW CAMERA WITH IP / PORT / USER / PASSWORD */}
            <div className={`p-4 rounded-xl border space-y-3.5 ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Server className="w-4 h-4 text-emerald-600" />
                    {isKa
                      ? 'კამერის არჩევა სისტემიდან (NVR-ით ან პირდაპირი IP) / ახალი კამერის დამატება'
                      : 'Choose System Camera (by NVR or Direct IP) / Add New Camera'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    {isKa
                      ? 'აირჩიეთ NVR სახელი და შემდეგ კამერა, ან პირდაპირი IP კამერა NVR-ის გარეშე, აიყვანეთ ანალიზში და გაწერეთ გადაღების ტასკი.'
                      : 'Pick an NVR and camera channel, or select a direct IP camera without NVR, or add a new camera with IP, port, user & password.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddingMacroCam((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors ${
                    isAddingMacroCam
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-600'
                  }`}
                >
                  {isAddingMacroCam ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  {isAddingMacroCam
                    ? isKa
                      ? 'ფორმის დახურვა'
                      : 'Close Form'
                    : isKa
                      ? 'ახალი კამერის დამატება (IP / Port / User / Pass)'
                      : 'Add New Camera (IP / Port / Auth)'}
                </button>
              </div>

              {/* EXISTING SYSTEM CAMERA PICKER: REAL DATA ONLY + REMOVE FROM LIST + ENROLL */}
              <div className={`p-3.5 rounded-lg border space-y-2.5 ${subCardBg}`}>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                  <div className="md:col-span-3">
                    <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                      {isKa ? '1. NVR სახელი / კავშირის ტიპი' : '1. NVR Name / Source'}
                    </label>
                    <select
                      value={selectedNvrGroupId}
                      onChange={(e) => setSelectedNvrGroupId(e.target.value)}
                      className={`w-full rounded-lg border ${inputCls}`}
                    >
                      <option value="__ALL__">
                        {isKa
                          ? `ყველა რეალური კამერა (${systemCameras.length})`
                          : `All Real Cameras (${systemCameras.length})`}
                      </option>
                      {nvrGroups
                        .filter((g) => g.groupType === 'NVR')
                        .map((g) => (
                          <option key={g.groupId} value={g.groupId}>
                            NVR: {g.label} ({g.cameras.length})
                          </option>
                        ))}
                      <option value="__DIRECT__">
                        {isKa
                          ? `პირდაპირი IP კამერები (NVR გარეშე · ${nvrGroups.find((g) => g.groupId === '__DIRECT__')?.cameras.length || 0})`
                          : `Direct IP Cameras (No NVR · ${nvrGroups.find((g) => g.groupId === '__DIRECT__')?.cameras.length || 0})`}
                      </option>
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                      {isKa ? 'კამერის ძებნა (სახელი / IP)' : 'Search Camera (Name / IP)'}
                    </label>
                    <div className="relative">
                      <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${mutedText}`} />
                      <input
                        type="text"
                        value={cameraSearchQuery}
                        onChange={(e) => setCameraSearchQuery(e.target.value)}
                        placeholder={isKa ? 'ძებნა...' : 'Search...'}
                        className={`w-full pl-8 pr-2.5 rounded-lg border ${inputCls}`}
                      />
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                      {isKa ? '2. აირჩიეთ კამერა სიიდან' : '2. Choose Camera'}
                    </label>
                    <select
                      value={selectedPickerCameraId}
                      onChange={(e) => setSelectedPickerCameraId(e.target.value)}
                      disabled={pickerFilteredCameras.length === 0}
                      className={`w-full rounded-lg border ${inputCls}`}
                    >
                      {pickerFilteredCameras.length === 0 ? (
                        <option value="">
                          {isKa ? 'რეალური კამერა ჯერ არ არის დამატებული' : 'No real cameras added yet'}
                        </option>
                      ) : (
                        pickerFilteredCameras.map((c) => {
                          const already = enrolledCameras.some((ec) => ec.cameraId === c.id);
                          return (
                            <option key={c.id} value={c.id}>
                              {c.name} · {c.nvrName ? `NVR ${c.nvrName} CH-${c.channel}` : `IP ${c.ipAddress}:${c.rtspPort || 554}`}
                              {already ? (isKa ? ' ✓ [აყვანილია]' : ' ✓ [Enrolled]') : ''}
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>

                  <div className="md:col-span-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!selectedPickerCameraId}
                      onClick={() => {
                        const cam = pickerFilteredCameras.find((c) => c.id === selectedPickerCameraId);
                        if (cam) handleEnrollSystemCamera(cam);
                      }}
                      className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {isKa ? 'ანალიზში აყვანა' : 'Enroll'}
                    </button>
                    <button
                      type="button"
                      disabled={!selectedPickerCameraId}
                      onClick={() => {
                        if (selectedPickerCameraId) handleDeleteCameraFromSystemList(selectedPickerCameraId);
                      }}
                      title={isKa ? 'არჩეული კამერის წაშლა სისტემის სიიდან' : 'Remove selected camera from system list'}
                      className={`h-9 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-40 ${
                        isDark
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                          : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden xl:inline">{isKa ? 'წაშლა' : 'Remove'}</span>
                    </button>
                  </div>
                </div>

                {systemCameras.length === 0 && (
                  <div className={`text-[11px] px-3 py-2 rounded-lg border flex items-start gap-2 ${isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      {isKa
                        ? 'სისტემაში მხოლოდ რეალური კამერები ინახება (სატესტო/ყალბი IP-ები ამოღებულია). ბრაუზერი Cloud HTTPS-დან ლოკალურ 192.168.x.x ქსელს პირდაპირ ვერ ასკანერებს — დაამატეთ თქვენი რეალური კამერა/NVR ზემოთ ღილაკით (Bridge/VPN მისამართით) ან ატვირთეთ ფოტო „კამერის გარეშე“ ჩანართიდან.'
                        : 'Only real user-added cameras are shown (all mock IPs removed). Cloud HTTPS browsers cannot scan private 192.168.x.x LANs directly — add your real camera/NVR above (via local go2rtc bridge/VPN) or upload photos in the No-Camera tab.'}
                    </span>
                  </div>
                )}
              </div>

              {/* ADD NEW CAMERA FORM (DIRECT IP OR NVR CHANNEL + IP + PORT + USER + PASSWORD) */}
              {isAddingMacroCam && (
                <form onSubmit={handleAddCustomMacroCamera} className={`p-4 rounded-xl border space-y-3 ${subCardBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Wifi className="w-4 h-4 text-emerald-600" />
                      {isKa ? 'ახალი კამერის მიერთება (NVR არხი ან პირდაპირი IP კამერა)' : 'Add New Camera (Direct IP or NVR Channel)'}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNewCamConnMode('DIRECT_IP')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                          newCamConnMode === 'DIRECT_IP'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : `${cardBg} ${mutedText}`
                        }`}
                      >
                        {isKa ? 'პირდაპირი IP კამერა (NVR გარეშე)' : 'Direct IP (No NVR)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewCamConnMode('NVR_CHANNEL')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                          newCamConnMode === 'NVR_CHANNEL'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : `${cardBg} ${mutedText}`
                        }`}
                      >
                        {isKa ? 'NVR / DVR არხი' : 'NVR / DVR Channel'}
                      </button>
                    </div>
                  </div>

                  {/* Connection Credentials Row: IP, Port, Username, Password */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'IP მისამართი *' : 'IP Address *'}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="192.168.1.150"
                        value={newCamIp}
                        onChange={(e) => setNewCamIp(e.target.value)}
                        className={`w-full rounded-lg border font-mono ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'პორტის ნომერი (RTSP / HTTP) *' : 'Port Number *'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        placeholder="554"
                        value={newCamPort}
                        onChange={(e) => setNewCamPort(e.target.value)}
                        className={`w-full rounded-lg border font-mono tabular-nums ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'მომხმარებელი (User)' : 'Username'}
                      </label>
                      <input
                        type="text"
                        placeholder="admin"
                        value={newCamUsername}
                        onChange={(e) => setNewCamUsername(e.target.value)}
                        className={`w-full rounded-lg border ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'პაროლი (Password)' : 'Password'}
                      </label>
                      <div className="relative">
                        <input
                          type={showNewCamPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={newCamPassword}
                          onChange={(e) => setNewCamPassword(e.target.value)}
                          className={`w-full pr-8 rounded-lg border ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewCamPassword((v) => !v)}
                          className={`absolute right-2 top-1/2 -translate-y-1/2 ${mutedText}`}
                        >
                          {showNewCamPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* NVR Name & Channel (if NVR mode) + Camera Name & Sector */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {newCamConnMode === 'NVR_CHANNEL' && (
                      <>
                        <div>
                          <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                            {isKa ? 'NVR სახელი' : 'NVR Name'}
                          </label>
                          <input
                            type="text"
                            placeholder={isKa ? 'მაგ. Main Orchard NVR' : 'e.g. Main Orchard NVR'}
                            value={newCamNvrName}
                            onChange={(e) => setNewCamNvrName(e.target.value)}
                            className={`w-full rounded-lg border ${inputCls}`}
                          />
                        </div>
                        <div>
                          <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                            {isKa ? 'NVR არხის ნომერი (CH)' : 'NVR Channel #'}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={64}
                            value={newCamChannel}
                            onChange={(e) => setNewCamChannel(e.target.value)}
                            className={`w-full rounded-lg border tabular-nums ${inputCls}`}
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'კამერის დასახელება' : 'Camera Name'}
                      </label>
                      <input
                        type="text"
                        placeholder={isKa ? 'მაგ. სექტორი A — ფოთოლი/კვირტი' : 'e.g. Sector A Macro'}
                        value={newCamName}
                        onChange={(e) => setNewCamName(e.target.value)}
                        className={`w-full rounded-lg border ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'სექტორი' : 'Sector'}
                      </label>
                      <input
                        type="text"
                        placeholder={sectors[0]?.name || (isKa ? 'სექტორი 1' : 'Sector 1')}
                        value={newCamSector}
                        onChange={(e) => setNewCamSector(e.target.value)}
                        className={`w-full rounded-lg border ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'კულტურა' : 'Crop'}
                      </label>
                      <input
                        type="text"
                        placeholder={isKa ? 'მოცვი / ვაშლი / ვენახი' : 'Blueberry / Apple'}
                        value={newCamCrop}
                        onChange={(e) => setNewCamCrop(e.target.value)}
                        className={`w-full rounded-lg border ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                        {isKa ? 'მცენარის ასაკი (წ.)' : 'Plant Age (yrs)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        placeholder="5"
                        value={newCamAge}
                        onChange={(e) => setNewCamAge(e.target.value)}
                        className={`w-full rounded-lg border tabular-nums ${inputCls}`}
                      />
                    </div>
                  </div>

                  {/* Capture Schedule Configuration */}
                  <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-slate-200/70">
                    <div className="flex flex-wrap items-end gap-3">
                      <div>
                        <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                          {isKa ? 'გადაღების საათი' : 'Capture Time'}
                        </label>
                        <input
                          type="time"
                          value={newCamTime}
                          onChange={(e) => setNewCamTime(e.target.value)}
                          className={`rounded-lg border tabular-nums ${inputCls}`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                          {isKa ? 'გადაღების სიხშირე' : 'Frequency'}
                        </label>
                        <select
                          value={newCamFrequency}
                          onChange={(e) => setNewCamFrequency(e.target.value as any)}
                          className={`rounded-lg border ${inputCls}`}
                        >
                          <option value="daily">{isKa ? 'ყოველდღიური' : 'Daily'}</option>
                          <option value="every_3_days">{isKa ? '3 დღეში ერთხელ' : 'Every 3 Days'}</option>
                          <option value="weekly">{isKa ? 'კვირაში ერთხელ' : 'Weekly'}</option>
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {isKa ? 'კამერის დამატება და ანალიზში ჩართვა' : 'Save Camera & Enroll'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* ENROLLED CAMERAS LIST & CAPTURE TASK CONFIGURATION */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">
                  {isKa
                    ? `ანალიზის სისტემაში აყვანილი კამერები (${enrolledCameras.length})`
                    : `Enrolled Cameras & Capture Tasks (${enrolledCameras.length})`}
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  {isKa
                    ? 'მონიშნეთ ერთი ან რამდენიმე კამერა და დააკონფიგურირეთ ფოტოების გადაღების ტასკი'
                    : 'Select one or more cameras and configure capture schedules & focus mode'}
                </p>
              </div>
            </div>

            {enrolledCameras.length === 0 ? (
              <div className={`p-6 rounded-xl border text-center space-y-2.5 ${cardBg}`}>
                <Camera className={`w-8 h-8 mx-auto ${mutedText}`} />
                <div className="text-sm font-semibold">
                  {isKa ? 'ანალიზის სისტემაში კამერა ჯერ არ არის აყვანილი' : 'No Cameras Enrolled Yet'}
                </div>
                <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
                  {isKa
                    ? 'ზემოთ აირჩიეთ სისტემაში არსებული კამერა (NVR-ით ან პირდაპირი IP-ით), დაამატეთ ახალი კამერა IP/Port/User/Password-ით, ან გამოიყენეთ „კამერის გარეშე“ რეჟიმი.'
                    : 'Select an existing camera above (via NVR or Direct IP), add a new camera with IP/Port/User/Pass, or switch to No-Camera Guided Upload.'}
                </p>
                <button
                  onClick={() => setActiveTab('manual_intake')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  {isKa ? 'გადასვლა: ფოტოს ატვირთვა + გამოკითხვა' : 'Open No-Camera Upload & Guided Intake'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {enrolledCameras.map((cam) => {
                  const isSelected = selectedCameraIds.includes(cam.cameraId);
                  const hasFrame = Boolean(stagedFrames[cam.cameraId]);
                  const isEditingThis = editingCameraId === cam.cameraId && editCamDraft !== null;
                  return (
                    <div
                      key={cam.cameraId}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        isSelected
                          ? isDark
                            ? 'bg-emerald-500/10 border-emerald-500/40'
                            : 'bg-emerald-50/70 border-emerald-300'
                          : subCardBg
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleCameraSelect(cam.cameraId)}
                            className="mt-1 accent-emerald-600"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{cam.cameraName}</div>
                            <div className={`text-[11px] truncate ${mutedText}`}>
                              {cam.sectorName} · {cam.cropName} · {cam.areaHa || 2} ha
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleStartEditCamera(cam);
                                }}
                                title={isKa ? 'კამერის მონაცემების შეცვლა (IP / Port / NVR / User / Pass)' : 'Change camera IP / Port / NVR / Auth'}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                                  isDark
                                    ? 'bg-slate-800 border-slate-700 hover:border-emerald-400 text-slate-200'
                                    : 'bg-slate-100 border-slate-200 hover:border-emerald-400 hover:bg-emerald-50 text-slate-700'
                                }`}
                              >
                                {cam.nvrName
                                  ? `NVR: ${cam.nvrName} · CH-${cam.channel || 1}`
                                  : `Direct IP: ${cam.ipAddress || 'Unset'}:${cam.port || 554}`}
                                <Edit3 className="w-2.5 h-2.5 opacity-75" />
                              </button>
                              {cam.username && (
                                <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border ${isDark ? 'bg-sky-500/10 border-sky-500/30 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-700'}`}>
                                  <KeyRound className="w-2.5 h-2.5" />
                                  {cam.username}
                                </span>
                              )}
                            </div>
                          </div>
                        </label>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => (isEditingThis ? (setEditingCameraId(null), setEditCamDraft(null)) : handleStartEditCamera(cam))}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors ${
                              isEditingThis
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : isDark
                                  ? 'border-slate-600 text-slate-200 hover:bg-slate-800'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                            title={isKa ? 'კამერის შეცვლა' : 'Change Camera'}
                          >
                            <Edit3 className="w-3 h-3" />
                            {isKa ? 'შეცვლა' : 'Change'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveEnrolledCamera(cam.cameraId)}
                            className={`p-1 rounded hover:text-rose-500 ${mutedText}`}
                            title={isKa ? 'ამოღება ანალიზიდან' : 'Remove from analysis'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* INLINE CHANGE CAMERA EDITOR */}
                      {isEditingThis && editCamDraft && (
                        <div className={`mt-3 p-3 rounded-lg border space-y-2.5 ${cardBg}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold">
                              {isKa ? 'კამერის მონაცემების შეცვლა' : 'Change Camera Connection'}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditCamDraft({ ...editCamDraft, connectionMode: 'DIRECT_IP' })}
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                  editCamDraft.connectionMode === 'DIRECT_IP'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : `${subCardBg} ${mutedText}`
                                }`}
                              >
                                {isKa ? 'პირდაპირი IP' : 'Direct IP'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditCamDraft({ ...editCamDraft, connectionMode: 'NVR_CHANNEL' })}
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                  editCamDraft.connectionMode === 'NVR_CHANNEL'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : `${subCardBg} ${mutedText}`
                                }`}
                              >
                                NVR / DVR
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                {isKa ? 'IP მისამართი *' : 'IP Address *'}
                              </label>
                              <input
                                type="text"
                                value={editCamDraft.ipAddress}
                                onChange={(e) => setEditCamDraft({ ...editCamDraft, ipAddress: e.target.value })}
                                className={`w-full rounded-md border font-mono ${compactInputCls}`}
                              />
                            </div>
                            <div>
                              <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                {isKa ? 'პორტი' : 'Port'}
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={65535}
                                value={editCamDraft.port}
                                onChange={(e) => setEditCamDraft({ ...editCamDraft, port: e.target.value })}
                                className={`w-full rounded-md border font-mono tabular-nums ${compactInputCls}`}
                              />
                            </div>
                            <div>
                              <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                {isKa ? 'მომხმარებელი (User)' : 'Username'}
                              </label>
                              <input
                                type="text"
                                value={editCamDraft.username}
                                onChange={(e) => setEditCamDraft({ ...editCamDraft, username: e.target.value })}
                                className={`w-full rounded-md border ${compactInputCls}`}
                              />
                            </div>
                            <div>
                              <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                {isKa ? 'პაროლი (Password)' : 'Password'}
                              </label>
                              <div className="relative">
                                <input
                                  type={showEditCamPassword ? 'text' : 'password'}
                                  value={editCamDraft.password}
                                  onChange={(e) => setEditCamDraft({ ...editCamDraft, password: e.target.value })}
                                  className={`w-full pr-7 rounded-md border ${compactInputCls}`}
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowEditCamPassword((v) => !v)}
                                  className={`absolute right-2 top-1/2 -translate-y-1/2 ${mutedText}`}
                                >
                                  {showEditCamPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                </button>
                              </div>
                            </div>
                            {editCamDraft.connectionMode === 'NVR_CHANNEL' && (
                              <>
                                <div>
                                  <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                    {isKa ? 'NVR სახელი' : 'NVR Name'}
                                  </label>
                                  <input
                                    type="text"
                                    value={editCamDraft.nvrName}
                                    onChange={(e) => setEditCamDraft({ ...editCamDraft, nvrName: e.target.value })}
                                    className={`w-full rounded-md border ${compactInputCls}`}
                                  />
                                </div>
                                <div>
                                  <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                    {isKa ? 'არხი (CH)' : 'Channel #'}
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={64}
                                    value={editCamDraft.channel}
                                    onChange={(e) => setEditCamDraft({ ...editCamDraft, channel: e.target.value })}
                                    className={`w-full rounded-md border tabular-nums ${compactInputCls}`}
                                  />
                                </div>
                              </>
                            )}
                            <div>
                              <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                {isKa ? 'კამერის სახელი' : 'Camera Name'}
                              </label>
                              <input
                                type="text"
                                value={editCamDraft.cameraName}
                                onChange={(e) => setEditCamDraft({ ...editCamDraft, cameraName: e.target.value })}
                                className={`w-full rounded-md border ${compactInputCls}`}
                              />
                            </div>
                            <div>
                              <label className={`block text-[10px] font-semibold mb-0.5 ${mutedText}`}>
                                {isKa ? 'სექტორი' : 'Sector'}
                              </label>
                              <input
                                type="text"
                                value={editCamDraft.sectorName}
                                onChange={(e) => setEditCamDraft({ ...editCamDraft, sectorName: e.target.value })}
                                className={`w-full rounded-md border ${compactInputCls}`}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCameraId(null);
                                setEditCamDraft(null);
                              }}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${subCardBg} ${mutedText}`}
                            >
                              {isKa ? 'გაუქმება' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditCamera(cam.cameraId)}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
                            >
                              <Check className="w-3 h-3" />
                              {isKa ? 'შენახვა' : 'Save'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Capture Task Config Row */}
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        <select
                          value={cam.macroFocusMode}
                          onChange={(e) => handleUpdateCameraField(cam.cameraId, { macroFocusMode: e.target.value as any })}
                          className={`rounded-lg border ${compactInputCls}`}
                        >
                          <option value="close_up_leaf">{isKa ? 'ფოთლის მაკრო' : 'Close-Up Leaf'}</option>
                          <option value="winter_buds_stems">{isKa ? 'ზამთრის კვირტები & ღერო' : 'Winter Buds & Stems'}</option>
                          <option value="flowering_frost">{isKa ? 'ყვავილობა & ყინვა' : 'Flowering & Frost'}</option>
                          <option value="fruit_set">{isKa ? 'ნაყოფის ნასკვი' : 'Fruit Set'}</option>
                          <option value="canopy_cluster">{isKa ? 'ბუჩქის/ხის კრონი' : 'Full Canopy'}</option>
                        </select>
                        <select
                          value={cam.captureFrequency || 'daily'}
                          onChange={(e) => handleUpdateCameraField(cam.cameraId, { captureFrequency: e.target.value as any })}
                          className={`rounded-lg border ${compactInputCls}`}
                        >
                          <option value="daily">{isKa ? 'ყოველდღე' : 'Daily'}</option>
                          <option value="every_3_days">{isKa ? '3 დღეში' : 'Every 3d'}</option>
                          <option value="weekly">{isKa ? 'კვირაში' : 'Weekly'}</option>
                        </select>
                        <div className="flex items-center gap-1">
                          <Clock className={`w-3.5 h-3.5 shrink-0 ${mutedText}`} />
                          <input
                            type="time"
                            value={cam.captureTime}
                            onChange={(e) => handleUpdateCameraField(cam.cameraId, { captureTime: e.target.value })}
                            className={`rounded-lg border w-full tabular-nums ${compactInputCls}`}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            ref={(el) => {
                              fileInputRefs.current[cam.cameraId] = el;
                            }}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              handleStageCameraFile(cam, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                          <button
                            onClick={() => fileInputRefs.current[cam.cameraId]?.click()}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                              hasFrame
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : isDark
                                  ? 'bg-slate-800 border-slate-600 hover:bg-slate-700 text-slate-100'
                                  : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                            }`}
                          >
                            <Upload className="w-3 h-3" />
                            {hasFrame
                              ? isKa
                                ? 'კადრი მზადაა'
                                : 'Frame Ready'
                              : isKa
                                ? 'კადრის ატვირთვა'
                                : 'Upload Frame'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCameraField(cam.cameraId, {
                                dailyCaptureEnabled: !cam.dailyCaptureEnabled
                              })
                            }
                            className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors ${
                              cam.dailyCaptureEnabled
                                ? isDark
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : isDark
                                  ? 'bg-slate-800 border-slate-700 text-slate-400'
                                  : 'bg-slate-100 border-slate-200 text-slate-500'
                            }`}
                          >
                            {cam.dailyCaptureEnabled
                              ? isKa
                                ? 'ტასკი: ON'
                                : 'Task: ON'
                              : isKa
                                ? 'ტასკი: OFF'
                                : 'Task: OFF'}
                          </button>
                        </div>

                        {cam.lastHealthScore !== null && cam.lastHealthScore !== undefined && (
                          <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-600">
                            {cam.lastHealthScore}/100
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* =============================================================== */}
        {/* TAB 2: NO-CAMERA PHOTO UPLOAD + GUIDED AGRONOMY INTAKE (VAR C)  */}
        {/* =============================================================== */}
        {activeTab === 'manual_intake' && (
          <div className="space-y-4">
            <div className={`p-4 rounded-xl border ${isDark ? 'bg-indigo-500/10 border-indigo-500/30' : 'bg-indigo-50/80 border-indigo-200'}`}>
              <div className="flex items-start gap-3">
                <ClipboardList className={`w-5 h-5 shrink-0 mt-0.5 ${isDark ? 'text-indigo-300' : 'text-indigo-700'}`} />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold">
                    {isKa
                      ? 'კამერის გარეშე რეჟიმი — ფოტოების ატვირთვა და ინტერაქტიული აგრო-გამოკითხვა'
                      : 'No-Camera Mode — Photo Upload & Guided Agronomic Questionnaire'}
                  </h3>
                  <p className={`text-xs ${isDark ? 'text-indigo-200/80' : 'text-indigo-900/80'}`}>
                    {isKa
                      ? 'ატვირთეთ ფოთლის, ზამთრის კვირტების, ღეროს ან ყვავილების ფოტოები და შეავსეთ ის ინფორმაცია, რაც პროგრამაში ჯერ არ არის შეტანილი. სისტემა გამოიტანს ცალკე ვარიანტ C-ს თქვენს პასუხებზე დაყრდნობით (A და B-სთან ერთად) და სრულ მონაცემს გამოიყენებს God AI-ს სწავლებისთვის. ფოტოები ანალიზისთანავე წაიშლება (0 KB).'
                      : 'Upload close-up photos of leaves, dormant buds, stems, or blossoms and answer key diagnostic questions missing from the system. Generates a separate Variant C diagnosis alongside Variants A & B, feeds God AI training, and auto-purges photos immediately (0 KB).'}
                  </p>
                </div>
              </div>
            </div>

            {/* Step 1: Photo Upload Dropzone */}
            <div className={`p-4 rounded-xl border ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                    {isKa ? 'ნაბიჯი 1 · ფოტოების ატვირთვა (მაქს. 4 კადრი)' : 'Step 1 · Upload Plant Photos (Max 4)'}
                  </div>
                  <p className={`text-xs ${mutedText}`}>
                    {isKa
                      ? 'ფოთოლი, ზამთრის კვირტები, ღერო/ჭრილები, ყვავილები ან ნაყოფი — ფოტოები რჩება მხოლოდ RAM-ში'
                      : 'Leaves, winter buds, stems/cuts, flowers, or fruit — RAM-only, deleted right after analysis'}
                  </p>
                </div>
                <div>
                  <input
                    ref={manualPhotoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleManualPhotoUpload}
                  />
                  <button
                    onClick={() => manualPhotoInputRef.current?.click()}
                    disabled={manualFrames.length >= 4}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {isKa ? `ფოტოების არჩევა (${manualFrames.length}/4)` : `Choose Photos (${manualFrames.length}/4)`}
                  </button>
                </div>
              </div>

              {manualFrames.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {manualFrames.map((f, idx) => (
                    <div key={f.cameraId} className={`relative rounded-lg overflow-hidden border ${subCardBg}`}>
                      <img src={f.objectUrl} alt={f.fileName} className="w-full h-28 object-cover" />
                      <button
                        onClick={() => {
                          URL.revokeObjectURL(f.objectUrl);
                          setManualFrames((prev) => prev.filter((_, i) => i !== idx));
                        }}
                        className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white hover:bg-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                      <div className="p-2 text-[11px] flex items-center justify-between gap-1">
                        <span className="truncate font-medium">{f.fileName}</span>
                        <span className={`tabular-nums ${mutedText}`}>{f.sizeKb} KB</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 2: Guided Agronomic Questionnaire */}
            <div className={`p-4 rounded-xl border space-y-4 ${cardBg}`}>
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-500">
                {isKa ? 'ნაბიჯი 2 · სადიაგნოსტიკო გამოკითხვა (შეავსეთ რაც იცით)' : 'Step 2 · Guided Diagnostic Intake (Fill What You Know)'}
              </div>

              {/* Row 1: Orchard Basics & Phenology */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    {isKa ? 'სექტორი / ბაღი' : 'Sector / Orchard'}
                  </label>
                  <input
                    type="text"
                    value={manualSectorName}
                    onChange={(e) => setManualSectorName(e.target.value)}
                    placeholder={isKa ? 'მაგ. სექტორი A' : 'e.g. Sector A'}
                    className={`w-full px-3 py-2 text-xs rounded-lg border ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    {isKa ? 'კულტურა / ჯიში' : 'Crop / Variety'}
                  </label>
                  <input
                    type="text"
                    value={manualCropName}
                    onChange={(e) => setManualCropName(e.target.value)}
                    placeholder={isKa ? 'მაგ. ლურჯი მოცვი (Duke)' : 'e.g. Blueberry (Duke)'}
                    className={`w-full px-3 py-2 text-xs rounded-lg border ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    {isKa ? 'ფართობი (ჰა)' : 'Area (ha)'}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={manualAreaHa}
                    onChange={(e) => setManualAreaHa(e.target.value)}
                    className={`w-full px-3 py-2 text-xs rounded-lg border tabular-nums ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    {isKa ? 'მცენარის ასაკი (წელი) *გასხვლისთვის' : 'Plant Age (yrs) *for Pruning'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={intake.plantAgeYears ?? ''}
                    onChange={(e) =>
                      setIntake((p) => ({ ...p, plantAgeYears: e.target.value ? Number(e.target.value) : null }))
                    }
                    placeholder={isKa ? 'მაგ. 6' : 'e.g. 6'}
                    className={`w-full px-3 py-2 text-xs rounded-lg border tabular-nums ${inputCls}`}
                  />
                </div>
              </div>

              {/* Row 2: Phenology + Bud Count */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    {isKa ? 'რა ფაზაშია მცენარე?' : 'Current Phenology Stage'}
                  </label>
                  <select
                    value={intake.phenologyStage}
                    onChange={(e) => setIntake((p) => ({ ...p, phenologyStage: e.target.value as PhenologySeasonStage }))}
                    className={`w-full px-3 py-2 text-xs rounded-lg border ${inputCls}`}
                  >
                    {(
                      [
                        'dormancy_winter',
                        'bud_break_early_spring',
                        'flowering_frost_risk',
                        'fruit_set_summer',
                        'harvest_maturation',
                        'post_harvest_autumn',
                        'auto_detect'
                      ] as PhenologySeasonStage[]
                    ).map((st) => (
                      <option key={st} value={st}>
                        {getPhenologyLabel(st, isKa)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={`p-3 rounded-lg border ${subCardBg}`}>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={intake.knowsBudCount}
                      onChange={(e) => setIntake((p) => ({ ...p, knowsBudCount: e.target.checked }))}
                      className="accent-emerald-600"
                    />
                    {isKa ? 'ვიცი კვირტების საშუალო რაოდენობა (1 ნერგზე)' : 'I know approximate bud count per plant'}
                  </label>
                  {intake.knowsBudCount && (
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <input
                        type="number"
                        min={0}
                        placeholder={isKa ? 'გასხვლამდე კვირტი' : 'Pre-pruning buds'}
                        value={intake.prePruningBudsPerPlant ?? ''}
                        onChange={(e) =>
                          setIntake((p) => ({
                            ...p,
                            prePruningBudsPerPlant: e.target.value ? Number(e.target.value) : null
                          }))
                        }
                        className={`px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                      />
                      <input
                        type="number"
                        min={0}
                        placeholder={isKa ? 'გასხვლის შემდეგ' : 'Post-pruning buds'}
                        value={intake.postPruningBudsPerPlant ?? ''}
                        onChange={(e) =>
                          setIntake((p) => ({
                            ...p,
                            postPruningBudsPerPlant: e.target.value ? Number(e.target.value) : null
                          }))
                        }
                        className={`px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Row 3: Pruning & Soil */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className={`p-3 rounded-lg border space-y-2 ${subCardBg}`}>
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5 text-amber-500" />
                    {isKa ? 'როდის და როგორ ჩატარდა ბოლო გასხვლა?' : 'Last Pruning Date & Type'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={intake.lastPruningDate || ''}
                      onChange={(e) => setIntake((p) => ({ ...p, lastPruningDate: e.target.value }))}
                      className={`px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                    />
                    <select
                      value={intake.lastPruningType || 'unknown'}
                      onChange={(e) => setIntake((p) => ({ ...p, lastPruningType: e.target.value as any }))}
                      className={`px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                    >
                      <option value="unknown">{isKa ? 'უცნობია' : 'Unknown'}</option>
                      <option value="none">{isKa ? 'არ გაუსხლავს' : 'Not Pruned'}</option>
                      <option value="light">{isKa ? 'მსუბუქი / სანიტარული' : 'Light / Sanitary'}</option>
                      <option value="half_thinning">{isKa ? 'ნახევრად გამოხშირვა' : 'Half Thinning'}</option>
                      <option value="heavy_cut">{isKa ? 'მძიმე გასხვლა / გადაჭრა' : 'Heavy Cut'}</option>
                    </select>
                  </div>
                </div>

                <div className={`p-3 rounded-lg border space-y-2 ${subCardBg}`}>
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-emerald-500" />
                    {isKa ? 'ნიადაგის ანალიზი (თუ გაქვთ)' : 'Soil Analysis (If Available)'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={intake.soilAnalysisDate || ''}
                      onChange={(e) => setIntake((p) => ({ ...p, soilAnalysisDate: e.target.value }))}
                      className={`px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="3"
                      max="10"
                      placeholder="pH (მაგ. 4.8)"
                      value={intake.soilPh ?? ''}
                      onChange={(e) =>
                        setIntake((p) => ({ ...p, soilPh: e.target.value ? Number(e.target.value) : null }))
                      }
                      className={`px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder={isKa ? 'ძირითადი შედეგი (მაგ. Fe დაბალი, EC 0.9)' : 'Key lab notes (e.g. low Fe, EC 0.9)'}
                    value={intake.soilNotes || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, soilNotes: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                  />
                </div>
              </div>

              {/* Row 4: Nutrition & Treatments */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className={`p-3 rounded-lg border space-y-2 ${subCardBg}`}>
                  <div className="text-xs font-bold">{isKa ? 'ბოლო კვება / სასუქი' : 'Last Nutrition / Fertilization'}</div>
                  <input
                    type="date"
                    value={intake.lastNutritionDate || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, lastNutritionDate: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                  />
                  <input
                    type="text"
                    placeholder={isKa ? 'მაგ. NPK 12-6-24 + რკინის ხელატი' : 'e.g. NPK 12-6-24 + Fe chelate'}
                    value={intake.nutritionNotes || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, nutritionNotes: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                  />
                </div>

                <div className={`p-3 rounded-lg border space-y-2 ${subCardBg}`}>
                  <div className="text-xs font-bold">{isKa ? 'ბოლო მკურნალობა / წამლობა' : 'Last Treatment / Spraying'}</div>
                  <input
                    type="date"
                    value={intake.lastTreatmentDate || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, lastTreatmentDate: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                  />
                  <input
                    type="text"
                    placeholder={isKa ? 'მაგ. სპილენძის ფუნგიციდი / ბორდოს ნარევი' : 'e.g. Copper fungicide / Bordeaux mix'}
                    value={intake.treatmentNotes || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, treatmentNotes: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                  />
                </div>
              </div>

              {/* Row 5: Weather, Frost & Manual Sensor */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className={`p-3 rounded-lg border space-y-2 ${subCardBg}`}>
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <CloudSnow className="w-3.5 h-3.5 text-sky-500" />
                    {isKa ? 'ამინდი და გაზაფხულის/ზამთრის ყინვა' : 'Weather & Frost Statistics'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.5"
                      placeholder={isKa ? 'მინ. ტემპ. (°C)' : 'Min Temp (°C)'}
                      value={intake.minFrostTempC ?? ''}
                      onChange={(e) =>
                        setIntake((p) => ({ ...p, minFrostTempC: e.target.value !== '' ? Number(e.target.value) : null }))
                      }
                      className={`px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      placeholder={isKa ? 'მოყინული % (თუ იცით)' : 'Frost Loss %'}
                      value={intake.estimatedFrostLossPct ?? ''}
                      onChange={(e) =>
                        setIntake((p) => ({
                          ...p,
                          estimatedFrostLossPct: e.target.value !== '' ? Number(e.target.value) : null
                        }))
                      }
                      className={`px-2.5 py-1.5 text-xs rounded border tabular-nums ${inputCls}`}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder={isKa ? 'ამინდის აღწერა (გვალვა, წვიმა, წაყინვა)' : 'Weather summary (drought, rain, frost)'}
                    value={intake.weatherSummary || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, weatherSummary: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                  />
                </div>

                <div className={`p-3 rounded-lg border space-y-2 ${subCardBg}`}>
                  <div className="text-xs font-bold">{isKa ? 'ხელის საზომი / ფერმერის შენიშვნა' : 'Handheld Meter / Grower Observations'}</div>
                  <input
                    type="text"
                    placeholder={isKa ? 'ტენიანობა / EC / pH საზომით (თუ გაზომეთ)' : 'Manual sensor readings (moisture/EC/pH)'}
                    value={intake.manualSensorNotes || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, manualSensorNotes: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border ${inputCls}`}
                  />
                  <textarea
                    rows={2}
                    placeholder={isKa ? 'დამატებითი დაკვირვება (მავნებლები, ყლორტების ზრდა...)' : 'Additional observations...'}
                    value={intake.farmerObservations || ''}
                    onChange={(e) => setIntake((p) => ({ ...p, farmerObservations: e.target.value }))}
                    className={`w-full px-2.5 py-1.5 text-xs rounded border resize-none ${inputCls}`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/20">
                <div className={`text-xs flex items-center gap-1.5 ${mutedText}`}>
                  <Brain className="w-4 h-4 text-indigo-500 shrink-0" />
                  {isKa
                    ? 'სრული ინფორმაცია გამოიტანს ცალკე ვარიანტ C-ს და ჩაემატება God AI სწავლების ბაზაში.'
                    : 'Generates separate Variant C output and feeds God AI learning index.'}
                </div>
                <button
                  onClick={() => executeAnalysisRun('MANUAL_UPLOAD_GUIDED')}
                  disabled={isAnalyzing || manualFrames.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors"
                >
                  {isAnalyzing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  {isAnalyzing
                    ? isKa
                      ? 'ანალიზი მიმდინარეობს...'
                      : 'Running A + B + C...'
                    : isKa
                      ? 'გაუშვი ანალიზი (A + B + C) და ასწავლე God AI-ს'
                      : 'Run Analysis (A + B + C) & Train God AI'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 3: SEPARATED A / B / C REPORT, PRUNING & YIELD FUNNEL       */}
        {/* =============================================================== */}
        {activeTab === 'report' && (
          <>
            {!activeReport ? (
              <div className={`p-8 rounded-xl border text-center space-y-2 ${cardBg}`}>
                <Leaf className={`w-9 h-9 mx-auto ${mutedText}`} />
                <div className="text-sm font-bold">
                  {isKa ? 'ანალიზის რეპორტი ჯერ არ არის შექმნილი' : 'No Analysis Report Yet'}
                </div>
                <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
                  {isKa
                    ? 'გამოიყენეთ კამერების ჩანართი ან „კამერის გარეშე“ ფოტოს ატვირთვა და გამოკითხვა პირველი 4-სეზონიანი დიაგნოზის მისაღებად.'
                    : 'Use the Cameras tab or No-Camera Upload & Guided Intake to run your first 4-season analysis.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* 4-COLUMN EXECUTIVE KPI STRIP */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className={`p-3.5 rounded-xl border ${subCardBg}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
                      {isKa ? 'მცენარის ინდექსი' : 'Health Score'}
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-extrabold tabular-nums">{activeReport.healthScore}</span>
                      <span className={`text-xs ${mutedText}`}>/ 100</span>
                    </div>
                    <div className="mt-1">{renderTrendBadge(activeReport.trendDirection, activeReport.trendDeltaScore)}</div>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${subCardBg}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
                      {isKa ? 'მოსავლის პროგნოზი' : 'Yield Forecast'}
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-2xl font-extrabold tabular-nums text-emerald-500">
                        {activeReport.yieldPrediction.estimatedYieldKgPerHa.toLocaleString()}
                      </span>
                      <span className={`text-xs ${mutedText}`}>kg/ha</span>
                    </div>
                    <div className={`mt-1 text-[11px] tabular-nums ${mutedText}`}>
                      {isKa ? 'ჯამი:' : 'Total:'}{' '}
                      <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                        {activeReport.yieldPrediction.estimatedTotalTons} t
                      </strong>{' '}
                      ({activeReport.areaHa} ha)
                    </div>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${subCardBg}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
                      {isKa ? 'გასხვლის გადაწყვეტილება' : 'Pruning Decision'}
                    </div>
                    <div className="mt-1 text-sm font-bold leading-snug text-amber-500">
                      {getPruningLabel(activeReport.pruningAdvice?.action, isKa)}
                    </div>
                    <div className={`mt-1 text-[11px] ${mutedText}`}>
                      {activeReport.pruningAdvice?.plantAgeContext ||
                        getPhenologyLabel(activeReport.budFrostFunnel?.detectedPhenologyStage || 'fruit_set_summer', isKa)}
                    </div>
                  </div>

                  <div className={`p-3.5 rounded-xl border ${subCardBg}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
                      {isKa ? 'სიზუსტე და სტატუსი' : 'Confidence & Purge'}
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-extrabold tabular-nums text-sky-500">
                        {activeReport.yieldPrediction.confidencePct}%
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-500">0 KB</span>
                    </div>
                    <div className={`mt-1 text-[11px] truncate ${mutedText}`}>
                      {activeReport.fedToGodAiTraining
                        ? isKa
                          ? 'ჩაიწერა God AI სწავლებაში'
                          : 'Fed to God AI Training'
                        : activeReport.analysisDate}
                    </div>
                  </div>
                </div>

                {/* PRUNING ADVISORY ALERT BANNER */}
                {activeReport.pruningAdvice && activeReport.pruningAdvice.action !== 'NO_PRUNING_NEEDED' && (
                  <div
                    className={`p-4 rounded-xl border flex flex-wrap items-start justify-between gap-3 ${
                      activeReport.pruningAdvice.urgency === 'HIGH'
                        ? isDark
                          ? 'bg-amber-500/15 border-amber-500/40'
                          : 'bg-amber-50 border-amber-300'
                        : cardBg
                    }`}
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-[240px]">
                      <Scissors className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wide text-amber-500">
                            {getPruningLabel(activeReport.pruningAdvice.action, isKa)}
                          </span>
                          {activeReport.pruningAdvice.shouldEmitNotification && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-500">
                              <BellRing className="w-3 h-3" />
                              {isKa ? 'შეტყობინება გაიგზავნა' : 'Alert Sent'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed">{activeReport.pruningAdvice.rationale}</p>
                        <p className={`text-[11px] ${mutedText}`}>
                          {activeReport.pruningAdvice.plantAgeContext} ·{' '}
                          {isKa
                            ? `სამიზნე კვირტების შენარჩუნება: ~${activeReport.pruningAdvice.targetBudRetentionPct}%`
                            : `Target bud retention: ~${activeReport.pruningAdvice.targetBudRetentionPct}%`}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* DISCREPANCY ALERTS (VISUAL vs MISSING/STALE LOGS) */}
                {activeReport.variantB?.discrepancies && activeReport.variantB.discrepancies.length > 0 && (
                  <div className={`p-4 rounded-xl border space-y-2.5 ${isDark ? 'bg-rose-500/10 border-rose-500/35' : 'bg-rose-50 border-rose-200'}`}>
                    <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-rose-500">
                      <AlertTriangle className="w-4 h-4" />
                      {isKa
                        ? `აღმოჩენილია შეუსაბამობა ფოტოსა და პროგრამის ჟურნალს შორის (${activeReport.variantB.discrepancies.length})`
                        : `Visual vs System Log Discrepancy Detected (${activeReport.variantB.discrepancies.length})`}
                    </div>
                    {activeReport.variantB.discrepancies.map((d) => (
                      <div key={d.id} className={`p-3 rounded-lg border text-xs space-y-1 ${subCardBg}`}>
                        <div className="font-bold">{d.title}</div>
                        <div className={mutedText}>
                          <strong>{isKa ? 'ფოტოზე ჩანს:' : 'Visual:'}</strong> {d.visualEvidence}
                        </div>
                        <div className={mutedText}>
                          <strong>{isKa ? 'სისტემის ჩანაწერი:' : 'System Log:'}</strong> {d.systemRecordState}
                        </div>
                        <div className="text-emerald-500 font-semibold">
                          → {d.recommendedUserAction}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 4-STAGE BUD -> PRUNING -> SPRING FROST -> SURVIVING YIELD FUNNEL */}
                {activeReport.budFrostFunnel && (
                  <div className={`p-4 rounded-xl border ${cardBg}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="text-xs font-bold uppercase tracking-wider text-sky-500">
                        {isKa ? '4-სეზონიანი კვირტების, გასხვლისა და ყინვის ძაბრი' : '4-Season Bud → Pruning → Spring Frost Yield Funnel'}
                      </div>
                      <span className={`text-xs font-semibold ${mutedText}`}>
                        {getPhenologyLabel(activeReport.budFrostFunnel.detectedPhenologyStage, isKa)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div className={`p-3 rounded-lg border ${subCardBg}`}>
                        <div className={`text-[11px] ${mutedText}`}>{isKa ? 'შემოდგომის კვირტები' : 'Autumn Baseline Buds'}</div>
                        <div className="text-lg font-extrabold tabular-nums mt-0.5">
                          {activeReport.budFrostFunnel.estimatedAutumnBudsPerPlant ?? '—'}
                        </div>
                      </div>
                      <div className={`p-3 rounded-lg border ${subCardBg}`}>
                        <div className={`text-[11px] ${mutedText}`}>{isKa ? 'გასხვლის შემდეგ დარჩა' : 'Post-Pruning Buds'}</div>
                        <div className="text-lg font-extrabold tabular-nums mt-0.5 text-amber-500">
                          {activeReport.budFrostFunnel.postPruningRemainingBudsPerPlant ?? '—'}
                        </div>
                      </div>
                      <div className={`p-3 rounded-lg border ${subCardBg}`}>
                        <div className={`text-[11px] ${mutedText}`}>{isKa ? 'გაზაფხულის ყინვის დანაკარგი' : 'Spring Frost Loss'}</div>
                        <div className="text-lg font-extrabold tabular-nums mt-0.5 text-rose-500">
                          {activeReport.budFrostFunnel.estimatedSpringFrostLossPct}%
                        </div>
                      </div>
                      <div className={`p-3 rounded-lg border ${subCardBg}`}>
                        <div className={`text-[11px] ${mutedText}`}>{isKa ? 'მერქნის/ღეროს ინდექსი' : 'Stem & Wood Score'}</div>
                        <div className="text-lg font-extrabold tabular-nums mt-0.5 text-emerald-500">
                          {activeReport.budFrostFunnel.stemAndWoodHealthScore}/100
                        </div>
                      </div>
                    </div>
                    <div className={`mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs ${mutedText}`}>
                      <div>
                        <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                          {isKa ? 'კვირტები და ღეროები:' : 'Buds & Stems:'}
                        </strong>{' '}
                        {activeReport.budFrostFunnel.budDensityAssessment}
                      </div>
                      <div>
                        <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                          {isKa ? 'ყინვის გავლენა:' : 'Frost Impact:'}
                        </strong>{' '}
                        {activeReport.budFrostFunnel.frostImpactSummary}
                      </div>
                    </div>
                  </div>
                )}

                {/* SEPARATED VARIANTS A / B / C FILTER */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider">
                    {isKa ? 'გამიჯნული დასკვნები (ვარიანტი A / B / C)' : 'Separated Diagnostic Outputs (A / B / C)'}
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: isKa ? 'ყველა' : 'All' },
                        { id: 'A', label: isKa ? 'A · მხოლოდ ფოტო' : 'A · Vision Only' },
                        { id: 'B', label: isKa ? 'B · პროგრამა + თარიღები' : 'B · System + Dates' },
                        ...(activeReport.variantC?.intakeUsed
                          ? [{ id: 'C' as const, label: isKa ? 'C · ხელით შევსებული' : 'C · Manual Intake' }]
                          : [])
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.id}
                        onClick={() => setReportVariantFilter(btn.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          reportVariantFilter === btn.id
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : `${subCardBg} ${mutedText} hover:text-emerald-500`
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* VARIANT A: PURE VISION GROUND TRUTH */}
                {activeReport.variantA && (reportVariantFilter === 'all' || reportVariantFilter === 'A') && (
                  <div className={`p-4 rounded-xl border space-y-2.5 ${subCardBg}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Eye className="w-4 h-4 text-sky-500" />
                        <span className="text-xs font-extrabold uppercase tracking-wider text-sky-500">
                          {isKa ? 'ვარიანტი A · მხოლოდ მცენარის ვიზუალური ანალიზი (ლოგების გარეშე)' : 'Variant A · Pure Visual Analysis (Zero Log Bias)'}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-bold">
                        {activeReport.variantA.visualHealthScore}/100 · {activeReport.variantA.confidencePct}%
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed">{activeReport.variantA.visualOnlyDiagnosis}</p>
                    {activeReport.variantA.visibleStructuralSigns.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activeReport.variantA.visibleStructuralSigns.map((sign, i) => (
                          <span key={i} className={`text-[11px] px-2 py-0.5 rounded border ${cardBg}`}>
                            {sign}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className={`text-[11px] ${mutedText}`}>
                      {isKa ? 'მხოლოდ ფოტოზე დაფუძნებული მოსავლის დიაპაზონი:' : 'Vision-only yield range:'}{' '}
                      <strong className="tabular-nums">{activeReport.variantA.visualOnlyYieldRangeKgPerHa}</strong>
                    </div>
                  </div>
                )}

                {/* VARIANT B: VISION + SYSTEM MODULE DIGESTS & DATE PROVENANCE LEDGER */}
                {activeReport.variantB && (reportVariantFilter === 'all' || reportVariantFilter === 'B') && (
                  <div className={`p-4 rounded-xl border space-y-3 ${subCardBg}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Cpu className="w-4 h-4 text-emerald-500" />
                        <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-500">
                          {isKa
                            ? 'ვარიანტი B · ვიზუალური + პროგრამული მონაცემები (თარიღების პასპორტით)'
                            : 'Variant B · Vision + System Records (Date-Stamped Provenance)'}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-bold">
                        {activeReport.variantB.correlatedHealthScore}/100 · {activeReport.variantB.confidencePct}%
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed">{activeReport.variantB.correlatedDiagnosis}</p>

                    {/* EXACT DATE-STAMPED PROVENANCE TABLE */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                            <th className="py-1.5 pr-3 font-semibold">{isKa ? 'მოდული' : 'Module'}</th>
                            <th className="py-1.5 pr-3 font-semibold">{isKa ? 'ბოლო თარიღი' : 'Last Date'}</th>
                            <th className="py-1.5 pr-3 font-semibold">{isKa ? 'სტატუსი' : 'Status'}</th>
                            <th className="py-1.5 font-semibold">{isKa ? 'გათვალისწინებული შეჯამება (Digest)' : 'Digest Included'}</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-200/70'}`}>
                          {activeReport.variantB.dataProvenanceLedger.map((row) => {
                            const fm = getFreshnessMeta(row.freshness, isKa, isDark);
                            return (
                              <tr key={row.moduleKey}>
                                <td className="py-2 pr-3 font-semibold whitespace-nowrap">{isKa ? row.labelKa : row.labelEn}</td>
                                <td className="py-2 pr-3 font-mono tabular-nums whitespace-nowrap">
                                  {formatGeorgianDate(row.lastRecordDate, isKa)}
                                </td>
                                <td className="py-2 pr-3 whitespace-nowrap">
                                  <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${fm.cls}`}>
                                    {fm.label}
                                  </span>
                                </td>
                                <td className={`py-2 ${mutedText}`}>{row.digestSummary}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className={`text-[11px] pt-1 ${mutedText}`}>
                      {activeReport.yieldPrediction.confidenceExplanation}
                    </div>
                  </div>
                )}

                {/* VARIANT C: SEPARATE USER-PROVIDED MANUAL INTAKE OUTPUT */}
                {activeReport.variantC?.intakeUsed && (reportVariantFilter === 'all' || reportVariantFilter === 'C') && (
                  <div className={`p-4 rounded-xl border space-y-2.5 ${isDark ? 'bg-indigo-500/10 border-indigo-500/35' : 'bg-indigo-50/70 border-indigo-200'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-indigo-500" />
                        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-500">
                          {isKa
                            ? 'ვარიანტი C · მომხმარებლის ხელით შევსებულ კითხვარზე დაფუძნებული დასკვნა'
                            : 'Variant C · User-Provided Manual Intake Diagnosis'}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-bold text-indigo-500">
                        {activeReport.variantC.intakeHealthScore}/100 · {activeReport.variantC.intakeBasedYieldKgPerHa.toLocaleString()} kg/ha ({activeReport.variantC.intakeBasedTotalTons} t) · {activeReport.variantC.intakeConfidencePct}%
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed">{activeReport.variantC.intakeBasedDiagnosis}</p>
                    {activeReport.variantC.keyFactorsFromUserInput.length > 0 && (
                      <div className="text-xs space-y-1">
                        <div className="font-semibold text-[11px] uppercase opacity-80">
                          {isKa ? 'მომხმარებლის მიერ მიწოდებული ფაქტორები:' : 'User-Provided Factors Used:'}
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5">
                          {activeReport.variantC.keyFactorsFromUserInput.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="text-[11px] font-semibold text-indigo-500 flex items-center gap-1.5 pt-1">
                      <Brain className="w-3.5 h-3.5" />
                      {isKa
                        ? `ეს სრული მონაცემი დაფიქსირდა God AI-ს სწავლების ბაზაში (Sample #${activeReport.godAiSampleId || 'indexed'})`
                        : `Indexed in God AI learning ledger (${activeReport.godAiSampleId || 'indexed'})`}
                    </div>
                  </div>
                )}

                {/* RECOMMENDATIONS & NUTRIENT FINDINGS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className={`p-4 rounded-xl border space-y-2 ${subCardBg}`}>
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                      {isKa ? 'კვების რეკომენდაციები' : 'Nutrition Recommendations'}
                    </div>
                    <ul className="space-y-1.5 text-xs list-disc pl-4">
                      {(activeReport.nutritionRecommendations || []).map((rec, i) => (
                        <li key={i}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                  <div className={`p-4 rounded-xl border space-y-2 ${subCardBg}`}>
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-500">
                      {isKa ? 'მკურნალობისა და მოვლის რეკომენდაციები' : 'Treatment & Care Recommendations'}
                    </div>
                    <ul className="space-y-1.5 text-xs list-disc pl-4">
                      {(activeReport.treatmentRecommendations || []).map((rec, i) => (
                        <li key={i}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {activeReport.nutrientFindings && activeReport.nutrientFindings.length > 0 && (
                  <div className={`p-4 rounded-xl border ${subCardBg}`}>
                    <div className="text-xs font-bold uppercase tracking-wider mb-2">
                      {isKa ? 'ელემენტებისა და ქსოვილის დეტალური მდგომარეობა' : 'Detailed Nutrient & Tissue Findings'}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                            <th className="py-1.5 pr-3">{isKa ? 'ელემენტი' : 'Element'}</th>
                            <th className="py-1.5 pr-3">{isKa ? 'სტატუსი' : 'Status'}</th>
                            <th className="py-1.5 pr-3">{isKa ? 'სიმძიმე' : 'Severity'}</th>
                            <th className="py-1.5">{isKa ? 'ვიზუალური მტკიცებულება' : 'Visual Evidence'}</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-200/70'}`}>
                          {activeReport.nutrientFindings.map((nf, idx) => (
                            <tr key={idx}>
                              <td className="py-2 pr-3 font-semibold">{nf.element}</td>
                              <td className="py-2 pr-3 font-mono text-[11px]">{nf.status}</td>
                              <td className="py-2 pr-3 font-mono text-[11px]">{nf.severity}</td>
                              <td className={`py-2 ${mutedText}`}>{nf.visualEvidence}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* =============================================================== */}
        {/* TAB 4: HISTORY & WEEKLY/MONTHLY MODULE DIGESTS                  */}
        {/* =============================================================== */}
        {activeTab === 'history' && (
          <div className="space-y-5">
            {/* Live Module Digests Registry */}
            <div className={`p-4 rounded-xl border space-y-3 ${cardBg}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">
                    {isKa ? 'მოდულური ყოველკვირეული / თვიური AI Digest-ები' : 'Weekly / Monthly Module Digests'}
                  </h3>
                  <p className={`text-xs ${mutedText}`}>
                    {isKa
                      ? 'თითოეული მოდულის შეკუმშული მდგომარეობა ბოლო თარიღით, რომელსაც ვარიანტი B ეყრდნობა'
                      : 'Compact date-stamped summaries per module powering Variant B correlation'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {correlationPreview.moduleDigests.map((m) => {
                  const fm = getFreshnessMeta(m.freshness, isKa, isDark);
                  return (
                    <div key={m.moduleKey} className={`p-3 rounded-lg border ${subCardBg}`}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold">{isKa ? m.labelKa : m.labelEn}</span>
                        <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${fm.cls}`}>{fm.label}</span>
                      </div>
                      <div className={`text-[11px] font-mono tabular-nums mb-1 ${mutedText}`}>
                        {isKa ? 'ბოლო ჩანაწერი:' : 'Last record:'} {formatGeorgianDate(m.lastRecordDate, isKa)}
                        {m.daysSinceUpdate !== null ? ` (${m.daysSinceUpdate}d)` : ''}
                      </div>
                      <p className={`text-xs line-clamp-2 ${mutedText}`}>{m.digestSummary}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Saved Reports Timeline */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold">
                {isKa ? `შენახული რეპორტების ისტორია (${reports.length})` : `Analysis History (${reports.length})`}
              </h3>
              {reports.length === 0 ? (
                <div className={`p-6 rounded-xl border text-center text-xs ${cardBg} ${mutedText}`}>
                  {isKa ? 'ისტორია ცარიელია.' : 'No historical reports yet.'}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200/20">
                  <table className={`w-full text-left text-xs ${subCardBg}`}>
                    <thead>
                      <tr className={`border-b ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                        <th className="p-3">{isKa ? 'თარიღი' : 'Date'}</th>
                        <th className="p-3">{isKa ? 'სექტორი / წყარო' : 'Sector / Source'}</th>
                        <th className="p-3">{isKa ? 'ფენოფაზა' : 'Phenology'}</th>
                        <th className="p-3">{isKa ? 'ქულა' : 'Score'}</th>
                        <th className="p-3">{isKa ? 'მოსავალი' : 'Yield'}</th>
                        <th className="p-3">{isKa ? 'გასხვლა' : 'Pruning'}</th>
                        <th className="p-3 text-right">{isKa ? 'ქმედება' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                      {reports.map((r) => (
                        <tr
                          key={r.id}
                          onClick={() => {
                            setSelectedReportId(r.id);
                            setActiveTab('report');
                          }}
                          className={`cursor-pointer transition-colors ${isDark ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50'}`}
                        >
                          <td className="p-3 font-mono tabular-nums whitespace-nowrap">{formatGeorgianDate(r.analysisDate, isKa)}</td>
                          <td className="p-3">
                            <div className="font-semibold">{r.sectorName}</div>
                            <div className={`text-[10px] ${mutedText}`}>
                              {r.captureSource === 'MANUAL_UPLOAD_GUIDED'
                                ? isKa
                                  ? 'კამერის გარეშე (A+B+C)'
                                  : 'Guided Upload (A+B+C)'
                                : isKa
                                  ? `კამერა (${r.cameraIds.length})`
                                  : `Camera (${r.cameraIds.length})`}
                            </div>
                          </td>
                          <td className="p-3 text-[11px]">
                            {getPhenologyLabel(r.budFrostFunnel?.detectedPhenologyStage || 'fruit_set_summer', isKa)}
                          </td>
                          <td className="p-3 font-mono tabular-nums font-bold">{r.healthScore}/100</td>
                          <td className="p-3 font-mono tabular-nums text-emerald-500 font-semibold">
                            {r.yieldPrediction.estimatedYieldKgPerHa.toLocaleString()} kg/ha
                          </td>
                          <td className="p-3 text-[11px]">{getPruningLabel(r.pruningAdvice?.action, isKa)}</td>
                          <td className="p-3 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteReport(r.id);
                              }}
                              className="p-1.5 rounded text-rose-500 hover:bg-rose-500/10"
                              title={isKa ? 'წაშლა' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (variant === 'modal') {
    const modalNode = (
      <div className="fixed inset-0 z-[9999] bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
        <div className="w-full max-w-6xl h-[90vh] flex">{content}</div>
      </div>
    );
    if (typeof document !== 'undefined') {
      return createPortal(modalNode, document.body);
    }
    return modalNode;
  }

  return <div className="w-full min-h-[680px] flex">{content}</div>;
};

export default AiPlantTissueAnalysisPanel;
