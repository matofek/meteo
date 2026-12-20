# AstroMeteo KE (SHMÚ ALADIN 4.5 km)

Astronomická a meteorologická PWA aplikácia pre východné Slovensko (Košice, Idka, Kojšovská hoľa, Prešov, Svidník, Poprad).

## Zdroje dát
* **Meteorologický model:** SHMÚ ALADIN 4,5 km (72h predpoveď, tlakové hladiny 925–250 hPa, veterná mriežka 10 m) — [opendata.shmu.sk](https://opendata.shmu.sk), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.sk).
* **Doplnok pre prízemný rosný bod:** 2 m relatívna vlhkosť (Open-Meteo) prepočítaná Magnusovou rovnicou voči lokálnej teplote SHMÚ ALADIN.
* **Radar / IR satelit:** RainViewer.
* **Geomagnetická aktivita:** NOAA SWPC Planetary K-index.
* **Súmrak a fáza Mesiaca:** Lokálny astronomický výpočet v prehliadači.

## Nasadenie na GitHub Pages
1. Nahrajte súbory do svojho verejného repozitára (ak už máte vygenerovaný `data/aladin.json`, ponechajte ho na mieste).
2. V **Actions → Stiahnut SHMU ALADIN 4.5km** spustite workflow (následne sa spúšťa automaticky podľa časov zverejnenia SHMÚ).
3. V **Settings → Pages** vyberte zdroj **GitHub Actions**.
