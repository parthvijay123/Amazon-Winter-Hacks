# Delhi data and its limits

[Back to RaatSetu](../README.md) · [Occupancy calculations](#delhi-occupancy-data)

A location on the map is a public shelter record. A timestamp, travel time or bed count in a shift is a simulation input. The historical tab reads a third, independent dataset. No occupancy report creates a hold or updates a shift.

Run the optional import commands from the repository root. Neither importer is needed to start the app.

## Delhi simulation map

Both teams start near **Naya Bazaar** in Old Delhi. Select a shelter pin to inspect its road distance and open the corresponding Delhi Urban Shelter Improvement Board (DUSIB) record. Selecting a pin only highlights a route. A hold requires a separate, successful request. Choose **New shift** if you still have a link to an earlier fictional scenario.

| Map label | DUSIB source | Approx. road distance | Simulated drive | Simulated opening allocation |
| --- | --- | ---: | ---: | ---: |
| Fatehpuri | [011 · Fatehpuri Old Delhi Railway Station](https://www.delhishelterboard.in/occupancy-report/ns-detail.php?nsid=11) | 1.3 km | 4 min | 5 |
| Motia Khan | [028 · Commercial Building, Motia Khan](https://www.delhishelterboard.in/occupancy-report/ns-detail.php?nsid=28) | 2.6 km | 7 min | 3 |
| Yamuna Bazar | [098 · Yamuna Bazar Old Bridge](https://www.delhishelterboard.in/occupancy-report/ns-detail.php?nsid=98) | 3.2 km | 11 min | 4 |

The pin coordinates come from the three public records accessed on 19 December 2026. Record 028 labels its latitude and longitude in reverse, so the importer uses the pair in Delhi’s geographic range. The three allocations create a reproducible handoff conflict. They are independent of actual shelter capacity and historical occupancy.

Street and route data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), via the [BBBike NewDelhi extract](https://download.bbbike.org/osm/bbbike/NewDelhi/) dated 12 December 2026. The derived map and route data retain this attribution and license. The browser uses the bundled map without a tile service, device location or API key.

[The map generator](../scripts/delhi.py) projects local streets onto a metre grid and runs Dijkstra’s algorithm once from a road node near Naya Bazaar. It uses road length as the cost, respects basic one-way and access tags, and rounds the resulting distances to one decimal kilometre for display. Routes end at nearby road nodes. They do not account for all access restrictions, turn rules, temporary closures, entrance locations or traffic. **Do not use these paths for navigation or real dispatch.** Ranking uses the fixed travel times in the table.

<details>
<summary>Rebuild the map from the same extract (optional)</summary>

The application needs only the bundled files. To regenerate them, use Python 3.12 and the same OSM extract outside the repository. The original PBF had SHA-256 `3b9f95a2e28e18987cc07d6ca4ac9d7ddb7a85b6a2f941390f499b9a0c92ec1f`. The download rotates, so a newer file may change roads, distances and tests.

```sh
python3 -m venv /tmp/raatsetu-map
/tmp/raatsetu-map/bin/python -m pip install osmium==4.4.0 shapely==2.2.0
/tmp/raatsetu-map/bin/python scripts/delhi.py /path/to/NewDelhi.osm.pbf
npm run check
```

</details>

## Delhi occupancy data

Open [Historical data](http://127.0.0.1:5173/#history) on the database-backed app. Choose **18 Dec** and increase the group size from three to five. The count changes from **208 to 195**. These are listings where the reported numbers meet a size threshold. The difference tells us nothing about current vacancies, access rules or travel time. Switching views keeps the simulation running, including hold expiry.

**Source.** The Delhi Urban Shelter Improvement Board (DUSIB) published the [Shelter Homes Occupancy Report](https://www.delhishelterboard.in/occupancy-report/). This snapshot was marked updated on 19 December 2026 at 13:16:11 IST and covers the **night** columns for 12–18 December 2026. The source is a rolling report and can change throughout the day. Its 383 listings include six categories, including summer shelters. A listing alone does not establish that a site was open.

For a group of three on **18 December**, the four mutually exclusive outcomes account for all listings.

| Outcome | Listings | Rule |
| --- | ---: | --- |
| Missing | 147 | An `NA` night count means unknown. A reported zero is a count. |
| Needs review | 12 | A count was reported, but capacity was zero or occupancy exceeded capacity. |
| Below size | 16 | Listed capacity minus reported occupancy was less than three. |
| Meets size | 208 | The difference was at least three. |

The 236 reporting sites recorded 4,955 people, including counts marked for review. The size calculation excludes both missing and flagged records. Reporting coverage varies by night, so a higher bar can also reflect more reports. The exercise checks data quality and arithmetic. No shelter operator has validated the workflow in the field.

**Reproducibility.** The repository contains only [aggregates by category and night](../src/domain/nights.ts). Each category stores totals and counts of capacity margins from 0 through 11, with 12 or more in the final bucket. The historical aggregates contain no shelter contacts, street addresses or raw HTML. The importer checks the number of reports and the occupancy total against the source for every night. The [tests](../tests/history.test.ts) verify those totals and the classification for all 12 group sizes.

To check the included data, run `npm run check`. To reproduce the import from the same saved HTML, use Python 3 and the standard library. Save the report outside the repository. A later download may yield different numbers or dates.

```sh
python3 scripts/occupancy.py /path/to/report.html > /tmp/nights.ts
diff -u src/domain/nights.ts /tmp/nights.ts
```

The original HTML had SHA-256 `55eb07832b0faf5c6b594b1cc4d079809fd8c3c84d112a85b1d9fc7cb8dbc6d3`. A new snapshot requires reviewing dates, labels, tests and figures together.

## Project credits

The scenario draws on [Delhi’s winter outreach plan](https://delhishelterboard.in/main/wp-content/uploads/2026/11/D-636-Winter-Action-Plan-2026-27.pdf). The layout takes inspiration from [Fleet Ride Dispatch by UIGO Studio](https://dribbble.com/shots/27956436-Fleet-Ride-Dispatch-Platform-SaaS-Dashboard). [Inter](https://github.com/rsms/inter/blob/master/LICENSE.txt) and [Lucide](https://lucide.dev/license) are bundled locally with their license notices.
