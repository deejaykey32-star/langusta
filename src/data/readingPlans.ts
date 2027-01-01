import { BIBLE_BOOKS, BOOKS_BY_ID, PLAN_SECTIONS, type SectionId } from './bibleBooks';

export const VALID_PLAN_MODES = [
  '4year',
  '1year',
  'chronological',
  'canonical',
  'mcheyne',
  'balanced_4',
  'nt_psalms_180',
  'nt_90',
  'e100',
] as const;

export type PlanMode = (typeof VALID_PLAN_MODES)[number];

export interface ReadingPlanMeta {
  id: PlanMode;
  name: string;
  shortName: string;
  durationLabel: string;
  paceLabel: string;
  description: string;
  trackCount: number;
  badge: string;
  sourceLabel: string;
}

export const READING_PLANS: ReadingPlanMeta[] = [
  {
    id: '4year',
    name: 'Plan 4-letni (Langusta)',
    shortName: '4-letni',
    durationLabel: '4 lata',
    paceLabel: '1 rozdz./dzień na tor',
    description: 'Klasyczny układ 13 etapów (Mt → Dz → Tora → Mk → Listy Pawła → Historia → Łk → Reszta listów → Mądrościowe → J → Ap → Prorocy → Pozostałe).',
    trackCount: 4,
    badge: 'Polecany',
    sourceLabel: 'Langusta na Palmie',
  },
  {
    id: '1year',
    name: 'Plan roczny (Langusta)',
    shortName: 'Roczny',
    durationLabel: '365 dni',
    paceLabel: '4 rozdz./dzień',
    description: 'Całe Pismo Święte (1326 rozdziałów) w rok na 4 równoległe tory w 13-etapowej kolejności o. Adama Szustaka.',
    trackCount: 4,
    badge: 'Cała Biblia',
    sourceLabel: 'Langusta na Palmie',
  },
  {
    id: 'chronological',
    name: 'Plan Chronologiczny',
    shortName: 'Chronologiczny',
    durationLabel: '365 dni',
    paceLabel: '4 tory · historia',
    description: 'Wszystkie 73 księgi ułożone w historycznej kolejności wydarzeń (od stworzenia i Hioba przez królów, proroków, niewolę po listy apostolskie i Apokalipsę).',
    trackCount: 4,
    badge: 'Historia',
    sourceLabel: 'Układ chronologiczny',
  },
  {
    id: 'canonical',
    name: 'Plan Kanoniczny',
    shortName: 'Kanoniczny',
    durationLabel: '365 dni',
    paceLabel: '4 tory · ST→NT',
    description: 'Tradycyjna kolejność Biblii Tysiąclecia od Księgi Rodzaju aż po Apokalipsę św. Jana, rozłożona równomiernie na 4 tory.',
    trackCount: 4,
    badge: 'BT 73 księgi',
    sourceLabel: 'Biblia Tysiąclecia',
  },
  {
    id: 'mcheyne',
    name: "Plan M'Cheyne'a",
    shortName: "M'Cheyne",
    durationLabel: '365 dni',
    paceLabel: '4 tory · 2–4 rozdz.',
    description: "Inspirowany klasycznym planem Roberta Murraya M'Cheyne'a: codziennie równolegle Rodzina ST, Prorocy i Deuterokanoniczne, Mądrość/Psalmy oraz Nowy Testament.",
    trackCount: 4,
    badge: 'Klasyk',
    sourceLabel: "R. M. M'Cheyne",
  },
  {
    id: 'balanced_4',
    name: 'Plan 4 Filarów',
    shortName: '4 Filary',
    durationLabel: '365 dni',
    paceLabel: '4 gatunki/dzień',
    description: 'Każdego dnia różnorodność gatunków literackich: Prawo i Historia · Księgi Mądrościowe · Prorocy i Deuterokanoniczne · Nowy Testament.',
    trackCount: 4,
    badge: 'Różnorodny',
    sourceLabel: 'Plan gatunkowy',
  },
  {
    id: 'nt_psalms_180',
    name: 'Nowy Testament i Psalmy (180 dni)',
    shortName: 'NT + Psalmy',
    durationLabel: '181 dni',
    paceLabel: '3 tory · pół roku',
    description: 'Półroczny plan modlitwy i lektury: Ewangelie i Dzieje · Listy i Apokalipsa · Psalmy i Przysłowia.',
    trackCount: 3,
    badge: 'Półroczny',
    sourceLabel: 'Popularny online',
  },
  {
    id: 'nt_90',
    name: 'Nowy Testament w 90 dni',
    shortName: 'NT 90 dni',
    durationLabel: '89 dni',
    paceLabel: '3 tory · 3 mies.',
    description: 'Intensywna droga przez cały Nowy Testament (260 rozdziałów) w trzy miesiące na 3 zbalansowane tory.',
    trackCount: 3,
    badge: 'Szybki start',
    sourceLabel: 'Wyzwanie 90 dni',
  },
  {
    id: 'e100',
    name: 'Plan E100 (100 kluczowych rozdziałów)',
    shortName: 'E100',
    durationLabel: '100 dni',
    paceLabel: '1 rozdz./dzień',
    description: 'Najbardziej znane wprowadzenie do całej Biblii: 50 przełomowych rozdziałów Starego i 50 Nowego Testamentu.',
    trackCount: 1,
    badge: 'Esencja',
    sourceLabel: 'Scripture Union E100',
  },
];

