import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOOKS_BY_ID, type TranslationOption } from '../data/bibleBooks';
import { getTodayIso, type PlanMode } from '../data/readingPlans';

export type ThemeMode = 'light' | 'dark';
export type TranslationCode = TranslationOption['code'];

export const DEFAULT_SYNC_CODE = 'LANGUSTA-MAIN';

export interface CustomPlanItem {
  id: string;
  title: string;
  content: string;
  bookId: string | null;
  chapter: number | null;
  isCompleted: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomPlanItemDraft {
  id?: string;
  title: string;
  content?: string;
  bookId?: string | null;
  chapter?: number | null;
  isCompleted?: boolean;
  sortOrder?: number;
}

export interface BatchChapterUpdate {
  bookId: string;
  chapter: number;
  read: boolean;
}

interface LocalState {
  planMode: PlanMode;
  theme: ThemeMode;
  translation: TranslationCode;
  startDate: string;
  lastBookId: string;
  lastChapter: number;
  selectedDay: number;
  books: Record<string, number[]>;
  notes: Record<string, string>;
  items: CustomPlanItem[];
}

const LOCAL_STORAGE_KEY = 'bible-plan-local-v2';
const LEGACY_LOCAL_STORAGE_KEY = 'bible-plan-local-v1';
const THEME_STORAGE_KEY = 'bible-plan-theme';
const CUSTOM_SYNC_CODE_STORAGE_KEY = 'bible-plan-custom-sync-code-v2';

function normalizeCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 64) return null;
  return cleaned;
}

function readUrlParam(name: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

function resolveInitialSyncCode(): string {
  const fromUrl = normalizeCode(readUrlParam('code'));
  if (fromUrl) {
    try {
      if (fromUrl !== DEFAULT_SYNC_CODE) {
        localStorage.setItem(CUSTOM_SYNC_CODE_STORAGE_KEY, fromUrl);
      }
    } catch {
      // ignore storage quota errors
    }
    return fromUrl;
  }
  try {
    const savedCustom = normalizeCode(localStorage.getItem(CUSTOM_SYNC_CODE_STORAGE_KEY));
    if (savedCustom) return savedCustom;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SYNC_CODE;
}

function readInitialThemeFromUrl(): ThemeMode | null {
  const raw = (readUrlParam('theme') || '').trim().toLowerCase();
  if (raw === 'dark') return 'dark';
  if (raw === 'light') return 'light';
  return null;
}

function loadInitialLocalState(): LocalState {
  const urlTheme = readInitialThemeFromUrl();
  const defaultTheme: ThemeMode =
    urlTheme ??
    (typeof window !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light');

  const fallback: LocalState = {
    planMode: '4year',
    theme: defaultTheme,
    translation: 'UBG18',
    startDate: getTodayIso(),
    lastBookId: 'mt',
    lastChapter: 1,
    selectedDay: 1,
    books: {},
    notes: {},
    items: [],
  };

  try {
    const raw =
      localStorage.getItem(LOCAL_STORAGE_KEY) || localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalState>;
    const savedTheme =
      urlTheme ??
      (parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : defaultTheme);
    return {
      planMode: parsed.planMode === '1year' ? '1year' : '4year',
      theme: savedTheme,
      translation:
        parsed.translation === 'BW' || parsed.translation === 'BG'
          ? parsed.translation
          : 'UBG18',
      startDate:
        typeof parsed.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate)
          ? parsed.startDate
          : getTodayIso(),
      lastBookId:
        typeof parsed.lastBookId === 'string' && BOOKS_BY_ID[parsed.lastBookId]
          ? parsed.lastBookId
          : 'mt',
      lastChapter:
        typeof parsed.lastChapter === 'number' && parsed.lastChapter >= 1
          ? parsed.lastChapter
          : 1,
      selectedDay:
        typeof parsed.selectedDay === 'number' &&
        Number.isInteger(parsed.selectedDay) &&
        parsed.selectedDay >= 1
          ? Math.min(1460, parsed.selectedDay)
          : 1,
      books: parsed.books && typeof parsed.books === 'object' ? parsed.books : {},
      notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
      items: Array.isArray(parsed.items) ? parsed.items : [],
    };
  } catch {
    return fallback;
  }
}

function applyThemeToDom(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage quota errors
  }
}

function notifyParent(type: string, payload: Record<string, unknown>): void {
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      window.parent.postMessage({ type, ...payload }, '*');
    }
  } catch {
    // ignore cross-origin issues
  }
}

