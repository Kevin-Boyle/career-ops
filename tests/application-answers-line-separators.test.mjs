// tests/application-answers-line-separators.test.mjs
//
// An answer can hold U+2028, U+2029 or a lone carriage return, for example in
// text copied from a web page. The formatter writes them into the line as text,
// but the reader also started a new line after them: a `## ` behind one ended the
// saved answers there, and a form value with one could not be read at all.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseApplicationAnswersHistory,
  parseApplicationAnswersSection,
  upsertApplicationAnswersSection,
} from '../application-answers.mjs';

const MARKS = [['U+2028', '\u2028'], ['U+2029', '\u2029'], ['a lone CR', '\r']];
const GROUPS = [['freeText', 'answer'], ['selections', 'selection'], ['fieldValues', 'answer']];
const VALUES = {
  'nothing else': (mark) => `a${mark}b`,
  'a heading behind it': (mark) => `a${mark}## H\nrest`,
  'a code fence behind it': (mark) => `a${mark}\`\`\`\nrest`,
  'bold text behind it': (mark) => `a${mark}**X:** y`,
};

const read = (report) => parseApplicationAnswersSection(report, { strict: true });
const resume = (path) => [{ field: 'Resume', path }];

for (const [name, mark] of MARKS) {
  for (const [shape, value] of Object.entries(VALUES)) {
    for (const [group, key] of GROUPS) {
      test(`${group}: a value with ${name} and ${shape} is read back whole`, () => {
        const entries = [{ question: 'One?', [key]: value(mark) }, { question: 'Two?', [key]: 'two' }];
        const snapshot = { date: '2026-01-01', [group]: entries, files: resume('old.pdf') };
        const report = upsertApplicationAnswersSection('# Report\n', snapshot);
        assert.deepEqual(read(report)[group], entries);
        assert.deepEqual(read(report).files, resume('old.pdf'));
        assert.equal(upsertApplicationAnswersSection(report, snapshot), report);

        const next = upsertApplicationAnswersSection(report, { ...snapshot, files: resume('new.pdf') });
        assert.deepEqual(read(next).files, resume('new.pdf'));
        assert.deepEqual(parseApplicationAnswersHistory(next).map((entry) => entry[group]), [entries]);
        assert.deepEqual(parseApplicationAnswersHistory(next).map((entry) => entry.files), [resume('old.pdf')]);
      });
    }
  }

  test(`a metadata line behind ${name} in an answer is not taken for the section's own`, () => {
    const answer = `a${mark}**Version:** 7${mark}**Supersedes:** Version 6`;
    const report = upsertApplicationAnswersSection('# Report\n', { freeText: [{ question: 'One?', answer }] });
    const next = upsertApplicationAnswersSection(report, { freeText: [{ question: 'One?', answer: 'new' }] });
    assert.match(next, /^\*\*Version:\*\* 2$/m);
    assert.deepEqual(parseApplicationAnswersHistory(next).map((entry) => [entry.version, entry.supersedes]), [[1, null]]);
  });

  test(`a metadata line behind ${name} is not read in a section without a version line`, () => {
    const answer = `a${mark}**Version:** 7`;
    const legacy = `# Report\n\n## Application Answers\n\n**Date:** 2026-01-01\n**State:** submitted\n\n### Free-text answers\n\n1. **One?**\n\n> ${answer}\n`;
    const next = upsertApplicationAnswersSection(legacy, { state: 'filled', freeText: [{ question: 'One?', answer: 'new' }] });
    assert.match(next, /^\*\*Version:\*\* 1$/m);
  });
}

// The formatter closes a code block left open above the answers before it adds
// them, and it reads those lines with the `m` flag. Reports saved that way must
// still be found.
const ABOVE = {
  'a code block that was closed because it opens behind': (mark) => `Run:${mark}\`\`\`\nmake\n\`\`\``,
  'a code block that closes behind': (mark) => `\`\`\`\nmake${mark}\`\`\``,
};

