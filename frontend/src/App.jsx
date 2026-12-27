import { useEffect, useRef, useState } from 'react';
const API = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const M = `${API}/api/matches/demo`;

async function call(url, token, body) {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [board, setBoard] = useState([]);
  const [online, setOnline] = useState(false);
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState('');
  const seq = useRef(null);

  useEffect(() => {
    let ws, timer, stopped = false;
    const connect = () => {
      const since = seq.current === null ? '' : `&since=${seq.current}`;
      ws = new WebSocket(`${API.replace(/^http/, 'ws')}/ws?matchId=demo${since}`);
      ws.onopen = () => setOnline(true);
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.type === 'ball') { seq.current = m.seq; setBalls(b => [m, ...b].slice(0, 60)); }
        if (m.type === 'commentary') setBalls(b => b.map(x => x.seq === m.seq ? { ...x, commentary: m.text } : x));
        if (m.type === 'chat') setChat(c => [...c, m].slice(-30));
      };
      ws.onclose = () => { setOnline(false); if (!stopped) timer = setTimeout(connect, 1500); };
    };
    connect();
    call(`${M}/chat`).then(d => setChat(d.messages)).catch(e => setNote(e.message));
    return () => { stopped = true; clearTimeout(timer); ws.close(); };
  }, []);

  useEffect(() => {
    const load = () => call(`${M}/leaderboard`).then(d => setBoard(d.leaderboard)).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  const run = fn => async e => {
    e.preventDefault(); setNote('');
    const form = e.currentTarget, data = Object.fromEntries(new FormData(form, e.nativeEvent.submitter));
    try { await fn(data); form.reset(); } catch (err) { setNote(err.message); }
  };
  const login = run(async d => {
    const r = await call(`${API}/api/auth/${d.mode}`, null, d);
    localStorage.setItem('token', r.token); setToken(r.token);
  });

  const last = balls[0];
  const s = last?.score;
  return (
    <main>
      <header>
        <h1>Krikbuzz Live</h1>
        <p>{online ? 'Live' : 'Reconnecting…'}</p>
        {s ? <>
          <strong>{s.runs}/{s.wickets}</strong>
          <p>Innings {last.innings}, {Math.floor(s.legal / 6)}.{s.legal % 6} overs, run rate {(s.legal ? s.runs * 6 / s.legal : 0).toFixed(2)}</p>
        </> : <p>Waiting for the first ball…</p>}
      </header>
      <p role="alert">{note}</p>

      {!token ? (
        <form onSubmit={login}>
          <h2>Log in to play and chat</h2>
          <input name="name" aria-label="Name (sign up only)" placeholder="Name (sign up only)" />
          <input name="email" type="email" aria-label="Email" placeholder="Email" required />
          <input name="password" type="password" aria-label="Password" placeholder="Password" required />
          <button name="mode" value="login">Log in</button>
          <button name="mode" value="signup">Sign up</button>
        </form>
      ) : <>
        {last && (
          <form onSubmit={run(async d => {
            await call(`${M}/predictions`, token, { ...last.next, bucket: d.bucket });
            setNote('Prediction saved');
          })}>
            <h2>Runs in over {last.next.over} of innings {last.next.innings}?</h2>
            {['0-5', '6-10', '11+'].map(b => <button key={b} name="bucket" value={b}>{b}</button>)}
          </form>
        )}
        <form onSubmit={run(async d => setAnswer((await call(`${M}/ask`, token, d)).answer))}>
          <h2>Ask the match</h2>
          <input name="question" aria-label="Question" placeholder="Who is the top scorer?" required />
          <button>Ask</button>
          <p aria-live="polite">{answer}</p>
        </form>
      </>}

      <section>
        <h2>Ball by ball</h2>
        <ul>{balls.map(b => <li key={b.seq}><b>{b.wicket ? 'W' : b.wide ? 'Wd' : b.runs}</b> {b.commentary}</li>)}</ul>
      </section>
      <section>
        <h2>Fan chat</h2>
        {!chat.length && <p>No messages yet. Start the chat.</p>}
        <ul>{chat.map(c => <li key={c._id}><b>{c.name}</b> {c.text}</li>)}</ul>
        {token && <form onSubmit={run(d => call(`${M}/chat`, token, d))}>
          <input name="text" aria-label="Message" maxLength="200" required />
          <button>Send</button>
        </form>}
      </section>
      <section>
        <h2>Leaderboard</h2>
        {!board.length && <p>No predictions yet.</p>}
        <ol>{board.map(r => <li key={r.userId}>{r.name}: {r.points}</li>)}</ol>
      </section>
    </main>
  );
}
