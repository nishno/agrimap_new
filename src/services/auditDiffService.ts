import type { SyncLogEntry } from '../firebase';

export const CACHE_RETENTION_DAYS = 30;
export const CACHE_RETENTION_MS = CACHE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const AUDIT_NOTIFICATION_KEY = 'agrimap-cache-retention-notices';

export interface LocalCacheRetentionNotice {
    id: string;
    titleKa: string;
    titleEn: string;
    messageKa: string;
    messageEn: string;
    severity: 'warning' | 'info' | 'error';
    timestamp: string;
    remainingDays?: number;
    itemCount: number;
}

export interface HumanAuditSummary {
    headline: string;
    sentence: string;
    reasonText: string;
    deviceLabel: string;
    formattedDateTime: string;
    authorName: string;
    badge: string;
    badgeColor: string;
    moduleName: string;
    statusLabel: string;
    statusTone: 'emerald' | 'amber' | 'rose' | 'indigo';
    metrics: { label: string; value: string }[];
    daysRemaining: number | null;
}

export interface DiffFieldRow {
    key: string;
    label: string;
    kind: 'local_only' | 'cloud_only' | 'changed' | 'same';
    localValue: string;
    cloudValue: string;
}

export interface HumanDiffReport {
    status: 'local_only' | 'cloud_only' | 'conflict' | 'identical';
    summaryText: string;
    rows: DiffFieldRow[];
    addedCount: number;
    removedOrChangedCount: number;
}

/**
 * Produces a concise, human-friendly device label (e.g. "iPad • Safari (dev-8f2a)").
 */
export function getFriendlyDeviceLabel(rawFingerprint?: string, explicitDeviceId?: string): string {
    if (typeof window !== 'undefined') {
        const customName = localStorage.getItem('agrimap-device-name');
        if (customName && customName.trim()) {
            return customName.trim();
        }
    }

    const ua = String(rawFingerprint || (typeof navigator !== 'undefined' ? navigator.userAgent : '') || '');
    const uaLower = ua.toLowerCase();

    let hardware = 'Device';
    if (uaLower.includes('ipad')) hardware = 'iPad';
    else if (uaLower.includes('iphone')) hardware = 'iPhone';
    else if (uaLower.includes('sm-t') || uaLower.includes('sm-x') || uaLower.includes('tab')) hardware = 'Samsung Tablet';
    else if (uaLower.includes('android') && !uaLower.includes('mobile')) hardware = 'Android Tablet';
    else if (uaLower.includes('android')) hardware = 'Android Phone';
    else if (uaLower.includes('mac os') || uaLower.includes('macintosh')) hardware = 'Mac';
    else if (uaLower.includes('windows')) hardware = 'Windows PC';
    else if (uaLower.includes('linux')) hardware = 'Linux PC';

    let browser = '';
    if (uaLower.includes('edg/')) browser = 'Edge';
    else if (uaLower.includes('chrome') && !uaLower.includes('chromium')) browser = 'Chrome';
    else if (uaLower.includes('safari') && !uaLower.includes('chrome')) browser = 'Safari';
    else if (uaLower.includes('firefox')) browser = 'Firefox';

    const storedId = explicitDeviceId || (typeof window !== 'undefined' ? localStorage.getItem('agrimap-device-id') : '') || '';
    const shortId = storedId ? storedId.slice(-4).toUpperCase() : '';

    const base = browser ? `${hardware} (${browser})` : hardware;
    return shortId ? `${base} #${shortId}` : base;
}

export function getOrCreateDeviceId(): string {
    if (typeof window === 'undefined') return 'server-node';
    let deviceId = localStorage.getItem('agrimap-device-id');
    if (!deviceId) {
        deviceId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        try {
            localStorage.setItem('agrimap-device-id', deviceId);
        } catch {}
    }
    return deviceId;
}

/**
 * Formats an ISO timestamp as DD.MM.YYYY HH:mm (e.g., 20.12.2026 16:44).
 */
export function formatGeorgianDateTime(ts?: string | number | Date): string {
    if (!ts) return '—';
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return String(ts);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}

/**
 * Computes a deterministic business key for harvest entries so duplicate boxes
 * across tablets or delayed offline syncs are caught reliably.
 */
export function computeHarvestBusinessKey(entry: {
    harvestEventId?: string;
    employeeId?: string;
    crateCode?: string;
    ticketId?: string;
    sequentialBoxNo?: number;
    netWeightKg?: number;
    scannedAt?: string;
}): string {
    const eventId = String(entry.harvestEventId || 'evt').trim();
    const qr = String(entry.crateCode || entry.ticketId || '').trim();
    if (qr) {
        return `qr:${eventId}:${qr.toUpperCase()}`;
    }
    const empId = String(entry.employeeId || 'emp').trim();
    const seq = typeof entry.sequentialBoxNo === 'number' && entry.sequentialBoxNo > 0
        ? `box${entry.sequentialBoxNo}`
        : 'box0';
    const weight = Number(entry.netWeightKg || 0).toFixed(2);
    const date = entry.scannedAt ? new Date(entry.scannedAt) : new Date();
    const minuteBucket = Number.isNaN(date.getTime())
        ? '0'
        : String(Math.floor(date.getTime() / 60000));
    return `biz:${eventId}:${empId}:${seq}:${weight}:${minuteBucket}`;
}

