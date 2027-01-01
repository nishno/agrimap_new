import { AppMode } from '../types';

export const APP_MODE_TO_PATH: Record<AppMode, string> = {
  dashboard: '/dashboard',
  profile: '/my-profile',
  my_work: '/my-profile/earnings',
  marketplace: '/marketplace',
  ai: '/ai-analyst',
  community: '/communicator',
  harvesting: '/harvesting',
  tasks: '/tasks',
  stock: '/stock',
  accounting: '/accounting',
  agronomy: '/agronomy',
  design: '/map-planner',
  system: '/field-manager',
  founders: '/hr-company-vaults',
  tools: '/tools',
  labs: '/labs',
  logs: '/logs',
  admin: '/admin',
  guide: '/help-guide',
  personalization: '/personalization',
  onboarding: '/onboarding',
  invitations: '/invitations',
};

const PATH_TO_APP_MODE: Record<string, AppMode> = Object.entries(APP_MODE_TO_PATH).reduce(
  (acc, [mode, path]) => {
    acc[path] = mode as AppMode;
    return acc;
  },
  {} as Record<string, AppMode>
);

// Additional friendly aliases
PATH_TO_APP_MODE['/'] = 'dashboard';
PATH_TO_APP_MODE['/my-work'] = 'my_work';
PATH_TO_APP_MODE['/profile'] = 'profile';
PATH_TO_APP_MODE['/earnings'] = 'my_work';
PATH_TO_APP_MODE['/help'] = 'guide';
PATH_TO_APP_MODE['/map'] = 'design';
PATH_TO_APP_MODE['/fields'] = 'system';
PATH_TO_APP_MODE['/hr'] = 'founders';
PATH_TO_APP_MODE['/founders'] = 'founders';

export function isReservedStandalonePath(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return (
    normalized.startsWith('/modern-preview') ||
    normalized.startsWith('/external') ||
    normalized.startsWith('/api/') ||
    normalized === '/vision' ||
    normalized === '/vision.html' ||
    normalized === '/drone' ||
    normalized === '/drone.html' ||
    normalized === '/gps' ||
    normalized === '/gps.html' ||
    normalized === '/hardware' ||
    normalized === '/hardware.html' ||
    normalized === '/admin.html' ||
    normalized === '/audit' ||
    normalized === '/audit.html' ||
    normalized === '/3d' ||
    normalized === '/3d.html'
  );
}

export function getPathForAppMode(mode: AppMode): string {
  return APP_MODE_TO_PATH[mode] || '/dashboard';
}

export function parsePathToAppMode(pathname: string): AppMode | null {
  if (!pathname || isReservedStandalonePath(pathname)) return null;
  const cleaned = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (PATH_TO_APP_MODE[cleaned]) {
    return PATH_TO_APP_MODE[cleaned];
  }
  // Match longest prefix if sub-path exists (e.g. /my-profile/earnings/...)
  const sortedEntries = Object.entries(PATH_TO_APP_MODE)
    .filter(([path]) => path !== '/')
    .sort((a, b) => b[0].length - a[0].length);
  for (const [path, mode] of sortedEntries) {
    if (cleaned === path || cleaned.startsWith(`${path}/`)) {
      return mode;
    }
  }
  return null;
}

export function getAppModeLabel(mode: AppMode, isKa: boolean): string {
  const labels: Record<AppMode, { en: string; ka: string }> = {
    dashboard: { en: 'Dashboard', ka: 'დაფა' },
    profile: { en: 'My Profile', ka: 'ჩემი პროფილი' },
    my_work: { en: 'Work & Earnings', ka: 'სამუშაო და შემოსავალი' },
    marketplace: { en: 'Marketplace', ka: 'მარკეტპლეისი' },
    ai: { en: 'AI Analyst', ka: 'AI ანალიტიკოსი' },
    community: { en: 'Communicator', ka: 'კომუნიკატორი' },
    harvesting: { en: 'Harvesting', ka: 'მოსავლის აღება' },
    tasks: { en: 'Tasks & HR', ka: 'დავალებები და HR' },
    stock: { en: 'Inventory & Stock', ka: 'საწყობი და მარაგები' },
    accounting: { en: 'Accounting', ka: 'ბუღალტერია' },
    agronomy: { en: 'Agronomy', ka: 'აგრონომია' },
    design: { en: 'Map Planner', ka: 'რუკის დაგეგმვა' },
    system: { en: 'Field Manager', ka: 'ნაკვეთების მართვა' },
    founders: { en: 'HR & Company Vaults', ka: 'HR და კომპანიის სეიფი' },
    tools: { en: 'Tools', ka: 'ინსტრუმენტები' },
    labs: { en: 'Hardware Labs', ka: 'ლაბორატორია' },
    logs: { en: 'Activity Logs', ka: 'აქტივობის ჟურნალი' },
    admin: { en: 'Admin Panel', ka: 'ადმინ პანელი' },
    guide: { en: 'Help & SOP Guide', ka: 'დახმარება და SOP' },
    personalization: { en: 'Personalization', ka: 'პერსონალიზაცია' },
    onboarding: { en: 'Onboarding', ka: 'პირველადი დაყენება' },
    invitations: { en: 'Invitations', ka: 'მოწვევები' },
  };
  const entry = labels[mode];
  return entry ? (isKa ? entry.ka : entry.en) : mode;
}
