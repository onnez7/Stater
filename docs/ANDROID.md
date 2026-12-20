# Guia Android Studio & Testes — Upside Mobile (Expo)

Este guia descreve como rodar e testar o **Upside** no emulador Android (Android Studio) ou em dispositivo físico, com ou sem Expo Go.

---

## 1. Pré-requisitos no Windows / macOS / Linux

1. **Android Studio** instalado com **Android SDK Platform (API 35 ou superior)** e **Android SDK Platform-Tools** (`adb`).
2. **Java JDK 17** (`JAVA_HOME`).
3. Variáveis de ambiente configuradas:
   - **Windows (PowerShell)**:
     ```powershell
     $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
     $env:JAVA_HOME    = "C:\Program Files\Android\Android Studio\jbr"
     $env:PATH         = "$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\emulator;$env:PATH"
     ```
   - **macOS / Linux**:
     ```bash
     export ANDROID_HOME="$HOME/Library/Android/sdk" # ou $HOME/Android/Sdk no Linux
     export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
     ```
4. Crie um **AVD** no Device Manager do Android Studio:
   - Dispositivo recomendado: **Pixel 8 / Pixel 9** com imagem **Google Play API 35 (x86_64 ou arm64-v8a)**.

---

## 2. Configurando a URL da API (`EXPO_PUBLIC_API_URL`)

> **Regra de segurança:** No app mobile fica **apenas** `EXPO_PUBLIC_API_URL`. **Nunca** coloque chaves da Pluggy, IA, WhatsApp ou Resend em variáveis `EXPO_PUBLIC_*`.

Escolha uma das 3 formas de o emulador alcançar a API:

1. **API local no mesmo PC (emulador Android)**:
   ```env
   EXPO_PUBLIC_API_URL=http://10.0.2.2:3001
   ```
   *(No emulador Android, `10.0.2.2` aponta para o `localhost` da máquina host.)*
2. **Usando `adb reverse` (emulador ou cabo USB)**:
   ```bash
   adb reverse tcp:3001 tcp:3001
   ```
   E use `EXPO_PUBLIC_API_URL=http://localhost:3001`.
3. **Via Cloudflare Tunnel (homelab / dispositivo físico em qualquer rede)**:
   ```env
   EXPO_PUBLIC_API_URL=https://api.seu-dominio.com
   ```

---

## 3. Rodando o App

### Opção A — Expo Go (mais rápido para iterar)
```bash
pnpm --filter @upside/mobile dev
```
Pressione `a` para abrir no emulador Android ou escaneie o QR Code no Expo Go.
*(O app detecta automaticamente `Constants.appOwnership === 'expo'` para desativar recursos nativos exclusivos de dev build como App Groups e WidgetKit.)*

### Opção B — Dev Build nativo (`expo run:android`)
```bash
cd apps/mobile
npx expo run:android
```

---

## 4. Checklist de Validação no Emulador Android

- [ ] **Login & Senha**: testar botão de olho (`Mostrar senha` / `Ocultar senha`), login com conta comum e erro claro para credenciais inválidas.
- [ ] **Temas**: alternar **Escuro (`#0A0A0C`)** e **Claro (`#F5F5F7`)** e confirmar contraste AA em textos, valores e cards (vidro usa Nível C sólido no Android para máxima fluidez).
- [ ] **Troca de Perfil (Espaço)**: alternar entre `Pessoal` e `Empresa` e confirmar que contas, Open Finance e saldos mudam de escopo.
- [ ] **Cartões**: visualizar carrossel de cartões, limite usado/disponível e fatura.
- [ ] **Assistente**: enviar uma pergunta e confirmar resposta + selo de provedor.
- [ ] **WhatsApp**: gerar código de 6 dígitos em Configurações → WhatsApp.
