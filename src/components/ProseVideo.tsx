"use client";
import { useEffect } from "react";

/**
 * Live camera streams in article HTML (<video data-hls=…>, see camButton in content.ts): plays while on screen (muted),
 * pauses when scrolled away. Safari/iOS play HLS natively; other browsers load hls.js only when a page has such a video.
 */
export function ProseVideo() {
  useEffect(() => {
    const videos = Array.from(document.querySelectorAll<HTMLVideoElement>(".prose video[data-hls]"));
    if (!videos.length) return;
    let off = false;
    const cleanups: (() => void)[] = [];
    (async () => {
      const native = !!videos[0].canPlayType("application/vnd.apple.mpegurl");
      const Hls = native ? null : (await import("hls.js")).default;
      if (off) return;
      for (const v of videos) {
        const url = v.dataset.hls!;
        let hls: InstanceType<NonNullable<typeof Hls>> | null = null;
        // stream down or blocked: the player becomes a note with the link from the caption
        const fail = () => {
          const fig = v.closest("figure");
          if (!fig || fig.classList.contains("cam-off")) return;
          const optional = fig.closest(".cam-optional");
          if (optional) {
            hls?.destroy(); hls = null;
            fig.closest(".cam-item")?.remove();
            if (!optional.querySelector(".cam-item")) optional.remove();
            return;
          }
          fig.classList.add("cam-off");
          hls?.destroy(); hls = null;
          const note = document.createElement("div");
          note.className = "cam-off-note";
          note.textContent = v.dataset.offText || "Трансляция сейчас недоступна — откройте камеру по ссылке ниже.";
          v.replaceWith(note);
        };
        v.addEventListener("error", fail);
        const start = () => {
          if (!v.isConnected) return;
          if (Hls && Hls.isSupported()) {
            if (!hls) {
              hls = new Hls({ liveDurationInfinity: true, manifestLoadingMaxRetry: 1 });
              hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) fail(); });
              hls.loadSource(url); hls.attachMedia(v);
            }
          } else if (!v.src) v.src = url;
          v.play().catch(() => {});
        };
        const io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : v.pause()), { threshold: 0.3 });
        io.observe(v);
        cleanups.push(() => { io.disconnect(); hls?.destroy(); });
      }
    })();
    return () => { off = true; cleanups.forEach((f) => f()); };
  }, []);
  return null;
}
