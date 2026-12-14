import { useTRPC } from '@stater/api-client';
import { useMe } from '@stater/shared-hooks';
import {
  getThemePalette,
  normalizeThemeId,
  THEME_PRESETS,
  type SemanticThemePalette,
  type ThemeId,
} from '@stater/ui-tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

const MOBILE_THEME_KEY = 'stater_theme_id_v1';

interface AppThemeContextValue {
  themeId: ThemeId;
  palette: SemanticThemePalette;
  presets: SemanticThemePalette[];
  setTheme: (next: ThemeId) => void;
}

const AppThemeContext = createContext<AppThemeContextValue>({
  themeId: 'orange',
  palette: getThemePalette('orange'),
  presets: THEME_PRESETS,
  setTheme: () => {},
});

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const meQuery = useMe(true);
  const [themeId, setThemeId] = useState<ThemeId>('orange');

  useEffect(() => {
    void SecureStore.getItemAsync(MOBILE_THEME_KEY).then((stored) => {
      if (stored) setThemeId(normalizeThemeId(stored));
    });
  }, []);

  useEffect(() => {
    const serverTheme = meQuery.data?.preferences?.theme;
    if (serverTheme) {
      const normalized = normalizeThemeId(serverTheme);
      setThemeId(normalized);
      void SecureStore.setItemAsync(MOBILE_THEME_KEY, normalized);
    }
  }, [meQuery.data?.preferences?.theme]);

  const updatePrefs = useMutation(
    trpc.me.updatePreferences.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.me.get.queryKey() });
      },
    }),
  );

  const setTheme = useCallback(
    (next: ThemeId) => {
      const normalized = normalizeThemeId(next);
      setThemeId(normalized);
      void SecureStore.setItemAsync(MOBILE_THEME_KEY, normalized);
      updatePrefs.mutate({ theme: normalized });
    },
    [updatePrefs],
  );

  return (
    <AppThemeContext.Provider
      value={{
        themeId,
        palette: getThemePalette(themeId),
        presets: THEME_PRESETS,
        setTheme,
      }}
    >
      {children}
    </AppThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(AppThemeContext);
}
