import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { buildApp } from './app.js';
import { loadWordGraphFromConsolidated } from './modules/challenges/lexicalLoader.js';
import { InMemoryGameStore, type GameStore } from './modules/game/gameStore.js';
import { PrismaGameStore } from './modules/game/prismaGameStore.js';
import { InMemoryPlayerStore, PrismaPlayerStore } from './modules/players/playerStore.js';
import { InMemoryRoomStore, PrismaRoomStore } from './modules/rooms/roomStore.js';
import {
  InMemoryMultiplayerStore,
  PrismaMultiplayerStore,
} from './modules/multiplayer/multiplayerStore.js';
import { MultiplayerSseHub } from './modules/multiplayer/multiplayerSseHub.js';
import { PrismaDuelStore } from './modules/duel/duelStore.js';
import { DuelSseHub } from './modules/duel/duelSseHub.js';
import { ChallengeGenerator } from '@chegar/game-engine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../..');

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';
const allowInMemoryFallback =
  !isProduction && process.env.ALLOW_IN_MEMORY_FALLBACK === 'true';

const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3333);
const host = process.env.API_HOST ?? '0.0.0.0';
const corsOrigin =
  process.env.CORS_ALLOWED_ORIGINS ?? process.env.CORS_ORIGIN ?? 'http://localhost:5173';

if (isProduction) {
  const missing: string[] = [];
  if (!process.env.DATABASE_URL) missing.push('DATABASE_URL');
  if (!process.env.ADMIN_API_KEY) missing.push('ADMIN_API_KEY');
  if (missing.length > 0) {
    console.error(
      `Erro fatal em produção: variáveis obrigatórias ausentes: ${missing.join(', ')}`
    );
    process.exit(1);
  }
}

let gameStore: GameStore | null = null;
const prisma = new PrismaClient();

if (!process.env.DATABASE_URL) {
  if (allowInMemoryFallback) {
    console.warn(
      'Aviso: DATABASE_URL não definida; usando InMemoryGameStore porque ALLOW_IN_MEMORY_FALLBACK=true.'
    );
    gameStore = new InMemoryGameStore();
  } else {
    console.error(
      'Erro fatal: DATABASE_URL não definida. Em produção (ou sem ALLOW_IN_MEMORY_FALLBACK=true), o PostgreSQL é obrigatório.'
    );
    process.exit(1);
  }
} else {
  try {
    await prisma.$connect();
    gameStore = new PrismaGameStore(prisma);
    console.log('Persistência ativa: PostgreSQL (PrismaGameStore)');
  } catch (err) {
    if (allowInMemoryFallback) {
      console.warn(
        'Aviso: PostgreSQL inacessível; usando InMemoryGameStore porque ALLOW_IN_MEMORY_FALLBACK=true.',
        err instanceof Error ? err.message : String(err)
      );
      gameStore = new InMemoryGameStore();
    } else {
      console.error(
        'Erro fatal: não foi possível conectar ao PostgreSQL e o fallback em memória está desabilitado.',
        err instanceof Error ? err.message : String(err)
      );
      process.exit(1);
    }
  }
}

const { graph, metrics } = loadWordGraphFromConsolidated(rootDir);
const activePrisma = gameStore instanceof PrismaGameStore ? prisma : null;
const playerStore = activePrisma ? new PrismaPlayerStore(activePrisma) : new InMemoryPlayerStore();
const roomStore = activePrisma
  ? new PrismaRoomStore(activePrisma)
  : new InMemoryRoomStore(async () => null);
const multiplayerStore = activePrisma
  ? new PrismaMultiplayerStore(activePrisma)
  : new InMemoryMultiplayerStore(async (code) => roomStore.getRoomByCode(code));
const multiplayerSseHub = new MultiplayerSseHub();

const recoveredTimers = await multiplayerSseHub.recoverActiveTimers(multiplayerStore);
if (recoveredTimers > 0) {
  console.log(`Timers de turno recuperados após reinicialização: ${recoveredTimers}`);
}

const duelStore = activePrisma ? new PrismaDuelStore(activePrisma) : null;
const duelSseHub = new DuelSseHub();
if (duelStore) {
  const duelGenerator = new ChallengeGenerator(graph);
  const recoveredDuelTimers = await duelSseHub.recoverActiveTimers({
    store: duelStore,
    generator: duelGenerator,
    graph,
    roomStore,
  });
  if (recoveredDuelTimers > 0) {
    console.log(`Timers de duelo recuperados após reinicialização: ${recoveredDuelTimers}`);
  }
}

const app = await buildApp({
  graph,
  gameStore,
  playerStore,
  roomStore,
  multiplayerStore,
  multiplayerSseHub,
  duelStore,
  duelSseHub,
  prisma: activePrisma,
  corsOrigin,
  logger: true,
});

app.log.info(
  `Grafo lexical carregado: ${metrics.wordCount} palavras (4-7 letras) em ${metrics.loadTimeMs}ms`
);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info(`Recebido ${signal}; encerrando servidor...`);
  try {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port, host });
  app.log.info(`API rodando em http://${host}:${port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
