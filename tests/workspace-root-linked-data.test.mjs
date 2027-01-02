// tests/workspace-root-linked-data.test.mjs — a tracker in a linked data/
// folder keeps the workspace it is configured in.
//
// resolveTrackerPath() follows links, which the tracker lock needs. The scripts
// then took the workspace from that real path, so with `data/` or only
// `data/applications.md` as a link they looked for `reports/`, `jds/` and
// `cv.md` beside the link's target:
//
//   - outcome.mjs saved "posting could not be reached" and "No CV source file
//     found" and exited 0, with the posting and the CV in the workspace;
//   - debrief-sync.mjs --dealbreaker stopped with "report ... was not found";
//   - tracker.mjs left the pay columns of its index empty, with the report a
//     row links right there.
//
// A target that is a workspace of its own is still used as one. What the scripts
// saved beside the link's target before is still found: a posting, the PDF
// index, the hired-share answers and the outcome journals.
//
// Every script runs in its own process with only the settings a check names, so the
// runner's own settings stay as they are.
import { pass, fail, warn, ROOT, NODE, isolatedBatchStatePath } from './helpers.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const REPORT = 'reports/012-acme-2026-10-01.md';
const CAPTURE = '%PDF capture for report 12';
const CV = '# Fictional Person\n\nPlatform engineer.\n';
const TRACKER = [
  '| # | Date | Company | Role | Score | Status | PDF | Report | Notes | URL |',
  '|---|---|---|---|---|---|---|---|---|---|',
  `| 4 | 2026-10-01 | Acme | Platform Engineer | 4.2/5 | Interview | ❌ | [12](../${REPORT}) | applied | |`,
  '',
].join('\n');
const REPORT_TEXT = `# Evaluation: Acme — Platform Engineer

**Score:** 4.2/5
**URL:** https://jobs.acme.example/platform
**Legitimacy:** High

## Machine Summary

\`\`\`yaml
company: "Acme"
role: "Platform Engineer"
score: 4.2
final_decision: "Apply"
hard_stops: []
soft_gaps: []
advertised_comp: "$150K-$200K"
comp_source: "jd_stated"
comp_min: 150000
comp_max: 200000
comp_currency: "USD"
comp_period: "year"
comp_type: "base"
\`\`\`
`;

// How the workspace reaches its tracker. `plain` is the control.
const SHAPES = {
  plain: 'a plain data/ folder',
  folder: 'data/ linked to a folder called data',
  renamed: 'data/ linked to a folder with another name',
  file: 'only applications.md linked',
};

class NoSymlinks extends Error {}

function link(target, path, type) {
  try {
    symlinkSync(target, path, type);
  } catch (err) {
    if (err.code === 'EPERM' || err.code === 'EACCES') throw new NoSymlinks(err.code);
    throw err;
  }
}

/**
 * Build a workspace of the given shape. With `tracker: false` the data folder
 * is there but holds no tracker yet.
 * @returns {{box: string, ws: string, trackerFile: string}} `ws` with its links followed.
 */
function build(shape, { tracker = true } = {}) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'ws-root-linked-')));
  try {
    return lay(box, shape, tracker);
  } catch (err) {
    rmSync(box, { recursive: true, force: true });
    throw err;
  }
}

function lay(box, shape, tracker) {
  const ws = join(box, 'ws');
  mkdirSync(ws);
  let dataDir = join(ws, 'data');
  if (shape === 'folder' || shape === 'renamed') {
    dataDir = join(box, 'elsewhere', shape === 'folder' ? 'data' : 'store');
    mkdirSync(dataDir, { recursive: true });
    // A junction needs no extra rights on Windows.
    link(dataDir, join(ws, 'data'), 'junction');
  } else {
    mkdirSync(dataDir);
  }
  let trackerFile = join(dataDir, 'applications.md');
  if (shape === 'file') {
    trackerFile = join(box, 'elsewhere', 'store', 'applications.md');
    mkdirSync(join(box, 'elsewhere', 'store'), { recursive: true });
    writeFileSync(trackerFile, TRACKER);
    link(trackerFile, join(ws, 'data', 'applications.md'), 'file');
  } else if (tracker) {
    writeFileSync(trackerFile, TRACKER);
  }
  fill(ws);
  return { box, ws, trackerFile };
}