export function isValidPlanMode(value: unknown): value is PlanMode {
  return typeof value === 'string' && (VALID_PLAN_MODES as readonly string[]).includes(value);
}

export function getReadingPlanMeta(mode: PlanMode): ReadingPlanMeta {
  return READING_PLANS.find((p) => p.id === mode) || READING_PLANS[0];
}

export interface ChapterRef {
  id: string; // e.g. "mt_1"
  bookId: string;
  bookName: string;
  bookAbbr: string;
  section: SectionId;
  chapter: number;
}

export interface PlanTrack {
  id: number; // 1..4
  name: string;
  shortName: string;
  description: string;
  chapters: ChapterRef[];
}

export interface DailyAssignment {
  day: number; // 1-based day index
  readings: (ChapterRef | null)[]; // length == tracks.length
}

function makeChapterRef(bookId: string, chapter: number): ChapterRef | null {
  const book = BOOKS_BY_ID[bookId];
  if (!book || chapter < 1 || chapter > book.chapters) return null;
  return {
    id: `${book.id}_${chapter}`,
    bookId: book.id,
    bookName: book.name,
    bookAbbr: book.abbr,
    section: book.section,
    chapter,
  };
}

function bookChapters(bookId: string, from = 1, to?: number): ChapterRef[] {
  const book = BOOKS_BY_ID[bookId];
  if (!book) return [];
  const end = Math.min(book.chapters, to ?? book.chapters);
  const start = Math.max(1, from);
  const out: ChapterRef[] = [];
  for (let ch = start; ch <= end; ch++) {
    const ref = makeChapterRef(bookId, ch);
    if (ref) out.push(ref);
  }
  return out;
}

function expandSpecs(specs: Array<string | [string, number, number]>): ChapterRef[] {
  const out: ChapterRef[] = [];
  for (const spec of specs) {
    if (typeof spec === 'string') {
      out.push(...bookChapters(spec));
    } else {
      out.push(...bookChapters(spec[0], spec[1], spec[2]));
    }
  }
  return out;
}

function sliceIntoFourTracks(
  ordered: ChapterRef[],
  meta: Array<{ name: string; shortName: string; descriptionPrefix: string }>
): PlanTrack[] {
  const chunks = [
    ordered.slice(0, 365),
    ordered.slice(365, 730),
    ordered.slice(730, 1095),
    ordered.slice(1095),
  ];
  return chunks.map((chapters, idx) => {
    const first = chapters[0];
    const last = chapters[chapters.length - 1];
    const rangeDesc =
      first && last
        ? `Od ${first.bookName} ${first.chapter} do ${last.bookName} ${last.chapter} (${chapters.length} rozdz.).`
        : `${chapters.length} rozdziałów.`;
    return {
      id: idx + 1,
      name: meta[idx]?.name || `Tor ${idx + 1}`,
      shortName: meta[idx]?.shortName || `Tor ${idx + 1}`,
      description: `${meta[idx]?.descriptionPrefix ? `${meta[idx].descriptionPrefix} ` : ''}${rangeDesc}`,
      chapters,
    };
  });
}

function buildRangeDescription(chapters: ChapterRef[], prefix = ''): string {
  const first = chapters[0];
  const last = chapters[chapters.length - 1];
  if (!first || !last) return `${prefix}${chapters.length} rozdziałów.`;
  return `${prefix}Od ${first.bookName} ${first.chapter} do ${last.bookName} ${last.chapter} (${chapters.length} rozdz.).`;
}

/**
 * Sequential 13-stage list for the 4-year plan in the exact user-specified order.
 */
