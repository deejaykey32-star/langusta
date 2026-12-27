import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, DownloadCloud, Loader2, Pause, Play, X } from 'lucide-react';
import { BIBLE_BOOKS } from '../data/bibleBooks';
import { getCuratedRelatedVideos, VERIFIED_READING_VIDEOS } from '../data/relatedSeries';

const COOLDOWN_STORAGE_KEY = 'langusta-transcript-cooldown-until';

interface TrackedSyncItem {
  key: string;
  videoId?: string;
  searchQuery?: string;
  bookId?: string;
  bookName?: string;
  chapter?: number;
}

function buildAllTrackedItems(): TrackedSyncItem[] {
  const items: TrackedSyncItem[] = [];
  const seenSeriesQueries = new Set<string>();

  for (const book of BIBLE_BOOKS) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      const chapterKey = `${book.id}_${ch}`;
      const padded = String(ch).padStart(2, '0');
      items.push({
        key: chapterKey,
        videoId: VERIFIED_READING_VIDEOS[chapterKey],
        bookId: book.id,
        bookName: book.searchName,
        chapter: ch,
        searchQuery:
          book.id === 'ps'
            ? `Langusta na Palmie "Księga Psalmów" "Psalm ${padded}"`
            : `Langusta na Palmie "${book.searchName}" "Rozdział ${padded}"`,
      });

      const curated = getCuratedRelatedVideos(book.id, book.name, ch);
      for (const link of curated) {
        const dedupeKey = link.videoId || link.searchQuery;
        if (seenSeriesQueries.has(dedupeKey)) continue;
        seenSeriesQueries.add(dedupeKey);
        items.push({
          key: `series:${dedupeKey}`,
          videoId: link.videoId,
          searchQuery: link.searchQuery,
        });
      }
    }
  }

  return items;
}

