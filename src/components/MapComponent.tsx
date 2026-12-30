import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, LayersControl, Polyline, Tooltip, useMapEvents, Polygon, LayerGroup, CircleMarker, Circle } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet-editable';
import { toast } from 'sonner';
import { useLanguage } from '../contexts/LanguageContext';
import type { PlantationFeature, ActiveDrawingTool, FeatureType, Layer, AreaPlantationFeature, LinePlantationFeature, SeedlingPlantationFeature, SeedlingCondition, NotePlantationFeature, Template, User, OperationalLog, HarvestLog, Crop, WorkAssignment } from '../types';
import { isValidCoordinate } from '../types';
import { SearchIcon, XIcon, LeafIcon, TractorIcon, ChevronRightIcon, TagIcon, MapPinIcon } from './Icons';
import { GripHorizontal, PenTool } from 'lucide-react';
import { getSphericalPolygonArea, calculateLineLength } from '../services/geospatialService';
import type { LiveMapShowcase } from './FloatingCommunicationHub';
import { safeStorage } from '../services/storageService';
import type { PlantationCamera, DroneFlightMission } from '../types/hardwareContract';
import { computeFovConePolygon, computeBlindZonePolygon, computeBlindZoneDistanceM } from '../utils/cameraGeospatial';
import { isTaskAreaFeature, getTaskVisualStyle, getWorkerActionLabel, detectContainingSector, type TaskAreaCategory } from '../utils/taskMapStyles';

// Fix for default icon issue
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const seedlingColors: { [key in SeedlingCondition]: string } = {
    'Good': '#10b981', // emerald-500
    'Suspicious': '#f59e0b', // amber-500
    'Dried': '#ef4444', // red-500
};

import '../lib/leafletSafety';
import { toSafeLatLngTuple, extractSafePoints, isValidCoordinatePair } from '../lib/leafletSafety';

const DEFAULT_MAP_COLOR = '#3388ff';
const EMPTY_ARRAY: any[] = [];

const isLatLngValid = (p: any): boolean => {
    return toSafeLatLngTuple(p) !== null;
};

const parseGeometry = (geometry: any): any => {
    if (!geometry) return [];
    // If it's a single point
    if (Array.isArray(geometry) && geometry.length === 2 && !Array.isArray(geometry[0]) && typeof geometry[0] !== 'object') {
        const pt = toSafeLatLngTuple(geometry);
        return pt ? pt : [];
    }
    if (typeof geometry === 'object' && geometry !== null && !Array.isArray(geometry)) {
        const pt = toSafeLatLngTuple(geometry);
        if (pt) return pt;
    }
    return extractSafePoints(geometry);
};

const extractAllFeatures = (featuresList: PlantationFeature[]): PlantationFeature[] => {
    const map = new Map<string, PlantationFeature>();
    
    const traverse = (item: any) => {
        if (!item || !item.id) return;
        if (!map.has(item.id)) {
            map.set(item.id, item);
        }
        if (Array.isArray(item.bundledLines)) {
            item.bundledLines.forEach((line: any) => {
                const enrichedLine = { 
                    ...line, 
                    parentId: line.parentId || item.id, 
                    layerId: line.layerId || item.layerId,
                    isVisible: line.isVisible !== false
                };
                traverse(enrichedLine);
            });
        }
        if (Array.isArray(item.bundledSeedlings)) {
            item.bundledSeedlings.forEach((seed: any) => {
                const enrichedSeed = { 
                    ...seed, 
                    parentId: seed.parentId || item.id, 
                    layerId: seed.layerId || item.layerId,
                    isVisible: seed.isVisible !== false
                };
                traverse(enrichedSeed);
            });
        }
    };
    
    featuresList.forEach(traverse);
    return Array.from(map.values());
};

const seedlingIconCache = new Map<string, L.DivIcon>();

const escapeHtml = (str: string): string => {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
};

const createPencilSketchBadgeIcon = (feature: PlantationFeature, lineLength: number, isSelected: boolean) => {
    const hasComment = Boolean(feature.comment && feature.comment.trim());
    const isCommentVisible = feature.showCommentOnMap !== false;
    const sanitizedComment = feature.comment ? escapeHtml(feature.comment) : '';

    const html = `
        <div class="flex flex-col items-center select-none pointer-events-auto filter drop-shadow-xl" style="transform: translate(-50%, -50%);">
            <!-- Top Draft Pencil Badge -->
            <div 
                onclick="event.stopPropagation(); window.dispatchEvent(new CustomEvent('agrimap:open-pencil-modal', { detail: { featureId: '${feature.id}' } }))"
                class="flex items-center gap-1.5 px-3 py-1 bg-white/95 hover:bg-white text-slate-900 border border-slate-300 rounded-full shadow-md text-[10px] font-black uppercase tracking-wider cursor-pointer transition-all hover:scale-105 active:scale-95 ${isSelected ? 'ring-2 ring-blue-500 border-blue-400' : ''}"
                title="Pencil sketch (${lineLength.toFixed(1)}m) - Click to open conversion and comment options"
            >
                <span class="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
                <span>✏️ DRAFT PENCIL</span>
                <span class="text-amber-600 font-mono font-black">${lineLength.toFixed(1)}M</span>
            </div>

            <!-- Below Draft Pencil: Comment & Toggle on / Remove -->
            ${hasComment ? `
                <div class="mt-1.5 flex flex-col items-center">
                    ${isCommentVisible ? `
                        <div class="bg-slate-950/95 backdrop-blur-xl border border-amber-400/90 text-white rounded-2xl px-3 py-2 shadow-2xl max-w-[260px] text-center animate-in fade-in zoom-in-95 duration-150">
                            <div class="flex items-center justify-between gap-2 border-b border-slate-800 pb-1 mb-1 text-[9px]">
                                <span class="text-amber-400 font-black flex items-center gap-1">
                                    <span>💬</span> <span>Comment</span>
                                </span>
                                <div class="flex items-center gap-1">
                                    <button 
                                        onclick="event.stopPropagation(); window.dispatchEvent(new CustomEvent('agrimap:toggle-pencil-comment', { detail: { featureId: '${feature.id}' } }))"
                                        class="px-2 py-0.5 bg-slate-800 hover:bg-amber-600 text-slate-300 hover:text-white rounded-lg text-[8px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                                        title="Toggle comment off (hide on map)"
                                    >
                                        Toggle
                                    </button>
                                    <button 
                                        onclick="event.stopPropagation(); window.dispatchEvent(new CustomEvent('agrimap:remove-pencil-comment', { detail: { featureId: '${feature.id}' } }))"
                                        class="px-1.5 py-0.5 bg-slate-800 hover:bg-red-600 text-slate-400 hover:text-white rounded-lg text-[8px] font-black uppercase transition-colors cursor-pointer"
                                        title="Remove comment"
                                    >
                                        ✕
                                    </button>
                                </div>
                            </div>
                            <p class="text-[11px] font-medium text-slate-100 leading-snug break-words">
                                ${sanitizedComment}
                            </p>
                        </div>
                    ` : `
                        <button 
                            onclick="event.stopPropagation(); window.dispatchEvent(new CustomEvent('agrimap:toggle-pencil-comment', { detail: { featureId: '${feature.id}' } }))"
                            class="px-2.5 py-1 bg-slate-900/95 hover:bg-amber-600 text-amber-300 hover:text-white border border-slate-700/80 rounded-full text-[9px] font-black uppercase tracking-wider shadow-lg transition-all flex items-center gap-1 cursor-pointer"
                            title="Comment is hidden. Click to toggle on map"
                        >
                            <span>💬 Toggle Comment</span>
                        </button>
                    `}
                </div>
            ` : isSelected ? `
                <div class="mt-1">
                    <button 
                        onclick="event.stopPropagation(); window.dispatchEvent(new CustomEvent('agrimap:open-pencil-modal', { detail: { featureId: '${feature.id}' } }))"
                        class="px-2 py-0.5 bg-slate-900/90 hover:bg-blue-600 text-slate-300 hover:text-white rounded-full text-[8px] font-bold shadow transition-colors cursor-pointer"
                    >
                        + Add Comment
                    </button>
                </div>
            ` : ''}
        </div>
    `;

    return L.divIcon({
        className: 'bg-transparent border-none',
        html,
        iconSize: [280, 100],
        iconAnchor: [140, 20]
    });
};
const createSeedlingIcon = (condition: SeedlingCondition, isSelected: boolean) => {
    const key = `${condition}_${isSelected}`;
    let icon = seedlingIconCache.get(key);
    if (!icon) {
        icon = L.divIcon({
            html: `<div style="background-color: ${seedlingColors[condition] || '#a3a3a3'}; width: ${isSelected ? '20px' : '14px'}; height: ${isSelected ? '20px' : '14px'}; border-radius: 50%; border: 2.5px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.4); transition: all 0.2s;"></div>`,
            className: 'seedling-marker-icon',
            iconSize: [20, 20],
            iconAnchor: [10, 10],
        });
        seedlingIconCache.set(key, icon);
    }
    return icon;
};

/**
 * High-performance Canvas layer for rendering hundreds or thousands of seedlings
 * with viewport culling & zoom-based LOD so tablets stay responsive at 60 FPS.
 */
interface MapPaneRenderers {
    boundarySvg: L.SVG;
    sectorSvg: L.SVG;
    taskSvg: L.SVG;
    trenchSvg: L.SVG;
    seedlingCanvas: L.Canvas;
}

const MapPanesInitializer: React.FC<{
    prioritizeTasks?: boolean;
    onReady: (map: L.Map, renderers: MapPaneRenderers) => void;
}> = ({ prioritizeTasks = false, onReady }) => {
    const map = useMap();
    const onReadyRef = useRef(onReady);
    onReadyRef.current = onReady;
    const renderersRef = useRef<MapPaneRenderers | null>(null);

    useEffect(() => {
        if (!map) return;

        const ensurePane = (name: string, zIndex: number, pointerEventsNone = true) => {
            let pane = map.getPane(name);
            if (!pane) {
                pane = map.createPane(name);
            }
            pane.style.zIndex = String(zIndex);
            if (pointerEventsNone) {
                pane.style.pointerEvents = 'none';
            }
            return pane;
        };

        ensurePane('boundaryPane', 405, true);
        ensurePane('sectorPane', 415, true);
        ensurePane('trenchPane', prioritizeTasks ? 425 : 435, true);
        ensurePane('taskPane', prioritizeTasks ? 438 : 426, true);
        ensurePane('seedlingPane', 445, true);

        if (!renderersRef.current) {
            renderersRef.current = {
                boundarySvg: L.svg({ pane: 'boundaryPane', padding: 0.5 }),
                sectorSvg: L.svg({ pane: 'sectorPane', padding: 0.5 }),
                taskSvg: L.svg({ pane: 'taskPane', padding: 0.5 }),
                trenchSvg: L.svg({ pane: 'trenchPane', padding: 0.5 }),
                seedlingCanvas: L.canvas({ pane: 'seedlingPane', padding: 0.4, tolerance: 8 }),
            };
        }

        onReadyRef.current(map, renderersRef.current);
    }, [map, prioritizeTasks]);

    return null;
};

const SeedlingCanvasLayer: React.FC<{
    layerGroup: L.LayerGroup | null;
    seedlingFeatures: PlantationFeature[];
    selectedFeatureIds: string[];
    highlightedFeatureIds: string[];
    editingGeometryId?: string | null;
    canvasRenderer?: L.Canvas | null;
    onPriorityClick?: () => void;
    onSelectFeature: (id: string | null, options?: { event?: MouseEvent; fromPanel?: boolean }) => void;
    onContextMenuFeature?: (feature: PlantationFeature, screenPoint: { x: number; y: number }, coordinates?: { lat: number; lng: number }) => void;
}> = React.memo(({
    layerGroup,
    seedlingFeatures,
    selectedFeatureIds,
    highlightedFeatureIds,
    editingGeometryId,
    canvasRenderer,
    onPriorityClick,
    onSelectFeature,
    onContextMenuFeature
}) => {
    const map = useMap();
    const rendererRef = useRef<L.Canvas | null>(null);
    const selectRef = useRef(onSelectFeature);
    const contextRef = useRef(onContextMenuFeature);
    const priorityClickRef = useRef(onPriorityClick);
    selectRef.current = onSelectFeature;
    contextRef.current = onContextMenuFeature;
    priorityClickRef.current = onPriorityClick;

    const [viewportTick, setViewportTick] = useState(0);

    // Pre-parse valid coordinates once per feature list change
    const parsedSeedlings = useMemo(() => {
        const list: { feature: SeedlingPlantationFeature; lat: number; lng: number }[] = [];
        for (let i = 0; i < seedlingFeatures.length; i++) {
            const f = seedlingFeatures[i] as SeedlingPlantationFeature;
            const pt = parseGeometry(f.geometry);
            if (isLatLngValid(pt)) {
                list.push({ feature: f, lat: Number(pt[0]), lng: Number(pt[1]) });
            }
        }
        return list;
    }, [seedlingFeatures]);

    useEffect(() => {
        if (!map) return;
        let rafId = 0;
        const scheduleRefresh = () => {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
                setViewportTick(v => v + 1);
            });
        };
        map.on('moveend zoomend resize', scheduleRefresh);
        return () => {
            if (rafId) cancelAnimationFrame(rafId);
            map.off('moveend zoomend resize', scheduleRefresh);
        };
    }, [map]);

    useEffect(() => {
        if (!map || !layerGroup) return;
        if (!canvasRenderer && !rendererRef.current) {
            rendererRef.current = L.canvas({ padding: 0.4, tolerance: 8 });
        }
        const renderer = canvasRenderer || rendererRef.current!;

        layerGroup.clearLayers();
        if (parsedSeedlings.length === 0) return;

        const bounds = map.getBounds().pad(0.2);
        const zoom = map.getZoom();
        const selectedSet = new Set(selectedFeatureIds);
        const highlightedSet = new Set(highlightedFeatureIds);

        const inViewport: typeof parsedSeedlings = [];
        const priorityItems: typeof parsedSeedlings = [];

        for (let i = 0; i < parsedSeedlings.length; i++) {
            const item = parsedSeedlings[i];
            if (editingGeometryId && item.feature.id === editingGeometryId) continue;
            if (selectedSet.has(item.feature.id) || highlightedSet.has(item.feature.id)) {
                priorityItems.push(item);
                continue;
            }
            if (bounds.contains([item.lat, item.lng])) {
                inViewport.push(item);
            }
        }

        // Adaptive cap to keep tablet frames smooth even when zoomed far out over huge farms
        const maxRegularMarkers = zoom < 15 ? 450 : zoom < 17 ? 1400 : 3200;
        const stride = inViewport.length > maxRegularMarkers ? Math.ceil(inViewport.length / maxRegularMarkers) : 1;
        const baseRadius = zoom >= 20 ? 6.5 : zoom >= 18 ? 5 : zoom >= 16 ? 3.8 : 2.8;
        const baseWeight = zoom >= 18 ? 1.5 : 0.75;
        const enableTooltip = zoom >= 18;

        const addCanvasDot = (
            item: { feature: SeedlingPlantationFeature; lat: number; lng: number },
            isSelected: boolean,
            isHighlighted: boolean
        ) => {
            const f = item.feature;
            const condition = f.condition || 'Good';
            const fillColor = seedlingColors[condition] || '#10b981';

            const marker = L.circleMarker([item.lat, item.lng], {
                renderer,
                radius: isSelected ? Math.max(8, baseRadius + 2) : isHighlighted ? Math.max(7, baseRadius + 1.5) : baseRadius,
                color: isSelected ? '#ef4444' : isHighlighted ? '#3b82f6' : '#ffffff',
                weight: isSelected ? 3 : isHighlighted ? 2.5 : baseWeight,
                fillColor,
                fillOpacity: 0.95,
                interactive: true,
                bubblingMouseEvents: false,
                ...({ id: f.id } as any)
            });

            marker.on('click', (e: L.LeafletMouseEvent) => {
                priorityClickRef.current?.();
                L.DomEvent.stopPropagation(e);
                if (e.originalEvent) {
                    L.DomEvent.stopPropagation(e.originalEvent);
                }
                selectRef.current(f.id, { event: e.originalEvent });
            });

            marker.on('contextmenu', (e: L.LeafletMouseEvent) => {
                priorityClickRef.current?.();
                L.DomEvent.stopPropagation(e);
                if (e.originalEvent) {
                    L.DomEvent.stopPropagation(e.originalEvent);
                    e.originalEvent.preventDefault();
                }
                selectRef.current(f.id, { event: e.originalEvent });
                if (contextRef.current && e.originalEvent) {
                    contextRef.current(
                        f,
                        { x: e.originalEvent.clientX, y: e.originalEvent.clientY },
                        { lat: item.lat, lng: item.lng }
                    );
                }
            });

            if (enableTooltip || isSelected) {
                const safeName = escapeHtml(f.name || 'Seedling');
                const safeVariety = f.cropVariety ? escapeHtml(f.cropVariety) : '';
                const html = `<div style="font-weight:700;font-size:10px;line-height:1.25;">${safeName}${safeVariety ? `<div style="color:#34d399;font-size:9px;margin-top:2px;">${safeVariety}</div>` : ''}</div>`;
                marker.bindTooltip(html, {
                    direction: 'top',
                    offset: [0, -8],
                    opacity: 0.96,
                    className: 'bg-slate-900/95 text-white border border-slate-700 shadow-lg rounded-lg px-2 py-1'
                });
            }

            layerGroup.addLayer(marker);
        };

        for (let i = 0; i < inViewport.length; i += stride) {
            addCanvasDot(inViewport[i], false, false);
        }

        for (let i = 0; i < priorityItems.length; i++) {
            const p = priorityItems[i];
            addCanvasDot(p, selectedSet.has(p.feature.id), highlightedSet.has(p.feature.id));
        }
    }, [map, layerGroup, canvasRenderer, parsedSeedlings, selectedFeatureIds, highlightedFeatureIds, editingGeometryId, viewportTick]);

    useEffect(() => {
        return () => {
            layerGroup?.clearLayers();
        };
    }, [layerGroup]);

    return null;
});

export const getMarkerColorAndPriority = (feature: any) => {
    const isCompleted = (feature as any).status === 'completed';
    const rawPriority = String((feature as any).priority || (feature as any).importance || 'medium').toLowerCase();

    // Default color mapping by priority:
    // urgent -> crimson red (#dc2626)
    // high -> red (#ef4444)
    // medium -> amber yellow (#f59e0b)
    // low -> slate grey (#64748b)
    let defaultColor = '#f59e0b';
    if (rawPriority === 'urgent') defaultColor = '#dc2626';
    else if (rawPriority === 'high') defaultColor = '#ef4444';
    else if (rawPriority === 'low') defaultColor = '#64748b';

    // If custom color is explicitly set on feature (and not the legacy grey placeholder), honor it
    let finalColor = defaultColor;
    if (feature.customColor) {
        finalColor = feature.customColor;
    } else if (feature.color && feature.color !== '#a3a3a3' && feature.color !== '#cbd5e1') {
        finalColor = feature.color;
    }

    if (isCompleted) {
        return {
            color: '#10b981',
            isCompleted: true,
            priority: rawPriority,
            pulse: false
        };
    }

    const pulse = rawPriority === 'urgent' || rawPriority === 'high';
    return {
        color: finalColor,
        isCompleted: false,
        priority: rawPriority,
        pulse
    };
};

const createMonitoringIcon = (feature: NotePlantationFeature | any) => {
    const size = feature.iconSize || 30;
    const { color, isCompleted, pulse } = getMarkerColorAndPriority(feature);
    const opacity = isCompleted ? 0.8 : 1;

    // Pulse wave for High / Urgent importance markers
    const pulseRing = pulse
        ? `<div style="position: absolute; inset: -5px; border-radius: 50%; border: 2.5px solid ${color}; opacity: 0.8; animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite; pointer-events: none;"></div>`
        : '';

    const priorityPip = pulse
        ? `<div style="position: absolute; top: -3px; right: -3px; width: 10px; height: 10px; border-radius: 50%; background-color: #ef4444; border: 2px solid white; box-shadow: 0 1px 4px rgba(0,0,0,0.35);"></div>`
        : '';

    const html = `
        <div style="position: relative; width: ${size}px; height: ${size}px; display: flex; align-items: center; justify-content: center;">
            ${pulseRing}
            <div style="
                width: ${size}px; 
                height: ${size}px; 
                border-radius: 50%; 
                background-color: ${color}; 
                border: 2.5px solid #ffffff; 
                box-shadow: 0 3px 8px rgba(0,0,0,0.4), 0 0 0 1px rgba(0,0,0,0.15); 
                display: flex; 
                align-items: center; 
                justify-content: center; 
                opacity: ${opacity};
                transition: all 0.2s ease;
                cursor: pointer;
            ">
                ${isCompleted ? `
                    <svg width="${size * 0.55}" height="${size * 0.55}" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                ` : `
                    <div style="width: ${size * 0.35}px; height: ${size * 0.35}px; border-radius: 50%; background-color: #ffffff; opacity: 0.95;"></div>
                `}
            </div>
            ${priorityPip}
        </div>
    `;

    return L.divIcon({ 
        html, 
        className: 'agrimap-point-marker', 
        iconSize: [size, size], 
        iconAnchor: [size / 2, size / 2], 
        popupAnchor: [0, -size / 2 - 4] 
    });
};

const createMyLocationIcon = (isGps: boolean) => L.divIcon({
    html: isGps 
        ? `<div class="relative flex items-center justify-center" style="width: 24px; height: 24px;">
             <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
             <span class="relative inline-flex rounded-full h-4 w-4 bg-blue-600 border-2 border-white shadow-lg"></span>
           </div>`
        : `<div class="relative flex items-center justify-center animate-bounce" style="width: 32px; height: 32px;">
             <span class="absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-20"></span>
             <svg class="w-6 h-6 text-rose-600 filter drop-shadow-md relative" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
             </svg>
           </div>`,
    className: 'custom-location-icon',
    iconSize: [32, 32],
    iconAnchor: [16, 16]
});

