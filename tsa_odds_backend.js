/**
 * Top Sharp Analytics (TSA) — Live Sportsbook Odds Backend Proxy
 * Zero external npm dependencies (Node 18+ built-in http + fetch).
 *
 * Usage:
 *   ODDS_API_KEY=your_the_odds_api_key PORT=8787 node tsa_odds_backend.js
 *
 * Without ODDS_API_KEY, automatically falls back to ESPN's free public scoreboard odds feed.
 */

const http = require('http');
const url = require('url');

const PORT = Number(process.env.PORT) || 8787;
const ODDS_API_KEY = process.env.ODDS_API_KEY || '';
const CACHE_TTL_MS = 8 * 60 * 1000; // 5-min cache to conserve 500/mo API quota
const ALLOWED_ORIGINS = new Set(['https://tsa-wcyw.onrender.com', 'http://localhost:3000', 'http://localhost:8080', 'http://127.0.0.1:8080']);
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 30;
const rateBuckets = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const rec = rateBuckets.get(ip);
  if (!rec || now - rec.start > RATE_WINDOW_MS) {
    rateBuckets.set(ip, { start: now, count: 1 });
    return false;
  }
  rec.count += 1;
  return rec.count > RATE_MAX_REQ;
}

const cache = new Map();

function getCached(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.data;
}

function setCached(key, data) {
  cache.set(key, { ts: Date.now(), data });
}

function sendJson(res, status, payload, reqOrigin = '') {
  const allowOrigin = ALLOWED_ORIGINS.has(reqOrigin) ? reqOrigin : 'https://tsa-wcyw.onrender.com';
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': allowOrigin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(payload));
}

function americanToImpliedProb(odds) {
  const n = Number(odds);
  if (isNaN(n) || n === 0) return null;
  if (n < 0) return +((Math.abs(n) / (Math.abs(n) + 100)) * 100).toFixed(1);
  return +((100 / (n + 100)) * 100).toFixed(1);
}

async function fetchEspnFallbackOdds() {
  const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard');
  if (!res.ok) throw new Error(`ESPN scoreboard HTTP ${res.status}`);
  const json = await res.json();
  const events = Array.isArray(json.events) ? json.events : [];

  return events.map(ev => {
    const comp = (ev.competitions && ev.competitions[0]) || {};
    const comps = Array.isArray(comp.competitors) ? comp.competitors : [];
    const awayC = comps.find(c => c.homeAway === 'away') || comps[1] || {};
    const homeC = comps.find(c => c.homeAway === 'home') || comps[0] || {};
    const away = String(awayC.team?.abbreviation || 'AWAY').toUpperCase();
    const home = String(homeC.team?.abbreviation || 'HOME').toUpperCase();
    const oddsObj = (comp.odds && comp.odds[0]) || null;

    const awayMl = oddsObj?.awayTeamOdds?.moneyLine ?? null;
    const homeMl = oddsObj?.homeTeamOdds?.moneyLine ?? null;
    const spread = oddsObj?.spread ?? null;
    const total = oddsObj?.overUnder ?? null;

    return {
      eventId: ev.id,
      matchup: `${away} @ ${home}`,
      away,
      home,
      commenceTime: ev.date || null,
      bookmaker: oddsObj?.provider?.name || 'DraftKings (ESPN)',
      moneyline: {
        away: awayMl,
        home: homeMl,
        awayImplied: americanToImpliedProb(awayMl),
        homeImplied: americanToImpliedProb(homeMl)
      },
      spread: {
        details: oddsObj?.details || null,
        line: spread
      },
      total: {
        line: total
      }
    };
  });
}

