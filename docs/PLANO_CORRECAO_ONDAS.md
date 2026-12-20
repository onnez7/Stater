# Plano de Correção por Ondas — Upside V2.1 (Segurança, Duplicação & shadcn/ui Oficial)

> **Status:** Aguardando aprovação (**nenhum arquivo de código foi alterado**).  
> Este plano corrige ponto a ponto os problemas encontrados nos seus testes: **vulnerabilidades de segurança** (incluindo conta comum abrindo `/admin`), **duplicação persistente na Pluggy**, **itens extras fora do documento V2.1** e **uso real dos templates/CLI oficiais do shadcn/ui**.

---

## Diagnóstico Honesto do que Deu Errado

1. **Conta comum conseguindo acessar `/admin` + outras vulnerabilidades encontradas na auditoria**:
   - Em [apps/web/src/router.tsx](../apps/web/src/router.tsx), a rota `/admin` só checava `requireSession` (estar logado), **sem verificar `role === 'admin'`** — e `AdminPage.tsx` também não bloqueava usuários comuns!
   - Em [apps/api/src/auth.ts](../apps/api/src/auth.ts), faltou declarar `role`, `suspended` e `mustChangePassword` com `input: false` no `user.additionalFields` do Better Auth e bloquear cadastro sem convite / acima de `MAX_USERS` no hook `databaseHooks.user.create.before` (hoje o middleware só interceptava `/api/auth/sign-up/email`).
   - Em [apps/api/src/trpc/init.ts](../apps/api/src/trpc/init.ts), `adminProcedure` ainda não exige 2FA ativo para a conta admin.
   - Em [apps/api/src/index.ts](../apps/api/src/index.ts), faltam headers HTTP de segurança (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `HSTS`), o CORS ainda tinha fallback `'*'` com `credentials: true` e `env.ts` aceitava segredos default em produção.
   - Em [apps/api/src/trpc/routers/ai.ts](../apps/api/src/trpc/routers/ai.ts), o usuário comum ainda conseguia acessar endpoints antigos de cadastro de chave de IA e MCP sem checar a flag `mcpEnabled` do admin.
2. **Por que a duplicação na Pluggy continua acontecendo**:
   - A sua conta Pluggy já possui vários `itemId`s duplicados do mesmo banco (ex.: 4× Mercado Pago, 6× C6 Bank).
   - Quando `discoverItems` (*"Puxar todos da Pluggy"*) roda, ele cria um `bank_connection` para **cada** `itemId` duplicado retornado pela Pluggy.
   - Na Pluggy, **dois `itemId`s diferentes do mesmo banco geram UUIDs (`pTx.id`) diferentes para a mesma transação!** Por isso, mesmo com `(space_id, external_id)` único, as transações vêm com `external_id` diferente e duplicam de novo!
   - Além disso, contas antigas no banco estavam com `accountNumber = NULL` e `ownerTaxId = NULL`, fazendo o agrupamento falhar.
3. **Templates oficiais do shadcn/ui não usados + itens fora do documento V2.1**:
   - Foram mantidos componentes próprios antigos (`GlassCard`, `GlassButton`, `GlassInput`, `StatusPill`, `BrandHeroCard`) e componentes escritos à mão em vez de instalar os **blocos oficiais via CLI do shadcn** (`sidebar-07`, `login-04`, `data-table`, `drawer`, `date-picker`, `carousel`, `field`, `input-group`).
   - A sidebar continuou com 11 itens em vez dos **7 itens exatos do Bloco 7.3**, e `AiMcpPage.tsx` ainda mostrava abas antigas de chaves de IA e MCP que deveriam ter saído do menu.

---

## Onda 1 — Blindagem de Segurança & Controle de Acesso (Prioridade Máxima)

> **Meta:** Nenhuma conta comum consegue ver `/admin`, escalar privilégio, cadastrar chave de IA ou burlar convite/limite de usuários.

