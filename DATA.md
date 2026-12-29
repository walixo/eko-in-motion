# Data sources and licences

The MIT licence covers the code only.

## Included in this repository

| Files | Source | Terms |
| --- | --- | --- |
| `water.json`, `roads.json`, `airport.json`, building outlines in `buildings.json` and `city_*.json` | [Overture Maps](https://overturemaps.org) release 2026-12-16.0, containing data © OpenStreetMap contributors, Google Open Buildings and Microsoft | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Share adapted versions of these files under the same licence |
| Building heights | Google Open Buildings 2.5D Temporal, 2023 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `ground.webp`, roof colours, tree areas | Copernicus Sentinel-2, 20 December 2026 | Free to use with credit: "Contains modified Copernicus Sentinel data 2026" |
| Train times in `services.json` | Timetables on [LAMATA's website](https://www.lamata-ng.com/our-schedule/) | No licence stated. Included as factual departure times |
| Departure times in `flights.json` | [Lagos Traffic Radio](https://trafficradio961.ng/flight-schedule-for-monday-28th-september-2026/) list for Monday 28 September 2026, read through a web search because the site could not be reached directly | No licence stated. Included as factual departure times. Check against the original before relying on them |
| Station positions in `stops.json` | [lagos-gtfs](https://github.com/lagos-transit/lagos-gtfs) (unofficial) | No licence stated. 13 points, moved onto the mapped track |
| `vendor/three.min.js` | [three.js](https://threejs.org) r158 | MIT |

The page loads the Danfo and Barlow fonts from Google Fonts.

## Not included, and why

**Danfo and minibus survey.** Collected by WhereIsMyTransport, dated November 2022. It sits inside World Bank research package RR_NGA_2025_298, whose README says the data "was procured for study purposes". The package carries a Modified BSD licence, but nothing says that this covers the third-party survey, and the company has closed. Do not republish the survey, or files built from it, without written permission.

**Ferries.** Feed by Public Tech Studio for LagosFerries.com. No licence was found in the feed or its listings. Ask the publisher before republishing.

`scripts/fetch.py surveys` downloads both for personal use. `.gitignore` keeps the downloads (`work/`) and the files built from them (`web/local/`) out of Git.