// Lightweight local cache resolver so IDs (employeeId, sectorId, harvestEventId) show real names
const readCachedCollectionMap = (cacheKey: string): Map<string, any> => {
    const map = new Map<string, any>();
    if (typeof window === 'undefined') return map;
    try {
        const raw = localStorage.getItem(`fb_cache_${cacheKey}`) || localStorage.getItem(`mock_${cacheKey}`);
        if (!raw) return map;
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
            arr.forEach((item: any) => {
                if (item && item.id) map.set(String(item.id), item);
            });
        }
    } catch {}
    return map;
};

let cachedLookupTimestamp = 0;
let cachedEmployeesMap = new Map<string, any>();
let cachedFeaturesMap = new Map<string, any>();
let cachedEventsMap = new Map<string, any>();

function getLookupMaps() {
    const now = Date.now();
    if (now - cachedLookupTimestamp > 4000) {
        cachedEmployeesMap = readCachedCollectionMap('employees');
        cachedFeaturesMap = readCachedCollectionMap('plantationFeatures');
        cachedEventsMap = readCachedCollectionMap('harvestEvents');
        cachedLookupTimestamp = now;
    }
    return {
        employees: cachedEmployeesMap,
        features: cachedFeaturesMap,
        events: cachedEventsMap,
    };
}

const cleanStr = (v: any): string => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (typeof v === 'object') {
        if (typeof v.name === 'string' && v.name.trim()) return v.name.trim();
        if (typeof v.title === 'string' && v.title.trim()) return v.title.trim();
        if (typeof v.label === 'string' && v.label.trim()) return v.label.trim();
    }
    return '';
};

const humanizeReason = (item: SyncLogEntry, isKa: boolean): string => {
    const reasonCode = (item as any).syncReason || '';
    const err = String(item.errorMessage || '').toLowerCase();

    if (reasonCode === 'event_locked' || err.includes('locked') || err.includes('დახურულია')) {
        return isKa
            ? 'ევენთზე წონის შეყვანა დახურულია — ატვირთვა დაბლოკილია'
            : 'Harvest event weight entry is locked — upload blocked';
    }
    if (reasonCode === 'duplicate' || err.includes('duplicate') || err.includes('დუბლიკატ')) {
        return isKa
            ? 'მსგავსი/იდენტური ჩანაწერი უკვე არსებობს ღრუბელზე (დუბლიკატისგან დაცვა)'
            : 'Identical record already exists in Cloud (duplicate protection)';
    }
    if (reasonCode === 'conflict' || item.status === 'conflict' || err.includes('conflict') || err.includes('კონფლიქტ')) {
        return isKa
            ? 'ლოკალური და ღრუბლოვანი ვერსიები განსხვავდება — საჭიროებს დადასტურებას'
            : 'Local and Cloud versions diverge — confirmation required';
    }
    if (reasonCode === 'quota' || err.includes('quota') || err.includes('resource-exhausted')) {
        return isKa
            ? 'Firebase-ის დღიური ლიმიტი ამოიწურა (Quota) — დაელოდეთ ან გაგზავნეთ მოგვიანებით'
            : 'Cloud quota limit exceeded — retry later';
    }
    if (reasonCode === 'offline' || err.includes('offline') || err.includes('network') || err.includes('unavailable')) {
        return isKa
            ? 'ინტერნეტი იყო გათიშული ან ოფლაინ რეჟიმი იყო ჩართული'
            : 'Device was offline or in local-only mode';
    }
    if (item.status === 'local_synced') {
        return isKa
            ? 'დროებით დატოვებულია ლოკალურ მოწყობილობაზე (30-დღიანი ვადით)'
            : 'Temporarily kept on local device (30-day retention)';
    }
    if (item.status === 'cloud_synced') {
        return isKa
            ? 'წარმატებით გადაიგზავნა ღრუბელზე'
            : 'Successfully synchronized to Cloud';
    }
    if (item.errorMessage) {
        return isKa ? `შეცდომა: ${item.errorMessage}` : `Error: ${item.errorMessage}`;
    }
    return isKa
        ? 'ინახება ლოკალურად და ელოდება ღრუბელთან სინქრონიზაციას'
        : 'Stored locally awaiting Cloud synchronization';
};

/**
 * Translates any technical SyncLogEntry (e.g. `set workAssignments/work-1797...`)
 * into clear, natural Georgian or English prose for everyday users.
 */
