import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User, Organization, Membership, OrganizationType, AgricultureType } from '../types';
import { XIcon, BuildingStorefrontIcon, TrashIcon, PauseIcon, PlayIcon } from './Icons';
import { toast } from 'sonner';
import { useLanguage } from '../contexts/LanguageContext';

export interface SelectedCropWithVarieties {
    name: string;
    varieties: string[];
}

export interface CreateOrganizationModalProps {
    isOpen: boolean;
    onClose: () => void;
    user?: User | null;
    organizations?: Organization[];
    memberships?: Membership[];
    onAddOrg?: (org: Organization, mem: Membership, selectedCrops?: SelectedCropWithVarieties[]) => void;
    onDeleteOrganization?: (id: string, name: string, skipConfirm?: boolean) => Promise<void> | void;
    onToggleCancelOrg?: (orgId: string, isCancelled: boolean) => void;
    onSwitchOrg?: (orgId: string) => void;
    onUpdateUser?: (user: User) => void;
    onStartMapRegistration?: (data: {
        name: string;
        taxNumber?: string;
        phone?: string;
        type?: OrganizationType;
        agricultureType?: AgricultureType;
        region?: string;
        area?: number;
        areaHa?: number;
        role?: string;
        isDiscoverable?: boolean;
        crops?: string[];
        selectedCrops?: SelectedCropWithVarieties[];
    }) => void;
}

const getDefaultCultures = (isKa: boolean): string[] => [
    'Apple',
    'Lemons',
    isKa ? 'მოცვი' : 'Blueberries',
    'Strawberries',
    'Peaches',
    'Grapes',
    'Hazelnuts',
    'Walnuts',
    'Cherries',
    'Raspberries',
    'Blackberries',
];

