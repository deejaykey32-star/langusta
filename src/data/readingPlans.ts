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
 * 4-year plan tracks (4 parallel tracks, 1 chapter per track per day).
 * Inside the app we also expose the exact 13-stage sequential view matching:
 * Mt → Dz → Tora → Mk → Listy Pawła → Księgi historyczne → Łk →
 * Reszta listów → Księgi mądrościowe → J → Apokalipsa → Prorockie → Pozostałe.
 */
export function buildFourYearTracks(): PlanTrack[] {
  return [
    {
      id: 1,
      name: 'Tor 1 · Ewangelie i Apokalipsa',
      shortName: 'Tor 1 · Ewangelie',
      description: 'Mateusz, Marek, Łukasz, Jan i Apokalipsa św. Jana.',
      chapters: expandBooks(['mt', 'mk', 'lk', 'j', 'ap']),
    },
    {
      id: 2,
      name: 'Tor 2 · Dzieje i Listy Apostolskie',
      shortName: 'Tor 2 · Dzieje i Listy',
      description: 'Dzieje Apostolskie, Listy św. Pawła i pozostałe listy apostolskie.',
      chapters: expandBooks([
        'dz',
        'rz', '1kor', '2kor', 'ga', 'ef', 'flp', 'kol', '1tes', '2tes', '1tm', '2tm', 'tt', 'flm', 'hbr',
        'jk', '1p', '2p', '1j', '2j', '3j', 'jud',
      ]),
    },
    {
      id: 3,
      name: 'Tor 3 · Tora i Księgi historyczne',
      shortName: 'Tor 3 · Tora i Historia',
      description: 'Pięcioksiąg Mojżesza oraz księgi historyczne Izraela.',
      chapters: expandBooks([
        'rdz', 'wj', 'kpl', 'lb', 'pwt',
        'joz', 'sdz', 'rt', '1sm', '2sm', '1krl', '2krl', '1krn', '2krn', 'ezd', 'ne',
      ]),
    },
    {
      id: 4,
      name: 'Tor 4 · Mądrościowe, Prorockie i Pozostałe',
      shortName: 'Tor 4 · Mądrość i Prorocy',
      description: 'Księgi mądrościowe, prorocy więksi i mniejsi oraz pozostałe księgi.',
      chapters: expandBooks([
        'hi', 'ps', 'prz', 'koh', 'pnp', 'mdr', 'syr',
        'iz', 'jr', 'ez', 'dn', 'oz', 'jl', 'am', 'ab', 'jon', 'mi', 'na', 'ha', 'so', 'ag', 'za', 'ml',
        'est', 'lm', 'tb', 'jdt', '1mch', '2mch', 'ba',
      ]),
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
      description: 'Listy Pawła, reszta listów oraz księgi historyczne (350 rozdz.).',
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
 * For the 4-year plan, we distribute the 1,316 chapters cleanly across 4 parallel tracks;
 * for the 1-year plan, each track completes within 365 days at 1 chapter/day.
 */
export function getDailyReadings(tracks: PlanTrack[], day: number): DailyAssignment {
  const idx = Math.max(0, day - 1);
  return {
    day,
    readings: tracks.map((track) => track.chapters[idx] ?? null),
  };
}
