# Architecture

```mermaid
flowchart LR
  W[React client] -- REST --> A[Express API]
  W <-- WebSocket --> H[Hub]
  S[Simulator] --> D[(MongoDB)]
  S --> H
  A --> D
  A --> L[Groq LLM]
  S -. async commentary .-> L
```

## Data model
- User: email (unique), name, hash, role
- Ball: matchId + seq (unique), innings, over, players, outcome, score after ball, next open over, commentary
- Prediction: unique on match, user, innings, over
- Chat: match, user, text, time

## Key behaviour
- Replay: live messages are buffered while missed balls are read, then flushed without duplicates.
- Grounding: the LLM classifies questions; code computes every number.

## Assumptions and trade-offs
- 5-over innings; innings numbers keep increasing as the demo loops.
- "3 for the next one" is read as the neighbouring bucket.
- One server: simulator state and rate limits are in memory. A restart begins a new innings.
- If the LLM is down, commentary uses a template and moderation uses a word list only.

## At 100,000 fans
One Node process broadcasting to every socket breaks first, followed by replay queries during mass reconnects. Next step: several hubs with Redis pub/sub, one separate simulator, and a cache of recent balls.
