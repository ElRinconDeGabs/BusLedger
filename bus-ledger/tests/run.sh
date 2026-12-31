#!/usr/bin/env bash
# Pruebas con base y servidor desechables. Requiere `npm run build` antes. Nunca usa la base de .env.
set -u
cd "$(dirname "$0")/.."
node --test tests/report.test.mjs || exit 1
export DATABASE_URL="$(node_modules/.bin/prisma dev --detach --name busledger-e2e 2>&1 | grep -o 'postgres://[^ ]*' | tail -1)"
export JWT_SECRET="solo-pruebas-locales" ALLOW_REGISTRATION=true
case "$DATABASE_URL" in postgres://*@localhost:*) echo "base local";; *) echo "La base no es local: aborto"; exit 1;; esac
node_modules/.bin/prisma migrate deploy >/dev/null || exit 1
mkdir -p tests/evidencia
node_modules/.bin/next start -p 3112 > tests/evidencia/servidor.log 2>&1 & PID=$!
for _ in $(seq 1 60); do curl -s -o /dev/null http://localhost:3112/login && break; sleep 1; done
node tests/e2e.mjs; STATUS=$?
kill $PID
node_modules/.bin/prisma dev stop busledger-e2e >/dev/null 2>&1
node_modules/.bin/prisma dev rm busledger-e2e >/dev/null 2>&1
exit $STATUS
