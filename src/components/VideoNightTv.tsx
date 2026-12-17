import { useCallback, useEffect, useRef, useState } from "react";
import { AppleTrailerPlayer } from "@/components/AppleTrailerPlayer";
import {
  YoutubeTrailerPlayer,
  type YoutubeTrailerControls,
} from "@/components/YoutubeTrailerPlayer";
import {
  APPLE_TRAILER_LOOKUP_TIMEOUT_MS,
  resolveTrailerSource,
} from "@/lib/appleTrailerPlayback";
import { withBasePath } from "@/lib/basePath";
import { YOUTUBE_TRAILER_INITIAL_START_SECONDS } from "@/lib/youtubeEmbed";
import type { YoutubePlayerSample } from "@/lib/youtubePlayerApi";
import type { VideoNightFilm } from "@/lib/useVideoNight";
import program from "@/styles/filmClubProgram.module.css";
import s from "@/styles/videoNight.module.css";

interface Props {
  film: VideoNightFilm;
  playing: boolean;
  toggle: () => void;
  onFailure: () => void;
  preview: boolean;
}

// Share an in-flight lookup with the player. Only the URL is requested
// during a drag. The browser caches successful responses for ten minutes.
const pendingLookups = new Map<number, Promise<string | null>>();

async function fetchTrailer(id: number): Promise<string | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(),
    APPLE_TRAILER_LOOKUP_TIMEOUT_MS * 2,
  );
  try {
    const res = await fetch(withBasePath("/api/trailer/apple?movieId=" + id), {
      signal: controller.signal,
    });
    const data: unknown = res.ok ? await res.json() : null;
    return data &&
      typeof data === "object" &&
      "hlsUrl" in data &&
      typeof data.hlsUrl === "string"
      ? data.hlsUrl
      : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
    pendingLookups.delete(id);
  }
}

// 2001 has an iTunes preview (Apple ID 285993250), but no TV+ trailer shelf.
const spaceOdysseyPreview =
  "https://video-ssl.itunes.apple.com/itunes-assets/Video118/v4/b6/57/dd/b657dddf-c9e7-97b0-58c2-c9ddf25fb78a/mzvf_7913180744240007067.640x390.h264lc.U.p.m4v";

export function lookupTrailer(id: number) {
  if (id === 62) return Promise.resolve(spaceOdysseyPreview);
  const pending = pendingLookups.get(id);
  if (pending) return pending;
  const result = fetchTrailer(id);
  pendingLookups.set(id, result);
  return result;
}

