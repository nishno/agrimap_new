import type {
    User,
    Employee,
    Organization,
    ForumPost,
    WorkAssignment,
    HarvestEvent,
    HarvestEntry
} from '../types';
import { executeWebSearchGroundedCall } from './geminiService';

export type MatchTier = 'best' | 'strong' | 'normal';

export interface HrHistoryInsight {
    workedWithUsBefore: boolean;
    employeeId?: string;
    employeeStatus?: string;
    roleName?: string;
    paymentType?: string;
    paymentRate?: number;
    companyAvgRate?: number;
    rateComparison?: 'below_avg' | 'fair' | 'above_avg';
    completedTasksCount: number;
    harvestSessionsCount: number;
    totalHarvestKg: number;
    totalEarned: number;
    notes?: string;
    recommendation: string;
}

export interface RankedWorkerCandidate {
    id: string;
    userId?: string;
    name: string;
    email?: string;
    phone?: string;
    region: string;
    roles: string[];
    skills: string[];
    isFree: boolean;
    availabilityLabel: string;
    expectedFreeDate?: string | null;
    busyReason?: string | null;
    score: number;
    tier: MatchTier;
    reasons: string[];
    hrInsight: HrHistoryInsight;
    source: 'profile' | 'hr_only' | 'announcement';
    userObj?: User;
}

export interface RankedPartnerOrPost {
    id: string;
    kind: 'organization' | 'announcement' | 'forum';
    title: string;
    subtitle: string;
    region: string;
    score: number;
    tier: MatchTier;
    summary: string;
    authorId?: string;
    authorName?: string;
    orgId?: string;
}

export interface ExternalWebLead {
    title: string;
    source: string;
    url: string;
    snippet: string;
    kind: 'grounded' | 'portal';
}

export interface CommunicatorAiAnalysisResult {
    query: string;
    detectedTask: string;
    detectedRegion: string;
    detectedCrop: string;
    internalWorkers: RankedWorkerCandidate[];
    internalPartnersAndPosts: RankedPartnerOrPost[];
    webLeads: ExternalWebLead[];
    webAiSummary: string;
    webSearchMode: 'live_google_search' | 'curated_portals';
    upstreamNotice?: any;
    draftAnnouncement: {
        titleEn: string;
        titleKa: string;
        bodyEn: string;
        bodyKa: string;
        workType: string;
        region: string;
        socialPostText: string;
    };
}

export interface ProactiveWorkRecommendation {
    id: string;
    kind: 'work' | 'harvest';
    title: string;
    taskType: string;
    date: string;
    status: string;
    region: string;
    topCandidates: RankedWorkerCandidate[];
}

const TASK_SYNONYMS: Array<{ key: string; labelEn: string; labelKa: string; words: string[] }> = [
    { key: 'pruning', labelEn: 'Pruning', labelKa: 'გასხვლა', words: ['prun', 'pran', 'trim', 'cut', 'shears', 'გასხვლ', 'სხვლ', 'ტოტ'] },
    { key: 'harvest', labelEn: 'Harvesting / Picking', labelKa: 'მოსავლის აღება / კრეფა', words: ['harvest', 'pick', 'crate', 'weigh', 'კრეფ', 'მოსავ', 'რთველ', 'მკრეფავ'] },
    { key: 'spraying', labelEn: 'Spraying / Plant Protection', labelKa: 'შეწამვლა / მცენარეთა დაცვა', words: ['spray', 'pesticid', 'fungicid', 'agronom', 'შეწამვ', 'წამლ', 'აგრონომ'] },
    { key: 'irrigation', labelEn: 'Irrigation & Fertigation', labelKa: 'რწყვა და წვეთოვანი', words: ['irrigat', 'drip', 'fertigat', 'water', 'რწყვ', 'წვეთოვან', 'სარწყავ'] },
    { key: 'planting', labelEn: 'Planting & Bed Prep', labelKa: 'დარგვა და ნაკვეთის მომზადება', words: ['plant', 'seedling', 'mulch', 'trench', 'დარგვ', 'ნერგ', 'მულჩ'] },
    { key: 'machinery', labelEn: 'Tractor / Logistics / Driver', labelKa: 'ტრაქტორი / ტრანსპორტი', words: ['tractor', 'driver', 'truck', 'transport', 'machinery', 'ტრაქტორ', 'მძღოლ', 'ტრანსპორტ'] },
    { key: 'packaging', labelEn: 'Sorting & Cold-Chain Packing', labelKa: 'დახარისხება და შეფუთვა', words: ['pack', 'sort', 'cold', 'warehouse', 'შეფუთ', 'დახარისხ', 'საწყობ'] }
];

