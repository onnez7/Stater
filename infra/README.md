# Infraestrutura do Homelab Ubuntu (Stater)

## 1. Desenvolvimento local (Windows / Mac / Linux)

Suba apenas PostgreSQL (`pgvector`), Redis e RustFS (armazenamento S3 compatível) localmente:

```bash
cp .env.example .env
docker compose -f infra/docker-compose.dev.yml up -d
pnpm db:push
```

Para aplicar o script idempotente de `pgvector` e Row-Level Security (`packages/db/src/rls.sql`):

```bash
psql "$DATABASE_URL" -f packages/db/src/rls.sql
```

---

## 2. Homelab Ubuntu (produção)

Hardware-alvo: i5 12ª geração · RTX 5060 Ti 16 GB · 32 GB RAM · SSD 4 TB · 4 HDs 8 TB.

### Discos recomendados
- **SSD 4 TB** (`/srv/ssd/stater`): Postgres, Redis e modelos Ollama (rápido e silencioso).
- **4 HDs 8 TB** (`/tank/stater`): Pool **ZFS**:
  - `RAIDZ1` (~24 TB úteis, tolera perda de 1 disco) **ou**
  - `2x mirror` (~16 TB úteis, melhor IOPS e reconstrução mais rápida).
  - Limite o `zfs_arc_max` a ~8 GB para sobrar memória para Postgres e containers.

### Subir a stack no Ubuntu

Crie a pasta do S3 com o UID/GID `10001` usado pelo container do RustFS:

```bash
sudo mkdir -p /tank/stater/s3
sudo chown -R 10001:10001 /tank/stater/s3
```

```bash
cp infra/.env.example infra/.env
# Edite infra/.env com senhas, chaves e CLOUDFLARE_TUNNEL_TOKEN

docker compose -f infra/docker-compose.prod.yml --env-file infra/.env --profile ai --profile tunnel up -d --build
```

### Rotas no Cloudflare Tunnel (Zero Trust)
Aponte os subdomínios diretamente para os containers da rede `stater_internal`:
- `app.seudominio.com` → `http://web:80`
- `api.seudominio.com` → `http://api:3001`
- `mcp.seudominio.com` → `http://api:3001` (na Fase 5)

> Não coloque Cloudflare Access na frente de `api.seudominio.com`, pois isso bloqueia o app mobile e os webhooks da Pluggy. Use Cloudflare Access apenas se expuser painéis internos (Grafana, RustFS Console).

### GPU NVIDIA (Ollama na Fase 5)
Instale o `nvidia-container-toolkit` no Ubuntu para o serviço `ollama` enxergar a RTX 5060 Ti 16 GB.