export function formatAuditEntryHuman(item: SyncLogEntry, isKa: boolean): HumanAuditSummary {
    const data = item.data && typeof item.data === 'object' ? item.data : {};
    const path = String(item.path || '');
    const collection = path.split('/')[0] || '';
    const lookups = getLookupMaps();

    const authorName =
        cleanStr(item.metadata?.userName) ||
        cleanStr(data.assignedByName) ||
        cleanStr(data.scannedByUserName) ||
        cleanStr(data.scannedBy) ||
        cleanStr(data.createdBy) ||
        (isKa ? 'მომხმარებელი' : 'User');

    const formattedDateTime = formatGeorgianDateTime(item.timestamp);
    const deviceLabel =
        cleanStr(data.deviceName) ||
        getFriendlyDeviceLabel(item.metadata?.deviceFingerprint, cleanStr(data.deviceId));
    const reasonText = humanizeReason(item, isKa);

    const actionVerbKa =
        item.type === 'delete' ? 'წაშალა' : item.type === 'update' ? 'განაახლა' : 'დაამატა';
    const actionVerbEn =
        item.type === 'delete' ? 'deleted' : item.type === 'update' ? 'updated' : 'added';

    // 30-day retention countdown
    let daysRemaining: number | null = null;
    const retainUntilStr = (item as any).retainUntil;
    if (retainUntilStr) {
        const diffMs = new Date(retainUntilStr).getTime() - Date.now();
        daysRemaining = Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
    } else if (item.status === 'local_synced' || item.status === 'pending' || item.status === 'conflict' || item.status === 'error') {
        const baseTs = new Date(item.timestamp).getTime();
        if (!Number.isNaN(baseTs)) {
            const diffMs = baseTs + CACHE_RETENTION_MS - Date.now();
            daysRemaining = Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
        }
    }

    const statusMeta = (() => {
        if (item.status === 'cloud_synced') {
            return { label: isKa ? 'ღრუბელზე ატვირთულია' : 'Synced to Cloud', tone: 'emerald' as const };
        }
        if (item.status === 'conflict') {
            return { label: isKa ? 'კონფლიქტი / გადამოწმება' : 'Conflict / Needs Review', tone: 'rose' as const };
        }
        if (item.status === 'error') {
            return { label: isKa ? 'ხელახლა გასაგზავნი' : 'Retry Required', tone: 'rose' as const };
        }
        if (item.status === 'local_synced') {
            return { label: isKa ? 'ლოკალურზე (30 დღე)' : 'Kept Locally (30d)', tone: 'indigo' as const };
        }
        return { label: isKa ? 'ლოკალურად (არ არის ღრუბელზე)' : 'Local Only (Not in Cloud)', tone: 'amber' as const };
    })();

    // 1. Work Assignments — fix empty task name / placeholder worker / sector!
    if (collection === 'workAssignments') {
        const taskTitle =
            cleanStr(data.title) ||
            cleanStr(data.workName) ||
            cleanStr(data.name) ||
            cleanStr(data.taskType) ||
            cleanStr(data.workType) ||
            cleanStr(data.category) ||
            cleanStr(data.description)?.slice(0, 48) ||
            (isKa ? 'საველე სამუშაო' : 'Field Work Task');

        let workerNames: string[] = [];
        const directWorker =
            cleanStr(data.assigneeName) ||
            cleanStr(data.employeeName) ||
            cleanStr(data.workerName);
        if (directWorker) workerNames.push(directWorker);

        if (Array.isArray(data.assignedEmployeeIds) && data.assignedEmployeeIds.length > 0) {
            data.assignedEmployeeIds.forEach((eid: string) => {
                const emp = lookups.employees.get(String(eid));
                const resolved = cleanStr(emp?.name);
                if (resolved && !workerNames.includes(resolved)) workerNames.push(resolved);
            });
        } else if (data.employeeId) {
            const emp = lookups.employees.get(String(data.employeeId));
            const resolved = cleanStr(emp?.name);
            if (resolved && !workerNames.includes(resolved)) workerNames.push(resolved);
        }
        const workerCount =
            typeof data.requiredWorkers === 'number' && data.requiredWorkers > 0
                ? data.requiredWorkers
                : Array.isArray(data.assignedEmployeeIds)
                    ? data.assignedEmployeeIds.length
                    : workerNames.length;
        const workerDisplay =
            workerNames.length > 0
                ? workerNames.slice(0, 3).join(', ') + (workerNames.length > 3 ? ` (+${workerNames.length - 3})` : '')
                : workerCount > 0
                    ? (isKa ? `${workerCount} თანამშრომელი` : `${workerCount} workers`)
                    : (isKa ? 'მიუთითებელი' : 'Unassigned');

        let sectorDisplay =
            cleanStr(data.sectorName) ||
            cleanStr(data.plotName) ||
            cleanStr(data.featureName) ||
            cleanStr(data.locationName);
        if (!sectorDisplay && data.linkedFeatureId) {
            sectorDisplay = cleanStr(lookups.features.get(String(data.linkedFeatureId))?.name);
        }
        if (!sectorDisplay && Array.isArray(data.sectorIds) && data.sectorIds.length > 0) {
            const resolvedNames = data.sectorIds
                .map((sid: string) => cleanStr(lookups.features.get(String(sid))?.name))
                .filter(Boolean);
            if (resolvedNames.length > 0) sectorDisplay = resolvedNames.join(', ');
        }
        if (!sectorDisplay) sectorDisplay = isKa ? 'ზოგადი ნაკვეთი' : 'General Field';

        const cloudNoteKa =
            item.status === 'cloud_synced'
                ? `მონაცემი სინქრონიზებულია ღრუბელზე.`
                : `აღნიშნული მონაცემი შეყვანილია ლოკალურად (${deviceLabel}) და არ არის ღრუბელზე. მიზეზი: ${reasonText}.`;
        const cloudNoteEn =
            item.status === 'cloud_synced'
                ? `Synced to Cloud.`
                : `Recorded locally on ${deviceLabel} and not yet in Cloud. Reason: ${reasonText}.`;

        return {
            headline: isKa ? `სამუშაო დავალება: ${taskTitle}` : `Work Assignment: ${taskTitle}`,
            sentence: isKa
                ? `${authorName}-მა ${formattedDateTime}-ზე ${actionVerbKa} სამუშაო დავალება: „${taskTitle}“, მუშა: ${workerDisplay}, სექტორი: ${sectorDisplay}. ${cloudNoteKa}`
                : `${authorName} ${actionVerbEn} work assignment "${taskTitle}" on ${formattedDateTime}, worker: ${workerDisplay}, sector: ${sectorDisplay}. ${cloudNoteEn}`,
            reasonText,
            deviceLabel,
            formattedDateTime,
            authorName,
            badge: isKa ? 'სამუშაო დავალება' : 'Work Assignment',
            badgeColor: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
            moduleName: isKa ? 'დავალებები' : 'Tasks',
            statusLabel: statusMeta.label,
            statusTone: statusMeta.tone,
            metrics: [
                { label: isKa ? 'დავალება' : 'Task', value: taskTitle },
                { label: isKa ? 'მუშა' : 'Worker', value: workerDisplay },
                { label: isKa ? 'სექტორი' : 'Sector', value: sectorDisplay },
                { label: isKa ? 'მოწყობილობა' : 'Device', value: deviceLabel },
            ],
            daysRemaining,
        };
    }

    // 2. Harvest Entries (Weigh Station / Crates)
    if (collection === 'harvestEntries' || collection === 'harvestLogs') {
        const empResolved = data.employeeId ? cleanStr(lookups.employees.get(String(data.employeeId))?.name) : '';
        const picker =
            cleanStr(data.pickerName) ||
            cleanStr(data.workerName) ||
            empResolved ||
            (isKa ? 'მკრეფავი' : 'Picker');
        const netKg = Number(data.netWeightKg || 0).toFixed(2);
        const grossKg = Number(data.grossWeightKg || data.netWeightKg || 0).toFixed(2);
        const boxCount = Number(data.boxCount || 1);
        const seqNo = data.sequentialBoxNo ? `#${data.sequentialBoxNo}` : (data.crateCode ? `QR ${data.crateCode}` : '');
        const eventResolved = data.harvestEventId ? cleanStr(lookups.events.get(String(data.harvestEventId))?.name) : '';
        const eventName = cleanStr(data.harvestEventName) || eventResolved || (isKa ? 'კრეფის სესია' : 'Harvest Event');
        const variety = cleanStr(data.variety) || (isKa ? 'სტანდარტული' : 'Standard');

        const cloudNoteKa =
            item.status === 'cloud_synced'
                ? 'მონაცემი შენახულია ღრუბელზე.'
                : `შეყვანილია ლოკალურად (${deviceLabel}) და არ არის ღრუბელზე. მიზეზი: ${reasonText}.`;
        const cloudNoteEn =
            item.status === 'cloud_synced'
                ? 'Saved to Cloud.'
                : `Entered locally on ${deviceLabel} and pending Cloud sync. Reason: ${reasonText}.`;

        return {
            headline: isKa
                ? `მოსავლის აწონვა: ${picker} — ${netKg} კგ (${boxCount} ყუთი${seqNo ? ` ${seqNo}` : ''})`
                : `Harvest Weigh-in: ${picker} — ${netKg} kg (${boxCount} box${seqNo ? ` ${seqNo}` : ''})`,
            sentence: isKa
                ? `${authorName}-მა ${formattedDateTime}-ზე ${actionVerbKa} მოსავლის ჩანაწერი: მკრეფავი ${picker}, წმინდა წონა ${netKg} კგ (${boxCount} ყუთი${seqNo ? `, ${seqNo}` : ''}), ჯიში: ${variety}, ევენთი: „${eventName}“. ${cloudNoteKa}`
                : `${authorName} ${actionVerbEn} harvest weigh-in on ${formattedDateTime}: picker ${picker}, net ${netKg} kg (${boxCount} box${seqNo ? `, ${seqNo}` : ''}), variety ${variety}, event "${eventName}". ${cloudNoteEn}`,
            reasonText,
            deviceLabel,
            formattedDateTime,
            authorName,
            badge: isKa ? 'კრეფა / აწონვა' : 'Harvest Weigh-in',
            badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
            moduleName: isKa ? 'კრეფა' : 'Harvest',
            statusLabel: statusMeta.label,
            statusTone: statusMeta.tone,
            metrics: [
                { label: isKa ? 'მკრეფავი' : 'Picker', value: picker },
                { label: isKa ? 'წმინდა / ბრუტო' : 'Net / Gross', value: `${netKg} / ${grossKg} კგ` },
                { label: isKa ? 'ყუთი' : 'Box', value: seqNo ? `${boxCount} (${seqNo})` : String(boxCount) },
                { label: isKa ? 'მოწყობილობა' : 'Device', value: deviceLabel },
            ],
            daysRemaining,
        };
    }

    // 3. Harvest Events
    if (collection === 'harvestEvents') {
        const name = cleanStr(data.name) || (isKa ? 'კრეფის ევენთი' : 'Harvest Event');
        const totalKg = Number(data.totalNetWeightKg || 0).toFixed(2);
        const totalBoxes = Number(data.totalBoxes || 0);
        const isLocked = Boolean(data.weightEntryLocked);
        return {
            headline: isKa
                ? `კრეფის სესია: „${name}“${isLocked ? ' (წონა დახურულია)' : ''}`
                : `Harvest Session: "${name}"${isLocked ? ' (Locked)' : ''}`,
            sentence: isKa
                ? `${authorName}-მა ${formattedDateTime}-ზე ${actionVerbKa} კრეფის ევენთი „${name}“ (სულ ${totalKg} კგ, ${totalBoxes} ყუთი${isLocked ? ', წონის შეყვანა დახურულია' : ''}). მოწყობილობა: ${deviceLabel}. მიზეზი: ${reasonText}.`
                : `${authorName} ${actionVerbEn} harvest event "${name}" on ${formattedDateTime} (${totalKg} kg, ${totalBoxes} boxes${isLocked ? ', weight entry locked' : ''}). Device: ${deviceLabel}. Reason: ${reasonText}.`,
            reasonText,
            deviceLabel,
            formattedDateTime,
            authorName,
            badge: isKa ? 'კრეფის ევენთი' : 'Harvest Event',
            badgeColor: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
            moduleName: isKa ? 'კრეფა' : 'Harvest',
            statusLabel: statusMeta.label,
            statusTone: statusMeta.tone,
            metrics: [
                { label: isKa ? 'ევენთი' : 'Event', value: name },
                { label: isKa ? 'ჯამური წონა' : 'Total Net', value: `${totalKg} კგ` },
                { label: isKa ? 'ყუთები' : 'Boxes', value: String(totalBoxes) },
                { label: isKa ? 'მოწყობილობა' : 'Device', value: deviceLabel },
            ],
            daysRemaining,
        };
    }

    // 4. Generic human-friendly fallback (ZERO technical paths shown in headline!)
    const collectionLabelsKa: Record<string, string> = {
        inventoryItems: 'საწყობის მარაგი',
        stockTransactions: 'მარაგის ხარჯი',
        inventoryTransactions: 'საწყობის მოძრაობა',
        plantationFeatures: 'რუკის ნაკვეთი / სექტორი',
        layers: 'რუკის ფენა',
        employees: 'თანამშრომლის პროფილი',
        dailyLogs: 'დასწრების ჟურნალი',
        transactions: 'ფინანსური ოპერაცია',
        accounts: 'ანგარიში',
        machinery: 'ტექნიკა',
        notes: 'საველე შენიშვნა',
        checkpoints: 'საკონტროლო წერტილი',
        nutritionPlans: 'კვების გეგმა',
        planExecutions: 'გეგმის შესრულება',
        purchaseOrders: 'შესყიდვის შეკვეთა',
        suppliers: 'მომწოდებელი',
        alerts: 'შეტყობინება',
    };
    const collectionLabelsEn: Record<string, string> = {
        inventoryItems: 'Inventory Stock',
        stockTransactions: 'Stock Usage',
        inventoryTransactions: 'Inventory Movement',
        plantationFeatures: 'Field Sector / Map Feature',
        layers: 'Map Layer',
        employees: 'Employee Profile',
        dailyLogs: 'Daily Attendance',
        transactions: 'Financial Entry',
        accounts: 'Account',
        machinery: 'Machinery',
        notes: 'Field Note',
        checkpoints: 'Checkpoint',
        nutritionPlans: 'Nutrition Plan',
        planExecutions: 'Plan Execution',
        purchaseOrders: 'Purchase Order',
        suppliers: 'Supplier',
        alerts: 'Notification',
    };

    const friendlyModule = isKa
        ? (collectionLabelsKa[collection] || 'სისტემური ჩანაწერი')
        : (collectionLabelsEn[collection] || 'System Record');
    const itemLabel =
        cleanStr(data.name) ||
        cleanStr(data.title) ||
        cleanStr(data.description) ||
        cleanStr(data.employeeName) ||
        cleanStr(data.reason) ||
        friendlyModule;

    return {
        headline: itemLabel === friendlyModule ? friendlyModule : `${friendlyModule}: ${itemLabel}`,
        sentence: isKa
            ? `${authorName}-მა ${formattedDateTime}-ზე ${actionVerbKa} ${friendlyModule}${itemLabel !== friendlyModule ? ` („${itemLabel}“)` : ''}. მოწყობილობა: ${deviceLabel}. მიზეზი: ${reasonText}.`
            : `${authorName} ${actionVerbEn} ${friendlyModule}${itemLabel !== friendlyModule ? ` ("${itemLabel}")` : ''} on ${formattedDateTime}. Device: ${deviceLabel}. Reason: ${reasonText}.`,
        reasonText,
        deviceLabel,
        formattedDateTime,
        authorName,
        badge: friendlyModule,
        badgeColor: 'bg-slate-600/25 text-slate-200 border-slate-500/30',
        moduleName: friendlyModule,
        statusLabel: statusMeta.label,
        statusTone: statusMeta.tone,
        metrics: [
            { label: isKa ? 'კატეგორია' : 'Category', value: friendlyModule },
            { label: isKa ? 'ავტორი' : 'Author', value: authorName },
            { label: isKa ? 'მოწყობილობა' : 'Device', value: deviceLabel },
        ],
        daysRemaining,
    };
}

