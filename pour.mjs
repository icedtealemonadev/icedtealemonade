// Picks the next blind taste test for icedtealemonade.xyz: five pairs of real Solana coins, one up and one down in each.
// GitHub runs this every night. The numbers come from DexScreener.
import { readFileSync, writeFileSync } from 'node:fs';

const DEX = 'https://api.dexscreener.com', wait = ms => new Promise(r => setTimeout(r, ms));
async function get(path) {
  for (let tries = 1; ; tries++) try {
    const r = await fetch(DEX + path); if (!r.ok) throw new Error(`${path.slice(0, 40)} answered ${r.status}`); return await r.json();
  } catch (e) { if (tries > 3) throw e; await wait(3000 * tries); }
}

// Late in the day it's tomorrow's test, otherwise it's today's.
const now = Date.now(), day = Math.floor(now / 864e5) + (new Date(now).getUTCHours() >= 18 ? 1 : 0);

// The regulars, plus whatever people are paying to be seen today.
const ids = new Set(Object.values(JSON.parse(readFileSync('data/regulars.json', 'utf8'))));
for (const list of ['/token-boosts/top/v1', '/token-boosts/latest/v1', '/community-takeovers/latest/v1']) {
  try { for (const c of await get(list)) if (c.chainId === 'solana') ids.add(c.tokenAddress); } catch (e) { console.log('skipped', e.message); }
}

// Each coin's deepest pool.
const pools = new Map(), all = [...ids], deep = p => p?.liquidity?.usd || 0;
for (let i = 0; i < all.length; i += 30) for (const p of await get('/tokens/v1/solana/' + all.slice(i, i + 30).join(','))) if (deep(p) > deep(pools.get(p.baseToken.address))) pools.set(p.baseToken.address, p);

const coins = [...pools].map(([id, p]) => ({ id, name: String(p.baseToken.name || '').trim(), tk: String(p.baseToken.symbol || '').trim().replace(/^\$+/, ''), img: p.info?.imageUrl, cap: p.marketCap ?? p.fdv, born: p.pairCreatedAt, liq: p.liquidity.usd, up: p.priceChange?.h24 ?? 0 }))
  .filter(c => c.tk && c.name && c.cap > 25e3 && c.liq > 5e3 && c.born && now - c.born > 6 * 36e5);

// Same day, same five, for everyone.
let s = day * 7919 | 0;
const dice = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mix = list => list.map(v => [dice(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
const up = mix(coins.filter(c => c.up >= 2)), down = mix(coins.filter(c => c.up <= -2)), rounds = [];
for (let i = 0; i < Math.min(5, up.length, down.length); i++) rounds.push(dice() < .5 ? [up[i], down[i]] : [down[i], up[i]]);

console.log(`${coins.length} coins, ${up.length} up, ${down.length} down, ${rounds.length} pairs`);
if (rounds.length < 5) { console.log('Not enough ups and downs. Keeping the last one.'); process.exit(0); }
writeFileSync('data/taste.json', JSON.stringify({ day, date: new Date(day * 864e5).toISOString().slice(0, 10), poured: new Date(now).toISOString(), rounds }, null, 1) + '\n');
