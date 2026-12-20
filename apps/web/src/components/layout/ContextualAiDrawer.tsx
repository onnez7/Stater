import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@upside/api-client';
import type { AiGenerativeWidget } from '@upside/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { useState } from 'react';


function MiniWidget({ widget }: { widget: AiGenerativeWidget }) {
  if (widget.type === 'kpi_grid') {
    return (
      <div className="mt-2 grid gap-1.5 rounded-xl border border-white/10 bg-black/30 p-2.5 sm:grid-cols-2">
        {widget.items.map((item) => (
          <div key={item.label} className="rounded-lg bg-white/[0.04] p-2">
            <div className="text-[10px] text-[var(--Upside-text-muted)]">{item.label}</div>
            <div className="mt-0.5 text-xs font-semibold tabular-nums text-white">{item.value}</div>
          </div>
        ))}
      </div>
    );
  }

  if (widget.type === 'bar_chart') {
    const maxVal = Math.max(1, ...widget.items.map((i) => Math.abs(i.value)));
    return (
      <div className="mt-2 space-y-1.5 rounded-xl border border-white/10 bg-black/30 p-2.5">
        <div className="text-[11px] font-medium text-[var(--Upside-text-secondary)]">
          {widget.title}
        </div>
        {widget.items.slice(0, 5).map((item) => (
          <div key={item.label}>
            <div className="flex justify-between text-[11px]">
              <span className="truncate">{item.label}</span>
              <span className="tabular-nums text-white">{item.displayValue}</span>
            </div>
            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, Math.max(5, Math.round((Math.abs(item.value) / maxVal) * 100)))}%`,
                  backgroundColor: item.color ?? '#FF6A1A',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-1 rounded-xl border border-white/10 bg-black/30 p-2.5 text-[11px]">
      <div className="font-medium text-[var(--Upside-text-secondary)]">{widget.title}</div>
      {widget.rows.slice(0, 5).map((row, i) => (
        <div key={i} className="flex justify-between gap-2 text-[var(--Upside-text-muted)]">
          <span className="truncate">{row.slice(0, -1).join(' · ')}</span>
          <span className="shrink-0 text-white">{row[row.length - 1]}</span>
        </div>
      ))}
    </div>
  );
}

export function ContextualAiDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState('');

  const detailQuery = useQuery({
    ...trpc.ai.getConversation.queryOptions({ conversationId: conversationId ?? '' }),
    enabled: open && Boolean(conversationId),
  });

  const sendMessage = useMutation(
    trpc.ai.sendMessage.mutationOptions({
      onSuccess: (res) => {
        setConversationId(res.conversationId);
        setInput('');
        void queryClient.invalidateQueries({
          queryKey: trpc.ai.getConversation.queryKey({ conversationId: res.conversationId }),
        });
      },
    }),
  );

  if (!open) return null;

  const messages = detailQuery.data?.messages ?? [];

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-white/12 bg-[#111115]/95 p-4 shadow-2xl backdrop-blur-2xl">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF6A1A]/20 text-[#FF8E52]">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold">IA Contextual</div>
            <div className="text-[11px] text-[var(--Upside-text-muted)]">
              Tela atual: <code>{pathname}</code>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-full bg-white/[0.06] p-1.5 text-[var(--Upside-text-secondary)] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto py-4">
        {messages.length === 0 ? (
          <div className="space-y-3 text-xs text-[var(--Upside-text-secondary)]">
            <p className="flex items-center gap-1.5 text-[var(--Upside-text-muted)]">
              <Sparkles className="h-3.5 w-3.5 text-[#FF6A1A]" />
              Pergunte sobre o que está vendo agora em <strong>{pathname}</strong>:
            </p>
            {[
              `Explique os números desta tela (${pathname})`,
              'Quais foram meus maiores gastos nos últimos 30 dias?',
              'Tenho alguma assinatura ou conta próxima do vencimento?',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() =>
                  sendMessage.mutate({
                    conversationId,
                    message: sample,
                    contextScreen: `web:${pathname}`,
                  })
                }
                className="block w-full cursor-pointer rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left transition hover:border-[#FF6A1A]/40 hover:bg-white/[0.08]"
              >
                {sample}
              </button>
            ))}
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl border p-3 text-xs ${
                m.role === 'user'
                  ? 'ml-auto max-w-[85%] border-[#FF6A1A]/35 bg-[#FF6A1A]/15'
                  : 'border-white/10 bg-white/[0.04]'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-semibold">{m.role === 'user' ? 'Você' : 'Upside IA'}</span>
                {m.role === 'assistant' && m.locality ? (
                  <Badge variant={m.locality === 'local' ? 'success' : 'accent'}>
                    {m.locality === 'local' ? 'Local' : 'Nuvem'}
                  </Badge>
                ) : null}
              </div>
              <p className="whitespace-pre-wrap leading-relaxed text-[var(--Upside-text-primary)]">
                {m.content}
              </p>
              {m.widgets?.map((w, idx) => (
                <MiniWidget key={idx} widget={w} />
              ))}
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || sendMessage.isPending) return;
          sendMessage.mutate({
            conversationId,
            message: input,
            contextScreen: `web:${pathname}`,
          });
        }}
        className="flex gap-2 border-t border-white/10 pt-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Perguntar sobre esta tela..."
          className="flex-1 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-2 text-xs text-white focus:border-[#FF6A1A]/60 focus:outline-none"
        />
        <Button type="submit" variant="default" disabled={sendMessage.isPending}>
          <Send className="h-3.5 w-3.5" />
        </Button>
      </form>
    </div>
  );
}
