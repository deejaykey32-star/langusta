import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { BOOKS_BY_ID, PLAN_SECTIONS } from '../data/bibleBooks';
import { getCuratedRelatedVideos, VERIFIED_READING_VIDEOS } from '../data/relatedSeries';
import type { ChapterRef } from '../data/readingPlans';
import type { TranslationCode } from '../hooks/useReadingStore';
import {
  SyncedYouTubePlayer,
  type PlayerTimeSnapshot,
  type SyncedYouTubePlayerHandle,
} from './SyncedYouTubePlayer';
import {
  KaraokeBibleText,
  type BibleVerse,
  type TranscriptSegment,
} from './KaraokeBibleText';

interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  durationSeconds: number;
  thumbnail: string;
}

interface ActiveMedia {
  videoId: string;
  title: string;
  subtitle: string;
  kind: string;
  searchUrl: string;
}

export interface PreferredVideoSelection {
  videoId: string;
  title: string;
  series: string;
  kind: string;
  subtitle?: string;
}

interface ChannelFeedVideo {
  videoId: string;
  title: string;
  series: string;
  kind: string;
  description: string;
  liturgicalDate?: string | null;
  publishedAt?: string | null;
  thumbnail?: string;
  referenceLabel?: string;
}

function formatTimeSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface ChapterReaderProps {
  bookId: string;
  chapter: number;
  isRead: boolean;
  noteText: string;
  translation: TranslationCode;
  orderedChapters: ChapterRef[];
  preferredVideo?: PreferredVideoSelection | null;
  onClearPreferredVideo?: () => void;
  onToggleRead: (bookId: string, chapter: number) => void;
  onSaveNote: (bookId: string, chapter: number, noteText: string) => Promise<boolean>;
  onTranslationChange: (code: TranslationCode) => void;
  onSelectChapter: (bookId: string, chapter: number) => void;
  onBackToPlan: () => void;
}

