#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

docker compose -p catraca up -d --build --wait

for i in $(seq 1 30); do
  if curl -sf http://localhost:3000/health >/dev/null 2>&1; then
    echo "Catraca pronto em http://localhost:3000"
    exit 0
  fi
  sleep 1
done

echo "Erro: Catraca não respondeu em http://localhost:3000/health" >&2
docker compose -p catraca logs --tail=50 >&2
exit 1
