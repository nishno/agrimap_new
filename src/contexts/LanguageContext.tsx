import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, startTransition } from 'react';
import { translations, Language } from '../translations';
import { safeStorage } from '../services/storageService';
import { translateUi, setUiLanguage, subscribeI18nReady, ensureLanguageDictionary, getI18nRevision } from '../i18n/runtime';
import { defaultBillingCurrency } from '../billing/locale';

export type Currency = 'USD' | 'GEL';
export type AppRegion = 'Georgia' | 'Global' | 'GE' | 'GLOBAL';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  region: 'Georgia' | 'Global' | 'GE' | 'GLOBAL';
  setRegion: (r: any) => void;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  formatCurrency: (amount: number) => string;
  t: (key: string, params?: Record<string, string | number>) => string;
  i18nRevision?: number;
}

const GLOBAL_CONTEXT_KEY = '__AGRIMAP_LANGUAGE_CONTEXT__';
let LanguageContext: React.Context<LanguageContextType | undefined>;
if (typeof window !== 'undefined') {
  if (!(window as any)[GLOBAL_CONTEXT_KEY]) {
    (window as any)[GLOBAL_CONTEXT_KEY] = createContext<LanguageContextType | undefined>(undefined);
  }
  LanguageContext = (window as any)[GLOBAL_CONTEXT_KEY];
} else {
  LanguageContext = createContext<LanguageContextType | undefined>(undefined);
}

const PARAM_TRANSLATE_KEYS = /^(unit|uom|role|status|currency)$/;

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = safeStorage.getItem('agri-app-lang');
      return saved === 'ka' || saved === 'en' ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  const [region, setRegionState] = useState<'Georgia' | 'Global' | 'GE' | 'GLOBAL'>(() => {
    try {
      const saved = safeStorage.getItem('agri-app-region');
      if (saved === 'Georgia' || saved === 'GE') return 'Georgia';
      if (saved === 'Global' || saved === 'GLOBAL') return 'Global';
      return 'Georgia';
    } catch {
      return 'Georgia';
    }
  });

  const [currency, setCurrencyState] = useState<Currency>(() => {
    try {
      const saved = safeStorage.getItem('agri-app-currency');
      if (saved === 'USD' || saved === 'GEL') return saved;
      return defaultBillingCurrency(region, language);
    } catch {
      return 'USD';
    }
  });

  const [i18nRevision, setI18nRevision] = useState<number>(() => getI18nRevision());

  useEffect(() => {
    setUiLanguage(language);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
    const unsub = subscribeI18nReady(() => {
      startTransition(() => {
        setI18nRevision(getI18nRevision());
      });
    });
    void ensureLanguageDictionary(language);
    return unsub;
  }, [language]);

  const setLanguage = useCallback((lang: Language) => {
    setUiLanguage(lang);
    safeStorage.setItem('agri-app-lang', lang);
    const automatic = defaultBillingCurrency(region, lang);
    safeStorage.setItem('agri-app-currency', automatic);
    startTransition(() => {
      setLanguageState(lang);
      setCurrencyState(automatic);
    });
  }, [region]);

  const setRegion = useCallback((r: any) => {
    const next = r === 'GE' || r === 'Georgia' ? 'Georgia' : 'Global';
    safeStorage.setItem('agri-app-region', next);
    const automatic = defaultBillingCurrency(next, language);
    safeStorage.setItem('agri-app-currency', automatic);
    setRegionState(next);
    setCurrencyState(automatic);
  }, [language]);

  const setCurrency = useCallback((c: Currency) => {
    safeStorage.setItem('agri-app-currency', c);
    setCurrencyState(c);
  }, []);

  const numberFormatter = useMemo(() => {
    try {
      return new Intl.NumberFormat(language === 'ka' ? 'ka-GE' : 'en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
      });
    } catch {
      return null;
    }
  }, [language, currency]);

  const formatCurrency = useCallback((amount: number): string => {
    if (numberFormatter) return numberFormatter.format(amount);
    return `${currency} ${Number(amount || 0).toFixed(2)}`;
  }, [numberFormatter, currency]);

  const t = useCallback((key: string, params?: Record<string, string | number>): string => {
    if (!key || typeof key !== 'string') return '';
    const current: any = translations[language];
    let result: any = current ? current[key] : undefined;
    let foundDirectly = typeof result === 'string';

    // 2) Try nested lookup if flat lookup didn't return a string
    if (!foundDirectly && key.indexOf('.') !== -1) {
      const keys = key.split('.');
      let node = current;
      for (let i = 0; i < keys.length; i++) {
        if (node && typeof node === 'object' && node[keys[i]] !== undefined) {
          node = node[keys[i]];
        } else {
          node = undefined;
          break;
        }
      }
      if (typeof node === 'string') {
        result = node;
        foundDirectly = true;
      }
    }

    // 3) Only call translateUi when the active language dictionary did NOT directly provide the string
    if (!foundDirectly || result === key) {
      const i18nLookup = translateUi(key, language);
      if (typeof i18nLookup === 'string' && i18nLookup && i18nLookup !== key) {
        result = i18nLookup;
        foundDirectly = true;
      }
    }

    // 4) Fallback to English translations if still missing
    if (!foundDirectly) {
      const fallbackCurrent: any = translations['en'];
      let fallbackResult: any = fallbackCurrent ? fallbackCurrent[key] : undefined;
      if (typeof fallbackResult !== 'string' && key.indexOf('.') !== -1) {
        const keys = key.split('.');
        let node = fallbackCurrent;
        for (let i = 0; i < keys.length; i++) {
          if (node && typeof node === 'object' && node[keys[i]] !== undefined) {
            node = node[keys[i]];
          } else {
            node = undefined;
            break;
          }
        }
        if (typeof node === 'string') {
          fallbackResult = node;
        }
      }
      const resolvedFallback = typeof fallbackResult === 'string' ? fallbackResult : key;
      result = language === 'ka' ? translateUi(resolvedFallback, language) : resolvedFallback;
    }

    if (typeof result !== 'string') {
      if (result && typeof result === 'object') {
        if (typeof (result as any).name === 'string') return (result as any).name;
        if (typeof (result as any).title === 'string') return (result as any).title;
        return String(key);
      }
      return String(result ?? key);
    }

    if (params) {
      for (const [paramKey, paramValue] of Object.entries(params)) {
        const token = `{${paramKey}}`;
        if (result.indexOf(token) === -1) continue;
        const replacement = String(
          language === 'ka' && PARAM_TRANSLATE_KEYS.test(paramKey)
            ? translateUi(String(paramValue), language)
            : paramValue
        );
        result = result.replaceAll(token, replacement);
      }
    }

    return result;
  }, [language, i18nRevision]);

  const contextValue = useMemo<LanguageContextType>(
    () => ({
      language,
      setLanguage,
      region,
      setRegion,
      currency,
      setCurrency,
      formatCurrency,
      t,
      i18nRevision,
    }),
    [language, setLanguage, region, setRegion, currency, setCurrency, formatCurrency, t, i18nRevision]
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
