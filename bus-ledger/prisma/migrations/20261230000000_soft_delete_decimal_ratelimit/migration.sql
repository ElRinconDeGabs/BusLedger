ALTER TABLE "User"   ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "Busito" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Dinero exacto: redondea a 2 decimales lo que hoy está en punto flotante
ALTER TABLE "Transaction" ALTER COLUMN "amount" TYPE DECIMAL(12,2) USING round("amount"::numeric, 2);

CREATE TABLE "RateLimit" (
    "key"     TEXT NOT NULL,
    "count"   INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);
