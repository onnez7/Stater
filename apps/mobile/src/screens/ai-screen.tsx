import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import type { AiGenerativeWidget } from '@upside/core';
import type { SemanticThemePalette } from '@upside/ui-tokens';
import { useAppTheme } from '@/lib/theme';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Bot, Lightbulb, RefreshCw, Send, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassCard } from '@/components/glass-card';

function MobileWidgetView({ widget }: { widget: AiGenerativeWidget }) {
  const { palette } = useAppTheme();
  const styles = makeStyles(palette);
  if (widget.type === 'kpi_grid') {
    return (
      <View style={styles.widgetBox}>
        {widget.title ? <Text style={styles.widgetTitle}>{widget.title}</Text> : null}
        <View style={{ gap: 6 }}>
          {widget.items.map((item) => (
            <View key={item.label} style={styles.widgetRow}>
              <Text style={styles.mutedSmall}>{item.label}</Text>
              <Text style={styles.widgetVal}>{item.value}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (widget.type === 'bar_chart') {
    const maxVal = Math.max(1, ...widget.items.map((i) => Math.abs(i.value)));
    return (
      <View style={styles.widgetBox}>
        <Text style={styles.widgetTitle}>{widget.title}</Text>
        <View style={{ gap: 8 }}>
          {widget.items.map((item) => {
            const pct = Math.min(100, Math.max(6, Math.round((Math.abs(item.value) / maxVal) * 100)));
            return (
              <View key={item.label}>
                <View style={styles.widgetRow}>
                  <Text style={styles.mutedSmall} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={styles.widgetVal}>{item.displayValue}</Text>
                </View>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${pct}%`, backgroundColor: item.color ?? palette.actionPrimary },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.widgetBox}>
      <Text style={styles.widgetTitle}>{widget.title}</Text>
      <View style={{ gap: 6 }}>
        {widget.rows.slice(0, 6).map((row, idx) => (
          <View key={idx} style={styles.widgetRow}>
            <Text style={styles.mutedSmall} numberOfLines={1}>
              {row.slice(0, -1).join(' · ')}
            </Text>
            <Text style={styles.widgetVal}>{row[row.length - 1] ?? ''}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function MobileAiScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const { palette } = useAppTheme();
  const styles = makeStyles(palette);
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [prompt, setPrompt] = useState('');
  const [quickPhrase, setQuickPhrase] = useState('');
  const [quickStatus, setQuickStatus] = useState<string | null>(null);

  const healthQuery = useQuery(trpc.ai.checkOllamaHealth.queryOptions());
  const detailQuery = useQuery({
    ...trpc.ai.getConversation.queryOptions({ conversationId: conversationId ?? '' }),
    enabled: Boolean(conversationId),
  });
  const insightsQuery = useQuery(trpc.ai.listInsights.queryOptions());

  const sendMessage = useMutation(
    trpc.ai.sendMessage.mutationOptions({
      onSuccess: (res) => {
        setConversationId(res.conversationId);
        setPrompt('');
        void queryClient.invalidateQueries({
          queryKey: trpc.ai.getConversation.queryKey({ conversationId: res.conversationId }),
        });
      },
    }),
  );

  const parseNatural = useMutation(
    trpc.ai.parseNaturalTransaction.mutationOptions({
      onSuccess: (res) => {
        setQuickStatus(
          res.createdId
            ? `Lançado: ${res.parsed.description}`
            : `Identificado: ${res.parsed.description}`,
        );
        setQuickPhrase('');
        void queryClient.invalidateQueries();
      },
      onError: (err) => setQuickStatus(err.message),
    }),
  );

  const refreshInsights = useMutation(
    trpc.ai.refreshInsights.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.ai.listInsights.queryKey() }),
    }),
  );

  const messages = detailQuery.data?.messages ?? [];
  const insights = insightsQuery.data ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          {embedded ? <Text style={styles.title}>Assistente</Text> : <Pressable onPress={() => router.back()}>
            <Text style={styles.backText}>Voltar</Text>
          </Pressable>}
          <View style={styles.statusPill}>
            <Bot size={14} color={healthQuery.data?.online ? '#2BD97C' : palette.actionPrimary} />
            <Text style={styles.statusPillText}>
              {healthQuery.data?.online ? 'Ollama Local' : 'Modo Híbrido'}
            </Text>
          </View>
        </View>

        {!embedded && <Text style={styles.title}>Assistente IA</Text>}

        <GlassCard>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Sparkles size={15} color={palette.actionPrimary} />
            <Text style={styles.sectionTitle}>Lançamento por frase</Text>
          </View>
          <Text style={styles.mutedSmall}>Ex.: gastei 45,90 no almoço no débito</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Descreva seu gasto ou receita..."
              placeholderTextColor={palette.textMuted}
              value={quickPhrase}
              onChangeText={setQuickPhrase}
            />
            <Pressable
              onPress={() => {
                if (!quickPhrase.trim()) return;
                parseNatural.mutate({ text: quickPhrase, autoCreate: true });
              }}
              style={styles.sendBtn}
            >
              <Text style={styles.sendBtnText}>OK</Text>
            </Pressable>
          </View>
          {quickStatus ? <Text style={styles.successText}>{quickStatus}</Text> : null}
        </GlassCard>

        <GlassCard>
          <Text style={styles.sectionTitle}>Conversa financeira</Text>
          {messages.length === 0 ? (
            <View style={{ gap: 8, marginTop: 10 }}>
              {[
                'Quanto gastei nos últimos 30 dias?',
                'Qual meu patrimônio líquido?',
                'Como estão meus orçamentos?',
              ].map((sample) => (
                <Pressable
                  key={sample}
                  onPress={() =>
                    sendMessage.mutate({
                      conversationId,
                      message: sample,
                      contextScreen: 'mobile:/ai',
                    })
                  }
                  style={styles.suggestionBtn}
                >
                  <Text style={styles.suggestionText}>{sample}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={{ gap: 10, marginTop: 10 }}>
              {messages.map((m) => (
                <View
                  key={m.id}
                  style={[
                    styles.bubble,
                    m.role === 'user' ? styles.userBubble : styles.assistantBubble,
                  ]}
                >
                  <View style={styles.widgetRow}>
                    <Text style={styles.mutedSmall}>
                      {m.role === 'user' ? 'Você' : 'Upside IA'}
                    </Text>
                    {m.role === 'assistant' && m.locality ? (
                      <Text style={styles.badgeText}>
                        {m.locality === 'local' ? 'Local' : 'Nuvem'}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.bodyText}>{m.content}</Text>
                  {m.widgets?.map((w, idx) => (
                    <MobileWidgetView key={idx} widget={w} />
                  ))}
                </View>
              ))}
            </View>
          )}

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Pergunte à IA..."
              placeholderTextColor={palette.textMuted}
              value={prompt}
              onChangeText={setPrompt}
            />
            <Pressable
              onPress={() => {
                if (!prompt.trim() || sendMessage.isPending) return;
                sendMessage.mutate({
                  conversationId,
                  message: prompt,
                  contextScreen: 'mobile:/ai',
                });
              }}
              style={styles.sendBtn}
            >
              <Send size={15} color="#FFF" />
            </Pressable>
          </View>
        </GlassCard>

        <GlassCard>
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Lightbulb size={15} color={palette.actionPrimary} />
              <Text style={styles.sectionTitle}>Insights semanais</Text>
            </View>
            <Pressable onPress={() => refreshInsights.mutate()} style={styles.refreshBtn}>
              <RefreshCw size={13} color="#FFF" />
              <Text style={styles.statusPillText}>Atualizar</Text>
            </Pressable>
          </View>
          <View style={{ gap: 8, marginTop: 10 }}>
            {insights.length === 0 ? (
              <Text style={styles.mutedSmall}>
                Toque em Atualizar para gerar os insights da semana.
              </Text>
            ) : (
              insights.map((ins) => (
                <View key={ins.id} style={styles.widgetBox}>
                  <Text style={styles.widgetTitle}>{ins.title}</Text>
                  <Text style={styles.mutedSmall}>{ins.body}</Text>
                </View>
              ))
            )}
          </View>
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: SemanticThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.surfacePage },
  scroll: { padding: 16, paddingBottom: 120, gap: 14 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backText: { color: palette.actionPrimary, fontSize: 15, fontWeight: '600' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: palette.surfaceElevated,
    borderWidth: 1,
    borderColor: palette.borderDefault,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  statusPillText: { color: palette.textPrimary, fontSize: 12, fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '700', color: palette.textPrimary },
  sectionTitle: { fontSize: 15, fontWeight: '600', color: palette.textPrimary },
  mutedSmall: { fontSize: 12, color: palette.textMuted, marginTop: 2 },
  inputRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: palette.borderDefault,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: palette.textPrimary,
    fontSize: 13,
  },
  sendBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    paddingHorizontal: 14,
    backgroundColor: palette.actionPrimary,
  },
  sendBtnText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  successText: { color: '#2BD97C', fontSize: 12, marginTop: 6 },
  suggestionBtn: {
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    borderColor: palette.borderDefault,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  suggestionText: { color: palette.textSecondary, fontSize: 13 },
  bubble: { borderRadius: 16, padding: 12, borderWidth: 1, gap: 4 },
  userBubble: {
    borderColor: 'rgba(255,106,26,0.4)',
    backgroundColor: 'rgba(255,106,26,0.16)',
  },
  assistantBubble: {
    borderColor: palette.borderDefault,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  badgeText: { color: '#2BD97C', fontSize: 11, fontWeight: '600' },
  bodyText: { color: palette.textPrimary, fontSize: 13, lineHeight: 19 },
  widgetBox: {
    marginTop: 8,
    borderRadius: 12,
    padding: 10,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 4,
  },
  widgetTitle: { color: palette.textPrimary, fontSize: 12, fontWeight: '600' },
  widgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  widgetVal: {
    color: palette.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    marginTop: 4,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: 3 },
});
