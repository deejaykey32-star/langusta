import { BIBLE_BOOKS, BOOKS_BY_ID, PLAN_SECTIONS, type BibleBook, type SectionId } from './bibleBooks';

export type PlanMode = '4year' | '1year';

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
  readings: (ChapterRef | null)[]; // length 4 (Track 1..4)
}

function expandBooks(bookIds: string[]): ChapterRef[] {
  const refs: ChapterRef[] = [];
  for (const id of bookIds) {
    const book: BibleBook | undefined = BOOKS_BY_ID[id];
    if (!book) continue;
    for (let ch = 1; ch <= book.chapters; ch++) {
      refs.push({
        id: `${book.id}_${ch}`,
        bookId: book.id,
        bookName: book.name,
        bookAbbr: book.abbr,
        section: book.section,
        chapter: ch,
      });
    }
  }
  return refs;
}

/**
 * 4-year plan tracks following the exact 13-stage canonical order
 * (Mt → Dz → Tora → Mk → Listy Pawła → Księgi historyczne → Łk →
 * Reszta listów → Księgi mądrościowe → J → Apokalipsa → Prorockie → Pozostałe),
 * partitioned into 4 balanced tracks of at most 365 chapters each
 * (359 / 284 / 356 / 327 = 1,326 chapters total, 0 split books or stages).
 */
export function buildFourYearTracks(): PlanTrack[] {
  const ordered = getOrderedFourYearChapters();
  const sectionYear = new Map<SectionId, 1 | 2 | 3 | 4>(
    PLAN_SECTIONS.map((s) => [s.id, s.yearGroup])
  );

  return [
    {
      id: 1,
      name: 'Tor 1 (Rok 1) · Mt, Dz, Tora, Mk, Listy Pawła',
      shortName: 'Rok 1 · Mt–Listy Pawła',
      description: 'Etapy 1–5: Ew. Mateusza, Dzieje Apostolskie, Tora, Ew. Marka i Listy św. Pawła (359 rozdz.).',
      chapters: ordered.filter((ch) => sectionYear.get(ch.section) === 1),
    },
    {
      id: 2,
      name: 'Tor 2 (Rok 2) · Historyczne, Łk, Reszta listów',
      shortName: 'Rok 2 · Historia–Listy',
      description: 'Etapy 6–8: Księgi historyczne, Ew. Łukasza i pozostałe listy apostolskie (284 rozdz.).',
      chapters: ordered.filter((ch) => sectionYear.get(ch.section) === 2),
    },
    {
      id: 3,
      name: 'Tor 3 (Rok 3) · Mądrościowe, Jan, Apokalipsa',
      shortName: 'Rok 3 · Mądrość–Ap',
      description: 'Etapy 9–11: Księgi mądrościowe, Ew. Jana i Apokalipsa św. Jana (356 rozdz.).',
      chapters: ordered.filter((ch) => sectionYear.get(ch.section) === 3),
    },
    {
      id: 4,
      name: 'Tor 4 (Rok 4) · Prorockie i Pozostałe księgi',
      shortName: 'Rok 4 · Prorocy–Poz.',
      description: 'Etapy 12–13: Księgi prorockie i pozostałe księgi deuterokanoniczne (327 rozdz.).',
      chapters: ordered.filter((ch) => sectionYear.get(ch.section) === 4),
    },
  ];
}

/**
 * 1-year plan tracks (4 balanced parallel tracks, 1 chapter per track per day,
 * completing all 73 books within 365 days!).
 */
export function buildOneYearTracks(): PlanTrack[] {
  return [
    {
      id: 1,
      name: 'Tor 1 · Tora i Ewangelie',
      shortName: 'Tor 1 · Tora i Ewang.',
      description: 'Pięcioksiąg (Rdz–Pwt), cztery Ewangelie, Dzieje i Apokalipsa (326 rozdz.).',
      chapters: expandBooks(['mt', 'dz', 'rdz', 'wj', 'kpl', 'lb', 'pwt', 'mk', 'lk', 'j', 'ap']),
    },
    {
      id: 2,
      name: 'Tor 2 · Listy i Księgi historyczne',
      shortName: 'Tor 2 · Listy i Historia',
      description: 'Listy Pawła, reszta listów oraz księgi historyczne (360 rozdz.).',
      chapters: expandBooks([
        'rz', '1kor', '2kor', 'ga', 'ef', 'flp', 'kol', '1tes', '2tes', '1tm', '2tm', 'tt', 'flm', 'hbr',
        'joz', 'sdz', 'rt', '1sm', '2sm', '1krl', '2krl', '1krn', '2krn', 'ezd', 'ne',
        'jk', '1p', '2p', '1j', '2j', '3j', 'jud',
      ]),
    },
    {
      id: 3,
      name: 'Tor 3 · Księgi mądrościowe i uzupełniające',
      shortName: 'Tor 3 · Mądrościowe',
      description: 'Hiob, Psalmy, Przysłowia, Kohelet, Pnp, Mdr, Syr oraz Tb, Lm, Ba (338 rozdz.).',
      chapters: expandBooks(['hi', 'ps', 'prz', 'koh', 'pnp', 'mdr', 'syr', 'lm', 'ba', 'tb']),
    },
    {
      id: 4,
      name: 'Tor 4 · Prorockie i pozostałe',
      shortName: 'Tor 4 · Prorockie',
      description: 'Prorocy więksi i mniejsi (Iz–Ml) oraz Jdt, Est, 1–2 Mch (302 rozdz.).',
      chapters: expandBooks([
        'iz', 'jr', 'ez', 'dn', 'oz', 'jl', 'am', 'ab', 'jon', 'mi', 'na', 'ha', 'so', 'ag', 'za', 'ml',
        'est', 'jdt', '1mch', '2mch',
      ]),
    },
  ];
}

export function getPlanTracks(mode: PlanMode): PlanTrack[] {
  return mode === '1year' ? buildOneYearTracks() : buildFourYearTracks();
}

export function getMaxPlanDays(tracks: PlanTrack[]): number {
  return Math.max(...tracks.map((t) => t.chapters.length), 1);
}

/**
 * Sequential 13-stage list for the 4-year plan in the exact user-specified order.
 */
export function getOrderedFourYearChapters(): ChapterRef[] {
  const ordered: ChapterRef[] = [];
  for (const section of PLAN_SECTIONS) {
    const books = BIBLE_BOOKS.filter((b) => b.section === section.id);
    for (const book of books) {
      for (let ch = 1; ch <= book.chapters; ch++) {
        ordered.push({
          id: `${book.id}_${ch}`,
          bookId: book.id,
          bookName: book.name,
          bookAbbr: book.abbr,
          section: book.section,
          chapter: ch,
        });
      }
    }
  }
  return ordered;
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
 * Builds the 4 daily assignments for a given 1-based day number.
 * For both the 4-year and 1-year plans, all 1,326 chapters are distributed across
 * 4 tracks of at most 365 chapters each.
 */
export function getDailyReadings(tracks: PlanTrack[], day: number): DailyAssignment {
  const idx = Math.max(0, day - 1);
  return {
    day,
    readings: tracks.map((track) => track.chapters[idx] ?? null),
  };
}
