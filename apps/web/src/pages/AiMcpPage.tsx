import { useTRPC } from '@upside/api-client';
import type { AiGenerativeWidget } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import type { AiCloudProvider, AiRoutingMode, Currency, McpScope } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  CheckCircle2,
  Copy,
  FileUp,
  KeyRound,
  Lightbulb,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  SquareTerminal,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { GlassButton, GlassCard, GlassInput, StatusPill } from '../components/ui/Glass';

type TabKey = 'chat' | 'semantic' | 'mcp' | 'settings';

function GenerativeWidgetView({ widget }: { widget: AiGenerativeWidget }) {
  if (widget.type === 'kpi_grid') {
    return (
      <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
        {widget.title ? (
          <div className="mb-2 text-xs font-medium text-[var(--Upside-text-secondary)]">
            {widget.title}
          </div>
        ) : null}
        <div className="grid gap-2 sm:grid-cols-3">
          {widget.items.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5"
            >
              <div className="text-[11px] text-[var(--Upside-text-muted)]">{item.label}</div>
              <div
                className={`mt-1 text-sm font-semibold tabular-nums ${
                  item.tone === 'positive'
                    ? 'text-[#2BD97C]'
                    : item.tone === 'negative'
                      ? 'text-[#FF8A98]'
                      : item.tone === 'accent'
                        ? 'text-[#FF8E52]'
                        : 'text-white'
                }`}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.type === 'bar_chart') {
    const maxVal = Math.max(1, ...widget.items.map((i) => Math.abs(i.value)));
    return (
      <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
        <div className="mb-2.5 text-xs font-medium text-[var(--Upside-text-secondary)]">
          {widget.title}
        </div>
        <div className="space-y-2">
          {widget.items.map((item) => {
            const pct = Math.min(100, Math.max(4, Math.round((Math.abs(item.value) / maxVal) * 100)));
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate text-[var(--Upside-text-secondary)]">{item.label}</span>
                  <span className="font-medium tabular-nums text-white">{item.displayValue}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: item.color ?? '#FF6A1A',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-white/10 bg-black/25">
      <div className="border-b border-white/10 px-3 py-2 text-xs font-medium text-[var(--Upside-text-secondary)]">
        {widget.title}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.06] text-[11px] text-[var(--Upside-text-muted)]">
            <tr>
              {widget.columns.map((col) => (
                <th key={col} className="px-3 py-2 font-medium">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {widget.rows.map((row, idx) => (
              <tr key={idx} className="hover:bg-white/[0.03]">
                {row.map((cell, ci) => (
                  <td key={ci} className="px-3 py-2 text-[var(--Upside-text-secondary)]">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SUGGESTED_PROMPTS = [
  'Quanto gastei nos últimos 30 dias?',
  'Qual meu patrimônio líquido e minhas contas?',
  'Quais assinaturas estão ativas e quanto custam?',
  'Como estão meus orçamentos este mês?',
];

export function AiMcpPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const [tab, setTab] = useState<TabKey>('chat');

  // Chat state
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [chatInput, setChatInput] = useState('');
  const [quickPhrase, setQuickPhrase] = useState('');
  const [quickResult, setQuickResult] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [docStatus, setDocStatus] = useState<string | null>(null);

  // Semantic & Insights state
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');

  // MCP state
  const [tokenLabel, setTokenLabel] = useState('Claude Desktop');
  const [tokenRead, setTokenRead] = useState(true);
  const [tokenWrite, setTokenWrite] = useState(false);
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Settings form state
  const settingsQuery = useQuery(trpc.ai.getSettings.queryOptions());
  const ollamaHealth = useQuery(trpc.ai.checkOllamaHealth.queryOptions());

  const [routingMode, setRoutingMode] = useState<AiRoutingMode | null>(null);
  const [cloudProvider, setCloudProvider] = useState<AiCloudProvider | null>(null);
  const [ollamaUrl, setOllamaUrl] = useState<string | null>(null);
  const [ollamaChatModel, setOllamaChatModel] = useState<string | null>(null);
  const [ollamaFastModel, setOllamaFastModel] = useState<string | null>(null);
  const [ollamaVisionModel, setOllamaVisionModel] = useState<string | null>(null);
  const [ollamaEmbedModel, setOllamaEmbedModel] = useState<string | null>(null);
  const [whisperUrl, setWhisperUrl] = useState<string | null>(null);
  const [openaiModel, setOpenaiModel] = useState<string | null>(null);
  const [geminiModel, setGeminiModel] = useState<string | null>(null);
  const [openaiKeyInput, setOpenaiKeyInput] = useState('');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [anonymizeCloudData, setAnonymizeCloudData] = useState<boolean | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const conversationsQuery = useQuery(trpc.ai.listConversations.queryOptions());
  const conversationDetailQuery = useQuery({
    ...trpc.ai.getConversation.queryOptions({ conversationId: activeConvId ?? '' }),
    enabled: Boolean(activeConvId),
  });
  const insightsQuery = useQuery(trpc.ai.listInsights.queryOptions());
  const mcpTokensQuery = useQuery(trpc.ai.listMcpTokens.queryOptions());
  const semanticSearchQuery = useQuery({
    ...trpc.ai.semanticSearch.queryOptions({ query: submittedSearch, limit: 12 }),
    enabled: submittedSearch.trim().length > 0,
  });

  const sendMessage = useMutation(
    trpc.ai.sendMessage.mutationOptions({
      onSuccess: (res) => {
        setActiveConvId(res.conversationId);
        setChatInput('');
        void queryClient.invalidateQueries({ queryKey: trpc.ai.listConversations.queryKey() });
        void queryClient.invalidateQueries({
          queryKey: trpc.ai.getConversation.queryKey({ conversationId: res.conversationId }),
        });
      },
    }),
  );

  const deleteConv = useMutation(
    trpc.ai.deleteConversation.mutationOptions({
      onSuccess: () => {
        setActiveConvId(undefined);
        void queryClient.invalidateQueries({ queryKey: trpc.ai.listConversations.queryKey() });
      },
    }),
  );

  const parseNatural = useMutation(
    trpc.ai.parseNaturalTransaction.mutationOptions({
      onSuccess: (res) => {
        setQuickResult(
          res.createdId
            ? `Lançado: ${res.parsed.description} em ${res.parsed.date}`
            : `Prévia: ${res.parsed.description}`,
        );
        setQuickPhrase('');
        void queryClient.invalidateQueries();
      },
      onError: (err) => setQuickResult(err.message),
    }),
  );

  const transcribeVoice = useMutation(
    trpc.ai.transcribeVoice.mutationOptions({
      onSuccess: (res) => {
        setQuickResult(
          res.createdId
            ? `Voz (${res.engine}): "${res.transcript}" -> Lançado!`
            : `Voz (${res.engine}): "${res.transcript}"`,
        );
        void queryClient.invalidateQueries();
      },
      onError: (err) => setQuickResult(err.message),
    }),
  );

  const extractDoc = useMutation(
    trpc.ai.extractDocument.mutationOptions({
      onSuccess: (res) => {
        setDocStatus(
          `${res.items.length} lançamento(s) extraído(s) (${res.provider}) · ${res.createdIds.length} salvo(s).`,
        );
        void queryClient.invalidateQueries();
      },
      onError: (err) => setDocStatus(err.message),
    }),
  );

  const reindexEmbeddings = useMutation(
    trpc.ai.reindexEmbeddings.mutationOptions({
      onSuccess: () => {
        if (submittedSearch) {
          void queryClient.invalidateQueries({
            queryKey: trpc.ai.semanticSearch.queryKey({ query: submittedSearch, limit: 12 }),
          });
        }
      },
    }),
  );

  const categorizeBatch = useMutation(
    trpc.ai.categorizeBatch.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const refreshInsights = useMutation(
    trpc.ai.refreshInsights.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.ai.listInsights.queryKey() }),
    }),
  );

  const dismissInsight = useMutation(
    trpc.ai.dismissInsight.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.ai.listInsights.queryKey() }),
    }),
  );

  const createToken = useMutation(
    trpc.ai.createMcpToken.mutationOptions({
      onSuccess: (res) => {
        setNewlyCreatedToken(res.rawToken);
        void queryClient.invalidateQueries({ queryKey: trpc.ai.listMcpTokens.queryKey() });
      },
    }),
  );

  const revokeToken = useMutation(
    trpc.ai.revokeMcpToken.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.ai.listMcpTokens.queryKey() }),
    }),
  );

  const updateSettings = useMutation(
    trpc.ai.updateSettings.mutationOptions({
      onSuccess: () => {
        setOpenaiKeyInput('');
        setGeminiKeyInput('');
        setSettingsSavedMsg('Configurações salvas e criptografadas.');
        void queryClient.invalidateQueries({ queryKey: trpc.ai.getSettings.queryKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.ai.checkOllamaHealth.queryKey() });
      },
    }),
  );

  async function toggleVoiceRecording() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setQuickResult('Navegador sem suporte a captura de áudio.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      audioChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const buf = await blob.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 1) {
          binary += String.fromCharCode(bytes[i]!);
        }
        const base64Audio = btoa(binary);
        transcribeVoice.mutate({
          filename: 'voz.webm',
          mimeType: blob.type || 'audio/webm',
          base64Audio,
          autoCreate: true,
        });
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setQuickResult('Permissão de microfone negada.');
    }
  }

  function handleDocUpload(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      const base64Data = res.includes(',') ? res.split(',')[1]! : '';
      extractDoc.mutate({
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
        autoCreate: true,
      });
    };
    reader.readAsDataURL(file);
  }

  function copyText(key: string, text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  const s = settingsQuery.data;
  const effRoutingMode = routingMode ?? s?.routingMode ?? 'local_then_cloud';
  const effCloudProvider = cloudProvider ?? s?.cloudProvider ?? 'gemini';
  const effOllamaUrl = ollamaUrl ?? s?.ollamaBaseUrl ?? 'http://localhost:11434';
  const effChatModel = ollamaChatModel ?? s?.ollamaChatModel ?? 'qwen3:14b';
  const effFastModel = ollamaFastModel ?? s?.ollamaFastModel ?? 'qwen3:8b';
  const effVisionModel = ollamaVisionModel ?? s?.ollamaVisionModel ?? 'qwen2.5vl:7b';
  const effEmbedModel = ollamaEmbedModel ?? s?.ollamaEmbedModel ?? 'nomic-embed-text';
  const effWhisperUrl = whisperUrl ?? s?.whisperUrl ?? '';
  const effOpenaiModel = openaiModel ?? s?.openaiModel ?? 'gpt-4.1-mini';
  const effGeminiModel = geminiModel ?? s?.geminiModel ?? 'gemini-2.5-flash';
  const effAnonymize = anonymizeCloudData ?? s?.anonymizeCloudData ?? true;

  const apiOrigin =
    (import.meta.env.VITE_API_URL as string | undefined) || window.location.origin;
  const mcpEndpoint = `${apiOrigin.replace(/\/$/, '')}/mcp`;
  const claudeConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        Upside: {
          command: 'npx',
          args: [
            '-y',
            'mcp-remote',
            mcpEndpoint,
            '--header',
            `Authorization: Bearer ${newlyCreatedToken ?? '<SEU_TOKEN_MCP>'}`,
          ],
        },
      },
    },
    null,
    2,
  );
  const cursorConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        Upside: {
          url: mcpEndpoint,
          headers: {
            Authorization: `Bearer ${newlyCreatedToken ?? '<SEU_TOKEN_MCP>'}`,
          },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">IA & Servidor MCP</h1>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">
            Ollama local na GPU RTX 5060 Ti primeiro, reforço opcional GPT/Gemini e servidor MCP OAuth 2.1.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill tone={ollamaHealth.data?.online ? 'success' : 'warning'}>
            {ollamaHealth.data?.online ? 'Ollama online (Local)' : 'Ollama offline'}
          </StatusPill>
          <StatusPill tone="accent">
            {effRoutingMode === 'local_only'
              ? 'Somente local'
              : effRoutingMode === 'cloud_only'
                ? 'Nuvem'
                : 'Local + nuvem'}
          </StatusPill>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'chat', label: 'Chat IA & Lançamento', icon: Bot },
            { key: 'semantic', label: 'Busca Semântica & Insights', icon: Search },
            { key: 'mcp', label: 'Servidor MCP (OAuth 2.1)', icon: SquareTerminal },
            { key: 'settings', label: 'Configurações IA', icon: Settings2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
                active
                  ? 'border-[#FF6A1A]/60 bg-[#FF6A1A]/20 font-medium text-white'
                  : 'border-white/10 bg-white/[0.05] text-[var(--Upside-text-secondary)] hover:bg-white/[0.09]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'chat' ? (
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <div className="space-y-4">
            <GlassCard>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Conversas</h2>
                <GlassButton
                  type="button"
                  variant="ghost"
                  className="px-2 py-1 text-xs"
                  onClick={() => setActiveConvId(undefined)}
                >
                  <Plus className="h-3.5 w-3.5" /> Nova
                </GlassButton>
              </div>
              <div className="mt-3 space-y-1.5">
                {(conversationsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-[var(--Upside-text-muted)]">
                    Nenhuma conversa salva ainda.
                  </p>
                ) : (
                  (conversationsQuery.data ?? []).map((c) => (
                    <div
                      key={c.id}
                      className={`flex items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-xs transition ${
                        activeConvId === c.id
                          ? 'border-[#FF6A1A]/50 bg-[#FF6A1A]/15 text-white'
                          : 'border-white/[0.06] bg-white/[0.03] text-[var(--Upside-text-secondary)] hover:bg-white/[0.07]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveConvId(c.id)}
                        className="min-w-0 flex-1 cursor-pointer truncate text-left"
                      >
                        {c.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteConv.mutate({ conversationId: c.id })}
                        className="cursor-pointer text-[var(--Upside-text-muted)] hover:text-[#FF8A98]"
                        title="Excluir conversa"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </GlassCard>

            <GlassCard>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-[#FF6A1A]" />
                Lançamento rápido / Voz
              </div>
              <p className="mt-1 text-xs text-[var(--Upside-text-muted)]">
                Ex.: &quot;gastei 45,90 no almoço no débito&quot;
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!quickPhrase.trim()) return;
                  parseNatural.mutate({ text: quickPhrase, autoCreate: true });
                }}
                className="mt-3 space-y-2"
              >
                <GlassInput
                  placeholder="Descreva o gasto ou receita..."
                  value={quickPhrase}
                  onChange={(e) => setQuickPhrase(e.target.value)}
                />
                <div className="flex gap-2">
                  <GlassButton
                    type="submit"
                    variant="primary"
                    className="flex-1 text-xs"
                    disabled={parseNatural.isPending}
                  >
                    Lançar texto
                  </GlassButton>
                  <GlassButton
                    type="button"
                    variant={recording ? 'danger' : 'secondary'}
                    className="px-3"
                    onClick={toggleVoiceRecording}
                    title="Gravar voz (Whisper)"
                  >
                    {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </GlassButton>
                </div>
              </form>
              {quickResult ? (
                <p className="mt-2 text-xs text-[#2BD97C]">{quickResult}</p>
              ) : null}

              <div className="mt-4 border-t border-white/10 pt-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,.txt"
                  className="hidden"
                  onChange={(e) => handleDocUpload(e.target.files?.[0])}
                />
                <GlassButton
                  type="button"
                  variant="secondary"
                  className="w-full text-xs"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={extractDoc.isPending}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {extractDoc.isPending ? 'Lendo documento...' : 'Ler recibo / fatura (Foto/PDF)'}
                </GlassButton>
                {docStatus ? (
                  <p className="mt-2 text-xs text-[var(--Upside-text-secondary)]">{docStatus}</p>
                ) : null}
              </div>
            </GlassCard>
          </div>

          <GlassCard large className="flex min-h-[560px] flex-col justify-between">
            <div className="space-y-4 overflow-y-auto pr-1">
              {(conversationDetailQuery.data?.messages ?? []).length === 0 ? (
                <div className="space-y-4 py-8 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF6A1A]/15 text-[#FF8E52]">
                    <Bot className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold">Pergunte sobre suas finanças</h3>
                    <p className="mt-1 text-xs text-[var(--Upside-text-muted)]">
                      Os cálculos são executados direto no código via tool calling seguro; gráficos aparecem na conversa.
                    </p>
                  </div>
                  <div className="mx-auto grid max-w-xl gap-2 sm:grid-cols-2">
                    {SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() =>
                          sendMessage.mutate({
                            conversationId: activeConvId,
                            message: prompt,
                            contextScreen: 'web:/ai',
                          })
                        }
                        className="cursor-pointer rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left text-xs text-[var(--Upside-text-secondary)] transition hover:border-[#FF6A1A]/40 hover:bg-white/[0.08] hover:text-white"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                (conversationDetailQuery.data?.messages ?? []).map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-2xl border p-4 ${
                      msg.role === 'user'
                        ? 'ml-auto max-w-[85%] border-[#FF6A1A]/35 bg-[#FF6A1A]/15'
                        : 'border-white/10 bg-white/[0.04]'
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-white">
                        {msg.role === 'user' ? 'Você' : 'Assistente Upside'}
                      </span>
                      {msg.role === 'assistant' && msg.locality ? (
                        <StatusPill tone={msg.locality === 'local' ? 'success' : 'accent'}>
                          {msg.locality === 'local'
                            ? `Local · ${msg.model ?? 'Ollama'}`
                            : `Nuvem · ${msg.provider ?? 'API'}`}
                        </StatusPill>
                      ) : null}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--Upside-text-primary)]">
                      {msg.content}
                    </p>
                    {msg.toolCalls && msg.toolCalls.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {msg.toolCalls.map((tc, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] text-[var(--Upside-text-muted)]"
                          >
                            <CheckCircle2 className="h-3 w-3 text-[#2BD97C]" />
                            {tc.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {msg.widgets?.map((w, idx) => (
                      <GenerativeWidgetView key={idx} widget={w} />
                    ))}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim() || sendMessage.isPending) return;
                sendMessage.mutate({
                  conversationId: activeConvId,
                  message: chatInput,
                  contextScreen: 'web:/ai',
                });
              }}
              className="mt-4 flex gap-2 border-t border-white/10 pt-4"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ex.: Quanto gastei no mercado nos últimos 30 dias?"
                className="flex-1 rounded-full border border-white/12 bg-white/[0.06] px-4 py-2.5 text-sm text-white placeholder:text-[var(--Upside-text-muted)] focus:border-[#FF6A1A]/60 focus:outline-none"
              />
              <GlassButton type="submit" variant="primary" disabled={sendMessage.isPending}>
                <Send className="h-4 w-4" />
                {sendMessage.isPending ? 'Pensando...' : 'Enviar'}
              </GlassButton>
            </form>
          </GlassCard>
        </div>
      ) : null}

      {tab === 'semantic' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <GlassCard>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Busca semântica (pgvector)</h2>
                <p className="text-xs text-[var(--Upside-text-muted)]">
                  Busca por significado usando embeddings de 768 dimensões no PostgreSQL.
                </p>
              </div>
              <GlassButton
                type="button"
                variant="secondary"
                className="text-xs"
                onClick={() => reindexEmbeddings.mutate()}
                disabled={reindexEmbeddings.isPending}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {reindexEmbeddings.isPending ? 'Indexando...' : 'Reindexar'}
              </GlassButton>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSubmittedSearch(searchQuery.trim());
              }}
              className="mt-4 flex gap-2"
            >
              <GlassInput
                className="flex-1"
                placeholder="Ex.: corrida aeroporto, delivery jantar, streaming..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <GlassButton type="submit" variant="primary">
                Buscar
              </GlassButton>
            </form>

            {reindexEmbeddings.data ? (
              <p className="mt-2 text-xs text-[#2BD97C]">
                Verificadas {reindexEmbeddings.data.totalChecked} transações ·{' '}
                {reindexEmbeddings.data.indexedCount} atualizadas.
              </p>
            ) : null}

            <div className="mt-4 space-y-2">
              {(semanticSearchQuery.data ?? []).map((item) => (
                <div
                  key={item.transactionId}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-white">{item.description}</div>
                    <div className="text-xs text-[var(--Upside-text-muted)]">
                      {item.date} · {item.categoryName ?? 'Sem categoria'} · similaridade{' '}
                      {(item.similarity * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="ml-3 shrink-0 font-semibold tabular-nums">
                    {formatMoney(item.amountMinor, item.currency as Currency)}
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>

          <div className="space-y-4">
            <GlassCard>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-[#FF6A1A]" />
                  <h2 className="text-base font-semibold">Insights proativos semanais</h2>
                </div>
                <GlassButton
                  type="button"
                  variant="secondary"
                  className="text-xs"
                  onClick={() => refreshInsights.mutate()}
                  disabled={refreshInsights.isPending}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Atualizar
                </GlassButton>
              </div>
              <div className="mt-3 space-y-2.5">
                {(insightsQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-[var(--Upside-text-muted)]">
                    Clique em Atualizar para gerar os insights semanais deste espaço.
                  </p>
                ) : (
                  (insightsQuery.data ?? []).map((ins) => (
                    <div
                      key={ins.id}
                      className="rounded-2xl border border-white/10 bg-white/[0.04] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-medium text-white">{ins.title}</div>
                          <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
                            {ins.body}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => dismissInsight.mutate({ id: ins.id })}
                          className="cursor-pointer text-[var(--Upside-text-muted)] hover:text-white"
                          title="Dispensar"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </GlassCard>

            <GlassCard>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">Categorização em lote</h2>
                  <p className="text-xs text-[var(--Upside-text-muted)]">
                    Classifica transações sem categoria usando o modelo rápido ou heurística.
                  </p>
                </div>
                <div className="flex gap-2">
                  <GlassButton
                    type="button"
                    variant="secondary"
                    className="text-xs"
                    onClick={() => categorizeBatch.mutate({ limit: 30, apply: false })}
                    disabled={categorizeBatch.isPending}
                  >
                    Simular
                  </GlassButton>
                  <GlassButton
                    type="button"
                    variant="primary"
                    className="text-xs"
                    onClick={() => categorizeBatch.mutate({ limit: 30, apply: true })}
                    disabled={categorizeBatch.isPending}
                  >
                    Aplicar agora
                  </GlassButton>
                </div>
              </div>
              {categorizeBatch.data ? (
                <div className="mt-3 space-y-1.5 text-xs">
                  <p className="text-[#2BD97C]">
                    Verificadas: {categorizeBatch.data.checked} · Aplicadas:{' '}
                    {categorizeBatch.data.applied}
                  </p>
                  {categorizeBatch.data.suggestions.slice(0, 6).map((sg) => (
                    <div
                      key={sg.transactionId}
                      className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5"
                    >
                      <span className="truncate">{sg.description}</span>
                      <StatusPill tone="accent">{sg.suggestedCategoryName}</StatusPill>
                    </div>
                  ))}
                </div>
              ) : null}
            </GlassCard>
          </div>
        </div>
      ) : null}

      {tab === 'mcp' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <GlassCard>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#FF6A1A]" />
              <h2 className="text-base font-semibold">Tokens & Acesso MCP (OAuth 2.1)</h2>
            </div>
            <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
              Endpoint Streamable HTTP: <code className="text-white">{mcpEndpoint}</code>
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const scopes: McpScope[] = [];
                if (tokenRead) scopes.push('mcp:read');
                if (tokenWrite) scopes.push('mcp:write');
                if (scopes.length === 0) scopes.push('mcp:read');
                createToken.mutate({ label: tokenLabel, scopes, expiresInDays: 90 });
              }}
              className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
            >
              <GlassInput
                label="Nome do cliente"
                value={tokenLabel}
                onChange={(e) => setTokenLabel(e.target.value)}
                required
              />
              <div className="flex flex-wrap gap-4 text-xs text-[var(--Upside-text-secondary)]">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={tokenRead}
                    onChange={(e) => setTokenRead(e.target.checked)}
                  />
                  Leitura (`mcp:read`)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={tokenWrite}
                    onChange={(e) => setTokenWrite(e.target.checked)}
                  />
                  Lançamentos (`mcp:write`)
                </label>
              </div>
              <GlassButton type="submit" variant="primary" disabled={createToken.isPending}>
                Gerar token MCP pessoal
              </GlassButton>
            </form>

            {newlyCreatedToken ? (
              <div className="mt-3 rounded-2xl border border-[#2BD97C]/40 bg-[#2BD97C]/10 p-3 text-xs">
                <div className="font-semibold text-[#2BD97C]">
                  Copie agora (exibido apenas uma vez):
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="break-all text-white">{newlyCreatedToken}</code>
                  <GlassButton
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1 text-xs"
                    onClick={() => copyText('token', newlyCreatedToken)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedKey === 'token' ? 'Copiado' : 'Copiar'}
                  </GlassButton>
                </div>
              </div>
            ) : null}

            <div className="mt-4 space-y-2">
              {(mcpTokensQuery.data ?? []).map((tok) => (
                <div
                  key={tok.id}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium text-white">
                      {tok.label}{' '}
                      <span className="text-[var(--Upside-text-muted)]">({tok.tokenPrefix}…)</span>
                    </div>
                    <div className="mt-0.5 text-[var(--Upside-text-muted)]">
                      Escopos: {tok.scopes.join(', ')} ·{' '}
                      {tok.revokedAt ? 'Revogado' : 'Ativo'}
                    </div>
                  </div>
                  {!tok.revokedAt ? (
                    <GlassButton
                      type="button"
                      variant="danger"
                      className="px-2.5 py-1 text-xs"
                      onClick={() => revokeToken.mutate({ id: tok.id })}
                    >
                      Revogar
                    </GlassButton>
                  ) : null}
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#2BD97C]" />
              <h2 className="text-base font-semibold">Conectar no Claude Desktop & Cursor</h2>
            </div>
            <p className="text-xs text-[var(--Upside-text-secondary)]">
              Suporta OAuth 2.1 com PKCE S256 via{' '}
              <code className="text-white">/.well-known/oauth-authorization-server</code> ou Bearer
              token direto. Expõe as 10 ferramentas financeiras (patrimônio, contas, busca,
              criação, assinaturas, cobranças, orçamento, carteira e relatório).
            </p>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                <span>Claude Desktop (`claude_desktop_config.json`)</span>
                <button
                  type="button"
                  onClick={() => copyText('claude', claudeConfigSnippet)}
                  className="cursor-pointer text-[#FF8E52] hover:underline"
                >
                  {copiedKey === 'claude' ? 'Copiado!' : 'Copiar JSON'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/40 p-3 text-[11px] text-[var(--Upside-text-secondary)]">
                {claudeConfigSnippet}
              </pre>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                <span>Cursor / Clientes HTTP Streamable (`.cursor/mcp.json`)</span>
                <button
                  type="button"
                  onClick={() => copyText('cursor', cursorConfigSnippet)}
                  className="cursor-pointer text-[#FF8E52] hover:underline"
                >
                  {copiedKey === 'cursor' ? 'Copiado!' : 'Copiar JSON'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/40 p-3 text-[11px] text-[var(--Upside-text-secondary)]">
                {cursorConfigSnippet}
              </pre>
            </div>
          </GlassCard>
        </div>
      ) : null}

      {tab === 'settings' ? (
        <GlassCard>
          <h2 className="text-base font-semibold">Roteamento de IA & Chaves por Usuário</h2>
          <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
            Cada usuário guarda suas próprias chaves OpenAI/Gemini criptografadas (AES-256-GCM) no banco.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSettingsSavedMsg(null);
              updateSettings.mutate({
                routingMode: effRoutingMode,
                cloudProvider: effCloudProvider,
                ollamaBaseUrl: effOllamaUrl,
                ollamaChatModel: effChatModel,
                ollamaFastModel: effFastModel,
                ollamaVisionModel: effVisionModel,
                ollamaEmbedModel: effEmbedModel,
                whisperUrl: effWhisperUrl || null,
                openaiModel: effOpenaiModel,
                geminiModel: effGeminiModel,
                anonymizeCloudData: effAnonymize,
                ...(openaiKeyInput.trim() ? { openaiApiKey: openaiKeyInput.trim() } : {}),
                ...(geminiKeyInput.trim() ? { geminiApiKey: geminiKeyInput.trim() } : {}),
              });
            }}
            className="mt-4 grid gap-4 md:grid-cols-2"
          >
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                Modo de roteamento
              </span>
              <select
                value={effRoutingMode}
                onChange={(e) => setRoutingMode(e.target.value as AiRoutingMode)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
              >
                <option value="local_then_cloud">Local (Ollama) + reforço na nuvem</option>
                <option value="local_only">Somente local (Ollama)</option>
                <option value="cloud_only">Somente nuvem (GPT / Gemini)</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                Provedor de nuvem preferencial
              </span>
              <select
                value={effCloudProvider}
                onChange={(e) => setCloudProvider(e.target.value as AiCloudProvider)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI GPT</option>
              </select>
            </label>

            <GlassInput
              label="URL do Ollama"
              value={effOllamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
            />
            <GlassInput
              label="URL do faster-whisper (opcional)"
              placeholder="http://whisper:8000"
              value={effWhisperUrl}
              onChange={(e) => setWhisperUrl(e.target.value)}
            />

            <GlassInput
              label="Modelo Ollama (Chat + Tools)"
              value={effChatModel}
              onChange={(e) => setOllamaChatModel(e.target.value)}
            />
            <GlassInput
              label="Modelo Ollama (Rápido / Lote)"
              value={effFastModel}
              onChange={(e) => setOllamaFastModel(e.target.value)}
            />
            <GlassInput
              label="Modelo Ollama (Visão / Recibos)"
              value={effVisionModel}
              onChange={(e) => setOllamaVisionModel(e.target.value)}
            />
            <GlassInput
              label="Modelo Ollama (Embeddings 768d)"
              value={effEmbedModel}
              onChange={(e) => setOllamaEmbedModel(e.target.value)}
            />

            <GlassInput
              label={`Chave Gemini (${s?.hasGeminiKey ? 'configurada' : 'não configurada'})`}
              type="password"
              placeholder="AIza..."
              value={geminiKeyInput}
              onChange={(e) => setGeminiKeyInput(e.target.value)}
            />
            <GlassInput
              label="Modelo Gemini"
              value={effGeminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
            />

            <GlassInput
              label={`Chave OpenAI (${s?.hasOpenaiKey ? 'configurada' : 'não configurada'})`}
              type="password"
              placeholder="sk-..."
              value={openaiKeyInput}
              onChange={(e) => setOpenaiKeyInput(e.target.value)}
            />
            <GlassInput
              label="Modelo OpenAI"
              value={effOpenaiModel}
              onChange={(e) => setOpenaiModel(e.target.value)}
            />

            <label className="flex items-center gap-2 text-xs text-[var(--Upside-text-secondary)] md:col-span-2">
              <input
                type="checkbox"
                checked={effAnonymize}
                onChange={(e) => setAnonymizeCloudData(e.target.checked)}
              />
              Anonimizar CPF, CNPJ, e-mails e números de cartão antes de enviar contexto à nuvem
            </label>

            <div className="flex items-center gap-3 md:col-span-2">
              <GlassButton type="submit" variant="primary" disabled={updateSettings.isPending}>
                {updateSettings.isPending ? 'Salvando...' : 'Salvar configurações IA'}
              </GlassButton>
              {settingsSavedMsg ? (
                <span className="text-xs text-[#2BD97C]">{settingsSavedMsg}</span>
              ) : null}
            </div>
          </form>
        </GlassCard>
      ) : null}
    </div>
  );
}
