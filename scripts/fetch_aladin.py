import json
import math
import re
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import eccodes
import numpy as np
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

BASE_URL = "https://opendata.shmu.sk/meteorology/weather/nwp/aladin/sk/4.5km/"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
MAX_HOURS = 72
SCHEMA_VERSION = 3

LOCATIONS = {
    "kosice": {"name": "Košice", "lat": 48.7164, "lon": 21.2611},
    "idka": {"name": "Idka", "lat": 48.7450, "lon": 20.9960},
    "kojsovka": {"name": "Kojšovská hoľa", "lat": 48.7822, "lon": 20.9875},
    "presov": {"name": "Prešov", "lat": 48.9984, "lon": 21.2339},
    "svidnik": {"name": "Svidník", "lat": 49.3082, "lon": 21.5703},
    "poprad": {"name": "Poprad", "lat": 49.0614, "lon": 20.2979},
}

# Ľahká veterná mriežka pre východné Slovensko (pre WindModule)
WIND_LATS = [48.35, 48.60, 48.85, 49.10, 49.35]
WIND_LONS = [19.80, 20.25, 20.70, 21.15, 21.60, 22.05]


def make_session() -> requests.Session:
    session = requests.Session()
    session.headers.update({"User-Agent": "AstroMeteo-KE/3.0 (+GitHubActions)"})
    retry = Retry(
        total=4,
        connect=4,
        read=4,
        backoff_factor=1.2,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET"],
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session


SESSION = make_session()


def fetch_with_retry(url: str, params: dict | None = None, timeout: int = 45, attempts: int = 5) -> requests.Response:
    last_err = None
    for attempt in range(1, attempts + 1):
        try:
            # Pri opakovanom pokuse vynútime nové TCP spojenie (obíde mŕtvy Keep-Alive socket)
            headers = {"Connection": "close"} if attempt > 1 else None
            resp = SESSION.get(url, params=params, headers=headers, timeout=timeout)
            resp.raise_for_status()
            return resp
        except requests.RequestException as exc:
            last_err = exc
            if attempt < attempts:
                wait_s = round(1.5 * attempt, 1)
                print(f"Pokus {attempt}/{attempts} zlyhal ({exc}). Čakám {wait_s}s...")
                time.sleep(wait_s)
    raise RuntimeError(f"Nepodarilo sa stiahnuť {url} po {attempts} pokusoch: {last_err}") from last_err


def list_hrefs(url: str, pattern: str) -> list[str]:
    resp = fetch_with_retry(url, timeout=30)
    return sorted(set(re.findall(pattern, resp.text)))


def find_latest_run() -> tuple[str, str, list[str]]:
    dates = list_hrefs(BASE_URL, r'href="(\d{8})/"')
    for date_str in reversed(dates[-3:]):
        runs = list_hrefs(f"{BASE_URL}{date_str}/", r'href="(\d{4})/"')
        for run_str in reversed(runs):
            run_url = f"{BASE_URL}{date_str}/{run_str}/"
            files = list_hrefs(
                run_url,
                rf'href="(al-grib_sk_\d{{3}}-{date_str}-{run_str}-nwp-\.grb)"',
            )
            if len(files) >= 48:
                return date_str, run_str, files
    raise RuntimeError("Nenašiel sa žiadny kompletný beh modelu ALADIN.")


def fetch_surface_dewpoint_fallback(lat: float, lon: float) -> dict[str, tuple[int | None, float | None]]:
    """Doplnok (cesta č. 2): prízemná 2m vlhkosť a rosný bod, keďže SHMÚ GRIB má RH len od 925 hPa."""
    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": "relative_humidity_2m,dew_point_2m",
        "timezone": "UTC",
        "past_days": 1,
        "forecast_days": 4,
    }
    try:
        resp = fetch_with_retry(OPEN_METEO_URL, params=params, timeout=25, attempts=3)
        hourly = resp.json().get("hourly", {})
        times = hourly.get("time", [])
        rhs = hourly.get("relative_humidity_2m", [])
        dps = hourly.get("dew_point_2m", [])
        out = {}
        for t_str, rh_v, dp_v in zip(times, rhs, dps):
            key = f"{t_str}:00Z" if len(t_str) == 16 else t_str
            rh_clean = int(round(rh_v)) if rh_v is not None else None
            dp_clean = round(float(dp_v), 1) if dp_v is not None else None
            out[key] = (rh_clean, dp_clean)
        return out
    except Exception as exc:
        print(f"Varovanie: Nepodarilo sa stiahnuť doplnkový 2m rosný bod ({lat}, {lon}): {exc}")
        return {}


def normalize_cloud(val: float) -> int:
    pct = val * 100.0 if val <= 1.05 else val
    return int(round(max(0.0, min(100.0, pct))))


