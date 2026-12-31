# BusLedger

Control de ingresos y gastos para transporte colegial. Next.js 16, Prisma 7, PostgreSQL.

## Instalación

1. `npm install`
2. Copia `.env.example` a `.env` y completa `DATABASE_URL` y `JWT_SECRET` (cadena larga y aleatoria).
3. Crea las tablas: `node_modules/.bin/prisma migrate deploy`.
4. `npm run dev` y abre http://localhost:3000. El registro público está cerrado; para crear una organización nueva, pon `ALLOW_REGISTRATION=true` y usa `/register`.

## Roles

- **Admin:** ve toda la organización, gestiona usuarios y asigna busitos.
- **Usuario:** ve y registra solo lo de sus busitos.

Borrar usuarios o busitos es una baja lógica: el historial de dinero se conserva.

## Despliegue (Vercel)

Directorio raíz `bus-ledger`, variables `DATABASE_URL` y `JWT_SECRET`. Antes de desplegar una versión con migraciones, respalda la base y corre `prisma migrate deploy`.
