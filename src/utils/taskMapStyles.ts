import type { PlantationFeature, WorkAssignment } from '../types';
import { isValidCoordinate } from '../types';

export type TaskAreaCategory = 'task' | 'planning' | 'active_work';

export interface TaskVisualStyle {
    color: string;
    fillColor: string;
    fillOpacity: number;
    weight: number;
    dashArray: string;
    category: TaskAreaCategory;
    isUrgent: boolean;
    isCompleted: boolean;
    isActive: boolean;
    label: string;
    statusLabel: string;
    badgeBg: string;
    badgeText: string;
    badgeBorder: string;
}

/**
 * Strictly separates informative Task / Planning / Work Area polygons (drawn in Planner or Tasks & Works)
 * from plantation Sectors & Boundaries (drawn in Map Planner where trenches & seedlings live).
 */
export function isTaskAreaFeature(feature: PlantationFeature | null | undefined, workAssignments?: WorkAssignment[]): boolean {
    if (!feature) return false;
    if (feature.type === 'sector' || feature.type === 'boundary') return false;
    if (String(feature.id).startsWith('boundary-')) return false;
    if (feature.type !== 'area') return false;

    const f: any = feature;
    // Map Planner sectors with crops or generated trenches/rows are NEVER task areas
    if (f.cropType || f.cropId || (Array.isArray(f.bundledLines) && f.bundledLines.length > 0)) {
        return false;
    }

    if (String(feature.id).startsWith('task-area-') || String(feature.id).startsWith('work-area-')) return true;
    if (f.source === 'planner' || f.source === 'tasks' || f.source === 'remainder') return true;
    if (f.monitoringType === 'task' || f.monitoringType === 'work') return true;
    if (Boolean(f.linkedTaskId) || Boolean(f.taskCategory)) return true;

    // Fallback: check if a planner/task work assignment links directly via linkedFeatureId
    if (workAssignments && workAssignments.length > 0) {
        const linked = workAssignments.some((w) => w.linkedFeatureId === feature.id);
        if (linked) return true;
    }

    return false;
}

/**
 * Returns true strictly for Map Planner plantation Sectors / Plots (deletable ONLY inside Map Planner).
 */
export function isMapPlannerSector(feature: PlantationFeature | null | undefined, workAssignments?: WorkAssignment[]): boolean {
    if (!feature) return false;
    if (feature.type === 'boundary' || String(feature.id).startsWith('boundary-')) return false;
    if (feature.type === 'sector') return true;
    if (feature.type === 'area') {
        return !isTaskAreaFeature(feature, workAssignments);
    }
    return false;
}

export function resolveTaskCategory(
    status?: string,
    taskCategory?: TaskAreaCategory
): TaskAreaCategory {
    if (taskCategory === 'active_work' || taskCategory === 'planning' || taskCategory === 'task') {
        if (status === 'active') return 'active_work';
        return taskCategory;
    }
    if (status === 'active') return 'active_work';
    if (status === 'planned') return 'planning';
    return 'task';
}

