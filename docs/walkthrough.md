# Reproduce a shift

[Setup](../README.md#quick-start) · [AWS integration](architecture.md#run-with-aws-sam) · [Architecture](architecture.md)

Use a new shift for each scenario. The preview and SAM versions support the same actions. Use the SAM version to inspect Lambda logs and database behavior. Reports and holds expire after 15 minutes, so start over if a suggested option is missing.

## A second desk changes capacity before approval

1. Choose **Plan winter rush** and simulate confirmation of five places at Fatehpuri. The joint plan fits 12. Leave this tab open without holding places.
2. Copy the full address, including the shift ID and desk role, into a second tab. Expand **Review or update shelter counts** and select **Fatehpuri**, choose four usable places and confirm.
3. Return to the first tab without refreshing it and select **Hold all 12 places**. The first tab still shows the old plan when you click.
4. The server refuses the outdated approval. The desk receives the new count and shows no incoming vans. In SAM mode the command log shows `outdated_plan`. The failed dispatch adds no shift version or dispatch record.
5. Expand **Review or update shelter counts** and restore five usable places in the first tab and review the destinations. Hold all 12. Compare the van numbers, shelters and group sizes in **Dispatch record** with the incoming list. Check in Van 1 and release Van 2. Refresh and open **Dispatch record** again. The four original destinations stay fixed. Five people are on the way, four are checked in and three have no hold. **Original JSON** downloads the assignments as issued.

The request ID in **? → Run details** changes with the next command. Capture the rejected request before correcting the count. The [HTTP replay](../scripts/handoff.mjs) also exercises outdated approval, a successful retry and the original record after arrival and release.

## Replay the conflict

1. In **Team A**, keep the group size at three. Choose **Open Team B** below the group size before placing a hold. Both tabs should show three free at Motia Khan. Fatehpuri is closer, but its report is 38 minutes old.
2. Hold the three places at Motia Khan in Team A. Without refreshing Team B, try the same hold there. Team B gets a conflict. Choose **Hold 3** at Yamuna Bazar in Team B. The server never changes the destination automatically.
3. Select **Desk**. Find Team A at Motia Khan, confirm the group size and check them in. Motia Khan changes from three held to three arrived. Free places stay at zero.
4. In Team B, release the hold. Refresh the desk to see all four places free at Yamuna Bazar.

After a hold, click the **?** button in the simulation header and expand **Run details** to see the mode, request ID and result. In SAM mode, match the ID to the Lambda log in the API terminal.

The views update on actions, role changes and **Refresh**. Other tabs keep their previous snapshot until refreshed.

## Find five places after a report goes stale

1. Select **Team A** and **New shift**. Increase the group to five. Fatehpuri is the only site large enough, and its report is too old to trust.
2. Simulate a call to Fatehpuri. Select **Desk → Fatehpuri**. Choose **5 · 5 free** and **Confirm count**. The app records the result of the call. It never places a call.
3. Return to **Team A**. Fatehpuri now ranks first. Hold five, then check them in at the desk.
4. Reload. **Shift activity** shows the report, hold and check-in, newest first. The table shows five arrived and zero free.

The desk enters the **total usable places allocated to this shift**, including held and arrived groups. For example, if three of five places are held and one bed is taken out of service, enter four. One place remains free. The server rejects totals below the existing commitments or above the initial allocation. A total of zero closes an empty site to new holds.

## When the closest choice leaves the next group without a match

On a new shift, open **Desk → Compare two groups**. Keep the sizes at three and five. Neither plan can fit both groups while Fatehpuri's report is stale. Confirm five usable places at Fatehpuri and compare again.

| Choice | Group of three | Group of five |
| --- | --- | --- |
| First group takes the closest eligible shelter | Fatehpuri, 4 min | No match |
| Plan both trips together | Motia Khan, 7 min | Fatehpuri, 4 min |

Three extra minutes for the first van leave the only five-place site available. The desk checks every fresh pair of destinations, including two trips to one shelter when both groups fit. It chooses the lowest sum of travel times among complete plans. This is a read-only comparison of hypothetical groups on the current snapshot. Each team still needs a server-confirmed hold. The plan can change between requests.

**Reproduce the comparison** with `npm run check`, then `node --test dist/tests/planning.test.js`. The test tries every ordered pair of group sizes from one to five on the same fictional inventory. Each cell counts how many of the 25 pairs could be placed together.

| Snapshot | Nearest in input order | Larger group first | Plan together |
| --- | ---: | ---: | ---: |
| Fatehpuri stale | 15 | 15 | 15 |
| Fatehpuri confirmed | 20 | 24 | 24 |

The simpler larger-first rule ties on this sample. The comparison shows the tradeoff for a specific pair of groups. It cannot estimate how often this happens in the field. The simulation assumes identical travel estimates for both teams and does not model individual shelter eligibility.
