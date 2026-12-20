# Upside V2.1 — Resumo do que foi implementado

> **Data:** 20 de dezembro de 2026  
> **Base:** Plano V2.1 — Upside (antigo Stater)  
> **Status:** Implementado e verificado (78 testes Vitest, typecheck completo e builds Web/API/Desktop passando)

---

## 1. Resumo das entregas por etapa

### Etapa 0 — Sessão e Rate Limiter (correção do deslogamento automático)
- **Rate limiter por IP real (`CF-Connecting-IP` / `X-Real-IP` / `X-Forwarded-For`)**: [apps/api/src/middleware/rate-limit.ts](../apps/api/src/middleware/rate-limit.ts).
- **Exclusão de leitura de sessão do rate limiter estrito**: `GET /api/auth/get-session` saiu do `authLimiter`, que agora protege apenas rotas de mutação (`sign-in`, `sign-up`, `forget-password`, `request-password-reset`, `reset-password`, `two-factor`, `passkey`) em [apps/api/src/index.ts](../apps/api/src/index.ts).
- **Sessão deslizante de 30 dias**: configurada em [apps/api/src/auth.ts](../apps/api/src/auth.ts) (`expiresIn: 30d`, `updateAge: 1d`, `cookieCache: 5m`, cookies `httpOnly`, `sameSite: 'lax'` e `secure` conforme HTTPS).
- **Guarda de rota resiliente no Web**: `requireSession` em [apps/web/src/router.tsx](../apps/web/src/router.tsx) faz retry curto e diferencia erro transitório (rede/timeout/429/5xx) de sessão realmente expirada (401).

### Etapa 1 — Rename Stater → Upside e Marca
- **140 arquivos atualizados** no monorepo: `@stater/*` → `@upside/*`, Expo (`app.upside.finance`, App Group `group.app.upside.finance`, scheme `upside`), Electron (`com.upside.finance.desktop`, título `Upside`) e textos/e-mails.
- **Assets da marca copiados** para `assets/brand/`, `apps/web/public/brand/` e `apps/mobile/assets/brand/` (`Logo_with_bg_blue.png`, `Logo_with_bg_white.png`, `upside___Blue.png`, `upside___White.png`, `UP___Blue.png`, `UP___White.png`).
- **Componentes de marca**: `<Logo />` e `<LogoMark />` em [apps/web/src/components/ui/BrandLogo.tsx](../apps/web/src/components/ui/BrandLogo.tsx) alternando automaticamente entre variante branca (Dark) e azul `#005AFF` (Light).
- **Mantido propositalmente sem rename nesta etapa**: nome do banco PostgreSQL (`stater`), volumes Docker e subdomínios do Cloudflare Tunnel.

### Etapa 2 — Banco de Dados, Migration SQL Manual & Motores Core
- **Schemas Drizzle atualizados**:
  - [packages/db/src/schema/auth.ts](../packages/db/src/schema/auth.ts): `user.role`, `user.suspended`, `user.mustChangePassword`.
  - [packages/db/src/schema/finance.ts](../packages/db/src/schema/finance.ts): `financial_account` (`pluggy_balance_minor`, `account_number`, `owner_tax_id`) e `transaction` (`origin`, `review_status`, `merged_into_id`, `transfer_ignore`, `receipt_url`, `merchant_cnpj`, `extracted_items`).
  - [packages/db/src/schema/cards_bills.ts](../packages/db/src/schema/cards_bills.ts): `credit_card_profile` (`level`, `available_limit_minor`, `color`, `logo_url`) e `pluggy_credential` com **`space_id` como PK**, `webhook_key` único e suporte a rotação (`encrypted_previous_webhook_signing_secret`, `rotated_at`).
  - [packages/db/src/schema/subscriptions.ts](../packages/db/src/schema/subscriptions.ts): `last_paid_at`, `last_paid_cycle`, `last_paid_transaction_id`.
  - [packages/db/src/schema/v2_admin_whatsapp.ts](../packages/db/src/schema/v2_admin_whatsapp.ts): `global_integration_config`, `admin_audit_log`, `distinct_transaction_pair`, `merchant_alias`, `whatsapp_link`, `whatsapp_link_code`, `whatsapp_message_log`, `ai_usage_daily`.
