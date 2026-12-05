"use client";
import { useEffect, useRef } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";

/**
 * Site statistics: Yandex.Metrika (the old site's counter, so the history continues) and Google Analytics 4.
 * GA_ID: the "G-…" measurement ID of the GA4 stream for www.issykkul.biz; empty → GA is not loaded.
 * Live site only (not localhost). Page views of the single-page app are reported on every route change.
 * Private pages (trip link with a token, dashboards, sign-in) are counted without the query string;
 * no Webvisor / session recording — forms hold names, phones and e-mails.
 */
export const YM_ID = 24279892;
export const GA_ID = "G-66C0ZPGX4B";

const PRIVATE = /^\/(?:(?:en|ky)\/)?(?:transfers\/trip|cabinet|admin|login|register)(?:\/|$)/;
const LOCAL = /^(localhost|127\.|0\.0\.0\.0)/;

declare global {
  interface Window { ym?: (id: number, action: string, ...args: unknown[]) => void; gtag?: (...args: unknown[]) => void }
}

const cleanUrl = () => {
  const { origin, pathname, search } = window.location;
  return origin + pathname + (PRIVATE.test(pathname) ? "" : search);
};

export function Analytics() {
  const pathname = usePathname();
  const last = useRef("");
  useEffect(() => {
    if (LOCAL.test(location.hostname)) return;
    const url = cleanUrl();
    if (url === last.current) return;
    const referer = last.current;
    last.current = url;
    if (!referer) return; // the first view is sent by the scripts below, right after init
    window.ym?.(YM_ID, "hit", url, { referer });
    // the new page's <title> is set a moment after the route change
    if (GA_ID) setTimeout(() => window.gtag?.("event", "page_view", { page_location: url, page_title: document.title, page_referrer: referer }), 300);
  }, [pathname]);

  return (
    <>
      {/* Travelpayouts (affiliate links / widgets, account 22950): every public page; not loaded on private pages
          (dashboards, sign-in, trip links) so a third-party script never runs where names, phones and e-mails are */}
      <Script id="tp-init" strategy="afterInteractive" data-cmp-ab="2">{`
        (function(){
          if (${LOCAL.toString()}.test(location.hostname) || ${PRIVATE.toString()}.test(location.pathname)) return;
          var script = document.createElement("script");
          script.async = 1;
          script.setAttribute("data-cmp-ab", "2");
          script.src = "https://emrldtp.cc/MjI5NTA.js?t=22950";
          document.head.appendChild(script);
        })();
      `}</Script>
      <Script id="metrika-init" strategy="afterInteractive">{`
        (function(){
          if (${LOCAL.toString()}.test(location.hostname)) return;
          (function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
          m[i].l=1*new Date();for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
          k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})
          (window, document, "script", "https://mc.yandex.ru/metrika/tag.js", "ym");
          // defer: no automatic hit, page views are sent with a cleaned URL
          ym(${YM_ID}, "init", { defer: true, clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: false });
          var p = location.pathname, u = location.origin + p + (${PRIVATE.toString()}.test(p) ? "" : location.search);
          ym(${YM_ID}, "hit", u, { referer: document.referrer });
        })();
      `}</Script>
      {GA_ID && <>
        <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
        <Script id="gtag-init" strategy="afterInteractive">{`
          if (!${LOCAL.toString()}.test(location.hostname)) {
            window.dataLayer = window.dataLayer || [];
            window.gtag = function(){ dataLayer.push(arguments); };
            gtag("js", new Date());
            var p = location.pathname;
            gtag("config", "${GA_ID}", { page_location: location.origin + p + (${PRIVATE.toString()}.test(p) ? "" : location.search) });
          }
        `}</Script>
      </>}
    </>
  );
}
