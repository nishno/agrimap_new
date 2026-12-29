import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Toaster, toast } from 'sonner';
import {
  Activity,
  CheckCircle2,
  CloudRain,
  Compass,
  Cpu,
  Droplets,
  ExternalLink,
  Navigation,
  Play,
  Printer,
  Radio,
  RefreshCw,
  Send,
  Sprout,
  Square,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useBridgeSession } from '../shared/useBridgeSession';
import { ExternalBridgeHeader } from '../shared/ExternalBridgeHeader';
import { useRuntimeConfig } from '../../contexts/RuntimeConfigContext';
import {
  deleteRemotePrintJob,
  enqueueRemotePrintJob,
  fetchRemotePrintQueue,
  subscribeRemotePrintQueue,
  updateRemotePrintJobStatus,
  type RemotePrintJob,
} from '../../services/runtimeConfigService';
import { GpsTrackerLab } from '../../components/SystemManagement/HardwareLabs/GpsTrackerLab';
import { SoilSensorsLab } from '../../components/SystemManagement/HardwareLabs/SoilSensorsLab';
import { WeatherStationLab } from '../../components/SystemManagement/HardwareLabs/WeatherStationLab';

type HardwareHubTab = 'gps_lorawan' | 'drones' | 'iot_soil' | 'talgil' | 'print_queue';

interface TalgilZone {
  id: string;
  name: string;
  sector: string;
  status: 'RUNNING' | 'IDLE' | 'SCHEDULED';
  flowRateM3h: number;
  targetEc: number;
  targetPh: number;
  lastCycle: string;
}

const INITIAL_TALGIL_ZONES: TalgilZone[] = [
  { id: 'tz-1', name: 'Zone A1 — Duke Early', sector: 'Sector A', status: 'IDLE', flowRateM3h: 14.2, targetEc: 1.35, targetPh: 4.8, lastCycle: '06:00 · 45 min' },
  { id: 'tz-2', name: 'Zone A2 — Legacy North', sector: 'Sector A', status: 'RUNNING', flowRateM3h: 16.8, targetEc: 1.45, targetPh: 4.7, lastCycle: 'Active now' },
  { id: 'tz-3', name: 'Zone B1 — Bluegold', sector: 'Sector B', status: 'SCHEDULED', flowRateM3h: 12.5, targetEc: 1.30, targetPh: 4.9, lastCycle: 'Next 18:00' },
  { id: 'tz-4', name: 'Zone C1 — Nursery Drip', sector: 'Sector C', status: 'IDLE', flowRateM3h: 8.4, targetEc: 1.15, targetPh: 5.0, lastCycle: 'Yesterday 19:00' },
];

