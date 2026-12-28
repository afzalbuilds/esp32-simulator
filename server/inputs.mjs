import { create, parts } from '../parts/index.mjs';

/** What a hand can do with a part. The drawing of the page knows the limits of every slider and the names of the keys. */
export function inputsOf(type, props) {
  const kind = parts[type], p = create({ id: 'x', type, props }), out = {}, plain = t => t.replace(/&(lt|gt|amp|quot|#39);/g, (_, c) => ({ lt: '<', gt: '>', amp: '&', quot: '"', '#39': "'" })[c]);
  for (const [k, v] of Object.entries(p.input)) out[k] = { start: v };
  if (kind.sends) out[kind.sends] = { do: 'set', text: true };
  for (const [tag] of kind.draw(p).matchAll(/<[^>]*\sdata-(?:slide|hold|toggle|add|pulse|pad|touch)="[^>]*>/g)) {
    const d = Object.fromEntries([...tag.matchAll(/data-(\w+)="([^"]*)"/g)].map(m => [m[1], plain(m[2])]));
    if (d.slide) Object.assign(out[d.slide], { do: 'set', min: +d.min, max: +d.max, step: +d.step });
    else if (d.pad) for (const k of d.pad.split(' ')) Object.assign(out[k], { do: 'set', min: -100, max: 100, step: 1 });
    else if (d.hold && out[d.hold]) { Object.assign(out[d.hold], { do: 'press' }); if (d.value !== undefined) (out[d.hold].options ||= []).push(d.value); }
    else if (d.toggle && out[d.toggle]) Object.assign(out[d.toggle], { do: 'set', options: [true, false] });
    else if (d.add && out[d.add]) Object.assign(out[d.add], { do: 'set', about: 'counts the steps of the knob, + to the right and - to the left' });
    else if (d.pulse && out[d.pulse]) Object.assign(out[d.pulse], { do: 'pulse' });
    else if (d.touch) Object.assign(out[d.touch], { do: 'press', points: [+d.w, +d.h], about: `where a finger is on the picture: "x y", x from 0 (left) to ${d.w - 1}, y from 0 (top) to ${d.h - 1}, as with setRotation(0) and as in the step pixel. "" is no finger` });
  }
  return out;
}
