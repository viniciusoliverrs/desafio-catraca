#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -d node_modules ]; then
  npm ci
fi

echo "==> Typecheck"
npm run typecheck

echo "==> Lint"
npm run lint

TEST_CONTAINER="catraca-test-db-$$"

cleanup() {
  docker rm -f "$TEST_CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "==> Subindo banco PostgreSQL isolado para testes"
docker run -d --rm \
  --name "$TEST_CONTAINER" \
  -e POSTGRES_USER=catraca \
  -e POSTGRES_PASSWORD=catraca \
  -e POSTGRES_DB=catraca_test \
  -p 127.0.0.1::5432 \
  postgres:16-alpine >/dev/null

TEST_PORT="$(docker port "$TEST_CONTAINER" 5432/tcp | head -n1 | awk -F: '{print $NF}')"

for i in $(seq 1 30); do
  if docker exec "$TEST_CONTAINER" pg_isready -U catraca -d catraca_test >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "==> Executando testes automatizados"
DATABASE_URL="postgres://catraca:catraca@127.0.0.1:${TEST_PORT}/catraca_test" \
PARTNER_API_KEY="catraca-partner-key-2026" \
GATEWAY_FAST_MIN_MS=30 \
GATEWAY_FAST_MAX_MS=60 \
GATEWAY_SLOW_MIN_MS=350 \
GATEWAY_SLOW_MAX_MS=450 \
npm test

echo "==> Build TypeScript"
npm run build

echo "Todos os gates passaram."
