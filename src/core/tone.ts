import { SPEAKER_RATE } from './host';

export type Note = [frequency: number, seconds: number];

// 10 ms: short enough not to be heard, long enough to remove the click at each note edge.
const FADE_SAMPLES = 320;

function sampleCount(seconds: number): number {
  return Math.round(seconds * SPEAKER_RATE);
}

function sample(frequency: number, index: number, count: number, volume: number): number {
  if (!frequency) {
    return 0;
  }

  const fade = Math.min(1, index / FADE_SAMPLES, (count - index) / FADE_SAMPLES);
  const wave = Math.sin((2 * Math.PI * frequency * index) / SPEAKER_RATE);

  return wave * volume * fade;
}

export function tone(notes: Note[], volume = 0.35): Uint8Array {
  const total = notes.reduce((sum, [, seconds]) => sum + sampleCount(seconds), 0);
  const pcm = new Int16Array(total);

  let offset = 0;

  for (const [frequency, seconds] of notes) {
    const count = sampleCount(seconds);

    for (let index = 0; index < count; index += 1) {
      pcm[offset] = Math.round(sample(frequency, index, count, volume) * 32767);
      offset += 1;
    }
  }

  return new Uint8Array(pcm.buffer);
}
