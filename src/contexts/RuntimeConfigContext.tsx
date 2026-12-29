import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SYSTEM_RUNTIME_CONFIG,
  getCachedRuntimeConfigSync,
  saveRuntimeConfig,
  subscribeRuntimeConfig,
  type BridgeEndpointsConfig,
  type RuntimeConfigSource,
  type RuntimePopupItem,
  type SaveRuntimeConfigResult,
  type SystemRuntimeConfig,
} from '../services/runtimeConfigService';

interface RuntimeConfigContextValue {
  config: SystemRuntimeConfig;
  source: RuntimeConfigSource;
  isLoaded: boolean;
  bridgeEndpoints: BridgeEndpointsConfig;
  activePopups: RuntimePopupItem[];
  getUiText: (key: string, fallback: string) => string;
  isMenuVisible: (menuId: string) => boolean;
  getMenuOrderIndex: (menuId: string) => number;
  isFeatureEnabled: (flagKey: string, defaultValue?: boolean) => boolean;
  updateRuntimeConfig: (
    next: Partial<SystemRuntimeConfig>,
    updatedBy?: string
  ) => Promise<SaveRuntimeConfigResult>;
}

const defaultContextValue: RuntimeConfigContextValue = {
  config: DEFAULT_SYSTEM_RUNTIME_CONFIG,
  source: 'default',
  isLoaded: false,
  bridgeEndpoints: DEFAULT_SYSTEM_RUNTIME_CONFIG.bridgeEndpoints,
  activePopups: [],
  getUiText: (_key, fallback) => fallback,
  isMenuVisible: () => true,
  getMenuOrderIndex: () => 999,
  isFeatureEnabled: (_flag, defaultValue = true) => defaultValue,
  updateRuntimeConfig: (next, updatedBy) => saveRuntimeConfig(next, updatedBy),
};

const RuntimeConfigContext = createContext<RuntimeConfigContextValue>(defaultContextValue);

export const RuntimeConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<SystemRuntimeConfig>(() => getCachedRuntimeConfigSync());
  const [source, setSource] = useState<RuntimeConfigSource>('default');
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeRuntimeConfig((nextConfig, nextSource) => {
      setConfig(nextConfig);
      setSource(nextSource);
      setIsLoaded(true);
    });
    return unsubscribe;
  }, []);

  const getUiText = useCallback(
    (key: string, fallback: string): string => {
      const override = config.uiTexts?.[key];
      if (typeof override === 'string' && override.trim().length > 0) {
        return override;
      }
      return fallback;
    },
    [config.uiTexts]
  );

  const isMenuVisible = useCallback(
    (menuId: string): boolean => {
      // Safety invariant: never hide Super Admin control access
      if (menuId === 'admin') return true;
      if (config.menuVisibility && menuId in config.menuVisibility) {
        return config.menuVisibility[menuId] !== false;
      }
      return true;
    },
    [config.menuVisibility]
  );

  const getMenuOrderIndex = useCallback(
    (menuId: string): number => {
      const idx = config.menuOrder?.indexOf(menuId) ?? -1;
      return idx >= 0 ? idx : 999;
    },
    [config.menuOrder]
  );

  const isFeatureEnabled = useCallback(
    (flagKey: string, defaultValue = true): boolean => {
      if (config.featureFlags && flagKey in config.featureFlags) {
        return Boolean(config.featureFlags[flagKey]);
      }
      return defaultValue;
    },
    [config.featureFlags]
  );

  const updateRuntimeConfig = useCallback(
    (next: Partial<SystemRuntimeConfig>, updatedBy?: string) => {
      return saveRuntimeConfig({ ...config, ...next }, updatedBy);
    },
    [config]
  );

  const value = useMemo<RuntimeConfigContextValue>(
    () => ({
      config,
      source,
      isLoaded,
      bridgeEndpoints: config.bridgeEndpoints,
      activePopups: config.activePopups || [],
      getUiText,
      isMenuVisible,
      getMenuOrderIndex,
      isFeatureEnabled,
      updateRuntimeConfig,
    }),
    [config, source, isLoaded, getUiText, isMenuVisible, getMenuOrderIndex, isFeatureEnabled, updateRuntimeConfig]
  );

  return <RuntimeConfigContext.Provider value={value}>{children}</RuntimeConfigContext.Provider>;
};

export const useRuntimeConfig = (): RuntimeConfigContextValue => useContext(RuntimeConfigContext);
