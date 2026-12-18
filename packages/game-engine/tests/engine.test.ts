import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTIES,
  DIFFICULTY_LIST,
  WordGraph,
  calculateStars,
  countLetterDifferences,
  createGameState,
  findShortestPath,
  isOnlyLetters,
  normalizeWord,
  restartGame,
  submitMove,
  undoMove,
} from '../dist/index.js';

function createControlledGraph(): WordGraph {
  return new WordGraph([
    // Caminho SINO -> SONO -> SOMO -> SOME -> COME -> FOME (e ciclos extras)
    { canonical: 'SINO', status: 'approved' },
    { canonical: 'SONO', status: 'approved' },
    { canonical: 'SOMO', status: 'approved' },
    { canonical: 'SOME', status: 'approved' },
    { canonical: 'COME', status: 'approved' },
    { canonical: 'FOME', status: 'approved' },
    // Ciclos e ramificações
    { canonical: 'SINA', status: 'approved' },
    { canonical: 'FINA', status: 'approved' },
    { canonical: 'FINO', status: 'approved' },
    { canonical: 'SOMA', status: 'approved' },
    { canonical: 'COMA', status: 'approved' },
    // Acentos (não devem contar como troca de letra)
    { canonical: 'PÃO', status: 'approved' },
    { canonical: 'PAU', status: 'approved' },
    { canonical: 'PAÍS', status: 'approved' },
    { canonical: 'PAIS', status: 'approved' },
    { canonical: 'CAÍS', status: 'approved' },
    { canonical: 'CÃES', status: 'approved' },
    // Palavra isolada (sem caminho)
    { canonical: 'ZEBRA', status: 'approved' },
    { canonical: 'JOGO', status: 'approved' },
    // Palavra bloqueada
    { canonical: 'SIMO', status: 'blocked' },
    // Tamanho diferente
    { canonical: 'SINOS', status: 'approved' },
  ]);
}

describe('Game Engine — Dificuldades e Normalização', () => {
  it('deve preservar as 4 dificuldades oficiais com limites corretos', () => {
    assert.equal(DIFFICULTY_LIST.length, 4);
    assert.deepEqual(
      { len: DIFFICULTIES.facil.wordLength, jumps: DIFFICULTIES.facil.maxJumps },
      { len: 4, jumps: 7 }
    );
    assert.deepEqual(
      { len: DIFFICULTIES.medio.wordLength, jumps: DIFFICULTIES.medio.maxJumps },
      { len: 5, jumps: 9 }
    );
    assert.deepEqual(
      { len: DIFFICULTIES.dificil.wordLength, jumps: DIFFICULTIES.dificil.maxJumps },
      { len: 6, jumps: 11 }
    );
    assert.deepEqual(
      { len: DIFFICULTIES.expert.wordLength, jumps: DIFFICULTIES.expert.maxJumps },
      { len: 7, jumps: 13 }
    );
  });

  it('deve normalizar acentos, cedilha e caixa sem contar acento como diferença', () => {
    assert.equal(normalizeWord('ação'), 'ACAO');
    assert.equal(normalizeWord('Pão'), 'PAO');
    assert.equal(countLetterDifferences('PÃO', 'PAU'), 1);
    assert.equal(countLetterDifferences('PÃO', 'PAO'), 0);
    assert.equal(isOnlyLetters('pão'), true);
    assert.equal(isOnlyLetters('guarda-chuva'), false);
  });

  it('deve identificar tamanhos diferentes e 2+ letras de diferença', () => {
    assert.equal(countLetterDifferences('SINO', 'SINOS'), -1);
    assert.equal(countLetterDifferences('SINO', 'FOME'), 4);
    assert.equal(countLetterDifferences('SINO', 'SONO'), 1);
  });
});

describe('Game Engine — Grafo e BFS', () => {
  it('não deve conectar palavras de tamanhos diferentes nem palavras bloqueadas', () => {
    const graph = createControlledGraph();
    const neighbors = graph.getNeighbors('SINO');
    assert.ok(neighbors.includes('SONO'));
    assert.ok(neighbors.includes('SINA'));
    assert.ok(neighbors.includes('FINO'));
    assert.equal(neighbors.includes('SINOS'), false);
    assert.equal(neighbors.includes('SIMO'), false);
  });

  it('deve encontrar o menor caminho e a distância mínima corretamente', () => {
    const graph = createControlledGraph();
    const res = findShortestPath(graph, 'SINO', 'FOME');
    assert.equal(res.found, true);
    assert.equal(res.distance, 4);
    assert.deepEqual(res.path, ['SINO', 'SONO', 'SOMO', 'SOME', 'FOME']);
  });

  it('deve lidar com ciclos no grafo sem entrar em loop infinito', () => {
    const graph = createControlledGraph();
    // SINO -> SINA -> FINA -> FINO -> SINO forma um ciclo
    const res = findShortestPath(graph, 'SINO', 'COME');
    assert.equal(res.found, true);
    assert.equal(res.distance, 4);
  });

  it('deve retornar found=false quando não houver caminho ou tamanhos forem diferentes', () => {
    const graph = createControlledGraph();
    const noPath = findShortestPath(graph, 'SINO', 'JOGO');
    assert.equal(noPath.found, false);
    assert.equal(noPath.distance, -1);
    assert.deepEqual(noPath.path, []);

    const diffLen = findShortestPath(graph, 'SINO', 'ZEBRA');
    assert.equal(diffLen.found, false);
  });
});

