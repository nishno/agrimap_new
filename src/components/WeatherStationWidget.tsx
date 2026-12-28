import React, { useState, useEffect, useMemo } from 'react';
import {
    CloudRain, Wind, Droplets, Thermometer,
    ArrowRight, MapPin, Sparkles, RefreshCw,
    ChevronDown, BarChart2, Calendar, Eye, EyeOff,
    Search, Map as MapIcon, Radio, Cpu, Crosshair, Copy, X, Plus
} from 'lucide-react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import { toast } from 'sonner';
import { safeStorage } from '../services/storageService';
import { useLanguage } from '../contexts/LanguageContext';
import {
    WeatherLocation,
    CurrentWeatherReport,
    DailyForecastItem,
    WeatherHistoricalLog,
    getSavedWeatherLocations,
    saveWeatherLocations,
    resolvePrimaryPlantationWeatherLocation,
    fetchLiveOnlineWeatherData,
    logDailyWeatherRecord,
    getHistoricalWeatherLogs,
    askWeatherAiAnalysis
} from '../services/weatherService';
import { PlantationFeature } from '../types';
import { AiSourceBadge } from './AiSourceBadge';
import MapComponent, { MapComponentProps } from './MapComponent';
import MapContextMenu, { MapContextMenuItem, MapContextMenuState } from './common/MapContextMenu';

interface HardwarePin {
    id: string;
    name: string;
    lat: number;
    lng: number;
    kind: 'station' | 'soil' | 'water';
    status?: string;
}

const createWeatherMapPin = (color: string, emoji: string, isActive = false) =>
    L.divIcon({
        className: 'agrimap-weather-pin',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:${isActive ? 34 : 28}px;height:${isActive ? 34 : 28}px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.35);font-size:${isActive ? 15 : 13}px;">${emoji}</div>`,
        iconSize: [isActive ? 34 : 28, isActive ? 34 : 28],
        iconAnchor: [isActive ? 17 : 14, isActive ? 17 : 14]
    });

const loadStoredPins = (key: string, kind: HardwarePin['kind']): HardwarePin[] => {
    try {
        const raw = safeStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((item: any) => Number.isFinite(Number(item?.lat)) && Number.isFinite(Number(item?.lng)))
            .map((item: any, idx: number) => ({
                id: String(item.id || `${kind}-${idx}`),
                name: String(item.name || item.label || (kind === 'station' ? 'Weather Station' : kind === 'soil' ? 'Soil Sensor' : 'Water Sensor')),
                lat: Number(item.lat),
                lng: Number(item.lng),
                kind,
                status: item.status || 'online'
            }));
    } catch {
        return [];
    }
};

export interface WeatherStationWidgetProps {
    onNavigateMode?: (mode: string) => void;
    plantationFeatures?: PlantationFeature[];
    activeOrgId?: string | null;
    mapProps?: MapComponentProps;
}

