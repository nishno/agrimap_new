import type { Employee, User } from '../types';

/**
 * Utility functions to strictly separate Permanent / Contract Staff from
 * Seasonal Pickers & Daily Laborers across all modules (Agronomy, Attendance,
 * Work Assignments, Inventory, Harvesting).
 */

const PRIVILEGED_STAFF_KEYWORDS = [
    'agronomist', 'აგრონომი',
    'manager', 'მენეჯერი',
    'admin', 'ადმინისტრატორი',
    'founder', 'დამფუძნებელი',
    'director', 'დირექტორი',
    'supervisor', 'ზედამხედველი',
    'specialist', 'სპეციალისტი',
    'technician', 'ტექნიკოსი',
    'engineer', 'ინჟინერი',
    'operator', 'ოპერატორი',
    'foreman', 'ბრიგადირი',
    'accountant', 'ბუღალტერი',
    'storekeeper', 'საწყობის',
    'warehouse', 'საწყობი',
    'driver', 'მძღოლი',
    'guard', 'დაცვა',
    'inspector', 'ინსპექტორი',
    'lead', 'ხელმძღვანელი',
];

const DAILY_WORKER_KEYWORDS = [
    'picker', 'მკრეფავი',
    'daily worker', 'დღიური მუშა', 'დღიური',
    'seasonal worker', 'seasonal picker', 'სეზონური',
    'daily laborer', 'laborer',
    'harvester', 'მომკრეფი',
    'მუშა',
];

const DAILY_EMPLOYEE_TYPES = new Set([
    'seasonal',
    'daily',
    'temporary',
    'picker',
    'harvester',
    'casual',
    'სეზონური',
    'დღიური',
    'მკრეფავი',
]);

const PERMANENT_EMPLOYEE_TYPES = new Set([
    'permanent',
    'contract',
    'full-time',
    'full time',
    'staff',
    'მუდმივი',
    'შტატიანი',
    'კონტრაქტორი',
]);

/**
 * Detects if an employee is a daily laborer, seasonal picker, or per-weight harvester.
 */
export function isDailyWorker(employee: Employee | Partial<Employee> | User | Partial<User> | null | undefined): boolean {
    if (!employee) return false;

    const roleStr = String((employee as any).role || '').trim().toLowerCase();
    const roleIdStr = String((employee as any).roleId || '').trim().toLowerCase();
    const rolesArr = Array.isArray((employee as any).roles)
        ? (employee as any).roles.map((r: any) => String(r).trim().toLowerCase())
        : [];
    const paymentType = String((employee as any).paymentType || '').trim().toLowerCase();
    const employeeType = String((employee as any).employeeType || '').trim().toLowerCase();

    // 1. Explicit daily/picker employeeType or per-weight payment always classifies as daily/seasonal worker
    if (paymentType === 'per_weight') {
        return true;
    }

    if (DAILY_EMPLOYEE_TYPES.has(employeeType)) {
        return true;
    }

    // 2. Explicit privileged management/specialist roles are NOT daily workers (unless per_weight/seasonal above)
    const isPrivilegedRole = PRIVILEGED_STAFF_KEYWORDS.some(
        pk => roleStr.includes(pk) || roleIdStr.includes(pk) || rolesArr.some((r: string) => r.includes(pk))
    );
    if (isPrivilegedRole) {
        return false;
    }

    // 3. Explicit daily/picker role keywords
    if (DAILY_WORKER_KEYWORDS.some(dk => roleStr.includes(dk) || roleIdStr.includes(dk) || rolesArr.some((r: string) => r.includes(dk)))) {
        return true;
    }

    // 4. Daily payment type (even if employeeType was left blank) classifies as daily worker
    if (paymentType === 'daily') {
        return true;
    }

    // 5. Auto-generated seasonal picker badge IDs (W-...)
    if ((employee as any).workerUniqueId && String((employee as any).workerUniqueId).startsWith('W-')) {
        return true;
    }

    // 6. Explicitly permanent/contract staff are NOT daily workers
    if (PERMANENT_EMPLOYEE_TYPES.has(employeeType) || paymentType === 'salary') {
        return false;
    }

    return false;
}

