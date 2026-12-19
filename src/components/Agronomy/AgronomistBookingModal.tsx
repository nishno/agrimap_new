import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Search,
  Sparkles,
  Stethoscope,
  UserCheck,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  AgronomistConsultationSlot,
  ConsultationBookingData,
  ForumPost,
  User
} from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';

interface AgronomistBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  allUsers: User[];
  currentUser?: User | null;
  locationGeo: { lat: number; lng: number; label?: string };
  initialTopic?: string;
  onBookConsultation: (post: Partial<ForumPost>) => void;
  onNavigateCommunicator?: () => void;
}

const WEEKDAYS_KA: Record<string, string> = {
  Mon: 'ორშ',
  Tue: 'სამ',
  Wed: 'ოთხ',
  Thu: 'ხუთ',
  Fri: 'პარ',
  Sat: 'შაბ',
  Sun: 'კვი'
};

export const isRegisteredAgronomist = (u: User): boolean => {
  if (!u || u.isGuest || u.status === 'deleted' || u.status === 'blocked' || u.status === 'suspended') {
    return false;
  }
  if (u.agronomistConsultation?.enabled) return true;
  const roles = (u.roles || []).map((r) => String(r).toLowerCase());
  if (roles.some((r) => r.includes('agronom'))) return true;
  const profs = (u.professions || []).map((p) => String(p).toLowerCase());
  if (profs.some((p) => p.includes('agronom') || p.includes('აგრონომ'))) return true;
  const services = (u.servicesOffered || []).map((s) => String(s).toLowerCase());
  if (services.some((s) => s.includes('agronom') || s.includes('აგრონომ'))) return true;
  return false;
};