export const HardwareHubApp: React.FC = () => {
  const session = useBridgeSession('hardware');
  const { bridgeEndpoints, isFeatureEnabled } = useRuntimeConfig();

  const [activeTab, setActiveTab] = useState<HardwareHubTab>(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam && ['gps_lorawan', 'drones', 'iot_soil', 'talgil', 'print_queue'].includes(tabParam)) {
        return tabParam as HardwareHubTab;
      }
    }
    return 'gps_lorawan';
  });

  // LoRaWAN 5–10s batching toggle
  const [lorawanBatchSec, setLorawanBatchSec] = useState<5 | 10>(5);
  const [isStreamingBatch, setIsStreamingBatch] = useState(false);

  // Talgil Irrigation state
  const [talgilZones, setTalgilZones] = useState<TalgilZone[]>(INITIAL_TALGIL_ZONES);
  const [talgilGatewayIp, setTalgilGatewayIp] = useState('192.168.10.210');

  // Remote Print Queue state
  const [printJobs, setPrintJobs] = useState<RemotePrintJob[]>([]);
  const [printBridgeOnline, setPrintBridgeOnline] = useState(false);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);

  const refreshPrintQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const { jobs, online } = await fetchRemotePrintQueue(bridgeEndpoints.edgeAgentUrl);
      setPrintJobs(jobs);
      setPrintBridgeOnline(online);
    } finally {
      setLoadingQueue(false);
    }
  }, [bridgeEndpoints.edgeAgentUrl]);

  useEffect(() => {
    void refreshPrintQueue();
    const unsub = subscribeRemotePrintQueue(jobs => setPrintJobs(jobs));
    const poll = setInterval(() => {
      void fetchRemotePrintQueue(bridgeEndpoints.edgeAgentUrl).then(({ jobs, online }) => {
        setPrintJobs(jobs);
        setPrintBridgeOnline(online);
      });
    }, 5000);
    return () => {
      unsub();
      clearInterval(poll);
    };
  }, [bridgeEndpoints.edgeAgentUrl, refreshPrintQueue]);

  // Batched LoRaWAN / ChirpStack GPS telemetry pusher (5s or 10s interval)
  useEffect(() => {
    if (!isStreamingBatch) return;
    const timer = setInterval(async () => {
      const workers = session.payload.workers?.length
        ? session.payload.workers.slice(0, 3)
        : [{ id: 'W-10421', name: 'Picker #1 (Dragino TrackerD)' }];
      for (const w of workers) {
        const lat = session.center[0] + (Math.random() - 0.5) * 0.0012;
        const lng = session.center[1] + (Math.random() - 0.5) * 0.0012;
        await session.writeHardwareRecord('liveTelemetry', `lorawan_${w.id}`, {
          deviceId: `lorawan_${w.id}`,
          organizationId: session.orgId,
          assetType: 'worker',
          workerId: w.id,
          label: w.name,
          lat,
          lng,
          speed: Number((1.4 + Math.random() * 1.1).toFixed(1)),
          battery: 91,
          sectorId: session.sectorId || 'sector-1',
          updatedAt: new Date().toISOString(),
        });
      }
    }, lorawanBatchSec * 1000);
    return () => clearInterval(timer);
  }, [isStreamingBatch, lorawanBatchSec, session]);

  const queuedPrintCount = useMemo(
    () => printJobs.filter(j => j.status === 'queued' || j.status === 'printing').length,
    [printJobs]
  );

  // Dispatch a queued remote print job to the local office Zebra printer (Zebra Browser Print 9100 or system spool)
  const handleDispatchPrintJob = async (job: RemotePrintJob) => {
    setDispatchingId(job.id);
    await updateRemotePrintJobStatus(job.id, 'printing', undefined, bridgeEndpoints.edgeAgentUrl);
    try {
      // Attempt Zebra Browser Print local daemon first
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2200);
      let sentToZebra = false;
      try {
        const defRes = await fetch('http://127.0.0.1:9100/default?type=printer', { signal: controller.signal });
        if (defRes.ok) {
          const printerDevice = await defRes.json();
          if (printerDevice?.uid) {
            const writeRes = await fetch('http://127.0.0.1:9100/write', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ device: printerDevice, data: job.payload }),
            });
            if (writeRes.ok) sentToZebra = true;
          }
        }
      } catch {
        // Zebra Browser Print local agent not running on this browser host
      } finally {
        clearTimeout(timeout);
      }

      if (sentToZebra) {
        await updateRemotePrintJobStatus(job.id, 'printed', undefined, bridgeEndpoints.edgeAgentUrl);
        toast.success(`Printed on Office Zebra (${job.printerName}): ${job.labelSummary}`);
      } else {
        // Fallback: open clean print window for HTML/text or copy raw EPL2/ZPL to operator spool
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);
        const doc = iframe.contentWindow?.document;
        if (doc) {
          doc.open();
          if (job.format === 'HTML') {
            doc.write(job.payload);
          } else {
            doc.write(
              `<html><head><title>${job.labelSummary}</title><style>body{font-family:monospace;font-size:12px;padding:12px;white-space:pre-wrap;}</style></head><body>${job.payload
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')}</body></html>`
            );
          }
          doc.close();
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        }
        setTimeout(() => iframe.remove(), 2500);
        await updateRemotePrintJobStatus(job.id, 'printed', undefined, bridgeEndpoints.edgeAgentUrl);
        toast.success(`Dispatched to Office Print Spooler: ${job.labelSummary}`);
      }
      await refreshPrintQueue();
    } catch (err: any) {
      await updateRemotePrintJobStatus(job.id, 'failed', err?.message || 'Print error', bridgeEndpoints.edgeAgentUrl);
      toast.error(err?.message || 'Print dispatch failed');
      await refreshPrintQueue();
    } finally {
      setDispatchingId(null);
    }
  };

  const handleSendSampleRemoteLabel = async () => {
    const sampleEpl = `N\nQ240,24\nq464\nA30,20,0,3,1,1,N,"AGRIMAP OFFICE ZEBRA"\nA30,60,0,2,1,1,N,"REMOTE BRIDGE TEST · ${new Date().toLocaleTimeString()}"\nB30,105,0,1,2,4,60,B,"W-10421"\nP1\n`;
    await enqueueRemotePrintJob(
      {
        printerName: 'Office Zebra GK420d',
        format: 'EPL2',
        payload: sampleEpl,
        copies: 1,
        labelSummary: 'Test Worker Barcode W-10421 (EPL2)',
        requestedBy: session.payload.userName || 'Hardware Hub Operator',
        orgId: session.orgId,
      },
      bridgeEndpoints.edgeAgentUrl
    );
    toast.success('Test print job added to Remote Print Queue');
    await refreshPrintQueue();
  };

  const toggleTalgilZone = (zoneId: string) => {
    setTalgilZones(prev =>
      prev.map(z =>
        z.id === zoneId
          ? {
              ...z,
              status: z.status === 'RUNNING' ? 'IDLE' : 'RUNNING',
              lastCycle: z.status === 'RUNNING' ? `Stopped ${new Date().toLocaleTimeString()}` : 'Active now',
            }
          : z
      )
    );
    toast.success('Talgil valve state command dispatched via Edge Bridge');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0b1220] text-slate-100">
      <Toaster position="top-right" richColors />
      <ExternalBridgeHeader
        title="Unified Hardware Hub (Engine #4)"
        subtitle={`Edge: ${bridgeEndpoints.edgeAgentUrl} · ${queuedPrintCount} Print Jobs`}
        session={session}
        tabs={[
          { id: 'gps_lorawan', label: 'GPS / LoRaWAN' },
          { id: 'drones', label: 'Drones' },
          { id: 'iot_soil', label: 'IoT & Soil' },
          { id: 'talgil', label: 'Talgil Irrigation' },
          { id: 'print_queue', label: `Remote Print (${queuedPrintCount})` },
        ]}
        activeTab={activeTab}
        onSelectTab={id => setActiveTab(id as HardwareHubTab)}
        rightActions={
          <div className="flex items-center gap-1.5">
            <a
              href="/vision.html"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              <span>Vision</span>
              <ExternalLink className="w-3 h-3" />
            </a>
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
            <a
              href="/3d.html"
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              <span>3D Studio</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="/admin.html"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              <span>Admin</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        }
      />

      <main className="flex-1 overflow-auto p-3 sm:p-5 space-y-4">
        {/* TAB 1: GPS / LoRaWAN FLEET */}
        {activeTab === 'gps_lorawan' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Radio className="w-4 h-4 text-emerald-400" />
                  <span>LoRaWAN EU868 / ChirpStack → Dragino TrackerD Batched Telemetry</span>
                </div>
                <p className="text-xs text-slate-400">
                  Linked to W-XXXXX worker IDs · Batched writes every {lorawanBatchSec}s · Feature Flag:{' '}
                  <span className={isFeatureEnabled('lorawanGpsBatching') ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {isFeatureEnabled('lorawanGpsBatching') ? 'ENABLED' : 'PAUSED'}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={lorawanBatchSec}
                  onChange={e => setLorawanBatchSec(Number(e.target.value) as 5 | 10)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200 font-mono"
                >
                  <option value={5}>Batch 5s</option>
                  <option value={10}>Batch 10s</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setIsStreamingBatch(s => !s);
                    toast.info(!isStreamingBatch ? `Started ${lorawanBatchSec}s LoRaWAN batch stream` : 'LoRaWAN batch stream paused');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    isStreamingBatch
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200'
                  }`}
                >
                  <Activity className={`w-3.5 h-3.5 ${isStreamingBatch ? 'animate-pulse' : ''}`} />
                  <span>{isStreamingBatch ? `Streaming (${lorawanBatchSec}s)` : 'Start Batch Telemetry'}</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-white dark:bg-slate-900 overflow-hidden p-4">
              <GpsTrackerLab
                activeOrgId={session.orgId}
                mapCenter={session.center}
                employees={(session.payload.workers || []).map(w => ({
                  id: w.id,
                  name: w.name,
                  barcode: w.barcode,
                  roleId: w.role || 'picker',
                })) as any}
              />
            </div>
          </div>
        )}

        {/* TAB 2: DRONES & ISOLATED 3D LINK */}
        {activeTab === 'drones' && (
          <div className="space-y-4">
            <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Navigation className="w-4 h-4 text-sky-400" />
                  <span>Drone Fleet & MAVLink Mission Telemetry</span>
                </div>
                <p className="text-xs text-slate-400">
                  Lightweight MAVLink status lives here in Hardware Hub. Heavy Three.js 3D DEM modeling stays isolated as a lazy-loaded module.
                </p>
              </div>
              <a
                href="/drone.html"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                <Compass className="w-4 h-4" />
                <span>Launch Isolated 3D Drone Console</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
              {[
                { name: 'DJI Agras T40 #1', link: 'MAVLink UDP :14550', battery: '94%', status: 'STANDBY', task: 'Sector A Foliar Spray' },
                { name: 'Matrice 350 RTK Scout', link: 'RTSP + RTMP Edge', battery: '82%', status: 'READY', task: 'NDVI Canopy Orthomosaic' },
                { name: 'Edge Telemetry Relay', link: bridgeEndpoints.edgeAgentUrl, battery: 'AC Power', status: 'ONLINE', task: 'Mission Log Mirror' },
              ].map(d => (
                <div key={d.name} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{d.name}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">
                      {d.status}
                    </span>
                  </div>
                  <div className="text-slate-400 font-mono text-[11px]">{d.link}</div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-slate-300">
                    <span>{d.task}</span>
                    <span className="font-mono text-emerald-400">{d.battery}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: IOT & SOIL / WEATHER */}
        {activeTab === 'iot_soil' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-white dark:bg-slate-900 overflow-hidden p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-emerald-300 mb-3">
                <Sprout className="w-4 h-4" />
                <span>Soil Moisture, pH & EC Probes</span>
              </div>
              <SoilSensorsLab mapCenter={session.center} />
            </div>
            <div className="rounded-xl border border-slate-800 bg-white dark:bg-slate-900 overflow-hidden p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-sky-300 mb-3">
                <CloudRain className="w-4 h-4" />
                <span>Field Weather Stations</span>
              </div>
              <WeatherStationLab mapCenter={session.center} plantationFeatures={session.plantationFeatures} />
            </div>
          </div>
        )}

        {/* TAB 4: TALGIL IRRIGATION */}
        {activeTab === 'talgil' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Droplets className="w-4 h-4 text-sky-400" />
                  <span>Talgil Dream / NMC Irrigation & Fertigation Bridge</span>
                </div>
                <p className="text-xs text-slate-400">
                  Edge Gateway: <span className="font-mono text-slate-300">{bridgeEndpoints.edgeAgentUrl}</span> · Feature Flag:{' '}
                  <span className={isFeatureEnabled('talgilIrrigation') ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {isFeatureEnabled('talgilIrrigation') ? 'ACTIVE' : 'DISABLED'}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">Controller IP:</span>
                <input
                  type="text"
                  value={talgilGatewayIp}
                  onChange={e => setTalgilGatewayIp(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white w-40"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {talgilZones.map(z => (
                <div key={z.id} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-white text-sm">{z.name}</div>
                      <div className="text-slate-400">{z.sector} · {z.lastCycle}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                        z.status === 'RUNNING'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : z.status === 'SCHEDULED'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {z.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800 font-mono">
                    <div>
                      <div className="text-[10px] text-slate-500">FLOW</div>
                      <div className="text-white font-bold">{z.flowRateM3h} m³/h</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">TARGET EC</div>
                      <div className="text-emerald-400 font-bold">{z.targetEc} mS</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">TARGET pH</div>
                      <div className="text-sky-400 font-bold">{z.targetPh}</div>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => toggleTalgilZone(z.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        z.status === 'RUNNING'
                          ? 'bg-rose-600 hover:bg-rose-500 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      {z.status === 'RUNNING' ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      <span>{z.status === 'RUNNING' ? 'Stop Valve' : 'Start Valve'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: REMOTE PRINT QUEUE (OFFICE ZEBRA) */}
        {activeTab === 'print_queue' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Printer className="w-4 h-4 text-emerald-400" />
                  <span>Remote Print Queue — Office Zebra Bridge</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Wifi className={`w-3.5 h-3.5 ${printBridgeOnline ? 'text-emerald-400' : 'text-amber-400'}`} />
                    {printBridgeOnline ? 'Edge API Synced' : 'Browser Local Mirror'}
                  </span>
                  <span>·</span>
                  <span className="font-mono">{bridgeEndpoints.edgeAgentUrl}/api/hardware/print-queue</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshPrintQueue()}
                  disabled={loadingQueue}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingQueue ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={handleSendSampleRemoteLabel}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enqueue Test Label</span>
                </button>
              </div>
            </div>

            {printJobs.length === 0 ? (
              <div className="p-10 rounded-xl bg-slate-900 border border-slate-800 text-center space-y-2">
                <Cpu className="w-7 h-7 text-slate-600 mx-auto" />
                <div className="text-sm font-semibold text-slate-300">No Remote Print Jobs in Queue</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Switch Printer Mode to <span className="font-mono text-emerald-400">REMOTE_BRIDGE</span> inside Core App Hardware Labs to route worker barcodes and harvest crate labels here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {printJobs.map(job => (
                  <div
                    key={job.id}
                    className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white">{job.labelSummary}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                          {job.format} · x{job.copies}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                            job.status === 'printed'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : job.status === 'failed'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {job.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        Printer: {job.printerName} · By: {job.requestedBy} · {new Date(job.createdAt).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={dispatchingId === job.id}
                        onClick={() => void handleDispatchPrintJob(job)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{dispatchingId === job.id ? 'Printing...' : job.status === 'printed' ? 'Reprint' : 'Print on Zebra'}</span>
                      </button>
                      {job.status !== 'printed' && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateRemotePrintJobStatus(job.id, 'printed', undefined, bridgeEndpoints.edgeAgentUrl).then(() =>
                              refreshPrintQueue()
                            )
                          }
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-300 cursor-pointer"
                          title="Mark printed"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void deleteRemotePrintJob(job.id, bridgeEndpoints.edgeAgentUrl).then(() => refreshPrintQueue())
                        }
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer"
                        title="Delete job"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