export function getOrderedFourYearChapters(): ChapterRef[] {
  const ordered: ChapterRef[] = [];
  for (const section of PLAN_SECTIONS) {
    const books = BIBLE_BOOKS.filter((b) => b.section === section.id);
    for (const book of books) {
      ordered.push(...bookChapters(book.id));
    }
  }
  return ordered;
}

/**
 * 4-year plan tracks following the exact 13-stage canonical order
 * sliced sequentially into 4 × 365 days:
 * Rok 1: 365 rozdz., Rok 2: 365 rozdz., Rok 3: 365 rozdz., Rok 4: 231 rozdz. (total 1,326).
 */
export function buildFourYearTracks(): PlanTrack[] {
  const ordered = getOrderedFourYearChapters();
  const track1 = ordered.slice(0, 365);
  const track2 = ordered.slice(365, 730);
  const track3 = ordered.slice(730, 1095);
  const track4 = ordered.slice(1095);

  return [
    {
      id: 1,
      name: 'Tor 1 · Rok 1 (Dni 1–365)',
      shortName: 'Tor 1 · Rok 1',
      description: 'Od Ewangelii Mateusza 1 do Księgi Jozuego 6 (365 rozdziałów — pełny rok).',
      chapters: track1,
    },
    {
      id: 2,
      name: 'Tor 2 · Rok 2 (Dni 1–365)',
      shortName: 'Tor 2 · Rok 2',
      description: 'Od Księgi Jozuego 7 do Psalmu 45 (365 rozdziałów — pełny rok).',
      chapters: track2,
    },
    {
      id: 3,
      name: 'Tor 3 · Rok 3 (Dni 1–365)',
      shortName: 'Tor 3 · Rok 3',
      description: 'Od Psalmu 46 do Księgi Jeremiasza 30 (365 rozdziałów — pełny rok).',
      chapters: track3,
    },
    {
      id: 4,
      name: 'Tor 4 · Rok 4 (Dni 1–231)',
      shortName: 'Tor 4 · Rok 4',
      description: 'Od Księgi Jeremiasza 31 do Księgi Barucha 6 (231 rozdziałów — zakończenie planu).',
      chapters: track4,
    },
  ];
}

export function buildOneYearTracks(): PlanTrack[] {
  return buildFourYearTracks();
}

const CHRONOLOGICAL_SPECS: Array<string | [string, number, number]> = [
  'rdz',
  'hi',
  'wj',
  'kpl',
  'lb',
  'pwt',
  'joz',
  'sdz',
  'rt',
  '1sm',
  '2sm',
  '1krn',
  'ps',
  ['1krl', 1, 11],
  'prz',
  'koh',
  'pnp',
  ['2krn', 1, 9],
  ['1krl', 12, 22],
  '2krl',
  ['2krn', 10, 36],
  'oz',
  'jl',
  'am',
  'ab',
  'jon',
  'mi',
  'na',
  'ha',
  'so',
  'iz',
  'jr',
  'lm',
  'ba',
  'tb',
  'ez',
  'dn',
  'ezd',
  'ne',
  'ag',
  'za',
  'ml',
  'est',
  'jdt',
  'mdr',
  'syr',
  '1mch',
  '2mch',
  'mk',
  'mt',
  'lk',
  'j',
  'dz',
  '1tes',
  '2tes',
  'ga',
  '1kor',
  '2kor',
  'rz',
  'jk',
  'flp',
  'kol',
  'flm',
  'ef',
  '1tm',
  'tt',
  '1p',
  '2tm',
  '2p',
  'hbr',
  'jud',
  '1j',
  '2j',
  '3j',
  'ap',
];

function buildChronologicalTracks(): PlanTrack[] {
  const ordered = expandSpecs(CHRONOLOGICAL_SPECS);
  return sliceIntoFourTracks(ordered, [
    { name: 'Tor 1 · Początki i Królestwo', shortName: 'Tor 1 · Początki', descriptionPrefix: 'Patriarchowie, Wyjście, Sędziowie, Dawid.' },
    { name: 'Tor 2 · Psalmy i Podzielone Królestwo', shortName: 'Tor 2 · Królowie', descriptionPrefix: 'Psalmy, Salomon, królowie i pierwsi prorocy.' },
    { name: 'Tor 3 · Wygnanie i Powrót', shortName: 'Tor 3 · Prorocy', descriptionPrefix: 'Prorocy więksi, niewola, odbudowa, księgi mądrościowe.' },
    { name: 'Tor 4 · Chrystus i Kościół', shortName: 'Tor 4 · NT', descriptionPrefix: 'Ewangelie, Dzieje, listy w kolejności powstawania, Apokalipsa.' },
  ]);
}

