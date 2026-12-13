import { useTRPC } from '@stater/api-client';
import { formatMoney, type FormatMoneyOptions } from '@stater/core';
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