const REGION_KEYWORDS = [
    'guria', 'anaseuli', 'ozurgeti', 'lanchkhuti', 'chokhatauri',
    'adjara', 'batumi', 'kobuleti', 'khelvachauri',
    'samegrelo', 'zugdidi', 'senaki', 'poti', 'martvili',
    'imereti', 'kutaisi', 'samtredia', 'tskaltubo', 'baghdati', 'zestafoni',
    'kakheti', 'telavi', 'gurjaani', 'lagodekhi', 'kvareli', 'sighnaghi',
    'kartli', 'gori', 'kareli', 'marneuli', 'bolnisi', 'tbilisi',
    'გურია', 'ანასეულ', 'ოზურგეთ', 'ლანჩხუთ', 'ჩოხატაურ',
    'აჭარა', 'ბათუმ', 'ქობულეთ', 'სამეგრელო', 'ზუგდიდ', 'იმერეთ', 'ქუთაის',
    'კახეთ', 'თელავ', 'გურჯაან', 'ქართლ', 'გორ', 'თბილის'
];

function extractTaskAndRegion(query: string, isKa: boolean) {
    const q = query.toLowerCase();
    let detectedTaskKey = 'general';
    let detectedTaskLabel = isKa ? 'საველე სამუშაო' : 'Field Work';

    for (const t of TASK_SYNONYMS) {
        if (t.words.some(w => q.includes(w))) {
            detectedTaskKey = t.key;
            detectedTaskLabel = isKa ? t.labelKa : t.labelEn;
            break;
        }
    }

    const matchedRegions: string[] = [];
    for (const r of REGION_KEYWORDS) {
        if (q.includes(r)) {
            matchedRegions.push(r);
        }
    }
    const detectedRegion = matchedRegions.length > 0
        ? matchedRegions.map(r => r.charAt(0).toUpperCase() + r.slice(1)).join(', ')
        : '';

    const cropMatch = q.match(/(blueberry|blueberries|lemon|mandarin|citrus|hazelnut|walnut|grape|vineyard|apple|kiwi|peach|tea|მოცვ|ლიმონ|მანდარინ|თხილ|კაკალ|ყურძენ|ვენახ|ვაშლ|კივ|ატამ|ჩაი)/i);
    const detectedCrop = cropMatch ? cropMatch[1] : '';

    return { detectedTaskKey, detectedTaskLabel, detectedRegion, matchedRegions, detectedCrop };
}