def build_index_map(lats: np.ndarray, lons: np.ndarray) -> tuple[dict[str, int], list[dict]]:
    loc_idx = {}
    for key, loc in LOCATIONS.items():
        d2 = (lats - loc["lat"]) ** 2 + (lons - loc["lon"]) ** 2
        loc_idx[key] = int(np.argmin(d2))

    wind_idx = []
    for lat in WIND_LATS:
        for lon in WIND_LONS:
            d2 = (lats - lat) ** 2 + (lons - lon) ** 2
            wind_idx.append({"lat": lat, "lon": lon, "idx": int(np.argmin(d2))})
    return loc_idx, wind_idx


def classify_message(short: str, level_type: str, level: int) -> str | None:
    if short == "2t" and level_type == "heightAboveGround" and level == 2:
        return "temp_k"
    if short == "10u" and level_type == "heightAboveGround" and level == 10:
        return "u10"
    if short == "10v" and level_type == "heightAboveGround" and level == 10:
        return "v10"
    if short == "ugust" and level_type == "heightAboveGround" and level == 10:
        return "ugust"
    if short == "vgust" and level_type == "heightAboveGround" and level == 10:
        return "vgust"
    if short == "prmsl":
        return "msl_pa"
    if short == "tcc":
        return "cloud_total"
    if short == "lcc":
        return "cloud_low"
    if short == "mcc":
        return "cloud_mid"
    if short == "hcc":
        return "cloud_high"
    if short == "tp":
        return "precip"
    if short == "cape":
        return "cape"

    if level_type == "isobaricInhPa":
        if short == "u" and level == 250:
            return "u250"
        if short == "v" and level == 250:
            return "v250"
        if short == "u" and level == 850:
            return "u850"
        if short == "v" and level == 850:
            return "v850"
        if short == "r" and level == 925:
            return "rh925"
        if short == "r" and level == 500:
            return "rh500"
        if short == "r" and level == 250:
            return "rh250"
    return None