const createGpsDeviceIcon = (dev: any) => {
    const isWorker = dev.type === 'worker_jacket';
    const isTractor = dev.type === 'vehicle_tractor';
    const isAlert = dev.status === 'GEOFENCE_ALERT';
    const isOnline = dev.status === 'ONLINE';
    const color = isAlert ? '#ef4444' : isWorker ? '#0284c7' : isTractor ? '#16a34a' : '#f59e0b';
    const iconGlyph = isWorker ? '🦺' : isTractor ? '🚜' : '🚛';
    const title = dev.assignedTo || dev.name;

    const html = `
        <div style="position: relative; display: flex; flex-direction: column; align-items: center; cursor: pointer;">
            <div style="position: relative; width: 34px; height: 34px; border-radius: 50%; background: ${color}; border: 2.5px solid #ffffff; box-shadow: 0 4px 10px rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; font-size: 16px;">
                ${iconGlyph}
                ${isOnline ? `
                    <div style="position: absolute; top: -2px; right: -2px; width: 10px; height: 10px; border-radius: 50%; background: #22c55e; border: 2px solid #ffffff;"></div>
                ` : ''}
            </div>
            <div style="margin-top: 3px; background: rgba(15, 23, 42, 0.9); color: #ffffff; padding: 2px 6px; border-radius: 6px; font-size: 9px; font-weight: 900; letter-spacing: 0.05em; text-transform: uppercase; white-space: nowrap; border: 1px solid rgba(255,255,255,0.2); box-shadow: 0 2px 5px rgba(0,0,0,0.3); pointer-events: none;">
                ${title.split(' ')[0]} • ${dev.speedKmh} km/h
            </div>
        </div>
    `;

    return L.divIcon({
        html,
        className: 'agrimap-gps-device-marker',
        iconSize: [80, 56],
        iconAnchor: [40, 24],
        popupAnchor: [0, -28]
    });
};

const createCameraMarkerIcon = (cam: PlantationCamera, isSelected: boolean = false) => {
    const azimuth = cam.azimuthDeg || 0;
    const html = `
        <div class="relative w-12 h-12 flex items-center justify-center select-none touch-none">
            <div class="absolute inset-0 rounded-full bg-blue-500/20 animate-ping pointer-events-none"></div>
            <div class="relative w-9 h-9 rounded-2xl bg-slate-950 border-2 ${isSelected ? 'border-emerald-400 shadow-emerald-500/50 scale-110' : 'border-blue-500 shadow-blue-500/40'} shadow-xl flex items-center justify-center transition-all hover:scale-110 cursor-grab active:cursor-grabbing">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${isSelected ? '#34d399' : '#60a5fa'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                </svg>
                <div class="absolute -top-1 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[6px] border-b-cyan-400" style="transform: rotate(${azimuth}deg) translateY(-8px);"></div>
            </div>
            <div class="absolute -bottom-1 px-1.5 py-0.2 bg-slate-950 text-white border border-slate-700 rounded font-mono text-[8px] font-black shadow pointer-events-none whitespace-nowrap">
                CH0${cam.channel}
            </div>
        </div>
    `;
    return L.divIcon({
        className: 'agrimap-camera-marker touch-none',
        html,
        iconSize: [48, 48],
        iconAnchor: [24, 24],
        popupAnchor: [0, -26]
    });
};

const createDroneWaypointIcon = (label: string, isHome: boolean = false, isReturn: boolean = false) => {
    const bg = isHome ? '#10b981' : isReturn ? '#f59e0b' : '#06b6d4';
    const html = `
        <div style="position: relative; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; transform: translate(-50%, -50%);">
            <div style="width: 24px; height: 24px; border-radius: 50%; background-color: ${bg}; border: 2.5px solid #ffffff; box-shadow: 0 2px 8px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-family: monospace; font-weight: 900; font-size: 10px; color: #ffffff;">
                ${label}
            </div>
        </div>
    `;
    return L.divIcon({
        className: 'agrimap-drone-waypoint-marker',
        html,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -16]
    });
};

const createDroneFlightIcon = (headingDeg: number = 0) => {
    const html = `
        <div style="position: relative; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; transform: translate(-50%, -50%) rotate(${headingDeg}deg); transition: transform 0.2s ease;">
            <div style="position: absolute; inset: -3px; border-radius: 50%; border: 2px dashed #06b6d4; animation: spin 4s linear infinite;"></div>
            <div style="width: 32px; height: 32px; border-radius: 10px; background-color: #0f172a; border: 2px solid #38bdf8; box-shadow: 0 0 15px rgba(56, 189, 248, 0.7); display: flex; align-items: center; justify-content: center;">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
                    <path d="M2 17l10 5 10-5"></path>
                    <path d="M2 12l10 5 10-5"></path>
                </svg>
            </div>
        </div>
    `;
    return L.divIcon({
        className: 'agrimap-drone-flight-marker',
        html,
        iconSize: [38, 38],
        iconAnchor: [19, 19]
    });
};

const MapUpdater: React.FC<{ lat: number; lng: number; zoom: number; hasBounds: boolean }> = ({ lat, lng, zoom, hasBounds }) => {
  const map = useMap();
  const prevPropsRef = useRef<{ lat: number; lng: number; zoom: number }>({ lat, lng, zoom });
  const hasBoundsRef = useRef<boolean>(hasBounds);
  hasBoundsRef.current = hasBounds;
  const isInteractingRef = useRef<boolean>(false);

  useMapEvents({
    dragstart() {
      isInteractingRef.current = true;
    },
    movestart() {
      isInteractingRef.current = true;
    },
    zoomstart() {
      isInteractingRef.current = true;
    },
    dragend() {
      isInteractingRef.current = false;
    },
    moveend() {
      isInteractingRef.current = false;
    },
    zoomend() {
      isInteractingRef.current = false;
    }
  });

  useEffect(() => {
    if (!isValidCoordinate([lat, lng]) || !Number.isFinite(zoom)) return;

    const prev = prevPropsRef.current;
    const propCenterChanged = Math.abs(prev.lat - lat) > 0.0005 || Math.abs(prev.lng - lng) > 0.0005;
    const propZoomChanged = Math.abs(prev.zoom - zoom) > 0.25;

    // Always record the latest incoming props (NEVER overwrite with user pan/zoom!)
    prevPropsRef.current = { lat, lng, zoom };

    // Only move the map if the parent explicitly changed center/zoom props and no flyToBounds is active
    if (!propCenterChanged && !propZoomChanged) return;
    if (hasBoundsRef.current) return;

    try {
      const currentCenter = map.getCenter();
      const currentZoom = map.getZoom();
      const targetLatLng = L.latLng(lat, lng);

      const dist = currentCenter ? currentCenter.distanceTo(targetLatLng) : 999;
      const zoomDiff = Number.isFinite(currentZoom) ? Math.abs(currentZoom - zoom) : 99;

      // Ignore echoed updates where the map is already at the user's panned/zoomed position
      if (!isInteractingRef.current && (dist > 35 || zoomDiff > 0.35)) {
        map.setView([lat, lng], zoom, { animate: dist > 300 });
      }
    } catch (e) {
      console.error("Map setView failed:", e);
    }
  }, [lat, lng, zoom, map]);

  return null;
};

/**
 * Guards precision tablet touchpads from hijacking page zoom (ctrl+wheel pinch)
 * and prevents browser gesture overscroll while interacting with the map.
 */
const TouchpadSmoothGuard: React.FC = () => {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      // Precision touchpad pinch-to-zoom fires wheel events with ctrlKey=true;
      // prevent the browser from zooming the whole page so Leaflet handles map zoom cleanly.
      if (e.ctrlKey) {
        e.preventDefault();
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheel);
    };
  }, [map]);
  return null;
};

const CustomZoomControls: React.FC<{ topOffsetClass?: string }> = ({ topOffsetClass = 'top-14 right-2.5 sm:right-3' }) => {
  const map = useMap();
  return (
    <div className={`absolute ${topOffsetClass} z-[1001] flex flex-col bg-white/95 backdrop-blur-md rounded-xl shadow-lg border border-slate-200/90 overflow-hidden pointer-events-auto select-none`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          map.zoomIn();
        }}
        className="w-8 h-8 min-h-0 hover:bg-slate-100 text-slate-800 active:text-blue-600 font-bold text-base flex items-center justify-center transition-colors cursor-pointer border-b border-slate-100"
        title="Zoom In (+)"
        aria-label="Zoom In"
      >
        +
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          map.zoomOut();
        }}
        className="w-8 h-8 min-h-0 hover:bg-slate-100 text-slate-800 active:text-blue-600 font-bold text-base flex items-center justify-center transition-colors cursor-pointer"
        title="Zoom Out (−)"
        aria-label="Zoom Out"
      >
        −
      </button>
    </div>
  );
};

const ResizeHandler: React.FC = () => {
    const map = useMap();
    useEffect(() => {
        let active = true;
        let rafId: number | null = null;
        let settleTimer: ReturnType<typeof setTimeout> | null = null;

        const safeInvalidate = () => {
            if (!active) return;
            try {
                if ((map as any)._loaded && (map as any)._container) {
                    map.invalidateSize({ animate: false, pan: false });
                }
            } catch {
                // Ignore resize errors during rapid module switching
            }
        };

        const scheduleInvalidate = () => {
            if (!active) return;
            if (rafId !== null) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
                safeInvalidate();
            });
            if (settleTimer) clearTimeout(settleTimer);
            settleTimer = setTimeout(safeInvalidate, 180);
        };

        const disarmZoom = () => {
            active = false;
            try {
                (map as any)._animatingZoom = false;
                if ((map as any)._zoomAnimated && (map as any)._mapPane) {
                    (map as any)._stop?.();
                }
            } catch {
                // Ignore teardown errors
            }
        };

        map.on('unload', disarmZoom);

        const initTimer = setTimeout(safeInvalidate, 100);

        let ro: ResizeObserver | null = null;
        try {
            const container = map.getContainer();
            if (container && typeof ResizeObserver !== 'undefined') {
                ro = new ResizeObserver(() => {
                    scheduleInvalidate();
                });
                ro.observe(container);
                if (container.parentElement) {
                    ro.observe(container.parentElement);
                }
            }
        } catch {
            // Ignore ResizeObserver setup errors
        }

        window.addEventListener('resize', scheduleInvalidate);

        return () => {
            clearTimeout(initTimer);
            if (settleTimer) clearTimeout(settleTimer);
            if (rafId !== null) cancelAnimationFrame(rafId);
            ro?.disconnect();
            window.removeEventListener('resize', scheduleInvalidate);
            disarmZoom();
            map.off('unload', disarmZoom);
        };
    }, [map]);
    return null;
};

const escapeLabelHtml = (str: string) =>
    str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const extractSeedlingNumber = (name: string | undefined, fallbackIndex: number): string => {
    if (!name) return String(fallbackIndex);
    const hashMatch = name.match(/#\s*(\d+)/);
    if (hashMatch) return hashMatch[1];
    const trailingMatch = name.match(/(\d+)\s*\)?$/);
    if (trailingMatch) return trailingMatch[1];
    const anyNum = name.match(/(\d+)/);
    return anyNum ? anyNum[1] : String(fallbackIndex);
};

interface ScreenRect {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

const rectsOverlap = (a: ScreenRect, b: ScreenRect): boolean =>
    !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);

interface ZoomAwareLabelsLayerProps {
    lineFeatures: PlantationFeature[];
    seedlingFeatures: PlantationFeature[];
    isKa: boolean;
}

/**
 * Zoom-aware, collision-culled map labels:
 * - Trenches (ბაზოები): at zoom >= 19, displays trench name & number aligned directly along the trench line.
 * - Seedlings (ნერგები): at zoom >= 20, displays ONLY the seedling number, strictly culled so numbers never overlap each other or trenches.
 */
const ZoomAwareLabelsLayer: React.FC<ZoomAwareLabelsLayerProps> = ({
    lineFeatures,
    seedlingFeatures,
    isKa
}) => {
    const map = useMap();
    const [viewportTick, setViewportTick] = useState(0);

    useEffect(() => {
        const trigger = () => setViewportTick(t => t + 1);
        map.on('zoomend', trigger);
        map.on('moveend', trigger);
        map.on('resize', trigger);
        return () => {
            map.off('zoomend', trigger);
            map.off('moveend', trigger);
            map.off('resize', trigger);
        };
    }, [map]);

    const computedLabels = useMemo(() => {
        const zoom = map.getZoom();
        if (zoom < 19) {
            return {
                trenches: [] as Array<{ id: string; latlng: [number, number]; text: string; angleDeg: number }>,
                seedlings: [] as Array<{ id: string; latlng: [number, number]; num: string }>
            };
        }

        let bounds: L.LatLngBounds;
        try {
            bounds = map.getBounds().pad(0.08);
        } catch {
            return { trenches: [], seedlings: [] };
        }

        const occupiedRects: ScreenRect[] = [];
        const trenchLabels: Array<{ id: string; latlng: [number, number]; text: string; angleDeg: number }> = [];
        const seedlingLabels: Array<{ id: string; latlng: [number, number]; num: string }> = [];

        // 1. Trenches (ბაზოები): Name + Number aligned directly along the trench line
        let trenchCounter = 0;
        for (let i = 0; i < lineFeatures.length; i++) {
            if (trenchLabels.length >= 140) break;
            const f = lineFeatures[i];
            const isTrench =
                f.type === 'trench' ||
                (f.type === 'line' && ((f as any).lineType === 'row' || !(f as any).lineType));
            if (!isTrench) continue;

            const geom = parseGeometry(f.geometry);
            if (!Array.isArray(geom) || geom.length < 2) continue;
            const validPts = geom.filter(p => isLatLngValid(p)) as [number, number][];
            if (validPts.length < 2) continue;

            // Quick viewport rejection check
            let anyInView = false;
            for (let k = 0; k < validPts.length; k++) {
                if (bounds.contains(validPts[k])) {
                    anyInView = true;
                    break;
                }
            }
            if (!anyInView) {
                const lineBounds = L.latLngBounds(validPts);
                if (!bounds.intersects(lineBounds)) continue;
            }

            trenchCounter++;

            // Project vertices to screen pixels to find true screen length, midpoint, and tangent angle
            const screenPts = validPts.map(pt => map.latLngToContainerPoint(pt));
            let totalScreenLen = 0;
            const segLens: number[] = [];
            for (let s = 0; s < screenPts.length - 1; s++) {
                const len = Math.hypot(screenPts[s + 1].x - screenPts[s].x, screenPts[s + 1].y - screenPts[s].y);
                segLens.push(len);
                totalScreenLen += len;
            }

            // Skip trenches that are too short on screen to hold a readable label without spilling off the line
            if (totalScreenLen < 34) continue;

            // Find exact midpoint along polyline
            let targetDist = totalScreenLen / 2;
            let midLat = validPts[0][0];
            let midLng = validPts[0][1];
            let angleDeg = 0;
            let midScreenX = screenPts[0].x;
            let midScreenY = screenPts[0].y;

            for (let s = 0; s < segLens.length; s++) {
                const sl = segLens[s];
                if (targetDist <= sl || s === segLens.length - 1) {
                    const ratio = sl > 0 ? Math.max(0, Math.min(1, targetDist / sl)) : 0.5;
                    midLat = validPts[s][0] + (validPts[s + 1][0] - validPts[s][0]) * ratio;
                    midLng = validPts[s][1] + (validPts[s + 1][1] - validPts[s][1]) * ratio;
                    midScreenX = screenPts[s].x + (screenPts[s + 1].x - screenPts[s].x) * ratio;
                    midScreenY = screenPts[s].y + (screenPts[s + 1].y - screenPts[s].y) * ratio;
                    const dx = screenPts[s + 1].x - screenPts[s].x;
                    const dy = screenPts[s + 1].y - screenPts[s].y;
                    angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
                    break;
                }
                targetDist -= sl;
            }

            // Keep text upright (-90° to +90°)
            if (angleDeg > 90) angleDeg -= 180;
            if (angleDeg < -90) angleDeg += 180;

            const rawName = (f.name || '').trim();
            const labelText = rawName
                ? rawName.length > 22
                    ? `${rawName.slice(0, 21)}…`
                    : rawName
                : `${isKa ? 'ბაზო' : 'Row'} #${trenchCounter}`;

            const labelW = Math.min(132, Math.max(36, labelText.length * 6.2 + 14));
            const labelH = 16;

            // Only show if label fits nicely along the trench length
            if (labelW > totalScreenLen + 14) continue;

            // Compute rotated bounding box footprint in screen space + 4px safety margin
            const rad = (Math.abs(angleDeg) * Math.PI) / 180;
            const cosA = Math.cos(rad);
            const sinA = Math.sin(rad);
            const halfW = (labelW * cosA + labelH * sinA) / 2 + 4;
            const halfH = (labelW * sinA + labelH * cosA) / 2 + 4;

            const rect: ScreenRect = {
                x1: midScreenX - halfW,
                y1: midScreenY - halfH,
                x2: midScreenX + halfW,
                y2: midScreenY + halfH
            };

            let collides = false;
            for (let r = 0; r < occupiedRects.length; r++) {
                if (rectsOverlap(rect, occupiedRects[r])) {
                    collides = true;
                    break;
                }
            }
            if (collides) continue;

            occupiedRects.push(rect);
            trenchLabels.push({
                id: f.id,
                latlng: [midLat, midLng],
                text: labelText,
                angleDeg: Math.round(angleDeg * 10) / 10
            });
        }

        // 2. Seedlings (ნერგები): ONLY the number at zoom >= 20, strictly non-overlapping
        if (zoom >= 20) {
            const minSeedlingGapPx = zoom >= 22 ? 17 : 21;
            const halfSeedBox = minSeedlingGapPx / 2;

            for (let i = 0; i < seedlingFeatures.length; i++) {
                if (seedlingLabels.length >= 220) break;
                const f = seedlingFeatures[i];
                const pt = parseGeometry(f.geometry);
                if (!isLatLngValid(pt)) continue;
                const latlng: [number, number] = [Number(pt[0]), Number(pt[1])];
                if (!bounds.contains(latlng)) continue;

                const screenPt = map.latLngToContainerPoint(latlng);
                const seedRect: ScreenRect = {
                    x1: screenPt.x - halfSeedBox,
                    y1: screenPt.y - halfSeedBox,
                    x2: screenPt.x + halfSeedBox,
                    y2: screenPt.y + halfSeedBox
                };

                let collides = false;
                for (let r = 0; r < occupiedRects.length; r++) {
                    if (rectsOverlap(seedRect, occupiedRects[r])) {
                        collides = true;
                        break;
                    }
                }
                if (collides) continue;

                occupiedRects.push(seedRect);
                seedlingLabels.push({
                    id: f.id,
                    latlng,
                    num: extractSeedlingNumber(f.name, i + 1)
                });
            }
        }

        return { trenches: trenchLabels, seedlings: seedlingLabels };
    }, [map, lineFeatures, seedlingFeatures, isKa, viewportTick]);

    if (computedLabels.trenches.length === 0 && computedLabels.seedlings.length === 0) {
        return null;
    }

    return (
        <>
            {computedLabels.trenches.map(item => (
                <Marker
                    key={`trench-lbl-${item.id}`}
                    position={item.latlng}
                    interactive={false}
                    keyboard={false}
                    zIndexOffset={450}
                    icon={L.divIcon({
                        className: 'pointer-events-none bg-transparent border-0',
                        html: `<div style="transform:translate(-50%,-50%) rotate(${item.angleDeg}deg);white-space:nowrap;pointer-events:none;display:inline-flex;align-items:center;justify-content:center;padding:1px 6px;border-radius:6px;background:rgba(15,23,42,0.86);color:#f8fafc;border:1px solid rgba(251,191,36,0.55);font-size:9.5px;font-weight:800;letter-spacing:0.02em;line-height:1.25;box-shadow:0 2px 6px rgba(0,0,0,0.35);font-variant-numeric:tabular-nums;">${escapeLabelHtml(item.text)}</div>`,
                        iconSize: [0, 0],
                        iconAnchor: [0, 0]
                    })}
                />
            ))}
            {computedLabels.seedlings.map(item => (
                <Marker
                    key={`seed-lbl-${item.id}`}
                    position={item.latlng}
                    interactive={false}
                    keyboard={false}
                    zIndexOffset={480}
                    icon={L.divIcon({
                        className: 'pointer-events-none bg-transparent border-0',
                        html: `<div style="transform:translate(-50%,-135%);white-space:nowrap;pointer-events:none;display:inline-flex;align-items:center;justify-content:center;min-width:15px;height:15px;padding:0 3px;border-radius:9999px;background:rgba(255,255,255,0.92);color:#0f172a;border:1px solid rgba(16,185,129,0.75);font-size:8.5px;font-weight:800;line-height:1;box-shadow:0 1px 3px rgba(0,0,0,0.28);font-variant-numeric:tabular-nums;">${escapeLabelHtml(item.num)}</div>`,
                        iconSize: [0, 0],
                        iconAnchor: [0, 0]
                    })}
                />
            ))}
        </>
    );
};

const FlyToBoundsUpdater: React.FC<{
  bounds: L.LatLngBoundsExpression | null;
  onComplete?: () => void;
  onSyncView?: (center: [number, number], zoom: number) => void;
}> = ({ bounds, onComplete, onSyncView }) => {
  const map = useMap();
  const onCompleteRef = useRef(onComplete);
  const onSyncViewRef = useRef(onSyncView);
  onCompleteRef.current = onComplete;
  onSyncViewRef.current = onSyncView;
  const lastExecutedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!bounds) {
      lastExecutedKeyRef.current = null;
      return;
    }

    let finished = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (finished) return;
      finished = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      try {
        const c = map.getCenter();
        const z = map.getZoom();
        if (c && Number.isFinite(c.lat) && Number.isFinite(c.lng) && Number.isFinite(z)) {
          onSyncViewRef.current?.(
            [Math.round(c.lat * 100000) / 100000, Math.round(c.lng * 100000) / 100000],
            Math.round(z * 10) / 10
          );
        }
      } catch {
        // Ignore sync errors during teardown
      }
      onCompleteRef.current?.();
    };

    try {
      const getSafeBoundsForLeaflet = (val: any): L.LatLngBounds | null => {
        if (!val) return null;

        if (typeof val.getSouthWest === 'function' && typeof val.getNorthEast === 'function') {
          try {
            const sw = val.getSouthWest();
            const ne = val.getNorthEast();
            if (sw && ne && Number.isFinite(sw.lat) && Number.isFinite(sw.lng) && Number.isFinite(ne.lat) && Number.isFinite(ne.lng)) {
              return L.latLngBounds([[sw.lat, sw.lng], [ne.lat, ne.lng]]);
            }
          } catch {
            // Fall through to generic point extraction
          }
        }

        const castToNumber = (v: any): number => {
          const parsed = typeof v === 'number' ? v : parseFloat(String(v));
          return Number.isFinite(parsed) ? parsed : NaN;
        };

        const points: [number, number][] = [];
        const extractPoints = (item: any) => {
          if (Array.isArray(item)) {
            if (item.length === 2 && !Array.isArray(item[0]) && typeof item[0] !== 'object') {
              const lat = castToNumber(item[0]);
              const lng = castToNumber(item[1]);
              if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                points.push([lat, lng]);
              }
            } else {
              item.forEach(extractPoints);
            }
          } else if (typeof item === 'object' && item !== null) {
            const latVal = item.lat !== undefined ? item.lat : item.latitude;
            const lngVal = item.lng !== undefined ? item.lng : item.longitude;
            const lat = castToNumber(latVal);
            const lng = castToNumber(lngVal);
            if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
              points.push([lat, lng]);
            }
          }
        };

        extractPoints(val);

        if (points.length === 1) {
          return L.latLngBounds([points[0], points[0]]);
        } else if (points.length > 1) {
          return L.latLngBounds(points);
        }
        return null;
      };

      const validated = getSafeBoundsForLeaflet(bounds);
      if (validated && validated.isValid()) {
        const sw = validated.getSouthWest();
        const ne = validated.getNorthEast();
        const boundsKey = `${sw.lat.toFixed(5)},${sw.lng.toFixed(5)}:${ne.lat.toFixed(5)},${ne.lng.toFixed(5)}`;
        if (lastExecutedKeyRef.current === boundsKey) {
          return;
        }
        lastExecutedKeyRef.current = boundsKey;

        const targetCenter = validated.getCenter();
        const currentCenter = map.getCenter();
        const dist = (currentCenter && targetCenter) ? currentCenter.distanceTo(targetCenter) : 999;

        if (dist < 1) {
          finish();
          return;
        }

        map.once('moveend', finish);
        try {
          map.flyToBounds(validated, { padding: [50, 50], duration: 0.85, maxZoom: 18 });
        } catch (err) {
          console.warn("[MapComponent] Handled flyToBounds safely:", err);
          try {
            map.fitBounds(validated, { padding: [50, 50], maxZoom: 18 });
          } catch (_) {
            finish();
          }
        }

        fallbackTimer = setTimeout(finish, 1400);
        return () => {
          map.off('moveend', finish);
          if (fallbackTimer) clearTimeout(fallbackTimer);
        };
      }

      finish();
    } catch (e) {
      console.warn("Invalid bounds for map flyToBounds:", e);
      finish();
    }
  }, [bounds, map]);

  return null;
};

