// A = first holder, B = takes the lock right after A, C = the waiter that judges A's lock.
// Flags live outside the lock's folder, so they cannot take the number that A's lock frees.
import fs from 'node:fs'; import { join } from 'node:path';
const [,, role, dir, flags, mod, hold] = process.argv;
const lockDir = join(dir, 'f.lock'), data = join(dir, 'data.txt'), flag = (n) => join(flags, n);
const spin = (n) => { while (!fs.existsSync(flag(n))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2); };
if (role === 'C') { // C loses the CPU between reading A's stamp and asking whether A is alive
  const kill = process.kill.bind(process); let once = false;
  process.kill = (pid, sig) => { if (!once && sig === 0) { once = true; fs.writeFileSync(flag('c-paused'), ''); spin('b-holds'); } return kill(pid, sig); };
}
const { acquireDirLock } = await import(mod);
if (role === 'B') spin('a-gone');
const l = await acquireDirLock(lockDir, { timeoutMs: 8000, retryMs: 80, staleMs: 30000 });
const enter = process.hrtime.bigint(), ino = fs.statSync(lockDir).ino;
const before = fs.readFileSync(data, 'utf8');
if (role === 'A') { fs.writeFileSync(flag('a-holds'), ''); spin('c-paused'); }
if (role === 'B') { fs.writeFileSync(flag('b-holds'), ''); const t = Date.now() + Number(hold); while (Date.now() < t); }
fs.writeFileSync(data, before + role + '\n');
fs.writeFileSync(flag(role + '.json'), JSON.stringify({ ino, enter: String(enter), exit: String(process.hrtime.bigint()) }));
l.release();
