import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
    Search, 
    Command, 
    X, 
    Sliders, 
    MapPin, 
    Users, 
    CheckSquare, 
    Package, 
    Building2, 
    Sparkles, 
    Moon, 
    Sun, 
    Palette, 
    Globe, 
    DollarSign, 
    Cloud, 
    Database, 
    Shield, 
    Key, 
    Video, 
    MessageSquare, 
    Folder, 
    Save, 
    BookOpen, 
    Bell, 
    ArrowRight, 
    CornerDownLeft, 
    Zap, 
    FileText, 
    Layers, 
    Activity, 
    Wifi, 
    TrendingUp, 
    Wheat, 
    Sprout, 
    Truck, 
    Cpu, 
    History,
    Mic,
    QrCode,
    Lock,
    Compass,
    Scale,
    Wrench,
    Grid,
    Flame,
    Brain
} from 'lucide-react';
import type { 
    AppMode, 
    PlantationFeature, 
    Employee, 
    WorkAssignment, 
    InventoryItem, 
    Organization, 
    User,
    Machinery,
    HarvestEvent,
    NutritionPlan,
    Crop
} from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { useAppTheme, THEME_PRESETS } from '../contexts/ThemeContext';
import { toast } from 'sonner';

export type SearchCategory = 'all' | 'pages' | 'components' | 'settings' | 'map' | 'employees' | 'tasks' | 'stock' | 'orgs' | 'actions';

export interface SearchItem {
    id: string;
    title: string;
    subtitle: string;
    category: SearchCategory;
    icon: React.ReactNode;
    badge?: string;
    badgeColor?: string;
    keywords: string[];
    action: () => void;
    shortcut?: string;
}

interface GlobalSpotlightSearchProps {
    isOpen: boolean;
    onClose: () => void;
    initialQuery?: string;
    appMode: AppMode;
    onSetAppMode: (mode: AppMode) => void;
    currentUser: User | null;
    plantationFeatures?: PlantationFeature[];
    employees?: Employee[];
    workAssignments?: WorkAssignment[];
    inventoryItems?: InventoryItem[];
    harvestEvents?: HarvestEvent[];
    harvestEntries?: any[];
    nutritionPlans?: NutritionPlan[];
    crops?: Crop[];
    organizations?: Organization[];
    allUsers?: User[];
    machinery?: Machinery[];
    notes?: any[];
    onOpenAiTab?: (tab: string) => void;
    onOpenVaultTab?: (tab: string) => void;
    onOpenLabTab?: (tab: string) => void;
    onOpenTicketManager?: () => void;
    onOpenProfile?: () => void;
    onOpenNotifications?: () => void;
    onOpenSaveProject?: () => void;
    onOpenProjects?: () => void;
    onOpenHelp?: () => void;
    onOpenChat?: () => void;
    onOpenMeet?: () => void;
    onOpenLocalServerConfig?: () => void;
    onOpenThemeStudio?: () => void;
    onToggleOffline?: () => void;
    isManualOffline?: boolean;
    onPushToCloud?: () => Promise<void>;
    pendingSyncCount?: number;
    onOpenDataAuditor?: () => void;
    onOpenHomepage?: () => void;
    onSetMapCenter?: (center: [number, number]) => void;
    onSetMapZoom?: (zoom: number) => void;
    onSelectFeatureId?: (id: string) => void;
    onOpenVoiceNotes?: () => void;
    onStartMapDrawShowcase?: (shape: 'polygon' | 'circle' | 'line' | 'point') => void;
    onOpenAiTopUp?: () => void;
}


// Highlight matching search query characters
const HighlightMatch: React.FC<{ text: string; query: string }> = ({ text, query }) => {
    const strText = typeof text === 'string' ? text : String(text || '');
    if (!query || !query.trim()) return <>{strText}</>;
    
    const trimmed = query.trim().toLowerCase();
    const index = strText.toLowerCase().indexOf(trimmed);
    
    if (index === -1) {
        // If single letter match across multiple occurrences
        if (trimmed.length === 1) {
            const char = trimmed;
            const parts: React.ReactNode[] = [];
            let lastIdx = 0;
            for (let i = 0; i < strText.length; i++) {
                if (strText[i].toLowerCase() === char) {
                    if (i > lastIdx) parts.push(strText.substring(lastIdx, i));
                    parts.push(
                        <span key={i} className="text-emerald-400 font-black bg-emerald-500/20 px-0.5 rounded">
                            {strText[i]}
                        </span>
                    );
                    lastIdx = i + 1;
                }
            }
            if (lastIdx < strText.length) parts.push(strText.substring(lastIdx));
            return <>{parts}</>;
        }
        return <>{strText}</>;
    }
    
    const before = strText.substring(0, index);
    const match = strText.substring(index, index + trimmed.length);
    const after = strText.substring(index + trimmed.length);
    
    return (
        <>
            {before}
            <span className="text-emerald-400 font-black bg-emerald-500/20 px-0.5 rounded">
                {match}
            </span>
            {after}
        </>
    );
};

