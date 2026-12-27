import { WebSocketServer } from 'ws';
import { Ball } from './db.js';

const clients = new Set();
export const clientCount = matchId => [...clients].filter(c => c.matchId === matchId).length;
const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));

export function broadcast(matchId, msg) {
  for (const c of clients) {
    if (c.matchId !== matchId) continue;
    if (c.buffer) c.buffer.push(msg); else send(c.ws, msg);
  }
}

export function attachHub(server) {
  new WebSocketServer({ server, path: '/ws' }).on('connection', async (ws, req) => {
    const q = new URL(req.url, 'http://x').searchParams;
    const matchId = q.get('matchId') || 'demo';
    const client = { ws, matchId, buffer: [] }; // buffer live messages during replay
    clients.add(client);
    ws.on('close', () => clients.delete(client));
    ws.on('error', () => ws.close());
    try {
      let missed;
      if (q.has('since')) {
        missed = await Ball.find({ matchId, seq: { $gt: Number(q.get('since')) || 0 } }, '-_id').sort({ seq: 1 }).lean();
      } else {
        missed = (await Ball.find({ matchId }, '-_id').sort({ seq: -1 }).limit(60).lean()).reverse();
      }
      let lastSent = 0;
      for (const b of missed) { send(ws, { type: 'ball', ...b }); lastSent = b.seq; }
      for (const m of client.buffer) if (m.type !== 'ball' || m.seq > lastSent) send(ws, m);
      client.buffer = null;
    } catch { ws.close(); }
  });
}