// Human-readable field dictionary for Local vs Cloud Diff
const FIELD_LABELS_KA: Record<string, string> = {
    name: 'დასახელება',
    title: 'დავალების სახელი',
    workName: 'სამუშაოს სახელი',
    description: 'აღწერა',
    status: 'სტატუსი',
    priority: 'პრიორიტეტი',
    isUrgent: 'სასწრაფო',
    assigneeName: 'მუშა / შემსრულებელი',
    employeeName: 'თანამშრომელი',
    pickerName: 'მკრეფავი',
    sectorName: 'სექტორი',
    plotName: 'ნაკვეთი',
    netWeightKg: 'წმინდა წონა (კგ)',
    grossWeightKg: 'ბრუტო წონა (კგ)',
    tareWeightKg: 'ტარა (კგ)',
    boxCount: 'ყუთების რაოდენობა',
    sequentialBoxNo: 'ყუთის რიგითი #',
    variety: 'ჯიში',
    crateCode: 'QR / ყუთის კოდი',
    totalNetWeightKg: 'ჯამური წმინდა წონა (კგ)',
    totalBoxes: 'სულ ყუთები',
    weightEntryLocked: 'წონის შეყვანა დახურულია',
    currentStock: 'მიმდინარე მარაგი',
    quantity: 'რაოდენობა',
    amount: 'თანხა',
    date: 'თარიღი',
    plannedDate: 'დაგეგმილი თარიღი',
    scannedAt: 'აწონვის დრო',
    scannedBy: 'შემყვანი ოპერატორი',
    deviceName: 'მოწყობილობა',
    requiredWorkers: 'მუშების რაოდენობა',
};