/** The report, the saved posting and the CV of application #4. */
function fill(root) {
  for (const dir of ['reports', 'jds', 'output']) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, REPORT), REPORT_TEXT);
  writeFileSync(join(root, 'jds', '012-2026-10-01_acme_platform-engineer_0123456789abcdef.pdf'), CAPTURE);
  writeFileSync(join(root, 'cv.md'), CV);
}

/** Queue one evaluation for merge-tracker.mjs, with its report in the workspace. */
function addGlobex(ws) {
  const additions = join(ws, 'batch', 'tracker-additions');
  mkdirSync(additions, { recursive: true });
  writeFileSync(join(ws, 'reports', '013-globex-2026-10-02.md'), '# Evaluation: Globex\n\n**URL:** https://jobs.globex.example/7\n');
  writeFileSync(join(additions, '013-globex.tsv'), [
    'num\tdate\tcompany\trole\tstatus\tscore\tpdf\treport\tnotes',
    '13\t2026-10-02\tGlobex\tData Engineer\tEvaluated\t4.0/5\t❌\t[13](reports/013-globex-2026-10-02.md)\tgood',
    '',
  ].join('\n'));
}
const GLOBEX_LINK = '[13](../reports/013-globex-2026-10-02.md)';

/** The runner's environment with every CAREER_OPS_* setting replaced by `settings`. */
function childEnv(settings) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('CAREER_OPS_')) delete env[key];
  return { ...env, ...settings };
}

function run(args, settings, cwd) {
  return spawnSync(NODE, args, { cwd, encoding: 'utf8', timeout: 120_000, env: childEnv(settings) });
}

/**
 * merge-tracker.mjs on the workspace. Its batch state is pinned to the
 * workspace: left unset, the merge reads the checkout's batch/batch-state.tsv,
 * and a failed row for report 13 in a developer's own file refuses the row.
 */
function merge(ws) {
  const settings = { CAREER_OPS_ROOT: ws, CAREER_OPS_BATCH_STATE: isolatedBatchStatePath(join(ws, 'batch', 'tracker-additions')) };
  return run([join(ROOT, 'merge-tracker.mjs')], settings, ws);
}

const said = (r) => `exit ${r.status}: ${r.stdout}${r.stderr}`.slice(0, 600);

/** What tracker-utils.mjs answers in a process configured with `settings`. */
function probe(settings, cwd) {
  const script = [
    `const u = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'tracker-utils.mjs')).href)});`,
    `const p = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'path-resolver.mjs')).href)});`,
    'const tracker = u.resolveTrackerPath(p.getDataRoot());',
    'console.log(JSON.stringify({',
    '  tracker,',
    '  root: u.resolveWorkspaceRoot(tracker),',
    '  forChild: p.trackerPathForChild(tracker),',
    '  pdfIndex: u.resolvePdfIndexPath(tracker),',
    '  firstMerge: u.resolveWorkspaceRoot(p.canonicalizeTrackerPath(p.resolveTrackerPathForWrite(p.getDataRoot()))),',
    '}));',
  ].join('\n');
  const r = run(['--input-type=module', '-e', script], settings, cwd);
  assert.equal(r.status, 0, said(r));
  return JSON.parse(r.stdout);
}

/** Run `body` on a fresh workspace; a filesystem without symlinks skips it. */
function check(name, shape, body, options) {
  let built;
  try {
    built = build(shape, options);
    body(built);
    pass(name);
  } catch (err) {
    if (err instanceof NoSymlinks) warn(`${name}: skipped, this account cannot create a symlink (${err.message})`);
    else fail(`${name} — ${err.message}`);
  } finally {
    if (built) rmSync(built.box, { recursive: true, force: true });
  }
}

console.log('\nA tracker in a linked data/ folder keeps the workspace it is configured in');

/** outcome.mjs with archive-posting.mjs stubbed: it would start a browser. */
function recordOutcome(box, ws) {
  const preload = join(box, 'preload.mjs');
  writeFileSync(preload, [
    "import cp from 'node:child_process';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'const real = cp.execFileSync;',
    'cp.execFileSync = function (file, args, options) {',
    "  if (Array.isArray(args) && String(args[0]).endsWith('archive-posting.mjs')) throw new Error('archive-posting stubbed in test');",
    '  return real.call(this, file, args, options);',
    '};',
    'syncBuiltinESMExports();',
    '',
  ].join('\n'));
  return run(['--import', pathToFileURL(preload).href, join(ROOT, 'outcome.mjs'), '4', 'rejected', '--json'], { CAREER_OPS_ROOT: ws }, ws);
}

