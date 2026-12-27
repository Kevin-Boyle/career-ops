// Nothing forced: 40 processes add a line each under the lock and end. Variants take turns on one machine.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import { join } from 'node:path';
const end = Date.now() + Number(process.argv[2]) * 1000, N = 40, w = new URL('w.mjs', import.meta.url).pathname;
const ram = fs.existsSync('/dev/shm') ? '/dev/shm' : os.tmpdir(), t = { main: [0, 0, 0, 0], stamp: [0, 0, 0, 0] };
while (Date.now() < end) for (const v of ['main', 'stamp']) {
  const dir = fs.mkdtempSync(join(process.cwd(), 'nat-')), out = fs.mkdtempSync(join(ram, 'nat-')); fs.writeFileSync(join(dir, 'data.txt'), '');
  const all = Array.from({ length: N }, (_, i) => new Promise((ok) => spawn(process.execPath, [w, String(i), dir, out, new URL(v + '.mjs', import.meta.url).href], { stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', ok)));
  while (fs.readdirSync(out).length < N) await new Promise((r) => setTimeout(r, 5));
  fs.writeFileSync(join(out, 'go'), ''); const codes = await Promise.all(all);
  const h = fs.readdirSync(out).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(join(out, f), 'utf8')).map(BigInt)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  let over = 0, last = 0n; for (const [a, b] of h) { if (a < last) over++; if (b > last) last = b; }
  const lines = fs.readFileSync(join(dir, 'data.txt'), 'utf8').split('\n').filter(Boolean).length;
  t[v][0]++; t[v][1] += over > 0; t[v][2] += lines < N; t[v][3] += codes.some(Boolean);
  if (over || lines < N) console.log(`${v} round ${t[v][0]}: ${over} overlaps, ${N - lines} lines lost`);
  fs.rmSync(dir, { recursive: true }); fs.rmSync(out, { recursive: true });
}
for (const v in t) console.log(`NATURAL ${v}: ${t[v][0]} rounds of ${N}; two holders in ${t[v][1]}; a line lost in ${t[v][2]}; a process failed in ${t[v][3]}`);
