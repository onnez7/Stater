import { useAppTheme } from '@/lib/theme';
import { useSpaces } from '@upside/shared-hooks';
import { spaceAccentPresets, type SemanticThemePalette } from '@upside/ui-tokens';
import type { SpaceKind } from '@upside/validators';
import { Check, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

export function SpaceSwitcherModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { palette } = useAppTheme();
  const styles = makeStyles(palette);
  const { spaces, activeSpace, switchSpace, createSpace } = useSpaces();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<SpaceKind>('business');

  async function handleCreate() {
    if (!name.trim()) return;
    await createSpace({
      name: name.trim(),
      kind,
      baseCurrency: 'BRL',
      accentColor: kind === 'business' ? spaceAccentPresets[2].hex : spaceAccentPresets[1].hex,
    });
    setName('');
    setCreating(false);
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Seus espaços</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={18} color={palette.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={styles.list}>
            {spaces.map((space) => {
              const isActive = space.id === activeSpace?.id;
              return (
                <Pressable
                  key={space.id}
                  onPress={async () => {
                    await switchSpace(space.id);
                    onClose();
                  }}
                  style={[styles.spaceItem, isActive && styles.spaceItemActive]}
                >
                  <View style={styles.spaceRow}>
                    <View style={[styles.dot, { backgroundColor: space.accentColor }]} />
                    <View>
                      <Text style={styles.spaceName}>{space.name}</Text>
                      <Text style={styles.spaceMeta}>
                        {space.kind === 'business'
                          ? 'Empresa'
                          : space.kind === 'work'
                            ? 'Trabalho'
                            : 'Pessoal'}{' '}
                        · {space.baseCurrency}
                      </Text>
                    </View>
                  </View>
                  {isActive ? <Check size={18} color={palette.actionPrimary} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          {creating ? (
            <View style={styles.createBox}>
              <TextInput
                placeholder="Nome (ex.: Empresa)"
                placeholderTextColor={palette.textMuted}
                value={name}
                onChangeText={setName}
                style={styles.input}
              />
              <View style={styles.kindRow}>
                {(['personal', 'work', 'business'] as const).map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => setKind(k)}
                    style={[styles.kindPill, kind === k && styles.kindPillActive]}
                  >
                    <Text style={styles.kindText}>
                      {k === 'personal' ? 'Pessoal' : k === 'work' ? 'Trabalho' : 'Empresa'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable onPress={handleCreate} style={styles.submitBtn}>
                <Text style={styles.submitText}>Criar espaço</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setCreating(true)} style={styles.addBtn}>
              <Plus size={16} color={palette.actionPrimary} />
              <Text style={styles.addText}>Novo espaço</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (palette: SemanticThemePalette) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.72)',
      justifyContent: 'flex-end',
      padding: 16,
    },
    sheet: {
      backgroundColor: palette.surfaceCard,
      borderRadius: 28,
      borderWidth: 1,
      borderColor: palette.borderDefault,
      padding: 20,
      maxHeight: '80%',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    title: {
      fontSize: 18,
      fontWeight: '600',
      color: palette.textPrimary,
    },
    closeBtn: {
      padding: 6,
      borderRadius: 9999,
      backgroundColor: palette.surfaceElevated,
    },
    list: {
      maxHeight: 260,
    },
    spaceItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: 12,
      borderRadius: 16,
      marginBottom: 8,
      backgroundColor: palette.surfaceElevated,
    },
    spaceItemActive: {
      borderWidth: 1,
      borderColor: palette.actionPrimary,
    },
    spaceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    dot: {
      width: 12,
      height: 12,
      borderRadius: 6,
    },
    spaceName: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: '600',
    },
    spaceMeta: {
      color: palette.textMuted,
      fontSize: 12,
    },
    addBtn: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: palette.borderDefault,
    },
    addText: {
      color: palette.actionPrimary,
      fontWeight: '600',
    },
    createBox: {
      marginTop: 12,
      gap: 10,
    },
    input: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.borderDefault,
      backgroundColor: 'rgba(255,255,255,0.05)',
      paddingHorizontal: 14,
      paddingVertical: 10,
      color: palette.textPrimary,
    },
    kindRow: {
      flexDirection: 'row',
      gap: 8,
    },
    kindPill: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 8,
      borderRadius: 9999,
      backgroundColor: palette.surfaceElevated,
    },
    kindPillActive: {
      backgroundColor: palette.accentSoft,
    },
    kindText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: '500',
    },
    submitBtn: {
      backgroundColor: palette.actionPrimary,
      paddingVertical: 12,
      borderRadius: 9999,
      alignItems: 'center',
    },
    submitText: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
  });