for (const shape of Object.keys(SHAPES)) {
  const label = SHAPES[shape];

  check(`${label}: the workspace and the PDF index are the configured ones`, shape, ({ ws }) => {
    const got = probe({ CAREER_OPS_ROOT: ws }, ws);
    assert.equal(got.root, ws);
    assert.equal(got.pdfIndex, join(ws, 'data', 'pdf-index.tsv'));
    assert.equal(got.firstMerge, ws, 'the path a first merge creates names the same workspace');
  });

  check(`${label}: outcome.mjs archives the saved posting and the CV`, shape, ({ box, ws }) => {
    // The capture is there, so archive-posting.mjs is never needed: the stub
    // only makes a wrong lookup fail fast.
    const r = recordOutcome(box, ws);
    assert.equal(r.status, 0, said(r));
    const dir = join(ws, 'data', 'outcomes', '4_acme_platform-engineer');
    assert.equal(realpathSync(JSON.parse(r.stdout).outcomeDir), realpathSync(dir), 'the journal is under the workspace data/');
    assert.equal(existsSync(join(dir, 'posting_missing.md')), false, 'no "posting missing" stub');
    assert.equal(readFileSync(join(dir, 'posting.pdf'), 'utf8'), CAPTURE);
    assert.match(readFileSync(join(dir, 'submitted_cv.md'), 'utf8'), /Platform engineer\./);
  });

  check(`${label}: debrief-sync.mjs finds the row's report`, shape, ({ ws }) => {
    const r = run([join(ROOT, 'debrief-sync.mjs'), '--app', '4', '--dealbreaker', 'No on-site roles outside the home city'], { CAREER_OPS_ROOT: ws }, ws);
    assert.equal(r.status, 0, said(r));
    assert.match(readFileSync(join(ws, REPORT), 'utf8'), /No on-site roles outside the home city/);
  });

  check(`${label}: tracker.mjs reads the pay of the report a row links`, shape, ({ ws }) => {
    const r = run([join(ROOT, 'tracker.mjs'), 'query', '--json'], { CAREER_OPS_ROOT: ws }, ws);
    assert.equal(r.status, 0, said(r));
    assert.equal(JSON.parse(r.stdout)[0].comp_min, 150000);
  });

  check(`${label}: merge-tracker.mjs writes a report link that opens from data/`, shape, ({ ws, trackerFile }) => {
    addGlobex(ws);
    const r = merge(ws);
    assert.equal(r.status, 0, said(r));
    const row = readFileSync(trackerFile, 'utf8').split('\n').find((line) => line.includes('Globex'));
    assert.ok(row, `no Globex row: ${said(r)}`);
    assert.ok(row.includes(GLOBEX_LINK), row);
  });

  check(`${label}: followup-cadence.mjs finds the report a row links`, shape, ({ ws }) => {
    const r = run([join(ROOT, 'followup-cadence.mjs'), '--json'], { CAREER_OPS_ROOT: ws }, ws);
    assert.equal(r.status, 0, said(r));
    assert.ok(r.stdout.includes(`"reportPath": "${REPORT}"`), said(r));
  });
}

for (const shape of Object.keys(SHAPES)) {
  check(`${SHAPES[shape]}: a script started by another one uses the same workspace`, shape, ({ ws, trackerFile }) => {
    const { forChild } = probe({ CAREER_OPS_ROOT: ws }, ws);
    const child = probe({ CAREER_OPS_ROOT: ws, CAREER_OPS_TRACKER: forChild }, ws);
    assert.equal(child.tracker, trackerFile);
    assert.equal(child.root, ws);
  });
}

check('data/ linked to an empty folder called data: the first merge writes the same link', 'folder', ({ box, ws }) => {
  addGlobex(ws);
  const r = merge(ws);
  assert.equal(r.status, 0, said(r));
  const created = readFileSync(join(box, 'elsewhere', 'data', 'applications.md'), 'utf8');
  assert.ok(created.includes(GLOBEX_LINK), created);
}, { tracker: false });

check('a script handed the tracker\'s real path in CAREER_OPS_TRACKER names the same workspace', 'folder', ({ ws, trackerFile }) => {
  // reply-watch.mjs and check-liveness.mjs start set-status.mjs this way.
  const got = probe({ CAREER_OPS_ROOT: ws, CAREER_OPS_TRACKER: trackerFile }, ws);
  assert.equal(got.tracker, trackerFile);
  assert.equal(got.root, ws);
});

