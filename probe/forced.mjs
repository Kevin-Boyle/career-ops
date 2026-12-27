// Real processes, real numbers from the disk. Only the waiter's pause is forced.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import { join } from 'node:path';
const p = new URL('p.mjs', import.meta.url).pathname, ram = fs.existsSync('/dev/shm') ? '/dev/shm' : os.tmpdir();
for (const v of ['main', 'birth', 'stamp']) for (const base of [process.cwd(), ...(fs.existsSync('/dev/shm') ? ['/dev/shm'] : [])]) {
  let same = 0, bad = 0, lost = 0; const N = 30;
  for (let i = 0; i < N; i++) {
    const dir = fs.mkdtempSync(join(base, 'forced-')), flags = fs.mkdtempSync(join(ram, 'flags-'));
    fs.writeFileSync(join(dir, 'data.txt'), '');
    const go = (r) => new Promise((ok) => spawn(process.execPath, [p, r, dir, flags, new URL(v + '.mjs', import.meta.url).href, '400'], { stdio: 'inherit' }).on('exit', ok));
    const a = go('A').then(() => fs.writeFileSync(join(flags, 'a-gone'), ''));
    while (!fs.existsSync(join(flags, 'a-holds'))) await new Promise((r) => setTimeout(r, 2));
    await Promise.all([a, go('B'), go('C')]);
    const [ja, b, c] = ['A', 'B', 'C'].map((r) => JSON.parse(fs.readFileSync(join(flags, r + '.json'), 'utf8')));
    if (ja.ino === b.ino) same++;
    if (BigInt(c.enter) < BigInt(b.exit)) bad++;
    if (fs.readFileSync(join(dir, 'data.txt'), 'utf8').trim().split('\n').length < 3) lost++;
    fs.rmSync(dir, { recursive: true }); fs.rmSync(flags, { recursive: true });
  }
  console.log(`FORCED ${v} on ${base}: B got A's number ${same} of ${N}; two holders at once ${bad}; a line lost ${lost}`);
}
