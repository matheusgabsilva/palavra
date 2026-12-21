-- Fase 9: Adiciona coluna de classificação de familiaridade lexical (sem alterar registros existentes)
ALTER TABLE "Word" ADD COLUMN "familiarityTier" TEXT;
CREATE INDEX "Word_familiarityTier_length_idx" ON "Word"("familiarityTier", "length");
