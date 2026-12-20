# Upside · Plano de correção V2.2

Proposta para o código em `c924a2e`. A V2.1 é a referência de produto. Os planos v1, v1.1 e de correção servem de histórico. Mantive os dois temas e a navegação da V2.1. O [plano por ondas](PLANO_CORRECAO_ONDAS.md) continua disponível para comparação.

**Decisão imediata** — suspender a aplicação da limpeza automática até validar a identidade das contas. Corrigir em paralelo a repetição da Início. Um cartão repetido na tela não justifica excluir lançamentos do banco.

## 1. O que foi possível confirmar

| Frente | Evidência no repositório | Consequência para a entrega |
|---|---|---|
| Início | [OverviewPage](../apps/web/src/pages/OverviewPage.tsx#L621) repete o resumo e a caixa de revisão no cabeçalho, [após o cabeçalho](../apps/web/src/pages/OverviewPage.tsx#L707) e [dentro de cada widget](../apps/web/src/pages/OverviewPage.tsx#L820). | Com N widgets, há N + 2 pontos de montagem. Corrigir antes de avaliar a aparência ou inferir duplicação de dados. |
| Administração | [Rota web](../apps/web/src/router.tsx#L119) exige sessão. [tRPC](../apps/api/src/trpc/init.ts) já verifica papel em adminProcedure, suspensão em protectedProcedure e vínculo em spaceProcedure. | A página pode abrir para uma conta comum. A leitura não demonstrou acesso aos dados administrativos. Testar as duas camadas separadamente. |
| Primeira senha e MFA | [Admin](../apps/api/src/trpc/routers/admin.ts) limpa mustChangePassword em completePasswordChange sem verificar ali a troca. O middleware administrativo só acrescenta o teste de papel. | Vincular a liberação à confirmação do provedor de autenticação e à sessão verificada. |
| Pluggy | A [sincronização](../apps/api/src/lib/pluggy-sync.ts#L262) reutiliza conta por nome, tipo e moeda no espaço. A [limpeza](../apps/api/src/trpc/routers/pluggy.ts#L435) agrupa conexões pelo nome da instituição, usa outros campos para contas e só compara externalId em lançamentos. | Há risco tanto de juntar contas diferentes quanto de manter espelhos com IDs diferentes. A quantidade de duplicatas reais permanece desconhecida. |
| Banco | A [migração 0002](../packages/db/migrations/0002_upside_v2_1.sql#L33) define unicidade parcial de lançamentos ativos por espaço e ID externo. O [schema Drizzle](../packages/db/src/schema/finance.ts#L152) declara outro índice por conta. O checklist orienta db:push. | Conferir o índice efetivo antes de qualquer alteração. Alinhar schema, migração e instalação nova. |
| Web | [components.json](../apps/web/components.json), componentes locais, Radix, Tabler e TanStack Table já existem. A [barra lateral](../apps/web/src/components/layout/AppShell.tsx#L60) lista 11 itens. A busca por GlassCard ou GlassButton encontra 18 arquivos, incluindo definições. | Adoção parcial. Comparar os componentes com o registro oficial, preservar adaptações úteis e migrar os usos. |
| Mobile | O [layout Expo](../apps/mobile/src/app/(tabs)/_layout.tsx) registra index, transactions, accounts e insights. | Faltam os destinos e a ação central definidos no bloco 7.3. |

**Base de verificação** — `node node_modules/vitest/vitest.mjs run packages apps` passou em 79 testes de 16 arquivos. O [resumo anterior](UPSIDE_V2_1_IMPLEMENTADO.md) registrava 78. Os testes atuais não comprovam o estado do banco instalado, o fluxo completo da Pluggy ou o resultado visual. A análise foi estática, sem acessar dados reais. Os três PDFs antigos foram consultados por amostragem visual.

## 2. Entregas em ordem de execução

### P0 · PR 1 — Conter danos e corrigir a Início

- [ ] Manter a prévia de `deduplicateSpace`. Bloquear a aplicação e a exclusão remota no servidor durante a correção. Em Configurações, mostrar “Analisar possíveis duplicatas” e informar que nenhum dado foi alterado.
- [ ] Deixar as ações no cabeçalho, montar o resumo uma vez logo abaixo e exibir uma única caixa de revisão. O laço de widgets deve renderizar apenas o widget e seus controles. Preservar modo privado e ordem salva.
- [ ] Criar dados sintéticos com valores conhecidos. Comparar contagens no banco, IDs na resposta da API e elementos na página antes e depois de atualizar, personalizar e trocar de espaço.

**Aceite** — com 0, 1 e 6 widgets e dados disponíveis, um resumo e uma caixa de revisão. Sem pendências, um único estado vazio ou caixa oculta. Nenhuma gravação financeira ao reorganizar a página. A limpeza bloqueada não altera dados locais ou remotos.

### P0 · PR 2 — Autorização e sessão

- [ ] Usar o retorno de `me.get` antes de montar a página. Encaminhar conta comum para Início e admin para o painel ou configuração inicial. Em erro transitório, oferecer nova tentativa sem exibir conteúdo protegido. Limpar consultas da sessão anterior no logout e separar cache por espaço.
- [ ] No servidor, permitir ao admin pendente apenas trocar a senha, configurar/verificar o segundo fator, recuperar acesso e sair. Retirar a confirmação avulsa de troca de senha. Exigir evidência de MFA na sessão e testar a validade máxima de 8 h proposta no plano anterior. Testar a recuperação antes de ativar a exigência.
- [ ] Em `auth.ts` e nos fluxos de convite, aceitar apenas campos de perfil permitidos. Validar convite, destinatário, validade, uso único e limite de usuários em operação atômica. Testar duas adesões simultâneas à última vaga. Suspender sessões existentes e bloquear novas quando a conta for suspensa.
- [ ] Conferir permissões por ação em finanças, exportação, integrações e credenciais. Validar vínculo e propriedade dos registros no servidor, inclusive nas tarefas assíncronas. Testar as políticas RLS com o papel da aplicação.
- [ ] Centralizar em servidor a política de IA e MCP. [ai.ts](../apps/api/src/trpc/routers/ai.ts) ainda expõe configurações e tokens. Com MCP desligado, impedir emissão e uso de tokens existentes. Manter revogação disponível. Restringir chaves globais ao admin.
- [ ] Verificar origens permitidas, cookies, cabeçalhos, limites no proxy confiável, segredos de produção e mascaramento de logs. Conferir assinatura sobre o corpo original e rejeição de eventos repetidos em Pluggy e WhatsApp, conforme o contrato de cada provedor.

| Cenário em homologação | Resultado obrigatório |
|---|---|
| Visitante, conta comum, conta suspensa | Visitante precisa autenticar. Conta comum não monta painel e recebe FORBIDDEN em ações administrativas. Suspensão interrompe acesso protegido. |
| Admin pendente, verificado ou com sessão vencida | Respectivamente, configuração restrita, painel sem dados financeiros ou nova autenticação. |
| Membro de A seleciona B sem vínculo | Nenhum dado de B em lista, detalhe, exportação, IA, cache ou evento em tempo real. |
| Convite reutilizado ou 11º usuário comum com limite 10 | Nenhuma conta adicional. O admin fica fora da contagem prevista na V2.1. |

Referência de revisão de permissões por requisição — [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

### P0 · PR 3 — Impedir novas duplicatas na origem

1. Mapear descoberta, conexão manual, webhook e sincronização agendada. Todos devem chamar a mesma rotina. Uma trava em memória por conexão não coordena processos diferentes.
2. Separar conexão, conta bancária e lançamento. Preservar o vínculo de cada ID de origem com o registro local. Para reconhecer a mesma conta entre conexões, exigir identificadores confiáveis do banco, titular e conta, incluindo agência, tipo e moeda quando aplicáveis. Uma instituição pode ter várias contas. Dados incompletos ou conflitantes seguem para revisão.
3. Garantir unicidade dos vínculos no banco e gravação transacional. Conferir o escopo dos IDs do provedor. Ao receber novamente o mesmo evento, atualizar o registro existente sem perder categoria, notas ou revisão. Só avançar a sincronização após confirmar a gravação.
4. Para IDs distintos, usar referência bancária estável quando disponível. Valor, sinal, moeda, data e descrição servem para sugerir pares. Manter mesclagem automática desligada. Preservar decisões “São diferentes” e impedir que a próxima importação recrie um registro já conciliado.
5. Separar pendências dos totais confirmados. Mostrar o impacto estimado das ambiguidades. Usar a mesma regra em Início, extrato, orçamento e relatório. Transferência interna tem duas pontas legítimas e efeito líquido zero no consolidado.

**Aceite** — repetir a importação três vezes e executar webhook e sincronização em paralelo. Contagens, saldos e vínculos permanecem estáveis. Repetir com duas contas do mesmo banco, PF e PJ, conta sem número, dois Pix de R$ 0,50 e uma compra provisória do WhatsApp depois confirmada pela Pluggy. Preservar os dois Pix e contar a compra conciliada uma vez.

### P0 · PR 4 — Reparar o histórico com reversão

- [ ] Em cópia isolada, testar restauração do backup. Inventariar por espaço os grupos suspeitos, vínculos órfãos, índices e totais por conta, mês e moeda. Não registrar CPF, chaves ou extratos nos logs.
- [ ] Substituir a prévia só com contagens por uma lista com motivo, origem mascarada, registro mantido, vínculos afetados e diferença prevista nos totais. Permitir manter separados. Invalidar a prévia se os dados mudarem.
- [ ] Após aprovação dos grupos, pausar a sincronização do espaço e executar em transação. Remapear contas, lançamentos, faturas, parcelas, assinaturas, transferências, saldos históricos e investimentos. Arquivar duplicatas com histórico reversível. Não excluir itens na Pluggy.
- [ ] Recalcular e comparar com extrato de referência. Desfazer o lote se houver diferença inexplicada, perda de vínculos ou alteração em outro espaço. Retomar a sincronização e repetir a prévia.

**Aceite** — restaurar um lote em teste e recuperar exatamente o estado anterior. Após reaplicar e sincronizar, nenhuma duplicata resolvida reaparece. Grupos ambíguos continuam visíveis. Só então reativar a aplicação da limpeza revisada.

### P1 · PR 5 — shadcn/ui no Web e Desktop

Começar após o PR 1, em paralelo com o trabalho de dados. Usar o registro oficial solicitado, manter a identidade Upside, os temas claro e escuro e os ícones Tabler.

- [ ] Em `apps/web`, validar aliases do Vite e TypeScript, CSS e configuração existente. Consultar a CLI com `pnpm dlx shadcn@latest info`. Registrar a versão usada, verificar [blocos de sidebar](https://ui.shadcn.com/blocks/sidebar) e comparar sidebar-07 e login-04 com o projeto usando prévia e diff. Adaptar ao roteador existente sem sobrescrever autenticação ou componentes locais.
- [ ] Mapear cores, tipografia, raio e foco para variáveis semânticas em conjunto com `packages/ui-tokens`. Usar Button, Field, Input, Card, Badge, Dialog, Drawer e DropdownMenu. Preservar MoneyText, logos e cartão visual como componentes de domínio. Remover Glass legado só após migrar os consumidores.

| Tela | Entrega observável |
|---|---|
| Navegação | Início · Transações · Contas e Cartões · Planejar · Patrimônio · Relatórios · Assistente. Configurações, tema e saída no rodapé. Preservar links antigos para cartões, assinaturas, contas a pagar, orçamentos e metas. |
| Início | Saldo e espaço ativo primeiro, disponível hoje e no mês em seguida, pendências com ação de revisar e grade personalizável. Evitar competir com os valores usando efeitos de vidro. |
| Transações | Compor [Data Table](https://ui.shadcn.com/docs/components/data-table) com TanStack. Trocar offset em [transactions.list](../apps/api/src/trpc/routers/transactions.ts#L98) por cursor estável de data, criação e ID. Filtros por período, conta, origem e situação. Detalhe lateral no desktop e Drawer no celular. |
| Revisão | Ligar seleção e confirmação em lote a confirmReviewBatch. Exibir os dois registros lado a lado, diferença no total, ações Mesclar, Manter separados e Desfazer. Preservar filtros e posição ao voltar. |
| Open Finance | Configuração guiada em cinco passos. Depois, mostrar bancos, última sincronização, pendências e substituição de credenciais em Avançado. Nunca reapresentar segredos. |
| Assistente e Admin | Remover abas técnicas do chat em AiMcpPage. Mostrar provedor e mover MCP para Avançado quando autorizado. Painel separado com usuários, convites e auditoria. |

**Aceite** — capturas antes/depois em 360, 768 e 1440 px, nos dois temas. Validar teclado, foco ao fechar diálogos, contraste AA, valores negativos e longos, privacidade, carregamento, vazio e erro. Confirmar ausência de linhas repetidas entre páginas e funcionamento da barra de título do Electron.

### P1 · PR 6 — Mobile e paridade funcional

- [ ] Usar componentes nativos Expo com os mesmos tokens. Implementar Início, Transações, ação central “+”, Planejar e Assistente. Manter Contas e Cartões acessíveis pela Início. Validar Open Runde e licença, onboarding, logo e controle de senha.
- [ ] Implementar extrato agrupado por dia, filtros, identificação do banco, carrossel de cartões e indicação de assinatura paga. Validar troca Pessoal/Empresa, modo privado e retomada após perder a rede.
- [ ] Executar o [roteiro Android](ANDROID.md), testar iOS e separar o que funciona no Expo Go do que requer build nativo. Guardar capturas e resultados por plataforma.

## 3. Pendências de produto e liberação

| Bloco V2.1 | Situação e prova necessária |
|---|---|
| 1 a 5 · Finanças e conciliação | Há motores e rotas. Validar transferência, pagamento de fatura, assinatura paga, reconciliação e desfazer em extrato conhecido. WhatsApp real depende da configuração da Meta. |
| 7.4 · Prioridade original P0 | O cálculo de gasto disponível já existe. Conferir metas, fatura prevista, progresso de parcelas, atrasados, saldo realizado versus projetado e ritmo de gasto. Registrar separadamente o que faltar na API e na tela. |
| 7.4 · P1 e P2 | Manter previsão de 3/6/12 meses, patrimônio ampliado, cofrinho virtual, boletos, fechamento mensal, exportações, calculadoras e sequência de registros em fila separada. Confirmar cobertura antes de criar novas telas. |
| 8 a 11 · Visual | Exigir evidência de uso por tela no Web, Desktop e Mobile. A presença de um arquivo de componente sozinha não conclui a entrega. |

Antes da publicação, atualizar o [checklist de release](RELEASE_CHECKLIST.md) com um único procedimento de migração validado em instalação vazia e atualização de base antiga. Executar testes, typecheck, builds Web/API/Desktop, bundle Expo e fluxos integrados com PostgreSQL isolado. Anexar ao PR resultados, capturas sem dados pessoais, comparação financeira e procedimento de reversão.

**Critério de liberação** — bloquear a versão se houver acesso indevido, perda de lançamento legítimo, diferença financeira sem explicação, reaparecimento de duplicata conciliada ou falha de restauração. Publicar primeiro em um espaço de teste e acompanhar um ciclo completo de sincronização antes de ampliar.