- **Migration SQL manual e reversível**:
  - Subida: [packages/db/migrations/0002_upside_v2_1.sql](../packages/db/migrations/0002_upside_v2_1.sql) (migra `pluggy_credential` para `space_id`, converte os 5 temas antigos para `dark`/`light`, cria índice único parcial `(space_id, external_id)`).
  - Rollback: [packages/db/migrations/0002_upside_v2_1.down.sql](../packages/db/migrations/0002_upside_v2_1.down.sql).
- **Seed dedicado do Admin**: [apps/api/src/scripts/seed-admin.ts](../apps/api/src/scripts/seed-admin.ts) (`pnpm db:seed:admin`), lendo `ADMIN_EMAIL` e `ADMIN_PASSWORD` do ambiente com `mustChangePassword = true` e sem espaço financeiro.
- **Funções puras no `@upside/core` + testes unitários** ([packages/core/src/v2_1.test.ts](../packages/core/src/v2_1.test.ts)):
  - [transfers.ts](../packages/core/src/transfers.ts): `detectInternalTransferPairs` (pareamento conservador com sinal extra + pagamento de fatura de cartão; ambíguos viram sugestão).
  - [subscription-matching.ts](../packages/core/src/subscription-matching.ts): `matchSubscriptionPayment` (aliases específicos como `spotify ↔ ebn *spotify`, proteção contra termos amplos como `google`/`apple`, tolerância ±10% BRL e ±20% moeda estrangeira).
  - [reconciliation.ts](../packages/core/src/reconciliation.ts): `findProvisionalPluggyMatches` + `extractCnpjFromNfceKey` (pareamento 1:1 WhatsApp/manual × Pluggy, pergunta por padrão, auto-merge só se habilitado + score alto + candidato único).
  - [quick-parser.ts](../packages/core/src/quick-parser.ts): `parseQuickExpense` (`"mercado 184"`, `"empresa: almoço 45,90 nubank"`, `"recebi salario 5000"`).
  - [budget-pacing.ts](../packages/core/src/budget-pacing.ts): `computeSafeToSpend` e `computeSpendingPace`.

### Etapa 3 — API: Pluggy por Espaço, Admin RBAC, Convites & Roteador de IA
- **Open Finance (Pluggy) isolado por espaço**:
  - [apps/api/src/lib/pluggy-credentials.ts](../apps/api/src/lib/pluggy-credentials.ts) e [apps/api/src/trpc/routers/pluggy.ts](../apps/api/src/trpc/routers/pluggy.ts): credenciais AES-256-GCM por `spaceId`, fallback `.env` restrito a dev local, Connect Token com `avoidDuplicates: true`, `deduplicateSpace` com prévia (`dryRun`) + soft delete + deduplicação **somente por `externalId`**, e opção `deleteOnPluggy` ao desconectar.
  - [apps/api/src/lib/pluggy-sync.ts](../apps/api/src/lib/pluggy-sync.ts): reaproveita conta `investment` existente por `spaceId + instituição` (corrigindo duplicações como `6× C6 Bank - Investimentos`), grava `pluggyBalanceMinor` oficial, captura `brand`/`level`/`availableLimitMinor` do cartão e executa [post-sync-hooks.ts](../apps/api/src/lib/post-sync-hooks.ts) (transferências internas + conciliação de assinaturas).
  - Webhook por espaço `POST /api/webhooks/pluggy/:webhookKey` em [apps/api/src/index.ts](../apps/api/src/index.ts): valida `X-Pluggy-Signature` sobre corpo cru (com suporte a rotação de secret), rejeita `401` sem secret e deduplica por `eventId`.
- **Admin RBAC & Limite de 10 usuários**:
  - `adminProcedure` em [apps/api/src/trpc/init.ts](../apps/api/src/trpc/init.ts) (papel sempre lido do banco; conta admin bloqueada de `spaceProcedure`).
  - [apps/api/src/trpc/routers/admin.ts](../apps/api/src/trpc/routers/admin.ts): gestão de usuários (`x/10`, suspender, encerrar sessões, promover/rebaixar sem jamais rebaixar o último admin), integrações globais criptografadas retornando apenas máscara (`••••abcd`), política de IA, flag `mcpEnabled`, saúde do sistema e auditoria.
  - [apps/api/src/trpc/routers/invites.ts](../apps/api/src/trpc/routers/invites.ts) e [apps/api/src/middleware/invite-guard.ts](../apps/api/src/middleware/invite-guard.ts): convites restritos a admin, cadastro público desligado (`INVITE_ONLY=true`) e limite `MAX_USERS=10` (contando não-admins).