async function fetchTheOddsApiGames(bookmaker = 'draftkings') {
  if (!ODDS_API_KEY) {
    const games = await fetchEspnFallbackOdds();
    return { source: 'espn_public_odds', bookmaker: 'DraftKings (ESPN)', games };
  }

  const cacheKey = `games_${bookmaker}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const endpoint = `https://api.the-odds-api.com/v4/sports/basketball_nba/odds/?apiKey=${encodeURIComponent(ODDS_API_KEY)}&regions=us&markets=h2h,spreads,totals&oddsFormat=american&bookmakers=${encodeURIComponent(bookmaker)}`;
  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`The Odds API HTTP ${res.status}`);
  const raw = await res.json();

  const TEAM_TO_ABBR = {
    'Atlanta Hawks': 'ATL', 'Boston Celtics': 'BOS', 'Brooklyn Nets': 'BRK', 'Charlotte Hornets': 'CHO',
    'Chicago Bulls': 'CHI', 'Cleveland Cavaliers': 'CLE', 'Dallas Mavericks': 'DAL', 'Denver Nuggets': 'DEN',
    'Detroit Pistons': 'DET', 'Golden State Warriors': 'GSW', 'Houston Rockets': 'HOU', 'Indiana Pacers': 'IND',
    'Los Angeles Clippers': 'LAC', 'Los Angeles Lakers': 'LAL', 'Memphis Grizzlies': 'MEM', 'Miami Heat': 'MIA',
    'Milwaukee Bucks': 'MIL', 'Minnesota Timberwolves': 'MIN', 'New Orleans Pelicans': 'NOP', 'New York Knicks': 'NYK',
    'Oklahoma City Thunder': 'OKC', 'Orlando Magic': 'ORL', 'Philadelphia 76ers': 'PHI', 'Phoenix Suns': 'PHO',
    'Portland Trail Blazers': 'POR', 'Sacramento Kings': 'SAC', 'San Antonio Spurs': 'SAS', 'Toronto Raptors': 'TOR',
    'Utah Jazz': 'UTA', 'Washington Wizards': 'WAS'
  };

  const games = (Array.isArray(raw) ? raw : []).map(ev => {
    const away = TEAM_TO_ABBR[ev.away_team] || ev.away_team;
    const home = TEAM_TO_ABBR[ev.home_team] || ev.home_team;
    const bk = (ev.bookmakers || []).find(b => b.key === bookmaker) || (ev.bookmakers && ev.bookmakers[0]) || null;
    const mkts = bk ? (bk.markets || []) : [];
    const h2h = mkts.find(m => m.key === 'h2h')?.outcomes || [];
    const sp = mkts.find(m => m.key === 'spreads')?.outcomes || [];
    const tot = mkts.find(m => m.key === 'totals')?.outcomes || [];

    const awayH2h = h2h.find(o => o.name === ev.away_team);
    const homeH2h = h2h.find(o => o.name === ev.home_team);
    const homeSp = sp.find(o => o.name === ev.home_team);
    const overTot = tot.find(o => o.name === 'Over');

    const fmtOdd = v => (v == null ? null : (v > 0 ? `+${v}` : `${v}`));
    const awayMlNum = awayH2h?.price ?? null;
    const homeMlNum = homeH2h?.price ?? null;

    return {
      eventId: ev.id,
      matchup: `${away} @ ${home}`,
      away,
      home,
      commenceTime: ev.commence_time,
      bookmaker: bk ? bk.title : bookmaker,
      moneyline: {
        away: awayMlNum,
        home: homeMlNum,
        label: (awayMlNum != null && homeMlNum != null) ? `${away} ${fmtOdd(awayMlNum)} / ${home} ${fmtOdd(homeMlNum)}` : null,
        awayImplied: americanToImpliedProb(awayMlNum),
        homeImplied: americanToImpliedProb(homeMlNum)
      },
      spread: {
        details: homeSp ? `${home} ${homeSp.point > 0 ? '+' + homeSp.point : homeSp.point}` : null,
        line: homeSp?.point ?? null,
        price: homeSp?.price ?? null
      },
      total: {
        line: overTot?.point ?? null,
        overPrice: overTot?.price ?? null
      }
    };
  });

  const payload = { source: 'the_odds_api', bookmaker, updatedAt: new Date().toISOString(), games };
  setCached(cacheKey, payload);
  return payload;
}

async function fetchTheOddsApiProps(eventId, bookmaker = 'draftkings') {
  if (!ODDS_API_KEY) {
    return {
      source: 'espn_fallback',
      note: 'Set ODDS_API_KEY to enable live sportsbook player prop lines.',
      props: []
    };
  }
  const cacheKey = `props_${eventId}_${bookmaker}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const markets = 'player_points,player_rebounds,player_assists,player_threes,player_blocks,player_steals,player_points_rebounds_assists,player_points_rebounds,player_points_assists,player_rebounds_assists';
  const endpoint = `https://api.the-odds-api.com/v4/sports/basketball_nba/events/${encodeURIComponent(eventId)}/odds?apiKey=${encodeURIComponent(ODDS_API_KEY)}&regions=us&markets=${markets}&oddsFormat=american&bookmakers=${encodeURIComponent(bookmaker)}`;
  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`The Odds API Props HTTP ${res.status}`);
  const ev = await res.json();

  const MKT_MAP = {
    player_points: 'PTS',
    player_rebounds: 'REB',
    player_assists: 'AST',
    player_threes: '3PM',
    player_blocks: 'BLK',
    player_steals: 'STL',
    player_points_rebounds_assists: 'PRA',
    player_points_rebounds: 'PR',
    player_points_assists: 'PA',
    player_rebounds_assists: 'AR'
  };

  const bk = (ev.bookmakers || []).find(b => b.key === bookmaker) || (ev.bookmakers && ev.bookmakers[0]) || null;
  const props = [];
  if (bk) {
    (bk.markets || []).forEach(mkt => {
      const cat = MKT_MAP[mkt.key] || mkt.key;
      const byPlayer = {};
      (mkt.outcomes || []).forEach(o => {
        const pName = o.description || o.name;
        if (!byPlayer[pName]) byPlayer[pName] = { player: pName, cat, line: o.point, overPrice: null, underPrice: null };
        if (String(o.name).toLowerCase() === 'over') byPlayer[pName].overPrice = o.price;
        if (String(o.name).toLowerCase() === 'under') byPlayer[pName].underPrice = o.price;
      });
      Object.values(byPlayer).forEach(item => props.push(item));
    });
  }

  const payload = { source: 'the_odds_api', bookmaker, eventId, updatedAt: new Date().toISOString(), props };
  setCached(cacheKey, payload);
  return payload;
}