// What must stay as it is.

/** Move the saved posting beside the link's target, where a move to Interview used to save it. */
function moveCaptureBesideTarget(box, ws) {
  const name = readdirSync(join(ws, 'jds'))[0];
  mkdirSync(join(box, 'elsewhere', 'jds'));
  renameSync(join(ws, 'jds', name), join(box, 'elsewhere', 'jds', name));
}

check('a posting saved beside the link\'s target is still archived with an outcome', 'folder', ({ box, ws }) => {
  moveCaptureBesideTarget(box, ws);
  const r = recordOutcome(box, ws);
  assert.equal(r.status, 0, said(r));
  const dir = join(ws, 'data', 'outcomes', '4_acme_platform-engineer');
  assert.equal(readFileSync(join(dir, 'posting.pdf'), 'utf8'), CAPTURE);
});

check('a posting saved beside the link\'s target is not archived a second time', 'folder', ({ box, ws }) => {
  moveCaptureBesideTarget(box, ws);
  // The row has no URL, so a lookup that misses the capture answers "no-url"
  // and never starts archive-posting.mjs.
  const script = [
    `const h = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'lib', 'status-hooks.mjs')).href)});`,
    `const u = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'tracker-utils.mjs')).href)});`,
    `const p = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'path-resolver.mjs')).href)});`,
    `const row = { num: 4, company: 'Acme', role: 'Platform Engineer', report: ${JSON.stringify(`[12](../${REPORT})`)}, notes: 'applied', url: '' };`,
    'console.log(JSON.stringify(h.archiveJdOnInterview(row, { trackerPath: u.resolveTrackerPath(p.getDataRoot()), json: true })));',
  ].join('\n');
  const r = run(['--input-type=module', '-e', script], { CAREER_OPS_ROOT: ws }, ws);
  assert.equal(r.status, 0, said(r));
  assert.deepEqual(JSON.parse(r.stdout), { attempted: false, reason: 'already-captured' });
});

// Files saved before the workspace was kept are in <box>/elsewhere/store/data.
const LINKED = ['renamed', 'file'];
const SAVED_PDF_ROW = '12\toutput/cv-acme.pdf\t\tletter\t2026-10-02\tcv\n';

