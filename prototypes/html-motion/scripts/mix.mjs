// Sound design for out/plan.json: whoosh on every cut (scripts/stickman/sfx.py), a procedural
// beat-locked bed with hits on the cuts (city-motion music.py, no samples), the bed ducked under the
// voice, then one EBU R128 pass to -14 LUFS / -1 dBTP. Writes out/audio.wav.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const REPO = resolve(ROOT, '..', '..');
const OUT = join(ROOT, 'out');
const python = process.env.PYTHON_BIN || 'python3';
const plan = JSON.parse(readFileSync(join(OUT, 'plan.json'), 'utf8'));
const cuts = plan.scenes.slice(1).map(s => s.start);

const sfxScript = 'import json,sys; sys.path.insert(0, sys.argv[1]); from stickman import sfx; '
  + 'sfx.write_track(sys.argv[2], float(sys.argv[3]), [(t, "whoosh") for t in json.loads(sys.argv[4])])';
execFileSync(python, ['-c', sfxScript, join(REPO, 'scripts'), join(OUT, 'sfx.wav'), String(plan.duration),
  JSON.stringify(cuts.map(c => Math.max(0, c - 0.12)))]);
execFileSync(python, [join(REPO, 'prototypes/city-motion/scripts/music.py'), '--duration', String(plan.duration),
  '--cuts', cuts.map(c => c.toFixed(2)).join(','), '--bpm', '112', '--key', 'E', '--mode', 'minor',
  '--seed', '5', '--tail', '0.6', '--arp-db', '-5', '--low-db', '-2', '--no-loudnorm', '--out', join(OUT, 'music.wav')]);

// bed at -17 dB under speech, compressed further while the voice speaks (sidechain)
const graph = [
  '[0:a]aformat=channel_layouts=stereo,asplit=2[v][key]',
  '[2:a]aformat=channel_layouts=stereo,volume=0.14[bed]',
  '[bed][key]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=350[duck]',
  '[1:a]aformat=channel_layouts=stereo,volume=0.55[fx]',
  '[v][duck][fx]amix=inputs=3:normalize=0:duration=first,loudnorm=I=-14:TP=-1:LRA=11[a]',
].join(';');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(OUT, 'voice.wav'), '-i', join(OUT, 'sfx.wav'), '-i', join(OUT, 'music.wav'),
  '-filter_complex', graph, '-map', '[a]', '-ar', '48000', join(OUT, 'audio.wav')]);
console.error(`mix: out/audio.wav (${cuts.length} cuts, ${plan.duration.toFixed(2)}s)`);
