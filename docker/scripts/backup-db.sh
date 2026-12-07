
#!/usr/bin/env bash
set -euo pipefail

COMPOSE_PROJECT="${COMPOSE_PROJECT:-atm}"
COMPOSE_ENV="${COMPOSE_ENV:-.env.db.local}"
COMPOSE_FILE="${COMPOSE_FILE:-compose.yaml}"
COMPOSE_OVERRIDE="${COMPOSE_OVERRIDE:-}"
BACKUP_DIR="${BACKUP_DIR:-local-backups/postgres}"

mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date +"%Y-%m-%d_%H-%M-%S")
BACKUP_FILE="$BACKUP_DIR/atm_${COMPOSE_PROJECT}_${TIMESTAMP}.dump"

if [[ -e "$BACKUP_FILE" ]]; then
    echo "Backup already exists: $BACKUP_FILE" >&2
    exit 1
fi

echo "Backing up PostgreSQL project: $COMPOSE_PROJECT"

compose_args=(
    -p "$COMPOSE_PROJECT"
    --env-file "$COMPOSE_ENV"
    -f "$COMPOSE_FILE"
)

if [[ -n "$COMPOSE_OVERRIDE" ]]; then
    compose_args+=(-f "$COMPOSE_OVERRIDE")
fi

docker compose "${compose_args[@]}" \
    exec -T db \
    pg_dump -U atm_user -d atm_dev -Fc \
    > "$BACKUP_FILE" || {
        rm -f "$BACKUP_FILE"
        echo "Backup failed!" >&2
        exit 1
    }

if [[ ! -s "$BACKUP_FILE" ]]; then
    rm -f "$BACKUP_FILE"
    echo "Backup file is empty!" >&2
    exit 1
fi

echo "Backup created: $BACKUP_FILE"
ls -lh "$BACKUP_FILE"

