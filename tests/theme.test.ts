// The theme in packages/theme: what it does to a post before it is shown.
import { expect, test } from 'bun:test';
import { contentsOf, dressed, isShort, minutesOf, opened, paired, picturesIn, plainOf, rowsOf, withNotes } from '../packages/theme/src/text.ts';

const words = { notes: 'Notes', note: 'Note', back: 'Back to the text' };
const mark = (label: string, number: number) => `<sup><a href="#user-content-fn-${label}" id="user-content-fnref-${label}" data-footnote-ref="" aria-describedby="footnote-label">${number}</a></sup>`;
const notes = (...all: [string, string][]) => `<section data-footnotes="" class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol>${all.map(([label, note]) => `<li id="user-content-fn-${label}">${note} <a href="#user-content-fnref-${label}" data-footnote-backref="" class="data-footnote-backref">↩</a></li>`).join('\n')}</ol></section>`;

test('a note stands beside its line, after the full stop, and at the end', () => {
  const html = withNotes(`<p>一本书${mark('a', 1)}。年轻的时候</p>${notes(['a', '三毛'])}`, words);
  expect(html).toContain('</sup>。<small class="beside"><b>1</b>三毛</small>年轻');
  expect(html).toContain('<li id="note-1">三毛 <a class="back" href="#ref-1">');
  expect(html).not.toContain('user-content');
  expect(html).not.toContain('data-alone');
});

test('a note asked for twice stands beside the first one only', () => {
  const html = withNotes(`<p>One${mark('a', 1)} two${mark('a', 1)}</p>${notes(['a', 'Said once'])}`, words);
  expect(html.split('class="beside"')).toHaveLength(2);
  expect(html.split('id="ref-1"')).toHaveLength(2);
});

test('a note with a list in it stays at the end', () => {
  const html = withNotes(`<p>One${mark('a', 1)}</p>${notes(['a', '<ul><li>x</li></ul>'])}`, words);
  expect(html).not.toContain('beside');
  expect(html).toContain('data-alone');
});

test('what is read whole in a list', () => {
  expect(isShort('<p>It rained for four minutes.</p>', 160)).toBe(true);
  expect(isShort(`<p>${'雨'.repeat(161)}</p>`, 160)).toBe(false);
  expect(isShort('<h2>Parts</h2><p>Few words</p>', 160)).toBe(false);
  expect(isShort('<div class="ink-block"><p>Rain?</p></div>', 160)).toBe(false);
});

test('contents, words and minutes', () => {
  expect(contentsOf('<h2 id="a">A <em>b</em> <a href="/">c</a></h2><h3 id="d">D</h3><h2 id="footnote-label">Footnotes</h2>')).toEqual([{ id: 'a', words: 'A <em>b</em> c' }]);
  expect(plainOf(`<p>5 &lt; 6 &amp;&amp; 7${mark('a', 1)}</p><script>no</script>${notes(['a', 'x'])}`)).toBe('5 < 6 && 7');
  expect(minutesOf(`<p>${'雨'.repeat(700)}</p>`)).toBe(2);
});

test('tables get a frame, and pictures narrower than the text are told apart', () => {
  expect(dressed('<table><tr><td>1</td></tr></table>')).toStartWith('<div class="table"');
  const picture = (width: number, height: number, names = '') => dressed(`<figure class="kg-card kg-image-card${names}"><img src="/a.webp" width="${width}" height="${height}" alt=""></figure>`);
  expect(picture(400, 300)).toContain('narrow');
  expect(picture(1200, 1800)).toContain('narrow');
  expect(picture(1200, 800)).not.toContain('narrow');
  expect(picture(400, 300, ' kg-width-wide')).not.toContain('narrow');
});

const picture = (width: number, height: number, name = 'a') => `<figure class="kg-card kg-image-card"><img src="/${name}.webp" alt="" width="${width}" height="${height}"></figure>`;

test('two upright pictures stand side by side, and only those that follow each other', () => {
  expect(paired(`${picture(3, 2)}\n${picture(2, 3)}\n${picture(2, 3)}\n${picture(2, 3)}`)).toBe(`${picture(3, 2)}\n<div class="two">${picture(2, 3)}${picture(2, 3)}</div>\n${picture(2, 3)}`);
  expect(paired(`${picture(2, 3)}<p>Between</p>${picture(2, 3)}`)).not.toContain('two');
});

test('what a set of pictures says first is told from the pictures', () => {
  expect(opened(`<p>Rain</p>\n${picture(3, 2)}<p>More</p>`)).toEqual({ words: '<p>Rain</p>', rest: `${picture(3, 2)}<p>More</p>` });
  expect(opened('<p>Rain</p>')).toEqual({ words: '<p>Rain</p>', rest: '' });
  expect(picturesIn(`<p class="conversation-name"><img src="/face.webp"></p>${picture(3, 2, 'b')}`)).toEqual([{ src: '/b.webp', alt: '', width: 3, height: 2 }]);
});

test('pictures fill rows, and the last row says what it lacks', () => {
  const rows = rowsOf([1.5, .7, 1.5].map((ratio) => ({ ratio })));
  expect(rows.map(({ list }) => list.length)).toEqual([2, 1]);
  expect(rows[0]!.left).toBe(0);
  expect(rows[1]!.left).toBeCloseTo(.6);
});

test('the contents keep emphasis and code without carrying attributes from the heading', () => {
  expect(contentsOf('<h2 id="a"><em class="one">A</em> <code title="two">B</code> &amp; C</h2>')).toEqual([{ id: 'a', words: '<em>A</em> <code>B</code> &amp; C' }]);
});
