#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/chegar-na-palavra}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-chegar-postgres-prod}"
PG_USER="${POSTGRES_USER:-chegar}"
PG_DB="${POSTGRES_DB:-chegar_na_palavra}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

mkdir -p "$BACKUP_DIR"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/${PG_DB}_${TIMESTAMP}.dump"

echo "[$(date -Iseconds)] Iniciando backup de ${PG_DB}..."

if docker exec "$CONTAINER_NAME" pg_dump -U "$PG_USER" -d "$PG_DB" -Fc > "$OUT_FILE"; then
  if docker exec -i "$CONTAINER_NAME" pg_restore --list < "$OUT_FILE" >/dev/null 2>&1; then
    SIZE_BYTES="$(wc -c < "$OUT_FILE")"
    echo "[$(date -Iseconds)] Backup concluído e verificado: ${OUT_FILE} (${SIZE_BYTES} bytes)"
  else
    echo "[$(date -Iseconds)] ERRO: falha na verificação de integridade do dump ${OUT_FILE}" >&2
    rm -f "$OUT_FILE"
    exit 1
  fi
else
  echo "[$(date -Iseconds)] ERRO: falha ao executar pg_dump" >&2
  rm -f "$OUT_FILE"
  exit 1
fi

find "$BACKUP_DIR" -name "${PG_DB}_*.dump" -type f -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -Iseconds)] Retenção aplicada (${RETENTION_DAYS} dias)."
