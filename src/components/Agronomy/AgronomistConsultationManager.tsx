import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  DollarSign,
  MapPin,
  MessageSquare,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UserCheck,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  AgronomistConsultationConfig,
  AgronomistConsultationSlot,
  ForumPost,
  User
} from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';

interface AgronomistConsultationManagerProps {
  currentUser: User | null;
  onUpdateUser?: (user: User) => void;
  forumPosts?: ForumPost[];
  onUpdatePost?: (postId: string, updates: Partial<ForumPost>) => void;
  onNavigateCommunicator?: () => void;
}

const WEEKDAYS_KA: Record<string, string> = {
  Mon: 'ორშაბათი',
  Tue: 'სამშაბათი',
  Wed: 'ოთხშაბათი',
  Thu: 'ხუთშაბათი',
  Fri: 'პარასკევი',
  Sat: 'შაბათი',
  Sun: 'კვირა'
};

const WEEKDAYS_EN: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday'
};

const DEFAULT_SPECIALTIES_KA = [
  'მოცვი და კენკროვანი',
  'ვენახი და მეღვინეობა',
  'თხილი და კაკლოვანი',
  'ციტრუსი და სუბტროპიკული',
  'ნიადაგის კვება და ფერტიგაცია',
  'მცენარეთა დაცვა და დაავადებები'
];

const DEFAULT_SPECIALTIES_EN = [
  'Blueberry & Berries',
  'Vineyard & Viticulture',
  'Hazelnut & Nuts',
  'Citrus & Subtropical',
  'Soil Nutrition & Fertigation',
  'Plant Protection & Pathology'
];

export const createDefaultConsultationConfig = (): AgronomistConsultationConfig => ({
  enabled: false,
  isFree: true,
  priceGel: 0,
  currency: 'GEL',
  sessionDurationMinutes: 45,
  specialties: [],
  bio: '',
  languages: ['ქართული', 'English'],
  availableSlots: [
    {
      id: 'slot-default-1',
      dayOfWeek: 'Mon',
      startTime: '10:00',
      endTime: '12:00',
      mode: 'both',
      isAvailable: true
    },
    {
      id: 'slot-default-2',
      dayOfWeek: 'Wed',
      startTime: '14:00',
      endTime: '17:00',
      mode: 'online',
      isAvailable: true
    },
    {
      id: 'slot-default-3',
      dayOfWeek: 'Fri',
      startTime: '11:00',
      endTime: '13:00',
      mode: 'both',
      isAvailable: true
    }
  ]
});

