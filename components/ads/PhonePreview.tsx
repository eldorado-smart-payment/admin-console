"use client";

/**
 * An iPhone showing the app's home screen, with banners sliding where "Account Setup"
 * sits until set-up is done. The screen parts are cut from the app's design
 * (public/app-screens/); the frame, status bar (live clock), Dynamic Island and home
 * indicator are drawn here. "Download picture" draws the same phone on a canvas,
 * from the same pieces, so it can be shared as a PNG.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/Icon";
import { btnSecondary } from "@/components/ui/kit";

/** A banner on the phone. An empty `image_url` shows a "your banner goes here" box. */
export type PhoneSlide = { id: string; title: string; image_url: string; link_url?: string | null };

/** Sizes in app points (1x). Change these here if the app's layout changes. */
export const PHONE = {
  screen: { width: 390, height: 844, radius: 48 },
  /** Titanium rim (3) plus black border (11). */
  bezel: 14,
  /** How far the side buttons stick out. */
  buttons: 3,
  /** Cut from the design; heights must match the image files. */
  parts: {
    top: { src: "/app-screens/home-top.png", height: 318 },
    body: { src: "/app-screens/home-body.png", height: 564 },
    tabBar: { src: "/app-screens/home-tabbar.png", height: 74 },
  },
  /** The banner space: full width less 16 on each side, like the Account Setup cards. */
  banner: { width: 358, height: 140, side: 16, radius: 12, gap: 12, top: 6, dots: 14 },
  background: "#F5F8FF",
} as const;

const OUTER_W = PHONE.screen.width + PHONE.bezel * 2 + PHONE.buttons * 2;
const OUTER_H = PHONE.screen.height + PHONE.bezel * 2;
const SCREEN_X = PHONE.buttons + PHONE.bezel;
const SCREEN_Y = PHONE.bezel;
const SLOT_H = PHONE.banner.top + PHONE.banner.height + PHONE.banner.dots;

// ─── Frame and status bar (SVG, shared by the page and the picture) ─────────

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Titanium body, black border and side buttons, in outer coordinates. */
const FRAME_SVG = (() => {
  const { screen, bezel, buttons: k } = PHONE;
  const bodyW = screen.width + bezel * 2;
  const r = screen.radius + bezel;
  const button = (x: number, y: number, h: number) => `<rect x="${x}" y="${y}" width="${k * 2}" height="${h}" rx="2" fill="url(#btn)"/>`;
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${OUTER_W}" height="${OUTER_H}" viewBox="0 0 ${OUTER_W} ${OUTER_H}">` +
      `<defs><linearGradient id="ti" x1="0" x2="1"><stop offset="0" stop-color="#6f7277"/><stop offset=".06" stop-color="#d7d9dc"/><stop offset=".5" stop-color="#b4b7bc"/><stop offset=".94" stop-color="#d7d9dc"/><stop offset="1" stop-color="#6f7277"/></linearGradient>` +
      `<linearGradient id="btn" x1="0" x2="1"><stop offset="0" stop-color="#8b8e93"/><stop offset=".5" stop-color="#cfd1d4"/><stop offset="1" stop-color="#8b8e93"/></linearGradient></defs>` +
      // Left: action button, volume up, volume down. Right: side button.
      button(0, 118, 30) + button(0, 172, 58) + button(0, 242, 58) + button(OUTER_W - k * 2, 204, 94) +
      `<rect x="${k}" y="0" width="${bodyW}" height="${OUTER_H}" rx="${r}" fill="url(#ti)"/>` +
      `<rect x="${k + 3}" y="3" width="${bodyW - 6}" height="${OUTER_H - 6}" rx="${r - 3}" fill="#0a0a0b"/>` +
      `</svg>`,
  );
})();

