export type CompactSection = 'wstep' | 'czytanie' | 'komentarz';

export interface CompactSegment {
  s: number;
  e: number;
  t: string;
  sec?: CompactSection;
}

const NOISE_BRACKET_RE =
  /\[(muzyka|aplauz|śmiech|smiech|oklaski|śpiew|spiew|cisza|westchnienie|chrząknięcie|dźwięk|dzwiek|music|applause|laughter)[^\]]*\]/gi;
const NOISE_PAREN_RE =
  /\((muzyka|aplauz|śmiech|smiech|oklaski|śpiew|spiew|cisza|music|applause)\)/gi;

const TRAILING_HALLUCINATION_SEG_RE =
  /^(witajcie|dziękuję|dzięki|subskrybuj(?:cie)?|napisy\s+stworzone.*|do\s+zobaczenia\s+w\s+kolejnym.*)[.!?\s]*$/i;

const TRAILING_INLINE_WITAJCIE_RE =
  /([.!?…]\s*|\s+)witajcie[.!?\s]*$/i;

const STOPWORDS = new Set([
  'i',
  'w',
  'z',
  'na',
  'do',
  'o',
  'a',
  'ze',
  'sie',
  'nie',
  'to',
  'jest',
  'sa',
  'jak',
  'ale',
  'bo',
  'by',
  'co',
  'od',
  'po',
  'za',
  'przez',
  'dla',
  'jego',
  'jej',
  'ich',
  'ten',
  'ta',
  'te',
  'tym',
  'tego',
  'tej',
  'tych',
  'oraz',
  'lub',
  'albo',
  'czy',
  'jesli',
  'gdy',
  'kiedy',
  'wtedy',
  'wiec',
  'juz',
  'tez',
  'tylko',
  'bardzo',
  'tak',
  'pan',
  'pana',
  'panu',
  'panem',
  'bog',
  'boga',
  'bogu',
  'bogiem',
  'boze',
  'jezus',
  'jezusa',
  'jezusowi',
  'jezusem',
  'chrystus',
  'chrystusa',
  'adam',
  'szustak',
  'mowi',
  'mowil',
  'powiedzial',
  'rzekl',
  'oto',
  'tam',
  'tu',
  'tutaj',
  'teraz',
  'dzisiaj',
  'jeszcze',
  'wszyscy',
  'wszystko',
  'ktory',
  'ktora',
  'ktore',
  'ktorych',
  'ludzi',
  'ludzie',
  'czlowiek',
  'nam',
  'nas',
  'wam',
  'was',
  'mnie',
  'ciebie',
  'tobie',
  'sobie',
  'swojej',
  'swoim',
  'swoje',
  'moj',
  'moja',
  'moje',
  'twoj',
  'twoja',
  'twoje',
  'nasz',
  'nasza',
  'nasze',
]);

const INTENTIONAL_REPEAT_WORDS = new Set([
  'amen',
  'święty',
  'swiety',
  'biada',
  'nie',
  'tak',
  'bardzo',
  'wielki',
  'panie',
  'boże',
  'boze',
]);

/**
 * Unicode-aware word-boundary regex builder for Polish text.
 * Standard JS `\b` treats Polish diacritics (ą, ć, ę, ł, ń, ó, ś, ź, ż) as non-word characters!
 */