export const AgronomistConsultationManager: React.FC<AgronomistConsultationManagerProps> = ({
  currentUser,
  onUpdateUser,
  forumPosts = [],
  onUpdatePost,
  onNavigateCommunicator
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';

  const initialConfig: AgronomistConsultationConfig = useMemo(() => {
    if (currentUser?.agronomistConsultation) {
      return {
        ...createDefaultConsultationConfig(),
        ...currentUser.agronomistConsultation,
        availableSlots: Array.isArray(currentUser.agronomistConsultation.availableSlots)
          ? currentUser.agronomistConsultation.availableSlots
          : []
      };
    }
    return createDefaultConsultationConfig();
  }, [currentUser?.agronomistConsultation]);

  const [config, setConfig] = useState<AgronomistConsultationConfig>(initialConfig);
  const [newSlotDay, setNewSlotDay] = useState<string>('Mon');
  const [newSlotDate, setNewSlotDate] = useState<string>('');
  const [newSlotStart, setNewSlotStart] = useState<string>('10:00');
  const [newSlotEnd, setNewSlotEnd] = useState<string>('11:00');
  const [newSlotMode, setNewSlotMode] = useState<'online' | 'field' | 'both'>('both');
  const [customSpecialty, setCustomSpecialty] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  // Incoming booking requests targeting current user
  const incomingBookings = useMemo(() => {
    if (!currentUser?.id) return [];
    return forumPosts
      .filter(
        (p) =>
          p.ticketType === 'consultation' &&
          p.consultationData &&
          (p.consultationData.agronomistId === currentUser.id || p.recipientId === currentUser.id)
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [forumPosts, currentUser?.id]);

  // Outgoing bookings made by current user
  const myBookings = useMemo(() => {
    if (!currentUser?.id) return [];
    return forumPosts
      .filter(
        (p) =>
          p.ticketType === 'consultation' &&
          p.consultationData &&
          p.consultationData.farmerId === currentUser.id &&
          p.consultationData.agronomistId !== currentUser.id
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [forumPosts, currentUser?.id]);

  const handleToggleSpecialty = (spec: string) => {
    setConfig((prev) => ({
      ...prev,
      specialties: prev.specialties.includes(spec)
        ? prev.specialties.filter((s) => s !== spec)
        : [...prev.specialties, spec]
    }));
  };

  const handleAddCustomSpecialty = () => {
    const trimmed = customSpecialty.trim();
    if (!trimmed) return;
    if (!config.specialties.includes(trimmed)) {
      setConfig((prev) => ({ ...prev, specialties: [...prev.specialties, trimmed] }));
    }
    setCustomSpecialty('');
  };

  const handleAddSlot = () => {
    if (!newSlotStart || !newSlotEnd) {
      toast.error(isKa ? 'მიუთითეთ დაწყების და დასრულების დრო' : 'Specify start and end time');
      return;
    }
    if (newSlotStart >= newSlotEnd) {
      toast.error(isKa ? 'დასრულების დრო უნდა იყოს დაწყების დროზე გვიან' : 'End time must be after start time');
      return;
    }
    const slot: AgronomistConsultationSlot = {
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dayOfWeek: newSlotDate ? undefined : newSlotDay,
      date: newSlotDate || undefined,
      startTime: newSlotStart,
      endTime: newSlotEnd,
      mode: newSlotMode,
      isAvailable: true
    };
    setConfig((prev) => ({
      ...prev,
      availableSlots: [...prev.availableSlots, slot]
    }));
    setNewSlotDate('');
    toast.success(isKa ? 'თავისუფალი დროის ფანჯარა დაემატა (არ დაგავიწყდეთ შენახვა)' : 'Time slot added (remember to save)');
  };

  const handleRemoveSlot = (slotId: string) => {
    setConfig((prev) => ({
      ...prev,
      availableSlots: prev.availableSlots.filter((s) => s.id !== slotId)
    }));
  };

  const handleToggleSlotAvailability = (slotId: string) => {
    setConfig((prev) => ({
      ...prev,
      availableSlots: prev.availableSlots.map((s) =>
        s.id === slotId ? { ...s, isAvailable: !s.isAvailable } : s
      )
    }));
  };

  const handleSaveConfig = async () => {
    if (!currentUser || !onUpdateUser) {
      toast.error(isKa ? 'პროფილის განახლება ხელმისაწვდომი არ არის' : 'Profile update handler unavailable');
      return;
    }
    if (!config.isFree && (!Number.isFinite(config.priceGel) || config.priceGel <= 0)) {
      toast.error(isKa ? 'ფასიანი კონსულტაციისთვის მიუთითეთ ფასი (> 0)' : 'Please enter a valid price (> 0) for paid consultations');
      return;
    }

    setIsSaving(true);
    try {
      const normalizedRoles = Array.from(
        new Set([
          ...(currentUser.roles || []),
          ...(config.enabled && !(currentUser.roles || []).includes('Agronomist') ? ['Agronomist' as const] : [])
        ])
      );
      const updatedUser: User = {
        ...currentUser,
        isProfileDiscoverable: config.enabled ? true : currentUser.isProfileDiscoverable,
        isPubliclyVisible: config.enabled ? true : currentUser.isPubliclyVisible,
        roles: normalizedRoles,
        agronomistConsultation: {
          ...config,
          priceGel: config.isFree ? 0 : Number(config.priceGel) || 0,
          updatedAt: new Date().toISOString()
        }
      };
      onUpdateUser(updatedUser);
      toast.success(
        isKa
          ? 'აგრონომის კონსულტაციის გრაფიკი და ფასი შენახულია!'
          : 'Agronomist consultation schedule & pricing saved!'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRespondBooking = (post: ForumPost, nextStatus: 'confirmed' | 'declined') => {
    if (!onUpdatePost || !post.consultationData) return;
    onUpdatePost(post.id, {
      ticketStatus: nextStatus === 'confirmed' ? 'approved' : 'declined',
      ticketResolvedBy: currentUser?.name || currentUser?.email || 'Agronomist',
      ticketResolvedAt: new Date().toISOString(),
      consultationData: {
        ...post.consultationData,
        status: nextStatus,
        respondedAt: new Date().toISOString()
      }
    });
    toast.success(
      nextStatus === 'confirmed'
        ? (isKa ? 'კონსულტაცია დადასტურდა!' : 'Consultation confirmed!')
        : (isKa ? 'კონსულტაციის მოთხოვნა უარყოფილია' : 'Consultation request declined')
    );
  };

  const weekdayLabels = isKa ? WEEKDAYS_KA : WEEKDAYS_EN;
  const presetSpecialties = isKa ? DEFAULT_SPECIALTIES_KA : DEFAULT_SPECIALTIES_EN;

  return (
    <div className="space-y-6">
      {/* Header & Master Toggle */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <UserCheck size={22} />
            </div>
            <div>
              <h2 className="text-base md:text-lg font-black text-slate-900 tracking-tight">
                {isKa ? 'აგრონომის კონსულტაციების გრაფიკი და ტარიფი' : 'Agronomist Consultation Schedule & Pricing'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isKa
                  ? 'აირჩიეთ თავისუფალი საათები, უფასო ან ფასიანი რეჟიმი და გამოჩნდით Agro-Intelligence Planner-ის პროფესიონალთა კატალოგში.'
                  : 'Set your open time slots, Free or Paid pricing, and appear in the Agro-Intelligence Planner professional directory.'}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer shrink-0 self-start sm:self-center">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-xs font-bold text-slate-800">
              {config.enabled
                ? (isKa ? 'კონსულტაციები აქტიურია' : 'Accepting Consultations')
                : (isKa ? 'გამორთულია' : 'Consultations Paused')}
            </span>
          </label>
        </div>

        {/* Pricing & Session Duration */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <DollarSign size={14} className="text-emerald-600" />
              {isKa ? 'ტარიფის ტიპი' : 'Consultation Fee Type'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, isFree: true, priceGel: 0 }))}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  config.isFree
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {isKa ? 'უფასო' : 'Free'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({
                    ...prev,
                    isFree: false,
                    priceGel: prev.priceGel > 0 ? prev.priceGel : 80
                  }))
                }
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  !config.isFree
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {isKa ? 'ფასიანი' : 'Paid'}
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 block">
              {isKa ? 'კონსულტაციის ფასი' : 'Session Price'}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                step={5}
                disabled={config.isFree}
                value={config.isFree ? 0 : config.priceGel}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    priceGel: Math.max(0, Number(e.target.value) || 0)
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
              />
              <select
                value={config.currency}
                disabled={config.isFree}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    currency: e.target.value as 'GEL' | 'USD' | 'EUR'
                  }))
                }
                className="px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 disabled:bg-slate-100"
              >
                <option value="GEL">₾ GEL</option>
                <option value="USD">$ USD</option>
                <option value="EUR">€ EUR</option>
              </select>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Clock size={14} className="text-indigo-600" />
              {isKa ? 'ხანგრძლივობა' : 'Session Duration'}
            </label>
            <select
              value={config.sessionDurationMinutes}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  sessionDurationMinutes: Number(e.target.value) || 45
                }))
              }
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800"
            >
              <option value={30}>{isKa ? '30 წუთი' : '30 minutes'}</option>
              <option value={45}>{isKa ? '45 წუთი' : '45 minutes'}</option>
              <option value={60}>{isKa ? '60 წუთი (1 საათი)' : '60 minutes (1 hour)'}</option>
              <option value={90}>{isKa ? '90 წუთი (ველზე/ონლაინ)' : '90 minutes (Deep / Field)'}</option>
            </select>
          </div>
        </div>

        {/* Specialties & Bio */}
        <div className="space-y-3">
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-600">
            {isKa ? 'სპეციალიზაციები და გამოცდილება' : 'Specialties & Bio'}
          </p>
          <div className="flex flex-wrap gap-2">
            {presetSpecialties.map((spec) => {
              const active = config.specialties.includes(spec);
              return (
                <button
                  key={spec}
                  type="button"
                  onClick={() => handleToggleSpecialty(spec)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {active ? '✓ ' : '+ '}
                  {spec}
                </button>
              );
            })}
            {config.specialties
              .filter((s) => !presetSpecialties.includes(s))
              .map((spec) => (
                <button
                  key={spec}
                  type="button"
                  onClick={() => handleToggleSpecialty(spec)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold border bg-emerald-600 text-white border-emerald-600 cursor-pointer"
                >
                  ✓ {spec} ×
                </button>
              ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={customSpecialty}
              onChange={(e) => setCustomSpecialty(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomSpecialty();
                }
              }}
              placeholder={isKa ? 'დაამატეთ კულტურა ან მიმართულება (მაგ. კივი, დაფნა)...' : 'Add custom specialty (e.g. Kiwi, Bay Laurel)...'}
              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white outline-none"
            />
            <button
              type="button"
              onClick={handleAddCustomSpecialty}
              className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              {isKa ? 'დამატება' : 'Add'}
            </button>
          </div>
          <textarea
            rows={2}
            value={config.bio || ''}
            onChange={(e) => setConfig((prev) => ({ ...prev, bio: e.target.value }))}
            placeholder={
              isKa
                ? 'მოკლე აღწერა ფერმერებისთვის: რა რეგიონებში მუშაობთ, რა კულტურებზე აკეთებთ კონსულტაციას...'
                : 'Short bio for farmers: regions you cover, key crops, field audit experience...'
            }
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white outline-none resize-none"
          />
        </div>

        {/* Free Consultation Schedule Slots */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <Calendar size={15} className="text-indigo-600" />
              {isKa ? 'თავისუფალი გრაფიკი (კონსულტაციის ფანჯრები)' : 'Available Schedule (Consultation Slots)'}
            </h3>
            <span className="text-[11px] font-bold text-slate-500">
              {config.availableSlots.filter((s) => s.isAvailable).length}{' '}
              {isKa ? 'აქტიური ფანჯარა' : 'open slots'}
            </span>
          </div>

          {/* Add Slot Form */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end bg-white p-3.5 rounded-xl border border-slate-200">
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                {isKa ? 'კვირის დღე' : 'Weekday'}
              </label>
              <select
                value={newSlotDay}
                disabled={Boolean(newSlotDate)}
                onChange={(e) => setNewSlotDay(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 disabled:opacity-50"
              >
                {Object.keys(WEEKDAYS_EN).map((day) => (
                  <option key={day} value={day}>
                    {weekdayLabels[day]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                {isKa ? 'ან კონკრ. თარიღი' : 'Or Specific Date'}
              </label>
              <input
                type="date"
                value={newSlotDate}
                onChange={(e) => setNewSlotDate(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                {isKa ? 'დაწყება' : 'Start'}
              </label>
              <input
                type="time"
                value={newSlotStart}
                onChange={(e) => setNewSlotStart(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                {isKa ? 'დასრულება' : 'End'}
              </label>
              <input
                type="time"
                value={newSlotEnd}
                onChange={(e) => setNewSlotEnd(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                {isKa ? 'ფორმატი' : 'Format'}
              </label>
              <select
                value={newSlotMode}
                onChange={(e) => setNewSlotMode(e.target.value as 'online' | 'field' | 'both')}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
              >
                <option value="both">{isKa ? 'ონლაინ & ველზე' : 'Online & Field'}</option>
                <option value="online">{isKa ? 'მხოლოდ ონლაინ' : 'Online Only'}</option>
                <option value="field">{isKa ? 'ველზე ვიზიტი' : 'Field Visit'}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleAddSlot}
              className="py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus size={14} />
              <span>{isKa ? 'დამატება' : 'Add Slot'}</span>
            </button>
          </div>

          {/* Slots List */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {config.availableSlots.map((slot) => (
              <div
                key={slot.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                  slot.isAvailable
                    ? 'bg-white border-emerald-200'
                    : 'bg-slate-100 border-slate-200 opacity-70'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {slot.date
                      ? slot.date
                      : (slot.dayOfWeek ? weekdayLabels[slot.dayOfWeek] || slot.dayOfWeek : '')}{' '}
                    · {slot.startTime} – {slot.endTime}
                  </p>
                  <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                    {slot.mode === 'online'
                      ? (isKa ? 'ონლაინ კონსულტაცია' : 'Online')
                      : slot.mode === 'field'
                        ? (isKa ? 'ველზე გასვლა' : 'Field Visit')
                        : (isKa ? 'ონლაინ / ველზე' : 'Online or Field')}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleSlotAvailability(slot.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      slot.isAvailable
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {slot.isAvailable ? (isKa ? 'თავისუფალი' : 'Open') : (isKa ? 'დახურული' : 'Closed')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(slot.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                    title={isKa ? 'წაშლა' : 'Remove'}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
            {config.availableSlots.length === 0 && (
              <p className="text-xs text-slate-400 col-span-full text-center py-3">
                {isKa ? 'თავისუფალი საათები ჯერ არ არის დამატებული.' : 'No consultation time slots added yet.'}
              </p>
            )}
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSaveConfig}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Save size={15} />
            <span>{isSaving ? (isKa ? 'ინახება...' : 'Saving...') : (isKa ? 'გრაფიკის და ფასის შენახვა' : 'Save Schedule & Pricing')}</span>
          </button>
        </div>
      </div>

      {/* Incoming Consultation Requests */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Sparkles size={16} className="text-indigo-600" />
            {isKa ? `შემოსული კონსულტაციის ჯავშნები (${incomingBookings.length})` : `Incoming Consultation Bookings (${incomingBookings.length})`}
          </h3>
          {onNavigateCommunicator && (
            <button
              type="button"
              onClick={onNavigateCommunicator}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
            >
              <MessageSquare size={14} />
              <span>{isKa ? 'კომუნიკატორში ნახვა' : 'Open Communicator'}</span>
            </button>
          )}
        </div>

        {incomingBookings.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
            {isKa
              ? 'ჯერჯერობით შემოსული კონსულტაციის მოთხოვნები არ არის. გაააქტიურეთ გრაფიკი ზემოთ, რომ ფერმერებმა შეძლონ დაჯავშნა.'
              : 'No incoming consultation requests yet. Enable your schedule above so farmers can book sessions with you.'}
          </div>
        ) : (
          <div className="space-y-3">
            {incomingBookings.map((post) => {
              const booking = post.consultationData!;
              return (
                <div
                  key={post.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-slate-900">{booking.farmerName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          booking.status === 'confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : booking.status === 'declined'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {booking.status === 'confirmed'
                          ? (isKa ? 'დადასტურებული' : 'Confirmed')
                          : booking.status === 'declined'
                            ? (isKa ? 'უარყოფილი' : 'Declined')
                            : (isKa ? 'მოლოდინში' : 'Pending')}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {booking.isFree
                          ? (isKa ? 'უფასო' : 'FREE')
                          : `${booking.priceGel} ${booking.currency}`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 font-semibold">
                      📅 {booking.slotLabel || `${booking.date} ${booking.time}`} ·{' '}
                      {booking.mode === 'field' ? (isKa ? 'ველზე ვიზიტი' : 'Field Visit') : (isKa ? 'ონლაინ' : 'Online')}
                    </p>
                    <p className="text-xs text-slate-600">{booking.topic}</p>
                    {booking.locationGeo && (
                      <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                        <MapPin size={12} />
                        <span>
                          {booking.locationGeo.label ? `${booking.locationGeo.label} · ` : ''}
                          {booking.locationGeo.lat.toFixed(4)}, {booking.locationGeo.lng.toFixed(4)}
                        </span>
                      </p>
                    )}
                  </div>

                  {booking.status === 'pending' && onUpdatePost && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRespondBooking(post, 'confirmed')}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check size={14} />
                        <span>{isKa ? 'დადასტურება' : 'Confirm'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespondBooking(post, 'declined')}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <X size={14} />
                        <span>{isKa ? 'უარყოფა' : 'Decline'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* My Outgoing Bookings (if user also booked someone else) */}
      {myBookings.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-black text-slate-900">
            {isKa ? `ჩემი დაჯავშნილი კონსულტაციები (${myBookings.length})` : `My Booked Consultations (${myBookings.length})`}
          </h3>
          <div className="space-y-2.5">
            {myBookings.map((post) => {
              const b = post.consultationData!;
              return (
                <div key={post.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      {b.agronomistName} · {b.slotLabel}
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">{b.topic}</p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase shrink-0 ${
                      b.status === 'confirmed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : b.status === 'declined'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {b.status === 'confirmed'
                      ? (isKa ? 'დადასტურებული' : 'Confirmed')
                      : b.status === 'declined'
                        ? (isKa ? 'უარყოფილი' : 'Declined')
                        : (isKa ? 'მოლოდინში' : 'Pending')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default AgronomistConsultationManager;
