import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Upside',
  slug: 'Upside',
  version: '1.0.0',
  scheme: 'Upside',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'app.upside.finance',
    entitlements: {
      'com.apple.security.application-groups': ['group.app.upside.finance'],
    },
    infoPlist: {
      NSFaceIDUsageDescription: 'Usamos o Face ID para proteger o acesso às suas finanças.',
      NSPhotoLibraryUsageDescription:
        'Permitir escolher uma foto de perfil ou imagem personalizada para suas contas.',
    },
  },
  icon: './assets/brand/Logo_with_bg_blue.png',
  android: {
    package: 'app.upside.finance',
    adaptiveIcon: {
      foregroundImage: './assets/brand/UP___White.png',
      backgroundColor: '#005AFF',
    },
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    [
      'expo-local-authentication',
      {
        faceIDPermission: 'Permitir uso do Face ID para desbloquear o Upside.',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