const wb = (pattern: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu');

/**
 * Curated deterministic Polish ASR typo fixes & biblical proper-noun capitalization.
 * Runs at zero cost on every transcript before and after Workers AI proofreading.
 */
const POLISH_BIBLICAL_FIXES: Array<[RegExp, string | ((m: string) => string)]> = [
  // Common ASR mishearings in Langusta na Palmie Polish Bible readings
  [wb('rozdział\\s+carty'), 'rozdział czwarty'],
  [wb('rozdzial\\s+carty'), 'rozdział czwarty'],
  [wb('w\\s+ziemi\\s+ust'), 'w ziemi Us'],
  [wb('betlejem\\s+ludzkim'), 'Betlejem judzkim'],
  [wb('nowo\\s+narodzony\\s+królem\\s+żydów'), 'nowo narodzony Król Żydów'],
  [wb('była\\s+zefira'), 'była Safira'],
  [wb('zacieli\\s+się'), 'zacięli się'],
  [wb('szóstak'), 'Szustak'],

  // Verified Mt 2 ASR mishearings
  [wb('wypełniajcie\\s+się\\s+dokładnie'), 'wypytajcie się dokładnie'],
  [wb('otworzyli\\s+stożka\\s+tytuły'), 'otworzyli swe skarby'],
  [wb('złoto[,\\s]+kadzidło\\s+i\\s+nieżywe'), 'złoto, kadzidło i mirrę'],
  [wb('śmierci\\s+chorobę'), 'śmierci Heroda'],
  [wb('mędrcy\\s+rozwiedli'), 'mędrcy go zawiedli'],
  [wb('w\\s+ramach\\s+usłyszano'), 'w Rama usłyszano'],
  [wb('rządzi\\s+i\\s+chaos'), 'rządzi Archelaos'],
  [wb('czekali\\s+na\\s+życie\\s+dziecka'), 'czyhali na życie dziecka'],
  [wb('dwie\\s+myszki\\s+do\\s+modlitwy'), 'dwie myśli do modlitwy'],
  [wb('wejść\\s+na\\s+modlitwę'), 'weź na modlitwę'],
  [wb('nazarejczyk\\s+jem'), 'Nazarejczykiem'],
  [wb('nazarejczykiem[,\\s]+jem\\s+koniec'), 'Nazarejczykiem. Koniec.'],
  [wb('jem\\s+koniec'), 'Koniec.'],
  [wb('boży\\s+plan'), 'Boży plan'],

  // Verified Mt 11 ASR mishearings
  [wb('udzielać\\s+połączeń'), 'udzielać pouczeń'],
  [wb('oczy\\s+na\\s+chrystusa'), 'o czynach Chrystusa'],
  [wb('kula\\s+wychodzą'), 'kulawi chodzą'],
  [wb('zmartwychwstaną\\s+ją'), 'zmartwychwstają'],
  [wb('z\\s+tłumu\\s+folia\\s+nie'), 'tłumom mówić o Janie'],
  [wb('ubrany\\s+jego'), 'ubranego'],
  [wb('je\\s+zdobywaniu'), 'je zdobywają'],
  [wb('do\\s+kogo\\s+przypominam'), 'do kogo przyrównam'],
  [wb('w\\s+tym\\s+że\\s+lisy\\s+do\\s+nie'), 'w Tyrze i Sydonie'],
  [wb('ty\\s+robisz\\s+synowi'), 'Tyrowi i Sydonowi'],
  [wb('zagrałeś\\s+to\\s+przed\\s+mądrymi'), 'zakryłeś to przed mądrymi'],

  // Sacred titles & book names
  [wb('pan\\s+jezus'), 'Pan Jezus'],
  [wb('pana\\s+jezusa'), 'Pana Jezusa'],
  [wb('panu\\s+jezusowi'), 'Panu Jezusowi'],
  [wb('panem\\s+jezusem'), 'Panem Jezusem'],
  [wb('jezus\\s+chrystus'), 'Jezus Chrystus'],
  [wb('duch\\s+święty'), 'Duch Święty'],
  [wb('ducha\\s+świętego'), 'Ducha Świętego'],
  [wb('duchem\\s+świętym'), 'Duchem Świętym'],
  [wb('duchu\\s+świętym'), 'Duchu Świętym'],
  [wb('pismo\\s+święte'), 'Pismo Święte'],
  [wb('pisma\\s+świętego'), 'Pisma Świętego'],
  [wb('anioł\\s+pański'), 'Anioł Pański'],
  [wb('anioła\\s+pańskiego'), 'Anioła Pańskiego'],
  [wb('syn\\s+człowieczy'), 'Syn Człowieczy'],
  [wb('syna\\s+człowieczego'), 'Syna Człowieczego'],
  [wb('syn\\s+boży'), 'Syn Boży'],
  [wb('syna\\s+bożego'), 'Syna Bożego'],
  [wb('słowo\\s+boże'), 'Słowo Boże'],
  [wb('słowa\\s+bożego'), 'Słowa Bożego'],
  [wb('jan\\s+chrzciciel'), 'Jan Chrzciciel'],
  [wb('jana\\s+chrzciciela'), 'Jana Chrzciciela'],
  [wb('janowi\\s+chrzcicielowi'), 'Janowi Chrzcicielowi'],
  [wb('langusta\\s+na\\s+palmie'), 'Langusta na Palmie'],
  [wb('księga\\s+hioba'), 'Księga Hioba'],
  [wb('księga\\s+rodzaju'), 'Księga Rodzaju'],
  [wb('księga\\s+wyjścia'), 'Księga Wyjścia'],
  [wb('księga\\s+kapłańska'), 'Księga Kapłańska'],
  [wb('księga\\s+liczb'), 'Księga Liczb'],
  [wb('księga\\s+powtórzonego\\s+prawa'), 'Księga Powtórzonego Prawa'],
  [wb('księga\\s+psalmów'), 'Księga Psalmów'],
  [wb('pieśń\\s+nad\\s+pieśniami'), 'Pieśń nad Pieśniami'],
  [wb('dzieje\\s+apostolskie'), 'Dzieje Apostolskie'],
  [wb('ewangelia\\s+według\\s+świętego\\s+mateusza'), 'Ewangelia według świętego Mateusza'],
  [wb('ewangelia\\s+według\\s+świętego\\s+marka'), 'Ewangelia według świętego Marka'],
  [wb('ewangelia\\s+według\\s+świętego\\s+łukasza'), 'Ewangelia według świętego Łukasza'],
  [wb('ewangelia\\s+według\\s+świętego\\s+jana'), 'Ewangelia według świętego Jana'],
  [wb('król\\s+herod'), 'król Herod'],
  [wb('król\\s+dawid'), 'król Dawid'],
  [wb('król\\s+salomon'), 'król Salomon'],
  [wb('królestwo\\s+niebieskie'), 'królestwo niebieskie'],

  // Biblical proper nouns capitalization
  [wb('jezus(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('chrystus(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('bóg|boga|bogu|bogiem|boże'), (m) => cap(m)],
  [wb('izrael(?:a|owi|em|u|ici|itów|itom|itami|itach|ski|skich|skim)?'), (m) => cap(m)],
  [wb('jerozolim(?:a|y|ie|ę|ą|o)?'), (m) => cap(m)],
  [wb('betlejem'), 'Betlejem'],
  [wb('galile(?:a|i|ę|ą)?'), (m) => cap(m)],
  [wb('jude(?:a|i|ę|ą)?'), (m) => cap(m)],
  [wb('samari(?:a|i|ę|ą)?'), (m) => cap(m)],
  [wb('nazaret(?:u|em|cie)?'), (m) => cap(m)],
  [wb('nazarejczyk(?:a|owi|iem|u)?'), (m) => cap(m)],
  [wb('kafarnaum'), 'Kafarnaum'],
  [wb('betsaid(?:a|o|y|zie|ę)?'), (m) => cap(m)],
  [wb('korozain|korazyn'), 'Korozain'],
  [wb('sodom(?:a|y|ie|ę|o|ą)?'), (m) => cap(m)],
  [wb('w\\s+tyrze'), 'w Tyrze'],
  [wb('tyrowi'), 'Tyrowi'],
  [wb('sydon(?:u|ie|owi|em)?'), (m) => cap(m)],
  [wb('w\\s+rama'), 'w Rama'],
  [wb('rachel(?:a|i|ę)?'), (m) => cap(m)],
  [wb('archelaos(?:a|owi|em)?'), (m) => cap(m)],
  [wb('egip(?:t|tu|tem|cie|ski|skiej|skich|skim|cjanie|cjan)?'), (m) => cap(m)],
  [wb('babilon(?:u|em|ie|ski)?'), (m) => cap(m)],
  [wb('mojżesz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('abraham(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('izaak(?:a|owi|iem|u)?'), (m) => cap(m)],
  [wb('jakub(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('hiob(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('dawid(?:a|owi|em|zie)?'), (m) => cap(m)],
  [wb('salomon(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('samuel(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('eliasz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('elizeusz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('izajasz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('jeremiasz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('ezechiel(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('daniel(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('paweł|pawła|pawłowi|pawłem|pawle'), (m) => cap(m)],
  [wb('piotr(?:a|owi|em|ze)?'), (m) => cap(m)],
  [wb('mateusz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('marek|marka|markowi|markiem|marku'), (m) => cap(m)],
  [wb('łukasz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('jan(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('herod(?:a|owi|em|zie)?'), (m) => cap(m)],
  [wb('piłat(?:a|owi|em|cie)?'), (m) => cap(m)],
  [wb('maryj(?:a|i|ę|ą)?'), (m) => cap(m)],
  [wb('józef(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('ananiasz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('safir(?:a|y|ze|ę|ą)?'), (m) => cap(m)],
  [wb('filistyn(?:i|ów|om|ami|ach|a)?'), (m) => cap(m)],
  [wb('żyd(?:zi|ów|om|ami|ach|a|owi)?'), (m) => cap(m)],
  [wb('faraon(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('jonasz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('tobiasz(?:a|owi|em|u)?'), (m) => cap(m)],
  [wb('judyt(?:a|y|cie|ę|ą)?'), (m) => cap(m)],
  [wb('ester(?:a|y|ze|ę|ą)?'), (m) => cap(m)],
  [wb('adam(?:a|owi|em|ie)?'), (m) => cap(m)],
  [wb('ew(?:a|y|ie|ę|ą)'), (m) => cap(m)],
  [wb('noeg(?:o|u)'), (m) => cap(m)],
  [wb('synaj(?:u|em)?'), (m) => cap(m)],
  [wb('jordan(?:u|em|ie)?'), (m) => cap(m)],
  [wb('syjon(?:u|em|ie)?'), (m) => cap(m)],
  [wb('niniw(?:a|y|ie|ę|ą)?'), (m) => cap(m)],
  [wb('elim'), 'Elim'],
  [wb('gilgal'), 'Gilgal'],
  [wb('pustyni[ęą]\\s+sin'), (m) => m.replace(/sin$/i, 'Sin')],
  [wb('z\\s+ziemi\\s+us'), 'z ziemi Us'],
];

const READING_START_CUE_RE =
  /(?:^|[.!?,;:\s])((?:Ewangelia\s+według|Księga\s+[A-ZĄĆĘŁŃÓŚŹŻ]|Pierwszy\s+List|Drugi\s+List|Trzeci\s+List|List\s+(?:świętego|św\.|do)|Dzieje\s+Apostolskie|Apokalipsa\s+świętego|Psalm\s+\d+|Rozdział\s+(?:pierwszy|drugi|trzeci|czwarty|piąty|\d+)))/i;

const INTRO_WORDS_RE =
  /(?<![\p{L}\p{N}])(?:posłuchajmy|posłuchajcie|czytamy|otwieramy|dzisiaj|witam|cześć|szczęść\s+boże|niech\s+będzie\s+pochwalony)(?![\p{L}\p{N}])/iu;

const COMMENTARY_BOUNDARY_RE =
  /(?:[.!?,;]\s+|\s+)((?:(?:jem\s+)?koniec[.,!?\s]+)?(?:kochani|moi\s+drodzy|moi\s+kochani|dwie\s+rzeczy|dwa\s+pytania|dwie\s+myśli|dwie\s+myszki|jedna\s+rzecz|trzy\s+rzeczy|pytanie\s+dzisiaj|pytanie\s+na\s+modlitwę|bardzo\s+piękny\s+(?:jest|fragment|tekst|rozdział)|piękny\s+(?:jest\s+ten|fragment|tekst|rozdział)|zobaczcie[,:\s]+(?:że|jak|co|tu|na)|no\s+dobrze[,.!\s]|no\s+to\s+teraz|mam\s+wrażenie|nie\s+będę\s+ukrywał|chciałbym\s+(?:wam|dzisiaj)|powiem\s+wam|oto\s+słowo\s+pańskie|słowo\s+pańskie|koniec\s+rozdziału|przejdźmy\s+do\s+komentarza))(?![\p{L}\p{N}])/iu;

const READING_HEADER_RE =
  /(?<![\p{L}\p{N}])(?:ewangelia\s+według|księga\s+\p{L}+|list\s+(?:świętego|św\.|do)|dzieje\s+apostolskie|apokalipsa|rozdział\s+(?:pierwszy|drugi|trzeci|czwarty|piąty|\d+))(?![\p{L}\p{N}])/iu;

const COMMENTARY_OPENER_START_RE =
  /^(?:(?:no\s+)?(?:dobrze|to\s+teraz|więc|słuchajcie|zobaczcie|kochani|moi\s+drodzy|moi\s+kochani|koniec|dwie\s+rzeczy|dwa\s+pytania|dwie\s+myśli|dwie\s+myszki|jedna\s+rzecz|trzy\s+rzeczy|bardzo\s+piękny|piękny\s+fragment|oto\s+słowo|słowo\s+pańskie|pytanie\s+dzisiaj|mam\s+wrażenie|powiem\s+wam|chciałbym))(?![\p{L}\p{N}])/iu;

const COMMENTARY_VOICE_RE =
  /(?<![\p{L}\p{N}])(?:kochani|moi\s+drodzy|dwie\s+rzeczy|dwa\s+pytania|dwie\s+myśli|dwie\s+myszki|pytanie\s+na\s+modlitwę|w\s+naszym\s+życiu|w\s+twoim\s+życiu|pomyśl\s+dzisiaj|chciałbym\s+wam|powiem\s+wam|nie\s+będę\s+ukrywał|słuchajcie|zobaczcie\s+że|przejdźmy\s+do\s+komentarza)(?![\p{L}\p{N}])/iu;

function cap(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function deduplicateStutters(text: string): string {
  let out = text;
  // Collapse immediate 3-word phrase repeats
  out = out.replace(
    /(?<![\p{L}\p{N}])(\p{L}{2,}\s+\p{L}{2,}\s+\p{L}{2,})\s+\1(?![\p{L}\p{N}])/giu,
    '$1'
  );
  // Collapse immediate 2-word phrase repeats
  out = out.replace(
    /(?<![\p{L}\p{N}])(\p{L}{2,}\s+\p{L}{2,})\s+\1(?![\p{L}\p{N}])/giu,
    '$1'
  );
  // Collapse immediate single-word repeats except intentional emphatic words
  out = out.replace(
    /(?<![\p{L}\p{N}])(\p{L}{2,})\s+\1(?![\p{L}\p{N}])/giu,
    (full, word: string) => {
      if (INTENTIONAL_REPEAT_WORDS.has(word.toLowerCase())) return full;
      return word;
    }
  );
  return out;
}

export function polishTextFixes(text: string): string {
  let out = text
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(NOISE_PAREN_RE, ' ')
    .replace(/>>+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!out) return '';

  out = deduplicateStutters(out);

  for (const [pattern, replacement] of POLISH_BIBLICAL_FIXES) {
    if (typeof replacement === 'string') {
      out = out.replace(pattern, replacement);
    } else {
      out = out.replace(pattern, replacement);
    }
  }

  // Capitalize first letter after sentence-ending punctuation
  out = out.replace(
    /([.!?]\s+)([a-ząćęłńóśźż])/g,
    (_, sep: string, ch: string) => sep + ch.toUpperCase()
  );

  // Clean spacing around punctuation
  out = out.replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  return out;
}

function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]/g, '');
}

function extractStems(text: string): Set<string> {
  const stems = new Set<string>();
  for (const tok of text.split(/\s+/)) {
    const norm = normalizeWord(tok);
    if (norm.length < 4 || STOPWORDS.has(norm)) continue;
    stems.add(norm.slice(0, 5));
  }
  return stems;
}

function countIn(setA: Set<string>, setB: Set<string>): number {
  let count = 0;
  for (const s of setA) {
    if (setB.has(s)) count++;
  }
  return count;
}

function splitCompactPair(
  seg: CompactSegment,
  splitIdx: number,
  stripJemPrefix: boolean
): [CompactSegment, CompactSegment] | null {
  const leftText = seg.t.slice(0, splitIdx).replace(/[,;\s]+$/, '').trim();
  let rightText = seg.t.slice(splitIdx).trim();
  if (stripJemPrefix) {
    rightText = rightText.replace(/^jem\s+/i, '');
  }
  rightText = rightText.replace(/^[,;:\s]+/, '').trim();
  if (rightText.length > 0) {
    rightText = rightText.charAt(0).toUpperCase() + rightText.slice(1);
  }

  const leftWords = leftText.split(/\s+/).filter(Boolean);
  const rightWords = rightText.split(/\s+/).filter(Boolean);
  if (
    leftText.length < 12 ||
    rightText.length < 12 ||
    leftWords.length < 2 ||
    rightWords.length < 2
  ) {
    return null;
  }

  const ratio = leftText.length / Math.max(1, seg.t.length);
  const dur = Math.max(0.4, seg.e - seg.s);
  const leftEnd = Number(
    Math.max(seg.s + 0.2, Math.min(seg.e - 0.2, seg.s + ratio * dur)).toFixed(2)
  );
  const rightEnd = Number(Math.max(leftEnd + 0.2, seg.e).toFixed(2));

  return [
    { s: seg.s, e: leftEnd, t: leftText },
    { s: leftEnd, e: rightEnd, t: rightText },
  ];
}

export function splitCompactBoundaries(segments: CompactSegment[]): CompactSegment[] {
  const result: CompactSegment[] = [];

  for (const seg of segments) {
    // 1. Check reading-start boundary inside early segment
    if (!seg.sec && seg.s < 90) {
      const m = READING_START_CUE_RE.exec(seg.t);
      if (m && m.index !== undefined) {
        const offset = m[0].indexOf(m[1]);
        const splitIdx = m.index + (offset >= 0 ? offset : 0);
        if (
          splitIdx >= 20 &&
          splitIdx <= seg.t.length - 15 &&
          INTRO_WORDS_RE.test(seg.t.slice(0, splitIdx))
        ) {
          const pair = splitCompactPair(seg, splitIdx, false);
          if (pair) {
            result.push(pair[0]);
            const cm = COMMENTARY_BOUNDARY_RE.exec(pair[1].t);
            if (cm && cm.index !== undefined) {
              const cOff = cm[0].indexOf(cm[1]);
              const cIdx = cm.index + (cOff >= 0 ? cOff : 0);
              if (cIdx >= 20) {
                const inner = splitCompactPair(pair[1], cIdx, /^jem\s+koniec/i.test(cm[1]));
                if (inner) {
                  result.push(inner[0], inner[1]);
                  continue;
                }
              }
            }
            result.push(pair[1]);
            continue;
          }
        }
      }
    }

    // 2. Check commentary-start boundary
    if (!seg.sec || seg.sec === 'czytanie') {
      const cm = COMMENTARY_BOUNDARY_RE.exec(seg.t);
      if (cm && cm.index !== undefined) {
        const cOff = cm[0].indexOf(cm[1]);
        const cIdx = cm.index + (cOff >= 0 ? cOff : 0);
        if (cIdx >= 20) {
          const pair = splitCompactPair(seg, cIdx, /^jem\s+koniec/i.test(cm[1]));
          if (pair) {
            result.push(pair[0], pair[1]);
            continue;
          }
        }
      }
    }

    result.push({ ...seg });
  }

  return result;
}

/**
 * Classifies CompactSegment[] into strictly disjoint 'wstep' | 'czytanie' | 'komentarz' tags.
 * Mirrors src/utils/transcriptClassifier.ts so backend D1 caching and frontend rendering agree 100%.
 */
export function annotateCompactSections(
  rawSegments: CompactSegment[],
  bibleVerses?: Array<{ verse: number; text: string }>
): CompactSegment[] {
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) return [];

  const segments = splitCompactBoundaries(rawSegments);
  const n = segments.length;
  const verses = Array.isArray(bibleVerses) ? bibleVerses : [];

  const hasReadingHeader: boolean[] = new Array(n).fill(false);
  const hasCommentaryOpener: boolean[] = new Array(n).fill(false);
  const hasCommentaryVoice: boolean[] = new Array(n).fill(false);
  const overlap: number[] = new Array(n).fill(0);
  const hitsStart: number[] = new Array(n).fill(0);
  const hitsEnd: number[] = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    const text = segments[i].t.trim();
    hasReadingHeader[i] = READING_HEADER_RE.test(text);
    const startSlice = text.slice(0, 48).replace(/^[„"'\s]+/, '');
    hasCommentaryOpener[i] = COMMENTARY_OPENER_START_RE.test(startSlice);
    hasCommentaryVoice[i] = COMMENTARY_VOICE_RE.test(text);
  }

  let readingStartIdx = -1;
  let readingEndIdx = -1;

  if (verses.length > 0) {
    const allVerseStems = extractStems(verses.map((v) => v.text).join(' '));
    const startSliceCount = Math.min(4, verses.length);
    const startAnchorStems = extractStems(
      verses
        .slice(0, startSliceCount)
        .map((v) => v.text)
        .join(' ')
    );
    const endStartIdx = Math.max(0, verses.length - Math.min(4, verses.length));
    const endAnchorStems = extractStems(
      verses
        .slice(endStartIdx)
        .map((v) => v.text)
        .join(' ')
    );

    let strongOverlapCount = 0;
    let maxOverlap = 0;
    for (let i = 0; i < n; i++) {
      const segStems = extractStems(segments[i].t);
      if (segStems.size > 0) {
        overlap[i] = countIn(segStems, allVerseStems) / segStems.size;
        hitsStart[i] = countIn(segStems, startAnchorStems);
        hitsEnd[i] = countIn(segStems, endAnchorStems);
      }
      if (overlap[i] >= 0.25) strongOverlapCount++;
      if (overlap[i] > maxOverlap) maxOverlap = overlap[i];
    }

    const headerLimit = Math.max(1, Math.floor(n * 0.45));
    const hasEarlyHeader = hasReadingHeader.slice(0, headerLimit).some(Boolean);
    const looksLikeReadingVideo =
      hasEarlyHeader || strongOverlapCount >= 2 || (n <= 5 && maxOverlap >= 0.35);

    if (looksLikeReadingVideo) {
      for (let i = 0; i < Math.max(1, Math.ceil(n * 0.45)); i++) {
        if (
          hasReadingHeader[i] ||
          (overlap[i] >= 0.22 && (hitsStart[i] >= 1 || overlap[i] >= 0.32))
        ) {
          readingStartIdx = i;
          break;
        }
      }
      if (readingStartIdx < 0) {
        readingStartIdx = overlap.findIndex((v) => v >= 0.25);
      }

      if (readingStartIdx >= 0) {
        const minSegsBeforeEndAnchor = Math.max(1, Math.floor(verses.length / 8));
        let seenEndAnchor = false;
        let consecutiveLow = 0;
        readingEndIdx = n - 1;

        for (let i = readingStartIdx; i < n; i++) {
          if (
            i >= readingStartIdx + minSegsBeforeEndAnchor &&
            (hitsEnd[i] >= 2 ||
              (hitsEnd[i] >= 1 && overlap[i] >= 0.25 && i >= readingStartIdx + 2))
          ) {
            seenEndAnchor = true;
          }

          if (i > readingStartIdx) {
            if (hasCommentaryOpener[i] && overlap[i] < 0.38) {
              readingEndIdx = i - 1;
              break;
            }
            if (
              seenEndAnchor &&
              i > readingStartIdx + 1 &&
              (overlap[i] < 0.22 || hasCommentaryVoice[i]) &&
              !(hitsEnd[i] >= 2 && overlap[i] >= 0.3 && !hasCommentaryVoice[i])
            ) {
              readingEndIdx = i - 1;
              break;
            }
            if (i > readingStartIdx + 1 && hasCommentaryVoice[i] && overlap[i] < 0.28) {
              readingEndIdx = i - 1;
              break;
            }
            if (overlap[i] < 0.14) {
              consecutiveLow++;
              if (consecutiveLow >= 2 || i === n - 1) {
                readingEndIdx = i - consecutiveLow;
                break;
              }
            } else {
              consecutiveLow = 0;
            }
          }
        }

        while (
          readingEndIdx > readingStartIdx &&
          (hasCommentaryOpener[readingEndIdx] || overlap[readingEndIdx] < 0.12)
        ) {
          readingEndIdx--;
        }
      }
    }
  } else {
    const headerLimit = Math.max(1, Math.floor(n * 0.4));
    const headerIdx = hasReadingHeader.slice(0, headerLimit).findIndex(Boolean);
    const startCandidate = headerIdx >= 0 ? headerIdx : 0;

    let splitIdx = -1;
    for (let i = Math.max(1, startCandidate + 1); i < n; i++) {
      if (hasCommentaryOpener[i] || hasCommentaryVoice[i]) {
        splitIdx = i;
        break;
      }
    }

    if (splitIdx > 0 && (headerIdx >= 0 || splitIdx >= 2)) {
      readingStartIdx = startCandidate;
      readingEndIdx = splitIdx - 1;
    }
  }

  return segments.map((seg, i) => {
    let sec: CompactSection = 'komentarz';
    if (readingStartIdx >= 0 && readingEndIdx >= readingStartIdx) {
      if (i < readingStartIdx) sec = 'wstep';
      else if (i <= readingEndIdx) sec = 'czytanie';
      else sec = 'komentarz';
    }
    return { s: seg.s, e: seg.e, t: seg.t, sec };
  });
}

function stripTrailingHallucinations(segments: CompactSegment[]): CompactSegment[] {
  const out = [...segments];

  // Drop up to 2 trailing hallucination-only segments (e.g. standalone "witajcie" during outro music)
  for (let check = 0; check < 2 && out.length > 2; check++) {
    const last = out[out.length - 1];
    const prev = out[out.length - 2];
    const trimmed = last.t.trim();
    const gap = last.s - prev.e;
    const isStandaloneWitajcie = /^witajcie[.!?\s]*$/i.test(trimmed);
    const isOtherOutroHallucination =
      TRAILING_HALLUCINATION_SEG_RE.test(trimmed) && (gap > 1.2 || last.e - last.s < 5.5);

    if (isStandaloneWitajcie || isOtherOutroHallucination) {
      out.pop();
    } else {
      break;
    }
  }

  // Strip trailing inline " Witajcie." appended after closing phrase on very last segment
  if (out.length > 0) {
    const last = out[out.length - 1];
    if (TRAILING_INLINE_WITAJCIE_RE.test(last.t)) {
      const before = last.t.replace(TRAILING_INLINE_WITAJCIE_RE, '').trim();
      if (
        /(?<![\p{L}\p{N}])(?:błogosławieństwa|z\s+bogiem|trzymajcie\s+się|do\s+zobaczenia|modlitwę|modlitwy|myśli|amen|pa|cześć)(?![\p{L}\p{N}])/iu.test(
          before.slice(-90)
        )
      ) {
        const cleanedLast = last.t
          .replace(TRAILING_INLINE_WITAJCIE_RE, (_, sep: string) =>
            /[.!?…]/.test(sep) ? sep.trim() : ''
          )
          .trim();
        out[out.length - 1] = { ...last, t: cleanedLast };
      }
    }
  }

  return out;
}

/**
 * Layer A (deterministic, 0 cost):
 * 1. Strips [Muzyka], [Aplauz], [Śmiech], etc. and stray 1–3 word intro noise before [Muzyka]
 * 2. Clamps overlapping srv3 cue timestamps so karaoke never jumps backwards
 * 3. Merges choppy subtitle lines into readable 14–24 word segments (or breaks on `.?!`)
 * 4. Deduplicates ASR stutters, applies Polish biblical ASR fixes & proper-noun capitalization
 * 5. Strips trailing YouTube outro music hallucinations (e.g. "witajcie")
 * 6. Splits mid-segment reading/commentary transition boundaries
 */
export function cleanCompactSegments(raw: CompactSegment[]): CompactSegment[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  let firstMusicIdx = -1;
  for (let i = 0; i < Math.min(raw.length, 4); i++) {
    NOISE_BRACKET_RE.lastIndex = 0;
    if (raw[i].s < 6 && NOISE_BRACKET_RE.test(raw[i].t)) {
      firstMusicIdx = i;
      break;
    }
  }

  const stripped: CompactSegment[] = [];
  for (let i = 0; i < raw.length; i++) {
    const seg = raw[i];
    if (!seg || typeof seg.t !== 'string') continue;

    NOISE_BRACKET_RE.lastIndex = 0;
    NOISE_PAREN_RE.lastIndex = 0;
    const cleaned = seg.t
      .replace(NOISE_BRACKET_RE, ' ')
      .replace(NOISE_PAREN_RE, ' ')
      .replace(/>>+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) continue;

    const wordCount = cleaned.split(/\s+/).length;
    if (firstMusicIdx > 0 && i < firstMusicIdx && seg.s < 3 && wordCount <= 3) {
      continue;
    }

    const s = Number(Math.max(0, Number(seg.s) || 0).toFixed(2));
    const e = Number(Math.max(s + 0.35, Number(seg.e) || s + 2.5).toFixed(2));
    stripped.push({ s, e, t: cleaned });
  }

  if (stripped.length === 0) return [];

  stripped.sort((a, b) => a.s - b.s);
  for (let i = 0; i < stripped.length - 1; i++) {
    const nextStart = stripped[i + 1].s;
    if (nextStart > stripped[i].s) {
      stripped[i].e = Number(
        Math.max(stripped[i].s + 0.25, Math.min(stripped[i].e, nextStart)).toFixed(2)
      );
    } else {
      stripped[i].e = Number((stripped[i].s + 0.25).toFixed(2));
    }
  }

  const merged: CompactSegment[] = [];
  let bufStart = stripped[0].s;
  let bufEnd = stripped[0].e;
  let bufText = stripped[0].t;
  let bufWords = bufText.split(/\s+/).length;

  for (let i = 1; i < stripped.length; i++) {
    const cur = stripped[i];
    const curWords = cur.t.split(/\s+/).length;
    const gap = cur.s - bufEnd;
    const endsSentence = /[.!?…]["”»]?$/.test(bufText);
    const shouldBreak =
      (endsSentence && bufWords >= 8) ||
      bufWords >= 22 ||
      bufWords + curWords > 26 ||
      gap > 2.2;

    if (shouldBreak) {
      const fixed = polishTextFixes(bufText);
      if (fixed) {
        merged.push({ s: bufStart, e: Math.max(bufStart + 0.5, bufEnd), t: fixed });
      }
      bufStart = cur.s;
      bufEnd = cur.e;
      bufText = cur.t;
      bufWords = curWords;
    } else {
      bufText = `${bufText} ${cur.t}`.replace(/\s+/g, ' ').trim();
      bufEnd = Math.max(bufEnd, cur.e);
      bufWords += curWords;
    }
  }

  const lastFixed = polishTextFixes(bufText);
  if (lastFixed) {
    merged.push({ s: bufStart, e: Math.max(bufStart + 0.5, bufEnd), t: lastFixed });
  }

  // Strip trailing YouTube music hallucinations
  const withoutOutros = stripTrailingHallucinations(merged);

  // Split mid-segment reading/commentary transition boundaries
  const split = splitCompactBoundaries(withoutOutros);

  // Capitalize first letter of very first segment and after sentence-ending segments
  if (split.length > 0) {
    split[0].t = split[0].t.charAt(0).toUpperCase() + split[0].t.slice(1);
    for (let i = 1; i < split.length; i++) {
      if (/[.!?]$/.test(split[i - 1].t)) {
        split[i].t = split[i].t.charAt(0).toUpperCase() + split[i].t.slice(1);
      }
    }
  }

  // Final overlap clamp guarantee
  for (let i = 0; i < split.length - 1; i++) {
    if (split[i].e > split[i + 1].s && split[i + 1].s > split[i].s) {
      split[i].e = Number(split[i + 1].s.toFixed(2));
    }
  }

  return split;
}

const AI_MODELS = [
  '@cf/meta/llama-3.1-8b-instruct-fast',
  '@cf/meta/llama-3.2-3b-instruct',
] as const;

const META_COMMENTARY_LINE_RE =
  /^(oto\s+poprawion|poprawiona\s+transkrypcj|nie\s+zmieniłem|uwaga:|komentarz:)/i;

function parseNumberedLinesPartial(output: string, expectedCount: number): Map<number, string> {
  const map = new Map<number, string>();
  const lines = output.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    let m = line.match(/^\[(\d+)\]\s*(.+)$/);
    if (!m) {
      m = line.match(/^(\d+)[.)]\s+(.+)$/);
    }
    if (!m) continue;
    const idx = Number.parseInt(m[1], 10);
    const text = m[2].trim().replace(/^["„]+|["”]+$/g, '').trim();
    if (idx >= 0 && idx < expectedCount && text && !META_COMMENTARY_LINE_RE.test(text)) {
      map.set(idx, text);
    }
  }
  return map;
}

/**
 * Layer B (free Cloudflare Workers AI proofreading v2):
 * - Uses smaller chunks (10 segments) for reliable line adherence and zero truncation
 * - Accepts optional Polish Bible reference chapter text to fix garbled biblical ASR words
 * - Validates and accepts per-line results (never discards a whole chunk because of 1 bad line)
 * - Runs deterministic polish fixes and boundary splitting after AI proofreading
 */
export async function proofreadWithWorkersAI(
  ai: Ai | undefined,
  segments: CompactSegment[],
  context?: { bookName?: string; chapter?: number; bibleReferenceText?: string }
): Promise<{ segments: CompactSegment[]; proofread: boolean }> {
  if (!ai || segments.length === 0) {
    return { segments, proofread: false };
  }

  const contextHint = context?.bookName
    ? ` Kontekst: czytanie biblijne "${context.bookName}"${context.chapter ? `, rozdział ${context.chapter}` : ''} z kanału Langusta na Palmie (o. Adam Szustak OP).`
    : ' Kontekst: czytanie Biblii i komentarz o. Adama Szustaka OP (Langusta na Palmie).';

  const trimmedRef = context?.bibleReferenceText
    ? context.bibleReferenceText.trim().slice(0, 3400)
    : '';
  const refSection = trimmedRef
    ? `\nTekst pomocniczy rozdziału Biblii (użyj go do poprawy zniekształconych przez ASR słów i nazw własnych w części czytania; NIE zastępuj komentarza o. Adama tekstem biblijnym ani nie zmieniaj jego stylu mówionego):\n${trimmedRef}\n`
    : '';

  const systemPrompt =
    'Jesteś precyzyjnym korektorem języka polskiego. Poprawiasz automatyczną transkrypcję (ASR) z YouTube.' +
    contextHint +
    '\nZasady bezwzględne:\n' +
    '1. Popraw TYLKO oczywiste błędy rozpoznawania mowy, literówki, złą odmianę, brakującą interpunkcję (kropki, przecinki, znaki zapytania), wielkie litery oraz nazwy własne biblijne (np. "w ziemi ust" -> "w ziemi Us", "dwie myszki" -> "dwie myśli", "kula wychodzą" -> "kulawi chodzą", "złoto kadzidło i nieżywe" -> "złoto, kadzidło i mirrę").\n' +
    '2. NIE streszczaj, NIE skracaj, NIE usuwaj zdań i NIE zmieniaj znaczenia.\n' +
    '3. Zwróć DOKŁADNIE tę samą liczbę ponumerowanych linii w formacie [0] poprawiony tekst, [1] poprawiony tekst itd. Bez żadnych dodatkowych komentarzy ani markdown.' +
    refSection;

  const CHUNK_SIZE = 10;
  const outputSegments: CompactSegment[] = segments.map((seg) => ({ ...seg }));
  let acceptedLinesCount = 0;

  for (let start = 0; start < segments.length; start += CHUNK_SIZE) {
    const chunk = segments.slice(start, start + CHUNK_SIZE);
    const userText = chunk.map((c, idx) => `[${idx}] ${c.t}`).join('\n');

    let bestChunkMap = new Map<number, string>();

    for (const model of AI_MODELS) {
      try {
        const res = (await ai.run(model as any, {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userText },
          ],
          max_tokens: 2048,
          temperature: 0.1,
        })) as { response?: string };

        const rawOutput = typeof res?.response === 'string' ? res.response.trim() : '';
        if (!rawOutput) continue;

        const parsedMap = parseNumberedLinesPartial(rawOutput, chunk.length);
        const validMap = new Map<number, string>();

        for (let i = 0; i < chunk.length; i++) {
          const candidate = parsedMap.get(i);
          if (!candidate) continue;
          const origLen = Math.max(1, chunk[i].t.length);
          const ratio = candidate.length / origLen;
          if (ratio >= 0.52 && ratio <= 1.65) {
            const polished = polishTextFixes(candidate);
            if (polished) {
              validMap.set(i, polished);
            }
          }
        }

        if (validMap.size > bestChunkMap.size) {
          bestChunkMap = validMap;
        }
        if (bestChunkMap.size === chunk.length) {
          break;
        }
      } catch {
        // try fallback model
      }
    }

    for (const [idx, text] of bestChunkMap.entries()) {
      outputSegments[start + idx].t = text;
      acceptedLinesCount++;
    }
  }

  const finalSegments = splitCompactBoundaries(stripTrailingHallucinations(outputSegments));
  const proofread = acceptedLinesCount >= Math.ceil(segments.length * 0.7);
  return { segments: finalSegments, proofread };
}
