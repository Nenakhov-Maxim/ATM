#!/usr/bin/env bash
set -Eeuo pipefail

cd "$(dirname "$0")/../.."

IMAGE_NAME="${IMAGE_NAME:-atm-app}"
ENV_FILE="${ENV_FILE:-.env.docker.local}"

if [[ -n "$(git status --porcelain)" ]]; then
    echo "ERROR: Git working tree is not clean"
    exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
    echo "ERROR: Environment file not found: $ENV_FILE"
    exit 1
fi

GIT_SHA="$(git rev-parse --short=12 HEAD)"
IMAGE="${IMAGE_NAME}:git-${GIT_SHA}"

echo "Building ${IMAGE}"

docker build \
    --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" \
    --tag "$IMAGE" \
    .

echo "Checking container user..."

USER_ID="$(docker run --rm --entrypoint id "$IMAGE" -u)"

if [[ "$USER_ID" != "10001" ]]; then
    echo "ERROR: Expected UID 10001, got $USER_ID"
    exit 1
fi

echo "Checking Django..."

docker run --rm \
    --env-file "$ENV_FILE" \
    --entrypoint python \
    "$IMAGE" manage.py check

echo "Checking ASGI..."

docker run --rm \
    --env-file "$ENV_FILE" \
    -e ENABLE_VIDEO_WS=False \
    --entrypoint python \
    "$IMAGE" \
    -c "from app.asgi import application; print('ASGI OK')"

echo
echo "Build successful!"
echo "Image: $IMAGE"

docker image inspect "$IMAGE" \
    --format 'Image ID: {{.Id}}'
