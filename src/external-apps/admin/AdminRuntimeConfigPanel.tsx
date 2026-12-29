import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Box,
  Camera,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Flag,
  Globe,
  Layers,
  LayoutGrid,
  Navigation,
  Plane,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  Type,
  Wifi,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DEFAULT_MENU_ORDER,
  DEFAULT_SYSTEM_RUNTIME_CONFIG,
  loadRuntimeConfig,
  saveRuntimeConfig,
  type RuntimePopupDisplayMode,
  type RuntimePopupItem,
  type RuntimePopupSeverity,
  type SystemRuntimeConfig,
} from '../../services/runtimeConfigService';

interface AdminRuntimeConfigPanelProps {
  adminEmail: string;
  isKa: boolean;
}

type SubSection = 'engines' | 'menus' | 'texts' | 'popups' | 'flags' | 'bridges';

const MENU_LABELS: Record<string, { ka: string; en: string; group: string }> = {
  dashboard: { ka: 'მთავარი', en: 'Dashboard', group: 'Workspace' },
  ai: { ka: 'AI აგრონომი', en: 'AI Analyst', group: 'Workspace' },
  community: { ka: 'კომუნიკატორი', en: 'Communicator', group: 'Workspace' },
  marketplace: { ka: 'მარკეტი', en: 'Marketplace', group: 'Workspace' },
  my_work: { ka: 'ჩემი საქმე', en: 'My Work', group: 'Workspace' },
  design: { ka: 'რუკა & დიზაინი', en: 'Map Planner', group: 'Operations' },
  agronomy: { ka: 'აგრონომია', en: 'Agronomy', group: 'Operations' },
  tasks: { ka: 'დავალებები', en: 'Tasks', group: 'Operations' },
  harvesting: { ka: 'მოსავალი', en: 'Harvesting', group: 'Operations' },
  stock: { ka: 'საწყობი', en: 'Stock & Warehouse', group: 'Operations' },
  accounting: { ka: 'ბუღალტერია', en: 'Accounting', group: 'Operations' },
  system: { ka: 'ველი', en: 'Field Manager', group: 'Operations' },
  founders: { ka: 'კომპანია', en: 'Founders & Org', group: 'Operations' },
  tools: { ka: 'ხელსაწყოები', en: 'Tools', group: 'Tools' },
  labs: { ka: 'ლაბორატორია', en: 'Hardware Labs', group: 'Tools' },
  personalization: { ka: 'თემები', en: 'Personalization', group: 'Tools' },
  logs: { ka: 'ლოგები', en: 'System Logs', group: 'Tools' },
  guide: { ka: 'გზამკვლევი', en: 'Help & Guide', group: 'Footer' },
  support: { ka: 'მხარდაჭერა', en: 'Support', group: 'Footer' },
};

const TEXT_KEY_PRESETS: Array<{ key: string; labelKa: string; labelEn: string; placeholder: string }> = [
  { key: 'brand.title', labelKa: 'ბრენდის სახელი (Sidebar)', labelEn: 'Brand Title (Sidebar)', placeholder: 'AgriMap Pro' },
  { key: 'nav.dashboard', labelKa: 'მენიუ: მთავარი', labelEn: 'Menu: Dashboard', placeholder: 'მთავარი' },
  { key: 'nav.ai', labelKa: 'მენიუ: AI აგრონომი', labelEn: 'Menu: AI Analyst', placeholder: 'AI აგრონომი' },
  { key: 'nav.design', labelKa: 'მენიუ: რუკა', labelEn: 'Menu: Map Planner', placeholder: 'რუკა' },
  { key: 'nav.harvesting', labelKa: 'მენიუ: მოსავალი', labelEn: 'Menu: Harvesting', placeholder: 'მოსავალი' },
  { key: 'nav.stock', labelKa: 'მენიუ: საწყობი', labelEn: 'Menu: Stock', placeholder: 'საწყობი' },
  { key: 'nav.tasks', labelKa: 'მენიუ: დავალებები', labelEn: 'Menu: Tasks', placeholder: 'დავალებები' },
  { key: 'nav.guide', labelKa: 'მენიუ: გზამკვლევი', labelEn: 'Menu: Help & Guide', placeholder: 'გზამკვლევი' },
  { key: 'nav.support', labelKa: 'მენიუ: მხარდაჭერა', labelEn: 'Menu: Support', placeholder: 'მხარდაჭერა' },
];

