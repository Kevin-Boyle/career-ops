// Does a directory made right after another was removed get its number? How often do the times match too?
import fs from 'node:fs'; import { join } from 'node:path'; import os from 'node:os';
for (const base of [process.cwd(), os.tmpdir(), '/dev/shm']) for (const guard of [true, false]) {
  if (!fs.existsSync(base)) continue;
  const dir = fs.mkdtempSync(join(base, 'facts-')), l = join(dir, 'f.lock'), g = l + '.recover';
  const make = () => { fs.mkdirSync(l); const s = fs.statSync(l, { bigint: true }); fs.writeFileSync(join(l, 'owner.json'), '{}'); return [s, fs.statSync(l, { bigint: true })]; };
  let n = 0, ino = 0, birth = 0, mtime = 0;
  for (; n < 5000; n++) {
    const [a, a2] = make(); if (guard) fs.mkdirSync(g);
    fs.rmSync(l, { recursive: true }); const [b, b2] = make();
    if (a.ino === b.ino) { ino++; if (a.birthtimeNs === b.birthtimeNs) birth++; if (a2.mtimeNs === b2.mtimeNs) mtime++; }
    fs.rmSync(l, { recursive: true }); if (guard) fs.rmdirSync(g);
  }
  fs.rmSync(dir, { recursive: true });
  console.log(`FACTS ${base} guard=${guard}: same number ${ino} of ${n}; of those same birth time ${birth}, same mtime ${mtime}`);
}
