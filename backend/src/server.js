process.getBuiltinModule('node:dns').setServers(['8.8.8.8', '1.1.1.1']);

import express from 'express';
import cors from 'cors';
import http from 'node:http';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, Ball, Prediction, Chat } from './db.js';
import { attachHub, broadcast } from './hub.js';
import { startSimulator, tick, nextOver } from './sim.js';
import { isAbusive, intent } from './ai.js';
import { BUCKETS } from './score.js';

const { MONGO_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 4000 } = process.env;
if (!MONGO_URL || !JWT_SECRET) throw new Error('Set MONGO_URL and JWT_SECRET');

const app = express();
app.use(cors(), express.json({ limit: '10kb' }));
const fail = (res, code, error) => res.status(code).json({ error });
const session = u => ({
  token: jwt.sign({ id: u.id, name: u.name, role: u.role }, JWT_SECRET, { expiresIn: '7d' }),
  user: { id: u.id, email: u.email, name: u.name, role: u.role }
});
const auth = role => (req, res, next) => {
  try { req.user = jwt.verify(req.headers.authorization?.split(' ')[1], JWT_SECRET); }
  catch { return fail(res, 401, 'Log in first'); }
  if (role && req.user.role !== role) return fail(res, 403, 'Not allowed');
  next();
};
app.param('id', (req, res, next, id) => (id === 'demo' ? next() : fail(res, 404, 'No such match')));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (![email, password, name].every(v => typeof v === 'string' && v.trim()) || password.length < 6)
    return fail(res, 400, 'Name, email and a 6+ character password are required');
  try {
    const u = await User.create({ email: email.toLowerCase(), name: name.slice(0, 30), hash: await bcrypt.hash(password, 10) });
    res.status(201).json(session(u));
  } catch (e) {
    if (e.code === 11000) return fail(res, 409, 'Email already registered');
    throw e;
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const u = await User.findOne({ email: String(email).toLowerCase() });
  if (!u || !(await bcrypt.compare(String(password), u.hash))) return fail(res, 401, 'Wrong email or password');
  res.json(session(u));
});

app.get('/api/matches', (req, res) => res.json({ matches: [{ id: 'demo', name: 'Demo match', status: 'live' }] }));

app.get('/api/matches/:id/balls', async (req, res) => {
  const balls = await Ball.find({ matchId: 'demo', seq: { $gt: Number(req.query.since) || 0 } }, '-_id').sort({ seq: 1 }).lean();
  res.json({ balls });
});

app.post('/api/matches/:id/predictions', auth(), async (req, res) => {
  const { innings, over, bucket } = req.body ?? {};
  if (!BUCKETS.includes(bucket)) return fail(res, 400, 'Bucket must be 0-5, 6-10 or 11+');
  const open = nextOver();
  if (innings !== open.innings || over !== open.over) return fail(res, 409, 'That over is not open');
  try {
    await Prediction.create({ matchId: 'demo', userId: req.user.id, name: req.user.name, innings, over, bucket });
    res.status(201).json({ ok: true });
  } catch (e) {
    if (e.code === 11000) return fail(res, 409, 'You already predicted this over');
    throw e;
  }
});

app.get('/api/matches/:id/leaderboard', async (req, res) => {
  const rows = await Prediction.aggregate([
    { $match: { matchId: 'demo' } },
    { $group: { _id: '$userId', name: { $first: '$name' }, points: { $sum: '$points' } } },
    { $sort: { points: -1 } }, { $limit: 20 }
  ]);
  res.json({ leaderboard: rows.map(r => ({ userId: r._id, name: r.name, points: r.points })) });
});

const recent = new Map(); // userId -> message timestamps
app.get('/api/matches/:id/chat', async (req, res) => {
  const list = await Chat.find({ matchId: 'demo' }).sort({ createdAt: -1 }).limit(30).lean();
  res.json({ messages: list.reverse() });
});
app.post('/api/matches/:id/chat', auth(), async (req, res) => {
  const text = String(req.body?.text ?? '').trim();
  if (!text || text.length > 200) return fail(res, 400, 'Write 1 to 200 characters');
  const times = (recent.get(req.user.id) ?? []).filter(t => Date.now() - t < 10000);
  if (times.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  recent.set(req.user.id, [...times, Date.now()]);
  if (await isAbusive(text)) return fail(res, 422, 'Message blocked by moderation');
  const m = await Chat.create({ matchId: 'demo', userId: req.user.id, name: req.user.name, text });
  broadcast('demo', { type: 'chat', _id: m.id, name: m.name, text });
  res.status(201).json({ ok: true });
});

app.post('/api/matches/:id/ask', auth(), async (req, res) => {
  const kind = await intent(String(req.body?.question ?? '').slice(0, 200));
  const last = await Ball.findOne({ matchId: 'demo' }).sort({ seq: -1 }).lean();
  let answer = 'I can only answer about the score, run rate, top scorer and top wicket-taker of this innings.';
  if (last && kind !== 'unsupported') {
    const balls = await Ball.find({ matchId: 'demo', innings: last.innings }).lean();
    const top = (key, value) => {
      const t = {};
      for (const b of balls) t[b[key]] = (t[b[key]] ?? 0) + value(b);
      const best = Math.max(...Object.values(t));
      return { names: Object.keys(t).filter(n => t[n] === best).join(', '), best };
    };
    const { runs, wickets, legal } = last.score;
    const overs = `${Math.floor(legal / 6)}.${legal % 6}`;
    if (kind === 'score') answer = `${runs}/${wickets} after ${overs} overs.`;
    if (kind === 'run_rate') answer = `Run rate is ${(legal ? (runs * 6) / legal : 0).toFixed(2)}.`;
    if (kind === 'top_scorer') { const r = top('batter', b => (b.wide ? 0 : b.runs)); answer = `Top scorer: ${r.names} with ${r.best}.`; }
    if (kind === 'top_wicket_taker') { const r = top('bowler', b => (b.wicket ? 1 : 0)); answer = r.best ? `Most wickets: ${r.names} with ${r.best}.` : 'No wickets yet this innings.'; }
  }
  res.json({ answer });
});

app.post('/api/matches/:id/simulate', auth('admin'), async (req, res) => { await tick(); res.json({ ok: true }); });

await mongoose.connect(MONGO_URL);
await Promise.all([User.init(), Ball.init(), Prediction.init()]);
if (ADMIN_EMAIL && ADMIN_PASSWORD) {
  await User.updateOne({ email: ADMIN_EMAIL.toLowerCase() },
    { name: 'Admin', role: 'admin', hash: await bcrypt.hash(ADMIN_PASSWORD, 10) }, { upsert: true });
}
const server = http.createServer(app);
attachHub(server);
server.listen(PORT, () => console.log(`API on ${PORT}`));
startSimulator();
