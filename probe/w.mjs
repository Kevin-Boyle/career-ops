import fs from 'node:fs'; import { join } from 'node:path';
const [,, id, dir, out, mod] = process.argv; const { acquireDirLock } = await import(mod);
fs.writeFileSync(join(out, 'ready' + id), ''); while (!fs.existsSync(join(out, 'go')));
const l = await acquireDirLock(join(dir, 'f.lock'), { timeoutMs: 20000, retryMs: 20, staleMs: 30000 });
const enter = process.hrtime.bigint(), d = join(dir, 'data.txt'), before = fs.readFileSync(d, 'utf8');
const t = Date.now() + 3; while (Date.now() < t); fs.writeFileSync(d, before + id + '\n');
const exit = process.hrtime.bigint(); l.release();
fs.writeFileSync(join(out, id + '.json'), JSON.stringify([String(enter), String(exit)]));
