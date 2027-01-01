// How the world leans, said once for what is drawn and for what asks whether a thing
// can be seen: a window that stands just beside the picture comes into it by leaning.

const [FAR, ABOUT] = [2200, [960, 660] as const];
const shrunk = (rx: number, ry: number) => 1 - (Math.abs(rx) + Math.abs(ry)) * 0.004;

/** As CSS has it, for a layer as large as the picture. */
export const leanStyle = ([rx, ry]: [number, number]) => ({
  transformOrigin: `${ABOUT[0]}px ${ABOUT[1]}px`,
  transform: Math.abs(rx) + Math.abs(ry) > 0.01 ? `perspective(${FAR}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${shrunk(rx, ry)})` : undefined,
});

/** Where a point of the flat picture is seen once it leans. */
export function leaned(x: number, y: number, [rx, ry]: [number, number]): [number, number] {
  const [a, b, s] = [rx * Math.PI / 180, ry * Math.PI / 180, shrunk(rx, ry)];
  const [u, v] = [(x - ABOUT[0]) * s, (y - ABOUT[1]) * s];
  const [across, away] = [u * Math.cos(b), -u * Math.sin(b)];
  const [down, deep] = [v * Math.cos(a) - away * Math.sin(a), v * Math.sin(a) + away * Math.cos(a)];
  const near = 1 / (1 - deep / FAR);
  return [across * near + ABOUT[0], down * near + ABOUT[1]];
}

/** Whether any of a box can be seen in a picture of 1920 by 1080. */
export function inSight(x: number, y: number, wide: number, high: number, lean: [number, number]): boolean {
  const corners = [[x, y], [x + wide, y], [x, y + high], [x + wide, y + high]].map(([cx, cy]) => leaned(cx!, cy!, lean));
  const across = corners.map(([cx]) => cx);
  const down = corners.map(([, cy]) => cy);
  return Math.max(...across) >= 0 && Math.min(...across) <= 1920 && Math.max(...down) >= 0 && Math.min(...down) <= 1080;
}
