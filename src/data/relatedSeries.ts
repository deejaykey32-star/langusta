import verifiedChaptersJson from './verifiedChapters.json';

export interface CuratedVideoLink {
  title: string;
  series: string;
  kind: 'Rekolekcje' | 'Konferencja' | 'Czytanie' | 'Podcast' | 'Komentarz niedzielny' | 'Vlog';
  description: string;
  videoId?: string; // Only verified YouTube video IDs from live search results
  searchQuery: string; // Exact @Langustanapalmie query fallback/discovery
}

/**
 * Verified YouTube video IDs discovered from Langusta na Palmie search results
 * across all 73 books of the Bible (1,207+ chapters), plus exact series mappings
 * for retreats, conferences, podcasts, and Sunday readings.
 */
export const VERIFIED_READING_VIDEOS: Record<string, string> = {
  ...(verifiedChaptersJson as Record<string, string>),
  'mt_1': '7eDzVHij8cE',
  'mt_2': 'dvBHz0_8xYg',
  'mt_5': 'sglfTQDBa5A',
  'mt_11': '9V9Zrm_WZlg',
};

const EXTRA_CURATED_VIDEO_IDS = [
  'JSc2QTYUB4o',
  'xAnvEhC872s',
  'r-2Jhl4c22Q',
  'PzTOc1CkhLk',
  'pdd0HlZxcmc',
  'rzSJwqXdle0',
  'y0tN76sA9sw',
  'H_1QxrD2Tlo',
  'z0EzOVrbXmU',
  'vN9L39LfSz4',
  'wKseFN3bJWM',
];

/**
 * Complete deduplicated list of all tracked YouTube video IDs across all 73 Bible books
 * and curated Langusta na Palmie series (Pachnidła, Straszne rekolekcje, Mleko i miód, etc.).
 */
export const ALL_TRACKED_VIDEO_IDS: string[] = Array.from(
  new Set([...Object.values(VERIFIED_READING_VIDEOS), ...EXTRA_CURATED_VIDEO_IDS])
);

/**
 * Exact episode mapping of "Straszne rekolekcje" (sezon 1 — Apokalipsa św. Jana)
 * to specific chapters of the Book of Revelation (Ap 1–22).
 */
