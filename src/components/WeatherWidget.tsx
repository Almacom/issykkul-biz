"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

/** Towns around the lake (coordinates of the town centres). */
const TOWNS = [
  { key: "cholponAta", lat: 42.649, lng: 77.082 },
  { key: "karakol", lat: 42.491, lng: 78.394 },
  { key: "balykchy", lat: 42.46, lng: 76.187 },
  { key: "bokonbaevo", lat: 42.117, lng: 76.99 },
] as const;

interface Forecast {
  current: { temperature_2m: number; weather_code: number; wind_speed_10m: number };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
}

/** WMO weather code → icon and label key. */
function sky(code: number): [string, string] {
  if (code === 0) return ["☀️", "clear"];
  if (code <= 2) return ["🌤️", "partly"];
  if (code === 3) return ["☁️", "cloudy"];
  if (code <= 48) return ["🌫️", "fog"];
  if (code <= 67 || (code >= 80 && code <= 82)) return ["🌧️", "rain"];
  if (code <= 77 || code === 85 || code === 86) return ["🌨️", "snow"];
  return ["⛈️", "storm"];
}

/**
 * Weather now and for 7 days around Issyk-Kul, from Open-Meteo (free, no key), loaded in the browser.
 * Replaces the old site's Yandex.Weather informers, which no longer work.
 */
export function WeatherWidget() {
  const t = useTranslations("weather");
  const locale = useLocale();
  const [data, setData] = useState<Forecast[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [town, setTown] = useState(0);

  useEffect(() => {
    const q = new URLSearchParams({
      latitude: TOWNS.map((x) => x.lat).join(","), longitude: TOWNS.map((x) => x.lng).join(","),
      current: "temperature_2m,weather_code,wind_speed_10m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min",
      timezone: "Asia/Bishkek", forecast_days: "7", wind_speed_unit: "ms",
    });
    fetch(`https://api.open-meteo.com/v1/forecast?${q}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setData(Array.isArray(d) ? d : [d]))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return null;
  const day = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString(locale === "en" ? "en-GB" : "ru-RU", { weekday: "short", day: "numeric" });
  const f = data?.[town];
  return (
    <div className="wx">
      <div className="wx-tabs">
        {TOWNS.map((x, i) => (
          <button key={x.key} type="button" className={i === town ? "on" : ""} onClick={() => setTown(i)}>
            {t(`towns.${x.key}`)}
            {data?.[i] && <b> {Math.round(data[i].current.temperature_2m)}°</b>}
          </button>
        ))}
      </div>
      {!f ? <p className="muted">…</p> : (
        <>
          <div className="wx-now">
            <span className="wx-ico">{sky(f.current.weather_code)[0]}</span>
            <span className="wx-temp">{Math.round(f.current.temperature_2m)}°</span>
            <span className="muted">{t(`sky.${sky(f.current.weather_code)[1]}`)} · {t("wind", { n: Math.round(f.current.wind_speed_10m) })}</span>
          </div>
          <div className="wx-days">
            {f.daily.time.map((d, i) => (
              <div key={d} className="wx-day">
                <span className="muted small">{i === 0 ? t("today") : day(d)}</span>
                <span className="wx-ico sm">{sky(f.daily.weather_code[i])[0]}</span>
                <b>{Math.round(f.daily.temperature_2m_max[i])}°</b>
                <span className="muted small">{Math.round(f.daily.temperature_2m_min[i])}°</span>
              </div>
            ))}
          </div>
          <p className="muted small" style={{ margin: 0 }}>{t("source")} <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></p>
        </>
      )}
    </div>
  );
}
