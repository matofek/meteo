import html
import json
import math
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, unquote, urljoin

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

BASE_URL = "https://opendata.shmu.sk/meteorology/climate/now/data/"
SCHEMA_VERSION = 1

# V metadátach SHMÚ sa uvádza SEČ, no v reálnych aws1min súboroch je 'minuta' o 1 h pozadu oproti
# času v názve súboru (t. j. UTC). Ak by to SHMÚ v budúcnosti zmenil, prepni na False.
SHMU_MINUTA_IS_UTC = True

# 8 staníc vybraných porovnaním aws1min s tabuľkou shmu.sk (21. 12. 2026).
# Pozn.: elev_m sú orientačné hodnoty odvodené z QFE vs MSL tlaku (ľahko upraviteľné).
TARGET_STATIONS = {
    11968: {"name": "Košice – letisko", "short": "Košice", "elev_m": 230},
    11969: {"name": "Košice – Podhradová", "short": "KE-Podhradová", "elev_m": 246},
    11958: {"name": "Kojšovská hoľa", "short": "Kojšovka", "elev_m": 1246},
    11976: {"name": "Tisinec (Svidník)", "short": "Tisinec", "elev_m": 218},
    11934: {"name": "Poprad", "short": "Poprad", "elev_m": 700},
    11952: {"name": "Gánovce", "short": "Gánovce", "elev_m": 708},
    11963: {"name": "Jakubovany (okr. Sabinov)", "short": "Jakubovany", "elev_m": 412},
    11947: {"name": "Moldava nad Bodvou", "short": "Moldava", "elev_m": None},
}


