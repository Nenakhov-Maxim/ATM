#!/usr/bin/env bash
set -Eeuo pipefail

cd "$(dirname "$0")/../.."

IMAGE_NAME="${IMAGE_NAME:-atm-app}"
RELEASE_DIR="${RELEASE_DIR:-local-releases}"

if [[ -n "$(git status --porcelain)" ]]; then
    echo "ERROR: Git working tree is not clean"
    exit 1
fi

GIT_SHA="$(git rev-parse --short=12 HEAD)"
FULL_SHA="$(git rev-parse HEAD)"

IMAGE="${IMAGE_NAME}:git-${GIT_SHA}"

ARCHIVE="${RELEASE_DIR}/${IMAGE_NAME}-git-${GIT_SHA}.tar.gz"

echo "Checking image: $IMAGE"

docker image inspect "$IMAGE" > /dev/null

IMAGE_REVISION="$(
    docker image inspect "$IMAGE" \
      --format '{{index .Config.Labels "org.opencontainers.image.revision"}}'
)"

if [[ "$IMAGE_REVISION" != "$FULL_SHA" ]]; then
    echo "ERROR: Image revision does not match Git HEAD"
    exit 1
fi

mkdir -p "$RELEASE_DIR"

if [[ -e "$ARCHIVE" ]]; then
    echo "ERROR: Archive already exists: $ARCHIVE"
    exit 1
fi

echo "Exporting image..."

docker save "$IMAGE" | gzip > "${ARCHIVE}.tmp"

mv "${ARCHIVE}.tmp" "$ARCHIVE"

sha256sum "$ARCHIVE" > "${ARCHIVE}.sha256"

echo
echo "Release exported successfully!"
echo "Image: $IMAGE"
echo "Archive: $ARCHIVE"

ls -lh "$ARCHIVE" "${ARCHIVE}.sha256"
