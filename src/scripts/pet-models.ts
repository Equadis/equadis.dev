// The EqPet model picker: filter every creature look, click to build an evolution line, copy it as text.
type Model = {id: number; family: string; model: string; colour: string};

const PAGE = 240;
const SWATCH: Record<string, string> = {
  black: '#222', white: '#eee', grey: '#888', red: '#b3362c', orange: '#d9812b', brown: '#7a5230',
  yellow: '#d8bd3a', green: '#3f8a3a', blue: '#2f6fc4', purple: '#7a48b0'
};
const el = <T extends Element>(selector: string) => document.querySelector(selector) as T;

const form = el<HTMLFormElement>('#filters');
const search = form.elements.namedItem('text') as HTMLInputElement;
const family = form.elements.namedItem('family') as HTMLSelectElement;
const grid = el<HTMLDivElement>('#grid');
const picked = el<HTMLOListElement>('#picked');
const lineName = el<HTMLInputElement>('#name');
const out = el<HTMLTextAreaElement>('#out');

let models: Model[] = [];
let colour = '';
let shown = PAGE;
const line: Model[] = [];

function tile(m: Model, size: number) {
  const button = document.createElement('button');
  button.type = 'button';
  const img = document.createElement('img');
  img.src = `/pet/models/${m.id}.webp`;
  img.alt = `${m.model} ${m.colour}`;
  img.loading = 'lazy';
  img.width = img.height = size;
  const label = document.createElement('span');
  label.textContent = `${m.model} #${m.id}`;
  button.append(img, label);
  return button;
}

function matches() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  return models.filter(m =>
    (!family.value || m.family === family.value) && (!colour || m.colour === colour) &&
    words.every(w => `${m.family} ${m.model} ${m.colour} ${m.id}`.includes(w)));
}

function draw() {
  const found = matches();
  grid.replaceChildren(...found.slice(0, shown).map(m => {
    const button = tile(m, 128);
    button.addEventListener('click', () => { line.push(m); drawLine(); });
    return button;
  }));
  el('#count').textContent = `${found.length} of ${models.length} models`;
  el<HTMLButtonElement>('#more').hidden = found.length <= shown;
}

function text() {
  const title = lineName.value.trim() || 'New line';
  return `${title}: ` + line.map(m => `${m.id} ${m.model}`).join(' > ');
}

function drawLine() {
  picked.replaceChildren(...line.map((m, i) => {
    const item = document.createElement('li');
    const button = tile(m, 92);
    button.title = 'Remove';
    button.addEventListener('click', () => { line.splice(i, 1); drawLine(); });
    item.append(button);
    return item;
  }));
  out.value = line.length ? text() : '';
}

function refresh() { shown = PAGE; draw(); }

form.addEventListener('submit', event => event.preventDefault());
search.addEventListener('input', refresh);
family.addEventListener('change', refresh);
lineName.addEventListener('input', drawLine);
el('#more').addEventListener('click', () => { shown += PAGE; draw(); });
el('#clear').addEventListener('click', () => { line.length = 0; drawLine(); });
el('#copy').addEventListener('click', () => {
  out.select();
  navigator.clipboard?.writeText(out.value);
});

for (const [key, value] of Object.entries(SWATCH)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = key;
  button.style.background = value;
  button.style.color = ['white', 'yellow', 'grey', 'orange'].includes(key) ? '#111' : '#fff';
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    colour = colour === key ? '' : key;
    for (const b of el('#colours').children) b.setAttribute('aria-pressed', String(b.textContent === colour));
    refresh();
  });
  el('#colours').append(button);
}

fetch('/pet/models/models.json').then(r => r.json()).then((list: Model[]) => {
  models = list;
  for (const f of [...new Set(list.map(m => m.family))]) family.add(new Option(f, f));
  draw();
}).catch(() => { el('#count').textContent = 'The model list could not be loaded. Reload the page.'; });
