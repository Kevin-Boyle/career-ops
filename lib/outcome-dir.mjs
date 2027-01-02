/**
 * outcome-dir.mjs — find the ONE journal directory for a tracked application.
 *
 * `outcome.mjs` stores an application's outcome journal and artifacts in
 * `data/outcomes/{num}_{company_slug}_{role_slug}/`, and the journal inside it
 * is append-only: "the LAST `## Entry:` block is the current truth"
 * (calibrate.mjs's parseOutcomeJournal).
 *
 * The directory name was derived from the tracker row's CURRENT text every
 * time, so editing the Role cell between two recordings — normalising "Senior
 * Backend Engineer" to "Sr. Backend Engineer", say — sent the second entry to a
 * different directory:
 *
 *   data/outcomes/1_acme_senior-backend-engineer/outcome.md   interview_progress
 *   data/outcomes/1_acme_sr-backend-engineer/outcome.md       rejected
 *
 * One application, two half-journals, and no reader merges them. Every consumer
 * keys by the leading `{num}_`, so whichever directory it happens to read last
 * wins — by alphabetical order, not by when anything happened. The artifacts
 * (submitted_cv.md, posting.pdf, cover letter) split the same way.
 *
 * The tracker row NUMBER is the stable identity here; the slugs are a
 * human-readable label on it. So resolution goes by number, and the slug is
 * used only when there is nothing to reuse.
 */

import { existsSync, readdirSync, statSync } from 'fs';
import { basename, join } from 'path';

/**
 * Every existing journal directory belonging to tracker row `num`.
 *
 * Sorted newest-journal-first, so a caller that must pick one picks the one
 * written most recently rather than the one that sorts first. A directory with
 * no outcome.md sorts last: it holds artifacts but no history.
 *
 * @param {string} outcomesRoot - Absolute path to data/outcomes.
 * @param {number|string} num - Tracker row number.
 * @returns {string[]} Directory NAMES (not paths), newest journal first.
 */
export function outcomeDirsFor(outcomesRoot, num) {
  return outcomePathsFor([outcomesRoot], num).map((path) => basename(path));
}

/**
 * outcomeDirsFor() over more than one outcomes folder. A linked data/ can have
 * journals in two (see dataDirsFor in tracker-utils.mjs). A journal in the
 * second folder comes before one in the first: it is the one that was in use.
 *
 * @param {string[]} outcomesRoots - Absolute outcomes folders.
 * @param {number|string} num - Tracker row number.
 * @returns {string[]} Absolute journal directories, the one to use first.
 */
export function outcomePathsFor(outcomesRoots, num) {
  const prefix = `${String(num)}_`;
  const mtime = (path) => {
    const log = join(path, 'outcome.md');
    // -1, not 0: a directory with no journal must sort after every directory
    // that has one, whatever their timestamps.
    if (!existsSync(log)) return -1;
    try {
      return statSync(log).mtimeMs;
    } catch {
      return -1;
    }
  };
  return outcomesRoots
    .flatMap((root, place) => listOutcomeDirs(root)
      .filter((name) => name.startsWith(prefix))
      .map((name) => ({ path: join(root, name), place, time: mtime(join(root, name)) })))
    .sort((a, b) => (Number(b.time >= 0) - Number(a.time >= 0)) || (b.place - a.place)
      || (b.time - a.time) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map(({ path }) => path);
}

/**
 * The names of every directory in an outcomes folder; none when it is missing.
 * One that can't be read throws: taken as empty, its journals would be started
 * again somewhere else.
 *
 * @param {string} outcomesRoot - Absolute outcomes folder.
 * @returns {string[]}
 */
export function listOutcomeDirs(outcomesRoot) {
  let entries;
  try {
    entries = readdirSync(outcomesRoot, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return [];
    throw err;
  }
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
}

/**
 * The directory an outcome for `num` belongs in.
 *
 * Reuses an existing one when there is one, so a tracker edit cannot fork the
 * journal. Only creates a name from the current slugs when this application has
 * no directory yet.
 *
 * @param {string|string[]} outcomesRoots - Absolute outcomes folder, or every
 *   one a journal can be in, where the first gets the new directories.
 * @param {number|string} num - Tracker row number.
 * @param {string} fallbackName - `{num}_{company_slug}_{role_slug}` for a first write.
 * @returns {{name: string, path: string, existing: string[]}} `existing` is the
 *   path of every directory already present for this row, so the caller can
 *   report a pre-existing split rather than quietly writing into one half of it.
 */
export function resolveOutcomeDir(outcomesRoots, num, fallbackName) {
  const roots = [outcomesRoots].flat();
  const existing = outcomePathsFor(roots, num);
  const path = existing[0] ?? join(roots[0], fallbackName);
  return { name: basename(path), path, existing };
}
