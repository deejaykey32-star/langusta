export type TranscriptSectionKind = 'wstep' | 'czytanie' | 'komentarz';

export interface ClassifiableWord {
  text: string;
  start: number;
  end: number;
}

export interface ClassifiableSegment {
  start: number;
  end: number;
  section?: TranscriptSectionKind;
  text: string;
  words: ClassifiableWord[];
}

export interface SimpleVerse {
  verse: number;
  text: string;
}

export interface ClassifiedTranscriptResult {
  segments: ClassifiableSegment[];
  wstepIndices: number[];
  chapterIndices: number[];
  commentaryIndices: number[];
}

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

export function rebuildWords(text: string, start: number, end: number): ClassifiableWord[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalLen = tokens.reduce((sum, t) => sum + t.length, 0) || 1;
  const dur = Math.max(0.2, end - start);
  let cursor = start;
  return tokens.map((token, idx) => {
    const share = (token.length / totalLen) * dur;
    const wStart = Number(cursor.toFixed(2));
    const wEnd = Number((idx === tokens.length - 1 ? end : cursor + share).toFixed(2));
    cursor += share;
    return { text: token, start: wStart, end: wEnd };
  });
}

export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]/g, '');
}

export function extractStems(text: string): Set<string> {
  const stems = new Set<string>();
  const tokens = text.split(/\s+/);
  for (const tok of tokens) {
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

function findCommentarySplitIndex(text: string): { splitIdx: number; rightCleanPrefix?: string } | null {
  const match = COMMENTARY_BOUNDARY_RE.exec(text);
  if (!match || match.index === undefined) return null;

  const fullMatch = match[0];
  const captured = match[1];
  const capturedOffsetInMatch = fullMatch.indexOf(captured);
  const boundaryStart = match.index + (capturedOffsetInMatch >= 0 ? capturedOffsetInMatch : 0);

  if (boundaryStart < 20) return null;

  // Check if captured starts with stray ASR "jem koniec"
  const jemMatch = captured.match(/^jem\s+(koniec[.,!?\s]*)/i);
  if (jemMatch) {
    return { splitIdx: boundaryStart, rightCleanPrefix: '' };
  }

  return { splitIdx: boundaryStart };
}

function findReadingStartSplitIndex(text: string, segStart: number): number | null {
  if (segStart >= 90) return null;
  const match = READING_START_CUE_RE.exec(text);
  if (!match || match.index === undefined) return null;

  const fullMatch = match[0];
  const captured = match[1];
  const offset = fullMatch.indexOf(captured);
  const splitIdx = match.index + (offset >= 0 ? offset : 0);

  if (splitIdx < 20 || splitIdx > text.length - 15) return null;

  const leftText = text.slice(0, splitIdx);
  if (!INTRO_WORDS_RE.test(leftText)) return null;

  return splitIdx;
}

function splitSingleSegment(
  seg: ClassifiableSegment,
  splitIdx: number,
  stripRightJemPrefix: boolean
): [ClassifiableSegment, ClassifiableSegment] | null {
  const leftText = seg.text.slice(0, splitIdx).replace(/[,;\s]+$/, '').trim();
  let rightText = seg.text.slice(splitIdx).trim();
  if (stripRightJemPrefix) {
    rightText = rightText.replace(/^jem\s+/i, '');
  }
  rightText = rightText.replace(/^[,;:\s]+/, '').trim();

  if (rightText.length > 0) {
    rightText = rightText.charAt(0).toUpperCase() + rightText.slice(1);
  }

  const leftWords = leftText.split(/\s+/).filter(Boolean);
  const rightWords = rightText.split(/\s+/).filter(Boolean);
  if (leftText.length < 12 || rightText.length < 12 || leftWords.length < 2 || rightWords.length < 2) {
    return null;
  }

  const ratio = leftText.length / Math.max(1, seg.text.length);
  const dur = Math.max(0.4, seg.end - seg.start);
  const midTime = Number((seg.start + ratio * dur).toFixed(2));
  const leftEnd = Number(Math.max(seg.start + 0.2, Math.min(seg.end - 0.2, midTime)).toFixed(2));

  return [
    {
      start: seg.start,
      end: leftEnd,
      section: undefined,
      text: leftText,
      words: rebuildWords(leftText, seg.start, leftEnd),
    },
    {
      start: leftEnd,
      end: Math.max(leftEnd + 0.2, seg.end),
      section: undefined,
      text: rightText,
      words: rebuildWords(rightText, leftEnd, Math.max(leftEnd + 0.2, seg.end)),
    },
  ];
}

export function splitMidSegmentBoundaries(segments: ClassifiableSegment[]): ClassifiableSegment[] {
  const result: ClassifiableSegment[] = [];

  for (const seg of segments) {
    // 1. Try reading-start split inside early segments
    const readingSplit =
      !seg.section ? findReadingStartSplitIndex(seg.text, seg.start) : null;
    if (readingSplit !== null) {
      const pair = splitSingleSegment(seg, readingSplit, false);
      if (pair) {
        result.push(pair[0]);
        // Check if right half also has a commentary split
        const commSplit = findCommentarySplitIndex(pair[1].text);
        if (commSplit !== null) {
          const innerPair = splitSingleSegment(
            pair[1],
            commSplit.splitIdx,
            commSplit.rightCleanPrefix !== undefined
          );
          if (innerPair) {
            result.push(innerPair[0], innerPair[1]);
            continue;
          }
        }
        result.push(pair[1]);
        continue;
      }
    }

    // 2. Try commentary-start split (for unclassified segments, or explicit czytanie that embeds commentary)
    const shouldCheckCommentary = !seg.section || seg.section === 'czytanie';
    if (shouldCheckCommentary) {
      const commSplit = findCommentarySplitIndex(seg.text);
      if (commSplit !== null) {
        const pair = splitSingleSegment(
          seg,
          commSplit.splitIdx,
          commSplit.rightCleanPrefix !== undefined
        );
        if (pair) {
          result.push(pair[0], pair[1]);
          continue;
        }
      }
    }

    result.push({
      ...seg,
      words:
        Array.isArray(seg.words) && seg.words.length > 0
          ? seg.words
          : rebuildWords(seg.text, seg.start, seg.end),
    });
  }

  return result;
}

export function classifyTranscriptSegments(
  rawSegments: ClassifiableSegment[],
  verses: SimpleVerse[]
): ClassifiedTranscriptResult {
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    return { segments: [], wstepIndices: [], chapterIndices: [], commentaryIndices: [] };
  }

  // Tier 1: Preserve verified explicit sections (e.g. gemini_video or backend youtube_captions_ai_v2)
  const hasExplicitReading = rawSegments.some((s) => s.section === 'czytanie');
  const hasExplicitOther = rawSegments.some(
    (s) => s.section === 'komentarz' || s.section === 'wstep'
  );
  if (hasExplicitReading && hasExplicitOther) {
    const wstepIndices: number[] = [];
    const chapterIndices: number[] = [];
    const commentaryIndices: number[] = [];
    const segments = rawSegments.map((seg, idx) => {
      const normalizedSec: TranscriptSectionKind =
        seg.section === 'wstep'
          ? 'wstep'
          : seg.section === 'czytanie'
            ? 'czytanie'
            : 'komentarz';
      if (normalizedSec === 'wstep') wstepIndices.push(idx);
      else if (normalizedSec === 'czytanie') chapterIndices.push(idx);
      else commentaryIndices.push(idx);
      return {
        ...seg,
        section: normalizedSec,
        words:
          Array.isArray(seg.words) && seg.words.length > 0
            ? seg.words
            : rebuildWords(seg.text, seg.start, seg.end),
      };
    });
    return { segments, wstepIndices, chapterIndices, commentaryIndices };
  }

  // Tier 2 & 3: Split mid-segment boundaries first, then classify strictly into disjoint sections
  const segments = splitMidSegmentBoundaries(rawSegments);
  const n = segments.length;

  const hasReadingHeader: boolean[] = new Array(n).fill(false);
  const hasCommentaryOpener: boolean[] = new Array(n).fill(false);
  const hasCommentaryVoice: boolean[] = new Array(n).fill(false);
  const overlap: number[] = new Array(n).fill(0);
  const hitsStart: number[] = new Array(n).fill(0);
  const hitsEnd: number[] = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    const text = segments[i].text.trim();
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
      const segStems = extractStems(segments[i].text);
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
      // Find readingStartIdx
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
            (hitsEnd[i] >= 2 || (hitsEnd[i] >= 1 && overlap[i] >= 0.25 && i >= readingStartIdx + 2))
          ) {
            // Note: do not break on the end-anchor segment itself (it is the final verse!)
            seenEndAnchor = true;
          }

          if (i > readingStartIdx) {
            // 1. Clear spoken transition into commentary
            if (hasCommentaryOpener[i] && overlap[i] < 0.38) {
              readingEndIdx = i - 1;
              break;
            }
            // 2. After seeing end anchor verses, drop off or commentary voice ends reading
            if (
              seenEndAnchor &&
              i > readingStartIdx + 1 &&
              (overlap[i] < 0.22 || hasCommentaryVoice[i]) &&
              !(hitsEnd[i] >= 2 && overlap[i] >= 0.3 && !hasCommentaryVoice[i])
            ) {
              readingEndIdx = i - 1;
              break;
            }
            // 3. Preacher commentary voice with low Bible overlap
            if (i > readingStartIdx + 1 && hasCommentaryVoice[i] && overlap[i] < 0.28) {
              readingEndIdx = i - 1;
              break;
            }
            // 4. Consecutive low-overlap segments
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

        // Trim trailing commentary-opener or near-zero-overlap segment
        while (
          readingEndIdx > readingStartIdx &&
          (hasCommentaryOpener[readingEndIdx] || overlap[readingEndIdx] < 0.12)
        ) {
          readingEndIdx--;
        }
      }
    }
  } else {
    // Tier 3: Fallback when verses are empty (e.g. deuterocanonical books)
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

  // Build strict disjoint partition
  const wstepIndices: number[] = [];
  const chapterIndices: number[] = [];
  const commentaryIndices: number[] = [];

  const classified: ClassifiableSegment[] = segments.map((seg, i) => {
    let section: TranscriptSectionKind;
    if (readingStartIdx >= 0 && readingEndIdx >= readingStartIdx) {
      if (i < readingStartIdx) {
        section = 'wstep';
        wstepIndices.push(i);
      } else if (i <= readingEndIdx) {
        section = 'czytanie';
        chapterIndices.push(i);
      } else {
        section = 'komentarz';
        commentaryIndices.push(i);
      }
    } else {
      section = 'komentarz';
      commentaryIndices.push(i);
    }
    return { ...seg, section };
  });

  return {
    segments: classified,
    wstepIndices,
    chapterIndices,
    commentaryIndices,
  };
}