const CANONICAL_BOOKS = [
  'rdz', 'wj', 'kpl', 'lb', 'pwt',
  'joz', 'sdz', 'rt', '1sm', '2sm', '1krl', '2krl', '1krn', '2krn',
  'ezd', 'ne', 'tb', 'jdt', 'est', '1mch', '2mch',
  'hi', 'ps', 'prz', 'koh', 'pnp', 'mdr', 'syr',
  'iz', 'jr', 'lm', 'ba', 'ez', 'dn',
  'oz', 'jl', 'am', 'ab', 'jon', 'mi', 'na', 'ha', 'so', 'ag', 'za', 'ml',
  'mt', 'mk', 'lk', 'j', 'dz',
  'rz', '1kor', '2kor', 'ga', 'ef', 'flp', 'kol', '1tes', '2tes', '1tm', '2tm', 'tt', 'flm', 'hbr',
  'jk', '1p', '2p', '1j', '2j', '3j', 'jud', 'ap',
];

function buildCanonicalTracks(): PlanTrack[] {
  const ordered = expandSpecs(CANONICAL_BOOKS);
  return sliceIntoFourTracks(ordered, [
    { name: 'Tor 1 · Pięcioksiąg i Historia', shortName: 'Tor 1 · ST I', descriptionPrefix: 'Od Księgi Rodzaju przez księgi historyczne.' },
    { name: 'Tor 2 · Kroniki i Mądrość', shortName: 'Tor 2 · ST II', descriptionPrefix: 'Historia powygnaniowa, Hiob i Psalmy.' },
    { name: 'Tor 3 · Mądrość i Prorocy', shortName: 'Tor 3 · ST III', descriptionPrefix: 'Księgi mądrościowe i prorockie.' },
    { name: 'Tor 4 · Prorocy i Nowy Testament', shortName: 'Tor 4 · NT', descriptionPrefix: 'Zakończenie ST oraz cały Nowy Testament.' },
  ]);
}

function buildMCheyneTracks(): PlanTrack[] {
  const track1 = expandSpecs(['rdz', 'wj', 'kpl', 'lb', 'pwt', 'joz', 'sdz', 'rt', '1sm', '2sm', '1krl', '2krl', '1krn', '2krn']);
  const track2 = expandSpecs(['ezd', 'ne', 'est', 'tb', 'jdt', '1mch', '2mch', 'iz', 'jr', 'lm', 'ba', 'ez', 'dn', 'oz', 'jl', 'am', 'ab', 'jon', 'mi', 'na', 'ha', 'so', 'ag', 'za', 'ml']);
  const track3 = expandSpecs(['hi', 'ps', 'prz', 'koh', 'pnp', 'mdr', 'syr']);
  const track4 = expandSpecs(['mt', 'mk', 'lk', 'j', 'dz', 'rz', '1kor', '2kor', 'ga', 'ef', 'flp', 'kol', '1tes', '2tes', '1tm', '2tm', 'tt', 'flm', 'hbr', 'jk', '1p', '2p', '1j', '2j', '3j', 'jud', 'ap']);

  return [
    {
      id: 1,
      name: 'Tor 1 · Rodzina ST (Prawo i Historia)',
      shortName: 'Tor 1 · Historia',
      description: buildRangeDescription(track1, 'Pięcioksiąg i kroniki Izraela. '),
      chapters: track1,
    },
    {
      id: 2,
      name: 'Tor 2 · Prorocy i Deuterokanoniczne',
      shortName: 'Tor 2 · Prorocy',
      description: buildRangeDescription(track2, 'Powrót z wygnania, księgi machabejskie i prorocy. '),
      chapters: track2,
    },
    {
      id: 3,
      name: 'Tor 3 · Księgi Mądrościowe i Psalmy',
      shortName: 'Tor 3 · Psalmy',
      description: buildRangeDescription(track3, 'Modlitwa, poezja i mądrość ST. '),
      chapters: track3,
    },
    {
      id: 4,
      name: 'Tor 4 · Nowy Testament',
      shortName: 'Tor 4 · NT',
      description: buildRangeDescription(track4, 'Ewangelie, Dzieje, listy i Apokalipsa. '),
      chapters: track4,
    },
  ];
}

