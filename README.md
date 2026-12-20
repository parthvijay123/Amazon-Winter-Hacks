# RaatSetu

**Four vans, twelve people, twelve beds. Why is one group still waiting?**

RaatSetu lets Delhi outreach teams practise finding beds for whole groups on a cold night. The night desk checks old shelter reports before sending vans and uses **AWS SAM, Lambda and DynamoDB Local** to prevent double bookings.

Why check first? On 18 December, **147 of 383 listings** in [Delhi’s night report](docs/delhi-data.md) had no occupancy figure. The historical view shows those gaps. The simulation uses separate, fictional bed counts.

[Quick start](#quick-start) · [AWS workflow](#aws-workflow) · [Project structure](#project-structure)

## Winter rush

Team A and Team B each help one group. The dispatcher plans for four more groups at Naya Bazaar using the beds left after both teams’ holds. Each van carries one group, in order of arrival **4, 3, 2 and 3**.

On a fresh shift, only seven beds have recent counts. A simulated call to Fatehpuri confirms five more.

| Shelter | Verified beds after the call | Nearest first | Plan together |
| --- | ---: | --- | --- |
| Fatehpuri | 5 | 4 people · 1 spare | 3 + 2 people |
| Motia Khan | 3 | 3 people | 3 people |
| Yamuna Bazar | 4 | 2 people · 2 spare | 4 people |
| **People placed** | **12 beds** | **9 of 12** | **12 of 12** |

Nearest-first leaves **1 + 2 beds** at different shelters. Van 4 needs all three in one place. Sending Van 1 to Yamuna Bazar lets Fatehpuri take the groups of three and two together.

The [planner](src/domain/rush.ts) uses dynamic programming to fit the most people, then the most groups, then minimize total travel time. We [tested 625 synthetic queues](tests/rush.test.ts) against all 256 assignments per queue. In the 85 cases with exactly 12 people for 12 beds, **72 could fit everyone**. The planner found all 72, largest-first found 60 and nearest-first found 26. The other 13 would require splitting a group.

## AWS workflow

**AWS SAM CLI** runs the HTTP API and Node.js Lambda handler locally. At approval, Lambda reads the latest shift from **DynamoDB Local** and reruns the planner. Even an unchanged report expires after 15 minutes.

```mermaid
flowchart TD
    desk("Dispatcher approves the plan") --> api("AWS SAM local HTTP API")
    api --> fn("Lambda recalculates assignments")
    fn --> valid("Is the approved plan still valid?")
    valid -->|No| reject("HTTP 409 · No new holds")
    valid -->|Yes| tx("DynamoDB Local transaction")
    tx --> shift("Save all 15-minute holds")
    tx --> record("Create the dispatch record")
    shift --> done("Confirm all groups after commit")
    record --> done
    classDef step fill:#062b4c,stroke:#295478,color:#cfebff,rx:12,ry:12
    classDef decision fill:#061b2b,stroke:#5495bd,color:#cfebff,stroke-dasharray:4 3,rx:12,ry:12
    class desk,api,fn,tx,shift,record,done,reject step
    class valid decision
```

The [transaction](src/store/dynamo.ts) checks the shift version and saves both items together. If two desks approve competing plans, only one can win. Retrying the same request returns its original reservation references.

In [10 simulated races](scripts/race.ts) between two desks, each run saved exactly one four-van plan and one matching dispatch record. [Replay the conflict](docs/walkthrough.md) · [Architecture and tradeoffs](docs/architecture.md)

## Quick start

With [Node.js 24](https://nodejs.org/), run the in-memory preview.

```sh
git clone https://github.com/parthvijay123/Amazon-Winter-Hacks.git raatsetu
cd raatsetu
npm ci
npm run preview
```

Open [RaatSetu](http://127.0.0.1:4173/), choose **Plan winter rush** → **Simulate call · confirm 5**, then compare both plans for **Van 4**. Try **four groups of 3** to see why even 12 beds can fall short.

### Run with AWS SAM

After `npm ci`, use [AWS SAM CLI and Docker Compose](docs/architecture.md#run-with-aws-sam) with ARM64 support. No AWS account is required.

| Terminal | Run from the repository root |
| --- | --- |
| 1 | `docker compose up -d` then `npm run api` |
| 2 | Once SAM is listening on port 3000, run `npm run web` |

Open the [local SAM dashboard](http://127.0.0.1:5173/) and repeat the example. Select **Hold all 12 places**, then match the request ID in **? → Run details** with the Lambda log in terminal 1.

## Project structure

| Path | What it contains |
| --- | --- |
| [src/web/](src/web/) | React dashboard, Delhi map and van comparison |
| [src/domain/](src/domain/) | Group assignment, report expiry and reservation rules |
| [src/api/handler.ts](src/api/handler.ts) | Lambda routes, request validation and logs |
| [src/store/](src/store/) | DynamoDB Local and in-memory storage |
| [template.yaml](template.yaml) · [compose.yaml](compose.yaml) | SAM function, API routes and local database |
| [scripts/](scripts/) · [tests/](tests/) | Build, data import, concurrency checks and planner tests |
| [docs/](docs/) | Architecture, walkthrough and data sources |

**Delhi data.** The [historical view](docs/delhi-data.md) covers 383 shelter listings from 12–18 December 2026. Locations and occupancy reports come from the Delhi Urban Shelter Improvement Board. Calls, travel times, available beds and reservations are simulated.
