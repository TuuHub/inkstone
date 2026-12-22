// One text that is made to be slow could keep the only thread busy for minutes,
// and everybody with it. Then it is better to end, and be started again by
// whatever runs the server: that takes seconds, and what was written is on disk.

/** Ends the process when nothing else has had a turn for `most` milliseconds. */
export function endWhenStuck(most = 10_000): void {
  const turns = new Int32Array(new SharedArrayBuffer(4));
  setInterval(() => { Atomics.add(turns, 0, 1); }, 500);
  // On a thread of its own, which goes on while the other is stuck.
  const code = `onmessage = ({ data: turns }) => {
    let last = -1, since = Date.now();
    setInterval(() => {
      const now = Atomics.load(turns, 0);
      if (now !== last) { last = now; since = Date.now(); }
      else if (Date.now() - since > ${most}) { console.error('Stuck for too long, so it ends'); process.kill(process.pid, 'SIGKILL'); }
    }, 500);
  };`;
  new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).postMessage(turns);
}
