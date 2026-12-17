"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  chapterIndexAt,
  clipAsset,
  clipHeight,
  GUIDE_CLIP_COPY,
  GUIDE_CLIP_WIDTH,
  segmentFills,
  type GuideClipMeta,
} from "../../lib/guides/clip";

/**
 * A short, muted recording of the real app for a guide card (a suggestion or a
 * how-to tip). It plays once (every clip is under 5 seconds, WCAG 2.2.2), shows
 * one progress segment and a caption per step, then rests on its last frame;
 * tapping it plays it again. With Reduce Motion on it never plays: each step is
 * a still with Previous and Next. `label` describes the whole clip in words.
 */
export function GuideClip({ meta, label }: { meta: GuideClipMeta; label: string }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [ms, setMs] = useState(0);
  const [ended, setEnded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [step, setStep] = useState(0);

  const chapters = meta.chapters;
  const width = GUIDE_CLIP_WIDTH;
  const height = clipHeight(meta);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // While the clip plays, follow its time every frame so the progress and
  // caption keep up with the picture.
  const following = playing && !reduce;
  useEffect(() => {
    if (!following) return;
    let frame = 0;
    const follow = () => {
      const el = video.current;
      if (el) setMs(el.currentTime * 1000);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [following]);

  const play = useCallback(() => {
    const el = video.current;
    if (!el) return;
    el.currentTime = 0;
    setEnded(false);
    setMs(0);
    void el
      .play()
      .then(() => setPlaying(true))
      // Autoplay refused (a browser setting): rest on the last step, tap to play.
      .catch(() => setEnded(true));
  }, []);

  useEffect(() => {
    if (reduce) {
      video.current?.pause();
      return;
    }
    play();
  }, [reduce, play]);

  if (reduce) {
    const current = Math.min(step, chapters.length - 1);
    const chapter = chapters[current];
    return (
      <figure role="group" aria-label={label} className="m-0 flex w-[100px] shrink-0 flex-col items-center gap-1.5">
        <div className="relative overflow-hidden rounded-control border border-border-subtle bg-surface" style={{ width, height }}>
          {/* The caption under it names the step, so the picture itself is not read out twice. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={clipAsset(meta, chapter.still)} alt="" width={width} height={height} className="block h-full w-full object-cover" />
          <div className="absolute inset-x-1 bottom-1 flex justify-between">
            <StepButton label={GUIDE_CLIP_COPY.previous} disabled={current === 0} onClick={() => setStep(current - 1)}>‹</StepButton>
            <StepButton label={GUIDE_CLIP_COPY.next} disabled={current === chapters.length - 1} onClick={() => setStep(current + 1)}>›</StepButton>
          </div>
        </div>
        <figcaption aria-live="polite" className="min-h-8 text-center text-[11px] font-semibold leading-snug text-accent">
          {GUIDE_CLIP_COPY.stepOf(current + 1, chapters.length, chapter.label)}
        </figcaption>
      </figure>
    );
  }

  const shownMs = ended ? meta.durationMs : ms;
  const fills = segmentFills(shownMs, meta.durationMs, chapters);
  const caption = chapters[chapterIndexAt(shownMs, chapters)].label;

  return (
    <div className="flex w-[100px] shrink-0 flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={play}
        aria-label={`${GUIDE_CLIP_COPY.replay}. ${label}`}
        className="relative block overflow-hidden rounded-control border border-border-subtle bg-surface p-0 shadow-sm"
        style={{ width, height }}
      >
        <video
          ref={video}
          src={clipAsset(meta, "clip.mp4")}
          poster={clipAsset(meta, chapters[0].still)}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          onEnded={() => {
            setPlaying(false);
            setEnded(true);
          }}
          width={width}
          height={height}
          className="block h-full w-full object-cover"
        />
        <span aria-hidden="true" className="absolute inset-x-1.5 top-1.5 flex gap-[3px]">
          {fills.map((fill, i) => (
            <span key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-black/20">
              <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(fill * 100)}%` }} />
            </span>
          ))}
        </span>
        {ended ? (
          <span aria-hidden="true" className="absolute bottom-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7" />
              <path d="M3 4v5h5" />
            </svg>
          </span>
        ) : null}
      </button>
      <span aria-hidden="true" className="min-h-8 text-center text-[11px] font-semibold leading-snug text-accent">
        {caption}
      </span>
    </div>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-7 items-center justify-center rounded-full bg-accent text-sm leading-none text-accent-foreground disabled:opacity-40"
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}
