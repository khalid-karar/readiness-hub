#!/usr/bin/env bash
# Manual backup to a local file (the worker already uploads nightly to the backups bucket).
set -euo pipefail
cd /opt/readiness-hub
out="${1:-/opt/readiness-hub/backups/manual-$(date +%F-%H%M).dump}"
mkdir -p "$(dirname "$out")"
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U rh --format=custom --no-owner rh > "$out"
echo "wrote $out"
