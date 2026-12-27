export interface BookMatchTarget {
  id: string;
  name?: string;
  searchName: string;
  chapters: number;
}

const SINGLE_CHAPTER_BOOKS = new Set(['flm', '2j', '3j', 'jud', 'ab']);

const NON_READING_SERIES_PATTERNS = [
  'plaster miodu',
  'straszne rekolekcje',
  'pachnidla',
  'mleko i miod',
  'bestiariusz',
  'ballady',
  'co na niedziele',
  'kwadransik',
  'q&a',
  'vlog',
  'konferencj',
  'kazanie',
  'homilia',
  'rekolekcj',
  'szkola modlitwy',
  'akrobatyka',
  'projekt jonasz',
  'wilki dwa',
  'slowo na niedziele',
  'slowo na dzis',
  'zwiastun',
  'trailer',
  'shorts',
  'podcast',
  'live',
  'transmisja',
];

/**
 * Explicit stem/alias table for all 73 books of the Catholic canon.
 * Checked against NBSP-normalized lowercase ASCII title prefix (before `||` if present).
 */
export const BOOK_STEMS: Record<string, string[]> = {
  // Ewangelie i Dzieje
  mt: ['mateusz'],
  mk: ['marka', 'marek'],
  lk: ['lukasz'],
  j: ['jana', 'jan'],
  dz: ['dziej'],
  ap: ['apokalips'],

  // Tora (Pięcioksiąg)
  rdz: ['rodzaj'],
  wj: ['wyjsc'],
  kpl: ['kaplan'],
  lb: ['liczb'],
  pwt: ['powtorzon'],

  // Listy Pawła + Hebrajczyków
  rz: ['rzymian'],
  '1kor': ['koryntian'],
  '2kor': ['koryntian'],
  ga: ['galat'],
  ef: ['efezjan'],
  flp: ['filipian'],
  kol: ['kolosan'],
  '1tes': ['tesaloniczan'],
  '2tes': ['tesaloniczan'],
  '1tm': ['tymoteusz'],
  '2tm': ['tymoteusz'],
  tt: ['tytus'],
  flm: ['filemon'],
  hbr: ['hebrajczyk'],

  // Księgi historyczne
  joz: ['jozue'],
  sdz: ['sedzi'],
  rt: ['rut'],
  '1sm': ['samuel'],
  '2sm': ['samuel'],
  '1krl': ['krolewsk'],
  '2krl': ['krolewsk'],
  '1krn': ['kronik'],
  '2krn': ['kronik'],
  ezd: ['ezdrasz'],
  ne: ['nehemiasz'],

  // Listy powszechne
  jk: ['jakub'],
  '1p': ['piotr'],
  '2p': ['piotr'],
  '1j': ['jana', 'jan'],
  '2j': ['jana', 'jan'],
  '3j': ['jana', 'jan'],
  jud: ['judy', 'juda'],

  // Księgi mądrościowe
  hi: ['hiob'],
  ps: ['psalm'],
  prz: ['przyslow', 'przypowiesc'],
  koh: ['kohelet', 'eklezjast'],
  pnp: ['piesn nad piesn', 'piesn piesn'],
  mdr: ['madrosc'],
  syr: ['syrach', 'eklezjastyk'],

  // Księgi prorockie
  iz: ['izajasz'],
  jr: ['jeremiasz'],
  ez: ['ezechiel'],
  dn: ['daniel'],
  oz: ['ozeasz'],
  jl: ['joel'],
  am: ['amos'],
  ab: ['abdiasz'],
  jon: ['jonasz'],
  mi: ['micheasz'],
  na: ['nahum'],
  ha: ['habakuk'],
  so: ['sofoniasz'],
  ag: ['aggeusz'],
  za: ['zachariasz'],
  ml: ['malachiasz'],

  // Pozostałe księgi
  est: ['ester'],
  lm: ['lamentacj', 'tren'],
  tb: ['tobiasz'],
  jdt: ['judyt'],
  '1mch': ['machabejsk'],
  '2mch': ['machabejsk'],
  ba: ['baruch'],
};

/**
 * Normalizes Polish strings aggressively:
 * - Converts ALL Unicode whitespace (including NBSP `\u00a0`) to ASCII space `' '`
 * - Decomposes combining marks (NFD) and strips diacritics
 * - Converts `ł` -> `l`
 * - Lowercases and collapses repeated spaces
 */
