import React, { useState, useEffect } from 'react';
import { X, Save, Code2, Sliders, Plus, Trash2, CheckCircle2, Scale, Users } from 'lucide-react';
import { toast } from 'sonner';

export type AdminModuleCollectionKey =
  | 'harvestEvents'
  | 'harvestEntries'
  | 'harvestLogs'
  | 'pallets'
  | 'employees'
  | 'workAssignments'
  | 'nutritionPlans'
  | 'inventoryItems'
  | 'transactions'
  | 'plantationFeatures'
  | 'forumPosts';

interface AdminModuleEditorModalProps {
  isOpen: boolean;
  collectionName: AdminModuleCollectionKey;
  record: Record<string, any> | null;
  employees?: Array<{ id: string; name?: string }>;
  isKa: boolean;
  onClose: () => void;
  onSave: (id: string, patch: Record<string, any>) => Promise<void>;
}

const safeNum = (val: any, fallback = 0): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

export const AdminModuleEditorModal: React.FC<AdminModuleEditorModalProps> = ({
  isOpen,
  collectionName,
  record,
  employees = [],
  isKa,
  onClose,
  onSave
}) => {
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [mode, setMode] = useState<'form' | 'json'>('form');
  const [jsonText, setJsonText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (record) {
      const cloned = JSON.parse(JSON.stringify(record));
      setDraft(cloned);
      setJsonText(JSON.stringify(cloned, null, 2));
      setMode('form');
    }
  }, [record]);

  if (!isOpen || !record) return null;

  const setField = (key: string, value: any) => {
    setDraft(prev => {
      const next = { ...prev, [key]: value };
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let payload: Record<string, any>;
      if (mode === 'json') {
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error(isKa ? 'JSON უნდა იყოს ობიექტი' : 'JSON must be an object');
        }
        payload = { ...parsed };
      } else {
        payload = { ...draft };
      }
      // Never overwrite document ID field with undefined
      delete payload.id;
      payload.updatedAt = new Date().toISOString();
      await onSave(record.id, payload);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || (isKa ? 'შენახვის შეცდომა' : 'Save failed'));
    } finally {
      setSaving(false);
    }
  };

  const updatePickerRow = (idx: number, patch: Record<string, any>) => {
    const list = Array.isArray(draft.assignedPickers) ? [...draft.assignedPickers] : [];
    list[idx] = { ...(list[idx] || {}), ...patch };
    setField('assignedPickers', list);
  };

  const removePickerRow = (idx: number) => {
    const list = Array.isArray(draft.assignedPickers) ? [...draft.assignedPickers] : [];
    list.splice(idx, 1);
    setField('assignedPickers', list);
  };

  const addPickerRow = () => {
    const list = Array.isArray(draft.assignedPickers) ? [...draft.assignedPickers] : [];
    list.push({
      employeeId: employees[0]?.id || '',
      paymentModel: 'per_weight',
      rate: 0,
      bonus: 0,
      manualHours: 0,
      manualBoxes: 0,
      manualNetWeight: 0
    });
    setField('assignedPickers', list);
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-slate-900 border border-slate-700 rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono font-bold uppercase">
                {collectionName}
              </span>
              <h3 className="text-sm font-bold text-white truncate">
                {draft.name || draft.title || draft.barcode || draft.description || record.id}
              </h3>
            </div>
            <p className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
              Doc ID: {record.id} · {isKa ? 'შენახვისას მომენტალურად აისახება მთავარ აპში (Live Firestore Sync)' : 'Saves live to Firestore — syncs immediately to AgriMap'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (mode === 'form') {
                  setJsonText(JSON.stringify(draft, null, 2));
                  setMode('json');
                } else {
                  try {
                    const parsed = JSON.parse(jsonText);
                    setDraft(parsed);
                    setMode('form');
                  } catch {
                    toast.error(isKa ? 'JSON ფორმატი არასწორია' : 'Invalid JSON syntax');
                  }
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              {mode === 'form' ? <Code2 className="w-3.5 h-3.5 text-amber-400" /> : <Sliders className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{mode === 'form' ? 'JSON' : (isKa ? 'ფორმა' : 'Form')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {mode === 'json' ? (
            <div className="space-y-2">
              <p className="text-[11px] text-amber-300">
                {isKa
                  ? 'სრული დოკუმენტის რედაქტორი (JSON): შეგიძლიათ შეცვალოთ ნებისმიერი ველი. ფრთხილად შეამოწმეთ სინტაქსი.'
                  : 'Full Firestore document editor (JSON). Edit any field carefully.'}
              </p>
              <textarea
                value={jsonText}
                onChange={e => setJsonText(e.target.value)}
                rows={22}
                className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-emerald-200 font-mono text-[11px] leading-relaxed focus:outline-none focus:border-emerald-500"
              />
            </div>
          ) : (
            <>
              {/* ======================================================== */}
              {/* 1. HARVEST EVENTS (კრეფის ივენთები — დეტალური)           */}
              {/* ======================================================== */}
              {collectionName === 'harvestEvents' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-slate-400">{isKa ? 'კრეფის დასახელება' : 'Harvest Event Name'}</span>
                      <input
                        type="text"
                        value={draft.name || ''}
                        onChange={e => setField('name', e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'სტატუსი' : 'Status'}</span>
                      <select
                        value={draft.status || 'Planned'}
                        onChange={e => setField('status', e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                      >
                        <option value="Planned">Planned</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Paused">Paused</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'დაწყების თარიღი' : 'Planned Start Date'}</span>
                      <input
                        type="text"
                        value={draft.plannedStartDate || ''}
                        onChange={e => setField('plannedStartDate', e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'ჯამური ნეტო წონა (კგ)' : 'Total Net Weight (kg)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={safeNum(draft.totalNetWeightKg)}
                        onChange={e => setField('totalNetWeightKg', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300 font-mono font-bold"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'ჯამური ბრუტო წონა (კგ)' : 'Total Gross Weight (kg)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={safeNum(draft.totalGrossWeightKg)}
                        onChange={e => setField('totalGrossWeightKg', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'დამოწმებული წონა (კგ)' : 'Verified Weight (kg)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={safeNum(draft.totalVerifiedWeightKg)}
                        onChange={e => setField('totalVerifiedWeightKg', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sky-300 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'ყუთების რაოდენობა' : 'Total Boxes'}</span>
                      <input
                        type="number"
                        value={safeNum(draft.totalBoxes)}
                        onChange={e => setField('totalBoxes', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'პალეტების რაოდენობა' : 'Total Pallets'}</span>
                      <input
                        type="number"
                        value={safeNum(draft.totalPallets)}
                        onChange={e => setField('totalPallets', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'მკრეფავების ხარჯი (₾)' : 'Total Picker Cost (₾)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={safeNum(draft.totalPickerCost)}
                        onChange={e => setField('totalPickerCost', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-amber-300 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'შეფუთვის ხარჯი (₾)' : 'Packaging Cost (₾)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={safeNum(draft.totalPackagingCost)}
                        onChange={e => setField('totalPackagingCost', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'ტრანსპორტის ხარჯი (₾)' : 'Vehicle Cost (₾)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={safeNum(draft.totalVehicleCost)}
                        onChange={e => setField('totalVehicleCost', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">{isKa ? 'სხვა ოპექსი (₾)' : 'Manual OPEX (₾)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        value={safeNum(draft.manualOpex)}
                        onChange={e => setField('manualOpex', safeNum(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                      />
                    </label>
                    <label className="space-y-1 flex items-center gap-2 pt-5">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.payrollApproved)}
                        onChange={e => setField('payrollApproved', e.target.checked)}
                        className="w-4 h-4 accent-emerald-500"
                      />
                      <span className="text-slate-200 font-semibold">
                        {isKa ? 'ხელფასი დადასტურებულია (Payroll Approved)' : 'Payroll Approved'}
                      </span>
                    </label>
                    <label className="space-y-1 sm:col-span-2 lg:col-span-3">
                      <span className="text-slate-400">{isKa ? 'შენიშვნა' : 'Custom Note'}</span>
                      <input
                        type="text"
                        value={draft.customNote || draft.reweighNotes || ''}
                        onChange={e => setField('customNote', e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                      />
                    </label>
                  </div>

                  {/* Assigned Pickers Editor */}
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-emerald-400" />
                        <span>
                          {isKa ? 'მკრეფავები & ტარიფები' : 'Assigned Pickers & Rates'} ({Array.isArray(draft.assignedPickers) ? draft.assignedPickers.length : 0})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={addPickerRow}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isKa ? 'მკრეფავის დამატება' : 'Add Picker'}</span>
                      </button>
                    </div>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {(Array.isArray(draft.assignedPickers) ? draft.assignedPickers : []).map((p: any, idx: number) => (
                        <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 items-center">
                          <select
                            value={p.employeeId || ''}
                            onChange={e => updatePickerRow(idx, { employeeId: e.target.value })}
                            className="col-span-2 px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-white text-[11px]"
                          >
                            <option value={p.employeeId || ''}>
                              {employees.find(em => em.id === p.employeeId)?.name || p.employeeId || 'Select employee'}
                            </option>
                            {employees.map(em => (
                              <option key={em.id} value={em.id}>{em.name || em.id}</option>
                            ))}
                          </select>
                          <select
                            value={p.paymentModel || 'per_weight'}
                            onChange={e => updatePickerRow(idx, { paymentModel: e.target.value })}
                            className="px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-white text-[11px]"
                          >
                            <option value="per_weight">per_weight</option>
                            <option value="hourly">hourly</option>
                            <option value="daily">daily</option>
                            <option value="salary">salary</option>
                            <option value="combined">combined</option>
                          </select>
                          <input
                            type="number"
                            step="0.01"
                            value={safeNum(p.rate)}
                            onChange={e => updatePickerRow(idx, { rate: safeNum(e.target.value) })}
                            placeholder="Rate ₾"
                            title={isKa ? 'ტარიფი (₾)' : 'Rate (₾)'}
                            className="px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-amber-300 font-mono text-[11px]"
                          />
                          <input
                            type="number"
                            step="0.01"
                            value={safeNum(p.manualNetWeight)}
                            onChange={e => updatePickerRow(idx, { manualNetWeight: safeNum(e.target.value) })}
                            placeholder="Net kg"
                            title={isKa ? 'ხელით წონა (კგ)' : 'Manual Net kg'}
                            className="px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-emerald-300 font-mono text-[11px]"
                          />
                          <div className="flex items-center justify-end gap-1">
                            <input
                              type="number"
                              step="0.01"
                              value={safeNum(p.bonus)}
                              onChange={e => updatePickerRow(idx, { bonus: safeNum(e.target.value) })}
                              placeholder="Bonus"
                              title={isKa ? 'ბონუსი (₾)' : 'Bonus (₾)'}
                              className="w-16 px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-white font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => removePickerRow(idx)}
                              className="p-1.5 rounded bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ======================================================== */}
              {/* 2. HARVEST ENTRIES (თითოეული ყუთის/აწონვის ჩანაწერი)    */}
              {/* ======================================================== */}
              {collectionName === 'harvestEntries' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'მკრეფავი (Employee)' : 'Picker (Employee)'}</span>
                    <select
                      value={draft.employeeId || ''}
                      onChange={e => setField('employeeId', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    >
                      <option value={draft.employeeId || ''}>
                        {employees.find(em => em.id === draft.employeeId)?.name || draft.employeeId || '—'}
                      </option>
                      {employees.map(em => (
                        <option key={em.id} value={em.id}>{em.name || em.id}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ჯიში (Variety)' : 'Variety'}</span>
                    <input
                      type="text"
                      value={draft.variety || ''}
                      onChange={e => setField('variety', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ყუთის / შტრიხკოდის ID' : 'Crate / Box Code'}</span>
                    <input
                      type="text"
                      value={draft.crateCode || draft.boxId || ''}
                      onChange={e => setField('crateCode', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ბრუტო წონა (კგ)' : 'Gross Weight (kg)'}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={safeNum(draft.grossWeightKg)}
                      onChange={e => {
                        const gross = safeNum(e.target.value);
                        const tare = safeNum(draft.tareWeightKg);
                        setDraft(prev => ({
                          ...prev,
                          grossWeightKg: gross,
                          netWeightKg: Number(Math.max(0, gross - tare).toFixed(3))
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ტარის წონა (კგ)' : 'Tare Weight (kg)'}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={safeNum(draft.tareWeightKg)}
                      onChange={e => {
                        const tare = safeNum(e.target.value);
                        const gross = safeNum(draft.grossWeightKg);
                        setDraft(prev => ({
                          ...prev,
                          tareWeightKg: tare,
                          netWeightKg: Number(Math.max(0, gross - tare).toFixed(3))
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400 flex items-center gap-1">
                      <Scale className="w-3 h-3 text-emerald-400" />
                      {isKa ? 'ნეტო წონა (კგ)' : 'Net Weight (kg)'}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={safeNum(draft.netWeightKg)}
                      onChange={e => setField('netWeightKg', safeNum(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-emerald-500/40 text-emerald-300 font-mono font-bold"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'დამოწმებული სასწორის წონა (კგ)' : 'Verified Scale Weight (kg)'}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={draft.verifiedWeightKg ?? ''}
                      onChange={e => setField('verifiedWeightKg', e.target.value === '' ? undefined : safeNum(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sky-300 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ყუთების რაოდენობა' : 'Box Count'}</span>
                    <input
                      type="number"
                      value={safeNum(draft.boxCount, 1)}
                      onChange={e => setField('boxCount', safeNum(e.target.value, 1))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'პანეტები (Punets)' : 'Punets'}</span>
                    <input
                      type="number"
                      value={safeNum(draft.punets ?? draft.punetCount)}
                      onChange={e => setField('punets', safeNum(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">{isKa ? 'დრო (scannedAt)' : 'Scanned At'}</span>
                    <input
                      type="text"
                      value={draft.scannedAt || draft.timestamp || ''}
                      onChange={e => setField('scannedAt', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-5">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.isVerified)}
                      onChange={e => setField('isVerified', e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span className="text-slate-200 font-semibold">{isKa ? 'დამოწმებულია (Verified)' : 'Verified'}</span>
                  </label>
                </div>
              )}

              {/* ======================================================== */}
              {/* 3. HARVEST LOGS & PALLETS                                */}
              {/* ======================================================== */}
              {collectionName === 'harvestLogs' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'თარიღი' : 'Date'}</span>
                    <input
                      type="text"
                      value={draft.date || ''}
                      onChange={e => setField('date', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ფართობი (ჰა)' : 'Area (ha)'}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={safeNum(draft.areaHa)}
                      onChange={e => setField('areaHa', safeNum(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">{isKa ? 'შენიშვნები' : 'Notes'}</span>
                    <textarea
                      rows={3}
                      value={draft.notes || ''}
                      onChange={e => setField('notes', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    />
                  </label>
                </div>
              )}

              {collectionName === 'pallets' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'შტრიხკოდი' : 'Barcode'}</span>
                    <input
                      type="text"
                      value={draft.barcode || ''}
                      onChange={e => setField('barcode', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ჯიში' : 'Variety'}</span>
                    <input
                      type="text"
                      value={draft.variety || ''}
                      onChange={e => setField('variety', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'სტატუსი' : 'Status'}</span>
                    <select
                      value={draft.status || 'In Field'}
                      onChange={e => setField('status', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    >
                      <option value="In Field">In Field</option>
                      <option value="In Transit">In Transit</option>
                      <option value="In Storage">In Storage</option>
                      <option value="Shipped">Shipped</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ბრუტო (კგ)' : 'Gross (kg)'}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={safeNum(draft.grossWeightKg)}
                      onChange={e => setField('grossWeightKg', safeNum(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ტარა (კგ)' : 'Tare (kg)'}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={safeNum(draft.tareWeightKg)}
                      onChange={e => setField('tareWeightKg', safeNum(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ნეტო (კგ)' : 'Net (kg)'}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={safeNum(draft.netWeightKg)}
                      onChange={e => setField('netWeightKg', safeNum(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-emerald-500/40 text-emerald-300 font-mono font-bold"
                    />
                  </label>
                </div>
              )}

              {/* ======================================================== */}
              {/* 4. EMPLOYEES                                             */}
              {/* ======================================================== */}
              {collectionName === 'employees' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'სახელი და გვარი' : 'Full Name'}</span>
                    <input type="text" value={draft.name || ''} onChange={e => setField('name', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ელ-ფოსტა' : 'Email'}</span>
                    <input type="email" value={draft.email || ''} onChange={e => setField('email', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ტელეფონი' : 'Phone'}</span>
                    <input type="text" value={draft.phone || ''} onChange={e => setField('phone', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'პირადი ნომერი' : 'ID Number'}</span>
                    <input type="text" value={draft.idNumber || ''} onChange={e => setField('idNumber', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'როლი' : 'Role'}</span>
                    <input type="text" value={draft.roleId || ''} onChange={e => setField('roleId', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'სტატუსი' : 'Status'}</span>
                    <select value={draft.status || 'active'} onChange={e => setField('status', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white">
                      <option value="active">active</option>
                      <option value="inactive">inactive</option>
                      <option value="pending">pending</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ანაზღაურების ტიპი' : 'Payment Type'}</span>
                    <select value={draft.paymentType || 'hourly'} onChange={e => setField('paymentType', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white">
                      <option value="hourly">hourly</option>
                      <option value="daily">daily</option>
                      <option value="monthly">monthly</option>
                      <option value="per_kg">per_kg</option>
                      <option value="per_box">per_box</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'განაკვეთი (₾)' : 'Payment Rate (₾)'}</span>
                    <input type="number" step="0.01" value={safeNum(draft.paymentRate)} onChange={e => setField('paymentRate', safeNum(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'შტრიხკოდი' : 'Barcode'}</span>
                    <input type="text" value={draft.barcode || ''} onChange={e => setField('barcode', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono" />
                  </label>
                </div>
              )}

              {/* ======================================================== */}
              {/* 5. WORK ASSIGNMENTS                                      */}
              {/* ======================================================== */}
              {collectionName === 'workAssignments' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">{isKa ? 'სათაური' : 'Title'}</span>
                    <input type="text" value={draft.title || draft.workType || ''} onChange={e => setField('title', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'სტატუსი' : 'Status'}</span>
                    <select value={draft.status || 'Pending'} onChange={e => setField('status', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white">
                      <option value="Pending">Pending</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'თარიღი' : 'Date'}</span>
                    <input type="text" value={draft.date || draft.scheduledDate || ''} onChange={e => setField('date', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ხარჯი / ბიუჯეტი (₾)' : 'Total Cost (₾)'}</span>
                    <input type="number" step="0.01" value={safeNum(draft.totalCost ?? draft.cost)} onChange={e => setField('totalCost', safeNum(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-amber-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'პრიორიტეტი' : 'Priority'}</span>
                    <select value={draft.priority || 'medium'} onChange={e => setField('priority', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white">
                      <option value="low">low</option>
                      <option value="medium">medium</option>
                      <option value="high">high</option>
                      <option value="urgent">urgent</option>
                    </select>
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">{isKa ? 'აღწერა / შენიშვნა' : 'Notes'}</span>
                    <textarea rows={3} value={draft.notes || draft.description || ''} onChange={e => setField('notes', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                </div>
              )}

              {/* ======================================================== */}
              {/* 6. INVENTORY ITEMS                                       */}
              {/* ======================================================== */}
              {collectionName === 'inventoryItems' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">{isKa ? 'დასახელება' : 'Item Name'}</span>
                    <input type="text" value={draft.name || ''} onChange={e => setField('name', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'კატეგორია' : 'Category'}</span>
                    <input type="text" value={draft.category || ''} onChange={e => setField('category', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'რაოდენობა' : 'Quantity'}</span>
                    <input type="number" step="0.01" value={safeNum(draft.quantity)} onChange={e => setField('quantity', safeNum(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-emerald-500/40 text-emerald-300 font-mono font-bold" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ერთეული' : 'Unit'}</span>
                    <input type="text" value={draft.unit || ''} onChange={e => setField('unit', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ერთეულის ფასი (₾)' : 'Unit Price (₾)'}</span>
                    <input type="number" step="0.01" value={safeNum(draft.unitPrice ?? draft.costPerUnit)} onChange={e => setField('unitPrice', safeNum(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-amber-300 font-mono" />
                  </label>
                </div>
              )}

              {/* ======================================================== */}
              {/* 7. TRANSACTIONS                                          */}
              {/* ======================================================== */}
              {collectionName === 'transactions' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">{isKa ? 'აღწერა' : 'Description'}</span>
                    <input type="text" value={draft.description || ''} onChange={e => setField('description', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'თანხა (₾)' : 'Amount (₾)'}</span>
                    <input type="number" step="0.01" value={safeNum(draft.amount)} onChange={e => setField('amount', safeNum(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-emerald-500/40 text-emerald-300 font-mono font-bold" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'თარიღი' : 'Date'}</span>
                    <input type="text" value={draft.date || ''} onChange={e => setField('date', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'ტიპი' : 'Transaction Type'}</span>
                    <select value={draft.transactionType || 'Outgoing Payment'} onChange={e => setField('transactionType', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white">
                      <option value="Outgoing Payment">Outgoing Payment</option>
                      <option value="Incoming Payment">Incoming Payment</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Journal Entry">Journal Entry</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{isKa ? 'კატეგორია' : 'Category'}</span>
                    <input type="text" value={draft.category || ''} onChange={e => setField('category', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                  </label>
                </div>
              )}

              {/* ======================================================== */}
              {/* 8. NUTRITION PLANS / PLANTATION FEATURES / FORUM POSTS   */}
              {/* ======================================================== */}
              {(collectionName === 'nutritionPlans' || collectionName === 'plantationFeatures' || collectionName === 'forumPosts') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">{isKa ? 'სათაური / დასახელება' : 'Title / Name'}</span>
                    <input
                      type="text"
                      value={draft.name || draft.title || ''}
                      onChange={e => setField(draft.title !== undefined ? 'title' : 'name', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                    />
                  </label>
                  {collectionName === 'nutritionPlans' && (
                    <>
                      <label className="space-y-1">
                        <span className="text-slate-400">{isKa ? 'კულტურა' : 'Crop'}</span>
                        <input type="text" value={draft.crop || ''} onChange={e => setField('crop', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400">{isKa ? 'სტატუსი' : 'Status'}</span>
                        <select value={draft.status || 'active'} onChange={e => setField('status', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white">
                          <option value="active">active</option>
                          <option value="completed">completed</option>
                          <option value="archived">archived</option>
                        </select>
                      </label>
                    </>
                  )}
                  {collectionName === 'plantationFeatures' && (
                    <>
                      <label className="space-y-1">
                        <span className="text-slate-400">{isKa ? 'ტიპი' : 'Feature Type'}</span>
                        <input type="text" value={draft.type || ''} onChange={e => setField('type', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400">{isKa ? 'ფართობი (ჰა)' : 'Area (ha)'}</span>
                        <input type="number" step="0.01" value={safeNum(draft.areaHa ?? draft.area)} onChange={e => setField('areaHa', safeNum(e.target.value))} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono" />
                      </label>
                    </>
                  )}
                  {collectionName === 'forumPosts' && (
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-slate-400">{isKa ? 'ტექსტი (Content)' : 'Post Content'}</span>
                      <textarea rows={5} value={draft.content || ''} onChange={e => setField('content', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
                    </label>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{isKa ? 'ცვლილება ავტომატურად აისახება პროგრამაში' : 'Changes sync live to main app'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
            >
              {isKa ? 'გაუქმება' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? (isKa ? 'ინახება...' : 'Saving...') : (isKa ? 'შენახვა Firestore-ში' : 'Save to Firestore')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
