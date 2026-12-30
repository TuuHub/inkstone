import { test } from 'bun:test';
import { RuleTester } from 'oxlint/plugins-dev';
import layout from './layout-lint.mjs';

test('layout updates need inputs, while keeping the latest callback does not', () => {
  new RuleTester().run('effect-inputs', layout.rules['effect-inputs'], {
    valid: [
      'React.useLayoutEffect(() => { settle(); }, [settle, active]);',
      'useLayoutEffect(() => { latest.current = fn; });',
      'useLayoutEffect(() => { latest.current = { look, onChange }; });',
    ],
    invalid: [
      'React.useLayoutEffect(() => { settle(); });',
      'useLayoutEffect(() => setHeight(box.offsetHeight))',
      'useLayoutEffect(look, undefined)',
      'useLayoutEffect(() => { last.current = size(); })',
    ].map((code) => ({ code, errors: 1 })),
  });
});

test('an observer must not feed measured height straight back to layout', () => {
  new RuleTester().run('height-feedback', layout.rules['height-feedback'], {
    valid: [
      'new ResizeObserver(() => { seen.current = element.offsetHeight; })',
      'new ResizeObserver(() => { box.style.height = box.clientWidth + "px"; })',
      'new ResizeObserver(boundedResize(() => page.body.getBoundingClientRect().height, h => this.size(h)))',
      'function observe(callback) { setHeight(box.offsetHeight); return new ResizeObserver(callback); }',
      'new ResizeObserver(() => { if (frame.style.height !== given) frame.style.height = given; })',
      'new ResizeObserver(() => log("setSize(element.offsetHeight)"))',
    ],
    invalid: [
      'new ResizeObserver(() => this.size(page.body.getBoundingClientRect().height))',
      'new ResizeObserver(([entry]) => setHeight(Math.ceil(entry.contentRect.height)))',
      'new ResizeObserver(() => { box.style.height = box.scrollHeight + "px"; })',
      'const fit = () => { const h = box.scrollHeight; frame.style.height = h + "px"; }; new ResizeObserver(fit)',
    ].map((code) => ({ code, errors: 1 })),
  });
});
