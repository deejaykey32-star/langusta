export type SectionId =
  | 'mt'
  | 'dz'
  | 'tora'
  | 'mk'
  | 'pawel'
  | 'historyczne'
  | 'lk'
  | 'reszta_listow'
  | 'madrosciowe'
  | 'j'
  | 'ap'
  | 'prorockie'
  | 'pozostale';

export interface PlanSectionMeta {
  id: SectionId;
  order: number;
  title: string;
  shortTitle: string;
  description: string;
  yearGroup: 1 | 2 | 3 | 4;
}

export interface BibleBook {
  id: string;
  bollsBookNr: number | null; // 1..66 for bolls.life, null for deuterocanonical
  abbr: string;
  name: string;
  searchName: string; // Search phrase optimized for @Langustanapalmie YouTube series
  section: SectionId;
  testament: 'ST' | 'NT';
  chapters: number;
  isDeuterocanonical?: boolean;
}

/**
 * Exact 13-stage sequence requested for the 4-year plan:
 * 1. Ewangelia Mateusza
 * 2. Dzieje Apostolskie
 * 3. Tora
 * 4. Ewangelia Marka
 * 5. Listy Pawła
 * 6. Księgi historyczne
 * 7. Ewangelia Łukasza
 * 8. Reszta listów apostolskich
 * 9. Księgi mądrościowe
 * 10. Ewangelia Jana
 * 11. Apokalipsa
 * 12. Księgi prorockie
 * 13. Pozostałe księgi
 */
export const PLAN_SECTIONS: PlanSectionMeta[] = [
  {
    id: 'mt',
    order: 1,
    title: 'Ewangelia według św. Mateusza',
    shortTitle: 'Ewangelia Mateusza',
    description: 'Kazanie na Górze, przypowieści o Królestwie i wypełnienie Pism.',
    yearGroup: 1,
  },
  {
    id: 'dz',
    order: 2,
    title: 'Dzieje Apostolskie',
    shortTitle: 'Dzieje Apostolskie',
    description: 'Narodziny Kościoła, działanie Ducha Świętego i podróże misyjne.',
    yearGroup: 1,
  },
  {
    id: 'tora',
    order: 3,
    title: 'Tora (Pięcioksiąg)',
    shortTitle: 'Tora',
    description: 'Księga Rodzaju, Wyjścia, Kapłańska, Liczb oraz Powtórzonego Prawa.',
    yearGroup: 1,
  },
  {
    id: 'mk',
    order: 4,
    title: 'Ewangelia według św. Marka',
    shortTitle: 'Ewangelia Marka',
    description: 'Dynamiczna opowieść o czynach Jezusa, uzdrowieniach i drodze Krzyża.',
    yearGroup: 1,
  },
  {
    id: 'pawel',
    order: 5,
    title: 'Listy św. Pawła',
    shortTitle: 'Listy Pawła',
    description: 'Od Listu do Rzymian po List do Hebrajczyków — serce teologii apostolskiej.',
    yearGroup: 1,
  },
  {
    id: 'historyczne',
    order: 6,
    title: 'Księgi historyczne',
    shortTitle: 'Księgi historyczne',
    description: 'Ziemia Obiecana, sędziowie, królowie Izraela i Judy oraz odbudowa po wygnaniu.',
    yearGroup: 2,
  },
  {
    id: 'lk',
    order: 7,
    title: 'Ewangelia według św. Łukasza',
    shortTitle: 'Ewangelia Łukasza',
    description: 'Ewangelia miłosierdzia, modlitwy i spotkań Jezusa z ubogimi.',
    yearGroup: 2,
  },
  {
    id: 'reszta_listow',
    order: 8,
    title: 'Pozostałe listy apostolskie',
    shortTitle: 'Reszta listów',
    description: 'Listy powszechne: Jakuba, Piotra, Jana i Judy.',
    yearGroup: 2,
  },
  {
    id: 'madrosciowe',
    order: 9,
    title: 'Księgi mądrościowe i poetyckie',
    shortTitle: 'Księgi mądrościowe',
    description: 'Hiob, Psalmy, Przysłowia, Kohelet, Pieśń nad Pieśniami, Mądrość i Syrach.',
    yearGroup: 3,
  },
  {
    id: 'j',
    order: 10,
    title: 'Ewangelia według św. Jana',
    shortTitle: 'Ewangelia Jana',
    description: 'Kontemplacja Słowa, znaki chwały i modlitwa arcykapłańska.',
    yearGroup: 3,
  },
  {
    id: 'ap',
    order: 11,
    title: 'Apokalipsa św. Jana',
    shortTitle: 'Apokalipsa',
    description: 'Księga nadziei i zwycięstwa Baranka — powiązana ze „Strasznymi rekolekcjami”.',
    yearGroup: 3,
  },
  {
    id: 'prorockie',
    order: 12,
    title: 'Księgi prorockie',
    shortTitle: 'Księgi prorockie',
    description: 'Prorocy więksi i mniejsi: od Izajasza aż po Malachiasza.',
    yearGroup: 4,
  },
  {
    id: 'pozostale',
    order: 13,
    title: 'Pozostałe księgi',
    shortTitle: 'Pozostałe księgi',
    description: 'Księgi deuterokanoniczne i uzupełniające: Tobiasza, Judyty, Estery, 1 i 2 Machabejska, Lamentacje, Barucha.',
    yearGroup: 4,
  },
];

