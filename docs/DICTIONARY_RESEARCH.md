# Pesquisa e Análise de Bases Lexicais — Chegar na Palavra

**Data:** 18/12/2026  
**Status:** Aprovado para Fase 2 (`pythonprobr/palavras` + `IME-USP br-utf8.txt`; `AlfredoFilho/Palavras_PT-BR` descartado)

---

## 1. Repositórios Analisados

1. **`pythonprobr/palavras`** — https://github.com/pythonprobr/palavras  
2. **`AlfredoFilho/Palavras_PT-BR`** — https://github.com/AlfredoFilho/Palavras_PT-BR  

*(Complementarmente, na Fase 0 também foi avaliada a lista **`br-utf8.txt` do IME-USP**, sob licença CC BY.)*

---

## 2. Comparativo das Fontes

| Critério | `pythonprobr/palavras` | `AlfredoFilho/Palavras_PT-BR` |
|---|---|---|
| **Arquivos principais** | `palavras.txt` (UTF-8), `converter.py` | `Palavras_PT-BR.txt` (1 palavra/linha), `Palavras_PT-BR.db` (SQLite), `scripts/*.py` |
| **Volume aproximado** | ~320.000+ palavras | ~1.900.000+ termos |
| **Origem declarada** | Dicionário do corretor ortográfico do **LibreOffice (`pt_BR.dic`)** | Dicionário do IntelliJ + *web scraping* de verbos + *scraping* de `conjugacao.com.br` + adições manuais |
| **Licença** | **MPL-2.0** (Mozilla Public License 2.0) | **Sem arquivo `LICENSE` explícito** (*All Rights Reserved* por padrão) |
| **Uso comercial e redistribuição** | **Permitido** pela MPL-2.0 (mantendo atribuição/termos da licença) | **Não esclarecido / Risco jurídico** (sem licença explícita + origem por *scraping*) |
| **Verbos conjugados** | Parcial (formas listadas diretamente no `.dic`; afixos removidos pelo `converter.py`) | Amplo (devido ao *scraping* de conjugações), porém sem garantia de procedência limpa |
| **Metadados (frequência / classe)** | Não possui | Não possui |

---

## 3. Problemas e Limitações Identificados

### `pythonprobr/palavras`
- **Afixos removidos:** o script `converter.py` removeu os códigos após `/` do arquivo `.dic` do LibreOffice sem expandir as regras do `.aff` (Hunspell). Isso pode deixar de fora diversas formas verbais conjugadas e flexões que dependem de regras de sufixação.
- **Ruído lexical:** pode conter termos técnicos muito raros, arcaísmos, nomes próprios ou abreviações que precisam de filtragem para o jogo.
- **Sem frequência:** não há indicador de familiaridade para separar palavras cotidianas (nível Fácil) de palavras raras (nível Expert).

### `AlfredoFilho/Palavras_PT-BR`
- **Bloqueio de licença e procedência:** a ausência de arquivo `LICENSE` impede o uso comercial seguro e a redistribuição. Além disso, a coleta via *web scraping* de terceiros (`conjugacao.com.br`) traz risco de direitos autorais.
- **Volume excessivo com ruído:** mais de 1,9 milhão de entradas tendem a incluir flexões raríssimas, formas pronominais/mesóclises ou termos pouco naturais para um jogo de palavras.
- **Decisão:** **Não utilizar** esta base no produto até que haja licença explícita e procedência jurídica comprovada.

---

## 4. Recomendação da Fonte Principal e Estratégia de Enriquecimento

1. **Fonte principal recomendada:** **`pythonprobr/palavras` (MPL-2.0)** combinada opcionalmente com **`IME-USP br-utf8.txt` (CC BY)**, ambas com licenças abertas compatíveis com uso comercial e redistribuição.
2. **Expansão morfológica controlada (opcional na Fase 2):** caso falte cobertura de verbos conjugados (como `SOMO`, `SOME`, `COME`, `LIGO`), expandir diretamente os arquivos oficiais do **VERO / LibreOffice (`pt_BR.dic` + `pt_BR.aff`, MPL/LGPLv3)** usando um processador Hunspell, em vez de recorrer a bases sem licença.
3. **Estratégia de enriquecimento:**
   - **Normalização:** chave normalizada (sem acentos, maiúsculas, apenas `A-Z`) + forma canônica preservada.
   - **Filtragem determinística:** remover palavras com hífen, apóstrofo, números, siglas óbvias e duplicatas.
   - **Curadoria auxiliar com IA (Gemini — Fase 5):** usar a IA apenas para *sugerir* classificação de familiaridade (comum vs. rara), identificar nomes próprios remanescentes e sinalizar termos inadequados para revisão humana/administrativa. A IA nunca aprova palavras automaticamente.

---

## 5. Modelo de Dados Proposto (Tabela `Word` no Prisma)

O modelo já preparado na Fase 1 (`apps/api/prisma/schema.prisma`) suporta os requisitos:
- `canonical`: grafia oficial (ex.: `AÇÃO`).
- `normalized`: chave sem acento em maiúsculas (ex.: `ACAO`).
- `length`: quantidade de letras.
- `grammatical`: classe gramatical (quando disponível).
- `frequency`: pontuação de familiaridade/frequência.
- `isProperNoun`: indicador de nome próprio.
- `isBlocked`: indicador de bloqueio editorial.
- `source` e `sourceVersion`: rastreabilidade da origem (ex.: `pythonprobr-palavras`, `ime-usp-br-utf8`).

---

## 6. Processo de Importação Proposto (Independente do Motor)

1. **Ingestão por fonte:** scripts dedicados leem cada arquivo bruto em `dictionary/source/<fonte>/`, registrando `source` e `sourceVersion`.
2. **Normalização e validação sintática:** descarta entradas com caracteres fora de `A-Z` (após NFD), hífens ou espaços.
3. **Deduplicação:** agrupa por `canonical` (e verifica colisões em `normalized`), preservando a origem prioritária.
4. **Aplicação de política editorial:** aplica listas de bloqueio (`blocklist`) e aprovações manuais.
5. **Exportação/Persistência:** grava na tabela `words` do PostgreSQL e gera estrutura derivada otimizada para o motor de grafo/BFS.

---

**Próximo passo:** Aprovação da fonte principal recomendada (`pythonprobr/palavras` + `IME-USP br-utf8.txt`) para iniciar a **Fase 2 — Dicionário**.
