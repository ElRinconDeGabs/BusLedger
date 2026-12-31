-- Busito habitual de cada escuela o empresa (opcional)
ALTER TABLE "Service" ADD COLUMN "busitoId" INTEGER;
ALTER TABLE "Service" ADD CONSTRAINT "Service_busitoId_fkey" FOREIGN KEY ("busitoId") REFERENCES "Busito"("id") ON DELETE SET NULL ON UPDATE CASCADE;
