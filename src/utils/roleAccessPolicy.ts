import type { AppMode, DashboardWidgetType, Membership, Organization, User, UserRole } from '../types';

export type RolePopupCapabilities = {
    canSeeLabsSwitcher: boolean;
    canSeeLocalServerModal: boolean;
    canSeeDataAuditor: boolean;
    canSeeFloatingWeatherBadge: boolean;
    canSeeIntercomPopup: boolean;
    canSeeFinancialWidgets: boolean;
    canSeeAdminBilling: boolean;
    canSeeGlobalAssistant: boolean;
    canSeeFloatingAssistantLauncher: boolean;
    canSeeCommunicationHub: boolean;
    canSeeAiCrossModuleTab: boolean;
    canSeeAiMarketTab: boolean;
    canSeeMapToolsOnDashboard: boolean;
    canSeeTechnicalSettings: boolean;
};

const SYSTEM_ADMIN_EMAILS = new Set([
    'admin@agrimap.io',
    'nishno@agrimap.pro',
    'giorgi.nishno@gmail.com',
    'giorgi@agrimap.pro'
]);

const EXECUTIVE_ROLES: Set<string> = new Set([
    'ROOT_SUPER_ADMIN',
    'Founder',
    'Co-Founder',
    'Admin',
    'company'
]);

export const ROLE_HIERARCHY_PRIORITY: UserRole[] = [
    'ROOT_SUPER_ADMIN',
    'Founder',
    'Co-Founder',
    'Admin',
    'company',
    'Field Manager',
    'Agronomist',
    'Accountant',
    'Foreman',
    'Agro-Agent',
    'Agro-Shop',
    'Buyer',
    'Employee',
    'worker',
    'Daily Worker',
    'Independent',
    'Guest'
];

/**
 * Tier 1: Platform Root / System Admin / Super User.
 * Always supersedes any secondary/legacy role tags (such as Guest or worker)
 * and holds strictly expanded system-wide privileges beyond Founder/Admin/Manager.
 */
export function isRootOrSystemAdmin(user?: User | null): boolean {
    if (!user) return false;
    if ((user as any)?.isSystemAdmin === true) return true;

    const emailLower = String(user.email || '').trim().toLowerCase();
    if (
        emailLower &&
        (SYSTEM_ADMIN_EMAILS.has(emailLower) ||
            emailLower.endsWith('@agrimap.pro') ||
            emailLower.endsWith('.agrimap.pro') ||
            emailLower.endsWith('@agrimap.io'))
    ) {
        return true;
    }

    const singleRole = String((user as any).role || '').trim().toLowerCase();
    if (
        singleRole === 'root_super_admin' ||
        singleRole === 'root' ||
        singleRole === 'super_admin' ||
        singleRole === 'system_admin'
    ) {
        return true;
    }

    const rolesList = Array.isArray(user.roles) ? user.roles : [];
    return rolesList.some(r => {
        const lower = String(r || '').trim().toLowerCase();
        return (
            lower === 'root_super_admin' ||
            lower === 'root' ||
            lower === 'super_admin' ||
            lower === 'system_admin'
        );
    });
}

/**
 * Company roles configurable by a Founder/Admin inside the Role Module Visibility Matrix.
 */
export const FOUNDER_CONFIGURABLE_ROLES: UserRole[] = [
    'Agronomist',
    'Field Manager',
    'Foreman',
    'Accountant',
    'Employee',
    'Daily Worker'
];

/**
 * Operational modules that a Founder can toggle ON/OFF per company role.
 */