- **Roteador de IA Local → Nuvem**: [apps/api/src/lib/ai-router.ts](../apps/api/src/lib/ai-router.ts) com políticas `local_first` / `local_only` / `cloud_only` por tarefa, circuit breaker (3 falhas → 60s), privacidade de mídia e teto diário de custo por usuário.
- **Passivos transparentes, Assinaturas e "Quanto posso gastar"**: [apps/api/src/trpc/routers/overview.ts](../apps/api/src/trpc/routers/overview.ts) separa `liabilitiesDebtMinor` de `overdraftMinor`, detecta `inconsistentAccounts`, inclui `Assinaturas` em `Gastos por categoria (mês)` com Pago vs Previsto e calcula `safeToSpend`.

### Etapa 4 — Design System Unificado (Dark + Light + Sistema)
- [packages/ui-tokens/src/tokens.ts](../packages/ui-tokens/src/tokens.ts) e [packages/ui-tokens/src/theme.css](../packages/ui-tokens/src/theme.css): removidos os 5 temas antigos; criados **Dark (`#0A0A0C` / `#1C1C1E` / `#0F0F11`)** e **Light (`#F5F5F7` / `#FFFFFF`)** mapeados diretamente para variáveis semânticas do shadcn/ui (`--background`, `--card`, `--primary`, `--sidebar-background`, etc.), azul `#005AFF` (ação), lima `#C8FF00` (sinal/positivo), coral `#FF5C7A` / `#D6264A` (saída/erro) e **Open Runde** (`@fontsource/open-runde` 400/500/600/700).
- [packages/shared-hooks/src/index.ts](../packages/shared-hooks/src/index.ts): `useTheme` com suporte a `dark`, `light` e `system` aplicando `.dark` + `data-theme`.

### Etapa 5 — Redesign Web com shadcn/ui e Painel `/admin`
- **Painel Admin dedicado (`/admin`)**: [apps/web/src/pages/AdminPage.tsx](../apps/web/src/pages/AdminPage.tsx) com layout e sidebar próprios (Usuários `x/10`, Convites, Integrações globais, Política de IA & MCP, Saúde e Auditoria); rotas financeiras redirecionam admin automaticamente para `/admin`.
- **Shell & Navegação**: [apps/web/src/components/layout/AppShell.tsx](../apps/web/src/components/layout/AppShell.tsx) com sidebar colapsável (`Tooltip` no modo ícone), alternador de tema, atalhos `⌘1`/`⌘2` para trocar de perfil e navegação simplificada (`Início`, `Transações`, `Contas`, `Cartões`, `Assinaturas`, `Planejar & Contas`, `Orçamentos & Metas`, `Patrimônio`, `Relatórios`, `Assistente`, `Configurações`).
- **Autenticação Split-Card**: [apps/web/src/pages/AuthPages.tsx](../apps/web/src/pages/AuthPages.tsx) com logo Upside, botão de olho (`Mostrar senha` / `Ocultar senha`), Passkey, 2FA e cadastro exclusivo por convite (`/sign-up?invite=TOKEN`).
- **Novos componentes shadcn/ui e de produto**:
  - [CreditCardVisual.tsx](../apps/web/src/components/ui/CreditCardVisual.tsx) + [carousel.tsx](../apps/web/src/components/ui/carousel.tsx) integrados em [CardsPage.tsx](../apps/web/src/pages/CardsPage.tsx).
  - [ReviewBoxCard.tsx](../apps/web/src/components/finance/ReviewBoxCard.tsx) + cards de **"Quanto posso gastar hoje/no mês"**, **Assinaturas (Pago vs Previsto)** e **alerta de saldo inconsistente / cheque especial** em [OverviewPage.tsx](../apps/web/src/pages/OverviewPage.tsx).
  - [SettingsPage.tsx](../apps/web/src/pages/SettingsPage.tsx): tema Dark/Light/Sistema, aba **WhatsApp Business** ([WhatsAppSettingsSection.tsx](../apps/web/src/components/settings/WhatsAppSettingsSection.tsx)), remoção da aba de convites para usuários comuns e botão **"Limpar contas espelhadas"** em Open Finance.
  - Primitivas shadcn adicionadas em `apps/web/src/components/ui/`: `drawer.tsx`, `table.tsx`, `calendar.tsx`, `date-picker.tsx`, `pagination.tsx`, `tooltip.tsx`, `popover.tsx`, `dropdown-menu.tsx`, `skeleton.tsx`, `separator.tsx`, `MoneyText.tsx`.

