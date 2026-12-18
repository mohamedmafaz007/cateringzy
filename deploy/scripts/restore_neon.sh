#!/usr/bin/env bash
set -euo pipefail

# Automated Neon PostgreSQL Restore Script
# Usage: DIRECT_URL="postgresql://..." ./restore_neon.sh ./backups/cateringzy_neon_xxx.dump

if [ -z "${DIRECT_URL:-}" ]; then
  echo "ERROR: DIRECT_URL environment variable is required."
  exit 1
fi

BACKUP_FILE="${1:-}"
if [ -z "${BACKUP_FILE}" ] || [ ! -f "${BACKUP_FILE}" ]; then
  echo "Usage: DIRECT_URL=... $0 <path-to-dump-file>"
  exit 1
fi

echo "Restoring ${BACKUP_FILE} into target PostgreSQL database..."
pg_restore --clean --if-exists --no-owner --no-acl --dbname="${DIRECT_URL}" "${BACKUP_FILE}"
echo "Database restore completed successfully."