export const FOUNDER_CONFIGURABLE_MODULES: Array<{
    mode: AppMode;
    labelKa: string;
    labelEn: string;
    category: 'operations' | 'collaboration';
}> = [
    { mode: 'design', labelKa: 'რუკა & დაგეგმვა', labelEn: 'Map Planner', category: 'operations' },
    { mode: 'agronomy', labelKa: 'აგრონომია', labelEn: 'Agronomy', category: 'operations' },
    { mode: 'tasks', labelKa: 'დავალებები', labelEn: 'Tasks', category: 'operations' },
    { mode: 'harvesting', labelKa: 'კრეფა / მოსავალი', labelEn: 'Harvesting', category: 'operations' },
    { mode: 'stock', labelKa: 'საწყობი', labelEn: 'Stock', category: 'operations' },
    { mode: 'accounting', labelKa: 'ბუღალტერია', labelEn: 'Accounting', category: 'operations' },
    { mode: 'system', labelKa: 'ველის მართვა', labelEn: 'Field Ops', category: 'operations' },
    { mode: 'marketplace', labelKa: 'მარკეტი', labelEn: 'Marketplace', category: 'collaboration' },
    { mode: 'ai', labelKa: 'AI ანალიტიკოსი', labelEn: 'AI Planner', category: 'collaboration' },
    { mode: 'community', labelKa: 'კომუნიკატორი', labelEn: 'Communicator', category: 'collaboration' },
    { mode: 'my_work', labelKa: 'ჩემი საქმე', labelEn: 'My Work', category: 'collaboration' }
];

export function resolveEffectiveRole(
    user: User | null | undefined,
    activeOrg?: Organization | null,
    memberships?: Membership[]
): UserRole {
    if (!user) return 'Guest';
    // Tier 1 precedence: Root / System Admin is never downgraded by legacy Guest or worker tags
    if (isRootOrSystemAdmin(user)) return 'ROOT_SUPER_ADMIN';
    if (user.isGuest) return 'Guest';

    const activeMemberships = Array.isArray(memberships)
        ? memberships.filter(m => m.userId === user.id && (m.status === 'active' || !m.status))
        : [];

    if (activeOrg?.id && activeOrg.id !== 'ALL') {
        const current = activeMemberships.find(m => m.organizationId === activeOrg.id);
        if (current?.role) return current.role;
        if (activeOrg.createdBy && activeOrg.createdBy === user.id) return 'Founder';
    }

    if (activeMemberships.length > 0) {
        for (const p of ROLE_HIERARCHY_PRIORITY) {
            if (activeMemberships.some(m => m.role === p)) return p;
        }
        return activeMemberships[0].role;
    }

    if (user.roles && user.roles.length > 0) {
        for (const p of ROLE_HIERARCHY_PRIORITY) {
            if (user.roles.includes(p)) return p;
        }
        return user.roles[0];
    }

    return 'Independent';
}

export function isExecutiveRole(role: UserRole): boolean {
    return EXECUTIVE_ROLES.has(role);
}

/**
 * Strict Harvest Live Monitoring & Financials gate:
 * ONLY Tier 1 (Root / System Admin / Super User) and Tier 2 (Founder / Co-Founder / Admin / company)
 * can view Harvest Live Monitoring dashboards, OPEX, payroll, and revenue totals.
 * Field Managers, Foremen, Weighers, Workers, Daily Workers, and Guests are strictly limited to Weigh Station operations.
 */
export function canAccessHarvestLiveMonitoringAndFinancials(
    user?: User | null,
    activeOrg?: Organization | null,
    memberships?: Membership[]
): boolean {
    if (!user) return false;
    if (isRootOrSystemAdmin(user)) return true;
    if (user.isGuest) return false;

    const effective = resolveEffectiveRole(user, activeOrg, memberships);
    if (EXECUTIVE_ROLES.has(effective)) return true;

    if (activeOrg?.createdBy && activeOrg.createdBy === user.id) return true;
    return false;
}

export function isSpecialistRole(role: UserRole): boolean {
    return role === 'Agronomist' || role === 'Accountant' || role === 'Field Manager' || role === 'Foreman';
}

export function isWorkerRole(role: UserRole): boolean {
    return role === 'Employee' || role === 'worker' || role === 'Daily Worker';
}

/**
 * Direct Role Landing: determines which module a user should open immediately upon
 * signing in or switching company context (falls back safely to 'dashboard' if unpermitted).
 */
