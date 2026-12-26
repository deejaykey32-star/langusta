import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface PlayerTimeSnapshot {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
}

export interface SyncedYouTubePlayerHandle {
  seekTo: (seconds: number) => void;
  play: () => void;
  pause: () => void;
}

interface SyncedYouTubePlayerProps {
  videoId: string;
  title: string;
  onTimeUpdate: (snapshot: PlayerTimeSnapshot) => void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export const SyncedYouTubePlayer = forwardRef<
  SyncedYouTubePlayerHandle,
  SyncedYouTubePlayerProps
>(function SyncedYouTubePlayer({ videoId, title, onTimeUpdate }, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const readyRef = useRef(false);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;

  useImperativeHandle(ref, () => ({
    seekTo(seconds: number) {
      if (playerRef.current && readyRef.current) {
        try {
          playerRef.current.seekTo(Math.max(0, seconds), true);
        } catch {
          // ignore player error
        }
      }
    },
    play() {
      if (playerRef.current && readyRef.current) {
        try {
          playerRef.current.playVideo();
        } catch {
          // ignore
        }
      }
    },
    pause() {
      if (playerRef.current && readyRef.current) {
        try {
          playerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }
    },
  }));

  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | undefined;

    async function initPlayer() {
      await loadYouTubeIframeApi();
      if (cancelled || !containerRef.current || !window.YT?.Player) return;

      // Clear previous iframe target cleanly
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
        readyRef.current = false;
      }

      const mountEl = document.createElement('div');
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(mountEl);

      playerRef.current = new window.YT.Player(mountEl, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          hl: 'pl',
        },
        events: {
          onReady: (ev: any) => {
            if (cancelled) return;
            readyRef.current = true;
            const duration = Number(ev.target.getDuration?.() || 0);
            onTimeUpdateRef.current({
              currentTime: 0,
              duration,
              isPlaying: false,
              playbackRate: 1,
            });
          },
          onStateChange: (ev: any) => {
            if (cancelled) return;
            const playing = ev.data === window.YT?.PlayerState?.PLAYING;
            const currentTime = Number(ev.target.getCurrentTime?.() || 0);
            const duration = Number(ev.target.getDuration?.() || 0);
            const playbackRate = Number(ev.target.getPlaybackRate?.() || 1);
            onTimeUpdateRef.current({ currentTime, duration, isPlaying: playing, playbackRate });
          },
        },
      });

      pollTimer = window.setInterval(() => {
        if (!playerRef.current || !readyRef.current) return;
        try {
          const state = playerRef.current.getPlayerState?.();
          const isPlaying = state === window.YT?.PlayerState?.PLAYING;
          const currentTime = Number(playerRef.current.getCurrentTime?.() || 0);
          const duration = Number(playerRef.current.getDuration?.() || 0);
          const playbackRate = Number(playerRef.current.getPlaybackRate?.() || 1);
          onTimeUpdateRef.current({ currentTime, duration, isPlaying, playbackRate });
        } catch {
          // ignore transient iframe errors
        }
      }, 65);
    }

    void initPlayer();

    return () => {
      cancelled = true;
      if (pollTimer) window.clearInterval(pollTimer);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
        readyRef.current = false;
      }
    };
  }, [videoId]);

  return (
    <div className="relative w-full aspect-video bg-[#11100E] overflow-hidden border border-[var(--line)]">
      <div ref={containerRef} className="w-full h-full" aria-label={title} />
    </div>
  );
});