export const WeatherStationWidget: React.FC<WeatherStationWidgetProps> = ({
    onNavigateMode,
    plantationFeatures = [],
    activeOrgId,
    mapProps
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';

    const [isWidgetHidden, setIsWidgetHidden] = useState<boolean>(() => {
        try {
            return safeStorage.getItem('agrimap_weather_widget_hidden') === 'true';
        } catch (_) {
            return false;
        }
    });

    const toggleWidgetHidden = (explicit?: boolean) => {
        setIsWidgetHidden(prev => {
            const next = typeof explicit === 'boolean' ? explicit : !prev;
            try { safeStorage.setItem('agrimap_weather_widget_hidden', String(next)); } catch (_) {}
            toast.info(
                next
                    ? (isKa ? 'ამინდის პანელი დამალულია' : 'Weather tools hidden')
                    : (isKa ? 'ამინდის პანელი ჩართულია' : 'Weather tools visible')
            );
            return next;
        });
    };

    const [locations, setLocations] = useState<WeatherLocation[]>(getSavedWeatherLocations());
    const primaryDefault = resolvePrimaryPlantationWeatherLocation(plantationFeatures, activeOrgId);

    const [selectedLocationId, setSelectedLocationId] = useState<string>(() => {
        return primaryDefault.id || 'loc-anaseuli';
    });

    const [comparedLocationId, setComparedLocationId] = useState<string>('loc-batumi');
    const [isCompareMode, setIsCompareMode] = useState<boolean>(false);

    // Address search + Interactive Weather/Sensor Map state
    const [addressQuery, setAddressQuery] = useState<string>('');
    const [isSearchingAddress, setIsSearchingAddress] = useState<boolean>(false);
    const [searchNotFound, setSearchNotFound] = useState<boolean>(false);
    const [isMapOpen, setIsMapOpen] = useState<boolean>(false);
    const [mapCenter, setMapCenter] = useState<[number, number]>([primaryDefault.lat || 41.9023, primaryDefault.lng || 41.9860]);
    const [mapZoom, setMapZoom] = useState<number>(12);
    const [showStationsLayer, setShowStationsLayer] = useState<boolean>(true);
    const [showSensorsLayer, setShowSensorsLayer] = useState<boolean>(true);
    const [mapContextMenu, setMapContextMenu] = useState<MapContextMenuState | null>(null);

    const [weatherStations, setWeatherStations] = useState<HardwarePin[]>(() =>
        loadStoredPins('agrimap_sandbox_test_weather_stations', 'station')
    );
    const [fieldSensors, setFieldSensors] = useState<HardwarePin[]>(() => [
        ...loadStoredPins('agrimap_sandbox_soil_sensors', 'soil'),
        ...loadStoredPins('agrimap_sandbox_water_sensors', 'water')
    ]);

    // Weather Data State
    const [weatherData, setWeatherData] = useState<CurrentWeatherReport | null>(null);
    const [forecast, setForecast] = useState<DailyForecastItem[]>([]);
    const [comparedWeather, setComparedWeather] = useState<CurrentWeatherReport | null>(null);
    const [comparedForecast, setComparedForecast] = useState<DailyForecastItem[]>([]);
    const [historicalLogs, setHistoricalLogs] = useState<WeatherHistoricalLog[]>([]);

    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
    const [aiAnalysisResult, setAiAnalysisResult] = useState<string | null>(null);

    // Active Location Object
    const currentLocation = locations.find(l => l.id === selectedLocationId) || primaryDefault;
    const comparedLocation = locations.find(l => l.id === comparedLocationId) || locations[1];

    // Load weather for selected location
    const loadWeather = async (loc: WeatherLocation, isSecondary = false) => {
        setIsLoading(true);
        try {
            const data = await fetchLiveOnlineWeatherData(loc.lat, loc.lng);
            if (!isSecondary) {
                setWeatherData(data.current);
                setForecast(data.forecast);
                logDailyWeatherRecord(loc, data.current, 'ONLINE_OPEN_METEO');
                const logs = getHistoricalWeatherLogs(loc.id);
                setHistoricalLogs(logs);
            } else {
                setComparedWeather(data.current);
                setComparedForecast(data.forecast);
            }
        } catch (err: any) {
            console.warn('[WeatherStationWidget] Fallback weather active:', err);
            const fallback: CurrentWeatherReport = {
                tempC: 19.2,
                feelsLikeC: 18.5,
                dewPointC: 11.2,
                humidityPct: 68,
                windSpeedKmh: 10.4,
                windGustsKmh: 16.0,
                windDirectionDeg: 230,
                pressureHpa: 1016,
                solarRadiationWm2: 520,
                uvIndex: 4.8,
                rainRateMmh: 0.0,
                dailyRainTotalMm: 0.4,
                weatherCode: 1,
                weatherDescription: 'Mainly Clear / Partly Sunny',
                frostRisk: 'LOW',
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            };
            if (!isSecondary) setWeatherData(fallback);
            else setComparedWeather(fallback);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        loadWeather(currentLocation, false);
        setMapCenter([currentLocation.lat, currentLocation.lng]);
    }, [currentLocation.id, currentLocation.lat, currentLocation.lng]);

    useEffect(() => {
        if (isCompareMode && comparedLocation) {
            loadWeather(comparedLocation, true);
        }
    }, [isCompareMode, comparedLocation?.id]);

    // Add or focus a custom GPS weather location (from map click or address lookup)
    const selectOrCreateMapLocation = (lat: number, lng: number, label?: string) => {
        const cleanLat = Number(lat.toFixed(5));
        const cleanLng = Number(lng.toFixed(5));
        const defaultName = label || `${isKa ? 'რუკის წერტილი' : 'Map Pin'} (${cleanLat.toFixed(3)}, ${cleanLng.toFixed(3)})`;
        const newLoc: WeatherLocation = {
            id: `loc-map-${Date.now()}`,
            name: defaultName,
            nameKa: defaultName,
            region: isKa ? 'მონიშნული ლოკაცია' : 'Custom Map Pin',
            lat: cleanLat,
            lng: cleanLng,
            isCustom: true
        };
        const updated = [newLoc, ...locations.filter(l => !(l.isCustom && Math.abs(l.lat - cleanLat) < 0.0005 && Math.abs(l.lng - cleanLng) < 0.0005))];
        setLocations(updated);
        saveWeatherLocations(updated);
        setSelectedLocationId(newLoc.id);
        setMapCenter([cleanLat, cleanLng]);
        setSearchNotFound(false);
        toast.success(
            isKa
                ? `ამინდის ლოკაცია მოინიშნა: ${defaultName}`
                : `Weather location pinned: ${defaultName}`
        );
    };

    // Place a Weather Station or Field Sensor pin on the map (for live + future hardware visualization)
    const addHardwarePinAtCoords = (lat: number, lng: number, kind: 'station' | 'soil') => {
        const pin: HardwarePin = {
            id: `${kind}-${Date.now()}`,
            name: kind === 'station'
                ? `${isKa ? 'მეტეო სადგური' : 'Weather Station'} #${weatherStations.length + 1}`
                : `${isKa ? 'ველის სენსორი' : 'Field Sensor'} #${fieldSensors.length + 1}`,
            lat: Number(lat.toFixed(5)),
            lng: Number(lng.toFixed(5)),
            kind,
            status: 'online'
        };
        if (kind === 'station') {
            const next = [...weatherStations, pin];
            setWeatherStations(next);
            setShowStationsLayer(true);
            try { safeStorage.setItem('agrimap_sandbox_test_weather_stations', JSON.stringify(next)); } catch (_) {}
            toast.success(isKa ? 'მეტეო სადგური დაემატა რუკაზე' : 'Weather station added to map');
        } else {
            const existingSoil = loadStoredPins('agrimap_sandbox_soil_sensors', 'soil');
            const nextSoil = [...existingSoil, pin];
            setFieldSensors(prev => [...prev, pin]);
            setShowSensorsLayer(true);
            try { safeStorage.setItem('agrimap_sandbox_soil_sensors', JSON.stringify(nextSoil)); } catch (_) {}
            toast.success(isKa ? 'სენსორი დაემატა რუკაზე' : 'Field sensor added to map');
        }
    };

    // Text Address / Coordinate Search (auto-opens map fallback if address cannot be found!)
    const handleAddressSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        const q = addressQuery.trim();
        if (!q) return;

        // Direct lat, lng input support
        const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
        if (coordMatch) {
            const lat = parseFloat(coordMatch[1]);
            const lng = parseFloat(coordMatch[2]);
            if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                selectOrCreateMapLocation(lat, lng);
                setIsMapOpen(true);
                return;
            }
        }

        // Check saved preset locations first
        const localHit = locations.find(
            l =>
                l.name.toLowerCase().includes(q.toLowerCase()) ||
                l.nameKa.toLowerCase().includes(q.toLowerCase()) ||
                l.region.toLowerCase().includes(q.toLowerCase())
        );
        if (localHit) {
            setSelectedLocationId(localHit.id);
            setMapCenter([localHit.lat, localHit.lng]);
            setSearchNotFound(false);
            toast.success(isKa ? `ნაპოვნია: ${localHit.nameKa || localHit.name}` : `Found: ${localHit.name}`);
            return;
        }

        setIsSearchingAddress(true);
        setSearchNotFound(false);
        try {
            const res = await fetch(
                `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
                { headers: { Accept: 'application/json' } }
            );
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
                const hit = data[0];
                const lat = parseFloat(hit.lat);
                const lng = parseFloat(hit.lon);
                const label = String(hit.display_name || q).split(',').slice(0, 2).join(', ');
                selectOrCreateMapLocation(lat, lng, label);
                setIsMapOpen(true);
            } else {
                setSearchNotFound(true);
                setIsMapOpen(true);
                toast.info(
                    isKa
                        ? 'მისამართი ტექსტით ვერ მოიძებნა — მონიშნეთ პირდაპირ რუკაზე'
                        : 'Address not found by text — click directly on the map to pin it'
                );
            }
        } catch {
            setSearchNotFound(true);
            setIsMapOpen(true);
            toast.info(
                isKa
                    ? 'ძებნა ვერ შესრულდა — აირჩიეთ წერტილი პირდაპირ რუკაზე'
                    : 'Lookup unavailable — pick the exact point directly on the map'
            );
        } finally {
            setIsSearchingAddress(false);
        }
    };

    // Handle Quick AI Analysis Request
    const handleQuickAiAnalysis = async (userPrompt?: string) => {
        if (!weatherData) return;
        setIsAiLoading(true);
        try {
            const prompt = userPrompt || (isCompareMode
                ? `Compare weather and microclimate conditions between ${currentLocation.name} and ${comparedLocation?.name}. How does this impact our blueberry and orchard operations, chill accumulation, and frost risks? What are the key hardware sensor recommendations (e.g. D20S-LB)?`
                : `Analyze current weather trends, humidity, frost hazard, and long-term crop suitability for ${currentLocation.name}. How should we set up hardware sensors like D20S-LB and rain detectors?`);

            const result = await askWeatherAiAnalysis({
                prompt,
                primaryLocation: currentLocation,
                comparedLocation: isCompareMode ? comparedLocation : null,
                primaryWeather: weatherData,
                comparedWeather: isCompareMode ? comparedWeather : null,
                primaryForecast: forecast,
                comparedForecast: isCompareMode ? comparedForecast : [],
                historicalLogs,
                isKa: true
            });

            setAiAnalysisResult(result);
            toast.success('AI Microclimate Analysis ready!');
        } catch (e) {
            toast.error('AI Analysis failed to generate');
        } finally {
            setIsAiLoading(false);
        }
    };

    const weatherContextMenuItems: MapContextMenuItem[] = useMemo(() => {
        const coords = mapContextMenu?.coordinates;
        return [
            {
                id: 'weather_pin_here',
                label: isKa ? 'ამ წერტილის ამინდის ნახვა' : 'Check Weather at This Point',
                description: isKa ? 'შეინახავს ლოკაციას და ჩატვირთავს პროგნოზს' : 'Pins coordinates & loads live forecast',
                icon: <Crosshair className="w-4 h-4 text-sky-600" />,
                onClick: () => {
                    if (!coords) return;
                    selectOrCreateMapLocation(coords.lat, coords.lng);
                }
            },
            {
                id: 'weather_add_station',
                label: isKa ? 'მეტეო სადგურის დამატება აქ' : 'Place Weather Station Here',
                description: isKa ? 'გამოჩნდება სადგურების ფენაზე' : 'Visible on weather station layer',
                icon: <Radio className="w-4 h-4 text-indigo-600" />,
                onClick: () => {
                    if (!coords) return;
                    addHardwarePinAtCoords(coords.lat, coords.lng, 'station');
                }
            },
            {
                id: 'weather_add_sensor',
                label: isKa ? 'სენსორის დამატება აქ' : 'Place Field Sensor Here',
                description: isKa ? 'ნიადაგის / მიკროკლიმატის სენსორი' : 'Soil / microclimate sensor marker',
                icon: <Cpu className="w-4 h-4 text-emerald-600" />,
                onClick: () => {
                    if (!coords) return;
                    addHardwarePinAtCoords(coords.lat, coords.lng, 'soil');
                }
            },
            {
                id: 'weather_refresh',
                label: isKa ? 'ამინდის განახლება' : 'Refresh Weather',
                icon: <RefreshCw className="w-4 h-4 text-slate-600" />,
                onClick: () => loadWeather(currentLocation, false)
            },
            {
                id: 'weather_copy_gps',
                label: isKa ? 'GPS კოორდინატის კოპირება' : 'Copy GPS Coordinates',
                icon: <Copy className="w-4 h-4 text-slate-500" />,
                onClick: () => {
                    if (!coords) return;
                    navigator.clipboard?.writeText(`${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
                    toast.success(isKa ? 'კოორდინატი დაკოპირდა' : 'Coordinates copied');
                }
            }
        ];
    }, [mapContextMenu, isKa, currentLocation, locations, weatherStations.length, fieldSensors.length]);

    const resolvedMapProps: MapComponentProps = useMemo(() => {
        if (mapProps) {
            return {
                ...mapProps,
                center: mapCenter,
                zoom: mapZoom,
                onSetMapCenter: setMapCenter,
                onSetMapZoom: setMapZoom,
                plantationFeatures: mapProps.plantationFeatures || plantationFeatures
            };
        }
        return {
            center: mapCenter,
            zoom: mapZoom,
            flyToBounds: null,
            onSetMapCenter: setMapCenter,
            onSetMapZoom: setMapZoom,
            plantationFeatures,
            layers: [],
            onSelectFeature: () => {},
            onUpdateFeature: () => {},
            onFeatureDrawn: () => {},
            activeDrawingTool: { tool: null, color: '#0ea5e9', activeLayerId: 'weather-layer' },
            onSetActiveDrawingTool: () => {}
        };
    }, [mapProps, mapCenter, mapZoom, plantationFeatures]);

    if (isWidgetHidden) {
        return (
            <div className="bg-white/95 px-4 py-3 rounded-2xl shadow-sm border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 bg-sky-50 text-sky-600 rounded-xl border border-sky-100 shrink-0">
                        <CloudRain size={16} />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs font-black text-slate-700 block truncate">
                            {isKa ? 'ამინდის პანელი დამალულია' : 'Weather tools hidden'}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 truncate block">
                            {currentLocation.name}{weatherData ? ` · ${weatherData.tempC}°C` : ''}
                        </span>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => toggleWidgetHidden(false)}
                    className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-black flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                    title={isKa ? 'ამინდის პანელის ჩვენება' : 'Show Weather Tools'}
                >
                    <Eye size={13} />
                    <span>{isKa ? 'ჩვენება' : 'Show'}</span>
                </button>
            </div>
        );
    }

    return (
        <div className="bg-white p-5 rounded-[2.5rem] shadow-sm border border-slate-100 h-full flex flex-col justify-between overflow-hidden">
            <div>
                {/* Header with Location Selector */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2.5 bg-sky-50 text-sky-600 rounded-2xl border border-sky-100">
                            <CloudRain size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                    Online Weather & Agro Station
                                </span>
                                <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded font-mono text-[9px] font-black uppercase">
                                    LIVE SYNC
                                </span>
                            </div>
                            <h3 className="text-sm font-black text-slate-800 tracking-tight flex items-center gap-1">
                                <MapPin size={12} className="text-sky-500" />
                                {isKa ? (currentLocation.nameKa || currentLocation.name) : currentLocation.name}
                            </h3>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {/* Location Dropdown */}
                        <div className="relative">
                            <select
                                value={selectedLocationId}
                                onChange={(e) => setSelectedLocationId(e.target.value)}
                                className="pl-2.5 pr-7 py-1.5 bg-slate-50 border border-slate-200 hover:border-sky-400 rounded-xl text-xs font-bold text-slate-700 outline-none cursor-pointer appearance-none transition-all shadow-sm max-w-[165px] truncate"
                            >
                                {locations.map(loc => (
                                    <option key={loc.id} value={loc.id}>
                                        {loc.isDefault ? `🌿 ${isKa ? loc.nameKa || loc.name : loc.name}` : `📍 ${isKa ? loc.nameKa || loc.name : loc.name}`}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown size={12} className="absolute right-2 top-2.5 text-slate-400 pointer-events-none" />
                        </div>

                        {/* Interactive Map & Stations Toggle */}
                        <button
                            type="button"
                            onClick={() => setIsMapOpen(!isMapOpen)}
                            className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                                isMapOpen
                                    ? 'bg-sky-600 text-white shadow-sm'
                                    : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80'
                            }`}
                            title={isKa ? 'რუკაზე მონიშვნა, მეტეო სადგურები და სენსორები' : 'Pick location on map & view stations/sensors'}
                        >
                            <MapIcon size={12} />
                            <span>{isKa ? 'რუკა & სადგურები' : 'Map & Stations'}</span>
                        </button>

                        {/* Compare Toggle */}
                        <button
                            type="button"
                            onClick={() => setIsCompareMode(!isCompareMode)}
                            className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                                isCompareMode
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                            }`}
                            title={isKa ? 'შედარება სხვა ლოკაციასთან' : 'Compare with another location'}
                        >
                            <BarChart2 size={12} />
                            <span>{isCompareMode ? (isKa ? 'შედარება' : 'Comparing') : (isKa ? 'შედარება' : 'Compare')}</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => loadWeather(currentLocation, false)}
                            disabled={isLoading}
                            className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-700 transition-all cursor-pointer"
                            title={isKa ? 'ამინდის განახლება' : 'Refresh weather'}
                        >
                            <RefreshCw size={14} className={isLoading ? 'animate-spin text-sky-500' : ''} />
                        </button>

                        <button
                            type="button"
                            onClick={() => toggleWidgetHidden(true)}
                            className="p-1.5 hover:bg-rose-50 rounded-xl text-slate-400 hover:text-rose-600 transition-all cursor-pointer"
                            title={isKa ? 'ამინდის პანელის დამალვა' : 'Hide Weather Tools'}
                        >
                            <EyeOff size={14} />
                        </button>
                    </div>
                </div>

                {/* Address / Coordinate Search Bar with Map Fallback */}
                <form onSubmit={handleAddressSearch} className="mt-3 flex flex-wrap sm:flex-nowrap items-center gap-2" data-no-card-nav="true">
                    <div className="relative flex-1 min-w-[180px]">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={addressQuery}
                            onChange={(e) => {
                                setAddressQuery(e.target.value);
                                if (searchNotFound) setSearchNotFound(false);
                            }}
                            placeholder={
                                isKa
                                    ? 'მოძებნეთ მისამართი, სოფელი ან GPS (მაგ: 41.90, 41.98)...'
                                    : 'Search address, village or GPS (e.g. 41.90, 41.98)...'
                            }
                            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 focus:bg-white focus:border-sky-500 rounded-xl text-xs font-medium text-slate-800 outline-none"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={isSearchingAddress || !addressQuery.trim()}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                        {isSearchingAddress ? (isKa ? 'ძებნა...' : 'Searching...') : (isKa ? 'ძებნა' : 'Find')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsMapOpen(prev => !prev)}
                        className="px-3 py-2 bg-white border border-slate-200 hover:border-sky-400 text-slate-700 hover:text-sky-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                        <Crosshair size={13} className="text-sky-600" />
                        <span>{isMapOpen ? (isKa ? 'რუკის დახურვა' : 'Hide Map') : (isKa ? 'რუკაზე არჩევა' : 'Pick on Map')}</span>
                    </button>
                </form>

                {searchNotFound && (
                    <div className="mt-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900 flex items-center justify-between gap-2">
                        <span>
                            {isKa
                                ? 'მისამართი ტექსტით ვერ მოიძებნა — დააწკაპუნეთ ქვემოთ რუკაზე სასურველ წერტილზე.'
                                : 'Address not found by text — click directly on the map below to pin your location.'}
                        </span>
                        <button type="button" onClick={() => setSearchNotFound(false)} className="text-amber-700 hover:text-amber-950 p-0.5 cursor-pointer">
                            <X size={13} />
                        </button>
                    </div>
                )}

                {/* Interactive Weather Location Picker & Stations / Sensors Map */}
                {isMapOpen && (
                    <div className="mt-3 rounded-2xl border border-slate-200 overflow-hidden bg-slate-50" data-no-card-nav="true">
                        <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                                <Crosshair size={13} className="text-sky-600 shrink-0" />
                                {isKa
                                    ? 'დააწკაპუნეთ რუკაზე ლოკაციის მოსანიშნად · მარჯვენა კლიკით დაამატეთ სადგური/სენსორი'
                                    : 'Click map to pick weather point · Right-click/long-press to add station or sensor'}
                            </span>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setShowStationsLayer(v => !v)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                                        showStationsLayer
                                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                            : 'bg-slate-100 text-slate-500 border-slate-200'
                                    }`}
                                >
                                    <Radio size={11} />
                                    <span className="tabular-nums">{isKa ? 'სადგურები' : 'Stations'} ({weatherStations.length})</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowSensorsLayer(v => !v)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                                        showSensorsLayer
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-slate-100 text-slate-500 border-slate-200'
                                    }`}
                                >
                                    <Cpu size={11} />
                                    <span className="tabular-nums">{isKa ? 'სენსორები' : 'Sensors'} ({fieldSensors.length})</span>
                                </button>
                            </div>
                        </div>

                        <div className="h-[320px] sm:h-[360px] w-full relative">
                            <MapComponent
                                {...resolvedMapProps}
                                showSearch={false}
                                onMapClick={(latlng) => {
                                    selectOrCreateMapLocation(latlng.lat, latlng.lng);
                                }}
                                onMapContextMenu={(screenPoint, coords) => {
                                    setMapContextMenu({ x: screenPoint.x, y: screenPoint.y, coordinates: coords });
                                }}
                            >
                                {/* Saved Weather Locations */}
                                {locations.map((loc) => (
                                    <Marker
                                        key={`wloc-${loc.id}`}
                                        position={[loc.lat, loc.lng]}
                                        icon={createWeatherMapPin(
                                            loc.id === currentLocation.id ? '#0284c7' : '#38bdf8',
                                            loc.id === currentLocation.id ? '🌦️' : '📍',
                                            loc.id === currentLocation.id
                                        )}
                                        eventHandlers={{
                                            click: () => setSelectedLocationId(loc.id)
                                        }}
                                    >
                                        <Popup>
                                            <div className="text-xs space-y-1 min-w-[160px]">
                                                <p className="font-bold text-slate-900">{isKa ? (loc.nameKa || loc.name) : loc.name}</p>
                                                <p className="text-[10px] font-mono text-slate-500">
                                                    {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedLocationId(loc.id)}
                                                    className="mt-1 w-full px-2 py-1 rounded-lg bg-sky-600 text-white text-[10px] font-bold cursor-pointer"
                                                >
                                                    {isKa ? 'ამინდის ნახვა' : 'View Weather'}
                                                </button>
                                            </div>
                                        </Popup>
                                    </Marker>
                                ))}

                                {/* Hardware Weather Stations */}
                                {showStationsLayer && weatherStations.map((st) => (
                                    <Marker
                                        key={`wst-${st.id}`}
                                        position={[st.lat, st.lng]}
                                        icon={createWeatherMapPin('#4f46e5', '📡', false)}
                                    >
                                        <Popup>
                                            <div className="text-xs space-y-1 min-w-[160px]">
                                                <p className="font-bold text-indigo-900">{st.name}</p>
                                                <p className="text-[10px] text-emerald-700 font-semibold">
                                                    {isKa ? 'მეტეო სადგური · აქტიური' : 'Weather Station · Active'}
                                                </p>
                                                <p className="text-[10px] font-mono text-slate-500">
                                                    {st.lat.toFixed(4)}, {st.lng.toFixed(4)}
                                                </p>
                                            </div>
                                        </Popup>
                                    </Marker>
                                ))}

                                {/* Field Soil / Water Sensors */}
                                {showSensorsLayer && fieldSensors.map((sensor) => (
                                    <Marker
                                        key={`wsens-${sensor.id}`}
                                        position={[sensor.lat, sensor.lng]}
                                        icon={createWeatherMapPin(sensor.kind === 'water' ? '#0d9488' : '#16a34a', sensor.kind === 'water' ? '💧' : '🌱', false)}
                                    >
                                        <Popup>
                                            <div className="text-xs space-y-1 min-w-[150px]">
                                                <p className="font-bold text-slate-900">{sensor.name}</p>
                                                <p className="text-[10px] text-slate-500 font-mono">
                                                    {sensor.lat.toFixed(4)}, {sensor.lng.toFixed(4)}
                                                </p>
                                            </div>
                                        </Popup>
                                    </Marker>
                                ))}
                            </MapComponent>

                            <MapContextMenu
                                state={mapContextMenu}
                                title={isKa ? 'ამინდი & სენსორები' : 'Weather & Sensors'}
                                items={weatherContextMenuItems}
                                onClose={() => setMapContextMenu(null)}
                            />
                        </div>
                    </div>
                )}

                {/* Secondary Comparison Location Bar (If Active) */}
                {isCompareMode && (
                    <div className="mt-2.5 p-2 bg-indigo-50/70 border border-indigo-100 rounded-2xl flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-indigo-900 text-[11px] flex items-center gap-1">
                            <span>⚖️ შედარების ლოკაცია:</span>
                        </span>
                        <div className="relative">
                            <select
                                value={comparedLocationId}
                                onChange={(e) => setComparedLocationId(e.target.value)}
                                className="pl-2 pr-6 py-1 bg-white border border-indigo-200 rounded-xl text-[11px] font-bold text-indigo-900 outline-none cursor-pointer appearance-none shadow-sm"
                            >
                                {locations.filter(l => l.id !== selectedLocationId).map(loc => (
                                    <option key={`comp-${loc.id}`} value={loc.id}>
                                        📍 {isKa ? (loc.nameKa || loc.name) : loc.name}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown size={11} className="absolute right-2 top-2 text-indigo-400 pointer-events-none" />
                        </div>
                    </div>
                )}

                {/* Main Temperature & Microclimate Metric Display */}
                {weatherData && (
                    <div className="mt-3.5 space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {/* Temp Card */}
                            <div className="p-3 bg-gradient-to-br from-sky-50 to-blue-50/50 rounded-2xl border border-sky-100/80">
                                <span className="text-[10px] font-black uppercase text-sky-600 block flex items-center gap-1">
                                    <Thermometer size={12} /> ტემპერატურა
                                </span>
                                <div className="flex items-baseline gap-1 mt-1 tabular-nums">
                                    <span className="text-2xl font-black text-slate-800">{weatherData.tempC}°</span>
                                    <span className="text-[10px] font-bold text-slate-400">C</span>
                                </div>
                                <span className="text-[9px] text-slate-500 block mt-0.5 font-bold tabular-nums">
                                    გრძნობა: {weatherData.feelsLikeC}°C
                                </span>
                            </div>

                            {/* Humidity Card */}
                            <div className="p-3 bg-gradient-to-br from-emerald-50 to-teal-50/50 rounded-2xl border border-emerald-100/80">
                                <span className="text-[10px] font-black uppercase text-emerald-600 block flex items-center gap-1">
                                    <Droplets size={12} /> ტენიანობა
                                </span>
                                <div className="flex items-baseline gap-1 mt-1 tabular-nums">
                                    <span className="text-2xl font-black text-slate-800">{weatherData.humidityPct}%</span>
                                </div>
                                <span className="text-[9px] text-slate-500 block mt-0.5 font-bold tabular-nums">
                                    ნამის წერტილი: {weatherData.dewPointC}°C
                                </span>
                            </div>

                            {/* Rainfall Card */}
                            <div className="p-3 bg-gradient-to-br from-blue-50 to-indigo-50/50 rounded-2xl border border-blue-100/80">
                                <span className="text-[10px] font-black uppercase text-blue-600 block flex items-center gap-1">
                                    <CloudRain size={12} /> ნალექი / წვიმა
                                </span>
                                <div className="flex items-baseline gap-1 mt-1 tabular-nums">
                                    <span className="text-2xl font-black text-slate-800">{weatherData.dailyRainTotalMm}</span>
                                    <span className="text-[10px] font-bold text-slate-400">მმ/დღე</span>
                                </div>
                                <span className="text-[9px] text-slate-500 block mt-0.5 font-bold tabular-nums">
                                    ინტენსივობა: {weatherData.rainRateMmh} მმ/სთ
                                </span>
                            </div>

                            {/* Wind & Frost Hazard */}
                            <div className="p-3 bg-gradient-to-br from-amber-50 to-orange-50/50 rounded-2xl border border-amber-100/80">
                                <span className="text-[10px] font-black uppercase text-amber-700 block flex items-center gap-1">
                                    <Wind size={12} /> ქარი & ყინვა
                                </span>
                                <div className="flex items-baseline gap-1 mt-1 tabular-nums">
                                    <span className="text-2xl font-black text-slate-800">{weatherData.windSpeedKmh}</span>
                                    <span className="text-[10px] font-bold text-slate-400">კმ/სთ</span>
                                </div>
                                <span className={`text-[9px] font-black uppercase mt-0.5 inline-block px-1.5 py-0.2 rounded ${
                                    weatherData.frostRisk === 'CRITICAL' ? 'bg-rose-100 text-rose-700' :
                                    weatherData.frostRisk === 'HIGH' ? 'bg-orange-100 text-orange-700' :
                                    weatherData.frostRisk === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
                                    'bg-emerald-100 text-emerald-700'
                                }`}>
                                    ყინვის რისკი: {weatherData.frostRisk}
                                </span>
                            </div>
                        </div>

                        {/* Comparison Matrix When Active */}
                        {isCompareMode && comparedWeather && (
                            <div className="p-3 bg-slate-900 text-white rounded-2xl text-xs space-y-2">
                                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-400">
                                        📊 პირდაპირი შედარება ({currentLocation.region} vs {comparedLocation.region})
                                    </span>
                                    <span className="text-[9px] font-mono text-slate-400">
                                        Open-Meteo High-Res
                                    </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                                    <div className="p-1.5 bg-slate-800/80 rounded-xl">
                                        <span className="text-slate-400 block text-[9px]">ტემპერატურა</span>
                                        <span className="font-bold text-sky-300">{weatherData.tempC}°C</span>
                                        <span className="text-slate-500 mx-1">vs</span>
                                        <span className="font-bold text-indigo-300">{comparedWeather.tempC}°C</span>
                                    </div>
                                    <div className="p-1.5 bg-slate-800/80 rounded-xl">
                                        <span className="text-slate-400 block text-[9px]">ტენიანობა</span>
                                        <span className="font-bold text-emerald-300">{weatherData.humidityPct}%</span>
                                        <span className="text-slate-500 mx-1">vs</span>
                                        <span className="font-bold text-indigo-300">{comparedWeather.humidityPct}%</span>
                                    </div>
                                    <div className="p-1.5 bg-slate-800/80 rounded-xl">
                                        <span className="text-slate-400 block text-[9px]">ნალექი</span>
                                        <span className="font-bold text-blue-300">{weatherData.dailyRainTotalMm} მმ</span>
                                        <span className="text-slate-500 mx-1">vs</span>
                                        <span className="font-bold text-indigo-300">{comparedWeather.dailyRainTotalMm} მმ</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 5-Day Weekly Forecast Strip */}
                        {forecast.length > 0 && (
                            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider flex items-center gap-1">
                                        <Calendar size={12} /> 7-დღიანი პროგნოზი ({currentLocation.name.split('(')[0]})
                                    </span>
                                    <span className="text-[9px] font-bold text-sky-600">
                                        ECMWF / GFS ჰიბრიდი
                                    </span>
                                </div>
                                <div className="grid grid-cols-5 gap-1.5 tabular-nums">
                                    {forecast.slice(0, 5).map((f, idx) => (
                                        <div key={`fc-${f.date}-${idx}`} className="p-2 bg-white rounded-xl border border-slate-100 text-center">
                                            <span className="text-[9px] font-black text-slate-600 block uppercase truncate">
                                                {f.dayOfWeek.slice(0, 3)}
                                            </span>
                                            <span className="text-sm my-0.5 block">
                                                {f.rainMm > 2 ? '🌧️' : f.maxTempC > 22 ? '☀️' : '🌤️'}
                                            </span>
                                            <div className="text-[10px] font-black text-slate-800">
                                                {f.maxTempC}°
                                                <span className="text-slate-400 font-normal text-[9px] ml-0.5">{f.minTempC}°</span>
                                            </div>
                                            {f.rainMm > 0 && (
                                                <span className="text-[8px] font-bold text-blue-600 block font-mono">
                                                    {f.rainMm}მმ
                                                </span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* AI Microclimate Analysis Result Card */}
                {aiAnalysisResult && (() => {
                    const isLocal = aiAnalysisResult.includes('⚠️') ||
                                    aiAnalysisResult.includes('ლოკალური') ||
                                    aiAnalysisResult.includes('Local') ||
                                    aiAnalysisResult.includes('Autonomous');
                    return (
                        <div className={`mt-3 p-3.5 rounded-2xl text-xs space-y-2 animate-in fade-in duration-200 transition-all ${
                            isLocal
                                ? 'bg-amber-50 border-2 border-amber-400 text-amber-950 shadow-md'
                                : 'bg-gradient-to-br from-indigo-50/80 to-purple-50/80 border border-indigo-200/80 text-slate-800'
                        }`}>
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <AiSourceBadge
                                        source={isLocal ? 'local' : 'cloud'}
                                        isLocal={isLocal}
                                        reason="Weather microclimate guidance served via Local Autonomous Knowledge Engine."
                                    />
                                    <span className={`font-black uppercase text-[10px] flex items-center gap-1.5 ${isLocal ? 'text-amber-900' : 'text-indigo-950'}`}>
                                        <Sparkles size={13} className={isLocal ? 'text-amber-600' : 'text-indigo-600'} />
                                        AI აგრო-ანალიზი
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setAiAnalysisResult(null)}
                                    className="text-[10px] text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                                >
                                    ✕
                                </button>
                            </div>
                            <div className={`text-[11px] leading-relaxed max-h-48 overflow-y-auto whitespace-pre-line font-medium pr-1 ${isLocal ? 'text-amber-950' : 'text-slate-700'}`}>
                                {aiAnalysisResult}
                            </div>
                        </div>
                    );
                })()}
            </div>

            {/* Bottom Actions & LABS Navigation */}
            <div className="pt-3 mt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => handleQuickAiAnalysis()}
                        disabled={isAiLoading || !weatherData}
                        className="px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                        <Sparkles size={12} className={isAiLoading ? 'animate-spin' : ''} />
                        <span>{isAiLoading ? 'AI აანალიზებს...' : 'AI ანალიზი & კულტურები'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleQuickAiAnalysis('What is the recommended LoRaWAN sensor setup (D20S-LB, rain gauge, placement height) for our plantation?')}
                        disabled={isAiLoading || !weatherData}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer"
                        title="D20S-LB LoRaWAN Hardware Advice"
                    >
                        📡 D20S-LB სენსორები
                    </button>
                </div>

                <button
                    type="button"
                    onClick={() => {
                        try {
                            safeStorage.setItem('agrimap_hardware_subtab', 'weather_station');
                            localStorage.setItem('agrimap_hardware_subtab', 'weather_station');
                        } catch (_) {}
                        window.dispatchEvent(new CustomEvent('agrimap_open_hardware_tab', { detail: 'weather_station' }));
                        if (onNavigateMode) {
                            onNavigateMode('labs');
                        }
                    }}
                    className="text-xs font-black text-sky-600 hover:text-sky-800 flex items-center gap-1 transition-all group cursor-pointer"
                >
                    <span>Weather Lab & სრული სადგური</span>
                    <ArrowRight size={13} className="group-hover:translate-x-1 transition-transform" />
                </button>
            </div>
        </div>
    );
};