- **1.1 Bloqueio real de `/admin` (Frontend + Backend)**:
  - Criar `requireAdmin` no `beforeLoad` da rota `/admin` em `apps/web/src/router.tsx`: consulta o servidor (`me.get`) antes de renderizar; se `!user.isAdmin`, redireciona imediatamente para `/` (nunca renderiza o componente `AdminPage`).
  - Adicionar guard defensivo dentro de `AdminPage.tsx` (se não for admin, retorna `null` e redireciona).
  - Em `requireNonAdmin` nas rotas financeiras: se `user.isAdmin`, redireciona antes de renderizar `AppShell` para `/admin`.
- **1.2 Proteção de Campos & Cadastro no Servidor (`apps/api/src/auth.ts`)**:
  - Declarar `user.additionalFields` no Better Auth com `role`, `suspended` e `mustChangePassword` todos com **`input: false`** (impede escalação de privilégio via payload de cadastro ou update de perfil).
  - Adicionar `databaseHooks.user.create.before`: valida `INVITE_ONLY` e `MAX_USERS` no servidor para **qualquer** fluxo de criação (e-mail, OAuth, passkey).
  - Bloquear login de usuários `suspended = true` no hook de criação de sessão.
- **1.3 2FA Obrigatório e Sessão Curta para Admin (`apps/api/src/trpc/init.ts`)**:
  - `adminProcedure` exige `ctx.userRole === 'admin'` + (quando fora das rotas de setup de 2FA/troca de senha inicial) `twoFactorEnabled === true` ou passkey cadastrada; rejeita sessões admin mais antigas que 8h.