export const AgronomistBookingModal: React.FC<AgronomistBookingModalProps> = ({
  isOpen,
  onClose,
  allUsers,
  currentUser,
  locationGeo,
  initialTopic = '',
  onBookConsultation,
  onNavigateCommunicator
}) => {
  const { language } = useLanguage();
  const isKa = language === 'ka';

  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedAgronomistId, setSelectedAgronomistId] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [customDate, setCustomDate] = useState<string>(() => {
    const tomorrow = new Date(Date.now() + 86400000);
    return tomorrow.toISOString().split('T')[0];
  });
  const [customTime, setCustomTime] = useState<string>('11:00');
  const [consultMode, setConsultMode] = useState<'online' | 'field'>('online');
  const [topic, setTopic] = useState<string>(initialTopic);
  const [bookedSuccess, setBookedSuccess] = useState<string | null>(null);

  const agronomists = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return allUsers
      .filter((u) => isRegisteredAgronomist(u))
      .filter((u) => {
        const cfg = u.agronomistConsultation;
        const isFree = cfg ? cfg.isFree : true;
        if (priceFilter === 'free' && !isFree) return false;
        if (priceFilter === 'paid' && isFree) return false;
        if (!query) return true;
        const hay = [
          u.name,
          u.region || '',
          u.email || '',
          ...(cfg?.specialties || []),
          ...(u.professions || []),
          cfg?.bio || ''
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(query);
      })
      .sort((a, b) => {
        // Prioritize agronomists who actively configured schedule & slots
        const aReady = a.agronomistConsultation?.enabled ? 1 : 0;
        const bReady = b.agronomistConsultation?.enabled ? 1 : 0;
        return bReady - aReady;
      });
  }, [allUsers, priceFilter, searchText]);

  const selectedAgronomist = useMemo(
    () => agronomists.find((a) => a.id === selectedAgronomistId) || null,
    [agronomists, selectedAgronomistId]
  );

  if (!isOpen) return null;

  const formatSlotLabel = (slot: AgronomistConsultationSlot): string => {
    const dayStr = slot.date
      ? slot.date
      : slot.dayOfWeek
        ? (isKa ? WEEKDAYS_KA[slot.dayOfWeek] || slot.dayOfWeek : slot.dayOfWeek)
        : '';
    return `${dayStr} ${slot.startTime}–${slot.endTime}`.trim();
  };

  const handleConfirmBooking = () => {
    if (!selectedAgronomist) return;
    if (!currentUser || currentUser.isGuest) {
      toast.error(isKa ? 'კონსულტაციის ჩასანიშნად გაიარეთ ავტორიზაცია' : 'Please sign in to book a consultation');
      return;
    }

    const cfg = selectedAgronomist.agronomistConsultation;
    const isFree = cfg ? cfg.isFree : true;
    const priceGel = cfg && !cfg.isFree ? cfg.priceGel : 0;
    const currency = cfg?.currency || 'GEL';
    const openSlots = (cfg?.availableSlots || []).filter((s) => s.isAvailable);
    const chosenSlot = openSlots.find((s) => s.id === selectedSlotId);

    const slotLabel = chosenSlot
      ? formatSlotLabel(chosenSlot)
      : `${customDate} ${customTime}`;
    const bookingTopic =
      topic.trim() ||
      (isKa
        ? `აგრო-კონსულტაცია ლოკაციაზე (${locationGeo.lat.toFixed(4)}, ${locationGeo.lng.toFixed(4)})`
        : `Agronomy consultation for parcel (${locationGeo.lat.toFixed(4)}, ${locationGeo.lng.toFixed(4)})`);

    const consultationData: ConsultationBookingData = {
      agronomistId: selectedAgronomist.id,
      agronomistName: selectedAgronomist.name,
      farmerId: currentUser.id,
      farmerName: currentUser.name || currentUser.email,
      slotId: chosenSlot?.id,
      slotLabel,
      date: chosenSlot?.date || customDate,
      time: chosenSlot ? `${chosenSlot.startTime}-${chosenSlot.endTime}` : customTime,
      isFree,
      priceGel,
      currency,
      mode: consultMode,
      topic: bookingTopic,
      locationGeo,
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    const feeLabel = isFree
      ? (isKa ? 'უფასო' : 'Free')
      : `${priceGel} ${currency}`;

    onBookConsultation({
      title: isKa
        ? `კონსულტაციის ჯავშანი: ${selectedAgronomist.name} (${feeLabel})`
        : `Consultation Booking: ${selectedAgronomist.name} (${feeLabel})`,
      content: isKa
        ? `📅 კონსულტაციის მოთხოვნა აგრონომთან (${selectedAgronomist.name})\n• დრო: ${slotLabel}\n• ფორმატი: ${consultMode === 'field' ? 'ველზე ვიზიტი' : 'ონლაინ'}\n• ტარიფი: ${feeLabel}\n• 📍 ლოკაცია: ${locationGeo.lat.toFixed(5)}, ${locationGeo.lng.toFixed(5)}${locationGeo.label ? ` (${locationGeo.label})` : ''}\n• თემა: ${bookingTopic}`
        : `📅 Agronomist Consultation Request (${selectedAgronomist.name})\n• Time: ${slotLabel}\n• Format: ${consultMode === 'field' ? 'Field Visit' : 'Online'}\n• Fee: ${feeLabel}\n• 📍 Location: ${locationGeo.lat.toFixed(5)}, ${locationGeo.lng.toFixed(5)}${locationGeo.label ? ` (${locationGeo.label})` : ''}\n• Topic: ${bookingTopic}`,
      hubType: 'global',
      isDirectMessage: true,
      recipientId: selectedAgronomist.id,
      recipientName: selectedAgronomist.name,
      participantIds: [currentUser.id, selectedAgronomist.id],
      ticketType: 'consultation',
      ticketStatus: 'pending',
      locationGeo,
      consultationData
    });

    setBookedSuccess(selectedAgronomist.name);
    toast.success(
      isKa
        ? `კონსულტაციის მოთხოვნა გაიგზავნა აგრონომთან: ${selectedAgronomist.name}`
        : `Consultation request sent to ${selectedAgronomist.name}`
    );
  };

  return (
    <div
      className="fixed inset-0 z-[7000] flex items-center justify-center p-3 sm:p-5 bg-slate-900/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Stethoscope size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                {isKa ? 'პროფესიონალი აგრონომების კონსულტაცია' : 'Book a Registered Agronomist'}
              </h3>
              <p className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                <MapPin size={12} className="text-emerald-600 shrink-0" />
                <span>
                  {isKa ? 'მიბმული ლოკაცია:' : 'Attached GPS:'}{' '}
                  {locationGeo.lat.toFixed(4)}, {locationGeo.lng.toFixed(4)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-200/70 text-slate-500 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {bookedSuccess ? (
            <div className="py-8 px-4 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 size={30} />
              </div>
              <div>
                <h4 className="text-base font-black text-slate-900">
                  {isKa ? 'კონსულტაცია წარმატებით ჩაინიშნა!' : 'Consultation Request Sent!'}
                </h4>
                <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto">
                  {isKa
                    ? `თქვენი მოთხოვნა და რუკის ლოკაცია გადაეგზავნა აგრონომს (${bookedSuccess}). დასტურსა და მიმოწერას კომუნიკატორში ნახავთ.`
                    : `Your booking and map coordinates were sent to ${bookedSuccess}. Track confirmation and chat inside Communicator.`}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-2">
                {onNavigateCommunicator && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateCommunicator();
                    }}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {isKa ? 'კომუნიკატორში გადასვლა' : 'Open Communicator'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBookedSuccess(null);
                    setSelectedAgronomistId(null);
                    onClose();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {isKa ? 'დახურვა' : 'Close'}
                </button>
              </div>
            </div>
          ) : selectedAgronomist ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setSelectedAgronomistId(null);
                  setSelectedSlotId('');
                }}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
              >
                ← {isKa ? 'ყველა აგრონომზე დაბრუნება' : 'Back to Agronomists List'}
              </button>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-black text-slate-900">{selectedAgronomist.name}</h4>
                  <p className="text-xs text-slate-500">
                    {selectedAgronomist.region || (isKa ? 'საქართველო' : 'Georgia')} ·{' '}
                    {selectedAgronomist.agronomistConsultation?.sessionDurationMinutes || 45}{' '}
                    {isKa ? 'წთ' : 'min'}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-xl text-xs font-black ${
                    selectedAgronomist.agronomistConsultation &&
                    !selectedAgronomist.agronomistConsultation.isFree
                      ? 'bg-indigo-600 text-white'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {selectedAgronomist.agronomistConsultation &&
                  !selectedAgronomist.agronomistConsultation.isFree
                    ? `${selectedAgronomist.agronomistConsultation.priceGel} ${selectedAgronomist.agronomistConsultation.currency}`
                    : (isKa ? 'უფასო კონსულტაცია' : 'FREE Consultation')}
                </span>
              </div>

              {/* Available Slots Picker */}
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <Calendar size={14} className="text-indigo-600" />
                  {isKa ? 'აირჩიეთ თავისუფალი დროის ფანჯარა:' : 'Select an Available Time Slot:'}
                </label>

                {(selectedAgronomist.agronomistConsultation?.availableSlots || []).filter((s) => s.isAvailable).length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(selectedAgronomist.agronomistConsultation?.availableSlots || [])
                      .filter((s) => s.isAvailable)
                      .map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setSelectedSlotId(slot.id)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            selectedSlotId === slot.id
                              ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-200'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <p className="text-xs font-bold text-slate-900">{formatSlotLabel(slot)}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {slot.mode === 'online'
                              ? (isKa ? 'ონლაინ' : 'Online')
                              : slot.mode === 'field'
                                ? (isKa ? 'ველზე ვიზიტი' : 'Field Visit')
                                : (isKa ? 'ონლაინ ან ველზე' : 'Online or Field')}
                          </p>
                        </button>
                      ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    {isKa
                      ? 'აგრონომს ფიქსირებული ფანჯრები ჯერ არ აქვს მითითებული — მიუთითეთ სასურველი თარიღი და საათი ქვემოთ.'
                      : 'This agronomist has no preset slots yet — propose your preferred date and time below.'}
                  </p>
                )}

                {/* Preferred Custom Date/Time */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      {isKa ? 'თარიღი' : 'Date'}
                    </label>
                    <input
                      type="date"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      {isKa ? 'საათი' : 'Time'}
                    </label>
                    <input
                      type="time"
                      value={customTime}
                      onChange={(e) => setCustomTime(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                      {isKa ? 'ფორმატი' : 'Mode'}
                    </label>
                    <select
                      value={consultMode}
                      onChange={(e) => setConsultMode(e.target.value as 'online' | 'field')}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                    >
                      <option value="online">{isKa ? 'ონლაინ ზარი / ჩატი' : 'Online Call / Chat'}</option>
                      <option value="field">{isKa ? 'ველზე გასვლა' : 'On-Site Field Visit'}</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-slate-700 block mb-1.5">
                  {isKa ? 'კითხვა / ნაკვეთის აღწერა:' : 'Consultation Topic / Land Details:'}
                </label>
                <textarea
                  rows={3}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={
                    isKa
                      ? 'მაგ: არ მაქვს ნიადაგის ანალიზი, მაინტერესებს მოცვის ან თხილის გაშენება ამ ნაკვეთზე...'
                      : 'e.g. No soil lab test yet, evaluating blueberry vs hazelnut for this parcel...'
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedAgronomistId(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {isKa ? 'უკან' : 'Back'}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBooking}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider cursor-pointer shadow-sm"
                >
                  {isKa ? 'კონსულტაციის ჩანიშვნა' : 'Confirm Consultation Booking'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Search & Filter Bar */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={isKa ? 'მოძებნეთ აგრონომი, რეგიონი ან კულტურა...' : 'Search agronomist, region, or crop...'}
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-emerald-500"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
                  {[
                    { id: 'all', label: isKa ? 'ყველა' : 'All' },
                    { id: 'free', label: isKa ? 'უფასო' : 'Free' },
                    { id: 'paid', label: isKa ? 'ფასიანი' : 'Paid' }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPriceFilter(tab.id as any)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        priceFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Agronomist Cards */}
              {agronomists.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-2">
                  <UserCheck size={28} className="mx-auto text-slate-300" />
                  <p className="text-xs font-bold text-slate-700">
                    {isKa
                      ? 'ამ ფილტრით დარეგისტრირებული აგრონომი ვერ მოიძებნა.'
                      : 'No registered agronomists match this filter.'}
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                    {isKa
                      ? 'აგრონომებს შეუძლიათ თავიანთ სამუშაო გარემოში (აგრონომია → კონსულტაციები & გრაფიკი ან პროფილი) გაააქტიურონ უფასო/ფასიანი კონსულტაციები.'
                      : 'Agronomists can activate Free or Paid consultations and open slots inside Agronomy → Consultations or Profile.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {agronomists.map((agro) => {
                    const cfg = agro.agronomistConsultation;
                    const isFree = cfg ? cfg.isFree : true;
                    const openSlots = (cfg?.availableSlots || []).filter((s) => s.isAvailable);
                    const specs = (cfg?.specialties && cfg.specialties.length > 0
                      ? cfg.specialties
                      : agro.professions || []
                    ).slice(0, 3);

                    return (
                      <div
                        key={agro.id}
                        className="p-4 rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 hover:shadow-sm transition-all flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="text-sm font-black text-slate-900 truncate">{agro.name}</h4>
                              <p className="text-[11px] text-slate-500 truncate">
                                {agro.region || (isKa ? 'საქართველო' : 'Georgia')}
                                {agro.companyName ? ` · ${agro.companyName}` : ''}
                              </p>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                                isFree
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                              }`}
                            >
                              {isFree
                                ? (isKa ? 'უფასო' : 'FREE')
                                : `${cfg?.priceGel || 0} ${cfg?.currency || 'GEL'}`}
                            </span>
                          </div>

                          {cfg?.bio && (
                            <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{cfg.bio}</p>
                          )}

                          {specs.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {specs.map((s) => (
                                <span
                                  key={s}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
                            <Clock size={12} className="text-emerald-600 shrink-0" />
                            <span>
                              {openSlots.length > 0
                                ? (isKa
                                    ? `${openSlots.length} თავისუფალი ფანჯარა (${formatSlotLabel(openSlots[0])})`
                                    : `${openSlots.length} open slots (${formatSlotLabel(openSlots[0])})`)
                                : (isKa ? 'შეთანხმებით · მოქნილი გრაფიკი' : 'Flexible schedule by request')}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAgronomistId(agro.id);
                            if (openSlots[0]) setSelectedSlotId(openSlots[0].id);
                          }}
                          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles size={13} />
                          <span>{isKa ? 'კონსულტაციის ჩანიშვნა' : 'Book Consultation'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AgronomistBookingModal;
