import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Stater',
  slug: 'stater',
  version: '1.0.0',
  scheme: 'stater',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'app.stater.finance',
    entitlements: {
      'com.apple.security.application-groups': ['group.app.stater.finance'],
    },
    infoPlist: {
      NSFaceIDUsageDescription: 'Usamos o Face ID para proteger o acesso às suas finanças.',
      NSPhotoLibraryUsageDescription:
        'Permitir escolher uma foto de perfil ou imagem personalizada para suas contas.',
    },
  },
  android: {
    package: 'app.stater.finance',
    adaptiveIcon: {
      backgroundColor: '#121212',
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
    reactCompiler: true,
  },
};

export default config;