- **1.4 Hardening HTTP, CORS & Segredos (`apps/api/src/index.ts`, `apps/api/src/env.ts`)**:
  - Adicionar middleware de Security Headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` e `Strict-Transport-Security` em HTTPS.
  - Remover `'*'` do CORS quando `credentials: true` (rejeitar origens não confiáveis).
  - Em `NODE_ENV=production`, recusar boot da API se `BETTER_AUTH_SECRET` ou `APP_ENCRYPTION_KEY` estiverem com o valor default de dev.
- **1.5 Remoção de Chaves de IA do Usuário Comum & Gate Real de MCP (`apps/api/src/trpc/routers/ai.ts`)**:
  - Remover/bloquear endpoints que permitiam usuário comum salvar chaves OpenAI/Gemini/Ollama.
  - Exigir flag `mcpEnabled === true` (definida pelo admin) em todos os endpoints MCP (`ai.listMcpTokens`, `ai.createMcpToken`, `/api/mcp`).
- **1.6 Isolamento de `pluggy_webhook_event` por `spaceId`**:
  - Adicionar `space_id` em `pluggy_webhook_event` para que logs de webhook de um espaço nunca apareçam em outro espaço.
- **Verificação da Onda 1 (testes obrigatórios)**:
  - Testes Vitest validando: usuário comum chamando `admin.*` e `invites.*` → `403`; tentativa de alterar `role` → bloqueada; usuário comum chamando MCP com flag desligada → `403`; `NODE_ENV=production` com chave default → erro.

---

## Onda 2 — Fim Definitivo da Duplicação na Pluggy

> **Meta:** Zero contas espelhadas e zero transações duplicadas, mesmo quando a conta Pluggy já tiver `itemId`s duplicados antigos.

- **2.1 Deduplicação ANTES de inserir em `discoverItems` (`apps/api/src/trpc/routers/pluggy.ts`)**:
  - Ao puxar itens da Pluggy, agrupar os itens por `connector.id` (ou nome normalizado do banco + titular) **antes** de inserir no banco local.
  - Manter **somente 1 item ativo** por instituição/titular (priorizando o item `UPDATED` mais recente) e ignorar os `itemId`s zumbis, retornando na resposta quantos itens duplicados existem na Pluggy para limpeza opcional.
- **2.2 Proteção contra 2 `itemId`s escrevendo na mesma conta (`apps/api/src/lib/pluggy-sync.ts`)**:
  - Em `bank_connection_account_map`, impedir que um segundo `connectionId` diferente sobrescreva ou importe transações em uma `financial_account` que já pertence a outro `connectionId` ativo mais recente.
  - Salvar `connectorId` em `bank_connection` para identificação exata do banco (não depender só de texto `institutionName`).
- **2.3 `pluggy.deduplicateSpace` realmente eficaz**:
  - Identifica conexões espelhadas (mesmo `connectorId` ou mesmo `institutionName` normalizado dentro do mesmo `spaceId`, preservando PF vs PJ quando `ownerTaxId`/`accountNumber` diferirem).
  - Soft-deleta as transações cuja `connectionId` pertence às conexões espelhadas removidas (eliminando os UUIDs diferentes vindos dos itens duplicados da Pluggy **sem** tocar em dois Pix legítimos de R$ 0,50 vindos da mesma conexão!).
  - Deduplica por `externalId` dentro da conexão principal, remapeia contas duplicadas (inclusive `investment` como os `6× C6 Bank - Investimentos`) e reseta o saldo da conta principal para o `pluggyBalanceMinor` oficial.
  - Sempre mostra prévia exata (`dryRun: true`) antes de executar + checkbox opcional `deleteOnPluggy` (desmarcado por padrão).
- **Verificação da Onda 2 (testes obrigatórios)**:
  - Teste Vitest simulando exatamente: 4 conexões duplicadas de Mercado Pago + 6 de C6 Bank (com UUIDs diferentes para a mesma compra) + 2 Pix legítimos de R$ 0,50 no mesmo dia → após `deduplicateSpace`, sobra **1 Mercado Pago, 1 C6 Bank, 1 C6 Investimentos (R$ 4,01) e os 2 Pix legítimos preservados**.

---

## Onda 3 — Limpeza do Fora-de-Escopo + Redesign Web 100% com Templates Oficiais do shadcn/ui

> **Meta:** Seguir à risca o Bloco 7.3 e o Bloco 10 do Plano V2.1 usando o CLI oficial do shadcn (`pnpm dlx shadcn@latest add`) com `iconLibrary: "tabler"` (já configurado em [apps/web/components.json](../apps/web/components.json)).

- **3.1 Instalação via CLI oficial do shadcn/ui**:
  - Instalar os blocos e componentes oficiais em `apps/web`:
    - Bloco **`sidebar-07`** (`Sidebar`, `SidebarProvider`, `SidebarInset`, `SidebarRail`, `TeamSwitcher`, `NavMain`, `NavUser`, `Sheet` mobile).
    - Bloco **`login-04`** (split-card oficial com `Field` e `InputGroup` + olho de senha).
    - Componentes oficiais: `card`, `button`, `input`, `badge`, `table`, `drawer`, `calendar`, `popover`, `dropdown-menu`, `carousel`, `command`, `sonner`, `collapsible`, `alert`, `empty`, `skeleton`, `separator`, `tooltip`, `tabs`, `switch`, `avatar`, `field`, `input-group`, `chart` (Recharts).
  - Substituir os wrappers legados (`GlassCard`, `GlassButton`, `GlassInput`, `StatusPill`, `BrandHeroCard`) pelos componentes oficiais do shadcn, mantendo como próprios **apenas** os 5 permitidos no Bloco 10: `CreditCardVisual`, `InstitutionLogo`, `MoneyText`, `Logo` e `LogoMark`.
- **3.2 Navegação Exata do Bloco 7.3 (7 itens + Rodapé)**:
  - `Início` (`/`)
  - `Transações` (`/transactions`)
  - `Contas e Cartões` (`/accounts` com abas Contas + Cartões)
  - `Planejar` (`/plan` com abas Orçamentos, Metas, Assinaturas, Contas a Pagar, Calendário)
  - `Patrimônio` (`/wealth` com Investimentos, Bens, Dívidas, Cripto)
  - `Relatórios` (`/reports`)
  - `Assistente` (`/ai` — **só o chat**, sem cadastro de chave e sem aba MCP)
  - Rodapé: `NavUser` (Avatar, Configurações, Tema Dark/Light/Sistema, Sair).
- **3.3 Telas Refatoradas no Padrão shadcn**:
  - **Transações**: `Data Table` (`@tanstack/react-table`) + **paginação no servidor por cursor no tRPC** + filtro por período (`Date Picker` + `Calendar`) + `Dropdown Menu` de filtros + selos (`Transferência interna ⇄`, `Assinatura paga ✓`, `Pluggy`, `Manual`, `Provisório`) + `Drawer` (`vaul`) com detalhes, edição, parear/desparear transferência e mesclar com Pluggy.
  - **Assistente**: remover abas antigas (`semantic`, `mcp`, `settings` de chave); deixar apenas o chat limpo com mensagens, sugestões em vidro Frost, widgets inline e selo `Local`/`Nuvem`.
  - **Configurações → Open Finance**: passo a passo inline de 5 etapas (sem modal) quando não configurado; após configurado, **as chaves desaparecem completamente** (mostra só selo `Conectado`, bancos conectados, botão `Conectar banco`, `Limpar contas espelhadas` e seção `Avançado` colapsável para substituir credenciais, girar Signing Secret ou remover integração).
  - **Configurações → Avançado**: seção MCP colapsada, visível **somente** quando `mcpEnabled === true` no painel Admin.
  - **Painel `/admin`**: usando o mesmo `Sidebar` oficial do shadcn + `Data Table` em Usuários, Convites e Auditoria.
- **Verificação da Onda 3**:
  - `tsc --noEmit` + `vite build` + revisão visual de Dark e Light em todas as telas + conferência de que nenhum arquivo fora da lista usa `GlassCard`/`GlassButton` legado.

---

## Onda 4 — Mobile Expo Fiel ao Bloco 11

> **Meta:** Entregar todas as telas e detalhes do Mobile descritos no Bloco 11 do Plano V2.1.

- **4.1 Fontes Open Runde & Glass**:
  - Baixar `OpenRunde-{Regular,Medium,SemiBold,Bold}.otf` + `OFL.txt` em `apps/mobile/assets/fonts/` e carregar via `expo-font` antes de esconder a splash screen.
- **4.2 Navegação & Telas Mobile**:
  - Tab bar flutuante de 5 itens exatos: `Início · Transações · "+" · Planejar · Assistente` (glow lima no Dark, Solid por padrão no Android).
  - **Onboarding**: fundo `#000000`, barra de progresso de 5 segmentos lima, headline Open Runde, órbita sutil de logos de bancos, botão branco pílula `"Cadastrar"` + `"Já tenho conta"`.
  - **Login Mobile**: botão de olho de senha (`Mostrar senha` / `Ocultar senha`) + logo Upside.
  - **Início Mobile**: aurora sutil no topo, header em vidro no scroll com seletor de espaço, saldo hero (`56px`, `tabular-nums`), grade de widgets 2 colunas + barra `"Pergunte à IA"` que recolhe no scroll.
  - **Transações Mobile**: busca em pílula, chips (`Todas`, `Entradas`, `Saídas`, `Transferências`, `Assinaturas`), lista agrupada por data e badge de `24px` do logo do banco sobreposto ao ícone da categoria.
  - **Cartões & Assinaturas Mobile**: carrossel de `CreditCardVisual` e selo `"Pago neste mês ✓"` nas assinaturas.
- **Verificação da Onda 4**:
  - `tsc --noEmit` em `apps/mobile` + validação de compatibilidade Expo Go (`Constants.appOwnership === 'expo'`).

---

## Onda 5 — Verificação Completa, Auditoria de Segurança & E2E

- Executar `pnpm test` (incluindo novas suítes de segurança RBAC/2FA/convites/MCP + deduplicação Pluggy).
- Executar `tsc --noEmit` em todos os pacotes e apps + builds de produção (`web`, `api`, `desktop`).
- Rodar script E2E completo contra o PostgreSQL:
  - Conta comum tentando abrir `/admin` e chamar `admin.*` → bloqueada (`403` + redirect);
  - Admin cria convite → usuário se cadastra → 11º convite bloqueado;
  - 2 espaços configuram Pluggy separados → webhooks assinados não se misturam;
  - 4× Mercado Pago + 6× C6 Bank → `deduplicateSpace` limpa tudo preservando 2 Pix legítimos de R$ 0,50;
  - WhatsApp + Pluggy → mesclagem gera 1 única transação sem duplicar totais.
