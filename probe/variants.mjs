// Writes main.mjs, birth.mjs and stamp.mjs next to this file from lib/dir-lock.mjs.
import fs from 'node:fs';
const at = (n) => new URL(n, import.meta.url);
const src = fs.readFileSync(at('../lib/dir-lock.mjs'), 'utf8');
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('not once: ' + a); return s.replace(a, () => b); };
fs.writeFileSync(at('main.mjs'), src);
fs.writeFileSync(at('birth.mjs'), swap(src, '&& (left.ino !== 0 || left.birthtimeMs === right.birthtimeMs)', '&& left.birthtimeMs === right.birthtimeMs'));
let s = swap(src, '${st.ino}|${st.birthtimeMs}`', '${st.ino}|${st.birthtimeMs}|${st.mtimeMs}`');
s = swap(s, 'const judged = statOrNull(lockDir);', 'const judged = lockFingerprint(lockDir);');
s = swap(s, '&& sameLockDirectory(judged, statOrNull(lockDir) ?? {})) {', '&& judged === lockFingerprint(lockDir)) {');
fs.writeFileSync(at('stamp.mjs'), s);
