// El filtro de nombres malsonantes (jugadores, ciudades y alianzas), en español y en inglés.
// `checkName` dice si un nombre está prohibido (se rechaza), es dudoso (pasa, pero se avisa a los
// moderadores en la consola) o está bien (null). Los moderadores añaden sus palabras desde la consola.

// Estas, en cualquier parte de una palabra: no hay nombres inocentes que las lleven.
const ANYWHERE = `
  hijoputa hijodeputa hijaputa joputa putamadr putita puton putona gilipoll cabron mierda cojon joder jodid jodet
  chupapoll comepoll chupamel mecago malparid culiao culiad conchatumadre conchetumadre conchesumadre conchud
  chingad chingar chingon chingat pendej pajiller masturb orgasm porno prostitut pederast pedofil pedophil paedoph
  zoofil necrofil incest clitoris negrata retrasad
  hitler himmler goebbels neonazi siegheil heilhitler holocaust alqaeda
  fuck motherf bitch asshole dickhead cocksuck pussy whore nigger nigga faggot bullshit blowjob handjob cumshot dildo
`;
// Estas, solo si son una palabra suelta; metidas dentro de otra, el nombre es dudoso.
const WORDS = `
  puta puto polla coño koño conyo maricon folla follar follador follada zorrona subnormal sudaca violador violacion
  vagina cunt shit slut rapist
`;
// Estas, solo si son una palabra suelta; dentro de otra no dicen nada (Penélope, Vergara, Titán…).
const EXACT = `
  pene penis culo semen esperma verga picha anal anus sexo tetas tetona cagada cago cagar follo marica bollera travelo
  furcia mamada pajero culero putero putilla nazi kkk hdp fag wank wanker twat tits boobs jizz milf hentai porn fck fuk
`;
// Estas, sueltas, pueden ser inocentes: pasan y se avisa.
const DOUBTFUL = `
  zorra perra guarra guarro ramera lupanar burdel imbecil idiota estupido estupida capullo gilipuertas bastardo bastarda
  teta ano caca pedo mojon zurullo chocho pito minga paja falo mamon mariquita tortillera panchito mongolo gonorrea
  ninfomana sex ass dick cock rape bastard retard idiot moron 1488
`;
// Y lo que lleva dentro alguna de las de arriba sin querer decirlo.
const SAFE = `
  disput comput diput reputac reputad imputa amputa maputo follaje ampolla repolla cepolla anales
  scunthorpe therapist shitak yoshit locojones
`;

const list = (text) => text.trim().split(/\s+/);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };
// Letras cirílicas y griegas que se ven como las nuestras
const LOOKALIKE = { а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ѕ: 's', ј: 'j', α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x' };

/** Sin mayúsculas ni tildes (la ñ se queda: «coño» no es «cono») y con las letras parecidas cambiadas. */
function plain(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[ñÑ]/g, '\u0001')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0001/g, 'ñ')
    .toLowerCase()
    .replace(/[^\x00-\x7f]/g, (c) => LOOKALIKE[c] ?? c);
}

/** Una palabra como expresión: cada letra, repetida cuantas veces sea («puuuta»), pero «ll» pide dos. */
const pattern = (word) => word.replace(/(.)\1*/gu, (run, c) => (run.length > 1 ? `${c}{${run.length},}` : `${c}+`));
/** Alguna de `words` (null si no hay ninguna). `whole`: la palabra entera, con su plural o sin él. */
const anyOf = (words, whole) => (words.length ? new RegExp(whole ? `^(?:${words.map(pattern).join('|')})(?:e?s+)?$` : words.map(pattern).join('|'), 'u') : null);

/**
 * Cómo se guarda una palabra de los moderadores (o null si no vale): letras y números, sin tildes;
 * con asteriscos (*palabra*), en cualquier parte del nombre.
 */
export function cleanWord(text) {
  const raw = plain(text).trim();
  const word = raw.replace(/^\*+|\*+$/g, '');
  if (!/^[\p{L}\p{N}]{3,30}$/u.test(word)) return null;
  return raw.startsWith('*') || raw.endsWith('*') ? `*${word}*` : word;
}

/** Las expresiones de todas las listas, con las palabras de los moderadores. */
function compile({ prohibir = [], avisar = [], permitir = [] } = {}) {
  const bare = (w) => w.replaceAll('*', '');
  const split = (words) => [words.filter((w) => w.startsWith('*')).map(bare), words.filter((w) => !w.startsWith('*'))];
  const [banAny, banWord] = split(prohibir);
  const [warnAny, warnWord] = split(avisar);
  const allowed = new Set(permitir.map(bare));
  const keep = (words) => words.filter((w) => !allowed.has(w));
  return {
    safe: new RegExp([...list(SAFE), ...allowed].sort((a, b) => b.length - a.length).map(pattern).join('|'), 'gu'),
    anywhere: anyOf([...keep(list(ANYWHERE)), ...banAny], false),
    words: anyOf(keep([...list(ANYWHERE), ...list(WORDS), ...list(EXACT), ...banWord]), true),
    inside: anyOf(keep([...list(ANYWHERE), ...list(WORDS), ...warnAny]), false),
    doubtful: anyOf(keep([...list(DOUBTFUL), ...warnWord]), true),
  };
}

const compiled = new WeakMap();
const BASE = {};

/** Las palabras de un nombre: separadas por espacios, puntos o mayúsculas, y las deletreadas (p.u.t.a). */
function tokens(name) {
  const out = new Set();
  const parts = plain(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  for (const p of parts) out.add(p);
  for (const p of String(name ?? '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').split(/[^\p{L}\p{N}\p{M}]+/u)) if (p) out.add(plain(p));
  let run = '';
  for (const p of [...parts, '']) {
    if (p.length === 1) run += p;
    else {
      if (run.length > 1) out.add(run);
      run = '';
    }
  }
  return { words: [...out], whole: parts.join('') };
}

/** Las lecturas de una palabra: tal cual, con los números como letras («p0ll4») y sin números («puta69»). */
function readings(word) {
  if (!/\d/.test(word)) return [word];
  const leet = (w, one) => w.replace(/\d/g, (d) => (d === '1' ? one : (LEET[d] ?? d)));
  const core = word.replace(/^\d+|\d+$/g, '');
  return [...new Set([word, leet(word, 'i'), leet(word, 'l'), leet(core, 'i'), leet(core, 'l'), word.replace(/\d/g, '')])].filter(Boolean);
}

/**
 * Qué tal es un nombre: null si está bien, o `{ level: 'prohibido' | 'dudoso' }`.
 * `words`: las de los moderadores ({ prohibir, avisar, permitir }).
 */
export function checkName(name, words = BASE) {
  let re = compiled.get(words);
  if (!re) compiled.set(words, (re = compile(words)));
  const { words: parts, whole } = tokens(name);
  let doubtful = false;
  for (const part of parts) {
    for (const reading of readings(part)) {
      // (lo inocente se quita; si queda algo, ya no es una palabra suelta)
      const w = reading.replace(re.safe, '·');
      if (re.words?.test(w) || re.anywhere?.test(w)) return { level: 'prohibido' };
      if (re.doubtful?.test(w) || re.inside?.test(w)) doubtful = true;
    }
  }
  // Todo junto, sin separadores («pu ta»): si es justo la palabra, prohibido; si solo la lleva, dudoso
  for (const reading of readings(whole)) {
    const w = reading.replace(re.safe, '·');
    if (re.words?.test(w)) return { level: 'prohibido' };
    if (re.anywhere?.test(w)) doubtful = true;
  }
  return doubtful ? { level: 'dudoso' } : null;
}
