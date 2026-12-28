import React, { useState } from 'react';
import type { AreaPlantationFeature } from '../types';
import { XIcon, WaterDropIcon } from './Icons';
import { useLanguage } from '../contexts/LanguageContext';
import { LiveResizableFloatingPanel } from './common/LiveResizableFloatingPanel';

interface IrrigationGenerationModalProps {
  isOpen: boolean;
  onClose: () => void;
  feature: AreaPlantationFeature;
  onGenerate: (params: { distance: number; angle: number; dripperSpacing: number; litersPerDripper: number; }) => void;
}

const IrrigationGenerationModal: React.FC<IrrigationGenerationModalProps> = ({ isOpen, onClose, feature, onGenerate }) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';

  const [distance, setDistance] = useState<number | ''>(3.0);
  const [angle, setAngle] = useState<number | ''>(0);
  const [dripperSpacing, setDripperSpacing] = useState<number | ''>(0.5);
  const [litersPerDripper, setLitersPerDripper] = useState<number | ''>(2.0);

  if (!isOpen) return null;

  const handleGenerate = () => {
    onGenerate({ 
      distance: distance === '' ? 3.0 : distance, 
      angle: angle === '' ? 0 : angle, 
      dripperSpacing: dripperSpacing === '' ? 0.5 : dripperSpacing, 
      litersPerDripper: litersPerDripper === '' ? 2.0 : litersPerDripper 
    });
    onClose();
  };

  return (
    <LiveResizableFloatingPanel
      storageKey="irrigation_generation_panel"
      anchor="center-right"
      draggable={true}
      baseWidth={316}
      defaultWidthDesktop={312}
      defaultWidthTablet={268}
      defaultWidthMobile={242}
      defaultHeightDesktop={370}
      defaultHeightMobile={310}
      minWidth={216}
      maxWidth={440}
      minHeight={240}
      zIndexClass="z-[3000]"
      className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-[0_18px_42px_rgba(15,23,42,0.22)] border border-slate-200 animate-in fade-in zoom-in-95"
      header={
        <div className="px-3.5 py-2.5 border-b border-slate-200/80 flex justify-between items-center gap-2 bg-slate-50/90">
          <div className="min-w-0">
            <span className="text-[9.5px] font-bold text-blue-600 uppercase tracking-wider block">
              {isKa ? 'მორწყვის კონფიგურაცია' : 'Irrigation Setup'}
            </span>
            <h2 className="text-xs font-extrabold text-slate-900 truncate">
              {feature.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-200/80 rounded-xl transition-colors cursor-pointer shrink-0"
            title={isKa ? 'დახურვა' : 'Close'}
          >
            <XIcon className="h-4 w-4 text-slate-500" />
          </button>
        </div>
      }
      footer={
        <div className="px-3 py-2.5 border-t border-slate-200/80 bg-slate-50/80 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors border border-slate-200 bg-white cursor-pointer whitespace-nowrap"
          >
            {isKa ? 'გაუქმება' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            className="col-span-2 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <WaterDropIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{isKa ? 'გენერირება' : 'Generate'}</span>
          </button>
        </div>
      }
    >
      <div className="p-3.5 grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider block truncate">
            {isKa ? 'ხაზებს შორის' : 'Line Spacing'}
          </label>
          <div className="relative">
            <input
              type="number"
              step="0.1"
              className="w-full px-2.5 py-2 pr-7 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono outline-none focus:ring-2 focus:ring-blue-500/20"
              value={distance}
              onChange={e => {
                const val = e.target.value;
                setDistance(val === '' ? '' : parseFloat(val) || 0);
              }}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px] font-mono">m</span>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider block truncate">
            {isKa ? 'კუთხე' : 'Angle'}
          </label>
          <div className="relative">
            <input
              type="number"
              className="w-full px-2.5 py-2 pr-6 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono outline-none focus:ring-2 focus:ring-blue-500/20"
              value={angle}
              onChange={e => {
                const val = e.target.value;
                setAngle(val === '' ? '' : parseInt(val) || 0);
              }}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px] font-mono">°</span>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider block truncate">
            {isKa ? 'წვეთოვანები' : 'Dripper Spacing'}
          </label>
          <div className="relative">
            <input
              type="number"
              step="0.1"
              className="w-full px-2.5 py-2 pr-7 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono outline-none focus:ring-2 focus:ring-blue-500/20"
              value={dripperSpacing}
              onChange={e => {
                const val = e.target.value;
                setDripperSpacing(val === '' ? '' : parseFloat(val) || 0);
              }}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px] font-mono">m</span>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider block truncate">
            {isKa ? 'დებეტი' : 'Flow Rate'}
          </label>
          <div className="relative">
            <input
              type="number"
              step="0.1"
              className="w-full px-2.5 py-2 pr-8 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono outline-none focus:ring-2 focus:ring-blue-500/20"
              value={litersPerDripper}
              onChange={e => {
                const val = e.target.value;
                setLitersPerDripper(val === '' ? '' : parseFloat(val) || 0);
              }}
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 text-[9.5px] font-mono">L/h</span>
          </div>
        </div>
      </div>
    </LiveResizableFloatingPanel>
  );
};

export default IrrigationGenerationModal;