export function useReadingStore() {
  const [initial] = useState<LocalState>(() => loadInitialLocalState());
  const [syncCode, setSyncCodeState] = useState<string>(() => resolveInitialSyncCode());
  const [cloudConnected, setCloudConnected] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const [planMode, setPlanModeState] = useState<PlanMode>(initial.planMode);
  const [theme, setThemeState] = useState<ThemeMode>(initial.theme);
  const [translation, setTranslationState] = useState<TranslationCode>(initial.translation);
  const [startDate, setStartDateState] = useState<string>(initial.startDate);
  const [lastBookId, setLastBookIdState] = useState<string>(initial.lastBookId);
  const [lastChapter, setLastChapterState] = useState<number>(initial.lastChapter);
  const [selectedDay, setSelectedDayState] = useState<number>(initial.selectedDay);
  const [booksMap, setBooksMap] = useState<Record<string, number[]>>(initial.books);
  const [chapterNotes, setChapterNotes] = useState<Record<string, string>>(initial.notes);
  const [customItems, setCustomItems] = useState<CustomPlanItem[]>(initial.items);

  const stateRef = useRef({
    syncCode,
    planMode,
    theme,
    translation,
    startDate,
    lastBookId,
    lastChapter,
    selectedDay,
    booksMap,
    chapterNotes,
    customItems,
  });
  stateRef.current = {
    syncCode,
    planMode,
    theme,
    translation,
    startDate,
    lastBookId,
    lastChapter,
    selectedDay,
    booksMap,
    chapterNotes,
    customItems,
  };

  useEffect(() => {
    applyThemeToDom(theme);
    notifyParent('LANGUSTA_THEME_CHANGED', { theme });
  }, [theme]);

  // Listen for live theme / sync code messages from parent portal (widokinaraj.pl)
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'DROGA365_SET_THEME' && (data.theme === 'dark' || data.theme === 'light')) {
        setThemeState(data.theme);
        applyThemeToDom(data.theme);
      }
      if (data.type === 'DROGA365_SET_SYNC_CODE' && typeof data.code === 'string') {
        const cleaned = normalizeCode(data.code);
        if (cleaned) {
          setSyncCodeState(cleaned);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    try {
      const payload: LocalState = {
        planMode,
        theme,
        translation,
        startDate,
        lastBookId,
        lastChapter,
        selectedDay,
        books: booksMap,
        notes: chapterNotes,
        items: customItems,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore localStorage limits
    }
  }, [
    planMode,
    theme,
    translation,
    startDate,
    lastBookId,
    lastChapter,
    selectedDay,
    booksMap,
    chapterNotes,
    customItems,
  ]);

  const persistProfile = useCallback(
    async (overrides: Partial<Pick<LocalState, 'planMode' | 'theme' | 'translation' | 'startDate' | 'lastBookId' | 'lastChapter' | 'selectedDay'>>) => {
      const cur = stateRef.current;
      try {
        const res = await fetch('/api/progress', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syncCode: cur.syncCode,
            planMode: overrides.planMode ?? cur.planMode,
            theme: overrides.theme ?? cur.theme,
            translation: overrides.translation ?? cur.translation,
            startDate: overrides.startDate ?? cur.startDate,
            lastBookId: overrides.lastBookId ?? cur.lastBookId,
            lastChapter: overrides.lastChapter ?? cur.lastChapter,
            selectedDay: overrides.selectedDay ?? cur.selectedDay,
          }),
        });
        if (res.ok) {
          setCloudConnected(true);
          setSyncError(null);
        }
      } catch {
        // local mirror already updated
      }
    },
    []
  );

  // Load authoritative state from Cloudflare D1 (never overwrite remote with empty local)
  const syncWithCloud = useCallback(async (code: string) => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch(`/api/progress?code=${encodeURIComponent(code)}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        exists?: boolean;
        profile?: {
          planMode?: PlanMode;
          theme?: ThemeMode;
          translation?: TranslationCode;
          startDate?: string;
          lastBookId?: string;
          lastChapter?: number;
          selectedDay?: number;
        } | null;
        books?: Record<string, number[]>;
        notes?: Record<string, string>;
        items?: CustomPlanItem[];
      };

      if (!data.exists) {
        // Create profile in D1 on first visit to this code
        const cur = stateRef.current;
        await fetch('/api/progress', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syncCode: code,
            planMode: cur.planMode,
            theme: cur.theme,
            translation: cur.translation,
            startDate: cur.startDate,
            lastBookId: cur.lastBookId,
            lastChapter: cur.lastChapter,
            selectedDay: cur.selectedDay,
          }),
        });
        setBooksMap({});
        setChapterNotes({});
        setCustomItems([]);
      } else {
        if (data.profile) {
          if (data.profile.planMode === '4year' || data.profile.planMode === '1year') {
            setPlanModeState(data.profile.planMode);
          }
          const urlTheme = readInitialThemeFromUrl();
          if (!urlTheme && (data.profile.theme === 'light' || data.profile.theme === 'dark')) {
            setThemeState(data.profile.theme);
          }
          if (
            data.profile.translation === 'UBG18' ||
            data.profile.translation === 'BW' ||
            data.profile.translation === 'BG'
          ) {
            setTranslationState(data.profile.translation);
          }
          if (
            typeof data.profile.startDate === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(data.profile.startDate)
          ) {
            setStartDateState(data.profile.startDate);
          }
          if (typeof data.profile.lastBookId === 'string' && BOOKS_BY_ID[data.profile.lastBookId]) {
            setLastBookIdState(data.profile.lastBookId);
          }
          if (
            typeof data.profile.lastChapter === 'number' &&
            data.profile.lastChapter >= 1 &&
            data.profile.lastChapter <= 150
          ) {
            setLastChapterState(data.profile.lastChapter);
          }
          if (
            typeof data.profile.selectedDay === 'number' &&
            Number.isInteger(data.profile.selectedDay) &&
            data.profile.selectedDay >= 1
          ) {
            setSelectedDayState(Math.min(1460, data.profile.selectedDay));
          }
        }
        setBooksMap(data.books && typeof data.books === 'object' ? data.books : {});
        setChapterNotes(data.notes && typeof data.notes === 'object' ? data.notes : {});
        setCustomItems(Array.isArray(data.items) ? data.items : []);
      }

      setCloudConnected(true);
      setSyncError(null);
    } catch {
      setCloudConnected(false);
      setSyncError('Tryb lokalny — nie udało się połączyć z bazą Cloudflare D1.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    void syncWithCloud(syncCode);
    notifyParent('LANGUSTA_SYNC_CODE_CHANGED', { code: syncCode });
  }, [syncCode, syncWithCloud]);

  const setPlanMode = useCallback(
    (mode: PlanMode) => {
      setPlanModeState(mode);
      void persistProfile({ planMode: mode });
    },
    [persistProfile]
  );

  const setTheme = useCallback(
    (next: ThemeMode) => {
      setThemeState(next);
      applyThemeToDom(next);
      void persistProfile({ theme: next });
    },
    [persistProfile]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [setTheme, theme]);

  const setTranslation = useCallback(
    (code: TranslationCode) => {
      setTranslationState(code);
      void persistProfile({ translation: code });
    },
    [persistProfile]
  );

  const setStartDate = useCallback(
    (iso: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      setStartDateState(iso);
      void persistProfile({ startDate: iso });
    },
    [persistProfile]
  );

  const setSelectedDay = useCallback(
    (day: number) => {
      const safeDay = Math.max(1, Math.min(1460, Math.round(day)));
      setSelectedDayState(safeDay);
      void persistProfile({ selectedDay: safeDay });
    },
    [persistProfile]
  );

  const setLastOpened = useCallback(
    (bookId: string, chapter: number) => {
      const book = BOOKS_BY_ID[bookId];
      if (!book) return;
      const safeChapter = Math.max(1, Math.min(book.chapters, chapter));
      setLastBookIdState(bookId);
      setLastChapterState(safeChapter);
      void persistProfile({ lastBookId: bookId, lastChapter: safeChapter });
    },
    [persistProfile]
  );

  const completedSet = useMemo(() => {
    const set = new Set<string>();
    for (const [bookId, chapters] of Object.entries(booksMap)) {
      for (const ch of chapters) {
        set.add(`${bookId}_${ch}`);
      }
    }
    return set;
  }, [booksMap]);

  const isChapterRead = useCallback(
    (bookId: string, chapter: number) => completedSet.has(`${bookId}_${chapter}`),
    [completedSet]
  );

  const toggleChapterRead = useCallback(async (bookId: string, chapter: number) => {
    const book = BOOKS_BY_ID[bookId];
    if (!book || chapter < 1 || chapter > book.chapters) return;

    const current = stateRef.current.booksMap[bookId] || [];
    const exists = current.includes(chapter);
    const nextRead = !exists;
    const nextChapters = exists
      ? current.filter((c) => c !== chapter)
      : Array.from(new Set([...current, chapter])).sort((a, b) => a - b).slice(0, 150);

    setBooksMap((prev) => {
      const copy = { ...prev };
      if (nextChapters.length === 0) {
        delete copy[bookId];
      } else {
        copy[bookId] = nextChapters;
      }
      return copy;
    });

    setIsSyncing(true);
    try {
      const res = await fetch('/api/progress/chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncCode: stateRef.current.syncCode,
          bookId,
          chapter,
          read: nextRead,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCloudConnected(true);
      setSyncError(null);
    } catch {
      setSyncError('Zapisano lokalnie — nie udało się zaktualizować rozdziału w D1.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const setChaptersReadBatch = useCallback(async (updates: BatchChapterUpdate[]) => {
    const clean = updates.filter((u) => {
      const b = BOOKS_BY_ID[u.bookId];
      return b && u.chapter >= 1 && u.chapter <= b.chapters;
    });
    if (clean.length === 0) return;

    setBooksMap((prev) => {
      const copy: Record<string, number[]> = {};
      for (const [k, v] of Object.entries(prev)) {
        copy[k] = [...v];
      }
      for (const u of clean) {
        const set = new Set(copy[u.bookId] || []);
        if (u.read) {
          set.add(u.chapter);
        } else {
          set.delete(u.chapter);
        }
        if (set.size === 0) {
          delete copy[u.bookId];
        } else {
          copy[u.bookId] = Array.from(set).sort((a, b) => a - b).slice(0, 150);
        }
      }
      return copy;
    });

    setIsSyncing(true);
    try {
      const res = await fetch('/api/progress/chapters-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncCode: stateRef.current.syncCode,
          items: clean,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCloudConnected(true);
      setSyncError(null);
    } catch {
      setSyncError('Zapisano lokalnie — zbiorczy zapis w D1 nie powiódł się.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const getChapterNote = useCallback(
    (bookId: string, chapter: number) => chapterNotes[`${bookId}_${chapter}`] || '',
    [chapterNotes]
  );

  const saveChapterNote = useCallback(
    async (bookId: string, chapter: number, rawNote: string): Promise<boolean> => {
      const key = `${bookId}_${chapter}`;
      const noteText = rawNote.trim().slice(0, 4000);

      setChapterNotes((prev) => {
        const copy = { ...prev };
        if (!noteText) {
          delete copy[key];
        } else {
          copy[key] = noteText;
        }
        return copy;
      });

      setIsSyncing(true);
      try {
        const res = await fetch('/api/progress/note', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syncCode: stateRef.current.syncCode,
            bookId,
            chapter,
            noteText,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setCloudConnected(true);
        setSyncError(null);
        return true;
      } catch {
        setSyncError('Notatkę zapisano lokalnie — synchronizacja z D1 nie powiodła się.');
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  const saveCustomItem = useCallback(
    async (draft: CustomPlanItemDraft): Promise<CustomPlanItem | null> => {
      const title = draft.title.trim().slice(0, 200);
      if (!title) return null;
      const content = (draft.content ?? '').trim().slice(0, 4000);
      const id =
        draft.id && /^[a-zA-Z0-9_-]{6,80}$/.test(draft.id)
          ? draft.id
          : typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const optimistic: CustomPlanItem = {
        id,
        title,
        content,
        bookId: draft.bookId ?? null,
        chapter: typeof draft.chapter === 'number' ? draft.chapter : null,
        isCompleted: Boolean(draft.isCompleted),
        sortOrder: typeof draft.sortOrder === 'number' ? draft.sortOrder : 0,
        updatedAt: new Date().toISOString(),
      };

      setCustomItems((prev) => {
        const idx = prev.findIndex((i) => i.id === id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...prev[idx], ...optimistic };
          return copy;
        }
        return [optimistic, ...prev];
      });

      setIsSyncing(true);
      try {
        const res = await fetch('/api/progress/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            syncCode: stateRef.current.syncCode,
            id,
            title,
            content,
            bookId: optimistic.bookId,
            chapter: optimistic.chapter,
            isCompleted: optimistic.isCompleted,
            sortOrder: optimistic.sortOrder,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { item?: CustomPlanItem };
        if (data.item) {
          setCustomItems((prev) => prev.map((i) => (i.id === id ? data.item! : i)));
        }
        setCloudConnected(true);
        setSyncError(null);
        return data.item ?? optimistic;
      } catch {
        setSyncError('Element zapisano lokalnie — nie udało się zapisać w D1.');
        return optimistic;
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  const toggleCustomItem = useCallback(
    async (id: string) => {
      const existing = stateRef.current.customItems.find((i) => i.id === id);
      if (!existing) return;
      await saveCustomItem({
        ...existing,
        isCompleted: !existing.isCompleted,
      });
    },
    [saveCustomItem]
  );

  const deleteCustomItem = useCallback(async (id: string) => {
    setCustomItems((prev) => prev.filter((i) => i.id !== id));
    setIsSyncing(true);
    try {
      const res = await fetch(
        `/api/progress/items?code=${encodeURIComponent(stateRef.current.syncCode)}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCloudConnected(true);
      setSyncError(null);
    } catch {
      setSyncError('Nie udało się usunąć elementu z D1.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const switchSyncCode = useCallback(async (rawCode: string): Promise<boolean> => {
    const cleaned = normalizeCode(rawCode);
    if (!cleaned) {
      setSyncError('Kod synchronizacji musi mieć od 4 do 64 znaków (litery, cyfry, - lub _).');
      return false;
    }
    try {
      if (cleaned === DEFAULT_SYNC_CODE) {
        localStorage.removeItem(CUSTOM_SYNC_CODE_STORAGE_KEY);
      } else {
        localStorage.setItem(CUSTOM_SYNC_CODE_STORAGE_KEY, cleaned);
      }
    } catch {
      // ignore
    }
    setSyncCodeState(cleaned);
    return true;
  }, []);

  const resetToDefaultSyncCode = useCallback(() => {
    try {
      localStorage.removeItem(CUSTOM_SYNC_CODE_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSyncCodeState(DEFAULT_SYNC_CODE);
  }, []);

  return {
    syncCode,
    cloudConnected,
    isSyncing,
    syncError,
    planMode,
    theme,
    translation,
    startDate,
    lastBookId,
    lastChapter,
    selectedDay,
    booksMap,
    completedSet,
    totalReadCount: completedSet.size,
    chapterNotes,
    notesCount: Object.keys(chapterNotes).length,
    customItems,
    setPlanMode,
    setTheme,
    toggleTheme,
    setTranslation,
    setStartDate,
    setSelectedDay,
    setLastOpened,
    isChapterRead,
    toggleChapterRead,
    setChaptersReadBatch,
    getChapterNote,
    saveChapterNote,
    saveCustomItem,
    toggleCustomItem,
    deleteCustomItem,
    switchSyncCode,
    resetToDefaultSyncCode,
    refreshFromCloud: () => syncWithCloud(syncCode),
  };
}