function buildBalancedFourTracks(): PlanTrack[] {
  const track1 = expandSpecs(['rdz', 'wj', 'kpl', 'lb', 'pwt', 'joz', 'sdz', 'rt', '1sm', '2sm', '1krl', '2krl', '1krn', '2krn', 'ezd', 'ne']);
  const track2 = expandSpecs(['ps', 'prz', 'koh', 'pnp', 'hi', 'mdr', 'syr']);
  const track3 = expandSpecs(['iz', 'jr', 'lm', 'ba', 'ez', 'dn', 'oz', 'jl', 'am', 'ab', 'jon', 'mi', 'na', 'ha', 'so', 'ag', 'za', 'ml', 'est', 'tb', 'jdt', '1mch', '2mch']);
  const track4 = expandSpecs(['mt', 'mk', 'lk', 'j', 'dz', 'rz', '1kor', '2kor', 'ga', 'ef', 'flp', 'kol', '1tes', '2tes', '1tm', '2tm', 'tt', 'flm', 'hbr', 'jk', '1p', '2p', '1j', '2j', '3j', 'jud', 'ap']);

  return [
    {
      id: 1,
      name: 'Filar 1 · Prawo i Historia',
      shortName: 'Filar 1 · Historia',
      description: buildRangeDescription(track1),
      chapters: track1,
    },
    {
      id: 2,
      name: 'Filar 2 · Mądrość i Psalmy',
      shortName: 'Filar 2 · Mądrość',
      description: buildRangeDescription(track2),
      chapters: track2,
    },
    {
      id: 3,
      name: 'Filar 3 · Prorocy i Uzupełniające',
      shortName: 'Filar 3 · Prorocy',
      description: buildRangeDescription(track3),
      chapters: track3,
    },
    {
      id: 4,
      name: 'Filar 4 · Nowy Testament',
      shortName: 'Filar 4 · NT',
      description: buildRangeDescription(track4),
      chapters: track4,
    },
  ];
}

function buildNtPsalms180Tracks(): PlanTrack[] {
  const track1 = expandSpecs(['mt', 'mk', 'lk', 'j', 'dz']);
  const track2 = expandSpecs(['rz', '1kor', '2kor', 'ga', 'ef', 'flp', 'kol', '1tes', '2tes', '1tm', '2tm', 'tt', 'flm', 'hbr', 'jk', '1p', '2p', '1j', '2j', '3j', 'jud', 'ap']);
  const track3 = expandSpecs(['ps', 'prz']);

  return [
    {
      id: 1,
      name: 'Tor 1 · Ewangelie i Dzieje',
      shortName: 'Tor 1 · Ewangelie',
      description: buildRangeDescription(track1),
      chapters: track1,
    },
    {
      id: 2,
      name: 'Tor 2 · Listy i Apokalipsa',
      shortName: 'Tor 2 · Listy',
      description: buildRangeDescription(track2),
      chapters: track2,
    },
    {
      id: 3,
      name: 'Tor 3 · Psalmy i Przysłowia',
      shortName: 'Tor 3 · Psalmy',
      description: buildRangeDescription(track3),
      chapters: track3,
    },
  ];
}

function buildNt90Tracks(): PlanTrack[] {
  const track1 = expandSpecs(['mt', 'mk', 'lk', 'j']);
  const track2 = expandSpecs(['dz', 'rz', '1kor', '2kor', 'ga', 'ef', 'flp', 'kol', '1tes', '2tes']);
  const track3 = expandSpecs(['1tm', '2tm', 'tt', 'flm', 'hbr', 'jk', '1p', '2p', '1j', '2j', '3j', 'jud', 'ap']);

  return [
    {
      id: 1,
      name: 'Tor 1 · Cztery Ewangelie',
      shortName: 'Tor 1 · Ewangelie',
      description: buildRangeDescription(track1),
      chapters: track1,
    },
    {
      id: 2,
      name: 'Tor 2 · Dzieje i Listy Pawła I',
      shortName: 'Tor 2 · Dzieje/Paweł',
      description: buildRangeDescription(track2),
      chapters: track2,
    },
    {
      id: 3,
      name: 'Tor 3 · Listy i Apokalipsa',
      shortName: 'Tor 3 · Listy/Ap',
      description: buildRangeDescription(track3),
      chapters: track3,
    },
  ];
}

