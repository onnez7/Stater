import { Badge } from '@/components/ui/badge';
import { FormInput } from '@/components/ui/form-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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




function GenerativeWidgetView({ widget }: { widget: AiGenerativeWidget }) {
  if (widget.type === 'kpi_grid') {
    return (
      <div className="mt-3 rounded-2xl border border-border bg-black/25 p-3">
        {widget.title ? (
          <div className="mb-2 text-xs font-medium text-[var(--Upside-text-secondary)]">
            {widget.title}
          </div>
        ) : null}
        <div className="grid gap-2 sm:grid-cols-3">
          {widget.items.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-border bg-muted p-2.5"
            >
              <div className="text-[11px] text-[var(--Upside-text-muted)]">{item.label}</div>
              <div
                className={`mt-1 text-sm font-semibold tabular-nums ${
                  item.tone === 'positive'
                    ? 'text-[var(--status-success)]'
                    : item.tone === 'negative'
                      ? 'text-[#FF8A98]'
                      : item.tone === 'accent'
                        ? 'text-[#FF8E52]'
                        : 'text-foreground'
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
      <div className="mt-3 rounded-2xl border border-border bg-black/25 p-3">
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
                  <span className="font-medium tabular-nums text-foreground">{item.displayValue}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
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
    <div className="mt-3 overflow-hidden rounded-2xl border border-border bg-black/25">
      <div className="border-b border-border px-3 py-2 text-xs font-medium text-[var(--Upside-text-secondary)]">
        {widget.title}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border text-[11px] text-[var(--Upside-text-muted)]">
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
              <tr key={idx} className="hover:bg-muted">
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

export function AiMcpPage({ advanced = false }: { advanced?: boolean } = {}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();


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

  // MCP state
  const [tokenLabel, setTokenLabel] = useState('Claude Desktop');
  const [tokenRead, setTokenRead] = useState(true);
  const [tokenWrite, setTokenWrite] = useState(false);
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Settings form state
  const settingsQuery = useQuery({ ...trpc.ai.getSettings.queryOptions(), enabled: !advanced });
  const ollamaHealth = useQuery({ ...trpc.ai.checkOllamaHealth.queryOptions(), enabled: !advanced });

  const conversationsQuery = useQuery({ ...trpc.ai.listConversations.queryOptions(), enabled: !advanced });
  const conversationDetailQuery = useQuery({
    ...trpc.ai.getConversation.queryOptions({ conversationId: activeConvId ?? '' }),
    enabled: Boolean(activeConvId),
  });
  const mcpTokensQuery = useQuery({ ...trpc.ai.listMcpTokens.queryOptions(), enabled: advanced });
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
  const effRoutingMode = s?.routingMode ?? 'local_then_cloud';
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
      {!advanced && <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Assistente</h1>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">
            Consulte seus gastos ou registre um lançamento neste espaço.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={ollamaHealth.data?.online ? 'success' : 'warning'}>
            {ollamaHealth.data?.online ? 'Ollama online (Local)' : 'Ollama offline'}
          </Badge>
          <Badge variant="accent">
            {effRoutingMode === 'local_only'
              ? 'Somente local'
              : effRoutingMode === 'cloud_only'
                ? 'Nuvem'
                : 'Local + nuvem'}
          </Badge>
        </div>
      </div>}

      {!advanced ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div className="space-y-4">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Conversas</h2>
                <Button
                  type="button"
                  variant="ghost"
                  className="px-2 py-1 text-xs"
                  onClick={() => setActiveConvId(undefined)}
                >
                  <Plus className="h-3.5 w-3.5" /> Nova
                </Button>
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
                          ? 'border-primary bg-accent text-foreground'
                          : 'border-border bg-muted text-[var(--Upside-text-secondary)] hover:bg-muted'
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
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-[var(--text-accent)]" />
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
                <FormInput
                  placeholder="Descreva o gasto ou receita..."
                  value={quickPhrase}
                  onChange={(e) => setQuickPhrase(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    variant="default"
                    className="flex-1 text-xs"
                    disabled={parseNatural.isPending}
                  >
                    Lançar texto
                  </Button>
                  <Button
                    type="button"
                    variant={recording ? 'destructive' : 'secondary'}
                    className="px-3"
                    onClick={toggleVoiceRecording}
                    title="Gravar voz (Whisper)"
                  >
                    {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>
                </div>
              </form>
              {quickResult ? (
                <p className="mt-2 text-xs text-[var(--status-success)]">{quickResult}</p>
              ) : null}

              <div className="mt-4 border-t border-border pt-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,.txt"
                  className="hidden"
                  onChange={(e) => handleDocUpload(e.target.files?.[0])}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full text-xs"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={extractDoc.isPending}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {extractDoc.isPending ? 'Lendo documento...' : 'Ler recibo / fatura (Foto/PDF)'}
                </Button>
                {docStatus ? (
                  <p className="mt-2 text-xs text-[var(--Upside-text-secondary)]">{docStatus}</p>
                ) : null}
              </div>
            </Card>
          </div>

          <Card className="order-first flex min-h-[420px] min-w-0 flex-col justify-between p-4 sm:p-6 lg:order-last lg:min-h-[560px]">
            <div className="space-y-4 overflow-y-auto pr-1">
              {(conversationDetailQuery.data?.messages ?? []).length === 0 ? (
                <div className="space-y-4 py-8 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-[var(--text-accent)]">
                    <Bot className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold">Pergunte sobre suas finanças</h3>
                    <p className="mt-1 text-xs text-[var(--Upside-text-muted)]">
                      Escolha uma pergunta ou escreva a sua.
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
                        className="cursor-pointer rounded-2xl border border-border bg-muted p-3 text-left text-xs text-[var(--Upside-text-secondary)] transition hover:border-primary/40 hover:bg-muted hover:text-foreground"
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
                        ? 'ml-auto max-w-[85%] border-primary/35 bg-[#FF6A1A]/15'
                        : 'border-border bg-muted'
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-foreground">
                        {msg.role === 'user' ? 'Você' : 'Assistente Upside'}
                      </span>
                      {msg.role === 'assistant' && msg.locality ? (
                        <Badge variant={msg.locality === 'local' ? 'success' : 'accent'}>
                          {msg.locality === 'local'
                            ? `Local · ${msg.model ?? 'Ollama'}`
                            : `Nuvem · ${msg.provider ?? 'API'}`}
                        </Badge>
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
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] text-[var(--Upside-text-muted)]"
                          >
                            <CheckCircle2 className="h-3 w-3 text-[var(--status-success)]" />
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
              className="mt-4 flex gap-2 border-t border-border pt-4"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Sua pergunta"
                aria-label="Mensagem para o assistente" className="min-w-0 flex-1 rounded-full border border-border bg-muted px-4 py-2.5 text-sm text-foreground placeholder:text-[var(--Upside-text-muted)] focus:border-primary/60 focus:outline-none"
              />
              <Button type="submit" variant="default" disabled={sendMessage.isPending}>
                <Send className="h-4 w-4" />
                {sendMessage.isPending ? 'Pensando...' : 'Enviar'}
              </Button>
            </form>
          </Card>
        </div>
      ) : null}

      {advanced ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--text-accent)]" />
              <h2 className="text-base font-semibold">Tokens & Acesso MCP (OAuth 2.1)</h2>
            </div>
            <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
              Endpoint Streamable HTTP: <code className="text-foreground">{mcpEndpoint}</code>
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
              className="mt-4 space-y-3 rounded-2xl border border-border bg-muted p-4"
            >
              <FormInput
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
              <Button type="submit" variant="default" disabled={createToken.isPending}>
                Gerar token MCP pessoal
              </Button>
            </form>

            {newlyCreatedToken ? (
              <div className="mt-3 rounded-2xl border border-[#2BD97C]/40 bg-[#2BD97C]/10 p-3 text-xs">
                <div className="font-semibold text-[var(--status-success)]">
                  Copie agora (exibido apenas uma vez):
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="break-all text-foreground">{newlyCreatedToken}</code>
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1 text-xs"
                    onClick={() => copyText('token', newlyCreatedToken)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedKey === 'token' ? 'Copiado' : 'Copiar'}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="mt-4 space-y-2">
              {(mcpTokensQuery.data ?? []).map((tok) => (
                <div
                  key={tok.id}
                  className="flex items-center justify-between rounded-2xl border border-border bg-muted px-3 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium text-foreground">
                      {tok.label}{' '}
                      <span className="text-[var(--Upside-text-muted)]">({tok.tokenPrefix}…)</span>
                    </div>
                    <div className="mt-0.5 text-[var(--Upside-text-muted)]">
                      Escopos: {tok.scopes.join(', ')} ·{' '}
                      {tok.revokedAt ? 'Revogado' : 'Ativo'}
                    </div>
                  </div>
                  {!tok.revokedAt ? (
                    <Button
                      type="button"
                      variant="destructive"
                      className="px-2.5 py-1 text-xs"
                      onClick={() => revokeToken.mutate({ id: tok.id })}
                    >
                      Revogar
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--status-success)]" />
              <h2 className="text-base font-semibold">Conectar no Claude Desktop & Cursor</h2>
            </div>
            <p className="text-xs text-[var(--Upside-text-secondary)]">
              Suporta OAuth 2.1 com PKCE S256 via{' '}
              <code className="text-foreground">/.well-known/oauth-authorization-server</code> ou Bearer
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
              <pre className="overflow-x-auto rounded-2xl border border-border bg-black/40 p-3 text-[11px] text-[var(--Upside-text-secondary)]">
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
              <pre className="overflow-x-auto rounded-2xl border border-border bg-black/40 p-3 text-[11px] text-[var(--Upside-text-secondary)]">
                {cursorConfigSnippet}
              </pre>
            </div>
          </Card>
        </div>
      ) : null}

    </div>
  );
}
