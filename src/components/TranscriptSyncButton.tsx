import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, DownloadCloud, Loader2, Pause, Play, X } from 'lucide-react';
import { ALL_TRACKED_VIDEO_IDS } from '../data/relatedSeries';

const COOLDOWN_STORAGE_KEY = 'langusta-transcript-cooldown-until';

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TranscriptSyncButton() {
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [cachedSet, setCachedSet] = useState<Set<string>>(() => new Set());
  const [skippedSet, setSkippedSet] = useState<Set<string>>(() => new Set());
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

  const totalCount = ALL_TRACKED_VIDEO_IDS.length;

  const missingIds = useMemo(
    () => ALL_TRACKED_VIDEO_IDS.filter((id) => !cachedSet.has(id) && !skippedSet.has(id)),
    [cachedSet, skippedSet]
  );

  const completedCount = totalCount - missingIds.length;
  const percent = totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 100;

  const cooldownRemainingSec = cooldownUntil > nowMs ? Math.ceil((cooldownUntil - nowMs) / 1000) : 0;

  // Load current D1 transcript status on mount
  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/transcripts/status');
      if (!res.ok) return;
      const data = (await res.json()) as { cachedIds?: string[] };
      if (Array.isArray(data.cachedIds)) {
        setCachedSet(new Set(data.cachedIds));
      }
      setStatusLoaded(true);
    } catch {
      setStatusLoaded(true);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // 1-second tick for cooldown countdown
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

  // Batch sync loop while running and not in cooldown
  useEffect(() => {
    if (!isRunning) return;
    if (missingIds.length === 0) {
      setIsRunning(false);
      setModalOpen(false);
      return;
    }
    if (cooldownRemainingSec > 0) return;

    let cancelled = false;

    async function runNextBatch() {
      const batch = missingIds.slice(0, 5);
      setStatusMessage(`Pobieranie paczki ${batch.length} transkrypcji do Cloudflare D1…`);
      try {
        const res = await fetch('/api/transcripts/sync-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoIds: batch }),
        });
        const data = (await res.json()) as {
          saved?: string[];
          skipped?: string[];
          rateLimited?: boolean;
          retryAfterSeconds?: number;
        };
        if (cancelled) return;

        if (Array.isArray(data.saved) && data.saved.length > 0) {
          setCachedSet((prev) => {
            const next = new Set(prev);
            for (const id of data.saved!) next.add(id);
            return next;
          });
        }

        if (Array.isArray(data.skipped) && data.skipped.length > 0) {
          setSkippedSet((prev) => {
            const next = new Set(prev);
            for (const id of data.skipped!) next.add(id);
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
  }, [isRunning, missingIds, cooldownRemainingSec]);

  // Auto-hide completely once all transcripts are downloaded!
  if (!statusLoaded || missingIds.length === 0) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        title={`Synchronizacja transkrypcji do D1: ${completedCount} / ${totalCount}`}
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
              Pobiera pełne polskie transkrypcje wszystkich rozdziałów Biblii oraz powiązanych
              serii o. Adama Szustaka do bazy Cloudflare D1. Po pobraniu wszystkich transkrypcji ten
              przycisk zniknie automatycznie.
            </p>

            {/* Progress bar */}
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
                Pozostało do pobrania: {missingIds.length} filmów
              </div>
            </div>

            {/* Cooldown countdown box */}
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
