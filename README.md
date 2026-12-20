# AstroMeteo KE

Modulárna webová aplikácia (PWA) pre počasie, radar, vietor, SHMÚ ALADIN oblačnosť a astrofotografiu pre Košice a východné Slovensko.

## Štruktúra projektu

```text
astrometeo-ke/
├── index.html                  # Čistá HTML štruktúra
├── manifest.json               # PWA manifest (Pridať na plochu v mobile)
├── css/
│   └── style.css               # Tmavá téma, nočný červený režim, Leaflet štýly
├── js/
│   ├── config.js               # Predvolené lokality a zdieľaný stav
│   ├── ui.js                   # Pomocné UI funkcie, formátovanie, Astro Index
│   ├── map.js                  # Esri tmavá mapa + RainViewer radar/satelit
│   ├── wind.js                 # Modul Vietor (Windy-štýl heatmapa + častice)
│   ├── shmu.js                 # 24h prehrávač SHMÚ ALADIN oblačnosti
│   ├── weather.js              # Open-Meteo (aktuálne dáta, rosný bod, Jet Stream)
│   ├── geomag.js               # NOAA SWPC Kp-index (polárna žiara)
│   ├── astro.js                # Výpočet polohy Slnka a astronomickej tmy (-18°)
│   ├── moon.js                 # Fáza Mesiaca (SVG), východ/západ, dátumy fáz
│   ├── chart.js                # 24-hodinový canvas graf
│   ├── forecast.js             # 7-dňová predpoveď, nočný Astro Index a meteogram
│   └── main.js                 # Prepojenie modulov a udalostí
└── .github/workflows/
    └── pages.yml               # Automatické nasadenie na GitHub Pages
```

## Lokálne spustenie

Keďže projekt používa natívne ES moduly (`type="module"`), otvor ho cez lokálny server (nie cez `file://`):

```bash
python3 -m http.server 8000
```

Následne otvor v prehliadači `http://localhost:8000`.

## Nasadenie na GitHub Pages

1. Vytvor nový prázdny repozitár na GitHube (napr. `astrometeo-ke`).
2. Nahraj kód:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Inicializácia modulárneho AstroMeteo KE"
   git remote add origin https://github.com/TVOJE-MENO/astrometeo-ke.git
   git push -u origin main
   ```
3. Na GitHube otvor **Settings → Pages → Source** a vyber **GitHub Actions**.
4. Po ~30 sekundách pobeží aplikácia na `https://TVOJE-MENO.github.io/astrometeo-ke/`.
