const test = require('node:test');
const assert = require('node:assert/strict');
const { NoteBuffer } = require('../.test-build/app/apps/notes/note-buffer.js');
const markdown = require('../.test-build/app/apps/notes/markdown-style.js');

const { styleText, MARKER_VALUE, EMPHASIS_VALUE, TEXT_VALUE, CODE_VALUE } = markdown;
const first = (text) => styleText(text)[0];

test('rows wrap at the last space that fits', () => {
  const buffer = new NoteBuffer('hello world and more', 10);
  assert.deepEqual(buffer.rows().map((row) => row.text), ['hello ', 'world and ', 'more']);
});

test('up, home and end follow the wrapped rows', () => {
  const buffer = new NoteBuffer('hello world and more', 10);
  buffer.moveRows(-1);
  assert.equal(buffer.cursor, 10);
  buffer.home();
  assert.equal(buffer.cursor, 6);
  buffer.end();
  assert.equal(buffer.cursor, 15);
});

test('editing keys change the text at the cursor', () => {
  const buffer = new NoteBuffer('a\nb', 10);
  buffer.cursor = 1;
  buffer.right();
  assert.equal(buffer.cursor, 2);
  buffer.deleteForward();
  assert.equal(buffer.text, 'a\n');
  buffer.backspace();
  assert.equal(buffer.text, 'a');
});

test('the view follows the cursor to the last rows', () => {
  const buffer = new NoteBuffer(Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n'), 10);
  assert.equal(buffer.firstVisibleRow(buffer.rows(), 8), 22);
});

test('headings dim their markers and embolden the title', () => {
  const row = first('# Title');
  assert.equal(row[0].value, MARKER_VALUE);
  assert.ok(row[2].bold);
});

test('list, task, quote and rule markers become same-width glyphs', () => {
  assert.equal(first('- item')[0].glyph, '•');
  assert.equal(first('- [x] done')[3].glyph, '√');
  assert.equal(first('- [ ] todo')[3].glyph, undefined);
  assert.equal(first('> quote')[0].glyph, '│');
  assert.equal(first('---')[1].glyph, '─');
});

test('inline bold, italic, code and links style only their own characters', () => {
  assert.ok(first('a **bold** b')[4].bold);
  assert.ok(!first('a **bold** b')[0].bold);
  assert.ok(first('an *it* x')[4].underline);
  assert.equal(first('use `a*b*c` now')[6].value, CODE_VALUE);
  assert.ok(!first('use `a*b*c` now')[7].underline);
  assert.ok(first('see [site](http://x) ok')[5].underline);
  assert.equal(first('see [site](http://x) ok')[9].value, MARKER_VALUE);
});

test('code fences and stray symbols are left as typed', () => {
  const fenced = styleText('```\n# not a heading\n```\nafter');
  assert.equal(fenced[1][0].value, CODE_VALUE);
  assert.ok(!fenced[3][0].bold);
  assert.ok(first('snake_case_name').every((style) => !style.underline));
  assert.ok(first('2 * 3 * 4').every((style) => !style.underline));
});

test('styling never changes line lengths', () => {
  const text = '# a\n- b\n> c\n**x** *y* `z`\n';
  assert.deepEqual(styleText(text).map((line) => line.length), text.split('\n').map((line) => line.length));
  assert.equal(first('plain')[0].value, TEXT_VALUE);
  assert.ok(EMPHASIS_VALUE > TEXT_VALUE && TEXT_VALUE > CODE_VALUE && CODE_VALUE > MARKER_VALUE);
});