const ALL_SYNC_ITEMS = buildAllTrackedItems();

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TranscriptSyncButton() {
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [cachedVideoIds, setCachedVideoIds] = useState<Set<string>>(() => new Set());
  const [resolvedMap, setResolvedMap] = useState<Record<string, string>>({});
  const [skippedKeys, setSkippedKeys] = useState<Set<string>>(() => new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(COOLDOWN_STORAGE_KEY) || '0');
      return saved > Date.now() ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const runningRef = useRef(false);
  runningRef.current = isRunning;

  const totalCount = ALL_SYNC_ITEMS.length;

  const missingItems = useMemo(() => {
    return ALL_SYNC_ITEMS.filter((item) => {
      if (skippedKeys.has(item.key)) return false;
      const vid = item.videoId || resolvedMap[item.key];
      if (vid && cachedVideoIds.has(vid)) return false;
      return true;
    });
  }, [cachedVideoIds, resolvedMap, skippedKeys]);

  const completedCount = totalCount - missingItems.length;
  const percent = totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 100;
  const cooldownRemainingSec = cooldownUntil > nowMs ? Math.ceil((cooldownUntil - nowMs) / 1000) : 0;

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/transcripts/status');
      if (!res.ok) return;
      const data = (await res.json()) as {
        cachedIds?: string[];
        resolvedMap?: Record<string, string>;
      };
      if (Array.isArray(data.cachedIds)) {
        setCachedVideoIds(new Set(data.cachedIds));
      }
      if (data.resolvedMap && typeof data.resolvedMap === 'object') {
        setResolvedMap(data.resolvedMap);
      }
      setStatusLoaded(true);
    } catch {
      setStatusLoaded(true);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= cooldownUntil) {
        setCooldownUntil(0);
        try {
          localStorage.removeItem(COOLDOWN_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    if (!isRunning) return;
    if (missingItems.length === 0) {
      setIsRunning(false);
      setModalOpen(false);
      return;
    }
    if (cooldownRemainingSec > 0) return;

    let cancelled = false;

    async function runNextBatch() {
      const batch = missingItems.slice(0, 4).map((it) => ({
        key: it.key,
        videoId: it.videoId || resolvedMap[it.key],
        searchQuery: it.searchQuery,
        bookId: it.bookId,
        bookName: it.bookName,
        chapter: it.chapter,
      }));
      setStatusMessage(`Pobieranie paczki ${batch.length} transkrypcji do Cloudflare D1…`);
      try {
        const res = await fetch('/api/transcripts/sync-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: batch }),
        });
        const data = (await res.json()) as {
          saved?: string[];
          resolved?: Record<string, string>;
          skipped?: string[];
          rateLimited?: boolean;
          retryAfterSeconds?: number;
        };
        if (cancelled) return;

        if (data.resolved && Object.keys(data.resolved).length > 0) {
          setResolvedMap((prev) => ({ ...prev, ...data.resolved }));
        }
        if (Array.isArray(data.saved) && data.saved.length > 0) {
          setCachedVideoIds((prev) => {
            const next = new Set(prev);
            for (const id of data.saved!) next.add(id);
            return next;
          });
        }
        if (Array.isArray(data.skipped) && data.skipped.length > 0) {
          setSkippedKeys((prev) => {
            const next = new Set(prev);
            for (const k of data.skipped!) next.add(k);
            return next;
          });
        }

        if (data.rateLimited) {
          const waitSec = Math.max(60, Number(data.retryAfterSeconds || 300));
          const until = Date.now() + waitSec * 1000;
          setCooldownUntil(until);
          setNowMs(Date.now());
          try {
            localStorage.setItem(COOLDOWN_STORAGE_KEY, String(until));
          } catch {
            // ignore
          }
          setStatusMessage(
            'YouTube tymczasowo ograniczył zapytania dla tego IP. Odliczanie do automatycznego wznowienia…'
          );
        } else {
          setStatusMessage(
            `Zapisano ${data.saved?.length || 0} transkrypcji w D1. Kontynuuję…`
          );
        }
      } catch {
        if (!cancelled) {
          const until = Date.now() + 120 * 1000;
          setCooldownUntil(until);
          setNowMs(Date.now());
          setStatusMessage('Błąd połączenia — automatyczne wznowienie po odliczeniu.');
        }
      }
    }

    const handle = setTimeout(() => {
      if (runningRef.current) void runNextBatch();
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [isRunning, missingItems, resolvedMap, cooldownRemainingSec]);

  // Auto-hide completely once all chapters & extra series videos are synced to D1
  if (!statusLoaded || missingItems.length === 0) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        title={`Synchronizacja wszystkich transkrypcji do D1: ${completedCount} / ${totalCount}`}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] hover:opacity-90 rounded-md transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
      >
        {cooldownRemainingSec > 0 ? (
          <>
            <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span className="font-mono">{formatCountdown(cooldownRemainingSec)}</span>
          </>
        ) : isRunning ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
            <span className="hidden sm:inline">
              D1: {completedCount}/{totalCount}
            </span>
          </>
        ) : (
          <>
            <DownloadCloud className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span className="hidden sm:inline">
              Transkrypcje ({completedCount}/{totalCount})
            </span>
          </>
        )}
      </button>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <DownloadCloud className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                  Pobieranie transkrypcji do D1
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Pobiera pełny komplet polskich transkrypcji dla wszystkich 1 326 rozdziałów Biblii
              oraz wszystkich dodatkowych serii (m.in. Pachnidła, Straszne rekolekcje, Mleko i
              miód, CNN) do bazy Cloudflare D1. Po ukończeniu przycisk zniknie automatycznie.
            </p>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--ink)]">
                <span>
                  Zapisano w D1: {completedCount} / {totalCount}
                </span>
                <span>{percent}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">
                Pozostało do pobrania: {missingItems.length} filmów
              </div>
            </div>

            {cooldownRemainingSec > 0 && (
              <div className="rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                    <Clock className="w-4 h-4 text-[var(--accent)]" />
                    Odblokowanie API YouTube (limit IP)
                  </span>
                  <span className="font-mono text-base font-bold text-[var(--ink)]">
                    {formatCountdown(cooldownRemainingSec)}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Po zakończeniu odliczania pobieranie wznowi się automatycznie.
                </p>
              </div>
            )}

            {statusMessage && (
              <div className="text-xs text-[var(--ink-secondary)]">{statusMessage}</div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
              {cooldownRemainingSec > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCooldownUntil(0);
                    try {
                      localStorage.removeItem(COOLDOWN_STORAGE_KEY);
                    } catch {
                      // ignore
                    }
                    setIsRunning(true);
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] rounded-md cursor-pointer"
                >
                  Spróbuj teraz
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[var(--ink)] text-[var(--surface)] hover:opacity-90 rounded-md cursor-pointer"
              >
                {isRunning ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    Wstrzymaj
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Pobieraj do D1
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