const FEATURE_FLAG_META: Record<string, { ka: string; en: string; descKa: string; descEn: string }> = {
  remotePrintQueue: {
    ka: 'დისტანციური ბეჭდვის რიგი (Office Zebra)',
    en: 'Remote Print Queue (Office Zebra)',
    descKa: 'საშუალებას აძლევს საველე აპს გაგზავნოს ეტიკეტები ოფისის პრინტერზე /hardware.html-ით',
    descEn: 'Allows Core App to enqueue labels over REMOTE_BRIDGE to /hardware.html office Zebra printer',
  },
  visionWebRtcBridge: {
    ka: 'Vision & NVR WebRTC/HLS ხიდი',
    en: 'Vision & NVR WebRTC/HLS Bridge',
    descKa: 'go2rtc მედია-გეითვეი კამერების სტრიმებისა და AI დიაგნოსტიკის სნეპშოტებისთვის',
    descEn: 'go2rtc media gateway for live camera streams and AI Diagnostic Lab snapshots',
  },
  lorawanGpsBatching: {
    ka: 'LoRaWAN / ChirpStack GPS (5–10 წმ ბაჩი)',
    en: 'LoRaWAN / ChirpStack GPS Batching',
    descKa: 'Dragino TrackerD და მკრეფავთა W-XXXXX კოდების ბაჩური ტელემეტრია',
    descEn: 'Batched 5–10s worker telemetry linked to W-XXXXX worker IDs',
  },
  talgilIrrigation: {
    ka: 'Talgil სარწყავი კონტროლერი',
    en: 'Talgil Irrigation Controller',
    descKa: 'ზონების, სარქველებისა და ფერტიგაციის მართვა Hardware Hub-ში',
    descEn: 'Valve zones and fertigation schedule control in Unified Hardware Hub',
  },
  drone3dModeling: {
    ka: 'იზოლირებული 3D მოდელირება (Lazy)',
    en: 'Isolated 3D Modeling (Lazy-Loaded)',
    descKa: 'Three.js 3D რელიეფი იტვირთება მხოლოდ მოთხოვნისას Core App-ის დაუმძიმებლად',
    descEn: 'Three.js terrain stays isolated in lazy vendor-three chunk',
  },
  aiLeafDiagnostics: {
    ka: 'AI ფოთლის დიაგნოსტიკა (Vision → Lab)',
    en: 'AI Leaf Diagnostics (Vision → Lab)',
    descKa: 'კამერის კადრების გაგზავნა AI ლაბორატორიაში',
    descEn: 'Send camera snapshots from /vision.html to AI Diagnostic Lab',
  },
  hardwareHubUnified: {
    ka: 'ერთიანი აპარატურის ჰაბი (/hardware.html)',
    en: 'Unified Hardware Hub (/hardware.html)',
    descKa: 'GPS, დრონები, IoT, Talgil და ბეჭდვის რიგი ერთ იზოლირებულ ძრავში',
    descEn: 'Consolidates GPS, Drones, IoT, Talgil & Remote Print in Engine #4',
  },
};

const TARGET_ROLES = [
  'all',
  'Founder',
  'Admin',
  'Field Manager',
  'Agronomist',
  'Accountant',
  'Employee',
  'Daily Worker',
];

