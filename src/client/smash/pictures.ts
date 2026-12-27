// The pictures of the large ones, each painted once into its own cell of one
// sheet. What is painted in white takes the colour that it is thrown in.

export const CELL = 128;
export const ACROSS = 8, DOWN = 20;
/** Below all others is room for one that is four times as large. */
export const GIANT = 128;
export const LARGE = CELL * 4;
type Pen = CanvasRenderingContext2D;

const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

/** In the pixels of a cell, from its middle, however large it is. */
const toCell = (pen: Pen) => { const { width } = pen.canvas; pen.setTransform(width / CELL, 0, 0, width / CELL, width / 2, width / 2); };
/** From -1 to 1 both ways. */
const disc = (pen: Pen, x: number, y: number, rx: number, ry: number, colour: string | CanvasGradient, turn = 0) => {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  pen.fill();
};

const lit = (pen: Pen, x: number, y: number, r: number, ...colours: string[]) => {
  const fill = pen.createRadialGradient(x, y, 0, x, y, r);
  colours.forEach((colour, n) => fill.addColorStop(n / (colours.length - 1), colour));
  return fill;
};

function duck(pen: Pen): void {
  const skin = lit(pen, -0.1, -0.1, 1.15, '#fff', '#fff', '#c9c9c9');
  pen.fillStyle = skin;
  pen.beginPath();
  pen.moveTo(-0.5, 0.2);
  pen.quadraticCurveTo(-0.86, 0.12, -0.9, -0.2);
  pen.quadraticCurveTo(-0.6, 0.02, -0.2, 0.04);
  pen.fill();
  disc(pen, -0.06, 0.36, 0.7, 0.42, skin);
  disc(pen, 0.27, -0.3, 0.4, 0.39, lit(pen, 0.18, -0.46, 0.8, '#fff', '#fff', '#cfcfcf'));
  disc(pen, -0.16, 0.32, 0.34, 0.2, '#dcdcdc', -0.2);
  disc(pen, -0.18, 0.28, 0.32, 0.17, '#f4f4f4', -0.2);
}
/** What of it keeps its own colour. */
function face(pen: Pen): void {
  disc(pen, 0.72, -0.22, 0.23, 0.12, '#ff7a1a', 0.08);
  disc(pen, 0.72, -0.26, 0.21, 0.07, '#ffa04d', 0.02);
  disc(pen, 0.38, -0.4, 0.085, 0.1, '#1d1a18');
  disc(pen, 0.41, -0.44, 0.03, 0.03, '#fff');
}

function star(pen: Pen, r: number, colour: string): void {
  pen.fillStyle = colour;
  pen.beginPath();
  for (let n = 0; n < 10; n++) { const [way, far] = [(n / 5) * Math.PI - Math.PI / 2, n % 2 ? r * 0.44 : r]; pen.lineTo(Math.cos(way) * far, Math.sin(way) * far); }
  pen.fill();
}
function coin(pen: Pen): void {
  disc(pen, 0, 0, 0.9, 0.9, '#a85a00');
  disc(pen, 0, -0.03, 0.87, 0.86, lit(pen, -0.3, -0.5, 1.6, '#fff6c2', '#ffd23f', '#f09a00'));
  disc(pen, 0, 0, 0.68, 0.68, '#d98a00');
  disc(pen, 0.02, 0.03, 0.66, 0.65, lit(pen, 0.3, 0.5, 1.4, '#ffe27a', '#ffc21a', '#f0a000'));
  pen.save();
  pen.translate(0.02, 0.05);
  star(pen, 0.44, '#c77800');
  pen.translate(-0.02, -0.05);
  star(pen, 0.43, '#fff3b8');
  pen.restore();
}

/** Drawn on eight by eight, a row after the other. */
const DOTS: Record<string, string> = {
  heart: '.##..##. ######## ######## ######## .######. ..####.. ...##...',
  alien: '..#..#.. .######. ##.##.## ######## .######. .#....#. #.#..#.#',
  ghost: '..####.. .######. ##.##.## ##.##.## ######## ######## ######## #.##.##.',
  bolt: '....###. ...###.. ..###... .######. ....##.. ...##... ..##.... .#......',
};

