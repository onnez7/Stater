# Upside V2.2 · Implementação e validação local

**Estado da versão** — Em desenvolvimento. Sem publicação, migração de banco real ou exclusão de histórico. Os números abaixo identificam as etapas do [plano](PLANO_CORRECAO_UPSIDE_V2_2.md).

| Etapa | O que mudou | Evidência local |
|---|---|---|
| 1 · Contenção | Início com um resumo e uma revisão. Remoção automática por descrição, data e valor bloqueada. | Chrome e teste que preserva dois Pix distintos de mesmo valor. |
| 2 · Segurança | Permissões no servidor, suspensão, convites e limite em transação, troca de senha e MFA de administrador vinculado à sessão. Restrições em MCP e credenciais. | Disputa pela última vaga, autenticação com segundo fator, redirecionamento de usuário comum e abertura do painel pelo admin verificado. |
| 3 · Prevenção | Sincronização Pluggy serializada por espaço, revisão de reconexões suspeitas, controle de repetição em importação e webhooks. | Sincronizações simultâneas, repetição de CSV, paginação, eventos Pluggy em dois espaços e entregas concorrentes de WhatsApp com dados sintéticos. |
| 4 · Histórico | Prévia de candidatos e opção de manter contas separadas. Aplicação destrutiva bloqueada. | Recusa de limpeza insegura. Mesclagem reversível ainda pendente. |
| 5 · Web e Desktop | Componentes do registro oficial shadcn/ui com CLI 4.24.1, adaptados aos temas, ícones e roteador do Upside. Sidebar, login, tabela com cursor, detalhe responsivo, revisão em lote, Open Finance e Assistente. | Build Web e Desktop. Chrome na interface Web. Falta validar a janela nativa e a comparação de pares com desfazer. |
| 6 · Mobile | Cinco abas, criação de lançamento, planejamento, assistente, login e lista de transações em componentes nativos. | Exportação Expo Android e iOS. Falta validar em aparelhos, incluindo teclado, privacidade, onboarding e retomada de rede. |

## Como repetir a validação

1. Em checkout limpo, instalar com `pnpm install --frozen-lockfile`. A instalação local no Windows precisou de recuperação de pacotes após erro de arquivo ausente. Ainda falta confirmar a instalação limpa.
2. Na raiz, executar `node node_modules/vitest/vitest.mjs run packages apps`. Resultado local de 94 testes aprovados em 18 arquivos. O [teste integrado](../apps/api/test/financial-flows.test.mjs) usa PGlite em memória com esquema gerado, colunas vetoriais substituídas por texto e provedores simulados. Repetir com PostgreSQL e conexões independentes para validar concorrência, migrações, extensões e RLS.
3. Repetir a checagem TypeScript de API, Web, Desktop, Mobile e Worker, os builds de API, Web e Desktop e as exportações Expo. Todos passaram localmente. Investigar o aviso do Vite sobre o bloco de aproximadamente 1,23 MB.
4. Repetir no Chrome com dados fictícios e conferir ausência de rolagem horizontal, temas, textos e permissões. A verificação pontual com Playwright cobriu 18 combinações. O script temporário ficou fora da suíte.

| Largura | Páginas ou cenários |
|---|---|
| 360 px | Login, Início, Transações, Cartões, Assinaturas, Relatórios, Contas a pagar, Investimentos, Orçamentos, Assistente e Configurações |
| 768 px | Transações e Configurações |
| 1440 px | Admin com usuário comum, painel com admin verificado, Transações, Assistente e Contas |

## Antes de liberar

- [ ] Validar segredos de produção, cookies, origens e proxy. Testar recuperação de MFA, vencimento após 8 horas, suspensão, convite em login social e isolamento entre espaços com o papel real da aplicação.
- [ ] Ensaiar instalação vazia e atualização de cópia antiga. Verificar o índice parcial de transações externas da migração 0002 e atualizar o [checklist](RELEASE_CHECKLIST.md) com o procedimento comprovado.
- [ ] Restaurar backup em ambiente isolado. Comparar vínculos e totais por espaço, conta, mês e moeda. Implementar prévia com impacto, aprovação por par, arquivamento reversível e desfazer. Bloquear qualquer lote com divergência. Repetir a sincronização após restaurar e após reaplicar.
- [ ] Homologar assinaturas dos provedores, interrupção durante processamento e retomada de eventos pendentes. Conferir um ciclo real de sincronização, incluindo o agendador do Worker. A contagem de conexões vencidas não comprova execução automática.
- [ ] Conferir os fluxos financeiros da seção 3 do plano com extrato de referência. Completar a validação nativa e visual antes de ampliar a distribuição.
