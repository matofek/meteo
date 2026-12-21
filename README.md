# AstroMeteo KE (SHMÚ ALADIN 4.5 km + WebGL oblačnosť)

Astronomická a meteorologická webová PWA aplikácia pre východné Slovensko (Košice, Idka, Kojšovská hoľa, Prešov, Svidník, Poprad).

## Zdroje dát
* **Meteorologický model & WebGL mapa oblačnosti:** SHMÚ ALADIN 4,5 km (72h predpoveď, tlakové hladiny 925–250 hPa, veterná mriežka 10 m, 2D WebGL RGBA atlas oblačnosti pre celé SR) — [opendata.shmu.sk](https://opendata.shmu.sk), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.sk).
* **Doplnok pre prízemný rosný bod:** 2 m relatívna vlhkosť (Open-Meteo) prepočítaná Magnusovou rovnicou voči lokálnej teplote SHMÚ ALADIN.
* **Radar / IR satelit:** RainViewer.
* **Geomagnetická aktivita:** NOAA SWPC Planetary K-index.
* **Podkladová mapa:** OpenStreetMap (tmavý CSS filter bez API kľúča).

## Spustenie novej WebGL vrstvy na GitHube
1. Nahrajte súbory do repozitára (priečinok `data/` nemažte).
2. V **Actions → Stiahnut SHMU ALADIN 4.5km → Run workflow** spustite jeden ručný beh, aby sa vygeneroval `data/aladin_clouds.png` a aktualizovaný `data/aladin.json` (v6).
