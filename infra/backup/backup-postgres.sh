#!/usr/bin/env bash
set -euo pipefail

# Uso:
#   source infra/.env
#   ./infra/backup/backup-postgres.sh

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
DUMP_DIR="${HDD_POOL_PATH:-/tank/stater}/backups/dumps"
mkdir -p "$DUMP_DIR"

DUMP_FILE="$DUMP_DIR/stater_${TIMESTAMP}.sql.gz"

echo "[backup] Gerando dump de PostgreSQL..."
docker exec stater-postgres pg_dump -U "${POSTGRES_USER:-stater}" "${POSTGRES_DB:-stater}" | gzip > "$DUMP_FILE"

if command -v restic >/dev/null 2>&1 && [[ -n "${RESTIC_REPOSITORY:-}" ]]; then
  echo "[backup] Enviando snapshot criptografado via restic..."
  restic backup "$DUMP_FILE"
  restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
fi

# Limpa dumps locais com mais de 7 dias (os antigos ficam no restic)
find "$DUMP_DIR" -name "stater_*.sql.gz" -mtime +7 -delete
echo "[backup] Concluido: $DUMP_FILE"
