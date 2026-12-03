import { parseArgs } from 'node:util';
import path from 'node:path';
import { serverDir } from '../src/config.js';
import { loadContent } from '../src/content.js';
try {
  const { values } = parseArgs({ options: { dir: { type: 'string' } } });
  const dir = values.dir
    ? path.resolve(values.dir)
    : path.resolve(serverDir, process.env.CONTENT_DIR || '../data/content');
  const { line, stations, products, warnings } = loadContent(dir);
  for (const warning of warnings) console.warn(warning);
  console.log(
    'Valid content: %d line stations, %d station files, %d products',
    line.stations.length,
    stations.size,
    products.size,
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