def main() -> None:
    date_str, run_str, files = find_latest_run()
    run_dt = datetime.strptime(f"{date_str}{run_str}", "%Y%m%d%H%M").replace(tzinfo=timezone.utc)
    run_url = f"{BASE_URL}{date_str}/{run_str}/"

    out_dir = Path("data")
    out_dir.mkdir(exist_ok=True)

    meta_file = out_dir / "aladin.json"
    run_id = f"{date_str}_{run_str}"
    if meta_file.exists():
        try:
            existing = json.loads(meta_file.read_text(encoding="utf-8"))
            if (
                existing.get("schema_version") == SCHEMA_VERSION
                and existing.get("run_id") == run_id
                and len(existing.get("times_utc", [])) >= min(len(files), MAX_HOURS + 1)
            ):
                print(f"Beh {run_id} (v{SCHEMA_VERSION}) je už aktuálny, preskakujem.")
                return
        except Exception:
            pass

    selected_files = []
    for fname in files:
        m = re.search(r"al-grib_sk_(\d{3})-", fname)
        if m and int(m.group(1)) <= MAX_HOURS:
            selected_files.append((int(m.group(1)), fname))
    selected_files.sort()

    # Doplnkový 2m rosný bod a RH pre cestu č. 2
    dew_fallback = {
        k: fetch_surface_dewpoint_fallback(loc["lat"], loc["lon"])
        for k, loc in LOCATIONS.items()
    }

    loc_idx = None
    wind_idx = None
    times_utc = []
    series = {k: [] for k in LOCATIONS}
    wind_frames = []
    tp_meta = {}

    with tempfile.TemporaryDirectory() as tmpdir:
        for i, (step_h, fname) in enumerate(selected_files):
            grb_path = Path(tmpdir) / fname
            r = fetch_with_retry(run_url + fname, timeout=45)
            grb_path.write_bytes(r.content)

            # Šetríme server SHMÚ malou pauzou medzi súbormi
            if i + 1 < len(selected_files):
                time.sleep(0.15)

            valid_dt = run_dt + timedelta(hours=step_h)
            valid_iso = valid_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
            times_utc.append(valid_iso)

            raw_loc = {k: {} for k in LOCATIONS}
            wind_u = None
            wind_v = None

            with open(grb_path, "rb") as f:
                while True:
                    gid = eccodes.codes_grib_new_from_file(f)
                    if gid is None:
                        break
                    try:
                        short = str(eccodes.codes_get(gid, "shortName"))
                        level_type = str(eccodes.codes_get(gid, "typeOfLevel"))
                        level = int(eccodes.codes_get(gid, "level"))

                        if short == "tp" and step_h == 1 and not tp_meta:
                            for key in ("units", "stepType", "stepRange"):
                                try:
                                    tp_meta[key] = str(eccodes.codes_get(gid, key))
                                except Exception:
                                    tp_meta[key] = None

                        field = classify_message(short, level_type, level)
                        if field is None:
                            continue

                        if loc_idx is None:
                            lats = eccodes.codes_get_array(gid, "latitudes")
                            lons = eccodes.codes_get_array(gid, "longitudes")
                            loc_idx, wind_idx = build_index_map(lats, lons)

                        vals = eccodes.codes_get_array(gid, "values")
                        for k, idx in loc_idx.items():
                            raw_loc[k][field] = float(vals[idx])

                        if step_h <= 24 and step_h % 3 == 0:
                            if field == "u10":
                                wind_u = [round(float(vals[w["idx"]]), 1) for w in wind_idx]
                            elif field == "v10":
                                wind_v = [round(float(vals[w["idx"]]), 1) for w in wind_idx]
                    finally:
                        eccodes.codes_release(gid)

            if wind_u is not None and wind_v is not None:
                wind_frames.append({"time_utc": valid_iso, "u": wind_u, "v": wind_v})

            for k in LOCATIONS:
                d = raw_loc[k]
                temp_c = round(d["temp_k"] - 273.15, 1) if "temp_k" in d else None

                u10, v10 = d.get("u10"), d.get("v10")
                if u10 is not None and v10 is not None:
                    w_spd = round(math.hypot(u10, v10), 1)
                    w_dir = int(round((math.degrees(math.atan2(-u10, -v10)) + 360) % 360))
                else:
                    w_spd, w_dir = None, None

                ug, vg = d.get("ugust"), d.get("vgust")
                gust = round(math.hypot(ug, vg), 1) if (ug is not None and vg is not None) else None

                u250, v250 = d.get("u250"), d.get("v250")
                jet = round(math.hypot(u250, v250), 1) if (u250 is not None and v250 is not None) else None

                u850, v850 = d.get("u850"), d.get("v850")
                if None not in (u250, v250, u850, v850):
                    shear = round(math.hypot(u250 - u850, v250 - v850), 1)
                else:
                    shear = None

                cc = normalize_cloud(d["cloud_total"]) if "cloud_total" in d else None
                cl = normalize_cloud(d["cloud_low"]) if "cloud_low" in d else None
                cm = normalize_cloud(d["cloud_mid"]) if "cloud_mid" in d else None
                if "cloud_high" in d:
                    ch = normalize_cloud(d["cloud_high"])
                elif None not in (cc, cl, cm):
                    ch = max(0, cc - max(cl, cm))
                else:
                    ch = None

                rh2m, dp2m = dew_fallback[k].get(valid_iso, (None, None))

                series[k].append({
                    "t": temp_c,
                    "dp": dp2m,
                    "rh": rh2m,
                    "ws": w_spd,
                    "wd": w_dir,
                    "gust": gust,
                    "p": round(d["msl_pa"] / 100.0, 1) if "msl_pa" in d else None,
                    "cc": cc,
                    "cl": cl,
                    "cm": cm,
                    "ch": ch,
                    "pr_raw": round(d["precip"], 5) if "precip" in d else None,
                    "cape": int(round(d["cape"])) if "cape" in d else None,
                    "jet": jet,
                    "shear": shear,
                    "rh925": int(round(d["rh925"])) if "rh925" in d else None,
                    "rh500": int(round(d["rh500"])) if "rh500" in d else None,
                    "rh250": int(round(d["rh250"])) if "rh250" in d else None,
                })

    is_accum = tp_meta.get("stepType") == "accum"
    for k in LOCATIONS:
        prev_raw = 0.0
        for row in series[k]:
            raw = row["pr_raw"]
            if raw is None:
                row["pr"] = 0.0
                continue
            delta = max(0.0, raw - prev_raw) if is_accum else max(0.0, raw)
            prev_raw = raw
            row["pr"] = round(delta * 1000.0, 2) if tp_meta.get("units") == "m" else round(delta, 2)

    payload = {
        "schema_version": SCHEMA_VERSION,
        "source": "SHMÚ ALADIN 4.5 km (CC BY 4.0)",
        "dew_point_source": "Open-Meteo (doplnok pre 2m rosný bod a RH)",
        "run_id": run_id,
        "run_utc": run_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "updated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "tp_meta": tp_meta,
        "times_utc": times_utc,
        "locations": {k: {**LOCATIONS[k], "hourly": series[k]} for k in LOCATIONS},
        "wind_grid": {
            "lats": WIND_LATS,
            "lons": WIND_LONS,
            "frames": wind_frames,
        },
    }

    (out_dir / "aladin.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"Hotovo v{SCHEMA_VERSION}! Beh {run_id}, hodín: {len(times_utc)}, tp_meta: {tp_meta}")


if __name__ == "__main__":
    main()
