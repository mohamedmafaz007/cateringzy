#!/usr/bin/env bash
set -euo pipefail

# Automated Neon PostgreSQL Backup Script
# Usage: DIRECT_URL="postgresql://..." ./backup_neon.sh

if [ -z "${DIRECT_URL:-}" ]; then
  echo "ERROR: DIRECT_URL environment variable is required (use Neon non-pooled connection string)."
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/cateringzy_neon_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

echo "Creating compressed PostgreSQL backup from Neon DB..."
pg_dump "${DIRECT_URL}" --format=custom --no-owner --no-acl --file="${BACKUP_FILE}"

echo "Verifying archive integrity..."
pg_restore --list "${BACKUP_FILE}" > /dev/null

echo "Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -name "cateringzy_neon_*.dump" -type f -mtime +"${RETENTION_DAYS}" -delete

echo "Backup completed successfully: ${BACKUP_FILE}"

