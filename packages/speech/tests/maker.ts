// A maker that answers as the real ones do, but for nothing.

import { encodeMp3 } from '../src/sound.ts';

type Any = Record<string, any>;
export const RATE = 24000;
/** A hum of so many seconds, as bare samples. */
export const hum = (seconds: number, rate = RATE) => {
  const samples = Int16Array.from({ length: Math.round(seconds * rate) }, (_, at) => Math.round(9000 * Math.sin(at / rate * 2 * Math.PI * 220)));
  return new Uint8Array(samples.buffer);
};
export const wave = (pcm: Uint8Array, rate = RATE, channels = 1) => {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * channels * 2, 28); head.writeUInt16LE(channels * 2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return new Uint8Array(Buffer.concat([head, pcm]));
};


export const KEY = 'a-key-that-nobody-may-see';
export interface Asked { maker: string; body: Any; key: string | null }

/** How it behaves, to be changed by a test, and what it was asked. */
export const mood = {
  asked: [] as Asked[],
  /** Refuses all, as it says here. */
  sour: null as { status: number; body: object } | null,
  /** Milliseconds before it answers. */
  slow: 0,
  /** What it offers, and which of it nobody is let to use. */
  offered: null as string[] | null,
  broken: '',
  lookups: 0,
  /** What the one that talks says instead of the text. */
  heard: null as string | null,
  calm(): void { Object.assign(mood, { sour: null, slow: 0, offered: null, broken: '', heard: null }); mood.asked.length = 0; },
};

const maker = Bun.serve<{ key: string; model: string; style: string; format: Any; text: string }>({
  port: 0,
  async fetch(request, server) {
    const url = new URL(request.url);
    if (url.pathname === '/realtime') {
      const [, key = ''] = (request.headers.get('sec-websocket-protocol') ?? '').split(', openai-insecure-api-key.');
      if (key !== KEY) return new Response(null, { status: 401 });
      return server.upgrade(request, { headers: { 'Sec-WebSocket-Protocol': 'realtime' }, data: { key, model: url.searchParams.get('model')!, style: '', format: {}, text: '' } }) ? undefined : new Response(null, { status: 400 });
    }
    if (request.method === 'GET') {
      mood.lookups += 1;
      if (!mood.offered || ![request.headers.get('x-goog-api-key'), request.headers.get('authorization')?.slice(7)].includes(KEY)) return new Response(null, { status: 403 });
      return Response.json(url.pathname === '/v1beta/models' ? { models: mood.offered.map((id) => ({ name: `models/${id}` })) } : url.pathname === '/models' ? { data: mood.offered.map((id) => ({ id })) } : {});
    }
    const body = await request.json() as Any;
    const spoken = url.pathname.match(/^\/v1beta\/models\/(.+):generateContent$/u)?.[1];
    if (mood.broken && (spoken ?? body.model) === mood.broken) return Response.json({ error: { message: 'This model does not do that' } }, { status: 400 });
    if (mood.slow) await Bun.sleep(mood.slow);
    if (mood.sour) return Response.json(mood.sour.body, { status: mood.sour.status });
    if (spoken) {
      const { text, speechMetadata } = body.contents[0].parts[0];
      mood.asked.push({ maker: 'gemini', body: { text, style: speechMetadata?.style ?? '', voice: body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, model: spoken }, key: request.headers.get('x-goog-api-key') });
      return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: Buffer.from(wave(hum(0.5 + text.length / 100))).toString('base64') } }] } }] });
    }
    if (url.pathname === '/v1/audio/speech') {
      mood.asked.push({ maker: 'custom', body, key: request.headers.get('authorization') });
      return new Response(await encodeMp3(hum(1), RATE) as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': 'audio/mpeg' } });
    }
    return url.pathname === '/away/audio/speech' ? Response.redirect('/v1/audio/speech', 307) : new Response(null, { status: 404 });
  },
  websocket: {
    message(socket, message) {
      const event = JSON.parse(String(message)) as Any;
      if (event.type === 'session.update') { socket.data.style = event.session.instructions; socket.data.format = event.session.audio.output; return; }
      if (event.type === 'conversation.item.create') { socket.data.text = event.item.content[0].text; return; }
      const said = socket.data.text.split('\n\n').slice(1).join('\n\n');
      mood.asked.push({ maker: 'openai', body: { text: said, style: socket.data.style, voice: socket.data.format.voice, model: socket.data.model }, key: socket.data.key });
      const sound = Buffer.from(hum(1));
      for (const at of [0, 1]) socket.send(JSON.stringify({ type: 'response.output_audio.delta', delta: sound.subarray(at * sound.length / 2, (at + 1) * sound.length / 2).toString('base64') }));
      socket.send(JSON.stringify({ type: 'response.output_audio_transcript.delta', delta: mood.heard ?? said }));
      socket.send(JSON.stringify({ type: 'response.done', response: { status: 'completed' } }));
    },
  },
});
// Several files of tests ask the same one, so none of them ends it.
maker.unref();
const there = `http://localhost:${maker.port}`;
export const REACH = { gemini: there, openai: `${there.replace('http', 'ws')}/realtime` };
/** Of one that speaks OpenAI's protocol, and of one that sends whoever asks somewhere else. */
export const ADDRESS = `${there}/v1`;
export const AWAY = `${there}/away`;