const FIELD_LABELS_EN: Record<string, string> = {
    name: 'Name',
    title: 'Task Title',
    workName: 'Work Name',
    description: 'Description',
    status: 'Status',
    priority: 'Priority',
    isUrgent: 'Urgent',
    assigneeName: 'Assignee',
    employeeName: 'Employee',
    pickerName: 'Picker',
    sectorName: 'Sector',
    plotName: 'Plot',
    netWeightKg: 'Net Weight (kg)',
    grossWeightKg: 'Gross Weight (kg)',
    tareWeightKg: 'Tare (kg)',
    boxCount: 'Box Count',
    sequentialBoxNo: 'Box Sequence #',
    variety: 'Variety',
    crateCode: 'QR / Crate Code',
    totalNetWeightKg: 'Total Net Weight (kg)',
    totalBoxes: 'Total Boxes',
    weightEntryLocked: 'Weight Entry Locked',
    currentStock: 'Current Stock',
    quantity: 'Quantity',
    amount: 'Amount',
    date: 'Date',
    plannedDate: 'Planned Date',
    scannedAt: 'Weigh Time',
    scannedBy: 'Recorded By',
    deviceName: 'Device',
    requiredWorkers: 'Workers Count',
};

const IGNORED_DIFF_KEYS = new Set([
    'id', 'organizationId', 'syncStatus', 'isPendingSync', 'syncedAt',
    'offlineTimestamp', 'updatedAt', 'idempotencyToken', 'businessKey',
    'geometry', 'coordinates', 'bundledLines', 'bundledSeedlings'
]);

