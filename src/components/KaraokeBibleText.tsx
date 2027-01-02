import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Loader2,
  MessageSquareText,
  Minus,
  Plus,
  RotateCcw,
  Subtitles,
} from 'lucide-react';
import type { PlayerTimeSnapshot } from './SyncedYouTubePlayer';
import { TRANSLATION_OPTIONS } from '../data/bibleBooks';
import type { TranslationCode } from '../hooks/useReadingStore';
import { classifyTranscriptSegments } from '../utils/transcriptClassifier';

export interface BibleVerse {
  verse: number;
  text: string;
}

export interface TranscriptWord {
  text: string;
  start: number;
  end: number;
}

export type TranscriptSectionKind = 'wstep' | 'czytanie' | 'komentarz';

export interface TranscriptSegment {
  start: number;
  end: number;
  section?: TranscriptSectionKind;
  text: string;
  words: TranscriptWord[];
}

interface KaraokeBibleTextProps {
  verses: BibleVerse[];
  isLoading: boolean;
  error: string | null;
  isDeuterocanonical?: boolean;
  bookName: string;
  chapter: number;
  translation: TranslationCode;
  onTranslationChange: (code: TranslationCode) => void;
  playerState: PlayerTimeSnapshot;
  activeVideoId: string | null;
  transcriptSegments: TranscriptSegment[];
  transcriptAvailable: boolean;
  transcriptLoading: boolean;
  transcriptError: string | null;
  transcriptSource:
    | 'youtube_captions'
    | 'youtube_captions_clean'
    | 'youtube_captions_ai'
    | 'youtube_captions_ai_v2'
    | 'gemini_video'
    | 'gemini_summary'
    | null;
  onGenerateTranscript: () => void;
  onSeekToSeconds: (seconds: number) => void;
}

interface FlattenedWord {
  verse: number;
  wordIndex: number;
  text: string;
  globalCharStart: number;
  globalCharEnd: number;
}

interface FlattenedTranscriptWord {
  globalIndex: number;
  segmentIndex: number;
  text: string;
  start: number;
  end: number;
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]/g, '');
}

function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Renders a single word with per-letter yellow highlighting as the speaker reads through it.
 */
