ALTER TYPE "Role" ADD VALUE 'OFICINA';

-- Los movimientos pasan a pertenecer a la organización; el busito es opcional
ALTER TABLE "Transaction" ADD COLUMN "organizationId" INTEGER, ADD COLUMN "chargeId" INTEGER,
    ADD COLUMN "review" TEXT NOT NULL DEFAULT 'PENDIENTE', ADD COLUMN "reviewNote" TEXT;
UPDATE "Transaction" t SET "organizationId" = b."organizationId" FROM "Busito" b WHERE b."id" = t."busitoId";
ALTER TABLE "Transaction" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Transaction" ALTER COLUMN "busitoId" DROP NOT NULL;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Service" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payer" TEXT NOT NULL,
    "calc" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Service_organizationId_idx" ON "Service"("organizationId");
ALTER TABLE "Service" ADD CONSTRAINT "Service_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Passenger" (
    "id" SERIAL NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "grade" TEXT,
    "contact" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Passenger_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Passenger_serviceId_idx" ON "Passenger"("serviceId");
ALTER TABLE "Passenger" ADD CONSTRAINT "Passenger_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Charge" (
    "id" SERIAL NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "passengerId" INTEGER,
    "period" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "detail" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Charge_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Charge_serviceId_period_idx" ON "Charge"("serviceId", "period");
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_passengerId_fkey"
    FOREIGN KEY ("passengerId") REFERENCES "Passenger"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_chargeId_fkey"
    FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
