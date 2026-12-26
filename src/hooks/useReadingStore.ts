import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOOKS_BY_ID, type TranslationOption } from '../data/bibleBooks';
import { getTodayIso, type PlanMode } from '../data/readingPlans';

export type ThemeMode = 'light' | 'dark';
export type TranslationCode = TranslationOption['code'];

interface LocalState {
  planMode: PlanMode;
  theme: ThemeMode;
  translation: TranslationCode;
  startDate: string;
  lastBookId: string;
  lastChapter: number;
  books: Record<string, number[]>;
}

const LOCAL_STORAGE_KEY = 'bible-plan-local-v1';
const THEME_STORAGE_KEY = 'bible-plan-theme';
const SYNC_CODE_STORAGE_KEY = 'bible-plan-sync-code-v1';

function generateSyncCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) => {
    const arr = new Uint8Array(len);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, (b) => chars[b % chars.length]).join('');
  };
  return `LANG-${part(4)}-${part(4)}`;
}

function loadOrCreateSyncCode(): string {
  try {
    const existing = localStorage.getItem(SYNC_CODE_STORAGE_KEY);
    if (existing && /^[A-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const created = generateSyncCode();
    localStorage.setItem(SYNC_CODE_STORAGE_KEY, created);
    return created;
  } catch {
    return generateSyncCode();
  }
}

function loadInitialLocalState(): LocalState {
  const defaultTheme: ThemeMode =
    typeof window !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light';

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      return {
        planMode: '4year',
        theme: defaultTheme,
        translation: 'UBG18',
        startDate: getTodayIso(),
        lastBookId: 'mt',
        lastChapter: 1,
        books: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalState>;
    const savedTheme =
      parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : defaultTheme;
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
      books: parsed.books && typeof parsed.books === 'object' ? parsed.books : {},
    };
  } catch {
    return {
      planMode: '4year',
      theme: defaultTheme,
      translation: 'UBG18',
      startDate: getTodayIso(),
      lastBookId: 'mt',
      lastChapter: 1,
      books: {},
    };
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

export function useReadingStore() {
  const [initial] = useState<LocalState>(() => loadInitialLocalState());
  const [syncCode, setSyncCodeState] = useState<string>(() => loadOrCreateSyncCode());
  const [cloudConnected, setCloudConnected] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const [planMode, setPlanModeState] = useState<PlanMode>(initial.planMode);
  const [theme, setThemeState] = useState<ThemeMode>(initial.theme);
  const [translation, setTranslationState] = useState<TranslationCode>(initial.translation);
  const [startDate, setStartDateState] = useState<string>(initial.startDate);
  const [lastBookId, setLastBookIdState] = useState<string>(initial.lastBookId);
  const [lastChapter, setLastChapterState] = useState<number>(initial.lastChapter);
  const [booksMap, setBooksMap] = useState<Record<string, number[]>>(initial.books);

  const stateRef = useRef({
    syncCode,
    planMode,
    theme,
    translation,
    startDate,
    lastBookId,
    lastChapter,
    booksMap,
  });
  stateRef.current = {
    syncCode,
    planMode,
    theme,
    translation,
    startDate,
    lastBookId,
    lastChapter,
    booksMap,
  };

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    try {
      const payload: LocalState = {
        planMode,
        theme,
        translation,
        startDate,
        lastBookId,
        lastChapter,
        books: booksMap,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore localStorage limits
    }
  }, [planMode, theme, translation, startDate, lastBookId, lastChapter, booksMap]);

  // Initial sync with Cloudflare D1 on mount or when syncCode changes
  const syncWithCloud = useCallback(async (code: string, mergeLocal = true) => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const cur = stateRef.current;
      const res = mergeLocal
        ? await fetch('/api/progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              syncCode: code,
              profile: {
                planMode: cur.planMode,
                theme: cur.theme,
                translation: cur.translation,
                startDate: cur.startDate,
                lastBookId: cur.lastBookId,
                lastChapter: cur.lastChapter,
              },
              books: cur.booksMap,
            }),
          })
        : await fetch(`/api/progress?code=${encodeURIComponent(code)}`);

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        profile?: {
          planMode?: PlanMode;
          theme?: ThemeMode;
          translation?: TranslationCode;
          startDate?: string;
          lastBookId?: string;
          lastChapter?: number;
        } | null;
        books?: Record<string, number[]>;
      };

      if (data.profile) {
        if (data.profile.planMode === '4year' || data.profile.planMode === '1year') {
          setPlanModeState(data.profile.planMode);
        }
        if (data.profile.theme === 'light' || data.profile.theme === 'dark') {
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
      }

      if (data.books && typeof data.books === 'object') {
        setBooksMap(data.books);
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
    void syncWithCloud(syncCode, true);
  }, [syncCode, syncWithCloud]);

  const persistProfile = useCallback(
    async (overrides: Partial<Omit<LocalState, 'books'>>) => {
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
      setSyncError('Zapisano lokalnie — synchronizacja z D1 ponowi się automatycznie.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const switchSyncCode = useCallback(async (rawCode: string): Promise<boolean> => {
    const cleaned = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleaned.length < 4 || cleaned.length > 64) {
      setSyncError('Kod synchronizacji musi mieć od 4 do 64 znaków (litery, cyfry, - lub _).');
      return false;
    }
    try {
      localStorage.setItem(SYNC_CODE_STORAGE_KEY, cleaned);
    } catch {
      // ignore
    }
    setSyncCodeState(cleaned);
    return true;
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
    booksMap,
    completedSet,
    totalReadCount: completedSet.size,
    setPlanMode,
    setTheme,
    toggleTheme,
    setTranslation,
    setStartDate,
    setLastOpened,
    isChapterRead,
    toggleChapterRead,
    switchSyncCode,
    refreshFromCloud: () => syncWithCloud(syncCode, false),
  };
}
