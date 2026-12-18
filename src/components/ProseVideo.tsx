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
        const start = () => {
          if (Hls && Hls.isSupported()) {
            if (!hls) { hls = new Hls({ liveDurationInfinity: true }); hls.loadSource(url); hls.attachMedia(v); }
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
