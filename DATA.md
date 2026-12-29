# Data sources and licences

The MIT licence covers the code only.

## Included in this repository

| Files | Source | Terms |
| --- | --- | --- |
| `water.json`, `roads.json`, `airport.json`, building outlines in `buildings.json` and `city_*.json` | [Overture Maps](https://overturemaps.org) release 2026-12-16.0, containing data © OpenStreetMap contributors, Google Open Buildings and Microsoft | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Share adapted versions of these files under the same licence |
| Building heights | Google Open Buildings 2.5D Temporal, 2023 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `ground.webp`, roof colours, tree areas | Copernicus Sentinel-2, 20 December 2026 | Free to use with credit: "Contains modified Copernicus Sentinel data 2026" |
| Train times in `services.json` | Timetables on [LAMATA's website](https://www.lamata-ng.com/our-schedule/) | No licence stated. Included as factual departure times |
| Domestic departure times in `flights.json` | [Lagos Traffic Radio](https://trafficradio961.ng/flight-schedule-for-monday-28th-september-2026/) list for Monday 28 September 2026, read through a web search because the site could not be reached directly | No licence stated. Included as factual departure times. Check against the original before relying on them |
| International times in `flights.json` | Public schedule and flight status pages, listed below | No licence stated. Included as individual factual times, not as a copy of any database |
| Domestic arrivals in `flights.json` | Estimated by `scripts/build_flights.py` from the departures | MIT, like the code |
| Station positions in `stops.json` | [lagos-gtfs](https://github.com/lagos-transit/lagos-gtfs) (unofficial) | No licence stated. 13 points, moved onto the mapped track |
| `vendor/three.min.js` | [three.js](https://threejs.org) r158 | MIT |

The page loads the Danfo and Barlow fonts from Google Fonts.

## Not included, and why

**Danfo and minibus survey.** Collected by WhereIsMyTransport, dated November 2022. It sits inside World Bank research package RR_NGA_2025_298, whose README says the data "was procured for study purposes". The package carries a Modified BSD licence, but nothing says that this covers the third-party survey, and the company has closed. Do not republish the survey, or files built from it, without written permission.

**Ferries.** Feed by Public Tech Studio for LagosFerries.com. No licence was found in the feed or its listings. Ask the publisher before republishing.

`scripts/fetch.py surveys` downloads both for personal use. `.gitignore` keeps the downloads (`work/`) and the files built from them (`web/local/`) out of Git.

## International flight times

Read through a web search on 29 December 2026, not from the airlines. All times are Lagos time. Where pages disagreed, the most recent winter time was used. Flights are shown daily unless days are given; for several airlines the days were not checked.

| Airline | Arrives | Leaves | Page |
| --- | --- | --- | --- |
| British Airways, Heathrow | 17:50 | 23:10 | [BA75](https://info.flightmapper.net/flight/British_Airways_BA_75), [BA74](https://travelingng.com/lagos-to-london-british-airways/) |
| Virgin Atlantic, Heathrow | 06:20, a landing on 28 December | 09:30 | [VS411](https://www.flightstats.com/v2/flight-tracker/arrivals/LOS), [VS412](https://www.flightaware.com/live/flight/VIR412) |
| Air Peace, Gatwick | 17:50 | 23:40 | [P47579](https://flyteam.jp/en/airline_route/lgw_los/flight_schedule), [P47578](https://www.airportia.com/flights/p47578/lagos/london/) |
| Emirates, Dubai | 16:20 | 18:05 | [EK783](https://www.skyscanner.ca/flight-tracker/emirates/ek783), [EK784](https://www.flightstats.com/v2/flight-tracker/EK/784) |
| Qatar Airways, Doha | 07:25, pages vary from 07:15 to 07:45 | 09:15 | [QR1407](https://info.flightmapper.net/flight/Qatar_Airways_QR_1407), [QR1408](https://flyteam.jp/en/airline_route/los_doh/flight_schedule) |
| Air France, Paris | 21:40 | 23:55, from April 2026 | [AF148](https://info.flightmapper.net/flight/Air_France_AF_148), [AF149](https://www.airportia.com/flights/af149/lagos/paris/) |
| KLM, Amsterdam | 21:00 Mon, Wed, Fri | 23:05 | [KL587](https://info.flightmapper.net/flight/KLM_KL_587), [KL588](https://www.airnavradar.com/data/flights/klm588) |
| Lufthansa, Frankfurt | 17:30 | not found | [LH568](https://info.flightmapper.net/route/Lufthansa_LH_FRA_LOS) |
| Delta, Atlanta | 09:00 | not found for winter | [DL54](https://www.airnavradar.com/data/flights/DL54) |
| United, Washington | 10:40 Mon, Wed, Fri, Sat, Sun | 23:50, same days assumed | [UA612](https://deeparrival.com/news/united-dulles-lagos-five-weekly-december-2026/), [UA613](https://www.flightstats.com/v2/flight-tracker/UA/613) |
| Turkish Airlines, Istanbul | 20:25 | 22:10 | [TK625 and TK626](https://allafrica.com/stories/202610130506.html). Its three extra weekly flights are not included |
| Ethiopian, Addis Ababa | 12:25 | 06:35, 13:40 | [ET901](https://info.flightmapper.net/flight/Ethiopian_Airlines_ET_901), [ET904](https://www.airportinformation.com/LOS/schedules), [ET900](https://www.planemapper.com/airports/LOS) |
| Kenya Airways, Nairobi | 11:30 | 12:25 | [KQ532](https://www.planemapper.com/flights/KQ532), [KQ533](https://flight-status.com/los-arrivals) |
| RwandAir, Kigali | 13:15 | not found | [WB202](https://flight-status.com/los-arrivals) |
| South African Airways, Johannesburg | 20:30 | not found | [SA60](https://flight-status.com/los-arrivals) |
| EgyptAir, Cairo | 13:00 | 14:45 | [MS875](https://info.flightmapper.net/flight/EgyptAir_MS_875), [MS876](https://www.trip.com/flights/status-ms876/) |
| Royal Air Maroc, Casablanca | 05:50 | 06:50 | [AT555](https://info.flightmapper.net/flight/Royal_Air_Maroc_AT_555), [AT554](https://www.airpaz.com/en/airports/murtala-muhammed-international-airport-los) |

No usable times were found for ASKY, Africa World Airlines, Delta from New York, or other airlines not listed.
