# Eko in Motion

A 3D map of Lagos public transport that runs in your browser. Trains move along their real routes at timetabled times and planes take off and land at the airport, over about 390,000 buildings, with hand-modelled landmarks such as the National Arts Theatre and the Lekki–Ikoyi Link Bridge.

**Nothing on the map is live.** Every position is estimated from a timetable or survey.

**[Open the map](https://walixo.github.io/eko-in-motion/)**

## Run it

You need Git and Python 3. There is nothing to install or build.

```bash
git clone https://github.com/walixo/eko-in-motion.git
```

```bash
cd eko-in-motion
```

```bash
python3 -m http.server 8000 --directory web
```

Then open <http://localhost:8000>. Opening `index.html` directly will not work, because browsers block pages opened that way from reading data files.

Small screens get a lighter city with fewer trees and simpler buildings. To choose yourself, add `?detail=light` or `?detail=full` to the address.

## Add danfos and ferries on your own computer

This repository includes the Blue and Red Line trains and flights. The danfo survey and ferry feed have no clear licence for sharing, so a script downloads them for you. **Do not commit or publish the result.** [DATA.md](DATA.md) explains why.

```bash
python3 -m venv .venv
```

```bash
.venv/bin/pip install -r requirements.txt
```

```bash
.venv/bin/python scripts/fetch.py map trains surveys
```

```bash
.venv/bin/python scripts/build_services.py --all
```

On Windows, use `.venv\Scripts\python` in place of `.venv/bin/python`. Reload the page and about 7,000 vehicles appear on a weekday morning. The files go into `web/local/`, which Git ignores and the page reads only on `localhost`.

## What is in here

| Path | Purpose |
| --- | --- |
| `web/app.js` | Map drawing, camera, panels and search |
| `web/sim.js` | Turns timetables into vehicle positions |
| `scripts/build_flights.py` | Flight times, typed in from published pages, estimated domestic arrivals, and the paths planes take |
| `web/landmarks.js` | Landmark models and the tour |
| `web/roads.js` | Road widths, junctions, surfaces and markings |
| `web/trees.js` | Tree shapes and where they are planted |
| `web/*.json`, `web/ground.webp` | Map data, already built |
| `scripts/` | Rebuild the data from its sources |
| `.github/workflows/pages.yml` | Updates the website after each push to `main` |
| `tests/sim.test.js` | Timetable checks: `node tests/sim.test.js` |

To rebuild the city as well, after the steps above:

```bash
.venv/bin/python scripts/fetch_rasters.py h && .venv/bin/python scripts/fetch_rasters.py s
```

```bash
.venv/bin/python scripts/sample_heights.py && .venv/bin/python scripts/build_basemap.py && .venv/bin/python scripts/build_city.py
```

Overture Maps removes old releases. If the map download fails, change `RELEASE` in `scripts/fetch.py` to a current one.

## Known gaps

- Flight paths are invented and flights are not live. Domestic arrivals are estimated from the departures. There are no domestic flights at weekends, some international airlines are missing, and most of the rest are assumed to fly daily.
- No BRT or Lagos Bus Services routes: no open route map or timetable was found.
- Outer areas such as Ikorodu, Badagry, Festac and most of Lekki have no 3D buildings.
- Most building heights are satellite estimates and run low for towers.
- Road widths, lanes and markings are invented. So are the heights and piers of bridges over water. Flyovers on land are drawn flat.
- Roof shapes, windows, shops and other building details are invented. So is the exact spot and kind of every tree.
- Landmarks are likenesses. The theatre's tilt, the mosque's proportions and the stadium's height are approximate.

Corrections from people who know the city are especially welcome, as are new landmarks. Only add data that you have the right to share, and say where it came from.

## Licence

Code is under the [MIT licence](LICENSE). Map data has its own terms, listed in [DATA.md](DATA.md).