/**
 * Returns ONLY permanent / salaried / contract staff (excludes all seasonal pickers & daily laborers).
 */
export function getPermanentEmployees(employees: Employee[] = []): Employee[] {
    if (!Array.isArray(employees) || employees.length === 0) return [];
    return employees.filter(emp => !isDailyWorker(emp));
}

/**
 * Returns ONLY seasonal pickers & daily laborers (for Harvesting and separate Daily Workers tab).
 */
export function getDailyAndSeasonalWorkers(employees: Employee[] = []): Employee[] {
    if (!Array.isArray(employees) || employees.length === 0) return [];
    return employees.filter(emp => isDailyWorker(emp));
}

/**
 * Filters employees authorized to execute or log Agronomy plans (feeding, treatment, fertigation).
 * Strictly excludes all daily pickers and daily workers — never falls back to leaking daily workers.
 */
export function getAgronomyEligibleEmployees(employees: Employee[] = []): Employee[] {
    if (!Array.isArray(employees) || employees.length === 0) return [];

    const agronomyAllowedKeywords = [
        'agronomist', 'აგრონომი',
        'chief agronomist', 'მთავარი აგრონომი',
        'senior agronomist',
        'manager', 'მენეჯერი', 'field manager',
        'admin', 'ადმინისტრატორი',
        'founder', 'director', 'დირექტორი',
        'supervisor', 'ზედამხედველი',
        'specialist', 'სპეციალისტი',
        'fertigation',
        'technician', 'ტექნიკოსი',
        'operator', 'ოპერატორი',
        'foreman', 'ბრიგადირი',
    ];

    const permanentStaff = getPermanentEmployees(employees);

    const matched = permanentStaff.filter(emp => {
        const roleLower = String(emp.role || '').toLowerCase();
        const roleIdLower = String(emp.roleId || '').toLowerCase();
        const typeLower = String(emp.employeeType || '').toLowerCase();

        if (agronomyAllowedKeywords.some(k => roleLower.includes(k) || roleIdLower.includes(k) || typeLower.includes(k))) {
            return true;
        }

        if (emp.visibleModules && (emp.visibleModules.includes('agronomy') || emp.visibleModules.includes('admin'))) {
            return true;
        }

        if (PERMANENT_EMPLOYEE_TYPES.has(typeLower) || emp.paymentType === 'salary') {
            return true;
        }

        return false;
    });

    // If permanent staff exist without explicit role tags, return only verified permanent staff (never daily workers)
    return matched.length > 0 ? matched : permanentStaff;
}

/**
 * Filters employees eligible for Work Assignments & Planner task execution / leadership.
 * Strictly excludes seasonal pickers and daily laborers by default.
 */
export function getTaskEligibleEmployees(employees: Employee[] = []): Employee[] {
    if (!Array.isArray(employees) || employees.length === 0) return [];
    return getPermanentEmployees(employees);
}

/**
 * Filters employees authorized for Stock Management & Direct Charges.
 * Strictly excludes daily workers and pickers.
 */
export function getInventoryEligibleEmployees(employees: Employee[] = []): Employee[] {
    if (!Array.isArray(employees) || employees.length === 0) return [];

    const permanentStaff = getPermanentEmployees(employees);
    const invKeywords = [
        'manager', 'მენეჯერი',
        'admin', 'ადმინისტრატორი',
        'warehouse', 'storekeeper', 'საწყობ',
        'agronomist', 'აგრონომი',
        'founder', 'director', 'დირექტორი',
        'supervisor', 'ზედამხედველი',
        'operator', 'ოპერატორი',
        'specialist', 'სპეციალისტი',
        'accountant', 'ბუღალტერი',
    ];

    const matched = permanentStaff.filter(emp => {
        const roleLower = String(emp.role || '').toLowerCase();
        const typeLower = String(emp.employeeType || '').toLowerCase();
        if (invKeywords.some(k => roleLower.includes(k) || typeLower.includes(k))) return true;
        if (PERMANENT_EMPLOYEE_TYPES.has(typeLower) || emp.paymentType === 'salary') return true;
        return false;
    });

    return matched.length > 0 ? matched : permanentStaff;
}
