#!/usr/bin/env bash
# Выкладка Переговорки на portal.devexpert.kz. Запускается на самом сервере (по SSH или раннером).
#
#   scripts/deploy-portal.sh [<sha>]     # без аргумента — origin/main
#
# Переменные (необязательные): CONFBOOK_DIR (~/confbook), CONFBOOK_SERVICE (confbook),
# CONFBOOK_HEALTH_URL (http://127.0.0.1:3050/healthz), FORCE=1 — перезапустить, даже если коммит уже выложен.
set -euo pipefail

APP_DIR="${CONFBOOK_DIR:-$HOME/confbook}"
SERVICE="${CONFBOOK_SERVICE:-confbook}"
HEALTH_URL="${CONFBOOK_HEALTH_URL:-http://127.0.0.1:3050/healthz}"
TARGET="${1:-origin/main}"

cd "$APP_DIR"

git fetch --quiet origin main
target_sha="$(git rev-parse --verify "${TARGET}^{commit}")"
previous_sha="$(git rev-parse HEAD)"

if [[ "${FORCE:-}" != "1" ]] && git merge-base --is-ancestor "$target_sha" "$previous_sha"; then
  echo "Коммит ${target_sha:0:7} уже выложен (на сервере ${previous_sha:0:7}) — ничего не делаю."
  exit 0
fi

echo "Выкладка ${previous_sha:0:7} -> ${target_sha:0:7}"
# .env и node_modules в .gitignore — reset их не трогает
git reset --hard --quiet "$target_sha"
npm ci --omit=dev --no-audit --no-fund
sudo systemctl restart "$SERVICE"

# таблицы создаются при старте — ждём, пока сервис ответит
for attempt in $(seq 1 30); do
  if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
    echo "Сервис $SERVICE отвечает (попытка $attempt): $(git rev-parse --short HEAD) — $(git log -1 --format=%s)"
    exit 0
  fi
  sleep 2
done

echo "Сервис $SERVICE не ответил на $HEALTH_URL за 60 с. Последние строки журнала:" >&2
sudo journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
echo "Откат: git -C $APP_DIR reset --hard $previous_sha && npm ci --omit=dev && sudo systemctl restart $SERVICE" >&2
exit 1