export const CreateOrganizationModal: React.FC<CreateOrganizationModalProps> = ({
    isOpen,
    onClose,
    user,
    organizations = [],
    memberships = [],
    onAddOrg,
    onDeleteOrganization,
    onToggleCancelOrg,
    onSwitchOrg,
    onUpdateUser,
    onStartMapRegistration
}) => {
    const { language } = useLanguage();
    const isKa = language === 'ka';
    const [activeTab, setActiveTab] = useState<'register' | 'manage'>('register');
    const [confirmDeleteOrgId, setConfirmDeleteOrgId] = useState<string | null>(null);
    const [deletingOrgId, setDeletingOrgId] = useState<string | null>(null);

    const managedOrganizations = useMemo(() => {
        if (!organizations || organizations.length === 0) return [];
        if (!user?.id || user.id === 'root-system' || user.id === 'guest-planner' || (user.roles || []).includes('Admin')) {
            return organizations;
        }
        const memberOrgIds = new Set(
            memberships
                .filter(m => m.userId === user.id)
                .map(m => m.organizationId)
        );
        const owned = organizations.filter(
            o => o.createdBy === user.id || memberOrgIds.has(o.id)
        );
        return owned.length > 0 ? owned : organizations;
    }, [organizations, memberships, user]);
    const effectiveUser: User = user || ({
        id: 'guest-planner',
        name: isKa ? 'ფერმერი / დამგეგმავი' : 'Field Planner',
        email: '',
        roles: ['Founder']
    } as unknown as User);

    const [name, setName] = useState('');
    const [taxNumber, setTaxNumber] = useState('');
    const [type, setType] = useState<OrganizationType>('LTD');
    const [agricultureType, setAgricultureType] = useState<AgricultureType>('General');
    const [region, setRegion] = useState(effectiveUser.region || 'Kakheti');
    const [phone, setPhone] = useState(effectiveUser.phone || '');
    const [area, setArea] = useState('5');

    const [customCultures, setCustomCultures] = useState<string[]>([]);
    const [selectedCrops, setSelectedCrops] = useState<SelectedCropWithVarieties[]>([]);
    const [activeCropForVariety, setActiveCropForVariety] = useState<string>('');

    const [isAddingCulture, setIsAddingCulture] = useState(false);
    const [customCultureInput, setCustomCultureInput] = useState('');
    const [varietyInput, setVarietyInput] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const cultureInputRef = useRef<HTMLInputElement>(null);
    const varietyInputRef = useRef<HTMLInputElement>(null);

    const defaultCultures = getDefaultCultures(isKa);
    const allCultureOptions = Array.from(new Set([...defaultCultures, ...customCultures]));

    useEffect(() => {
        if (isOpen) {
            setRegion(prev => prev || effectiveUser.region || 'Kakheti');
            setPhone(prev => prev || effectiveUser.phone || '');
            setConfirmDeleteOrgId(null);
        } else {
            setActiveTab('register');
            setConfirmDeleteOrgId(null);
        }
    }, [isOpen, effectiveUser.region, effectiveUser.phone]);

    const handleCancelToggleOrg = (org: Organization) => {
        const isCurrentlyCancelled =
            org.status === 'cancelled' ||
            org.status === 'paused' ||
            org.status === 'inactive' ||
            Boolean((org as any).isPaused);
        const nextCancelled = !isCurrentlyCancelled;
        if (onToggleCancelOrg) {
            onToggleCancelOrg(org.id, nextCancelled);
        } else {
            window.dispatchEvent(
                new CustomEvent('agrimap_toggle_cancel_org', {
                    detail: { orgId: org.id, isCancelled: nextCancelled }
                })
            );
        }
    };

    const handleConfirmDeleteCompany = async (org: Organization) => {
        setDeletingOrgId(org.id);
        try {
            if (onDeleteOrganization) {
                await onDeleteOrganization(org.id, org.name, true);
            } else {
                window.dispatchEvent(
                    new CustomEvent('agrimap_delete_org', {
                        detail: { id: org.id, name: org.name }
                    })
                );
            }
            setConfirmDeleteOrgId(null);
        } finally {
            setDeletingOrgId(null);
        }
    };

    useEffect(() => {
        if (isAddingCulture && cultureInputRef.current) {
            cultureInputRef.current.focus();
        }
    }, [isAddingCulture]);

    useEffect(() => {
        if (selectedCrops.length === 0) {
            setActiveCropForVariety('');
        } else if (!selectedCrops.some(c => c.name === activeCropForVariety)) {
            setActiveCropForVariety(selectedCrops[selectedCrops.length - 1].name);
        }
    }, [selectedCrops, activeCropForVariety]);

    if (!isOpen) return null;

    const resetForm = () => {
        setName('');
        setTaxNumber('');
        setType('LTD');
        setAgricultureType('General');
        setRegion(effectiveUser.region || 'Kakheti');
        setPhone(effectiveUser.phone || '');
        setArea('5');
        setSelectedCrops([]);
        setActiveCropForVariety('');
        setIsAddingCulture(false);
        setCustomCultureInput('');
        setVarietyInput('');
    };

    const toggleCulture = (cultureName: string) => {
        const exists = selectedCrops.some(c => c.name.toLowerCase() === cultureName.toLowerCase());
        if (exists) {
            setSelectedCrops(prev => prev.filter(c => c.name.toLowerCase() !== cultureName.toLowerCase()));
        } else {
            setSelectedCrops(prev => [...prev, { name: cultureName, varieties: [] }]);
            setActiveCropForVariety(cultureName);
        }
    };

    const handleAddCustomCulture = () => {
        const trimmed = customCultureInput.trim();
        if (!trimmed) {
            cultureInputRef.current?.focus();
            return;
        }
        const alreadyInOptions = allCultureOptions.some(c => c.toLowerCase() === trimmed.toLowerCase());
        if (!alreadyInOptions) {
            setCustomCultures(prev => [...prev, trimmed]);
        }
        const existingCrop = selectedCrops.find(c => c.name.toLowerCase() === trimmed.toLowerCase());
        if (!existingCrop) {
            setSelectedCrops(prev => [...prev, { name: trimmed, varieties: [] }]);
        }
        setActiveCropForVariety(existingCrop ? existingCrop.name : trimmed);
        setCustomCultureInput('');
        setIsAddingCulture(false);
        toast.success(isKa ? `კულტურა "${trimmed}" დაემატა` : `Culture "${trimmed}" added`);
    };

    const handleAddVariety = () => {
        const trimmed = varietyInput.trim();
        if (!trimmed) {
            varietyInputRef.current?.focus();
            return;
        }

        if (selectedCrops.length === 0) {
            toast.error(
                isKa
                    ? 'ჯიშის დასამატებლად ჯერ აირჩიეთ ან დაამატეთ კულტურა.'
                    : 'Please select or add a culture first before adding a variety.'
            );
            return;
        }

        const targetCropName = activeCropForVariety || selectedCrops[selectedCrops.length - 1].name;
        const targetCrop = selectedCrops.find(c => c.name === targetCropName);
        if (!targetCrop) return;

        if (targetCrop.varieties.some(v => v.toLowerCase() === trimmed.toLowerCase())) {
            toast.info(isKa ? 'ეს ჯიში უკვე დამატებულია' : 'This variety is already added');
            setVarietyInput('');
            return;
        }

        setSelectedCrops(prev =>
            prev.map(c =>
                c.name === targetCropName
                    ? { ...c, varieties: [...c.varieties, trimmed] }
                    : c
            )
        );
        setVarietyInput('');
        varietyInputRef.current?.focus();
    };

    const handleRemoveVariety = (cropName: string, varietyToRemove: string) => {
        setSelectedCrops(prev =>
            prev.map(c =>
                c.name === cropName
                    ? { ...c, varieties: c.varieties.filter(v => v !== varietyToRemove) }
                    : c
            )
        );
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) {
            toast.error(isKa ? 'გთხოვთ შეიყვანოთ კომპანიის ოფიციალური სახელი.' : 'Please enter a legal company name.');
            return;
        }

        if (taxNumber.trim() && organizations.some(o => o.taxNumber && o.taxNumber === taxNumber.trim())) {
            toast.error(
                isKa
                    ? 'ამ საიდენტიფიკაციო კოდით კომპანია უკვე დარეგისტრირებულია.'
                    : 'A company with this tax number is already registered.'
            );
            return;
        }

        setIsSubmitting(true);
        try {
            const cropNames = selectedCrops.map(c => c.name);
            const orgId = `org-${Date.now()}`;
            const newOrg: Organization = {
                id: orgId,
                uniqueId: `Comp-${Math.floor(1000 + Math.random() * 9000)}`,
                name: name.trim(),
                legalName: name.trim(),
                registrationNumber: taxNumber.trim(),
                taxNumber: taxNumber.trim(),
                type,
                agricultureType,
                region: region.trim(),
                areaHa: Number(area) || 0,
                phoneNumber: phone.trim() || effectiveUser.phone || '',
                email: effectiveUser.email || '',
                isDiscoverable: true,
                status: 'active',
                createdAt: new Date().toISOString(),
                createdBy: effectiveUser.id || 'owner',
                subscriptionStatus: 'Trial',
                trial_start_date: new Date().toISOString(),
                trialExpiry: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
                isPaid: false,
                tier: 'Free',
                country: 'Georgia',
                crops: cropNames,
                plantationCrops: cropNames
            };

            const newMem: Membership = {
                id: `${effectiveUser.id || 'user'}_${orgId}`,
                userId: effectiveUser.id || 'owner',
                organizationId: orgId,
                role: 'Founder',
                status: 'active',
                joinedAt: new Date().toISOString(),
                permissionLevel: 'admin'
            };

            if (onAddOrg) {
                await onAddOrg(newOrg, newMem, selectedCrops);
            }

            if (onSwitchOrg) {
                onSwitchOrg(orgId);
            }

            if (onUpdateUser && user) {
                onUpdateUser({
                    ...user,
                    primaryGoal: 'MANAGE_COMPANY',
                    isGuest: false,
                    roles: (user.roles || []).includes('Founder') ? user.roles : [...(user.roles || []), 'Founder']
                });
            }

            toast.success(
                isKa
                    ? `კომპანია "${newOrg.name}" წარმატებით დარეგისტრირდა!`
                    : `Organization "${newOrg.name}" created successfully!`
            );
            resetForm();
            onClose();
        } catch (err: any) {
            console.error('Create organization failed:', err);
            toast.error(
                isKa
                    ? 'რეგისტრაცია ვერ მოხერხდა: ' + (err?.message || 'შეცდომა')
                    : 'Failed to create organization: ' + (err?.message || 'Unknown error')
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDrawOnMap = () => {
        if (!name.trim()) {
            toast.error(isKa ? 'გთხოვთ შეიყვანოთ კომპანიის სახელი' : 'Please enter company name');
            return;
        }
        const cropNames = selectedCrops.map(c => c.name);
        onStartMapRegistration?.({
            name: name.trim(),
            taxNumber: taxNumber.trim(),
            phone: phone.trim() || effectiveUser.phone || '',
            type,
            agricultureType,
            region: region.trim(),
            area: Number(area) || undefined,
            areaHa: Number(area) || 0,
            role: 'Founder',
            isDiscoverable: true,
            crops: cropNames,
            selectedCrops
        });
        onClose();
    };

    return (
        <div
            className="fixed inset-0 bg-black/60 z-[6500] flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={onClose}
        >
            <div
                className="bg-white rounded-[2rem] shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh] border border-slate-100"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-6 sm:px-7 py-5 border-b border-slate-200/80 bg-white flex justify-between items-center">
                    <div className="flex items-center gap-3.5">
                        <div className="w-11 h-11 bg-[#ebf5ee] text-[#1f5c3a] rounded-2xl flex items-center justify-center shrink-0">
                            <BuildingStorefrontIcon size={22} />
                        </div>
                        <div>
                            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight leading-snug">
                                {isKa ? 'კომპანიის რეგისტრაცია' : 'Company Registration'}
                            </h2>
                            <p className="text-xs font-medium text-slate-500 mt-0.5">
                                {isKa ? 'აგრო საწარმოს პროფილი და რეგისტრაცია' : 'Agro enterprise profile & registration'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                        aria-label={isKa ? 'დახურვა' : 'Close'}
                    >
                        <XIcon className="h-5 w-5 text-slate-400 hover:text-slate-600" />
                    </button>
                </div>

                {/* Mode Switcher: Register New vs Manage / Cancel / Delete Registered Companies */}
                {managedOrganizations.length > 0 && (
                    <div className="px-6 sm:px-7 py-2.5 bg-slate-50/80 border-b border-slate-200/70 flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setActiveTab('register')}
                            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                activeTab === 'register'
                                    ? 'bg-[#1f5c3a] text-white shadow-sm'
                                    : 'bg-white text-slate-600 border border-slate-200 hover:border-emerald-300'
                            }`}
                        >
                            {isKa ? '+ ახალი კომპანია' : '+ Register New'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('manage')}
                            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                                activeTab === 'manage'
                                    ? 'bg-[#1f5c3a] text-white shadow-sm'
                                    : 'bg-white text-slate-600 border border-slate-200 hover:border-emerald-300'
                            }`}
                        >
                            <span>{isKa ? 'რეგისტრირებული კომპანიები' : 'Registered Companies'}</span>
                            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                                activeTab === 'manage' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
                            }`}>
                                {managedOrganizations.length}
                            </span>
                        </button>
                    </div>
                )}

                {activeTab === 'manage' && managedOrganizations.length > 0 ? (
                    <div className="px-6 sm:px-7 py-5 space-y-3 flex-grow overflow-y-auto custom-scrollbar">
                        <p className="text-[11px] font-medium text-slate-500">
                            {isKa
                                ? 'აქ შეგიძლიათ რეგისტრირებული კომპანიის გაუქმება/შეჩერება, აღდგენა ან სამუდამოდ წაშლა.'
                                : 'Manage your registered companies below: cancel/deactivate, reactivate, or permanently delete.'}
                        </p>

                        <div className="space-y-2.5">
                            {managedOrganizations.map(org => {
                                const isCancelled =
                                    org.status === 'cancelled' ||
                                    org.status === 'paused' ||
                                    org.status === 'inactive' ||
                                    Boolean((org as any).isPaused);
                                const isConfirmingDelete = confirmDeleteOrgId === org.id;

                                return (
                                    <div
                                        key={org.id}
                                        className={`p-3.5 rounded-2xl border transition-all ${
                                            isCancelled
                                                ? 'bg-amber-50/40 border-amber-200/80'
                                                : 'bg-white border-slate-200/90 hover:border-emerald-300'
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h4 className="text-sm font-bold text-slate-900 truncate">
                                                        {org.name}
                                                    </h4>
                                                    <span
                                                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                                                            isCancelled
                                                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        }`}
                                                    >
                                                        {isCancelled
                                                            ? isKa
                                                                ? 'გაუქმებულია'
                                                                : 'Cancelled'
                                                            : isKa
                                                                ? 'აქტიური'
                                                                : 'Active'}
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                                    {[org.type || 'LTD', org.region, org.areaHa ? `${org.areaHa} ha` : null, org.taxNumber ? `ID: ${org.taxNumber}` : null]
                                                        .filter(Boolean)
                                                        .join(' • ')}
                                                </p>
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => handleCancelToggleOrg(org)}
                                                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                                                        isCancelled
                                                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                                                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                                    }`}
                                                    title={
                                                        isCancelled
                                                            ? isKa
                                                                ? 'კომპანიის აღდგენა'
                                                                : 'Reactivate Company'
                                                            : isKa
                                                                ? 'კომპანიის გაუქმება / შეჩერება'
                                                                : 'Cancel / Deactivate Company'
                                                    }
                                                >
                                                    {isCancelled ? (
                                                        <PlayIcon className="w-3 h-3 text-emerald-600" />
                                                    ) : (
                                                        <PauseIcon className="w-3 h-3 text-amber-600" />
                                                    )}
                                                    <span>
                                                        {isCancelled
                                                            ? isKa
                                                                ? 'აღდგენა'
                                                                : 'Restore'
                                                            : isKa
                                                                ? 'გაუქმება'
                                                                : 'Cancel'}
                                                    </span>
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteOrgId(isConfirmingDelete ? null : org.id)}
                                                    className="px-2.5 py-1.5 bg-red-50 hover:bg-red-600 text-red-600 hover:text-white border border-red-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                                                    title={isKa ? 'კომპანიის წაშლა' : 'Delete Company'}
                                                >
                                                    <TrashIcon className="w-3 h-3" />
                                                    <span>{isKa ? 'წაშლა' : 'Delete'}</span>
                                                </button>
                                            </div>
                                        </div>

                                        {isConfirmingDelete && (
                                            <div className="mt-3 pt-2.5 border-t border-red-100 flex flex-wrap items-center justify-between gap-2 bg-red-50/70 -mx-1 px-3 py-2 rounded-xl">
                                                <span className="text-[11px] font-bold text-red-800">
                                                    {isKa
                                                        ? `ნამდვილად წავშალოთ "${org.name}" სამუდამოდ?`
                                                        : `Permanently delete "${org.name}"?`}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteOrgId(null)}
                                                        className="px-2.5 py-1 bg-white border border-slate-200 text-slate-600 rounded-lg text-[11px] font-bold hover:bg-slate-50 cursor-pointer"
                                                    >
                                                        {isKa ? 'არა' : 'No'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={deletingOrgId === org.id}
                                                        onClick={() => handleConfirmDeleteCompany(org)}
                                                        className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                                    >
                                                        {deletingOrgId === org.id
                                                            ? isKa
                                                                ? 'იშლება...'
                                                                : 'Deleting...'
                                                            : isKa
                                                                ? 'დიახ, წაშლა'
                                                                : 'Yes, Delete'}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex justify-between items-center">
                            <button
                                type="button"
                                onClick={() => setActiveTab('register')}
                                className="px-4 py-2 bg-[#e8f8ee] hover:bg-[#d7f3e2] text-[#146c43] border border-[#6ee7b7] rounded-xl text-xs font-bold cursor-pointer"
                            >
                                {isKa ? '+ ახალი კომპანიის რეგისტრაცია' : '+ Register New Company'}
                            </button>
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer"
                            >
                                {isKa ? 'დახურვა' : 'Close'}
                            </button>
                        </div>
                    </div>
                ) : (
                /* Body */
                <form onSubmit={handleSubmit} className="px-6 sm:px-7 py-5 space-y-4 flex-grow overflow-y-auto custom-scrollbar">
                    {/* Row 1 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                                {isKa ? 'კომპანიის ოფიციალური სახელი *' : 'Official Company Name *'}
                            </label>
                            <input
                                required
                                value={name}
                                onChange={e => setName(e.target.value)}
                                placeholder={isKa ? 'მაგ. ალაზნის აგრო შპს' : 'e.g. Alazani Agro LLC'}
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/25 transition-all"
                                autoFocus
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                                {isKa ? 'საიდენტიფიკაციო კოდი / საგადასახადო ID' : 'Identification Code / Tax ID'}
                            </label>
                            <input
                                value={taxNumber}
                                onChange={e => setTaxNumber(e.target.value)}
                                placeholder="e.g. 405123456"
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/25 font-mono transition-all"
                            />
                        </div>
                    </div>

                    {/* Row 2 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                                {isKa ? 'სამართლებრივი ფორმა' : 'Legal Form'}
                            </label>
                            <select
                                value={type}
                                onChange={e => setType(e.target.value as OrganizationType)}
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/25 transition-all"
                            >
                                <option value="LTD">{isKa ? 'შპს (შპს)' : 'LTD (LLC)'}</option>
                                <option value="Cooperative">{isKa ? 'კოოპერატივი' : 'Cooperative'}</option>
                                <option value="Individual Entrepreneur">{isKa ? 'ინდ. მეწარმე' : 'Individual Entrepreneur'}</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                                {isKa ? 'ძირითადი სასოფლო-სამეურნეო პროფილი' : 'Primary Agricultural Profile'}
                            </label>
                            <select
                                value={agricultureType}
                                onChange={e => setAgricultureType(e.target.value as AgricultureType)}
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/25 transition-all"
                            >
                                <option value="General">{isKa ? 'ზოგადი მეურნეობა' : 'General Agriculture'}</option>
                                <option value="Vineyard">{isKa ? 'ვენახი და მევენახეობა' : 'Vineyard & Viticulture'}</option>
                                <option value="Orchard">{isKa ? 'ხილის ბაღი / პლანტაცია' : 'Orchard & Fruits'}</option>
                                <option value="Greenhouse">{isKa ? 'სასათბურე მეურნეობა' : 'Greenhouse Complex'}</option>
                                <option value="Livestock">{isKa ? 'მეცხოველეობა' : 'Livestock / Animal Farming'}</option>
                            </select>
                        </div>
                    </div>

                    {/* Row 3 */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                                {isKa ? 'რეგიონი' : 'Region'}
                            </label>
                            <input
                                value={region}
                                onChange={e => setRegion(e.target.value)}
                                placeholder={isKa ? 'მაგ. გურია, კახეთი' : 'e.g. Guria, Kakheti'}
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/25 transition-all"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                                {isKa ? 'ფართობი (ჰექტარი)' : 'Area (Hectares)'}
                            </label>
                            <input
                                type="number"
                                step="0.1"
                                value={area}
                                onChange={e => setArea(e.target.value)}
                                placeholder="5"
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/25 transition-all"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold text-slate-500 block mb-1.5">
                                {isKa ? 'საკონტაქტო ტელეფონი' : 'Contact Phone'}
                            </label>
                            <input
                                value={phone}
                                onChange={e => setPhone(e.target.value)}
                                placeholder="+995 5..."
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/25 transition-all"
                            />
                        </div>
                    </div>

                    {/* Plantation Cultures & Varieties Panel */}
                    <div className="p-4 bg-[#f0fbf4] border border-emerald-200/80 rounded-2xl space-y-3">
                        <div>
                            <label className="text-xs font-bold text-[#1f6e3f] block">
                                {isKa ? 'პლანტაციის კულტურები (მრავალჯერადი)' : 'Plantation Cultures (Multi-Select)'}
                            </label>
                            <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                                {isKa
                                    ? 'აირჩიეთ ერთი ან რამდენიმე კულტურა (მაგ. ვაშლი და ლიმონი, მოცვი და მარწყვი). თუ ახლა დაგავიწყდათ, შეგიძლიათ მარტივად შეცვალოთ ან დაამატოთ მოსავალი ნებისმიერ დროს Map Planner-ში კომპანიის ქვეშ!'
                                    : 'Choose one or multiple cultures (e.g. Apple & Lemons, Blueberry & Strawberry). You can also add custom cultures and varieties anytime in the Map Planner under your company!'}
                            </p>
                        </div>

                        {/* Culture Quick-Toggle Buttons + Dedicated "+ Culture" Button */}
                        <div className="flex flex-wrap gap-2">
                            {allCultureOptions.map(c => {
                                const isSelected = selectedCrops.some(sc => sc.name.toLowerCase() === c.toLowerCase());
                                return (
                                    <button
                                        key={c}
                                        type="button"
                                        onClick={() => toggleCulture(c)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                                            isSelected
                                                ? 'bg-[#1f5c3a] text-white border-[#1f5c3a] shadow-sm'
                                                : 'bg-white text-slate-800 border-slate-200/90 hover:border-emerald-400 hover:bg-emerald-50/40'
                                        }`}
                                    >
                                        {isSelected ? '✓ ' : '+ '}
                                        {c}
                                    </button>
                                );
                            })}

                            {/* Dedicated Add Culture Button (+ Culture) */}
                            <button
                                type="button"
                                onClick={() => setIsAddingCulture(prev => !prev)}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border-2 border-dashed transition-all cursor-pointer flex items-center gap-1 ${
                                    isAddingCulture
                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                        : 'bg-emerald-100/70 text-[#1f5c3a] border-emerald-500 hover:bg-emerald-200/70'
                                }`}
                                title={isKa ? 'ახალი კულტურის დამატება' : 'Add new culture'}
                            >
                                <span>+ {isKa ? 'კულტურა' : 'Culture'}</span>
                            </button>
                        </div>

                        {/* Inline New Culture Input Row (toggled by "+ Culture") */}
                        {isAddingCulture && (
                            <div className="flex gap-2 p-2.5 bg-white border border-emerald-300 rounded-xl shadow-sm animate-in fade-in duration-150">
                                <input
                                    ref={cultureInputRef}
                                    value={customCultureInput}
                                    onChange={e => setCustomCultureInput(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleAddCustomCulture();
                                        } else if (e.key === 'Escape') {
                                            setIsAddingCulture(false);
                                        }
                                    }}
                                    placeholder={
                                        isKa
                                            ? 'ახალი კულტურის სახელი (მაგ. მანდარინი, კივი, ნუში)...'
                                            : 'New culture name (e.g. Mandarin, Kiwi, Almond)...'
                                    }
                                    className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:bg-white focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/20"
                                />
                                <button
                                    type="button"
                                    onClick={handleAddCustomCulture}
                                    className="px-3.5 py-1.5 bg-[#1f5c3a] hover:bg-[#17472c] text-white rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
                                >
                                    {isKa ? '+ კულტურის დამატება' : '+ Add Culture'}
                                </button>
                            </div>
                        )}

                        {/* Selected Cultures & Attached Varieties */}
                        {selectedCrops.length > 0 && (
                            <div className="space-y-2 p-2.5 bg-white/90 border border-emerald-200/80 rounded-xl">
                                <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                                    {isKa ? 'არჩეული კულტურები და ჯიშები' : 'Selected Cultures & Varieties'}
                                </div>
                                <div className="space-y-1.5">
                                    {selectedCrops.map(crop => {
                                        const isActiveTarget = activeCropForVariety === crop.name;
                                        return (
                                            <div
                                                key={crop.name}
                                                onClick={() => setActiveCropForVariety(crop.name)}
                                                className={`p-2 rounded-xl border transition-all cursor-pointer ${
                                                    isActiveTarget
                                                        ? 'bg-emerald-50/80 border-emerald-400'
                                                        : 'bg-slate-50/70 border-slate-200/80 hover:border-emerald-300'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#1f5c3a] text-white rounded-lg text-[11px] font-bold">
                                                            🌱 {crop.name}
                                                        </span>
                                                        {crop.varieties.map(v => (
                                                            <span
                                                                key={v}
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-emerald-300 text-emerald-900 rounded-lg text-[11px] font-semibold"
                                                            >
                                                                {v}
                                                                <button
                                                                    type="button"
                                                                    onClick={e => {
                                                                        e.stopPropagation();
                                                                        handleRemoveVariety(crop.name, v);
                                                                    }}
                                                                    className="text-emerald-600 hover:text-red-500 font-bold leading-none ml-0.5 cursor-pointer"
                                                                >
                                                                    ×
                                                                </button>
                                                            </span>
                                                        ))}
                                                        {crop.varieties.length === 0 && (
                                                            <span className="text-[10px] text-slate-400 italic">
                                                                {isKa ? 'ჯიში არ არის დამატებული' : 'No varieties yet'}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={e => {
                                                            e.stopPropagation();
                                                            toggleCulture(crop.name);
                                                        }}
                                                        className="text-slate-400 hover:text-red-500 text-sm font-bold px-1 cursor-pointer shrink-0"
                                                        title={isKa ? 'წაშლა' : 'Remove'}
                                                    >
                                                        ×
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Dedicated Add Variety Row (Variety +) */}
                        <div className="flex flex-col sm:flex-row gap-2">
                            {selectedCrops.length > 1 && (
                                <select
                                    value={activeCropForVariety}
                                    onChange={e => setActiveCropForVariety(e.target.value)}
                                    className="sm:w-36 px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/20"
                                    title={isKa ? 'აირჩიეთ კულტურა ჯიშისთვის' : 'Select culture for variety'}
                                >
                                    {selectedCrops.map(c => (
                                        <option key={c.name} value={c.name}>
                                            {c.name}
                                        </option>
                                    ))}
                                </select>
                            )}
                            <div className="flex flex-1 gap-2">
                                <input
                                    ref={varietyInputRef}
                                    value={varietyInput}
                                    onChange={e => setVarietyInput(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleAddVariety();
                                        }
                                    }}
                                    placeholder={
                                        selectedCrops.length > 0
                                            ? isKa
                                                ? `დაამატეთ ჯიში (${activeCropForVariety || selectedCrops[0].name}) - მაგ. Legacy, Chandler...`
                                                : `Add variety for ${activeCropForVariety || selectedCrops[0].name} (e.g. Legacy, Chandler)...`
                                            : isKa
                                                ? 'დაამატეთ ჯიში (ჯერ აირჩიეთ კულტურა ზემოთ)...'
                                                : 'Add variety (select a culture above first)...'
                                    }
                                    className="flex-1 px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 placeholder:text-slate-400 outline-none focus:border-[#1f5c3a] focus:ring-2 focus:ring-emerald-500/20 transition-all"
                                />
                                <button
                                    type="button"
                                    onClick={handleAddVariety}
                                    className="px-4 py-2 bg-[#1f5c3a] hover:bg-[#17472c] text-white rounded-xl text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-sm"
                                >
                                    {isKa ? '+ ჯიშის დამატება' : '+ Add Variety'}
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Footer Buttons */}
                    <div className="pt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100">
                        {onStartMapRegistration ? (
                            <button
                                type="button"
                                onClick={handleDrawOnMap}
                                className="px-4 py-2.5 bg-[#e8f8ee] hover:bg-[#d7f3e2] text-[#146c43] border border-[#6ee7b7] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                                title={isKa ? 'საზღვრის მოხაზვა რუკაზე' : 'Draw boundary on map'}
                            >
                                <span>🗺️</span>
                                <span className="leading-tight text-left">
                                    {isKa ? 'საზღვრის მოხაზვა რუკაზე' : 'Draw Boundary on Map'}
                                </span>
                            </button>
                        ) : (
                            <div />
                        )}

                        <div className="flex items-center gap-2.5 ml-auto">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-all cursor-pointer"
                            >
                                {isKa ? 'გაუქმება' : 'Cancel'}
                            </button>
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="px-6 py-2.5 bg-[#1f5c3a] hover:bg-[#17472c] text-white rounded-xl text-xs font-bold shadow-md active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                            >
                                {isSubmitting
                                    ? isKa
                                        ? 'რეგისტრაცია...'
                                        : 'Registering...'
                                    : isKa
                                        ? 'კომპანიის რეგისტრაცია'
                                        : 'Register Company'}
                            </button>
                        </div>
                    </div>
                </form>
                )}
            </div>
        </div>
    );
};

export default CreateOrganizationModal;
