import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = process.argv[2];
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.glb':'model/gltf-binary', '.hdr':'application/octet-stream', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml', '.wasm':'application/wasm' };
createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = join(root, normalize(p).replace(/^([.][.][/\\])+/, ''));
    const s = await stat(f);
    if (!s.isFile()) throw new Error('not file');
    const buf = await readFile(f);
    res.writeHead(200, { 'content-type': types[extname(f).toLowerCase()] ?? 'application/octet-stream' });
    res.end(buf);
  } catch { res.writeHead(404); res.end('404'); }
}).listen(5178, '127.0.0.1', () => console.log('listening 5178'));
