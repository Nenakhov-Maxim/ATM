
#!/usr/bin/env bash
set -euo pipefail

COMPOSE_PROJECT="${COMPOSE_PROJECT:-atm-smoke}"
COMPOSE_ENV="${COMPOSE_ENV:-.env.db.local}"
COMPOSE_FILE="${COMPOSE_FILE:-compose.yaml}"
COMPOSE_OVERRIDE="${COMPOSE_OVERRIDE:-compose.smoke.yaml}"

DB_USER="${DB_USER:-atm_user}"
TARGET_DB="${TARGET_DB:-atm_restore_test}"

if [[ $# -ne 1 ]]; then
    echo "Usage: $0 path/to/backup.dump" >&2
    exit 1
fi

BACKUP_FILE="$1"

if [[ ! -s "$BACKUP_FILE" ]]; then
    echo "Backup file does not exist or is empty: $BACKUP_FILE" >&2
    exit 1
fi

# Prevent accidental restoration into the application database.
if [[ "$TARGET_DB" == "atm_dev" || "$TARGET_DB" == "postgres" ||
      "$TARGET_DB" == "template0" || "$TARGET_DB" == "template1" ]]; then
    echo "Refusing to restore into protected database: $TARGET_DB" >&2
    exit 1
fi

if [[ ! "$TARGET_DB" =~ ^[a-z][a-z0-9_]*$ ]]; then
    echo "Invalid target database name: $TARGET_DB" >&2
    exit 1
fi

compose_args=(
    -p "$COMPOSE_PROJECT"
    --env-file "$COMPOSE_ENV"
    -f "$COMPOSE_FILE"
)

if [[ -n "$COMPOSE_OVERRIDE" ]]; then
    compose_args+=(-f "$COMPOSE_OVERRIDE")
fi

echo "Checking backup archive..."

docker compose "${compose_args[@]}" \
    exec -T db pg_restore --list \
    < "$BACKUP_FILE" > /dev/null

echo "Checking target database..."

exists=$(docker compose "${compose_args[@]}" \
    exec -T db \
    psql -U "$DB_USER" -d postgres -Atc \
    "SELECT 1 FROM pg_database WHERE datname = '$TARGET_DB';")

if [[ "$exists" == "1" ]]; then
    echo "Refusing to overwrite existing database: $TARGET_DB" >&2
    exit 1
fi

echo "Creating database: $TARGET_DB"

docker compose "${compose_args[@]}" \
    exec -T db \
    createdb -U "$DB_USER" -O "$DB_USER" -T template0 "$TARGET_DB"

echo "Restoring backup..."

if ! docker compose "${compose_args[@]}" \
    exec -T db \
    pg_restore \
        -U "$DB_USER" \
        -d "$TARGET_DB" \
        --no-owner \
        --no-acl \
        --exit-on-error \
        < "$BACKUP_FILE"; then
    echo "Restore failed. Inspect the new database: $TARGET_DB" >&2
    exit 1
fi

echo "Restore completed successfully into: $TARGET_DB"

