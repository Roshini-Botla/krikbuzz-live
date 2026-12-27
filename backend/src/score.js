export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = runs => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

// Assumption: "3 for the next one" means the neighbouring bucket.
export function points(guess, runs) {
  const gap = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketOf(runs)));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}

export const addBall = (s, b) => ({
  runs: s.runs + b.runs,
  wickets: s.wickets + (b.wicket ? 1 : 0),
  legal: s.legal + (b.wide ? 0 : 1)
});
