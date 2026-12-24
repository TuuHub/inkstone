"""The serif of the first page, with only the letters that stand in it. What is
large comes inside the page, so that no word is ever seen to change its face; the
text that is written further down comes in a file of its own.

  pip install fonttools brotli && python demo/landing/letters.py

After a change to words.ts. tests/landing.test.ts says when it is needed."""

import json, subprocess
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).parent
FONTS = HERE.parent.parent / 'node_modules'
HAN = 'fontsource/noto-serif-sc/files/noto-serif-sc-chinese-simplified-{}-normal.woff2'
LATIN = 'fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2'
# The larger it stands, the lighter it is, and the finer it is drawn.
WEIGHTS = {'large': (300, 60), 'text': (400, 20)}
SAID = json.loads(subprocess.check_output(['bun', '-e', f"const {{ WORDS, serif }} = await import('{HERE}/words.ts'); console.log(JSON.stringify(Object.fromEntries(Object.entries(WORDS).map(([tongue, of]) => [tongue, serif(of)]))))"]))

def cut(font, text, to):
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'liga', 'mark', 'locl', 'halt']
    options.hinting = False
    cutter = subset.Subsetter(options)
    cutter.populate(text=text)
    cutter.subset(font)
    subset.save_font(font, str(to), options)

for tongue, kinds in SAID.items():
    for kind, text in kinds.items():
        weight, size = WEIGHTS[kind]
        letters = ''.join(sorted(set(text)))
        han = ''.join(letter for letter in letters if ord(letter) >= 0x2000)
        if han: cut(TTFont(FONTS / f'@{HAN.format(weight)}'), han, HERE / f'han-{kind}-{tongue}.woff2')
        latin = ''.join(letter for letter in letters if ord(letter) < 0x2000)
        if latin.strip(): cut(instantiateVariableFont(TTFont(FONTS / f'@{LATIN}'), {'wght': weight, 'opsz': size}), latin, HERE / f'latin-{kind}-{tongue}.woff2')
        (HERE / f'letters-{kind}-{tongue}.txt').write_text(letters + '\n')
