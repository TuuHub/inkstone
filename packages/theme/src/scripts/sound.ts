// A sound as a line of bars, as loud as it is. Its own controls stay where this cannot run.

const BARS = 56;
/** What is longer is not fetched only to be drawn. */
const MOST = 6_000_000;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const PLAY = '<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path class="go-on" d="M5.6 3.9c0-.8.9-1.3 1.6-.9l8 5.1c.7.4.7 1.4 0 1.8l-8 5.1c-.7.4-1.6 0-1.6-.9z"/><path class="pause" d="M5.2 3.5h2.4v11H5.2zM10.4 3.5h2.4v11h-2.4z"/></svg>';

async function loudness(address: string): Promise<number[] | null> {
  const response = await fetch(address);
  if (!response.ok || Number(response.headers.get('content-length') ?? 0) > MOST) { void response.body?.cancel(); return null; }
  const samples = (await new OfflineAudioContext(1, 1, 22_050).decodeAudioData(await response.arrayBuffer())).getChannelData(0);
  const step = samples.length / BARS;
  const loud = Array.from({ length: BARS }, (_, bar) => {
    let sum = 0;
    let count = 0;
    for (let at = Math.floor(bar * step); at < (bar + 1) * step; at += 8) { sum += samples[at]! ** 2; count += 1; }
    return Math.sqrt(sum / count);
  });
  // Between the quiet and the loud of this one, so that a steady rain has a shape too.
  const sorted = loud.toSorted((a, b) => a - b);
  const [low, high] = [sorted[Math.floor(BARS * .08)]!, sorted[Math.floor(BARS * .96)]!];
  return loud.map((value) => .24 + .76 * Math.max(0, Math.min(1, (value - low) / (high - low || 1))));
}

export function draw(): void {
  const zh = document.documentElement.lang.startsWith('zh');
  for (const card of document.querySelectorAll('.kg-audio-card')) {
    const audio = card.querySelector('audio');
    if (!audio) continue;
    const title = card.querySelector('.kg-audio-title')?.textContent?.trim() ?? '';
    const face = card.querySelector<HTMLImageElement>('.kg-audio-thumbnail');
    const sound = document.createElement('div');
    sound.className = 'sound';
    sound.innerHTML = `<div class="rest"><div class="what"></div><div class="line"><button type="button">${PLAY}</button><div class="bars" role="slider" tabindex="0" aria-valuemin="0">${'<i></i>'.repeat(BARS)}</div><span class="n"></span></div></div>`;
    const what = sound.querySelector<HTMLElement>('.what')!;
    if (title) what.textContent = title; else what.remove();
    if (face) sound.prepend(Object.assign(new Image(), { src: face.src, alt: '', className: 'face', loading: 'lazy' }));
    const button = sound.querySelector('button')!;
    const bars = sound.querySelector<HTMLElement>('.bars')!;
    const time = sound.querySelector<HTMLElement>('.n')!;
    bars.setAttribute('aria-label', title || (zh ? '声音' : 'Sound'));
    const tell = () => {
      const long = Number.isFinite(audio.duration) ? audio.duration : 0;
      const part = long ? audio.currentTime / long : 0;
      sound.toggleAttribute('data-on', !audio.paused);
      button.ariaLabel = audio.paused ? (zh ? '播放' : 'Play') : (zh ? '暂停' : 'Pause');
      time.textContent = long ? clock(audio.currentTime > 0 ? audio.currentTime : long) : '';
      bars.setAttribute('aria-valuemax', String(Math.round(long)));
      bars.setAttribute('aria-valuenow', String(Math.round(audio.currentTime)));
      bars.setAttribute('aria-valuetext', clock(audio.currentTime));
      [...bars.children].forEach((bar, index) => bar.classList.toggle('heard', part > 0 && index / BARS < part));
    };
    for (const event of ['loadedmetadata', 'durationchange', 'timeupdate', 'play', 'pause', 'ended', 'seeked']) audio.addEventListener(event, tell);
    audio.addEventListener('ended', () => { audio.currentTime = 0; });
    let frame = 0;
    const follow = () => { tell(); frame = audio.paused ? 0 : requestAnimationFrame(follow); };
    audio.addEventListener('play', () => {
      for (const other of document.querySelectorAll('audio')) if (other !== audio) other.pause();
      if (!frame) follow();
    });
    button.addEventListener('click', () => { if (audio.paused) void audio.play(); else audio.pause(); });
    const seek = (event: PointerEvent) => {
      const { left, width } = bars.getBoundingClientRect();
      if (audio.duration) audio.currentTime = Math.max(0, Math.min(1, (event.clientX - left) / width)) * audio.duration;
    };
    bars.addEventListener('pointerdown', (event) => { bars.setPointerCapture(event.pointerId); seek(event); });
    bars.addEventListener('pointermove', (event) => { if (bars.hasPointerCapture(event.pointerId)) seek(event); });
    bars.addEventListener('keydown', (event) => {
      const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[event.key];
      if (by && audio.duration) { event.preventDefault(); audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + by)); }
    });
    audio.controls = false;
    audio.hidden = true;
    sound.append(audio);
    card.replaceWith(sound);
    tell();
    new IntersectionObserver(([entry], watch) => {
      if (!entry?.isIntersecting) return;
      watch.disconnect();
      loudness(audio.src).then((loud) => loud?.forEach((high, index) => (bars.children[index] as HTMLElement).style.setProperty('--high', `${Math.round(high * 28)}px`))).catch(() => undefined);
    }, { rootMargin: '200px' }).observe(sound);
  }
}
