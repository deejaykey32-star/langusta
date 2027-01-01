import { useMemo, useState } from 'react';
import { Check, Cloud, Copy, Moon, RefreshCw, Sun, X } from 'lucide-react';
import { DEFAULT_SYNC_CODE, useReadingStore } from './hooks/useReadingStore';
import {
  computeCurrentDayNumber,
  getMaxPlanDays,
  getOrderedChaptersForPlan,
  getOrderedFourYearChapters,
  getPlanTracks,
  getReadingPlanMeta,
} from './data/readingPlans';
import { StagesView, TodayView, TracksView } from './components/PlanViews';
import { ChapterReader, type PreferredVideoSelection } from './components/ChapterReader';
import { TranscriptSyncButton } from './components/TranscriptSyncButton';
import { downloadReadingPlanPdf } from './utils/readingPlanPdf';

type AppView = 'today' | 'stages' | 'tracks' | 'reader';

export default function App() {
  const store = useReadingStore();
  const [view, setView] = useState<AppView>('today');
  const [activeBookId, setActiveBookId] = useState<string>(store.lastBookId || 'mt');
  const [activeChapter, setActiveChapter] = useState<number>(store.lastChapter || 1);
  const [preferredVideo, setPreferredVideo] = useState<PreferredVideoSelection | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const tracks = useMemo(() => getPlanTracks(store.planMode), [store.planMode]);
  const planMeta = useMemo(() => getReadingPlanMeta(store.planMode), [store.planMode]);
  const orderedChapters = useMemo(() => {
    const planOrdered = getOrderedChaptersForPlan(store.planMode);
    if (planOrdered.some((c) => c.bookId === activeBookId && c.chapter === activeChapter)) {
      return planOrdered;
    }
    return getOrderedFourYearChapters();
  }, [store.planMode, activeBookId, activeChapter]);
  const maxDays = useMemo(() => getMaxPlanDays(tracks), [tracks]);
  const selectedDay = Math.min(maxDays, Math.max(1, store.selectedDay));

  const openChapter = (bookId: string, chapter: number, video?: PreferredVideoSelection) => {
    setActiveBookId(bookId);
    setActiveChapter(chapter);
    setPreferredVideo(video ?? null);
    store.setLastOpened(bookId, chapter);
    setView('reader');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(store.syncCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleApplySyncCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await store.switchSyncCode(codeInput);
    if (ok) {
      setCodeInput('');
      setSyncModalOpen(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    try {
      await downloadReadingPlanPdf({
        planMode: store.planMode,
        tracks: getPlanTracks(store.planMode),
        startDate: store.startDate,
        totalReadCount: store.totalReadCount,
        isChapterRead: store.isChapterRead,
      });
    } catch (err) {
      console.error('Nie udało się wygenerować pliku PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--ink)] transition-colors duration-200">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--canvas)]/95 backdrop-blur">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setView('today')}
            className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Słowo i Langusta
          </button>

          {/* Zone 2: Primary navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--ink-secondary)]">
            {([
              ['today', 'Dzisiaj'],
              ['stages', '13 etapów'],
              ['tracks', `Tory (${planMeta.trackCount})`],
              ['reader', 'Czytnik'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                  view === id
                    ? 'text-[var(--ink)] border-b border-[var(--accent)]'
                    : 'hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Theme switch + Transcript D1 sync + Cloud D1 sync */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <TranscriptSyncButton />
            <button
              type="button"
              onClick={store.toggleTheme}
              aria-label={store.theme === 'dark' ? 'Przełącz na motyw jasny' : 'Przełącz na motyw ciemny'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {store.theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#eab308]" />
                  <span className="hidden sm:inline">Jasny</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ciemny</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              title={`Synchronizacja Cloudflare D1 — kod: ${store.syncCode}`}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {store.isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
              ) : (
                <Cloud
                  className={`w-3.5 h-3.5 ${
                    store.cloudConnected ? 'text-emerald-600' : 'text-[var(--ink-muted)]'
                  }`}
                />
              )}
              <span className="hidden sm:inline">
                {store.cloudConnected ? 'Chmura D1' : 'Synchronizuj'}
              </span>
            </button>
          </div>
        </div>

        {/* Compact mobile navigation row */}
        <nav className="flex md:hidden items-center justify-around border-t border-[var(--line)] px-2 h-10 text-xs font-medium text-[var(--ink-secondary)]">
          {([
            ['today', 'Dzisiaj'],
            ['stages', '13 etapów'],
            ['tracks', 'Tory'],
            ['reader', 'Czytnik'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`px-2 py-1 whitespace-nowrap cursor-pointer ${
                view === id ? 'text-[var(--ink)] font-semibold' : ''
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        {store.syncError && (
          <div className="border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--ink)]">
            {store.syncError}
          </div>
        )}

        {view === 'today' && (
          <TodayView
            syncCode={store.syncCode}
            cloudConnected={store.cloudConnected}
            isSyncing={store.isSyncing}
            planMode={store.planMode}
            tracks={tracks}
            startDate={store.startDate}
            selectedDay={selectedDay}
            totalReadCount={store.totalReadCount}
            isChapterRead={store.isChapterRead}
            onToggleRead={(b, c) => void store.toggleChapterRead(b, c)}
            onBatchSetRead={(updates) => void store.setChaptersReadBatch(updates)}
            getChapterNote={store.getChapterNote}
            onSaveNote={store.saveChapterNote}
            customItems={store.customItems}
            onSaveCustomItem={store.saveCustomItem}
            onToggleCustomItem={(id) => void store.toggleCustomItem(id)}
            onDeleteCustomItem={(id) => void store.deleteCustomItem(id)}
            onOpenChapter={openChapter}
            onDayChange={store.setSelectedDay}
            onStartDateChange={(iso) => {
              store.setStartDate(iso);
              store.setSelectedDay(computeCurrentDayNumber(iso, maxDays));
            }}
            onSwitchPlan={(mode) => {
              store.setPlanMode(mode);
              const nextMax = getMaxPlanDays(getPlanTracks(mode));
              store.setSelectedDay(computeCurrentDayNumber(store.startDate, nextMax));
            }}
            onGoToStages={() => setView('stages')}
            onDownloadPdf={() => void handleDownloadPdf()}
            isGeneratingPdf={isGeneratingPdf}
          />
        )}

        {view === 'stages' && (
          <StagesView
            isChapterRead={store.isChapterRead}
            onToggleRead={(b, c) => void store.toggleChapterRead(b, c)}
            onBatchSetRead={(updates) => void store.setChaptersReadBatch(updates)}
            onOpenChapter={openChapter}
          />
        )}

        {view === 'tracks' && (
          <TracksView
            planMode={store.planMode}
            tracks={tracks}
            isChapterRead={store.isChapterRead}
            getChapterNote={store.getChapterNote}
            onToggleRead={(b, c) => void store.toggleChapterRead(b, c)}
            onBatchSetRead={(updates) => void store.setChaptersReadBatch(updates)}
            onOpenChapter={openChapter}
            onSwitchPlan={(mode) => {
              store.setPlanMode(mode);
              const nextMax = getMaxPlanDays(getPlanTracks(mode));
              store.setSelectedDay(computeCurrentDayNumber(store.startDate, nextMax));
            }}
            onDownloadPdf={() => void handleDownloadPdf()}
            isGeneratingPdf={isGeneratingPdf}
          />
        )}

        {view === 'reader' && (
          <ChapterReader
            bookId={activeBookId}
            chapter={activeChapter}
            isRead={store.isChapterRead(activeBookId, activeChapter)}
            noteText={store.getChapterNote(activeBookId, activeChapter)}
            translation={store.translation}
            orderedChapters={orderedChapters}
            preferredVideo={preferredVideo}
            onClearPreferredVideo={() => setPreferredVideo(null)}
            onToggleRead={(b, c) => void store.toggleChapterRead(b, c)}
            onSaveNote={store.saveChapterNote}
            onTranslationChange={store.setTranslation}
            onSelectChapter={(b, c) => openChapter(b, c)}
            onBackToPlan={() => setView('today')}
          />
        )}
      </main>

      {/* Cloud D1 Sync Modal */}
      {syncModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSyncModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                  Synchronizacja postępów (Cloudflare D1)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Twój postęp czytania, notatki do rozdziałów oraz własne elementy zapisują się
              automatycznie i na stałe w bazie <strong>Cloudflare D1 (langusta-db)</strong> pod
              stałym profilem <span className="font-mono font-semibold">{DEFAULT_SYNC_CODE}</span>{' '}
              (wspólnym dla widokinaraj.pl i langusta.pages.dev). Możesz też przełączyć się na
              własny kod profilu.
            </p>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded border border-[var(--line)] bg-[var(--surface-muted)] p-2">
                <div className="font-semibold text-[var(--ink)] tabular-nums">{store.totalReadCount}</div>
                <div className="text-[10px] text-[var(--ink-muted)]">Rozdziały</div>
              </div>
              <div className="rounded border border-[var(--line)] bg-[var(--surface-muted)] p-2">
                <div className="font-semibold text-[var(--ink)] tabular-nums">{store.notesCount}</div>
                <div className="text-[10px] text-[var(--ink-muted)]">Notatki</div>
              </div>
              <div className="rounded border border-[var(--line)] bg-[var(--surface-muted)] p-2">
                <div className="font-semibold text-[var(--ink)] tabular-nums">{store.customItems.length}</div>
                <div className="text-[10px] text-[var(--ink-muted)]">Elementy</div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-md border-2 border-[var(--accent)] bg-[var(--surface-muted)] px-3 py-2.5">
              <input
                type="text"
                readOnly
                aria-label="Twój kod synchronizacji"
                value={store.syncCode}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full min-w-0 bg-transparent font-mono text-base font-bold tracking-widest text-[var(--ink)] focus:outline-none select-all"
              />
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] hover:bg-[var(--canvas)] cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Skopiowano' : 'Kopiuj'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void store.refreshFromCloud()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${store.isSyncing ? 'animate-spin' : ''}`} />
                Odśwież z D1
              </button>
              {store.syncCode !== DEFAULT_SYNC_CODE && (
                <button
                  type="button"
                  onClick={() => store.resetToDefaultSyncCode()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:opacity-90 cursor-pointer"
                >
                  Wróć do {DEFAULT_SYNC_CODE}
                </button>
              )}
            </div>

            <form onSubmit={(e) => void handleApplySyncCode(e)} className="space-y-2.5 pt-2 border-t border-[var(--line)]">
              <label className="block text-xs font-medium text-[var(--ink)]">
                Masz już kod z innego urządzenia? Wpisz go tutaj:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="np. LANG-AB12-CD34"
                  className="flex-1 rounded-md border border-[var(--line)] bg-[var(--canvas)] px-3 py-1.5 text-xs font-mono uppercase text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="rounded-md bg-[var(--ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--surface)] hover:opacity-90 cursor-pointer"
                >
                  Połącz
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[var(--line)] mt-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ink-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-sm text-[var(--ink)]">Słowo i Langusta</span>
            <span aria-hidden="true">·</span>
            <span>Nagrania z oficjalnego kanału YouTube Langusta na Palmie (o. Adam Szustak OP)</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={store.toggleTheme}
              className="hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              Motyw: {store.theme === 'dark' ? 'ciemny' : 'jasny'}
            </button>
            <a
              href="https://widokinaraj.pl/szlaki-biblijne"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--ink)] transition-colors"
            >
              Szlaki Biblijne
            </a>
            <a
              href="https://www.youtube.com/@Langustanapalmie"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--ink)] transition-colors"
            >
              YouTube @Langustanapalmie
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