export function getRoleDefaultLandingMode(
    role: UserRole,
    checkPermission: (mode: AppMode) => boolean
): AppMode {
    const preferredByRole: Partial<Record<UserRole, AppMode[]>> = {
        Agronomist: ['agronomy', 'dashboard'],
        Accountant: ['accounting', 'dashboard'],
        'Field Manager': ['tasks', 'harvesting', 'design', 'dashboard'],
        Foreman: ['tasks', 'harvesting', 'dashboard'],
        Employee: ['my_work', 'tasks', 'dashboard'],
        worker: ['my_work', 'dashboard'],
        'Daily Worker': ['my_work', 'dashboard'],
        Buyer: ['marketplace', 'dashboard'],
        'Agro-Agent': ['marketplace', 'community', 'dashboard'],
        'Agro-Shop': ['marketplace', 'dashboard'],
        Founder: ['dashboard'],
        'Co-Founder': ['dashboard'],
        Admin: ['dashboard'],
        company: ['dashboard'],
        ROOT_SUPER_ADMIN: ['dashboard'],
        Independent: ['dashboard'],
        Guest: ['dashboard']
    };

    const candidates = preferredByRole[role] || ['dashboard'];
    for (const mode of candidates) {
        if (checkPermission(mode)) return mode;
    }
    return 'dashboard';
}

/**
 * Allowed Dashboard widgets per role for the customizable Workspace grid.
 * Every widget toggled visible by the user in Workspace Manager renders on the Dashboard.
 */
const ALL_DASHBOARD_WIDGETS: DashboardWidgetType[] = [
    'profile_verification',
    'onboarding_navigator',
    'system_command_center',
    'ai_stream',
    'choose_goal',
    'agronomy_quick',
    'tasks',
    'planner',
    'weather',
    'hardware_labs',
    'team_hubs',
    'field_summary',
    'seedling_summary',
    'harvest_pulse',
    'attendance',
    'market_feed',
    'daily_news',
    'guest_stats',
    'crops_summary'
];

export function getRoleAllowedDashboardWidgets(role: UserRole): DashboardWidgetType[] {
    if (isExecutiveRole(role)) {
        return [...ALL_DASHBOARD_WIDGETS];
    }

    if (role === 'Agronomist') {
        return [
            'agronomy_quick',
            'field_summary',
            'seedling_summary',
            'crops_summary',
            'weather',
            'tasks',
            'planner',
            'ai_stream',
            'hardware_labs',
            'harvest_pulse',
            'team_hubs',
            'daily_news',
            'profile_verification',
            'onboarding_navigator',
            'choose_goal',
            'guest_stats'
        ];
    }

    if (role === 'Accountant') {
        return [
            'harvest_pulse',
            'attendance',
            'market_feed',
            'daily_news',
            'tasks',
            'planner',
            'field_summary',
            'crops_summary',
            'team_hubs',
            'profile_verification',
            'onboarding_navigator',
            'choose_goal',
            'guest_stats'
        ];
    }

    if (role === 'Field Manager' || role === 'Foreman') {
        return [
            'tasks',
            'planner',
            'harvest_pulse',
            'attendance',
            'field_summary',
            'seedling_summary',
            'weather',
            'agronomy_quick',
            'hardware_labs',
            'team_hubs',
            'crops_summary',
            'daily_news',
            'profile_verification',
            'onboarding_navigator',
            'choose_goal'
        ];
    }

    if (isWorkerRole(role)) {
        return [
            'tasks',
            'planner',
            'team_hubs',
            'attendance',
            'weather',
            'daily_news',
            'profile_verification',
            'onboarding_navigator',
            'choose_goal'
        ];
    }

    if (role === 'Guest') {
        return [
            'choose_goal',
            'weather',
            'daily_news',
            'market_feed',
            'guest_stats',
            'profile_verification',
            'onboarding_navigator'
        ];
    }

    // Independent / Buyer / Agro-Agent / Agro-Shop
    return [
        'choose_goal',
        'weather',
        'market_feed',
        'crops_summary',
        'daily_news',
        'tasks',
        'planner',
        'field_summary',
        'seedling_summary',
        'harvest_pulse',
        'agronomy_quick',
        'team_hubs',
        'profile_verification',
        'onboarding_navigator',
        'guest_stats'
    ];
}

/**
 * Role-based popup, floating widget, and technical tool governance.
 * Corner floating badges, weather pills, intercom popups, and floating FABs are hidden by default.
 * Technical controls (Local Server, Data Auditor, Labs, Logs) are gated strictly inside Founder/Root Settings.
 */
