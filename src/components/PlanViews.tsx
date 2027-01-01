import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  FileDown,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  StickyNote,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import {
  BIBLE_BOOKS,
  BOOKS_BY_ID,
  PLAN_SECTIONS,
  TOTAL_CHAPTERS,
} from '../data/bibleBooks';
import {
  READING_PLANS,
  computeCurrentDayNumber,
  getDailyReadings,
  getMaxPlanDays,
  getOrderedFourYearChapters,
  getReadingPlanMeta,
  type PlanMode,
  type PlanTrack,
} from '../data/readingPlans';
import { LATEST_KNOTKI_SEED, type KnotkiSeedVideo } from '../data/relatedSeries';
import type { PreferredVideoSelection } from './ChapterReader';
import type {
  BatchChapterUpdate,
  CustomPlanItem,
  CustomPlanItemDraft,
} from '../hooks/useReadingStore';

interface TodayViewProps {
  syncCode: string;
  cloudConnected: boolean;
  isSyncing: boolean;
  planMode: PlanMode;
  tracks: PlanTrack[];
  startDate: string;
  selectedDay: number;
  totalReadCount: number;
  isChapterRead: (bookId: string, chapter: number) => boolean;
  onToggleRead: (bookId: string, chapter: number) => void;
  onBatchSetRead: (updates: BatchChapterUpdate[]) => void;
  getChapterNote: (bookId: string, chapter: number) => string;
  onSaveNote: (bookId: string, chapter: number, noteText: string) => Promise<boolean>;
  customItems: CustomPlanItem[];
  onSaveCustomItem: (draft: CustomPlanItemDraft) => Promise<CustomPlanItem | null>;
  onToggleCustomItem: (id: string) => void;
  onDeleteCustomItem: (id: string) => void;
  onOpenChapter: (bookId: string, chapter: number, preferredVideo?: PreferredVideoSelection) => void;
  onDayChange: (day: number) => void;
  onStartDateChange: (iso: string) => void;
  onSwitchPlan: (mode: PlanMode) => void;
  onGoToStages: () => void;
  onDownloadPdf: () => void;
  isGeneratingPdf: boolean;
}