def make_session() -> requests.Session:
    session = requests.Session()
    session.headers.update({"User-Agent": "AstroMeteo-KE/stations-1.0 (+GitHubActions)"})
    retry = Retry(
        total=4,
        connect=4,
        read=4,
        backoff_factor=1.0,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET"],
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session


SESSION = make_session()


def fetch_with_retry(url: str, timeout: int = 30, attempts: int = 4) -> requests.Response:
    last_err = None
    for attempt in range(1, attempts + 1):
        try:
            headers = {"Connection": "close"} if attempt > 1 else None
            resp = SESSION.get(url, headers=headers, timeout=timeout)
            resp.raise_for_status()
            return resp
        except requests.RequestException as exc:
            last_err = exc
            if attempt < attempts:
                wait_s = round(1.5 * attempt, 1)
                print(f"Pokus {attempt}/{attempts} zlyhal ({exc}). Čakám {wait_s}s...")
                time.sleep(wait_s)
    raise RuntimeError(f"Nepodarilo sa stiahnuť {url}: {last_err}") from last_err


def list_date_dirs(base_url: str) -> list[str]:
    resp = fetch_with_retry(base_url, timeout=25)
    dates = set(re.findall(r'href="(\d{8})/"', resp.text))
    return sorted(dates)


def list_aws_files(date_url: str) -> list[tuple[str, tuple[str, str]]]:
    """Vráti zoznam (sort_key, (basename, url)) pre súbory aws1min - YYYY-MM-DD HH-MM-SS.json."""
    resp = fetch_with_retry(date_url, timeout=25)
    hrefs = re.findall(r'href="([^"]*aws1min[^"]*\.json)"', resp.text, flags=re.IGNORECASE)
    found = {}
    for raw_href in hrefs:
        decoded_href = unquote(html.unescape(raw_href))
        basename = decoded_href.rsplit("/", 1)[-1]
        m = re.search(r"aws1min\s*-\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}-\d{2}-\d{2})\.json$", basename)
        if not m:
            continue
        sort_key = f"{m.group(1)}_{m.group(2)}"
        safe_url = urljoin(date_url, quote(basename))
        found[sort_key] = (basename, safe_url)
    return sorted(found.items(), key=lambda x: x[0])


def fetch_latest_aws_json() -> tuple[str, dict]:
    dates = list_date_dirs(BASE_URL)
    if not dates:
        raise RuntimeError("V priečinku SHMÚ now/data/ sa nenašli žiadne dátumové priečinky.")

    for date_str in reversed(dates[-3:]):
        date_url = f"{BASE_URL}{date_str}/"
        files = list_aws_files(date_url)
        # Skúšame od najnovšieho (ak by posledný ešte SHMÚ zapisovalo)
        for _sort_key, (basename, file_url) in reversed(files[-3:]):
            try:
                resp = fetch_with_retry(file_url, timeout=30, attempts=3)
                data = resp.json()
                if isinstance(data, dict) and isinstance(data.get("data"), list) and data["data"]:
                    return basename, data
            except Exception as exc:
                print(f"Varovanie: preskakujem {basename} ({exc})")
    raise RuntimeError("Nepodarilo sa načítať žiadny platný aws1min JSON zo SHMÚ.")


def as_float(val) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return None


def latest_non_null(records: list[dict], key: str) -> float | None:
    for rec in reversed(records):
        v = as_float(rec.get(key))
        if v is not None:
            return v
    return None


def calc_dew_point(temp_c: float, rh_pct: float) -> float:
    rh_c = max(1.0, min(100.0, float(rh_pct)))
    a, b = 17.625, 243.04
    gamma = math.log(rh_c / 100.0) + (a * temp_c) / (b + temp_c)
    dp = (b * gamma) / (a - gamma)
    return round(min(temp_c, dp), 1)


def qfe_to_msl(p_qfe: float, temp_c: float, elev_m: float) -> float:
    """Hypsometrický prepočet staničného tlaku QFE na hladinu mora MSL."""
    t_k = temp_c + 273.15
    denom = t_k + 0.0065 * elev_m
    if denom <= 0:
        return round(p_qfe, 1)
    p_msl = p_qfe * ((1.0 - (0.0065 * elev_m) / denom) ** (-5.257))
    return round(p_msl, 1)


def parse_minuta_iso(raw_ts: str | None) -> str | None:
    if not raw_ts or not isinstance(raw_ts, str):
        return None
    s = raw_ts.strip().replace(" ", "T")
    if s.endswith("Z") or re.search(r"[+-]\d{2}:\d{2}$", s):
        try:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(timezone.utc)
            return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        except ValueError:
            return None
    try:
        dt = datetime.fromisoformat(s)
        if SHMU_MINUTA_IS_UTC:
            return dt.replace(tzinfo=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        from zoneinfo import ZoneInfo
        return dt.replace(tzinfo=ZoneInfo("Europe/Bratislava")).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        return None


def summarize_station(ind_kli: int, meta: dict, records: list[dict]) -> dict:
    recs = sorted(records, key=lambda r: str(r.get("minuta") or ""))
    latest = recs[-1]
    tail5 = recs[-5:]

    temp_c = latest_non_null(recs, "t")
    t_ground = latest_non_null(recs, "tprz")
    rh = latest_non_null(recs, "vlh_rel")
    p_qfe = latest_non_null(recs, "tlak")
    ws = latest_non_null(recs, "vie_pr_rych")
    wd = latest_non_null(recs, "vie_pr_smer")

    gust_vals = [g for g in (as_float(r.get("vie_max_rych")) for r in tail5) if g is not None]
    gust = round(max(gust_vals), 1) if gust_vals else (round(ws, 1) if ws is not None else None)

    dohl = latest_non_null(recs, "dohl")
    zglo = latest_non_null(recs, "zglo")
    snow = latest_non_null(recs, "sneh_pokr")
    wx_code = latest_non_null(recs, "stav_poc")

    pr_1m = as_float(latest.get("zra_uhrn"))
    pr_tail = [p for p in (as_float(r.get("zra_uhrn")) for r in tail5) if p is not None]
    pr_5m = round(sum(max(0.0, p) for p in pr_tail), 2) if pr_tail else 0.0

    dp = calc_dew_point(temp_c, rh) if (temp_c is not None and rh is not None) else None

    elev_m = meta.get("elev_m")
    p_msl = None
    if p_qfe is not None and temp_c is not None and elev_m is not None:
        p_msl = qfe_to_msl(p_qfe, temp_c, float(elev_m))

    # Pri bezvetrí (< 0.1 m/s) neuvádzame umelý smer 0°
    wd_out = int(round(wd % 360)) if (wd is not None and (ws is None or ws >= 0.1)) else None

    return {
        "id": ind_kli,
        "name": meta["name"],
        "short": meta["short"],
        "elev_m": elev_m,
        "time_utc": parse_minuta_iso(latest.get("minuta")),
        "n_records": len(recs),
        "t": round(temp_c, 1) if temp_c is not None else None,
        "tprz": round(t_ground, 1) if t_ground is not None else None,
        "rh": round(rh, 1) if rh is not None else None,
        "dp": dp,
        "p_qfe": round(p_qfe, 1) if p_qfe is not None else None,
        "p_msl": p_msl,
        "ws": round(ws, 1) if ws is not None else None,
        "wd": wd_out,
        "gust": gust,
        "pr_1m": round(max(0.0, pr_1m), 2) if pr_1m is not None else 0.0,
        "pr_5m": pr_5m,
        "dohl_m": int(round(dohl)) if dohl is not None else None,
        "zglo": round(zglo, 1) if zglo is not None else None,
        "snow_cm": round(snow, 1) if snow is not None else None,
        "wx_code": int(round(wx_code)) if wx_code is not None else None,
    }


def main() -> None:
    basename, raw = fetch_latest_aws_json()
    grouped: dict[int, list[dict]] = {sid: [] for sid in TARGET_STATIONS}

    for rec in raw.get("data", []):
        raw_id = rec.get("ind_kli")
        try:
            sid = int(raw_id)
        except (TypeError, ValueError):
            continue
        if sid in grouped:
            grouped[sid].append(rec)

    stations_out = {}
    for sid, meta in TARGET_STATIONS.items():
        if grouped[sid]:
            stations_out[str(sid)] = summarize_station(sid, meta, grouped[sid])

    if not stations_out:
        raise RuntimeError(f"V súbore {basename} sa nenašla žiadna z cieľových staníc.")

    out_dir = Path("data")
    out_dir.mkdir(exist_ok=True)
    out_file = out_dir / "stations.json"

    signature = {k: v["time_utc"] for k, v in stations_out.items()}
    if out_file.exists():
        try:
            existing = json.loads(out_file.read_text(encoding="utf-8"))
            if (
                existing.get("schema_version") == SCHEMA_VERSION
                and existing.get("source_file") == basename
                and {k: v.get("time_utc") for k, v in existing.get("stations", {}).items()} == signature
            ):
                print(f"Stanice zo súboru {basename} sú už uložené, preskakujem.")
                return
        except Exception:
            pass

    payload = {
        "schema_version": SCHEMA_VERSION,
        "source": "SHMÚ AWS 1-min (CC BY 4.0)",
        "source_file": basename,
        "minuta_is_utc": SHMU_MINUTA_IS_UTC,
        "updated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "stations": stations_out,
    }

    out_file.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"Hotovo! Súbor: {basename}, staníc: {len(stations_out)}/{len(TARGET_STATIONS)}")
    for k, s in stations_out.items():
        print(
            f"  {k} ({s['short']}): T={s['t']}°C, RH={s['rh']}%, DP={s['dp']}°C, "
            f"QFE={s['p_qfe']}, MSL={s['p_msl']}, V={s['ws']}/{s['gust']} m/s, "
            f"dohl={s['dohl_m']} m, t={s['time_utc']}"
        )


if __name__ == "__main__":
    main()
