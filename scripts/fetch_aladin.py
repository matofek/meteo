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
