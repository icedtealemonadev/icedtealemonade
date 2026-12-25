// Picks the next blind taste test for icedtealemonade.xyz: five pairs of real Solana coins. One in each pair did clearly better.
// GitHub runs this every night. The numbers come from DexScreener, and GeckoTerminal helps find coins that are really being traded.
import { readFileSync, writeFileSync } from 'node:fs';

const DEX = 'https://api.dexscreener.com', GECKO = 'https://api.geckoterminal.com/api/v2/networks/solana';
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(url) {
  for (let tries = 1; ; tries++) try {
    const r = await fetch(url, { headers: { accept: 'application/json' } }); if (!r.ok) throw new Error(`${r.status} from ${url.slice(0, 80)}`); return await r.json();
  } catch (e) { if (tries > 3) throw e; await wait(4000 * tries); }
}
// One list not answering shouldn't stop the test.
async function look(url, take) { try { take(await get(url)); } catch (e) { console.log('skipped:', e.message); } }

// Late in the day it's tomorrow's test, otherwise it's today's.
const now = Date.now(), day = Math.floor(now / 864e5) + (new Date(now).getUTCHours() >= 18 ? 1 : 0);

// Once a day has started its five stay put, even if GitHub runs this late.
const last = JSON.parse(readFileSync('data/taste.json', 'utf8')).day;
if (last === day && new Date(now).getUTCHours() < 18) { console.log('Already poured.'); process.exit(0); }

// Where coins come from: the regulars, the busiest pools, and whatever people are paying to be seen today.
const ids = new Set(Object.values(JSON.parse(readFileSync('data/regulars.json', 'utf8'))));
for (const list of ['/token-boosts/top/v1', '/token-boosts/latest/v1', '/community-takeovers/latest/v1']) await look(DEX + list, L => { for (const c of L) if (c.chainId === 'solana') ids.add(c.tokenAddress); });
for (let page = 1; page <= 6; page++) {
  await look(`${GECKO}/pools?sort=h24_volume_usd_desc&page=${page}`, j => { for (const p of j.data || []) ids.add(String(p.relationships?.base_token?.data?.id || '').replace('solana_', '')); });
  await wait(2500);
}
ids.delete('');

// Each coin's deepest pool. Only coins that are a day old and really being traded.
const pools = new Map(), all = [...ids], deep = p => p?.liquidity?.usd || 0, trades = p => (p.txns?.h24?.buys || 0) + (p.txns?.h24?.sells || 0);
for (let i = 0; i < all.length; i += 30) await look(`${DEX}/tokens/v1/solana/${all.slice(i, i + 30).join(',')}`, L => { for (const p of L) if (deep(p) > deep(pools.get(p.baseToken.address))) pools.set(p.baseToken.address, p); });
const DULL = /^(w?sol|usd|eur|[a-z]*usd[a-z]*|.{1,6}sol|w?btc|cbbtc|w?eth)$/i;   // money and wrapped things aren't memecoins
const coins = [...pools]
  .filter(([, p]) => trades(p) > 60 && (p.volume?.h24 || 0) > 3e3 && deep(p) > 8e3 && p.pairCreatedAt && now - p.pairCreatedAt > 864e5)
  .map(([id, p]) => ({ id, name: String(p.baseToken.name || '').trim(), tk: String(p.baseToken.symbol || '').trim().replace(/^\$+/, ''), img: p.info?.imageUrl, cap: p.marketCap ?? p.fdv, born: p.pairCreatedAt, liq: p.liquidity.usd, up: p.priceChange?.h24 ?? 0 }))
  .filter(c => c.tk && c.name && !DULL.test(c.tk) && c.cap > 25e3 && c.cap < 400 * c.liq)   // a huge market cap on a tiny pool is a fake one
  .sort((a, b) => b.up - a.up);

// Same day, same five, for everyone. A coin from the better half meets one from the worse half.
let s = day * 7919 | 0;
const dice = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mix = list => list.map(v => [dice(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
const half = coins.length >> 1, worse = mix(coins.slice(coins.length - half)), rounds = [];
for (const a of mix(coins.slice(0, half))) {
  const i = worse.findIndex(b => a.up - b.up >= 5); if (i < 0) continue;
  const [b] = worse.splice(i, 1); rounds.push(dice() < .5 ? [a, b] : [b, a]); if (rounds.length === 5) break;
}

console.log(`${ids.size} looked at, ${coins.length} good ones, ${rounds.length} pairs`);
if (rounds.length < 5) { console.log('Not enough tonight. Keeping the last one.'); process.exit(0); }
writeFileSync('data/taste.json', JSON.stringify({ day, date: new Date(day * 864e5).toISOString().slice(0, 10), poured: new Date(now).toISOString(), rounds }, null, 1) + '\n');
