import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ThematicTone } from '../components/common/ThematicWidgetHub';

export interface ModuleSubNavItem {
  id: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  metric?: string | number;
  tone?: ThematicTone;
  locked?: boolean;
  onSelect: () => void;
}

export interface ModuleSubNavConfig {
  ownerKey?: string;
  moduleTitle: string;
  activeId: string | null; // null or 'hub' when on hub grid
  hubLabel?: string;
  onBackToHub?: () => void;
  items: ModuleSubNavItem[];
}

interface ModuleSubNavContextValue {
  subNav: ModuleSubNavConfig | null;
  setSubNav: React.Dispatch<React.SetStateAction<ModuleSubNavConfig | null>>;
}

const ModuleSubNavContext = createContext<ModuleSubNavContextValue>({
  subNav: null,
  setSubNav: () => {},
});

export const ModuleSubNavProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [subNav, setSubNav] = useState<ModuleSubNavConfig | null>(null);
  const value = useMemo(() => ({ subNav, setSubNav }), [subNav]);
  return <ModuleSubNavContext.Provider value={value}>{children}</ModuleSubNavContext.Provider>;
};

export const useModuleSubNav = (): ModuleSubNavConfig | null => {
  return useContext(ModuleSubNavContext).subNav;
};

/**
 * Registers a module's widget sub-components with the global Header & workspace switcher.
 * Uses a ref-backed callback indirection + lightweight signature so frequent parent renders
 * never cause infinite update loops while clicks always invoke the latest handler.
 */
export function useRegisterModuleSubNav(config: Omit<ModuleSubNavConfig, 'ownerKey'> | null): void {
  const { setSubNav } = useContext(ModuleSubNavContext);
  const ownerKey = useId();
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  const signature = config
    ? `${config.moduleTitle}::${config.activeId || ''}::${config.hubLabel || ''}::${config.items
        .map(i => `${i.id}|${i.title}|${i.metric ?? ''}|${i.locked ? '1' : '0'}`)
        .join(';')}`
    : '';

  const stableBackToHub = useCallback(() => {
    latestConfigRef.current?.onBackToHub?.();
  }, []);

  useEffect(() => {
    const current = latestConfigRef.current;
    if (!current || !current.items || current.items.length === 0) {
      setSubNav(prev => (prev?.ownerKey === ownerKey ? null : prev));
      return;
    }

    const wrappedItems: ModuleSubNavItem[] = current.items.map(item => ({
      ...item,
      onSelect: () => {
        const latestItem = latestConfigRef.current?.items.find(x => x.id === item.id);
        if (latestItem) latestItem.onSelect();
        else item.onSelect();
      },
    }));

    setSubNav({
      ownerKey,
      moduleTitle: current.moduleTitle,
      activeId: current.activeId,
      hubLabel: current.hubLabel,
      onBackToHub: current.onBackToHub ? stableBackToHub : undefined,
      items: wrappedItems,
    });
  }, [ownerKey, signature, setSubNav, stableBackToHub]);

  useEffect(() => {
    return () => {
      setSubNav(prev => (prev?.ownerKey === ownerKey ? null : prev));
    };
  }, [ownerKey, setSubNav]);
}

/**
 * Declarative wrapper for registering module sub-navigation inside conditional JSX branches.
 */
export const RegisterModuleSubNav: React.FC<{ config: Omit<ModuleSubNavConfig, 'ownerKey'> | null }> = ({
  config,
}) => {
  useRegisterModuleSubNav(config);
  return null;
};