export function getRolePopupCapabilities(role: UserRole, user?: User | null): RolePopupCapabilities {
    const isRoot = isRootOrSystemAdmin(user) || role === 'ROOT_SUPER_ADMIN';
    const executive = isRoot || isExecutiveRole(role);
    const isGuest = !isRoot && (role === 'Guest' || !user || Boolean(user.isGuest));

    return {
        canSeeLabsSwitcher: false,
        // Tier 1 exclusive platform infrastructure controls (strictly expanded beyond Founder/Admin/Manager)
        canSeeLocalServerModal: isRoot,
        canSeeDataAuditor: isRoot,
        canSeeFloatingWeatherBadge: false,
        canSeeIntercomPopup: false,
        // Tier 1 & Tier 2 company executive / accountant controls
        canSeeFinancialWidgets: executive || role === 'Accountant',
        canSeeAdminBilling: executive,
        canSeeGlobalAssistant: !isGuest,
        canSeeFloatingAssistantLauncher: false,
        canSeeCommunicationHub: !isGuest,
        canSeeAiCrossModuleTab: executive || role === 'Agronomist' || role === 'Field Manager',
        canSeeAiMarketTab: executive || role === 'Buyer' || role === 'Agro-Agent' || role === 'Independent',
        canSeeMapToolsOnDashboard: false,
        canSeeTechnicalSettings: executive
    };
}

/**
 * Strictly 4 primary mobile bottom-bar tabs per role (leaving slot #5 for "More" only when needed).
 * Guarantees clean mobile navigation with >=44px touch targets and zero crowded scrollbars.
 */
export function getRolePrimaryMobileTabs(role: UserRole): AppMode[] {
    if (role === 'Agronomist') {
        return ['agronomy', 'dashboard', 'ai', 'community'];
    }
    if (role === 'Accountant') {
        return ['accounting', 'dashboard', 'ai', 'community'];
    }
    if (isWorkerRole(role)) {
        return ['my_work', 'dashboard', 'community', 'ai'];
    }
    if (role === 'Field Manager' || role === 'Foreman') {
        return ['tasks', 'harvesting', 'design', 'dashboard'];
    }
    if (role === 'Buyer' || role === 'Agro-Agent' || role === 'Agro-Shop') {
        return ['marketplace', 'dashboard', 'community', 'ai'];
    }
    if (role === 'Guest') {
        return ['dashboard', 'ai', 'community', 'guide'];
    }
    if (isExecutiveRole(role)) {
        return ['dashboard', 'design', 'tasks', 'harvesting'];
    }
    // Independent
    return ['dashboard', 'ai', 'community', 'my_work'];
}

export function getRoleLabelKa(role: UserRole, isKa: boolean): string {
    const map: Record<string, { ka: string; en: string }> = {
        ROOT_SUPER_ADMIN: { ka: 'სუპერ ადმინი', en: 'Super Admin' },
        Founder: { ka: 'დამფუძნებელი', en: 'Founder' },
        'Co-Founder': { ka: 'თანადამფუძნებელი', en: 'Co-Founder' },
        Admin: { ka: 'ადმინისტრატორი', en: 'Admin' },
        company: { ka: 'კომპანია', en: 'Company' },
        Agronomist: { ka: 'აგრონომი', en: 'Agronomist' },
        Accountant: { ka: 'ბუღალტერი', en: 'Accountant' },
        'Field Manager': { ka: 'ველის მენეჯერი', en: 'Field Manager' },
        Foreman: { ka: 'ბრიგადირი', en: 'Foreman' },
        Employee: { ka: 'თანამშრომელი', en: 'Employee' },
        worker: { ka: 'მუშაკი', en: 'Worker' },
        'Daily Worker': { ka: 'დღიური მუშაკი', en: 'Daily Worker' },
        Independent: { ka: 'ფერმერი', en: 'Independent' },
        Buyer: { ka: 'შემსყიდველი', en: 'Buyer' },
        'Agro-Agent': { ka: 'აგრო-აგენტი', en: 'Agro-Agent' },
        'Agro-Shop': { ka: 'აგრო-მაღაზია', en: 'Agro-Shop' },
        Guest: { ka: 'სტუმარი', en: 'Guest' }
    };
    const found = map[role] || { ka: role, en: role };
    return isKa ? found.ka : found.en;
}