const SHOPPER_BOOKS = ['draftkings', 'fanduel', 'betmgm', 'williamhill_us', 'espnbet'];
const SPORT_KEY_MAP = {
  nba: 'basketball_nba',
  wnba: 'basketball_wnba',
  ncaab: 'basketball_ncaab',
  nfl: 'americanfootball_nfl',
  cfb: 'americanfootball_ncaaf',
  soccer: 'soccer_epl'
};

async function fetchMultiBookShopper(sportParam = 'nba') {
  const sp = String(sportParam || 'nba').toLowerCase();
  const oddsSport = SPORT_KEY_MAP[sp] || 'basketball_nba';
  const cacheKey = `shopper_${oddsSport}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  if (!ODDS_API_KEY) {
    const games = await fetchEspnFallbackOdds();
    return { source: 'espn_fallback', sport: sp, books: SHOPPER_BOOKS, updatedAt: new Date().toISOString(), games };
  }

  const endpoint = `https://api.the-odds-api.com/v4/sports/${oddsSport}/odds/?apiKey=${encodeURIComponent(ODDS_API_KEY)}&regions=us&markets=h2h,spreads,totals&oddsFormat=american&bookmakers=${SHOPPER_BOOKS.join(',')}`;
  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`The Odds API Multi-Book HTTP ${res.status}`);
  const raw = await res.json();

  const games = (Array.isArray(raw) ? raw : []).map(ev => {
    const byBook = {};
    (ev.bookmakers || []).forEach(bk => {
      const mkts = bk.markets || [];
      const h2h = mkts.find(m => m.key === 'h2h')?.outcomes || [];
      const spM = mkts.find(m => m.key === 'spreads')?.outcomes || [];
      const totM = mkts.find(m => m.key === 'totals')?.outcomes || [];
      const awH2h = h2h.find(o => o.name === ev.away_team);
      const hmH2h = h2h.find(o => o.name === ev.home_team);
      const hmSp = spM.find(o => o.name === ev.home_team);
      const ovT = totM.find(o => o.name === 'Over');
      const unT = totM.find(o => o.name === 'Under');
      byBook[bk.key] = {
        title: bk.title,
        awayMl: awH2h?.price ?? null,
        homeMl: hmH2h?.price ?? null,
        homeSpread: hmSp?.point ?? null,
        homeSpreadPrice: hmSp?.price ?? null,
        totalLine: ovT?.point ?? null,
        overPrice: ovT?.price ?? null,
        underPrice: unT?.price ?? null
      };
    });
    return {
      eventId: ev.id,
      sport: sp,
      matchup: `${ev.away_team} @ ${ev.home_team}`,
      away: ev.away_team,
      home: ev.home_team,
      commenceTime: ev.commence_time,
      books: byBook
    };
  });

  const payload = { source: 'the_odds_api_multibook', sport: sp, books: SHOPPER_BOOKS, updatedAt: new Date().toISOString(), games };
  setCached(cacheKey, payload);
  return payload;
}

const server = http.createServer(async (req, res) => {
  const origin = String(req.headers.origin || '');
  if (req.method === 'OPTIONS') return sendJson(res, 200, { ok: true }, origin);
  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  if (isRateLimited(clientIp)) {
    return sendJson(res, 429, { error: 'Rate limit exceeded. Try again in 1 minute.' }, origin);
  }
  const parsed = url.parse(req.url, true);
  const path = parsed.pathname;

  try {
    if (path === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'TSA Live Sportsbook Odds Backend',
        hasOddsApiKey: Boolean(ODDS_API_KEY),
        mode: ODDS_API_KEY ? 'the_odds_api + espn_fallback' : 'espn_public_odds_fallback',
        cacheTtlSec: CACHE_TTL_MS / 1000
      }, origin);
    }
    if (path === '/api/nba/odds') {
      const bookmaker = String(parsed.query.bookmaker || 'draftkings').toLowerCase();
      const data = await fetchTheOddsApiGames(bookmaker);
      return sendJson(res, 200, data, origin);
    }
    if (path === '/api/nba/props') {
      const eventId = String(parsed.query.eventId || '');
      const bookmaker = String(parsed.query.bookmaker || 'draftkings').toLowerCase();
      if (!eventId) return sendJson(res, 400, { error: 'Missing eventId query parameter' }, origin);
      const data = await fetchTheOddsApiProps(eventId, bookmaker);
      return sendJson(res, 200, data, origin);
    }
    return sendJson(res, 404, { error: 'Not found' }, origin);
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' }, origin);
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`TSA Live Odds Backend running on http://localhost:${PORT} (mode: ${ODDS_API_KEY ? 'The Odds API' : 'ESPN Public Odds Fallback'})`);
  });
}

module.exports = { server, americanToImpliedProb };