/** Status bar, Dynamic Island and home indicator, in screen coordinates. */
function chromeSvg(time: string) {
  const { width: w, height: h } = PHONE.screen;
  const bars = [4, 6.5, 9, 11.5].map((bh, i) => `<rect x="${292 + i * 4.8}" y="${35 - bh}" width="3" height="${bh}" rx="1"/>`).join("");
  const arc = (r: number) => `M${323 - r * 0.707} ${34 - r * 0.707}A${r} ${r} 0 0 1 ${323 + r * 0.707} ${34 - r * 0.707}`;
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<text x="64" y="35.5" text-anchor="middle" font-family="-apple-system,'SF Pro Text','Helvetica Neue',Inter,system-ui,sans-serif" font-size="17" font-weight="600" letter-spacing="-.3" fill="#000">${time}</text>` +
      `<rect x="${(w - 126) / 2}" y="11" width="126" height="37" rx="18.5" fill="#000"/>` +
      `<g fill="#000">${bars}</g>` +
      `<g fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round"><path d="${arc(11)}"/><path d="${arc(7)}"/></g>` +
      `<path d="M323 35.2L${323 - 2.3} ${34 - 2.3}A3.3 3.3 0 0 1 ${323 + 2.3} ${34 - 2.3}Z" fill="#000"/>` +
      `<rect x="336" y="23.5" width="25" height="12" rx="3.8" fill="none" stroke="#000" stroke-opacity=".35"/>` +
      `<rect x="338" y="25.5" width="21" height="8" rx="2.2" fill="#000"/>` +
      `<rect x="362.5" y="27.5" width="1.6" height="4" rx=".8" fill="#000" fill-opacity=".4"/>` +
      `<rect x="${(w - 134) / 2}" y="${h - 13}" width="134" height="5" rx="2.5" fill="#000"/>` +
      `</svg>`,
  );
}

function formatClock(d: Date) {
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
}
const subscribeClock = (tick: () => void) => {
  const t = setInterval(tick, 10_000);
  return () => clearInterval(t);
};
const clockNow = () => formatClock(new Date());
const clockOnServer = () => "9:41";

// ─── Phone ──────────────────────────────────────────────────────────────────

type Props = {
  slides: PhoneSlide[];
  /** Width of the whole phone on the page, in px. */
  width?: number;
  /** Seconds each banner stays before sliding to the next. */
  seconds?: number;
  /** Start sliding at once (it can be paused and played from under the phone). */
  autoPlay?: boolean;
  /** Name of the downloaded file, without .png. */
  fileName?: string;
  /** Shown in the banner space when there is nothing to slide. */
  emptyText?: string;
  /** Which banner to show first. */
  startAt?: number;
};