const formatDiffVal = (val: any, isKa: boolean): string => {
    if (val === null || val === undefined || val === '') return isKa ? '— (ცარიელი)' : '— (empty)';
    if (typeof val === 'boolean') return val ? (isKa ? 'დიახ' : 'Yes') : (isKa ? 'არა' : 'No');
    if (typeof val === 'number') return Number.isInteger(val) ? String(val) : val.toFixed(2);
    if (typeof val === 'string') {
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return formatGeorgianDateTime(val);
        return val.length > 90 ? `${val.slice(0, 90)}…` : val;
    }
    if (Array.isArray(val)) return isKa ? `${val.length} ელემენტი` : `${val.length} items`;
    if (typeof val === 'object') {
        if (val.name) return String(val.name);
        if (val.title) return String(val.title);
        return isKa ? 'სტრუქტურული მონაცემი' : 'Object data';
    }
    return String(val);
};

/**
 * Builds a clear, visual Local vs Cloud comparison with + (green) and - (red) rows
 * and a human-readable Georgian/English explanation.
 */
export function computeHumanDiff(
    localData: Record<string, any> | null | undefined,
    cloudData: Record<string, any> | null | undefined,
    isKa: boolean,
    itemLabel?: string
): HumanDiffReport {
    const hasLocal = Boolean(localData && typeof localData === 'object' && Object.keys(localData).length > 0);
    const hasCloud = Boolean(
        cloudData &&
        typeof cloudData === 'object' &&
        !cloudData._notFound &&
        !cloudData._error &&
        !cloudData._status &&
        Object.keys(cloudData).length > 0
    );

    const labels = isKa ? FIELD_LABELS_KA : FIELD_LABELS_EN;
    const allKeys = new Set<string>();
    if (hasLocal) Object.keys(localData!).forEach(k => { if (!IGNORED_DIFF_KEYS.has(k)) allKeys.add(k); });
    if (hasCloud) Object.keys(cloudData!).forEach(k => { if (!IGNORED_DIFF_KEYS.has(k)) allKeys.add(k); });

    const rows: DiffFieldRow[] = [];
    let addedCount = 0;
    let removedOrChangedCount = 0;

    allKeys.forEach((key) => {
        const lv = hasLocal ? localData![key] : undefined;
        const cv = hasCloud ? cloudData![key] : undefined;
        const lEmpty = lv === undefined || lv === null || lv === '';
        const cEmpty = cv === undefined || cv === null || cv === '';
        if (lEmpty && cEmpty) return;

        const lText = formatDiffVal(lv, isKa);
        const cText = formatDiffVal(cv, isKa);
        const fieldLabel = labels[key] || key;

        if (!lEmpty && cEmpty) {
            addedCount += 1;
            rows.push({ key, label: fieldLabel, kind: 'local_only', localValue: lText, cloudValue: cText });
        } else if (lEmpty && !cEmpty) {
            removedOrChangedCount += 1;
            rows.push({ key, label: fieldLabel, kind: 'cloud_only', localValue: lText, cloudValue: cText });
        } else if (lText !== cText) {
            removedOrChangedCount += 1;
            rows.push({ key, label: fieldLabel, kind: 'changed', localValue: lText, cloudValue: cText });
        } else {
            rows.push({ key, label: fieldLabel, kind: 'same', localValue: lText, cloudValue: cText });
        }
    });

    // Prioritize differences at the top
    rows.sort((a, b) => {
        const rank = { changed: 0, local_only: 1, cloud_only: 2, same: 3 };
        return rank[a.kind] - rank[b.kind];
    });

    const desc = itemLabel ? ` (${itemLabel})` : '';
    if (hasLocal && !hasCloud) {
        return {
            status: 'local_only',
            summaryText: isKa
                ? `აღნიშნული მონაცემი${desc} არსებობს მხოლოდ ამ მოწყობილობაზე (+) და არ არის ღრუბელზე (-). შეგიძლიათ ატვირთოთ ღრუბელზე, დატოვოთ ლოკალურზე 30 დღით ან წაშალოთ.`
                : `This record${desc} exists only on this local device (+) and is missing from Cloud (-). You can upload it to Cloud, keep locally for 30 days, or delete it.`,
            rows,
            addedCount: Math.max(addedCount, 1),
            removedOrChangedCount,
        };
    }

    if (!hasLocal && hasCloud) {
        return {
            status: 'cloud_only',
            summaryText: isKa
                ? `აღნიშნული მონაცემი${desc} ღრუბელზე არსებობს, მაგრამ ამ მოწყობილობაზე წაშლილია ან აკლია (-). გადამოწმების გარეშე გადაწერა შეჩერებულია.`
                : `This record${desc} exists in Cloud, but is deleted or missing locally (-). Silent overwrite is blocked pending review.`,
            rows,
            addedCount,
            removedOrChangedCount: Math.max(removedOrChangedCount, 1),
        };
    }

    if (addedCount > 0 || removedOrChangedCount > 0) {
        return {
            status: 'conflict',
            summaryText: isKa
                ? `ლოკალურ და ღრუბლოვან ვერსიებს შორის არის სხვაობა${desc}: წითლად (-) მონიშნული ველები განსხვავდება ან აკლია, მწვანედ (+) კი ლოკალურად დამატებულია. აირჩიეთ მოქმედება.`
                : `Local and Cloud versions differ${desc}: red (-) fields diverge or are missing, green (+) fields are added locally. Choose an action below.`,
            rows,
            addedCount,
            removedOrChangedCount,
        };
    }

    return {
        status: 'identical',
        summaryText: isKa
            ? `ლოკალური და ღრუბლოვანი მონაცემები${desc} სრულად ემთხვევა ერთმანეთს.`
            : `Local and Cloud versions${desc} match identically.`,
        rows,
        addedCount: 0,
        removedOrChangedCount: 0,
    };
}

