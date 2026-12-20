# Upside — Checklist de Testes, Expo Go & Publicação Privada (iOS, Android, Desktop e Homelab)

## 1. Testando o App Mobile no Celular via Expo Go (QR Code)
O app mobile está preparado para rodar diretamente no **Expo Go** sem precisar compilar nativamente:
1. Suba a API no seu PC ou Homelab (`pnpm --filter @upside/api dev` na porta `3001`).
2. Se estiver na mesma rede Wi-Fi, o Expo detecta automaticamente o IP local do seu PC. Para testar via Cloudflare Tunnel ou IP específico, defina em `apps/mobile/.env`:
   ```env
   EXPO_PUBLIC_API_URL=https://api.seudominio.com
   ```
3. Inicie o Metro Bundler:
   ```powershell
   pnpm --filter @upside/mobile dev
   ```
4. Escaneie o QR Code com o app **Expo Go** no iPhone (Câmera) ou Android (Expo Go).
5. Recursos nativos de WidgetKit/App Groups degradam automaticamente de forma segura no Expo Go.

---

## 2. Configurando E-mails com Resend
1. Crie uma API Key em [resend.com/api-keys](https://resend.com/api-keys) e verifique seu domínio (ou use `onboarding@resend.dev` em testes).
2. Configure no `.env`:
   ```env
   RESEND_API_KEY=re_xxxxxxxxxxxxxxxx
   EMAIL_FROM="Upside <no-reply@seudominio.com>"
   ```
3. Em **Configurações → Perfil & Preferências**, clique em **Enviar e-mail de teste** para validar a entrega.
4. O Resend envia automaticamente:
   - Verificação de e-mail e redefinição de senha (Better Auth)
   - Links de convite privado (`invites.create`)
   - Resumo semanal automático pelo Worker (`weekly-email-digest`)

---

## 3. Publicação Privada na Apple App Store (Unlisted App + TestFlight)
1. **Requisitos obrigatórios da Apple já incluídos no app**:
   - Política de Privacidade pública em `https://app.seudominio.com/privacy`
   - Termos de Uso públicos em `https://app.seudominio.com/terms`
   - Exclusão de conta dentro do app (**Configurações → Zona de perigo**)
   - Exportação de dados LGPD em JSON (**Configurações → Exportar meus dados**)
   - Conta demo para o revisor da Apple: execute `pnpm db:seed:demo` e crie a senha dessa conta no cadastro ou via Better Auth.
2. **Build iOS com EAS (não requer Mac local)**:
   ```powershell
   cd apps/mobile
   eas login
   eas build --platform ios --profile production
   eas submit --platform ios
   ```
3. **Distribuição Unlisted (Privada só com link)**:
   - Após aprovação na App Store Connect, abra o formulário oficial da Apple de **Unlisted App Distribution**.
   - Quando aprovado, o app sai da busca pública da App Store e só pode ser instalado por quem receber o link direto da Apple.

---

## 4. Android (Google Play Internal Track / APK)
```powershell
cd apps/mobile
eas build --platform android --profile preview   # Gera APK direto para instalar no celular
eas build --platform android --profile production # Gera AAB para Google Play Internal Testing
```

---

## 5. Desktop (Electron — Windows / macOS / Linux)
- A janela Desktop usa barra de título customizada (`frame: false`) na cor exata do tema ativo com botões Tabler Icons (minimizar, maximizar/restaurar, fechar).
- Para compilar:
  ```powershell
  pnpm --filter @upside/web build
  pnpm --filter @upside/desktop build
  ```

---

## 6. Homelab Ubuntu + Cloudflare Tunnel + RTX 5060 Ti
1. Copie `.env.example` para `.env` e preencha `BETTER_AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `RESEND_API_KEY`, `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `PLUGGY_WEBHOOK_SECRET`, `APP_URL`, `API_URL`.
2. Em uma atualização, pare API, Worker e Web durante a manutenção. Inicie primeiro os serviços de infraestrutura.
   ```bash
   docker compose -f infra/docker-compose.homelab.yml up -d postgres redis rustfs
   ```
3. Valide o backup em outra base antes de atualizar. Para V2.1 compatível, pause as gravações e aplique a migração antes de iniciar a API V2.2. Na primeira instalação, provisione antes o esquema completo com pgvector. Não use db:push para substituir a migração de uma base existente. Confira o [roteiro V2.2](UPSIDE_V2_2_VALIDACAO.md).
   ```bash
   set -e
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f packages/db/migrations/0003_recovery.sql
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f packages/db/src/rls.sql
   docker compose -f infra/docker-compose.homelab.yml up -d --build api worker web
   ```
4. Aponte seu Cloudflare Tunnel para `web:80` e `api:3001`.
