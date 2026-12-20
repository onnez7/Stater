import { useTRPC } from '@upside/api-client';
import { formatMoney, type FormatMoneyOptions } from '@upside/core';
import {
  getThemePalette,
  normalizeThemeId,
  normalizeThemeMode,
  THEME_PRESETS,
  type SemanticThemePalette,
  type ThemeId,
  type ThemeMode,
} from '@upside/ui-tokens';
import type { Currency } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

export function useAuthProviders() {
  const trpc = useTRPC();
  return useQuery(trpc.me.authProviders.queryOptions());
}

export function useMe(enabled = true) {
  const trpc = useTRPC();
  return useQuery({
    ...trpc.me.get.queryOptions(),
    enabled,
  });
}

export function usePrivacyMode(enabled = true) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const meQuery = useMe(enabled);
  const serverPrivacy = meQuery.data?.preferences.privacyMode ?? false;
  const [optimisticPrivacy, setOptimisticPrivacy] = useState<boolean>(serverPrivacy);

  useEffect(() => {
    setOptimisticPrivacy(serverPrivacy);
  }, [serverPrivacy]);

  const mutation = useMutation(
    trpc.me.updatePreferences.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.me.get.queryKey() });
      },
    }),
  );

  const togglePrivacy = useCallback(() => {
    const next = !optimisticPrivacy;
    setOptimisticPrivacy(next);
    mutation.mutate({ privacyMode: next });
  }, [mutation, optimisticPrivacy]);

  return {
    privacyMode: optimisticPrivacy,
    togglePrivacy,
    isUpdating: mutation.isPending,
  };
}

export function useFormatMoney(enabled = true) {
  const meQuery = useMe(enabled);
  const privacyMode = meQuery.data?.preferences.privacyMode ?? false;
  const locale = meQuery.data?.preferences.locale ?? 'pt-BR';
  const defaultCurrency =
    (meQuery.data?.activeSpace?.baseCurrency as Currency | undefined) ?? 'BRL';

  return useCallback(
    (
      minorAmount: bigint | number,
      currency: Currency = defaultCurrency,
      opts: FormatMoneyOptions = {},
    ) =>
      formatMoney(minorAmount, currency, {
        locale,
        hidden: privacyMode,
        ...opts,
      }),
    [defaultCurrency, locale, privacyMode],
  );
}

export function useSpaces(enabled = true) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    ...trpc.spaces.list.queryOptions(),
    enabled,
  });

  const meQuery = useMe(enabled);

  const setActiveMutation = useMutation(
    trpc.spaces.setActive.mutationOptions({
      onSuccess: async () => {
        await queryClient.cancelQueries();
        await queryClient.resetQueries();
      },
    }),
  );

  const createSpaceMutation = useMutation(
    trpc.spaces.create.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries();
      },
    }),
  );

  const updateSpaceMutation = useMutation(
    trpc.spaces.update.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries();
      },
    }),
  );

  return {
    spaces: listQuery.data ?? [],
    activeSpace: meQuery.data?.activeSpace ?? listQuery.data?.[0] ?? null,
    isLoading: listQuery.isLoading || meQuery.isLoading,
    switchSpace: (spaceId: string) => setActiveMutation.mutateAsync({ spaceId }),
    createSpace: createSpaceMutation.mutateAsync,
    updateSpace: updateSpaceMutation.mutateAsync,
    isSwitching: setActiveMutation.isPending,
  };
}

const THEME_STORAGE_KEY = 'upside:theme';

type BrowserGlobal = {
  localStorage?: { getItem(key: string): string | null; setItem(key: string, val: string): void };
  document?: {
    documentElement?: {
      dataset: Record<string, string | undefined>;
      classList?: { toggle(cls: string, force?: boolean): void };
    };
  };
  matchMedia?: (query: string) => { matches: boolean };
};

function resolveEffectiveTheme(mode: ThemeMode): ThemeId {
  if (mode === 'system') {
    try {
      const g = globalThis as unknown as BrowserGlobal;
      if (g.matchMedia && g.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light';
      }
    } catch {
      // fallback dark
    }
    return 'dark';
  }
  return normalizeThemeId(mode);
}

function readCachedThemeMode(): ThemeMode {
  try {
    const g = globalThis as unknown as BrowserGlobal;
    if (g.localStorage) {
      return normalizeThemeMode(g.localStorage.getItem(THEME_STORAGE_KEY));
    }
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

export function applyWebTheme(mode: ThemeMode) {
  try {
    const effective = resolveEffectiveTheme(mode);
    const g = globalThis as unknown as BrowserGlobal;
    if (g.document?.documentElement) {
      g.document.documentElement.dataset.theme = effective;
      g.document.documentElement.classList?.toggle('dark', effective === 'dark');
    }
    if (g.localStorage) {
      g.localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
  } catch {
    // Ignore non-browser environments
  }
}

export function useTheme(enabled = true) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const meQuery = useMe(enabled);
  const serverMode = meQuery.data?.preferences.theme
    ? normalizeThemeMode(meQuery.data.preferences.theme)
    : null;

  const [themeMode, setThemeModeState] = useState<ThemeMode>(
    () => serverMode ?? readCachedThemeMode(),
  );

  useEffect(() => {
    if (serverMode) {
      setThemeModeState(serverMode);
    }
  }, [serverMode]);

  useEffect(() => {
    applyWebTheme(themeMode);
  }, [themeMode]);

  const mutation = useMutation(
    trpc.me.updatePreferences.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.me.get.queryKey() });
      },
    }),
  );

  const setTheme = useCallback(
    (next: ThemeMode | ThemeId) => {
      const normalized = normalizeThemeMode(next);
      setThemeModeState(normalized);
      applyWebTheme(normalized);
      if (enabled) {
        mutation.mutate({ theme: normalized });
      }
    },
    [enabled, mutation],
  );

  const themeId: ThemeId = resolveEffectiveTheme(themeMode);
  const palette: SemanticThemePalette = getThemePalette(themeId);

  return {
    themeId,
    themeMode,
    palette,
    presets: THEME_PRESETS,
    setTheme,
    isUpdating: mutation.isPending,
  };
}
