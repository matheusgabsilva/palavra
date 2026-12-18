# Relatório — Fase 0: Análise Técnica e Planejamento

## 1. Ambiente inspecionado
- **Workspace:** `d:\Palavras` (inicialmente apenas com os dois arquivos `.md` originais, preservados intactos).
- **Git:** Inicializado (`git init`).
- **Node.js / npm:** `v24.19.0` / `npm 11.17.0`.
- **Docker:** `docker --version` retornou `Wsl/Service/WSL_E_DISTRO_NOT_FOUND` no ambiente Windows atual (registrado como pendência de ambiente local).

## 2. Pesquisa de Dicionários PT-BR
- Analisados `IME-USP br-utf8.txt` (CC BY), `VERO / LibreOffice` (MPL / LGPL v3), `pythonprobr/palavras` (MPL-2.0) e `AlfredoFilho/Palavras_PT-BR` (sem `LICENSE` explícito + *web scraping*).
- Documentação completa em `docs/DICTIONARY_RESEARCH.md` e `docs/DECISIONS.md`.

## 3. Pendências para aprovação
1. Aprovação da fonte lexical principal (`pythonprobr/palavras` + `IME-USP br-utf8.txt`).
2. Calibração das faixas de distância ótima após importação do dicionário.
3. Definição de política lexical, VPS definitiva e domínio.