export function PhonePreview({
  slides, width = 300, seconds = 4, autoPlay = true, fileName = "banner-in-the-app", emptyText = "No banners showing", startAt = 0,
}: Props) {
  const scale = width / OUTER_W;
  const count = slides.length;
  const time = useSyncExternalStore(subscribeClock, clockNow, clockOnServer);
  const [index, setIndex] = useState(startAt);
  const [playing, setPlaying] = useState(autoPlay);
  const [hovering, setHovering] = useState(false);
  const [tapped, setTapped] = useState<PhoneSlide | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const dragFrom = useRef<number | null>(null);
  const current = count ? index % count : 0;

  // Slide on a timer, like the app. Stops while the pointer is on the banner or the tab is hidden.
  useEffect(() => {
    if (count < 2 || !playing || hovering) return;
    const t = setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % count);
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [count, playing, hovering, seconds]);

  // What a tap does goes away after a moment, like a toast.
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), 2500);
    return () => clearTimeout(t);
  }, [tapped]);

  const go = (step: number) => count && setIndex((current + step + count) % count);

  const download = async () => {
    setSaving(true);
    setNote(null);
    const shown = count ? slides[current] : null;
    let picture: Awaited<ReturnType<typeof drawPhone>> | null = null;
    try {
      picture = await drawPhone(shown, current, count, emptyText);
    } catch {
      picture = null;
    }
    setSaving(false);
    if (!picture) {
      setNote("Couldn't make the picture. Try again.");
      return;
    }
    const url = URL.createObjectURL(picture.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (picture.missing) {
      setNote(
        "The banner picture couldn't be put in the download because its image server doesn't allow it (CORS). The phone above shows it correctly; take a screenshot of it instead, or ask the backend team to allow this site on the image server.",
      );
    }
  };

  const slide = slides[current];
  const b = PHONE.banner;

  return (
    <div className="flex flex-col items-center gap-3">
      <div style={{ width, height: OUTER_H * scale }} role="img" aria-label="The app's home screen on an iPhone, with the banners">
        <div className="relative" style={{ width: OUTER_W, height: OUTER_H, transform: `scale(${scale})`, transformOrigin: "top left", filter: "drop-shadow(0 24px 30px rgb(0 0 0 / .25))" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={FRAME_SVG} alt="" className="absolute inset-0 select-none pointer-events-none" draggable={false} />
          <div
            className="absolute overflow-hidden"
            style={{ left: SCREEN_X, top: SCREEN_Y, width: PHONE.screen.width, height: PHONE.screen.height, borderRadius: PHONE.screen.radius, background: PHONE.background }}
          >
            {/* The screen scrolls like the app's; the tab bar and status bar stay put. */}
            <div className="h-full overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ paddingBottom: PHONE.parts.tabBar.height }}>
              <Shot src={PHONE.parts.top.src} height={PHONE.parts.top.height} />
              <div style={{ height: SLOT_H, paddingTop: b.top, paddingLeft: b.side, paddingRight: b.side }}>
                <div
                  className="relative overflow-hidden touch-pan-y select-none cursor-pointer"
                  style={{ width: b.width, height: b.height, borderRadius: b.radius }}
                  onMouseEnter={() => setHovering(true)}
                  onMouseLeave={() => setHovering(false)}
                  onPointerDown={(e) => (dragFrom.current = e.clientX)}
                  onPointerUp={(e) => {
                    const from = dragFrom.current;
                    dragFrom.current = null;
                    if (from === null || !slide) return;
                    const dx = e.clientX - from;
                    if (Math.abs(dx) > 30) go(dx < 0 ? 1 : -1);
                    else if (Math.abs(dx) < 6) setTapped(slide);
                  }}
                >
                  {count === 0 ? (
                    <Placeholder text={emptyText} />
                  ) : (
                    <div className="flex h-full transition-transform duration-500 ease-out" style={{ gap: b.gap, transform: `translateX(-${current * (b.width + b.gap)}px)` }}>
                      {slides.map((s) =>
                        s.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={s.id}
                            src={s.image_url}
                            alt={s.title}
                            draggable={false}
                            className="shrink-0 h-full object-cover bg-[#e3e8f4]"
                            style={{ width: b.width, borderRadius: b.radius }}
                          />
                        ) : (
                          <div key={s.id} className="shrink-0 h-full" style={{ width: b.width }}>
                            <Placeholder text={s.title} sub="Upload an image to see it here" />
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </div>
                {count > 1 && (
                  <div className="flex justify-center items-center gap-1.5" style={{ height: b.dots }}>
                    {slides.map((s, i) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-label={`Show banner ${i + 1}`}
                        onClick={() => setIndex(i)}
                        className={`h-1.5 rounded-full transition-all ${i === current ? "w-4 bg-[#2f5bea]" : "w-1.5 bg-[#c9d3ea]"}`}
                      />
                    ))}
                  </div>
                )}
              </div>
              <Shot src={PHONE.parts.body.src} height={PHONE.parts.body.height} />
            </div>
            <div className="absolute inset-x-0 bottom-0">
              <Shot src={PHONE.parts.tabBar.src} height={PHONE.parts.tabBar.height} />
            </div>
            {tapped && (
              <div className="absolute inset-x-4 rounded-2xl bg-black/80 text-white px-4 py-3 text-[15px] leading-snug shadow-lg" style={{ bottom: PHONE.parts.tabBar.height + 12 }} role="status">
                {tapped.link_url ? (
                  <>Opens <b className="break-all">{tapped.link_url.replace(/^https?:\/\//, "")}</b></>
                ) : (
                  <>No link: tapping this banner does nothing.</>
                )}
              </div>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={chromeSvg(time)} alt="" className="absolute inset-0 select-none pointer-events-none" draggable={false} />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 text-[12px] text-on-surface-variant max-w-full" style={{ width }}>
        {count > 1 && (
          <button type="button" className="text-outline hover:text-primary" onClick={() => go(-1)} aria-label="Previous banner">
            <Icon name="chevron_left" />
          </button>
        )}
        <span className="flex-1 min-w-0 truncate text-center" title={slide?.title}>
          {count ? <><b>{current + 1}</b> of {count} · {slide?.title}</> : emptyText}
        </span>
        {count > 1 && (
          <>
            <button type="button" className="text-outline hover:text-primary" onClick={() => go(1)} aria-label="Next banner">
              <Icon name="chevron_right" />
            </button>
            <button type="button" className="text-outline hover:text-primary" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Stop sliding" : "Start sliding"}>
              <Icon name={playing ? "pause" : "play_arrow"} />
            </button>
          </>
        )}
      </div>
      <button type="button" className={btnSecondary} onClick={download} disabled={saving}>
        <Icon name="download" className="text-[16px]" /> {saving ? "Making picture…" : "Download picture"}
      </button>
      {note && <p className="text-[11px] text-on-surface-variant text-center" style={{ width }}>{note}</p>}
    </div>
  );
}

function Shot({ src, height }: { src: string; height: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={PHONE.screen.width} height={height} draggable={false} className="block select-none" style={{ width: PHONE.screen.width, height }} />;
}

function Placeholder({ text, sub }: { text: string; sub?: string }) {
  return (
    <div className="h-full border-2 border-dashed border-[#c9d3ea] bg-white/60 flex flex-col items-center justify-center gap-1 px-6 text-center" style={{ borderRadius: PHONE.banner.radius }}>
      <span className="text-[16px] font-semibold text-[#55617f] line-clamp-2">{text}</span>
      {sub && <span className="text-[13px] text-[#7a86a6]">{sub}</span>}
    </div>
  );
}

// ─── Picture ────────────────────────────────────────────────────────────────

function loadImage(src: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${src}`));
    img.src = src;
  });
}

/** Images from another site need CORS to go on a canvas that can still be saved. */
function needsCors(src: string) {
  if (/^(blob|data):/i.test(src)) return false;
  try {
    return new URL(src, window.location.href).origin !== window.location.origin;
  } catch {
    return true;
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The phone as it looks now (scrolled to the top, on this banner), as a PNG. */
export async function drawPhone(slide: PhoneSlide | null, index: number, count: number, emptyText = "No banners showing", pixelRatio = 2) {
  const { screen, parts, banner: b } = PHONE;
  const [frame, chrome, top, body, tabBar] = await Promise.all(
    [FRAME_SVG, chromeSvg(formatClock(new Date())), parts.top.src, parts.body.src, parts.tabBar.src].map((src) => loadImage(src, false)),
  );
  let picture: HTMLImageElement | null = null;
  let missing = false;
  if (slide?.image_url) {
    try {
      picture = await loadImage(slide.image_url, needsCors(slide.image_url));
    } catch {
      missing = true;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = OUTER_W * pixelRatio;
  canvas.height = OUTER_H * pixelRatio;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  ctx.scale(pixelRatio, pixelRatio);
  ctx.imageSmoothingQuality = "high";

  ctx.drawImage(frame, 0, 0, OUTER_W, OUTER_H);

  // Screen
  ctx.save();
  roundRect(ctx, SCREEN_X, SCREEN_Y, screen.width, screen.height, screen.radius);
  ctx.clip();
  ctx.fillStyle = PHONE.background;
  ctx.fillRect(SCREEN_X, SCREEN_Y, screen.width, screen.height);
  let y = SCREEN_Y;
  ctx.drawImage(top, SCREEN_X, y, screen.width, parts.top.height);
  y += parts.top.height;

  const bx = SCREEN_X + b.side;
  const by = y + b.top;
  ctx.save();
  roundRect(ctx, bx, by, b.width, b.height, b.radius);
  ctx.clip();
  if (picture) {
    // object-fit: cover
    const s = Math.max(b.width / picture.naturalWidth, b.height / picture.naturalHeight);
    const w = picture.naturalWidth * s;
    const h = picture.naturalHeight * s;
    ctx.drawImage(picture, bx + (b.width - w) / 2, by + (b.height - h) / 2, w, h);
  } else {
    ctx.fillStyle = "#e3e8f4";
    ctx.fillRect(bx, by, b.width, b.height);
    ctx.fillStyle = "#55617f";
    ctx.font = "600 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(slide ? slide.title : emptyText, bx + b.width / 2, by + b.height / 2, b.width - 24);
  }
  ctx.restore();

  if (count > 1) {
    const dotY = by + b.height + b.dots / 2;
    const widths = Array.from({ length: count }, (_, i) => (i === index ? 16 : 6));
    let dx = SCREEN_X + screen.width / 2 - (widths.reduce((a, w) => a + w, 0) + 6 * (count - 1)) / 2;
    widths.forEach((w, i) => {
      roundRect(ctx, dx, dotY - 3, w, 6, 3);
      ctx.fillStyle = i === index ? "#2f5bea" : "#c9d3ea";
      ctx.fill();
      dx += w + 6;
    });
  }
  y += SLOT_H;

  ctx.drawImage(body, SCREEN_X, y, screen.width, parts.body.height);
  ctx.drawImage(tabBar, SCREEN_X, SCREEN_Y + screen.height - parts.tabBar.height, screen.width, parts.tabBar.height);
  ctx.drawImage(chrome, SCREEN_X, SCREEN_Y, screen.width, screen.height);
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("No picture");
  return { blob, missing };
}