### Etapa 6 — WhatsApp Business + Reconciliação
- Cliente Meta Cloud API + validação HMAC `X-Hub-Signature-256`: [packages/integrations/src/whatsapp.ts](../packages/integrations/src/whatsapp.ts).
- Webhook `GET /api/webhooks/whatsapp` e `POST /api/webhooks/whatsapp`: [apps/api/src/lib/whatsapp-webhook.ts](../apps/api/src/lib/whatsapp-webhook.ts) (vínculo por código de 6 dígitos, opt-out com `PARAR`, idempotência por `metaMessageId`, parser rápido local criando lançamento provisório com botões interativos).
- Routers tRPC: [apps/api/src/trpc/routers/whatsapp.ts](../apps/api/src/trpc/routers/whatsapp.ts) e [apps/api/src/trpc/routers/reconciliation.ts](../apps/api/src/trpc/routers/reconciliation.ts) (mesclagem com preservação de recibo/categoria/tags, `unmerge`, `dismissPair` e aprendizado em `merchant_alias`).

### Etapa 7 — Mobile (Expo) e Documentação Android
- [apps/mobile/src/components/Glass.tsx](../apps/mobile/src/components/Glass.tsx): componente `Glass` em níveis (Frost no iOS, Solid como padrão no Android e quando *Reduzir Transparência* estiver ativo) + detecção `IS_EXPO_GO`.
- [apps/mobile/src/components/floating-tab-bar.tsx](../apps/mobile/src/components/floating-tab-bar.tsx): ícone ativo em lima `#C8FF00` no Dark e azul `#005AFF` no Light.
- [apps/mobile/src/lib/theme.tsx](../apps/mobile/src/lib/theme.tsx) e [apps/mobile/app.config.ts](../apps/mobile/app.config.ts): tema padrão `dark` e ícones oficiais Upside (`#005AFF`).
- Guia completo de Android Studio, emulador Pixel, `10.0.2.2`/`adb reverse`/Tunnel e checklist de testes em [docs/ANDROID.md](ANDROID.md).

---

## 2. Verificação Executada

| Verificação | Resultado |
|---|---|
| **Vitest** (`packages`, `apps/api`, `apps/desktop`) | **16 suítes · 78 testes passando** (0 falhas) |
| **TypeScript (`tsc --noEmit`)** | **0 erros** em `db`, `core`, `integrations`, `ui-tokens`, `shared-hooks`, `api`, `web`, `mobile`, `worker`, `desktop` |
| **Build Web (`vite build`)** | Sucesso (incluindo `@fontsource/open-runde` 400–700) |
| **Build API (`tsup`)** | Sucesso (`apps/api/dist/server.js`) |
| **Build Desktop (`tsup`)** | Sucesso (`apps/desktop/dist/main.js` e `preload.js`) |

---

## 3. Passos para aplicar no Homelab (Ubuntu)

```bash
# 1. Backup obrigatório antes da migration
pg_dump "$DATABASE_URL" > backup_pre_v2_1.sql

# 2. Aplicar migration SQL manual
psql "$DATABASE_URL" -f packages/db/migrations/0002_upside_v2_1.sql

# 3. Criar/atualizar conta admin dedicada (troque a senha antiga por uma nova)
ADMIN_EMAIL=admin@orizn.digital ADMIN_PASSWORD="sua-nova-senha-forte" pnpm db:seed:admin
```

---

## 4. Pendências registradas para próximas ondas
- Renomear futuramente banco PostgreSQL, volumes Docker, repositório GitHub (`onnez7/Stater` → `onnez7/Upside`) e subdomínios do Cloudflare Tunnel (mantidos intactos nesta etapa para zero downtime).
- Conferir disponibilidade da marca "Upside" na App Store / INPI (alternativa: "Upside Finanças").
- Configurar número dedicado e verificação de negócio na Meta para ativar o webhook WhatsApp Business em produção.
- Ondas futuras P1/P2 (Bloco 7.4): previsão de saldo em 3/6/12 meses, cofrinho por arredondamento virtual, central de boletos, fechamento do mês em stories e página de calculadoras ("Ferramentas").
