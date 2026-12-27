import { Ball, Prediction } from './db.js';
import { addBall, points, BUCKETS } from './score.js';
import { commentary, template } from './ai.js';
import { broadcast, clientCount } from './hub.js';

const BATTERS = ['Aarav', 'Vivaan', 'Kabir', 'Ishaan', 'Rohan', 'Arjun', 'Dev', 'Neel', 'Yash', 'Om', 'Ravi'];
const BOWLERS = ['Sameer', 'Tarun', 'Manav', 'Farhan', 'Joel'];
const OUTCOMES = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6, 'W', 'Wd'];
const OVERS = 5;
const zero = () => ({ runs: 0, wickets: 0, legal: 0 });

let seq = 0, innings = 1, score = zero(), overRuns = 0;
let open = { innings: 1, over: 1 };
let striker = 0, partner = 1, incoming = 2;

function newInnings() {
  innings++; score = zero(); overRuns = 0;
  striker = 0; partner = 1; incoming = 2;
}

async function settle(inn, over, runs) {
  await Promise.all(BUCKETS.map(bucket => Prediction.updateMany(
    { matchId: 'demo', innings: inn, over, bucket }, { points: points(bucket, runs) })));
}

async function step() {
  const over = Math.floor(score.legal / 6) + 1;
  const pick = OUTCOMES[Math.floor(Math.random() * OUTCOMES.length)];
  open = over === OVERS ? { innings: innings + 1, over: 1 } : { innings, over: over + 1 }; // lock now
  const b = {
    matchId: 'demo', seq: seq + 1, innings, over,
    batter: BATTERS[striker], bowler: BOWLERS[(over - 1) % BOWLERS.length],
    runs: pick === 'Wd' ? 1 : pick === 'W' ? 0 : pick,
    wide: pick === 'Wd', wicket: pick === 'W'
  };
  const after = addBall(score, b);
  const overDone = !b.wide && after.legal % 6 === 0;
  const ended = after.wickets === 10 || after.legal === OVERS * 6;
  b.score = after;
  b.next = ended || over === OVERS ? { innings: innings + 1, over: 1 } : { innings, over: over + 1 };
  b.commentary = template(b);
  await Ball.create(b);

  seq = b.seq; open = b.next; score = after; overRuns += b.runs;
  broadcast('demo', { type: 'ball', ...b });

  if (b.wicket) striker = Math.min(incoming++, 10);
  else if (!b.wide && b.runs % 2) [striker, partner] = [partner, striker];
  if (overDone) [striker, partner] = [partner, striker];

  if (overDone || ended) { await settle(innings, over, overRuns); overRuns = 0; }
  if (ended) newInnings();

  if (clientCount('demo')) commentary(b).then(async text => {
    if (!text) return;
    await Ball.updateOne({ matchId: 'demo', seq: b.seq }, { commentary: text });
    broadcast('demo', { type: 'commentary', seq: b.seq, text });
  }).catch(console.error);
}

// One ball at a time, even when the admin and the timer fire together.
let chain = Promise.resolve();
export const tick = () => (chain = chain.then(step).catch(console.error));

export async function startSimulator() {
  const last = await Ball.findOne({ matchId: 'demo' }).sort({ seq: -1 });
  if (last) { seq = last.seq; innings = last.innings; newInnings(); open = { innings, over: 1 }; }
  const loop = async () => { await tick(); setTimeout(loop, 2500); };
  loop();
}

export const nextOver = () => open;