const DrawingHandler: React.FC<{
  tool: string;
  onDrawComplete: (geometry: any) => void;
  activeDrawingTool: ActiveDrawingTool;
  onMapClick?: (latlng: L.LatLng) => void;
  showMeasurementGuide?: boolean;
}> = ({ tool, onDrawComplete, activeDrawingTool, onMapClick, showMeasurementGuide = true }) => {
  const map = useMap();
  const [points, setPoints] = useState<L.LatLng[]>([]);
  const [cursorPos, setCursorPos] = useState<L.LatLng | null>(null);
  const [lastSeedPos, setLastSeedPos] = useState<L.LatLng | null>(null);
  const isSketchingRef = useRef<boolean>(false);

  // Movable Drawing Info Banner State
  const [infoPos, setInfoPos] = useState<{ x: number; y: number } | null>(() => {
      const saved = safeStorage.getItem('agrimap_drawing_info_pos');
      if (saved) {
          try {
              const parsed = JSON.parse(saved);
              if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) return parsed;
          } catch (e) {}
      }
      return null;
  });
  const infoBannerRef = useRef<HTMLDivElement | null>(null);
  const infoDragRef = useRef<{ startX: number; startY: number; startLeft: number; startTop: number } | null>(null);

  const handleInfoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      try {
          e.currentTarget.setPointerCapture(e.pointerId);
      } catch (err) {}
      const rect = infoBannerRef.current?.getBoundingClientRect();
      infoDragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          startLeft: rect ? rect.left : (window.innerWidth / 2 - 150),
          startTop: rect ? rect.top : 80
      };
  };

  const handleInfoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!infoDragRef.current) return;
      e.preventDefault();
      const deltaX = e.clientX - infoDragRef.current.startX;
      const deltaY = e.clientY - infoDragRef.current.startY;
      const newLeft = Math.max(10, Math.min(window.innerWidth - 300, infoDragRef.current.startLeft + deltaX));
      const newTop = Math.max(10, Math.min(window.innerHeight - 80, infoDragRef.current.startTop + deltaY));
      setInfoPos({ x: Math.round(newLeft), y: Math.round(newTop) });
  };

  const handleInfoPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!infoDragRef.current) return;
      try {
          e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (err) {}
      infoDragRef.current = null;
      setInfoPos(curr => {
          if (curr) safeStorage.setItem('agrimap_drawing_info_pos', JSON.stringify(curr));
          return curr;
      });
  };

  useEffect(() => {
    setPoints([]);
    setCursorPos(null);
    isSketchingRef.current = false;
    if (tool) {
        map.getContainer().classList.add('is-drawing');
        map.doubleClickZoom.disable();
    } else {
        map.getContainer().classList.remove('is-drawing');
        map.doubleClickZoom.enable();
        setLastSeedPos(null);
    }
  }, [tool, map]);

  // Global mouseup release to smoothly finish pencil stroke anywhere on the screen
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      if (tool === 'pencil' && isSketchingRef.current) {
        isSketchingRef.current = false;
        try { map.dragging.enable(); } catch (err) {}
        if (points.length >= 2) {
          const final = points.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
          if (final.length >= 2) {
            onDrawComplete(final.map(p => [p.lat, p.lng]));
            setPoints([]);
          }
        }
      }
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, [tool, points, map, onDrawComplete]);

  useMapEvents({
    mousedown(e) {
        if (tool === 'pencil' && e && e.latlng && Number.isFinite(e.latlng.lat) && Number.isFinite(e.latlng.lng)) {
            isSketchingRef.current = true;
            try { map.dragging.disable(); } catch (err) {}
            setPoints([e.latlng]);
        }
    },
    mouseup(e) {
        if (tool === 'pencil' && isSketchingRef.current) {
            isSketchingRef.current = false;
            try { map.dragging.enable(); } catch (err) {}
            if (points.length >= 2) {
                const final = points.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
                if (final.length >= 2) {
                    onDrawComplete(final.map(p => [p.lat, p.lng]));
                    setPoints([]);
                }
            }
        }
    },
    click(e) {
        if (e && e.latlng && Number.isFinite(e.latlng.lat) && Number.isFinite(e.latlng.lng)) {
            if (onMapClick) onMapClick(e.latlng);
            if (!tool) return;
            // Pencil tool is purely freehand click-and-drag: ignore discrete clicks to avoid accidental dots
            if (tool === 'pencil') return;
            if (tool === 'note' || tool === 'seedling' || tool === 'checkpoint' || tool === 'camera') {
                if (tool === 'seedling' && lastSeedPos) {
                    const dist = e.latlng.distanceTo(lastSeedPos);
                    toast.info(`Distance from last seed: ${dist.toFixed(2)}m`, { duration: 2000 });
                }
                if (tool === 'seedling') setLastSeedPos(e.latlng);
                onDrawComplete([e.latlng.lat, e.latlng.lng]);
            } else {
                setPoints(prev => [...prev, e.latlng]);
            }
        }
    },
    dblclick(e) {
        if (!tool) return;
        if (e && e.latlng && Number.isFinite(e.latlng.lat) && Number.isFinite(e.latlng.lng)) {
            if (tool === 'area' || tool === 'line' || tool === 'sector' || tool === 'boundary' || tool === 'trench_subzone') {
                const finalPoints = [...points, e.latlng].filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
                onDrawComplete(finalPoints.map(p => [p.lat, p.lng]));
                setPoints([]);
            } else if (tool === 'pencil') {
                // Ignore double click for pencil to avoid straight line closures
            } else if (tool === 'measure') {
                const finalPoints = [...points, e.latlng].filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
                let totalDist = 0;
                for (let i = 0; i < finalPoints.length - 1; i++) {
                    totalDist += finalPoints[i].distanceTo(finalPoints[i+1]);
                }
                toast.success(`📐 Ruler Measurement Completed! Total Distance: ${totalDist.toFixed(1)} meters`, { duration: 6000 });
                setPoints([]);
                setCursorPos(null);
                onDrawComplete(null);
            }
        }
    },
    mousemove(e) {
        if (tool && points.length > 0) {
            if (e && e.latlng && Number.isFinite(e.latlng.lat) && Number.isFinite(e.latlng.lng)) {
                setCursorPos(e.latlng);
                // Freehand pencil: capture points based on screen pixels for fluid writing and drawing
                if (tool === 'pencil' && isSketchingRef.current) {
                    setPoints(prev => {
                        const last = prev[prev.length - 1];
                        if (!last) return [...prev, e.latlng];
                        try {
                            const lastPx = map.latLngToContainerPoint(last);
                            const currPx = map.latLngToContainerPoint(e.latlng);
                            if (currPx.distanceTo(lastPx) >= 2.5) {
                                return [...prev, e.latlng];
                            }
                        } catch (err) {
                            if (e.latlng.distanceTo(last) >= 0.5) {
                                return [...prev, e.latlng];
                            }
                        }
                        return prev;
                    });
                }
            }
        }
    }
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
            setPoints([]);
            setCursorPos(null);
            isSketchingRef.current = false;
        }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!tool) return null;

  const isArea = tool === 'area' || tool === 'sector' || tool === 'boundary' || tool === 'trench_subzone' || tool === 'operationalLog' as any || tool === 'harvestLog' as any;
  const isPoint = tool === 'note' || tool === 'checkpoint' || tool === 'seedling';
  const isMeasure = tool === 'measure';
  const isPencil = tool === 'pencil';

  if (!isArea && tool !== 'line' && !isPoint && !isMeasure && !isPencil) return null;

  const previewPoints = cursorPos ? [...points, cursorPos] : points;
  
  const currentLength = useMemo(() => {
    if (previewPoints.length < 2) return 0;
    let totalDist = 0;
    for (let i = 0; i < previewPoints.length - 1; i++) {
        totalDist += previewPoints[i].distanceTo(previewPoints[i+1]);
    }
    return totalDist;
  }, [previewPoints]);

  return (
      <LayerGroup>
          {points.length > 0 && showMeasurementGuide && (
              <div 
                  ref={infoBannerRef}
                  onPointerDown={handleInfoPointerDown}
                  onPointerMove={handleInfoPointerMove}
                  onPointerUp={handleInfoPointerUp}
                  style={infoPos ? {
                      position: 'fixed',
                      left: `${infoPos.x}px`,
                      top: `${infoPos.y}px`,
                      transform: 'none',
                      zIndex: 1500
                  } : undefined}
                  className={`pointer-events-auto select-none ${infoPos ? '' : 'absolute top-20 left-1/2 -translate-x-1/2 z-[1000]'}`}
              >
                  <div className="bg-slate-900/95 backdrop-blur-md text-white px-3.5 py-2 rounded-2xl shadow-2xl flex flex-col items-center gap-1 border border-slate-700/80 animate-in fade-in zoom-in duration-200">
                      <div className="flex items-center gap-2">
                        {/* Drag Handle */}
                        <div 
                            className="cursor-move p-0.5 text-slate-400 hover:text-white rounded transition-colors"
                            title="Drag to reposition this measurement banner"
                        >
                            <GripHorizontal size={13} />
                        </div>
                        <div className={`w-2 h-2 rounded-full animate-pulse ${isPencil ? 'bg-amber-400' : 'bg-blue-500'}`} />
                        <p className="text-[10px] font-black uppercase tracking-widest">
                            {points.length} points • {
                                isPencil 
                                    ? 'Pencil Sketch (Drag or click to draw freely • Double-click or release to complete)'
                                    : tool === 'trench_subzone'
                                        ? 'Temp Trench Zone • Double-click or click Finish'
                                        : isArea 
                                            ? 'Double-click to close area' 
                                            : tool === 'measure' 
                                                ? 'Double-click to complete measurement' 
                                                : 'Double-click to finish line'
                            }
                        </p>
                        {tool === 'trench_subzone' && points.length >= 3 && (
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    const finalPoints = points.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
                                    if (finalPoints.length >= 3) {
                                        onDrawComplete(finalPoints.map(p => [p.lat, p.lng]));
                                        setPoints([]);
                                        setCursorPos(null);
                                    }
                                }}
                                className="px-2.5 py-0.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-[10px] uppercase tracking-wider cursor-pointer transition-colors"
                            >
                                Finish
                            </button>
                        )}
                        {infoPos && (
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setInfoPos(null);
                                    safeStorage.removeItem('agrimap_drawing_info_pos');
                                }}
                                className="text-[9px] text-slate-400 hover:text-white underline ml-1 font-bold"
                            >
                                Reset
                            </button>
                        )}
                      </div>
                      {currentLength > 0 && (
                        <div className="text-[10px] font-black text-blue-400 uppercase tracking-widest flex gap-3">
                            <span className={isPencil ? 'text-amber-300' : 'text-blue-400'}>Length: {currentLength.toFixed(2)}m</span>
                            {isArea && previewPoints.length > 2 && (
                                <span>Area: {(currentLength * 0.1).toFixed(2)}m²*</span>
                            )}
                        </div>
                      )}
                  </div>
              </div>
          )}
          {isArea ? (
              previewPoints.length > 2 && previewPoints.every(p => isLatLngValid(p)) ? (
                <Polygon positions={previewPoints} pathOptions={{ color: activeDrawingTool.color || '#3388ff', weight: 2, dashArray: '5, 10', fillOpacity: 0.2 }} />
              ) : (
                previewPoints.length > 1 && previewPoints.every(p => isLatLngValid(p)) && (
                  <Polyline positions={previewPoints} pathOptions={{ color: activeDrawingTool.color || '#3388ff', weight: 2, dashArray: '5, 10' }} />
                )
              )
          ) : (
              previewPoints.length > 1 && previewPoints.every(p => isLatLngValid(p)) && (
                <Polyline 
                    positions={previewPoints} 
                    pathOptions={{ 
                        color: isPencil ? '#f59e0b' : (activeDrawingTool.color || '#3388ff'), 
                        weight: isPencil ? 3.5 : 2, 
                        dashArray: isPencil ? undefined : '5, 10',
                        lineCap: 'round',
                        lineJoin: 'round'
                    }} 
                />
              )
          )}
          {/* Suppress all circle marker dots when using pencil - purely clean freehand drawing */}
          {!isPencil && points.map((p, i) => isLatLngValid(p) && (
              <CircleMarker 
                key={`draw-pt-${i}`} 
                center={p} 
                radius={5} 
                pathOptions={{ 
                    fillColor: 'white', 
                    color: '#2563eb', 
                    weight: 2.5, 
                    fillOpacity: 1 
                }} 
              />
          ))}
      </LayerGroup>
  );
};

export interface FloatingSearchProps {
    onSearch: (bounds: L.LatLngBoundsExpression) => void;
    plantationFeatures: PlantationFeature[];
    onSelectFeature?: (id: string) => void;
    crops?: Crop[];
    activeOrgId?: string | null;
    onMyLocation?: (lat: number, lng: number, isGps: boolean, label?: string) => void;
}

