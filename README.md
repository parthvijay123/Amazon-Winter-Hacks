# RaatSetu

**Two outreach teams see the last three beds at Motia Khan. Both have a group of three. Who can leave for the shelter?**

RaatSetu simulates winter shelter dispatch in Delhi. Teams compare nearby shelters and reserve beds for an entire group. The desk checks people in and updates old reports. **AWS SAM, Lambda and DynamoDB Local** let you try the same booking from two tabs without double-booking a bed.

[Quick start](#quick-start) · [AWS workflow](#aws-workflow) · [Project structure](#project-structure)

## Quick start

With [Node.js 24](https://nodejs.org/), run the in-memory preview.

```sh
git clone https://github.com/parthvijay123/Amazon-Winter-Hacks.git raatsetu
cd raatsetu
npm ci
npm run preview
```

Open [RaatSetu](http://127.0.0.1:4173/). The preview keeps shifts in memory until you stop the server.

### Try the same three beds from two tabs

1. In **Team A**, select **Open Team B**. Leave both groups at three people.
2. Return to Team A and choose **Hold 3** at Motia Khan. In Team B, try the same hold without refreshing.
3. Team B sees that Motia Khan is full. Choose **Hold 3** at Yamuna Bazar, which has four beds.
4. Switch to **Desk** and select **Check in 3** for Team A. Motia Khan now shows three arrivals and zero free beds. Check-in uses the original reservation.

Fatehpuri is closer, but its report is over 15 minutes old. The desk can confirm a new count after a simulated call.

## AWS workflow

The local SAM API invokes a Node.js Lambda handler. It checks the latest shift before each hold. A conditional write in DynamoDB Local prevents two teams from claiming the same beds.

```mermaid
flowchart TD
    team("Team requests a hold") --> api("AWS SAM local HTTP API")
    api --> fn("Lambda reads the latest shift")
    fn --> fit("Fresh report and room for everyone?")
    fit -->|No| other("Show alternatives")
    fit -->|Yes| db("DynamoDB Local checks the shift version")
    db -->|Unchanged| save("Save the hold and request receipt together")
    db -->|Changed| review("Read again and recheck capacity")
    save --> ref("Return a 15-minute hold reference")
    classDef step fill:#062b4c,stroke:#295478,color:#cfebff,rx:12,ry:12
    classDef decision fill:#061b2b,stroke:#5495bd,color:#cfebff,stroke-dasharray:4 3,rx:12,ry:12
    class team,api,fn,other,save,review,ref step
    class fit,db decision
```

If a response gets lost, repeating the same request returns its original reference. After two competing writes block a hold, the team must review the latest counts. [See the concurrency tests](tests/commands.test.ts).

### Run with AWS SAM

After `npm ci`, use the AWS SAM CLI and Docker with Compose and ARM64 support. Everything runs locally without an AWS account.

| Terminal | Run from the repository root |
| --- | --- |
| 1 | `docker compose up -d` then `npm run api` |
| 2 | Once SAM listens on port 3000, run `npm run web` |

Open the [local SAM dashboard](http://127.0.0.1:5173/). Place a hold, then match the request ID under **? → Run details** to the Lambda log in terminal 1.

## Project structure

| Path | Responsibility |
| --- | --- |
| [src/web/](src/web/) | React dashboard, Delhi map and occupancy explorer |
| [src/domain/](src/domain/) | Shelter ranking, group planning, holds and expiry |
| [src/api/handler.ts](src/api/handler.ts) | Lambda routes, validation and request logs |
| [src/store/](src/store/) | DynamoDB Local and in-memory storage |
| [template.yaml](template.yaml) · [compose.yaml](compose.yaml) | SAM API, Lambda function and local database |
| [scripts/](scripts/) · [tests/](tests/) | Build, data imports and automated tests |

## Delhi data

**Historical data** covers 383 shelter listings for 12–18 December 2026. Select a night and group size to compare reported occupancy with listed capacity. These figures cannot confirm current availability.

Shelter locations and reports come from the [Delhi Urban Shelter Improvement Board](https://www.delhishelterboard.in/occupancy-report/). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Travel times, calls, free beds and holds in the simulation are fictional.