export const BIBLE_BOOKS: BibleBook[] = [
  // 1. Ewangelia Mateusza
  { id: 'mt', bollsBookNr: 40, abbr: 'Mt', name: 'Ewangelia Mateusza', searchName: 'Ewangelia Mateusza', section: 'mt', testament: 'NT', chapters: 28 },

  // 2. Dzieje Apostolskie
  { id: 'dz', bollsBookNr: 44, abbr: 'Dz', name: 'Dzieje Apostolskie', searchName: 'Dzieje Apostolskie', section: 'dz', testament: 'NT', chapters: 28 },

  // 3. Tora (Pięcioksiąg)
  { id: 'rdz', bollsBookNr: 1, abbr: 'Rdz', name: 'Księga Rodzaju', searchName: 'Księga Rodzaju', section: 'tora', testament: 'ST', chapters: 50 },
  { id: 'wj', bollsBookNr: 2, abbr: 'Wj', name: 'Księga Wyjścia', searchName: 'Księga Wyjścia', section: 'tora', testament: 'ST', chapters: 40 },
  { id: 'kpl', bollsBookNr: 3, abbr: 'Kpł', name: 'Księga Kapłańska', searchName: 'Księga Kapłańska', section: 'tora', testament: 'ST', chapters: 27 },
  { id: 'lb', bollsBookNr: 4, abbr: 'Lb', name: 'Księga Liczb', searchName: 'Księga Liczb', section: 'tora', testament: 'ST', chapters: 36 },
  { id: 'pwt', bollsBookNr: 5, abbr: 'Pwt', name: 'Księga Powtórzonego Prawa', searchName: 'Księga Powtórzonego Prawa', section: 'tora', testament: 'ST', chapters: 34 },

  // 4. Ewangelia Marka
  { id: 'mk', bollsBookNr: 41, abbr: 'Mk', name: 'Ewangelia Marka', searchName: 'Ewangelia Marka', section: 'mk', testament: 'NT', chapters: 16 },

  // 5. Listy Pawła (+ Hebrajczyków tradycyjnie w zbiorze)
  { id: 'rz', bollsBookNr: 45, abbr: 'Rz', name: 'List do Rzymian', searchName: 'List do Rzymian', section: 'pawel', testament: 'NT', chapters: 16 },
  { id: '1kor', bollsBookNr: 46, abbr: '1 Kor', name: '1 List do Koryntian', searchName: '1 List do Koryntian', section: 'pawel', testament: 'NT', chapters: 16 },
  { id: '2kor', bollsBookNr: 47, abbr: '2 Kor', name: '2 List do Koryntian', searchName: '2 List do Koryntian', section: 'pawel', testament: 'NT', chapters: 13 },
  { id: 'ga', bollsBookNr: 48, abbr: 'Ga', name: 'List do Galatów', searchName: 'List do Galatów', section: 'pawel', testament: 'NT', chapters: 6 },
  { id: 'ef', bollsBookNr: 49, abbr: 'Ef', name: 'List do Efezjan', searchName: 'List do Efezjan', section: 'pawel', testament: 'NT', chapters: 6 },
  { id: 'flp', bollsBookNr: 50, abbr: 'Flp', name: 'List do Filipian', searchName: 'List do Filipian', section: 'pawel', testament: 'NT', chapters: 4 },
  { id: 'kol', bollsBookNr: 51, abbr: 'Kol', name: 'List do Kolosan', searchName: 'List do Kolosan', section: 'pawel', testament: 'NT', chapters: 4 },
  { id: '1tes', bollsBookNr: 52, abbr: '1 Tes', name: '1 List do Tesaloniczan', searchName: '1 List do Tesaloniczan', section: 'pawel', testament: 'NT', chapters: 5 },
  { id: '2tes', bollsBookNr: 53, abbr: '2 Tes', name: '2 List do Tesaloniczan', searchName: '2 List do Tesaloniczan', section: 'pawel', testament: 'NT', chapters: 3 },
  { id: '1tm', bollsBookNr: 54, abbr: '1 Tm', name: '1 List do Tymoteusza', searchName: '1 List do Tymoteusza', section: 'pawel', testament: 'NT', chapters: 6 },
  { id: '2tm', bollsBookNr: 55, abbr: '2 Tm', name: '2 List do Tymoteusza', searchName: '2 List do Tymoteusza', section: 'pawel', testament: 'NT', chapters: 4 },
  { id: 'tt', bollsBookNr: 56, abbr: 'Tt', name: 'List do Tytusa', searchName: 'List do Tytusa', section: 'pawel', testament: 'NT', chapters: 3 },
  { id: 'flm', bollsBookNr: 57, abbr: 'Flm', name: 'List do Filemona', searchName: 'List do Filemona', section: 'pawel', testament: 'NT', chapters: 1 },
  { id: 'hbr', bollsBookNr: 58, abbr: 'Hbr', name: 'List do Hebrajczyków', searchName: 'List do Hebrajczyków', section: 'pawel', testament: 'NT', chapters: 13 },

  // 6. Księgi historyczne
  { id: 'joz', bollsBookNr: 6, abbr: 'Joz', name: 'Księga Jozuego', searchName: 'Księga Jozuego', section: 'historyczne', testament: 'ST', chapters: 24 },
  { id: 'sdz', bollsBookNr: 7, abbr: 'Sdz', name: 'Księga Sędziów', searchName: 'Księga Sędziów', section: 'historyczne', testament: 'ST', chapters: 21 },
  { id: 'rt', bollsBookNr: 8, abbr: 'Rt', name: 'Księga Rut', searchName: 'Księga Rut', section: 'historyczne', testament: 'ST', chapters: 4 },
  { id: '1sm', bollsBookNr: 9, abbr: '1 Sm', name: '1 Księga Samuela', searchName: '1 Księga Samuela', section: 'historyczne', testament: 'ST', chapters: 31 },
  { id: '2sm', bollsBookNr: 10, abbr: '2 Sm', name: '2 Księga Samuela', searchName: '2 Księga Samuela', section: 'historyczne', testament: 'ST', chapters: 24 },
  { id: '1krl', bollsBookNr: 11, abbr: '1 Krl', name: '1 Księga Królewska', searchName: '1 Księga Królewska', section: 'historyczne', testament: 'ST', chapters: 22 },
  { id: '2krl', bollsBookNr: 12, abbr: '2 Krl', name: '2 Księga Królewska', searchName: '2 Księga Królewska', section: 'historyczne', testament: 'ST', chapters: 25 },
  { id: '1krn', bollsBookNr: 13, abbr: '1 Krn', name: '1 Księga Kronik', searchName: '1 Księga Kronik', section: 'historyczne', testament: 'ST', chapters: 29 },
  { id: '2krn', bollsBookNr: 14, abbr: '2 Krn', name: '2 Księga Kronik', searchName: '2 Księga Kronik', section: 'historyczne', testament: 'ST', chapters: 36 },
  { id: 'ezd', bollsBookNr: 15, abbr: 'Ezd', name: 'Księga Ezdrasza', searchName: 'Księga Ezdrasza', section: 'historyczne', testament: 'ST', chapters: 10 },
  { id: 'ne', bollsBookNr: 16, abbr: 'Ne', name: 'Księga Nehemiasza', searchName: 'Księga Nehemiasza', section: 'historyczne', testament: 'ST', chapters: 13 },

  // 7. Ewangelia Łukasza
  { id: 'lk', bollsBookNr: 42, abbr: 'Łk', name: 'Ewangelia Łukasza', searchName: 'Ewangelia Łukasza', section: 'lk', testament: 'NT', chapters: 24 },

  // 8. Reszta listów apostolskich
  { id: 'jk', bollsBookNr: 59, abbr: 'Jk', name: 'List św. Jakuba', searchName: 'List Jakuba', section: 'reszta_listow', testament: 'NT', chapters: 5 },
  { id: '1p', bollsBookNr: 60, abbr: '1 P', name: '1 List św. Piotra', searchName: '1 List Piotra', section: 'reszta_listow', testament: 'NT', chapters: 5 },
  { id: '2p', bollsBookNr: 61, abbr: '2 P', name: '2 List św. Piotra', searchName: '2 List Piotra', section: 'reszta_listow', testament: 'NT', chapters: 3 },
  { id: '1j', bollsBookNr: 62, abbr: '1 J', name: '1 List św. Jana', searchName: '1 List Jana', section: 'reszta_listow', testament: 'NT', chapters: 5 },
  { id: '2j', bollsBookNr: 63, abbr: '2 J', name: '2 List św. Jana', searchName: '2 List Jana', section: 'reszta_listow', testament: 'NT', chapters: 1 },
  { id: '3j', bollsBookNr: 64, abbr: '3 J', name: '3 List św. Jana', searchName: '3 List Jana', section: 'reszta_listow', testament: 'NT', chapters: 1 },
  { id: 'jud', bollsBookNr: 65, abbr: 'Jud', name: 'List św. Judy', searchName: 'List Judy', section: 'reszta_listow', testament: 'NT', chapters: 1 },

  // 9. Księgi mądrościowe
  { id: 'hi', bollsBookNr: 18, abbr: 'Hi', name: 'Księga Hioba', searchName: 'Księga Hioba', section: 'madrosciowe', testament: 'ST', chapters: 42 },
  { id: 'ps', bollsBookNr: 19, abbr: 'Ps', name: 'Księga Psalmów', searchName: 'Psalm', section: 'madrosciowe', testament: 'ST', chapters: 150 },
  { id: 'prz', bollsBookNr: 20, abbr: 'Prz', name: 'Księga Przysłów', searchName: 'Księga Przysłów', section: 'madrosciowe', testament: 'ST', chapters: 31 },
  { id: 'koh', bollsBookNr: 21, abbr: 'Koh', name: 'Księga Koheleta', searchName: 'Księga Koheleta', section: 'madrosciowe', testament: 'ST', chapters: 12 },
  { id: 'pnp', bollsBookNr: 22, abbr: 'Pnp', name: 'Pieśń nad Pieśniami', searchName: 'Pieśń nad Pieśniami', section: 'madrosciowe', testament: 'ST', chapters: 8 },
  { id: 'mdr', bollsBookNr: null, abbr: 'Mdr', name: 'Księga Mądrości', searchName: 'Księga Mądrości', section: 'madrosciowe', testament: 'ST', chapters: 19, isDeuterocanonical: true },
  { id: 'syr', bollsBookNr: null, abbr: 'Syr', name: 'Mądrość Syracha', searchName: 'Księga Syracha', section: 'madrosciowe', testament: 'ST', chapters: 51, isDeuterocanonical: true },

  // 10. Ewangelia Jana
  { id: 'j', bollsBookNr: 43, abbr: 'J', name: 'Ewangelia Jana', searchName: 'Ewangelia Jana', section: 'j', testament: 'NT', chapters: 21 },

  // 11. Apokalipsa
  { id: 'ap', bollsBookNr: 66, abbr: 'Ap', name: 'Apokalipsa św. Jana', searchName: 'Apokalipsa', section: 'ap', testament: 'NT', chapters: 22 },

  // 12. Księgi prorockie
  { id: 'iz', bollsBookNr: 23, abbr: 'Iz', name: 'Księga Izajasza', searchName: 'Księga Izajasza', section: 'prorockie', testament: 'ST', chapters: 66 },
  { id: 'jr', bollsBookNr: 24, abbr: 'Jr', name: 'Księga Jeremiasza', searchName: 'Księga Jeremiasza', section: 'prorockie', testament: 'ST', chapters: 52 },
  { id: 'ez', bollsBookNr: 26, abbr: 'Ez', name: 'Księga Ezechiela', searchName: 'Księga Ezechiela', section: 'prorockie', testament: 'ST', chapters: 48 },
  { id: 'dn', bollsBookNr: 27, abbr: 'Dn', name: 'Księga Daniela', searchName: 'Księga Daniela', section: 'prorockie', testament: 'ST', chapters: 12 },
  { id: 'oz', bollsBookNr: 28, abbr: 'Oz', name: 'Księga Ozeasza', searchName: 'Księga Ozeasza', section: 'prorockie', testament: 'ST', chapters: 14 },
  { id: 'jl', bollsBookNr: 29, abbr: 'Jl', name: 'Księga Joela', searchName: 'Księga Joela', section: 'prorockie', testament: 'ST', chapters: 3 },
  { id: 'am', bollsBookNr: 30, abbr: 'Am', name: 'Księga Amosa', searchName: 'Księga Amosa', section: 'prorockie', testament: 'ST', chapters: 9 },
  { id: 'ab', bollsBookNr: 31, abbr: 'Ab', name: 'Księga Abdiasza', searchName: 'Księga Abdiasza', section: 'prorockie', testament: 'ST', chapters: 1 },
  { id: 'jon', bollsBookNr: 32, abbr: 'Jon', name: 'Księga Jonasza', searchName: 'Księga Jonasza', section: 'prorockie', testament: 'ST', chapters: 4 },
  { id: 'mi', bollsBookNr: 33, abbr: 'Mi', name: 'Księga Micheasza', searchName: 'Księga Micheasza', section: 'prorockie', testament: 'ST', chapters: 7 },
  { id: 'na', bollsBookNr: 34, abbr: 'Na', name: 'Księga Nahuma', searchName: 'Księga Nahuma', section: 'prorockie', testament: 'ST', chapters: 3 },
  { id: 'ha', bollsBookNr: 35, abbr: 'Ha', name: 'Księga Habakuka', searchName: 'Księga Habakuka', section: 'prorockie', testament: 'ST', chapters: 3 },
  { id: 'so', bollsBookNr: 36, abbr: 'So', name: 'Księga Sofoniasza', searchName: 'Księga Sofoniasza', section: 'prorockie', testament: 'ST', chapters: 3 },
  { id: 'ag', bollsBookNr: 37, abbr: 'Ag', name: 'Księga Aggeusza', searchName: 'Księga Aggeusza', section: 'prorockie', testament: 'ST', chapters: 2 },
  { id: 'za', bollsBookNr: 38, abbr: 'Za', name: 'Księga Zachariasza', searchName: 'Księga Zachariasza', section: 'prorockie', testament: 'ST', chapters: 14 },
  { id: 'ml', bollsBookNr: 39, abbr: 'Ml', name: 'Księga Malachiasza', searchName: 'Księga Malachiasza', section: 'prorockie', testament: 'ST', chapters: 4 },

  // 13. Pozostałe księgi (deuterokanoniczne i uzupełniające)
  { id: 'est', bollsBookNr: 17, abbr: 'Est', name: 'Księga Estery', searchName: 'Księga Estery', section: 'pozostale', testament: 'ST', chapters: 10 },
  { id: 'lm', bollsBookNr: 25, abbr: 'Lm', name: 'Księga Lamentacji', searchName: 'Lamentacje', section: 'pozostale', testament: 'ST', chapters: 5 },
  { id: 'tb', bollsBookNr: null, abbr: 'Tb', name: 'Księga Tobiasza', searchName: 'Księga Tobiasza', section: 'pozostale', testament: 'ST', chapters: 14, isDeuterocanonical: true },
  { id: 'jdt', bollsBookNr: null, abbr: 'Jdt', name: 'Księga Judyty', searchName: 'Księga Judyty', section: 'pozostale', testament: 'ST', chapters: 16, isDeuterocanonical: true },
  { id: '1mch', bollsBookNr: null, abbr: '1 Mch', name: '1 Księga Machabejska', searchName: '1 Księga Machabejska', section: 'pozostale', testament: 'ST', chapters: 16, isDeuterocanonical: true },
  { id: '2mch', bollsBookNr: null, abbr: '2 Mch', name: '2 Księga Machabejska', searchName: '2 Księga Machabejska', section: 'pozostale', testament: 'ST', chapters: 15, isDeuterocanonical: true },
  { id: 'ba', bollsBookNr: null, abbr: 'Ba', name: 'Księga Barucha', searchName: 'Księga Barucha', section: 'pozostale', testament: 'ST', chapters: 6, isDeuterocanonical: true },
];

export const BOOKS_BY_ID: Record<string, BibleBook> = Object.fromEntries(
  BIBLE_BOOKS.map((book) => [book.id, book])
);

export const TOTAL_CHAPTERS = BIBLE_BOOKS.reduce((acc, b) => acc + b.chapters, 0);

export interface TranslationOption {
  code: 'UBG18' | 'BW' | 'BG';
  label: string;
  fullName: string;
}

export const TRANSLATION_OPTIONS: TranslationOption[] = [
  { code: 'UBG18', label: 'UBG 2018', fullName: 'Uwspółcześniona Biblia Gdańska (2018)' },
  { code: 'BW', label: 'BW 1975', fullName: 'Biblia Warszawska (1975)' },
  { code: 'BG', label: 'BG 1881', fullName: 'Biblia Gdańska (1881)' },
];
