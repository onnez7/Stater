import { matchInstitutionByText } from '@upside/catalog';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/theme';

export function InstitutionLogo({
  name,
  logoUrl,
  color,
  size = 38,
}: {
  name: string;
  logoUrl?: string | null;
  color?: string | null;
  size?: number;
}) {
  const { palette } = useAppTheme();
  const [failed, setFailed] = useState(false);

  const matched = matchInstitutionByText(name);
  const resolvedUrl = !failed ? (logoUrl || matched?.logoUrl || null) : null;
  const resolvedColor = color || matched?.primaryColor || palette.surfaceElevated;
  const labelForMono = matched?.name || name;
  const monogram =
    labelForMono
      .replace(/[^A-Za-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] ?? '')
      .join('')
      .toUpperCase() ||
    'ST';

  if (resolvedUrl) {
    return (
      <View
        style={[
          styles.imgBox,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            borderColor: palette.borderDefault,
          },
        ]}
      >
        <Image
          source={{ uri: resolvedUrl }}
          style={styles.img}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.monoBox,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          backgroundColor: resolvedColor,
        },
      ]}
    >
      <Text style={[styles.monoText, { fontSize: Math.max(10, Math.round(size * 0.3)) }]}>
        {monogram.slice(0, 3)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  imgBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    overflow: 'hidden',
  },
  img: {
    width: '100%',
    height: '100%',
  },
  monoBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  monoText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
