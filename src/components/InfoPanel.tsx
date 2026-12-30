import React, { useState, useMemo, useEffect, useRef } from 'react';
import L from 'leaflet';
import { toast } from 'sonner';
import type { PlantationFeature, AreaPlantationFeature, LinePlantationFeature, SeedlingPlantationFeature, SeedlingCondition, VarietyRule, LineType, NotePlantationFeature, Crop } from '../types';
import { SEEDLING_CONDITIONS } from '../types';
import { 
    TrashIcon, WrenchScrewdriverIcon, PlantIcon, TractorIcon, WaterDropIcon, InfoIcon,
    RectangleGroupIcon, ArrowLongRightIcon, PlusCircleIcon, MapPinIcon, PlusIcon, XIcon,
    MapIcon, ArrowsRightLeftIcon, CheckCircleIcon
} from './Icons';
import SeedlingGenerationModal from './SeedlingGenerationModal';
import { calculateLineLength, getSphericalPolygonArea } from '../services/geospatialService';
import { useLanguage } from '../contexts/LanguageContext';

interface DebouncedInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
    value: string;
    onValueCommit: (val: string) => void;
}

const DebouncedInput: React.FC<DebouncedInputProps> = ({ value, onValueCommit, ...props }) => {
    const [localVal, setLocalVal] = useState(value);
    const initialValRef = useRef(value);
    
    useEffect(() => {
        setLocalVal(value);
        initialValRef.current = value;
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setLocalVal(e.target.value);
    };

    const handleBlur = () => {
        if (localVal !== initialValRef.current) {
            initialValRef.current = localVal;
            onValueCommit(localVal);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            if (localVal !== initialValRef.current) {
                initialValRef.current = localVal;
                onValueCommit(localVal);
            }
            e.currentTarget.blur();
        }
    };

    return (
        <input 
            {...props}
            value={localVal}
            onChange={handleChange}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
        />
    );
};

interface DebouncedTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
    value: string;
    onValueCommit: (val: string) => void;
}