export function ChapterReader({
  bookId,
  chapter,
  isRead,
  noteText,
  translation,
  orderedChapters,
  preferredVideo = null,
  onClearPreferredVideo,
  onToggleRead,
  onSaveNote,
  onTranslationChange,
  onSelectChapter,
  onBackToPlan,
}: ChapterReaderProps) {
  const book = BOOKS_BY_ID[bookId] || BOOKS_BY_ID['mt'];
  const sectionMeta = PLAN_SECTIONS.find((s) => s.id === book.section);
  const playerRef = useRef<SyncedYouTubePlayerHandle | null>(null);
  const playerSectionRef = useRef<HTMLDivElement | null>(null);
  const lastPostMsgRef = useRef<number>(0);

  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [bibleLoading, setBibleLoading] = useState(false);
  const [bibleError, setBibleError] = useState<string | null>(null);

  const [primaryVideo, setPrimaryVideo] = useState<YouTubeVideoItem | null>(null);
  const [discoveredRelated, setDiscoveredRelated] = useState<YouTubeVideoItem[]>([]);
  const [channelFeedVideos, setChannelFeedVideos] = useState<ChannelFeedVideo[]>([]);
  const [isSyncingFeed, setIsSyncingFeed] = useState(false);
  const [youtubeSearchUrl, setYoutubeSearchUrl] = useState<string>('');
  const [videoLoading, setVideoLoading] = useState(false);
  const [resolvingCardIdx, setResolvingCardIdx] = useState<number | null>(null);

  const [activeMedia, setActiveMedia] = useState<ActiveMedia | null>(null);

  const [playerState, setPlayerState] = useState<PlayerTimeSnapshot>({
    currentTime: 0,
    duration: 0,
    isPlaying: false,
    playbackRate: 1,
  });
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);
  const [isPlayerOutOfView, setIsPlayerOutOfView] = useState(false);

  const playerStateRef = useRef(playerState);
  playerStateRef.current = playerState;

  // Track if playback ever started for the active video
  useEffect(() => {
    setHasStartedPlayback(false);
  }, [activeMedia?.videoId]);

  useEffect(() => {
    if (playerState.isPlaying || playerState.currentTime > 0.3) {
      setHasStartedPlayback(true);
    }
  }, [playerState.isPlaying, playerState.currentTime]);

  // Observe whether player scrolled out of viewport
  useEffect(() => {
    const el = playerSectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsPlayerOutOfView(!entry.isIntersecting);
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeMedia?.videoId]);

  // Space bar toggles play/pause when not typing in an input/control
  useEffect(() => {
    if (!activeMedia) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'BUTTON' ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      if (playerStateRef.current.isPlaying) {
        playerRef.current?.pause();
      } else {
        playerRef.current?.play();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMedia]);

  // Two-way postMessage bridge with parent portal (widokinaraj.pl) for floating pause control
  useEffect(() => {
    const isActive = Boolean(activeMedia && (hasStartedPlayback || playerState.isPlaying));
    const now = Date.now();
    const forceSend = lastPostMsgRef.current === 0 || !isActive;
    if (!forceSend && now - lastPostMsgRef.current < 350) return;
    lastPostMsgRef.current = now;
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          {
            type: 'LANGUSTA_PLAYBACK_STATE',
            active: isActive,
            isPlaying: playerState.isPlaying,
            currentTime: playerState.currentTime,
            duration: playerState.duration,
            title: activeMedia?.title || '',
            chapterLabel: `${book.abbr} ${chapter}`,
          },
          '*'
        );
      }
    } catch {
      // ignore cross-origin issues
    }
  }, [
    activeMedia,
    book.abbr,
    chapter,
    hasStartedPlayback,
    playerState.currentTime,
    playerState.duration,
    playerState.isPlaying,
  ]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || data.type !== 'DROGA365_PLAYBACK_COMMAND') return;
      if (data.command === 'pause') playerRef.current?.pause();
      else if (data.command === 'play') playerRef.current?.play();
      else if (data.command === 'toggle') {
        if (playerStateRef.current.isPlaying) playerRef.current?.pause();
        else playerRef.current?.play();
      } else if (data.command === 'seek_delta' && typeof data.delta === 'number') {
        playerRef.current?.seekTo(playerStateRef.current.currentTime + data.delta);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Reset parent playback bar when leaving reader
  useEffect(() => {
    return () => {
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(
            { type: 'LANGUSTA_PLAYBACK_STATE', active: false, isPlaying: false, currentTime: 0, duration: 0, title: '', chapterLabel: '' },
            '*'
          );
        }
      } catch {
        // ignore
      }
    };
  }, []);

  const [noteDraft, setNoteDraft] = useState(noteText);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteSavedNotice, setNoteSavedNotice] = useState(false);

  useEffect(() => {
    setNoteDraft(noteText);
    setNoteSavedNotice(false);
  }, [bookId, chapter, noteText]);

  const handleSaveChapterNote = async () => {
    setNoteSaving(true);
    try {
      const ok = await onSaveNote(bookId, chapter, noteDraft);
      if (ok) {
        setNoteSavedNotice(true);
        setTimeout(() => setNoteSavedNotice(false), 2500);
      }
    } finally {
      setNoteSaving(false);
    }
  };

  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [transcriptAvailable, setTranscriptAvailable] = useState(false);
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [transcriptError, setTranscriptError] = useState<string | null>(null);
  const [transcriptSource, setTranscriptSource] = useState<
    | 'youtube_captions'
    | 'youtube_captions_clean'
    | 'youtube_captions_ai'
    | 'youtube_captions_ai_v2'
    | 'gemini_video'
    | 'gemini_summary'
    | null
  >(null);

  const curatedSeries = useMemo(
    () => getCuratedRelatedVideos(book.id, book.name, chapter),
    [book.id, book.name, chapter]
  );

  // Prev/Next navigation in the exact 13-stage sequence
  const currentIdx = useMemo(
    () => orderedChapters.findIndex((c) => c.bookId === book.id && c.chapter === chapter),
    [orderedChapters, book.id, chapter]
  );
  const prevChapter = currentIdx > 0 ? orderedChapters[currentIdx - 1] : null;
  const nextChapter =
    currentIdx >= 0 && currentIdx < orderedChapters.length - 1
      ? orderedChapters[currentIdx + 1]
      : null;

  // 1. Fetch Polish Bible chapter text
  useEffect(() => {
    let cancelled = false;
    setPlayerState({ currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1 });

    if (book.isDeuterocanonical || !book.bollsBookNr) {
      setVerses([]);
      setBibleError(null);
      setBibleLoading(false);
      return;
    }

    async function loadChapterText() {
      setBibleLoading(true);
      setBibleError(null);
      try {
        const resp = await fetch(`/api/bible/${translation}/${book.bollsBookNr}/${chapter}`);
        const data = await resp.json();
        if (cancelled) return;
        if (!resp.ok || !Array.isArray(data.verses)) {
          setVerses([]);
          setBibleError(data.error || 'Nie udało się załadować tekstu tego rozdziału.');
        } else {
          setVerses(data.verses);
        }
      } catch {
        if (!cancelled) {
          setVerses([]);
          setBibleError('Błąd połączenia podczas pobierania tekstu biblijnego.');
        }
      } finally {
        if (!cancelled) setBibleLoading(false);
      }
    }

    void loadChapterText();
    return () => {
      cancelled = true;
    };
  }, [book.bollsBookNr, book.isDeuterocanonical, chapter, translation]);

  // 2. Discover exact Langusta na Palmie YouTube episode for this chapter
  useEffect(() => {
    let cancelled = false;
    const key = `${book.id}_${chapter}`;
    const verifiedId = VERIFIED_READING_VIDEOS[key] || '';

    const fallbackSearchUrl = `https://www.youtube.com/@Langustanapalmie/search?query=${encodeURIComponent(
      `${book.searchName} ${String(chapter).padStart(2, '0')}`
    )}`;
    setYoutubeSearchUrl(fallbackSearchUrl);

    if (preferredVideo?.videoId) {
      setActiveMedia({
        videoId: preferredVideo.videoId,
        title: preferredVideo.title,
        subtitle: preferredVideo.subtitle || `${preferredVideo.series} · Langusta na palmie`,
        kind: preferredVideo.kind || 'Komentarz codzienny',
        searchUrl: fallbackSearchUrl,
      });
    } else if (verifiedId) {
      setActiveMedia({
        videoId: verifiedId,
        title: `${book.name} || Rozdział ${String(chapter).padStart(2, '0')}`,
        subtitle: 'Langusta na palmie · Czytamy całe Pismo Święte',
        kind: 'Lektura rozdziału',
        searchUrl: fallbackSearchUrl,
      });
    } else {
      setActiveMedia(null);
    }

    async function discoverVideo() {
      setVideoLoading(true);
      try {
        const qs = new URLSearchParams({
          bookId: book.id,
          bookName: book.searchName,
          bookAbbr: book.abbr,
          chapter: String(chapter),
        });
        if (verifiedId) qs.set('preferredVideoId', verifiedId);

        const resp = await fetch(`/api/youtube/chapter?${qs.toString()}`);
        if (!resp.ok) return;
        const data = await resp.json();
        if (cancelled) return;

        if (data.searchUrl) setYoutubeSearchUrl(data.searchUrl);
        if (data.primary) {
          setPrimaryVideo(data.primary);
          if (!preferredVideo?.videoId) {
            setActiveMedia({
              videoId: data.primary.videoId,
              title: data.primary.title,
              subtitle: `${data.primary.channel}${data.primary.duration ? ` · ${data.primary.duration}` : ''}`,
              kind: 'Lektura rozdziału',
              searchUrl: data.searchUrl || fallbackSearchUrl,
            });
          }
        } else {
          setPrimaryVideo(null);
        }
        setDiscoveredRelated(Array.isArray(data.related) ? data.related : []);
        setChannelFeedVideos(Array.isArray(data.channelFeedVideos) ? data.channelFeedVideos : []);
      } catch {
        // graceful fallback to search link
      } finally {
        if (!cancelled) setVideoLoading(false);
      }
    }

    void discoverVideo();
    return () => {
      cancelled = true;
    };
  }, [book.id, book.name, book.searchName, chapter, preferredVideo?.videoId]);

  const handleRefreshYouTubeFeed = useCallback(async () => {
    setIsSyncingFeed(true);
    try {
      await fetch('/api/youtube/sync-channel?force=1', { method: 'POST' });
      const qs = new URLSearchParams({
        bookId: book.id,
        bookName: book.searchName,
        bookAbbr: book.abbr,
        chapter: String(chapter),
      });
      const resp = await fetch(`/api/youtube/chapter?${qs.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.channelFeedVideos)) {
          setChannelFeedVideos(data.channelFeedVideos);
        }
      }
    } catch {
      // ignore
    } finally {
      setIsSyncingFeed(false);
    }
  }, [book.id, book.searchName, book.abbr, chapter]);

  // 3. Automatically load cached transcript or generate full verbatim transcript for EVERY opened video
  useEffect(() => {
    const vid = activeMedia?.videoId;
    if (!vid) {
      setTranscriptSegments([]);
      setTranscriptAvailable(false);
      setTranscriptLoading(false);
      setTranscriptError(null);
      setTranscriptSource(null);
      return;
    }

    let cancelled = false;
    setTranscriptError(null);
    setTranscriptAvailable(false);
    setTranscriptSegments([]);
    setTranscriptSource(null);
    setTranscriptLoading(true);

    async function loadOrGenerateTranscript() {
      let staticFallback: {
        segments: TranscriptSegment[];
        source:
          | 'youtube_captions'
          | 'youtube_captions_clean'
          | 'youtube_captions_ai'
          | 'youtube_captions_ai_v2'
          | 'gemini_video'
          | 'gemini_summary';
      } | null = null;

      try {
        // 1. Check static pre-bundled transcript; short-circuit ONLY for full Gemini transcripts
        try {
          const staticResp = await fetch(`/transcripts/${vid}.json`);
          if (staticResp.ok) {
            const ct = staticResp.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
              const staticData = await staticResp.json();
              if (cancelled) return;
              if (
                staticData.available &&
                Array.isArray(staticData.segments) &&
                staticData.segments.length > 0
              ) {
                const src = staticData.source || 'youtube_captions';
                if (src === 'gemini_video') {
                  setTranscriptAvailable(true);
                  setTranscriptSegments(staticData.segments);
                  setTranscriptSource(src);
                  setTranscriptLoading(false);
                  return;
                }
                staticFallback = {
                  segments: staticData.segments,
                  source: src,
                };
              }
            }
          }
        } catch {
          // continue to API
        }

        // 2. Cloudflare D1 cache + automatic Polish YouTube captions + AI v2 proofreading + section tagging
        const contextName =
          activeMedia?.kind === 'Lektura rozdziału'
            ? book.name
            : activeMedia?.title || book.name;
        const trQs = new URLSearchParams({
          bookName: contextName,
          chapter: String(chapter),
        });
        if (activeMedia?.kind === 'Lektura rozdziału' && book.bollsBookNr) {
          trQs.set('bookNr', String(book.bollsBookNr));
        }

        try {
          const checkResp = await fetch(`/api/youtube/transcript/${vid}?${trQs.toString()}`);
          if (checkResp.ok) {
            const checkData = await checkResp.json();
            if (cancelled) return;
            if (
              checkData.available &&
              Array.isArray(checkData.segments) &&
              checkData.segments.length > 0
            ) {
              setTranscriptAvailable(true);
              setTranscriptSegments(checkData.segments);
              setTranscriptSource(checkData.source || 'youtube_captions');
              setTranscriptLoading(false);
              return;
            }
          }
        } catch {
          // fall back to static file if available
        }

        // 3. Offline / rate-limit fallback to static JSON (still cleaned & divided on frontend)
        if (staticFallback && !cancelled) {
          setTranscriptAvailable(true);
          setTranscriptSegments(staticFallback.segments);
          setTranscriptSource(staticFallback.source);
          setTranscriptLoading(false);
          return;
        }

        if (!cancelled) {
          setTranscriptError(
            'To nagranie nie udostępnia jeszcze napisów na YouTube.'
          );
        }
      } catch {
        if (!cancelled) {
          setTranscriptError(
            'Nie udało się pobrać transkrypcji dla tego nagrania.'
          );
        }
      } finally {
        if (!cancelled) setTranscriptLoading(false);
      }
    }

    void loadOrGenerateTranscript();
    return () => {
      cancelled = true;
    };
  }, [activeMedia?.videoId, activeMedia?.title, activeMedia?.kind, book.name, book.bollsBookNr, chapter]);

  const handleGenerateTranscript = useCallback(async () => {
    const vid = activeMedia?.videoId;
    if (!vid || transcriptLoading) return;

    setTranscriptLoading(true);
    setTranscriptError(null);
    try {
      const resp = await fetch(`/api/youtube/transcript/${vid}/generate`, {
        method: 'POST',
      });
      const data = await resp.json();
      if (!resp.ok || !data.available || !Array.isArray(data.segments)) {
        setTranscriptError(
          data?.error || 'Nie udało się utworzyć pełnej transkrypcji dla tego nagrania.'
        );
        return;
      }
      setTranscriptSegments(data.segments);
      setTranscriptAvailable(true);
      setTranscriptSource(data.source || 'gemini_video');
    } catch {
      setTranscriptError(
        'Błąd połączenia podczas tworzenia transkrypcji. Spróbuj ponownie.'
      );
    } finally {
      setTranscriptLoading(false);
    }
  }, [activeMedia?.videoId, transcriptLoading]);

  const handlePlayCurated = useCallback(
    async (index: number) => {
      const item = curatedSeries[index];
      if (!item) return;

      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(item.searchQuery)}`;

      if (item.videoId) {
        setPlayerState({ currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1 });
        setActiveMedia({
          videoId: item.videoId,
          title: item.title,
          subtitle: `${item.series} · Langusta na palmie${item.duration ? ` · ${item.duration}` : ''}`,
          kind: item.kind,
          searchUrl,
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      setResolvingCardIdx(index);
      try {
        const excludeId = primaryVideo?.videoId || VERIFIED_READING_VIDEOS[`${book.id}_${chapter}`] || '';
        const qs = new URLSearchParams({
          q: item.searchQuery,
          excludeChapterReadings: '1',
        });
        if (excludeId) qs.set('excludeVideoId', excludeId);
        const resp = await fetch(`/api/youtube/search?${qs.toString()}`);
        const data = await resp.json();
        const top = Array.isArray(data.videos) ? data.videos[0] : null;
        if (top?.videoId) {
          setPlayerState({ currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1 });
          setActiveMedia({
            videoId: top.videoId,
            title: top.title || item.title,
            subtitle: `${item.series} · ${top.channel || 'Langusta na palmie'}`,
            kind: item.kind,
            searchUrl: data.searchUrl || searchUrl,
          });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } finally {
        setResolvingCardIdx(null);
      }
    },
    [book.id, chapter, curatedSeries, primaryVideo?.videoId]
  );

  const primaryVideoIdFallback =
    primaryVideo?.videoId || VERIFIED_READING_VIDEOS[`${book.id}_${chapter}`] || '';

  const combinedCuratedSeries = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      videoId: string;
      title: string;
      series: string;
      kind: string;
      description: string;
      duration?: string;
      thumbnail?: string;
      liturgicalDate?: string | null;
      referenceLabel?: string;
      searchQuery: string;
    }> = [];
    for (const fv of channelFeedVideos) {
      if (!fv.videoId || fv.videoId === primaryVideoIdFallback || seen.has(fv.videoId)) continue;
      seen.add(fv.videoId);
      list.push({
        videoId: fv.videoId,
        title: fv.title,
        series: fv.series,
        kind: fv.kind,
        description: fv.description,
        liturgicalDate: fv.liturgicalDate ?? null,
        referenceLabel: fv.referenceLabel,
        thumbnail: fv.thumbnail || `https://i.ytimg.com/vi/${fv.videoId}/hqdefault.jpg`,
        searchQuery: `Langusta na Palmie ${fv.title}`,
      });
    }
    for (const cs of curatedSeries) {
      if (!cs.videoId || cs.videoId === primaryVideoIdFallback || seen.has(cs.videoId)) continue;
      seen.add(cs.videoId);
      list.push(cs);
    }
    return list;
  }, [channelFeedVideos, curatedSeries, primaryVideoIdFallback]);

  const curatedVideoIds = useMemo(
    () => new Set(combinedCuratedSeries.map((c) => c.videoId)),
    [combinedCuratedSeries]
  );

  const uniqueDiscoveredRelated = useMemo(
    () =>
      discoveredRelated.filter(
        (v) =>
          v.videoId !== primaryVideoIdFallback &&
          !curatedVideoIds.has(v.videoId)
      ),
    [curatedVideoIds, discoveredRelated, primaryVideoIdFallback]
  );

  const handleSeekToSeconds = useCallback((seconds: number) => {
    playerRef.current?.seekTo(seconds);
  }, []);

  const showFloatingBar = Boolean(activeMedia && (hasStartedPlayback || isPlayerOutOfView));
  const progressPct =
    playerState.duration > 0
      ? Math.min(100, Math.max(0, (playerState.currentTime / playerState.duration) * 100))
      : 0;

  return (
    <article className="space-y-8 pb-24">
      {/* Reader Header */}
      <div className="flex flex-wrap items-end justify-between gap-6 pb-6 border-b border-[var(--line)]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
            <button
              type="button"
              onClick={onBackToPlan}
              className="hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              Plan czytania
            </button>
            <span aria-hidden="true">·</span>
            <span>{sectionMeta ? `${String(sectionMeta.order).padStart(2, '0')}. ${sectionMeta.shortTitle}` : book.name}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Rozdział {chapter} z {book.chapters}</span>
          </div>

          <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-[var(--ink)] text-balance">
            {book.name} {chapter}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Quick chapter switcher */}
          <select
            aria-label="Wybierz rozdział"
            value={chapter}
            onChange={(e) => onSelectChapter(book.id, Number(e.target.value))}
            className="px-3 py-2 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] rounded-md cursor-pointer tabular-nums"
          >
            {Array.from({ length: book.chapters }, (_, i) => i + 1).map((ch) => (
              <option key={ch} value={ch}>
                Rozdział {ch}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => prevChapter && onSelectChapter(prevChapter.bookId, prevChapter.chapter)}
            disabled={!prevChapter}
            aria-label="Poprzedni rozdział"
            className="p-2 border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] disabled:opacity-35 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => nextChapter && onSelectChapter(nextChapter.bookId, nextChapter.chapter)}
            disabled={!nextChapter}
            aria-label="Następny rozdział"
            className="p-2 border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] disabled:opacity-35 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onToggleRead(book.id, chapter)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isRead
                ? 'bg-[var(--accent)] text-white dark:text-[#11100E] hover:opacity-90'
                : 'bg-[var(--ink)] text-[var(--surface)] hover:opacity-90'
            }`}
          >
            <Check className="w-4 h-4" />
            {isRead ? 'Przeczytany' : 'Oznacz jako przeczytany'}
          </button>
        </div>
      </div>

      {/* Main 2-column video + related series layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Embedded YouTube Player */}
        <div ref={playerSectionRef} className="lg:col-span-8 space-y-4 scroll-mt-20">
          {activeMedia ? (
            <>
              <SyncedYouTubePlayer
                ref={playerRef}
                videoId={activeMedia.videoId}
                title={activeMedia.title}
                onTimeUpdate={setPlayerState}
              />
              <div className="flex flex-wrap items-start justify-between gap-4 pt-1">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-[var(--accent)] font-medium">
                    {activeMedia.kind}
                  </div>
                  <h2 className="font-display text-lg font-medium text-[var(--ink)] leading-snug">
                    {activeMedia.title}
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)]">{activeMedia.subtitle}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {primaryVideoIdFallback && activeMedia.videoId !== primaryVideoIdFallback && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearPreferredVideo?.();
                        setPlayerState({ currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1 });
                        setActiveMedia({
                          videoId: primaryVideoIdFallback,
                          title:
                            primaryVideo?.title ||
                            `${book.name} || Rozdział ${String(chapter).padStart(2, '0')}`,
                          subtitle: primaryVideo
                            ? `${primaryVideo.channel}${primaryVideo.duration ? ` · ${primaryVideo.duration}` : ''}`
                            : 'Langusta na palmie · Czytamy całe Pismo Święte',
                          kind: 'Lektura rozdziału',
                          searchUrl: youtubeSearchUrl,
                        });
                      }}
                      className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Wróć do lektury rozdziału
                    </button>
                  )}
                  <a
                    href={`https://www.youtube.com/watch?v=${activeMedia.videoId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors whitespace-nowrap"
                  >
                    Otwórz na YouTube
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </>
          ) : videoLoading ? (
            <div className="w-full aspect-video bg-[var(--surface-muted)] border border-[var(--line)] flex flex-col items-center justify-center gap-3 text-[var(--ink-muted)]">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-sm">Wyszukuję nagranie o. Adama Szustaka OP dla {book.name} {chapter}…</span>
            </div>
          ) : (
            <div className="w-full aspect-video bg-[var(--surface-muted)] border border-[var(--line)] flex flex-col items-center justify-center p-8 text-center gap-4">
              <p className="font-display text-xl text-[var(--ink)]">
                Odcinek z kanału Langusta na Palmie
              </p>
              <p className="text-sm text-[var(--ink-secondary)] max-w-md">
                Nie udało się automatycznie osadzić odtwarzacza dla tego rozdziału. Otwórz bezpośrednie wyszukiwanie na kanale o. Adama Szustaka OP.
              </p>
              <a
                href={youtubeSearchUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[var(--ink)] text-[var(--surface)] rounded-md hover:opacity-90 transition-opacity"
              >
                Znajdź na YouTube
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Right: Curated Thematic Series & Additional Related Videos */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
              <h3 className="font-display text-lg font-semibold text-[var(--ink)]">
                Materiał dodatkowy i uzupełniający
              </h3>
              <button
                type="button"
                onClick={() => void handleRefreshYouTubeFeed()}
                disabled={isSyncingFeed}
                title="Sprawdź nowe materiały uzupełniające (m.in. Knotki) z kanału @Langustanapalmie"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] rounded cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncingFeed ? 'animate-spin' : ''}`} />
                <span>Nowe YT</span>
              </button>
            </div>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              Materiały dodatkowe i uzupełniające odnoszące się bezpośrednio do rozdziału{' '}
              <span className="text-[var(--ink)] font-medium">{book.abbr} {chapter}</span>{' '}
              (w tym powiązane serie i odcinki <strong>Knotki</strong>).
            </p>

            {combinedCuratedSeries.length > 0 ? (
              <div className="space-y-2.5">
                {combinedCuratedSeries.map((item, idx) => {
                  const isSelected = Boolean(item.videoId && activeMedia?.videoId === item.videoId);
                  const isKnotki = item.series.toLowerCase().includes('knotki');
                  return (
                    <button
                      key={`${item.videoId}-${idx}`}
                      type="button"
                      onClick={() => {
                        setPlayerState({ currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1 });
                        setActiveMedia({
                          videoId: item.videoId,
                          title: item.title,
                          subtitle: `${item.series} · Langusta na palmie${item.duration ? ` · ${item.duration}` : ''}`,
                          kind: item.kind,
                          searchUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
                        });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`w-full text-left p-2.5 border rounded-md transition-colors flex items-start gap-3 cursor-pointer ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : isKnotki
                          ? 'border-amber-500/45 bg-amber-500/5 hover:bg-amber-500/10'
                          : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <div className="relative w-24 aspect-video shrink-0 overflow-hidden rounded bg-[var(--surface-muted)]">
                        <img
                          src={item.thumbnail || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                          {resolvingCardIdx === idx ? (
                            <Loader2 className="w-5 h-5 text-white animate-spin" />
                          ) : (
                            <Play className="w-5 h-5 text-white fill-white/90" />
                          )}
                        </div>
                        {item.duration && (
                          <span className="absolute bottom-1 right-1 px-1 py-0.5 text-[10px] font-mono bg-black/80 text-white rounded">
                            {item.duration}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                          <span
                            className={
                              isKnotki
                                ? 'px-1.5 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 rounded'
                                : ''
                            }
                          >
                            {isKnotki ? 'Knotki' : item.kind}
                          </span>
                          {!isKnotki && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{item.series}</span>
                            </>
                          )}
                          {item.liturgicalDate && (
                            <span className="font-mono text-[10px]">
                              {item.liturgicalDate.split('-').reverse().join('.')}
                            </span>
                          )}
                          {item.referenceLabel && (
                            <span className="text-[10px] font-medium text-[var(--accent)] truncate">
                              {item.referenceLabel}
                            </span>
                          )}
                          {isSelected && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[var(--accent)] text-white dark:text-[#11100E] rounded">
                              Odtwarzane
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[var(--ink)] leading-snug line-clamp-2">
                          {item.title}
                        </div>
                        <p className="text-[11px] text-[var(--ink-secondary)] leading-snug line-clamp-2">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : uniqueDiscoveredRelated.length === 0 ? (
              <div className="border-y border-[var(--line)] py-4 text-xs text-[var(--ink-muted)] leading-relaxed">
                Brak dodatkowych nagrań odnoszących się bezpośrednio do tego rozdziału.
              </div>
            ) : null}
          </div>

          {/* Additional live-discovered videos from Langusta na Palmie */}
          {uniqueDiscoveredRelated.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--ink-secondary)]">
                Inne nagrania z kanału dla tego fragmentu
              </h4>
              <div className="space-y-2">
                {uniqueDiscoveredRelated.map((vid) => {
                  const isActive = activeMedia?.videoId === vid.videoId;
                  return (
                    <button
                      key={vid.videoId}
                      type="button"
                      onClick={() => {
                        setPlayerState({ currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1 });
                        setActiveMedia({
                          videoId: vid.videoId,
                          title: vid.title,
                          subtitle: `${vid.channel}${vid.duration ? ` · ${vid.duration}` : ''}`,
                          kind: 'Nagranie powiązane',
                          searchUrl: youtubeSearchUrl,
                        });
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`w-full flex items-center gap-3 p-2 text-left border transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <img
                        src={vid.thumbnail}
                        alt={vid.title}
                        referrerPolicy="no-referrer"
                        className="w-20 aspect-video object-cover shrink-0 bg-[var(--surface-muted)]"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-medium text-[var(--ink)] line-clamp-2 leading-snug">
                          {vid.title}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)] tabular-nums truncate">
                          {vid.channel}{vid.duration ? ` · ${vid.duration}` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Editable Chapter Note (Cloudflare D1) */}
      <section className="border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
            <StickyNote className="w-4 h-4 text-[var(--accent)]" />
            <span>Notatka do rozdziału (zapisywana w Cloudflare D1)</span>
          </div>
          {noteSavedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
              <Check className="w-3.5 h-3.5" />
              Zapisano w D1
            </span>
          )}
        </div>
        <textarea
          rows={3}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          maxLength={4000}
          placeholder={`Zapisz refleksję, pytanie lub modlitwę do ${book.name} ${chapter}…`}
          className="w-full rounded-md border border-[var(--line)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={noteSaving}
            onClick={() => void handleSaveChapterNote()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[var(--ink)] text-[var(--surface)] rounded-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {noteSaving ? 'Zapisywanie…' : 'Zapisz notatkę w D1'}
          </button>
          {noteText && (
            <button
              type="button"
              disabled={noteSaving}
              onClick={async () => {
                setNoteSaving(true);
                try {
                  await onSaveNote(bookId, chapter, '');
                  setNoteDraft('');
                } finally {
                  setNoteSaving(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[var(--line)] text-rose-600 dark:text-rose-400 rounded-md hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Wyczyść notatkę
            </button>
          )}
        </div>
      </section>

      {/* Synced Verbatim Transcript & Karaoke Bible Text */}
      <KaraokeBibleText
        verses={verses}
        isLoading={bibleLoading}
        error={bibleError}
        isDeuterocanonical={book.isDeuterocanonical}
        bookName={book.name}
        chapter={chapter}
        translation={translation}
        onTranslationChange={onTranslationChange}
        playerState={playerState}
        activeVideoId={activeMedia?.videoId || null}
        transcriptSegments={transcriptSegments}
        transcriptAvailable={transcriptAvailable}
        transcriptLoading={transcriptLoading}
        transcriptError={transcriptError}
        transcriptSource={transcriptSource}
        onGenerateTranscript={() => void handleGenerateTranscript()}
        onSeekToSeconds={handleSeekToSeconds}
      />

      {/* Floating Scroll Playback Control Bar (Pause / Resume / Seek / Back to Video) */}
      {showFloatingBar && activeMedia && (
        <div
          id="floating-playback-bar"
          role="region"
          aria-label="Sterowanie odtwarzaniem filmu"
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-2xl rounded-2xl border border-[var(--accent)]/60 bg-[var(--surface)]/95 backdrop-blur-md shadow-2xl px-3 py-2.5 sm:px-4 sm:py-3"
        >
          {/* Thin clickable progress bar */}
          {playerState.duration > 0 && (
            <div
              className="w-full h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden mb-2 cursor-pointer"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                playerRef.current?.seekTo(ratio * playerState.duration);
              }}
              title="Kliknij, aby przewinąć film"
            >
              <div
                className="h-full bg-[var(--accent)] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                id="floating-btn-pause-toggle"
                onClick={() => {
                  if (playerState.isPlaying) {
                    playerRef.current?.pause();
                  } else {
                    playerRef.current?.play();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white dark:text-[#11100E] text-xs font-bold shadow-sm hover:opacity-90 cursor-pointer whitespace-nowrap"
                aria-label={playerState.isPlaying ? 'Pauza' : 'Wznów odtwarzanie'}
              >
                {playerState.isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pauza</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Wznów</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => playerRef.current?.seekTo(playerState.currentTime - 10)}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink)] text-xs font-mono cursor-pointer"
                title="Cofnij o 10 sekund"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>-10s</span>
              </button>

              <button
                type="button"
                onClick={() => playerRef.current?.seekTo(playerState.currentTime + 10)}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink)] text-xs font-mono cursor-pointer"
                title="Do przodu o 10 sekund"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>+10s</span>
              </button>
            </div>

            <div className="min-w-0 flex-1 text-left">
              <div className="text-xs font-semibold text-[var(--ink)] truncate">
                {activeMedia.title}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[var(--ink-muted)] truncate">
                {formatTimeSec(playerState.currentTime)}
                {playerState.duration > 0 ? ` / ${formatTimeSec(playerState.duration)}` : ''}
                <span className="ml-1.5 font-sans">· {book.abbr} {chapter}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => playerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer shrink-0 whitespace-nowrap"
              title="Wróć do odtwarzacza wideo"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Film</span>
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
