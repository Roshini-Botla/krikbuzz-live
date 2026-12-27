# Krikbuzz Live

## Setup
Needs Node 22 and MongoDB.

    cd backend && cp .env.example .env && npm install && npm start
    cd frontend && cp .env.example .env && npm install && npm run dev

Tests: `cd backend && npm test`

## Test logins
Admin: set by ADMIN_EMAIL and ADMIN_PASSWORD. Fan: sign up in the app.
TODO: add the live test logins for reviewers.

## Feature status (update after testing)
Written, not yet tested: auth and roles, live feed, replay, predictions, leaderboard, chat, moderation, commentary, ask.
Not built: Redis scaling, innings summary, push, PWA, voice, API contract tests, load test.

## AI usage log
- Claude generated the first version of the backend, frontend and docs.
- TODO: record what you changed, tested and fixed.
