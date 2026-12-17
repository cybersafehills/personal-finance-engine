import fs from "node:fs";
import path from "node:path";
import type { CDPSession, Locator, Page } from "@playwright/test";

/**
 * Records a short, real screen clip of the web app for an in-app guide
 * (a feature suggestion or a how-to tutor). It uses Chromium's screencast,
 * which gives sharper frames than Playwright's recordVideo, and lets the
 * storyboard pause around page loads so the clip never shows a blank page.
 *
 * Output (under test-results/guide-captures/<key>/): numbered JPEG frames
 * and timeline.json. scripts/guides/encode-clips.mjs turns that into the
 * small files the app serves (see web/public/guides/README.md).
 *
 * Only ever runs against the disposable local Supabase stack, like every
 * other e2e file: the capture uses the shared fixed e2e user and
 * whatever demo data that user has.
 */
export const CAPTURE_ROOT = path.resolve(__dirname, "..", "..", "test-results", "guide-captures");

export type Chapter = { atMs: number; label: string };

type Frame = { file: string; atMs: number };

export class ClipRecorder {
  private cdp: CDPSession | null = null;
  private readonly dir: string;
  private readonly frames: Frame[] = [];
  private readonly chapters: Chapter[] = [];
  private recording = false;
  /** Recorded time before the current segment, in ms. */
  private offsetMs = 0;
  /** Wall-clock seconds of the current segment's first frame. */
  private segmentStart: number | null = null;
  private count = 0;

  constructor(
    private readonly page: Page,
    private readonly key: string,
  ) {
    this.dir = path.join(CAPTURE_ROOT, key);
  }

  private now(): number {
    if (this.segmentStart === null) return this.offsetMs;
    return this.offsetMs + (Date.now() / 1000 - this.segmentStart) * 1000;
  }

  async start(): Promise<void> {
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.cdp.on("Page.screencastFrame", (frame) => {
      void this.cdp?.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => undefined);
      if (!this.recording) return;
      const t = frame.metadata.timestamp ?? Date.now() / 1000;
      if (this.segmentStart === null) this.segmentStart = t;
      const atMs = Math.max(0, Math.round(this.offsetMs + (t - this.segmentStart) * 1000));
      const file = `f${String(++this.count).padStart(5, "0")}.jpg`;
      fs.writeFileSync(path.join(this.dir, file), Buffer.from(frame.data, "base64"));
      this.frames.push({ file, atMs });
    });
    await this.resume();
  }

  /** Starts a new segment; the first frame Chromium sends is the page as it is now. */
  async resume(): Promise<void> {
    if (!this.cdp) throw new Error("start() first");
    const viewport = this.page.viewportSize() ?? { width: 390, height: 844 };
    const scale = await this.page.evaluate(() => window.devicePixelRatio || 1);
    this.segmentStart = null;
    this.recording = true;
    await this.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 92,
      maxWidth: Math.round(viewport.width * scale),
      maxHeight: Math.round(viewport.height * scale),
      everyNthFrame: 1,
    });
    // Give Chromium a moment to send the first frame of this segment.
    await this.page.waitForTimeout(120);
  }

  /** Stops recording (for a page load, or a change made off camera). */
  async pause(): Promise<void> {
    if (!this.cdp) return;
    this.offsetMs = this.now();
    this.segmentStart = null;
    this.recording = false;
    await this.cdp.send("Page.stopScreencast");
  }

  /** Names the part of the clip that starts now; shown as a caption under the clip. */
  mark(label: string): void {
    this.chapters.push({ atMs: Math.round(this.now()), label });
  }

  /** Waits, keeping the screen in the clip. */
  async hold(ms: number): Promise<void> {
    await this.page.waitForTimeout(ms);
  }

  /** Shows a soft touch mark on the target, then taps it, so a how-to clip shows where to press. */
  async tap(target: Locator): Promise<void> {
    await this.point(target);
    await target.click();
  }

  /** Shows the touch mark on the target without pressing it (for a step the clip must not take, like Pay). */
  async point(target: Locator): Promise<void> {
    const box = await target.boundingBox();
    if (box) {
      await this.page.evaluate(
        ({ x, y }) => {
          const dot = document.createElement("div");
          dot.setAttribute("aria-hidden", "true");
          dot.style.cssText = `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(56,71,23,.28);border:2px solid rgba(56,71,23,.75);z-index:2147483647;pointer-events:none;transform:scale(.6);transition:transform .25s ease-out,opacity .35s ease-out .35s`;
          document.body.appendChild(dot);
          requestAnimationFrame(() => {
            dot.style.transform = "scale(1)";
            dot.style.opacity = "0";
          });
          setTimeout(() => dot.remove(), 900);
        },
        { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      );
      await this.page.waitForTimeout(260);
    }
  }

  async finish(): Promise<void> {
    const durationMs = Math.round(this.now());
    await this.pause();
    await this.cdp?.detach().catch(() => undefined);
    const viewport = this.page.viewportSize() ?? { width: 390, height: 844 };
    if (this.frames.length === 0) throw new Error(`No frames were recorded for ${this.key}`);
    fs.writeFileSync(
      path.join(this.dir, "timeline.json"),
      JSON.stringify({ key: this.key, viewport, durationMs, frames: this.frames, chapters: this.chapters }, null, 2),
    );
  }
}