const APOCALYPSE_STRASZNE_MAP: Record<number, CuratedVideoLink[]> = {
  1: [
    {
      title: 'Straszne rekolekcje [#1] Wprowadzenie',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wstęp do Apokalipsy św. Jana i wyjaśnienie, jak czytać tę księgę jako list pełen nadziei.',
      videoId: 'JSc2QTYUB4o',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 1 Wprowadzenie',
    },
    {
      title: 'Straszne rekolekcje [#2] Zachwyt',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Spotkanie Jana z Chrystusem uwielbionym i sens pierwszego rozdziału Apokalipsy.',
      videoId: 'xAnvEhC872s',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 2 Zachwyt',
    },
  ],
  2: [
    {
      title: 'Straszne rekolekcje [#2] Zachwyt — Listy do Kościołów',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Kontekst listów do siedmiu Kościołów (Efez, Smyrna, Pergamon, Tiatyra).',
      videoId: 'xAnvEhC872s',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje Efez Smyrna Pergamon',
    },
  ],
  3: [
    {
      title: 'Straszne rekolekcje — Kościoły w Sardes, Filadelfii i Laodycei',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Rozważanie o letniości, czuwaniu i otwartych drzwiach przed Chrystusem.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 3',
    },
  ],
  4: [
    {
      title: 'Straszne rekolekcje [#4] Starcy',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wizja tronu Bożego, dwudziestu czterech starców i liturgii nieba (Ap 4).',
      videoId: 'r-2Jhl4c22Q',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 4 Starcy',
    },
    {
      title: 'Straszne rekolekcje [#5] Cztery zwierzęta',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Symbolika czterech istot żyjących wokół tronu Najwyższego.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 5 Cztery zwierzęta',
    },
  ],
  5: [
    {
      title: 'Straszne rekolekcje [#6] Siedem pieczęci',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Księga zapieczętowana i Baranek, który jedyny jest godzien ją otworzyć.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 6 Siedem pieczęci',
    },
  ],
  6: [
    {
      title: 'Straszne rekolekcje [#7] Jeźdźcy Apokalipsy',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Otwarcie pierwszych czterech pieczęci i znaczenie czterech jeźdźców.',
      videoId: 'PzTOc1CkhLk',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 7 Jeźdźcy Apokalipsy',
    },
    {
      title: 'Straszne rekolekcje [#8] Piąta pieczęć',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wołanie męczenników spod ołtarza i cierpliwość Boga.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 8 Piąta pieczęć',
    },
    {
      title: 'Straszne rekolekcje [#9] Szósta pieczęć',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wstrząs kosmiczny i pytanie: kto zdoła się ostać?',
      videoId: 'pdd0HlZxcmc',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 9 Szósta pieczęć',
    },
  ],
  7: [
    {
      title: 'Straszne rekolekcje [#10] 144 tysiące',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Co naprawdę oznacza liczba 144 tysięcy opieczętowanych sług Boga.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 10 144 tysiące',
    },
    {
      title: 'Straszne rekolekcje [#11] Orszak Baranka',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wielki tłum w białych szatach przed tronem Boga i Baranka.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 11 Orszak Baranka',
    },
  ],
  8: [
    {
      title: 'Straszne rekolekcje [#12] Siódma pieczęć',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Cisza w niebie, modlitwy świętych i początek siedmiu trąb.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 12 Siódma pieczęć',
    },
  ],
  9: [
    {
      title: 'Straszne rekolekcje [#14] Szósta trąba',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Piąta i szósta trąba jako wezwanie do nawrócenia serca.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 14 Szósta trąba',
    },
  ],
  10: [
    {
      title: 'Straszne rekolekcje [#15] Książeczka',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Słodko-gorzka książeczka w ręku anioła i prorockie posłannictwo.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 15 Książeczka',
    },
  ],
  11: [
    {
      title: 'Straszne rekolekcje [#16] Dwaj świadkowie',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Mierzenie świątyni, dwaj świadkowie i siódma trąba.',
      videoId: 'rzSJwqXdle0',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 16 Dwaj świadkowie',
    },
  ],
  12: [
    {
      title: 'Straszne rekolekcje [#17] Niewiasta i smok',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wielki znak na niebie: Niewiasta obleczona w słońce i walka ze smokiem.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 17 Niewiasta i smok',
    },
  ],
  13: [
    {
      title: 'Straszne rekolekcje [#19] Fałszywy prorok',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Bestia z morza, bestia z ziemi i duchowe rozeznawanie fałszu.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 19 Fałszywy prorok',
    },
  ],
  16: [
    {
      title: 'Straszne rekolekcje [#22] Harmagedon',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Czasze gniewu Bożego i prawdziwy sens bitwy pod Harmagedonem.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 22 Harmagedon',
    },
  ],
  17: [
    {
      title: 'Straszne rekolekcje [#23] Wielka nierządnica',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Upadek Babilonu jako symbolu samowystarczalności i bałwochwalstwa.',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 23 Wielka nierządnica',
    },
  ],
  20: [
    {
      title: 'Straszne rekolekcje [#25] Tysiącletnie królestwo',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Związanie smoka, tysiącletnie królowanie i Sąd Ostateczny.',
      videoId: 'y0tN76sA9sw',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 25 Tysiącletnie królestwo',
    },
  ],
  21: [
    {
      title: 'Straszne rekolekcje [#26] Jak wygląda niebo',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Nowe niebo, nowa ziemia i Jeruzalem zstępujące od Boga.',
      videoId: 'H_1QxrD2Tlo',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 26 Jak wygląda niebo',
    },
  ],
  22: [
    {
      title: 'Straszne rekolekcje [#26] Jak wygląda niebo — Finał Apokalipsy',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Rzeka wody życia, „Przyjdź, Panie Jezu!” i zakończenie Pisma Świętego.',
      videoId: 'H_1QxrD2Tlo',
      searchQuery: 'Langusta na Palmie Straszne rekolekcje 26 Jak wygląda niebo',
    },
  ],
};