const E100_REFS: Array<[string, number]> = [
  // Stary Testament — 50 kluczowych rozdziałów
  ['rdz', 1], ['rdz', 2], ['rdz', 3], ['rdz', 6], ['rdz', 12],
  ['rdz', 15], ['rdz', 22], ['rdz', 28], ['rdz', 37], ['rdz', 50],
  ['wj', 3], ['wj', 12], ['wj', 14], ['wj', 20], ['wj', 32],
  ['kpl', 19], ['lb', 14], ['pwt', 6], ['pwt', 30], ['joz', 1],
  ['joz', 24], ['sdz', 6], ['rt', 1], ['1sm', 3], ['1sm', 16],
  ['1sm', 17], ['2sm', 7], ['2sm', 11], ['2sm', 12], ['1krl', 3],
  ['1krl', 8], ['1krl', 18], ['2krl', 5], ['ezd', 1], ['ne', 8],
  ['est', 4], ['hi', 1], ['hi', 38], ['ps', 1], ['ps', 23],
  ['ps', 51], ['ps', 139], ['prz', 3], ['koh', 3], ['iz', 6],
  ['iz', 40], ['iz', 53], ['jr', 31], ['dn', 3], ['ml', 3],
  // Nowy Testament — 50 kluczowych rozdziałów
  ['lk', 1], ['lk', 2], ['mt', 2], ['mt', 3], ['mt', 4],
  ['mt', 5], ['mt', 6], ['mt', 7], ['mk', 4], ['lk', 10],
  ['lk', 15], ['lk', 19], ['j', 1], ['j', 3], ['j', 4],
  ['j', 6], ['j', 10], ['j', 11], ['j', 13], ['j', 14],
  ['j', 15], ['j', 17], ['mt', 26], ['lk', 23], ['j', 19],
  ['j', 20], ['mt', 28], ['dz', 1], ['dz', 2], ['dz', 9],
  ['dz', 16], ['rz', 3], ['rz', 8], ['rz', 12], ['1kor', 12],
  ['1kor', 13], ['1kor', 15], ['2kor', 5], ['ga', 5], ['ef', 2],
  ['ef', 6], ['flp', 2], ['flp', 4], ['kol', 3], ['1tes', 4],
  ['hbr', 11], ['jk', 2], ['1p', 2], ['1j', 4], ['ap', 21],
];

function buildE100Tracks(): PlanTrack[] {
  const chapters = E100_REFS
    .map(([bookId, chapter]) => makeChapterRef(bookId, chapter))
    .filter((ref): ref is ChapterRef => Boolean(ref));

  return [
    {
      id: 1,
      name: 'E100 · 100 kluczowych rozdziałów Biblii',
      shortName: 'E100 (100 dni)',
      description: '50 najważniejszych rozdziałów Starego Testamentu i 50 Nowego Testamentu — po jednym dziennie.',
      chapters,
    },
  ];
}

export function getPlanTracks(mode: PlanMode): PlanTrack[] {
  switch (mode) {
    case '1year':
      return buildOneYearTracks();
    case 'chronological':
      return buildChronologicalTracks();
    case 'canonical':
      return buildCanonicalTracks();
    case 'mcheyne':
      return buildMCheyneTracks();
    case 'balanced_4':
      return buildBalancedFourTracks();
    case 'nt_psalms_180':
      return buildNtPsalms180Tracks();
    case 'nt_90':
      return buildNt90Tracks();
    case 'e100':
      return buildE100Tracks();
    case '4year':
    default:
      return buildFourYearTracks();
  }
}

export function getOrderedChaptersForPlan(mode: PlanMode): ChapterRef[] {
  const tracks = getPlanTracks(mode);
  const seen = new Set<string>();
  const ordered: ChapterRef[] = [];
  for (const track of tracks) {
    for (const ch of track.chapters) {
      if (seen.has(ch.id)) continue;
      seen.add(ch.id);
      ordered.push(ch);
    }
  }
  return ordered;
}

export function getMaxPlanDays(tracks: PlanTrack[]): number {
  return Math.max(...tracks.map((t) => t.chapters.length), 1);
}

/**
 * Computes which day index (1-based) corresponds to today given an ISO startDate.
 */
export function computeCurrentDayNumber(startDateIso: string, maxDays: number): number {
  const start = new Date(`${startDateIso}T00:00:00`);
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (Number.isNaN(start.getTime())) return 1;
  const diffDays = Math.floor((todayMidnight.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, Math.min(maxDays, diffDays + 1));
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Builds the daily assignments for a given 1-based day number across all tracks of the plan.
 */
export function getDailyReadings(tracks: PlanTrack[], day: number): DailyAssignment {
  const idx = Math.max(0, day - 1);
  return {
    day,
    readings: tracks.map((track) => track.chapters[idx] ?? null),
  };
}