export const FloatingSearch: React.FC<FloatingSearchProps> = ({ onSearch, plantationFeatures, onSelectFeature, onMyLocation }) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [query, setQuery] = useState('');
    const [loading, setLoading] = useState(false);

    const isDeepValidLocal = (val: any): boolean => {
        if (val === null || val === undefined) return false;
        if (typeof val === 'number') return Number.isFinite(val);
        if (Array.isArray(val)) return val.length > 0 && val.every(isDeepValidLocal);
        if (typeof val === 'object' && ('lat' in val || 'lng' in val)) {
            return Number.isFinite(val.lat) && Number.isFinite(val.lng);
        }
        return false;
    };

    const handleLocateMe = () => {
        if (!navigator.geolocation) {
            toast.error("Geolocation is not supported by your browser.");
            return;
        }
        
        setLoading(true);
        toast.info("Acquiring GPS coordinates...");
        
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
                    // Navigate to location bounds
                    onSearch([
                        [latitude - 0.003, longitude - 0.003],
                        [latitude + 0.003, longitude + 0.003]
                    ]);
                    
                    // Trigger the myLocation callback to show a custom live marker on map
                    if (onMyLocation) {
                        onMyLocation(latitude, longitude, true, 'Acquired real-time GPS coordinates');
                    }
                    
                    toast.success(`Position acquired: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                } else {
                    toast.error("Invalid coordinates fetched.");
                }
                setLoading(false);
            },
            (error) => {
                console.error("GPS error:", error);
                let msg = "Could not retrieve your location.";
                if (error.code === error.PERMISSION_DENIED) {
                    msg = "Location access denied. Please allow geolocation permission in your browser.";
                } else if (error.code === error.POSITION_UNAVAILABLE) {
                    msg = "Location information is unavailable.";
                } else if (error.code === error.TIMEOUT) {
                    msg = "Request to get location timed out.";
                }
                toast.error(msg);
                setLoading(false);
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        );
    };

    const handleSearch = async () => {
        if (!query.trim()) return;
        setLoading(true);
        let success = false;
        const q = query.trim();

        try {
            // Check if coordinates inputted like "41.7151, 44.8271" or similar
            const cleanQuery = q.replace(/[\[\]\(\)]/g, '').replace(/lat|lng|latitude|longitude|:/gi, ' ').trim();
            const parts = cleanQuery.split(/[\s,;\t]+/).map(p => p.trim()).filter(Boolean);
            if (parts.length >= 2) {
                const lat = parseFloat(parts[0]);
                const lng = parseFloat(parts[1]);
                if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                    onSearch([
                        [lat - 0.003, lng - 0.003],
                        [lat + 0.003, lng + 0.003]
                    ]);
                    if (onMyLocation) {
                        onMyLocation(lat, lng, false, `Manually inputted coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
                    }
                    success = true;
                    toast.success(`Navigating to coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
                    return;
                }
            }

            const lowerQ = q.toLowerCase();

            // 1. Search local platform features first
            if (plantationFeatures && plantationFeatures.length > 0) {
                const matchedFeature = plantationFeatures.find(f => 
                    f.name?.toLowerCase().includes(lowerQ) || 
                    f.notes?.toLowerCase().includes(lowerQ)
                );

                if (matchedFeature && matchedFeature.geometry) {
                    let boundsToSet: L.LatLngBoundsExpression | null = null;
                    
                    try {
                        const parsedGeom = parseGeometry(matchedFeature.geometry);
                        if (['area', 'sector', 'boundary', 'line', 'trench', 'irrigation_line'].includes(matchedFeature.type) && Array.isArray(parsedGeom) && parsedGeom.length > 0) {
                            const validPoints = parsedGeom.filter(p => isLatLngValid(p));
                            if (validPoints.length > 0) {
                                const b = L.latLngBounds(validPoints);
                                boundsToSet = [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]];
                            }
                        } else if (['seedling', 'note', 'checkpoint'].includes(matchedFeature.type) && isLatLngValid(parsedGeom)) {
                            const geom = parsedGeom;
                            const lat = typeof geom[0] === 'number' ? geom[0] : parseFloat(geom[0]);
                            const lng = typeof geom[1] === 'number' ? geom[1] : parseFloat(geom[1]);
                            if (Number.isFinite(lat) && Number.isFinite(lng)) {
                               boundsToSet = [[lat - 0.001, lng - 0.001], [lat + 0.001, lng + 0.001]];
                            }
                        }
                    } catch (err) {
                        console.warn("Failed to compute bounds for local feature match", err);
                    }

                    if (boundsToSet) {
                        onSearch(boundsToSet);
                        if (onSelectFeature) onSelectFeature(matchedFeature.id);
                        if (onMyLocation) {
                            // Focus point
                            let lat = 0, lng = 0;
                            if (Array.isArray(boundsToSet)) {
                                const b = L.latLngBounds(boundsToSet as any);
                                lat = b.getCenter().lat;
                                lng = b.getCenter().lng;
                            }
                            if (lat && lng) {
                                onMyLocation(lat, lng, false, `Feature: ${matchedFeature.name}`);
                            }
                        }
                        success = true;
                    }
                }
            }

            // 2. Service 1: ArcGIS Online Geocoding Service (Free, CORS-enabled, extremely reliable, no User-Agent blocks)
            if (!success) {
                try {
                    const controller = new AbortController();
                    const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s timeout to prevent hanging
                    const res = await fetch(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&singleLine=${encodeURIComponent(q)}&maxLocations=1`, { signal: controller.signal });
                    clearTimeout(timeoutId);

                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.candidates && data.candidates.length > 0) {
                            const candidate = data.candidates[0];
                            const { x, y } = candidate.location;
                            const extent = candidate.extent;

                            if (Number.isFinite(y) && Number.isFinite(x)) {
                                if (extent && Number.isFinite(extent.ymin) && Number.isFinite(extent.xmin)) {
                                    onSearch([
                                        [extent.ymin, extent.xmin],
                                        [extent.ymax, extent.xmax]
                                    ]);
                                } else {
                                    onSearch([
                                        [y - 0.005, x - 0.005],
                                        [y + 0.005, x + 0.005]
                                    ]);
                                }
                                if (onMyLocation) {
                                    onMyLocation(y, x, false, candidate.address || q);
                                }
                                success = true;
                            }
                        }
                    }
                } catch (e) {
                    console.warn("ArcGIS Geocoding unsuccessful or timed out, trying Nominatim...", e);
                }
            }

            // 3. Service 2: Nominatim Fallback
            if (!success) {
                try {
                    const controller = new AbortController();
                    const timeoutId = setTimeout(() => controller.abort(), 6000);
                    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1&email=agrimappro@example.com`, { signal: controller.signal });
                    clearTimeout(timeoutId);

                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.length > 0) {
                            const { lat, lon, boundingbox, display_name } = data[0];
                            const latNum = parseFloat(lat);
                            const lonNum = parseFloat(lon);
                            
                            if (boundingbox && boundingbox.length === 4) {
                                const b = [
                                    parseFloat(boundingbox[0]), // south
                                    parseFloat(boundingbox[1]), // north
                                    parseFloat(boundingbox[2]), // west
                                    parseFloat(boundingbox[3])  // east
                                ];
                                if (b.every(Number.isFinite)) {
                                    onSearch([[b[0], b[2]], [b[1], b[3]]]);
                                    if (onMyLocation) {
                                        onMyLocation(latNum, lonNum, false, display_name || q);
                                    }
                                    success = true;
                                }
                            } else if (Number.isFinite(latNum) && Number.isFinite(lonNum)) {
                                onSearch([[latNum - 0.005, lonNum - 0.005], [latNum + 0.005, lonNum + 0.005]]);
                                if (onMyLocation) {
                                    onMyLocation(latNum, lonNum, false, display_name || q);
                                }
                                success = true;
                            }
                        }
                    }
                } catch (e) {
                    console.error("Nominatim fallback failed or timed out:", e);
                }
            }

            if (!success) {
                toast.error("Location or feature not found.");
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex flex-col items-center gap-2 w-full relative">
            <div className="flex items-center gap-1.5 bg-white/95 backdrop-blur-md p-1.5 rounded-2xl border border-slate-200 w-full shadow-lg" onMouseDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                <div className="flex-1 min-w-0 flex items-center bg-slate-50 rounded-xl px-2 py-0.5 border border-slate-100 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                    <SearchIcon className="h-3.5 w-3.5 text-slate-400 mr-1.5 shrink-0" />
                    <input 
                        type="text" 
                        placeholder={isKa ? 'ძიება: ადგილი, კოორდინატი...' : 'Search places or lat, lng...'} 
                        className="bg-transparent border-none outline-none text-xs font-semibold text-slate-800 w-full py-1 min-h-0 placeholder-slate-400"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    />
                </div>
                {/* Search Action Button */}
                <button 
                    type="button"
                    onClick={handleSearch} 
                    disabled={loading || !query.trim()} 
                    className="w-8 h-8 min-h-0 flex items-center justify-center bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-sm active:scale-95 transition-all disabled:opacity-50 shrink-0 cursor-pointer"
                    title={isKa ? 'ლოკაციის / კოორდინატების ძიება' : 'Search Location / Coordinates'}
                >
                    {loading ? <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <SearchIcon className="h-3.5 w-3.5" />}
                </button>
                {/* Geolocation Button */}
                <button 
                    type="button"
                    onClick={handleLocateMe}
                    disabled={loading}
                    className="w-8 h-8 min-h-0 flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm active:scale-95 transition-all shrink-0 cursor-pointer"
                    title={isKa ? 'ჩემს GPS ლოკაციაზე გადასვლა' : 'Fly to My Live Geolocation'}
                >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                </button>
            </div>
        </div>
    );
};

const MapEventsHandler: React.FC<{ 
    onMapClick?: (latlng: L.LatLng) => void;
    onSetCenter?: (center: [number, number]) => void;
    onSetZoom?: (zoom: number) => void;
    onContextMenu?: (screenPoint: { x: number; y: number }, coordinates?: { lat: number; lng: number }) => void;
    onMapContextMenu?: (screenPoint: { x: number; y: number }, coordinates?: { lat: number; lng: number }) => void;
    lastPriorityClickRef?: React.MutableRefObject<number>;
}> = ({ onMapClick, onSetCenter, onSetZoom, onContextMenu, onMapContextMenu, lastPriorityClickRef }) => {
    const map = useMap();
    const moveTimerRef = useRef<any>(null);
    const zoomTimerRef = useRef<any>(null);
    const longPressTimerRef = useRef<any>(null);
    const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
    const callbacksRef = useRef({ onMapClick, onSetCenter, onSetZoom, onContextMenu, onMapContextMenu });
    callbacksRef.current = { onMapClick, onSetCenter, onSetZoom, onContextMenu, onMapContextMenu };

    useMapEvents({
        click(e) {
            if (lastPriorityClickRef && performance.now() - lastPriorityClickRef.current < 80) return;
            if (e && e.latlng && callbacksRef.current.onMapClick) callbacksRef.current.onMapClick(e.latlng);
        },
        contextmenu(e) {
            if (e && e.originalEvent) {
                e.originalEvent.preventDefault();
                const coords = (e.latlng && Number.isFinite(e.latlng.lat) && Number.isFinite(e.latlng.lng))
                    ? { lat: e.latlng.lat, lng: e.latlng.lng }
                    : undefined;
                callbacksRef.current.onContextMenu?.({ x: e.originalEvent.clientX, y: e.originalEvent.clientY }, coords);
                callbacksRef.current.onMapContextMenu?.({ x: e.originalEvent.clientX, y: e.originalEvent.clientY }, coords);
            }
        },
        moveend(e) { 
            const center = e.target.getCenter();
            if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
                if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
                moveTimerRef.current = setTimeout(() => {
                    const roundedLat = Math.round(center.lat * 100000) / 100000;
                    const roundedLng = Math.round(center.lng * 100000) / 100000;
                    callbacksRef.current.onSetCenter?.([roundedLat, roundedLng]);
                }, 320);
            }
        },
        zoomend(e) { 
            const zoom = e.target.getZoom();
            if (Number.isFinite(zoom)) {
                if (zoomTimerRef.current) clearTimeout(zoomTimerRef.current);
                zoomTimerRef.current = setTimeout(() => {
                    // Preserve 0.1 fractional precision so touchpad pinch-zoom never gets snapped back to an integer
                    callbacksRef.current.onSetZoom?.(Math.round(zoom * 10) / 10);
                }, 320);
            }
        }
    });

    // Touch long-press (~520ms stationary single-finger hold) triggers the contextual map menu on mobile & tablet
    useEffect(() => {
        const container = map?.getContainer?.();
        if (!container) return;

        const clearLongPress = () => {
            if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
            }
            touchStartPosRef.current = null;
        };

        const handleTouchStart = (ev: TouchEvent) => {
            if (ev.touches.length !== 1) {
                clearLongPress();
                return;
            }
            if (!callbacksRef.current.onContextMenu && !callbacksRef.current.onMapContextMenu) return;
            const touch = ev.touches[0];
            touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
            if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = setTimeout(() => {
                if (!touchStartPosRef.current) return;
                const { x, y } = touchStartPosRef.current;
                let coords: { lat: number; lng: number } | undefined;
                try {
                    const rect = container.getBoundingClientRect();
                    const ll = map.containerPointToLatLng(L.point(x - rect.left, y - rect.top));
                    if (ll && Number.isFinite(ll.lat) && Number.isFinite(ll.lng)) {
                        coords = { lat: ll.lat, lng: ll.lng };
                    }
                } catch (_) {
                    coords = undefined;
                }
                callbacksRef.current.onContextMenu?.({ x, y }, coords);
                callbacksRef.current.onMapContextMenu?.({ x, y }, coords);
                touchStartPosRef.current = null;
            }, 520);
        };

        const handleTouchMove = (ev: TouchEvent) => {
            if (!touchStartPosRef.current || ev.touches.length !== 1) {
                clearLongPress();
                return;
            }
            const t = ev.touches[0];
            const dx = Math.abs(t.clientX - touchStartPosRef.current.x);
            const dy = Math.abs(t.clientY - touchStartPosRef.current.y);
            if (dx > 10 || dy > 10) {
                clearLongPress();
            }
        };

        container.addEventListener('touchstart', handleTouchStart, { passive: true });
        container.addEventListener('touchmove', handleTouchMove, { passive: true });
        container.addEventListener('touchend', clearLongPress, { passive: true });
        container.addEventListener('touchcancel', clearLongPress, { passive: true });

        return () => {
            clearLongPress();
            container.removeEventListener('touchstart', handleTouchStart);
            container.removeEventListener('touchmove', handleTouchMove);
            container.removeEventListener('touchend', clearLongPress);
            container.removeEventListener('touchcancel', clearLongPress);
        };
    }, [map]);

    useEffect(() => {
        return () => {
            if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
            if (zoomTimerRef.current) clearTimeout(zoomTimerRef.current);
            if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
        };
    }, []);

    return null;
};

const EditControl: React.FC<{
  featureId: string | null;
  features: PlantationFeature[];
  onUpdate: (feature: PlantationFeature) => void;
}> = ({ featureId, features, onUpdate }) => {
  const map = useMap() as any;
  
  useEffect(() => {
    if (!featureId || !map.editTools) return;
    
    let targetLayer: any = null;
    map.eachLayer((layer: any) => {
      if (layer.options && layer.options.id === featureId) {
        targetLayer = layer;
      }
    });

    if (targetLayer && targetLayer.enableEdit) {
      targetLayer.enableEdit();
      
      const handleEdit = () => {
        const findRecursive = (featuresList: PlantationFeature[], targetId: string): PlantationFeature | null => {
          for (const f of featuresList) {
            if (f.id === targetId) return f;
            if ('bundledLines' in f && (f as any).bundledLines) {
              const found = findRecursive((f as any).bundledLines, targetId);
              if (found) return found;
            }
            if ('bundledSeedlings' in f && (f as any).bundledSeedlings) {
              const found = findRecursive((f as any).bundledSeedlings, targetId);
              if (found) return found;
            }
          }
          return null;
        };

        const feature = findRecursive(features, featureId);
        if (!feature) return;

        let nextGeom: any;
        if (targetLayer.getLatLngs) {
          const latlngs = targetLayer.getLatLngs();
          const flat = Array.isArray(latlngs[0]) ? latlngs[0] : latlngs;
          const finalFlat = Array.isArray(flat[0]) ? flat[0] : flat;
          
          nextGeom = finalFlat
            .map((p: any) => {
                if (p && typeof p === 'object' && 'lat' in p && 'lng' in p) {
                    return [p.lat, p.lng];
                }
                return null;
            })
            .filter((p: any) => p !== null && Number.isFinite(p[0]) && Number.isFinite(p[1]));
        } else if (targetLayer.getLatLng) {
          const p = targetLayer.getLatLng();
          if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
              nextGeom = [p.lat, p.lng];
          }
        }

        if (nextGeom) {
          let updatedFeature = { ...feature, geometry: nextGeom };
          if (feature.type === 'line' || feature.type === 'trench' || feature.type === 'irrigation_line') {
            const fLine = feature as LinePlantationFeature;
            const spacing = fLine.defaultPlantSpacing || 1.0;
            const updatedCount = Math.max(1, Math.floor(calculateLineLength(nextGeom) / spacing));
            (updatedFeature as any).calculatedPlantCount = updatedCount;
          }
          setTimeout(() => {
            onUpdate(updatedFeature as any);
          }, 0);
        }
      };

      targetLayer.on('editable:dragend', handleEdit);
      targetLayer.on('editable:vertex:dragend', handleEdit);

      return () => {
        if (targetLayer) {
           if (targetLayer.disableEdit) targetLayer.disableEdit();
           targetLayer.off('editable:dragend', handleEdit);
           targetLayer.off('editable:vertex:dragend', handleEdit);
        }
      };
    }
  }, [featureId, map, features, onUpdate]);

  return null;
};

export interface MapComponentProps {
    center: [number, number];
    zoom: number;
    plantationFeatures: PlantationFeature[];
    layers: Layer[];
    onSelectFeature: (id: string | null, options?: { event?: MouseEvent; fromPanel?: boolean }) => void;
    selectedFeatureIds?: string[];
    highlightedFeatureIds?: string[];
    flyToBounds: L.LatLngBoundsExpression | null;
    onSetFlyToBounds?: (bounds: L.LatLngBoundsExpression | null) => void;
    activeDrawingTool?: ActiveDrawingTool;
    onFeatureDrawn?: (type: FeatureType | 'boundary' | any, geometry: any, clickPos?: any, metadata?: any) => void;
    onSetActiveDrawingTool?: (tool: ActiveDrawingTool) => void;
    onUpdateFeature?: (feature: PlantationFeature) => void;
    editingGeometryId?: string | null;
    trenchPreviewLines?: [number, number][][];
    trenchSubzonePolygons?: [number, number][][] | null;
    showSearch?: boolean;
    operationalLogs?: OperationalLog[];
    harvestLogs?: HarvestLog[];
    externalUsers?: User[];
    activeOrgId?: string | null;
    onSetMapCenter?: (center: [number, number]) => void;
    onSetMapZoom?: (zoom: number) => void;
    onMoveFeature?: (id: string, deltaLat: number, deltaLng: number) => void;
    onEditGeometry?: (id: string | null) => void;
    onMapClick?: (latlng: L.LatLng) => void;
    externalOrganizations?: any[];
    onExternalUserMessage?: (u: any) => void;
    onExternalOrganizationMessage?: (org: any) => void;
    isMapFullScreen?: boolean;
    onSetIsMapFullScreen?: (isFull: boolean) => void;
    assistantMessages?: any[];
    onSendCommand?: (command: string) => void;
    onOperationalLogClick?: (log: OperationalLog, latlng: L.LatLng) => void;
    onHarvestLogClick?: (log: HarvestLog, latlng: L.LatLng) => void;
    children?: React.ReactNode;
    currentUser?: User | null;
    appMode?: string;
    onUndo?: () => void;
    onRedo?: () => void;
    canUndo?: boolean;
    canRedo?: boolean;
    crops?: Crop[];
    isSatellite?: boolean;
    setIsSatellite?: (val: boolean) => void;
    hideBottomControls?: boolean;
    hideUndoRedo?: boolean;
    showMeasurementGuide?: boolean;
    showZoomControls?: boolean;
    onDeleteFeature?: (ids: string[]) => void;
    liveShowcases?: LiveMapShowcase[];
    inProgressShowcasePoints?: [number, number][];
    onShowcaseMapClick?: (latlng: [number, number]) => void;
    onContextMenuFeature?: (feature: PlantationFeature, screenPoint: { x: number; y: number }, coordinates?: { lat: number; lng: number }) => void;
    onMapContextMenu?: (screenPoint: { x: number; y: number }, coordinates?: { lat: number; lng: number }) => void;
    cameras?: PlantationCamera[];
    showCameras?: boolean;
    onSelectCameraForLiveView?: (cam: PlantationCamera) => void;
    onSelectCameraForProperties?: (cam: PlantationCamera) => void;
    onUpdateCameraPosition?: (cameraId: string, lat: number, lng: number) => void;
    workAssignments?: WorkAssignment[];
    onTaskAreaAction?: (feature: PlantationFeature, updates: Partial<WorkAssignment & AreaPlantationFeature>) => void;
    openPopupFeatureId?: string | null;
    openPopupRequestKey?: number;
    customSlopes?: any[];
    showCumulativeCoverage?: boolean;
    droneMission?: DroneFlightMission | null;
    showDroneMissions?: boolean;
    onSelectDroneMissionForProperties?: () => void;
    simulatedDronePosition?: { lat: number; lng: number; heading: number } | null;
    topLeftSlot?: React.ReactNode;
    zoomTopOffsetClass?: string;
}

const MapComponentInner: React.FC<MapComponentProps> = (props) => {
    const { t, language } = useLanguage();
    const isKa = language === 'ka';
    const { 
        center, zoom, plantationFeatures = EMPTY_ARRAY, onSelectFeature, 
        selectedFeatureIds = EMPTY_ARRAY, highlightedFeatureIds = EMPTY_ARRAY, flyToBounds,
        onSetFlyToBounds, showSearch = true,
        activeDrawingTool, onFeatureDrawn, onSetActiveDrawingTool,
        operationalLogs = EMPTY_ARRAY, harvestLogs = EMPTY_ARRAY, externalUsers = EMPTY_ARRAY,
        editingGeometryId, onUpdateFeature, currentUser, appMode,
        onUndo, onRedo, canUndo, canRedo, crops = EMPTY_ARRAY,
        trenchPreviewLines, trenchSubzonePolygons, liveShowcases = EMPTY_ARRAY, inProgressShowcasePoints = EMPTY_ARRAY,
        onShowcaseMapClick, showMeasurementGuide = true, showZoomControls = true,
        onContextMenuFeature, onMapContextMenu,
        cameras = EMPTY_ARRAY, showCameras = true, onSelectCameraForLiveView, onSelectCameraForProperties,
        onUpdateCameraPosition, customSlopes, showCumulativeCoverage,
        droneMission, showDroneMissions = true, onSelectDroneMissionForProperties, simulatedDronePosition
    } = props;

    const rawCenter = isValidCoordinate(center) ? center : [42.14, 42.0];
    const safeLat = typeof rawCenter[0] === 'string' ? parseFloat(rawCenter[0] as any) : rawCenter[0];
    const safeLng = typeof rawCenter[1] === 'string' ? parseFloat(rawCenter[1] as any) : rawCenter[1];
    const safeCenter = useMemo<[number, number]>(() => [safeLat, safeLng], [safeLat, safeLng]);
    const safeZoom = Number.isFinite(zoom) ? zoom : 13;

    // Local fallback bounds so map search and GPS Locate work in ALL modules even when parent omits onSetFlyToBounds
    const [localFlyToBounds, setLocalFlyToBounds] = useState<L.LatLngBoundsExpression | null>(null);
    const [seedlingLayerGroup, setSeedlingLayerGroup] = useState<L.LayerGroup | null>(null);
    const mapInstanceRef = useRef<L.Map | null>(null);
    const layerRefsMapRef = useRef<Map<string, L.Layer>>(new Map());
    const lastPriorityClickRef = useRef<number>(0);
    const [mapRenderers, setMapRenderers] = useState<MapPaneRenderers | null>(null);
    const handleMapPanesReady = useCallback((map: L.Map, renderers: MapPaneRenderers) => {
        mapInstanceRef.current = map;
        setMapRenderers(renderers);
    }, []);
    const markPriorityClick = useCallback(() => {
        lastPriorityClickRef.current = performance.now();
    }, []);
    const effectiveFlyToBounds = localFlyToBounds || flyToBounds;
    const prioritizeTasksPane = appMode === 'tasks' || appMode === 'system';

    // Programmatically open a feature's Leaflet Popup when selected from Registry Entries or Planner list
    useEffect(() => {
        const targetId = props.openPopupFeatureId;
        if (!targetId) return;
        const timer = window.setTimeout(() => {
            const layer: any = layerRefsMapRef.current.get(targetId);
            if (layer && typeof layer.openPopup === 'function') {
                try {
                    layer.openPopup();
                } catch (_) {
                    // ignore if layer is mid-unmount
                }
            }
        }, 220);
        return () => window.clearTimeout(timer);
    }, [props.openPopupFeatureId, props.openPopupRequestKey]);

    const handleRequestFlyToBounds = useCallback((b: L.LatLngBoundsExpression | null) => {
        setLocalFlyToBounds(b);
        onSetFlyToBounds?.(b);
    }, [onSetFlyToBounds]);

    const handleFlyToComplete = useCallback(() => {
        setLocalFlyToBounds(null);
        onSetFlyToBounds?.(null);
    }, [onSetFlyToBounds]);

    const handleSyncViewAfterFly = useCallback((newCenter: [number, number], newZoom: number) => {
        props.onSetMapCenter?.(newCenter);
        props.onSetMapZoom?.(newZoom);
    }, [props.onSetMapCenter, props.onSetMapZoom]);

    const [localIsSatellite, setLocalIsSatellite] = useState(true);
    const activeIsSatellite = props.isSatellite !== undefined ? props.isSatellite : localIsSatellite;
    const [myLocation, setMyLocation] = useState<{ lat: number; lng: number; isGps: boolean; label?: string } | null>(null);
    const [gpsLocating, setGpsLocating] = useState(false);

    // Live GPS Telemetry Fleet (Worker smart jackets and vehicles)
    const [gpsFleet, setGpsFleet] = useState<any[]>(() => {
        try {
            const raw = safeStorage.getItem('agrimap_gps_devices');
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });
    const [showGpsFleet, setShowGpsFleet] = useState<boolean>(true);

    useEffect(() => {
        const handleGpsUpdate = (e: any) => {
            if (e?.detail?.devices && Array.isArray(e.detail.devices)) {
                setGpsFleet(e.detail.devices);
            }
        };

        window.addEventListener('agrimap:gps_live_update', handleGpsUpdate);
        return () => {
            window.removeEventListener('agrimap:gps_live_update', handleGpsUpdate);
        };
    }, []);

    // Pencil Sketch Comment Actions: Toggle on/off and Remove from on-map badge
    useEffect(() => {
        const handleToggleComment = (e: any) => {
            const targetId = e?.detail?.featureId;
            if (!targetId || !onUpdateFeature) return;
            const target = plantationFeatures.find(f => f.id === targetId);
            if (target) {
                const nextState = target.showCommentOnMap === false ? true : false;
                onUpdateFeature({
                    ...target,
                    showCommentOnMap: nextState
                });
                toast.info(nextState ? "Displaying comment on map" : "Comment hidden from map");
            }
        };

        const handleRemoveComment = (e: any) => {
            const targetId = e?.detail?.featureId;
            if (!targetId || !onUpdateFeature) return;
            const target = plantationFeatures.find(f => f.id === targetId);
            if (target) {
                onUpdateFeature({
                    ...target,
                    comment: ''
                });
                toast.success("Removed comment from pencil sketch");
            }
        };

        window.addEventListener('agrimap:toggle-pencil-comment', handleToggleComment);
        window.addEventListener('agrimap:remove-pencil-comment', handleRemoveComment);
        return () => {
            window.removeEventListener('agrimap:toggle-pencil-comment', handleToggleComment);
            window.removeEventListener('agrimap:remove-pencil-comment', handleRemoveComment);
        };
    }, [plantationFeatures, onUpdateFeature]);

    const handleMapLocateMe = () => {
        if (!navigator.geolocation) {
            toast.error("Geolocation is not supported by your browser.");
            return;
        }

        setGpsLocating(true);
        const toastId = toast.info("Finding your exact physical location...", { duration: 6000 });

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
                    // Focus there
                    handleRequestFlyToBounds([
                        [latitude - 0.003, longitude - 0.003],
                        [latitude + 0.003, longitude + 0.003]
                    ]);

                    setMyLocation({
                        lat: latitude,
                        lng: longitude,
                        isGps: true,
                        label: 'Your Current Physical Location'
                    });

                    toast.dismiss(toastId);
                    toast.success("Successfully arrived at your current coordinates!");
                } else {
                    toast.error("Invalid GPS coordinates retrieved.");
                }
                setGpsLocating(false);
            },
            (err) => {
                console.warn("GPS Locate Me failed:", err);
                let message = "Could not verify your GPS coordinates.";
                if (err.code === err.PERMISSION_DENIED) {
                    message = "Please allow location access in your browser settings to verify your real-time coordinates.";
                } else if (err.code === err.POSITION_UNAVAILABLE) {
                    message = "GPS data unavailable or unstable. Please ensure your device has clear satellite line-of-sight.";
                } else if (err.code === err.TIMEOUT) {
                    message = "GPS request timed out. Please try again.";
                }
                toast.dismiss(toastId);
                toast.error(message);
                setGpsLocating(false);
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
    };

    const handleToggleSatellite = () => {
        const nextVal = !activeIsSatellite;
        setLocalIsSatellite(nextVal);
        if (props.setIsSatellite) {
            props.setIsSatellite(nextVal);
        }
    };

    const allFeatures = useMemo(() => {
        return extractAllFeatures(plantationFeatures);
    }, [plantationFeatures]);

    // O(1) indexed lookup caches to prevent quadratic slowdown on feature updates
    const featureIndex = useMemo(() => {
        const map = new Map<string, PlantationFeature>();
        allFeatures.forEach(f => map.set(f.id, f));
        return map;
    }, [allFeatures]);

    const layerIndex = useMemo(() => {
        const map = new Map<string, Layer>();
        props.layers?.forEach(l => map.set(l.id, l));
        return map;
    }, [props.layers]);

    const isFeatureVisibleRec = (f: PlantationFeature, visited: Set<string> = new Set()): boolean => {
        if (!f || visited.has(f.id)) return false;
        visited.add(f.id);
        if (f.isVisible === false) return false;
        if (f.parentId) {
            const parentFeature = featureIndex.get(f.parentId);
            if (parentFeature && !isFeatureVisibleRec(parentFeature, visited)) return false;
        }
        if (f.layerId) {
            const parentLayer = layerIndex.get(f.layerId);
            if (parentLayer && parentLayer.isVisible === false) return false;
        }
        return true;
    };

    const filteredFeatures = useMemo(() => {
        return allFeatures.filter(f => {
            if (!f || !isFeatureVisibleRec(f)) return false;
            
            const geometry = parseGeometry(f.geometry);
            if (f.type === 'seedling' || f.type === 'note' || f.type === 'checkpoint') {
                if (!isLatLngValid(geometry)) {
                    if (f.type === 'note' || f.type === 'checkpoint') {
                        // Try emergency fallback for legacy note formats
                        const raw: any = f.geometry;
                        if (raw && typeof raw.lat === 'number' && typeof raw.lng === 'number') return true;
                    }
                    return false;
                }
            } else {
                // For areas, boundaries, and lines, ensure we have enough points
                if (!Array.isArray(geometry) || geometry.length === 0) return false;
                
                const minPoints = (f.type as any) === 'line' || (f.type as any) === 'trench' || (f.type as any) === 'irrigation_line' ? 2 : 3;
                if (geometry.length < minPoints) return false;
                
                // Final safety check for geometry points validity
                if (!geometry.every(p => isLatLngValid(p))) return false;
            }
            return true;
        }).sort((a, b) => {
            // Higher zIndex on top. System boundaries always stay lower (-100) and lines/seedlings on top
            const zA = a.zIndex ?? (a.type === 'boundary' ? -100 : a.type === 'area' || a.type === 'sector' ? 0 : 10);
            const zB = b.zIndex ?? (b.type === 'boundary' ? -100 : b.type === 'area' || b.type === 'sector' ? 0 : 10);
            return zA - zB;
        });
    }, [allFeatures, props.layers]);

    // Optimized bucketed features: strictly separates Sectors/Boundaries from Task/Work Areas
    const { sectorFeatures, taskAreaFeatures, lineFeatures, seedlingFeatures, monitoringFeatures } = useMemo(() => {
        const sectors: PlantationFeature[] = [];
        const taskAreas: PlantationFeature[] = [];
        const line: PlantationFeature[] = [];
        const seedling: PlantationFeature[] = [];
        const monitoring: PlantationFeature[] = [];

        for (let i = 0; i < filteredFeatures.length; i++) {
            const f = filteredFeatures[i];
            const t = f.type;
            if (t === 'area' || t === 'sector' || t === 'boundary') {
                if (isTaskAreaFeature(f, props.workAssignments)) {
                    taskAreas.push(f);
                } else {
                    sectors.push(f);
                }
            } else if (t === 'line' || t === 'trench' || t === 'irrigation_line') {
                line.push(f);
            } else if (t === 'seedling') {
                seedling.push(f);
            } else if (t === 'note' || t === 'checkpoint') {
                monitoring.push(f);
            }
        }
        return { sectorFeatures: sectors, taskAreaFeatures: taskAreas, lineFeatures: line, seedlingFeatures: seedling, monitoringFeatures: monitoring };
    }, [filteredFeatures, props.workAssignments]);

    // Shared pixel-accurate hit test for Canvas-rendered seedlings so seedlingPane (pointer-events: none) never blocks polygons underneath
    const findSeedlingAtLatLng = useCallback((latlng?: L.LatLng): SeedlingPlantationFeature | null => {
        const mapInst = mapInstanceRef.current;
        if (!mapInst || !latlng || seedlingFeatures.length === 0) return null;
        const clickPt = mapInst.latLngToContainerPoint(latlng);
        const maxPxSq = 9.5 * 9.5;
        let closest: SeedlingPlantationFeature | null = null;
        let closestSq = maxPxSq;
        for (let i = 0; i < seedlingFeatures.length; i++) {
            const sf = seedlingFeatures[i] as SeedlingPlantationFeature;
            const pt = parseGeometry(sf.geometry);
            if (!isLatLngValid(pt)) continue;
            const dLat = Math.abs(Number(pt[0]) - latlng.lat);
            const dLng = Math.abs(Number(pt[1]) - latlng.lng);
            if (dLat > 0.002 || dLng > 0.002) continue;
            const sPt = mapInst.latLngToContainerPoint([Number(pt[0]), Number(pt[1])]);
            const dx = sPt.x - clickPt.x;
            const dy = sPt.y - clickPt.y;
            const distSq = dx * dx + dy * dy;
            if (distSq <= closestSq) {
                closestSq = distSq;
                closest = sf;
            }
        }
        return closest;
    }, [seedlingFeatures]);

    const renderFeature = (feature: PlantationFeature): React.ReactNode => {
        const isSelected = selectedFeatureIds.includes(feature.id);
        const isHighlighted = highlightedFeatureIds.includes(feature.id);
        const isEditing = editingGeometryId === feature.id;
        const featureColor = feature.color || DEFAULT_MAP_COLOR;
        
        // Render Polygon: Map Planner Sector / Boundary vs Informative Task & Work Area
        if (feature.type === 'area' || feature.type === 'sector' || feature.type === 'boundary') {
            const geometry = parseGeometry(feature.geometry);
            if (!Array.isArray(geometry) || geometry.length < 3) return null;
            const validGeom = geometry.filter(p => isLatLngValid(p)) as [number, number][];
            if (validGeom.length < 3) return null;

            const isBoundary = feature.type === 'boundary' || String(feature.id).startsWith('boundary-');
            const isTaskOrWorkArea = !isBoundary && isTaskAreaFeature(feature, props.workAssignments);
            const isSector = !isTaskOrWorkArea && !isBoundary;

            // Link with WorkAssignment if available so popup always reflects live task state
            const linkedWork = isTaskOrWorkArea && props.workAssignments
                ? props.workAssignments.find(
                      (w) => w.id === (feature as any).linkedTaskId || w.linkedFeatureId === feature.id || w.sectorIds?.includes(feature.id)
                  )
                : undefined;

            const resolvedStatus = linkedWork?.status || (feature as any).status || 'planned';
            const resolvedPriority = (linkedWork?.priority || feature.priority || 'medium') as 'urgent' | 'high' | 'medium' | 'low';
            const resolvedUrgent = Boolean(linkedWork?.isUrgent ?? (feature as any).isUrgent ?? resolvedPriority === 'urgent');
            const resolvedCategory: TaskAreaCategory = (linkedWork?.taskCategory || (feature as any).taskCategory || (resolvedStatus === 'active' ? 'active_work' : resolvedStatus === 'planned' ? 'planning' : 'task')) as TaskAreaCategory;
            const resolvedAssignedBy = linkedWork?.assignedBy || (feature as any).assignedBy || currentUser?.name || (isKa ? 'მენეჯერი' : 'Manager');
            const resolvedWorkerCount = Number.isFinite(linkedWork?.workerCount)
                ? Number(linkedWork?.workerCount)
                : Number.isFinite((feature as any).workerCount)
                  ? Number((feature as any).workerCount)
                  : (linkedWork?.assignedEmployeeIds?.length || 0);
            const resolvedDateRaw = linkedWork?.date || (feature as any).date || (feature as any).createdAt || new Date().toISOString();
            const resolvedDateDisplay = (() => {
                try {
                    const d = new Date(resolvedDateRaw);
                    return Number.isNaN(d.getTime()) ? String(resolvedDateRaw) : d.toLocaleDateString();
                } catch {
                    return String(resolvedDateRaw);
                }
            })();

            const areaSqMeters = getSphericalPolygonArea(validGeom);
            const areaHa = areaSqMeters / 10000;
            const detectedSector = isTaskOrWorkArea
                ? ((linkedWork?.sectorName || (feature as any).sectorName) || detectContainingSector(validGeom, allFeatures)?.name || '')
                : '';

            const explicitCustomColor = (feature as any).customColor || linkedWork?.color || (isTaskOrWorkArea ? feature.color : undefined);

            const taskStyle = isTaskOrWorkArea
                ? getTaskVisualStyle({
                      status: resolvedStatus,
                      priority: resolvedPriority,
                      taskCategory: resolvedCategory,
                      isUrgent: resolvedUrgent,
                      customColor: explicitCustomColor,
                      isKa
                  })
                : null;

            const sectorBaseColor = isBoundary
                ? '#2563eb'
                : feature.type === 'sector'
                  ? (feature.color || '#10b981')
                  : (feature.color || '#0284c7');

            const baseStrokeColor = isTaskOrWorkArea && taskStyle ? taskStyle.color : sectorBaseColor;
            const effectiveColor = isSelected ? '#ef4444' : isHighlighted ? '#3b82f6' : baseStrokeColor;
            const fillColor = isSelected ? '#ef4444' : (isTaskOrWorkArea && taskStyle ? taskStyle.fillColor : sectorBaseColor);
            const fillOpacity = isSelected
                ? 0.34
                : isBoundary
                  ? 0.07
                  : isTaskOrWorkArea && taskStyle
                    ? taskStyle.fillOpacity
                    : 0.18;
            const weight = isSelected ? 4 : isBoundary ? 2.5 : isTaskOrWorkArea && taskStyle ? taskStyle.weight : 2.5;
            const dashArray = isBoundary ? '6, 6' : isTaskOrWorkArea && taskStyle ? taskStyle.dashArray : undefined;

            const targetPane = mapRenderers
                ? (isBoundary ? 'boundaryPane' : isTaskOrWorkArea ? 'taskPane' : 'sectorPane')
                : undefined;
            const targetRenderer = mapRenderers
                ? (isBoundary ? mapRenderers.boundarySvg : isTaskOrWorkArea ? mapRenderers.taskSvg : mapRenderers.sectorSvg)
                : undefined;

            const applyTaskPatch = (updates: Partial<WorkAssignment & AreaPlantationFeature & { customColor?: string }>) => {
                const nextStatus = updates.status ?? resolvedStatus;
                const nextPriority = updates.priority ?? (updates.isUrgent === true ? 'urgent' : updates.isUrgent === false && resolvedPriority === 'urgent' ? 'medium' : resolvedPriority);
                const nextUrgent = updates.isUrgent ?? (nextPriority === 'urgent');
                const nextCategory = (updates.taskCategory ?? resolvedCategory) as TaskAreaCategory;
                const nextCustomColor = updates.customColor ?? updates.color;
                const nextStyle = getTaskVisualStyle({
                    status: nextStatus,
                    priority: nextPriority,
                    taskCategory: nextCategory,
                    isUrgent: nextUrgent,
                    customColor: nextCustomColor,
                    isKa
                });
                const fullUpdates: Partial<WorkAssignment & AreaPlantationFeature> = {
                    ...updates,
                    status: nextStatus as any,
                    priority: nextPriority as any,
                    isUrgent: nextUrgent,
                    taskCategory: nextCategory,
                    color: nextCustomColor || nextStyle.color,
                    areaHa,
                    areaSqMeters,
                    sectorName: detectedSector || (feature as any).sectorName,
                };
                if (props.onTaskAreaAction) {
                    props.onTaskAreaAction(feature, fullUpdates);
                } else {
                    onUpdateFeature?.({
                        ...feature,
                        ...fullUpdates,
                        ...(nextCustomColor ? { customColor: nextCustomColor } : {})
                    } as any);
                }
            };

            const isSyncedToWork = Boolean(linkedWork?.addToWorkAssignment || (linkedWork && linkedWork.source !== 'planner'));
            const workerActionText = getWorkerActionLabel(resolvedStatus, resolvedCategory, isKa);

            return (
                <Polygon
                    key={`${feature.id}-${mapRenderers ? targetPane : 'init'}`}
                    ref={(layer) => {
                        if (layer) layerRefsMapRef.current.set(feature.id, layer as any);
                        else layerRefsMapRef.current.delete(feature.id);
                    }}
                    positions={validGeom}
                    pane={targetPane}
                    renderer={targetRenderer}
                    interactive={!activeDrawingTool?.tool}
                    bubblingMouseEvents={false}
                    pathOptions={{
                        color: effectiveColor,
                        fillColor,
                        fillOpacity,
                        weight,
                        dashArray,
                        className: isSelected ? 'leaflet-feature-selected' : '',
                        id: feature.id
                    } as any}
                    eventHandlers={{
                        click: (e) => {
                            if (activeDrawingTool?.tool) return;
                            if (!isTaskOrWorkArea && performance.now() - lastPriorityClickRef.current < 80) return;
                            // In Map Planner (design), check if user tapped directly on a canvas seedling dot over this sector
                            if (!isTaskOrWorkArea && appMode === 'design') {
                                const hitSeedling = findSeedlingAtLatLng(e?.latlng);
                                if (hitSeedling) {
                                    markPriorityClick();
                                    L.DomEvent.stopPropagation(e);
                                    if (e?.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
                                    onSelectFeature(hitSeedling.id, { event: e?.originalEvent });
                                    return;
                                }
                            }
                            if (isTaskOrWorkArea) {
                                markPriorityClick();
                            }
                            L.DomEvent.stopPropagation(e);
                            if (e && e.originalEvent) {
                                L.DomEvent.stopPropagation(e.originalEvent);
                            }
                            onSelectFeature(feature.id, { event: e?.originalEvent });
                        },
                        contextmenu: (e) => {
                            if (!isTaskOrWorkArea && performance.now() - lastPriorityClickRef.current < 80) return;
                            if (isTaskOrWorkArea) {
                                markPriorityClick();
                            }
                            L.DomEvent.stopPropagation(e);
                            if (e && e.originalEvent) {
                                L.DomEvent.stopPropagation(e.originalEvent);
                                e.originalEvent.preventDefault();
                            }
                            onSelectFeature(feature.id, { event: e?.originalEvent });
                            if (onContextMenuFeature && e && e.originalEvent) {
                                onContextMenuFeature(feature, { x: e.originalEvent.clientX, y: e.originalEvent.clientY });
                            }
                        }
                    }}
                    {...({ id: feature.id } as any)}
                >
                    <Tooltip direction="center" permanent={false} className="bg-slate-900/95 backdrop-blur-md text-white border border-slate-700 shadow-xl rounded-xl p-2 font-bold text-[10px] tracking-wide pointer-events-none">
                        <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: effectiveColor }} />
                            <span>{linkedWork?.workName || feature.name || (isSector ? (isKa ? 'სექტორი' : 'Sector') : isBoundary ? (isKa ? 'საზღვარი' : 'Boundary') : (isKa ? 'დავალება' : 'Task'))}</span>
                            {isTaskOrWorkArea && taskStyle && (
                                <span className={`px-1.5 py-0.5 rounded text-[8.5px] font-extrabold ${
                                    taskStyle.isCompleted ? 'bg-emerald-500/25 text-emerald-300' :
                                    taskStyle.isUrgent ? 'bg-red-500/30 text-red-200' :
                                    taskStyle.isActive ? 'bg-amber-500/25 text-amber-200' :
                                    'bg-cyan-500/25 text-cyan-200'
                                }`}>
                                    {taskStyle.label}
                                </span>
                            )}
                            {!isTaskOrWorkArea && !isBoundary && (
                                <span className="px-1.5 py-0.5 rounded text-[8.5px] font-extrabold bg-emerald-500/25 text-emerald-200">
                                    {isKa ? 'სექტორი' : 'SECTOR'}
                                </span>
                            )}
                        </div>
                        <div className="text-slate-300 font-mono text-[9px] mt-0.5">
                            {areaHa >= 0.01 ? `${areaHa.toFixed(2)} Ha` : `${areaSqMeters.toFixed(0)} m²`}
                            {isTaskOrWorkArea && detectedSector ? ` · ${detectedSector}` : ''}
                            {isTaskOrWorkArea && resolvedWorkerCount > 0 ? ` · ${resolvedWorkerCount} ${isKa ? 'ადამ.' : 'ppl'}` : ''}
                            {!isTaskOrWorkArea && (feature as any).cropType ? ` · ${(feature as any).cropType}` : ''}
                        </div>
                    </Tooltip>

                    {isTaskOrWorkArea && taskStyle && (
                        <Popup className="harvest-log-popup" minWidth={268} maxWidth={310}>
                            <div
                                className="p-2.5 text-slate-900 space-y-2"
                                onMouseDown={(e) => e.stopPropagation()}
                                onDoubleClick={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                            >
                                {/* Header: Type + Status + Name */}
                                <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-100">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-1 flex-wrap mb-1">
                                            <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${taskStyle.badgeBg} ${taskStyle.badgeText} ${taskStyle.badgeBorder}`}>
                                                {taskStyle.label}
                                            </span>
                                            <span className={`text-[9px] font-black uppercase ${taskStyle.isCompleted ? 'text-emerald-600' : 'text-amber-600'}`}>
                                                {taskStyle.isCompleted ? (isKa ? '✓ შესრულებული' : '✓ Completed') : (isKa ? '● აქტიური' : '● Active')}
                                            </span>
                                        </div>
                                        <h4 className="text-xs font-black text-slate-900 leading-snug break-words">
                                            {linkedWork?.workName || feature.name || (isKa ? 'მონიშნული დავალება' : 'Marked Task Area')}
                                        </h4>
                                    </div>
                                    <span
                                        className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5 ring-2 ring-white shadow"
                                        style={{ backgroundColor: taskStyle.color }}
                                    />
                                </div>

                                {/* Compact Meta Grid: Sector/Area, Date, Assigner, Workers */}
                                <div className="grid grid-cols-2 gap-1.5 bg-slate-50 rounded-xl p-2 border border-slate-200/80 text-[10px]">
                                    <div className="min-w-0">
                                        <span className="text-[8px] font-bold uppercase text-slate-400 block">
                                            {isKa ? 'ფართი / სექტორი' : 'Area / Sector'}
                                        </span>
                                        <span className="font-bold text-slate-800 block truncate" title={detectedSector || undefined}>
                                            {detectedSector ? `${detectedSector} · ` : ''}
                                            {areaHa >= 0.01 ? `${areaHa.toFixed(2)} ჰა` : `${areaSqMeters.toFixed(0)} მ²`}
                                        </span>
                                    </div>
                                    <div className="min-w-0">
                                        <span className="text-[8px] font-bold uppercase text-slate-400 block">
                                            {isKa ? 'დღე / თარიღი' : 'Date'}
                                        </span>
                                        <span className="font-mono font-bold text-slate-800 tabular-nums block truncate">
                                            {resolvedDateDisplay}
                                        </span>
                                    </div>
                                    <div className="min-w-0">
                                        <span className="text-[8px] font-bold uppercase text-slate-400 block">
                                            {isKa ? 'ვინ დანიშნა' : 'Assigned By'}
                                        </span>
                                        <span className="font-bold text-slate-800 block truncate" title={resolvedAssignedBy}>
                                            {resolvedAssignedBy}
                                        </span>
                                    </div>
                                    <div className="min-w-0">
                                        <span className="text-[8px] font-bold uppercase text-slate-400 block">
                                            {workerActionText}
                                        </span>
                                        <div className="flex items-center gap-1 mt-0.5">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    applyTaskPatch({ workerCount: Math.max(0, resolvedWorkerCount - 1) });
                                                }}
                                                className="w-5 h-5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                                            >
                                                -
                                            </button>
                                            <span className="font-mono font-extrabold text-slate-900 tabular-nums px-1">
                                                {resolvedWorkerCount} {isKa ? 'ადამ.' : 'ppl'}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    applyTaskPatch({ workerCount: resolvedWorkerCount + 1 });
                                                }}
                                                className="w-5 h-5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                                            >
                                                +
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {((linkedWork?.notes || feature.notes || (feature as any).description)) && (
                                    <p className="text-[11px] text-slate-600 leading-snug bg-slate-50 border border-slate-200 rounded-lg p-2">
                                        {linkedWork?.notes || feature.notes || (feature as any).description}
                                    </p>
                                )}

                                {/* Priority & Color Picker (matches Field Marker Popup) */}
                                <div className="p-2 bg-slate-50/95 rounded-xl border border-slate-200">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-[9px] font-black text-slate-500 uppercase tracking-wider">
                                            {isKa ? 'პრიორიტეტი & ფერი' : 'Priority & Color'}
                                        </span>
                                        <span className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase ${
                                            resolvedPriority === 'urgent' ? 'bg-red-100 text-red-700' :
                                            resolvedPriority === 'high' ? 'bg-rose-100 text-rose-700' :
                                            resolvedPriority === 'low' ? 'bg-slate-200 text-slate-700' :
                                            'bg-amber-100 text-amber-700'
                                        }`}>
                                            {resolvedPriority.toUpperCase()}
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-4 gap-1 mb-2">
                                        {[
                                            { id: 'urgent' as const, hex: '#dc2626', dot: 'bg-red-400', label: isKa ? 'სასწრ' : 'Urg', active: 'bg-red-600 text-white shadow-sm ring-2 ring-red-400', idle: 'bg-white border border-red-200 text-red-700 hover:bg-red-50' },
                                            { id: 'high' as const, hex: '#ef4444', dot: 'bg-rose-400', label: isKa ? 'მაღალი' : 'High', active: 'bg-rose-500 text-white shadow-sm ring-2 ring-rose-300', idle: 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50' },
                                            { id: 'medium' as const, hex: '#f59e0b', dot: 'bg-amber-400', label: isKa ? 'საშ' : 'Med', active: 'bg-amber-500 text-white shadow-sm ring-2 ring-amber-300', idle: 'bg-white border border-amber-200 text-amber-700 hover:bg-amber-50' },
                                            { id: 'low' as const, hex: '#64748b', dot: 'bg-slate-400', label: isKa ? 'დაბალი' : 'Low', active: 'bg-slate-600 text-white shadow-sm ring-2 ring-slate-400', idle: 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100' },
                                        ].map(p => (
                                            <button
                                                key={p.id}
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    applyTaskPatch({
                                                        priority: p.id,
                                                        isUrgent: p.id === 'urgent',
                                                        color: p.hex,
                                                        customColor: p.hex
                                                    });
                                                    toast.success(isKa ? `პრიორიტეტი: ${p.label}` : `Priority: ${p.label}`);
                                                }}
                                                className={`py-1 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                                    resolvedPriority === p.id ? p.active : p.idle
                                                }`}
                                            >
                                                <span className={`w-1.5 h-1.5 rounded-full ${p.dot}`} />
                                                {p.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-200">
                                        <span className="text-[8px] font-bold text-slate-400 uppercase">
                                            {isKa ? 'ფერის არჩევა:' : 'Select Color:'}
                                        </span>
                                        <div className="flex items-center gap-1">
                                            {['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#64748b'].map(hex => {
                                                const activeCol = (explicitCustomColor || taskStyle.color) === hex;
                                                return (
                                                    <button
                                                        key={hex}
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            applyTaskPatch({ color: hex, customColor: hex });
                                                            toast.success(isKa ? 'ფართობის ფერი შეიცვალა' : 'Area color updated');
                                                        }}
                                                        style={{ backgroundColor: hex }}
                                                        className={`w-4 h-4 rounded-full border border-white shadow-sm transition-transform hover:scale-125 cursor-pointer ${
                                                            activeCol ? 'ring-2 ring-indigo-500 scale-110' : ''
                                                        }`}
                                                    />
                                                );
                                            })}
                                            <label
                                                className="relative w-4 h-4 rounded-full overflow-hidden border border-slate-300 cursor-pointer shadow-sm hover:scale-110 transition-transform"
                                                title={isKa ? 'საკუთარი ფერი' : 'Custom color'}
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <input
                                                    type="color"
                                                    value={taskStyle.color || '#ef4444'}
                                                    onChange={(e) => applyTaskPatch({ color: e.target.value, customColor: e.target.value })}
                                                    className="absolute -top-2 -left-2 w-8 h-8 opacity-0 cursor-pointer"
                                                />
                                                <span className="w-full h-full block bg-gradient-to-tr from-rose-500 via-amber-400 to-indigo-500" />
                                            </label>
                                        </div>
                                    </div>
                                </div>

                                {/* Stage Classification + Explicit Tasks & Works Transfer */}
                                <div className="grid grid-cols-3 gap-1">
                                    {[
                                        { id: 'planning' as const, status: 'planned' as const, label: isKa ? 'დაგეგმვა' : 'Planning', activeCls: 'bg-violet-600 text-white border-violet-600', idleCls: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100' },
                                        { id: 'task' as const, status: 'pending' as const, label: isKa ? 'დავალება' : 'Task', activeCls: 'bg-cyan-600 text-white border-cyan-600', idleCls: 'bg-cyan-50 text-cyan-800 border-cyan-200 hover:bg-cyan-100' },
                                        { id: 'active_work' as const, status: 'active' as const, label: isKa ? 'მიმდინარე' : 'Active', activeCls: 'bg-amber-500 text-white border-amber-500', idleCls: 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100' },
                                    ].map((stage) => {
                                        const activeStage = !taskStyle.isCompleted && resolvedCategory === stage.id;
                                        return (
                                            <button
                                                key={stage.id}
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    applyTaskPatch({
                                                        taskCategory: stage.id,
                                                        status: stage.status
                                                    });
                                                }}
                                                className={`py-1 px-1 rounded-lg border text-[9px] font-bold transition-all cursor-pointer truncate ${activeStage ? stage.activeCls : stage.idleCls}`}
                                            >
                                                {stage.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Explicit opt-in transfer button to Tasks & Works */}
                                {(!linkedWork || linkedWork.source === 'planner') && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            const nextSync = !isSyncedToWork;
                                            applyTaskPatch({ addToWorkAssignment: nextSync });
                                            toast.success(
                                                nextSync
                                                    ? (isKa ? 'გადავიდა Tasks & Works-ში!' : 'Sent to Tasks & Works!')
                                                    : (isKa ? 'მოიხსნა Tasks & Works-დან (დარჩა Planner-ში)' : 'Removed from Tasks & Works (kept in Planner)')
                                            );
                                        }}
                                        className={`w-full py-1.5 px-2.5 rounded-xl border text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                                            isSyncedToWork
                                                ? 'bg-indigo-50 border-indigo-300 text-indigo-800 hover:bg-indigo-100'
                                                : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-700'
                                        }`}
                                    >
                                        <span>{isSyncedToWork ? (isKa ? '✓ გადატანილია Tasks & Works-ში' : '✓ In Tasks & Works') : (isKa ? '→ გადატანა Tasks & Works-ში' : '→ Send to Tasks & Works')}</span>
                                    </button>
                                )}

                                {/* Primary Action Stack (Exact match to Marker Popup in screenshot) */}
                                <div className="space-y-1.5 pt-1">
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            const nextCompleted = !taskStyle.isCompleted;
                                            applyTaskPatch({
                                                status: nextCompleted ? 'completed' : (resolvedCategory === 'active_work' ? 'active' : 'pending')
                                            });
                                            toast.success(
                                                nextCompleted
                                                    ? (isKa ? 'მონიშნულია შესრულებულად ✓' : 'Marked as Completed ✓')
                                                    : (isKa ? 'დაბრუნდა აქტიურ სტატუსზე' : 'Reopened task')
                                            );
                                        }}
                                        className={`w-full py-2 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm ${
                                            taskStyle.isCompleted
                                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200'
                                                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                        }`}
                                    >
                                        {taskStyle.isCompleted
                                            ? (isKa ? '✓ შესრულებულია (დაბრუნება)' : '✓ COMPLETED (REOPEN)')
                                            : (isKa ? 'შესრულებულად მონიშვნა' : 'MARK COMPLETED')}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (appMode === 'system') {
                                                onSelectFeature(feature.id, { event: e.nativeEvent as any });
                                            } else {
                                                window.dispatchEvent(
                                                    new CustomEvent('agrimap_navigate_module', {
                                                        detail: { mode: appMode === 'tasks' ? 'system' : 'tasks', featureId: feature.id }
                                                    })
                                                );
                                            }
                                        }}
                                        className="w-full py-1.5 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-bold transition-colors cursor-pointer"
                                    >
                                        {appMode === 'system'
                                            ? (isKa ? 'რეესტრში ჩვენება / დეტალები' : 'Show in Registry / Notes')
                                            : (isKa ? 'გახსნა Tasks & Works / Planner-ში' : 'Open in Planner / Notes')}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (props.onDeleteFeature) {
                                                props.onDeleteFeature([feature.id]);
                                                toast.success(isKa ? 'დავალების ფართობი წაიშალა რუკიდან' : 'Task area removed from map');
                                            } else {
                                                window.dispatchEvent(new CustomEvent('agrimap_delete_features', { detail: { ids: [feature.id] } }));
                                                toast.success(isKa ? 'დავალების ფართობი წაიშალა რუკიდან' : 'Task area removed from map');
                                            }
                                        }}
                                        className="w-full py-1.5 px-3 bg-white hover:bg-red-600 text-red-600 hover:text-white border border-red-200 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                                    >
                                        {isKa ? 'რუკიდან წაშლა' : 'REMOVE FROM MAP'}
                                    </button>
                                </div>
                            </div>
                        </Popup>
                    )}
                </Polygon>
            );
        }

        // Render Polyline: Line / Trench / Road / Irrigation Line / Pencil Sketch
        if (feature.type === 'line' || feature.type === 'trench' || feature.type === 'irrigation_line' || (feature as any).type === 'pencil') {
            const geometry = parseGeometry(feature.geometry);
            if (!Array.isArray(geometry) || geometry.length < 2) return null;
            const validGeom = geometry.filter(p => isLatLngValid(p)) as [number, number][];
            if (validGeom.length < 2) return null;

            const isPencil = feature.isPencil || feature.subType === 'pencil' || (feature as any).type === 'pencil';
            const isRoad = (feature as LinePlantationFeature).lineType === 'road' || (feature as LinePlantationFeature).lineType === 'path';
            const isTrench = !isRoad && (feature.type === 'trench' || (feature as LinePlantationFeature).lineType === 'row');
            const isIrrigation = feature.type === 'irrigation_line' || (feature as LinePlantationFeature).lineType === 'irrigation';
            const defaultColor = isPencil ? '#f59e0b' : isRoad ? '#78716c' : isTrench ? '#f97316' : isIrrigation ? '#0284c7' : '#eab308';
            const effectiveColor = isSelected ? '#ef4444' : isHighlighted ? '#3b82f6' : (feature.color || defaultColor);
            const weight = isSelected ? 5 : isRoad ? 5 : isPencil ? 3.5 : isTrench ? 3.5 : 3;
            const dashArray = isIrrigation ? '4, 6' : undefined;

            const lineLength = calculateLineLength(validGeom);
            const plantCount = (feature as LinePlantationFeature).calculatedPlantCount;
            const midpoint = validGeom[Math.floor(validGeom.length / 2)];

            const findSeedlingUnderClick = (latlng?: L.LatLng): SeedlingPlantationFeature | null => {
                const mapInst = mapInstanceRef.current;
                if (!mapInst || !latlng || seedlingFeatures.length === 0) return null;
                const clickPt = mapInst.latLngToContainerPoint(latlng);
                const maxPxSq = 9.5 * 9.5;
                let closest: SeedlingPlantationFeature | null = null;
                let closestSq = maxPxSq;
                for (let i = 0; i < seedlingFeatures.length; i++) {
                    const sf = seedlingFeatures[i] as SeedlingPlantationFeature;
                    const pt = parseGeometry(sf.geometry);
                    if (!isLatLngValid(pt)) continue;
                    const dLat = Math.abs(Number(pt[0]) - latlng.lat);
                    const dLng = Math.abs(Number(pt[1]) - latlng.lng);
                    if (dLat > 0.002 || dLng > 0.002) continue;
                    const sPt = mapInst.latLngToContainerPoint([Number(pt[0]), Number(pt[1])]);
                    const dx = sPt.x - clickPt.x;
                    const dy = sPt.y - clickPt.y;
                    const distSq = dx * dx + dy * dy;
                    if (distSq <= closestSq) {
                        closestSq = distSq;
                        closest = sf;
                    }
                }
                return closest;
            };

            const handleLineClick = (e: L.LeafletMouseEvent) => {
                if (activeDrawingTool?.tool) return;
                markPriorityClick();
                L.DomEvent.stopPropagation(e);
                if (e && e.originalEvent) {
                    L.DomEvent.stopPropagation(e.originalEvent);
                }
                const hitSeedling = findSeedlingUnderClick(e?.latlng);
                if (hitSeedling) {
                    onSelectFeature(hitSeedling.id, { event: e?.originalEvent });
                    return;
                }
                onSelectFeature(feature.id, { event: e?.originalEvent });
                if (isPencil && onContextMenuFeature && e && e.originalEvent) {
                    onContextMenuFeature(feature, { x: e.originalEvent.clientX, y: e.originalEvent.clientY });
                }
            };

            const handleLineContextMenu = (e: L.LeafletMouseEvent) => {
                markPriorityClick();
                L.DomEvent.stopPropagation(e);
                if (e && e.originalEvent) {
                    L.DomEvent.stopPropagation(e.originalEvent);
                    e.originalEvent.preventDefault();
                }
                const hitSeedling = findSeedlingUnderClick(e?.latlng);
                if (hitSeedling) {
                    onSelectFeature(hitSeedling.id, { event: e?.originalEvent });
                    if (onContextMenuFeature && e && e.originalEvent) {
                        onContextMenuFeature(hitSeedling, { x: e.originalEvent.clientX, y: e.originalEvent.clientY });
                    }
                    return;
                }
                onSelectFeature(feature.id, { event: e?.originalEvent });
                if (onContextMenuFeature && e && e.originalEvent) {
                    onContextMenuFeature(feature, { x: e.originalEvent.clientX, y: e.originalEvent.clientY });
                }
            };

            const useWideHitTarget = !prioritizeTasksPane && !activeDrawingTool?.tool && !isEditing;
            const lineTooltip = (
                <Tooltip direction="top" className="bg-slate-900/90 backdrop-blur-md text-white border border-slate-700 shadow-xl rounded-xl p-2 font-black text-[10px] uppercase tracking-wider pointer-events-none">
                    <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: effectiveColor }} />
                        <span>{feature.name || (isPencil ? '✏️ Pencil Sketch' : isRoad ? '🚗 Road' : isTrench ? 'Trench' : 'Line')}</span>
                    </div>
                    <div className="text-amber-400 font-mono text-[9px] mt-0.5">
                        {`${lineLength.toFixed(1)}m`}
                        {isPencil ? ' • Left/Right-click for options' : isTrench ? ' • Click to Select • Right-click for Options' : (plantCount ? ` • ${plantCount} plants` : '')}
                    </div>
                </Tooltip>
            );

            return (
                <React.Fragment key={`${feature.id}-${mapRenderers ? 'svg' : 'init'}`}>
                    {useWideHitTarget && (
                        <Polyline
                            positions={validGeom}
                            pane={mapRenderers ? 'trenchPane' : undefined}
                            renderer={mapRenderers?.trenchSvg}
                            interactive={true}
                            bubblingMouseEvents={false}
                            pathOptions={{
                                color: effectiveColor,
                                weight: 18,
                                opacity: 0,
                                lineCap: 'round',
                                lineJoin: 'round'
                            } as any}
                            eventHandlers={{
                                click: handleLineClick,
                                contextmenu: handleLineContextMenu
                            }}
                        >
                            {lineTooltip}
                        </Polyline>
                    )}
                    <Polyline
                        positions={validGeom}
                        pane={mapRenderers ? 'trenchPane' : undefined}
                        renderer={mapRenderers?.trenchSvg}
                        interactive={!useWideHitTarget && !activeDrawingTool?.tool}
                        bubblingMouseEvents={false}
                        pathOptions={{
                            color: effectiveColor,
                            weight,
                            dashArray,
                            lineCap: 'round',
                            lineJoin: 'round',
                            opacity: isSelected ? 1 : 0.95,
                            className: isSelected ? 'leaflet-feature-selected' : '',
                            id: feature.id
                        } as any}
                        eventHandlers={useWideHitTarget ? undefined : {
                            click: handleLineClick,
                            contextmenu: handleLineContextMenu
                        }}
                        {...({ id: feature.id } as any)}
                    >
                        {!useWideHitTarget && lineTooltip}
                    </Polyline>

                    {isPencil && midpoint && (
                        <Marker
                            position={midpoint}
                            icon={createPencilSketchBadgeIcon(feature, lineLength, isSelected)}
                            eventHandlers={{
                                click: (e) => {
                                    if (e && e.originalEvent) {
                                        L.DomEvent.stopPropagation(e.originalEvent);
                                    }
                                    onSelectFeature(feature.id, { event: e?.originalEvent });
                                    if (onContextMenuFeature && e && e.originalEvent) {
                                        onContextMenuFeature(feature, { x: e.originalEvent.clientX, y: e.originalEvent.clientY });
                                    }
                                }
                            }}
                        />
                    )}
                </React.Fragment>
            );
        }

        // Render Seedling Marker
        if (feature.type === 'seedling') {
            const geometry = parseGeometry(feature.geometry);
            if (!isLatLngValid(geometry)) return null;
            const condition = (feature as SeedlingPlantationFeature).condition || 'Good';
            const variety = (feature as SeedlingPlantationFeature).cropVariety || '';
            
            return (
                <Marker 
                    key={feature.id} 
                    position={geometry as [number, number]} 
                    icon={createSeedlingIcon(condition, isSelected)} 
                    eventHandlers={{ 
                        click: (e) => {
                            if (e && e.originalEvent) {
                                L.DomEvent.stopPropagation(e.originalEvent);
                            }
                            onSelectFeature(feature.id, { event: e?.originalEvent });
                        },
                        contextmenu: (e) => {
                            if (e && e.originalEvent) {
                                L.DomEvent.stopPropagation(e.originalEvent);
                                e.originalEvent.preventDefault();
                            }
                            onSelectFeature(feature.id, { event: e?.originalEvent });
                            if (onContextMenuFeature && e && e.originalEvent) {
                                onContextMenuFeature(feature, { x: e.originalEvent.clientX, y: e.originalEvent.clientY });
                            }
                        }
                    }}
                    {...({ id: feature.id } as any)}
                >
                    {(isSelected || seedlingFeatures.length <= 100) && (
                        <Tooltip direction="top" offset={[0, -10]} className="bg-slate-900/95 backdrop-blur-md text-white border border-slate-700 shadow-xl rounded-lg px-2.5 py-1.5 font-black text-[10px] uppercase tracking-wider pointer-events-none">
                            <div className="text-white font-bold">{feature.name}</div>
                            {variety && <div className="text-emerald-400 text-[9px] mt-0.5">{variety}</div>}
                        </Tooltip>
                    )}
                </Marker>
            );
        }

        // Render Note / Checkpoint Marker
        if (feature.type === 'note' || feature.type === 'checkpoint') {
            const geometry = parseGeometry(feature.geometry);
            if (!isLatLngValid(geometry)) return null;
            const status = (feature as any).status || 'pending';
            const isCompleted = status === 'completed';
            
            return (
                <Marker 
                    key={feature.id}
                    ref={(layer) => {
                        if (layer) layerRefsMapRef.current.set(feature.id, layer as any);
                        else layerRefsMapRef.current.delete(feature.id);
                    }}
                    position={geometry as [number, number]} 
                    icon={createMonitoringIcon(feature as any)} 
                    eventHandlers={{ 
                        click: (e) => {
                            if (e && e.originalEvent) {
                                L.DomEvent.stopPropagation(e.originalEvent);
                            }
                            onSelectFeature(feature.id, { event: e?.originalEvent });
                        },
                        contextmenu: (e) => {
                            if (e && e.originalEvent) {
                                L.DomEvent.stopPropagation(e.originalEvent);
                                e.originalEvent.preventDefault();
                            }
                            onSelectFeature(feature.id, { event: e?.originalEvent });
                            if (onContextMenuFeature && e && e.originalEvent) {
                                onContextMenuFeature(feature, { x: e.originalEvent.clientX, y: e.originalEvent.clientY });
                            }
                        }
                    }}
                    {...({ id: feature.id } as any)}
                >
                    <Tooltip direction="top" className="bg-white border-none shadow-xl rounded-xl p-3">
                        <div className="font-black text-[10px] uppercase">{feature.name}</div>
                    </Tooltip>
                    <Popup>
                        <div className="p-2.5 min-w-[200px] text-slate-800">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                                    (feature as any).monitoringType === 'work' || (feature as any).source === 'tasks'
                                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                        : (feature as any).monitoringType === 'task' || (feature as any).source === 'planner'
                                        ? 'bg-blue-100 text-blue-800 border border-blue-300'
                                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                }`}>
                                    {(feature as any).taskType || (feature as any).monitoringType || feature.type}
                                </span>
                                <span className={`text-[9px] font-black uppercase ${isCompleted ? 'text-emerald-600' : 'text-amber-600'}`}>
                                    {isCompleted ? '✓ Completed' : '● Active'}
                                </span>
                            </div>

                            <div className="text-sm font-black text-slate-900 mb-1 leading-snug">{feature.name}</div>
                            <p className="text-[11px] text-slate-600 mb-2.5 bg-slate-50 p-2 rounded-lg border border-slate-200">
                                {feature.notes || feature.comment || (isKa ? 'საველე წერტილი' : 'Field location marker')}
                            </p>

                            {/* Interactive Priority & Color Picker */}
                            <div className="mb-2.5 p-2 bg-slate-50/95 rounded-xl border border-slate-200">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-[9px] font-black text-slate-500 uppercase tracking-wider">
                                        {isKa ? 'პრიორიტეტი & ფერი' : 'Priority & Color'}
                                    </span>
                                    <span className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase ${
                                        ((feature as any).priority || 'medium') === 'urgent' ? 'bg-red-100 text-red-700' :
                                        ((feature as any).priority || 'medium') === 'high' ? 'bg-rose-100 text-rose-700' :
                                        ((feature as any).priority || 'medium') === 'low' ? 'bg-slate-200 text-slate-700' :
                                        'bg-amber-100 text-amber-700'
                                    }`}>
                                        {((feature as any).priority || 'medium').toUpperCase()}
                                    </span>
                                </div>

                                {/* Priority level buttons */}
                                <div className="grid grid-cols-4 gap-1 mb-2">
                                    <button
                                        type="button"
                                        title={isKa ? "სასწრაფო (წითელი)" : "Urgent (Crimson Red)"}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUpdateFeature?.({
                                                ...feature,
                                                priority: 'urgent',
                                                color: '#dc2626',
                                                customColor: '#dc2626'
                                            } as any);
                                            toast.success(isKa ? "პრიორიტეტი: სასწრაფო (წითელი)" : "Priority: Urgent (Red)");
                                        }}
                                        className={`py-1 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                            (feature as any).priority === 'urgent'
                                                ? 'bg-red-600 text-white shadow-sm ring-2 ring-red-400'
                                                : 'bg-white border border-red-200 text-red-700 hover:bg-red-50'
                                        }`}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                                        {isKa ? 'სასწრ' : 'Urg'}
                                    </button>
                                    <button
                                        type="button"
                                        title={isKa ? "მაღალი (წითელი)" : "High (Red)"}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUpdateFeature?.({
                                                ...feature,
                                                priority: 'high',
                                                color: '#ef4444',
                                                customColor: '#ef4444'
                                            } as any);
                                            toast.success(isKa ? "პრიორიტეტი: მაღალი (წითელი)" : "Priority: High (Red)");
                                        }}
                                        className={`py-1 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                            (feature as any).priority === 'high'
                                                ? 'bg-rose-500 text-white shadow-sm ring-2 ring-rose-300'
                                                : 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50'
                                        }`}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
                                        {isKa ? 'მაღალი' : 'High'}
                                    </button>
                                    <button
                                        type="button"
                                        title={isKa ? "საშუალო (ყვითელი)" : "Medium (Yellow)"}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUpdateFeature?.({
                                                ...feature,
                                                priority: 'medium',
                                                color: '#f59e0b',
                                                customColor: '#f59e0b'
                                            } as any);
                                            toast.success(isKa ? "პრიორიტეტი: საშუალო (ყვითელი)" : "Priority: Medium (Yellow)");
                                        }}
                                        className={`py-1 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                            !(feature as any).priority || (feature as any).priority === 'medium'
                                                ? 'bg-amber-500 text-white shadow-sm ring-2 ring-amber-300'
                                                : 'bg-white border border-amber-200 text-amber-700 hover:bg-amber-50'
                                        }`}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                                        {isKa ? 'საშ' : 'Med'}
                                    </button>
                                    <button
                                        type="button"
                                        title={isKa ? "დაბალი (რუხი)" : "Low (Grey)"}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUpdateFeature?.({
                                                ...feature,
                                                priority: 'low',
                                                color: '#64748b',
                                                customColor: '#64748b'
                                            } as any);
                                            toast.success(isKa ? "პრიორიტეტი: დაბალი (რუხი)" : "Priority: Low (Grey)");
                                        }}
                                        className={`py-1 px-1 rounded-lg text-[8px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                            (feature as any).priority === 'low'
                                                ? 'bg-slate-600 text-white shadow-sm ring-2 ring-slate-400'
                                                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                                        }`}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                                        {isKa ? 'დაბალი' : 'Low'}
                                    </button>
                                </div>

                                {/* Custom Color palette row */}
                                <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-200">
                                    <span className="text-[8px] font-bold text-slate-400 uppercase">
                                        {isKa ? 'ფერის არჩევა:' : 'Select Color:'}
                                    </span>
                                    <div className="flex items-center gap-1">
                                        {[
                                            { hex: '#ef4444', label: 'Red (High)' },
                                            { hex: '#f59e0b', label: 'Yellow (Med)' },
                                            { hex: '#10b981', label: 'Emerald' },
                                            { hex: '#3b82f6', label: 'Blue' },
                                            { hex: '#8b5cf6', label: 'Purple' },
                                            { hex: '#64748b', label: 'Grey (Low)' },
                                        ].map(col => {
                                            const isSelected = (feature as any).color === col.hex || (feature as any).customColor === col.hex;
                                            return (
                                                <button
                                                    key={col.hex}
                                                    type="button"
                                                    title={col.label}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onUpdateFeature?.({
                                                            ...feature,
                                                            color: col.hex,
                                                            customColor: col.hex
                                                        } as any);
                                                        toast.success(isKa ? "წერტილის ფერი შეიცვალა" : "Marker color updated");
                                                    }}
                                                    style={{ backgroundColor: col.hex }}
                                                    className={`w-4 h-4 rounded-full border border-white shadow-sm transition-transform hover:scale-125 cursor-pointer ${
                                                        isSelected ? 'ring-2 ring-indigo-500 scale-110' : ''
                                                    }`}
                                                />
                                            );
                                        })}
                                        {/* Color Picker input */}
                                        <label 
                                            className="relative w-4 h-4 rounded-full overflow-hidden border border-slate-300 cursor-pointer shadow-sm hover:scale-110 transition-transform" 
                                            title={isKa ? "საკუთარი ფერის არჩევა" : "Choose custom color"}
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <input
                                                type="color"
                                                value={(feature as any).color || '#ef4444'}
                                                onChange={(e) => {
                                                    const hex = e.target.value;
                                                    onUpdateFeature?.({
                                                        ...feature,
                                                        color: hex,
                                                        customColor: hex
                                                    } as any);
                                                }}
                                                className="absolute -top-3 -left-3 w-10 h-10 opacity-0 cursor-pointer"
                                            />
                                            <span className="w-full h-full block bg-gradient-to-tr from-rose-500 via-amber-400 to-indigo-500"></span>
                                        </label>
                                    </div>
                                </div>
                            </div>
                            
                            {/* Mark Completed Toggle */}
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    const nextStatus = isCompleted ? 'pending' : 'completed';
                                    onUpdateFeature?.({ ...feature, status: nextStatus } as any);
                                }}
                                className={`w-full py-2 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all cursor-pointer ${
                                    isCompleted ? 'bg-slate-100 text-slate-500 border border-slate-300 hover:bg-slate-200' : 'bg-emerald-600 text-white shadow-md shadow-emerald-200 hover:bg-emerald-700'
                                }`}
                            >
                                {isCompleted ? (isKa ? 'აღდგენა (აქტიური)' : 'RESTORE ITEM') : (isKa ? 'შესრულებულად მონიშვნა' : 'MARK COMPLETED')}
                            </button>

                            {/* Open in Module Button */}
                            {((feature as any).monitoringType === 'work' || (feature as any).source === 'tasks') && (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        window.dispatchEvent(new CustomEvent('agrimap_navigate_module', { detail: { mode: 'tasks', featureId: feature.id } }));
                                    }}
                                    className="w-full mt-1.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl font-black text-[9px] uppercase tracking-wider border border-amber-200 transition-all cursor-pointer flex items-center justify-center gap-1"
                                >
                                    <span>{isKa ? 'სამუშაოების მოდულში გახსნა' : 'Open in Tasks & Works'}</span>
                                </button>
                            )}

                            {((feature as any).monitoringType === 'task' || (feature as any).source === 'planner' || feature.type === 'note') && (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        window.dispatchEvent(new CustomEvent('agrimap_navigate_module', { detail: { mode: 'planner', featureId: feature.id } }));
                                    }}
                                    className="w-full mt-1.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-xl font-black text-[9px] uppercase tracking-wider border border-blue-200 transition-all cursor-pointer flex items-center justify-center gap-1"
                                >
                                    <span>{isKa ? 'დამგეგმავში / შენიშვნებში ნახვა' : 'Open in Planner / Notes'}</span>
                                </button>
                            )}

                            {/* Remove from Map */}
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (props.onDeleteFeature) {
                                        props.onDeleteFeature([feature.id]);
                                        toast.success(isKa ? "ელემენტი წაიშალა რუკაზე." : "Item removed from map.");
                                    } else {
                                        toast.error(isKa ? "წაშლა მიუწვდომელია." : "Deletion not supported in this view.");
                                    }
                                }}
                                className="w-full mt-1.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl font-black text-[8.5px] uppercase tracking-wider border border-red-200 transition-all cursor-pointer"
                            >
                                {isKa ? 'რუკიდან წაშლა / მოცილება' : 'REMOVE FROM MAP'}
                            </button>
                        </div>
                    </Popup>
                </Marker>
            );
        }
        return null;
    };

    return (
        <div className="module-map_planner h-full w-full relative min-h-[400px]">
            {activeDrawingTool?.tool && ['checkpoint', 'note', 'seedling'].includes(activeDrawingTool.tool) && (
                <div className="absolute top-6 left-1/2 -translate-x-1/2 z-[2030] bg-slate-900/95 backdrop-blur-xl border border-slate-700 shadow-2xl rounded-2xl p-2.5 px-4 flex flex-wrap items-center justify-center gap-3 text-white pointer-events-auto leading-none animate-in fade-in slide-in-from-top-3 max-w-[95%] md:max-w-auto">
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="relative flex h-3 w-3">
                            <span 
                                className="relative inline-flex rounded-full h-3 w-3 shadow-sm border border-white/60"
                                style={{ backgroundColor: activeDrawingTool.color || '#ef4444' }}
                            />
                        </span>
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-200">
                            Placing {activeDrawingTool.tool === 'checkpoint' ? 'Checkpoint' : activeDrawingTool.tool === 'note' ? 'Note / Marker' : 'Seedling'}
                        </span>
                    </div>

                    {/* Priority & Color Selection */}
                    <div className="flex items-center gap-1 bg-slate-800/90 px-2 py-1 rounded-xl border border-slate-700/80 shrink-0">
                        <span className="text-[8.5px] font-black text-slate-400 uppercase tracking-wider mr-1">Importance:</span>
                        <button
                            type="button"
                            onClick={() => onSetActiveDrawingTool?.({ ...activeDrawingTool, priority: 'urgent', color: '#dc2626' })}
                            className={`px-2 py-0.5 rounded-lg text-[8px] font-black uppercase transition-all ${
                                activeDrawingTool.color === '#dc2626' || (activeDrawingTool as any).priority === 'urgent'
                                    ? 'bg-red-600 text-white shadow-sm ring-2 ring-red-400 font-bold'
                                    : 'text-red-400 hover:bg-slate-700/80'
                            }`}
                        >
                            Urgent (Red)
                        </button>
                        <button
                            type="button"
                            onClick={() => onSetActiveDrawingTool?.({ ...activeDrawingTool, priority: 'high', color: '#ef4444' })}
                            className={`px-2 py-0.5 rounded-lg text-[8px] font-black uppercase transition-all ${
                                activeDrawingTool.color === '#ef4444' || (activeDrawingTool as any).priority === 'high'
                                    ? 'bg-rose-500 text-white shadow-sm ring-2 ring-rose-300 font-bold'
                                    : 'text-rose-400 hover:bg-slate-700/80'
                            }`}
                        >
                            High (Red)
                        </button>
                        <button
                            type="button"
                            onClick={() => onSetActiveDrawingTool?.({ ...activeDrawingTool, priority: 'medium', color: '#f59e0b' })}
                            className={`px-2 py-0.5 rounded-lg text-[8px] font-black uppercase transition-all ${
                                activeDrawingTool.color === '#f59e0b' || (activeDrawingTool as any).priority === 'medium'
                                    ? 'bg-amber-500 text-white shadow-sm ring-2 ring-amber-300 font-bold'
                                    : 'text-amber-400 hover:bg-slate-700/80'
                            }`}
                        >
                            Med (Yellow)
                        </button>
                        <button
                            type="button"
                            onClick={() => onSetActiveDrawingTool?.({ ...activeDrawingTool, priority: 'low', color: '#64748b' })}
                            className={`px-2 py-0.5 rounded-lg text-[8px] font-black uppercase transition-all ${
                                activeDrawingTool.color === '#64748b' || (activeDrawingTool as any).priority === 'low'
                                    ? 'bg-slate-600 text-white shadow-sm ring-2 ring-slate-400 font-bold'
                                    : 'text-slate-400 hover:bg-slate-700/80'
                            }`}
                        >
                            Low (Grey)
                        </button>

                        <div className="flex items-center gap-1 ml-1.5 pl-1.5 border-l border-slate-700">
                            {[
                                '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'
                            ].map(c => (
                                <button
                                    key={c}
                                    type="button"
                                    onClick={() => onSetActiveDrawingTool?.({ ...activeDrawingTool, color: c, priority: c === '#dc2626' ? 'urgent' : c === '#ef4444' ? 'high' : 'medium' })}
                                    style={{ backgroundColor: c }}
                                    className={`w-3.5 h-3.5 rounded-full border border-white shadow-sm transition-transform hover:scale-125 cursor-pointer ${
                                        activeDrawingTool.color === c ? 'ring-2 ring-white scale-110' : ''
                                    }`}
                                />
                            ))}
                            <label className="relative w-3.5 h-3.5 rounded-full overflow-hidden border border-white cursor-pointer hover:scale-125 transition-transform" title="Custom color">
                                <input
                                    type="color"
                                    value={activeDrawingTool.color || '#ef4444'}
                                    onChange={(e) => onSetActiveDrawingTool?.({ ...activeDrawingTool, color: e.target.value })}
                                    className="absolute -top-2 -left-2 w-8 h-8 opacity-0 cursor-pointer"
                                />
                                <span className="w-full h-full block bg-gradient-to-tr from-rose-500 via-amber-400 to-indigo-500" />
                            </label>
                        </div>
                    </div>

                    <div className="w-px h-4 bg-slate-700 shrink-0" />
                    <button
                        onClick={() => {
                            if (!navigator.geolocation) {
                                toast.error("Geolocation is not supported by your browser.");
                                return;
                            }
                            const toastId = toast.info("Acquiring GPS for automatic point placement...");
                            navigator.geolocation.getCurrentPosition(
                                (position) => {
                                    const { latitude, longitude } = position.coords;
                                    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
                                        // Save location marker
                                        setMyLocation({
                                            lat: latitude,
                                            lng: longitude,
                                            isGps: true,
                                            label: `Placed ${activeDrawingTool.tool} under current GPS`
                                        });
                                        
                                        // Trigger onFeatureDrawn to construct the checkpoint or note data with priority & color
                                        if (onFeatureDrawn) {
                                            onFeatureDrawn(activeDrawingTool.tool as any, [latitude, longitude], undefined, {
                                                priority: (activeDrawingTool as any).priority || (activeDrawingTool.color === '#dc2626' ? 'urgent' : activeDrawingTool.color === '#ef4444' ? 'high' : 'medium'),
                                                color: activeDrawingTool.color,
                                                customColor: activeDrawingTool.color
                                            });
                                        }
                                        
                                        // Fly to it
                                        onSetFlyToBounds?.([
                                            [latitude - 0.002, longitude - 0.002],
                                            [latitude + 0.002, longitude + 0.002]
                                        ]);
                                        
                                        // Dismiss tool
                                        onSetActiveDrawingTool?.({ tool: null });
                                        
                                        toast.dismiss(toastId);
                                        toast.success(`Success! Planted ${activeDrawingTool.tool === 'checkpoint' ? 'Checkpoint' : activeDrawingTool.tool === 'note' ? 'Note' : 'Seedling'} directly under your current GPS coordinates.`);
                                    } else {
                                        toast.dismiss(toastId);
                                        toast.error("Invalid GPS coordinates retrieved.");
                                    }
                                },
                                (err) => {
                                    toast.dismiss(toastId);
                                    toast.error("Could not fetch GPS: " + err.message);
                                },
                                { enableHighAccuracy: true, timeout: 8000 }
                            );
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:scale-105 active:scale-95 shadow-md shrink-0"
                        title="Snap & save marker directly under your actual GPS location"
                    >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        <span>Add at My GPS Position</span>
                    </button>
                    <button 
                        onClick={() => onSetActiveDrawingTool?.({ tool: null })}
                        className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-all shrink-0"
                    >
                        <XIcon className="h-3.5 w-3.5" />
                    </button>
                </div>
            )}

            {(showSearch || props.topLeftSlot) && (
                <div className="absolute top-3 left-3 z-[2010] flex items-center gap-2 max-w-[calc(100%-60px)] pointer-events-none transition-all leading-normal">
                    {props.topLeftSlot && (
                        <div className="pointer-events-auto shrink-0">
                            {props.topLeftSlot}
                        </div>
                    )}
                    {showSearch && (
                        <div className="pointer-events-auto flex-1 min-w-0 w-[220px] sm:w-[270px] max-w-full">
                            <FloatingSearch 
                                onSearch={(b) => {
                                    handleRequestFlyToBounds(b);
                                }} 
                                plantationFeatures={plantationFeatures} 
                                onSelectFeature={onSelectFeature} 
                                crops={crops} 
                                activeOrgId={props.activeOrgId || props.currentUser?.currentOrgId}
                                onMyLocation={(lat, lng, isGps, label) => {
                                    setMyLocation({ lat, lng, isGps, label });
                                }}
                            />
                        </div>
                    )}
                </div>
            )}

            {!props.hideUndoRedo && (canUndo || canRedo) && <div className="absolute top-3 right-14 z-[1001] flex items-center gap-1 bg-white/95 backdrop-blur-xl border border-slate-200 shadow-lg rounded-xl p-1 transition-all">
                <button type="button" onClick={onUndo} disabled={!canUndo} className={`w-7 h-7 min-h-0 flex items-center justify-center rounded-lg transition-all ${canUndo ? 'text-slate-700 hover:bg-slate-100 cursor-pointer' : 'text-slate-300 cursor-not-allowed'}`} title="Undo Action">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                </button>
                <div className="w-[1px] h-4 bg-slate-200" />
                <button type="button" onClick={onRedo} disabled={!canRedo} className={`w-7 h-7 min-h-0 flex items-center justify-center rounded-lg transition-all ${canRedo ? 'text-slate-700 hover:bg-slate-100 cursor-pointer' : 'text-slate-300 cursor-not-allowed'}`} title="Redo Action">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 10H11a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" /></svg>
                </button>
            </div>}

            {/* Dedicated Custom Satellite Toggle & Map Controls Row */}
            {!props.hideBottomControls && (
                <div className="absolute bottom-3 left-3 z-[2010] flex flex-wrap items-center gap-1.5 max-w-[calc(100%-156px)] sm:max-w-[calc(100%-180px)] pointer-events-auto leading-none">
                    <button 
                        type="button"
                        onClick={handleToggleSatellite}
                        className="min-h-0 flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-lg rounded-xl text-[10px] sm:text-[11px] font-bold text-slate-800 hover:bg-slate-50 transition-all active:scale-95 whitespace-nowrap cursor-pointer"
                        title={activeIsSatellite ? "Switch to Street Map Style" : "Switch to Satellite Imagery Mode"}
                    >
                        <svg className={`w-3.5 h-3.5 shrink-0 ${activeIsSatellite ? 'text-emerald-600' : 'text-slate-500'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 002 2h1.5A1.5 1.5 0 0018 10.5V10a2 2 0 012-2h1.065M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>{activeIsSatellite ? t('map.satellite') : t('map.street_map')}</span>
                    </button>

                    <button 
                        type="button"
                        onClick={handleMapLocateMe}
                        disabled={gpsLocating}
                        className="min-h-0 flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-lg rounded-xl text-[10px] sm:text-[11px] font-bold text-slate-800 hover:bg-slate-50 transition-all active:scale-95 disabled:opacity-55 whitespace-nowrap cursor-pointer"
                        title={t('map.fly_to_me')}
                    >
                        {gpsLocating ? (
                            <div className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
                        ) : (
                            <svg className="w-3.5 h-3.5 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                        )}
                        <span className="hidden sm:inline">{gpsLocating ? t('map.locating') : t('map.fly_to_me')}</span>
                        <span className="sm:hidden">{isKa ? 'GPS' : 'Me'}</span>
                    </button>

                    {/* GPS Telemetry Toggle (Jackets & Vehicles) */}
                    <button 
                        type="button"
                        onClick={() => setShowGpsFleet(prev => !prev)}
                        className={`min-h-0 flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 backdrop-blur-xl border shadow-lg rounded-xl text-[10px] sm:text-[11px] font-bold transition-all active:scale-95 whitespace-nowrap cursor-pointer ${
                            showGpsFleet
                                ? 'bg-slate-900/95 text-cyan-300 border-cyan-500/40'
                                : 'bg-white/95 text-slate-600 border-slate-200/90 hover:bg-slate-50'
                        }`}
                        title={showGpsFleet ? "Hide GPS Telemetry (Smart Jackets & Vehicles)" : "Show GPS Telemetry (Smart Jackets & Vehicles)"}
                    >
                        <span className="text-xs leading-none">🛰️</span>
                        <span className="hidden md:inline">{isKa ? 'GPS ტელემეტრია' : 'GPS Fleet'}</span>
                        <span className="md:hidden">GPS</span>
                        {gpsFleet.length > 0 && (
                            <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold ${
                                showGpsFleet ? 'bg-cyan-500/20 text-cyan-200' : 'bg-slate-100 text-slate-600'
                            }`}>
                                {gpsFleet.length}
                            </span>
                        )}
                    </button>
                </div>
            )}
            
            <MapContainer 
                center={safeCenter} 
                zoom={safeZoom} 
                scrollWheelZoom={true} 
                wheelDebounceTime={100}
                wheelPxPerZoomLevel={110}
                zoomSnap={0.5}
                zoomDelta={0.5}
                bounceAtZoomLimits={false}
                inertia={true}
                inertiaDeceleration={3200}
                style={{ height: '100%', width: '100%', touchAction: 'none' }} 
                zoomControl={false} 
                doubleClickZoom={!activeDrawingTool?.tool}
                maxZoom={28}
                preferCanvas={false}
                {...{ editable: true, tap: false } as any}
            >
                <MapPanesInitializer prioritizeTasks={prioritizeTasksPane} onReady={handleMapPanesReady} />
                {activeIsSatellite ? (
                    <TileLayer 
                        key="sat-layer"
                        url="https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}" 
                        subdomains={['mt0', 'mt1', 'mt2', 'mt3']} 
                        attribution={isKa ? 'Leaflet | &copy; Google (გუგლი)' : 'Leaflet | &copy; Google'} 
                        maxZoom={28} 
                        maxNativeZoom={21}
                        updateWhenZooming={false}
                        updateWhenIdle={true}
                        keepBuffer={2}
                    />
                ) : (
                    <TileLayer 
                        key="street-layer"
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" 
                        attribution={isKa ? 'Leaflet | &copy; OpenStreetMap-ის ავტორები' : 'Leaflet | &copy; OpenStreetMap contributors'} 
                        maxZoom={28} 
                        maxNativeZoom={21}
                        updateWhenZooming={false}
                        updateWhenIdle={true}
                        keepBuffer={2}
                    />
                )}
                <LayersControl position="topright">
                    <LayersControl.Overlay checked name={isKa ? "სექტორები & ფართობები" : "Sectors & Plots"}>
                        <LayerGroup>
                            {sectorFeatures.map(feature => renderFeature(feature))}
                        </LayerGroup>
                    </LayersControl.Overlay>
                    <LayersControl.Overlay checked name={isKa ? "დავალებები & სამუშაო ზონები" : "Tasks & Work Zones"}>
                        <LayerGroup>
                            {taskAreaFeatures.map(feature => renderFeature(feature))}
                        </LayerGroup>
                    </LayersControl.Overlay>
                    <LayersControl.Overlay checked name={isKa ? "ხაზები & თხრილები" : "Lines & Trenches"}>
                        <LayerGroup>
                            {lineFeatures.map(feature => renderFeature(feature))}
                            {trenchSubzonePolygons && trenchSubzonePolygons.map((ringCoords, idx) => {
                                const validRing = ringCoords.filter(isValidCoordinate).map(p => [Number(p[0]), Number(p[1])] as [number, number]);
                                if (validRing.length < 3) return null;
                                return (
                                    <Polygon
                                        key={`trench-subzone-preview-${idx}`}
                                        positions={validRing}
                                        pathOptions={{
                                            color: '#06b6d4',
                                            fillColor: '#06b6d4',
                                            fillOpacity: 0.14,
                                            weight: 2.5,
                                            dashArray: '8, 6',
                                            opacity: 0.95
                                        }}
                                    />
                                );
                            })}
                            {trenchPreviewLines && trenchPreviewLines.map((lineCoords, idx) => {
                                const validCoords = lineCoords.filter(isValidCoordinate).map(p => [Number(p[0]), Number(p[1])] as [number, number]);
                                if (validCoords.length < 2) return null;
                                return (
                                    <Polyline
                                        key={`trench-preview-${idx}`}
                                        positions={validCoords}
                                        pathOptions={{
                                            color: '#3b82f6', // bright blue to stand out elegantly or #8b4513 for trench ochre
                                            weight: 2.5,
                                            dashArray: '6, 6',
                                            opacity: 0.9
                                        }}
                                    />
                                );
                            })}
                        </LayerGroup>
                    </LayersControl.Overlay>
                    <LayersControl.Overlay checked name={isKa ? "ნერგები" : "Seedlings"}>
                        <LayerGroup ref={setSeedlingLayerGroup}>
                            <SeedlingCanvasLayer
                                layerGroup={seedlingLayerGroup}
                                seedlingFeatures={seedlingFeatures}
                                selectedFeatureIds={selectedFeatureIds}
                                highlightedFeatureIds={highlightedFeatureIds}
                                editingGeometryId={editingGeometryId}
                                canvasRenderer={mapRenderers?.seedlingCanvas}
                                onPriorityClick={markPriorityClick}
                                onSelectFeature={onSelectFeature}
                                onContextMenuFeature={onContextMenuFeature}
                            />
                            {/* Render DOM marker ONLY for the single seedling currently being drag-edited */}
                            {editingGeometryId && seedlingFeatures
                                .filter(f => f.id === editingGeometryId)
                                .map(feature => renderFeature(feature))}
                        </LayerGroup>
                    </LayersControl.Overlay>
                    <LayersControl.Overlay checked name={isKa ? "ჩანაწერები & წერტილები" : "Notes & Checkpoints"}>
                        <LayerGroup>
                            {monitoringFeatures.map(feature => renderFeature(feature))}
                        </LayerGroup>
                    </LayersControl.Overlay>
                    <LayersControl.Overlay checked name={isKa ? "ოპერაციების ჟურნალი" : "Operations Log"}>
                        <LayerGroup>
                            {operationalLogs.map((log, logIdx) => {
                                const geom = parseGeometry(log.geometry);
                                if (!Array.isArray(geom)) return null;
                                const validGeom = geom.filter(p => isLatLngValid(p));
                                if (validGeom.length === 0) return null;
                                const key = `op-log-${log.id || logIdx}-${mapRenderers ? 'svg' : 'init'}`;
                                const logStyle = getTaskVisualStyle({
                                    status: log.status || 'active',
                                    priority: log.priority,
                                    taskCategory: log.taskCategory || 'active_work',
                                    isUrgent: log.isUrgent,
                                    isKa
                                });
                                const opColor = log.color || logStyle.color || '#f97316';
                                const pathOptions: any = {
                                    color: opColor,
                                    fillColor: opColor,
                                    fillOpacity: 0.24,
                                    dashArray: '5, 5',
                                    weight: 3
                                };
                                const clickHandler = (e: L.LeafletMouseEvent) => {
                                    if (activeDrawingTool?.tool) return;
                                    markPriorityClick();
                                    L.DomEvent.stopPropagation(e);
                                    if (e?.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
                                    props.onOperationalLogClick?.(log, e.latlng);
                                };
                                const commonOpProps = {
                                    pane: mapRenderers ? 'taskPane' : undefined,
                                    renderer: mapRenderers?.taskSvg,
                                    interactive: !activeDrawingTool?.tool,
                                    bubblingMouseEvents: false,
                                    pathOptions,
                                    eventHandlers: { click: clickHandler }
                                };
                                
                                if (validGeom.length === 1) {
                                    return <CircleMarker key={key} center={validGeom[0] as [number, number]} radius={10} {...commonOpProps} />;
                                } else if (validGeom.length === 2) {
                                    return <Polyline key={key} positions={validGeom as [number, number][]} {...commonOpProps} />;
                                } else {
                                    return <Polygon key={key} positions={validGeom as [number, number][]} {...commonOpProps} />;
                                }
                            })}
                        </LayerGroup>
                    </LayersControl.Overlay>
                    <LayersControl.Overlay checked name={isKa ? "მოსავლის ჟურნალი" : "Harvest Log"}>
                        <LayerGroup>
                            {harvestLogs.map((log, logIdx) => {
                                const geom = parseGeometry(log.geometry);
                                if (!Array.isArray(geom)) return null;
                                const validGeom = geom.filter(p => isLatLngValid(p));
                                if (validGeom.length === 0) return null;
                                const key = `har-log-${log.id || logIdx}`;
                                const pathOptions = { color: '#4d7c0f', fillColor: '#84cc16', fillOpacity: 0.4, weight: 3 };
                                const clickHandler = (e: L.LeafletMouseEvent) => props.onHarvestLogClick?.(log, e.latlng);
                                
                                const content = (
                                    <Tooltip direction="top" className="bg-slate-900 border-none shadow-2xl rounded-xl p-0 overflow-hidden">
                                        <div className="bg-slate-900 p-3 min-w-[150px]">
                                            <div className="flex justify-between items-center mb-2">
                                                <div className="text-[10px] font-black text-white uppercase tracking-tighter">{isKa ? 'მოსავლის ჟურნალი' : 'Harvest Area Log'}</div>
                                                <div className="text-[8px] text-slate-400 font-bold">{new Date(log.date).toLocaleDateString()}</div>
                                            </div>
                                            <div className="space-y-1">
                                                {(log.yieldByVariety || []).map((y: any, i: number) => (
                                                    <div key={i} className="flex justify-between items-center bg-slate-800/50 p-1.5 rounded-lg border border-slate-700/50">
                                                        <span className="text-[9px] font-bold text-indigo-300 uppercase">{y.variety || (isKa ? 'შერეული' : 'Mixed')}</span>
                                                        <span className="text-[10px] font-black text-white">{y.weightKg?.toFixed(1) || 0}kg</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </Tooltip>
                                );

                                if (validGeom.length === 1) {
                                    return (
                                        <CircleMarker key={key} center={validGeom[0] as [number, number]} radius={10} pathOptions={pathOptions} eventHandlers={{ click: clickHandler }}>
                                            {content}
                                        </CircleMarker>
                                    );
                                } else if (validGeom.length === 2) {
                                    return (
                                        <Polyline key={key} positions={validGeom as [number, number][]} pathOptions={pathOptions} eventHandlers={{ click: clickHandler }}>
                                            {content}
                                        </Polyline>
                                    );
                                } else {
                                    return (
                                        <Polygon key={key} positions={validGeom as [number, number][]} pathOptions={pathOptions} eventHandlers={{ click: clickHandler }}>
                                            {content}
                                        </Polygon>
                                    );
                                }
                            })}
                        </LayerGroup>
                    </LayersControl.Overlay>
                    <LayersControl.Overlay checked name={isKa ? "პირდაპირი ეთერი (Showcases)" : "Live Showcases & Call Broadcasts"}>
                        <LayerGroup>
                            {liveShowcases.map((showcase) => {
                                const validCoords = (showcase.coordinates || []).filter(isLatLngValid);
                                if (validCoords.length === 0) return null;
                                const color = showcase.color || '#10b981';
                                
                                const popupContent = (
                                    <div className="p-3 min-w-[200px] leading-relaxed">
                                        <div className="flex items-center justify-between gap-2 mb-1.5 pb-1 border-b border-slate-100">
                                            <span className="text-[10px] font-black text-emerald-600 uppercase tracking-wider">
                                                📍 Live Showcase
                                            </span>
                                            <span className="text-[9px] text-slate-400 font-mono">
                                                {new Date(showcase.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                        </div>
                                        <h5 className="text-xs font-black text-slate-900 mb-1">{showcase.title}</h5>
                                        {showcase.note && (
                                            <p className="text-[11px] text-slate-600 mb-2 italic bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                                                "{showcase.note}"
                                            </p>
                                        )}
                                        <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                                            <span>By {showcase.authorName}</span>
                                            {showcase.areaHa && (
                                                <span className="font-bold text-emerald-700">{showcase.areaHa.toFixed(2)} Ha</span>
                                            )}
                                        </div>
                                        {showcase.meetUrl && (
                                            <div className="mt-2 pt-2 border-t border-slate-100">
                                                <a
                                                    href={showcase.meetUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="block text-center py-1.5 px-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors"
                                                >
                                                    📹 Join Live Call
                                                </a>
                                            </div>
                                        )}
                                    </div>
                                );

                                if (showcase.shapeType === 'point' || validCoords.length === 1) {
                                    return (
                                        <CircleMarker
                                            key={showcase.id}
                                            center={validCoords[0]}
                                            radius={12}
                                            pathOptions={{
                                                color: '#10b981',
                                                fillColor: '#34d399',
                                                fillOpacity: 0.85,
                                                weight: 3
                                            }}
                                        >
                                            <Popup>{popupContent}</Popup>
                                        </CircleMarker>
                                    );
                                } else if (showcase.shapeType === 'line' || validCoords.length === 2) {
                                    return (
                                        <Polyline
                                            key={showcase.id}
                                            positions={validCoords}
                                            pathOptions={{
                                                color: '#10b981',
                                                weight: 4,
                                                dashArray: '8, 8',
                                                opacity: 0.95
                                            }}
                                        >
                                            <Popup>{popupContent}</Popup>
                                        </Polyline>
                                    );
                                } else {
                                    return (
                                        <Polygon
                                            key={showcase.id}
                                            positions={validCoords}
                                            pathOptions={{
                                                color: '#10b981',
                                                fillColor: '#10b981',
                                                fillOpacity: 0.25,
                                                weight: 3.5,
                                                dashArray: '4, 6'
                                            }}
                                        >
                                            <Popup>{popupContent}</Popup>
                                        </Polygon>
                                    );
                                }
                            })}

                            {/* In-progress drawing preview */}
                            {inProgressShowcasePoints.length > 0 && (
                                <>
                                    {inProgressShowcasePoints.length === 1 ? (
                                        <CircleMarker
                                            center={inProgressShowcasePoints[0]}
                                            radius={8}
                                            pathOptions={{ color: '#10b981', fillColor: '#10b981', fillOpacity: 0.9 }}
                                        />
                                    ) : (
                                        <Polyline
                                            positions={inProgressShowcasePoints}
                                            pathOptions={{ color: '#10b981', weight: 3, dashArray: '6, 6' }}
                                        />
                                    )}
                                    {inProgressShowcasePoints.map((pt, idx) => (
                                        <CircleMarker
                                            key={`showcase-vertex-${idx}`}
                                            center={pt}
                                            radius={5}
                                            pathOptions={{ color: '#ffffff', fillColor: '#10b981', fillOpacity: 1, weight: 2 }}
                                        />
                                    ))}
                                </>
                            )}
                        </LayerGroup>
                    </LayersControl.Overlay>
                </LayersControl>

                {/* 1. Surveillance Cameras Layer with Optical FOV Cones & Live View Prompt */}
                {showCameras && cameras.length > 0 && cameras.map((cam: PlantationCamera) => {
                    if (!Number.isFinite(cam.lat) || !Number.isFinite(cam.lng)) return null;
                    const fovPolygon = computeFovConePolygon(cam.lat, cam.lng, cam.azimuthDeg || 0, cam.fovAngleDeg || 95, cam.rangeM || 75);
                    const blindPolygon = computeBlindZonePolygon({
                        centerLat: cam.lat,
                        centerLng: cam.lng,
                        azimuthDeg: cam.azimuthDeg || 0,
                        fovAngleDeg: cam.fovAngleDeg || 95,
                        rangeM: cam.rangeM || 75,
                        mountHeightM: cam.mountHeightM || 6,
                        tiltAngleDeg: cam.tiltAngleDeg || 4
                    });
                    const blindDistM = computeBlindZoneDistanceM(cam.mountHeightM || 6, cam.tiltAngleDeg || 4, cam.fovAngleDeg || 95);

                    return (
                        <React.Fragment key={cam.id}>
                            {/* Optical Field of View (FOV) Cone */}
                            {fovPolygon.length > 2 && (
                                <Polygon
                                    positions={fovPolygon}
                                    pathOptions={{
                                        color: '#3b82f6',
                                        weight: 1.5,
                                        dashArray: '4, 4',
                                        fillColor: '#3b82f6',
                                        fillOpacity: 0.16
                                    }}
                                />
                            )}
                            {/* Blind Zone Arc directly beneath the camera pole */}
                            {blindPolygon.length > 2 && (
                                <Polygon
                                    positions={blindPolygon}
                                    pathOptions={{
                                        color: '#ef4444',
                                        weight: 1.2,
                                        dashArray: '2, 2',
                                        fillColor: '#ef4444',
                                        fillOpacity: 0.35
                                    }}
                                />
                            )}
                            {/* Camera Pole Marker - Draggable for easy moving & replacement */}
                            <Marker
                                position={[cam.lat, cam.lng]}
                                icon={createCameraMarkerIcon(cam)}
                                draggable={true}
                                eventHandlers={{
                                    click: () => {
                                        onSelectCameraForProperties?.(cam);
                                    },
                                    dragstart: (e) => {
                                        try { e.target._map?.dragging?.disable(); } catch {}
                                        onSelectCameraForProperties?.(cam);
                                    },
                                    dragend: (e) => {
                                        try { e.target._map?.dragging?.enable(); } catch {}
                                        const marker = e.target;
                                        const pos = marker.getLatLng();
                                        onUpdateCameraPosition?.(cam.id, pos.lat, pos.lng);
                                    }
                                }}
                            >
                                <Tooltip direction="top" className="bg-slate-900 text-white border border-slate-700 shadow-xl rounded-xl p-2 font-mono text-[10px]">
                                    <div><b>[CH0{cam.channel}] {cam.name}</b></div>
                                    <div className="text-slate-400">Tilt: {cam.tiltAngleDeg || 4}° • Range: {cam.rangeM}m</div>
                                </Tooltip>
                            </Marker>
                        </React.Fragment>
                    );
                })}

                {/* 2. Drone Missions Layer: Waypoints, Outbound/Return Legs, Circle Sectors */}
                {showDroneMissions && droneMission && !droneMission.isHidden && (
                    <React.Fragment>
                        {/* Waypoints Mode */}
                        {droneMission.mode === 'waypoints' && droneMission.waypoints.length > 0 && (
                            <>
                                {droneMission.waypoints.length > 1 && (
                                    <Polyline
                                        positions={droneMission.waypoints.map(wp => [wp.lat, wp.lng] as [number, number])}
                                        eventHandlers={{
                                            click: () => {
                                                onSelectDroneMissionForProperties?.();
                                            }
                                        }}
                                        pathOptions={{
                                            color: '#06b6d4',
                                            weight: 3.5,
                                            dashArray: '6, 6',
                                            opacity: 0.95
                                        }}
                                    />
                                )}
                                {droneMission.waypoints.map((wp, idx) => (
                                    <Marker
                                        key={wp.id}
                                        position={[wp.lat, wp.lng]}
                                        eventHandlers={{
                                            click: () => {
                                                onSelectDroneMissionForProperties?.();
                                            }
                                        }}
                                        icon={createDroneWaypointIcon(
                                            idx === 0 ? 'H' : wp.leg === 'return' ? 'R' : String(idx),
                                            idx === 0,
                                            wp.leg === 'return'
                                        )}
                                    >
                                        <Tooltip direction="top">
                                            <span className="font-mono text-[10px]">
                                                {idx === 0 ? 'Takeoff / Home' : wp.leg === 'return' ? 'Return Leg' : `WP #${idx}`} ({droneMission.altitudeM}m AGL)
                                            </span>
                                        </Tooltip>
                                    </Marker>
                                ))}
                            </>
                        )}

                        {/* Circle Sector Mode */}
                        {droneMission.mode === 'circle_sector' && droneMission.circleCenter && (
                            <>
                                <Circle
                                    center={droneMission.circleCenter}
                                    radius={droneMission.circleRadiusM || 60}
                                    eventHandlers={{
                                        click: () => {
                                            onSelectDroneMissionForProperties?.();
                                        }
                                    }}
                                    pathOptions={{
                                        color: '#06b6d4',
                                        weight: 2.5,
                                        dashArray: '8, 8',
                                        fillColor: '#06b6d4',
                                        fillOpacity: 0.14
                                    }}
                                />
                                <Marker
                                    position={droneMission.circleCenter}
                                    eventHandlers={{
                                        click: () => {
                                            onSelectDroneMissionForProperties?.();
                                        }
                                    }}
                                    icon={createDroneWaypointIcon('◎', true)}
                                >
                                    <Tooltip direction="top">
                                        <span className="font-mono text-[10px]">Sector Orbit Center ({droneMission.circleRadiusM || 60}m radius)</span>
                                    </Tooltip>
                                </Marker>
                            </>
                        )}

                        {/* Simulated In-Flight Drone Marker */}
                        {simulatedDronePosition && (
                            <Marker
                                position={[simulatedDronePosition.lat, simulatedDronePosition.lng]}
                                icon={createDroneFlightIcon(simulatedDronePosition.heading)}
                            >
                                <Tooltip direction="top" permanent>
                                    <div className="font-mono text-[9px] bg-slate-950 text-cyan-300 px-2 py-0.5 rounded border border-cyan-500/50">
                                        ALT: {droneMission.altitudeM}m | SPD: {droneMission.speedMs}m/s
                                    </div>
                                </Tooltip>
                            </Marker>
                        )}
                    </React.Fragment>
                )}

                {/* 3. Custom Sculpted Slopes Layer (Rings & Influence Zones) */}
                {customSlopes && customSlopes.filter(s => s && s.enabled).map((slope: any) => {
                    const isExcavation = slope.peakHeightM < 0;
                    return (
                        <React.Fragment key={slope.id}>
                            <Circle
                                center={[slope.centerLat, slope.centerLng]}
                                radius={slope.radiusM}
                                pathOptions={{
                                    color: isExcavation ? '#ef4444' : '#10b981',
                                    weight: 1.8,
                                    dashArray: '4, 4',
                                    fillColor: isExcavation ? '#ef4444' : '#10b981',
                                    fillOpacity: 0.12
                                }}
                            >
                                <Tooltip direction="top">
                                    <span className="font-mono text-[10px] font-bold">
                                        ⛰️ {slope.name}: {slope.peakHeightM > 0 ? `+${slope.peakHeightM}m` : `${slope.peakHeightM}m`} (R={slope.radiusM}m)
                                    </span>
                                </Tooltip>
                            </Circle>
                        </React.Fragment>
                    );
                })}

                <EditControl 
                  featureId={props.editingGeometryId || null} 
                  features={plantationFeatures} 
                  onUpdate={(f) => onUpdateFeature?.(f as any)} 
                />
                <ResizeHandler />
                <ZoomAwareLabelsLayer
                    lineFeatures={lineFeatures}
                    seedlingFeatures={seedlingFeatures}
                    isKa={isKa}
                />
                <TouchpadSmoothGuard />
                {showZoomControls && <CustomZoomControls topOffsetClass={props.zoomTopOffsetClass} />}
                <MapUpdater lat={safeLat} lng={safeLng} zoom={safeZoom} hasBounds={!!effectiveFlyToBounds} />
                <FlyToBoundsUpdater bounds={effectiveFlyToBounds} onComplete={handleFlyToComplete} onSyncView={handleSyncViewAfterFly} />
                <MapEventsHandler 
                    onMapClick={(latlng) => {
                        if (!activeDrawingTool?.tool && appMode === 'design') {
                            const hitSeedling = findSeedlingAtLatLng(latlng);
                            if (hitSeedling) {
                                markPriorityClick();
                                onSelectFeature(hitSeedling.id);
                                return;
                            }
                        }
                        props.onMapClick?.(latlng);
                    }} 
                    onSetCenter={props.onSetMapCenter} 
                    onSetZoom={props.onSetMapZoom} 
                    onMapContextMenu={onMapContextMenu}
                    lastPriorityClickRef={lastPriorityClickRef}
                />
                {activeDrawingTool?.tool && (
                    <DrawingHandler 
                        tool={activeDrawingTool.tool} 
                        showMeasurementGuide={showMeasurementGuide}
                        onDrawComplete={(geometry) => { 
                            if (activeDrawingTool.tool !== 'measure' && geometry) { 
                                onFeatureDrawn?.(activeDrawingTool.tool as any, geometry, undefined, {
                                    priority: (activeDrawingTool as any).priority || (activeDrawingTool.color === '#dc2626' ? 'urgent' : activeDrawingTool.color === '#ef4444' ? 'high' : 'medium'),
                                    color: activeDrawingTool.color,
                                    customColor: activeDrawingTool.color
                                }); 
                            } 
                            onSetActiveDrawingTool?.({ tool: null }); 
                        }} 
                        activeDrawingTool={activeDrawingTool} 
                        onMapClick={props.onMapClick} 
                    />
                )}
                {myLocation && isLatLngValid([myLocation.lat, myLocation.lng]) && (
                    <Marker 
                        position={[myLocation.lat, myLocation.lng]} 
                        icon={createMyLocationIcon(myLocation.isGps)}
                    >
                        <Popup>
                            <div className="p-2.5 min-w-[170px] leading-tight" onMouseDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-base">{myLocation.isGps ? '🔹' : '📍'}</span>
                                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider">
                                        {myLocation.isGps ? 'Your Location' : 'Target Location'}
                                    </span>
                                </div>
                                <p className="text-[10px] text-slate-500 font-bold mb-2">
                                    {myLocation.label || 'Acquired Location'}
                                </p>
                                <div className="p-1.5 bg-slate-50 border border-slate-100 rounded-lg text-center select-all cursor-pointer font-mono text-[9px] text-slate-600">
                                    {myLocation.lat.toFixed(6)}, {myLocation.lng.toFixed(6)}
                                </div>
                            </div>
                        </Popup>
                    </Marker>
                )}

                {/* GPS Telemetry Fleet: Smart Worker Jackets and Vehicles */}
                {showGpsFleet && gpsFleet.map((dev: any) => {
                    if (!isLatLngValid([dev.lat, dev.lng])) return null;
                    return (
                        <React.Fragment key={`gps-${dev.id}`}>
                            {/* Breadcrumb Trail */}
                            {dev.history && Array.isArray(dev.history) && dev.history.length > 1 && (
                                <Polyline
                                    positions={dev.history}
                                    pathOptions={{
                                        color: dev.type === 'worker_jacket' ? '#38bdf8' : '#4ade80',
                                        weight: 3,
                                        opacity: 0.75,
                                        dashArray: '4, 6'
                                    }}
                                />
                            )}
                            <Marker
                                position={[dev.lat, dev.lng]}
                                icon={createGpsDeviceIcon(dev)}
                            >
                                <Popup>
                                    <div className="p-3 min-w-[220px] text-slate-900 leading-tight">
                                        <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-100">
                                            <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-[9px] font-black uppercase rounded-md">
                                                {dev.type === 'worker_jacket' ? '🦺 Worker Jacket' : '🚜 Farm Vehicle'}
                                            </span>
                                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase rounded-md flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                {dev.status}
                                            </span>
                                        </div>
                                        <div className="text-sm font-black uppercase text-slate-900 mb-1">
                                            {dev.name}
                                        </div>
                                        <div className="text-[11px] text-slate-600 font-bold mb-2">
                                            Assigned: <span className="text-slate-900 font-black">{dev.assignedTo || 'Unassigned'}</span>
                                        </div>
                                        {dev.rowAssignment && (
                                            <div className="text-[10px] text-blue-600 bg-blue-50 p-1.5 rounded-lg font-bold mb-2 border border-blue-100">
                                                📍 {dev.rowAssignment}
                                            </div>
                                        )}
                                        <div className="grid grid-cols-2 gap-2 text-[10px] bg-slate-50 p-2 rounded-xl border border-slate-200/70 mb-2">
                                            <div>Speed: <span className="font-mono font-black text-slate-800">{dev.speedKmh} km/h</span></div>
                                            <div>Battery: <span className="font-mono font-black text-slate-800">{dev.batteryPct}%</span></div>
                                            <div>Altitude: <span className="font-mono font-black text-slate-800">{dev.altitudeM} m</span></div>
                                            <div>Accuracy: <span className="font-mono font-black text-slate-800">±{dev.accuracyM} m</span></div>
                                        </div>
                                        <div className="flex items-center justify-between text-[8px] text-slate-400 font-mono">
                                            <span>IMEI: {dev.imei}</span>
                                            <span>Proto: {dev.protocol}</span>
                                        </div>
                                    </div>
                                </Popup>
                            </Marker>
                        </React.Fragment>
                    );
                })}
                {props.children}
            </MapContainer>
        </div>
    );
};

export const MapComponent = React.memo(MapComponentInner);

export default MapComponent;
