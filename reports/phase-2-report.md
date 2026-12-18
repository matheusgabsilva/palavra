# Relatório — Fase 2: Implementação do Dicionário

**Data:** 18/12/2026  
**Status:** Concluída (processamento, normalização, testes e artefatos consolidados; persistência real em PostgreSQL pendente de configuração de `DATABASE_URL` no ambiente)

---

## 1. Quantidade de Palavras Encontradas por Fonte

| Fonte | Linhas Brutas | Aceitas Únicas | Duplicatas Internas | Duplicatas de Fonte Anterior | Descartadas |
|---|---:|---:|---:|---:|---:|
| `pythonprobr-palavras` (MPL-2.0) | 320.140 | 267.998 | 947 | 0 | 51.195 |
| `ime-usp-br-utf8` (CC BY) | 261.789 | 239.537 | 310 | 21.932 | 10 |
| **Total** | **581.929** | **507.535** | **1.257** | **21.932** | **51.205** |

---

## 2. Consolidação, Duplicatas e Status

- **Total de palavras únicas importadas/consolidadas:** `507.535`
- **Aprovadas (`approved`):** `498.034`
- **Bloqueadas automaticamente (`blocked` por `proper_noun_capitalized`):** `9.501`
- **Total de duplicatas removidas (preservando origens em `sources[]`):** `23.189`

---

## 3. Palavras Descartadas e Motivos

Total descartado: **51.205**

| Motivo | Quantidade |
|---|---:|
| `compound_hyphen` (palavras com hífen) | 49.004 |
| `abbreviation_dot` (abreviações com ponto) | 1.929 |
| `compound_space` (expressões com espaço) | 119 |
| `apostrophe` (apóstrofo) | 86 |
| `single_letter` (1 letra) | 52 |
| `invalid_chars` (caracteres não alfabéticos) | 13 |
| `empty` (linhas vazias) | 2 |
| `digits` (números) | 0 |

---

## 4. Distribuição por Quantidade de Letras (Foco nas Dificuldades do Jogo)

- **4 letras (Fácil):** `5.040` palavras
- **5 letras (Médio):** `14.217` palavras
- **6 letras (Difícil):** `28.921` palavras
- **7 letras (Expert):** `47.023` palavras
- *(Demais tamanhos de 2 a 30 letras também preservados e indexados em `dictionary/processed/import-stats.json`.)*

---

## 5. Problemas Identificados e Limitações do Ambiente

1. **Docker indisponível no Windows (`WSL_E_DISTRO_NOT_FOUND`) e `DATABASE_URL` ausente:**
   - A gravação real no PostgreSQL (`Persistido no PostgreSQL: false`) não foi executada por ausência de `.env` com credenciais do serviço `postgresql-x64-15` local.
   - **Alternativa validada:** o pipeline completo gerou `dictionary/processed/import-stats.json` e `dictionary/processed/words-consolidated.jsonl` com os 507.535 registros reais, e a idempotência da persistência Prisma (`createMany` com `skipDuplicates: true`) foi validada em teste unitário.
   - **Importante:** a integração real com o PostgreSQL **não** é declarada como testada até que `DATABASE_URL` seja configurada e `prisma db push` + `dictionary:import` rodem contra o banco ativo.
2. **Afixos não expandidos em `pythonprobr/palavras`:** conforme documentado na pesquisa, verbos conjugados adicionais podem ser complementados na etapa de curadoria/motor caso necessário.

---

## 6. Testes e Build Executados

- `@chegar/game-engine`: `4/4` testes passando.
- `@chegar/api` (`tests/dictionary.test.ts`): `7/7` testes passando (normalização, acentuação, compostas, caracteres inválidos, nomes próprios, blocklist, deduplicação multi-fonte, idempotência Prisma).
- `npm run build`: compilação TypeScript (`game-engine`, `api`, `web`) e Vite concluídas com sucesso.

---

## 7. Próxima Etapa Recomendada

1. Configurar `DATABASE_URL` no `.env` local e executar `npx --workspace=apps/api prisma db push` + `npm --workspace=apps/api run dictionary:import` para validar a carga real no PostgreSQL.
2. Avançar para a **Fase 3 — Motor do Jogo** (grafo de palavras, validação completa de jogadas e algoritmo BFS).