for (const [name, mark] of MARKS) {
  for (const [shape, above] of Object.entries(ABOVE)) {
    test(`answers saved under ${shape} ${name} are still found and guarded`, () => {
      const answers = { state: 'submitted', freeText: [{ question: 'One?', answer: 'one' }] };
      const report = `# Report\n\n${above(mark)}${upsertApplicationAnswersSection('', answers)}`;
      assert.deepEqual(read(report).freeText, answers.freeText);
      assert.equal(upsertApplicationAnswersSection(report, answers), report);
      assert.throws(() => upsertApplicationAnswersSection(report, { freeText: [{ question: 'One?', answer: 'new' }] }), /submitted/);
    });
  }

  test(`a heading typed behind ${name} after the file lines refuses the save`, () => {
    const answers = { freeText: [{ question: 'One?', answer: 'one' }], files: resume('old.pdf') };
    const report = `${upsertApplicationAnswersSection('# Report\n', answers).trimEnd()}${mark}## Notes${mark}keep\n`;
    assert.throws(() => upsertApplicationAnswersSection(report, { ...answers, files: resume('new.pdf') }), /unreadable entry/);
  });
}

// Written by the formatter before this change, which saved the text whole and then
// hashed only what it could read back: up to the `## `, and no City at all.
const OLD_REPORT = [
  '# Report', '', '## Application Answers', '',
  '**Date:** 2026-01-01', '**State:** filled', '**Version:** 1',
  '**Content-Hash:** sha256:7f40439b3c8ab013cf00ad8e65b288a61ffb243f82937f8dd23e221c774542fe', '',
  '### Free-text answers', '', '1. **One?**', '', '> a\u2028## H', '> rest', '', '2. **Two?**', '', '> two', '',
  '### Selections made', '', '- None captured.', '',
  '### Other field values', '', '1. **City:** Oslo\u2028Bergen', '',
  '### Files used', '', '1. **Resume:** old.pdf', '',
  '## Notes', '', 'Keep me.', '',
].join('\n');

const OLD_ANSWERS = {
  date: '2026-01-01',
  freeText: [{ question: 'One?', answer: 'a\u2028## H\nrest' }, { question: 'Two?', answer: 'two' }],
  fieldValues: [{ question: 'City', answer: 'Oslo\u2028Bergen' }],
  files: resume('old.pdf'),
};

test('a report saved before is read whole without being rewritten', () => {
  const current = read(OLD_REPORT);
  assert.deepEqual([current.freeText, current.fieldValues, current.files], [OLD_ANSWERS.freeText, OLD_ANSWERS.fieldValues, OLD_ANSWERS.files]);
  assert.equal(upsertApplicationAnswersSection(OLD_REPORT, OLD_ANSWERS), OLD_REPORT);
});

test('its first change archives all of it and keeps the section after the answers', () => {
  const next = upsertApplicationAnswersSection(OLD_REPORT, { ...OLD_ANSWERS, files: resume('new.pdf') });
  assert.deepEqual(read(next).files, resume('new.pdf'));
  const [archived] = parseApplicationAnswersHistory(next);
  assert.deepEqual([archived.freeText, archived.fieldValues, archived.files], [OLD_ANSWERS.freeText, OLD_ANSWERS.fieldValues, OLD_ANSWERS.files]);
  assert.match(archived.provenance, /sealed with a value cut short/);
  assert.ok(next.endsWith('\n\n## Notes\n\nKeep me.\n'), next);
});

for (const [name, ending] of [['CRLF', '\r\n'], ['a doubled CR', '\r\r\n'], ['a bare CR', '\r']]) {
  test(`a report whose lines end in ${name} is still read and saved as one section`, () => {
    const answers = { freeText: [{ question: 'One?', answer: 'one' }], fieldValues: [{ question: 'City', answer: 'Oslo' }] };
    const report = upsertApplicationAnswersSection('# Report\n', answers).replaceAll('\n', ending);
    assert.deepEqual(read(report).freeText, answers.freeText);
    assert.deepEqual(read(report).fieldValues, answers.fieldValues);
    const next = upsertApplicationAnswersSection(report, { fieldValues: [{ question: 'City', answer: 'Bergen' }] });
    assert.equal(next.split('## Application Answers').length, 2, next);
    assert.deepEqual(read(next).fieldValues, [{ question: 'City', answer: 'Bergen' }]);
    assert.deepEqual(parseApplicationAnswersHistory(next).map((entry) => entry.fieldValues), [answers.fieldValues]);
  });
}

test('a lone CR in an answer stays text in a report with CRLF line endings', () => {
  const answers = { freeText: [{ question: 'One?', answer: 'a\r## H' }], fieldValues: [{ question: 'City', answer: 'Oslo\rBergen' }] };
  const report = upsertApplicationAnswersSection('# Report\r\n', answers);
  assert.deepEqual(read(report).freeText, answers.freeText);
  assert.deepEqual(read(report).fieldValues, answers.fieldValues);
});
