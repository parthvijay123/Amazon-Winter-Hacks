# Architecture and engineering decisions

[Run the app](../README.md#quick-start) · [Try a conflicting dispatch](walkthrough.md) · [Delhi data](delhi-data.md)

## Run with AWS SAM

Use Node.js 24, Docker with Compose and ARM64 support, and the AWS SAM CLI. No AWS account is required. From the repository root, run the following in one terminal.

```sh
npm ci
docker compose up -d
npm run api
```

Once SAM is listening on port 3000, run `npm run web` in a second terminal and open [the dashboard](http://127.0.0.1:5173/). After a dispatch, match the request ID under **? → Run details** to the Lambda log in the first terminal.

### Rehearse the handoff

With DynamoDB Local running, `npm run rehearse` builds the Lambda package and uses the [SAM event generator](../scripts/sam-events.mjs) to replay a conflict, retry and check-in. Node invokes the built handler directly. This works without a running SAM API or web server.

To exercise the HTTP path through the Lambda container, start the two servers above and run `npm run handoff` in a third terminal. Both checks create their own simulation shifts. `npm run race` tests competing writers directly against DynamoDB Local.

## What happens when the desk approves a convoy?

A preview can be out of date by the time the operator clicks. The browser sends the ordered group sizes, approved destinations, expected shift version and a unique request ID. Authority over capacity and time stays with the server.

```mermaid
sequenceDiagram
    participant Desk as Desk browser
    participant Web as Local web server
    participant API as SAM and Lambda
    participant DB as DynamoDB Local
    Desk->>Web: POST dispatch command
    Web->>API: Forward HTTP request
    API->>DB: Read shift consistently
    DB-->>API: Inventory, version and receipts
    alt Matching request already accepted
        API-->>Web: 200 replay with current snapshot
    else Approval no longer matches
        API-->>Web: 409 with current snapshot
    else Complete plan still valid
        API->>DB: TransactWriteItems
        alt Both conditions pass
            DB-->>API: Shift and record saved
            API-->>Web: 200 with four holds in this example
        else Competing write
            API->>DB: Read again to reconcile or reject
            API-->>Web: Replayed result or conflict
        end
    end
    Web-->>Desk: Outcome and current state
```

The handler checks the request ID before applying an action. Reusing an ID with a different payload is a conflict. Even at the same version, a report can expire. The server reruns the planner using server time and compares the exact ordered destinations. An alternative plan requires new approval.

## Storage and HTTP interface

The table `RaatSetuShifts` uses the string partition key `id`. A shift UUID identifies the mutable inventory, holds, version and receipts. Each approved convoy also gets a separate, versioned record. A report, release or arrival updates the shift alone. The database process is configured to keep its data in memory.

| HTTP route | Behavior |
| --- | --- |
| `POST /api/shifts` | Starts a new simulation with a generated ID and fresh timestamps. |
| `GET /api/shifts/{id}` | Returns the current snapshot and server time. Request receipts stay on the server. |
| `POST /api/shifts/{id}/commands` | Applies a hold, release, arrival, desk report or convoy dispatch. Returns a refreshed snapshot on a conflict (409). |
| `GET /api/shifts/{id}/dispatch/{version}` | Reads the issued convoy record by shift and version, with no private request IDs. |

### Why a transaction?

The desk approves the group sizes, ordered destinations and shift version. The Lambda handler recalculates eligibility with the server clock, since reports can age out even when nobody writes. It refuses a changed plan with HTTP 409. For an approved plan, one [DynamoDB transaction](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) writes two items in the same table. The first replaces the shift only at the expected version. The second creates an independent record at `dispatch#{shiftId}#{version}` only if that key is absent. Both writes must succeed. The application never updates the issued copy when vans check in or release places. The memory preview reconstructs that same record from the receipt.

### Why a conditional write?

Checking availability and then saving unconditionally lets both teams succeed against the same old count. Instead, each command reads the shift, validates the action and asks DynamoDB to replace the item only if its version is unchanged.

- **Another writer won.** Read again. If the group still fits, retry the write once. This handles an unrelated update at a different shelter. If the whole group no longer fits, return the current count for the team to review.
- **The response was lost.** The request ID and result are saved with the hold. The browser retains the pending command in session storage. Retrying the same command returns the same reference and current state. Reusing its ID with a different payload fails.
- **Time passed.** Reports at least 15 minutes old block new holds. Existing holds have their own 15-minute lifetime. The server checks expiry when evaluating a command. Arrival moves the group from held to arrived without reducing free places again.
- **A desk count is out of date.** A report carries the version the operator saw. If another update intervened, the desk must review the new counts before confirming. Replaying an accepted report preserves its original timestamp.

The API builds the activity list from the successful commands already saved with the shift. The list contains the shelter, action, counts, team where applicable, server time and version. Each accepted change appears once. Rejections and retries add no entries. Expiry is computed from the clock and creates no write.

## Planning and benchmarks

**What the comparison measures.** Run `npm run check` and then `node --test dist/tests/rush.test.js`. Each ordered queue of four group sizes from 1 to 5 appears once, with the same fresh simulated capacities of 5, 3 and 4. All policies may skip groups for the estimate. The joint plan finds 12 more complete placements than largest-first. All 283 remaining queues are infeasible under these assumptions. These are synthetic cases with equal weight. No field impact or real success rate is implied.

**How it works.** A dynamic program considers each whole group at every eligible site plus a skip option. It caches the best remaining plan by van index and remaining capacity vector. It maximizes people placed, then groups placed, then minimizes total simulated van minutes. Fixed site order breaks remaining ties. The tests independently enumerate all 256 assignments per queue (three sites or unplaced for each van) and compare the objectives. With six vans and these three sites, the state space per solve is bounded by 7 × 6 × 4 × 5 = 840 states including the terminal index. Larger inventories and more sites make the capacity product grow quickly.

**What a dispatcher may approve.** Partial results are estimates only. The demo requires every van to fit before approving a convoy. This avoids silently choosing who gets left behind, but it can delay groups that already fit. Teams A and B retain individual holds. The desk must confirm changed counts and review a stale plan again. The call estimate assumes the old count is confirmed and other conditions stay fixed. It does not estimate the probability of an answer, admission eligibility or actual travel conditions.

**Call estimate.** First subtract places already held or occupied, then solve using fresh reports. For each stale report in turn, temporarily include its last usable count after the same deductions. The largest positive increase in people placed determines the suggested call. This calculation makes no write. Only the desk's explicit confirmation changes the report.

## Limits and tradeoffs

The race checks correctness under forced contention. It does not measure production throughput. The mutable shift occupies one item, plus a separate record per successful convoy. A shift accepts up to 64 successful commands to bound the size of its receipt history. Storing receipts with capacity makes the change atomic, but unrelated shelters share a version. A larger deployment would need separate inventory records, authenticated roles and operational agreements about who controls capacity. Role buttons here are demo controls. Keep the service local.

There is one demo origin and at most six vans in a convoy. A route on the map displays a precomputed distance. The planner uses simulated travel times. A real pilot would need shelter staff to define admission rules, consent, hold duration and an escalation path for unplaced groups.

## Repository map

| Path | Responsibility |
| --- | --- |
| [src/domain/shift.ts](../src/domain/shift.ts) | Sample shift, expiry, available places and ranking |
| [src/domain/planning.ts](../src/domain/planning.ts) | Compare two hypothetical groups without writing to inventory |
| [scripts/occupancy.py](../scripts/occupancy.py) and [src/domain/history.ts](../src/domain/history.ts) | Build the night aggregates offline and calculate the size breakdown |
| [src/domain/rush.ts](../src/domain/rush.ts) | Exact convoy plan, two baseline policies and potential gain from one call |
| [src/domain/commands.ts](../src/domain/commands.ts) | Team rules, state transitions, receipts and bounded retries |
| [src/store/dynamo.ts](../src/store/dynamo.ts) | Local table, consistent reads, conditional writes and convoy transactions |
| [src/store/memory.ts](../src/store/memory.ts) | Isolated preview and unit-test store |
| [src/api/handler.ts](../src/api/handler.ts) | HTTP routing, payload checks, outcome logs and response codes |
| [src/web/](../src/web/) | React views, shift links, recovery from lost responses and responsive styles |
| [ShiftMap.tsx](../src/web/ShiftMap.tsx) and [History.tsx](../src/web/History.tsx) | Offline Delhi road map, route selection and a separate read-only report explorer |
| [Capacity.tsx](../src/web/Capacity.tsx) and [Activity.tsx](../src/web/Activity.tsx) | Desk count editor and shared history of accepted changes |
| [Rush.tsx](../src/web/Rush.tsx) and [Handoff.tsx](../src/web/Handoff.tsx) | Van queue, approvals, original record download and arrival desk |
| [useShift.ts](../src/web/useShift.ts) | Shift URL, pending request recovery and role selection |
| [scripts/](../scripts/) | Build, local server, shift seeding, HTTP replay and concurrency test |
| [tests/](../tests/) | Unit tests for the domain and HTTP boundary |
| [template.yaml](../template.yaml) and [compose.yaml](../compose.yaml) | Local SAM function, HTTP routes, database and network |
