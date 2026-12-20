# Upside V2.2 · Implementação e validação local

**Estado da versão** — Em desenvolvimento. Sem publicação, migração de banco real ou exclusão de histórico. Os números abaixo identificam as etapas do [plano](PLANO_CORRECAO_UPSIDE_V2_2.md).

| Etapa | O que mudou | Evidência local |
|---|---|---|
| 1 · Contenção | Início com um resumo e uma revisão. Remoção automática por descrição, data e valor bloqueada. | Chrome e teste que preserva dois Pix distintos de mesmo valor. |
| 2 · Segurança | Permissões no servidor, suspensão, convites e limite em transação, troca de senha e MFA de administrador vinculado à sessão. Restrições em MCP e credenciais. | Disputa pela última vaga, autenticação com segundo fator, redirecionamento de usuário comum e abertura do painel pelo admin verificado. |
| 3 · Prevenção | Sincronização Pluggy serializada por espaço, revisão de reconexões suspeitas, controle de repetição em importação e webhooks. | Sincronizações simultâneas, repetição de CSV, paginação, eventos Pluggy em dois espaços e entregas concorrentes de WhatsApp com dados sintéticos. |
| 4 · Histórico | Revisão por par, separação, arquivamento e desfazer pelo proprietário. | PostgreSQL 17 com pgvector em Docker e PGlite. Conferidos concorrência, vínculos de lançamentos, saldos históricos, desfazer e nova sincronização simulada. |
| 5 · Web e Desktop | shadcn/ui do registro oficial, CLI 4.24.1 na integração inicial. Tabs, Card, Badge, Button, Dialog e DropdownMenu no fluxo de revisão. Corrigidos cortes em Contas e Admin e rotas locais no Desktop. | 84 combinações no Chrome e barra de título em janela Electron com perfil temporário. |
| 6 · Mobile | Open Runde com licença, áreas seguras, orientação para a primeira conta, carrossel de cartões, modo privado e sinalização de assinatura paga. | Expo Go 58 em emulador Android API 37. Exportações Android e iOS. |

## Recuperar o histórico

1. Faça backup e teste a restauração em outra base. Confira totais e preserve o extrato de referência. Na atualização de uma base V2.1 compatível, execute a [migração 0003](../packages/db/migrations/0003_recovery.sql) antes da nova API. Ela cria o diário e sua política de acesso. Sem a tabela, a sincronização não pode validar contas já arquivadas.
2. Como proprietário, abra **Transações → Opções → Revisar duplicatas** ou **Configurações → Open Finance → Analisar possíveis duplicatas**. Selecione uma conta Pluggy ou compare duas. Inverta a ordem para manter a conta certa. Se houver conexão antiga ativa, desconecte mantendo os dados. Não exclua o item no provedor.
3. Confira os saldos, a moeda e os vínculos. Marque só as cópias comprovadas no extrato. Na comparação entre contas, mesclar sem marcar lançamentos ainda arquiva a conta antiga e transfere seus registros ativos. O saldo mantido não recebe a soma do saldo antigo. Em datas sobrepostas, o saldo anterior permanece no arquivo da conta antiga.
4. O servidor serializa a operação com a sincronização e recalcula a prévia. Valores, datas e descrições semelhantes apenas sugerem pares. Lançamentos manuais e operações vinculadas a parcelas, assinaturas ou transferências não são sugeridos para arquivamento. Conflitos de faturas, perfis de cartão, regras e posições podem impedir a operação. Revise os registros na origem.
5. Confira os totais depois da operação e após nova sincronização. Em **Decisões anteriores**, use **Desfazer** para reverter o lote. Desfaça primeiro as alterações mais recentes que dependem dele. Se houver edições posteriores nos registros afetados, a reversão pode ser bloqueada para evitar sobrescrita. Nesse caso, compare com a cópia isolada. Não remova o diário na reversão de versão.

O fluxo cobre histórico Pluggy disponível. Não recupera linhas fisicamente apagadas antes da V2.2 nem tenta deduzir automaticamente quais Pix eram legítimos. A base real do usuário não foi consultada nem modificada.

