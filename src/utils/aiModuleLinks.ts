import type { AppMode } from '../types';

export interface AiNavigationLink {
  mode: AppMode;
  label: string;
  subTab?: string;
}

const VALID_APP_MODES = new Set<string>([
  'dashboard',
  'design',
  'harvesting',
  'tasks',
  'stock',
  'accounting',
  'agronomy',
  'system',
  'founders',
  'tools',
  'labs',
  'ai',
  'community',
  'marketplace',
  'profile',
  'my_work',
  'guide',
  'logs',
  'admin'
]);

const MODE_ALIASES: Record<string, { mode: AppMode; subTab?: string }> = {
  map: { mode: 'design' },
  gis: { mode: 'design' },
  plantation: { mode: 'design' },
  harvest: { mode: 'harvesting' },
  weighing: { mode: 'harvesting' },
  warehouse: { mode: 'stock' },
  inventory: { mode: 'stock' },
  hr: { mode: 'tools' },
  individual_tools: { mode: 'tools' },
  feedback: { mode: 'tools', subTab: 'feedback_agent' },
  feedback_agent: { mode: 'tools', subTab: 'feedback_agent' },
  tickets: { mode: 'tools', subTab: 'feedback_agent' },
  super_admin: { mode: 'tools', subTab: 'super_admin' },
  hardware: { mode: 'labs' },
  labs: { mode: 'labs' },
  tissue: { mode: 'labs' },
  cameras: { mode: 'labs' },
  scales: { mode: 'labs' },
  ai_analyst: { mode: 'ai' },
  agro_analyst: { mode: 'ai' },
  finance: { mode: 'accounting' },
  ledger: { mode: 'accounting' },
  market: { mode: 'marketplace' },
  communicator: { mode: 'community' },
  chat: { mode: 'community' },
  sop: { mode: 'guide' },
  help: { mode: 'guide' },
  company: { mode: 'founders' },
  enterprise: { mode: 'founders' },
  kyc: { mode: 'profile' },
  planner: { mode: 'tasks' },
  works: { mode: 'tasks' },
  field_manager: { mode: 'system' }
};

export function normalizeAiModuleTarget(rawMode: string): { mode: AppMode; subTab?: string } | null {
  const cleaned = rawMode.trim().toLowerCase();
  if (!cleaned) return null;

  if (cleaned.includes(':')) {
    const [base, sub] = cleaned.split(':');
    const normalizedBase = normalizeAiModuleTarget(base);
    if (normalizedBase) {
      return { mode: normalizedBase.mode, subTab: sub || normalizedBase.subTab };
    }
  }

  if (MODE_ALIASES[cleaned]) {
    return MODE_ALIASES[cleaned];
  }

  if (VALID_APP_MODES.has(cleaned)) {
    return { mode: cleaned as AppMode };
  }

  return null;
}

interface KeywordModuleRule {
  mode: AppMode;
  subTab?: string;
  labelKa: string;
  labelEn: string;
  patterns: RegExp;
}