function HighlightedWord({
  text,
  status,
  letterProgress,
  mode,
  onClick,
}: {
  text: string;
  status: 'unread' | 'current' | 'read';
  letterProgress: number; // 0..1 within word when status === 'current'
  mode: 'letter' | 'word';
  onClick: () => void;
}) {
  if (status === 'unread') {
    return (
      <span
        onClick={onClick}
        className="cursor-pointer hover:underline decoration-[var(--accent)]/40"
      >
        {text}
      </span>
    );
  }

  if (status === 'read') {
    return (
      <span onClick={onClick} className="cursor-pointer karaoke-letter-read">
        {text}
      </span>
    );
  }

  if (mode === 'word') {
    return (
      <span
        onClick={onClick}
        className="cursor-pointer karaoke-word-current karaoke-letter-active"
      >
        {text}
      </span>
    );
  }

  const chars = Array.from(text);
  const litCount = Math.max(
    1,
    Math.min(chars.length, Math.ceil(letterProgress * chars.length))
  );

  return (
    <span onClick={onClick} className="cursor-pointer karaoke-word-current">
      {chars.map((ch, idx) => (
        <span
          key={idx}
          className={`karaoke-letter ${
            idx < litCount ? 'karaoke-letter-active' : 'text-[var(--ink-secondary)]'
          }`}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}

export function KaraokeBibleText({
  verses,
  isLoading,
  error,
  isDeuterocanonical,
  bookName,
  chapter,
  translation,
  onTranslationChange,
  playerState,
  activeVideoId,
  transcriptSegments,
  transcriptAvailable,
  transcriptLoading,
  transcriptError,
  transcriptSource,
  onGenerateTranscript,
  onSeekToSeconds,
}: KaraokeBibleTextProps) {
  const [contentTab, setContentTab] = useState<'bible' | 'transcript'>('transcript');
  const [highlightMode, setHighlightMode] = useState<'letter' | 'word'>('letter');
  const [fontScale, setFontScale] = useState<number>(1);
  const [introOffsetSec, setIntroOffsetSec] = useState<number>(12);
  const [manualReadingFraction, setManualReadingFraction] = useState<number | null>(null);
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  const activeWordRef = useRef<HTMLSpanElement | null>(null);
  const activeTranscriptRef = useRef<HTMLSpanElement | null>(null);

  // Reset manual scrubber whenever chapter/book changes
  useEffect(() => {
    setManualReadingFraction(null);
    setCopiedTranscript(false);
  }, [bookName, chapter, activeVideoId]);

  // Flatten all Bible words with cumulative character positions for continuous letter progression
  const { wordsByVerse, allWords, totalChars } = useMemo(() => {
    const byVerse = new Map<number, FlattenedWord[]>();
    const list: FlattenedWord[] = [];
    let cursor = 0;

    for (const v of verses) {
      const tokens = v.text.split(/\s+/).filter(Boolean);
      const vWords: FlattenedWord[] = [];
      for (const token of tokens) {
        const len = Array.from(token).length;
        const item: FlattenedWord = {
          verse: v.verse,
          wordIndex: list.length,
          text: token,
          globalCharStart: cursor,
          globalCharEnd: cursor + len,
        };
        vWords.push(item);
        list.push(item);
        cursor += len;
      }
      byVerse.set(v.verse, vWords);
    }

    return { wordsByVerse: byVerse, allWords: list, totalChars: Math.max(1, cursor) };
  }, [verses]);

  // Split mid-segment transitions & strictly partition transcript into disjoint sections
  const classifiedTranscript = useMemo(
    () =>
      transcriptAvailable && transcriptSegments.length > 0
        ? classifyTranscriptSegments(transcriptSegments, verses)
        : { segments: [], wstepIndices: [], chapterIndices: [], commentaryIndices: [] },
    [transcriptAvailable, transcriptSegments, verses]
  );
  const processedSegments = classifiedTranscript.segments;

  // Flatten transcript words with stable global indices (O(N) lookup instead of indexOf!)
  const { flatTranscriptWords, transcriptWordsBySeg } = useMemo(() => {
    const flat: FlattenedTranscriptWord[] = [];
    const bySeg: FlattenedTranscriptWord[][] = [];
    if (!transcriptAvailable || processedSegments.length === 0) {
      return { flatTranscriptWords: flat, transcriptWordsBySeg: bySeg };
    }
    processedSegments.forEach((seg, sIdx) => {
      const list: FlattenedTranscriptWord[] = [];
      seg.words.forEach((w) => {
        const item: FlattenedTranscriptWord = {
          globalIndex: flat.length,
          segmentIndex: sIdx,
          text: w.text,
          start: w.start,
          end: w.end,
        };
        flat.push(item);
        list.push(item);
      });
      bySeg.push(list);
    });
    return { flatTranscriptWords: flat, transcriptWordsBySeg: bySeg };
  }, [transcriptAvailable, processedSegments]);

  // Active transcript word index & per-letter progress
  const activeTranscriptState = useMemo(() => {
    if (flatTranscriptWords.length === 0) {
      return { wordIndex: -1, letterProgress: 0 };
    }
    const t = playerState.currentTime;
    if (t <= 0.05 && !playerState.isPlaying) {
      return { wordIndex: -1, letterProgress: 0 };
    }
    let idx = -1;
    for (let i = flatTranscriptWords.length - 1; i >= 0; i--) {
      if (t >= flatTranscriptWords[i].start) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return { wordIndex: -1, letterProgress: 0 };
    const w = flatTranscriptWords[idx];
    const prog = Math.max(0, Math.min(1, (t - w.start) / Math.max(0.1, w.end - w.start)));
    return { wordIndex: idx, letterProgress: prog };
  }, [flatTranscriptWords, playerState.currentTime, playerState.isPlaying]);

  // Map transcript word timings onto Bible chapter words ONLY from the reading section (never commentary)
  const alignedBibleWordTimings = useMemo(() => {
    if (flatTranscriptWords.length === 0 || allWords.length === 0) return null;

    const readingWords =
      classifiedTranscript.chapterIndices.length > 0
        ? classifiedTranscript.chapterIndices.flatMap((idx) => transcriptWordsBySeg[idx] || [])
        : flatTranscriptWords;

    if (readingWords.length === 0) return null;

    const normBible = allWords.map((w) => normalizeForMatch(w.text));
    const normTrans = readingWords.map((w) => normalizeForMatch(w.text));

    const firstValid = normBible.find((w) => w.length >= 4);
    let transStartIdx = 0;
    if (firstValid) {
      const idx = normTrans.findIndex(
        (t) => t === firstValid || (t.length >= 4 && firstValid.startsWith(t))
      );
      if (idx >= 0) transStartIdx = idx;
    }

    const mappedTimes: (number | null)[] = new Array(allWords.length).fill(null);
    let tCursor = transStartIdx;
    let matchedCount = 0;

    for (let b = 0; b < allWords.length; b++) {
      const bw = normBible[b];
      if (!bw) continue;
      const windowEnd = Math.min(normTrans.length, tCursor + 16);
      for (let t = tCursor; t < windowEnd; t++) {
        const tw = normTrans[t];
        if (!tw) continue;
        if (
          tw === bw ||
          (bw.length >= 5 && tw.length >= 5 && bw.slice(0, 5) === tw.slice(0, 5))
        ) {
          mappedTimes[b] = readingWords[t].start;
          tCursor = t + 1;
          matchedCount++;
          break;
        }
      }
    }

    if (matchedCount < Math.max(4, Math.floor(allWords.length * 0.08))) {
      return null;
    }

    const firstMatchedIdx = mappedTimes.findIndex((x) => x !== null);
    let lastMatchedIdx = -1;
    for (let i = mappedTimes.length - 1; i >= 0; i--) {
      if (mappedTimes[i] !== null) {
        lastMatchedIdx = i;
        break;
      }
    }

    const startTime = mappedTimes[firstMatchedIdx] ?? introOffsetSec;
    const endTime =
      mappedTimes[lastMatchedIdx] ??
      Math.max(startTime + 30, playerState.duration || startTime + 120);

    const filled: number[] = new Array(allWords.length);
    for (let i = 0; i < allWords.length; i++) {
      if (mappedTimes[i] !== null) {
        filled[i] = mappedTimes[i] as number;
        continue;
      }
      if (i < firstMatchedIdx) {
        filled[i] = Math.max(0, startTime - (firstMatchedIdx - i) * 0.25);
        continue;
      }
      if (i > lastMatchedIdx) {
        filled[i] = endTime + (i - lastMatchedIdx) * 0.28;
        continue;
      }
      let prev = i - 1;
      while (prev >= 0 && mappedTimes[prev] === null) prev--;
      let next = i + 1;
      while (next < allWords.length && mappedTimes[next] === null) next++;
      const tPrev = mappedTimes[prev] as number;
      const tNext = mappedTimes[next] as number;
      const frac = (i - prev) / Math.max(1, next - prev);
      filled[i] = tPrev + frac * (tNext - tPrev);
    }

    return filled;
  }, [
    allWords,
    classifiedTranscript.chapterIndices,
    flatTranscriptWords,
    introOffsetSec,
    playerState.duration,
    transcriptWordsBySeg,
  ]);

  // Compute exact current character position in Bible text
  const currentReadingState = useMemo(() => {
    if (allWords.length === 0) {
      return { wordIndex: -1, letterProgress: 0, globalChar: 0, isAligned: false };
    }

    if (manualReadingFraction !== null && !playerState.isPlaying) {
      const targetChar = manualReadingFraction * totalChars;
      const found = allWords.findIndex((w) => targetChar < w.globalCharEnd);
      const idx = found === -1 ? allWords.length - 1 : found;
      const w = allWords[idx];
      const prog = Math.max(
        0,
        Math.min(
          1,
          (targetChar - w.globalCharStart) / Math.max(1, w.globalCharEnd - w.globalCharStart)
        )
      );
      return {
        wordIndex: idx,
        letterProgress: prog,
        globalChar: targetChar,
        isAligned: !!alignedBibleWordTimings,
      };
    }

    const effectiveTime = playerState.currentTime;

    if (alignedBibleWordTimings) {
      if (effectiveTime < alignedBibleWordTimings[0]) {
        return { wordIndex: -1, letterProgress: 0, globalChar: 0, isAligned: true };
      }
      let idx = 0;
      for (let i = alignedBibleWordTimings.length - 1; i >= 0; i--) {
        if (effectiveTime >= alignedBibleWordTimings[i]) {
          idx = i;
          break;
        }
      }
      const wordStart = alignedBibleWordTimings[idx];
      const wordEnd =
        idx < alignedBibleWordTimings.length - 1
          ? Math.max(wordStart + 0.12, alignedBibleWordTimings[idx + 1])
          : wordStart + 0.55;
      const prog = Math.max(0, Math.min(1, (effectiveTime - wordStart) / (wordEnd - wordStart)));
      const w = allWords[idx];
      return {
        wordIndex: idx,
        letterProgress: prog,
        globalChar: w.globalCharStart + prog * (w.globalCharEnd - w.globalCharStart),
        isAligned: true,
      };
    }

    const readingDuration = Math.max(30, (playerState.duration || 180) - introOffsetSec - 15);
    const elapsed = Math.max(0, effectiveTime - introOffsetSec);
    if (effectiveTime <= 0.1 && !playerState.isPlaying) {
      return { wordIndex: -1, letterProgress: 0, globalChar: 0, isAligned: false };
    }
    const frac = Math.max(0, Math.min(1, elapsed / readingDuration));
    const targetChar = frac * totalChars;
    const found = allWords.findIndex((w) => targetChar < w.globalCharEnd);
    const idx = found === -1 ? allWords.length - 1 : found;
    const w = allWords[idx];
    const prog = Math.max(
      0,
      Math.min(
        1,
        (targetChar - w.globalCharStart) / Math.max(1, w.globalCharEnd - w.globalCharStart)
      )
    );
    return { wordIndex: idx, letterProgress: prog, globalChar: targetChar, isAligned: false };
  }, [
    alignedBibleWordTimings,
    allWords,
    introOffsetSec,
    manualReadingFraction,
    playerState.currentTime,
    playerState.duration,
    playerState.isPlaying,
    totalChars,
  ]);

  // Clear manual scrubber on play
  useEffect(() => {
    if (playerState.isPlaying && manualReadingFraction !== null) {
      setManualReadingFraction(null);
    }
  }, [manualReadingFraction, playerState.isPlaying]);

  // Gently auto-scroll active word into view during playback
  useEffect(() => {
    if (!playerState.isPlaying) return;
    const el = contentTab === 'transcript' ? activeTranscriptRef.current : activeWordRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.top < 110 || rect.bottom > window.innerHeight - 100) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [
    activeTranscriptState.wordIndex,
    contentTab,
    currentReadingState.wordIndex,
    playerState.isPlaying,
  ]);

  const handleWordClick = (word: FlattenedWord) => {
    const frac = word.globalCharStart / totalChars;
    setManualReadingFraction(frac);

    if (alignedBibleWordTimings) {
      onSeekToSeconds(alignedBibleWordTimings[word.wordIndex]);
    } else if (playerState.duration > 0) {
      const readingDuration = Math.max(30, playerState.duration - introOffsetSec - 15);
      onSeekToSeconds(introOffsetSec + frac * readingDuration);
    }
  };

  const handleCopyFullTranscript = async () => {
    if (!transcriptAvailable || processedSegments.length === 0) return;
    const parts: string[] = [];
    if (classifiedTranscript.wstepIndices.length > 0) {
      const body = classifiedTranscript.wstepIndices
        .map((i) => `${formatTimestamp(processedSegments[i].start)} ${processedSegments[i].text}`)
        .join('\n');
      parts.push(`[WSTĘP]\n${body}`);
    }
    if (classifiedTranscript.chapterIndices.length > 0) {
      const body = classifiedTranscript.chapterIndices
        .map((i) => `${formatTimestamp(processedSegments[i].start)} ${processedSegments[i].text}`)
        .join('\n');
      parts.push(`[TEKST ROZDZIAŁU BIBLII — ${bookName} ${chapter}]\n${body}`);
    }
    if (classifiedTranscript.commentaryIndices.length > 0) {
      const body = classifiedTranscript.commentaryIndices
        .map((i) => `${formatTimestamp(processedSegments[i].start)} ${processedSegments[i].text}`)
        .join('\n');
      parts.push(`[KOMENTARZ]\n${body}`);
    }
    const text = parts.join('\n\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const activeTranscriptSegIdx = useMemo(() => {
    if (activeTranscriptState.wordIndex < 0) return -1;
    return flatTranscriptWords[activeTranscriptState.wordIndex]?.segmentIndex ?? -1;
  }, [activeTranscriptState.wordIndex, flatTranscriptWords]);

  const totalTranscriptWordsCount = flatTranscriptWords.length;

  return (
    <section className="pt-8 border-t border-[var(--line)]">
      {/* Main Tab Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--line)]">
        <div className="space-y-3">
          <div className="flex items-center gap-1 p-1 bg-[var(--surface-muted)] rounded-md w-fit">
            <button
              type="button"
              onClick={() => setContentTab('transcript')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                contentTab === 'transcript'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              <Subtitles className="w-3.5 h-3.5" />
              Cała transkrypcja i komentarz
            </button>
            <button
              type="button"
              onClick={() => setContentTab('bible')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                contentTab === 'bible'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              Tekst Biblii · {bookName} {chapter}
            </button>
          </div>

          <div>
            <h2 className="font-display text-2xl font-semibold text-[var(--ink)]">
              {contentTab === 'transcript'
                ? 'Pełna wypowiedź o. Adama Szustaka OP'
                : `${bookName} · Rozdział ${chapter}`}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-1">
              {contentTab === 'transcript'
                ? transcriptAvailable
                  ? transcriptSource === 'gemini_summary'
                    ? `Chronologiczny zapis odcinka ze znacznikami czasu (${processedSegments.length} fragmentów) — omówienie wstępu, czytania i całego komentarza. Dokładny tekst rozdziału znajduje się w zakładce „Tekst Biblii”.`
                    : `Dosłowny tekst z nagrania (${processedSegments.length} fragmentów · ${totalTranscriptWordsCount} słów) — w jednym bloku podzielony na tekst rozdziału Biblii i komentarz. Kliknij dowolny wyraz, aby przewinąć film.`
                  : transcriptLoading
                    ? 'Transkrypcja słowo w słowo tworzy się automatycznie dla wybranego nagrania YouTube (wstęp, czytanie i komentarz).'
                    : 'Pełna transkrypcja słowo w słowo (wstęp, czytanie i komentarz) ładowana automatycznie dla każdego nagrania YouTube.'
                : currentReadingState.isAligned
                  ? 'Synchronizacja słowo w słowo z nagraniem · Kliknij dowolny wyraz, aby przewinąć film'
                  : transcriptLoading
                    ? 'Synchronizacja z czasem wideo · Dopasowuję głos lektora automatycznie…'
                    : 'Synchronizacja z czasem odtwarzania wideo · Kliknij dowolny wyraz, aby przewinąć film'}
            </p>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {contentTab === 'bible' && (
            <div className="flex items-center gap-1 p-1 bg-[var(--surface-muted)] rounded-md">
              {TRANSLATION_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  title={opt.fullName}
                  onClick={() => onTranslationChange(opt.code)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    translation === opt.code
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Highlight mode */}
          <div className="flex items-center gap-1 p-1 bg-[var(--surface-muted)] rounded-md">
            <button
              type="button"
              onClick={() => setHighlightMode('letter')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                highlightMode === 'letter'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              Litera po literze
            </button>
            <button
              type="button"
              onClick={() => setHighlightMode('word')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                highlightMode === 'word'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              Wyraz po wyrazie
            </button>
          </div>

          {/* Font size */}
          <div className="flex items-center border border-[var(--line)] rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => setFontScale((s) => Math.max(0.85, Number((s - 0.1).toFixed(2))))}
              aria-label="Zmniejsz czcionkę"
              className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFontScale((s) => Math.min(1.45, Number((s + 0.1).toFixed(2))))}
              aria-label="Powiększ czcionkę"
              className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer border-l border-[var(--line)]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {contentTab === 'transcript' && transcriptAvailable && (
            <button
              type="button"
              onClick={() => void handleCopyFullTranscript()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedTranscript ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Skopiowano
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Kopiuj tekst
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: FULL VERBATIM TRANSCRIPT + COMMENTARY */}
      {contentTab === 'transcript' && (
        <div className="py-8 max-w-[74ch]">
          {!activeVideoId ? (
            <div className="border border-[var(--line)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-secondary)]">
              Najpierw poczekaj na załadowanie nagrania YouTube powyżej, aby pobrać jego pełną
              transkrypcję wraz z komentarzem.
            </div>
          ) : transcriptLoading ? (
            <div className="border border-[var(--line)] bg-[var(--surface)] p-8 space-y-4">
              <div className="flex items-center gap-3 text-[var(--ink)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)] shrink-0" />
                <span className="font-display text-lg font-medium">
                  Przygotowuję pełną transkrypcję z nagrania YouTube…
                </span>
              </div>
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                Spisuję słowo w słowo całą wypowiedź o. Adama Szustaka OP — wstęp, czytany
                fragment Biblii oraz pełny komentarz wraz ze znacznikami czasu. Przy pierwszym
                otwarciu tego odcinka trwa to zwykle 15–35 sekund, a potem tekst zapisuje się
                na stałe i ładuje natychmiast.
              </p>
            </div>
          ) : !transcriptAvailable ? (
            <div className="border border-[var(--line)] bg-[var(--surface)] p-8 space-y-4">
              <div className="space-y-2">
                <h3 className="font-display text-xl font-semibold text-[var(--ink)]">
                  Nie udało się wczytać transkrypcji tego nagrania
                </h3>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  {transcriptError ||
                    'Automatyczne przygotowanie transkrypcji dla tego odcinka zostało przerwane lub nagranie nie udostępnia jeszcze ścieżki dźwiękowej.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onGenerateTranscript}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] rounded-md transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Spróbuj ponownie
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden shadow-xs">
              {/* Jednolity nagłówek bloku transkrypcji z szybką nawigacją */}
              <div className="px-5 py-3.5 bg-[var(--surface-muted)]/60 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--ink-muted)]">
                  <span>
                    Źródło:{' '}
                    {transcriptSource === 'youtube_captions_ai_v2'
                      ? 'napisy YouTube (korekta AI v2)'
                      : transcriptSource === 'youtube_captions_ai'
                        ? 'napisy YouTube (korekta AI)'
                        : transcriptSource === 'youtube_captions_clean'
                          ? 'napisy YouTube (oczyszczone)'
                          : transcriptSource === 'youtube_captions'
                            ? 'napisy YouTube'
                            : transcriptSource === 'gemini_summary'
                              ? 'szczegółowy zapis chronologiczny nagrania'
                              : 'pełna transkrypcja audio nagrania YouTube'}
                  </span>
                  {classifiedTranscript.chapterIndices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        document
                          .getElementById('transcript-section-chapter')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 text-[11px] font-semibold text-[var(--ink)] hover:opacity-90 cursor-pointer"
                    >
                      <BookOpen className="w-3 h-3 text-[var(--accent)]" />
                      <span>Tekst rozdziału</span>
                      <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {formatTimestamp(processedSegments[classifiedTranscript.chapterIndices[0]].start)}
                      </span>
                    </button>
                  )}
                  {classifiedTranscript.commentaryIndices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        document
                          .getElementById('transcript-section-commentary')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-600/35 dark:border-emerald-400/35 bg-[var(--surface)] text-[11px] font-semibold text-[var(--ink)] hover:opacity-90 cursor-pointer"
                    >
                      <MessageSquareText className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                      <span>Komentarz</span>
                      <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {formatTimestamp(processedSegments[classifiedTranscript.commentaryIndices[0]].start)}
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-4 shrink-0 text-xs text-[var(--ink-muted)]">
                  {transcriptSource === 'gemini_summary' && (
                    <button
                      type="button"
                      onClick={() => setContentTab('bible')}
                      className="text-[var(--accent)] font-medium hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Otwórz pełny tekst Biblii
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSeekToSeconds(0)}
                    className="inline-flex items-center gap-1 hover:text-[var(--ink)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Od początku filmu
                  </button>
                </div>
              </div>

              {/* Opcjonalny kompaktowy pasek WSTĘPU */}
              {classifiedTranscript.wstepIndices.length > 0 && (
                <div className="px-5 sm:px-6 py-4 border-b border-[var(--line)] bg-[var(--surface-muted)]/25 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--surface-muted)] border border-[var(--line)] text-[var(--ink-muted)]">
                      Wstęp
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--ink-muted)]">
                      {formatTimestamp(processedSegments[classifiedTranscript.wstepIndices[0]].start)}
                      {' – '}
                      {formatTimestamp(
                        processedSegments[
                          classifiedTranscript.wstepIndices[
                            classifiedTranscript.wstepIndices.length - 1
                          ]
                        ].end
                      )}
                    </span>
                  </div>
                  <div
                    className="font-reading leading-[1.75] space-y-2 text-[var(--ink-secondary)]"
                    style={{ fontSize: `${fontScale * 0.96}rem` }}
                  >
                    {classifiedTranscript.wstepIndices.map((sIdx) => {
                      const seg = processedSegments[sIdx];
                      const words = transcriptWordsBySeg[sIdx] || [];
                      const isCurrentSeg = sIdx === activeTranscriptSegIdx;
                      return (
                        <p
                          key={`wstep-${seg.start}-${sIdx}`}
                          className={`rounded-lg px-2 py-1 -mx-2 transition-colors duration-150 ${
                            isCurrentSeg ? 'bg-[var(--accent-soft)]/50 text-[var(--ink)]' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSeekToSeconds(seg.start)}
                            title="Przejdź do tego momentu w filmie"
                            className="font-sans text-[11px] font-medium tabular-nums text-[var(--accent)] hover:underline mr-2 select-none cursor-pointer"
                          >
                            {formatTimestamp(seg.start)}
                          </button>
                          {words.map((w) => {
                            let status: 'unread' | 'current' | 'read' = 'unread';
                            if (activeTranscriptState.wordIndex >= 0) {
                              if (w.globalIndex < activeTranscriptState.wordIndex) {
                                status = 'read';
                              } else if (w.globalIndex === activeTranscriptState.wordIndex) {
                                status = 'current';
                              }
                            }
                            const isCurrent = status === 'current';
                            return (
                              <span
                                key={w.globalIndex}
                                ref={isCurrent ? activeTranscriptRef : undefined}
                              >
                                <HighlightedWord
                                  text={w.text}
                                  status={status}
                                  letterProgress={
                                    isCurrent ? activeTranscriptState.letterProgress : 0
                                  }
                                  mode={highlightMode}
                                  onClick={() => onSeekToSeconds(w.start)}
                                />{' '}
                              </span>
                            );
                          })}
                        </p>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* CZĘŚĆ 1 (wewnątrz jednego bloku): TEKST ROZDZIAŁU BIBLII */}
              <div
                id="transcript-section-chapter"
                className="border-l-4 border-[var(--accent)] bg-[var(--accent-soft)]/18 px-5 sm:px-6 py-5 space-y-4 scroll-mt-24"
              >
                <div className="pb-3 border-b border-[var(--accent)]/20 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[var(--accent)] text-white dark:text-[#11100E] flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        Tekst rozdziału Biblii
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[var(--ink)] leading-snug">
                        {bookName} · Rozdział {chapter}
                      </h3>
                    </div>
                  </div>
                  {classifiedTranscript.chapterIndices.length > 0 && (
                    <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[var(--ink-muted)]">
                      {formatTimestamp(
                        processedSegments[classifiedTranscript.chapterIndices[0]].start
                      )}{' '}
                      –{' '}
                      {formatTimestamp(
                        processedSegments[
                          classifiedTranscript.chapterIndices[
                            classifiedTranscript.chapterIndices.length - 1
                          ]
                        ].end
                      )}
                    </span>
                  )}
                </div>

                {classifiedTranscript.chapterIndices.length > 0 ? (
                  <div
                    className="font-reading leading-[1.85] space-y-3 text-[var(--ink)]"
                    style={{ fontSize: `${fontScale * 1.08}rem` }}
                  >
                    {classifiedTranscript.chapterIndices.map((sIdx) => {
                      const seg = processedSegments[sIdx];
                      const words = transcriptWordsBySeg[sIdx] || [];
                      const isCurrentSeg = sIdx === activeTranscriptSegIdx;
                      return (
                        <p
                          key={`chapter-${seg.start}-${sIdx}`}
                          className={`rounded-lg px-2.5 py-1.5 -mx-2.5 transition-colors duration-150 ${
                            isCurrentSeg ? 'bg-[var(--accent-soft)]' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSeekToSeconds(seg.start)}
                            title="Przejdź do tego momentu w filmie"
                            className="font-sans text-[11px] font-medium tabular-nums text-[var(--accent)] hover:underline mr-2.5 select-none cursor-pointer"
                          >
                            {formatTimestamp(seg.start)}
                          </button>
                          {words.map((w) => {
                            let status: 'unread' | 'current' | 'read' = 'unread';
                            if (activeTranscriptState.wordIndex >= 0) {
                              if (w.globalIndex < activeTranscriptState.wordIndex) {
                                status = 'read';
                              } else if (w.globalIndex === activeTranscriptState.wordIndex) {
                                status = 'current';
                              }
                            }
                            const isCurrent = status === 'current';
                            return (
                              <span
                                key={w.globalIndex}
                                ref={isCurrent ? activeTranscriptRef : undefined}
                              >
                                <HighlightedWord
                                  text={w.text}
                                  status={status}
                                  letterProgress={
                                    isCurrent ? activeTranscriptState.letterProgress : 0
                                  }
                                  mode={highlightMode}
                                  onClick={() => onSeekToSeconds(w.start)}
                                />{' '}
                              </span>
                            );
                          })}
                        </p>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed flex flex-wrap items-center justify-between gap-3">
                    <span>
                      To nagranie jest materiałem uzupełniającym / komentarzem bez pełnej lektury rozdziału.
                    </span>
                    <button
                      type="button"
                      onClick={() => setContentTab('bible')}
                      className="px-3 py-1.5 rounded-lg border border-[var(--accent)] bg-[var(--surface)] text-xs font-semibold text-[var(--accent)] hover:opacity-90 cursor-pointer"
                    >
                      Otwórz tekst {bookName} {chapter}
                    </button>
                  </div>
                )}
              </div>

              {/* Wewnętrzny separator w jednym bloku */}
              <div className="border-t-2 border-dashed border-[var(--line)]" />

              {/* CZĘŚĆ 2 (wewnątrz tego samego bloku): KOMENTARZ */}
              <div
                id="transcript-section-commentary"
                className="border-l-4 border-emerald-600/60 dark:border-emerald-400/50 bg-[var(--surface)] px-5 sm:px-6 py-5 space-y-4 scroll-mt-24"
              >
                <div className="pb-3 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-emerald-600/12 dark:bg-emerald-400/15 border border-emerald-600/25 dark:border-emerald-400/25 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <MessageSquareText className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Komentarz
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[var(--ink)] leading-snug">
                        Komentarz o. Adama Szustaka OP
                      </h3>
                    </div>
                  </div>
                  {classifiedTranscript.commentaryIndices.length > 0 && (
                    <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-lg bg-[var(--surface-muted)] border border-[var(--line)] text-[var(--ink-muted)]">
                      {formatTimestamp(
                        processedSegments[classifiedTranscript.commentaryIndices[0]].start
                      )}{' '}
                      –{' '}
                      {formatTimestamp(
                        processedSegments[
                          classifiedTranscript.commentaryIndices[
                            classifiedTranscript.commentaryIndices.length - 1
                          ]
                        ].end
                      )}
                    </span>
                  )}
                </div>

                {classifiedTranscript.commentaryIndices.length > 0 ? (
                  <div
                    className="font-reading leading-[1.85] space-y-3 text-[var(--ink)]"
                    style={{ fontSize: `${fontScale * 1.06}rem` }}
                  >
                    {classifiedTranscript.commentaryIndices.map((sIdx) => {
                      const seg = processedSegments[sIdx];
                      const words = transcriptWordsBySeg[sIdx] || [];
                      const isCurrentSeg = sIdx === activeTranscriptSegIdx;
                      return (
                        <p
                          key={`commentary-${seg.start}-${sIdx}`}
                          className={`rounded-lg px-2.5 py-1.5 -mx-2.5 transition-colors duration-150 ${
                            isCurrentSeg ? 'bg-[var(--accent-soft)]/50' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSeekToSeconds(seg.start)}
                            title="Przejdź do tego momentu w filmie"
                            className="font-sans text-[11px] font-medium tabular-nums text-[var(--accent)] hover:underline mr-2 select-none cursor-pointer"
                          >
                            {formatTimestamp(seg.start)}
                          </button>
                          {words.map((w) => {
                            let status: 'unread' | 'current' | 'read' = 'unread';
                            if (activeTranscriptState.wordIndex >= 0) {
                              if (w.globalIndex < activeTranscriptState.wordIndex) {
                                status = 'read';
                              } else if (w.globalIndex === activeTranscriptState.wordIndex) {
                                status = 'current';
                              }
                            }
                            const isCurrent = status === 'current';
                            return (
                              <span
                                key={w.globalIndex}
                                ref={isCurrent ? activeTranscriptRef : undefined}
                              >
                                <HighlightedWord
                                  text={w.text}
                                  status={status}
                                  letterProgress={
                                    isCurrent ? activeTranscriptState.letterProgress : 0
                                  }
                                  mode={highlightMode}
                                  onClick={() => onSeekToSeconds(w.start)}
                                />{' '}
                              </span>
                            );
                          })}
                        </p>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs sm:text-sm text-[var(--ink-muted)]">
                    W tym nagraniu transkrypcja obejmuje wyłącznie lekturę rozdziału Biblii.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BIBLE CHAPTER TEXT */}
      {contentTab === 'bible' && (
        <>
          {!isDeuterocanonical && verses.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-3 text-xs text-[var(--ink-muted)] border-b border-[var(--line)]">
              <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                <span className="whitespace-nowrap tabular-nums">
                  Postęp lektury: {Math.round((currentReadingState.globalChar / totalChars) * 100)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={1000}
                  value={Math.round((currentReadingState.globalChar / totalChars) * 1000)}
                  onChange={(e) => {
                    const frac = Number(e.target.value) / 1000;
                    setManualReadingFraction(frac);
                    if (playerState.duration > 0) {
                      const readingDuration = Math.max(
                        30,
                        playerState.duration - introOffsetSec - 15
                      );
                      onSeekToSeconds(introOffsetSec + frac * readingDuration);
                    }
                  }}
                  aria-label="Przesuń podświetlenie tekstu"
                  className="flex-1 max-w-xs accent-[#ca8a04] cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-3">
                {!currentReadingState.isAligned && (
                  <label className="inline-flex items-center gap-2 whitespace-nowrap">
                    <span>Początek czytania (s):</span>
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={introOffsetSec}
                      onChange={(e) =>
                        setIntroOffsetSec(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-16 px-2 py-1 text-xs border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] tabular-nums"
                    />
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setManualReadingFraction(0);
                    onSeekToSeconds(0);
                  }}
                  className="inline-flex items-center gap-1 hover:text-[var(--ink)] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Od początku
                </button>
              </div>
            </div>
          )}

          <div className="py-8 max-w-[70ch]">
            {isDeuterocanonical ? (
              <div className="border border-[var(--line)] bg-[var(--surface)] p-6 space-y-2">
                <p className="font-display text-lg font-medium text-[var(--ink)]">
                  Księga deuterokanoniczna
                </p>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                  Darmowe publiczne źródło tekstu (UBG / BW / BG) nie zawiera pełnego tekstu
                  księgi <strong>{bookName}</strong>. Przełącz się na zakładkę{' '}
                  <strong>Cała transkrypcja i komentarz</strong>, aby przeczytać pełne nagranie
                  o. Adama Szustaka OP słowo w słowo.
                </p>
              </div>
            ) : isLoading ? (
              <div className="space-y-4 animate-pulse">
                {[95, 88, 92, 76, 90, 84].map((w, i) => (
                  <div
                    key={i}
                    className="h-4 bg-[var(--surface-muted)] rounded"
                    style={{ width: `${w}%` }}
                  />
                ))}
              </div>
            ) : error ? (
              <div className="border border-[var(--line)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-secondary)]">
                {error}
              </div>
            ) : (
              <div
                className="font-reading text-[var(--ink)] leading-[1.9] space-y-4"
                style={{ fontSize: `${fontScale * 1.125}rem` }}
              >
                {verses.map((v) => {
                  const vWords = wordsByVerse.get(v.verse) || [];
                  const verseHasActive = vWords.some(
                    (w) => w.wordIndex === currentReadingState.wordIndex
                  );
                  return (
                    <p
                      key={v.verse}
                      className={`transition-colors duration-150 ${
                        verseHasActive ? 'text-[var(--ink)]' : ''
                      }`}
                    >
                      <sup className="font-sans text-[11px] font-semibold tabular-nums text-[var(--accent)] mr-2 select-none">
                        {v.verse}
                      </sup>
                      {vWords.map((word) => {
                        let status: 'unread' | 'current' | 'read' = 'unread';
                        if (currentReadingState.wordIndex >= 0) {
                          if (word.wordIndex < currentReadingState.wordIndex) {
                            status = 'read';
                          } else if (word.wordIndex === currentReadingState.wordIndex) {
                            status = 'current';
                          }
                        }
                        const isCurrent = status === 'current';
                        return (
                          <span
                            key={word.wordIndex}
                            ref={isCurrent ? activeWordRef : undefined}
                          >
                            <HighlightedWord
                              text={word.text}
                              status={status}
                              letterProgress={
                                isCurrent ? currentReadingState.letterProgress : 0
                              }
                              mode={highlightMode}
                              onClick={() => handleWordClick(word)}
                            />{' '}
                          </span>
                        );
                      })}
                    </p>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