export function VideoNightTv({
  film,
  playing,
  toggle,
  onFailure,
  preview,
}: Props) {
  const [appleHlsUrl, setAppleHlsUrl] = useState<string | null>();
  const [retry, setRetry] = useState(false);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const player = useRef<YoutubeTrailerControls>(null);
  const screen = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const lastTime = useRef(0);
  const { source, pending } = resolveTrailerSource({
    appleHlsUrl,
    appleFailed: false,
    youtubeId: film.trailerYoutubeId ?? null,
  });
  const kind = source?.kind;
  // The Apple cut of Blade Runner opens with a wide, static title card.
  const start = film.id === 78 ? 12 : YOUTUBE_TRAILER_INITIAL_START_SECONDS;

  // Reveal the first decoded frame during playback. The player still
  // checks sustained progress separately before cancelling its watchdog.
  useEffect(() => {
    if (kind !== "apple" || ready || blocked) return;
    const video = screen.current?.querySelector("video");
    if (!video?.requestVideoFrameCallback) return;
    let frame: number | undefined;
    const reveal = () => {
      if (frame !== undefined) video.cancelVideoFrameCallback(frame);
      frame = video.requestVideoFrameCallback(() => {
        if (!video.paused && !video.seeking && video.readyState >= 2)
          setReady(true);
      });
    };
    video.addEventListener("playing", reveal);
    return () => {
      video.removeEventListener("playing", reveal);
      if (frame !== undefined) video.cancelVideoFrameCallback(frame);
    };
  }, [kind, ready, retry, blocked]);

  useEffect(() => {
    // A native video can be composited separately from backdrop-filter.
    // Blend small samples of the visible crop without reading pixels back.
    const video = screen.current?.querySelector("video");
    const canvas = glow.current;
    const ctx = canvas?.getContext("2d");
    if (!video || !canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    // Keep the latest decoded crop separate from the projected light. This
    // lets the glow ease towards a frame even between irregular video updates.
    const sample = document.createElement("canvas");
    sample.width = canvas.width;
    sample.height = canvas.height;
    const sourceCtx = sample.getContext("2d");
    if (!sourceCtx) return;
    let frame = 0;
    let lastDraw = 0;
    let lastSample = -1;
    let lastVideoTime = -1;
    function stop() {
      cancelAnimationFrame(frame);
      lastDraw = 0;
    }
    const draw = (now: number) => {
      if (
        !visible ||
        document.hidden ||
        reduced.matches ||
        video.paused ||
        video.ended
      )
        return;
      frame = requestAnimationFrame(draw);
      const elapsed = lastDraw ? now - lastDraw : 32;
      if (elapsed < 28) return;
      const side = Math.min(video.videoWidth, video.videoHeight);
      if (
        side &&
        video.readyState >= 2 &&
        !video.seeking &&
        video.currentTime !== lastVideoTime &&
        (lastSample < 0 || now - lastSample >= 48)
      ) {
        sourceCtx.drawImage(
          video,
          (video.videoWidth - side) / 2,
          (video.videoHeight - side) / 2,
          side,
          side,
          0,
          0,
          sample.width,
          sample.height,
        );
        lastVideoTime = video.currentTime;
        lastSample = now;
      }
      if (lastSample < 0 || now - lastSample > 1500) return;
      ctx.globalAlpha = 1 - Math.exp(-Math.min(elapsed, 55) / 390);
      ctx.drawImage(sample, 0, 0);
      lastDraw = now;
    };
    const sync = () => {
      stop();
      frame = requestAnimationFrame(draw);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      sync();
    });
    observer.observe(video);
    video.addEventListener("playing", sync);
    video.addEventListener("pause", stop);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      video.removeEventListener("playing", sync);
      video.removeEventListener("pause", stop);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      stop();
    };
  }, [kind, ready]);

  useEffect(() => {
    if (!playing) return;
    let current = true;
    void lookupTrailer(film.id).then((url) => {
      if (current) setAppleHlsUrl(url);
    });
    return () => {
      current = false;
    };
  }, [film.id, playing]);

  const fail = useCallback(() => {
    if (kind !== "apple") return onFailure();
    if (!retry) {
      setRetry(true);
      setReady(false);
      return;
    }
    setAppleHlsUrl(null);
    setReady(false);
    setBlocked(false);
    lastTime.current = 0;
  }, [kind, onFailure, retry]);

  useEffect(() => {
    if (!playing || pending || blocked || ready || kind === "apple") return;
    // The Apple player times out independently and hands over to this fallback.
    const timeout = window.setTimeout(onFailure, kind ? 9000 : 0);
    return () => window.clearTimeout(timeout);
  }, [kind, playing, pending, blocked, ready, onFailure]);

  const onSample = ({ state, currentTime, duration }: YoutubePlayerSample) => {
    // YouTube can jump straight to the start without an ended event.
    if (
      preview &&
      (state === 0 ||
        (duration > 0 && currentTime >= duration - 0.25) ||
        (lastTime.current > 5 && currentTime < 4 && state === 1))
    ) {
      toggle();
      return;
    }
    if (state === 0 && kind === "apple") {
      player.current?.seekTo(start);
      player.current?.playMuted();
    }
    if (state === 1 && currentTime > 0) {
      lastTime.current = currentTime;
      setBlocked(false);
      setReady(true);
    }
  };
  const controls = {
    ref: player,
    title: film.title,
    hidden: !blocked,
    onSample,
    onBlocked: () => {
      setReady(false);
      setBlocked(true);
    },
    onError: fail,
  };

  return (
    <>
      {kind === "apple" && ready && (
        <canvas
          ref={glow}
          width={24}
          height={24}
          className={s.glow}
          aria-hidden="true"
        />
      )}
      <div
        ref={screen}
        className={program.nextTvScreen}
        data-running={ready}
        data-screen-film={film.id}
      >
        <div className={s.still} />
        {playing && source?.kind === "apple" && (
          <AppleTrailerPlayer
            key={Number(retry)}
            {...controls}
            hlsUrl={source.hlsUrl}
            className={program.nextTvAppleVideo}
            startSeconds={start}
          />
        )}
        {playing && source?.kind === "youtube" && (
          <YoutubeTrailerPlayer
            {...controls}
            youtubeId={source.youtubeId}
            className={program.nextTvVideo}
            acceptsPointer={blocked}
          />
        )}
        {playing && !ready && !blocked && (
          <span aria-hidden="true" className={program.nextTvStatic}>
            <span
              className={program.nextTvStaticGrain}
              style={{ background: "var(--noise) center/cover" }}
            />
            <span className={program.nextTvSyncTear} />
          </span>
        )}
        {ready && <span aria-hidden="true" className={s.tracking} />}
        <span aria-hidden="true" className={program.nextTvGlow} />
        <button
          type="button"
          className={s.picture}
          data-blocked={blocked && kind === "youtube"}
          onClick={blocked ? () => player.current?.playMuted() : toggle}
          aria-label={
            blocked || !playing
              ? "Spill trailer for " + film.title
              : preview
                ? "Tilbake til filmen som leder"
                : "Stopp trailer"
          }
        />
      </div>
      {kind === "youtube" && ready && (
        <div className={s.light} aria-hidden="true" />
      )}
    </>
  );
}