## Evidências da rodada local

- **Dados** — Backup e restauração com pg_dump e pg_restore. A migração foi ensaiada em cópia do esquema sem a tabela nova. A comparação por espaço, conta, mês e moeda e a conferência de saldos não mostraram diferenças. Uma função de banco sem privilégios administrativos só leu o diário do espaço selecionado. A escrita em outro espaço foi recusada.
- **Concorrência** — Duas solicitações para o mesmo lote produziram uma aplicação. O desfazer restaurou as linhas financeiras verificadas. Duas renovações com a mesma data esperada criaram um pagamento. Clientes atualizados enviam essa data.
- **Chrome** — 14 cenários × 3 larguras (360, 768, 1440 px) × 2 temas. Verificados acesso administrativo, login, Início, Transações, Configurações, Contas, Assistente, Cartões, Calendário, Orçamentos, Assinaturas, Investimentos e Relatórios. Sem transbordamento horizontal da página. Mesclagem e desfazer passaram nas seis combinações. Dados fictícios com a API local interceptada pelo Playwright. [Comparação clara](evidencias-v22/recoverylight360.png) · [Comparação escura](evidencias-v22/recoverydark1440.png) · [Contas](evidencias-v22/weblight360accounts.png) · [Admin](evidencias-v22/webdark360panel.png)
- **Android** — Login, primeira conta, privacidade, alternância Pessoal/Empresa, cartões, cinco ações da barra inferior e despesa de R$ 15,35. A retirada temporária do redirecionamento ADB interrompeu a API. Ao restaurar, o extrato exibiu um novo lançamento sem reiniciar. [Início](evidencias-v22/android-final.png) · [Extrato](evidencias-v22/android-ledger.png)
- **Electron** — Execução local da [tela de entrada](evidencias-v22/desktop.png) com assets relativos, logo e controles maximizar, restaurar, minimizar e fechar. Electron instalado em pasta temporária. Ainda falta testar o instalador e autenticação completa em ambiente distribuído.

## Como repetir a validação

1. Em checkout limpo, instalar com `pnpm install --frozen-lockfile`. A instalação local no Windows precisou de recuperação de pacotes após erro de arquivo ausente. Ainda falta confirmar a instalação limpa.
2. Na raiz, executar `node node_modules/vitest/vitest.mjs run packages apps`. Foram aprovados 94 testes em 18 arquivos. O [teste integrado](../apps/api/test/financial-flows.test.mjs) usa PGlite por padrão. Para o modo Docker, crie um PostgreSQL descartável com pgvector em 127.0.0.1 na porta 55482, banco vazio `v22_rehearsal`, extensão vector habilitada e credenciais de teste definidas no arquivo. Defina `V22_DOCKER_TEST=1` apenas para esse teste. Ele cria o esquema e requer um banco novo por execução.
3. Repetir TypeScript em API, Web, Desktop, Mobile e Worker, builds de API, Web e Desktop e exportação Expo Android e iOS. Passaram localmente. O Vite alerta sobre o bloco principal de aproximadamente 1,24 MB.
4. Repetir manualmente os cenários das capturas. A automação visual temporária não faz parte da suíte permanente.

## Antes de liberar

- [ ] Validar segredos de produção, cookies, origens e proxy. Testar recuperação de MFA, vencimento após 8 horas, suspensão, convite em login social e isolamento entre espaços com o papel real da aplicação.
- [ ] Comparar o esquema implantado com a V2.1, incluindo o índice parcial de IDs externos. Ensaiar a atualização com cópia controlada e conciliar faturas, transferências, parcelas, assinaturas e investimentos com extrato de referência.
- [ ] Homologar assinaturas dos provedores, interrupção durante processamento e retomada de eventos pendentes. Conferir um ciclo real de sincronização, incluindo o agendador do Worker. A contagem de conexões vencidas não comprova execução automática.
- [ ] Conferir os fluxos financeiros da seção 3 do plano com extrato de referência. Completar a validação nativa e visual antes de ampliar a distribuição.