function normalizeName(v?: string | null): string {
    return (v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function addDaysIso(dateStr: string, days: number): string {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) {
        const fallback = new Date(Date.now() + days * 86400000);
        return fallback.toISOString().slice(0, 10);
    }
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
}

function findNextFreeDate(
    userId: string | undefined,
    employeeId: string | undefined,
    name: string,
    workAssignments: WorkAssignment[],
    harvestEvents: HarvestEvent[],
    userObj?: User
): { isBusyInSchedule: boolean; expectedFreeDate: string | null; busyReason: string | null } {
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const normName = normalizeName(name);

    let latestBusyEnd: string | null = null;
    let busyReason: string | null = null;

    // 1. Check active / in-progress / planned work assignments covering today
    for (const w of workAssignments) {
        if (w.status === 'completed') continue;
        const assignedIds: string[] = [
            ...((w as any).assignedEmployeeIds || []),
            ...((w as any).employeeIds || []),
            ...((w as any).assignedWorkers || [])
        ].filter(Boolean);

        const matchesPerson =
            (employeeId && assignedIds.includes(employeeId)) ||
            (userId && assignedIds.includes(userId)) ||
            (normName && assignedIds.some(a => normalizeName(String(a)) === normName));

        if (!matchesPerson) continue;

        const startDate = (w.date || todayIso).slice(0, 10);
        const rawEnd = ((w as any).endDate || (w as any).dueDate || addDaysIso(startDate, 2)).slice(0, 10);
        if (w.status === 'active' || w.status === 'in-progress' || (startDate <= todayIso && rawEnd >= todayIso)) {
            const freeAfter = addDaysIso(rawEnd, 1);
            if (!latestBusyEnd || freeAfter > latestBusyEnd) {
                latestBusyEnd = freeAfter;
                busyReason = `${w.workName || w.taskType} (${startDate} → ${rawEnd})`;
            }
        }
    }

    // 2. Check active harvest events
    for (const ev of harvestEvents) {
        if ((ev as any).status === 'completed') continue;
        const evPickers: string[] = ((ev as any).assignedEmployeeIds || (ev as any).pickerIds || []).filter(Boolean);
        const matchesPicker =
            (employeeId && evPickers.includes(employeeId)) ||
            (userId && evPickers.includes(userId));
        if (!matchesPicker) continue;

        const evDate = ((ev as any).date || todayIso).slice(0, 10);
        const evEnd = ((ev as any).endDate || addDaysIso(evDate, 1)).slice(0, 10);
        if (evEnd >= todayIso) {
            const freeAfter = addDaysIso(evEnd, 1);
            if (!latestBusyEnd || freeAfter > latestBusyEnd) {
                latestBusyEnd = freeAfter;
                busyReason = `${(ev as any).name || 'Harvest Session'} (${evDate})`;
            }
        }
    }

    // 3. Check user.workRecords for ongoing external/internal contracts
    if (userObj?.workRecords && userObj.workRecords.length > 0) {
        const ongoing = userObj.workRecords.filter(r => r.status === 'ongoing');
        if (ongoing.length > 0) {
            const latest = ongoing[ongoing.length - 1];
            const estFree = addDaysIso(latest.date || todayIso, 3);
            if (!latestBusyEnd || estFree > latestBusyEnd) {
                latestBusyEnd = estFree;
                busyReason = `${latest.workType} @ ${latest.organizationName}`;
            }
        }
    }

    return {
        isBusyInSchedule: Boolean(latestBusyEnd),
        expectedFreeDate: latestBusyEnd,
        busyReason
    };
}

function buildHrInsight(
    matchedEmployee: Employee | undefined,
    userObj: User | undefined,
    allEmployees: Employee[],
    workAssignments: WorkAssignment[],
    harvestEntries: HarvestEntry[],
    isKa: boolean
): HrHistoryInsight {
    const activeRates = allEmployees
        .filter(e => typeof e.paymentRate === 'number' && e.paymentRate > 0)
        .map(e => e.paymentRate);
    const companyAvgRate = activeRates.length > 0
        ? Math.round((activeRates.reduce((a, b) => a + b, 0) / activeRates.length) * 100) / 100
        : undefined;

    const empId = matchedEmployee?.id;
    const uId = userObj?.id;

    const completedTasks = workAssignments.filter(w => {
        if (w.status !== 'completed') return false;
        const ids: string[] = [
            ...((w as any).assignedEmployeeIds || []),
            ...((w as any).employeeIds || [])
        ];
        return (empId && ids.includes(empId)) || (uId && ids.includes(uId));
    });

    const empHarvests = harvestEntries.filter(
        h => (empId && (h as any).employeeId === empId) || (empId && (h as any).pickerId === empId) || (uId && (h as any).userId === uId)
    );
    const totalHarvestKg = Math.round(
        empHarvests.reduce((sum, h) => sum + (Number((h as any).netWeightKg ?? (h as any).weightKg ?? (h as any).weight) || 0), 0) * 10
    ) / 10;

    const userWorkRecords = userObj?.workRecords || [];
    const totalEarned = Math.round(
        userWorkRecords.reduce((sum, r) => sum + (Number(r.moneyEarned) || 0), 0) * 100
    ) / 100;

    if (!matchedEmployee) {
        return {
            workedWithUsBefore: false,
            completedTasksCount: completedTasks.length + userWorkRecords.filter(r => r.status === 'completed').length,
            harvestSessionsCount: empHarvests.length,
            totalHarvestKg,
            totalEarned,
            companyAvgRate,
            recommendation: isKa
                ? 'ჩვენს HR ბაზაში ჯერ არ არის დაფიქსირებული — რეკომენდებულია პირველი საცდელი დღის ან მოკლევადიანი ტარიფის შეთანხმება.'
                : 'New to your company HR roster — recommend confirming rate and starting with a trial shift.'
        };
    }

    let rateComparison: 'below_avg' | 'fair' | 'above_avg' | undefined;
    if (companyAvgRate && matchedEmployee.paymentRate > 0) {
        if (matchedEmployee.paymentRate < companyAvgRate * 0.92) rateComparison = 'below_avg';
        else if (matchedEmployee.paymentRate > companyAvgRate * 1.12) rateComparison = 'above_avg';
        else rateComparison = 'fair';
    }

    const rateText = matchedEmployee.paymentRate > 0
        ? `${matchedEmployee.paymentRate} (${matchedEmployee.paymentType})`
        : matchedEmployee.paymentType;

    const comparisonNote = rateComparison === 'below_avg'
        ? (isKa ? 'კომპანიის საშუალოზე ხელსაყრელი ტარიფი' : 'cost-effective vs company average')
        : rateComparison === 'above_avg'
            ? (isKa ? 'პრემიუმ/საშუალოზე მაღალი ტარიფი' : 'premium rate vs company average')
            : (isKa ? 'სტანდარტული კომპანიის ტარიფი' : 'aligned with company average rate');

    const recommendation = isKa
        ? `უმუშავია ჩვენს კომპანიაში (${matchedEmployee.employeeType}, ტარიფი: ${rateText} — ${comparisonNote}). დასრულებული დავალებები: ${completedTasks.length}, აწონვის სესიები: ${empHarvests.length}${totalHarvestKg > 0 ? ` (${totalHarvestKg} კგ)` : ''}.`
        : `Previously worked in your company (${matchedEmployee.employeeType}, rate: ${rateText} — ${comparisonNote}). Completed tasks: ${completedTasks.length}, harvest logs: ${empHarvests.length}${totalHarvestKg > 0 ? ` (${totalHarvestKg} kg)` : ''}.`;

    return {
        workedWithUsBefore: true,
        employeeId: matchedEmployee.id,
        employeeStatus: matchedEmployee.status,
        roleName: matchedEmployee.role || matchedEmployee.employeeType,
        paymentType: matchedEmployee.paymentType,
        paymentRate: matchedEmployee.paymentRate,
        companyAvgRate,
        rateComparison,
        completedTasksCount: completedTasks.length + userWorkRecords.filter(r => r.status === 'completed').length,
        harvestSessionsCount: empHarvests.length,
        totalHarvestKg,
        totalEarned,
        notes: matchedEmployee.notes,
        recommendation
    };
}

export function rankInternalWorkersAndPartners(params: {
    query: string;
    allUsers: User[];
    employees: Employee[];
    organizations: Organization[];
    forumPosts: ForumPost[];
    workAssignments: WorkAssignment[];
    harvestEvents: HarvestEvent[];
    harvestEntries?: HarvestEntry[];
    activeOrgId?: string | null;
    language: string;
}): {
    detectedTask: string;
    detectedRegion: string;
    detectedCrop: string;
    internalWorkers: RankedWorkerCandidate[];
    internalPartnersAndPosts: RankedPartnerOrPost[];
} {
    const isKa = params.language === 'ka';
    const { detectedTaskKey, detectedTaskLabel, detectedRegion, matchedRegions, detectedCrop } = extractTaskAndRegion(params.query, isKa);
    const taskWords = TASK_SYNONYMS.find(t => t.key === detectedTaskKey)?.words || [];
    const queryTokens = params.query
        .toLowerCase()
        .split(/[\s,.;:!?/()-]+/)
        .filter(w => w.length >= 3);

    const orgEmployees = params.activeOrgId && params.activeOrgId !== 'ALL'
        ? params.employees.filter(e => !e.organizationId || e.organizationId === params.activeOrgId)
        : params.employees;

    const findMatchingEmployee = (u: User): Employee | undefined => {
        const uEmail = (u.email || '').toLowerCase();
        const uName = normalizeName(u.name);
        return orgEmployees.find(
            e =>
                (e.userId && e.userId === u.id) ||
                (uEmail && e.email && e.email.toLowerCase() === uEmail) ||
                (uName && normalizeName(e.name) === uName)
        );
    };

    const candidateMap = new Map<string, RankedWorkerCandidate>();

    // 1. Score all registered Users (Profiles)
    for (const u of params.allUsers) {
        if (!u || u.isGuest || u.id === 'guest') continue;
        const matchedEmp = findMatchingEmployee(u);
        const skills = [
            ...(u.professions || []),
            ...(u.servicesOffered || []),
            ...(u.cv?.skills || []),
            ...(u.roles || []),
            ...(matchedEmp?.role ? [matchedEmp.role] : [])
        ].filter(Boolean);

        const haystack = [
            u.name,
            u.region,
            u.workingArea?.name,
            u.publicData?.description,
            ...(u.cv?.preferredRegions || []),
            ...skills,
            matchedEmp?.notes || ''
        ].join(' ').toLowerCase();

        let score = 38;
        const reasons: string[] = [];

        // Skill & task match
        const taskMatched = taskWords.length > 0 && taskWords.some(w => haystack.includes(w));
        if (taskMatched) {
            score += 24;
            reasons.push(isKa ? `ემთხვევა სამუშაო პროფილს (${detectedTaskLabel})` : `Matches requested skill (${detectedTaskLabel})`);
        } else {
            const tokenHits = queryTokens.filter(t => haystack.includes(t)).length;
            if (tokenHits > 0) {
                score += Math.min(18, tokenHits * 6);
                reasons.push(isKa ? `პროფილის საკვანძო სიტყვების დამთხვევა (${tokenHits})` : `Profile keyword match (${tokenHits})`);
            }
        }

        // Field / Worker role relevance
        const isWorkerRole = (u.roles || []).some(r => ['Employee', 'Independent', 'Agronomist', 'Agro-Agent', 'Field Manager'].includes(r));
        if (isWorkerRole) {
            score += 8;
        }

        // Region match
        const userRegion = u.region || u.workingArea?.name || (u.cv?.preferredRegions?.[0]) || '';
        const regionHit = matchedRegions.length > 0 && matchedRegions.some(r => haystack.includes(r));
        if (regionHit) {
            score += 14;
            reasons.push(isKa ? `ლოკაციის დამთხვევა: ${userRegion || detectedRegion}` : `Region match: ${userRegion || detectedRegion}`);
        }

        // HR History Cross-Check
        const hrInsight = buildHrInsight(
            matchedEmp,
            u,
            orgEmployees,
            params.workAssignments,
            params.harvestEntries || [],
            isKa
        );
        if (hrInsight.workedWithUsBefore) {
            score += 14;
            reasons.push(
                isKa
                    ? `უმუშავია ჩვენს კომპანიაში (HR ტარიფი: ${hrInsight.paymentRate || '—'} ${hrInsight.paymentType || ''})`
                    : `Worked in your company before (HR rate: ${hrInsight.paymentRate || '—'} ${hrInsight.paymentType || ''})`
            );
            if (hrInsight.rateComparison === 'below_avg') score += 4;
            if (hrInsight.completedTasksCount > 0 || hrInsight.harvestSessionsCount > 0) score += 4;
        }

        // Availability Check (Free vs Busy with Expected Free Date)
        const sched = findNextFreeDate(
            u.id,
            matchedEmp?.id,
            u.name,
            params.workAssignments,
            params.harvestEvents,
            u
        );
        const explicitlyUnavailable = u.availability === 'Unavailable' || matchedEmp?.status === 'suspended';
        const isFree = !explicitlyUnavailable && !sched.isBusyInSchedule;

        if (isFree) {
            score += 12;
            reasons.unshift(isKa ? 'სტატუსი: თავისუფალია ახლავე' : 'Status: Free / Available now');
        } else {
            // Busy-but-Best: keep high skill/HR candidates visible, slightly below equally-skilled free workers
            score -= 6;
            if (sched.expectedFreeDate) {
                reasons.unshift(
                    isKa
                        ? `ამჟამად დაკავებულია — თავისუფალი იქნება: ${sched.expectedFreeDate}`
                        : `Currently busy — Expected free on ${sched.expectedFreeDate}`
                );
            } else {
                reasons.unshift(
                    isKa
                        ? 'ამჟამად მონიშნულია როგორც დაკავებული (დააზუსტეთ თავისუფალი თარიღი)'
                        : 'Marked Unavailable — confirm next available date'
                );
            }
        }

        score = Math.max(15, Math.min(99, score));
        const tier: MatchTier = score >= 75 ? 'best' : score >= 55 ? 'strong' : 'normal';

        candidateMap.set(u.id, {
            id: u.id,
            userId: u.id,
            name: u.name || u.email || 'AgriMap User',
            email: u.email,
            phone: u.phone || matchedEmp?.phone,
            region: userRegion || (isKa ? 'საქართველო' : 'Georgia'),
            roles: u.roles || [],
            skills: Array.from(new Set(skills)).slice(0, 6),
            isFree,
            availabilityLabel: isFree
                ? (isKa ? 'თავისუფალია' : 'Free Now')
                : sched.expectedFreeDate
                    ? (isKa ? `დაკავებულია (${sched.expectedFreeDate}-მდე)` : `Busy · Free ${sched.expectedFreeDate}`)
                    : (isKa ? 'დაკავებულია' : 'Busy'),
            expectedFreeDate: sched.expectedFreeDate,
            busyReason: sched.busyReason,
            score,
            tier,
            reasons: reasons.slice(0, 4),
            hrInsight,
            source: 'profile',
            userObj: u
        });
    }

    // 2. Include HR-only employees not already linked to a registered User profile
    for (const emp of orgEmployees) {
        const alreadyIncluded = Array.from(candidateMap.values()).some(
            c => c.hrInsight.employeeId === emp.id || (emp.userId && c.userId === emp.userId)
        );
        if (alreadyIncluded) continue;

        const haystack = `${emp.name} ${emp.role || ''} ${emp.employeeType} ${emp.notes || ''}`.toLowerCase();
        const taskMatched = taskWords.length > 0 && taskWords.some(w => haystack.includes(w));
        const sched = findNextFreeDate(emp.userId, emp.id, emp.name, params.workAssignments, params.harvestEvents);
        const isFree = emp.status === 'active' && !sched.isBusyInSchedule;
        const hrInsight = buildHrInsight(emp, undefined, orgEmployees, params.workAssignments, params.harvestEntries || [], isKa);

        let score = 52 + (taskMatched ? 22 : 0) + (isFree ? 12 : -5) + (hrInsight.completedTasksCount > 0 ? 6 : 0);
        score = Math.max(20, Math.min(98, score));
        const tier: MatchTier = score >= 75 ? 'best' : score >= 55 ? 'strong' : 'normal';

        candidateMap.set(`hr_${emp.id}`, {
            id: `hr_${emp.id}`,
            userId: emp.userId,
            name: emp.name,
            email: emp.email,
            phone: emp.phone,
            region: detectedRegion || (isKa ? 'კომპანიის HR ბაზა' : 'Company HR Roster'),
            roles: [emp.role || emp.employeeType],
            skills: [emp.role || emp.employeeType, emp.paymentType].filter(Boolean),
            isFree,
            availabilityLabel: isFree
                ? (isKa ? 'თავისუფალია (HR)' : 'Free (HR)')
                : sched.expectedFreeDate
                    ? (isKa ? `დაკავებულია (${sched.expectedFreeDate}-მდე)` : `Busy · Free ${sched.expectedFreeDate}`)
                    : (isKa ? 'არააქტიური / დაკავებული' : 'Busy / Inactive'),
            expectedFreeDate: sched.expectedFreeDate,
            busyReason: sched.busyReason,
            score,
            tier,
            reasons: [
                isFree
                    ? (isKa ? 'HR სიაშია და თავისუფალია' : 'Active in company HR & currently free')
                    : (sched.expectedFreeDate
                        ? (isKa ? `დაკავებულია — თავისუფალი იქნება ${sched.expectedFreeDate}` : `Busy — Expected free on ${sched.expectedFreeDate}`)
                        : (isKa ? 'HR თანამშრომელი — სტატუსი დასაზუსტებელია' : 'Company HR member — confirm schedule')),
                hrInsight.recommendation
            ],
            hrInsight,
            source: 'hr_only'
        });
    }

    // Sort Best -> Normal (with Free preferred on ties)
    const internalWorkers = Array.from(candidateMap.values())
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
            return (b.hrInsight.workedWithUsBefore ? 1 : 0) - (a.hrInsight.workedWithUsBefore ? 1 : 0);
        })
        .slice(0, 12);

    // 3. Score Matching Partner Organizations, Announcements & Forum Posts
    const partnersAndPosts: RankedPartnerOrPost[] = [];

    for (const org of params.organizations) {
        const hay = `${org.name} ${(org as any).region || ''} ${(org as any).description || ''} ${(org as any).type || ''}`.toLowerCase();
        const hits = queryTokens.filter(t => hay.includes(t)).length + (taskWords.some(w => hay.includes(w)) ? 2 : 0);
        const regHit = matchedRegions.some(r => hay.includes(r));
        const score = Math.min(96, 44 + hits * 10 + (regHit ? 16 : 0));
        if (hits > 0 || regHit || params.query.toLowerCase().includes('partner') || params.query.includes('პარტნიორ')) {
            partnersAndPosts.push({
                id: `org_${org.id}`,
                kind: 'organization',
                title: org.name,
                subtitle: (org as any).type || (isKa ? 'აგრო პარტნიორი / კომპანია' : 'Agricultural Partner Organization'),
                region: (org as any).region || (isKa ? 'საქართველო' : 'Georgia'),
                score,
                tier: score >= 75 ? 'best' : score >= 58 ? 'strong' : 'normal',
                summary: (org as any).description || (isKa ? 'ვერიფიცირებული პარტნიორი პლატფორმაზე' : 'Verified partner organization on AgriMap Pro'),
                orgId: org.id
            });
        }
    }

    for (const post of params.forumPosts) {
        const hay = `${post.title || ''} ${post.content || ''} ${(post as any).region || ''} ${(post as any).workType || ''} ${post.authorName || ''}`.toLowerCase();
        const hits = queryTokens.filter(t => hay.includes(t)).length + (taskWords.some(w => hay.includes(w)) ? 2 : 0);
        const regHit = matchedRegions.some(r => hay.includes(r));
        if (hits === 0 && !regHit && partnersAndPosts.length >= 6) continue;
        const score = Math.min(95, 42 + hits * 11 + (regHit ? 15 : 0));
        const isAnn = Boolean((post as any).isAnnouncement || (post as any).category === 'Announcement' || (post as any).adDetails);
        partnersAndPosts.push({
            id: `post_${post.id}`,
            kind: isAnn ? 'announcement' : 'forum',
            title: post.title || (post.content || '').slice(0, 60),
            subtitle: `${isAnn ? (isKa ? 'განცხადება' : 'Announcement') : (isKa ? 'ფორუმი' : 'Forum')} · ${post.authorName || 'Member'}`,
            region: (post as any).region || (post as any).adDetails?.region || (isKa ? 'საქართველო' : 'Georgia'),
            score,
            tier: score >= 75 ? 'best' : score >= 58 ? 'strong' : 'normal',
            summary: (post.content || '').slice(0, 150),
            authorId: post.authorId,
            authorName: post.authorName
        });
    }

    partnersAndPosts.sort((a, b) => b.score - a.score);

    return {
        detectedTask: detectedTaskLabel,
        detectedRegion: detectedRegion || (isKa ? 'საქართველო (ყველა რეგიონი)' : 'Georgia (All Regions)'),
        detectedCrop,
        internalWorkers,
        internalPartnersAndPosts: partnersAndPosts.slice(0, 8)
    };
}

