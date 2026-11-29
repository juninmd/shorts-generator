// Builds the composition from window.__PLAN (injected by the renderer). Every frame is a pure
// function of t: the GSAP timeline is paused and seeked; three.js and captions are drawn from t.
import { createCaptions } from './captions.js';
import { accelExit, f, popOver, softLand } from './eases.js';
import { createMotifs } from './motifs.js';

const plan = window.__PLAN;
document.getElementById('root').dataset.duration = String(plan.duration);
gsap.ticker.lagSmoothing(0);
gsap.ticker.sleep(); // no wall clock: only seek() moves time
gsap.defaults({ lazy: false });

const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? '' });
const words = text => text.split(' ').map(w => el('span', 'w', w));
const tl = gsap.timeline({ paused: true });
const last = plan.scenes.at(-1);

for (const s of plan.scenes) {
  const node = el('div', 'scene');
  const kicker = s.kicker ? node.appendChild(el('div', 'kicker', s.kicker)) : null;
  const year = s.year ? node.appendChild(el('div', 'year', String(s.year))) : null;
  const title = node.appendChild(el('div', 'title'));
  title.append(...words(s.title).flatMap((w, i) => (i ? [' ', w] : [w])));
  const body = s.body ? node.appendChild(el('div', 'body', s.body)) : null;
  document.getElementById('scenes').append(node);

  tl.set(node, { visibility: 'visible' }, s.start);
  if (kicker) tl.fromTo(kicker, { x: -40, opacity: 0 }, { x: 0, opacity: 1, duration: f(12), ease: softLand }, s.start);
  if (year) {
    const n = { v: s.year - 40 };
    tl.fromTo(year, { y: 80, opacity: 0 }, { y: 0, opacity: 1, duration: f(12), ease: softLand }, s.start);
    tl.to(n, { v: s.year, duration: f(20), ease: softLand, onUpdate: () => { year.textContent = String(Math.round(n.v)); } }, s.start);
    tl.fromTo(year, { scale: 1.12 }, { scale: 1, duration: f(15), ease: popOver }, s.start + f(20)); // lands with a pop
  }
  // kinetic title: word by word, 2-frame stagger (motionmaxxing: stagger 1-3 f, soft_land 12 f)
  tl.fromTo(title.querySelectorAll('.w'), { y: 70, opacity: 0 }, { y: 0, opacity: 1, duration: f(12), ease: softLand, stagger: f(2) }, s.start + f(4));
  if (body) tl.fromTo(body, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: f(12), ease: softLand }, s.start + f(10));
  if (s !== last) {
    tl.to(node.children, { y: -60, opacity: 0, duration: f(9), ease: accelExit, stagger: f(1) }, s.end - f(10));
    tl.set(node, { visibility: 'hidden' }, s.end);
    // wipe: a band sweeps across the cut (pixelfx slash-wipe idea, redrawn for 9:16)
    tl.fromTo('#wipe', { xPercent: -260 }, { xPercent: 260, duration: f(10), ease: 'none' }, s.end - f(5));
  }
  if (s.start > 0) tl.fromTo('#stage', { scale: 1.04 }, { scale: 1, duration: f(12), ease: softLand }, s.start); // punch on the cut
}
tl.set('#wipe', { xPercent: -260, skewX: -14 }, 0);
tl.fromTo('#progress i', { scaleX: 0 }, { scaleX: 1, duration: plan.duration, ease: 'none' }, 0);

const drawMotif = createMotifs(document.getElementById('gl'), plan);
const drawCaption = createCaptions(document.getElementById('caption'), plan.captions);
window.__timelines = { main: tl };
window.__hf = {
  duration: plan.duration,
  seek(t) { tl.seek(t, false); drawMotif(t); drawCaption(t); },
};
document.fonts.ready.then(() => { window.__hf.seek(0); window.__ready = true; });