const KEYWORD_MODULE_RULES: KeywordModuleRule[] = [
  {
    mode: 'design',
    labelKa: 'რუკა და GIS დაგეგმვა',
    labelEn: 'Map & GIS Planner',
    patterns: /(რუკა|პოლიგონ|საზღვრ|კადასტრ|ნაკვეთ|სატელიტ|სექტორ|map|polygon|gis|boundary|cadast|parcel|gps|coordinates)/i
  },
  {
    mode: 'harvesting',
    labelKa: 'მოსავლის აღება და აწონვა',
    labelEn: 'Harvest & Weigh Station',
    patterns: /(მოსავალ|აწონვ|სასწორ|ყუთ|კრეფ|პალეტ|ტარა|harvest|weigh|scale|tare|crate|pallet|picker)/i
  },
  {
    mode: 'stock',
    labelKa: 'საწყობი და მარაგები',
    labelEn: 'Warehouse & Stock',
    patterns: /(საწყობ|მარაგ|fifo|სასუქ|პესტიციდ|ტარის მარაგ|warehouse|stock|inventory|fertilizer stock|packaging)/i
  },
  {
    mode: 'tasks',
    labelKa: 'დამგეგმავი და სამუშაოები',
    labelEn: 'Planner & Work Assignments',
    patterns: /(ამოცან|დავალებ|სამუშაო|განრიგ|დამგეგმავ|ტექნიკა|მანქან|task|assignment|schedule|planner|vehicle|reminder)/i
  },
  {
    mode: 'agronomy',
    labelKa: 'აგრონომია და კვების გეგმა',
    labelEn: 'Agronomy & Nutrition',
    patterns: /(აგრონომ|ნიადაგ|მორწყვ|შეწამვლ|გასხვლ|კვების გეგმ|ფენოლოგ|დაავადებ|agronom|soil|irrigat|spray|prun|nutrition|pathogen|ph\b)/i
  },
  {
    mode: 'ai',
    labelKa: 'AI აგრო ანალიტიკოსი',
    labelEn: 'AI Agro Analyst',
    patterns: /(აგრო ანალიტ|კულტურის შერჩევ|მიკროკლიმატ|ბიზნეს ანალიზ|ai agro|agro analyst|suitability|microclimate|market intelligence)/i
  },
  {
    mode: 'labs',
    labelKa: 'ლაბორატორია და აპარატურა',
    labelEn: 'Labs & Hardware',
    patterns: /(ლაბორატორ|ქსოვილის ანალიზ|კამერ|დრონ|სენსორ|სკანერ|პრინტერ|zebra|nfc|rfid|tissue|camera|drone|iot|hardware|labs)/i
  },
  {
    mode: 'accounting',
    labelKa: 'ბუღალტერია და ფინანსები',
    labelEn: 'Accounting & Finance',
    patterns: /(ბუღალტ|ფინანს|ხარჯ|შემოსავალ|ხელფას|ინვოის|ტარიფ|accounting|ledger|expense|revenue|payroll|invoice|opex)/i
  },
  {
    mode: 'founders',
    labelKa: 'დამფუძნებლები და კომპანია',
    labelEn: 'Founders & Enterprise',
    patterns: /(კომპანიის რეგისტრ|დამფუძნებ|წილებ|საგადასახადო|founder|company registration|equity|enterprise|tax id)/i
  },
  {
    mode: 'profile',
    labelKa: 'პროფილი და KYC ვერიფიკაცია',
    labelEn: 'Profile & KYC',
    patterns: /(პროფილ|ვერიფიკაც|პასპორტ|პირადობ|kyc|profile|verification|identity)/i
  },
  {
    mode: 'tools',
    subTab: 'feedback_agent',
    labelKa: 'Feedback AI აგენტის ჰაბი',
    labelEn: 'Feedback AI Agent Hub',
    patterns: /(feedback|ტიკეტ|ბილეთ|ხარვეზ|ბაგ|ticket|bug report|support queue|agrimapai agents)/i
  },
  {
    mode: 'tools',
    labelKa: 'ინდივიდუალური ხელსაწყოები',
    labelEn: 'Individual Tools',
    patterns: /(ინდივიდუალურ|რეზერვ|ბექაპ|სუპერ ადმინ|ჟურნალ|individual tools|backup|super admin|system logs)/i
  },
  {
    mode: 'marketplace',
    labelKa: 'მარკეტი და გაყიდვები',
    labelEn: 'Marketplace',
    patterns: /(მარკეტ|ბაზარ|გაყიდვ|შეკვეთ|marketplace|buyer|listing|wholesale)/i
  },
  {
    mode: 'community',
    labelKa: 'კომუნიკატორი',
    labelEn: 'Communicator',
    patterns: /(კომუნიკატორ|ჩატი|გუნდური მიმოწერ|communicator|team chat|forum)/i
  }
];

export function extractAiNavigationLinks(
  rawText: string,
  isKa: boolean,
  userPrompt?: string
): { cleanText: string; links: AiNavigationLink[] } {
  const links: AiNavigationLink[] = [];
  const seen = new Set<string>();

  const pushLink = (mode: AppMode, label: string, subTab?: string) => {
    const key = `${mode}:${subTab || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ mode, label, subTab });
  };

  const actionRegex = /\[ACTION:([a-zA-Z0-9_:-]+):([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = actionRegex.exec(rawText)) !== null) {
    const target = normalizeAiModuleTarget(match[1]);
    if (target) {
      pushLink(target.mode, match[2].trim(), target.subTab);
    }
  }

  const cleanText = rawText.replace(actionRegex, '').replace(/\n{3,}/g, '\n\n').trim();

  // Infer up to 3 relevant module links automatically when AI didn't emit explicit [ACTION:...] tags
  if (links.length === 0) {
    const combinedText = `${userPrompt || ''}\n${cleanText}`;
    for (const rule of KEYWORD_MODULE_RULES) {
      if (links.length >= 3) break;
      if (rule.patterns.test(combinedText)) {
        pushLink(rule.mode, isKa ? rule.labelKa : rule.labelEn, rule.subTab);
      }
    }
  }

  return { cleanText, links: links.slice(0, 4) };
}

export function navigateWithAiLink(
  link: AiNavigationLink,
  onNavigateMode?: (mode: AppMode) => void
): void {
  if (link.mode === 'tools' && link.subTab) {
    window.dispatchEvent(new CustomEvent('agrimap_open_tools_tab', { detail: link.subTab }));
  }
  if (onNavigateMode) {
    onNavigateMode(link.mode);
  } else {
    window.dispatchEvent(new CustomEvent('agrimap_set_mode', { detail: link.mode }));
  }
}
