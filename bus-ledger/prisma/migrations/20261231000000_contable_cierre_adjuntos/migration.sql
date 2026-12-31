ALTER TYPE "Role" ADD VALUE 'CONTABLE';

ALTER TABLE "Organization" ADD COLUMN "closedThrough" TIMESTAMP(3);

CREATE TABLE "Attachment" (
    "id" SERIAL NOT NULL,
    "transactionId" INTEGER NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Attachment_transactionId_idx" ON "Attachment"("transactionId");
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_transactionId_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Nada se borra: los movimientos se anulan y la base impide borrarlos en cascada
ALTER TABLE "Transaction" ADD COLUMN "voidedAt" TIMESTAMP(3), ADD COLUMN "voidReason" TEXT, ADD COLUMN "voidedById" INTEGER;
ALTER TABLE "Transaction" DROP CONSTRAINT "Transaction_busitoId_fkey";
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_busitoId_fkey"
    FOREIGN KEY ("busitoId") REFERENCES "Busito"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
