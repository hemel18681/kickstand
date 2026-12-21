'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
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

export function useConfig(): AppConfig {
  return useContext(ConfigContext).config;
}

export function useConfigLoaded(): boolean {
  return useContext(ConfigContext).loaded;
}