export function normalizePolish(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'l')
    .toLowerCase()
    .replace(/[\u00a0\u1680\u2000-\u200f\u202f\u205f\u3000\s]+/g, ' ')
    .trim();
}

function getExpectedOrdinal(bookId: string): 1 | 2 | 3 | null {
  if (bookId.startsWith('1')) return 1;
  if (bookId.startsWith('2')) return 2;
  if (bookId.startsWith('3')) return 3;
  return null;
}

function detectOrdinal(normPrefix: string): 1 | 2 | 3 | null {
  // Check leading digits ("1 list", "2 ksiega", "1. list", "iii ") or Polish ordinal words
  if (/^(?:1\b|i\b|pierwsz\w*\b)/.test(normPrefix) || /\b(?:1|pierwsz\w*)\s+(?:list|ksiega|ks\.?)\b/.test(normPrefix)) {
    return 1;
  }
  if (/^(?:2\b|ii\b|drug\w*\b)/.test(normPrefix) || /\b(?:2|drug\w*)\s+(?:list|ksiega|ks\.?)\b/.test(normPrefix)) {
    return 2;
  }
  if (/^(?:3\b|iii\b|trzec\w*\b)/.test(normPrefix) || /\b(?:3|trzec\w*)\s+(?:list|ksiega|ks\.?)\b/.test(normPrefix)) {
    return 3;
  }
  return null;
}

function hasNonReadingSeriesTag(normTitle: string): boolean {
  // Reject CNN as standalone word (don't match substrings)
  if (/\bcnn\b/.test(normTitle)) return true;
  for (const tag of NON_READING_SERIES_PATTERNS) {
    if (normTitle.includes(tag)) return true;
  }
  return false;
}

function stemMatchesWord(normPrefix: string, stem: string): boolean {
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Word boundary on left so e.g. 'rut' doesn't match 'brutal' and 'jan' doesn't match 'stojan'
  const re = new RegExp(`(?:^|[^a-z0-9])${escaped}`);
  return re.test(normPrefix);
}

/**
 * Strictly checks if a YouTube video title & channel correspond to the EXACT
 * Bible book and chapter reading from @Langustanapalmie.
 */
