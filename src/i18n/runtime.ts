import keys from './keys.json';
import { reviewed, terminology } from './overrides';

export type UiLanguage = 'en' | 'ka';

let activeLanguage: UiLanguage = (() => {
  try {
    return localStorage.getItem('agri-app-lang') === 'ka' ? 'ka' : 'en';
  } catch {
    return 'en';
  }
})();

const normalize = (text: string) => text.trim().replace(/\s+/g, ' ');
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let kaMap: Record<string, string> = { ...((keys as any).ka || {}), ...reviewed };
let enMap: Record<string, string> = { ...((keys as any).en || {}) };

const loadedDicts = new Set<UiLanguage>();
const loadingDicts = new Map<UiLanguage, Promise<void>>();
const listeners = new Set<() => void>();
let i18nRevision = 0;

// Lazily built lookup indexes & compiled regexes
let kaIndex: Map<string, string> | null = null;
let enIndex: Map<string, string> | null = null;
let reviewedIndex: Map<string, string> | null = null;
let templates: Array<{ key: string; regex: RegExp; names: string[] }> | null = null;
let compiledTerminology: Array<[RegExp, string]> | null = null;

// Bounded O(1) translation memoization cache per language
const cacheEn = new Map<string, string>();
const cacheKa = new Map<string, string>();
const MAX_CACHE = 5000;

const notifyListeners = () => {
  i18nRevision += 1;
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
};

export const getI18nRevision = () => i18nRevision;

export const subscribeI18nReady = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const ensureLanguageDictionary = (language: UiLanguage): Promise<void> => {
  if (loadedDicts.has(language)) return Promise.resolve();
  const existing = loadingDicts.get(language);
  if (existing) return existing;

  const promise = (language === 'ka' ? import('./ka.json') : import('./en.json'))
    .then((mod) => {
      const data = (mod && (mod as any).default) || mod || {};
      if (language === 'ka') {
        kaMap = { ...data, ...((keys as any).ka || {}), ...reviewed };
        kaIndex = null;
        templates = null;
        cacheKa.clear();
      } else {
        enMap = { ...data, ...((keys as any).en || {}) };
        enIndex = null;
        cacheEn.clear();
      }
      loadedDicts.add(language);
      loadingDicts.delete(language);
      notifyListeners();
    })
    .catch((err) => {
      loadingDicts.delete(language);
      console.warn(`[i18n] Failed to load ${language} dictionary chunk:`, err);
    });

  loadingDicts.set(language, promise);
  return promise;
};

export const setUiLanguage = (language: UiLanguage) => {
  activeLanguage = language;
  void ensureLanguageDictionary(language);
};

// Kick off non-blocking load ONLY for the currently active language on startup
void ensureLanguageDictionary(activeLanguage);

const buildIndex = (object: Record<string, string>) =>
  new Map(Object.keys(object).map((key) => [normalize(key).toLocaleLowerCase('en'), object[key]]));

const getKaIndex = () => (kaIndex ??= buildIndex(kaMap));
const getEnIndex = () => (enIndex ??= buildIndex(enMap));
const getReviewedIndex = () => (reviewedIndex ??= buildIndex(reviewed));

const getTemplates = () =>
  (templates ??= Object.keys(kaMap)
    .filter((key) => /\{\w+\}/.test(key))
    .map((key) => ({
      key,
      regex: new RegExp('^' + key.split(/\{\w+\}/).map(escaped).join('(.*?)') + '$'),
      names: key.match(/\{\w+\}/g) || [],
    }))
    .sort((a, b) => b.key.length - a.key.length));

const getCompiledTerminology = () =>
  (compiledTerminology ??= Object.entries(terminology).map(([word, translation]) => [
    new RegExp('(?<![A-Za-z0-9_])' + escaped(word) + '(?![A-Za-z0-9_])', 'gi'),
    translation,
  ]));

function polish(value: string): string {
  const protectedText: string[] = [];
  value = value.replace(/\[ACTION:[^\]]+\]|https?:\/\/[^\s]+|`[^`]+`|\{[^{}]+\}/g, (match) => {
    protectedText.push(match);
    return '\uE000' + (protectedText.length - 1) + '\uE001';
  });
  for (const [pattern, translation] of getCompiledTerminology()) {
    value = value.replace(pattern, translation);
  }
  if (/[ა-ჰ]/.test(value)) {
    value = value.replace(/\(([^()]*)\)/g, (raw, inside) =>
      /[A-Za-z]{3}/.test(inside) &&
      !/[ა-ჰ]/.test(inside) &&
      !/^(?:[A-Z\d /._-]+|Google|Firebase|Google (?:Meet|Chat|Sheets))$/.test(inside.trim())
        ? ''
        : raw
    );
  }
  return value
    .replace(/\uE000(\d+)\uE001/g, (_, i) => protectedText[Number(i)])
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function translateUi(value: any, language: UiLanguage = activeLanguage): any {
  if (typeof value !== 'string' || !value.trim()) return value;

  if (!loadedDicts.has(language)) {
    void ensureLanguageDictionary(language);
  }

  const cache = language === 'ka' ? cacheKa : cacheEn;
  const cached = cache.get(value);
  if (cached !== undefined) return cached;

  const key = normalize(value);
  const leading = value.match(/^\s*/)?.[0] || '';
  const trailing = value.match(/\s*$/)?.[0] || '';
  const dictionary = language === 'ka' ? kaMap : enMap;
  const lowerKey = key.toLocaleLowerCase('en');

  let translated =
    (language === 'ka' ? getReviewedIndex().get(lowerKey) : undefined) ??
    dictionary[key] ??
    (language === 'ka' ? getKaIndex() : getEnIndex()).get(lowerKey);

  if (translated === undefined && language === 'ka') {
    for (const entry of getTemplates()) {
      const match = entry.regex.exec(key);
      if (match) {
        let resolved = polish(kaMap[entry.key]);
        entry.names.forEach((name, i) => {
          resolved = resolved.replaceAll(name, match[i + 1]);
        });
        const out = leading + resolved + trailing;
        if (cache.size >= MAX_CACHE) cache.clear();
        cache.set(value, out);
        return out;
      }
    }
  }

  if (translated === undefined) translated = key;
  if (language === 'ka') translated = polish(translated);

  const out = leading + translated + trailing;
  if (cache.size >= MAX_CACHE) cache.clear();
  cache.set(value, out);
  return out;
}

export const uiText = (value: any) => translateUi(value);

export function formatUiTemplate(pattern: string, values: any[], language: UiLanguage = activeLanguage) {
  return String(translateUi(pattern, language)).replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ''));
}

export const uiTemplate = (pattern: string, values: any[]) => formatUiTemplate(pattern, values);
