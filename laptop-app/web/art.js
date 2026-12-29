// Every picture in both apps, drawn for this project. The only outside text is a box's first letter.
// One set of rules: ink outline, flat colour, one lighter patch on the upper left.
export const INK = '#16252E';

// ---- Textures -------------------------------------------------------------------

// A small fixed-seed random, so the dirt looks the same each time.
function dice(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

export function dirtTile(night) {
  const [base, dark, pale] = night ? ['#6E3F35', '#5B3230', '#83503F'] : ['#C2713A', '#AB5C2C', '#D58A4E'];
  const r = dice(41);
  let s = '';
  for (let i = 0; i < 44; i++) {
    const x = r() * 480, y = r() * 480, w = 7 + r() * 13, h = 5 + r() * 7, a = r() * 60 - 30;
    // Drawn again one tile over, so the seams never show.
    for (const dx of [0, -480, 480]) for (const dy of [0, -480, 480]) {
      if (x + dx < -24 || x + dx > 504 || y + dy < -24 || y + dy > 504) continue;
      s += `<g transform="translate(${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}) rotate(${a.toFixed(0)})">` + (i % 3
        ? `<ellipse rx="${w.toFixed(1)}" ry="${h.toFixed(1)}" fill="${dark}"/><path d="M${-w * 0.5} ${-h * 0.45}Q0 ${-h * 0.95} ${w * 0.45} ${-h * 0.5}" stroke="${pale}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
        : `<path d="M-13 0q6 -6 12 0t12 0" stroke="${dark}" stroke-width="3" fill="none" stroke-linecap="round"/>`) + '</g>';
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480"><rect width="480" height="480" fill="${base}"/>${s}</svg>`;
}

function brickTile(night) {
  const tones = night ? ['#10282F', '#143138', '#0E242B', '#183A40'] : ['#1D4B4C', '#235656', '#1A4445', '#2B6361'];
  const line = night ? '#081A20' : '#12353A';
  const r = dice(7);
  let s = '';
  for (let row = 0; row < 6; row++) for (let c = -1; c < 4; c++) {
    const x = c * 48 + (row % 2) * 24, tone = tones[Math.floor(r() * 4)];
    const put = (at) => `<rect x="${at + 1.5}" y="${row * 24 + 1.5}" width="45" height="21" rx="5" fill="${tone}"/>`;
    if (x >= -24 && x < 168) s += put(x) + (x < 0 ? put(x + 192) : '');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="144" viewBox="0 0 192 144"><rect width="192" height="144" fill="${line}"/>${s}</svg>`;
}
export const asUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

// ---- The diver -------------------------------------------------------------------
// Moods: happy, sleepy, still, worried. Only the eyes, arms and props change.

const helmet = (eyes) => `
  <path d="M52 12h16v-7a4 4 0 0 0-4-4h-8a4 4 0 0 0-4 4Z" fill="#8FA7AE" stroke="${INK}" stroke-width="4"/>
  <circle cx="60" cy="47" r="37" fill="#D9823A" stroke="${INK}" stroke-width="4"/>
  <path d="M31 38a31 31 0 0 1 17-19" fill="none" stroke="#F6B975" stroke-width="6" stroke-linecap="round"/>
  <rect x="15" y="38" width="12" height="20" rx="5" fill="#F2BE45" stroke="${INK}" stroke-width="4"/>
  <rect x="93" y="38" width="12" height="20" rx="5" fill="#F2BE45" stroke="${INK}" stroke-width="4"/>
  <circle cx="60" cy="48" r="26" fill="#F2BE45" stroke="${INK}" stroke-width="4"/>
  <circle cx="60" cy="48" r="19" fill="#0F5560" stroke="${INK}" stroke-width="3.5"/>
  <g class="d-eyes">${eyes}</g>
  <path d="M47 42a15 15 0 0 1 8-8" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/>
  ${[[60, 25], [83, 48], [60, 71], [37, 48]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="${INK}"/>`).join('')}`;

const EYES = {
  happy: `<ellipse cx="53" cy="48" rx="5.5" ry="8" fill="#FFF6DD"/><ellipse cx="67" cy="48" rx="5.5" ry="8" fill="#FFF6DD"/><circle cx="54.5" cy="49" r="3" fill="${INK}"/><circle cx="68.5" cy="49" r="3" fill="${INK}"/>`,
  sleepy: `<path d="M47 49q6 5 11 0M62 49q6 5 11 0" fill="none" stroke="#FFF6DD" stroke-width="3.4" stroke-linecap="round"/>`,
  still: `<ellipse cx="53" cy="48" rx="5.5" ry="8" fill="#FFF6DD"/><ellipse cx="67" cy="48" rx="5.5" ry="8" fill="#FFF6DD"/><circle cx="51" cy="50" r="3" fill="${INK}"/><circle cx="65" cy="50" r="3" fill="${INK}"/><path d="M46 42h14M60 42h14" stroke="#0F5560" stroke-width="7"/>`,
  worried: `<circle cx="53" cy="49" r="7" fill="#FFF6DD"/><circle cx="67" cy="49" r="7" fill="#FFF6DD"/><circle cx="53" cy="51" r="2.4" fill="${INK}"/><circle cx="67" cy="51" r="2.4" fill="${INK}"/><path d="M46 40l9-4M74 40l-9-4" stroke="#FFF6DD" stroke-width="3" stroke-linecap="round"/>`,
};

// Each arm is drawn hanging from its shoulder at 0,0, so it can swing from there.
const arm = (side) => `<g class="d-arm d-arm-${side}" transform="translate(${side === 'l' ? 38 : 82} 92)"><g><path d="M0 0V20" stroke="${INK}" stroke-width="19" stroke-linecap="round"/><path d="M0 0V17" stroke="#E9CE93" stroke-width="11" stroke-linecap="round"/><circle cy="27" r="8" fill="#D9823A" stroke="${INK}" stroke-width="4"/></g></g>`;

export function diver(mood = 'happy', cls = '') {
  return `<svg class="diver ${mood} ${cls}" viewBox="0 0 120 152" aria-hidden="true"><g class="d-all">
    ${arm('l')}${arm('r')}
    <path d="M42 118v18M78 118v18" stroke="${INK}" stroke-width="24" stroke-linecap="round"/><path d="M42 118v14M78 118v14" stroke="#E9CE93" stroke-width="16" stroke-linecap="round"/>
    <path d="M26 148q0-13 14-13t15 13ZM65 148q1-13 15-13t14 13Z" fill="#6E8790" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M34 124q-3-36 8-42h36q11 6 8 42q-26 9-52 0Z" fill="#E9CE93" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M35 111q25 8 50 0" fill="none" stroke="${INK}" stroke-width="3.4"/><rect x="53" y="106" width="14" height="14" rx="3" fill="#F2BE45" stroke="${INK}" stroke-width="3.4"/>
    <path d="M32 90q0-13 28-13t28 13q-28 10-56 0Z" fill="#F2BE45" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <g class="d-head">${helmet(EYES[mood])}</g></g></svg>`;
}
export const badge = () => `<svg class="badge" viewBox="10 -2 100 90" aria-hidden="true">${helmet(EYES.happy)}</svg>`;

// ---- Bottles -----------------------------------------------------------------------

export const bottle = (colour, lost) => `<svg viewBox="0 0 40 84" aria-hidden="true">
  <rect x="14" y="2" width="12" height="13" rx="3" fill="#C98B4E" stroke="${INK}" stroke-width="3.4"/>
  <path d="M13 13h14v12q0 5 5 9q5 4 5 12v27q0 9-9 9H12q-9 0-9-9V46q0-8 5-12q5-4 5-9Z" fill="${lost ? '#A9B3AE' : '#CDEFE4'}" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>
  <path d="M5 47h30v22H5Z" fill="${lost ? '#7F8B88' : colour}"/><path d="M4.500 47h31M4.500 69h31" stroke="${INK}" stroke-width="2.6"/>
  ${lost ? `<path d="M14 52l12 12M26 52l-12 12" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>` : `<path d="M16 52l11 6l-11 6Z" fill="#FFF6DD" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`}
  <path d="M9 41q1-4 5-7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>`;

// ---- Icons: 32 units, 2.6 ink line, cream body, one colour ------------------------

const COLOURS = { food: '#F0643C', places: '#2FA98C', fix: '#F2BE45', move: '#E8569A', words: '#8E7CE0', gifts: '#F28B30', phone: '#46A7E8', study: '#9CC13C', faith: '#5C74D8', all: '#D9823A', gone: '#8B9995', unsorted: '#C9B98F' };
const SPARE = ['#F0643C', '#2FA98C', '#E8569A', '#8E7CE0', '#F28B30', '#46A7E8', '#9CC13C'];
export const colourOf = (id) => (Object.hasOwn(COLOURS, id) ? COLOURS[id] : SPARE[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % SPARE.length]);

const ICON = {
  all: () => `<path d="M12 4h8v5q0 3 3 5t3 6v4q0 4-4 4H10q-4 0-4-4v-4q0-4 3-6t3-5Z" fill="#FFF6DD"/><path d="M6.500 18.500h19v5h-19z" fill="#D9823A"/>`,
  food: (c) => `<path d="M5 14h22v7q0 7-7 7h-8q-7 0-7-7Z" fill="${c}"/><path d="M4 14h24M11 9q-2-2 0-5M17 9q-2-2 0-5M23 9q-2-2 0-5"/>`,
  places: (c) => `<path d="M16 28Q6 18 6 12a10 9 0 0 1 20 0q0 6-10 16Z" fill="${c}"/><circle cx="16" cy="12.500" r="3.600" fill="#FFF6DD"/>`,
  fix: (c) => `<path d="M21 4a7 7 0 0 0-7 9L4.500 22.500a3.500 3.500 0 0 0 5 5L19 18a7 7 0 0 0 9-8l-4.500 4l-5-1l-1-5Z" fill="${c}"/>`,
  move: (c) => `<path d="M10 16h12" stroke-width="5"/><rect x="4" y="8" width="7" height="16" rx="2.500" fill="${c}"/><rect x="21" y="8" width="7" height="16" rx="2.500" fill="${c}"/>`,
  words: (c) => `<path d="M8 5h16q4 0 4 4v8q0 4-4 4h-8l-7 6v-6H8q-4 0-4-4V9q0-4 4-4Z" fill="${c}"/><path d="M10 11h12M10 15.500h7"/>`,
  faith: (c) => `<path d="M16 5V3M12 9q0-4 4-4t4 4" fill="none"/><path d="M8 14q1-5 8-5t8 5Z" fill="${c}"/><path d="M8 14h16l-2 11H10Z" fill="#FFF6DD"/><path d="M16 23q-3.500-2-2-4.500q1-1.500 2-3q1 1.500 2 3q1.500 2.500-2 4.500Z" fill="#F2BE45"/><path d="M8.500 25h15v4h-15Z" fill="${c}"/>`,
  gifts: (c) => `<rect x="5" y="14" width="22" height="14" rx="2" fill="${c}"/><rect x="3.500" y="9" width="25" height="6" rx="2" fill="#FFF6DD"/><path d="M16 9v19M16 9q-8 0-7-4t7 4q0-8 6-5t-6 5"/>`,
  phone: (c) => `<rect x="8" y="3" width="16" height="26" rx="4" fill="${c}"/><path d="M11.500 8.500h9v12h-9z" fill="#FFF6DD"/><path d="M15 25h2"/>`,
  study: (c) => `<path d="M16 9q-5-4-12-3v18q7-1 12 3q5-4 12-3V6q-7-1-12 3Z" fill="${c}"/><path d="M16 9v18"/>`,
  unsorted: (c) => `<circle cx="16" cy="16" r="12" fill="${c}"/><path d="M12.5 13q0-4 3.500-4t3.500 3.500q0 2.500-3.500 4v2M16 22.800v.1"/>`,
  gone: () => `<circle cx="16" cy="16" r="11" fill="#C3CDC9"/><path d="M11 11l10 10M21 11L11 21"/>`,
};
export function icon(id, name = '') {
  const c = colourOf(id);
  // A box the AI made up has no drawing, so it gets its first letter.
  const inside = Object.hasOwn(ICON, id) ? ICON[id](c) : `<circle cx="16" cy="16" r="12" fill="${c}"/><text x="16" y="21.500" text-anchor="middle" font-size="16" font-family="Lalezar" fill="${INK}" stroke="none">${([...name.trim()][0] ?? '?').toLocaleUpperCase().replace(/[<&]/g, '?')}</text>`;
  return `<svg viewBox="0 0 32 32" fill="none" stroke="${INK}" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`;
}

export const wheel = () => `<svg class="wheel" viewBox="0 0 60 60" aria-hidden="true"><g fill="none" stroke-linecap="round"><path d="M30 8v44M8 30h44M14.500 14.500l31 31M45.500 14.500l-31 31" stroke="${INK}" stroke-width="9"/><path d="M30 8v44M8 30h44M14.500 14.500l31 31M45.500 14.500l-31 31" stroke="#FFF6DD" stroke-width="3.500"/><circle cx="30" cy="30" r="22" stroke="${INK}" stroke-width="12"/><circle cx="30" cy="30" r="22" stroke="#FFF6DD" stroke-width="5.500"/></g><circle cx="30" cy="30" r="7" fill="#F2BE45" stroke="${INK}" stroke-width="3.500"/></svg>`;

export const cog = () => `<svg viewBox="0 0 32 32" fill="none" stroke="${INK}" stroke-width="2.600" aria-hidden="true"><path d="M13.500 4h5l1 4l3.500 2l4-1.200l2.500 4.400l-3 2.800v0l3 2.800l-2.500 4.400l-4-1.200l-3.500 2l-1 4h-5l-1-4l-3.500-2l-4 1.200l-2.500-4.400l3-2.800l-3-2.800l2.500-4.400l4 1.200l3.500-2Z" fill="#F2BE45" stroke-linejoin="round"/><circle cx="16" cy="16" r="4" fill="#FFF6DD"/></svg>`;

// ---- Pictures for the export steps ---------------------------------------------------
// Plain drawn phones. They show what to press, not a copy of Instagram's screens.

const line = (x, y, w, c = '#C9D8CF') => `<rect x="${x}" y="${y}" width="${w}" height="9" rx="4.500" fill="${c}"/>`;
const words2 = (x, y, t, size = 15, fill = INK) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" fill="${fill}">${t}</text>`;
const tick = (x, y, on) => `<circle cx="${x}" cy="${y}" r="10" fill="${on ? '#36C5E3' : '#FFF6DD'}" stroke="${INK}" stroke-width="3"/>${on ? `<path d="M${x - 4.500} ${y}l3.500 4l6-7" fill="none" stroke="${INK}" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`;
const choiceRow = (y, t, on) => `<g>${on ? `<rect x="66" y="${y - 20}" width="188" height="40" rx="10" fill="#C5F0F5" stroke="${INK}" stroke-width="3"/>` : ''}${words2(80, y + 5, t, 16, on ? INK : '#5C6F70')}${tick(234, y, on)}</g>`;
const phoneArt = (inside) => `<svg viewBox="0 0 320 300" font-family="'Baloo Bhaijaan 2'" aria-hidden="true"><rect x="46" y="8" width="228" height="286" rx="26" fill="#8FA7AE" stroke="${INK}" stroke-width="5"/><rect x="58" y="26" width="204" height="250" rx="12" fill="#FFF6DD" stroke="${INK}" stroke-width="4"/>${inside}</svg>`;
export const STEP_ART = [
  phoneArt(`${line(76, 46, 90)}${line(76, 66, 150)}<rect x="74" y="98" width="172" height="52" rx="12" fill="#36C5E3" stroke="${INK}" stroke-width="4"/>${words2(92, 130, 'Export to device', 18)}<rect x="74" y="164" width="172" height="46" rx="12" fill="#FFF6DD" stroke="#A9BBB4" stroke-width="3"/>${line(92, 183, 120)}${line(76, 230, 130)}${line(76, 248, 90)}`),
  phoneArt(`${choiceRow(62, 'Messages', false)}${choiceRow(106, 'Saved', true)}${choiceRow(150, 'Likes', false)}${choiceRow(194, 'Comments', false)}${choiceRow(238, 'Followers', false)}`),
  phoneArt(`${words2(76, 58, 'Date range', 15, '#5C6F70')}${choiceRow(92, 'Last year', false)}${choiceRow(138, 'Last 3 years', false)}${choiceRow(184, 'All time', true)}${line(76, 226, 130)}${line(76, 246, 90)}`),
  phoneArt(`${words2(76, 58, 'Format', 15, '#5C6F70')}${choiceRow(98, 'HTML', false)}${choiceRow(148, 'JSON', true)}${line(76, 194, 150)}${line(76, 214, 110)}<path d="M78 98h54" stroke="#E2432F" stroke-width="4" stroke-linecap="round"/>`),
  phoneArt(`<path d="M84 74h152v92H84Z" fill="#FFF" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M84 76l76 54l76-54" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M160 178v26M149 194l11 12l11-12" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M126 216h28l7 8h35v36h-70Z" fill="#F2BE45" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M161 226v28" stroke="${INK}" stroke-width="4" stroke-dasharray="4 4"/>`),
];

// The two choices on the first screen.
export const CHOICE_ART = {
  links: `<svg viewBox="0 0 96 62" fill="none" stroke-linecap="round" aria-hidden="true"><g stroke="${INK}" stroke-width="17"><path d="M22 44a13 13 0 0 1 0-26h20a13 13 0 0 1 0 26"/><path d="M54 18a13 13 0 0 0 0 26h20a13 13 0 0 0 0-26"/></g><path d="M22 44a13 13 0 0 1 0-26h20a13 13 0 0 1 0 26" stroke="#36C5E3" stroke-width="8.500"/><path d="M54 18a13 13 0 0 0 0 26h20a13 13 0 0 0 0-26" stroke="#F2BE45" stroke-width="8.500"/></svg>`,
  zip: `<svg viewBox="0 0 84 62" stroke="${INK}" stroke-width="4" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h26l7 8h43v42H4Z" fill="#F2BE45"/><path d="M4 26h76" /><path d="M54 16v42" stroke-dasharray="6 5"/><rect x="47" y="34" width="14" height="13" rx="3" fill="#FFF6DD"/></svg>`,
};

/** Hands the dirt, bricks, water and chains to the stylesheet, in day or night colours. */
export function paintTiles(night) {
  const root = document.documentElement;
  root.dataset.look = night ? 'night' : 'day';
  const wave = (fill, line = INK) => asUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="14" viewBox="0 0 100 14"><path d="M0 8Q12.500 -2 25 8T50 8T75 8T100 8V14H0Z" fill="${fill}"/><path d="M-2 8Q12.500 -2 25 8T50 8T75 8T102 8" fill="none" stroke="${line}" stroke-width="3.500"/></svg>`);
  const rim = night ? '#C98563' : '#F6C184', base = night ? '#6E3F35' : '#C2713A', moss = night ? '#5E8B3A' : '#8CBF3F';
  const tiles = {
    '--dirt': asUrl(dirtTile(night)), '--brick': asUrl(brickTile(night)),
    '--wave': wave(night ? '#2BB3D3' : '#36C5E3'), '--wave-back': wave('#1391B5', '#0E6F8C'),
    '--chain': asUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="12" height="16" viewBox="0 0 12 16"><ellipse cx="6" cy="8" rx="3.600" ry="6.600" fill="none" stroke="${INK}" stroke-width="4"/><ellipse cx="6" cy="8" rx="3.600" ry="6.600" fill="none" stroke="#F2BE45" stroke-width="1.600"/></svg>`),
    '--edge': asUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="28" viewBox="0 0 180 28"><path d="M0 18Q22.500 11 45 18T90 18T135 18T180 18V28H0Z" fill="${base}"/><path d="M0 18Q22.500 11 45 18T90 18T135 18T180 18" fill="none" stroke="${INK}" stroke-width="8"/><path d="M0 20.500Q22.500 13.500 45 20.500T90 20.500T135 20.500T180 20.500" fill="none" stroke="${rim}" stroke-width="4"/><path d="M8 17q-1-9 5-6q0-9 6-4q3-9 7-1q6-6 7 3q6-3 4 7Q22 11 8 17Z" fill="${moss}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></svg>`),
  };
  for (const [name, tile] of Object.entries(tiles)) root.style.setProperty(name, tile);
}