/** Save `text` as `name` in the data/ folder beside the real tracker. */
function saveBeside(box, name, text) {
  const file = join(box, 'elsewhere', 'store', 'data', name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

function hire(trackerFile) {
  writeFileSync(trackerFile, TRACKER.replace('| Interview |', '| Hired |'));
}

function hiredShare(ws, ...args) {
  const r = run([join(ROOT, 'hired-share.mjs'), ...args], { CAREER_OPS_ROOT: ws }, ws);
  assert.equal(r.status, 0, said(r));
  return r.stdout;
}

const NEVER = JSON.stringify({ byReport: { 12: { status: 'never', askedAt: '2026-10-03T00:00:00.000Z' } } });

for (const shape of LINKED) {
  const label = SHAPES[shape];

  check(`${label}: a PDF index saved beside the real tracker stays in use`, shape, ({ box, ws }) => {
    writeFileSync(join(ws, 'output', 'cv-acme.pdf'), '%PDF-1.4 made up');
    const index = saveBeside(box, 'pdf-index.tsv', SAVED_PDF_ROW);
    // One in the workspace's own data/ is older: nothing read it while the other was kept.
    writeFileSync(join(ws, 'data', 'pdf-index.tsv'), SAVED_PDF_ROW.replace('cv-acme', 'cv-old'));
    assert.equal(probe({ CAREER_OPS_ROOT: ws }, ws).pdfIndex, index);
    const r = run([join(ROOT, 'find.mjs'), 'acme', '--json'], { CAREER_OPS_ROOT: ws }, ws);
    assert.equal(r.status, 0, said(r));
    assert.match(r.stdout, /output\/cv-acme\.pdf/);
  });

  check(`${label}: a "never ask again" saved beside the real tracker is still honoured`, shape, ({ box, ws, trackerFile }) => {
    hire(trackerFile);
    const state = saveBeside(box, '.hired-share-state.json', NEVER);
    assert.deepEqual(JSON.parse(hiredShare(ws, '--status')).askable, []);
    hiredShare(ws, '--report', '12', '--mark', 'shared');
    assert.equal(JSON.parse(readFileSync(state, 'utf8')).byReport[12].status, 'shared', 'the answer is written where the file is');
    assert.equal(existsSync(join(ws, 'data', '.hired-share-state.json')), false, 'and not split over two files');
  });

  check(`${label}: a "never ask again" in either of two files holds`, shape, ({ box, ws, trackerFile }) => {
    hire(trackerFile);
    saveBeside(box, '.hired-share-state.json', JSON.stringify({ byReport: { 12: { status: 'later', askedAt: '2026-09-01T00:00:00.000Z' } } }));
    for (const byReport of [
      JSON.parse(NEVER).byReport,
      { 12: { status: 'never' } }, // no date to compare
      { '012': { status: 'never', askedAt: '2026-09-15T00:00:00.000Z' }, 12: { status: 'later', askedAt: '2026-09-20T00:00:00.000Z' } },
    ]) {
      writeFileSync(join(ws, 'data', '.hired-share-state.json'), JSON.stringify({ byReport }));
      const { askable } = JSON.parse(hiredShare(ws, '--status'));
      assert.deepEqual(askable, [], JSON.stringify(byReport));
    }
  });

  check(`${label}: a first answer is saved in the workspace's own data/`, shape, ({ ws, trackerFile }) => {
    hire(trackerFile);
    hiredShare(ws, '--report', '12', '--mark', 'never');
    assert.match(readFileSync(join(ws, 'data', '.hired-share-state.json'), 'utf8'), /"never"/);
  });

  check(`${label}: an outcome journal saved beside the real tracker goes on there`, shape, ({ box, ws }) => {
    const log = saveBeside(box, join('outcomes', '4_acme_platform-engineer', 'outcome.md'),
      '# Outcome\n\n## Entry: 2026-10-02\n\n- **Date**: 2026-10-02\n- **Outcome Type**: interview_progress\n');
    const r = recordOutcome(box, ws);
    assert.equal(r.status, 0, said(r));
    assert.equal(realpathSync(JSON.parse(r.stdout).outcomeDir), dirname(log));
    const types = [...readFileSync(log, 'utf8').matchAll(/\*\*Outcome Type\*\*: (\S+)/g)].map((m) => m[1]);
    assert.deepEqual(types, ['interview_progress', 'rejected']);
    assert.equal(existsSync(join(ws, 'data', 'outcomes')), false, 'no second journal folder');
  });

  check(`${label}: calibrate.mjs reads the journals beside the real tracker and in the workspace`, shape, ({ box, ws, trackerFile }) => {
    // Both rows say Rejected. Only their journals say that they reached an interview.
    writeFileSync(trackerFile, `${TRACKER.replace('| Interview |', '| Rejected |')}| 5 | 2026-10-01 | Globex | Data Engineer | 4.2/5 | Rejected | ❌ | | | |\n`);
    const journal = '# Outcome\n\n## Entry: 2026-10-02\n\n- **Date**: 2026-10-02\n- **Outcome Type**: interview_progress\n';
    saveBeside(box, join('outcomes', '4_acme_platform-engineer', 'outcome.md'), journal);
    const own = join(ws, 'data', 'outcomes', '5_globex_data-engineer');
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, 'outcome.md'), `${journal}\n## Entry: 2026-10-03\n\n- **Date**: 2026-10-03\n- **Outcome Type**: rejected\n`);
    const r = run([join(ROOT, 'calibrate.mjs'), '--json'], { CAREER_OPS_ROOT: ws }, ws);
    assert.equal(r.status, 0, said(r));
    assert.equal(JSON.parse(r.stdout).bands.reduce((sum, band) => sum + band.interviews, 0), 2, r.stdout);
  });
}

