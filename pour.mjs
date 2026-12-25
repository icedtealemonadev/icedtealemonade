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

// The regulars, whatever people are paying to be seen today, and a few searches for variety.
const ids = new Set(Object.values(JSON.parse(readFileSync('data/regulars.json', 'utf8')))), look = async (path, take) => { try { take(await get(path)); } catch (e) { console.log('skipped', e.message); } };
for (const list of ['/token-boosts/top/v1', '/token-boosts/latest/v1', '/community-takeovers/latest/v1']) await look(list, L => { for (const c of L) if (c.chainId === 'solana') ids.add(c.tokenAddress); });
for (const word of ['cat', 'dog', 'pepe', 'ai', 'trump', 'baby', 'moon', 'frog', 'coin', 'elon', 'inu', 'pump', 'sol', 'meme', 'bull', 'monkey']) await look('/latest/dex/search?q=' + word, j => { for (const p of j.pairs || []) if (p.chainId === 'solana' && (p.liquidity?.usd || 0) > 2e4) ids.add(p.baseToken.address); });

// Each coin's deepest pool. Only coins that are a day old and really being traded.
const pools = new Map(), all = [...ids], deep = p => p?.liquidity?.usd || 0, trades = p => (p.txns?.h24?.buys || 0) + (p.txns?.h24?.sells || 0);
for (let i = 0; i < all.length; i += 30) for (const p of await get('/tokens/v1/solana/' + all.slice(i, i + 30).join(','))) if (deep(p) > deep(pools.get(p.baseToken.address))) pools.set(p.baseToken.address, p);
const coins = [...pools].filter(([, p]) => trades(p) > 60 && (p.volume?.h24 || 0) > 3e3 && deep(p) > 8e3 && p.pairCreatedAt && now - p.pairCreatedAt > 864e5)
  .map(([id, p]) => ({ id, name: String(p.baseToken.name || '').trim(), tk: String(p.baseToken.symbol || '').trim().replace(/^\$+/, ''), img: p.info?.imageUrl, cap: p.marketCap ?? p.fdv, born: p.pairCreatedAt, liq: p.liquidity.usd, up: p.priceChange?.h24 ?? 0 }))
  .filter(c => c.tk && c.name && c.cap > 25e3);

// Same day, same five, for everyone.
let s = day * 7919 | 0;
const dice = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mix = list => list.map(v => [dice(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
const up = mix(coins.filter(c => c.up >= 2)), down = mix(coins.filter(c => c.up <= -2)), rounds = [];
for (let i = 0; i < Math.min(5, up.length, down.length); i++) rounds.push(dice() < .5 ? [up[i], down[i]] : [down[i], up[i]]);

console.log(`${ids.size} looked at, ${coins.length} coins, ${up.length} up, ${down.length} down, ${rounds.length} pairs`);
if (rounds.length < 5) { console.log('Not enough ups and downs. Keeping the last one.'); process.exit(0); }
writeFileSync('data/taste.json', JSON.stringify({ day, date: new Date(day * 864e5).toISOString().slice(0, 10), poured: new Date(now).toISOString(), rounds }, null, 1) + '\n');