export function getTaskVisualStyle(params: {
    status?: string;
    priority?: string;
    taskCategory?: TaskAreaCategory;
    isUrgent?: boolean;
    customColor?: string;
    isKa?: boolean;
}): TaskVisualStyle {
    const { status, priority, taskCategory, customColor, isKa } = params;
    const isCompleted = status === 'completed';
    const isUrgent = Boolean(params.isUrgent || priority === 'urgent');
    const category = resolveTaskCategory(status, taskCategory);
    const isActive = status === 'active' || category === 'active_work';
    const overrideHex = customColor && /^#[0-9a-f]{3,8}$/i.test(customColor) ? customColor : undefined;

    if (isCompleted) {
        return {
            color: '#10b981',
            fillColor: '#10b981',
            fillOpacity: 0.28,
            weight: 3,
            dashArray: '4, 4',
            category,
            isUrgent,
            isCompleted: true,
            isActive: false,
            label: isKa ? 'შესრულებული' : 'Completed',
            statusLabel: isKa ? 'შესრულებული' : 'Completed',
            badgeBg: 'bg-emerald-100',
            badgeText: 'text-emerald-800',
            badgeBorder: 'border-emerald-300',
        };
    }

    if (isUrgent) {
        const c = overrideHex || '#dc2626';
        return {
            color: c,
            fillColor: overrideHex || '#ef4444',
            fillOpacity: 0.30,
            weight: 3.5,
            dashArray: '8, 4',
            category,
            isUrgent: true,
            isCompleted: false,
            isActive,
            label: isActive
                ? (isKa ? 'მიმდინარე (სასწრაფო)' : 'Active (Urgent)')
                : category === 'planning'
                  ? (isKa ? 'დაგეგმვა (სასწრაფო)' : 'Planning (Urgent)')
                  : (isKa ? 'დავალება (სასწრაფო)' : 'Task (Urgent)'),
            statusLabel: isKa ? 'სასწრაფო' : 'Urgent',
            badgeBg: 'bg-red-100',
            badgeText: 'text-red-800',
            badgeBorder: 'border-red-300',
        };
    }

    if (priority === 'high') {
        const c = overrideHex || '#ef4444';
        return {
            color: c,
            fillColor: c,
            fillOpacity: 0.28,
            weight: 3,
            dashArray: '6, 4',
            category,
            isUrgent: false,
            isCompleted: false,
            isActive,
            label: isActive
                ? (isKa ? 'მიმდინარე სამუშაო' : 'Active Work')
                : category === 'planning'
                  ? (isKa ? 'დაგეგმვა' : 'Planning')
                  : (isKa ? 'დავალება' : 'Task'),
            statusLabel: isKa ? 'მაღალი' : 'High',
            badgeBg: 'bg-rose-100',
            badgeText: 'text-rose-800',
            badgeBorder: 'border-rose-300',
        };
    }

    if (isActive) {
        const c = overrideHex || '#f59e0b';
        return {
            color: c,
            fillColor: c,
            fillOpacity: 0.28,
            weight: 3,
            dashArray: '6, 4',
            category: 'active_work',
            isUrgent: false,
            isCompleted: false,
            isActive: true,
            label: isKa ? 'მიმდინარე სამუშაო' : 'Active Work',
            statusLabel: isKa ? 'მიმდინარე' : 'In Progress',
            badgeBg: 'bg-amber-100',
            badgeText: 'text-amber-900',
            badgeBorder: 'border-amber-300',
        };
    }

    if (category === 'planning') {
        const c = overrideHex || '#8b5cf6';
        return {
            color: c,
            fillColor: c,
            fillOpacity: 0.24,
            weight: 2.5,
            dashArray: '8, 6',
            category: 'planning',
            isUrgent: false,
            isCompleted: false,
            isActive: false,
            label: isKa ? 'დაგეგმვა' : 'Planning',
            statusLabel: isKa ? 'დაგეგმილი' : 'Planned',
            badgeBg: 'bg-violet-100',
            badgeText: 'text-violet-800',
            badgeBorder: 'border-violet-300',
        };
    }

    const c = overrideHex || (priority === 'low' ? '#64748b' : '#0891b2');
    return {
        color: c,
        fillColor: overrideHex || (priority === 'low' ? '#64748b' : '#06b6d4'),
        fillOpacity: 0.26,
        weight: 3,
        dashArray: '6, 4',
        category: 'task',
        isUrgent: false,
        isCompleted: false,
        isActive: false,
        label: isKa ? 'დავალება' : 'Task',
        statusLabel: isKa ? 'დანიშნული' : 'Assigned',
        badgeBg: 'bg-cyan-100',
        badgeText: 'text-cyan-900',
        badgeBorder: 'border-cyan-300',
    };
}

export function getWorkerActionLabel(status?: string, taskCategory?: TaskAreaCategory, isKa?: boolean): string {
    if (status === 'completed') {
        return isKa ? 'შეასრულა' : 'Completed by';
    }
    if (status === 'active' || taskCategory === 'active_work') {
        return isKa ? 'ასრულებს' : 'Working';
    }
    return isKa ? 'უნდა შეასრულოს' : 'Needed';
}

function pointInPolygon(point: [number, number], vs: [number, number][]): boolean {
    const x = point[0];
    const y = point[1];
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const xi = vs[i][0], yi = vs[i][1];
        const xj = vs[j][0], yj = vs[j][1];
        const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-12) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

/**
 * Finds the Sector or Plantation Area containing the centroid of a drawn Task polygon.
 */
export function detectContainingSector(
    polygonGeom: [number, number][],
    plantationFeatures: PlantationFeature[]
): { id: string; name: string } | null {
    if (!Array.isArray(polygonGeom) || polygonGeom.length < 3) return null;
    let sumLat = 0;
    let sumLng = 0;
    let validCount = 0;
    for (const p of polygonGeom) {
        if (isValidCoordinate(p)) {
            sumLat += Number(p[0]);
            sumLng += Number(p[1]);
            validCount++;
        }
    }
    if (validCount === 0) return null;
    const centroid: [number, number] = [sumLat / validCount, sumLng / validCount];

    const candidates = plantationFeatures.filter((f) => isMapPlannerSector(f));

    // Prefer explicit 'sector' features before general 'area' features
    candidates.sort((a, b) => (a.type === 'sector' ? -1 : 1) - (b.type === 'sector' ? -1 : 1));

    for (const sec of candidates) {
        let geom: any = sec.geometry;
        if (typeof geom === 'string') {
            try { geom = JSON.parse(geom); } catch { continue; }
        }
        if (!Array.isArray(geom) || geom.length < 3) continue;
        const pts: [number, number][] = geom
            .filter((p: any) => isValidCoordinate(p))
            .map((p: any) => [Number(p[0]), Number(p[1])]);
        if (pts.length >= 3 && pointInPolygon(centroid, pts)) {
            return { id: sec.id, name: sec.name || 'Sector' };
        }
    }

    return null;
}

/**
 * Determines whether a WorkAssignment should be visible inside Tasks & Works (TasksAndWorksView / WorkManager).
 * Planned tasks from the Planner module ONLY transfer into Tasks & Works when the user explicitly toggles
 * the "Send to Tasks & Works" button/checkbox (`addToWorkAssignment === true`).
 */
export function isVisibleInWorkAndTasks(w: WorkAssignment): boolean {
    if (!w || !w.id) return false;
    if (w.source !== 'planner') return true;
    return Boolean(w.addToWorkAssignment);
}
