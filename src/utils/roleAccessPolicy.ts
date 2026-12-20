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
    canSeeCommunicationHub: boolean;
    canSeeAiCrossModuleTab: boolean;
    canSeeAiMarketTab: boolean;
    canSeeMapToolsOnDashboard: boolean;
};

const EXECUTIVE_ROLES: Set<string> = new Set([
    'ROOT_SUPER_ADMIN',
    'Founder',
    'Co-Founder',
    'Admin',
    'company'
]);

export function resolveEffectiveRole(
    user: User | null | undefined,
    activeOrg?: Organization | null,
    memberships?: Membership[]
): UserRole {
    if (!user || user.isGuest) return 'Guest';
    if ((user.roles || []).includes('ROOT_SUPER_ADMIN')) return 'ROOT_SUPER_ADMIN';

    const activeMemberships = Array.isArray(memberships)
        ? memberships.filter(m => m.userId === user.id && (m.status === 'active' || !m.status))
        : [];

    if (activeOrg?.id && activeOrg.id !== 'ALL') {
        const current = activeMemberships.find(m => m.organizationId === activeOrg.id);
        if (current?.role) return current.role;
    }

    if (activeMemberships.length > 0) {
        // Prioritize highest operational specificity when viewing aggregated context
        const priority: UserRole[] = [
            'Founder',
            'Co-Founder',
            'Admin',
            'company',
            'Field Manager',
            'Agronomist',
            'Accountant',
            'Foreman',
            'Agro-Agent',
            'Buyer',
            'Employee',
            'worker',
            'Daily Worker'
        ];
        for (const p of priority) {
            if (activeMemberships.some(m => m.role === p)) return p;
        }
        return activeMemberships[0].role;
    }

    if (user.roles && user.roles.length > 0) {
        return user.roles[0];
    }

    return 'Independent';
}

export function isExecutiveRole(role: UserRole): boolean {
    return EXECUTIVE_ROLES.has(role);
}

export function isSpecialistRole(role: UserRole): boolean {
    return role === 'Agronomist' || role === 'Accountant' || role === 'Field Manager' || role === 'Foreman';
}

export function isWorkerRole(role: UserRole): boolean {
    return role === 'Employee' || role === 'worker' || role === 'Daily Worker';
}

/**
 * Strictly scopes which Dashboard widgets are visible & selectable for each role.
 * - Agronomist: plantations overview (dedicated component), weather, agronomy quick access, field/seedling/crops summary, onboarding/profile — NO finance/HR/hardware labs/market spam.
 * - Accountant: onboarding/profile, harvest pulse (summary), daily briefing — NO agronomy, NO field design/labs, NO hardware telemetry.
 * - Worker / Daily Worker / Employee: tasks, profile/onboarding, team comms — NO finance, NO labs, NO HR.
 * - Field Manager / Foreman: operational field widgets (weather, tasks, planner, field_summary, seedling_summary, harvest_pulse, attendance, team_hubs) — NO finance/founders.
 * - Founder / Co-Founder / Admin / ROOT: full suite.
 */
export function getRoleAllowedDashboardWidgets(role: UserRole): DashboardWidgetType[] {
    if (isExecutiveRole(role)) {
        return [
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
            'crops_summary'
        ];
    }

    if (role === 'Agronomist') {
        return [
            'profile_verification',
            'onboarding_navigator',
            'agronomy_quick',
            'weather',
            'field_summary',
            'seedling_summary',
            'crops_summary',
            'planner'
        ];
    }

    if (role === 'Accountant') {
        return [
            'profile_verification',
            'onboarding_navigator',
            'harvest_pulse',
            'daily_news'
        ];
    }

    if (role === 'Field Manager' || role === 'Foreman') {
        return [
            'profile_verification',
            'onboarding_navigator',
            'weather',
            'tasks',
            'planner',
            'field_summary',
            'seedling_summary',
            'harvest_pulse',
            'attendance',
            'team_hubs'
        ];
    }

    if (isWorkerRole(role)) {
        return [
            'profile_verification',
            'onboarding_navigator',
            'tasks',
            'team_hubs'
        ];
    }

    if (role === 'Guest') {
        return [
            'choose_goal',
            'guest_stats',
            'weather',
            'daily_news'
        ];
    }

    // Independent / Buyer / Agro-Agent / Agro-Shop
    return [
        'profile_verification',
        'onboarding_navigator',
        'choose_goal',
        'weather',
        'market_feed',
        'daily_news',
        'crops_summary'
    ];
}

/**
 * Role-based popup, floating widget, and system overlay suppression.
 */
export function getRolePopupCapabilities(role: UserRole, user?: User | null): RolePopupCapabilities {
    const executive = isExecutiveRole(role);
    const isRoot = Boolean(user?.roles?.includes('ROOT_SUPER_ADMIN') || role === 'ROOT_SUPER_ADMIN');
    const isGuest = role === 'Guest' || !user || Boolean(user.isGuest);

    return {
        canSeeLabsSwitcher: executive,
        canSeeLocalServerModal: executive || isRoot,
        canSeeDataAuditor: executive || isRoot,
        canSeeFloatingWeatherBadge: executive || role === 'Agronomist' || role === 'Field Manager' || role === 'Foreman',
        canSeeIntercomPopup: executive || role === 'Field Manager' || role === 'Foreman',
        canSeeFinancialWidgets: executive || role === 'Accountant',
        canSeeAdminBilling: executive || isRoot,
        canSeeGlobalAssistant: !isGuest,
        canSeeCommunicationHub: !isGuest,
        canSeeAiCrossModuleTab: executive || role === 'Agronomist' || role === 'Field Manager',
        canSeeAiMarketTab: executive || role === 'Buyer' || role === 'Agro-Agent' || role === 'Independent',
        canSeeMapToolsOnDashboard: executive || role === 'Field Manager' || role === 'Agronomist'
    };
}

/**
 * Strictly 4 primary mobile bottom-bar tabs per role (leaving slot #5 for "More" only when needed).
 * Guarantees clean mobile navigation without cramped 16-item horizontal scrollers.
 */
export function getRolePrimaryMobileTabs(role: UserRole): AppMode[] {
    if (role === 'Agronomist') {
        return ['dashboard', 'agronomy', 'ai', 'community'];
    }
    if (role === 'Accountant') {
        return ['dashboard', 'accounting', 'ai', 'community'];
    }
    if (isWorkerRole(role)) {
        return ['dashboard', 'my_work', 'community', 'ai'];
    }
    if (role === 'Field Manager' || role === 'Foreman') {
        return ['dashboard', 'tasks', 'design', 'harvesting'];
    }
    if (role === 'Guest') {
        return ['dashboard', 'ai', 'community', 'guide'];
    }
    if (isExecutiveRole(role)) {
        return ['dashboard', 'design', 'agronomy', 'ai'];
    }
    // Independent / Buyer / Agro-Agent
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