export const AdminRuntimeConfigPanel: React.FC<AdminRuntimeConfigPanelProps> = ({ adminEmail, isKa }) => {
  const [draft, setDraft] = useState<SystemRuntimeConfig>(DEFAULT_SYSTEM_RUNTIME_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [subSection, setSubSection] = useState<SubSection>('engines');

  // Custom UI text entry form
  const [newTextKey, setNewTextKey] = useState('');
  const [newTextVal, setNewTextVal] = useState('');

  // Custom Feature Flag form
  const [newFlagKey, setNewFlagKey] = useState('');

  // New Popup form
  const [popupTitle, setPopupTitle] = useState('');
  const [popupMessage, setPopupMessage] = useState('');
  const [popupRole, setPopupRole] = useState('all');
  const [popupSeverity, setPopupSeverity] = useState<RuntimePopupSeverity>('info');
  const [popupDisplayMode, setPopupDisplayMode] = useState<RuntimePopupDisplayMode>('banner');
  const [popupCtaLabel, setPopupCtaLabel] = useState('');
  const [popupCtaUrl, setPopupCtaUrl] = useState('');

  // Bridge probe status
  const [probeStatus, setProbeStatus] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);

  const hydrate = async () => {
    setLoading(true);
    try {
      const cfg = await loadRuntimeConfig();
      setDraft(cfg);
      setDirty(false);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load runtime config');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void hydrate();
  }, []);

  const updateDraft = (updater: (prev: SystemRuntimeConfig) => SystemRuntimeConfig) => {
    setDraft(prev => updater(prev));
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveRuntimeConfig(draft, adminEmail || 'admin');
      setDraft(res.config);
      setDirty(false);
      if (res.firestoreSaved && res.localMirrorSaved) {
        toast.success(
          isKa
            ? 'ცვლილებები გამოქვეყნდა Live-ში (Firestore + Local Server + ბრაუზერი)!'
            : 'Published live to Firestore + Local Server + active tabs!'
        );
      } else if (res.firestoreSaved) {
        toast.success(
          isKa
            ? 'გამოქვეყნდა Firestore-ში და აქტიურ ფანჯრებში (Local Server ოფლაინია).'
            : 'Published live to Firestore & active tabs (Local Server offline).'
        );
      } else if (res.localMirrorSaved) {
        toast.success(
          isKa
            ? 'გამოქვეყნდა Local Server-ზე და აქტიურ ფანჯრებში.'
            : 'Published live to Local Server & active tabs.'
        );
      } else {
        toast.warning(
          isKa
            ? `ლოკალურად განახლდა; ღრუბლოვანი შენახვა ვერ მოხერხდა: ${res.firestoreError || 'offline'}`
            : `Updated locally; cloud sync notice: ${res.firestoreError || 'offline'}`
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    updateDraft(() => ({
      ...DEFAULT_SYSTEM_RUNTIME_CONFIG,
      menuVisibility: { ...DEFAULT_SYSTEM_RUNTIME_CONFIG.menuVisibility },
      menuOrder: [...DEFAULT_MENU_ORDER],
      uiTexts: {},
      activePopups: [],
      featureFlags: { ...DEFAULT_SYSTEM_RUNTIME_CONFIG.featureFlags },
      bridgeEndpoints: { ...DEFAULT_SYSTEM_RUNTIME_CONFIG.bridgeEndpoints },
    }));
    toast.info(isKa ? 'ნაგულისხმევი პარამეტრები მზად არის — დააჭირეთ „Live გამოქვეყნება“.' : 'Defaults staged — click Save & Publish Live.');
  };

  const moveMenuOrder = (menuKey: string, delta: -1 | 1) => {
    updateDraft(prev => {
      const list = [...prev.menuOrder];
      const idx = list.indexOf(menuKey);
      if (idx === -1) return prev;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= list.length) return prev;
      [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
      return { ...prev, menuOrder: list };
    });
  };

  const handleAddPopup = () => {
    if (!popupTitle.trim()) {
      toast.error(isKa ? 'შეიყვანეთ შეტყობინების სათაური' : 'Enter popup title');
      return;
    }
    const item: RuntimePopupItem = {
      id: `pop_${Date.now()}`,
      title: popupTitle.trim(),
      message: popupMessage.trim(),
      targetRole: popupRole,
      enabled: true,
      severity: popupSeverity,
      displayMode: popupDisplayMode,
      ctaLabel: popupCtaLabel.trim() || undefined,
      ctaUrl: popupCtaUrl.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    updateDraft(prev => ({
      ...prev,
      activePopups: [item, ...prev.activePopups],
    }));
    setPopupTitle('');
    setPopupMessage('');
    setPopupCtaLabel('');
    setPopupCtaUrl('');
    toast.success(isKa ? 'პოპ-აპი დაემატა სიას — დააჭირეთ „Live გამოქვეყნება“.' : 'Popup added — click Publish Live.');
  };

  const handleProbeEdge = async () => {
    setProbing(true);
    setProbeStatus(null);
    const target = `${draft.bridgeEndpoints.edgeAgentUrl.replace(/\/+$/, '')}/api/runtime-config`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(target, { method: 'GET', cache: 'no-store', signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        setProbeStatus(`ONLINE (${res.status}) · ${target}`);
        toast.success(isKa ? 'Edge Agent კავშირი დადასტურდა!' : 'Edge Agent reachable!');
      } else {
        setProbeStatus(`HTTP ${res.status} · ${target}`);
        toast.warning(`Edge Agent responded HTTP ${res.status}`);
      }
    } catch {
      setProbeStatus(`OFFLINE / CORS · ${target}`);
      toast.error(isKa ? 'Edge Agent მიუწვდომელია (შეამოწმეთ IP ან LAN)' : 'Edge Agent unreachable from this browser');
    } finally {
      setProbing(false);
    }
  };

  const sectionTabs: Array<{ id: SubSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'engines', label: isKa ? '4-ძრავის არქიტექტურა' : '4-Engine Map', icon: LayoutGrid },
    { id: 'menus', label: isKa ? 'მენიუები & რიგითობა' : 'Menus & Order', icon: Layers },
    { id: 'texts', label: isKa ? 'UI ტექსტები' : 'UI Texts', icon: Type },
    { id: 'popups', label: isKa ? 'პოპ-აპები & ბანერები' : 'Live Popups', icon: Bell },
    { id: 'flags', label: isKa ? 'Feature Flags' : 'Feature Flags', icon: Flag },
    { id: 'bridges', label: isKa ? 'Bridge URLs & ბეჭდვა' : 'Bridge Endpoints', icon: Wifi },
  ];

  return (
    <section className="space-y-5">
      {/* Top Action Strip */}
      <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-400" />
            <span>{isKa ? 'Live Runtime Config Bridge (მყისიერი მართვა rebuild-ის გარეშე)' : 'Live Runtime Config Bridge (Zero-Rebuild Control)'}</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {isKa
              ? `სქემა: systemSettings/system_runtime_config · ვერსია v${draft.version} · ბოლო განახლება: ${draft.updatedAt ? new Date(draft.updatedAt).toLocaleString() : '—'}`
              : `Doc: systemSettings/system_runtime_config · v${draft.version} · Updated: ${draft.updatedAt ? new Date(draft.updatedAt).toLocaleString() : '—'}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void hydrate()}
            disabled={loading}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isKa ? 'განახლება' : 'Reload'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isKa ? 'საწყისი' : 'Defaults'}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
              dirty
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {saving
                ? isKa
                  ? 'ინახება...'
                  : 'Publishing...'
                : dirty
                  ? isKa
                    ? 'Live გამოქვეყნება *'
                    : 'Publish Live *'
                  : isKa
                    ? 'Live გამოქვეყნება'
                    : 'Publish Live'}
            </span>
          </button>
        </div>
      </div>

      {/* Sub-Section Switcher */}
      <div className="flex flex-wrap items-center gap-1.5">
        {sectionTabs.map(tab => {
          const Icon = tab.icon;
          const active = subSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubSection(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.id === 'popups' && draft.activePopups.filter(p => p.enabled).length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono">
                  {draft.activePopups.filter(p => p.enabled).length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. 4-ENGINE ARCHITECTURE OVERVIEW */}
      {subSection === 'engines' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {[
              {
                num: 'ENGINE 1',
                title: 'AgriMap Pro — Core App',
                path: '/',
                icon: Globe,
                accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
                descKa: 'მსუბუქი ოპერაციული UI: GIS რუკა, მოსავალი, საწყობი, ბუღალტერია, კომუნიკატორი და AI აგრონომი. ცოცხლად იღებს კონფიგურაციას ამ პანელიდან.',
                descEn: 'Lightweight operational UI subscribing live to system_runtime_config for menus, texts, popups, flags & print bridge.',
              },
              {
                num: 'ENGINE 2',
                title: 'Master Control Engine (/admin.html)',
                path: '/admin.html',
                icon: Sliders,
                accent: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
                descKa: 'აქტიური მართვის ძრავი: მომხმარებლები, IBAN ბილინგი, 03:00 აუდიტი და Live Runtime Config Bridge.',
                descEn: 'Active control plane managing users, billing, messaging, and live runtime configuration.',
              },
              {
                num: 'ENGINE 3',
                title: 'Vision & NVR Engine (/vision.html)',
                path: '/vision.html',
                icon: Camera,
                accent: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
                descKa: 'RTSP / WebRTC / HLS კამერები (go2rtc), FOV დაგეგმვა და ფოთლის დიაგნოსტიკის სნეპშოტები AI ლაბორატორიისთვის.',
                descEn: 'WebRTC/HLS camera wall via go2rtc, FOV sector planning & AI Diagnostic Lab snapshot pipeline.',
              },
              {
                num: 'ENGINE 4',
                title: 'Unified Hardware Hub (/hardware.html)',
                path: '/hardware.html',
                icon: Cpu,
                accent: 'text-violet-400 bg-violet-500/15 border-violet-500/30',
                descKa: 'ნიადაგის IoT სენსორები, Talgil სარწყავი ავტომატიკა, ელექტრონული სასწორები და ოფისის Zebra Remote Print Queue.',
                descEn: 'Soil/IoT telemetry, Talgil Irrigation, electronic harvest scales & Office Zebra Remote Print Queue.',
              },
              {
                num: 'ENGINE 5',
                title: 'Drone Mission & Telemetry (/drone.html)',
                path: '/drone.html',
                icon: Plane,
                accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
                descKa: 'სრულად გამიჯნული დრონის ძრავი: ავტონომიური ფრენის მარშრუტები, MAVLink/DJI ტელემეტრია და ნერგების სკანირება.',
                descEn: 'Strictly decoupled UAV engine: autonomous flight missions, MAVLink/DJI telemetry, and seedling inspection.',
              },
              {
                num: 'ENGINE 6',
                title: 'GPS ID Tracker System (/gps.html)',
                path: '/gps.html',
                icon: Navigation,
                accent: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
                descKa: 'დამოუკიდებელ სისტემად განვითარებაზე გათვლილი GPS ID / IMEI / LoRaWAN TrackerD პლატფორმა ტექნიკისა და პერსონალისთვის.',
                descEn: 'Standalone-ready independent GPS ID / IMEI / LoRaWAN TrackerD system for fleet, machinery & field personnel.',
              },
              {
                num: 'ENGINE 7',
                title: '3D Terrain & Slope Studio (/3d.html)',
                path: '/3d.html',
                icon: Box,
                accent: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30',
                descKa: 'რელიეფის, ფერდების და პლანტაციის 3D მოდელის აწყობა ცალკე სტუდიაში და გამზადებული მოდელის პირდაპირ agrimap.pro-ში გამოქვეყნება.',
                descEn: 'External 3D terrain & slope sculpting studio publishing finished relief packages directly into agrimap.pro.',
              },
            ].map(eng => {
              const Icon = eng.icon;
              return (
                <div key={eng.num} className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${eng.accent}`}>
                        <Icon className="w-3 h-3" />
                        {eng.num}
                      </span>
                      <a
                        href={eng.path}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
                      >
                        <span className="font-mono">{eng.path}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <h3 className="text-sm font-bold text-white">{eng.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{isKa ? eng.descKa : eng.descEn}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-slate-300">
                {isKa
                  ? '3D რელიეფი და ფერდები იწყობა ცალკე სტუდიაში (/3d.html) და გამზადებული მოდელი ცოცხლად იტვირთება agrimap.pro-ში.'
                  : '3D terrain & slopes are sculpted externally in /3d.html and published as finished packages live into agrimap.pro.'}
              </span>
            </div>
            <span className="font-mono text-[11px] text-emerald-400">
              Edge: {draft.bridgeEndpoints.edgeAgentUrl}
            </span>
          </div>
        </div>
      )}

      {/* 2. MENU VISIBILITY & ORDER */}
      {subSection === 'menus' && (
        <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-white">
              {isKa ? 'Core App გვერდითი მენიუს ჩვენება და თანმიმდევრობა' : 'Core App Sidebar Visibility & Ordering'}
            </span>
            <span className="text-[11px] text-slate-400">
              {isKa ? 'სუპერ-ადმინის პუნქტი ყოველთვის დაცულია' : 'Admin item is always safeguarded'}
            </span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {draft.menuOrder.map((key, idx) => {
              const meta = MENU_LABELS[key] || { ka: key, en: key, group: 'Custom' };
              const visible = draft.menuVisibility[key] !== false;
              return (
                <div key={key} className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-800/30 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 text-center font-mono text-[11px] text-slate-500">{idx + 1}</span>
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">
                        {isKa ? meta.ka : meta.en}{' '}
                        <span className="font-mono text-[10px] text-slate-500 ml-1">({key})</span>
                      </div>
                      <div className="text-[10px] text-slate-500">{meta.group}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveMenuOrder(key, -1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveMenuOrder(key, 1)}
                      disabled={idx === draft.menuOrder.length - 1}
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft(prev => ({
                          ...prev,
                          menuVisibility: { ...prev.menuVisibility, [key]: !visible },
                        }))
                      }
                      className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        visible
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-950 border-slate-700 text-slate-500'
                      }`}
                    >
                      {visible ? (isKa ? 'ჩანს' : 'Visible') : isKa ? 'დამალულია' : 'Hidden'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. UI TEXTS OVERRIDES */}
      {subSection === 'texts' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
            <h3 className="text-xs font-bold text-white">
              {isKa ? 'საკვანძო სათაურების და მენიუს ტექსტების ცოცხალი გადაწერა' : 'Dynamic UI Label & Title Overrides'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {TEXT_KEY_PRESETS.map(preset => (
                <label key={preset.key} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>{isKa ? preset.labelKa : preset.labelEn}</span>
                    <span className="font-mono text-[10px] text-slate-500">{preset.key}</span>
                  </div>
                  <input
                    type="text"
                    value={draft.uiTexts[preset.key] || ''}
                    onChange={e => {
                      const val = e.target.value;
                      updateDraft(prev => {
                        const nextTexts = { ...prev.uiTexts };
                        if (!val.trim()) delete nextTexts[preset.key];
                        else nextTexts[preset.key] = val;
                        return { ...prev, uiTexts: nextTexts };
                      });
                    }}
                    placeholder={preset.placeholder}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Custom Key-Value Adder */}
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
            <h3 className="text-xs font-bold text-white">
              {isKa ? 'დამატებითი UI ტექსტის გასაღები' : 'Add Custom UI Text Key'}
            </h3>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newTextKey}
                onChange={e => setNewTextKey(e.target.value)}
                placeholder="e.g. dashboard.welcome_note"
                className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono"
              />
              <input
                type="text"
                value={newTextVal}
                onChange={e => setNewTextVal(e.target.value)}
                placeholder={isKa ? 'ტექსტის მნიშვნელობა...' : 'Replacement text...'}
                className="flex-[2] min-w-[220px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  const k = newTextKey.trim();
                  const v = newTextVal.trim();
                  if (!k || !v) return;
                  updateDraft(prev => ({ ...prev, uiTexts: { ...prev.uiTexts, [k]: v } }));
                  setNewTextKey('');
                  setNewTextVal('');
                }}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isKa ? 'დამატება' : 'Add'}</span>
              </button>
            </div>

            {Object.keys(draft.uiTexts).length > 0 && (
              <div className="pt-2 space-y-1.5">
                {Object.entries(draft.uiTexts).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                    <div className="truncate">
                      <span className="font-mono text-emerald-400 mr-2">{k}</span>
                      <span className="text-slate-200">{v}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft(prev => {
                          const next = { ...prev.uiTexts };
                          delete next[k];
                          return { ...prev, uiTexts: next };
                        })
                      }
                      className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. LIVE POPUPS & BANNERS */}
      {subSection === 'popups' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
            <h3 className="text-xs font-bold text-white">
              {isKa ? 'ახალი ცოცხალი პოპ-აპის / ბანერის შექმნა' : 'Create Live Banner / Modal Announcement'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                value={popupTitle}
                onChange={e => setPopupTitle(e.target.value)}
                placeholder={isKa ? 'სათაური (მაგ. სეზონური განახლება)' : 'Title (e.g. Harvest Shift Update)'}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={popupRole}
                  onChange={e => setPopupRole(e.target.value)}
                  className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  {TARGET_ROLES.map(r => (
                    <option key={r} value={r}>
                      {r === 'all' ? (isKa ? 'ყველა როლი' : 'All Roles') : r}
                    </option>
                  ))}
                </select>
                <select
                  value={popupDisplayMode}
                  onChange={e => setPopupDisplayMode(e.target.value as RuntimePopupDisplayMode)}
                  className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  <option value="banner">{isKa ? 'ბანერი' : 'Banner'}</option>
                  <option value="modal">{isKa ? 'მოდალი' : 'Modal'}</option>
                </select>
                <select
                  value={popupSeverity}
                  onChange={e => setPopupSeverity(e.target.value as RuntimePopupSeverity)}
                  className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                >
                  <option value="info">Info</option>
                  <option value="success">Success</option>
                  <option value="warning">Warning</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={popupMessage}
                onChange={e => setPopupMessage(e.target.value)}
                placeholder={isKa ? 'შეტყობინების ტექსტი...' : 'Announcement body...'}
                className="md:col-span-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
              />
              <input
                type="text"
                value={popupCtaLabel}
                onChange={e => setPopupCtaLabel(e.target.value)}
                placeholder={isKa ? 'ღილაკის ტექსტი (არასავალდებულო)' : 'Optional CTA Button Label'}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
              />
              <input
                type="text"
                value={popupCtaUrl}
                onChange={e => setPopupCtaUrl(e.target.value)}
                placeholder="/hardware.html ან https://..."
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddPopup}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isKa ? 'პოპ-აპის დამატება' : 'Add Popup'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {draft.activePopups.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                {isKa ? 'აქტიური პოპ-აპები ჯერ არ არის დამატებული.' : 'No live popups configured yet.'}
              </div>
            ) : (
              draft.activePopups.map(p => (
                <div key={p.id} className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white">{p.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                        {p.targetRole}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono text-[10px]">
                        {p.displayMode || 'banner'} · {p.severity || 'info'}
                      </span>
                    </div>
                    {p.message && <p className="text-slate-400 text-[11px]">{p.message}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft(prev => ({
                          ...prev,
                          activePopups: prev.activePopups.map(item =>
                            item.id === p.id ? { ...item, enabled: !item.enabled } : item
                          ),
                        }))
                      }
                      className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        p.enabled
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-950 border-slate-700 text-slate-500'
                      }`}
                    >
                      {p.enabled ? (isKa ? 'ჩართულია' : 'Active') : isKa ? 'გამორთულია' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft(prev => ({
                          ...prev,
                          activePopups: prev.activePopups.filter(item => item.id !== p.id),
                        }))
                      }
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 5. FEATURE FLAGS */}
      {subSection === 'flags' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-900 border border-slate-800 divide-y divide-slate-800/80">
            {Object.entries(draft.featureFlags).map(([flagKey, enabled]) => {
              const meta = FEATURE_FLAG_META[flagKey];
              return (
                <div key={flagKey} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-white">
                      {meta ? (isKa ? meta.ka : meta.en) : flagKey}
                      <span className="ml-2 font-mono text-[10px] text-slate-500">{flagKey}</span>
                    </div>
                    {meta && <p className="text-[11px] text-slate-400 mt-0.5">{isKa ? meta.descKa : meta.descEn}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft(prev => ({
                        ...prev,
                        featureFlags: { ...prev.featureFlags, [flagKey]: !enabled },
                      }))
                    }
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer ${
                      enabled
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-950 border-slate-700 text-slate-500'
                    }`}
                  >
                    {enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap gap-2">
            <input
              type="text"
              value={newFlagKey}
              onChange={e => setNewFlagKey(e.target.value)}
              placeholder={isKa ? 'ახალი Feature Flag (მაგ. betaVoiceTasks)' : 'New feature flag key (e.g. betaVoiceTasks)'}
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono"
            />
            <button
              type="button"
              onClick={() => {
                const k = newFlagKey.trim().replace(/[^a-zA-Z0-9_.-]/g, '');
                if (!k) return;
                updateDraft(prev => ({ ...prev, featureFlags: { ...prev.featureFlags, [k]: true } }));
                setNewFlagKey('');
              }}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isKa ? 'Flag-ის დამატება' : 'Add Flag'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 6. BRIDGE ENDPOINTS & REMOTE PRINT */}
      {subSection === 'bridges' && (
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                {isKa ? 'Edge Agent / Local Server URL' : 'Edge Agent / Local Server URL'}
              </span>
              <input
                type="text"
                value={draft.bridgeEndpoints.edgeAgentUrl}
                onChange={e =>
                  updateDraft(prev => ({
                    ...prev,
                    bridgeEndpoints: { ...prev.bridgeEndpoints, edgeAgentUrl: e.target.value },
                  }))
                }
                placeholder="http://192.168.10.152:3000"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
              />
              <span className="text-[11px] text-slate-500 block">
                {isKa ? 'გამოიყენება /api/runtime-config სინქისთვის და REMOTE_BRIDGE ბეჭდვისთვის.' : 'Used for local mirror & REMOTE_BRIDGE print queue.'}
              </span>
            </label>

            <label className="space-y-1.5">
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-amber-400" />
                {isKa ? 'Media Gateway URL (go2rtc WebRTC/HLS)' : 'Media Gateway URL (go2rtc WebRTC/HLS)'}
              </span>
              <input
                type="text"
                value={draft.bridgeEndpoints.mediaGatewayUrl}
                onChange={e =>
                  updateDraft(prev => ({
                    ...prev,
                    bridgeEndpoints: { ...prev.bridgeEndpoints, mediaGatewayUrl: e.target.value },
                  }))
                }
                placeholder="http://192.168.10.152:1984"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
              />
              <span className="text-[11px] text-slate-500 block">
                {isKa ? 'კამერების სტრიმის მისამართი /vision.html-ისთვის.' : 'Local go2rtc WebRTC/HLS gateway consumed by /vision.html.'}
              </span>
            </label>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Printer className="w-4 h-4 text-emerald-400" />
              <div>
                <div className="font-semibold text-white">
                  {isKa ? 'Remote Print Bridge (ოფისის Zebra პრინტერი)' : 'Remote Print Bridge (Office Zebra Printer)'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {isKa
                    ? 'საშუალებას აძლევს Core App-ის პრინტერს გადაერთოს DIRECT_LOCAL ↔ REMOTE_BRIDGE რეჟიმებს შორის'
                    : 'Enables Core App Printer Settings to route print jobs via REMOTE_BRIDGE to /hardware.html'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                updateDraft(prev => ({
                  ...prev,
                  bridgeEndpoints: {
                    ...prev.bridgeEndpoints,
                    remotePrintEnabled: !prev.bridgeEndpoints.remotePrintEnabled,
                  },
                }))
              }
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                draft.bridgeEndpoints.remotePrintEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-500'
              }`}
            >
              {draft.bridgeEndpoints.remotePrintEnabled ? (isKa ? 'ჩართულია' : 'Enabled') : isKa ? 'გამორთულია' : 'Disabled'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] font-mono text-slate-400">
              {probeStatus ? probeStatus : isKa ? 'მზადაა კავშირის შესამოწმებლად' : 'Ready to probe Edge Agent'}
            </div>
            <div className="flex items-center gap-2">
              <a
                href="/hardware.html"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isKa ? 'გახსენი /hardware.html' : 'Open /hardware.html'}</span>
              </a>
              <button
                type="button"
                onClick={handleProbeEdge}
                disabled={probing}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {probing ? '...' : isKa ? 'Edge კავშირის ტესტი' : 'Test Edge Connection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
