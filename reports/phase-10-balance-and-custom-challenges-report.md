# Relatório — Fase 10: Balanceamento e Geração Inteligente de Desafios

**Data:** 21/12/2026  
**Projeto:** Chegar na Palavra (`D:\Palavras`)  
**Status:** Concluída (métrica determinística de qualidade, recalibração de dificuldades, lista Expert derivada do grafo, modo personalizado completo de ponta a ponta, testes unitários/API/Playwright e build aprovados).

---

## 1. Diagnóstico Inicial

A auditoria sobre o `ChallengeGenerator` pós-Fase 9 (`packages/game-engine/src/challenges/challengeGenerator.ts`) e os subgrafos de 4 a 7 letras mostrou:

- **Falta de janela de distância por dificuldade:** o sorteio aceitava qualquer distância `2..maxJumps`, permitindo desafios de 6–7 saltos no **Fácil** ou de apenas 2 saltos no **Difícil**/**Expert**.
- **Ausência de métrica composta de qualidade:** não havia pontuação unificada combinando distância, familiaridade ao longo do caminho, caminhos alternativos, ramificação e equilíbrio.
- **Esparsidade no Expert (7 letras):** em 80 palavras iniciais `common` amostradas aleatoriamente, `30%` (`24/80`) caíam em `unfiltered` por estarem fora dos componentes conexos principais de `common + familiar` (`avgFamiliarDegree = 1,06`).
- **Ausência de modo personalizado:** o jogador só podia validar uma palavra inicial e sortear o alvo, sem opção de escolher manualmente o par origem/destino com validação completa no backend.

---

## 2. Problemas Encontrados

1. No `drawTarget`, a janela `2..maxJumps` concentrava sorteios do Fácil em distâncias altas (`4–7`) e do Difícil/Expert em caminhos sem diferenciação clara de ramificação.
2. Na primeira iteração de `getCuratedStartWords`, a amostragem com salto (`step`) e a aceitação de palavras iniciais em `unfiltered` ainda geravam `49%` de fallback `unfiltered` no `Expert` e `30%` no `Difícil`. Ao varrer todas as palavras `common` candidatas e priorizar exclusivamente componentes em `common_only` e `common_and_familiar`, o fallback `unfiltered` caiu para **0%**.
3. No teste E2E inicial do modo personalizado, o envio sequencial rápido de jogadas sem aguardar a confirmação da jogada anterior na UI causou timeout; ajustado para aguardar a renderização de cada passo na escada.

---

## 3. Alterações Implementadas

1. **Perfis de Balanceamento (`packages/game-engine/src/config/difficulties.ts`):**
   - Adicionado `DIFFICULTY_BALANCE` com janelas de distância preferenciais e mínimo de caminhos alternativos por dificuldade, preservando `DIFFICULTIES` (`maxJumps`: `7, 9, 11, 13`) para compatibilidade integral com jogos existentes.
2. **Métrica de Qualidade, Curadoria e Modo Personalizado (`packages/game-engine/src/challenges/challengeGenerator.ts`):**
   - `evaluateChallengeQuality`: calcula `averageBranching`, `alternativePaths`, `allPathWordsFamiliar` e `qualityScore` (`0..100`).
   - `drawTarget`: utiliza `DIFFICULTY_BALANCE[difficulty]` para filtrar a janela de distância ideal, priorizar `common > familiar > uncommon` e selecionar pares com maior variedade de caminhos alternativos.
   - `getCuratedStartWords` e `drawAutoChallenge`: geram dinamicamente, a partir das estatísticas reais do grafo, palavras iniciais `common` pertencentes a componentes conexos `common_only` / `common_and_familiar` (identificadas **86** palavras iniciais `common` de 7 letras no Expert com `>= 10` destinos familiares na janela `3..10`).
   - `validateCustomChallenge`: valida tamanho, caracteres, dicionário aprovado, bloqueio, igualdade após normalização, familiaridade (rejeita `rare` com `WORD_TOO_RARE`), existência de caminho e respeito ao `maxJumps` (`NO_PATH_FOUND`, `EXCEEDS_MAX_JUMPS`).
3. **Backend (`apps/api/src/app.ts`):**
   - Adicionado `POST /api/v1/challenges/validate-custom` (sem vazar `optimalDistance`).
   - Adicionado `POST /api/v1/challenges/draw-auto`.
   - Atualizado `POST /api/v1/games` para reutilizar `generator.validateCustomChallenge`, garantindo que nenhuma partida inválida ou fora das regras possa ser criada.
4. **Frontend (`apps/web/src/App.tsx`, `apps/web/src/services/api.ts`):**
   - Adicionada seleção clara entre **"Desafio sorteado"** e **"Escolher minhas palavras"** na tela de preparação.
   - No modo personalizado: campos **Palavra inicial** e **Palavra-alvo**, destaque visual por campo com erro (`startWord`, `targetWord`, `pair`), pré-visualização com `WordTiles` após validação no backend e botão **Iniciar desafio personalizado**.

---

## 4. Parâmetros Finais das Dificuldades

| Dificuldade | Letras | Limite Máximo (`maxJumps`) | Janela Preferencial de Sorteio | Mín. Caminhos Alternativos | Grau Médio Familiar (amostra) |
|---|---:|---:|---:|---:|---:|
| Fácil (`facil`) | 4 | 7 | **2 a 4** saltos | 2 | 8,00 |
| Médio (`medio`) | 5 | 9 | **3 a 6** saltos | 2 | 3,94 |
| Difícil (`dificil`) | 6 | 11 | **4 a 8** saltos | 1 | 1,75 |
| Expert (`expert`) | 7 | 13 | **4 a 10** saltos | 1 | 1,06 (86 iniciais curadas) |

---

## 5. Métrica de Qualidade Desenvolvida (`qualityScore`: 0 a 100)

Implementada de forma determinística em `computeChallengeQualityScore`:

1. **Distância mínima (`0..25` pts):** `25` pts dentro da janela preferencial da dificuldade; `15` pts a 1 salto da janela; `5` pts fora da janela.
2. **Familiaridade lexical (`0..30` pts):** média ponderada das camadas ao longo de todo o caminho (`common = 1,00`, `familiar = 0,75`, `uncommon = 0,35`, `rare = 0,00`) × `30`.
3. **Caminhos alternativos (`0..20` pts):** `>= 4` caminhos (`20`), `3` (`16`), `2` (`12`), `1` (`5`).
4. **Opções válidas no percurso (`0..15` pts):** ramificação média familiar ao longo do caminho (`>= 6` -> `15`, `>= 4` -> `12`, `>= 2` -> `8`, `>= 1` -> `4`, `< 1` -> `2`).
5. **Equilíbrio do caminho (`0..10` pts):** todas `common` (`10`), apenas `common/familiar` (`8`), contém `uncommon` (`4`), contém `rare` (`0`).

---

## 6. Estatísticas das Simulações (Antes vs. Depois — 100 sorteios por dificuldade)

### Antes da Recalibração (Fase 9 — amostra inicial sem pool curado / sem janela de distância)
- **Expert:** `30%` das palavras iniciais `common` amostradas caíam em `unfiltered`; `avgFamiliarDegree = 1,06`.
- **Simulação `drawAutoChallenge` (com amostragem parcial antes da correção):** `unfiltered` em `49%` (`expert`), `30%` (`dificil`) e `16%` (`medio`).

### Depois da Recalibração Final (Fase 10 — `drawAutoChallenge`, 100 sorteios por dificuldade)

| Dificuldade | Distância Média | `qualityScore` Médio | Caminhos Alternativos Médios | Ramificação Média | Alvo Familiar (`common`/`familiar`) | Caminho 100% Familiar | Camada `unfiltered` |
|---|---:|---:|---:|---:|---:|---:|---:|
| Fácil (`facil`) | **3,47** | **95,3** | **3,56** | **15,07** | **100,0%** | **100,0%** | **0%** |
| Médio (`medio`) | **4,83** | **95,9** | **3,71** | **9,07** | **100,0%** | **100,0%** | **0%** |
| Difícil (`dificil`) | **6,07** | **84,7** | **1,64** | **5,09** | **100,0%** | **100,0%** | **0%** |
| Expert (`expert`) | **5,26** | **77,7** | **1,13** | **2,82** | **100,0%** | **100,0%** | **0%** |

---

## 7. Resultados do Modo Personalizado

- Validação integral no backend (`POST /api/v1/challenges/validate-custom` e `POST /api/v1/games`), sem dependência do frontend para regras lexicais ou de grafo.
- Bloqueio efetivo de: palavras vazias, caracteres inválidos, tamanhos diferentes da dificuldade, palavras bloqueadas, palavras inexistentes, palavras iguais após normalização (`LADO`/`lado`), palavras `rare` (`DIPSO`), ausência de caminho (`LADO`/`ZULU`) e caminhos acima do limite de saltos (`AAAA`/`CCCC` no Fácil).
- Fluxo E2E completo validado no navegador real (`LADO -> LIDO -> LIGO -> FIGO` com vitória).

---

## 8. Testes Executados e Resultados Reais

- `npm test`:
  - `@chegar/game-engine`: **20/20 testes aprovados** (6 suítes, incluindo `validateCustomChallenge`, `drawAutoChallenge`, `qualityScore` e desempenho com grafo de `85.185` palavras).
  - `@chegar/api`: **22/22 testes aprovados** (6 suítes, incluindo `POST /api/v1/challenges/validate-custom`, `POST /api/v1/challenges/draw-auto`, erros e persistência).
- `npx playwright test e2e/game-flow.spec.ts --project=chromium-desktop`:
  - **3/3 cenários E2E aprovados** (`13,6s`), cobrindo fluxo sorteado completo, vitória contra PostgreSQL/API e modo personalizado completo (erros + criação + vitória).

---

## 9. Build

- `npm run build`: aprovado com código de saída `0` (`@chegar/game-engine` via `tsc`, `@chegar/api` via `tsc`, `@chegar/web` via `tsc -b && vite build` gerando bundle em `2,72s`).

---

## 10. Pendências Identificadas

1. A lista curada de palavras iniciais (`getCuratedStartWords`) é calculada sob demanda no primeiro uso por dificuldade (com cache em memória); caso deseje latência zero no primeiro sorteio após restart, pode ser pré-aquecida no bootstrap da API.
2. Execução do `playwright test` completo no projeto `chromium-mobile` e `e2e/admin-flow.spec.ts` não foi disparada nesta rodada (foco em `chromium-desktop` de `e2e/game-flow.spec.ts`).

---

## 11. Confirmação de Preservação de Produção

Confirma-se explicitamente que:
- O dicionário original (`words-consolidated.jsonl` e fontes originais) **não** foi modificado nem reduzido.
- **Nenhuma** migration foi aplicada em produção.
- **Nenhuma** alteração foi feita na VPS, banco de produção ou infraestrutura externa, e **nenhum** deploy foi executado.
