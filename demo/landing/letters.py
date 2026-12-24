"""The serif of the first page, with only the letters that stand in it: a few KB
that come inside the page, so that no word is ever seen to change its face.

  pip install fonttools brotli && python demo/landing/letters.py

After a change to words.ts. tests/landing.test.ts says when it is needed."""

import json, subprocess
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

HERE = Path(__file__).parent
FONTS = HERE.parent.parent / 'node_modules/@fontsource'
SAID = json.loads(subprocess.check_output(['bun', '-e', f"const {{ WORDS, serif }} = await import('{HERE}/words.ts'); console.log(JSON.stringify(Object.fromEntries(Object.entries(WORDS).map(([tongue, of]) => [tongue, serif(of)]))))"]))

def cut(font, text, to):
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'liga', 'mark', 'locl']
    options.hinting = False
    cutter = subset.Subsetter(options)
    cutter.populate(text=text)
    cutter.subset(font)
    subset.save_font(font, to, options)

for tongue, text in SAID.items():
    letters = ''.join(sorted(set(text.replace('\n', ''))))
    latin = ''.join(letter for letter in letters if ord(letter) < 0x2000)
    if any(ord(letter) > 0x2000 for letter in letters): cut(TTFont(FONTS / 'noto-serif-sc/files/noto-serif-sc-chinese-simplified-500-normal.woff2'), ''.join(letter for letter in letters if ord(letter) >= 0x2000), HERE / f'han-{tongue}.woff2')
    cut(TTFont(FONTS / 'source-serif-4/files/source-serif-4-latin-500-normal.woff2'), latin, HERE / f'latin-{tongue}.woff2')
    (HERE / f'letters-{tongue}.txt').write_text(letters + '\n')