export function TodayView({
  syncCode,
  cloudConnected,
  isSyncing,
  planMode,
  tracks,
  startDate,
  selectedDay,
  totalReadCount,
  isChapterRead,
  onToggleRead,
  onBatchSetRead,
  getChapterNote,
  onSaveNote,
  customItems,
  onSaveCustomItem,
  onToggleCustomItem,
  onDeleteCustomItem,
  onOpenChapter,
  onDayChange,
  onStartDateChange,
  onSwitchPlan,
  onGoToStages,
  onDownloadPdf,
  isGeneratingPdf,
}: TodayViewProps) {
  const maxDays = getMaxPlanDays(tracks);
  const planMeta = getReadingPlanMeta(planMode);
  const todayIndex = computeCurrentDayNumber(startDate, maxDays);
  const assignment = getDailyReadings(tracks, selectedDay);
  const overallPercent = Math.round((totalReadCount / TOTAL_CHAPTERS) * 100);
  const dayReadings = assignment.readings.filter(
    (r): r is NonNullable<typeof r> => Boolean(r)
  );
  const dayCompletedCount = dayReadings.filter((r) =>
    isChapterRead(r.bookId, r.chapter)
  ).length;
  const dayAvailableCount = dayReadings.length;

  // Live synced YouTube & Knotki feed (Cloudflare D1 + instant seed fallback)
  const [feedVideos, setFeedVideos] = useState<KnotkiSeedVideo[]>(LATEST_KNOTKI_SEED);
  const [feedSyncing, setFeedSyncing] = useState(false);
  const [feedLastSync, setFeedLastSync] = useState<string | null>(null);
  const [feedNotice, setFeedNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadFeed() {
      try {
        const res = await fetch('/api/youtube/sync-channel?limit=12');
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        if (Array.isArray(data.latestVideos) && data.latestVideos.length > 0) {
          setFeedVideos(data.latestVideos);
        }
        if (data.lastSyncAt) setFeedLastSync(data.lastSyncAt);
      } catch {
        // keep instant seed fallback
      }
    }
    void loadFeed();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleForceSyncFeed = async () => {
    setFeedSyncing(true);
    setFeedNotice(null);
    try {
      const res = await fetch('/api/youtube/sync-channel?force=1&limit=12', {
        method: 'POST',
      });
      if (!res.ok) throw new Error('HTTP error');
      const data = await res.json();
      if (Array.isArray(data.latestVideos) && data.latestVideos.length > 0) {
        setFeedVideos(data.latestVideos);
      }
      if (data.lastSyncAt) setFeedLastSync(data.lastSyncAt);
      setFeedNotice(
        data.syncedCount > 0
          ? `Dodano ${data.syncedCount} nowych filmów z YouTube.`
          : 'Kanał jest aktualny — brak nowszych odcinków.'
      );
    } catch {
      setFeedNotice('Nie udało się odświeżyć kanału — wyświetlono zapisane odcinki Knotki.');
    } finally {
      setFeedSyncing(false);
    }
  };

  // Inline note editing on track cards
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNoteKey, setSavingNoteKey] = useState<string | null>(null);

  // Editable custom items saved in Cloudflare D1
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemContent, setNewItemContent] = useState('');
  const [addingItem, setAddingItem] = useState(false);

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemTitle, setEditItemTitle] = useState('');
  const [editItemContent, setEditItemContent] = useState('');
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  const handleOpenNoteEditor = (bookId: string, chapter: number) => {
    const key = `${bookId}_${chapter}`;
    if (editingNoteKey === key) {
      setEditingNoteKey(null);
      setNoteDraft('');
      return;
    }
    setEditingNoteKey(key);
    setNoteDraft(getChapterNote(bookId, chapter));
  };

  const handleSaveCardNote = async (bookId: string, chapter: number) => {
    const key = `${bookId}_${chapter}`;
    setSavingNoteKey(key);
    try {
      await onSaveNote(bookId, chapter, noteDraft);
      setEditingNoteKey(null);
    } finally {
      setSavingNoteKey(null);
    }
  };

  const handleDeleteCardNote = async (bookId: string, chapter: number) => {
    const key = `${bookId}_${chapter}`;
    setSavingNoteKey(key);
    try {
      await onSaveNote(bookId, chapter, '');
      setNoteDraft('');
      setEditingNoteKey(null);
    } finally {
      setSavingNoteKey(null);
    }
  };

  const handleMarkDay = (read: boolean) => {
    const updates: BatchChapterUpdate[] = dayReadings.map((r) => ({
      bookId: r.bookId,
      chapter: r.chapter,
      read,
    }));
    if (updates.length > 0) {
      onBatchSetRead(updates);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemTitle.trim()) return;
    setAddingItem(true);
    try {
      await onSaveCustomItem({
        title: newItemTitle.trim(),
        content: newItemContent.trim(),
        isCompleted: false,
      });
      setNewItemTitle('');
      setNewItemContent('');
    } finally {
      setAddingItem(false);
    }
  };

  const startEditItem = (item: CustomPlanItem) => {
    setEditingItemId(item.id);
    setEditItemTitle(item.title);
    setEditItemContent(item.content);
  };

  const handleSaveEditedItem = async (item: CustomPlanItem) => {
    if (!editItemTitle.trim()) return;
    setSavingItemId(item.id);
    try {
      await onSaveCustomItem({
        ...item,
        title: editItemTitle.trim(),
        content: editItemContent.trim(),
      });
      setEditingItemId(null);
    } finally {
      setSavingItemId(null);
    }
  };

  return (
    <div className="space-y-12">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border-b border-[var(--line)] pb-10">
        <div className="lg:col-span-7 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
              <span className="font-semibold text-[var(--accent)]">{planMeta.name}</span>
              <span aria-hidden="true">·</span>
              <span>
                {tracks.length} {tracks.length === 1 ? 'tor' : tracks.length < 5 ? 'tory' : 'torów'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{planMeta.durationLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                <Cloud
                  className={`w-3.5 h-3.5 ${
                    cloudConnected ? 'text-emerald-600' : 'text-[var(--ink-muted)]'
                  }`}
                />
                {isSyncing
                  ? 'Zapisywanie w D1…'
                  : cloudConnected
                  ? `D1: ${syncCode}`
                  : 'Tryb lokalny'}
              </span>
            </div>

            <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight text-[var(--ink)] leading-[1.1] text-balance">
              Czytaj całe Pismo Święte z o. Adamem Szustakiem
            </h1>

            <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed max-w-xl">
              {planMeta.description} Każdy rozdział ma podpięte nagranie z kanału Langusta na
              Palmie, powiązane serie (w tym codzienne <strong>Knotki</strong>), tekst Biblii z
              podświetlaniem, pływający przycisk pauzy przy przewijaniu oraz trwały zapis w
              Cloudflare D1.
            </p>
          </div>

          <div className="space-y-3">
            {/* Selector for all 9 Bible reading plans */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Wybierz plan czytania Biblii ({READING_PLANS.length} planów)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {READING_PLANS.map((plan) => {
                  const active = plan.id === planMode;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => onSwitchPlan(plan.id)}
                      title={`${plan.name} — ${plan.description}`}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white dark:text-[#11100E] shadow-sm'
                          : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--ink-muted)]'
                      }`}
                    >
                      {plan.shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onGoToStages}
                className="px-4 py-2 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                Zobacz 13 etapów
              </button>

              <button
                type="button"
                onClick={onDownloadPdf}
                disabled={isGeneratingPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] hover:opacity-90 transition-opacity rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {isGeneratingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 text-[var(--accent)]" />
                )}
                {isGeneratingPdf ? 'Generowanie PDF…' : 'Pobierz schemat PDF'}
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 relative overflow-hidden bg-[var(--surface-muted)] border border-[var(--line)] min-h-[240px]">
          <img
            src="/src/assets/images/bible_hero_light_1798301802359.jpg"
            alt="Otwarte Pismo Święte w ciepłym świetle poranka"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent flex items-end p-6">
            <div className="text-white space-y-1">
              <div className="text-xs text-white/80 tabular-nums">
                Twój łączny postęp · {totalReadCount} z {TOTAL_CHAPTERS} rozdziałów
              </div>
              <div className="font-display text-3xl font-semibold tabular-nums">
                {overallPercent}%
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Progress Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-8 border-b border-[var(--line)]">
        <div className="space-y-1">
          <div className="text-xs text-[var(--ink-muted)]">Przeczytane rozdziały</div>
          <div className="font-display text-2xl font-semibold text-[var(--ink)] tabular-nums">
            {totalReadCount} / {TOTAL_CHAPTERS}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-[var(--ink-muted)]">Wybrany dzień planu</div>
          <div className="font-display text-2xl font-semibold text-[var(--ink)] tabular-nums">
            Dzień {selectedDay}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-[var(--ink-muted)]">Ukończone dziś</div>
          <div className="font-display text-2xl font-semibold text-[var(--ink)] tabular-nums">
            {dayCompletedCount} / {dayAvailableCount}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-[var(--ink-muted)]">Data rozpoczęcia</div>
          <input
            type="date"
            value={startDate}
            onChange={(e) => onStartDateChange(e.target.value)}
            aria-label="Data rozpoczęcia planu"
            className="text-sm font-medium bg-[var(--surface)] border border-[var(--line)] px-2.5 py-1 text-[var(--ink)] rounded-md tabular-nums cursor-pointer"
          />
        </div>
      </section>

      {/* Daily 4 Tracks */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[var(--ink)]">
              Dzisiejsze czytanie · {planMeta.name}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-1">
              {selectedDay === todayIndex
                ? `Zestaw zaplanowany na dzisiaj (${tracks.length} ${tracks.length === 1 ? 'tor' : tracks.length < 5 ? 'tory' : 'torów'} · ${planMeta.paceLabel}).`
                : `Przeglądasz dzień ${selectedDay} z ${maxDays} (dzisiaj wypada dzień ${todayIndex}).`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dayAvailableCount > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => handleMarkDay(true)}
                  disabled={dayCompletedCount === dayAvailableCount}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] hover:opacity-90 disabled:opacity-40 rounded-md transition-opacity cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Zaznacz cały dzień
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkDay(false)}
                  disabled={dayCompletedCount === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] disabled:opacity-40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Odznacz dzień
                </button>
              </>
            )}

            <button
              type="button"
              disabled={selectedDay <= 1}
              onClick={() => onDayChange(Math.max(1, selectedDay - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-35 rounded-md transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Poprzedni
            </button>
            <button
              type="button"
              onClick={() => onDayChange(todayIndex)}
              className="px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Dzisiaj
            </button>
            <button
              type="button"
              disabled={selectedDay >= maxDays}
              onClick={() => onDayChange(Math.min(maxDays, selectedDay + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)] disabled:opacity-35 rounded-md transition-colors cursor-pointer"
            >
              Następny
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-6 ${
            tracks.length === 1
              ? 'md:grid-cols-1 max-w-2xl'
              : tracks.length === 3
              ? 'md:grid-cols-3'
              : 'md:grid-cols-2'
          }`}
        >
          {tracks.map((track, idx) => {
            const ref = assignment.readings[idx];
            const read = ref ? isChapterRead(ref.bookId, ref.chapter) : false;
            const noteKey = ref ? `${ref.bookId}_${ref.chapter}` : '';
            const savedNote = ref ? getChapterNote(ref.bookId, ref.chapter) : '';
            const isEditingNote = Boolean(ref && editingNoteKey === noteKey);
            const trackCompleted = track.chapters.filter((c) =>
              isChapterRead(c.bookId, c.chapter)
            ).length;
            const trackPct = Math.round((trackCompleted / Math.max(1, track.chapters.length)) * 100);

            return (
              <div
                key={track.id}
                className="border border-[var(--line)] bg-[var(--surface)] p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                    <span className="font-medium text-[var(--ink-secondary)]">{track.shortName}</span>
                    <span className="tabular-nums">
                      {trackCompleted} / {track.chapters.length} ({trackPct}%)
                    </span>
                  </div>

                  {/* Thin progress bar */}
                  <div className="h-1 w-full bg-[var(--surface-muted)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${trackPct}%` }}
                    />
                  </div>

                  {ref ? (
                    <div className="pt-2 space-y-2">
                      <h3 className="font-display text-2xl font-semibold text-[var(--ink)]">
                        {ref.bookName} {ref.chapter}
                      </h3>
                      <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                        {track.description}
                      </p>

                      {savedNote && !isEditingNote && (
                        <div className="mt-2 rounded border border-[var(--line)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs text-[var(--ink-secondary)] leading-relaxed whitespace-pre-wrap">
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)] mb-1">
                            <StickyNote className="w-3 h-3" />
                            Notatka zapisana w D1
                          </div>
                          {savedNote}
                        </div>
                      )}

                      {isEditingNote && (
                        <div className="mt-2 space-y-2">
                          <textarea
                            rows={3}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Zapisz myśl, intencję lub komentarz do tego rozdziału…"
                            className="w-full rounded-md border border-[var(--accent)] bg-[var(--canvas)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={savingNoteKey === noteKey}
                              onClick={() => void handleSaveCardNote(ref.bookId, ref.chapter)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[var(--ink)] text-[var(--surface)] rounded-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                              <Save className="w-3 h-3" />
                              {savingNoteKey === noteKey ? 'Zapisywanie…' : 'Zapisz w D1'}
                            </button>
                            {savedNote && (
                              <button
                                type="button"
                                disabled={savingNoteKey === noteKey}
                                onClick={() => void handleDeleteCardNote(ref.bookId, ref.chapter)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[var(--line)] text-rose-600 dark:text-rose-400 rounded-md hover:bg-[var(--surface-muted)] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                Usuń
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingNoteKey(null)}
                              className="px-2.5 py-1.5 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                            >
                              Anuluj
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pt-2 space-y-1">
                      <h3 className="font-display text-xl font-medium text-[var(--ink)]">
                        Tor ukończony
                      </h3>
                      <p className="text-xs text-[var(--ink-muted)]">
                        Wszystkie rozdziały tego toru zostały już zaplanowane do dnia {track.chapters.length}.
                      </p>
                    </div>
                  )}
                </div>

                {ref && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-[var(--line)]">
                    <button
                      type="button"
                      onClick={() => onOpenChapter(ref.bookId, ref.chapter)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[var(--ink)] text-[var(--surface)] hover:opacity-90 rounded-md transition-opacity whitespace-nowrap cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Czytaj i słuchaj
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenNoteEditor(ref.bookId, ref.chapter)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                        title="Dodaj lub edytuj notatkę zapisaną w Cloudflare D1"
                      >
                        <StickyNote className="w-3.5 h-3.5" />
                        {savedNote ? 'Edytuj notatkę' : 'Notatka'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleRead(ref.bookId, ref.chapter)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          read
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {read ? 'Przeczytany' : 'Zaznacz'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* New YouTube Channel Videos (Knotki & latest commentaries mapped to chapters) */}
      <section className="space-y-5 border-t border-[var(--line)] pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] mb-1">
              <Youtube className="w-4 h-4" />
              <span>Automatyczna synchronizacja · @Langustanapalmie</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-[var(--ink)]">
              Nowe filmy z kanału Langusta na YouTube (m.in. Knotki)
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-1">
              Najnowsze odcinki automatycznie przypięte do konkretnych rozdziałów Biblii obok
              nagrań głównych. Kliknij rozdział, aby otworzyć go od razu z tym odcinkiem.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {feedLastSync && (
              <span className="text-[11px] text-[var(--ink-muted)]">
                Ostatnia sync: {new Date(feedLastSync).toLocaleString('pl-PL')}
              </span>
            )}
            <button
              type="button"
              disabled={feedSyncing}
              onClick={() => void handleForceSyncFeed()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] hover:opacity-90 rounded-md cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent)] ${feedSyncing ? 'animate-spin' : ''}`} />
              <span>{feedSyncing ? 'Szukam nowych…' : 'Odśwież z YouTube'}</span>
            </button>
          </div>
        </div>

        {feedNotice && (
          <div className="text-xs px-3 py-2 border border-[var(--line)] bg-[var(--surface-muted)] text-[var(--ink-secondary)] rounded-md">
            {feedNotice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {feedVideos.slice(0, 9).map((vid) => (
            <div
              key={vid.videoId}
              className="border border-[var(--line)] bg-[var(--surface)] flex flex-col overflow-hidden hover:border-[var(--accent)]/60 transition-colors"
            >
              <div className="relative aspect-video bg-[var(--surface-muted)] overflow-hidden">
                <img
                  src={vid.thumbnail || `https://i.ytimg.com/vi/${vid.videoId}/hqdefault.jpg`}
                  alt={vid.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-black/80 text-amber-300 rounded">
                  {vid.series}
                </span>
                {vid.liturgicalDate && (
                  <span className="absolute bottom-2 right-2 px-1.5 py-0.5 text-[10px] font-mono bg-black/80 text-white rounded">
                    {vid.liturgicalDate.split('-').reverse().join('.')}
                  </span>
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col gap-2.5">
                <h3 className="text-sm font-semibold text-[var(--ink)] leading-snug line-clamp-2">
                  {vid.title}
                </h3>
                <p className="text-[11px] text-[var(--ink-muted)] line-clamp-2 flex-1">
                  {vid.description}
                </p>
                {Array.isArray(vid.chapters) && vid.chapters.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--line)]">
                    {vid.chapters.map((ch) => {
                      const abbr = BOOKS_BY_ID[ch.bookId]?.abbr || ch.bookId.toUpperCase();
                      return (
                        <button
                          key={`${vid.videoId}-${ch.bookId}-${ch.chapter}`}
                          type="button"
                          onClick={() =>
                            onOpenChapter(ch.bookId, ch.chapter, {
                              videoId: vid.videoId,
                              title: vid.title,
                              series: vid.series,
                              kind: vid.kind,
                              subtitle: `${vid.series} · Langusta na palmie`,
                            })
                          }
                          title={`Otwórz ${ch.referenceLabel} z odcinkiem ${vid.title}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white dark:hover:text-[#11100E] rounded transition-colors cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>{abbr} {ch.chapter}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Persistent Editable Custom Items (Cloudflare D1) */}
      <section className="space-y-5 border-t border-[var(--line)] pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[var(--ink)]">
              Zapisane elementy i notatki planu (Cloudflare D1)
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-1">
              Dodawaj własne postanowienia, zadania, intencje i notatki. Każdy wpis jest trwale
              zapisywany w bazie Cloudflare D1 (<span className="font-mono">{syncCode}</span>) z możliwością późniejszej edycji i oznaczania.
            </p>
          </div>
          <span className="text-xs text-[var(--ink-muted)] tabular-nums">
            {customItems.length}{' '}
            {customItems.length === 1
              ? 'element'
              : customItems.length >= 2 && customItems.length <= 4
              ? 'elementy'
              : 'elementów'}
          </span>
        </div>

        {/* Add new item form */}
        <form
          onSubmit={(e) => void handleAddItem(e)}
          className="border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              value={newItemTitle}
              onChange={(e) => setNewItemTitle(e.target.value)}
              placeholder="Tytuł nowego elementu (np. Powtórzyć Ewangelię Mateusza, Intencja tygodnia…)"
              maxLength={200}
              className="md:col-span-5 rounded-md border border-[var(--line)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            <input
              type="text"
              value={newItemContent}
              onChange={(e) => setNewItemContent(e.target.value)}
              placeholder="Opis lub notatka (opcjonalnie)…"
              maxLength={4000}
              className="md:col-span-5 rounded-md border border-[var(--line)] bg-[var(--canvas)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={addingItem || !newItemTitle.trim()}
              className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--ink)] px-4 py-2 text-xs font-medium text-[var(--surface)] hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingItem ? 'Zapis…' : 'Dodaj do D1'}
            </button>
          </div>
        </form>

        {/* Saved items list */}
        <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {customItems.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--ink-muted)]">
              Brak własnych elementów. Dodaj pierwszy wpis powyżej — zostanie zapisany na stałe w Cloudflare D1.
            </div>
          ) : (
            customItems.map((item) => {
              const isEditing = editingItemId === item.id;
              return (
                <div key={item.id} className="py-4 px-2 flex flex-col gap-3">
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={editItemTitle}
                        onChange={(e) => setEditItemTitle(e.target.value)}
                        maxLength={200}
                        className="w-full rounded-md border border-[var(--accent)] bg-[var(--canvas)] px-3 py-2 text-sm font-medium text-[var(--ink)] focus:outline-none"
                      />
                      <textarea
                        rows={3}
                        value={editItemContent}
                        onChange={(e) => setEditItemContent(e.target.value)}
                        maxLength={4000}
                        placeholder="Opis lub notatka…"
                        className="w-full rounded-md border border-[var(--line)] bg-[var(--canvas)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={savingItemId === item.id || !editItemTitle.trim()}
                          onClick={() => void handleSaveEditedItem(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[var(--ink)] text-[var(--surface)] rounded-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingItemId === item.id ? 'Zapisywanie…' : 'Zapisz zmiany'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItemId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[var(--line)] text-[var(--ink-secondary)] rounded-md hover:bg-[var(--surface-muted)] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Anuluj
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onToggleCustomItem(item.id)}
                          aria-label={item.isCompleted ? 'Oznacz jako nieukończone' : 'Oznacz jako ukończone'}
                          className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            item.isCompleted
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-white dark:text-[#11100E]'
                              : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--ink-muted)]'
                          }`}
                        >
                          {item.isCompleted && <Check className="w-3.5 h-3.5" />}
                        </button>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div
                            className={`text-sm font-medium ${
                              item.isCompleted
                                ? 'line-through text-[var(--ink-muted)]'
                                : 'text-[var(--ink)]'
                            }`}
                          >
                            {item.title}
                          </div>
                          {item.content && (
                            <p className="text-xs text-[var(--ink-secondary)] whitespace-pre-wrap leading-relaxed">
                              {item.content}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditItem(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)] rounded-md transition-colors cursor-pointer"
                          title="Edytuj element"
                        >
                          <Pencil className="w-3 h-3" />
                          Edytuj
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomItem(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[var(--line)] text-rose-600 dark:text-rose-400 hover:bg-[var(--surface-muted)] rounded-md transition-colors cursor-pointer"
                          title="Usuń element z D1"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

interface StagesViewProps {
  isChapterRead: (bookId: string, chapter: number) => boolean;
  onToggleRead: (bookId: string, chapter: number) => void;
  onBatchSetRead: (updates: BatchChapterUpdate[]) => void;
  onOpenChapter: (bookId: string, chapter: number) => void;
}

export function StagesView({
  isChapterRead,
  onToggleRead,
  onBatchSetRead,
  onOpenChapter,
}: StagesViewProps) {
  const [openSectionId, setOpenSectionId] = useState<string>('mt');
  const [editMode, setEditMode] = useState(false);

  const sectionYearLabels = useMemo(() => {
    const ordered = getOrderedFourYearChapters();
    const map = new Map<string, string>();
    for (const section of PLAN_SECTIONS) {
      let minYear = 5;
      let maxYear = 0;
      ordered.forEach((ch, idx) => {
        if (ch.section === section.id) {
          const yr = Math.floor(idx / 365) + 1;
          if (yr < minYear) minYear = yr;
          if (yr > maxYear) maxYear = yr;
        }
      });
      map.set(
        section.id,
        minYear === maxYear ? `Rok ${minYear}` : `Rok ${minYear}–${maxYear}`
      );
    }
    return map;
  }, []);

  const handleMarkBook = (bookId: string, totalChapters: number, read: boolean) => {
    const updates: BatchChapterUpdate[] = Array.from({ length: totalChapters }, (_, i) => ({
      bookId,
      chapter: i + 1,
      read,
    }));
    onBatchSetRead(updates);
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch pb-6 border-b border-[var(--line)]">
        <div className="md:col-span-8 flex flex-col justify-center space-y-3">
          <div className="text-xs text-[var(--ink-muted)]">
            Plan 4-letni · Dokładna kolejność 13 etapów
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[var(--ink)] text-balance">
            Kolejność ksiąg w planie czteroletnim
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
            Ewangelia Mateusza, Dzieje Apostolskie, Tora, Ewangelia Marka, Listy Pawła,
            księgi historyczne, Ewangelia Łukasza, reszta listów apostolskich, księgi mądrościowe,
            Ewangelia Jana, Apokalipsa, księgi prorockie i pozostałe księgi.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border rounded-md transition-colors cursor-pointer ${
                editMode
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white dark:text-[#11100E]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {editMode
                ? 'Tryb edycji zaznaczeń: WŁĄCZONY (kliknięcie zapisuje w D1)'
                : 'Włącz tryb edycji zaznaczeń (szybkie odznaczanie)'}
            </button>
          </div>
        </div>
        <div className="md:col-span-4 border border-[var(--line)] bg-[var(--surface-muted)] overflow-hidden min-h-[140px]">
          <img
            src="/src/assets/images/scripture_study_desk_1798301804573.jpg"
            alt="Biurko do studium Pisma Świętego z książką, mosiężną zakładką i herbatą"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
        {PLAN_SECTIONS.map((section) => {
          const books = BIBLE_BOOKS.filter((b) => b.section === section.id);
          const totalInSection = books.reduce((s, b) => s + b.chapters, 0);
          let completedInSection = 0;
          for (const b of books) {
            for (let ch = 1; ch <= b.chapters; ch++) {
              if (isChapterRead(b.id, ch)) completedInSection++;
            }
          }
          const pct = Math.round((completedInSection / Math.max(1, totalInSection)) * 100);
          const isOpen = openSectionId === section.id;

          return (
            <div key={section.id} className="bg-[var(--canvas)]">
              <button
                type="button"
                onClick={() => setOpenSectionId(isOpen ? '' : section.id)}
                className="w-full py-5 px-2 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-[var(--surface-muted)]/40 transition-colors cursor-pointer"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                    <span className="tabular-nums font-medium text-[var(--accent)]">
                      {String(section.order).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{sectionYearLabels.get(section.id) || `Rok ${section.yearGroup}`}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{books.length} {books.length === 1 ? 'księga' : books.length < 5 ? 'księgi' : 'ksiąg'}</span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-[var(--ink)]">
                    {section.title}
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">{section.description}</p>
                </div>

                <div className="flex items-center gap-5 shrink-0">
                  <div className="text-right space-y-1">
                    <div className="text-xs font-medium text-[var(--ink)] tabular-nums">
                      {completedInSection} / {totalInSection} ({pct}%)
                    </div>
                    <div className="w-28 h-1 bg-[var(--surface-muted)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[var(--ink-muted)]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="pb-8 pt-2 px-2 space-y-6">
                  {books.map((book) => {
                    let bookRead = 0;
                    for (let ch = 1; ch <= book.chapters; ch++) {
                      if (isChapterRead(book.id, ch)) bookRead++;
                    }
                    return (
                      <div key={book.id} className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-[var(--ink)]">
                            {book.name}
                            {book.isDeuterocanonical && (
                              <span className="ml-2 text-xs font-normal text-[var(--ink-muted)]">
                                (deuterokanoniczna)
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                              {bookRead} / {book.chapters} rozdziałów
                            </span>
                            <button
                              type="button"
                              onClick={() => handleMarkBook(book.id, book.chapters, true)}
                              disabled={bookRead === book.chapters}
                              className="px-2 py-1 text-[11px] font-medium border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] rounded hover:opacity-90 disabled:opacity-40 cursor-pointer"
                            >
                              Zaznacz księgę
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMarkBook(book.id, book.chapters, false)}
                              disabled={bookRead === 0}
                              className="px-2 py-1 text-[11px] font-medium border border-[var(--line)] text-[var(--ink-secondary)] rounded hover:text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                            >
                              Wyczyść
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-6 sm:grid-cols-10 md:grid-cols-12 lg:grid-cols-14 gap-1.5">
                          {Array.from({ length: book.chapters }, (_, i) => i + 1).map((ch) => {
                            const read = isChapterRead(book.id, ch);
                            return (
                              <button
                                key={ch}
                                type="button"
                                onClick={() => {
                                  if (editMode) {
                                    onToggleRead(book.id, ch);
                                  } else {
                                    onOpenChapter(book.id, ch);
                                  }
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  onToggleRead(book.id, ch);
                                }}
                                title={
                                  editMode
                                    ? `${book.name} ${ch} — kliknij, aby zaznaczyć/odznaczyć w D1`
                                    : `${book.name} ${ch} — kliknij, aby otworzyć (prawy przycisk: oznacz jako przeczytany)`
                                }
                                className={`h-9 text-xs font-medium tabular-nums border transition-colors cursor-pointer ${
                                  read
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[#fde047]'
                                    : editMode
                                    ? 'border-dashed border-[var(--accent)]/60 bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--accent-soft)]/50'
                                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink-muted)]'
                                }`}
                              >
                                {ch}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface TracksViewProps {
  planMode: PlanMode;
  tracks: PlanTrack[];
  isChapterRead: (bookId: string, chapter: number) => boolean;
  getChapterNote: (bookId: string, chapter: number) => string;
  onToggleRead: (bookId: string, chapter: number) => void;
  onBatchSetRead: (updates: BatchChapterUpdate[]) => void;
  onOpenChapter: (bookId: string, chapter: number) => void;
  onSwitchPlan: (mode: PlanMode) => void;
  onDownloadPdf: () => void;
  isGeneratingPdf: boolean;
}

export function TracksView({
  planMode,
  tracks,
  isChapterRead,
  getChapterNote,
  onToggleRead,
  onBatchSetRead,
  onOpenChapter,
  onSwitchPlan,
  onDownloadPdf,
  isGeneratingPdf,
}: TracksViewProps) {
  const [activeTrackId, setActiveTrackId] = useState<number>(1);
  const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [query, setQuery] = useState('');

  const activeTrack = tracks.find((t) => t.id === activeTrackId) || tracks[0];

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeTrack.chapters
      .map((ch, idx) => ({
        ...ch,
        day: idx + 1,
        read: isChapterRead(ch.bookId, ch.chapter),
        hasNote: Boolean(getChapterNote(ch.bookId, ch.chapter)),
      }))
      .filter((item) => {
        if (filter === 'unread' && item.read) return false;
        if (filter === 'read' && !item.read) return false;
        if (!q) return true;
        return (
          item.bookName.toLowerCase().includes(q) ||
          item.bookAbbr.toLowerCase().includes(q) ||
          `${item.bookName} ${item.chapter}`.toLowerCase().includes(q) ||
          `dzień ${item.day}`.includes(q)
        );
      });
  }, [activeTrack, filter, getChapterNote, isChapterRead, query]);

  const handleBulkVisible = (read: boolean) => {
    const slice = filteredChapters.slice(0, 365);
    const updates: BatchChapterUpdate[] = slice.map((item) => ({
      bookId: item.bookId,
      chapter: item.chapter,
      read,
    }));
    if (updates.length > 0) {
      onBatchSetRead(updates);
    }
  };

  const activePlanMeta = getReadingPlanMeta(planMode);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[var(--line)]">
        <div className="space-y-2">
          <div className="text-xs text-[var(--ink-muted)]">
            {activePlanMeta.name} · {tracks.length}{' '}
            {tracks.length === 1 ? 'tor' : tracks.length < 5 ? 'tory' : 'torów'} ·{' '}
            {activePlanMeta.durationLabel}
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[var(--ink)]">
            Harmonogram: {activePlanMeta.name}
          </h1>
          <p className="text-xs text-[var(--ink-muted)] max-w-2xl">
            {activePlanMeta.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={isGeneratingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] hover:opacity-90 transition-opacity rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isGeneratingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <FileDown className="w-3.5 h-3.5 text-[var(--accent)]" />
            )}
            {isGeneratingPdf ? 'Generowanie PDF…' : 'Pobierz schemat PDF'}
          </button>
        </div>
      </div>

      {/* All 9 reading plans selector */}
      <div className="flex flex-wrap gap-1.5">
        {READING_PLANS.map((plan) => {
          const active = plan.id === planMode;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => onSwitchPlan(plan.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white dark:text-[#11100E] shadow-sm'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              {plan.shortName}
            </button>
          );
        })}
      </div>

      {/* Track selector tabs */}
      <div
        className={`grid grid-cols-1 gap-3 ${
          tracks.length === 1
            ? 'sm:grid-cols-1 max-w-md'
            : tracks.length === 3
            ? 'sm:grid-cols-3'
            : 'sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {tracks.map((track) => {
          const done = track.chapters.filter((c) => isChapterRead(c.bookId, c.chapter)).length;
          const isSelected = track.id === activeTrack.id;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => setActiveTrackId(track.id)}
              className={`text-left p-4 border transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60'
              }`}
            >
              <div className="text-sm font-semibold text-[var(--ink)] truncate">{track.shortName}</div>
              <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                {done} / {track.chapters.length} rozdziałów
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected track exact range description */}
      <div className="text-xs text-[var(--ink-secondary)] px-1">
        <span className="font-semibold text-[var(--ink)]">{activeTrack.name}:</span>{' '}
        {activeTrack.description}
      </div>

      {/* Filter, search & bulk edit bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj księgi, rozdziału lub dnia…"
            className="w-full pl-9 pr-3 py-2 text-sm border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] rounded-md"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filteredChapters.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => handleBulkVisible(true)}
                className="px-2.5 py-1.5 text-xs font-medium border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)] hover:opacity-90 rounded-md cursor-pointer whitespace-nowrap"
              >
                Zaznacz widoczne
              </button>
              <button
                type="button"
                onClick={() => handleBulkVisible(false)}
                className="px-2.5 py-1.5 text-xs font-medium border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] rounded-md cursor-pointer whitespace-nowrap"
              >
                Odznacz widoczne
              </button>
            </>
          )}

          <div className="flex items-center gap-1 p-1 bg-[var(--surface-muted)] rounded-md">
            {([
              ['all', 'Wszystkie'],
              ['unread', 'Do przeczytania'],
              ['read', 'Przeczytane'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filter === val
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chapter table */}
      <div className="border-y border-[var(--line)] divide-y divide-[var(--line)]">
        {filteredChapters.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-4 py-3 px-2 hover:bg-[var(--surface-muted)]/40 transition-colors"
          >
            <button
              type="button"
              onClick={() => onOpenChapter(item.bookId, item.chapter)}
              className="flex items-center gap-4 min-w-0 flex-1 text-left cursor-pointer"
            >
              <span className="text-xs font-mono tabular-nums text-[var(--ink-muted)] w-16 shrink-0">
                Dzień {item.day}
              </span>
              <span className="text-sm font-medium text-[var(--ink)] truncate">
                {item.bookName} {item.chapter}
              </span>
              {item.hasNote && (
                <StickyNote
                  className="w-3.5 h-3.5 text-[var(--accent)] shrink-0"
                  aria-label="Rozdział ma zapisaną notatkę"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => onToggleRead(item.bookId, item.chapter)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-md transition-colors shrink-0 cursor-pointer ${
                item.read
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)] dark:text-[#fde047]'
                  : 'border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {item.read ? 'Przeczytany' : 'Oznacz'}
            </button>
          </div>
        ))}
        {filteredChapters.length === 0 && (
          <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
            Brak rozdziałów pasujących do wybranego filtra.
          </div>
        )}
      </div>
    </div>
  );
}