export function buildExternalJobPortalLeads(query: string, taskLabel: string, region: string, isKa: boolean): ExternalWebLead[] {
    const cleanQ = encodeURIComponent(`${query}`.trim());
    const taskGeo = encodeURIComponent(`${taskLabel} ${region}`.trim());
    return [
        {
            title: isKa ? `Service.ge — საველე სპეციალისტები (${taskLabel})` : `Service.ge — Field Workers & Specialists (${taskLabel})`,
            source: 'service.ge',
            url: `https://www.google.com/search?q=site:service.ge+${taskGeo}`,
            snippet: isKa
                ? `პირდაპირი ძიება service.ge-ზე: "${taskLabel}" (${region}) — ფიზიკური პირებისა და ბრიგადების განცხადებები.`
                : `Direct filtered search on service.ge for "${taskLabel}" in ${region} — freelance crews and field technicians.`,
            kind: 'portal'
        },
        {
            title: isKa ? `HR.ge — აგრო ვაკანსიები და კადრები (${region})` : `HR.ge — Agricultural Jobs & Talent (${region})`,
            source: 'hr.ge',
            url: `https://www.hr.ge/search-posting?q=${cleanQ}`,
            snippet: isKa
                ? `საქართველოს წამყვანი HR პორტალის აქტიური აგრო-ვაკანსიები და კანდიდატები.`
                : `Georgia’s leading HR recruitment portal for agronomists, managers, and seasonal teams.`,
            kind: 'portal'
        },
        {
            title: isKa ? `Jobs.ge — სოფლის მეურნეობა და სეზონური სამუშაოები` : `Jobs.ge — Agriculture & Seasonal Vacancies`,
            source: 'jobs.ge',
            url: `https://jobs.ge/?view=jobs&q=${cleanQ}`,
            snippet: isKa
                ? `გადაამოწმეთ სეზონური ბრიგადები, აგრონომები და მექანიზატორები Jobs.ge-ზე.`
                : `Browse Georgian agricultural job postings, contractors, and farm specialists on Jobs.ge.`,
            kind: 'portal'
        },
        {
            title: isKa ? `Facebook — გურია / საქართველოს აგრო და დასაქმების ჯგუფები` : `Facebook — Georgia Agriculture & Local Work Groups`,
            source: 'facebook.com',
            url: `https://www.google.com/search?q=site:facebook.com+${taskGeo}+agro+OR+სამუშაო`,
            snippet: isKa
                ? `საჯარო Facebook ჯგუფებსა და გვერდებზე გამოქვეყნებული განცხადებები (${region}).`
                : `Public Facebook farm labor groups and regional hiring posts matching ${region}.`,
            kind: 'portal'
        }
    ];
}

