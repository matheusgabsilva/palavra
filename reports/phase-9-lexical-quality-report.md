# Relatório — Fase 9: Evolução da Qualidade Lexical

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras`)  
**Status:** Concluída (classificação lexical determinística, curadoria em camadas no motor, testes unitários/integração, simulação comparativa e build aprovados; sem alterações destrutivas no dicionário original nem migrações aplicadas em produção).

---

## 1. Diagnóstico da Base Atual

A auditoria direta sobre `dictionary/processed/import-stats.json`, `dictionary/processed/words-consolidated.jsonl`, `dictionary/config/blocklist.txt`, `apps/api/src/modules/dictionary/` e `packages/game-engine/` revelou:

- **Base consolidada total:** `507.535` palavras únicas (`499.077` aprovadas, `8.458` bloqueadas, `51.205` descartadas na importação).
- **Subconjunto ativo do jogo (4 a 7 letras):** `90.287` entradas aprovadas (`4`: 4.568, `5`: 13.133, `6`: 27.334, `7`: 45.252) que se consolidam em **`85.185` chaves normalizadas únicas** no `WordGraph` (`4.914` entradas bloqueadas).
- **Distribuição por origem (4 a 7 letras aprovadas):**
  - Apenas `pythonprobr-palavras`: `48.202`
  - Apenas `ime-usp-br-utf8`: `32.682`
  - Presentes em ambas as fontes: `9.403`
- **Causa raiz do problema de qualidade:**
  - `79,5%` das palavras normalizadas de 4 a 7 letras (`67.743` de `85.185`) não aparecem entre as 50.000 palavras mais frequentes do português brasileiro e constam em apenas uma das fontes (ex.: `DIPSO`, `AALÊNIO`, `ABABÉ`, `ABACTO`).
  - Como o `ChallengeGenerator` sorteava destinos uniformemente sobre todo o grafo BFS, a maioria dos desafios sorteados entregava destinos desconhecidos ou arcaicos (ex.: `CASA -> FIEM`, `CARRO -> AGUTI`, `JANELA -> MICHAR`).
- **Verbos conjugados na base:**
  - A fonte `ime-usp-br-utf8` já fornece ampla cobertura de formas verbais conjugadas. Todas as 10 formas de referência verificadas (`SOMO`, `SOME`, `COME`, `LIGO`, `FALO`, `CANTO`, `ANDA`, `BEBE`, `DORME`, `CORRE`) já constam aprovadas em `words-consolidated.jsonl`.

---

## 2. Fontes Utilizadas e Avaliação de Licença

| Fonte | Papel no Projeto | Licença | Decisão |
|---|---|---|---|
| `pythonprobr-palavras` (`master-libreoffice-pt_BR`, derivado do VERO/LibreOffice) | Dicionário base (já incorporado) | **MPL-2.0** | Mantida intacta como fonte de validade lexical |
| `ime-usp-br-utf8` (`cc-by-br-utf8`) | Dicionário base + conjugações verbais (já incorporado) | **CC BY** | Mantida intacta como fonte de validade lexical e cobertura verbal |
| `hermitdave/FrequencyWords` (`2018/pt_br/pt_br_50k.txt`, corpus OpenSubtitles pt-BR) | **Nova fonte de frequência e familiaridade** | **CC BY-SA 4.0** (conteúdo) / **MIT** (código) | Incorporada em `dictionary/source/frequency-words/` exclusivamente para ranqueamento de familiaridade, sem adicionar palavras novas à validade do dicionário |

---

## 3. Critérios de Classificação de Familiaridade

A familiaridade (`LexicalFamiliarityTier`) é independente da validade lexical (`status = approved | pending | blocked`) e determinística (`apps/api/src/modules/dictionary/familiarity.ts`):

| Classificação | Critério Verificável | Exemplos Reais Verificados |
|---|---|---|
| `common` | `frequencyRank <= 12.000` no corpus OpenSubtitles pt-BR | `CASA` (95), `CARRO` (218), `LADO` (258), `BEBE` (472), `FALO` (1049), `JANELA` (1146), `COME` (1687), `CANTO` (2081), `CORRE` (2167), `DORME` (2781), `SOME` (5745) |
| `familiar` | `12.001 <= frequencyRank <= 35.000` no corpus OpenSubtitles pt-BR | `PERA` (15010), `IDOSO` (15136), `MELAO` (15026), `CIGANO` (15018), `SACOLAS` (15094), `SOMO` (28089), `FIGO` (29715) |
| `uncommon` | `35.001 <= frequencyRank <= 50.000` **ou** presente em `>= 2` fontes lexicais do projeto | `ARIDO` (35001), `GRIFE` (35065), `FLORAL` (35098), termos de consenso sem alta frequência conversacional |
| `rare` | Ausente do top 50.000 pt-BR **e** presente em apenas `1` fonte lexical | `DIPSO`, `AALÊNIO`, `ABABÉ`, `ABABUÁ`, `ABACTO` |

---

## 4. Quantidade de Palavras por Categoria e Tamanho (4 a 7 Letras)

Total de chaves normalizadas aprovadas analisadas: **`85.185`**

| Classificação | 4 letras | 5 letras | 6 letras | 7 letras | Total | % da Base |
|---|---:|---:|---:|---:|---:|---:|
| `common` | 711 | 1.509 | 1.732 | 1.860 | **5.812** | 6,8% |
| `familiar` | 509 | 1.178 | 1.794 | 2.579 | **6.060** | 7,1% |
| `uncommon` | 326 | 958 | 1.785 | 2.501 | **5.570** | 6,5% |
| `rare` | 2.445 | 8.490 | 20.550 | 36.258 | **67.743** | 79,5% |
| **Total** | **3.991** | **12.135** | **25.861** | **43.198** | **85.185** | **100,0%** |

*Nota: A soma por tamanho refere-se às chaves normalizadas únicas no `WordGraph` (ex.: `BEBE`, `BEBÉ` e `BEBÊ` compartilham a chave normalizada `BEBE`).*

---

## 5. Alterações Implementadas

1. **Tipos e Grafo (`packages/game-engine/src/types.ts`, `packages/game-engine/src/graph/wordGraph.ts`):**
   - Adicionado `LexicalFamiliarityTier` (`common | familiar | uncommon | rare`) e campos opcionais `familiarityTier` e `frequencyRank` em `DictionaryEntryInput`.
   - `WordGraph` armazena metadados de familiaridade sem alterar `hasWord`, `isBlocked`, `getNeighborsNormalized` ou `validateMove` (regras fundamentais do jogo preservadas).
2. **Gerador de Desafios e Curadoria em Camadas (`packages/game-engine/src/challenges/challengeGenerator.ts`):**
   - `findCuratedTargets` aplica BFS restrita por camadas avaliando **todo o caminho** (origem, intermediárias e destino):
     1. `common_only` (todo o caminho `common`, preferindo distância `>= 2`).
     2. `common_and_familiar` (todo o caminho `common` ou `familiar`).
     3. `fallback_uncommon` (apenas quando camadas 1 e 2 não encontram destinos).
     4. `unfiltered` (apenas como último recurso de conectividade).
   - `drawTarget` prioriza distância `>= 2`, destinos `common` sobre `familiar`, e destinos com `>= 2` caminhos mínimos alternativos quando há variedade suficiente, mantendo determinismo com `seed`.
   - Adicionado `evaluateChallengeQuality` para auditar o caminho completo, classificações por passo e contagem de caminhos alternativos.
3. **Classificação e Carregamento na API (`apps/api/src/modules/dictionary/familiarity.ts`, `apps/api/src/modules/challenges/lexicalLoader.ts`):**
   - `loadWordGraphFromConsolidated` carrega `pt_br_50k.txt` e classifica as `85.185` palavras em ~2,2s no startup sem modificar `words-consolidated.jsonl`.
4. **Prisma Schema e Migration Preparada (não aplicada em produção):**
   - Adicionado `familiarityTier String?` ao model `Word` em `apps/api/prisma/schema.prisma` e criada a migration `apps/api/prisma/migrations/20261221000000_add_word_familiarity_tier/migration.sql`.

---

## 6. Estatísticas Comparativas e Impacto na Conectividade

### Conectividade dos Subgrafos Familiares
- **4 letras:** `1.220` palavras `common+familiar` (conectividade densa; maior componente com `1.030` palavras até rank 30k).
- **5 letras:** `2.687` palavras `common+familiar` (maior componente com `1.787` palavras até rank 30k).
- **6 letras:** `3.526` palavras `common+familiar` (maior componente com `900` palavras até rank 30k e `1.478` até rank 50k).
- **7 letras:** `4.439` palavras `common+familiar` — por natureza combinatória de palavras longas, a substituição de 1 letra é esparsa (`maxComp = 57` até rank 30k e `163` até rank 50k), justificando a arquitetura em camadas com fallback controlado para manter jogabilidade em palavras de 7 letras.

### Simulação em Larga Escala (400 sorteios: 10 palavras iniciais × 10 seeds por dificuldade)

| Dificuldade | Destinos Familiares (Antes) | Destinos Familiares (Depois) | Destinos `common` (Depois) | Caminho 100% Familiar (Depois) | Tempo (100 sorteios) |
|---|---:|---:|---:|---:|---:|
| `facil` (4 letras) | 36,0% | **100,0%** | 100,0% | 100,0% | 754 ms |
| `medio` (5 letras) | 25,0% | **100,0%** | 100,0% | 100,0% | 1.060 ms |
| `dificil` (6 letras) | 11,0% | **100,0%** | 90,0% | 90,0% | 924 ms |
| `expert` (7 letras) | 20,0% | **90,0%** | 70,0% | 90,0% | 289 ms |

### Exemplos Reais (Antes vs. Depois e Caminhos Completos)

- **Fácil (`CASA`):**
  - *Antes:* `CASA -> FIEM` (`rare`, dist=6)
  - *Depois:* `CASA -> RETA` (`common`, dist=5, 17 caminhos alternativos) | Caminho: `CASA (common) -> CACÁ (common) -> MACA (common) -> MATA (common) -> META (common) -> RETA (common)`
  - *Depois:* `CASA -> LISA` (`common`, dist=5, 2 caminhos alternativos) | Caminho: `CASA -> CALA -> FALA -> FILA -> LILA -> LISA` (todos `common`)
- **Médio (`CARRO`):**
  - *Antes:* `CARRO -> AGUTI` (`rare`, dist=7)
  - *Depois:* `CARRO -> SECAR` (`common`, dist=8, 2 caminhos alternativos) | Caminho: `CARRO -> CORRÓ -> CORTO -> CERTO -> CENTO -> SENTO -> SENÃO -> SEÇÃO -> SECAR` (todos `common`)
- **Difícil (`JANELA`):**
  - *Antes:* `JANELA -> MICHAR` (`rare`, dist=10)
  - *Depois:* `JANELA -> CARECA` (`common`, dist=3) | Caminho: `JANELA (common) -> CANELA (common) -> CANECA (common) -> CARECA (common)`
  - *Depois:* `JANELA -> PARECE` (`common`, dist=5) | Caminho: `JANELA -> CANELA -> CANECA -> CARECA -> PAREÇA -> PARECE` (todos `common`)

---

## 7. Testes e Build Realizados

- `npm test`:
  - `@chegar/game-engine`: **19/19 testes aprovados** (6 suítes, incluindo `tests/lexicalQuality.test.ts` e `tests/performance.test.ts`).
  - `@chegar/api`: **21/21 testes aprovados** (6 suítes, incluindo `tests/familiarity.test.ts` validando dicionário real, os 10 verbos conjugados, exclusão de `DIPSO` e endpoints HTTP `/api/v1/challenges/draw`).
- `npm run build`:
  - Compilação TypeScript (`@chegar/game-engine`, `@chegar/api`, `@chegar/web`) e bundle Vite concluídos com código de saída `0`.

---

## 8. Impactos na Arquitetura e Pendências Identificadas

- **Impactos:** Nenhuma quebra de contrato na API pública ou nas regras de validação de jogadas; o `ChallengeGenerator` preserva 100% de compatibilidade com grafos de teste sem metadados de familiaridade.
- **Pendências identificadas para fases futuras (fora do escopo da Fase 9):**
  1. **Preferência de forma canônica:** em algumas chaves normalizadas com múltiplas entradas no dicionário (ex.: `CACA`/`CACÁ`, `CORRO`/`CORRÓ`), a primeira entrada de `pythonprobr-palavras` aparece com acento antes da forma não acentuada; recomenda-se priorizar no futuro a grafia canônica correspondente à forma mais frequente no corpus.
  2. **Conectividade em 7 letras (`expert`):** devido à esparsidade natural de palavras de 7 letras a distância de 1 letra, cerca de 10% das palavras iniciais testadas ainda recorrem ao fallback `unfiltered`. Uma lista curada de palavras iniciais `expert` pertencentes ao componente conexo principal pode elevar esse índice para 100%.
  3. **Banco de Produção:** a migration `20261221000000_add_word_familiarity_tier` foi preparada no repositório, mas intencionalmente **não** aplicada em produção.