const DebouncedTextarea: React.FC<DebouncedTextareaProps> = ({ value, onValueCommit, ...props }) => {
    const [localVal, setLocalVal] = useState(value);
    const initialValRef = useRef(value);
    
    useEffect(() => {
        setLocalVal(value);
        initialValRef.current = value;
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setLocalVal(e.target.value);
    };

    const handleBlur = () => {
        if (localVal !== initialValRef.current) {
            initialValRef.current = localVal;
            onValueCommit(localVal);
        }
    };

    return (
        <textarea 
            {...props}
            value={localVal}
            onChange={handleChange}
            onBlur={handleBlur}
        />
    );
};

interface InfoPanelProps {
  selectedFeatureIds: string[];
  plantationFeatures: PlantationFeature[];
  onUpdateFeature: (feature: PlantationFeature) => void;
  onDeleteItems: (ids: string[]) => void;
  onSelectFeature: (id: string | null, options?: { event?: MouseEvent; fromPanel?: boolean; }) => void;
  onSetFlyToBounds: (bounds: L.LatLngBoundsExpression) => void;
  onOpenTrenchModal: (feature: AreaPlantationFeature) => void;
  onGenerateTrenches: (params: { parentFeature: AreaPlantationFeature; distance: number; angle: number; plantSpacing: number; from: number; to: number; }) => void;
  onGenerateSeedlings: (trenchId: string, rules: VarietyRule[], spacing: number, replaceExisting?: boolean) => void;
  onAddSeedlingManually: (trenchId: string) => void;
  crops: Crop[];
  onOpenIrrigationModal: (feature: AreaPlantationFeature) => void;
  editingGeometryId?: string | null;
  onEditGeometry: (id: string | null) => void;
  onAddCropVariety?: (variety: string) => void;
  onOpenSpatialAnalysis?: (sectorId?: string) => void;
}

const DetailCard: React.FC<{ title: string; icon: React.ReactNode; children: React.ReactNode }> = ({ title, icon, children }) => (
    <div className="bg-slate-50/90 p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 space-y-2 min-w-0">
        <h4 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 truncate">
            {icon} <span className="truncate">{title}</span>
        </h4>
        <div className="space-y-2 min-w-0">{children}</div>
    </div>
);

const DetailRow: React.FC<{ label: string; value: string | number; unit?: string }> = ({ label, value, unit }) => (
    <div className="flex justify-between items-baseline gap-2 text-xs">
        <span className="text-slate-500 font-semibold truncate">{label}</span>
        <span className="font-bold text-slate-950 tabular-nums whitespace-nowrap shrink-0">
            {value} {unit && <span className="text-[11px] font-semibold text-slate-400 ml-0.5">{unit}</span>}
        </span>
    </div>
);

const AreaDetailsView: React.FC<{
  feature: AreaPlantationFeature;
  onOpenTrenchModal: () => void;
  onOpenIrrigationModal: () => void;
  onDeleteItems: (ids: string[]) => void;
  onEditGeometry: () => void;
  isEditingThis: boolean;
  onUpdateFeature: (feature: PlantationFeature) => void;
  isKa?: boolean;
}> = ({ feature, onOpenTrenchModal, onOpenIrrigationModal, onDeleteItems, onEditGeometry, isEditingThis, onUpdateFeature, isKa }) => {
    const areaDetails = useMemo(() => {
        if (!feature.geometry || feature.geometry.length < 3) return { perimeter: 0, areaHa: 0 };
        const areaM2 = getSphericalPolygonArea(feature.geometry);
        return { perimeter: calculateLineLength([...feature.geometry, feature.geometry[0]]), areaHa: areaM2 / 10000 };
    }, [feature.geometry]);

    return (
        <div className="p-4 sm:p-5 space-y-4 animate-fade-in font-sans">
            <div className="min-w-0">
                <DebouncedInput 
                    type="text"
                    value={feature.name}
                    onValueCommit={(val) => onUpdateFeature({ ...feature, name: val })}
                    className="font-bold text-base sm:text-lg text-slate-950 tracking-tight leading-normal bg-transparent border border-transparent hover:border-slate-200 focus:border-emerald-400 outline-none w-full px-1.5 -mx-1.5 py-1 min-h-[34px] rounded-lg transition-colors"
                />
                <p className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider mt-0.5">
                    {isKa ? 'სივრცითი ობიექტი · ნაკვეთი' : 'Spatial Asset · Area'}
                </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-slate-50/90 p-3 rounded-xl border border-slate-200/80 min-w-0">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
                        {isKa ? 'ფართობი' : 'Surface Area'}
                    </p>
                    <p className="text-base sm:text-lg font-bold text-slate-950 tabular-nums mt-0.5 truncate">
                        {areaDetails.areaHa.toFixed(4)} <span className="text-xs font-semibold text-slate-400">ha</span>
                    </p>
                </div>
                <div className="bg-slate-50/90 p-3 rounded-xl border border-slate-200/80 min-w-0">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
                        {isKa ? 'პერიმეტრი' : 'Perimeter'}
                    </p>
                    <p className="text-base sm:text-lg font-bold text-slate-950 tabular-nums mt-0.5 truncate">
                        {areaDetails.perimeter.toFixed(1)} <span className="text-xs font-semibold text-slate-400">m</span>
                    </p>
                </div>
            </div>

            <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                        type="button"
                        onClick={onOpenTrenchModal}
                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs transition-colors cursor-pointer min-w-0"
                    >
                        <TractorIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{isKa ? 'ბაზოების გენერირება' : 'Generate Rows'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={onOpenIrrigationModal}
                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold text-xs transition-colors cursor-pointer min-w-0"
                    >
                        <WaterDropIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{isKa ? 'სარწყავი ბადე' : 'Irrigation Grid'}</span>
                    </button>
                </div>
            </div>

            <div className="pt-3 border-t border-slate-200/80 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                    <button 
                        type="button"
                        onClick={() => {
                            const currentStatus = (feature as any).status || 'active';
                            const nextStatus = currentStatus === 'completed' ? 'active' : 'completed';
                            onUpdateFeature({ ...feature, status: nextStatus } as any);
                        }} 
                        className={`px-3 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors cursor-pointer min-w-0 ${(feature as any).status === 'completed' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-700'}`}
                    >
                        <CheckCircleIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{((feature as any).status || 'active').toUpperCase()}</span>
                    </button>
                    <button
                        type="button"
                        onClick={onEditGeometry}
                        className={`px-3 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors cursor-pointer min-w-0 ${isEditingThis ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600'}`}
                    >
                        <WrenchScrewdriverIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{isKa ? (isEditingThis ? 'დასრულება' : 'გეომეტრია') : (isEditingThis ? 'Finish Edit' : 'Edit Shape')}</span>
                    </button>
                </div>
                <button
                    type="button"
                    onClick={() => { if (confirm(isKa ? 'ნამდვილად გსურთ ობიექტის სამუდამოდ წაშლა?' : `Confirm permanent deletion?`)) onDeleteItems([feature.id]); }}
                    className="w-full py-2.5 bg-red-50 text-red-600 hover:bg-red-100 border border-red-200/70 rounded-xl flex items-center justify-center gap-2 transition-colors font-bold text-xs cursor-pointer"
                >
                    <TrashIcon className="h-4 w-4 shrink-0"/>
                    <span>{isKa ? 'ობიექტის წაშლა' : 'Delete Asset'}</span>
                </button>
            </div>
        </div>
    );
};

const LineDetailsView: React.FC<{
  feature: LinePlantationFeature;
  plantationFeatures: PlantationFeature[];
  onOpenSeedlingModal: () => void;
  onAddSeedlingManually: () => void;
  onDeleteItems: (ids: string[]) => void;
  onEditGeometry: () => void;
  isEditingThis: boolean;
  onUpdateFeature: (feature: PlantationFeature) => void;
  isKa?: boolean;
}> = ({ feature, plantationFeatures, onOpenSeedlingModal, onAddSeedlingManually, onDeleteItems, onEditGeometry, isEditingThis, onUpdateFeature, isKa }) => {
    const length = useMemo(() => calculateLineLength(feature.geometry), [feature.geometry]);
    const childCount = useMemo(() => {
        const bundledCount = Array.isArray(feature.bundledSeedlings) ? feature.bundledSeedlings.length : 0;
        const separateCount = plantationFeatures.filter(f => f.parentId === feature.id).length;
        return Math.max(bundledCount, separateCount);
    }, [plantationFeatures, feature.id, feature.bundledSeedlings]);
    const isTrench = feature.type === 'trench';
    const isRoadOrPath = feature.lineType === 'road' || feature.lineType === 'path';

    return (
        <div className="p-3.5 sm:p-4 space-y-3.5 animate-fade-in text-slate-800">
            <div className="flex justify-between items-center gap-2 bg-slate-50/90 p-3 rounded-xl border border-slate-200/80">
                <div className="min-w-0 flex-1">
                    <DebouncedInput 
                        type="text"
                        value={feature.name}
                        onValueCommit={(val) => onUpdateFeature({ ...feature, name: val })}
                        className="font-bold text-base text-slate-950 tracking-tight leading-normal bg-transparent border-none outline-none w-full py-1 min-h-[34px] focus:ring-2 focus:ring-orange-100 rounded-lg"
                    />
                    <p className={`text-[11px] font-semibold uppercase tracking-wider mt-0.5 ${isTrench ? 'text-amber-600' : 'text-orange-600'}`}>
                        {isKa ? (isTrench ? 'აგრო ობიექტი · ბაზო/თხრილი' : 'სივრცითი ობიექტი · ხაზი') : (isTrench ? 'Agro Asset · Trench/Row' : 'Spatial Asset · Path')}
                    </p>
                </div>
                {isTrench && (
                    <div className="flex-shrink-0 w-9 h-9 bg-amber-100 rounded-xl flex items-center justify-center text-amber-600">
                        <PlusCircleIcon className="h-5 w-5" />
                    </div>
                )}
            </div>

            <div className="space-y-3">
                <DetailCard title={isKa ? (isTrench ? "ბაზოს პარამეტრები" : "ხაზის ტიპი") : (isTrench ? "Row Engineering" : "Line Identity")} icon={isTrench ? <TractorIcon className="h-3.5 w-3.5 shrink-0"/> : <ArrowLongRightIcon className="h-3.5 w-3.5 shrink-0"/>}>
                    <select 
                        value={feature.lineType || 'row'} 
                        onChange={(e) => onUpdateFeature({...feature, lineType: e.target.value as LineType} as LinePlantationFeature)}
                        className="w-full h-10 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold leading-normal text-slate-800 outline-none focus:border-blue-500"
                    >
                        <option value="row">{isKa ? (isTrench ? 'ბაზო / თხრილი (სტანდარტული)' : 'საწარმოო რიგი') : (isTrench ? 'Trench (Standard)' : 'Production Row')}</option>
                        <option value="path">{isKa ? 'საფეხმავლო ბილიკი' : 'Pedestrian Path'}</option>
                        <option value="road">{isKa ? 'სატრანსპორტო გზა' : 'Vehicle Service Road'}</option>
                        <option value="irrigation">{isKa ? 'სარწყავი მაგისტრალი' : 'Irrigation Main Line'}</option>
                    </select>
                </DetailCard>

                {isRoadOrPath ? (
                    <div className="grid grid-cols-2 gap-2.5">
                        <DetailCard title={isKa ? "სიგრძე" : "Length"} icon={<InfoIcon className="h-3.5 w-3.5 text-orange-500 shrink-0"/>}>
                            <p className="text-lg font-bold text-slate-900 tabular-nums leading-normal">{length.toFixed(1)}<span className="text-xs font-semibold text-slate-400 ml-1">{isKa ? 'მ' : 'm'}</span></p>
                        </DetailCard>
                        <DetailCard title={isKa ? "სიგანე" : "Width"} icon={<InfoIcon className="h-3.5 w-3.5 text-blue-500 shrink-0"/>}>
                            <div className="flex items-baseline gap-1">
                                <DebouncedInput 
                                    type="number" 
                                    step="0.1"
                                    value={String(feature.widthMeters || 0.6)} 
                                    onValueCommit={(val) => onUpdateFeature({...feature, widthMeters: parseFloat(val) || 0} as LinePlantationFeature)}
                                    className="text-lg font-bold text-slate-900 tabular-nums leading-normal bg-transparent w-full py-0.5 outline-none focus:text-indigo-600 transition-colors"
                                />
                                <span className="text-xs font-semibold text-slate-400">{isKa ? 'მ' : 'm'}</span>
                           </div>
                        </DetailCard>
                    </div>
                ) : (
                    <DetailCard title={isKa ? "სიგრძე" : "Length"} icon={<InfoIcon className="h-3.5 w-3.5 text-orange-500 shrink-0"/>}>
                        <p className="text-lg font-bold text-slate-900 tabular-nums leading-normal">{length.toFixed(1)}<span className="text-xs font-semibold text-slate-400 ml-1">{isKa ? 'მ' : 'm'}</span></p>
                    </DetailCard>
                )}

                <DetailCard title={isKa ? "ნერგების ანალიტიკა" : "Population Analytics"} icon={<InfoIcon className="h-3.5 w-3.5 text-emerald-500 shrink-0"/>}>
                    <DetailRow label={isKa ? "საპროექტო ლიმიტი" : "Design Limit"} value={feature.calculatedPlantCount || 0} unit={isKa ? "ძირი" : "plants"} />
                    <DetailRow label={isKa ? "რეალური აღწერა" : "Live Census"} value={childCount} unit={isKa ? "ერთ." : "items"} />
                </DetailCard>

                <div className="grid grid-cols-1 gap-2">
                    <button 
                        type="button"
                        onClick={onOpenSeedlingModal} 
                        className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs shadow-sm transition-colors cursor-pointer"
                    >
                        <PlusCircleIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{isKa ? (isTrench ? 'ნერგების ავტო-განთავსება' : 'ნერგების გენერირება') : (isTrench ? 'Populate Row (Auto)' : 'Generate Plants (Auto)')}</span>
                    </button>
                    <button 
                        type="button"
                        onClick={onAddSeedlingManually} 
                        className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 bg-white border border-slate-200 hover:border-emerald-300 text-emerald-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                    >
                        <PlusIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{isKa ? 'ნერგის ხელით დამატება' : 'Add Plant Manually'}</span>
                    </button>
                </div>
            </div>
            
            <div className="pt-3 border-t border-slate-200/80 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                    <button 
                        type="button"
                        onClick={() => {
                            const currentStatus = (feature as any).status || 'active';
                            const nextStatus = currentStatus === 'completed' ? 'active' : 'completed';
                            onUpdateFeature({ ...feature, status: nextStatus } as any);
                        }} 
                        className={`px-3 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors cursor-pointer min-w-0 ${(feature as any).status === 'completed' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-700'}`}
                    >
                        <CheckCircleIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{((feature as any).status || 'active').toUpperCase()}</span>
                    </button>
                    <button
                        type="button"
                        onClick={onEditGeometry}
                        className={`px-3 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors cursor-pointer min-w-0 ${isEditingThis ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600'}`}
                    >
                        <WrenchScrewdriverIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{isKa ? (isEditingThis ? 'ჩაკეტვა' : 'გეომეტრია') : (isEditingThis ? 'Lock Path' : 'Edit Path')}</span>
                    </button>
                </div>
                <button 
                    type="button"
                    onClick={() => { if (confirm(isKa ? `წაიშალოს ეს ${isTrench ? 'თხრილი' : 'ხაზი'}?` : `Erase this ${isTrench ? 'trench' : 'path'}?`)) onDeleteItems([feature.id]); }} 
                    className="w-full py-2.5 bg-red-50 text-red-600 hover:bg-red-100 border border-red-200/70 rounded-xl flex items-center justify-center gap-2 transition-colors font-bold text-xs cursor-pointer"
                >
                    <TrashIcon className="h-4 w-4 shrink-0"/>
                    <span>{isKa ? 'ობიექტის წაშლა' : 'Delete Asset'}</span>
                </button>
            </div>
        </div>
    );
};

const NoteDetailsView: React.FC<{
  feature: NotePlantationFeature;
  onUpdateFeature: (f: PlantationFeature) => void;
  onDeleteItems: (ids: string[]) => void;
  onEditGeometry: () => void;
  isEditingThis: boolean;
  isKa?: boolean;
}> = ({ feature, onUpdateFeature, onDeleteItems, onEditGeometry, isEditingThis, isKa }) => {
    return (
        <div className="p-4 sm:p-5 space-y-4 animate-fade-in">
            <div className="min-w-0">
                <DebouncedInput 
                    type="text"
                    value={feature.name}
                    onValueCommit={(val) => onUpdateFeature({ ...feature, name: val })}
                    className="font-bold text-lg sm:text-xl text-slate-950 tracking-tight truncate leading-snug bg-transparent border border-transparent hover:border-slate-200 focus:border-indigo-400 outline-none w-full px-1.5 -mx-1.5 py-0.5 rounded-lg"
                />
                <p className="text-[11px] font-semibold text-indigo-600 uppercase tracking-wider mt-0.5">
                    {isKa ? 'სივრცითი ობიექტი · აღნიშვნა' : 'Spatial Asset · Placemark'}
                </p>
            </div>
            
            <DetailCard title={isKa ? "ფუნქციონალი" : "Functionality"} icon={<MapPinIcon className="h-3.5 w-3.5"/>}>
                <div className="grid grid-cols-3 gap-1.5">
                    {(['checkpoint', 'camera', 'sensor'] as const).map(type => {
                        const labels: Record<string, string> = {
                            checkpoint: isKa ? 'საგუშაგო' : 'Point',
                            camera: isKa ? 'კამერა' : 'Camera',
                            sensor: isKa ? 'სენსორი' : 'Sensor'
                        };
                        return (
                            <button key={type} type="button" onClick={() => onUpdateFeature({ ...feature, monitoringType: type } as NotePlantationFeature)} className={`py-2 px-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer truncate ${feature.monitoringType === type ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-200'}`}>{labels[type] || type}</button>
                        );
                    })}
                </div>
            </DetailCard>

            <DetailCard title={isKa ? "შენიშვნები" : "Registry Notes"} icon={<InfoIcon className="h-3.5 w-3.5"/>}>
                <DebouncedTextarea 
                    value={feature.notes || ''} 
                    onValueCommit={val => onUpdateFeature({...feature, notes: val} as NotePlantationFeature)} 
                    className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 resize-none"
                    rows={4}
                    placeholder={isKa ? "შეიყვანეთ დაკვირვების შენიშვნა..." : "Enter site observations..."}
                />
            </DetailCard>
            
            <div className="pt-3 border-t border-slate-200/80 space-y-2">
                <button type="button" onClick={onEditGeometry} className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition-colors cursor-pointer ${isEditingThis ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600'}`}>
                    <WrenchScrewdriverIcon className="h-4 w-4 shrink-0"/> {isKa ? (isEditingThis ? 'მონიშვნის ჩაკეტვა' : 'მარკერის გადაადგილება') : (isEditingThis ? 'Lock Marker' : 'Reposition Marker')}
                </button>
                <button type="button" onClick={() => { if (confirm(isKa ? `წაიშალოს ეს აღნიშვნა?` : `Remove this placemark?`)) onDeleteItems([feature.id]); }} className="w-full py-2.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200/70 rounded-xl flex items-center justify-center gap-2 font-bold text-xs cursor-pointer">
                    <TrashIcon className="h-4 w-4 shrink-0"/> {isKa ? 'აღნიშვნის წაშლა' : 'Delete Asset'}
                </button>
            </div>
        </div>
    );
};

const SeedlingDetailsView: React.FC<{
  feature: SeedlingPlantationFeature;
  onUpdateFeature: (f: PlantationFeature) => void;
  onDeleteItems: (ids: string[]) => void;
  onEditGeometry: () => void;
  isEditingThis: boolean;
  cropVarieties: string[];
  onAddCropVariety?: (variety: string) => void;
  isKa?: boolean;
}> = ({ feature, onUpdateFeature, onDeleteItems, onEditGeometry, isEditingThis, cropVarieties, onAddCropVariety, isKa }) => {
    const [isAddingCustomVariety, setIsAddingCustomVariety] = useState(false);
    const [customVarietyInput, setCustomVarietyInput] = useState('');

    const availableVarieties = useMemo(() => {
        const set = new Set<string>(cropVarieties.filter(Boolean));
        if (feature.cropVariety) set.add(feature.cropVariety);
        if (set.size === 0) set.add(isKa ? 'სტანდარტული' : 'Standard');
        return Array.from(set);
    }, [cropVarieties, feature.cropVariety, isKa]);

    const applyVarietyChange = (newVariety: string) => {
        const trimmed = newVariety.trim();
        if (!trimmed) return;
        const parts = (feature.name || '').split(' ');
        const indexStr = parts[parts.length - 1] || '1';
        const newName = `${trimmed.toUpperCase()} ${indexStr}`;
        onUpdateFeature({ ...feature, cropVariety: trimmed, name: newName } as any);
    };

    const conditionLabels: Record<string, string> = {
        'Good': isKa ? 'კარგი' : 'Good',
        'Suspicious': isKa ? 'საეჭვო' : 'Watch',
        'Dried': isKa ? 'გამხმარი' : 'Dried'
    };

    return (
        <div className="p-4 sm:p-5 space-y-4 animate-fade-in">
             <div className="min-w-0">
                <DebouncedInput 
                    type="text"
                    value={feature.name}
                    onValueCommit={(val) => onUpdateFeature({ ...feature, name: val })}
                    className="font-bold text-lg sm:text-xl text-slate-950 tracking-tight truncate leading-snug bg-transparent border border-transparent hover:border-slate-200 focus:border-emerald-400 outline-none w-full px-1.5 -mx-1.5 py-0.5 rounded-lg"
                />
                <p className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider mt-0.5">
                    {isKa ? 'სივრცითი ობიექტი · ინდივიდუალური ნერგი' : 'Spatial Asset · Individual Plant'}
                </p>
            </div>

            <DetailCard title={isKa ? "მცენარის მდგომარეობა" : "Plant Health"} icon={<PlantIcon className="h-3.5 w-3.5"/>}>
                <div className="grid grid-cols-3 gap-1.5">
                    {SEEDLING_CONDITIONS.map(cond => {
                        const colors = {
                            'Good': 'bg-emerald-600 border-emerald-600',
                            'Suspicious': 'bg-amber-500 border-amber-500',
                            'Dried': 'bg-red-500 border-red-500'
                        };
                        const isActive = feature.condition === cond;
                        return (
                            <button 
                                key={cond} 
                                type="button"
                                onClick={() => onUpdateFeature({ ...feature, condition: cond } as any)} 
                                className={`py-2 px-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer truncate ${isActive ? `${colors[cond]} text-white` : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                            >
                                {conditionLabels[cond] || cond}
                            </button>
                        );
                    })}
                </div>
            </DetailCard>
            <DetailCard title={isKa ? "ჯიშის კონტროლი" : "Variety Control"} icon={<InfoIcon className="h-3.5 w-3.5"/>}>
                {isAddingCustomVariety ? (
                    <div className="flex gap-1.5">
                        <input
                            type="text"
                            autoFocus
                            value={customVarietyInput}
                            onChange={e => setCustomVarietyInput(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const trimmed = customVarietyInput.trim();
                                    if (trimmed) {
                                        applyVarietyChange(trimmed);
                                        if (onAddCropVariety && !cropVarieties.includes(trimmed)) {
                                            onAddCropVariety(trimmed);
                                            toast.success(isKa ? `რეგისტრირებულია: ${trimmed}` : `Registered: ${trimmed}`);
                                        }
                                    }
                                    setIsAddingCustomVariety(false);
                                    setCustomVarietyInput('');
                                }
                            }}
                            placeholder={isKa ? "ახალი ჯიში..." : "New variety..."}
                            className="flex-1 min-w-0 bg-white border border-blue-300 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
                        />
                        <button
                            type="button"
                            onClick={() => {
                                const trimmed = customVarietyInput.trim();
                                if (trimmed) {
                                    applyVarietyChange(trimmed);
                                    if (onAddCropVariety && !cropVarieties.includes(trimmed)) {
                                        onAddCropVariety(trimmed);
                                        toast.success(isKa ? `რეგისტრირებულია: ${trimmed}` : `Registered: ${trimmed}`);
                                    }
                                }
                                setIsAddingCustomVariety(false);
                                setCustomVarietyInput('');
                            }}
                            className="px-2.5 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
                        >
                            {isKa ? 'შენახვა' : 'Save'}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setIsAddingCustomVariety(false);
                                setCustomVarietyInput('');
                            }}
                            className="px-2 py-1.5 bg-white border border-slate-200 text-slate-500 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                        >
                            ✕
                        </button>
                    </div>
                ) : (
                    <div className="flex gap-2">
                        <select
                            className="flex-1 min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 cursor-pointer"
                            value={feature.cropVariety || availableVarieties[0]}
                            onChange={e => applyVarietyChange(e.target.value)}
                        >
                            {availableVarieties.map(v => (
                                <option key={v} value={v}>{v}</option>
                            ))}
                        </select>
                        <button 
                            type="button"
                            onClick={() => {
                                setCustomVarietyInput('');
                                setIsAddingCustomVariety(true);
                            }}
                            className="px-3 bg-white hover:bg-slate-100 text-slate-500 hover:text-blue-600 rounded-xl border border-slate-200 transition-colors flex-shrink-0 cursor-pointer"
                            title={isKa ? "ახალი ჯიშის დამატება" : "Add New Variety"}
                        >
                            <PlusIcon className="h-4 w-4" />
                        </button>
                    </div>
                )}
            </DetailCard>
            <div className="pt-3 border-t border-slate-200/80 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                    <button 
                        type="button"
                        onClick={() => {
                            const currentStatus = (feature as any).status || 'active';
                            const nextStatus = currentStatus === 'completed' ? 'active' : 'completed';
                            onUpdateFeature({ ...feature, status: nextStatus } as any);
                        }} 
                        className={`px-3 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors cursor-pointer min-w-0 ${(feature as any).status === 'completed' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-700'}`}
                    >
                        <CheckCircleIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{((feature as any).status || 'active').toUpperCase()}</span>
                    </button>
                    <button type="button" onClick={onEditGeometry} className={`px-3 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors cursor-pointer min-w-0 ${isEditingThis ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600'}`}>
                        <WrenchScrewdriverIcon className="h-4 w-4 shrink-0"/>
                        <span className="truncate">{isKa ? (isEditingThis ? 'ჩაკეტვა' : 'ადგილი') : (isEditingThis ? 'Lock' : 'Move')}</span>
                    </button>
                </div>
                <button type="button" onClick={() => { if (confirm(isKa ? `წაიშალოს ნერგი რეესტრიდან?` : `Remove plant from registry?`)) onDeleteItems([feature.id]); }} className="w-full py-2.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200/70 rounded-xl flex items-center justify-center gap-2 font-bold text-xs cursor-pointer">
                    <TrashIcon className="h-4 w-4 shrink-0"/> {isKa ? 'ჩანაწერის წაშლა' : 'Delete Record'}
                </button>
            </div>
        </div>
    );
};

const InfoPanel: React.FC<InfoPanelProps> = (props) => {
    const { 
        selectedFeatureIds, 
        plantationFeatures, 
        onDeleteItems, 
        onOpenTrenchModal, 
        onOpenIrrigationModal, 
        onGenerateTrenches, 
        onGenerateSeedlings, 
        onAddSeedlingManually, 
        onEditGeometry, 
        editingGeometryId, 
        onUpdateFeature, 
        crops, 
        onAddCropVariety,
        onOpenSpatialAnalysis
    } = props;
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [isSeedlingModalOpen, setIsSeedlingModalOpen] = useState(false);

    const cropVarieties = useMemo(() => {
        const varieties = new Set<string>();
        crops?.forEach(c => {
            c.varieties?.forEach(v => varieties.add(v));
        });
        return Array.from(varieties);
    }, [crops]);
    
    const feature = useMemo(() => {
        if (selectedFeatureIds.length !== 1) return null;
        const targetId = selectedFeatureIds[0];
        
        const findFeatureRecursive = (features: PlantationFeature[]): PlantationFeature | null => {
            for (const f of features) {
                if (f.id === targetId) return f;
                
                if (f.type === 'area' || f.type === 'sector') {
                    const area = f as AreaPlantationFeature;
                    if (area.bundledLines) {
                        const found = findFeatureRecursive(area.bundledLines);
                        if (found) return found;
                    }
                }
                
                if (f.type === 'line' || f.type === 'trench') {
                    const line = f as LinePlantationFeature;
                    if (line.bundledSeedlings) {
                        const found = findFeatureRecursive(line.bundledSeedlings);
                        if (found) return found;
                    }
                }
            }
            return null;
        };

        return findFeatureRecursive(plantationFeatures);
    }, [selectedFeatureIds, plantationFeatures]);

    if (!feature) return (
        <div className="h-full flex flex-col items-center justify-center p-6 sm:p-8 text-center bg-slate-50/40 font-sans">
            <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-300 mb-4 border border-slate-200"><MapPinIcon size={28} /></div>
            <h3 className="font-bold text-slate-900 text-sm">
                {isKa ? 'ობიექტის დეტალები' : 'Inspect Feature'}
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed max-w-[220px]">
                {isKa ? 'აირჩიეთ ობიექტი რუკაზე მისი პარამეტრების სანახავად.' : 'Select a map object to view its spatial profile and metadata.'}
            </p>
        </div>
    );

    return (
        <div className="h-full flex flex-col relative overflow-y-auto custom-scrollbar">
            {(feature.type === 'area' || feature.type === 'sector' || feature.type === 'boundary') && (
                <AreaDetailsView 
                    feature={feature as AreaPlantationFeature} 
                    onOpenTrenchModal={() => onOpenTrenchModal(feature as AreaPlantationFeature)} 
                    onOpenIrrigationModal={() => onOpenIrrigationModal(feature as AreaPlantationFeature)} 
                    onDeleteItems={onDeleteItems} 
                    onEditGeometry={() => onEditGeometry(editingGeometryId === feature.id ? null : feature.id)} 
                    isEditingThis={editingGeometryId === feature.id} 
                    onUpdateFeature={onUpdateFeature} 
                    isKa={isKa}
                />
            )}
            {(feature.type === 'line' || feature.type === 'trench' || feature.type === 'irrigation_line') && (
                <LineDetailsView 
                    feature={feature as LinePlantationFeature} 
                    plantationFeatures={plantationFeatures} 
                    onOpenSeedlingModal={() => setIsSeedlingModalOpen(true)} 
                    onAddSeedlingManually={() => onAddSeedlingManually(feature.id)} 
                    onDeleteItems={onDeleteItems} 
                    onEditGeometry={() => onEditGeometry(editingGeometryId === feature.id ? null : feature.id)} 
                    isEditingThis={editingGeometryId === feature.id} 
                    onUpdateFeature={onUpdateFeature} 
                    isKa={isKa}
                />
            )}
            {feature.type === 'seedling' && (
                <SeedlingDetailsView 
                    feature={feature as SeedlingPlantationFeature} 
                    onUpdateFeature={onUpdateFeature} 
                    onDeleteItems={onDeleteItems} 
                    onEditGeometry={() => onEditGeometry(editingGeometryId === feature.id ? null : feature.id)} 
                    isEditingThis={editingGeometryId === feature.id} 
                    cropVarieties={cropVarieties} 
                    onAddCropVariety={onAddCropVariety} 
                    isKa={isKa}
                />
            )}
            {feature.type === 'note' && (
                <NoteDetailsView 
                    feature={feature as NotePlantationFeature} 
                    onUpdateFeature={onUpdateFeature} 
                    onDeleteItems={onDeleteItems} 
                    onEditGeometry={() => onEditGeometry(editingGeometryId === feature.id ? null : feature.id)} 
                    isEditingThis={editingGeometryId === feature.id} 
                    isKa={isKa}
                />
            )}
            
            {(isSeedlingModalOpen && (feature.type === 'line' || feature.type === 'trench')) && (
                <SeedlingGenerationModal 
                    isOpen={isSeedlingModalOpen} 
                    onClose={() => setIsSeedlingModalOpen(false)} 
                    cropVarieties={cropVarieties} 
                    maxPlants={(feature as LinePlantationFeature).calculatedPlantCount || 100} 
                    lineLength={calculateLineLength(feature.geometry)}
                    featureName={feature.name}
                    defaultSpacing={(feature as LinePlantationFeature).defaultPlantSpacing}
                    existingSeedlingCount={(feature as LinePlantationFeature).bundledSeedlings?.length || 0}
                    onAddCropVariety={onAddCropVariety}
                    onGenerate={(rules, spacing, replaceExisting = true) => {
                        onGenerateSeedlings(feature.id, rules, spacing, replaceExisting);
                        setIsSeedlingModalOpen(false);
                    }} 
                />
            )}
            <style>{`.animate-fade-in { animation: fadeIn 0.4s ease-out; } @keyframes fadeIn { from { opacity: 0; transform: scale(0.98); } to { opacity: 1; transform: scale(1); } }`}</style>
        </div>
    );
};

export default InfoPanel;