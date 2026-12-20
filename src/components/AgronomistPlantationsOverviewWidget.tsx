import React, { useMemo } from 'react';
import { Sprout, MapPin, ClipboardList, Beaker, ArrowRight, CheckCircle2, Layers } from 'lucide-react';
import type { Crop, Membership, NutritionPlan, Organization, PlantationFeature, User, WorkAssignment } from '../types';

interface AgronomistPlantationsOverviewWidgetProps {
    currentUser: User | null | undefined;
    activeOrgId: string | null;
    organizations: Organization[];
    memberships: Membership[];
    allPlantationFeatures: PlantationFeature[];
    nutritionPlans: NutritionPlan[];
    workAssignments: WorkAssignment[];
    crops: Crop[];
    isKa: boolean;
    onSwitchOrg?: (orgId: string) => void;
    onNavigateMode?: (mode: string) => void;
}

interface PlantationSummaryRow {
    org: Organization;
    role: string;
    totalAreaHa: number;
    sectorCount: number;
    cropNames: string[];
    activeNutritionCount: number;
    openTasksCount: number;
    isActive: boolean;
}

export const AgronomistPlantationsOverviewWidget: React.FC<AgronomistPlantationsOverviewWidgetProps> = ({
    currentUser,
    activeOrgId,
    organizations,
    memberships,
    allPlantationFeatures,
    nutritionPlans,
    workAssignments,
    crops,
    isKa,
    onSwitchOrg,
    onNavigateMode
}) => {
    const summaries = useMemo<PlantationSummaryRow[]>(() => {
        if (!currentUser) return [];
        const myActiveMemberships = (memberships || []).filter(
            m => m.userId === currentUser.id && (m.status === 'active' || !m.status)
        );
        const orgIds = Array.from(new Set(myActiveMemberships.map(m => m.organizationId)));

        return orgIds
            .map(orgId => {
                const org = (organizations || []).find(o => o.id === orgId);
                if (!org) return null;
                const membership = myActiveMemberships.find(m => m.organizationId === orgId);

                const orgFeatures = (allPlantationFeatures || []).filter(f => f.organizationId === orgId);
                const areaFeatures = orgFeatures.filter(f => f.type === 'boundary' || f.type === 'area' || f.type === 'sector');
                const boundaryFeatures = orgFeatures.filter(f => f.type === 'boundary');
                const areaSource = boundaryFeatures.length > 0 ? boundaryFeatures : areaFeatures;
                const totalAreaHa = areaSource.reduce((sum, f) => {
                    const rawArea = (f as any).area ?? (f as any).properties?.area;
                    const area = typeof rawArea === 'number' && Number.isFinite(rawArea) ? rawArea : 0;
                    // Handle m2 vs ha gracefully
                    return sum + (area > 5000 ? area / 10000 : area);
                }, 0);

                const sectorCount = orgFeatures.filter(f => f.type === 'sector' || f.type === 'area').length;

                const cropSet = new Set<string>();
                orgFeatures.forEach(f => {
                    const fCrop = (f as any).crop ?? (f as any).properties?.crop;
                    const fVariety = (f as any).variety ?? (f as any).properties?.variety;
                    if (typeof fCrop === 'string' && fCrop.trim()) cropSet.add(fCrop.trim());
                    if (typeof fVariety === 'string' && fVariety.trim()) cropSet.add(fVariety.trim());
                });
                (crops || [])
                    .filter(c => (c as any).organizationId === orgId)
                    .forEach(c => {
                        if (c.name) cropSet.add(c.name);
                    });

                const activeNutritionCount = (nutritionPlans || []).filter(
                    p => (p as any).organizationId === orgId && (p as any).status !== 'archived'
                ).length;

                const openTasksCount = (workAssignments || []).filter(
                    w => w.organizationId === orgId && w.status !== 'completed'
                ).length;

                return {
                    org,
                    role: String(membership?.role || 'Agronomist'),
                    totalAreaHa: Number(totalAreaHa.toFixed(2)),
                    sectorCount,
                    cropNames: Array.from(cropSet).slice(0, 4),
                    activeNutritionCount,
                    openTasksCount,
                    isActive: activeOrgId === orgId
                };
            })
            .filter((row): row is PlantationSummaryRow => row !== null);
    }, [currentUser, memberships, organizations, allPlantationFeatures, nutritionPlans, workAssignments, crops, activeOrgId]);

    const totals = useMemo(() => {
        return summaries.reduce(
            (acc, row) => ({
                plantations: acc.plantations + 1,
                areaHa: Number((acc.areaHa + row.totalAreaHa).toFixed(2)),
                plans: acc.plans + row.activeNutritionCount,
                tasks: acc.tasks + row.openTasksCount
            }),
            { plantations: 0, areaHa: 0, plans: 0, tasks: 0 }
        );
    }, [summaries]);

    const handleOpenPlantationAgronomy = (orgId: string) => {
        if (onSwitchOrg) onSwitchOrg(orgId);
        if (onNavigateMode) onNavigateMode('agronomy');
    };

    return (
        <section
            aria-label={isKa ? 'აგრონომის პლანტაციების მიმოხილვა' : 'Agronomist Multi-Plantation Overview'}
            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs"
        >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        {isKa ? 'აგრონომის მულტი-პლანტაციის პანელი · მხოლოდ აგრო-მონაცემები' : 'Agronomist Multi-Plantation View · Agronomy Data Only'}
                    </p>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight mt-0.5">
                        {isKa ? 'მიმაგრებული პლანტაციები და აგრო-სტატუსი' : 'Assigned Plantations & Field Status'}
                    </h3>
                </div>

                {/* Aggregate KPI Strip (tabular-nums, unboxed hairline separators) */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
                    <div>
                        <span className="text-slate-400 mr-1.5">{isKa ? 'მეურნეობები' : 'Farms'}</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">{totals.plantations}</span>
                    </div>
                    <span className="text-slate-200">·</span>
                    <div>
                        <span className="text-slate-400 mr-1.5">{isKa ? 'ფართობი' : 'Area'}</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">{totals.areaHa} {isKa ? 'ჰა' : 'ha'}</span>
                    </div>
                    <span className="text-slate-200">·</span>
                    <div>
                        <span className="text-slate-400 mr-1.5">{isKa ? 'კვების გეგმები' : 'Plans'}</span>
                        <span className="font-mono font-bold text-emerald-700 tabular-nums">{totals.plans}</span>
                    </div>
                    <span className="text-slate-200">·</span>
                    <div>
                        <span className="text-slate-400 mr-1.5">{isKa ? 'დავალებები' : 'Tasks'}</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">{totals.tasks}</span>
                    </div>
                </div>
            </div>

            {summaries.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                    {isKa
                        ? 'ამჟამად არ ხართ მიმაგრებული არცერთ პლანტაციაზე. მიიღეთ მოწვევა მეურნეობიდან კომუნიკატორში ან პროფილში.'
                        : 'You are not currently assigned to any plantation. Accept a farm invitation from Profile or Communicator.'}
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
                    {summaries.map((row) => (
                        <article
                            key={row.org.id}
                            className={`rounded-xl border p-4 transition-colors flex flex-col justify-between gap-4 ${
                                row.isActive
                                    ? 'border-emerald-500 bg-emerald-50/30'
                                    : 'border-slate-200 bg-slate-50/40 hover:border-slate-300'
                            }`}
                        >
                            <div className="space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <h4 className="text-sm font-bold text-slate-900 truncate">
                                            {row.org.name}
                                        </h4>
                                        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                            <span className="truncate">
                                                {(row.org as any).region || (row.org as any).address || (isKa ? 'საქართველო' : 'Georgia')}
                                            </span>
                                        </p>
                                    </div>
                                    {row.isActive && (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 shrink-0">
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            {isKa ? 'აქტიური' : 'Active'}
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 pt-1">
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                        <Layers className="w-3.5 h-3.5 text-slate-400" />
                                        {row.totalAreaHa > 0 ? `${row.totalAreaHa} ${isKa ? 'ჰა' : 'ha'}` : `${row.sectorCount} ${isKa ? 'სექტორი' : 'sectors'}`}
                                    </span>
                                    <span className="text-slate-300">·</span>
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                        <Beaker className="w-3.5 h-3.5 text-emerald-600" />
                                        {row.activeNutritionCount} {isKa ? 'გეგმა' : 'plans'}
                                    </span>
                                    <span className="text-slate-300">·</span>
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                        <ClipboardList className="w-3.5 h-3.5 text-slate-400" />
                                        {row.openTasksCount} {isKa ? 'დავალება' : 'tasks'}
                                    </span>
                                </div>

                                {row.cropNames.length > 0 && (
                                    <div className="flex items-center gap-1.5 text-xs text-slate-600 pt-1 truncate">
                                        <Sprout className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                        <span className="truncate">{row.cropNames.join(' · ')}</span>
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => handleOpenPlantationAgronomy(row.org.id)}
                                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                                    row.isActive
                                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                        : 'bg-white hover:bg-emerald-50 text-slate-800 border border-slate-200 hover:border-emerald-300'
                                }`}
                            >
                                <span>
                                    {row.isActive
                                        ? (isKa ? 'აგრონომიის გახსნა' : 'Open Agronomy')
                                        : (isKa ? 'პლანტაციაზე გადართვა' : 'Switch & Open Agronomy')}
                                </span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </button>
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
};

export default AgronomistPlantationsOverviewWidget;