/**
 * Thematic series across the Bible from Langusta na Palmie (Adam Szustak OP).
 */
export function getCuratedRelatedVideos(
  bookId: string,
  bookName: string,
  chapter: number
): CuratedVideoLink[] {
  const results: CuratedVideoLink[] = [];

  // 1. Apokalipsa -> Straszne rekolekcje (sezon 1)
  if (bookId === 'ap') {
    const exact = APOCALYPSE_STRASZNE_MAP[chapter];
    if (exact) {
      results.push(...exact);
    } else {
      results.push({
        title: `Straszne rekolekcje — Apokalipsa św. Jana (rozdział ${chapter})`,
        series: 'Straszne rekolekcje (2017)',
        kind: 'Rekolekcje',
        description: 'Cykl rekolekcji wielkopostnych poświęconych Księdze Apokalipsy.',
        searchQuery: `Langusta na Palmie Straszne rekolekcje Apokalipsa`,
      });
    }
  }

  // 2. Księga Zachariasza -> Straszne rekolekcje (edycja o Zachariaszu)
  if (bookId === 'za') {
    results.push({
      title: `Straszne rekolekcje (Zachariasz) — kontekst do rozdziału ${chapter}`,
      series: 'Straszne rekolekcje · Zachariasz',
      kind: 'Rekolekcje',
      description: 'Komentarz do nocnych wizji proroka Zachariasza na kanale Langusta na Palmie.',
      searchQuery: `Langusta na Palmie Straszne rekolekcje Zachariasz`,
    });
  }

  // 3. Pieśń nad Pieśniami -> Pachnidła (cała seria konferencji) + Ballady i romanse
  if (bookId === 'pnp') {
    const pachnidlaEpisodes: Record<number, { title: string; desc: string; videoId?: string; q: string }> = {
      1: {
        title: 'Pachnidła S01E01 — O Pieśni nad Pieśniami (Wprowadzenie)',
        desc: 'Wprowadzenie do miłosnej poezji biblijnej, pragnienia i teologii relacji.',
        videoId: 'z0EzOVrbXmU',
        q: 'Langusta na Palmie Pachnidła S01E01 Pieśń nad pieśniami',
      },
      2: {
        title: 'Pachnidła S01E02 — Wiosna miłości i szukanie Oblubieńca',
        desc: 'O zakochaniu, zachwycie i budowaniu bliskości na wzór Pnp 2.',
        q: 'Langusta na Palmie Pachnidła S01E02',
      },
      3: {
        title: 'Pachnidła S01E03 — Nocne szukanie i wierność',
        desc: 'Kiedy w relacji przychodzi noc i próba wytrwałości (Pnp 3).',
        q: 'Langusta na Palmie Pachnidła S01E03',
      },
      4: {
        title: 'Pachnidła S01E04 — Piękno Oblubienicy i zachwyt',
        desc: 'O języku miłości, czułości i budowaniu poczucia wartości (Pnp 4).',
        q: 'Langusta na Palmie Pachnidła S01E04',
      },
      5: {
        title: 'Pachnidła S01E05 — Kryzys, pukanie do drzwi i tęsknota',
        desc: 'Jak przechodzić przez kryzysy i nieporozumienia w miłości (Pnp 5).',
        q: 'Langusta na Palmie Pachnidła S01E05',
      },
      6: {
        title: 'Pachnidła S01E06 — Powrót do ogrodu i jedność',
        desc: 'O pojednaniu, wyłączności i dojrzewaniu uczuć (Pnp 6).',
        q: 'Langusta na Palmie Pachnidła S01E06',
      },
      7: {
        title: 'Pachnidła S01E07 — Cielesność, taniec i dar z siebie',
        desc: 'Biblijna teologia ciała i radość ze wspólnego życia (Pnp 7).',
        q: 'Langusta na Palmie Pachnidła S01E07',
      },
      8: {
        title: 'Pachnidła S01E08 — Miłość potężna jak śmierć',
        desc: 'Finał Pieśni nad Pieśniami: pieczęć na sercu i miłość, której wody nie ugaszą (Pnp 8).',
        q: 'Langusta na Palmie Pachnidła S01E08',
      },
    };
    const ep = pachnidlaEpisodes[chapter] || pachnidlaEpisodes[1];
    results.push({
      title: ep.title,
      series: 'Pachnidła',
      kind: 'Konferencja',
      description: ep.desc,
      videoId: ep.videoId,
      searchQuery: ep.q,
    });
    results.push({
      title: 'Ballady i romanse — Pory roku miłości',
      series: 'Ballady i romanse',
      kind: 'Podcast',
      description: 'O miłości, narzeczeństwie i budowaniu trwałego związku.',
      videoId: 'vN9L39LfSz4',
      searchQuery: 'Langusta na Palmie Ballady i romanse',
    });
  }

  // 4. Księga Wyjścia -> Mleko i miód
  if (bookId === 'wj') {
    if (chapter <= 3) {
      results.push({
        title: 'Mleko i miód. Odcinek 1: Błogosławiona pokusa',
        series: 'Mleko i miód',
        kind: 'Rekolekcje',
        description: 'Wielkopostne słuchowisko inspirowane Księgą Wyjścia i wyjściem z niewoli.',
        videoId: 'wKseFN3bJWM',
        searchQuery: 'Langusta na Palmie Mleko i miód',
      });
    } else {
      results.push({
        title: `Mleko i miód — droga przez pustynię (Wj ${chapter})`,
        series: 'Mleko i miód',
        kind: 'Rekolekcje',
        description: 'Słuchowisko wielkopostne oparte na wydarzeniach Księgi Wyjścia.',
        searchQuery: `Langusta na Palmie Mleko i miód odcinek`,
      });
    }
  }

  // 5. Księga Rodzaju (stworzenie, relacje, patriarchowie)
  if (bookId === 'rdz' && chapter <= 3) {
    results.push({
      title: 'Pachnidła — stworzenie kobiety i mężczyzny',
      series: 'Pachnidła',
      kind: 'Konferencja',
      description: 'Biblijne spojrzenie na miłość, samotność i powołanie z pierwszych rozdziałów Księgi Rodzaju.',
      searchQuery: `Langusta na Palmie Księga Rodzaju ${chapter} Pachnidła`,
    });
  }

  // 6. Księga Daniela / Bestiariusz (walka duchowa i bestie)
  if (bookId === 'dn' || (bookId === 'ap' && (chapter === 12 || chapter === 13 || chapter === 17))) {
    results.push({
      title: 'Bestiariusz — wielkopostne rekolekcje o walce duchowej',
      series: 'Bestiariusz',
      kind: 'Rekolekcje',
      description: 'Rozważania o pokusach i duchowych zmaganiach inspirowanych symboliką bestii.',
      searchQuery: 'Langusta na Palmie Bestiariusz',
    });
  }

  // 7. Księga Rut -> Kobiety w Biblii / historia wierności
  if (bookId === 'rt') {
    results.push({
      title: `Księga Rut — historia wierności i Opatrzności (Rt ${chapter})`,
      series: 'Kobiety w Biblii / Konferencje',
      kind: 'Konferencja',
      description: 'Rozważanie o. Adama Szustaka o Rut, Noemi i Bożym prowadzeniu w codzienności.',
      searchQuery: `Langusta na Palmie Księga Rut ${chapter}`,
    });
  }

  // 8. Księga Tobiasza -> Akrobatyka małżeńska / Tobiasz i Sara
  if (bookId === 'tb') {
    results.push({
      title: `Tobiasz i Sara — modlitwa o dobre małżeństwo (Tb ${chapter})`,
      series: 'Akrobatyka małżeńska',
      kind: 'Konferencja',
      description: 'O uzdrowieniu relacji, walce duchowej i miłości na wzór Księgi Tobiasza.',
      searchQuery: 'Langusta na Palmie Tobiasz Sara małżeństwo',
    });
  }

  // 9. Księga Estery -> Odwaga i powołanie
  if (bookId === 'est') {
    results.push({
      title: `Księga Estery — na taką chwilę jak ta (Est ${chapter})`,
      series: 'Kobiety w Biblii / Rekolekcje',
      kind: 'Rekolekcje',
      description: 'O odwadze, zaufaniu Bogu i odkrywaniu swojego powołania.',
      searchQuery: 'Langusta na Palmie Estera',
    });
  }

  // 10. Księga Jonasza -> Projekt Jonasz
  if (bookId === 'jon') {
    results.push({
      title: `Projekt Jonasz — ucieczka przed powołaniem i miłosierdzie (Jon ${chapter})`,
      series: 'Projekt Jonasz',
      kind: 'Rekolekcje',
      description: 'Komentarz do historii proroka Jonasza, Niniwy i Bożej cierpliwości.',
      searchQuery: `Langusta na Palmie Jonasz ${chapter}`,
    });
  }

  // 11. Księga Hioba -> Sens cierpienia
  if (bookId === 'hi') {
    results.push({
      title: `Księga Hioba — jak rozmawiać z Bogiem w cierpieniu (Hi ${chapter})`,
      series: 'Konferencje biblijne',
      kind: 'Konferencja',
      description: 'O szczerości przed Bogiem, pytaniu o sens bólu i wierności Hioba.',
      searchQuery: 'Langusta na Palmie Hiob cierpienie',
    });
  }

  // 12. Księga Koheleta -> Marność i mądrość życia
  if (bookId === 'koh') {
    results.push({
      title: `Kohelet — o czasie, przemijaniu i prawdziwej radości (Koh ${chapter})`,
      series: 'Plaster miodu',
      kind: 'Podcast',
      description: 'Refleksje nad Księgą Koheleta o tym, co w życiu naprawdę ma wartość.',
      searchQuery: 'Langusta na Palmie Kohelet',
    });
  }

  // 13. 1 i 2 Księga Samuela -> Dawid / Wilki dwa
  if (bookId === '1sm' || bookId === '2sm') {
    results.push({
      title: `Historia Dawida — walka z Goliatem i serce króla (${bookName} ${chapter})`,
      series: 'Wilki dwa / Konferencje',
      kind: 'Konferencja',
      description: 'O męstwie, upadkach i pokucie króla Dawida na kanale Langusta na Palmie.',
      searchQuery: 'Langusta na Palmie Dawid Goliat',
    });
  }

  // 14. 1 List do Koryntian (rozdział 13 -> Hymn o miłości)
  if (bookId === '1kor' && chapter === 13) {
    results.push({
      title: 'Hymn o miłości (1 Kor 13) — miłość cierpliwa jest, łaskawa jest',
      series: 'Pachnidła / Konferencje o miłości',
      kind: 'Konferencja',
      description: 'Szczegółowy komentarz o. Adama Szustaka do Hymnu o miłości św. Pawła.',
      searchQuery: 'Langusta na Palmie Hymn o miłości 1 Kor 13',
    });
  }

  // 15. Ewangelie -> CNN (Co Na Niedzielę)
  if (bookId === 'mt' || bookId === 'mk' || bookId === 'lk' || bookId === 'j') {
    results.push({
      title: `CNN (Co Na Niedzielę) — komentarz do ${bookName} ${chapter}`,
      series: 'CNN — Co Na Niedzielę',
      kind: 'Komentarz niedzielny',
      description: 'Niedzielne rozważania Ewangelii o. Adama Szustaka OP.',
      searchQuery: `Langusta na Palmie CNN ${bookName} ${chapter}`,
    });
  }

  return results;
}
