import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Stater',
  slug: 'stater',
  version: '0.1.0',
  scheme: 'stater',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'app.stater.finance',
    infoPlist: {
      NSFaceIDUsageDescription: 'Usamos o Face ID para proteger o acesso as suas financas.',
    },
  },
  android: {
    package: 'app.stater.finance',
    adaptiveIcon: {
      backgroundColor: '#0B0B0C',
    },
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    [
      'expo-local-authentication',
      {
        faceIDPermission: 'Permitir uso do Face ID para desbloquear o Stater.',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
};

export default config;
