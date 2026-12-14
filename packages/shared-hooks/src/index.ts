import { useTRPC } from '@stater/api-client';
import { formatMoney, type FormatMoneyOptions } from '@stater/core';
import {
  getThemePalette,
  normalizeThemeId,
  THEME_PRESETS,
  type SemanticThemePalette,
  type ThemeId,
} from '@stater/ui-tokens';
import type { Currency } from '@stater/validators';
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
      onSuccess: () => {
        void queryClient.invalidateQueries();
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

const THEME_STORAGE_KEY = 'stater:theme';

type BrowserGlobal = {
  localStorage?: { getItem(key: string): string | null; setItem(key: string, val: string): void };
  document?: { documentElement?: { dataset: Record<string, string | undefined> } };
};

function readCachedTheme(): ThemeId {
  try {
    const g = globalThis as unknown as BrowserGlobal;
    if (g.localStorage) {
      return normalizeThemeId(g.localStorage.getItem(THEME_STORAGE_KEY));
    }
  } catch {
    // Ignore storage errors
  }
  return 'orange';
}

export function applyWebTheme(themeId: ThemeId) {
  try {
    const g = globalThis as unknown as BrowserGlobal;
    if (g.document?.documentElement) {
      g.document.documentElement.dataset.theme = themeId;
    }
    if (g.localStorage) {
      g.localStorage.setItem(THEME_STORAGE_KEY, themeId);
    }
  } catch {
    // Ignore non-browser environments
  }
}

export function useTheme(enabled = true) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const meQuery = useMe(enabled);
  const serverTheme = meQuery.data?.preferences.theme
    ? normalizeThemeId(meQuery.data.preferences.theme)
    : null;

  const [themeId, setThemeIdState] = useState<ThemeId>(() => serverTheme ?? readCachedTheme());

  useEffect(() => {
    if (serverTheme) {
      setThemeIdState(serverTheme);
    }
  }, [serverTheme]);

  useEffect(() => {
    applyWebTheme(themeId);
  }, [themeId]);

  const mutation = useMutation(
    trpc.me.updatePreferences.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.me.get.queryKey() });
      },
    }),
  );

  const setTheme = useCallback(
    (next: ThemeId) => {
      const normalized = normalizeThemeId(next);
      setThemeIdState(normalized);
      applyWebTheme(normalized);
      if (enabled) {
        mutation.mutate({ theme: normalized });
      }
    },
    [enabled, mutation],
  );

  const palette: SemanticThemePalette = getThemePalette(themeId);

  return {
    themeId,
    palette,
    presets: THEME_PRESETS,
    setTheme,
    isUpdating: mutation.isPending,
  };
}
