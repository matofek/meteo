import json
import math
import os
import re
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import eccodes
import numpy as np
import requests

BASE_URL = "https://opendata.shmu.sk/meteorology/weather/nwp/aladin/sk/4.5km/"
MAX_HOURS = 72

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

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "AstroMeteo-KE/1.0 (+GitHubActions)"})


def list_hrefs(url: str, pattern: str) -> list[str]:
    resp = SESSION.get(url, timeout=30)
    resp.raise_for_status()
    return sorted(set(re.findall(pattern, resp.text)))


def find_latest_run() -> tuple[str, str, list[str]]:
    """Nájde najnovší dostupný dátum a beh (0000/0600/1200/1800) s dostatkom hodín."""
    dates = list_hrefs(BASE_URL, r'href="(\d{8})/"')
    for date_str in reversed(dates[-3:]):
        runs = list_hrefs(f"{BASE_URL}{date_str}/", r'href="(\d{4})/"')
        for run_str in reversed(runs):
            run_url = f"{BASE_URL}{date_str}/{run_str}/"
            files = list_hrefs(
                run_url,
                rf'href="(al-grib_sk_\d{{3}}-{date_str}-{run_str}-nwp-\.grb)"',
            )
            # Počkáme, kým má beh aspoň 48 hodín, inak vezmeme predchádzajúci kompletný beh
            if len(files) >= 48:
                return date_str, run_str, files
    raise RuntimeError("Nenašiel sa žiadny kompletný beh modelu ALADIN.")


def calc_dew_point(temp_c: float, rh: float) -> float:
    rh = max(1.0, min(100.0, rh))
    a, b = 17.625, 243.04
    gamma = math.log(rh / 100.0) + (a * temp_c) / (b + temp_c)
    return round((b * gamma) / (a - gamma), 1)


def normalize_cloud(val: float) -> int:
    # GRIB oblačnosť býva 0..1 alebo 0..100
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
            idx = int(np.argmin(d2))
            wind_idx.append({"lat": lat, "lon": lon, "idx": idx})
    return loc_idx, wind_idx


def classify_message(short: str, name: str, level_type: str, level: int) -> str | None:
    s = short.lower()
    n = name.lower()

    if s in ("2t", "t") and (level == 2 or "2 metre" in n):
        return "temp_k"
    if s in ("2d", "d2m") and (level == 2 or "dew" in n):
        return "dew_k"
    if s in ("2r", "r", "rh") and (level == 2 or "relative humidity" in n):
        return "rh"
    if s in ("10u", "u10") or (s == "u" and level == 10):
        return "u10"
    if s in ("10v", "v10") or (s == "v" and level == 10):
        return "v10"
    if s in ("10fg", "fg10", "gust") or "gust" in n:
        return "gust"
    if s in ("msl", "prmsl") or "mean sea level" in n:
        return "msl_pa"
    if s in ("tcc",) or "total cloud cover" in n:
        return "cloud_total"
    if s in ("lcc",) or "low cloud cover" in n:
        return "cloud_low"
    if s in ("mcc",) or "medium cloud cover" in n:
        return "cloud_mid"
    if s in ("hcc",) or "high cloud cover" in n:
        return "cloud_high"
    if s in ("tp", "apcp", "prate") or "total precipitation" in n:
        return "precip"
    if s == "u" and level_type == "isobaricInhPa" and level in (250, 300):
        return "u_jet"
    if s == "v" and level_type == "isobaricInhPa" and level in (250, 300):
        return "v_jet"
    return None


