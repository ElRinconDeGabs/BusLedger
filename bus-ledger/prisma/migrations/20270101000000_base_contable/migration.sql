ALTER TABLE "Transaction" ADD COLUMN "vendor" TEXT, ADD COLUMN "invoiceNumber" TEXT, ADD COLUMN "deductible" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "TransactionLog" (
    "id" SERIAL NOT NULL,
    "transactionId" INTEGER NOT NULL,
    "userName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TransactionLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TransactionLog_transactionId_idx" ON "TransactionLog"("transactionId");
ALTER TABLE "TransactionLog" ADD CONSTRAINT "TransactionLog_transactionId_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
