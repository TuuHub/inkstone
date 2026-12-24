"""The letters of the first page. What is large stands in Fraunces and in 猫啃网风雅宋
(MaokenFengYaSong), what is written further down in Source Serif 4 and Noto Serif SC,
the formula in STIX Two Math. All of them are under the SIL Open Font License. What the page is read with comes
inside it, cut to what it says, so that no word is ever seen to change its face.
Whoever writes in the headline gets the rest of the Chinese in slices, as they need them.

  npm i --no-save @fontpkg/maoken-feng-ya-song @fontsource-variable/fraunces
  pip install fonttools brotli && python demo/landing/letters.py

After a change to words.ts. tests/landing.test.ts says when it is needed."""

import io, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).parent
FONTS = HERE.parent.parent / 'node_modules'
EXTRA = Path(os.environ.get('FONTS', FONTS))
FENGYA = EXTRA / '@fontpkg/maoken-feng-ya-song/猫啃网风雅宋.ttf'
FRAUNCES = EXTRA / '@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2'
SOURCE = FONTS / '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2'
INTER = FONTS / '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'
NOTO = FONTS / '@fontsource/noto-serif-sc/files/noto-serif-sc-chinese-simplified-500-normal.woff2'
STIX = FONTS / '@fontsource/stix-two-math/files/stix-two-math-latin-400-normal.woff2'
RANGES = FONTS / '@fontsource-variable/noto-serif-sc/unicode.json'
ASCII = ''.join(map(chr, range(0x20, 0x7f))) + ' ·–—‘’“”…'
SAID = json.loads(subprocess.check_output(['bun', '-e', f"const {{ WORDS, serif }} = await import('{HERE}/words.ts'); console.log(JSON.stringify(Object.fromEntries(Object.entries(WORDS).map(([tongue, of]) => [tongue, serif(of)]))))"]))

def at(path, **axes):
    whole = io.BytesIO()
    instantiateVariableFont(TTFont(path), axes).save(whole)
    return TTFont(whole)

def cut(font, text, to):
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'liga', 'mark', 'locl', 'halt', 'tnum']
    options.hinting = False
    cutter = subset.Subsetter(options)
    cutter.populate(text=text)
    cutter.subset(font)
    subset.save_font(font, str(to), options)

# What somebody may type in the headline: the 6763 letters of GB 2312, in the slices that pages of Chinese are cut into.
def common():
    all_ = (bytes([high, low]).decode('gb2312', 'ignore') for high in range(0xb0, 0xf8) for low in range(0xa1, 0xff))
    return {letter for letter in all_ if letter} | set('，。、；：？！“”‘’（）《》…—·')

def slices():
    left, all_ = common(), []
    for ranges in json.loads(RANGES.read_text()).values():
        here = set()
        for one in ranges.split(','):
            first, _, last = one.strip()[2:].partition('-')
            here |= {chr(code) for code in range(int(first, 16), int(last or first, 16) + 1)} & left
        left -= here
        if not here: continue
        # The rare ones that share a slice with others there are put together.
        if all_ and len(all_[-1]) + len(here) <= 120: all_[-1] |= here
        else: all_.append(here)
    return [''.join(sorted(one)) for one in all_ if one]

def cut_slice(job):
    at, letters = job
    cut(TTFont(FENGYA), letters, HERE / f'write/{at}.woff2')

if __name__ == '__main__':
    cut(at(FRAUNCES, wght=560, opsz=144, SOFT=0, WONK=1), ASCII, HERE / 'latin-large.woff2')
    cut(at(INTER, wght=(400, 600)), ASCII, HERE / 'latin-plain.woff2')
    cut(at(SOURCE, wght=440, opsz=20), ASCII, HERE / 'latin-text.woff2')
    cut(TTFont(STIX), 'N=∫0Lndx𝑁𝐿𝑛𝑑𝑥', HERE / 'math.woff2')
    for tongue, kinds in SAID.items():
        for kind, text in kinds.items():
            letters = ''.join(sorted({letter for letter in text if ord(letter) >= 0x2e80 or letter in '“”'}))
            if letters: cut(TTFont(FENGYA if kind == 'large' else NOTO), letters, HERE / f'han-{kind}.woff2')
            if letters: (HERE / f'letters-{kind}.txt').write_text(letters + '\n')
    if '--write' in sys.argv or not (HERE / 'write').exists():
        (HERE / 'write').mkdir(exist_ok=True)
        jobs = list(enumerate(slices()))
        with ProcessPoolExecutor() as pool: list(pool.map(cut_slice, jobs))
        (HERE / 'write/letters.json').write_text(json.dumps([letters for _, letters in jobs], ensure_ascii=False, indent=0) + '\n')
