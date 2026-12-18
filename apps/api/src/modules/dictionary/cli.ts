import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDictionaryImport } from './importer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../../../..');

const dryRun = process.argv.includes('--dry-run');
const skipDb = process.argv.includes('--skip-db');

const result = await runDictionaryImport({
  rootDir,
  dryRun,
  persistToDb: !skipDb,
});

console.log('=== Importação Lexical Concluída ===');
console.log(JSON.stringify(result.stats, null, 2));
console.log(`Estatísticas salvas em: ${result.statsFilePath}`);
console.log(`Persistido no PostgreSQL: ${result.persistedToDb}`);
if (result.dbError) {
  console.warn(`Aviso PostgreSQL: ${result.dbError}`);
}
