import fs from 'fs';
import path from 'path';
import { normalizePolish } from '../functions/api/youtube/_videoMatcher';
import verifiedChaptersJson from '../src/data/verifiedChapters.json';

export interface VerifiedRelatedItem {
  videoId: string;
  title: string;
  series: string;
  kind: 'Rekolekcje' | 'Konferencja' | 'Czytanie' | 'Podcast' | 'Komentarz niedzielny' | 'Vlog';
  description: string;
  duration?: string;
}

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, 'src', 'data', 'verifiedRelatedVideos.json');
const PRIMARY_MAP = verifiedChaptersJson as Record<string, string>;
const PRIMARY_IDS = new Set(Object.values(PRIMARY_MAP));
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function collectVideoRenderers(node: unknown, out: Record<string, unknown>[]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as Record<string, unknown>);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') collectVideoRenderers(val, out);
  }
}

interface YtCandidate {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
}

async function searchYt(query: string): Promise<YtCandidate[]> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pl&gl=PL`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9',
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!m) return [];
    const data = JSON.parse(m[1]);
    const renderers: Record<string, unknown>[] = [];
    collectVideoRenderers(data, renderers);
    const seen = new Set<string>();
    const results: YtCandidate[] = [];
    for (const r of renderers) {
      const videoId = typeof r.videoId === 'string' ? r.videoId : '';
      if (!VIDEO_ID_RE.test(videoId) || seen.has(videoId)) continue;
      seen.add(videoId);
      const titleRuns = (r.title as { runs?: Array<{ text?: string }> })?.runs;
      const title = Array.isArray(titleRuns)
        ? titleRuns.map((t) => t.text || '').join('').trim()
        : String((r.title as { simpleText?: string })?.simpleText || '').trim();
      const ownerRuns = (r.ownerText as { runs?: Array<{ text?: string }> })?.runs;
      const longBylineRuns = (r.longBylineText as { runs?: Array<{ text?: string }> })?.runs;
      const channel = Array.isArray(ownerRuns)
        ? ownerRuns.map((t) => t.text || '').join('').trim()
        : Array.isArray(longBylineRuns)
        ? longBylineRuns.map((t) => t.text || '').join('').trim()
        : '';
      const duration = String((r.lengthText as { simpleText?: string })?.simpleText || '').trim();
      if (title) results.push({ videoId, title, channel, duration });
      if (results.length >= 25) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  delayMs: number,
  fn: (item: T, idx: number) => Promise<void>
) {
  let idx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const cur = idx++;
      await fn(items[cur], cur);
      if (delayMs > 0) await sleep(delayMs);
    }
  });
  await Promise.all(workers);
}

function isLangusta(channel: string): boolean {
  const c = normalizePolish(channel);
  return c.includes('langusta') || c.includes('szustak');
}

function isChapterReadingTitle(title: string): boolean {
  return /\|\|\s*(?:rozdzial|rozdz\.?|psalm)\s*0*\d+/.test(normalizePolish(title));
}

async function main() {
  const result: Record<string, VerifiedRelatedItem[]> = {};

  function addItem(chapterKey: string, item: VerifiedRelatedItem) {
    if (!VIDEO_ID_RE.test(item.videoId)) return;
    if (PRIMARY_MAP[chapterKey] === item.videoId) return;
    if (!result[chapterKey]) result[chapterKey] = [];
    if (result[chapterKey].some((x) => x.videoId === item.videoId)) return;
    result[chapterKey].push(item);
  }

  // 1. Seed verified known related series episodes directly
  const seeds: Array<[string, VerifiedRelatedItem]> = [
    ['mt_1', {
      videoId: 'KUzDWUK642c',
      title: 'CNN [#479] Cztery kobiety i żłób',
      series: 'CNN — Co Na Niedzielę',
      kind: 'Komentarz niedzielny',
      description: 'Komentarz o. Adama Szustaka OP do rodowodu Jezusa z Ewangelii św. Mateusza (Mt 1).',
    }],
    ['mt_1', {
      videoId: 'O4yyGMd9icM',
      title: 'CNN [#534] Z jakich marzeń rezygnujesz?',
      series: 'CNN — Co Na Niedzielę',
      kind: 'Komentarz niedzielny',
      description: 'Niedzielne rozważanie o postawie św. Józefa ze zwiastowania w Mt 1.',
    }],
    ['mt_1', {
      videoId: '6g8HQU7lTdU',
      title: 'CNN [#490] Takich grzeszników Bóg lubi',
      series: 'CNN — Co Na Niedzielę',
      kind: 'Komentarz niedzielny',
      description: 'Komentarz niedzielny z kanału Langusta na Palmie nawiązujący do Mt 1.',
    }],
    ['ap_1', {
      videoId: 'JSc2QTYUB4o',
      title: 'Straszne rekolekcje [#1] Wprowadzenie',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wstęp do Apokalipsy św. Jana i wyjaśnienie, jak czytać tę księgę jako list pełen nadziei.',
    }],
    ['ap_1', {
      videoId: 'xAnvEhC872s',
      title: 'Straszne rekolekcje [#2] Zachwyt',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Spotkanie Jana z Chrystusem uwielbionym i sens pierwszego rozdziału Apokalipsy.',
    }],
    ['ap_2', {
      videoId: 'xAnvEhC872s',
      title: 'Straszne rekolekcje [#2] Zachwyt — Listy do Kościołów',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Kontekst listów do siedmiu Kościołów (Efez, Smyrna, Pergamon, Tiatyra).',
    }],
    ['ap_4', {
      videoId: 'r-2Jhl4c22Q',
      title: 'Straszne rekolekcje [#4] Starcy',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wizja tronu Bożego, dwudziestu czterech starców i liturgii nieba (Ap 4).',
    }],
    ['ap_6', {
      videoId: 'PzTOc1CkhLk',
      title: 'Straszne rekolekcje [#7] Jeźdźcy Apokalipsy',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Otwarcie pierwszych czterech pieczęci i znaczenie czterech jeźdźców.',
    }],
    ['ap_6', {
      videoId: 'pdd0HlZxcmc',
      title: 'Straszne rekolekcje [#9] Szósta pieczęć',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Wstrząs kosmiczny i pytanie: kto zdoła się ostać?',
    }],
    ['ap_11', {
      videoId: 'rzSJwqXdle0',
      title: 'Straszne rekolekcje [#16] Dwaj świadkowie',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Mierzenie świątyni, dwaj świadkowie i siódma trąba.',
    }],
    ['ap_20', {
      videoId: 'y0tN76sA9sw',
      title: 'Straszne rekolekcje [#25] Tysiącletnie królestwo',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Związanie smoka, tysiącletnie królowanie i Sąd Ostateczny.',
    }],
    ['ap_21', {
      videoId: 'H_1QxrD2Tlo',
      title: 'Straszne rekolekcje [#26] Jak wygląda niebo',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Nowe niebo, nowa ziemia i Jeruzalem zstępujące od Boga.',
    }],
    ['ap_22', {
      videoId: 'H_1QxrD2Tlo',
      title: 'Straszne rekolekcje [#26] Jak wygląda niebo — Finał Apokalipsy',
      series: 'Straszne rekolekcje (2017)',
      kind: 'Rekolekcje',
      description: 'Rzeka wody życia, „Przyjdź, Panie Jezu!” i zakończenie Pisma Świętego.',
    }],
    ['pnp_1', {
      videoId: 'z0EzOVrbXmU',
      title: 'Pachnidła S01E01 O Pieśni nad pieśniami',
      series: 'Pachnidła',
      kind: 'Konferencja',
      description: 'Wprowadzenie do miłosnej poezji biblijnej i teologii relacji.',
    }],
    ['pnp_1', {
      videoId: 'vN9L39LfSz4',
      title: 'Ballady i romanse — Pory roku miłości',
      series: 'Ballady i romanse',
      kind: 'Podcast',
      description: 'O miłości, narzeczeństwie i budowaniu trwałego związku.',
    }],
    ['wj_1', {
      videoId: 'wKseFN3bJWM',
      title: 'Mleko i miód. Odcinek 1: Błogosławiona pokusa',
      series: 'Mleko i miód',
      kind: 'Rekolekcje',
      description: 'Wielkopostne słuchowisko inspirowane Księgą Wyjścia i wyjściem z niewoli.',
    }],
  ];
  for (const [k, item] of seeds) addItem(k, item);

  // 2. Straszne rekolekcje (Season 1 — Apokalipsa)
  console.log('Discovering Straszne rekolekcje (Apokalipsa)...');
  const straszneTargets: Array<{ key: string; ep: number; desc: string }> = [
    { key: 'ap_3', ep: 3, desc: 'Rozważanie o letniości, czuwaniu i otwartych drzwiach przed Chrystusem.' },
    { key: 'ap_4', ep: 5, desc: 'Symbolika czterech istot żyjących wokół tronu Najwyższego.' },
    { key: 'ap_5', ep: 6, desc: 'Księga zapieczętowana i Baranek, który jedyny jest godzien ją otworzyć.' },
    { key: 'ap_6', ep: 8, desc: 'Wołanie męczenników spod ołtarza i cierpliwość Boga.' },
    { key: 'ap_7', ep: 10, desc: 'Co naprawdę oznacza liczba 144 tysięcy opieczętowanych sług Boga.' },
    { key: 'ap_7', ep: 11, desc: 'Wielki tłum w białych szatach przed tronem Boga i Baranka.' },
    { key: 'ap_8', ep: 12, desc: 'Cisza w niebie, modlitwy świętych i początek siedmiu trąb.' },
    { key: 'ap_9', ep: 13, desc: 'Piąta trąba i duchowa symbolika szarańczy.' },
    { key: 'ap_9', ep: 14, desc: 'Piąta i szósta trąba jako wezwanie do nawrócenia serca.' },
    { key: 'ap_10', ep: 15, desc: 'Słodko-gorzka książeczka w ręku anioła i prorockie posłannictwo.' },
    { key: 'ap_12', ep: 17, desc: 'Wielki znak na niebie: Niewiasta obleczona w słońce i walka ze smokiem.' },
    { key: 'ap_13', ep: 18, desc: 'Bestia wychodząca z morza i rozeznawanie znaków.' },
    { key: 'ap_13', ep: 19, desc: 'Bestia z morza, bestia z ziemi i duchowe rozeznawanie fałszu.' },
    { key: 'ap_16', ep: 22, desc: 'Czasze gniewu Bożego i prawdziwy sens bitwy pod Harmagedonem.' },
    { key: 'ap_17', ep: 23, desc: 'Upadek Babilonu jako symbolu samowystarczalności i bałwochwalstwa.' },
    { key: 'ap_19', ep: 24, desc: 'Uczta weselna Baranka i zwycięstwo Słowa Bożego.' },
  ];
  await runPool(straszneTargets, 4, 80, async (t) => {
    const cands = await searchYt(`Langusta na Palmie "Straszne rekolekcje" "[#${t.ep}]"`);
    const match = cands.find(
      (c) =>
        isLangusta(c.channel) &&
        !isChapterReadingTitle(c.title) &&
        normalizePolish(c.title).includes('straszne rekolekcje') &&
        !normalizePolish(c.title).includes('straszne rekolekcje 3') &&
        new RegExp(`\\[#0*${t.ep}\\]`).test(c.title)
    );
    if (match) {
      addItem(t.key, {
        videoId: match.videoId,
        title: match.title,
        series: 'Straszne rekolekcje (2017)',
        kind: 'Rekolekcje',
        description: t.desc,
        duration: match.duration,
      });
    }
  });

  // 3. Straszne rekolekcje 3 (Zachariasz)
  console.log('Discovering Straszne rekolekcje 3 (Zachariasz)...');
  await runPool(
    Array.from({ length: 14 }, (_, i) => i + 1),
    4,
    80,
    async (ch) => {
      const pad = String(ch).padStart(2, '0');
      const cands = await searchYt(`Langusta na Palmie "Straszne rekolekcje 3" "[#${pad}]"`);
      const match = cands.find(
        (c) =>
          isLangusta(c.channel) &&
          normalizePolish(c.title).includes('straszne rekolekcje 3') &&
          new RegExp(`\\[#0*${ch}\\]`).test(c.title)
      );
      if (match) {
        addItem(`za_${ch}`, {
          videoId: match.videoId,
          title: match.title,
          series: 'Straszne rekolekcje · Zachariasz',
          kind: 'Rekolekcje',
          description: `Komentarz do nocnych wizji proroka Zachariasza (Za ${ch}).`,
          duration: match.duration,
        });
      }
    }
  );

  // 4. Pachnidła S01E01..S01E08 + S06E01 (Pieśń nad Pieśniami)
  console.log('Discovering Pachnidła (Pieśń nad Pieśniami)...');
  await runPool(
    Array.from({ length: 8 }, (_, i) => i + 1),
    4,
    80,
    async (ep) => {
      const tag = `S01E0${ep}`;
      const cands = await searchYt(`Langusta na Palmie Pachnidła ${tag}`);
      const match = cands.find(
        (c) =>
          isLangusta(c.channel) &&
          normalizePolish(c.title).includes('pachnidla') &&
          normalizePolish(c.title).includes(tag.toLowerCase())
      );
      if (match) {
        addItem(`pnp_${ep}`, {
          videoId: match.videoId,
          title: match.title,
          series: 'Pachnidła',
          kind: 'Konferencja',
          description: `Konferencja z cyklu Pachnidła poświęcona Pieśni nad Pieśniami (Pnp ${ep}).`,
          duration: match.duration,
        });
      }
    }
  );
  // Also S06E01 Pieczęć miłości -> pnp_8 & rdz_1..3
  addItem('pnp_8', {
    videoId: 'wQPIIiOTL3c',
    title: 'Pachnidła S06E01 Pieczęć miłości, czyli o garbowaniu skóry',
    series: 'Pachnidła',
    kind: 'Konferencja',
    description: 'O miłości jak pieczęć na sercu — nawiązanie do finału Pieśni nad Pieśniami (Pnp 8).',
    duration: '1:25:16',
  });
  for (const ch of [1, 2, 3]) {
    addItem(`rdz_${ch}`, {
      videoId: 'z0EzOVrbXmU',
      title: 'Pachnidła S01E01 O Pieśni nad pieśniami',
      series: 'Pachnidła',
      kind: 'Konferencja',
      description: 'Biblijne spojrzenie na miłość, stworzenie kobiety i mężczyzny oraz powołanie do relacji.',
    });
  }

  // 5. Mleko i miód (Księga Wyjścia)
  console.log('Discovering Mleko i miód (Księga Wyjścia)...');
  await runPool(
    Array.from({ length: 20 }, (_, i) => i + 1),
    4,
    80,
    async (ep) => {
      const cands = await searchYt(`Langusta na Palmie "Mleko i miód" "Odcinek ${ep}:"`);
      const match = cands.find(
        (c) =>
          isLangusta(c.channel) &&
          normalizePolish(c.title).includes('mleko i miod') &&
          new RegExp(`odcinek\\s+${ep}(?:\\D|$)`).test(normalizePolish(c.title))
      );
      if (match) {
        addItem(`wj_${ep}`, {
          videoId: match.videoId,
          title: match.title,
          series: 'Mleko i miód',
          kind: 'Rekolekcje',
          description: `Wielkopostne słuchowisko inspirowane Księgą Wyjścia (odcinek ${ep}).`,
          duration: match.duration,
        });
      }
    }
  );

  // 6. Bestiariusz (Daniel & Ap 12, 13, 17)
  console.log('Discovering Bestiariusz...');
  const bestiariuszFound: YtCandidate[] = [];
  await runPool(
    Array.from({ length: 12 }, (_, i) => i + 1),
    4,
    80,
    async (ep) => {
      const pad = String(ep).padStart(2, '0');
      const cands = await searchYt(`Langusta na Palmie Bestiariusz "[#${pad}]"`);
      const match = cands.find(
        (c) =>
          isLangusta(c.channel) &&
          normalizePolish(c.title).includes('bestiariusz') &&
          new RegExp(`\\[#0*${ep}\\]`).test(c.title)
      );
      if (match) {
        bestiariuszFound.push(match);
        if (ep <= 12) {
          addItem(`dn_${ep}`, {
            videoId: match.videoId,
            title: match.title,
            series: 'Bestiariusz',
            kind: 'Rekolekcje',
            description: 'Wielkopostne rekolekcje o walce duchowej i symbolice bestii.',
            duration: match.duration,
          });
        }
      }
    }
  );
  if (bestiariuszFound[0]) {
    for (const ch of [12, 13, 17]) {
      addItem(`ap_${ch}`, {
        videoId: bestiariuszFound[0].videoId,
        title: bestiariuszFound[0].title,
        series: 'Bestiariusz',
        kind: 'Rekolekcje',
        description: 'Rozważania o pokusach i duchowych zmaganiach inspirowanych symboliką bestii.',
        duration: bestiariuszFound[0].duration,
      });
    }
  }

  // 7. PLASTER MIODU (Księga Psalmów) — broad + targeted sweep parsing exact Psalm number!
  console.log('Discovering PLASTER MIODU (Psalms 1..150)...');
  const plasterSeen = new Set<string>();
  const registerPlaster = (c: YtCandidate) => {
    if (!isLangusta(c.channel) || isChapterReadingTitle(c.title)) return;
    const n = normalizePolish(c.title);
    if (!n.includes('plaster miodu')) return;
    const pm = n.match(/psalm\s*0*(\d{1,3})\b/);
    if (!pm) return;
    const psNum = Number.parseInt(pm[1], 10);
    if (psNum < 1 || psNum > 150) return;
    const key = `ps_${psNum}_${c.videoId}`;
    if (plasterSeen.has(key)) return;
    plasterSeen.add(key);
    addItem(`ps_${psNum}`, {
      videoId: c.videoId,
      title: c.title,
      series: 'Plaster miodu',
      kind: 'Podcast',
      description: `Komentarz o. Adama Szustaka OP do Psalmu ${psNum} z cyklu Plaster miodu.`,
      duration: c.duration,
    });
  };

  await runPool(
    Array.from({ length: 150 }, (_, i) => i + 1),
    6,
    50,
    async (ps) => {
      const cands = await searchYt(`Langusta na Palmie "PLASTER MIODU" "Psalm ${ps}"`);
      for (const c of cands) registerPlaster(c);
    }
  );
  console.log(`  PLASTER MIODU matched: ${plasterSeen.size} unique psalm episodes`);

  // 8. Additional targeted biblical commentaries (Rut, Tobiasz, Estera, Jonasz, Hiob, Kohelet, Dawid, 1 Kor 13)
  console.log('Discovering targeted biblical commentaries...');
  const extraQueries: Array<{
    key: string;
    query: string;
    series: string;
    kind: VerifiedRelatedItem['kind'];
    desc: string;
    mustContain: string;
  }> = [
    { key: 'rt_1', query: 'Langusta na Palmie Rut', series: 'Kobiety w Biblii', kind: 'Konferencja', desc: 'Rozważanie o. Adama Szustaka OP o historii Rut i Noemi.', mustContain: 'rut' },
    { key: 'tb_1', query: 'Langusta na Palmie Tobiasz', series: 'Konferencje biblijne', kind: 'Konferencja', desc: 'Komentarz o. Adama Szustaka OP nawiązujący do Księgi Tobiasza.', mustContain: 'tobiasz' },
    { key: 'est_1', query: 'Langusta na Palmie Estera', series: 'Kobiety w Biblii', kind: 'Rekolekcje', desc: 'O odwadze, zaufaniu Bogu i powołaniu na wzór Księgi Estery.', mustContain: 'ester' },
    { key: 'jon_1', query: 'Langusta na Palmie Projekt Jonasz', series: 'Projekt Jonasz', kind: 'Rekolekcje', desc: 'Komentarz do historii proroka Jonasza i miłosierdzia Boga.', mustContain: 'jonasz' },
    { key: 'hi_1', query: 'Langusta na Palmie Hiob', series: 'Konferencje biblijne', kind: 'Konferencja', desc: 'O rozmowie z Bogiem w cierpieniu na przykładzie Księgi Hioba.', mustContain: 'hiob' },
    { key: 'koh_1', query: 'Langusta na Palmie Kohelet', series: 'Plaster miodu', kind: 'Podcast', desc: 'Refleksje nad Księgą Koheleta o czasie i przemijaniu.', mustContain: 'kohelet' },
    { key: '1sm_17', query: 'Langusta na Palmie Dawid Goliat', series: 'Konferencje biblijne', kind: 'Konferencja', desc: 'O męstwie i wierze Dawida w walce z Goliatem.', mustContain: 'dawid' },
    { key: '1kor_13', query: 'Langusta na Palmie Hymn o miłości', series: 'Konferencje o miłości', kind: 'Konferencja', desc: 'Komentarz do Hymnu o miłości św. Pawła (1 Kor 13).', mustContain: 'milosc' },
  ];

  for (const eq of extraQueries) {
    const cands = await searchYt(eq.query);
    const match = cands.find(
      (c) =>
        isLangusta(c.channel) &&
        !isChapterReadingTitle(c.title) &&
        !PRIMARY_IDS.has(c.videoId) &&
        normalizePolish(c.title).includes(eq.mustContain)
    );
    if (match) {
      addItem(eq.key, {
        videoId: match.videoId,
        title: match.title,
        series: eq.series,
        kind: eq.kind,
        description: eq.desc,
        duration: match.duration,
      });
    }
  }

  // 9. Verify EVERY single videoId via YouTube oEmbed
  const allIds = new Set<string>();
  for (const list of Object.values(result)) {
    for (const item of list) allIds.add(item.videoId);
  }
  console.log(`\nVerifying ${allIds.size} unique related videoIds via oEmbed...`);
  const validIds = new Set<string>();
  const officialTitles = new Map<string, string>();
  await runPool(Array.from(allIds), 15, 20, async (vid) => {
    try {
      const r = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${vid}&format=json`);
      if (!r.ok) return;
      const j = (await r.json()) as { title?: string; author_name?: string };
      if (j.title && j.author_name && isLangusta(j.author_name)) {
        validIds.add(vid);
        officialTitles.set(vid, j.title);
      }
    } catch {
      // skip invalid
    }
  });

  // Sort & prune invalid entries
  const cleanOut: Record<string, VerifiedRelatedItem[]> = {};
  let totalLinks = 0;
  for (const key of Object.keys(result).sort()) {
    const items = result[key]
      .filter((it) => validIds.has(it.videoId) && PRIMARY_MAP[key] !== it.videoId)
      .map((it) => ({
        ...it,
        title: officialTitles.get(it.videoId) || it.title,
      }));
    if (items.length > 0) {
      cleanOut[key] = items;
      totalLinks += items.length;
    }
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(cleanOut, null, 2), 'utf8');
  console.log(`\n=== DONE ===`);
  console.log(`Chapters with verified related videos: ${Object.keys(cleanOut).length}`);
  console.log(`Total verified related video links: ${totalLinks}`);
  console.log(`Unique verified videoIds: ${validIds.size}`);
  console.log(`mt_1:`, cleanOut['mt_1']?.map((x) => `${x.videoId} | ${x.title}`));
  console.log(`pnp_1..3:`, ['pnp_1', 'pnp_2', 'pnp_3'].map((k) => [k, cleanOut[k]?.length || 0]));
  console.log(`ps_23:`, cleanOut['ps_23']?.map((x) => `${x.videoId} | ${x.title}`));
  console.log(`ap_1..6:`, ['ap_1', 'ap_2', 'ap_3', 'ap_4', 'ap_5', 'ap_6'].map((k) => [k, cleanOut[k]?.length || 0]));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
