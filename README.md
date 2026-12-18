# RaatSetu

Two winter outreach teams see the last three places at Neem Hall. Both need room for three people. Which team can leave?

RaatSetu is a local simulation of the handoff between an outreach team and a shelter desk. Every shelter, report and travel time is fictional. Do not use it to arrange real accommodation.

## A shift to test

1. Both teams see three free places at Neem. A closer shelter has an old report, so it needs a call first.
2. Team A holds the three places. Team B tries the same destination from its earlier view.
3. Only one hold can succeed. Team B should see why and choose whether to take three of the four places at Gulmohar.
4. At Neem, the desk checks in Team A. Held places drop from three to zero and arrivals rise to three. Free places stay at zero.

The prototype uses 15 minutes for both report freshness and hold duration. These are simulation settings, not shelter policy.

## Development

Built for [Winter Hacks](https://www.wemakedevs.org/aws/winter). ChatGPT and Codex assisted with planning, implementation and tests.

Use Node.js 24. Run `npm ci` followed by `npm run check` to compile the TypeScript and run the tests. No AWS credentials are needed.
