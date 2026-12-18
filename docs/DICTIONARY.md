# Dicionário Oficial — Chegar na Palavra

## 1. Fontes Oficiais e Licenças

O módulo lexical utiliza duas fontes abertas de português brasileiro, com rastreabilidade preservada por entrada:

1. **Fonte principal — `pythonprobr/palavras`**
   - Repositório: https://github.com/pythonprobr/palavras
   - Origem: lista de palavras do corretor ortográfico do LibreOffice (`pt_BR.dic`).
   - Licença: **MPL-2.0** (Mozilla Public License 2.0) — cópia preservada em `dictionary/source/pythonprobr-palavras/LICENSE`.
2. **Fonte complementar — `IME-USP br-utf8.txt`**
   - Origem: Instituto de Matemática e Estatística da USP (Prof. Paulo Feofiloff / DCC-IME-USP), derivado do projeto *br.ispell* de Ricardo Ueda Karpischek.
   - Licença: **Creative Commons Attribution (CC BY)**.

> **Atribuição:** Este projeto utiliza listas de palavras derivadas de `pythonprobr/palavras` (MPL-2.0 / LibreOffice pt_BR) e do acervo `br-utf8.txt` do IME-USP (CC BY).

---

## 2. Regras de Normalização e Filtragem

- **Normalização (`normalized`):** remoção de diacríticos via NFD (`Á → A`, `Ç → C`) e conversão para maiúsculas (`A-Z`).
- **Forma canônica (`canonical`):** preservada em maiúsculas (`pt-BR`) mantendo acentos e cedilha (ex.: `AÇÃO`).
- **Exclusões registradas (sem descarte silencioso):**
  - `empty`, `compound_space`, `compound_hyphen`, `abbreviation_dot`, `apostrophe`, `digits`, `invalid_chars`, `single_letter`.
- **Bloqueios automáticos/editoriais (`status = 'blocked'`):**
  - `proper_noun_capitalized`: palavras com inicial maiúscula na fonte original (prováveis nomes próprios).
  - `editorial_blocklist`: termos listados em `dictionary/config/blocklist.txt`.

---

## 3. Reproduzibilidade da Importação

1. Baixe os arquivos brutos para `dictionary/source/` (se ainda não estiverem presentes):
   - `dictionary/source/pythonprobr-palavras/palavras.txt`
   - `dictionary/source/ime-usp/br-utf8.txt`
2. Configure `DATABASE_URL` no `.env` e aplique o schema Prisma:
   ```bash
   npx --workspace=apps/api prisma db push
   ```
3. Execute o importador (idempotente, usa `skipDuplicates`):
   ```bash
   npm --workspace=apps/api run dictionary:import
   ```
4. Os resultados consolidados e estatísticas são gravados em:
   - `dictionary/processed/import-stats.json`
   - `dictionary/processed/words-consolidated.jsonl`