export const GlobalSpotlightSearch: React.FC<GlobalSpotlightSearchProps> = ({
    isOpen,
    onClose,
    initialQuery = '',
    appMode,
    onSetAppMode,
    currentUser,
    plantationFeatures = [],
    employees = [],
    workAssignments = [],
    inventoryItems = [],
    harvestEvents = [],
    harvestEntries = [],
    nutritionPlans = [],
    crops = [],
    organizations = [],
    allUsers = [],
    machinery = [],
    notes = [],
    onOpenAiTab,
    onOpenVaultTab,
    onOpenLabTab,
    onOpenTicketManager,
    onOpenProfile,
    onOpenNotifications,
    onOpenSaveProject,
    onOpenProjects,
    onOpenHelp,
    onOpenChat,
    onOpenMeet,
    onOpenLocalServerConfig,
    onOpenThemeStudio,
    onToggleOffline,
    isManualOffline,
    onPushToCloud,
    pendingSyncCount = 0,
    onOpenDataAuditor,
    onOpenHomepage,
    onSetMapCenter,
    onSetMapZoom,
    onSelectFeatureId,
    onOpenVoiceNotes,
    onStartMapDrawShowcase,
    onOpenAiTopUp
}) => {
    const [query, setQuery] = useState(initialQuery);
    const [selectedCategory, setSelectedCategory] = useState<SearchCategory>('all');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [recentSearches, setRecentSearches] = useState<string[]>(() => {
        try {
            return JSON.parse(localStorage.getItem('agrimap-spotlight-recent') || '["მოსავალი", "საწყობი", "აგრონომია", "რუკა", "AI"]');
        } catch {
            return ["მოსავალი", "საწყობი", "აგრონომია", "რუკა", "AI"];
        }
    });

    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const { language, setLanguage, currency, setCurrency, t } = useLanguage();
    const isKa = language === 'ka';
    const { isDark, currentTheme, setThemePreset, toggleDarkLight } = useAppTheme();

    // Auto-focus input on open and preserve initial typed character
    useEffect(() => {
        if (isOpen) {
            setQuery(initialQuery || '');
            setSelectedCategory('all');
            setSelectedIndex(0);
            setTimeout(() => {
                if (inputRef.current) {
                    inputRef.current.focus();
                    const len = (initialQuery || '').length;
                    inputRef.current.setSelectionRange(len, len);
                }
            }, 30);
        }
    }, [isOpen, initialQuery]);

    // Save recent search
    const recordSearch = (title: string) => {
        try {
            const updated = [title, ...recentSearches.filter(s => s !== title)].slice(0, 8);
            setRecentSearches(updated);
            localStorage.setItem('agrimap-spotlight-recent', JSON.stringify(updated));
        } catch (e) {}
    };

    // Construct Master Search Registry
    const allSearchItems: SearchItem[] = useMemo(() => {
        const items: SearchItem[] = [];

        // -------------------------------------------------------------
        // 1. ALL APPLICATION PAGES & MAIN MODULES (Bilingual KA + EN)
        // -------------------------------------------------------------
        const pages: { mode: AppMode; title: string; subtitle: string; icon: React.ReactNode; keywords: string[] }[] = [
            {
                mode: 'harvesting',
                title: isKa ? 'მოსავლის აღება და აწონვა' : 'Harvesting & Weigh Station',
                subtitle: isKa ? 'კრეფის სესიები, აწონვის სადგური, ყუთები, მაცივარი და გაყიდვები' : 'Berry picking logs, digital scales, cold storage & sales dispatch',
                icon: <Wheat className="w-4 h-4 text-amber-400" />,
                keywords: ['მოსავალი', 'მოსავლის', 'კრეფა', 'აწონვა', 'სასწორი', 'მაცივარი', 'ყუთი', 'პალეტი', 'harvest', 'harvesting', 'berry', 'fruit', 'picking', 'weight', 'yield', 'scale', 'refrigerator', 'storage', 'sales', 'boxes', 'crates', 'crop']
            },
            {
                mode: 'marketplace',
                title: isKa ? 'მარკეტი და აგრო-გაყიდვები' : 'Agro-Marketplace & B2B Trading Hub',
                subtitle: isKa ? 'პროდუქციის გაყიდვა, მყიდველები, მომწოდებლები და განცხადებები' : 'Fresh produce trading, wholesale buyers, agrochemical suppliers & listings',
                icon: <TrendingUp className="w-4 h-4 text-rose-400" />,
                keywords: ['მარკეტი', 'ბაზარი', 'გაყიდვა', 'ყიდვა', 'მყიდველი', 'ვაჭრობა', 'marketplace', 'market', 'trade', 'b2b', 'sell', 'buy', 'listings', 'produce', 'buyer', 'seller', 'shop']
            },
            {
                mode: 'dashboard',
                title: isKa ? 'მთავარი დაფა (Dashboard)' : 'Operational Dashboard',
                subtitle: isKa ? 'მთავარი მაჩვენებლები, ამინდი, პლანტაციის მიმოხილვა და სიახლეები' : 'Overview KPIs, active field alerts, live weather & operational feed',
                icon: <Activity className="w-4 h-4 text-emerald-400" />,
                keywords: ['მთავარი', 'დაფა', 'სტატისტიკა', 'მიმოხილვა', 'home', 'kpi', 'metrics', 'weather', 'summary', 'overview', 'dashboard', 'analytics', 'feed']
            },
            {
                mode: 'design',
                title: isKa ? 'რუკა და ნაკვეთების დაგეგმვა (GIS)' : 'Map Design & GIS Land Planning',
                subtitle: isKa ? 'ნაკვეთების ხაზვა, GPS სექტორები, სარწყავი მილები, ნერგები და დრონი' : 'Draw parcels, GPS field polygons, irrigation lines, seedling grids & aerial layers',
                icon: <MapPin className="w-4 h-4 text-blue-400" />,
                keywords: ['რუკა', 'ნაკვეთი', 'სექტორი', 'პლანტაცია', 'სარწყავი', 'ნერგი', 'დრონი', 'map', 'gis', 'polygon', 'field', 'parcel', 'draw', 'satellite', 'design', 'cad', 'boundary', 'drone', 'gps']
            },
            {
                mode: 'ai',
                title: isKa ? 'AI აგრო ანალიტიკოსი' : 'AI Agro Analyst',
                subtitle: isKa ? 'AI დიაგნოსტიკა, მართვის ცენტრი, ამინდის სადგური, ფენოლოგია და ანალიტიკა' : 'AI diagnostics, Control Center, weather station, phenology & market intel',
                icon: <Sparkles className="w-4 h-4 text-emerald-400" />,
                keywords: ['ai', 'ანალიტიკა', 'ანალიტიკოსი', 'ხელოვნური ინტელექტი', 'ინტელექტი', 'დიაგნოსტიკა', 'ამინდი', 'ფენოლოგია', 'analyst', 'intelligence', 'weather', 'diagnostics']
            },
            {
                mode: 'stock',
                title: isKa ? 'საწყობი და მარაგები' : 'Stock, Warehouse & Inventory Control',
                subtitle: isKa ? 'სასუქები, ქიმიკატები, ნერგები, ტარა, მასალები და შესყიდვები' : 'Fertilizers, agrochemicals, seedlings, irrigation parts, stock & reorders',
                icon: <Package className="w-4 h-4 text-indigo-400" />,
                keywords: ['საწყობი', 'მარაგი', 'მარაგები', 'სასუქი', 'ქიმიკატი', 'პრეპარატი', 'ინვენტარი', 'inventory', 'stock', 'warehouse', 'fertilizer', 'pesticide', 'chemical', 'seedling', 'supplies', 'parts', 'reorder', 'purchase']
            },
            {
                mode: 'agronomy',
                title: isKa ? 'აგრონომია და კვების გეგმები' : 'Agronomy & AI Crop Protection',
                subtitle: isKa ? 'კვების კალენდარი, დანიშნულებები, კლინიკური ლაბორატორია და წამლობა' : 'Nutrition planning, calendar executions, clinical lab, spray schedules & soil',
                icon: <Sprout className="w-4 h-4 text-teal-400" />,
                keywords: ['აგრონომია', 'კვება', 'კვების გეგმა', 'კალენდარი', 'წამლობა', 'რეცეპტი', 'დანიშნულება', 'კლინიკა', 'სასუქი', 'ნიადაგი', 'agronomy', 'disease', 'spray', 'fertilization', 'soil', 'ph', 'crop', 'health', 'protection', 'nutrition', 'ndvi']
            },
            {
                mode: 'accounting',
                title: isKa ? 'ბუღალტერია და ფინანსები (ERP)' : 'Accounting, Payroll & Financial Ledger',
                subtitle: isKa ? 'ხელფასები, OPEX ხარჯები, შემოსავლები, მოგება/ზარალი და ბალანსი' : 'Worker payroll, operational expenses, profit/loss balance & revenue',
                icon: <DollarSign className="w-4 h-4 text-emerald-400" />,
                keywords: ['ბუღალტერია', 'ფინანსები', 'ხელფასი', 'ხარჯი', 'შემოსავალი', 'ბალანსი', 'opex', 'payroll', 'salary', 'finance', 'ledger', 'accounting', 'money', 'wage', 'rate', 'cost', 'expense', 'income', 'profit', 'balance']
            },
            {
                mode: 'tasks',
                title: isKa ? 'დავალებები და სამუშაოები' : 'Tasks, Reminders & Work Orders',
                subtitle: isKa ? 'საველე სამუშაოები, ბრიგადირის დავალებები, შეხსენებები და გეგმები' : 'Field operations, work assignments, foreman duties, pruning & daily logs',
                icon: <CheckSquare className="w-4 h-4 text-orange-400" />,
                keywords: ['დავალება', 'დავალებები', 'სამუშაო', 'სამუშაოები', 'ბრიგადირი', 'შეხსენება', 'გასხვლა', 'tasks', 'works', 'assignments', 'todos', 'reminders', 'schedule', 'foreman', 'pruning', 'spray', 'jobs']
            },
            {
                mode: 'system',
                title: isKa ? 'პერსონალი და ტექნიკა' : 'System Workforce & Fleet Management',
                subtitle: isKa ? 'თანამშრომლები, მუშაკები, ტრაქტორები, ტექნიკა და სამუშაო ჟურნალები' : 'Employee directory, daily laborers, machinery fleet & role permissions',
                icon: <Users className="w-4 h-4 text-purple-400" />,
                keywords: ['მუშაკი', 'მუშაკები', 'პერსონალი', 'თანამშრომელი', 'ტექნიკა', 'ტრაქტორი', 'მანქანა', 'system', 'employees', 'workers', 'fleet', 'tractors', 'machinery', 'staff', 'management', 'workforce', 'roles']
            },
            {
                mode: 'founders',
                title: isKa ? 'HR & კომპანიის სეიფი (Vault)' : 'HR & Company Vault',
                subtitle: isKa ? 'კომპანიები, HR, ყოველდღიური დასწრება, გუნდები, უფლებები, TeamHub და აუდიტი' : 'Organizations, Human Resources, Daily Attendance, Teams & Units, Privileges & Audit',
                icon: <Building2 className="w-4 h-4 text-amber-500" />,
                keywords: ['კომპანია', 'დამფუძნებელი', 'სეიფი', 'დასწრება', 'გუნდები', 'უფლებები', 'აუდიტი', 'კადრები', 'founders', 'vault', 'hr', 'human resources', 'attendance', 'daily', 'teams', 'units', 'privileges', 'roles', 'teamhub', 'plantations', 'ticket', 'subscription', 'enterprise']
            },
            {
                mode: 'my_work',
                title: isKa ? 'ჩემი საქმე და გამომუშავება' : 'My Work & Earnings',
                subtitle: isKa ? 'პირადი დავალებები, სამუშაო საათები და გამომუშავებული ანაზღაურება' : 'Personal assignments, work schedule & earned wages',
                icon: <CheckSquare className="w-4 h-4 text-emerald-400" />,
                keywords: ['ჩემი საქმე', 'მუშაობა', 'გამომუშავება', 'ანაზღაურება', 'my work', 'schedule', 'earnings', 'worker']
            },
            {
                mode: 'tools',
                title: isKa ? 'ხელსაწყოები და უტილიტები' : 'GIS Diagnostic Tools & Utilities',
                subtitle: isKa ? 'GPS სიარული, ფართობის კალკულატორი, QR გენერატორი და დიაგნოსტიკა' : 'Walk GPS tracking, parcel area calculator, tree density & QR scanner',
                icon: <Compass className="w-4 h-4 text-cyan-400" />,
                keywords: ['ხელსაწყო', 'ხელსაწყოები', 'კალკულატორი', 'qr', 'gps', 'tools', 'walk', 'distance', 'area', 'density', 'calculator', 'diagnostic']
            },
            {
                mode: 'labs',
                title: isKa ? 'ლაბორატორია და აპარატურა (IoT)' : 'Labs & Hardware Sandbox',
                subtitle: isKa ? 'სენსორები, კამერები, დრონი, GPS ტრეკერი, 3D სტუდია და ამინდის სადგური' : 'Hardware sensors, cameras, drone, GPS tracker, 3D studio & weather lab',
                icon: <Cpu className="w-4 h-4 text-pink-400" />,
                keywords: ['ლაბორატორია', 'აპარატურა', 'სენსორი', 'კამერა', 'დრონი', '3d', 'ტრეკერი', 'labs', 'hardware', 'iot', 'devices', 'analytics', 'vision', 'drone', 'gps']
            },
            {
                mode: 'community',
                title: isKa ? 'კომუნიკატორი და ფორუმი' : 'Farmer Community & Communicator',
                subtitle: isKa ? 'აგრონომების ფორუმი, გუნდური ჩატი, შეტყობინებები და კითხვა-პასუხი' : 'Agronomist forum, community discussions, team chat & Q&A',
                icon: <Globe className="w-4 h-4 text-emerald-400" />,
                keywords: ['კომუნიკატორი', 'ფორუმი', 'ჩატი', 'მესიჯი', 'შეტყობინება', 'community', 'forum', 'agents', 'growers', 'chat', 'network', 'discussion']
            },
            {
                mode: 'guide',
                title: isKa ? 'დახმარება და SOP გზამკვლევი' : 'Help, SOPs & Architecture Guide',
                subtitle: isKa ? 'ინსტრუქციები, სტანდარტული პროცედურები და გამოყენების სახელმძღვანელო' : 'Standard Operating Procedures, user manuals & system guides',
                icon: <BookOpen className="w-4 h-4 text-blue-400" />,
                keywords: ['დახმარება', 'ინსტრუქცია', 'გზამკვლევი', 'სახელმძღვანელო', 'sop', 'help', 'guide', 'manual', 'documentation', 'faq', 'support']
            },
            {
                mode: 'profile',
                title: isKa ? 'პროფილი და ვერიფიკაცია (KYC)' : 'User Profile & Identity KYC',
                subtitle: isKa ? 'პირადი მონაცემები, უსაფრთხოება, პაროლი და ვერიფიკაციის სტატუსი' : 'Master identity credentials, security settings, password & verification',
                icon: <Shield className="w-4 h-4 text-emerald-400" />,
                keywords: ['პროფილი', 'ანგარიში', 'პაროლი', 'ვერიფიკაცია', 'მომხმარებელი', 'profile', 'user', 'account', 'kyc', 'identity', 'password', 'security', 'email', 'settings']
            },
            {
                mode: 'admin',
                title: isKa ? 'სუპერ ადმინისტრაცია (Root Control)' : 'Root Administration & Security Matrix',
                subtitle: isKa ? 'როლების მატრიცა, გარე ძრავების მართვა და გლობალური კონტროლი' : 'Granular RBAC security matrix, standalone engines & global controls',
                icon: <Lock className="w-4 h-4 text-red-400" />,
                keywords: ['ადმინი', 'სუპერ ადმინი', 'ადმინისტრაცია', 'root', 'მართვა', 'admin', 'roles', 'permissions', 'security', 'access', 'rbac', 'users', 'privileges']
            },
            {
                mode: 'logs',
                title: isKa ? 'სისტემის აუდიტი და ლოგები' : 'System Telemetry & Audit Logs',
                subtitle: isKa ? 'სინქრონიზაციის ისტორია, მოქმედებების ჟურნალი და აუდიტის ჩანაწერები' : 'Cloud sync traces, activity history, database writes & audit trails',
                icon: <Activity className="w-4 h-4 text-slate-400" />,
                keywords: ['ლოგი', 'ლოგები', 'აუდიტი', 'ისტორია', 'ჟურნალი', 'logs', 'audit', 'telemetry', 'trace', 'errors', 'debug', 'history', 'sync']
            }
        ];

        pages.forEach(p => {
            items.push({
                id: `page-${p.mode}`,
                title: p.title,
                subtitle: p.subtitle,
                category: 'pages',
                icon: p.icon,
                badge: isKa ? 'მოდული' : 'MODULE',
                badgeColor: 'bg-slate-800 text-slate-300 border-slate-700',
                keywords: [...p.keywords, p.title.toLowerCase(), p.subtitle.toLowerCase(), p.mode],
                action: () => {
                    onSetAppMode(p.mode);
                    recordSearch(p.title);
                    onClose();
                }
            });
        });

        // -------------------------------------------------------------
        // 1.5 MODULE SUB-COMPONENTS (Direct jump to any inner component)
        // -------------------------------------------------------------
        const subComponents: Array<{
            id: string;
            title: string;
            subtitle: string;
            badge: string;
            icon: React.ReactNode;
            keywords: string[];
            onSelect: () => void;
        }> = [
            {
                id: 'comp-ai-control-center',
                title: isKa ? 'AI ინტელექტი & მართვის ცენტრი (AI Intelligence & Control Center)' : 'AI Intelligence & Control Center',
                subtitle: isKa ? 'AI Agro Analyst → მოდელები, ფასების რეგულატორი, შენიშვნების სწავლება და დიაგნოსტიკა' : 'AI Agro Analyst → AI models, pricing regulator, notes learning & diagnostics',
                badge: 'AI',
                icon: <Brain className="w-4 h-4 text-violet-400" />,
                keywords: ['ai intelligence', 'control center', 'მართვის ცენტრი', 'ინტელექტი', 'ai', 'ფასების რეგულატორი', 'მოდელები', 'analytics', 'advanced'],
                onSelect: () => {
                    if (onOpenAiTab) onOpenAiTab('intelligence_center');
                    else onSetAppMode('ai');
                }
            },
            {
                id: 'comp-ai-agro-planner',
                title: isKa ? 'აგრო დამგეგმავი & სექტორები (50 კმ AI)' : 'Agro Planner & Sectors (50 km AI)',
                subtitle: isKa ? 'AI Agro Analyst → კულტურის შერჩევა და სივრცითი ანალიზი' : 'AI Agro Analyst → 50 km crop suitability & spatial analysis',
                badge: 'AI',
                icon: <Compass className="w-4 h-4 text-emerald-400" />,
                keywords: ['აგრო დამგეგმავი', 'სექტორები', 'კულტურა', 'agro planner', 'suitability', '50 km'],
                onSelect: () => (onOpenAiTab ? onOpenAiTab('agro') : onSetAppMode('ai'))
            },
            {
                id: 'comp-ai-diagnostics',
                title: isKa ? 'AI დიაგნოსტიკა & აგრონომი' : 'Diagnostics & Agronomist AI',
                subtitle: isKa ? 'AI Agro Analyst → დაავადების, ლაბ-დოკუმენტის და ფოტოს ანალიზი' : 'AI Agro Analyst → Disease, lab documents & photo inspection',
                badge: 'AI',
                icon: <Sparkles className="w-4 h-4 text-teal-400" />,
                keywords: ['დიაგნოსტიკა', 'დაავადება', 'ფოტო', 'აგრონომი', 'diagnostics', 'disease', 'photo'],
                onSelect: () => (onOpenAiTab ? onOpenAiTab('diagnostics') : onSetAppMode('ai'))
            },
            {
                id: 'comp-ai-weather',
                title: isKa ? 'AI ამინდის სადგური და მიკროკლიმატი' : 'AI Weather Station & Microclimate',
                subtitle: isKa ? 'AI Agro Analyst → 7-დღიანი პროგნოზი, ყინვის რისკი და წამლობის ფანჯარა' : 'AI Agro Analyst → 7-day forecast, frost risk & spray windows',
                badge: isKa ? 'ამინდი' : 'WEATHER',
                icon: <Cloud className="w-4 h-4 text-sky-400" />,
                keywords: ['ამინდი', 'ამინდის სადგური', 'ყინვა', 'მიკროკლიმატი', 'წვიმა', 'weather', 'frost', 'forecast', 'microclimate'],
                onSelect: () => (onOpenAiTab ? onOpenAiTab('weather') : onSetAppMode('ai'))
            },
            {
                id: 'comp-ai-phenology',
                title: isKa ? '4-სეზონიანი ფენოლოგია & ქსოვილის AI' : '4-Season Phenology & Plant Tissue AI',
                subtitle: isKa ? 'AI Agro Analyst → სეზონური ეტაპები და მცენარის ქსოვილის ანალიზი' : 'AI Agro Analyst → Seasonal stages & plant tissue vision',
                badge: 'AI',
                icon: <Sprout className="w-4 h-4 text-emerald-400" />,
                keywords: ['ფენოლოგია', 'ქსოვილი', 'სეზონი', 'phenology', 'tissue', '4-season'],
                onSelect: () => (onOpenAiTab ? onOpenAiTab('phenology') : onSetAppMode('ai'))
            },
            {
                id: 'comp-ai-cross-module',
                title: isKa ? 'ოპერაციული ანალიზატორი & ანომალიები' : 'Operational Analyzer & Anomalies',
                subtitle: isKa ? 'AI Agro Analyst → 12 მოდულის ავტომატური აუდიტი' : 'AI Agro Analyst → 12-module cross-audit & anomaly alerts',
                badge: 'AI',
                icon: <Activity className="w-4 h-4 text-indigo-400" />,
                keywords: ['ანომალია', 'ანალიზატორი', 'ოპერაციული', 'cross module', 'anomalies', 'audit'],
                onSelect: () => (onOpenAiTab ? onOpenAiTab('cross_module') : onSetAppMode('ai'))
            },
            {
                id: 'comp-ai-market',
                title: isKa ? 'ბაზრისა და საექსპორტო ანალიტიკა' : 'Market & Export Intelligence',
                subtitle: isKa ? 'AI Agro Analyst → ფასები, ექსპორტი და რეგიონული პლანტაციების რუკა' : 'AI Agro Analyst → Export trends, pricing & plantation map',
                badge: 'AI',
                icon: <TrendingUp className="w-4 h-4 text-sky-400" />,
                keywords: ['ბაზრის ანალიტიკა', 'ექსპორტი', 'ფასები', 'market intel', 'export'],
                onSelect: () => (onOpenAiTab ? onOpenAiTab('market') : onSetAppMode('ai'))
            },
            {
                id: 'comp-vault-hr',
                title: isKa ? 'ადამიანური რესურსები (Human Resources)' : 'Human Resources (HR)',
                subtitle: isKa ? 'HR & Company Vault → თანამშრომლების ბაზა, ხელშეკრულებები და ბარათები' : 'HR & Company Vault → Staff directory, contracts & ID cards',
                badge: 'HR',
                icon: <Users className="w-4 h-4 text-emerald-400" />,
                keywords: ['კადრები', 'თანამშრომლები', 'hr', 'human resources', 'staff', 'employees'],
                onSelect: () => (onOpenVaultTab ? onOpenVaultTab('employees') : onSetAppMode('founders'))
            },
            {
                id: 'comp-vault-attendance',
                title: isKa ? 'ყოველდღიური დასწრება (Daily Attendance)' : 'Daily Attendance',
                subtitle: isKa ? 'HR & Company Vault → სამუშაო დროის აღრიცხვა და ტაბელი' : 'HR & Company Vault → Daily check-ins & attendance logs',
                badge: 'HR',
                icon: <CheckSquare className="w-4 h-4 text-sky-400" />,
                keywords: ['დასწრება', 'ტაბელი', 'დღიური', 'attendance', 'daily', 'check-in'],
                onSelect: () => (onOpenVaultTab ? onOpenVaultTab('attendance') : onSetAppMode('founders'))
            },
            {
                id: 'comp-vault-teams',
                title: isKa ? 'გუნდები და ქვედანაყოფები (Teams & Units)' : 'Teams & Units',
                subtitle: isKa ? 'HR & Company Vault → ბრიგადები, დეპარტამენტები და ჯგუფები' : 'HR & Company Vault → Field crews, departments & units',
                badge: 'HR',
                icon: <Users className="w-4 h-4 text-indigo-400" />,
                keywords: ['გუნდები', 'ბრიგადა', 'ჯგუფები', 'teams', 'units', 'groups'],
                onSelect: () => (onOpenVaultTab ? onOpenVaultTab('groups') : onSetAppMode('founders'))
            },
            {
                id: 'comp-vault-privileges',
                title: isKa ? 'როლები და პრივილეგიები (Privileges)' : 'Roles & Privileges',
                subtitle: isKa ? 'HR & Company Vault → წვდომის უფლებების მატრიცა' : 'HR & Company Vault → Module visibility & role permissions',
                badge: 'HR',
                icon: <Shield className="w-4 h-4 text-amber-400" />,
                keywords: ['პრივილეგიები', 'უფლებები', 'როლები', 'privileges', 'roles', 'permissions'],
                onSelect: () => (onOpenVaultTab ? onOpenVaultTab('roles') : onSetAppMode('founders'))
            },
            {
                id: 'comp-vault-teamhub',
                title: isKa ? 'TeamHub — გუნდის ცენტრი' : 'TeamHub Workspace',
                subtitle: isKa ? 'HR & Company Vault → გუნდის კოორდინაცია და განცხადებები' : 'HR & Company Vault → Team hub coordination & board',
                badge: 'HR',
                icon: <Building2 className="w-4 h-4 text-teal-400" />,
                keywords: ['teamhub', 'თიმჰაბი', 'გუნდის ცენტრი'],
                onSelect: () => (onOpenVaultTab ? onOpenVaultTab('teamhub') : onSetAppMode('founders'))
            },
            {
                id: 'comp-vault-audit',
                title: isKa ? 'აუდიტი და კონტროლი (Audit & Control)' : 'Audit & Control (ERP)',
                subtitle: isKa ? 'HR & Company Vault → ERP კონტროლი და ფინანსური აუდიტი' : 'HR & Company Vault → ERP compliance & financial audit',
                badge: 'AUDIT',
                icon: <Lock className="w-4 h-4 text-rose-400" />,
                keywords: ['აუდიტი', 'კონტროლი', 'erp', 'audit', 'control'],
                onSelect: () => (onOpenVaultTab ? onOpenVaultTab('audit') : onSetAppMode('founders'))
            },
            {
                id: 'comp-labs-external',
                title: isKa ? 'გარე ძრავები: GPS / დრონი / 3D / კამერები (NVR)' : 'External Engines: GPS / Drone / 3D / Vision NVR',
                subtitle: isKa ? 'Labs → /gps.html, /drone.html, /3d.html, /vision.html, /hardware.html' : 'Labs → Decoupled GPS Tracker, Drone, 3D Relief, Vision & Hardware engines',
                badge: 'LABS',
                icon: <Cpu className="w-4 h-4 text-rose-400" />,
                keywords: ['დრონი', 'gps', '3d', 'კამერა', 'კამერები', 'რელიეფი', 'ტრეკერი', 'drone', 'vision', 'nvr', 'hardware', 'tracker'],
                onSelect: () => (onOpenLabTab ? onOpenLabTab('devices_map') : onSetAppMode('labs'))
            }
        ];

        subComponents.forEach(c => {
            items.push({
                id: c.id,
                title: c.title,
                subtitle: c.subtitle,
                category: 'components',
                icon: c.icon,
                badge: c.badge,
                badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                keywords: [...c.keywords, c.title.toLowerCase(), c.subtitle.toLowerCase()],
                action: () => {
                    c.onSelect();
                    recordSearch(c.title);
                    onClose();
                }
            });
        });

        // -------------------------------------------------------------
        // 2. SETTINGS & CONFIGURATION ACTIONS (All accessible by letter)
        // -------------------------------------------------------------
        
        // Dark / Light Theme Toggle
        items.push({
            id: 'setting-toggle-theme',
            title: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
            subtitle: `Currently active: ${currentTheme.name} (${isDark ? 'Dark Mode' : 'Light Mode'})`,
            category: 'settings',
            icon: isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-400" />,
            badge: 'THEME',
            badgeColor: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
            keywords: ['theme', 'dark', 'light', 'mode', 'color', 'night', 'day', 'appearance', 'background', 'black', 'white'],
            action: () => {
                if (toggleDarkLight) toggleDarkLight();
                recordSearch(isDark ? 'Light Theme' : 'Dark Theme');
                toast.success(isDark ? "Switched to Light Theme" : "Switched to Dark Theme");
                onClose();
            }
        });

        // Theme Presets selection
        THEME_PRESETS.forEach(preset => {
            items.push({
                id: `setting-preset-${preset.id}`,
                title: `Theme Preset: ${preset.name}`,
                subtitle: `Apply ${preset.name} visual style with primary color ${preset.accentPrimary}`,
                category: 'settings',
                icon: <Palette className="w-4 h-4" style={{ color: preset.accentPrimary }} />,
                badge: 'COLOR',
                badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
                keywords: ['theme', 'preset', 'color', 'palette', preset.name.toLowerCase(), preset.id, 'style'],
                action: () => {
                    setThemePreset(preset.id);
                    recordSearch(`Theme: ${preset.name}`);
                    toast.success(`Applied ${preset.name} theme preset`);
                    onClose();
                }
            });
        });

        // Language Switcher - English
        items.push({
            id: 'setting-lang-en',
            title: 'Language: English (US)',
            subtitle: `Active UI language is ${language === 'en' ? 'English (Active)' : 'Georgian'}`,
            category: 'settings',
            icon: <Globe className="w-4 h-4 text-blue-400" />,
            badge: 'LANG',
            badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
            keywords: ['language', 'english', 'en', 'us', 'translate', 'locale', 'ენები'],
            action: () => {
                setLanguage('en');
                recordSearch('Language: English');
                toast.success("Language switched to English");
                onClose();
            }
        });

        // Language Switcher - Georgian
        items.push({
            id: 'setting-lang-ka',
            title: 'ენა: ქართული (Georgian)',
            subtitle: 'ინტერფეისის გადართვა ქართულ ენაზე',
            category: 'settings',
            icon: <Globe className="w-4 h-4 text-red-400" />,
            badge: 'LANG',
            badgeColor: 'bg-red-500/20 text-red-300 border-red-500/30',
            keywords: ['language', 'georgian', 'ქართული', 'ენა', 'ka', 'ge', 'translate'],
            action: () => {
                setLanguage('ka');
                recordSearch('Language: Georgian');
                toast.success("ინტერფეისი გადაირთო ქართულ ენაზე");
                onClose();
            }
        });

        // Currency Toggle - USD
        items.push({
            id: 'setting-curr-usd',
            title: 'Currency: US Dollar ($ USD)',
            subtitle: `Active pricing currency: ${currency === 'USD' ? 'USD (Active)' : 'GEL'}`,
            category: 'settings',
            icon: <DollarSign className="w-4 h-4 text-emerald-400" />,
            badge: 'CURRENCY',
            badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
            keywords: ['currency', 'usd', 'dollar', 'money', 'price', 'pricing', 'valuta', 'ვალუტა', 'დოლარი'],
            action: () => {
                setCurrency('USD');
                recordSearch('Currency: USD');
                toast.success("Active currency set to USD ($)");
                onClose();
            }
        });

        // Currency Toggle - GEL
        items.push({
            id: 'setting-curr-gel',
            title: 'Currency: Georgian Lari (₾ GEL)',
            subtitle: `Active pricing currency: ${currency === 'GEL' ? 'GEL (Active)' : 'USD'}`,
            category: 'settings',
            icon: <span className="font-bold text-sm text-emerald-400">₾</span>,
            badge: 'CURRENCY',
            badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
            keywords: ['currency', 'gel', 'lari', 'lari', 'ლარი', 'money', 'price', 'pricing', 'valuta', 'ვალუტა'],
            action: () => {
                setCurrency('GEL');
                recordSearch('Currency: GEL');
                toast.success("Active currency set to Georgian Lari (₾)");
                onClose();
            }
        });

        // Offline / Online Mode Toggle
        if (onToggleOffline) {
            items.push({
                id: 'setting-offline-toggle',
                title: isManualOffline ? 'Switch to Online Cloud Sync Mode' : 'Switch to Offline Local Mode',
                subtitle: isManualOffline ? 'Currently running strictly offline locally' : 'Currently synced in real-time with Firebase Cloud',
                category: 'settings',
                icon: isManualOffline ? <Wifi className="w-4 h-4 text-emerald-400" /> : <Cloud className="w-4 h-4 text-amber-400" />,
                badge: 'SYNC',
                badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                keywords: ['offline', 'online', 'sync', 'cloud', 'local', 'network', 'connection', 'internet', 'disconnect', 'reconnect'],
                action: () => {
                    onToggleOffline();
                    recordSearch('Offline/Online Mode');
                    onClose();
                }
            });
        }

        // Push to Cloud
        if (onPushToCloud) {
            items.push({
                id: 'setting-push-cloud',
                title: `Push Queued Changes to Cloud (${pendingSyncCount} pending)`,
                subtitle: 'Force upload all local modifications to Firebase Firestore backend',
                category: 'settings',
                icon: <Cloud className="w-4 h-4 text-blue-400" />,
                badge: 'SYNC',
                badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                keywords: ['push', 'sync', 'upload', 'cloud', 'pending', 'firebase', 'firestore', 'save', 'commit'],
                action: async () => {
                    recordSearch('Push to Cloud');
                    toast.info("Pushing pending records to cloud backend...");
                    await onPushToCloud();
                    onClose();
                }
            });
        }

        // Local Server Private Node Config
        if (onOpenLocalServerConfig) {
            items.push({
                id: 'setting-local-node',
                title: 'Local Private Server Node Configuration',
                subtitle: 'Configure on-premise local gateway, subnet sync & IP bridge',
                category: 'settings',
                icon: <Cpu className="w-4 h-4 text-indigo-400" />,
                badge: 'SERVER',
                badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
                keywords: ['local', 'server', 'node', 'ip', 'lan', 'subnet', 'private', 'onpremise', 'network', 'gateway'],
                action: () => {
                    onOpenLocalServerConfig();
                    recordSearch('Local Server Node');
                    onClose();
                }
            });
        }

        // Data State Auditor & Local Storage
        if (onOpenDataAuditor) {
            items.push({
                id: 'setting-data-auditor',
                title: 'Data State Auditor & Cache Usage',
                subtitle: 'Inspect local storage usage (5MB browser limit), integrity & memory telemetry',
                category: 'settings',
                icon: <Database className="w-4 h-4 text-teal-400" />,
                badge: 'STORAGE',
                badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
                keywords: ['storage', 'cache', 'localstorage', 'auditor', 'memory', 'usage', 'cleanup', 'data', 'integrity'],
                action: () => {
                    onOpenDataAuditor();
                    recordSearch('Data State Auditor');
                    onClose();
                }
            });
        }

        // Ticket Manager & Plantation Switcher
        if (onOpenTicketManager) {
            items.push({
                id: 'setting-ticket-manager',
                title: 'Plantation Tickets & Farm Switcher',
                subtitle: 'Switch active farm workspace, join plantations or generate invitation tokens',
                category: 'settings',
                icon: <Building2 className="w-4 h-4 text-emerald-400" />,
                badge: 'WORKSPACE',
                badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                keywords: ['ticket', 'plantation', 'farm', 'switch', 'workspace', 'organization', 'token', 'invite', 'company'],
                action: () => {
                    onOpenTicketManager();
                    recordSearch('Ticket Manager');
                    onClose();
                }
            });
        }

        // Notification Hub
        if (onOpenNotifications) {
            items.push({
                id: 'setting-notifications',
                title: 'Notification Center & Operational Alerts',
                subtitle: 'View weather warnings, harvest notifications, task reminders & system logs',
                category: 'settings',
                icon: <Bell className="w-4 h-4 text-amber-400" />,
                badge: 'ALERTS',
                badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                keywords: ['notifications', 'alerts', 'warnings', 'messages', 'bell', 'unread', 'updates'],
                action: () => {
                    onOpenNotifications();
                    recordSearch('Notifications');
                    onClose();
                }
            });
        }

        // Save Project Backup
        if (onOpenSaveProject) {
            items.push({
                id: 'setting-save-project',
                title: 'Save Project Snapshot & Cloud Backup',
                subtitle: 'Commit all current map polygons, crops, and harvest records into a named snapshot',
                category: 'settings',
                icon: <Save className="w-4 h-4 text-emerald-400" />,
                badge: 'BACKUP',
                badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                keywords: ['save', 'backup', 'export', 'project', 'snapshot', 'commit', 'store'],
                action: () => {
                    onOpenSaveProject();
                    recordSearch('Save Project');
                    onClose();
                }
            });
        }

        // Project Manager (Load Projects)
        if (onOpenProjects) {
            items.push({
                id: 'setting-load-project',
                title: 'Saved Projects & Map Archives',
                subtitle: 'Load previously saved plantation maps, versions and historical land layouts',
                category: 'settings',
                icon: <Folder className="w-4 h-4 text-blue-400" />,
                badge: 'PROJECTS',
                badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                keywords: ['projects', 'load', 'open', 'files', 'versions', 'history', 'archive'],
                action: () => {
                    onOpenProjects();
                    recordSearch('Saved Projects');
                    onClose();
                }
            });
        }

        // Google Meet Video
        if (onOpenMeet) {
            items.push({
                id: 'action-google-meet',
                title: 'Launch Google Meet Video Call Hub',
                subtitle: 'Instant video conference with field managers, agronomists & workers with map sharing',
                category: 'actions',
                icon: <Video className="w-4 h-4 text-blue-400" />,
                badge: 'VIDEO',
                badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                keywords: ['meet', 'google meet', 'video', 'call', 'conference', 'screen share', 'talk'],
                action: () => {
                    onOpenMeet();
                    recordSearch('Google Meet');
                    onClose();
                }
            });
        }

        // WhatsApp Messaging Workspace
        if (onOpenChat) {
            items.push({
                id: 'action-whatsapp-chat',
                title: 'WhatsApp Messaging & Channels',
                subtitle: 'Direct WhatsApp & Telegram field messaging, team replies & dispatch',
                category: 'actions',
                icon: <MessageSquare className="w-4 h-4 text-emerald-400" />,
                badge: 'WHATSAPP',
                badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                keywords: ['whatsapp', 'chat', 'message', 'telegram', 'team', 'dm', 'discussion', 'dispatch'],
                action: () => {
                    onOpenChat();
                    recordSearch('WhatsApp');
                    onClose();
                }
            });
        }

        // Live Map Broadcast / Showcase
        if (onStartMapDrawShowcase) {
            items.push({
                id: 'action-live-map-showcase',
                title: 'Start Live Map Drawing Broadcast',
                subtitle: 'Highlight field parcels in real-time and broadcast cards to Google Chat / Meet',
                category: 'actions',
                icon: <Flame className="w-4 h-4 text-amber-500" />,
                badge: 'LIVE GIS',
                badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                keywords: ['live', 'map', 'broadcast', 'draw', 'showcase', 'annotate', 'stream', 'highlight'],
                action: () => {
                    onStartMapDrawShowcase('polygon');
                    recordSearch('Live Map Broadcast');
                    onClose();
                }
            });
        }

        // Voice Notes & Memos
        if (onOpenVoiceNotes) {
            items.push({
                id: 'action-voice-notes',
                title: 'Voice Notes & Audio Memos',
                subtitle: 'Record hands-free spoken field observations with automatic AI transcription',
                category: 'actions',
                icon: <Mic className="w-4 h-4 text-purple-400" />,
                badge: 'VOICE',
                badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
                keywords: ['voice', 'audio', 'mic', 'record', 'speech', 'dictate', 'notes', 'memo'],
                action: () => {
                    onOpenVoiceNotes();
                    recordSearch('Voice Notes');
                    onClose();
                }
            });
        }

        // -------------------------------------------------------------
        // OPERATIONAL ACTIONS & SYSTEM FUNCTIONS (Instant 1-Click Execution)
        // -------------------------------------------------------------
        
        // 1. Process Product Return & Refund
        items.push({
            id: 'action-product-return',
            title: language === 'ka' ? 'პროდუქტის დაბრუნება & ანაზღაურება' : 'Process Product Return & Refund',
            subtitle: language === 'ka' 
                ? 'დაბრუნებული ყუთების აღრიცხვა, ხარისხის ინსპექცია და მყიდველის ბალანსის დაკორექტირება'
                : 'Log returned produce boxes, inspect quality grade, update cold storage & credit buyer balance',
            category: 'actions',
            icon: <Scale className="w-4 h-4 text-rose-400" />,
            badge: 'RETURN',
            badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
            keywords: [
                'return', 'refund', 'product return', 'damaged', 'exchange', 'credit memo', 
                'დაბრუნება', 'პროდუქტის დაბრუნება', 'დაზიანებული', 'რეკლამაცია', 'p', 'r'
            ],
            action: () => {
                onSetAppMode('harvesting');
                recordSearch('Product Return & Refund');
                toast.info(language === 'ka' ? 'გახსნილია მოსავლის დაბრუნების მოდული' : 'Navigated to Harvest & Returns Management');
                window.dispatchEvent(new CustomEvent('agrimap_open_product_return'));
                onClose();
            }
        });

        // 2. Record Harvest Weigh-In (Digital Scale)
        items.push({
            id: 'action-harvest-weigh-in',
            title: language === 'ka' ? 'მოსავლის აწონვა (ციფრული სასწორი)' : 'Record Harvest Weigh-In (Digital Scale)',
            subtitle: language === 'ka'
                ? 'მკრეფავის ყუთის შტრიხკოდის დასკანერება, წმინდა/ბრუტო წონის ჩაწერა და ეტიკეტის ბეჭდვა'
                : 'Scan picker crate barcode, capture net/gross digital scale weight & generate batch tag',
            category: 'actions',
            icon: <Wheat className="w-4 h-4 text-amber-400" />,
            badge: 'SCALE',
            badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
            keywords: [
                'weigh', 'scale', 'harvest weigh in', 'crate', 'tare', 'gross', 'net weight', 'scale session',
                'აწონვა', 'სასწორი', 'წონა', 'მოსავალი', 'ყუთი', 'w', 's'
            ],
            action: () => {
                onSetAppMode('harvesting');
                recordSearch('Record Harvest Weigh-In');
                toast.success(language === 'ka' ? 'გააქტიურდა მოსავლის აწონვის რეჟიმი' : 'Activated Harvest Weigh-In Station');
                window.dispatchEvent(new CustomEvent('agrimap_open_scale_session'));
                onClose();
            }
        });

        // 3. Worker Productivity & Top Picker Leaderboard
        items.push({
            id: 'action-hr-picker-leaderboard',
            title: language === 'ka' ? 'მკრეფავების რეიტინგი & ხელფასების ანალიტიკა' : 'Worker Productivity & Top Picker Leaderboard',
            subtitle: language === 'ka'
                ? 'საუკეთესო მკრეფავები რეგიონების მიხედვით, თანმიმდევრულობის ანალიზი და გამომუშავებული ხელფასი'
                : 'Top pickers by region, picking consistency analysis, GPS workload tracking & earned wage rankings',
            category: 'actions',
            icon: <Users className="w-4 h-4 text-emerald-400" />,
            badge: 'HR & PAYROLL',
            badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
            keywords: [
                'picker', 'top picker', 'best picker', 'payroll', 'wage', 'workers', 'labor', 'productivity',
                'consistency', 'gps cards', 'workload', 'მკრეფავი', 'საუკეთესო მკრეფავი', 'ხელფასი', 'რეიტინგი', 't', 'p', 'h'
            ],
            action: () => {
                onSetAppMode('accounting');
                recordSearch('Top Picker Leaderboard');
                toast.success(language === 'ka' ? 'გახსნილია მკრეფავებისა და ხელფასების ანალიტიკა' : 'Opened Worker Productivity & Wage Analytics');
                window.dispatchEvent(new CustomEvent('agrimap_open_hr_picker_leaderboard'));
                onClose();
            }
        });

        // 4. AI Leaf Disease Diagnostic Scan
        items.push({
            id: 'action-ai-disease-scan',
            title: language === 'ka' ? 'AI მცენარის დაავადების დიაგნოსტიკა' : 'AI Crop Leaf Disease Diagnostic Scan',
            subtitle: language === 'ka'
                ? 'ფოთლის ლაქების, მავნებლებისა და სიმპტომების AI ანალიზი მკურნალობის რეცეპტით'
                : 'Scan leaf lesions, spot symptoms, pest damage & receive immediate treatment protocols',
            category: 'actions',
            icon: <Sparkles className="w-4 h-4 text-teal-400" />,
            badge: 'AI CLINIC',
            badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
            keywords: [
                'disease', 'leaf', 'ai disease', 'pathology', 'pest', 'fungus', 'spray', 'diagnostic',
                'დაავადება', 'დიაგნოსტიკა', 'ფოთოლი', 'მავნებელი', 'სოკო', 'd', 'l', 'a'
            ],
            action: () => {
                onSetAppMode('agronomy');
                recordSearch('AI Leaf Disease Diagnostic');
                toast.success(language === 'ka' ? 'გააქტიურდა AI დაავადებების კლინიკა' : 'Opened AI Disease Diagnostic Clinic');
                window.dispatchEvent(new CustomEvent('agrimap_open_disease_clinic'));
                onClose();
            }
        });

        // 5. Soil Chemistry & N-P-K Nutrient Analysis
        items.push({
            id: 'action-soil-lab-test',
            title: language === 'ka' ? 'ნიადაგის N-P-K & pH ლაბორატორიული ანალიზი' : 'Soil Chemistry & N-P-K Nutrient Analysis',
            subtitle: language === 'ka'
                ? 'pH, აზოტის, ფოსფორის, კალიუმის მაჩვენებლები და სასუქების გამოთვლა'
                : 'Input pH, Nitrogen, Phosphorus, Potassium levels and generate balanced fertilizer plans',
            category: 'actions',
            icon: <Sprout className="w-4 h-4 text-emerald-400" />,
            badge: 'SOIL LAB',
            badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
            keywords: [
                'soil', 'npk', 'ph', 'chemistry', 'nutrient', 'fertilizer plan', 'lab',
                'ნიადაგი', 'სასუქი', 'ანალიზი', 'ლაბორატორია', 's', 'n'
            ],
            action: () => {
                onSetAppMode('agronomy');
                recordSearch('Soil Chemistry Analysis');
                toast.success(language === 'ka' ? 'გახსნილია ნიადაგის ანალიზის მოდული' : 'Opened Soil Nutrition Clinic');
                window.dispatchEvent(new CustomEvent('agrimap_open_soil_clinic'));
                onClose();
            }
        });

        // 6. Top Up AI Tokens & Manage Subscriptions
        items.push({
            id: 'action-ai-tokens-topup',
            title: language === 'ka' ? 'AI ტოკენების შევსება & გამოწერა' : 'Top Up AI Tokens & Billing Subscriptions',
            subtitle: language === 'ka'
                ? 'საბანკო ბარათით გადახდა, 30/100/500 ტოკენის პაკეტები ან 300₾/თვე შეუზღუდავი Premium'
                : 'Card payment checkout, 30/100/500 query packs, or 300 GEL/mo Unlimited Enterprise subscription',
            category: 'actions',
            icon: <Zap className="w-4 h-4 text-amber-400" />,
            badge: 'AI BILLING',
            badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
            keywords: [
                'ai', 'tokens', 'credits', 'top up', 'billing', 'subscription', 'card payment', 'stripe', 'checkout', '300',
                'ტოკენები', 'შევსება', 'ბარათი', 'გამოწერა', 'ბილინგი', 't', 'c', 'b'
            ],
            action: () => {
                if (onOpenAiTopUp) {
                    onOpenAiTopUp();
                } else {
                    window.dispatchEvent(new CustomEvent('agrimap:open_ai_topup_modal'));
                }
                recordSearch('AI Tokens Top Up');
                toast.success(language === 'ka' ? 'გახსნილია AI ტოკენების შევსების ფანჯარა' : 'Opened AI Balance & Subscription Modal');
                onClose();
            }
        });

        // 7. God AI Unified Agro Console & LAN Node
        items.push({
            id: 'action-god-ai-console',
            title: language === 'ka' ? 'God AI ცენტრალური აგრო-კონსოლი (Admin & Root)' : 'God AI Unified Agro Console (Admin & Root)',
            subtitle: language === 'ka'
                ? 'ოფლაინ ცოდნის ბაზა, კომპანიის შიდა მონაცემთა ინტეგრაცია და LAN ქსელის კვანძი'
                : 'Offline autonomous knowledge sink, cross-module data harvester & local LAN company AI node',
            category: 'actions',
            icon: <Cpu className="w-4 h-4 text-purple-400" />,
            badge: 'GOD AI',
            badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
            keywords: [
                'god ai', 'god file', 'local ai', 'offline ai', 'lan', 'console', 'root', 'knowledge engine',
                'ადმინი', 'კონსოლი', 'ოფლაინ ai', 'ცოდნის ბაზა', 'g', 'c'
            ],
            action: () => {
                if (onOpenLocalServerConfig) {
                    onOpenLocalServerConfig();
                }
                recordSearch('God AI Console');
                toast.success(language === 'ka' ? 'გახსნილია God AI კონსოლი და ლოკალური კვანძი' : 'Opened God AI Console & Local Node');
                onClose();
            }
        });

        // 8. Issue Warehouse Material Reorder
        items.push({
            id: 'action-stock-reorder',
            title: language === 'ka' ? 'საწყობის მარაგების შეკვეთა' : 'Issue Warehouse Material Reorder',
            subtitle: language === 'ka'
                ? 'სასუქების, საირიგაციო მილების, ყუთებისა და ქიმიკატების შესყიდვის ორდერი'
                : 'Generate purchase orders for fertilizers, drip fittings, packaging crates & pesticides',
            category: 'actions',
            icon: <Truck className="w-4 h-4 text-indigo-400" />,
            badge: 'STOCK',
            badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
            keywords: [
                'reorder', 'purchase order', 'stock order', 'inventory reorder', 'supplies', 'fertilizer order',
                'შეკვეთა', 'საწყობი', 'მარაგი', 'შესყიდვა', 'r', 'p', 's'
            ],
            action: () => {
                onSetAppMode('stock');
                recordSearch('Warehouse Reorder');
                toast.info(language === 'ka' ? 'გახსნილია საწყობის მართვის მოდული' : 'Opened Warehouse Inventory Management');
                onClose();
            }
        });

        // 9. Hardware Barcode & QR Code Scanner
        items.push({
            id: 'action-qr-scanner',
            title: language === 'ka' ? 'აპარატურული QR & შტრიხკოდის სკანერი' : 'Open Hardware Barcode & QR Scanner',
            subtitle: language === 'ka'
                ? 'მკრეფავის ბარათების, ყუთების სერიული ნომრებისა და პალეტების დასკანერება'
                : 'Scan worker identity cards, crate serials, seedling trays & cold storage pallets',
            category: 'actions',
            icon: <QrCode className="w-4 h-4 text-cyan-400" />,
            badge: 'SCANNER',
            badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
            keywords: [
                'scanner', 'barcode', 'qr', 'hardware', 'scan', 'rfid', 'camera scan',
                'სკანერი', 'შტრიხკოდი', 'qr კოდი', 'სკანირება', 'b', 'q'
            ],
            action: () => {
                recordSearch('Barcode Scanner');
                toast.success(language === 'ka' ? 'სკანერი აქტიურია (მზადაა შეყვანისთვის)' : 'Hardware Barcode Scanner Listener Active');
                window.dispatchEvent(new CustomEvent('agrimap_focus_scanner'));
                onClose();
            }
        });

        // 10. Export Operational Ledger to Excel (.xlsx)
        items.push({
            id: 'action-export-excel',
            title: language === 'ka' ? 'მონაცემების ექსპორტი Excel-ში (.xlsx)' : 'Export Operational Ledger to Excel (.xlsx)',
            subtitle: language === 'ka'
                ? 'მოსავლის პარტიების, ხელფასების, საწყობის მარაგებისა და გაყიდვების რეპორტი'
                : 'Generate comprehensive spreadsheets of harvest weigh-ins, payroll, stock & buyer invoices',
            category: 'actions',
            icon: <FileText className="w-4 h-4 text-emerald-400" />,
            badge: 'EXCEL',
            badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
            keywords: [
                'export', 'excel', 'xlsx', 'spreadsheet', 'csv', 'report', 'download',
                'ექსპორტი', 'რეპორტი', 'გადმოწერა', 'e', 'x'
            ],
            action: () => {
                recordSearch('Export to Excel');
                window.dispatchEvent(new CustomEvent('agrimap_trigger_export_excel'));
                toast.success(language === 'ka' ? 'გენერირდება Excel-ის რეპორტი...' : 'Generating Excel spreadsheet report...');
                onClose();
            }
        });

        // -------------------------------------------------------------
        // 3. GIS MAP FEATURES & PLANTATION PARCELS
        // -------------------------------------------------------------
        if (Array.isArray(plantationFeatures)) {
            plantationFeatures.forEach(feature => {
                if (!feature) return;
                const fid = String(feature.id || Math.random());
                const rawName = feature.name || (feature as any).crop || `Parcel ${fid.slice(0, 6)}`;
                const name = typeof rawName === 'string' ? rawName : String(rawName || 'Parcel');
                const crop = String((feature as any).crop || 'Field Zone');
                const variety = (feature as any).variety ? ` • ${(feature as any).variety}` : '';
                const area = (feature as any).areaHa ? ` • ${Number((feature as any).areaHa).toFixed(2)} Ha` : '';
                const seedlings = (feature as any).seedlingCount ? ` • ${(feature as any).seedlingCount} seedlings` : '';
                const typeStr = feature.type ? String(feature.type).toUpperCase() : 'PARCEL';

                items.push({
                    id: `feature-${fid}`,
                    title: name,
                    subtitle: `${typeStr} • ${crop}${variety}${area}${seedlings}`,
                    category: 'map',
                    icon: <MapPin className="w-4 h-4 text-emerald-400" />,
                    badge: typeStr,
                    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                    keywords: [
                        name.toLowerCase(),
                        crop.toLowerCase(),
                        String((feature as any).variety || '').toLowerCase(),
                        fid.toLowerCase(),
                        'map',
                        'parcel',
                        'polygon',
                        'block',
                        'field',
                        'gis'
                    ].filter(Boolean),
                    action: () => {
                        onSetAppMode('design');
                        if (onSelectFeatureId) onSelectFeatureId(feature.id);
                        
                        // Extract center coordinates if available
                        const coords = (feature as any).geometry || (feature as any).coordinates || (feature as any).points;
                        if (Array.isArray(coords) && coords.length > 0 && onSetMapCenter) {
                            const first = coords[0];
                            if (Array.isArray(first) && first.length >= 2) {
                                onSetMapCenter([first[0], first[1]]);
                                if (onSetMapZoom) onSetMapZoom(16);
                            } else if (typeof first === 'object' && ('lat' in first || 'latitude' in first)) {
                                onSetMapCenter([first.lat || first.latitude, first.lng || first.longitude]);
                                if (onSetMapZoom) onSetMapZoom(16);
                            }
                        }
                        recordSearch(name);
                        toast.success(`Navigated to field parcel: ${name}`);
                        onClose();
                    }
                });
            });
        }

        // -------------------------------------------------------------
        // 4. EMPLOYEES & WORKERS
        // -------------------------------------------------------------
        if (Array.isArray(employees)) {
            employees.forEach(emp => {
                if (!emp) return;
                const empId = String(emp.id || Math.random());
                const empName = String(emp.name || 'Employee');
                const role = String(emp.role || 'Worker');
                const dept = (emp as any).department ? ` (${String((emp as any).department)})` : '';
                const phone = emp.phone ? ` • Tel: ${String(emp.phone)}` : '';
                const email = emp.email ? ` • ${String(emp.email)}` : '';

                items.push({
                    id: `emp-${empId}`,
                    title: empName,
                    subtitle: `${role}${dept}${phone}${email}`,
                    category: 'employees',
                    icon: <Users className="w-4 h-4 text-blue-400" />,
                    badge: role.toUpperCase(),
                    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                    keywords: [
                        empName.toLowerCase(),
                        role.toLowerCase(),
                        String(emp.phone || ''),
                        String(emp.email || '').toLowerCase(),
                        String((emp as any).department || '').toLowerCase(),
                        'employee',
                        'worker',
                        'staff',
                        'laborer',
                        'picker'
                    ].filter(Boolean),
                    action: () => {
                        onSetAppMode('system');
                        recordSearch(empName);
                        toast.success(`Opened details for ${empName}`);
                        onClose();
                    }
                });
            });
        }

        // -------------------------------------------------------------
        // 5. TASKS & WORK ASSIGNMENTS
        // -------------------------------------------------------------
        if (Array.isArray(workAssignments)) {
            workAssignments.forEach(task => {
                if (!task) return;
                const taskId = String(task.id || Math.random());
                const rawName = (task as any)?.workName ?? (task as any)?.title ?? (task as any)?.name ?? 'Field Task';
                const workName = typeof rawName === 'string' ? rawName : (typeof (rawName as any)?.title === 'string' ? (rawName as any).title : String(rawName || 'Field Task'));
                const taskType = String(task.taskType || 'Operation');
                const status = String(task.status || 'pending').toUpperCase();
                const dateStr = task.date ? new Date(task.date).toLocaleDateString() : 'Scheduled';
                const notesStr = task.notes ? ` • ${String(task.notes).slice(0, 40)}` : '';

                items.push({
                    id: `task-${taskId}`,
                    title: workName,
                    subtitle: `${taskType} • Status: ${status} • Date: ${dateStr}${notesStr}`,
                    category: 'tasks',
                    icon: <CheckSquare className="w-4 h-4 text-orange-400" />,
                    badge: status,
                    badgeColor: status === 'COMPLETED' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-orange-500/20 text-orange-300 border-orange-500/30',
                    keywords: [
                        String(workName || '').toLowerCase(),
                        String(taskType || '').toLowerCase(),
                        String(status || '').toLowerCase(),
                        String(task.notes || '').toLowerCase(),
                        'task',
                        'work',
                        'assignment',
                        'operation',
                        'job'
                    ].filter(Boolean),
                    action: () => {
                        onSetAppMode('tasks');
                        recordSearch(workName);
                        toast.success(`Opened task: ${workName}`);
                        onClose();
                    }
                });
            });
        }

        // -------------------------------------------------------------
        // 6. STOCK & INVENTORY ITEMS
        // -------------------------------------------------------------
        if (Array.isArray(inventoryItems)) {
            inventoryItems.forEach(item => {
                if (!item) return;
                const itemId = String(item.id || Math.random());
                const itemName = String(item.name || 'Inventory Item');
                const cat = String(item.category || 'Stock');
                const stockQty = item.currentStock ?? (item as any).quantity ?? 0;
                const uom = String(item.unitOfMeasure || (item as any).unit || 'units');
                const qty = `${stockQty} ${uom}`;
                const unitCost = item.unitCost ?? (item as any).price;
                const price = unitCost ? ` • $${unitCost}` : '';
                const location = item.location ? ` • Loc: ${String(item.location)}` : '';

                items.push({
                    id: `stock-${itemId}`,
                    title: itemName,
                    subtitle: `Category: ${cat} • In Stock: ${qty}${price}${location}`,
                    category: 'stock',
                    icon: <Package className="w-4 h-4 text-purple-400" />,
                    badge: cat.toUpperCase(),
                    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
                    keywords: [
                        itemName.toLowerCase(),
                        cat.toLowerCase(),
                        uom.toLowerCase(),
                        String(item.location || '').toLowerCase(),
                        'stock',
                        'inventory',
                        'warehouse',
                        'item',
                        'fertilizer',
                        'chemical'
                    ].filter(Boolean),
                    action: () => {
                        onSetAppMode('stock');
                        recordSearch(itemName);
                        toast.success(`Opened stock item: ${itemName}`);
                        onClose();
                    }
                });
            });
        }

        // -------------------------------------------------------------
        // 7. ORGANIZATIONS & PLANTATIONS
        // -------------------------------------------------------------
        if (Array.isArray(organizations)) {
            organizations.forEach(org => {
                if (!org) return;
                const orgId = String(org.id || Math.random());
                const orgName = String(org.name || 'Farm');
                const agri = String(org.agricultureType || 'General Agriculture');
                const region = String(org.region || org.country || 'Global');
                const tax = org.taxNumber ? ` • TAX: ${String(org.taxNumber)}` : '';

                items.push({
                    id: `org-${orgId}`,
                    title: orgName,
                    subtitle: `${agri} • ${region}${tax}`,
                    category: 'orgs',
                    icon: <Building2 className="w-4 h-4 text-amber-400" />,
                    badge: 'FARM',
                    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                    keywords: [
                        orgName.toLowerCase(),
                        String(org.legalName || '').toLowerCase(),
                        agri.toLowerCase(),
                        region.toLowerCase(),
                        String(org.taxNumber || '').toLowerCase(),
                        'organization',
                        'farm',
                        'company',
                        'plantation'
                    ].filter(Boolean),
                    action: () => {
                        if (onOpenTicketManager) onOpenTicketManager();
                        recordSearch(orgName);
                        toast.success(`Selected farm: ${orgName}`);
                        onClose();
                    }
                });
            });
        }

        // -------------------------------------------------------------
        // 8. MACHINERY & FLEET
        // -------------------------------------------------------------
        if (Array.isArray(machinery)) {
            machinery.forEach(mach => {
                if (!mach) return;
                const machId = String(mach.id || Math.random());
                const machName = String(mach.name || 'Machine');
                const status = String(mach.status || 'Active').toUpperCase();
                const typeStr = String(mach.type || 'Equipment');

                items.push({
                    id: `mach-${machId}`,
                    title: machName,
                    subtitle: `${typeStr} • Status: ${status}`,
                    category: 'stock',
                    icon: <Truck className="w-4 h-4 text-cyan-400" />,
                    badge: 'MACHINERY',
                    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
                    keywords: [
                        machName.toLowerCase(),
                        typeStr.toLowerCase(),
                        status.toLowerCase(),
                        'tractor',
                        'machinery',
                        'equipment',
                        'fleet',
                        'vehicle'
                    ].filter(Boolean),
                    action: () => {
                        onSetAppMode('system');
                        recordSearch(machName);
                        toast.success(`Opened machine: ${machName}`);
                        onClose();
                    }
                });
            });
        }

        // -------------------------------------------------------------
        // 9. HARVEST SESSIONS, NUTRITION PLANS & CROPS
        // -------------------------------------------------------------
        if (Array.isArray(harvestEvents)) {
            harvestEvents.forEach(ev => {
                if (!ev) return;
                const evId = String(ev.id || Math.random());
                const evName = typeof ev.name === 'string' ? ev.name : String((ev.name as any)?.name || 'Harvest Session');
                const status = String(ev.status || 'active').toUpperCase();
                const dateStr = ev.plannedStartDate ? new Date(ev.plannedStartDate).toLocaleDateString() : '';

                items.push({
                    id: `harvest-${evId}`,
                    title: evName,
                    subtitle: `${isKa ? 'მოსავლის სესია' : 'Harvest Session'} • ${status}${dateStr ? ` • ${dateStr}` : ''}`,
                    category: 'tasks',
                    icon: <Wheat className="w-4 h-4 text-amber-400" />,
                    badge: isKa ? 'მოსავალი' : 'HARVEST',
                    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                    keywords: [evName.toLowerCase(), status.toLowerCase(), 'მოსავალი', 'კრეფა', 'harvest', 'session'].filter(Boolean),
                    action: () => {
                        onSetAppMode('harvesting');
                        recordSearch(evName);
                        onClose();
                    }
                });
            });
        }

        if (Array.isArray(nutritionPlans)) {
            nutritionPlans.forEach(plan => {
                if (!plan) return;
                const planId = String(plan.id || Math.random());
                const planName = String(plan.name || 'Nutrition Plan');
                const desc = String((plan as any).notes || (plan as any).targetCrop || (plan as any).category || '');
                items.push({
                    id: `plan-${planId}`,
                    title: planName,
                    subtitle: desc || (isKa ? 'აგრონომიის კვების დანიშნულება' : 'Agronomy Nutrition Recipe'),
                    category: 'components',
                    icon: <Sprout className="w-4 h-4 text-teal-400" />,
                    badge: isKa ? 'დანიშნულება' : 'RECIPE',
                    badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
                    keywords: [planName.toLowerCase(), desc.toLowerCase(), 'კვება', 'დანიშნულება', 'რეცეპტი', 'აგრონომია', 'nutrition', 'recipe'].filter(Boolean),
                    action: () => {
                        onSetAppMode('agronomy');
                        recordSearch(planName);
                        onClose();
                    }
                });
            });
        }

        if (Array.isArray(crops)) {
            crops.forEach(crop => {
                if (!crop) return;
                const cropName = String(crop.name || 'Crop');
                const vars = Array.isArray(crop.varieties) ? crop.varieties.join(', ') : '';
                items.push({
                    id: `crop-${crop.id || cropName}`,
                    title: cropName,
                    subtitle: vars ? `${isKa ? 'ჯიშები' : 'Varieties'}: ${vars}` : (isKa ? 'კულტურა' : 'Registered Crop'),
                    category: 'map',
                    icon: <Sprout className="w-4 h-4 text-emerald-400" />,
                    badge: isKa ? 'კულტურა' : 'CROP',
                    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                    keywords: [cropName.toLowerCase(), vars.toLowerCase(), 'კულტურა', 'ჯიში', 'crop', 'variety'].filter(Boolean),
                    action: () => {
                        onSetAppMode('design');
                        recordSearch(cropName);
                        onClose();
                    }
                });
            });
        }

        return items;
    }, [
        plantationFeatures,
        employees,
        workAssignments,
        inventoryItems,
        harvestEvents,
        nutritionPlans,
        crops,
        organizations,
        machinery,
        language,
        isKa,
        currency,
        isDark,
        currentTheme,
        isManualOffline,
        pendingSyncCount,
        onOpenAiTab,
        onOpenVaultTab,
        onOpenLabTab
    ]);

    // Live Instant 1-Character + Multi-Word Filtering (Updates dynamically on every keystroke)
    const filteredResults = useMemo(() => {
        const q = query.trim().toLowerCase();
        
        let pool = allSearchItems;
        if (selectedCategory !== 'all') {
            pool = pool.filter(item => item.category === selectedCategory);
        }

        if (!q) {
            return pool.slice(0, 32);
        }

        const tokens = q.split(/\s+/).filter(Boolean);

        const scored = pool.map(item => {
            const titleLower = String(item.title || '').toLowerCase();
            const subLower = String(item.subtitle || '').toLowerCase();
            const badgeLower = String(item.badge || '').toLowerCase();
            const keywordsLower = (Array.isArray(item.keywords) ? item.keywords : [])
                .filter((k): k is string => typeof k === 'string' && k.length > 1)
                .map(k => k.toLowerCase());
            const titleWords = titleLower.split(/[\s/&(),-]+/).filter(Boolean);
            const subWords = subLower.split(/[\s/&(),-]+/).filter(Boolean);

            let totalScore = 0;

            for (const tok of tokens) {
                let tokScore = 0;
                if (titleLower === tok) tokScore = 1500;
                else if (titleLower.startsWith(tok)) tokScore = 1000;
                else if (titleWords.some(w => w.startsWith(tok))) tokScore = 700;
                else if (keywordsLower.some(k => k.startsWith(tok))) tokScore = 520;
                else if (titleLower.includes(tok)) tokScore = 300;
                else if (badgeLower.startsWith(tok)) tokScore = 240;
                else if (keywordsLower.some(k => k.includes(tok))) tokScore = 160;
                else if (subWords.some(w => w.startsWith(tok))) tokScore = 120;
                else if (subLower.includes(tok)) tokScore = 60;

                if (tokScore === 0) return { item, score: 0 };
                totalScore += tokScore;
            }

            // Priority boost for core modules & sub-components so typing "მ" immediately leads with მოსავალი / მარკეტი
            if (item.category === 'pages') totalScore += 180;
            else if (item.category === 'components') totalScore += 120;

            return { item, score: totalScore };
        });

        return scored
            .filter(res => res.score > 0)
            .sort((a, b) => b.score - a.score)
            .map(res => res.item)
            .slice(0, 45);
    }, [allSearchItems, query, selectedCategory]);

    // Keyboard navigation (Arrow Up / Down / Enter / Esc)
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!isOpen) return;

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex(prev => (prev < filteredResults.length - 1 ? prev + 1 : 0));
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex(prev => (prev > 0 ? prev - 1 : filteredResults.length - 1));
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (filteredResults[selectedIndex]) {
                    filteredResults[selectedIndex].action();
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, filteredResults, selectedIndex, onClose]);

    // Keep selected item visible in viewport
    useEffect(() => {
        if (listRef.current) {
            const activeElem = listRef.current.querySelector(`[data-index="${selectedIndex}"]`);
            if (activeElem) {
                activeElem.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    }, [selectedIndex]);

    // Reset index on query change
    useEffect(() => {
        setSelectedIndex(0);
    }, [query, selectedCategory]);

    // Categories list for interactive filter tabs
    const categories: { key: SearchCategory; label: string; count: number }[] = useMemo(() => {
        const getCount = (cat: SearchCategory) => {
            if (cat === 'all') return allSearchItems.length;
            return allSearchItems.filter(i => i.category === cat).length;
        };

        return [
            { key: 'all', label: isKa ? 'ყველა' : 'All', count: getCount('all') },
            { key: 'pages', label: isKa ? 'მოდულები' : 'Modules', count: getCount('pages') },
            { key: 'components', label: isKa ? 'კომპონენტები' : 'Components', count: getCount('components') },
            { key: 'map', label: isKa ? 'რუკა & ნაკვეთები' : 'Map & Fields', count: getCount('map') },
            { key: 'stock', label: isKa ? 'საწყობი' : 'Stock', count: getCount('stock') },
            { key: 'employees', label: isKa ? 'პერსონალი' : 'Team', count: getCount('employees') },
            { key: 'tasks', label: isKa ? 'მოსავალი & დავალებები' : 'Harvest & Tasks', count: getCount('tasks') },
            { key: 'orgs', label: isKa ? 'კომპანიები' : 'Farms', count: getCount('orgs') },
            { key: 'settings', label: isKa ? 'პარამეტრები' : 'Settings', count: getCount('settings') },
            { key: 'actions', label: isKa ? 'მოქმედებები' : 'Actions', count: getCount('actions') }
        ];
    }, [allSearchItems, isKa]);

    if (!isOpen) return null;

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-[9999] flex items-start justify-center pt-10 sm:pt-16 px-3 sm:px-6">
                {/* Backdrop */}
                <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onClose}
                    className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm transition-all"
                />

                {/* Spotlight Command Modal */}
                <motion.div 
                    initial={{ opacity: 0, scale: 0.97, y: -14 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97, y: -14 }}
                    transition={{ duration: 0.14, ease: 'easeOut' }}
                    className="relative w-full max-w-3xl bg-[#0b1222] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden z-10 flex flex-col max-h-[84vh]"
                >
                    {/* Search Input Bar */}
                    <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-900/90 flex items-center gap-3 relative">
                        <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                            <Search className="w-5 h-5" />
                        </div>

                        <input 
                            ref={inputRef}
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={
                                isKa
                                    ? 'ჩაწერეთ თუნდაც 1 ასო (მაგ: „მ“ — მოსავალი, მარკეტი, ნაკვეთები, კომპონენტები...)'
                                    : 'Type even 1 letter to search modules, components, fields, stock, workers...'
                            }
                            className="flex-1 bg-transparent text-white placeholder-slate-400 text-sm sm:text-base font-medium focus:outline-none tracking-tight"
                        />

                        {query && (
                            <span className="text-[11px] font-mono tabular-nums text-emerald-400 shrink-0">
                                {filteredResults.length}
                            </span>
                        )}

                        {query ? (
                            <button 
                                type="button"
                                onClick={() => {
                                    setQuery('');
                                    inputRef.current?.focus();
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                                aria-label={isKa ? 'გასუფთავება' : 'Clear'}
                            >
                                <X className="w-4 h-4" />
                            </button>
                        ) : (
                            <div className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 text-[10px] font-mono font-bold">
                                <span>ESC</span>
                            </div>
                        )}
                    </div>

                    {/* Category Filter Tabs */}
                    <div className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-900/50 border-b border-slate-800/80 overflow-x-auto custom-scrollbar-hide flex-nowrap">
                        {categories.map(cat => {
                            const isSelected = selectedCategory === cat.key;
                            return (
                                <button
                                    key={cat.key}
                                    type="button"
                                    onClick={() => setSelectedCategory(cat.key)}
                                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                        isSelected 
                                            ? 'bg-emerald-600 text-white' 
                                            : 'bg-slate-800/70 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                                    }`}
                                >
                                    <span>{cat.label}</span>
                                    <span className="text-[10px] font-mono tabular-nums opacity-75">
                                        {cat.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Search Results List */}
                    <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar max-h-[54vh]">
                        {filteredResults.length > 0 ? (
                            filteredResults.map((item, idx) => {
                                const isSelected = idx === selectedIndex;
                                return (
                                    <div
                                        key={item.id}
                                        data-index={idx}
                                        onClick={item.action}
                                        onMouseEnter={() => setSelectedIndex(idx)}
                                        className={`p-3 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors border ${
                                            isSelected 
                                                ? 'bg-emerald-600/15 border-emerald-500/40 text-white' 
                                                : 'bg-slate-900/40 border-slate-800/60 hover:bg-slate-800/50 text-slate-300'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <div className={`p-2 rounded-lg border shrink-0 ${
                                                isSelected 
                                                    ? 'bg-emerald-500/20 border-emerald-500/30 text-emerald-400' 
                                                    : 'bg-slate-800 border-slate-700 text-slate-400'
                                            }`}>
                                                {item.icon}
                                            </div>

                                            <div className="flex flex-col min-w-0 flex-1">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="font-semibold text-sm truncate text-white">
                                                        <HighlightMatch text={item.title} query={query} />
                                                    </span>
                                                    {item.badge && (
                                                        <span className="text-[10px] font-medium text-slate-400 shrink-0">
                                                            · {item.badge}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-slate-400 truncate mt-0.5">
                                                    <HighlightMatch text={item.subtitle} query={query} />
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            {isSelected && (
                                                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 font-semibold">
                                                    <span>Enter</span>
                                                    <CornerDownLeft className="w-3 h-3" />
                                                </span>
                                            )}
                                            <ArrowRight className={`w-4 h-4 transition-transform ${isSelected ? 'text-emerald-400 translate-x-0.5' : 'text-slate-600'}`} />
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            <div className="py-12 px-4 text-center">
                                <div className="w-12 h-12 bg-slate-800/80 rounded-xl flex items-center justify-center mx-auto mb-3 text-slate-400 border border-slate-700">
                                    <Search className="w-5 h-5" />
                                </div>
                                <h4 className="text-sm font-bold text-white mb-1">
                                    {isKa ? `„${query}“ — შედეგი ვერ მოიძებნა` : `No matches found for "${query}"`}
                                </h4>
                                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                                    {isKa
                                        ? 'სცადეთ მოდულის, კომპონენტის, სექტორის, მუშაკის ან საწყობის დასახელების პირველი ასო.'
                                        : 'Try typing the first letter of any module, component, parcel, worker, or stock item.'}
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Footer Bar with Keyboard Shortcuts & Recent Searches */}
                    <div className="p-3 bg-slate-900/90 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
                        {recentSearches.length > 0 && !query && (
                            <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar-hide max-w-full">
                                <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1 shrink-0">
                                    <History className="w-3 h-3 text-slate-500" /> {isKa ? 'ბოლო:' : 'Recent:'}
                                </span>
                                {recentSearches.map((rec, i) => (
                                    <button
                                        key={i}
                                        type="button"
                                        onClick={() => setQuery(rec)}
                                        className="text-[11px] bg-slate-800 hover:bg-slate-700 hover:text-white text-slate-300 px-2 py-0.5 rounded-md border border-slate-700 whitespace-nowrap transition-colors cursor-pointer"
                                    >
                                        {rec}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400 ml-auto shrink-0">
                            <span className="flex items-center gap-1">
                                <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300">↑</kbd>
                                <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300">↓</kbd>
                                <span>{isKa ? 'გადაადგილება' : 'Navigate'}</span>
                            </span>
                            <span className="flex items-center gap-1">
                                <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300">↵</kbd>
                                <span>{isKa ? 'გახსნა' : 'Open'}</span>
                            </span>
                            <span className="flex items-center gap-1">
                                <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300">ESC</kbd>
                                <span>{isKa ? 'დახურვა' : 'Close'}</span>
                            </span>
                        </div>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
};

export default GlobalSpotlightSearch;