for (const shape of LINKED) {
  check(`${SHAPES[shape]}: of two journals for one row, the one beside the real tracker stays in use`, shape, ({ box, ws }) => {
    const entry = (type) => `## Entry: 2026-10-02\n\n- **Date**: 2026-10-02\n- **Outcome Type**: ${type}\n`;
    const name = join('4_acme_platform-engineer', 'outcome.md');
    const used = saveBeside(box, join('outcomes', name), entry('interview_progress'));
    const own = join(ws, 'data', 'outcomes', name);
    mkdirSync(dirname(own), { recursive: true });
    writeFileSync(own, entry('rejected'));
    utimesSync(used, new Date(1e12), new Date(1e12)); // older than the other one
    const r = recordOutcome(box, ws);
    assert.equal(r.status, 0, said(r));
    assert.equal(realpathSync(JSON.parse(r.stdout).outcomeDir), dirname(used));
    assert.match(r.stderr, /has 2 outcome directories/);
  });

  check(`${SHAPES[shape]}: CAREER_OPS_TRACKER naming the real tracker keeps the folder that holds it`, shape, ({ box, ws, trackerFile }) => {
    const store = join(box, 'elsewhere', 'store');
    const got = probe({ CAREER_OPS_ROOT: ws, CAREER_OPS_TRACKER: trackerFile }, ws);
    assert.equal(got.root, store);
    assert.equal(got.pdfIndex, join(store, 'data', 'pdf-index.tsv'));
    assert.equal(got.forChild, trackerFile);
  });

  check(`${SHAPES[shape]}: outcome folders that cannot be read stop the outcome`, shape, ({ box, ws }) => {
    const outcomes = join(box, 'elsewhere', 'store', 'data', 'outcomes');
    mkdirSync(dirname(outcomes), { recursive: true });
    link(outcomes, outcomes, 'file'); // ELOOP, for the superuser too
    const r = recordOutcome(box, ws);
    assert.equal(r.status, 1, said(r));
    assert.equal(existsSync(join(ws, 'data', 'outcomes')), false, 'no second journal');
  });
}

check('a file beside the real tracker that cannot be read counts as there', 'renamed', ({ box, ws }) => {
  // A link to itself fails with ELOOP for every account, the superuser included.
  const index = join(box, 'elsewhere', 'store', 'data', 'pdf-index.tsv');
  mkdirSync(dirname(index));
  link(index, index, 'file');
  assert.equal(probe({ CAREER_OPS_ROOT: ws }, ws).pdfIndex, index);
});

check('only applications.md linked into another workspace: that workspace is still the one used', 'file', ({ box, ws }) => {
  const other = join(box, 'elsewhere', 'store');
  fill(other);
  const got = probe({ CAREER_OPS_ROOT: ws }, ws);
  assert.equal(got.root, other);
  assert.equal(got.pdfIndex, join(other, 'data', 'pdf-index.tsv'));
});

check('data/ linked into another workspace: that workspace is still the one used', 'folder', ({ box, ws }) => {
  // The link's target has a reports/ of its own, with the row's report in it.
  const other = join(box, 'elsewhere');
  fill(other);
  rmSync(join(ws, REPORT));
  const got = probe({ CAREER_OPS_ROOT: ws }, ws);
  assert.equal(got.root, other);
  const r = run([join(ROOT, 'debrief-sync.mjs'), '--app', '4', '--dealbreaker', 'No on-site roles outside the home city'], { CAREER_OPS_ROOT: ws }, ws);
  assert.equal(r.status, 0, said(r));
  assert.match(readFileSync(join(other, REPORT), 'utf8'), /No on-site roles outside the home city/);
});

check('CAREER_OPS_TRACKER pointed at another workspace still moves the whole set there', 'folder', ({ box, ws }) => {
  const other = join(box, 'other');
  mkdirSync(join(other, 'data'), { recursive: true });
  writeFileSync(join(other, 'data', 'applications.md'), TRACKER);
  const got = probe({ CAREER_OPS_ROOT: ws, CAREER_OPS_TRACKER: join(other, 'data', 'applications.md') }, ws);
  assert.equal(got.root, other);
  assert.equal(got.pdfIndex, join(other, 'data', 'pdf-index.tsv'));
});

check('a data root reached through a linked folder keeps the spelling with links followed', 'plain', ({ box, ws }) => {
  const viaLink = join(box, 'via-link');
  link(ws, viaLink, 'junction');
  const got = probe({ CAREER_OPS_ROOT: viaLink }, ws);
  assert.equal(got.root, ws);
});

check('a root applications.md that is a link stays with the folder beside its target', 'plain', ({ box, ws }) => {
  rmSync(join(ws, 'data'), { recursive: true });
  const real = join(box, 'elsewhere', 'store', 'applications.md');
  mkdirSync(join(box, 'elsewhere', 'store'), { recursive: true });
  writeFileSync(real, TRACKER);
  link(real, join(ws, 'applications.md'), 'file');
  const got = probe({ CAREER_OPS_ROOT: ws }, ws);
  assert.equal(got.tracker, real);
  assert.equal(got.root, join(box, 'elsewhere', 'store'));
});
