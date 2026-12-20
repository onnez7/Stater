import { useTRPC } from '@upside/api-client';
import { IconBrandWhatsapp, IconCopy, IconUnlink } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Switch } from '../ui/switch';

export function WhatsAppSettingsSection() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const statusQ = useQuery(trpc.whatsapp.getStatus.queryOptions());
  const [lgpdAccepted, setLgpdAccepted] = useState(false);

  const generateCode = useMutation(
    trpc.whatsapp.generateLinkCode.mutationOptions({
      onSuccess: () => {
        toast.success('Código de 6 dígitos gerado! Envie ao número do Upside no WhatsApp.');
        void queryClient.invalidateQueries({ queryKey: trpc.whatsapp.getStatus.queryKey() });
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const updatePrefs = useMutation(
    trpc.whatsapp.updatePreferences.mutationOptions({
      onSuccess: () => {
        toast.success('Preferências do WhatsApp atualizadas');
        void queryClient.invalidateQueries({ queryKey: trpc.whatsapp.getStatus.queryKey() });
      },
    }),
  );

  const unlink = useMutation(
    trpc.whatsapp.unlink.mutationOptions({
      onSuccess: () => {
        toast.success('WhatsApp desvinculado');
        void queryClient.invalidateQueries({ queryKey: trpc.whatsapp.getStatus.queryKey() });
      },
    }),
  );

  const data = statusQ.data;

  return (
    <section className="upside-card space-y-5 p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#25D366]">
            <IconBrandWhatsapp size={22} />
          </div>
          <div>
            <h3 className="text-base font-semibold">WhatsApp Business</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Envie gastos por texto (&quot;mercado 184&quot;), áudio ou foto de nota fiscal com
              reconciliação automática contra a Pluggy.
            </p>
          </div>
        </div>
        {data?.linked ? (
          <Badge className="bg-[#C8FF00] text-[#0A0A0C]">Vinculado</Badge>
        ) : (
          <Badge variant="outline">Não vinculado</Badge>
        )}
      </div>

      {data?.linked && data.link ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4">
            <div>
              <p className="text-xs text-[var(--text-secondary)]">Número vinculado</p>
              <p className="font-mono text-sm font-semibold">{data.link.phoneE164}</p>
            </div>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => unlink.mutate()}
              disabled={unlink.isPending}
            >
              <IconUnlink size={14} className="mr-1.5" />
              Desvincular número
            </Button>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-4">
            <div>
              <p className="text-sm font-medium">Mensagens proativas</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Resumo diário, alerta de fatura vencendo, orçamento a 80%/100% e assinatura renovando.
              </p>
            </div>
            <Switch
              checked={data.link.proactiveEnabled}
              onCheckedChange={(checked) => updatePrefs.mutate({ proactiveEnabled: checked })}
            />
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-4">
            <div>
              <p className="text-sm font-medium">Mesclagem automática WhatsApp × Pluggy</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Desligada por padrão (sempre pergunta na Caixa de revisão). Ative para mesclar
                automaticamente apenas quando houver CNPJ idêntico e candidato único.
              </p>
            </div>
            <Switch
              checked={data.link.autoMergeEnabled}
              onCheckedChange={(checked) => updatePrefs.mutate({ autoMergeEnabled: checked })}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              className="mt-0.5 rounded"
              checked={lgpdAccepted}
              onChange={(e) => setLgpdAccepted(e.target.checked)}
            />
            <span>
              Autorizo o vínculo do meu número de WhatsApp para enviar lançamentos e receber avisos
              financeiros (LGPD). Posso revogar a qualquer momento enviando &quot;PARAR&quot;.
            </span>
          </label>

          {data?.activeCode ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#005AFF]/35 bg-[#005AFF]/10 p-4">
              <div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Envie este código de 6 dígitos para o número oficial do Upside:
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-[0.25em]">
                  {data.activeCode.code}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(data.activeCode!.code);
                  toast.success('Código copiado!');
                }}
              >
                <IconCopy size={14} className="mr-1.5" />
                Copiar código
              </Button>
            </div>
          ) : null}

          <Button
            disabled={!lgpdAccepted || generateCode.isPending}
            onClick={() => generateCode.mutate({ acceptLgpdConsent: lgpdAccepted })}
          >
            Gerar código de vínculo (6 dígitos)
          </Button>
        </div>
      )}
    </section>
  );
}
