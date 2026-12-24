"""The letters of the first page. What is large stands in Fraunces, in 猫啃网风雅宋
(MaokenFengYaSong) and in Zen Antique Soft for Japanese, what is written further down in
Source Serif 4, Noto Serif SC and Shippori Mincho B1, the formula in STIX Two Math. All of
them are under the SIL Open Font License. What the page is read with comes inside it, cut to
what it says, so that no word is ever seen to change its face. Whoever writes in the headline
gets the rest of the Chinese or Japanese in slices, as they need them.

  npm i --no-save @fontpkg/maoken-feng-ya-song @fontsource-variable/fraunces \\
    @fontsource/zen-antique-soft @fontsource/shippori-mincho-b1 @fontsource/noto-serif-jp
  pip install fonttools brotli && python demo/landing/letters.py

After a change to words.ts. tests/landing.test.ts says when it is needed."""

import io, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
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
ANTIQUE = EXTRA / '@fontsource/zen-antique-soft/files/zen-antique-soft-japanese-400-normal.woff2'
SHIPPORI = EXTRA / '@fontsource/shippori-mincho-b1/files/shippori-mincho-b1-japanese-500-normal.woff2'
HAN = {'zh': {'large': FENGYA, 'text': NOTO}, 'ja': {'large': ANTIQUE, 'text': SHIPPORI}}
STIX = FONTS / '@fontsource/stix-two-math/files/stix-two-math-latin-400-normal.woff2'
RANGES = {'zh': FONTS / '@fontsource-variable/noto-serif-sc/unicode.json', 'ja': EXTRA / '@fontsource/noto-serif-jp/unicode.json'}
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

KANA = [chr(code) for code in (*range(0x3041, 0x3097), *range(0x30a1, 0x30fb), 0x30fc)]
def closer(font, room=45):
    """Kana stand in a square that they do not fill, which looks loose where they are large. Fonts for print
    say how much closer they may stand (palt), and this one does not, so what is large in Japanese is cut that way."""
    glyphs, widths = font['glyf'], font['hmtx'].metrics
    drawn = font.getGlyphSet()
    for name in {font.getBestCmap()[ord(letter)] for letter in KANA if ord(letter) in font.getBestCmap()}:
        wide, left = widths[name]
        glyph = glyphs[name]
        right = wide - left - (glyph.xMax - glyph.xMin)
        by = min(left, room) - left
        pen = TTGlyphPen(None)
        drawn[name].draw(TransformPen(pen, (1, 0, 0, 1, by, 0)))
        made = pen.glyph()
        made.recalcBounds(glyphs)
        glyphs[name] = made
        widths[name] = (wide + by + min(right, room) - right, made.xMin)
    return font
def large(tongue):
    font = TTFont(HAN[tongue]['large'])
    return closer(font) if tongue == 'ja' else font

# What somebody may type in the headline: the 6763 letters of GB 2312, or the kana and the 2965 of the first level
# of JIS X 0208, in the slices that pages of Chinese and Japanese are cut into.
def common(tongue):
    if tongue == 'ja':
        rows = (bytes([high, low]).decode('euc_jp', 'ignore') for high in range(0xb0, 0xd0) for low in range(0xa1, 0xff))
        return {letter for letter in rows if letter} | set(KANA) | set('、。・：；？！「」『』（）〜々ゝゞ…—')
    all_ = (bytes([high, low]).decode('gb2312', 'ignore') for high in range(0xb0, 0xf8) for low in range(0xa1, 0xff))
    return {letter for letter in all_ if letter} | set('，。、；：？！“”‘’（）《》…—·')

def slices(tongue):
    left, all_ = common(tongue), []
    for ranges in json.loads(RANGES[tongue].read_text()).values():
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
    tongue, at, letters = job
    cut(large(tongue), letters, HERE / f'write/{tongue}/{at}.woff2')

if __name__ == '__main__':
    cut(at(FRAUNCES, wght=560, opsz=144, SOFT=0, WONK=1), ASCII, HERE / 'latin-large.woff2')
    cut(at(INTER, wght=(400, 600)), ASCII, HERE / 'latin-plain.woff2')
    cut(at(SOURCE, wght=440, opsz=20), ASCII, HERE / 'latin-text.woff2')
    cut(TTFont(STIX), 'N=∫0Lndx𝑁𝐿𝑛𝑑𝑥', HERE / 'math.woff2')
    for tongue, kinds in SAID.items():
        for kind, text in kinds.items():
            letters = ''.join(sorted({letter for letter in text if ord(letter) >= 0x2e80 or letter in '“”'}))
            if not letters: continue
            cut(large(tongue) if kind == 'large' else TTFont(HAN[tongue][kind]), letters, HERE / f'{kind}-{tongue}.woff2')
            (HERE / f'letters-{kind}-{tongue}.txt').write_text(letters + '\n')
    for tongue in HAN:
        there = HERE / 'write' / tongue
        if '--write' not in sys.argv and there.exists(): continue
        there.mkdir(parents=True, exist_ok=True)
        jobs = [(tongue, at, letters) for at, letters in enumerate(slices(tongue))]
        with ProcessPoolExecutor() as pool: list(pool.map(cut_slice, jobs))
        (there / 'letters.json').write_text(json.dumps([letters for _, _, letters in jobs], ensure_ascii=False, indent=0) + '\n')