/**
 * 30-day automatic local cache cleanup + Notification Bell alert generation.
 * Runs quickly in O(N) on localStorage without network overhead.
 */
export function runLocalCacheRetentionSweep(): {
    purgedCount: number;
    retainedCount: number;
    conflictCount: number;
    notices: LocalCacheRetentionNotice[];
} {
    if (typeof window === 'undefined') {
        return { purgedCount: 0, retainedCount: 0, conflictCount: 0, notices: [] };
    }

    const now = Date.now();
    let purgedCount = 0;
    let retainedCount = 0;
    let conflictCount = 0;
    let soonestDays = CACHE_RETENTION_DAYS;

    try {
        const raw = localStorage.getItem('agrimap-pending-sync');
        const queue: SyncLogEntry[] = raw ? JSON.parse(raw) : [];
        if (Array.isArray(queue) && queue.length > 0) {
            const kept: SyncLogEntry[] = [];
            for (const entry of queue) {
                if (!entry) continue;
                const retainUntilTs = (entry as any).retainUntil ? new Date((entry as any).retainUntil).getTime() : NaN;
                const createdTs = new Date(entry.timestamp || 0).getTime();
                const expiryTs = !Number.isNaN(retainUntilTs)
                    ? retainUntilTs
                    : (!Number.isNaN(createdTs) && createdTs > 0 ? createdTs + CACHE_RETENTION_MS : now + CACHE_RETENTION_MS);

                // Auto-purge anything older than 30 days (or already synced entries older than 7 days)
                if (now >= expiryTs) {
                    purgedCount += 1;
                    continue;
                }

                // Already cloud-synced entries should never bloat pending queue
                if (entry.status === 'cloud_synced') {
                    purgedCount += 1;
                    continue;
                }

                kept.push(entry);

                const daysLeft = Math.max(1, Math.ceil((expiryTs - now) / (24 * 60 * 60 * 1000)));
                if (entry.status === 'local_synced') {
                    retainedCount += 1;
                    if (daysLeft < soonestDays) soonestDays = daysLeft;
                } else if (entry.status === 'conflict' || entry.status === 'error') {
                    conflictCount += 1;
                } else if (entry.status === 'pending') {
                    if (daysLeft < soonestDays) soonestDays = daysLeft;
                }
            }

            if (purgedCount > 0) {
                localStorage.setItem('agrimap-pending-sync', JSON.stringify(kept));
                window.dispatchEvent(new CustomEvent('agrimap-sync-queue-updated'));
            }
        }
    } catch (e) {
        console.warn('[CacheRetention] Sweep failed:', e);
    }

    const notices: LocalCacheRetentionNotice[] = [];
    const nowIso = new Date().toISOString();

    if (retainedCount > 0) {
        notices.push({
            id: 'cache-retention-30d-active',
            titleKa: `ლოკალური ქეში (${retainedCount} ჩანაწერი • 30-დღიანი ვადა)`,
            titleEn: `Local Cache Retention (${retainedCount} items • 30-day TTL)`,
            messageKa: `მოწყობილობაზე დროებით დატოვებულია ${retainedCount} ჩანაწერი. ავტომატურ გასუფთავებამდე დარჩა ${soonestDays} დღე — ატვირთეთ ღრუბელზე /audit.html გვერდიდან, წინააღმდეგ შემთხვევაში ქეში თავისით წაიშლება.`,
            messageEn: `${retainedCount} record(s) are temporarily kept locally. Auto-cleanup in ${soonestDays} day(s) — upload via /audit.html or they will be automatically purged.`,
            severity: soonestDays <= 5 ? 'error' : 'warning',
            timestamp: nowIso,
            remainingDays: soonestDays,
            itemCount: retainedCount,
        });
    }

    if (conflictCount > 0) {
        notices.push({
            id: 'cache-sync-conflicts-pending',
            titleKa: `სინქრონიზაციის Diff გადამოწმება (${conflictCount})`,
            titleEn: `Sync Diff Verification Required (${conflictCount})`,
            messageKa: `${conflictCount} სადავო ან შეჩერებული ჩანაწერი ელოდება გადამოწმებას Local vs Cloud Diff-ში (/audit.html). გადამოწმების გარეშე გადაწერა დაბლოკილია.`,
            messageEn: `${conflictCount} disputed/blocked record(s) awaiting Local vs Cloud Diff verification in /audit.html. Silent overwrite is disabled.`,
            severity: 'warning',
            timestamp: nowIso,
            itemCount: conflictCount,
        });
    }

    if (purgedCount > 0) {
        notices.push({
            id: `cache-retention-purged-${new Date().toISOString().slice(0, 10)}`,
            titleKa: `პროგრამის ქეში ავტომატურად გასუფთავდა (${purgedCount})`,
            titleEn: `App Cache Auto-Cleaned (${purgedCount} items)`,
            messageKa: `წარმატებით გაგზავნილი ან 30-დღიანი ვადის გასული ${purgedCount} ჩანაწერი ავტომატურად წაიშალა მოწყობილობის ქეშიდან სისწრაფის შესანარჩუნებლად.`,
            messageEn: `${purgedCount} synced or 30-day expired cache entries were automatically purged to keep the device fast.`,
            severity: 'info',
            timestamp: nowIso,
            itemCount: purgedCount,
        });
    }

    try {
        localStorage.setItem(AUDIT_NOTIFICATION_KEY, JSON.stringify(notices));
        window.dispatchEvent(new CustomEvent('agrimap-cache-notices-updated'));
    } catch {}

    return { purgedCount, retainedCount, conflictCount, notices };
}

export function getLocalCacheRetentionNotices(): LocalCacheRetentionNotice[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(AUDIT_NOTIFICATION_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}
