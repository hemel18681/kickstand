'use client';

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { AppConfig } from '@/lib/types';

/** Until the server answers, offer nothing that might not work. */
export const DEFAULT_CONFIG: AppConfig = { inbox: 'off', billingProvider: 'stripe', publicDemo: false, mailTransport: 'none' };

const ConfigContext = createContext<{ config: AppConfig; loaded: boolean }>({ config: DEFAULT_CONFIG, loaded: false });
const CACHE_KEY = 'kickstand.config';

/**
 * Reads GET /api/config once per tab: whether this server keeps an email inbox, which billing
 * provider it runs and whether it is the public demo. Screens use it to offer only what works,
 * so a build never needs a separate flag that can disagree with the server.
 */
export function ConfigProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ config: AppConfig; loaded: boolean }>({ config: DEFAULT_CONFIG, loaded: false });

  useEffect(() => {
    const cached = window.sessionStorage.getItem(CACHE_KEY);
    if (cached) {
      try {
        setState({ config: { ...DEFAULT_CONFIG, ...(JSON.parse(cached) as AppConfig) }, loaded: true });
      } catch {
        window.sessionStorage.removeItem(CACHE_KEY);
      }
    }
    api<AppConfig>('/config')
      .then((config) => {
        window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(config));
        setState({ config: { ...DEFAULT_CONFIG, ...config }, loaded: true });
      })
      .catch(() => setState((s) => ({ ...s, loaded: true })));
  }, []);

  return <ConfigContext.Provider value={state}>{children}</ConfigContext.Provider>;
}

const noSubscribe = () => () => {};

/**
 * False while React hydrates this component (so it renders exactly what the server sent), true after.
 * A screen inside a Suspense boundary can hydrate after the config has arrived; without this it would
 * render the loaded config straight away and React would report a hydration mismatch.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

export function useConfig(): AppConfig {
  const config = useContext(ConfigContext).config;
  return useHydrated() ? config : DEFAULT_CONFIG;
}

export function useConfigLoaded(): boolean {
  const loaded = useContext(ConfigContext).loaded;
  return useHydrated() && loaded;
}
