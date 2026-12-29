// The five steps that get your export out of Instagram, with a picture for each. Both apps show them.
import { STEP_ART } from './art.js';

const STEPS = [
  { title: 'Choose "Export to device"', text: "Open Instagram's export page and make a new export. Instagram may ask you to sign in there. Dubki never sees your password." },
  { title: 'Tick only "Saved"', text: 'Turn everything else off. Your messages and photos stay out of the file, and it arrives sooner.' },
  { title: 'Set the dates to "All time"', text: 'Any other choice leaves out your older reels.', warn: 'Check this one twice. "Last year" is easy to miss.' },
  { title: 'Set the format to "JSON"', text: 'Dubki can only read the JSON kind.', warn: 'Not HTML. An HTML file has to be made again.' },
  { title: 'Wait for the email, then pick the zip', text: 'Instagram emails you when the file is ready. Download it and pick it here. No need to unpack it.' },
];
export const LAST = STEPS.length - 1;

/** `extras` holds one more button for a step, by its number. `move` runs on every step, `pick` at the end. */
export function guide({ extras, move, pick }) {
  const $ = (id) => document.getElementById(id);
  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children.filter(Boolean));
    return el;
  };
  let station = 0;
  $('stations').append(...STEPS.map(({ title }, i) => make('li', {}, make('button', { type: 'button', textContent: i + 1, ariaLabel: `Step ${i + 1}: ${title}`, onclick: () => show(i) }))));

  function show(n) {
    station = n;
    const { title, text, warn } = STEPS[n];
    const extra = extras[n];
    [...$('stations').children].forEach((li, i) => {
      li.classList.toggle('wet', i <= n);
      if (i === n) li.firstChild.setAttribute('aria-current', 'true');
      else li.firstChild.removeAttribute('aria-current');
    });
    $('step').replaceChildren(make('div', { innerHTML: STEP_ART[n] }), make('div', {}, make('h3', { textContent: title }), make('p', { textContent: text }),
      warn && make('p', { className: 'warn', textContent: warn }),
      extra && make('button', { className: 'small-btn', type: 'button', textContent: extra.words, onclick: extra.press })));
    $('step-back').hidden = !n;
    $('step-words').textContent = n === LAST ? 'Pick the zip' : 'Next step';
  }
  $('step-back').addEventListener('click', () => { move(); show(station - 1); });
  $('step-next').addEventListener('click', () => {
    if (station === LAST) return pick();
    move();
    show(station + 1);
  });
  return show;
}