export async function analyzeCommunicatorWithAi(params: {
    query: string;
    allUsers: User[];
    employees: Employee[];
    organizations: Organization[];
    forumPosts: ForumPost[];
    workAssignments: WorkAssignment[];
    harvestEvents: HarvestEvent[];
    harvestEntries?: HarvestEntry[];
    activeOrgId?: string | null;
    activeOrgName?: string;
    language: string;
}): Promise<CommunicatorAiAnalysisResult> {
    const isKa = params.language === 'ka';
    const ranked = rankInternalWorkersAndPartners(params);

    const regionLabel = ranked.detectedRegion;
    const orgBrand = params.activeOrgName && params.activeOrgName !== 'Personal Account'
        ? `${params.activeOrgName} (via AgriMapPro)`
        : 'AgriMapPro';

    const titleEn = `${orgBrand} is searching for ${ranked.detectedTask} workers${regionLabel ? ` in ${regionLabel}` : ''}`;
    const titleKa = `${orgBrand} ეძებს მუშახელს: ${ranked.detectedTask}${regionLabel ? ` (${regionLabel})` : ''}`;
    const bodyEn = `AgriMapPro Recruitment Announcement: Seeking experienced personnel for ${ranked.detectedTask}${ranked.detectedCrop ? ` (${ranked.detectedCrop})` : ''} in ${regionLabel}. Competitive daily or piece-rate pay, verified farm workspace, and fast onboarding. Request: "${params.query}". Apply directly via AgriMapPro.`;
    const bodyKa = `AgriMapPro ვაკანსია / განცხადება: გვესაჭიროება გამოცდილი მუშახელი სამუშაოზე — ${ranked.detectedTask}${ranked.detectedCrop ? ` (${ranked.detectedCrop})` : ''}, ლოკაცია: ${regionLabel}. კონკურენტული ანაზღაურება და სწრაფი გაფორმება. მოთხოვნა: "${params.query}". დაგვიკავშირდით AgriMapPro-ს მეშვეობით.`;

    const portalLeads = buildExternalJobPortalLeads(params.query, ranked.detectedTask, regionLabel, isKa);

    // Call live server-side Google Search Grounded endpoint
    let webLeads: ExternalWebLead[] = [...portalLeads];
    let webAiSummary = isKa
        ? `ვებ-ძიების პორტალები მზადაა მოთხოვნისთვის „${params.query}“ (${regionLabel}). აირჩიეთ სასურველი წყარო ქვემოთ ან გამოაქვეყნეთ განცხადება AgriMapPro-ს Facebook გვერდსა და Google Jobs-ზე.`
        : `External web recruitment channels prepared for "${params.query}" (${regionLabel}). Open any matched portal below or publish an announcement directly to AgriMapPro Facebook & Google Jobs.`;
    let webSearchMode: 'live_google_search' | 'curated_portals' = 'curated_portals';
    let upstreamNotice: any = undefined;

    try {
        const webRes = await executeWebSearchGroundedCall({
            query: `Find agricultural workers, contractors, or partners in Georgia (${regionLabel}) for: ${params.query}. Check service.ge, hr.ge, jobs.ge, and public agricultural listings.`,
            scope: 'communicator',
            region: regionLabel,
            language: params.language
        });
        if (webRes?.isLive && webRes?.text) {
            webAiSummary = webRes.text;
            webSearchMode = 'live_google_search';
            const grounded: ExternalWebLead[] = (webRes.sources || [])
                .filter((s: any) => typeof s?.uri === 'string' && /^https?:\/\//i.test(s.uri))
                .map((s: any) => ({
                    title: s.title || s.uri,
                    source: (() => {
                        try { return new URL(s.uri).hostname.replace(/^www\./, ''); } catch { return 'web'; }
                    })(),
                    url: s.uri,
                    snippet: isKa ? 'პირდაპირი Google Search Grounding შედეგი' : 'Live Google Search Grounding result',
                    kind: 'grounded' as const
                }));
            if (grounded.length > 0) {
                webLeads = [...grounded, ...portalLeads];
            }
        } else if (webRes?.upstreamNotice) {
            upstreamNotice = webRes.upstreamNotice;
        }
    } catch {
        // Gracefully keep portal leads when offline or on static Firebase Hosting
    }

    return {
        query: params.query,
        detectedTask: ranked.detectedTask,
        detectedRegion: ranked.detectedRegion,
        detectedCrop: ranked.detectedCrop,
        internalWorkers: ranked.internalWorkers,
        internalPartnersAndPosts: ranked.internalPartnersAndPosts,
        webLeads,
        webAiSummary,
        webSearchMode,
        upstreamNotice,
        draftAnnouncement: {
            titleEn,
            titleKa,
            bodyEn,
            bodyKa,
            workType: ranked.detectedTask,
            region: regionLabel,
            socialPostText: `${titleKa}\n${bodyKa}\n\n---\n${titleEn}\n${bodyEn}\n#AgriMapPro #AgricultureGeorgia #AgroJobs`
        }
    };
}

/**
 * Proactive Staffing Engine for Dashboard AI Hub:
 * Automatically inspects planned/active Work Assignments and Harvest Events and
 * recommends the top-ranked workers (Best -> Normal) without the user needing to ask.
 */
export function computeProactiveStaffingPlan(params: {
    workAssignments: WorkAssignment[];
    harvestEvents: HarvestEvent[];
    allUsers: User[];
    employees: Employee[];
    organizations: Organization[];
    forumPosts: ForumPost[];
    harvestEntries?: HarvestEntry[];
    activeOrgId?: string | null;
    language: string;
}): ProactiveWorkRecommendation[] {
    const items: ProactiveWorkRecommendation[] = [];

    const upcomingWorks = (params.workAssignments || [])
        .filter(w => w.status === 'planned' || w.status === 'active' || w.status === 'in-progress')
        .slice(0, 4);

    for (const w of upcomingWorks) {
        const q = `${w.taskType || ''} ${w.workName || ''} ${(w as any).region || ''}`.trim();
        const ranked = rankInternalWorkersAndPartners({
            query: q,
            allUsers: params.allUsers,
            employees: params.employees,
            organizations: params.organizations,
            forumPosts: params.forumPosts,
            workAssignments: params.workAssignments,
            harvestEvents: params.harvestEvents,
            harvestEntries: params.harvestEntries,
            activeOrgId: params.activeOrgId,
            language: params.language
        });

        items.push({
            id: `work_${w.id}`,
            kind: 'work',
            title: w.workName || w.taskType,
            taskType: w.taskType || 'Field Work',
            date: (w.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
            status: w.status,
            region: ranked.detectedRegion,
            topCandidates: ranked.internalWorkers.slice(0, 3)
        });
    }

    const activeHarvests = (params.harvestEvents || [])
        .filter(ev => (ev as any).status !== 'completed')
        .slice(0, 2);

    for (const ev of activeHarvests) {
        const evName = (ev as any).name || (ev as any).crop || 'Harvest Session';
        const ranked = rankInternalWorkersAndPartners({
            query: `harvest picking ${evName} ${(ev as any).variety || ''}`,
            allUsers: params.allUsers,
            employees: params.employees,
            organizations: params.organizations,
            forumPosts: params.forumPosts,
            workAssignments: params.workAssignments,
            harvestEvents: params.harvestEvents,
            harvestEntries: params.harvestEntries,
            activeOrgId: params.activeOrgId,
            language: params.language
        });

        items.push({
            id: `harvest_${ev.id}`,
            kind: 'harvest',
            title: evName,
            taskType: 'Harvest',
            date: ((ev as any).date || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
            status: (ev as any).status || 'active',
            region: ranked.detectedRegion,
            topCandidates: ranked.internalWorkers.slice(0, 3)
        });
    }

    return items;
}
