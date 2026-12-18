#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Uso: $0 <caminho-do-arquivo.dump> [banco_alvo]" >&2
  exit 1
fi

DUMP_FILE="$1"
TARGET_DB="${2:-chegar_na_palavra}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-chegar-postgres-prod}"
PG_USER="${POSTGRES_USER:-chegar}"

if [ ! -f "$DUMP_FILE" ]; then
  echo "ERRO: arquivo não encontrado: $DUMP_FILE" >&2
  exit 1
fi

echo "[$(date -Iseconds)] Verificando integridade de $DUMP_FILE..."
docker exec -i "$CONTAINER_NAME" pg_restore --list < "$DUMP_FILE" >/dev/null

echo "[$(date -Iseconds)] Restaurando em $TARGET_DB..."
docker exec -i "$CONTAINER_NAME" pg_restore -U "$PG_USER" -d "$TARGET_DB" --clean --if-exists --no-owner < "$DUMP_FILE"
echo "[$(date -Iseconds)] Restauração concluída em $TARGET_DB."