const PAINTERS: Record<string, (pen: Pen) => void> = {
  coin,
  ...Object.fromEntries(Object.entries(DOTS).map(([name, dots]) => [name, (pen: Pen) => [...dots.replaceAll(' ', '')].forEach((dot, n) => {
    if (dot !== '#') return;
    const [x, y] = [(n % 8) / 4.6 - 0.87, Math.floor(n / 8) / 4.6 - 0.87];
    pen.fillStyle = '#fff';
    pen.fillRect(x, y, 0.225, 0.225);
  })])),
};
export type Drawn = 'coin' | 'heart' | 'alien' | 'ghost' | 'bolt';

export class Pictures {
  readonly #pen: Pen;
  readonly #cells = new Map<string, number>();
  readonly #large = Object.assign(document.createElement('canvas'), { width: LARGE, height: LARGE }).getContext('2d')!;
  /** The next one is to be the giant. */
  #isGiant = false;
  #next = 0;
  /** `put`: hands a cell to whoever draws. */
  constructor(private readonly put: (cell: number, picture: HTMLCanvasElement) => void, private readonly letters: () => string) {
    this.#pen = Object.assign(document.createElement('canvas'), { width: CELL, height: CELL }).getContext('2d')!;
  }

  #cell(name: string, paint: (pen: Pen) => void): number {
    if (this.#isGiant) {
      this.#isGiant = false;
      this.#large.setTransform(1, 0, 0, 1, 0, 0);
      this.#large.clearRect(0, 0, LARGE, LARGE);
      this.#large.setTransform(LARGE * 0.47, 0, 0, LARGE * 0.47, LARGE / 2, LARGE / 2);
      paint(this.#large);
      this.put(GIANT, this.#large.canvas);
      return GIANT;
    }
    const known = this.#cells.get(name);
    if (known !== undefined) return known;
    const cell = this.#next++ % GIANT;
    // Nobody types so many different letters that the one it takes the place of still flies.
    for (const [other, at] of this.#cells) if (at === cell) this.#cells.delete(other);
    this.#pen.setTransform(1, 0, 0, 1, 0, 0);
    this.#pen.clearRect(0, 0, CELL, CELL);
    this.#pen.setTransform(CELL * 0.47, 0, 0, CELL * 0.47, CELL / 2, CELL / 2);
    paint(this.#pen);
    this.#cells.set(name, cell);
    this.put(cell, this.#pen.canvas);
    return cell;
  }
  giant(which: () => number): number { this.#isGiant = true; return which(); }
  drawn(name: Drawn): number { return this.#cell(name, PAINTERS[name]!); }
  /** A duck of any colour, whose bill is none the less that of a duck. */
  duck(colour: string): number {
    return this.#cell(`duck ${colour}`, (pen) => {
      duck(pen);
      // Its own shape once more, to cut the colour out by.
      const shape = document.createElement('canvas');
      shape.width = shape.height = pen.canvas.width;
      shape.getContext('2d')!.drawImage(pen.canvas, 0, 0);
      pen.globalCompositeOperation = 'multiply';
      pen.fillStyle = colour;
      pen.fillRect(-2, -2, 4, 4);
      pen.globalCompositeOperation = 'destination-in';
      pen.drawImage(shape, -1 / 0.94, -1 / 0.94, 2 / 0.94, 2 / 0.94);
      pen.globalCompositeOperation = 'source-over';
      disc(pen, 0.1, -0.52, 0.13, 0.07, 'rgb(255 255 255 / 0.75)', -0.5);
      face(pen);
    });
  }
  emoji(said: string): number {
    return this.#cell(said, (pen) => { toCell(pen); pen.font = `${CELL * 0.76}px ${EMOJI}`; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText(said, 0, CELL * 0.05); });
  }
  /** Cast in one piece, and as thick as type is. */
  letter(said: string): number {
    return this.#cell(`letter ${said}`, (pen) => {
      toCell(pen);
      pen.font = `900 ${CELL * 0.72}px ${this.letters()}`;
      pen.textAlign = 'center';
      pen.textBaseline = 'alphabetic';
      const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: under, actualBoundingBoxLeft: left, actualBoundingBoxRight: right } = pen.measureText(said);
      const fits = Math.min(1.5, (CELL * 0.82) / Math.max(1, up + under, left + right));
      pen.scale(fits, fits);
      const [x, y] = [(left - right) / 2, (up - under) / 2];
      for (let n = 8; n >= 0; n--) { pen.fillStyle = n ? '#8d8d8d' : '#fff'; pen.fillText(said, x + n * 0.55 - 2, y + n * 0.8 - 3); }
    });
  }
}