def main() -> None:
    date_str, run_str, files = find_latest_run()
    run_dt = datetime.strptime(f"{date_str}{run_str}", "%Y%m%d%H%M").replace(tzinfo=timezone.utc)
    run_url = f"{BASE_URL}{date_str}/{run_str}/"

    out_dir = Path("data")
    out_dir.mkdir(exist_ok=True)

    # Zabráni zbytočnému sťahovaniu, ak už rovnaký beh máme
    meta_file = out_dir / "aladin.json"
    run_id = f"{date_str}_{run_str}"
    if meta_file.exists():
        try:
            existing = json.loads(meta_file.read_text(encoding="utf-8"))
            if existing.get("run_id") == run_id and len(existing.get("times_utc", [])) >= min(len(files), MAX_HOURS + 1):
                print(f"Beh {run_id} je už aktuálny, preskakujem.")
                return
        except Exception:
            pass

    selected_files = []
    for fname in files:
        m = re.search(r"al-grib_sk_(\d{3})-", fname)
        if m and int(m.group(1)) <= MAX_HOURS:
            selected_files.append((int(m.group(1)), fname))
    selected_files.sort()

    loc_idx = None
    wind_idx = None
    inventory = []
    times_utc = []

    series = {k: [] for k in LOCATIONS}
    wind_frames = []

    with tempfile.TemporaryDirectory() as tmpdir:
        for i, (step_h, fname) in enumerate(selected_files):
            grb_path = Path(tmpdir) / fname
            r = SESSION.get(run_url + fname, timeout=45)
            r.raise_for_status()
            grb_path.write_bytes(r.content)

            valid_dt = run_dt + timedelta(hours=step_h)
            times_utc.append(valid_dt.strftime("%Y-%m-%dT%H:%M:%SZ"))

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
                        name = str(eccodes.codes_get(gid, "name"))
                        level_type = str(eccodes.codes_get(gid, "typeOfLevel"))
                        level = int(eccodes.codes_get(gid, "level"))
                        units = str(eccodes.codes_get(gid, "units"))
                        param_id = int(eccodes.codes_get(gid, "paramId"))

                        # Uložíme inventár premenných z kroku 001 (000 nemusí mať akumulované zrážky)
                        if step_h == 1 or (i == 0 and len(selected_files) == 1):
                            inventory.append({
                                "shortName": short,
                                "name": name,
                                "paramId": param_id,
                                "typeOfLevel": level_type,
                                "level": level,
                                "units": units,
                            })

                        field = classify_message(short, name, level_type, level)
                        if field is None:
                            continue

                        if loc_idx is None:
                            lats = eccodes.codes_get_array(gid, "latitudes")
                            lons = eccodes.codes_get_array(gid, "longitudes")
                            loc_idx, wind_idx = build_index_map(lats, lons)

                        vals = eccodes.codes_get_array(gid, "values")
                        for k, idx in loc_idx.items():
                            raw_loc[k][field] = float(vals[idx])

                        # Veternú mriežku ukladáme pre prvých 24h (každé 3 hodiny)
                        if step_h <= 24 and step_h % 3 == 0:
                            if field == "u10":
                                wind_u = [round(float(vals[w["idx"]]), 1) for w in wind_idx]
                            elif field == "v10":
                                wind_v = [round(float(vals[w["idx"]]), 1) for w in wind_idx]
                    finally:
                        eccodes.codes_release(gid)

            if wind_u is not None and wind_v is not None:
                wind_frames.append({
                    "time_utc": times_utc[-1],
                    "u": wind_u,
                    "v": wind_v,
                })

            for k in LOCATIONS:
                d = raw_loc[k]
                temp_c = round(d["temp_k"] - 273.15, 1) if "temp_k" in d else None
                rh = round(d["rh"] * 100.0 if d["rh"] <= 1.05 else d["rh"], 0) if "rh" in d else None
                if "dew_k" in d:
                    dew_c = round(d["dew_k"] - 273.15, 1)
                elif temp_c is not None and rh is not None:
                    dew_c = calc_dew_point(temp_c, rh)
                else:
                    dew_c = None

                u10, v10 = d.get("u10"), d.get("v10")
                if u10 is not None and v10 is not None:
                    w_spd = round(math.hypot(u10, v10), 1)
                    w_dir = int(round((math.degrees(math.atan2(-u10, -v10)) + 360) % 360))
                else:
                    w_spd, w_dir = None, None

                uj, vj = d.get("u_jet"), d.get("v_jet")
                jet_spd = round(math.hypot(uj, vj), 1) if (uj is not None and vj is not None) else None

                series[k].append({
                    "t": temp_c,
                    "dp": dew_c,
                    "rh": int(rh) if rh is not None else None,
                    "ws": w_spd,
                    "wd": w_dir,
                    "gust": round(d["gust"], 1) if "gust" in d else None,
                    "p": round(d["msl_pa"] / 100.0, 1) if "msl_pa" in d else None,
                    "cc": normalize_cloud(d["cloud_total"]) if "cloud_total" in d else None,
                    "cl": normalize_cloud(d["cloud_low"]) if "cloud_low" in d else None,
                    "cm": normalize_cloud(d["cloud_mid"]) if "cloud_mid" in d else None,
                    "ch": normalize_cloud(d["cloud_high"]) if "cloud_high" in d else None,
                    "pr_raw": round(d["precip"], 2) if "precip" in d else None,
                    "jet": jet_spd,
                })

    payload = {
        "source": "SHMÚ ALADIN 4.5 km (CC BY 4.0)",
        "run_id": run_id,
        "run_utc": run_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "updated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "times_utc": times_utc,
        "locations": {
            k: {**LOCATIONS[k], "hourly": series[k]} for k in LOCATIONS
        },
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
    (out_dir / "aladin_inventory.json").write_text(
        json.dumps(inventory, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Hotovo! Beh {run_id}, hodín: {len(times_utc)}, parametrov v inventári: {len(inventory)}")


if __name__ == "__main__":
    main()
