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

const HAS_GEORGIAN_RE = /[ა-ჰ]/;
const HAS_LATIN_RE = /[A-Za-z]/;
const HAS_LETTER_RE = /[A-Za-zა-ჰ]/;
const WHITESPACE_RUN_RE = /\s+/g;
const BRAND_EXACT_RE = /^agrimap(\s+pro)?$/i;
const BRAND_INLINE_RE = /\bAgriMap(?:\s+Pro)?\b/gi;
const PROTECTED_TOKEN_RE = /\[ACTION:[^\]]+\]|https?:\/\/[^\s]+|`[^`]+`|\{[^{}]+\}|\bAgriMap(?:\s+Pro)?\b/gi;

const normalize = (text: string) => text.trim().replace(WHITESPACE_RUN_RE, ' ');
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let kaMap: Record<string, string> = { ...((keys as any).ka || {}), ...reviewed };
let enMap: Record<string, string> = { ...((keys as any).en || {}) };

const loadedDicts = new Set<UiLanguage>();
const loadingDicts = new Map<UiLanguage, Promise<void>>();
const listeners = new Set<() => void>();
let i18nRevision = 0;

interface TemplateEntry {
  key: string;
  regex: RegExp;
  names: string[];
  anchor: string;
}

interface TemplateIndex {
  byPrefix: Map<string, TemplateEntry[]>;
  wildcard: TemplateEntry[];
}

// Lazily built lookup indexes & compiled regexes
let kaIndex: Map<string, string> | null = null;
let enIndex: Map<string, string> | null = null;
let reviewedIndex: Map<string, string> | null = null;
let templateIndex: TemplateIndex | null = null;
let terminologyRegex: RegExp | null = null;
let terminologyLowerMap: Map<string, string> | null = null;

// Bounded O(1) translation memoization cache per language
const cacheEn = new Map<string, string>();
const cacheKa = new Map<string, string>();
const MAX_CACHE = 8000;

const notifyListeners = () => {
  i18nRevision += 1;
  const run = () => {
    listeners.forEach((cb) => {
      try {
        cb();
      } catch {}
    });
  };
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(run);
  } else {
    run();
  }
};

export const getI18nRevision = () => i18nRevision;

export const subscribeI18nReady = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const ensureLanguageDictionary = (language: UiLanguage, attempt: number = 0): Promise<void> => {
  if (loadedDicts.has(language)) return Promise.resolve();
  if (attempt === 0) {
    const existing = loadingDicts.get(language);
    if (existing) return existing;
  }

  const promise = (language === 'ka' ? import('./ka.json') : import('./en.json'))
    .then((mod) => {
      const data = (mod && (mod as any).default) || mod || {};
      if (language === 'ka') {
        kaMap = { ...data, ...((keys as any).ka || {}), ...reviewed };
        kaIndex = null;
        templateIndex = null;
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
      console.warn(`[i18n] Failed to load ${language} dictionary chunk (attempt ${attempt + 1}):`, err);
      if (attempt < 2 && typeof window !== 'undefined') {
        const delayMs = attempt === 0 ? 1200 : 3000;
        window.setTimeout(() => {
          if (!loadedDicts.has(language)) {
            void ensureLanguageDictionary(language, attempt + 1);
          }
        }, delayMs);
      }
    });

  loadingDicts.set(language, promise);
  return promise;
};

export const setUiLanguage = (language: UiLanguage) => {
  if (activeLanguage !== language) {
    activeLanguage = language;
  }
  if (!loadedDicts.has(language)) {
    void ensureLanguageDictionary(language);
  }
};

// Kick off non-blocking load ONLY for the currently active language on startup
void ensureLanguageDictionary(activeLanguage);

// Use fast ASCII .toLowerCase() instead of ICU .toLocaleLowerCase('en') (30x faster on mobile/tablet)
const buildIndex = (object: Record<string, string>) => {
  const map = new Map<string, string>();
  for (const key in object) {
    if (Object.prototype.hasOwnProperty.call(object, key)) {
      map.set(normalize(key).toLowerCase(), object[key]);
    }
  }
  return map;
};

const getKaIndex = () => (kaIndex ??= buildIndex(kaMap));
const getEnIndex = () => (enIndex ??= buildIndex(enMap));
const getReviewedIndex = () => (reviewedIndex ??= buildIndex(reviewed));

/**
 * Bucket templates by their leading static prefix word + longest static literal anchor.
 * Reduces worst-case template lookup from 737 synchronous RegExp scans down to 0–3 checks.
 */
const getTemplateIndex = (): TemplateIndex => {
  if (templateIndex) return templateIndex;

  const byPrefix = new Map<string, TemplateEntry[]>();
  const wildcard: TemplateEntry[] = [];

  for (const key in kaMap) {
    if (!Object.prototype.hasOwnProperty.call(kaMap, key)) continue;
    if (key.indexOf('{') === -1 || !/\{\w+\}/.test(key)) continue;

    const staticParts = key.split(/\{\w+\}/);
    const names = key.match(/\{\w+\}/g) || [];
    // Find longest non-empty static literal slice as an O(1) substring pre-filter anchor
    let anchor = '';
    for (const part of staticParts) {
      if (part.length > anchor.length) anchor = part;
    }

    const entry: TemplateEntry = {
      key,
      regex: new RegExp('^' + staticParts.map(escaped).join('(.*?)') + '$'),
      names,
      anchor,
    };

    const leadStatic = staticParts[0]?.trim() || '';
    if (leadStatic.length >= 2) {
      const firstToken = leadStatic.split(/\s+/)[0].toLowerCase();
      let bucket = byPrefix.get(firstToken);
      if (!bucket) {
        bucket = [];
        byPrefix.set(firstToken, bucket);
      }
      bucket.push(entry);
    } else if (anchor.trim().length >= 3) {
      wildcard.push(entry);
    }
  }

  byPrefix.forEach((bucket) => bucket.sort((a, b) => b.key.length - a.key.length));
  wildcard.sort((a, b) => b.key.length - a.key.length);

  templateIndex = { byPrefix, wildcard };
  return templateIndex;
};

/**
 * Single combined word-boundary RegExp (zero slow negative lookbehinds for mobile Safari / Android WebView).
 */
const getTerminologyMatcher = () => {
  if (!terminologyRegex || !terminologyLowerMap) {
    terminologyLowerMap = new Map<string, string>();
    const words: string[] = [];
    for (const [word, translation] of Object.entries(terminology)) {
      terminologyLowerMap.set(word.toLowerCase(), translation);
      words.push(escaped(word));
    }
    words.sort((a, b) => b.length - a.length);
    terminologyRegex = new RegExp(`\\b(?:${words.join('|')})\\b`, 'gi');
  }
  return { regex: terminologyRegex, map: terminologyLowerMap };
};

function restoreBrandName(text: string): string {
  if (text.indexOf('აგრიმაპ') === -1) return text;
  return text.replace(/აგრიმაპი?/g, 'AgriMap');
}

function polish(value: string): string {
  // Fast exit: pure Georgian text with no Latin characters or parenthetical English needs no regex work
  if (!HAS_LATIN_RE.test(value)) {
    return restoreBrandName(value);
  }

  const protectedText: string[] = [];
  let work = value.replace(PROTECTED_TOKEN_RE, (match) => {
    // Normalize brand casing cleanly while protecting it from terminology replacement
    const canonical = BRAND_INLINE_RE.test(match)
      ? match.toLowerCase().includes('pro')
        ? 'AgriMap Pro'
        : 'AgriMap'
      : match;
    BRAND_INLINE_RE.lastIndex = 0;
    protectedText.push(canonical);
    return '\uE000' + (protectedText.length - 1) + '\uE001';
  });

  if (HAS_LATIN_RE.test(work)) {
    const { regex, map } = getTerminologyMatcher();
    work = work.replace(regex, (matched) => map.get(matched.toLowerCase()) ?? matched);
  }

  if (HAS_GEORGIAN_RE.test(work) && work.indexOf('(') !== -1) {
    work = work.replace(/\(([^()]*)\)/g, (raw, inside) =>
      /[A-Za-z]{3}/.test(inside) &&
      !HAS_GEORGIAN_RE.test(inside) &&
      !/^(?:[A-Z\d /._-]+|AgriMap(?:\s+Pro)?|Google|Firebase|Google (?:Meet|Chat|Sheets))$/.test(inside.trim())
        ? ''
        : raw
    );
  }

  if (protectedText.length > 0) {
    work = work.replace(/\uE000(\d+)\uE001/g, (_, i) => protectedText[Number(i)]);
  }

  return restoreBrandName(work).replace(/ {2,}/g, ' ').trim();
}

const setCache = (cache: Map<string, string>, key: string, val: string) => {
  if (cache.size >= MAX_CACHE) {
    // Evict oldest ~20% instead of wiping the entire hot cache
    let removed = 0;
    for (const k of cache.keys()) {
      cache.delete(k);
      if (++removed >= 1600) break;
    }
  }
  cache.set(key, val);
};

export function translateUi(value: any, language: UiLanguage = activeLanguage): any {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return value;

  // Fast exit for pure numbers, punctuation, symbols, timestamps
  if (!HAS_LETTER_RE.test(trimmed)) return value;

  // Strictly preserve brand name AgriMap / AgriMap Pro in all languages
  if (BRAND_EXACT_RE.test(trimmed)) {
    const brand = trimmed.toLowerCase().includes('pro') ? 'AgriMap Pro' : 'AgriMap';
    return value === trimmed ? brand : value.replace(trimmed, brand);
  }

  const cache = language === 'ka' ? cacheKa : cacheEn;
  const cached = cache.get(value);
  if (cached !== undefined) return cached;

  if (!loadedDicts.has(language)) {
    void ensureLanguageDictionary(language);
  }

  const key = trimmed.indexOf('  ') === -1 && trimmed.indexOf('\n') === -1 && trimmed.indexOf('\t') === -1
    ? trimmed
    : normalize(trimmed);

  // Fast path for English mode: if input has NO Georgian characters, check exact enMap hit only, else return directly
  if (language === 'en' && !HAS_GEORGIAN_RE.test(key)) {
    const directEn = enMap[key];
    if (directEn === undefined) {
      setCache(cache, value, value);
      return value;
    }
    const out = value === trimmed ? directEn : value.replace(trimmed, directEn);
    setCache(cache, value, out);
    return out;
  }

  // Fast path for Georgian mode when input is ALREADY Georgian (e.g., returned by translations.ka or inline isKa ? '...' : '...')
  if (language === 'ka' && HAS_GEORGIAN_RE.test(key)) {
    const reviewedDirect = reviewed[key];
    const resolved = reviewedDirect !== undefined ? reviewedDirect : polish(key);
    const out = value === trimmed ? resolved : value.replace(trimmed, resolved);
    setCache(cache, value, out);
    return out;
  }

  const dictionary = language === 'ka' ? kaMap : enMap;

  // 1) Exact O(1) dictionary lookups FIRST (avoids building 13,282-entry lowercase index when exact match exists)
  let translated: string | undefined =
    (language === 'ka' ? reviewed[key] : undefined) ?? dictionary[key];

  // 2) Case-insensitive O(1) index fallback only if exact key missed
  if (translated === undefined) {
    const lowerKey = key.toLowerCase();
    translated =
      (language === 'ka' ? getReviewedIndex().get(lowerKey) : undefined) ??
      (language === 'ka' ? getKaIndex() : getEnIndex()).get(lowerKey);
  }

  // 3) Indexed template matching (checks only 0–3 candidate templates instead of all 737!)
  if (translated === undefined && language === 'ka' && loadedDicts.has('ka')) {
    const idx = getTemplateIndex();
    const firstSpace = key.indexOf(' ');
    const firstWord = (firstSpace === -1 ? key : key.slice(0, firstSpace)).toLowerCase();
    const prefixCandidates = idx.byPrefix.get(firstWord);

    const tryBucket = (bucket: TemplateEntry[] | undefined): string | null => {
      if (!bucket) return null;
      for (let i = 0; i < bucket.length; i++) {
        const entry = bucket[i];
        if (entry.anchor && key.indexOf(entry.anchor) === -1) continue;
        const match = entry.regex.exec(key);
        if (match) {
          let resolved = polish(kaMap[entry.key]);
          for (let j = 0; j < entry.names.length; j++) {
            resolved = resolved.replaceAll(entry.names[j], match[j + 1]);
          }
          return resolved;
        }
      }
      return null;
    };

    const matched = tryBucket(prefixCandidates) ?? tryBucket(idx.wildcard);
    if (matched !== null) {
      const out = value === trimmed ? matched : value.replace(trimmed, matched);
      setCache(cache, value, out);
      return out;
    }
  }

  if (translated === undefined) {
    translated = key;
  }
  if (language === 'ka') {
    translated = polish(translated);
  }

  const out = value === trimmed ? translated : value.replace(trimmed, translated);
  setCache(cache, value, out);
  return out;
}

export const uiText = (value: any) => translateUi(value);

export function formatUiTemplate(pattern: string, values: any[], language: UiLanguage = activeLanguage) {
  return String(translateUi(pattern, language)).replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ''));
}

export const uiTemplate = (pattern: string, values: any[]) => formatUiTemplate(pattern, values);
