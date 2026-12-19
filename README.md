# RaatSetu

Four vans arrive in Delhi with 12 people looking for shelter. The latest reports cover only seven. Which shelter should the outreach desk call first?

RaatSetu helps the desk check stale reports and reserve beds for whole groups without double-booking.

## Quick start

Requires [Node.js 24](https://nodejs.org/).

```sh
git clone https://github.com/parthvijay123/Amazon-Winter-Hacks.git raatsetu
cd raatsetu
npm ci
npm run preview
```

Open [RaatSetu](http://127.0.0.1:4173/) and select **Plan winter rush** → **Simulate call · confirm 5**. With the same 12 beds, assigning vans in arrival order to the nearest available shelter places **9 people**. Planning all four together places **12**.

The preview runs in memory. In AWS SAM mode, a Lambda function saves all four reservations in one DynamoDB Local transaction.

Shelter locations and historical reports come from the [Delhi Urban Shelter Improvement Board](https://www.delhishelterboard.in/occupancy-report/). The demo simulates calls and bed availability.