describe('Game Engine — Validação de Jogadas e Fluxo da Partida', () => {
  it('deve rejeitar tamanho incorreto, 2+ letras, mesma palavra, inexistente, bloqueada e repetida', () => {
    const graph = createControlledGraph();
    let state = createGameState({
      difficulty: 'facil',
      startWord: 'SINO',
      targetWord: 'FOME',
      optimalDistance: 5,
    });

    const wrongSize = submitMove(state, 'SINOS', graph);
    assert.equal(wrongSize.accepted, false);
    if (!wrongSize.accepted) assert.equal(wrongSize.error.code, 'INVALID_LENGTH');

    const sameWord = submitMove(state, 'SINO', graph);
    assert.equal(sameWord.accepted, false);
    if (!sameWord.accepted) assert.equal(sameWord.error.code, 'SAME_WORD');

    const multiDiff = submitMove(state, 'FOME', graph);
    assert.equal(multiDiff.accepted, false);
    if (!multiDiff.accepted) assert.equal(multiDiff.error.code, 'INVALID_LETTER_DIFF');

    const blocked = submitMove(state, 'SIMO', graph);
    assert.equal(blocked.accepted, false);
    if (!blocked.accepted) assert.equal(blocked.error.code, 'WORD_BLOCKED');

    const notFound = submitMove(state, 'XINO', graph);
    assert.equal(notFound.accepted, false);
    if (!notFound.accepted) assert.equal(notFound.error.code, 'WORD_NOT_FOUND');

    // Jogada válida: SINO -> SONO
    const step1 = submitMove(state, 'sono', graph);
    assert.equal(step1.accepted, true);
    state = step1.state;
    assert.equal(state.jumpsUsed, 1);
    assert.deepEqual(state.ladder, ['SINO', 'SONO']);

    // Repetição na escada: SONO -> SINO
    const repeated = submitMove(state, 'SINO', graph);
    assert.equal(repeated.accepted, false);
    if (!repeated.accepted) assert.equal(repeated.error.code, 'WORD_REPEATED');
  });

  it('deve suportar desfazer e reiniciar mantendo o par original', () => {
    const graph = createControlledGraph();
    let state = createGameState({
      difficulty: 'facil',
      startWord: 'SINO',
      targetWord: 'FOME',
      optimalDistance: 5,
    });

    state = submitMove(state, 'SONO', graph).state;
    state = submitMove(state, 'SOMO', graph).state;
    assert.equal(state.jumpsUsed, 2);

    state = undoMove(state);
    assert.equal(state.jumpsUsed, 1);
    assert.deepEqual(state.ladder, ['SINO', 'SONO']);

    state = restartGame(state);
    assert.equal(state.jumpsUsed, 0);
    assert.deepEqual(state.ladder, ['SINO']);
    assert.equal(state.status, 'active');
  });

  it('deve registrar vitória com estrelas ao alcançar o alvo', () => {
    const graph = createControlledGraph();
    let state = createGameState({
      difficulty: 'facil',
      startWord: 'SINO',
      targetWord: 'FOME',
      optimalDistance: 5,
    });

    for (const word of ['SONO', 'SOMO', 'SOME', 'COME', 'FOME']) {
      const res = submitMove(state, word, graph);
      assert.equal(res.accepted, true);
      state = res.state;
    }

    assert.equal(state.status, 'won');
    assert.equal(state.jumpsUsed, 5);
    assert.equal(state.stars, 3);
    assert.equal(calculateStars(7, 5), 2);
    assert.equal(calculateStars(8, 5), 1);
  });

  it('deve registrar derrota ao atingir o limite de saltos sem alcançar o alvo', () => {
    const graph = createControlledGraph();
    let state = createGameState({
      difficulty: 'facil',
      startWord: 'SINO',
      targetWord: 'FOME',
      optimalDistance: 5,
      maxJumps: 2,
    });

    state = submitMove(state, 'SONO', graph).state;
    assert.equal(state.status, 'active');

    state = submitMove(state, 'SOMO', graph).state;
    assert.equal(state.status, 'lost');
    assert.equal(state.jumpsUsed, 2);

    // Não aceita jogadas após derrota
    const afterLoss = submitMove(state, 'SOME', graph);
    assert.equal(afterLoss.accepted, false);
    if (!afterLoss.accepted) assert.equal(afterLoss.error.code, 'GAME_NOT_ACTIVE');
  });
});