export function matchesBookAndChapter(
  title: string,
  channel: string,
  book: BookMatchTarget,
  chapter: number
): boolean {
  if (!title || !channel) return false;
  const normChannel = normalizePolish(channel);
  if (!normChannel.includes('langusta na palmie') && !normChannel.includes('szustak')) {
    return false;
  }

  const normFull = normalizePolish(title);
  if (hasNonReadingSeriesTag(normFull)) return false;

  // Reject multi-chapter compilations/ranges like "Rozdział 1-3" or "Psalm 1-5" or "1–2"
  if (/(?:rozdzial|rozdz\.?|psalm|ps\.?)\s*\d+\s*[-–]\s*\d+/.test(normFull)) {
    return false;
  }

  // Split around "||" or "|" when present to separate book name from chapter number
  const pipeParts = normFull.split(/\s*\|+\s*/);
  const normPrefix = pipeParts[0] || normFull;
  const normSuffix = pipeParts.slice(1).join(' | ');

  // 1. Disambiguate John/Revelation/Wisdom/Sirach/etc.
  if (book.id === 'j') {
    if (normPrefix.includes('list') || normPrefix.includes('apokalips')) return false;
    if (!normPrefix.includes('ewangeli') && !normFull.includes('ewangeli')) return false;
  }
  if (book.id === '1j' || book.id === '2j' || book.id === '3j') {
    if (normPrefix.includes('ewangeli') || normPrefix.includes('apokalips')) return false;
  }
  if (book.id === 'ap') {
    if (normPrefix.includes('ewangeli') || normPrefix.includes('list')) return false;
  }
  if (book.id === 'mdr') {
    if (normPrefix.includes('syrach')) return false;
  }
  if (book.id === 'syr') {
    if (!normPrefix.includes('syrach') && !normPrefix.includes('eklezjastyk')) return false;
  }
  if (book.id === 'mt' || book.id === 'mk' || book.id === 'lk') {
    if (normPrefix.includes('dzieje') || normPrefix.includes('list')) return false;
  }
  if (book.id === 'dz') {
    if (normPrefix.includes('ewangeli') || normPrefix.includes('list')) return false;
  }
  if (book.id === 'jud') {
    // Reject "List do Judy" confused with "Księga Judyty"
    if (normPrefix.includes('judyt')) return false;
  }
  if (book.id === 'jdt') {
    if (!normPrefix.includes('judyt')) return false;
  }
  if (book.id === 'ez') {
    if (normPrefix.includes('ezdrasz')) return false;
  }
  if (book.id === 'ezd') {
    if (normPrefix.includes('ezechiel')) return false;
  }
  if (book.id === 'koh') {
    if (normPrefix.includes('eklezjastyk') || normPrefix.includes('syrach')) return false;
  }

  // 2. Book stem check against title prefix (or full title if no pipe)
  const stems = BOOK_STEMS[book.id];
  if (!stems || stems.length === 0) return false;
  const searchSpace = pipeParts.length >= 2 ? normPrefix : normFull;
  const hasBookStem = stems.some((stem) => stemMatchesWord(searchSpace, stem));
  if (!hasBookStem) return false;

  // Special check for 'rt' (Rut) so e.g. short word doesn't misfire
  if (book.id === 'rt' && !/(?:^|[^a-z0-9])rut(?:$|[^a-z0-9])/.test(searchSpace)) {
    return false;
  }

  // 3. Strict ordinal check (1/2/3 numbered books vs unnumbered books)
  const expectedOrd = getExpectedOrdinal(book.id);
  const actualOrd = detectOrdinal(normPrefix);
  if (expectedOrd !== null) {
    if (actualOrd !== expectedOrd) return false;
  } else {
    if (actualOrd !== null) return false;
  }

  // 4. Strict chapter number check
  const chapterArea = pipeParts.length >= 2 ? normSuffix : normFull;

  // Check explicit "Rozdział XX" or "Psalm XX"
  const explicitMatch = normFull.match(/(?:rozdzial|rozdz\.?|psalm|ps\.?)\s*0*(\d+)\b/);
  if (explicitMatch) {
    const parsedNum = Number.parseInt(explicitMatch[1], 10);
    return parsedNum === chapter;
  }

  // No explicit "Rozdział"/"Psalm" keyword present
  if (SINGLE_CHAPTER_BOOKS.has(book.id) || book.chapters === 1) {
    // Allow chapterless title for single-chapter books, as long as no wrong number appears after "||"
    if (pipeParts.length >= 2 && normSuffix) {
      const numInSuffix = normSuffix.match(/\b0*(\d+)\b/);
      if (numInSuffix && Number.parseInt(numInSuffix[1], 10) !== chapter) return false;
    }
    return true;
  }

  // Multi-chapter book without explicit keyword: require exact number after `||` or trailing number
  if (pipeParts.length >= 2 && normSuffix) {
    const suffixNums = Array.from(normSuffix.matchAll(/\b0*(\d+)\b/g)).map((m) =>
      Number.parseInt(m[1], 10)
    );
    if (suffixNums.length > 0) {
      return suffixNums[0] === chapter;
    }
  }

  const trailingMatch = chapterArea.match(/\b0*(\d+)\s*$/);
  if (trailingMatch) {
    return Number.parseInt(trailingMatch[1], 10) === chapter;
  }

  return false;
}

/**
 * Computes a ranking score for candidate chapter reading videos.
 * Candidates that fail `matchesBookAndChapter` get a strong negative penalty (-1000).
 */
export function scoreStrictChapterCandidate(
  title: string,
  channel: string,
  durationSeconds: number,
  book: BookMatchTarget,
  chapter: number
): number {
  if (!matchesBookAndChapter(title, channel, book, chapter)) {
    return -1000;
  }
  const normChannel = normalizePolish(channel);
  const normTitle = normalizePolish(title);
  let score = 100;
  if (normChannel.includes('langusta na palmie')) score += 60;
  if (title.includes('||')) score += 25;
  if (normTitle.includes('rozdzial') || normTitle.includes('psalm')) score += 20;
  if (durationSeconds >= 120) score += 10;
  if (durationSeconds > 0 && durationSeconds < 60) score -= 30;
  return score;
}
