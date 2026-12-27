export interface CompactSegment {
  s: number;
  e: number;
  t: string;
}

const NOISE_BRACKET_RE =
  /\[(muzyka|aplauz|śmiech|smiech|oklaski|śpiew|spiew|cisza|westchnienie|chrząknięcie|dźwięk|dzwiek|music|applause|laughter)[^\]]*\]/gi;
const NOISE_PAREN_RE =
  /\((muzyka|aplauz|śmiech|smiech|oklaski|śpiew|spiew|cisza|music|applause)\)/gi;

/**
 * Curated deterministic Polish ASR typo fixes & biblical proper-noun capitalization.
 * Runs at zero cost on every transcript before optional Workers AI proofreading.
 */
const POLISH_BIBLICAL_FIXES: Array<[RegExp, string | ((m: string) => string)]> = [
  // Common ASR mishearings in Langusta na Palmie Polish Bible readings
  [/\brozdział\s+carty\b/gi, 'rozdział czwarty'],
  [/\brozdzial\s+carty\b/gi, 'rozdział czwarty'],
  [/\bw\s+ziemi\s+ust\b/gi, 'w ziemi Us'],
  [/\bbetlejem\s+ludzkim\b/gi, 'Betlejem judzkim'],
  [/\bnowo\s+narodzony\s+królem\s+żydów\b/gi, 'nowo narodzony Król Żydów'],
  [/\bbyła\s+zefira\b/gi, 'była Safira'],
  [/\bzacieli\s+się\b/gi, 'zacięli się'],
  [/\bszóstak\b/gi, 'Szustak'],
  [/\bpan\s+jezus\b/gi, 'Pan Jezus'],
  [/\bpana\s+jezusa\b/gi, 'Pana Jezusa'],
  [/\bpanu\s+jezusowi\b/gi, 'Panu Jezusowi'],
  [/\bpanem\s+jezusem\b/gi, 'Panem Jezusem'],
  [/\bjezus\s+chrystus\b/gi, 'Jezus Chrystus'],
  [/\bduch\s+święty\b/gi, 'Duch Święty'],
  [/\bducha\s+świętego\b/gi, 'Ducha Świętego'],
  [/\bduchem\s+świętym\b/gi, 'Duchem Świętym'],
  [/\bduchu\s+świętym\b/gi, 'Duchu Świętym'],
  [/\bpismo\s+święte\b/gi, 'Pismo Święte'],
  [/\bpisma\s+świętego\b/gi, 'Pisma Świętego'],
  [/\blangusta\s+na\s+palmie\b/gi, 'Langusta na Palmie'],
  [/\bksięga\s+hioba\b/gi, 'Księga Hioba'],
  [/\bksięga\s+rodzaju\b/gi, 'Księga Rodzaju'],
  [/\bksięga\s+wyjścia\b/gi, 'Księga Wyjścia'],
  [/\bksięga\s+kapłańska\b/gi, 'Księga Kapłańska'],
  [/\bksięga\s+liczb\b/gi, 'Księga Liczb'],
  [/\bksięga\s+powtórzonego\s+prawa\b/gi, 'Księga Powtórzonego Prawa'],
  [/\bksięga\s+psalmów\b/gi, 'Księga Psalmów'],
  [/\bpieśń\s+nad\s+pieśniami\b/gi, 'Pieśń nad Pieśniami'],
  [/\bdzieje\s+apostolskie\b/gi, 'Dzieje Apostolskie'],
  [/\bewangelia\s+według\s+świętego\s+mateusza\b/gi, 'Ewangelia według świętego Mateusza'],
  [/\bewangelia\s+według\s+świętego\s+marka\b/gi, 'Ewangelia według świętego Marka'],
  [/\bewangelia\s+według\s+świętego\s+łukasza\b/gi, 'Ewangelia według świętego Łukasza'],
  [/\bewangelia\s+według\s+świętego\s+jana\b/gi, 'Ewangelia według świętego Jana'],
  [/\bkról\s+herod\b/gi, 'król Herod'],
  [/\bkról\s+dawid\b/gi, 'król Dawid'],
  [/\bkról\s+salomon\b/gi, 'król Salomon'],
  [/\bkrólestwo\s+niebieskie\b/gi, 'królestwo niebieskie'],
  // Biblical proper nouns capitalization
  [/\b(jezus(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(chrystus(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(bóg|boga|bogu|bogiem|boże)\b/gi, (m) => cap(m)],
  [/\b(izrael(?:a|owi|em|u|ici|itów|itom|itami|itach|ski|skich|skim)?)\b/gi, (m) => cap(m)],
  [/\b(jerozolim(?:a|y|ie|ę|ą|o)?)\b/gi, (m) => cap(m)],
  [/\b(betlejem)\b/gi, 'Betlejem'],
  [/\b(galile(?:a|i|ę|ą)?)\b/gi, (m) => cap(m)],
  [/\b(jude(?:a|i|ę|ą)?)\b/gi, (m) => cap(m)],
  [/\b(nazaret(?:u|em|cie)?)\b/gi, (m) => cap(m)],
  [/\b(egip(?:t|tu|tem|cie|ski|skiej|skich|skim|cjanie|cjan)?)\b/gi, (m) => cap(m)],
  [/\b(babilon(?:u|em|ie|ski)?)\b/gi, (m) => cap(m)],
  [/\b(mojżesz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(abraham(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(izaak(?:a|owi|iem|u)?)\b/gi, (m) => cap(m)],
  [/\b(jakub(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(hiob(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(dawid(?:a|owi|em|zie)?)\b/gi, (m) => cap(m)],
  [/\b(salomon(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(samuel(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(eliasz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(elizeusz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(izajasz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(jeremiasz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(ezechiel(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(daniel(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(paweł|pawła|pawłowi|pawłem|pawle)\b/gi, (m) => cap(m)],
  [/\b(piotr(?:a|owi|em|ze)?)\b/gi, (m) => cap(m)],
  [/\b(mateusz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(marek|marka|markowi|markiem|marku)\b/gi, (m) => cap(m)],
  [/\b(łukasz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(jan(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(herod(?:a|owi|em|zie)?)\b/gi, (m) => cap(m)],
  [/\b(piłat(?:a|owi|em|cie)?)\b/gi, (m) => cap(m)],
  [/\b(maryj(?:a|i|ę|ą)?)\b/gi, (m) => cap(m)],
  [/\b(józef(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(ananiasz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(safir(?:a|y|ze|ę|ą)?)\b/gi, (m) => cap(m)],
  [/\b(filistyn(?:i|ów|om|ami|ach|a)?)\b/gi, (m) => cap(m)],
  [/\b(żyd(?:zi|ów|om|ami|ach|a|owi)?)\b/gi, (m) => cap(m)],
  [/\b(faraon(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(jonasz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(tobiasz(?:a|owi|em|u)?)\b/gi, (m) => cap(m)],
  [/\b(judyt(?:a|y|cie|ę|ą)?)\b/gi, (m) => cap(m)],
  [/\b(ester(?:a|y|ze|ę|ą)?)\b/gi, (m) => cap(m)],
  [/\b(adam(?:a|owi|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(ew(?:a|y|ie|ę|ą))\b/gi, (m) => cap(m)],
  [/\b(noeg(?:o|u))\b/gi, (m) => cap(m)],
  [/\b(synaj(?:u|em)?)\b/gi, (m) => cap(m)],
  [/\b(jordan(?:u|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(syjon(?:u|em|ie)?)\b/gi, (m) => cap(m)],
  [/\b(niniw(?:a|y|ie|ę|ą)?)\b/gi, (m) => cap(m)],
  [/\b(elim)\b/gi, 'Elim'],
  [/\b(gilgal)\b/gi, 'Gilgal'],
  [/\b(pustyni[ęą]\s+sin)\b/gi, (m) => m.replace(/sin$/i, 'Sin')],
  [/\b(z\s+ziemi\s+us)\b/gi, 'z ziemi Us'],
];

function cap(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function polishTextFixes(text: string): string {
  let out = text
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(NOISE_PAREN_RE, ' ')
    .replace(/>>+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!out) return '';

  for (const [pattern, replacement] of POLISH_BIBLICAL_FIXES) {
    if (typeof replacement === 'string') {
      out = out.replace(pattern, replacement);
    } else {
      out = out.replace(pattern, replacement);
    }
  }

  // Capitalize first letter after sentence-ending punctuation
  out = out.replace(/([.!?]\s+)([a-ząćęłńóśźż])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());

  // Clean spacing around punctuation
  out = out.replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  return out;
}

/**
 * Layer A (deterministic, 0 cost):
 * 1. Strips [Muzyka], [Aplauz], [Śmiech], etc. and stray 1–2 word intro noise before [Muzyka]
 * 2. Clamps overlapping srv3 cue timestamps so karaoke never jumps backwards
 * 3. Merges choppy subtitle lines into readable 14–24 word segments (or breaks on `.?!`)
 * 4. Applies deterministic Polish biblical ASR typo fixes & proper-noun capitalization
 */
export function cleanCompactSegments(raw: CompactSegment[]): CompactSegment[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  // Identify index of early [Muzyka] marker if any (to drop stray pre-music noise like "co się")
  let firstMusicIdx = -1;
  for (let i = 0; i < Math.min(raw.length, 4); i++) {
    if (raw[i].s < 6 && NOISE_BRACKET_RE.test(raw[i].t)) {
      firstMusicIdx = i;
      break;
    }
    NOISE_BRACKET_RE.lastIndex = 0;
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

    // Drop stray 1–3 word audio glitches before intro music (e.g. "co się")
    const wordCount = cleaned.split(/\s+/).length;
    if (firstMusicIdx > 0 && i < firstMusicIdx && seg.s < 3 && wordCount <= 3) {
      continue;
    }

    const s = Number(Math.max(0, Number(seg.s) || 0).toFixed(2));
    const e = Number(Math.max(s + 0.35, Number(seg.e) || s + 2.5).toFixed(2));
    stripped.push({ s, e, t: cleaned });
  }

  if (stripped.length === 0) return [];

  // Sort chronologically and clamp overlapping durations
  stripped.sort((a, b) => a.s - b.s);
  for (let i = 0; i < stripped.length - 1; i++) {
    const nextStart = stripped[i + 1].s;
    if (nextStart > stripped[i].s) {
      stripped[i].e = Number(Math.max(stripped[i].s + 0.25, Math.min(stripped[i].e, nextStart)).toFixed(2));
    } else {
      stripped[i].e = Number((stripped[i].s + 0.25).toFixed(2));
    }
  }

  // Merge choppy subtitle lines into readable editorial segments (~14–24 words or sentence end)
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
      (bufWords + curWords > 26) ||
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

  // Capitalize first letter of very first segment and ensure trailing period on final segment
  if (merged.length > 0) {
    const first = merged[0].t;
    merged[0].t = first.charAt(0).toUpperCase() + first.slice(1);
    for (let i = 1; i < merged.length; i++) {
      if (/[.!?]$/.test(merged[i - 1].t)) {
        const curT = merged[i].t;
        merged[i].t = curT.charAt(0).toUpperCase() + curT.slice(1);
      }
    }
  }

  // Final overlap clamp guarantee
  for (let i = 0; i < merged.length - 1; i++) {
    if (merged[i].e > merged[i + 1].s && merged[i + 1].s > merged[i].s) {
      merged[i].e = Number(merged[i + 1].s.toFixed(2));
    }
  }

  return merged;
}

const AI_MODELS = [
  '@cf/meta/llama-3.1-8b-instruct-fast',
  '@cf/meta/llama-3.2-3b-instruct',
] as const;

function parseNumberedLines(output: string, expectedCount: number): string[] | null {
  const map = new Map<number, string>();
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const m = line.trim().match(/^\[(\d+)\]\s*(.+)$/);
    if (!m) continue;
    const idx = Number.parseInt(m[1], 10);
    if (idx >= 0 && idx < expectedCount) {
      map.set(idx, m[2].trim());
    }
  }
  if (map.size !== expectedCount) return null;
  const result: string[] = [];
  for (let i = 0; i < expectedCount; i++) {
    const text = map.get(i);
    if (!text) return null;
    result.push(text);
  }
  return result;
}

/**
 * Layer B (free Cloudflare Workers AI proofreading):
 * Fixes Polish ASR typos, declension mistakes, missing punctuation, capitalization,
 * and biblical proper names WITHOUT dropping, summarizing, or rewriting content.
 * Falls back safely per-chunk to Layer A if AI is unavailable or validation fails.
 */
export async function proofreadWithWorkersAI(
  ai: Ai | undefined,
  segments: CompactSegment[],
  context?: { bookName?: string; chapter?: number }
): Promise<{ segments: CompactSegment[]; proofread: boolean }> {
  if (!ai || segments.length === 0) {
    return { segments, proofread: false };
  }

  const contextHint = context?.bookName
    ? ` Kontekst: czytanie biblijne "${context.bookName}"${context.chapter ? `, rozdział ${context.chapter}` : ''} z kanału Langusta na Palmie (o. Adam Szustak OP).`
    : ' Kontekst: czytanie Biblii i komentarz o. Adama Szustaka OP (Langusta na Palmie).';

  const systemPrompt =
    'Jesteś precyzyjnym korektorem języka polskiego. Poprawiasz automatyczną transkrypcję (ASR) z YouTube.' +
    contextHint +
    '\nZasady bezwzględne:\n' +
    '1. Popraw TYLKO oczywiste błędy rozpoznawania mowy, literówki, złą odmianę, brakującą interpunkcję (kropki, przecinki, znaki zapytania), wielkie litery oraz nazwy własne biblijne (np. "w ziemi ust" -> "w ziemi Us", "rozdział carty" -> "rozdział czwarty", "betlejem ludzkim" -> "Betlejem judzkim", "szóstak" -> "Szustak").\n' +
    '2. NIE streszczaj, NIE skracaj, NIE usuwaj zdań i NIE zmieniaj znaczenia.\n' +
    '3. Zwróć DOKŁADNIE tę samą liczbę ponumerowanych linii w formacie [0] poprawiony tekst, [1] poprawiony tekst itd. Bez żadnych dodatkowych komentarzy ani markdown.';

  const CHUNK_SIZE = 18;
  const outputSegments: CompactSegment[] = segments.map((seg) => ({ ...seg }));
  let anyChunkSucceeded = false;

  for (let start = 0; start < segments.length; start += CHUNK_SIZE) {
    const chunk = segments.slice(start, start + CHUNK_SIZE);
    const userText = chunk.map((c, idx) => `[${idx}] ${c.t}`).join('\n');

    let parsedLines: string[] | null = null;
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

        const candidate = parseNumberedLines(rawOutput, chunk.length);
        if (!candidate) continue;

        // Length ratio guard: reject chunk if model truncated, summarized, or hallucinated extra text
        let valid = true;
        for (let i = 0; i < chunk.length; i++) {
          const origLen = Math.max(1, chunk[i].t.length);
          const nextLen = candidate[i].length;
          if (nextLen < origLen * 0.65 || nextLen > origLen * 1.45) {
            valid = false;
            break;
          }
        }
        if (valid) {
          parsedLines = candidate;
          break;
        }
      } catch {
        // try next fallback model or keep Layer A text
      }
    }

    if (parsedLines) {
      anyChunkSucceeded = true;
      for (let i = 0; i < chunk.length; i++) {
        outputSegments[start + i].t = parsedLines[i];
      }
    }
  }

  return { segments: outputSegments, proofread: anyChunkSucceeded };
}
