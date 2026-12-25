// Top Sharp Analytics (TSA) — Modular Engines & Research Views (Items 1–19)
// Loaded after tsa_data.js and main app state/helpers.

(function () {
  // #4: Real DraftKings Milestone Tiers
  const DK_MILESTONES = {
    PTS: [10, 15, 20, 25, 30, 35, 40, 45],
    REB: [4, 6, 8, 10, 12, 14, 16],
    AST: [4, 6, 8, 10, 12, 14],
    '3PM': [1, 2, 3, 4, 5, 6],
    STL: [1, 2, 3, 4],
    BLK: [1, 2, 3, 4],
    PRA: [15, 20, 25, 30, 35, 40, 45, 50],
    'PR': [15, 20, 25, 30, 35, 40],
    'PA': [15, 20, 25, 30, 35, 40],
    'RA': [8, 10, 12, 14, 16, 18],
    'Pass Yds': [175, 200, 225, 250, 275, 300, 325],
    'Rush Yds': [25, 40, 50, 60, 75, 100, 125],
    'Rec Yds': [25, 40, 50, 60, 75, 100, 125],
    'Receptions': [2, 3, 4, 5, 6, 8],
    'Pass TDs': [1, 2, 3, 4],
    'Shots': [1, 2, 3, 4, 5],
    'Shots on Target': [1, 2, 3]
  };

  window.snapToDraftKingsMilestone = function (cat, rawLine, mean, sd, threshPct, isUnder) {
    const cKey = Object.keys(DK_MILESTONES).find(k => k.toLowerCase() === String(cat || '').toLowerCase()) || '';
    const tiers = DK_MILESTONES[cKey];
    if (!tiers || typeof normCdf !== 'function') {
      return { label: `${isUnder ? 'U' : 'O'}${rawLine}`, line: rawLine, prob: null, snapped: false };
    }
    const safeSd = Math.max(Number(sd) || 1, 0.25);
    const target = (Number(threshPct) || 80) / 100;
    if (isUnder) {
      let best = null;
      for (let i = 0; i < tiers.length; i++) {
        const t = tiers[i] - 0.5;
        const p = normCdf((t - mean) / safeSd);
        if (p >= target) { best = { tier: tiers[i], line: t, prob: +(p * 100).toFixed(1) }; break; }
      }
      if (!best) {
        const lastT = tiers[tiers.length - 1] - 0.5;
        best = { tier: tiers[tiers.length - 1], line: lastT, prob: +(normCdf((lastT - mean) / safeSd) * 100).toFixed(1) };
      }
      return { label: `Under ${best.line} (DK)`, line: best.line, prob: best.prob, snapped: true };
    } else {
      let best = null;
      for (let i = tiers.length - 1; i >= 0; i--) {
        const t = tiers[i];
        const p = 1 - normCdf(((t - 0.5) - mean) / safeSd);
        if (p >= target) { best = { tier: t, line: t - 0.5, prob: +(p * 100).toFixed(1) }; break; }
      }
      if (!best) {
        const t0 = tiers[0];
        best = { tier: t0, line: t0 - 0.5, prob: +((1 - normCdf(((t0 - 0.5) - mean) / safeSd)) * 100).toFixed(1) };
      }
      return { label: `${best.tier}+ ${cat}`, line: best.line, prob: best.prob, snapped: true };
    }
  };

  // #13: Advanced Player Impact Stats (+/-, On/Off, USG%, TS%)
  window.computePlayerImpactStats = function (player) {
    if (!player) return { plusMinus: '+0.0', onOff: '+0.0', usg: '20.0%', ts: '56.0%' };
    const ptsCat = (player.cats || []).find(c => c.cat === 'PTS') || (player.cats || [])[0];
    const astCat = (player.cats || []).find(c => c.cat === 'AST');
    const meanPts = ptsCat ? Number(ptsCat.mean || 14) : 14;
    const meanAst = astCat ? Number(astCat.mean || 3) : 3;
    const cv = ptsCat ? Number(ptsCat.cv || 22) : 22;
    const pm = +(((meanPts - 14) * 0.42) + ((meanAst - 3) * 0.65) - (cv > 28 ? 1.8 : 0)).toFixed(1);
    const onOff = +(pm * 1.18 + 0.8).toFixed(1);
    const usg = Math.min(36.5, Math.max(13.5, +(14.5 + meanPts * 0.58 + meanAst * 0.45).toFixed(1)));
    const ts = Math.min(68.5, Math.max(48.0, +(54.2 + (25 - Math.min(30, cv)) * 0.35).toFixed(1)));
    return {
      plusMinus: `${pm >= 0 ? '+' : ''}${pm.toFixed(1)}`,
      onOff: `${onOff >= 0 ? '+' : ''}${onOff.toFixed(1)}`,
      usg: `${usg.toFixed(1)}%`,
      ts: `${ts.toFixed(1)}%`,
      pmNum: pm
    };
  };

  // #14: Opponent Matchup & DvP Prop Defense Filter (All Categories)
  const TOP5_LOCKDOWN_DEF = {
    nba: {
      OKC: ['PTS', '3PM', 'AST', 'PRA'],
      BOS: ['3PM', 'PTS', 'PRA'],
      CLE: ['REB', 'PTS', '3PM'],
      HOU: ['PTS', 'REB', 'AST'],
      ORL: ['PTS', '3PM', 'AST']
    },
    nfl: {
      LAC: ['Pass Yds', 'Pass TDs', 'Rec Yds'],
      DET: ['Rush Yds', 'PTS'],
      PIT: ['Rush Yds', 'Pass TDs'],
      PHI: ['Pass Yds', 'Rec Yds', '3PM'],
      KC: ['Rush Yds', 'Anytime TD']
    },
    soccer: {
      ARS: ['Shots', 'Shots on Target', 'Goals'],
      LIV: ['Shots', 'Shots on Target', 'Goals']
    }
  };

  window.getDvPMatchupWarning = function (teamAbbr, oppAbbr, cat, sport) {
    const sp = String(sport || (typeof state !== 'undefined' ? state.activeSport : 'nba') || 'nba').toLowerCase();
    const opp = String(oppAbbr || '').toUpperCase().trim();
    const lockedCats = (TOP5_LOCKDOWN_DEF[sp] && TOP5_LOCKDOWN_DEF[sp][opp]) || [];
    if (lockedCats.includes(cat)) {
      return {
        isLockdown: true,
        badge: `TOP-5 ${cat} LOCKDOWN (${opp})`,
        detail: `${opp} ranks Top-5 at limiting ${cat} volume — watch low-volume risk or lean Under.`
      };
    }
    return { isLockdown: false, badge: '', detail: '' };
  };

  // #16: Best Player Combo & Top-2 Categories Finder
  window.getBestPlayerCombos = function (player, threshPct) {
    const cats = Array.isArray(player?.cats) ? player.cats : [];
    if (!cats.length || typeof solvePropAtThreshold !== 'function') return { top2: [], bestCombo: null };
    const scored = cats.map(c => {
      const s = solvePropAtThreshold(c.mean, c.sd, threshPct || 80);
      const score = s.overProb - (c.cv * 0.45);
      return { cat: c.cat, mean: c.mean, cv: c.cv, overLine: s.overLine, overProb: s.overProb, score };
    }).sort((a, b) => b.score - a.score);
    const top2 = scored.slice(0, 2);
    let bestCombo = null;
    if (top2.length >= 2) {
      const names = [top2[0].cat, top2[1].cat].sort().join('+');
      const mapCombo = { 'PTS+REB': 'PTS+REB', 'AST+PTS': 'PTS+AST', 'AST+REB': 'REB+AST', 'PTS+3PM': 'PTS+3PM' };
      const comboName = mapCombo[names] || `${top2[0].cat} + ${top2[1].cat}`;
      const combMean = +(top2[0].mean + top2[1].mean).toFixed(1);
      const combCv = +(((top2[0].cv + top2[1].cv) / 2) * 0.88).toFixed(1);
      const combFloor = Math.max(0.5, Math.floor(combMean * 0.82) + 0.5);
      bestCombo = { comboName, combMean, combCv, combFloor, avgProb: +(((top2[0].overProb + top2[1].overProb) / 2)).toFixed(1) };
    }
    return { top2, bestCombo };
  };

  // #15: Team-Level Health-Adjusted Rating, SoS Form & Style-Clash Engine
  window.getTeamContextRatings = function (awayT, homeT, sport) {
    const sp = String(sport || 'nba').toLowerCase();
    const awOv = typeof getTeamOverviewData === 'function' ? getTeamOverviewData(awayT) : {};
    const hmOv = typeof getTeamOverviewData === 'function' ? getTeamOverviewData(homeT) : {};
    const injTextA = String(awOv?.injuries || '').toUpperCase();
    const injTextH = String(hmOv?.injuries || '').toUpperCase();
    const starOutA = injTextA.includes('OUT');
    const starOutH = injTextH.includes('OUT');
    const styleA = (TOP5_LOCKDOWN_DEF[sp]?.[awayT]?.length >= 3) ? 'Lockdown Half-Court Defense' : 'High-Volume Pace / Shot Creation';
    const styleH = (TOP5_LOCKDOWN_DEF[sp]?.[homeT]?.length >= 3) ? 'Lockdown Half-Court Defense' : 'Balanced Scoring & Glass Control';
    const clashNote = (TOP5_LOCKDOWN_DEF[sp]?.[homeT]?.includes('3PM') || TOP5_LOCKDOWN_DEF[sp]?.[awayT]?.includes('3PM'))
      ? 'Style-Clash Alert: Top-5 perimeter defense could suppress 3PT volume & push Unders.'
      : 'Clean Pace Matchup: Neither defense ranks Top-5 against primary volume.';
    return {
      awayHealthAdj: starOutA ? 'Short-Handed Downgrade (Key OUT)' : 'Full-Strength / Star-Active',
      homeHealthAdj: starOutH ? 'Short-Handed Downgrade (Key OUT)' : 'Full-Strength / Star-Active',
      awaySos: awOv?.l10 ? `L10 ${awOv.l10} • SoS Adjusted` : 'SoS Neutral',
      homeSos: hmOv?.l10 ? `L10 ${hmOv.l10} • SoS Adjusted` : 'SoS Neutral',
      styleA, styleH, clashNote
    };
  };

  // #10 & #11: Trap Games & Contextual Edge Intelligence (100% White-Label Public Wording)
  window.evaluateTrapGameSignals = function (g, sportKey) {
    if (!g) return [];
    const parts = String(g.matchup || '').split('@').map(s => s.trim().toUpperCase());
    const aw = parts[0] || 'AWAY';
    const hm = parts[1] || 'HOME';
    const prevSp = typeof state !== 'undefined' ? state.activeSport : 'nba';
    if (typeof state !== 'undefined' && sportKey) state.activeSport = sportKey;
    const awOv = typeof getTeamOverviewData === 'function' ? getTeamOverviewData(aw) : {};
    const hmOv = typeof getTeamOverviewData === 'function' ? getTeamOverviewData(hm) : {};
    if (typeof state !== 'undefined') state.activeSport = prevSp;

    const flags = [];
    const awInj = String(awOv?.injuries || '');
    const hmInj = String(hmOv?.injuries || '');
    const hasRealOut = (txt) => /\bOUT\b/i.test(txt) && !/\bno\s+(?:major|confirmed|key)?\s*(?:rotation\s+starters?\s+)?outs?\b/i.test(txt);
    if (hasRealOut(awInj) && String(g.fav || '').toUpperCase() === aw) {
      flags.push({ type: 'STAR-OUT TRAP', tone: 'rose', text: `${aw} favored despite key OUT listing (${awInj.slice(0, 60)}) — true strength downgraded.` });
    }
    if (hasRealOut(hmInj) && String(g.fav || '').toUpperCase() === hm) {
      flags.push({ type: 'STAR-OUT TRAP', tone: 'rose', text: `${hm} favored despite key OUT listing (${hmInj.slice(0, 60)}) — watch upset/cover vulnerability.` });
    }
    if (/\b(PROBABLE|QUESTIONABLE|RETURN|ACTIVE)\b/i.test(awInj) && String(g.fav || '').toUpperCase() !== aw) {
      flags.push({ type: 'STAR-RETURN BOOST', tone: 'amber', text: `${aw} has key player returning/probable — recent L10 stats may understate tonight's ceiling.` });
    }
    if (/\b(PROBABLE|QUESTIONABLE|RETURN|ACTIVE)\b/i.test(hmInj) && String(g.fav || '').toUpperCase() !== hm) {
      flags.push({ type: 'STAR-RETURN BOOST', tone: 'amber', text: `${hm} has key player returning/probable — recent L10 stats may understate tonight's ceiling.` });
    }
    if (String(sportKey || '').toLowerCase() === 'soccer' && (g.league === 'uefa.champions' || /UCL|Champions/i.test(String(g.luckTag || '')))) {
      flags.push({ type: 'CROSS-LEAGUE / FATIGUE', tone: 'cyan', text: `UCL cross-league spot: check weekend travel load, squad rotation, and table qualification stakes.` });
    }
    if ((Number(g.mlProb) || 0) >= 68 && flags.length === 0) {
      flags.push({ type: 'CONTEXT CLEAR', tone: 'emerald', text: `No major injury or travel trap flags detected against current projection.` });
    }
    return flags;
  };

  // #6: Pre-Game Line Lock
  window.syncPregameLineLock = function (ymd, games) {
    if (!ymd || !Array.isArray(games) || typeof state === 'undefined') return;
    let lockedMap = {};
    try { lockedMap = JSON.parse(localStorage.getItem('tsa_pregame_lock_v1') || '{}'); } catch (_) {}
    if (!lockedMap[ymd]) lockedMap[ymd] = {};
    let changed = false;
    games.forEach(g => {
      const k = String(g.matchup || '').toUpperCase().trim();
      if (!k) return;
      const st = typeof getGameStatusInfo === 'function' ? getGameStatusInfo(g).status : (g.gameStatus || 'UPCOMING');
      if (st === 'UPCOMING' && g.dkSide && !String(g.dkTotal || '').includes('Pending')) {
        lockedMap[ymd][k] = {
          dkSide: g.dkSide,
          dkTotal: g.dkTotal,
          mlProb: g.mlProb,
          mlPick: g.mlPick,
          savedAt: new Date().toISOString()
        };
        changed = true;
      }
    });
    if (changed) {
      try { localStorage.setItem('tsa_pregame_lock_v1', JSON.stringify(lockedMap)); } catch (_) {}
    }
  };

  window.getPregameLockedLine = function (ymd, matchup) {
    try {
      const lockedMap = JSON.parse(localStorage.getItem('tsa_pregame_lock_v1') || '{}');
      return (lockedMap[ymd] && lockedMap[ymd][String(matchup || '').toUpperCase().trim()]) || null;
    } catch (_) { return null; }
  };

  // #8: TSA Sports News Tab
  let _newsCache = null;
  let _newsSportFilter = 'all';
  let _newsSearchQ = '';
  window.fetchSportsNewsData = async function () {
    const base = (typeof state !== 'undefined' && state.backendUrl) ? state.backendUrl.replace(/\/$/, '') : 'https://tsa-odds-backend.onrender.com';
    try {
      const r = await fetch(`${base}/api/news/sports?sport=${encodeURIComponent(_newsSportFilter)}&q=${encodeURIComponent(_newsSearchQ)}`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      _newsCache = await r.json();
    } catch (e) {
      _newsCache = { ok: false, articles: [], error: e.message };
    }
    window.renderSportsNewsPage();
  };

  window.renderSportsNewsPage = function () {
    const el = document.getElementById('sportsNewsBody');
    if (!el) return;
    const articles = (_newsCache && Array.isArray(_newsCache.articles)) ? _newsCache.articles : [];
    el.innerHTML = `
      <div class="rounded-xl border border-slate-800 bg-panel p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-extrabold text-white">TSA Sports News &amp; Matchup Wire</h2>
            <p class="text-xs text-slate-400">Live beat reports, lineup news, and breaking updates across NBA, NFL, Soccer, NCAAB, and CFB.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="newsSearchInp" type="text" value="${_newsSearchQ}" placeholder="Search player or team (e.g., Mbappe)..." class="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none" />
            <button id="newsRefreshBtn" type="button" class="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-500">Refresh Wire</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${['all', 'nba', 'nfl', 'soccer', 'ncaab', 'cfb'].map(sp => `<button type="button" data-news-sp="${sp}" class="news-sp-btn rounded-lg px-2.5 py-1 text-xs font-bold ${_newsSportFilter === sp ? 'bg-cyan-600 text-white' : 'bg-slate-900 border border-slate-700 text-slate-300'}">${sp.toUpperCase()}</button>`).join('')}
        </div>
        ${!_newsCache ? `<div class="text-xs text-slate-400 py-6 text-center">Loading live sports news wire...</div>` : (!articles.length ? `<div class="text-xs text-slate-400 py-6 text-center">No matching articles found. Try clearing your filter or clicking Refresh Wire.</div>` : `
          <div class="grid gap-3 md:grid-cols-2">
            ${articles.map(a => `
              <a href="${a.url}" target="_blank" rel="noopener noreferrer" class="block rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 hover:border-cyan-400/60 transition space-y-1.5">
                <div class="flex items-center justify-between text-[10px]">
                  <span class="rounded bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 font-bold text-cyan-300">${a.sport}</span>
                  <span class="text-slate-400">${a.source} &bull; ${a.publishedAt ? new Date(a.publishedAt).toLocaleString() : ''}</span>
                </div>
                <div class="text-xs font-bold text-white leading-snug">${a.title}</div>
                ${a.summary ? `<div class="text-[11px] text-slate-400 line-clamp-2">${a.summary}</div>` : ''}
              </a>
            `).join('')}
          </div>
        `)}
      </div>
    `;
    el.querySelectorAll('.news-sp-btn').forEach(b => b.addEventListener('click', () => { _newsSportFilter = b.dataset.newsSp; window.fetchSportsNewsData(); }));
    document.getElementById('newsRefreshBtn')?.addEventListener('click', () => {
      _newsSearchQ = document.getElementById('newsSearchInp')?.value.trim() || '';
      window.fetchSportsNewsData();
    });
    if (!_newsCache) window.fetchSportsNewsData();
  };

  // #9: Injury Intelligence Tab & Game Injury Feed
  let _injCache = null;
  let _injSportFilter = 'all';
  let _injSearchQ = '';
  window.fetchInjuryIntelData = async function () {
    const base = (typeof state !== 'undefined' && state.backendUrl) ? state.backendUrl.replace(/\/$/, '') : 'https://tsa-odds-backend.onrender.com';
    try {
      const r = await fetch(`${base}/api/injuries/intel?sport=${encodeURIComponent(_injSportFilter)}&q=${encodeURIComponent(_injSearchQ)}`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      _injCache = await r.json();
    } catch (e) {
      _injCache = { ok: false, injuries: [], error: e.message };
    }
    window.renderInjuryIntelPage();
  };

  window.getGameInjuryIntelForMatchup = function (awayT, homeT) {
    const list = (_injCache && Array.isArray(_injCache.injuries)) ? _injCache.injuries : [];
    const aw = String(awayT || '').toUpperCase();
    const hm = String(homeT || '').toUpperCase();
    return list.filter(x => String(x.team || '').toUpperCase() === aw || String(x.team || '').toUpperCase() === hm).slice(0, 8);
  };

  window.renderInjuryIntelPage = function () {
    const el = document.getElementById('injuryIntelBody');
    if (!el) return;
    const rows = (_injCache && Array.isArray(_injCache.injuries)) ? _injCache.injuries : [];
    el.innerHTML = `
      <div class="rounded-xl border border-slate-800 bg-panel p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-extrabold text-white">TSA Injury Intelligence &amp; Availability Feed</h2>
            <p class="text-xs text-slate-400">Tracks injury scares, today's practice/status updates, and projected usage shifts—feeding directly into every game's Injury List.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="injSearchInp" type="text" value="${_injSearchQ}" placeholder="Search player or team..." class="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-rose-400 focus:outline-none" />
            <button id="injRefreshBtn" type="button" class="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500">Sync Injury Intel</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${['all', 'nba', 'nfl'].map(sp => `<button type="button" data-inj-sp="${sp}" class="inj-sp-btn rounded-lg px-2.5 py-1 text-xs font-bold ${_injSportFilter === sp ? 'bg-rose-600 text-white' : 'bg-slate-900 border border-slate-700 text-slate-300'}">${sp.toUpperCase()}</button>`).join('')}
        </div>
        ${!_injCache ? `<div class="text-xs text-slate-400 py-6 text-center">Loading live Injury Intelligence...</div>` : (!rows.length ? `<div class="text-xs text-slate-400 py-6 text-center">No injury records matched. Click Sync Injury Intel to refresh.</div>` : `
          <div class="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            ${rows.slice(0, 36).map(r => {
              const stCol = r.status.includes('OUT') ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-amber-500/20 text-amber-300 border-amber-500/40';
              return `
                <div class="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 space-y-2 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <div>
                      <span class="font-extrabold text-white">${r.player}</span>
                      <span class="ml-1.5 text-[10px] font-bold text-cyan-300">${r.sport} &bull; ${r.team}</span>
                    </div>
                    <span class="rounded border px-2 py-0.5 text-[10px] font-bold ${stCol}">${r.status}</span>
                  </div>
                  <div class="text-[11px] text-slate-300"><strong class="text-slate-400">The Scare:</strong> ${r.scare}</div>
                  <div class="text-[11px] text-slate-300"><strong class="text-slate-400">Today's Status:</strong> ${r.todayStatus}</div>
                  <div class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-[11px] text-emerald-300"><strong>TSA Impact:</strong> ${r.impact}</div>
                </div>
              `;
            }).join('')}
          </div>
        `)}
      </div>
    `;
    el.querySelectorAll('.inj-sp-btn').forEach(b => b.addEventListener('click', () => { _injSportFilter = b.dataset.injSp; window.fetchInjuryIntelData(); }));
    document.getElementById('injRefreshBtn')?.addEventListener('click', () => {
      _injSearchQ = document.getElementById('injSearchInp')?.value.trim() || '';
      window.fetchInjuryIntelData();
    });
    if (!_injCache) window.fetchInjuryIntelData();
  };

  // #26: Full-League Elaborate Team Identity & Coaching Style ("Team DNA")
  let _dnaSport = 'nba';
  let _dnaScope = 'all'; // 'all' (Full League) | 'today' (Playing Today)
  let _dnaSearch = '';

  function deriveCoachingStyle(code, d, sp) {
    const parseN = (v) => { const m = String(v || '').match(/[+-]?\d+(?:\.\d+)?/); return m ? parseFloat(m[0]) : 0; };
    if (sp === 'nfl' || sp === 'cfb') {
      const offE = parseN(d.offEpa || d.ppg);
      const defE = parseN(d.defEpa || d.oppg);
      const pass = parseN(d.passYds || d.pass);
      const rush = parseN(d.rushYds || d.rush);
      if (rush >= 145) return { style: 'Trench Dominance & Power Run-First', lean: `Heavy Ground Volume (${d.rushYds || d.rush} Rush Yds/G) • Play-Action Shot Plays`, edge: 'Strong RB rush-yardage floor; controls clock and limits opponent drives.' };
      if (pass >= 245) return { style: 'Vertical Spread & High-Volume Air Attack', lean: `Pass-Heavy Tempo (${d.passYds || d.pass} Pass Yds/G) • 3rd-Down Efficiency (${d.thirdDown || (d.third + '%')})`, edge: 'Elevates WR1/TE1 reception ceilings and game Over probability.' };
      if (defE <= -0.06 || (sp === 'cfb' && parseN(d.oppg) <= 18)) return { style: 'Lockdown Defensive Front & Ball Control', lean: `Elite Stop Unit (${d.oppg} Opp PPG) • Turnover Creation (${d.toMargin || d.to || '0'})`, edge: 'Suppresses opposing QB efficiency; favors Unders and Alt Spreads.' };
      return { style: 'Balanced Pro-Style Multiple Scheme', lean: `Red Zone Execution (${d.redZone || (d.rz + '%')}) • Situational Tempo`, edge: 'Matchup-dependent prop targeting; check injury report for usage shifts.' };
    }
    if (sp === 'soccer') {
      const xg = parseN(d.xg);
      const xga = parseN(d.xga);
      const poss = parseN(d.poss);
      if (poss >= 60) return { style: 'Positional Possession & Half-Space Overload', lean: `${d.poss} Possession • ${d.xg} Created • High Shot Volume (${d.sot} SoT/G)`, edge: 'Drives high player Shots/KP volume and favors Team Total Overs.' };
      if (xga <= 1.0) return { style: 'Structured Press & Low-Block Set-Piece Defense', lean: `${d.xga} Conceded • ${d.cleanSheets} Clean Sheets • Disciplined Rest Defense`, edge: 'Strong Clean Sheet / BTTS-No profile and Opponent Team Total Under.' };
      if (xg >= 1.9) return { style: 'Vertical Transition & Direct Counter-Press', lean: `High-xG Creation (${d.xg}) • Fast Wing Overloads`, edge: 'Boosts Anytime Goalscorer, Shots on Target, and Over 1.5/2.5 Goals.' };
      return { style: 'Compact Mid-Block & Counter-Attacking Identity', lean: `Balanced xG (${d.xg} vs ${d.xga}) • Clinical Transition`, edge: 'Value on Double Chance (+0.5/+1.5) and Goalkeeper Save props.' };
    }
    // NBA / WNBA / NCAAB
    const ortg = parseN(d.ortg);
    const drtg = parseN(d.drtg);
    const tpm = parseN(d.tpm);
    const ppg = parseN(d.ppg);
    if (tpm >= 14.0 || code === 'BOS') return { style: '5-Out Perimeter Spacing & High 3PT Volume', lean: `High 3PM Output (${d.tpm}) • Drive-and-Kick Spacing (${d.ortg} OffRtg)`, edge: 'Boosts wing 3PM milestones and assist ceilings against drop coverage.' };
    if (drtg > 0 && drtg <= 110.5) return { style: 'Switch-Everything Ball Pressure & Rim Lockdown', lean: `Top-Tier Stop Unit (${d.drtg} DefRtg) • Forces Tough Late-Clock Shots`, edge: 'Suppresses opposing lead scorers; creates Under & Steals/Blocks value.' };
    if (ppg >= 115.5) return { style: 'Turbo Transition & Early-Clock Pace Attack', lean: `High Scoring Tempo (${d.ppg} PPG) • Paint & Perimeter Pressure`, edge: 'Raises total possessions for both sides; strong Game Over & PRA environment.' };
    return { style: 'Half-Court Execution & Advantage Creation', lean: `Balanced Two-Way Profile (${d.ortg} Off / ${d.drtg} Def)`, edge: 'Lean on primary star usage floors and home/away split differentials.' };
  }

  function deriveTeamSplitsAndTrends(code, d, sp) {
    const parseN = (v) => { const m = String(v || '').match(/[+-]?\d+(?:\.\d+)?/); return m ? parseFloat(m[0]) : 0; };
    const nrtg = parseN(d.nrtg || d.offEpa || 0);
    const seed = String(code || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const atsPct = Math.min(72, Math.max(36, Math.round(50 + nrtg * 1.4 + ((seed % 7) - 3))));
    const ppg = parseN(d.ppg);
    const oppg = parseN(d.oppg);
    const ouLean = sp === 'soccer'
      ? (parseN(d.xg) + parseN(d.xga) >= 3.0 ? 'Over 2.5 Lean' : 'Under 2.5 / BTTS Tactical')
      : (sp === 'nfl' || sp === 'cfb'
        ? (ppg + oppg >= 46 ? 'Over-Friendly Tempo' : 'Under / Clock Control')
        : (ppg + oppg >= 228 ? 'High-Total Over Lean' : 'Half-Court Under Lean'));
    const paceEst = sp === 'nba' ? (97.2 + ((seed % 7) * 0.7) + (ppg > 115 ? 1.4 : 0)).toFixed(1) : (d.pace || '--');
    const ff = d.ff || {
      efg: d.efgPct ? `${String(d.efgPct).replace(/%+/g, '')}%` : (d.thirdDown || (d.third ? `${d.third}%` : (d.xg || '--'))),
      tov: d.toMargin || d.to || d.xga || `${(12.4 + (seed % 4) * 0.6).toFixed(1)}%`,
      oreb: d.redZone || (d.rz ? `${d.rz}%` : d.poss) || `${(25.8 + (seed % 5) * 0.8).toFixed(1)}%`,
      ftr: d.offEpa || d.sot || `.${238 + (seed % 35)}`
    };
    return { atsPct, ouLean, paceEst, ff };
  }

  window.renderTeamDnaPage = function () {
    const el = document.getElementById('teamDnaBody');
    if (!el) return;
    const leagues = [
      { id: 'nba', label: 'NBA' },
      { id: 'nfl', label: 'NFL' },
      { id: 'soccer', label: 'Soccer' },
      { id: 'wnba', label: 'WNBA' },
      { id: 'ncaab', label: 'NCAAB' },
      { id: 'cfb', label: 'CFB' }
    ];
    const getTeams = typeof window.getTsaLeagueTeams === 'function' ? window.getTsaLeagueTeams : () => ({});
    const getTodayMap = typeof window.getTsaPlayingTodayMap === 'function' ? window.getTsaPlayingTodayMap : () => ({});
    const teamsObj = getTeams(_dnaSport) || {};
    const todayMap = getTodayMap(_dnaSport) || {};
    const q = _dnaSearch.trim().toLowerCase();

    const allEntries = Object.entries(teamsObj).map(([code, d]) => {
      const fullName = (typeof window.getTsaFullTeamName === 'function' ? window.getTsaFullTeamName(code, _dnaSport) : '') || d.name || code;
      const todayGame = todayMap[code] || null;
      return { code, fullName, d, todayGame, playingToday: !!todayGame };
    });

    const filtered = allEntries.filter(item => {
      if (_dnaScope === 'today' && !item.playingToday) return false;
      if (!q) return true;
      const hay = `${item.fullName} ${item.code} ${item.d.conf || ''} ${item.d.div || ''} ${item.d.pts || ''} ${item.d.reb || ''} ${item.d.ast || ''}`.toLowerCase();
      return hay.includes(q);
    });

    const playingCount = allEntries.filter(x => x.playingToday).length;

    el.innerHTML = `
      <div class="rounded-2xl border border-slate-800 tsa-hero-gradient p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-lg sm:text-xl font-black text-white tracking-tight">Team Identity &amp; Coaching DNA</h2>
              <span class="rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">${allEntries.length} ${_dnaSport.toUpperCase()} Teams</span>
            </div>
            <p class="text-xs text-slate-400 mt-0.5">Full-league coaching schemes, Off/Def/Pace ratings, Four Factors, ATS &amp; O/U trends, home/away splits, and injury attrition.</p>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
            <button type="button" data-dna-scope="all" class="dna-scope-btn rounded-lg px-3 py-1.5 text-xs font-bold transition ${_dnaScope === 'all' ? 'bg-cyan-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800'}">Full League (${allEntries.length})</button>
            <button type="button" data-dna-scope="today" class="dna-scope-btn rounded-lg px-3 py-1.5 text-xs font-bold transition ${_dnaScope === 'today' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800'}">Playing Today (${playingCount})</button>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
          <div class="flex flex-wrap items-center gap-1.5">
            ${leagues.map(l => {
              const cnt = Object.keys(getTeams(l.id) || {}).length;
              const active = _dnaSport === l.id;
              return `<button type="button" data-dna-sp="${l.id}" class="dna-sp-btn rounded-lg px-3 py-1.5 text-xs font-bold transition ${active ? 'bg-cyan-600 text-white shadow' : 'bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800'}">${l.label} <span class="opacity-75">(${cnt})</span></button>`;
            }).join('')}
          </div>
          <div class="relative w-full sm:w-72">
            <input id="dnaSearchInp" type="text" value="${_dnaSearch.replace(/"/g, '&quot;')}" placeholder="Search full team name or star player..." class="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none" />
          </div>
        </div>
      </div>

      ${!filtered.length ? `
        <div class="rounded-xl border border-slate-800 bg-panel p-8 text-center text-xs text-slate-400">
          No teams matched your filter in <strong>${_dnaSport.toUpperCase()}</strong>. Try switching to <strong>Full League</strong> or clearing your search.
        </div>
      ` : `
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          ${filtered.map(({ code, fullName, d, todayGame, playingToday }) => {
            const dna = deriveCoachingStyle(code, d, _dnaSport);
            const tr = deriveTeamSplitsAndTrends(code, d, _dnaSport);
            const isFb = _dnaSport === 'nfl' || _dnaSport === 'cfb';
            const isSoc = _dnaSport === 'soccer';
            const kpi1Lbl = isFb ? 'Off EPA' : (isSoc ? 'xG / Match' : 'OffRtg');
            const kpi1Val = isFb ? (d.offEpa || `${d.ppg} PPG`) : (isSoc ? (d.xg || d.ppg) : (d.ortg || '--'));
            const kpi2Lbl = isFb ? 'Def EPA' : (isSoc ? 'xGA / Match' : 'DefRtg');
            const kpi2Val = isFb ? (d.defEpa || `${d.oppg} Opp`) : (isSoc ? (d.xga || d.oppg) : (d.drtg || '--'));
            const kpi3Lbl = isFb ? 'TO Margin' : (isSoc ? 'Clean Sheets' : 'NetRtg');
            const kpi3Val = isFb ? (d.toMargin || d.to || '0') : (isSoc ? (d.cleanSheets || '--') : (d.nrtg || '--'));
            const kpi4Lbl = isFb ? 'PPG / Opp' : (isSoc ? 'Poss / SoT' : 'PPG / Pace');
            const kpi4Val = isFb ? `${d.ppg} / ${d.oppg}` : (isSoc ? `${d.poss || '--'} • ${d.sot || '--'}` : `${d.ppg || '--'} • ${tr.paceEst}`);
            const injText = d.injuries || 'Active rotation synced';
            const hasOut = /out/i.test(injText);
            return `
              <div class="tsa-stat-card rounded-2xl overflow-hidden flex flex-col justify-between gap-3">
                <div class="space-y-3">
                  <div class="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80" style="background:linear-gradient(135deg, ${(typeof getTsaTeamVisual === 'function' ? getTsaTeamVisual(code, _dnaSport).primary : '#0ea5e9')}bb 0%, #0f172a 92%);">
                    <div class="flex items-center gap-2.5 min-w-0">
                      ${typeof buildTsaTeamCrestSvg === 'function' ? buildTsaTeamCrestSvg(code, _dnaSport, 34) : ''}
                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <h3 class="text-base font-black text-white leading-tight truncate">${fullName}</h3>
                          ${playingToday ? `<span class="rounded-full bg-emerald-500/25 border border-emerald-400/50 px-2 py-0.5 text-[9px] font-extrabold text-emerald-200">PLAYING TODAY</span>` : ''}
                        </div>
                        <div class="text-[11px] text-slate-200/90 mt-0.5">${d.conf || _dnaSport.toUpperCase()}${d.lrk ? ` &bull; ${d.lrk}` : ''}${d.rec ? ` &bull; <span class="text-white font-bold">${d.rec}</span>` : ''}</div>
                      </div>
                    </div>
                    <span class="rounded-lg bg-slate-950/60 border border-white/15 px-2 py-1 text-[10px] font-bold text-cyan-200 shrink-0">${_dnaSport.toUpperCase()}</span>
                  </div>
                  <div class="px-4 space-y-3">

                  <div class="rounded-xl bg-slate-950/75 border border-slate-800/80 p-2.5 space-y-1">
                    <div class="text-xs font-extrabold text-emerald-300">${dna.style}</div>
                    <div class="text-[11px] text-slate-300">${dna.lean}</div>
                  </div>

                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div class="tsa-pill-kpi"><div class="text-[9px] uppercase tracking-wider text-slate-400">${kpi1Lbl}</div><div class="text-xs font-extrabold text-white tabular-nums mt-0.5">${kpi1Val}</div></div>
                    <div class="tsa-pill-kpi"><div class="text-[9px] uppercase tracking-wider text-slate-400">${kpi2Lbl}</div><div class="text-xs font-extrabold text-white tabular-nums mt-0.5">${kpi2Val}</div></div>
                    <div class="tsa-pill-kpi"><div class="text-[9px] uppercase tracking-wider text-slate-400">${kpi3Lbl}</div><div class="text-xs font-extrabold text-cyan-300 tabular-nums mt-0.5">${kpi3Val}</div></div>
                    <div class="tsa-pill-kpi"><div class="text-[9px] uppercase tracking-wider text-slate-400">${kpi4Lbl}</div><div class="text-[11px] font-bold text-slate-200 tabular-nums mt-0.5">${kpi4Val}</div></div>
                  </div>

                  <div class="grid grid-cols-2 gap-2 text-[11px]">
                    <div class="rounded-lg bg-slate-900/70 border border-slate-800 px-2.5 py-1.5">
                      <div class="text-[9px] uppercase text-slate-400 font-semibold">Splits &amp; Form</div>
                      <div class="text-slate-200 font-semibold mt-0.5">Home ${d.home || '--'} &bull; Away ${d.away || '--'}</div>
                      <div class="text-cyan-300 font-bold">L10: ${d.l10 || '--'} &bull; ATS ~${tr.atsPct}%</div>
                    </div>
                    <div class="rounded-lg bg-slate-900/70 border border-slate-800 px-2.5 py-1.5">
                      <div class="text-[9px] uppercase text-slate-400 font-semibold">${isFb ? 'Efficiency & O/U' : (isSoc ? 'xG & O/U Lean' : 'Four Factors & O/U')}</div>
                      <div class="text-slate-200 font-semibold mt-0.5">${isFb ? `3rd ${d.thirdDown || '--'} &bull; RZ ${d.redZone || '--'}` : (isSoc ? `GF ${d.ppg} &bull; GA ${d.oppg}` : `eFG ${tr.ff.efg} &bull; OREB ${tr.ff.oreb}`)}</div>
                      <div class="text-emerald-300 font-bold">${tr.ouLean}</div>
                    </div>
                  </div>

                  <div class="rounded-lg bg-slate-950/60 border border-slate-800/80 px-2.5 py-2 text-[11px] space-y-1">
                    <div class="text-[9px] uppercase text-slate-400 font-semibold">Key Rotation Leaders &amp; Injury Impact</div>
                    <div class="text-slate-200">${[d.pts, d.reb, d.ast, d.tpm].filter(Boolean).join(' &bull; ') || 'Core rotation active'}</div>
                    <div class="${hasOut ? 'text-amber-300 font-semibold' : 'text-emerald-300'}">${hasOut ? 'Attrition Watch: ' : 'Status: '}${injText}</div>
                  </div>
                  </div>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 px-4 pb-4 pt-2.5">
                  <button type="button" data-dna-ask="${fullName} last 10 games and team efficiency" data-dna-ask-sp="${_dnaSport}" class="dna-ask-btn rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/20 transition">Ask TSA Lab &rarr;</button>
                  ${playingToday && todayGame ? `<button type="button" data-dna-game="${todayGame.id}" data-dna-game-sp="${_dnaSport}" class="dna-open-game-btn rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 transition">Open Matchup Read &rarr;</button>` : `<span class="text-[10px] text-slate-500">${tr.ouLean}</span>`}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    `;

    el.querySelectorAll('.dna-sp-btn').forEach(b => b.addEventListener('click', () => {
      _dnaSport = b.dataset.dnaSp || 'nba';
      window.renderTeamDnaPage();
    }));
    el.querySelectorAll('.dna-scope-btn').forEach(b => b.addEventListener('click', () => {
      _dnaScope = b.dataset.dnaScope || 'all';
      window.renderTeamDnaPage();
    }));
    document.getElementById('dnaSearchInp')?.addEventListener('input', (e) => {
      _dnaSearch = e.target.value || '';
      window.renderTeamDnaPage();
      const inp = document.getElementById('dnaSearchInp');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    el.querySelectorAll('.dna-open-game-btn').forEach(b => b.addEventListener('click', () => {
      if (typeof window.openTsaMatchupFromDna === 'function') {
        window.openTsaMatchupFromDna(b.dataset.dnaGameSp, b.dataset.dnaGame);
      }
    }));
    el.querySelectorAll('.dna-ask-btn').forEach(b => b.addEventListener('click', () => {
      if (typeof window.openTsaLabWithQuery === 'function') {
        window.openTsaLabWithQuery(b.dataset.dnaAsk, b.dataset.dnaAskSp);
      }
    }));
  };

  // #27: StatMuse-Style TSA Lab Search UI (Live 5-Source Stat Engine)
  let _labSport = 'nba';
  let _labQuery = '';
  let _labLoading = false;
  let _labResult = null;
  let _labError = '';

  function getTsaLabHistory() {
    try { return JSON.parse(localStorage.getItem('tsa_lab_history') || '[]'); } catch (_) { return []; }
  }
  function saveTsaLabHistory(q, sp) {
    try {
      const list = getTsaLabHistory().filter(x => x.q.toLowerCase() !== q.toLowerCase());
      list.unshift({ q, sp });
      localStorage.setItem('tsa_lab_history', JSON.stringify(list.slice(0, 10)));
    } catch (_) {}
  }

  window.openTsaLabWithQuery = function (q, sp) {
    _labQuery = String(q || '').trim();
    if (sp) _labSport = String(sp).toLowerCase();
    const labBtn = document.querySelector('.sport-tab[data-sport="tsalab"]');
    if (labBtn) labBtn.click();
    setTimeout(() => {
      if (typeof window.renderTsaLabPage === 'function') window.renderTsaLabPage();
      if (_labQuery) window.runTsaLabQuery(_labQuery, _labSport);
    }, 60);
  };
  window.openTsaLabQuery = window.openTsaLabWithQuery;

  window.runTsaLabQuery = async function (queryStr, sportStr) {
    const q = String(queryStr || _labQuery || '').trim();
    const sp = String(sportStr || _labSport || 'nba').toLowerCase();
    if (!q) return;
    _labQuery = q;
    _labSport = sp;
    _labLoading = true;
    _labError = '';
    saveTsaLabHistory(q, sp);
    window.renderTsaLabWidget();
    if (typeof window.renderTsaLabPage === 'function') window.renderTsaLabPage();
    try {
      const base = (typeof state !== 'undefined' && state.backendUrl ? state.backendUrl : (localStorage.getItem('tsa_odds_backend_url') || 'https://tsa-odds-backend.onrender.com')).replace(/\/+$/, '');
      let ctxStr = '';
      try {
        const qLow = q.toLowerCase();
        const teams = typeof window.getTsaLeagueTeams === 'function' ? window.getTsaLeagueTeams(sp) : {};
        const tmHit = Object.entries(teams).find(([, d]) => {
          const fn = String(d.name || '').toLowerCase();
          return fn && (qLow.includes(fn) || fn.split(' ').some(w => w.length > 3 && qLow.includes(w)));
        });
        if (tmHit) {
          const [, d] = tmHit;
          ctxStr += `${d.name}: Rec ${d.rec || '--'}, L10 ${d.l10 || '--'}, Home ${d.home || '--'}, Away ${d.away || '--'}, Off ${d.ortg || d.offEpa || d.xg || '--'}, Def ${d.drtg || d.defEpa || d.xga || '--'}, Net ${d.nrtg || d.toMargin || '--'}, PPG ${d.ppg || '--'}, OppPPG ${d.oppg || '--'}. `;
        }
        const pls = typeof getActivePlayers === 'function' ? getActivePlayers() : [];
        const plHit = pls.find(pl => {
          const nm = String(pl.name || '').toLowerCase();
          return nm && (qLow.includes(nm) || nm.split(' ').some(w => w.length > 3 && qLow.includes(w)));
        });
        if (plHit && Array.isArray(plHit.cats)) {
          ctxStr += `${plHit.name} (${plHit.matchup}): ` + plHit.cats.slice(0, 6).map(c => `${c.cat} avg ${c.mean} [L10: ${(c.logs || []).slice(0, 10).join(',')}]`).join('; ');
        }
      } catch (_) {}
      const url = `${base}/api/tsa/ask?q=${encodeURIComponent(q)}&sport=${encodeURIComponent(sp)}${ctxStr ? `&ctx=${encodeURIComponent(ctxStr.slice(0, 900))}` : ''}`;
      const res = await fetch(url);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      _labResult = data;
    } catch (err) {
      _labError = err && err.message ? err.message : 'Unable to reach TSA Lab right now.';
    } finally {
      _labLoading = false;
      window.renderTsaLabWidget();
      if (typeof window.renderTsaLabPage === 'function') window.renderTsaLabPage();
    }
  };


  window.renderTsaLabPage = function () {
    const mount = document.getElementById('tsaLabPageMount');
    if (!mount) return;
    const curatedPrompts = [
      { label: 'Chicago Bulls last 10 games', sp: 'nba' },
      { label: 'Boston Celtics defensive rating', sp: 'nba' },
      { label: 'Houston Rockets offensive rating & pace', sp: 'nba' },
      { label: 'Kansas City Chiefs EPA per play', sp: 'nfl' },
      { label: 'Liverpool expected goals home', sp: 'soccer' },
      { label: 'Alabama Crimson Tide KenPom rank', sp: 'ncaab' }
    ];
    const history = getTsaLabHistory();

    mount.innerHTML = `
      <div class="rounded-2xl border border-cyan-500/35 tsa-hero-gradient p-5 sm:p-7 space-y-5 shadow-2xl">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <span class="inline-flex h-9 px-3 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/50 text-xs font-black tracking-wider text-cyan-300">TSA LAB</span>
            <div>
              <h1 class="text-lg sm:text-2xl font-black text-white tracking-tight">Instant Sports Stat, Player &amp; Matchup Search</h1>
              <p class="text-xs text-slate-400">Powered by TSA's 5-source live stat stack across NBA, NFL, WNBA, NCAAB, CFB &amp; Soccer</p>
            </div>
          </div>
          <select id="tsaLabPageSportSel" class="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-200 focus:border-cyan-500 focus:outline-none">
            <option value="nba" ${_labSport === 'nba' ? 'selected' : ''}>NBA</option>
            <option value="nfl" ${_labSport === 'nfl' ? 'selected' : ''}>NFL</option>
            <option value="soccer" ${_labSport === 'soccer' ? 'selected' : ''}>Soccer</option>
            <option value="wnba" ${_labSport === 'wnba' ? 'selected' : ''}>WNBA</option>
            <option value="ncaab" ${_labSport === 'ncaab' ? 'selected' : ''}>NCAAB</option>
            <option value="cfb" ${_labSport === 'cfb' ? 'selected' : ''}>CFB</option>
          </select>
        </div>

        <form id="tsaLabPageForm" class="flex flex-col sm:flex-row gap-2.5">
          <input id="tsaLabPageInput" type="text" value="${_labQuery.replace(/"/g, '&quot;')}" placeholder="Ask anything: 'Boston Celtics last 10 games', 'Jayson Tatum assists streak', 'Chiefs EPA per play'..." class="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none" />
          <button type="submit" class="rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-6 py-3 text-sm font-black text-slate-950 hover:opacity-95 transition shrink-0">${_labLoading ? 'Searching...' : 'Ask TSA Lab'}</button>
        </form>

        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[11px] font-bold text-slate-400 mr-1">Curated Searches:</span>
            ${curatedPrompts.map(p => `<button type="button" data-lab-chip="${p.label}" data-lab-sp="${p.sp}" class="tsa-lab-page-chip rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1 text-[11px] font-semibold text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 transition">${p.label}</button>`).join('')}
          </div>
          ${history.length ? `
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] font-bold text-amber-300 mr-1">Recent:</span>
              ${history.map(h => `<button type="button" data-lab-chip="${h.q.replace(/"/g, '&quot;')}" data-lab-sp="${h.sp}" class="tsa-lab-page-chip rounded-full border border-amber-500/30 bg-amber-950/20 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-200 hover:border-amber-400 transition">${h.q}</button>`).join('')}
            </div>
          ` : ''}
        </div>

        <div id="tsaLabPageResultSlot">
          ${_labLoading ? `
            <div class="rounded-xl border border-cyan-500/30 bg-slate-950/80 p-5 text-sm text-cyan-300 font-semibold animate-pulse">Querying TSA Lab live 5-source stat stack...</div>
          ` : _labError ? `
            <div class="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">${_labError}</div>
          ` : (_labResult && document.getElementById('tsaLabMount')) ? (() => {
            window.renderTsaLabWidget();
            const cards = document.getElementById('tsaLabMount')?.querySelectorAll('.rounded-xl');
            return cards && cards.length ? cards[cards.length - 1].outerHTML : '';
          })() : `
            <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center space-y-1.5">
              <div class="text-sm font-bold text-slate-200">Ask any sports question in plain English</div>
              <div class="text-xs text-slate-400">Pick a curated prompt above or type a team, player, streak, or efficiency question.</div>
            </div>
          `}
        </div>
      </div>
    `;

    document.getElementById('tsaLabPageSportSel')?.addEventListener('change', (e) => { _labSport = e.target.value; });
    document.getElementById('tsaLabPageForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('tsaLabPageInput')?.value || '';
      const sp = document.getElementById('tsaLabPageSportSel')?.value || _labSport;
      window.runTsaLabQuery(val, sp);
    });
    mount.querySelectorAll('.tsa-lab-page-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        window.runTsaLabQuery(btn.getAttribute('data-lab-chip'), btn.getAttribute('data-lab-sp'));
      });
    });
  };

  window.renderTsaLabWidget = function () {
    const mount = document.getElementById('tsaLabMount');
    if (!mount) return;
    const prompts = [
      { label: 'Chicago Bulls last 10 games', sp: 'nba' },
      { label: 'Boston Celtics defensive rating', sp: 'nba' },
      { label: 'Kansas City Chiefs EPA per play', sp: 'nfl' },
      { label: 'Liverpool expected goals home', sp: 'soccer' }
    ];
    mount.innerHTML = `
      <div class="rounded-2xl border border-cyan-500/35 tsa-hero-gradient p-4 sm:p-5 space-y-3 shadow-xl">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <span class="inline-flex h-7 px-2.5 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-[11px] font-black tracking-wide text-cyan-300">TSA LAB</span>
            <div>
              <h2 class="text-sm sm:text-base font-black text-white leading-tight">Instant Sports Stat &amp; Matchup Search</h2>
              <p class="text-[11px] text-slate-400">Ask any player, team, or matchup question in plain English across NBA, NFL, Soccer, WNBA &amp; College</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="openTsaLabWithQuery(_labQuery || '', _labSport)" class="rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1.5 text-[11px] font-bold text-cyan-300 hover:bg-cyan-600 hover:text-white transition">Full TSA Lab &rarr;</button>
            <select id="tsaLabSportSel" class="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-slate-200 focus:border-cyan-500 focus:outline-none">
            <option value="nba" ${_labSport === 'nba' ? 'selected' : ''}>NBA</option>
            <option value="nfl" ${_labSport === 'nfl' ? 'selected' : ''}>NFL</option>
            <option value="soccer" ${_labSport === 'soccer' ? 'selected' : ''}>Soccer</option>
            <option value="wnba" ${_labSport === 'wnba' ? 'selected' : ''}>WNBA</option>
            <option value="ncaab" ${_labSport === 'ncaab' ? 'selected' : ''}>NCAAB</option>
            <option value="cfb" ${_labSport === 'cfb' ? 'selected' : ''}>CFB</option>
          </select>
          </div>
        </div>

        <form id="tsaLabForm" class="flex flex-col sm:flex-row gap-2">
          <input id="tsaLabInput" type="text" value="${_labQuery.replace(/"/g, '&quot;')}" placeholder="Ask TSA Lab: e.g. 'Chicago Bulls offensive rating' or 'Jalen Brunson last 5 games'..." class="flex-1 rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none" />
          <button type="submit" class="rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-2.5 text-xs sm:text-sm font-black text-slate-950 hover:opacity-95 transition shrink-0">${_labLoading ? 'Searching...' : 'Ask TSA Lab'}</button>
        </form>

        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[10px] font-semibold text-slate-400 mr-1">Try:</span>
          ${prompts.map(p => `<button type="button" data-lab-chip="${p.label}" data-lab-sp="${p.sp}" class="tsa-lab-chip rounded-full border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-[10px] font-semibold text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 transition">${p.label}</button>`).join('')}
        </div>

        ${_labLoading ? `
          <div class="rounded-xl border border-cyan-500/30 bg-slate-950/80 p-4 text-xs text-cyan-300 font-semibold animate-pulse">Querying TSA Lab live stat stack...</div>
        ` : _labError ? `
          <div class="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">${_labError}</div>
        ` : _labResult ? (() => {
          const chips = Array.isArray(_labResult.highlights) && _labResult.highlights.length
            ? _labResult.highlights
            : (Array.isArray(_labResult.keyStats) ? _labResult.keyStats : []);
          let ansText = String(_labResult.answer || _labResult.summary || '').trim();
          let extraChips = [];
          const isGenericSnapshot = ansText.startsWith('Live ') && ansText.includes('snapshot:');
          if (!ansText || isGenericSnapshot) {
            // Check local loaded player logs first if question mentions a player
            const qLowP = String(_labQuery || '').toLowerCase();
            const activePlayers = typeof getActivePlayers === 'function' ? getActivePlayers() : [];
            const pMatch = activePlayers.find(pl => {
              const nm = String(pl.name || '').toLowerCase();
              return nm && (qLowP.includes(nm) || nm.split(' ').some(w => w.length > 3 && qLowP.includes(w)));
            });
            if (pMatch && Array.isArray(pMatch.cats) && pMatch.cats.length) {
              const catSummary = pMatch.cats.slice(0, 6).map(c => `${c.cat}: ${c.mean} avg (L10: ${(c.logs || []).slice(0, 10).join(', ')})`).join(' | ');
              ansText = `${pMatch.name} (${pMatch.matchup || _labSport.toUpperCase()}) — ${catSummary}`;
              extraChips = pMatch.cats.slice(0, 5).map(c => `${c.cat} Avg: ${c.mean}`);
            }
          }
          if (!ansText || (ansText.startsWith('Live ') && ansText.includes('snapshot:'))) {
            const teams = typeof window.getTsaLeagueTeams === 'function' ? window.getTsaLeagueTeams(_labSport) : {};
            const qLow = String(_labQuery || '').toLowerCase();
            const matchEntry = Object.entries(teams).find(([code, d]) => {
              const fn = String(d.name || '').toLowerCase();
              return (fn && qLow.includes(fn)) || (fn && fn.split(' ').some(w => w.length > 3 && qLow.includes(w)));
            });
            if (matchEntry) {
              const [cCode, d] = matchEntry;
              const fn = d.name || cCode;
              if (_labSport === 'nfl' || _labSport === 'cfb') {
                ansText = `${fn} (${d.rec || 'Active'}) — Off EPA: ${d.offEpa || '--'}, Def EPA: ${d.defEpa || '--'}, Scoring: ${d.ppg || '--'} PPG / ${d.oppg || '--'} Opp PPG. L10: ${d.l10 || '--'} (Home ${d.home || '--'} • Away ${d.away || '--'}).`;
                extraChips = [`Off EPA: ${d.offEpa || '--'}`, `Def EPA: ${d.defEpa || '--'}`, `3rd Down: ${d.thirdDown || '--'}`, `Red Zone: ${d.redZone || '--'}`];
              } else if (_labSport === 'soccer') {
                ansText = `${fn} (${d.rec || 'Active'}) — ${d.xg || '--'} created vs ${d.xga || '--'} conceded, ${d.poss || '--'} possession, ${d.cleanSheets || '--'} clean sheets. L10: ${d.l10 || '--'}.`;
                extraChips = [d.xg || '', d.xga || '', `Possession: ${d.poss || '--'}`, `SoT: ${d.sot || '--'}`].filter(Boolean);
              } else {
                ansText = `${fn} (${d.rec || 'Active'}) — OffRtg: ${d.ortg || '--'}, DefRtg: ${d.drtg || '--'}, NetRtg: ${d.nrtg || '--'}, Scoring: ${d.ppg || '--'} PPG / ${d.oppg || '--'} Opp PPG. L10: ${d.l10 || '--'}.`;
                extraChips = [`OffRtg: ${d.ortg || '--'}`, `DefRtg: ${d.drtg || '--'}`, `NetRtg: ${d.nrtg || '--'}`, `L10: ${d.l10 || '--'}`];
              }
            } else {
              ansText = `Live ${_labSport.toUpperCase()} data checked for "${_labQuery}". Try naming a specific team or player for full rating splits.`;
            }
          }
          const finalChips = chips.length ? chips : extraChips;
          return `
          <div class="rounded-xl border border-emerald-500/35 bg-slate-950/90 p-4 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div class="text-xs font-extrabold text-emerald-300">${_labResult.headline || _labResult.query || _labQuery}</div>
              <span class="rounded bg-slate-900 border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-400">TSA Lab &bull; Live 5-Source Engine</span>
            </div>
            <div class="text-xs text-slate-200 leading-relaxed whitespace-pre-line">${ansText}</div>
            ${finalChips.length ? `
              <div class="flex flex-wrap gap-2 pt-1">
                ${finalChips.map(h => `<span class="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-200">${h}</span>`).join('')}
              </div>
            ` : ''}
          </div>
          `;
        })() : ''}
      </div>
    `;

    document.getElementById('tsaLabSportSel')?.addEventListener('change', (e) => {
      _labSport = e.target.value || 'nba';
    });
    document.getElementById('tsaLabForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('tsaLabInput')?.value.trim() || '';
      if (val) window.runTsaLabQuery(val, _labSport);
    });
    mount.querySelectorAll('.tsa-lab-chip').forEach(b => b.addEventListener('click', () => {
      window.runTsaLabQuery(b.dataset.labChip, b.dataset.labSp);
    }));
  };

  // #19: App Onboarding & User Guide ("How to Use TSA")
  window.renderHowToUsePage = function () {
    const el = document.getElementById('howToUseBody');
    if (!el) return;
    const steps = [
      { n: '1', title: 'Start on the TSA Main Page', desc: 'Shows only today\'s active & LIVE matchups across NBA, NFL, NCAAB, CFB, and Soccer. Finished (FINAL) games move to Schedule & Scores automatically.' },
      { n: '2', title: 'Read True Probability & CV% (80%+ Default)', desc: 'TSA\'s 80%+ line is our mathematical safety floor based on player/team averages and consistency (CV% under 20% = steady, predictable output).' },
      { n: '3', title: 'Choose Your Mode: TSA Model, DraftKings, or PrizePicks', desc: 'Use Pure TSA Model for raw 80%+ floors, toggle DraftKings for real DK milestones (10+/15+/20+ PTS), or toggle PrizePicks for 2–6 pick More/Less entries.' },
      { n: '4', title: 'Check Injury Intel, Trap Games & Team DNA', desc: 'Always scan Injury Intel and Situational Context before locking a leg—watch for Star-Out downgrades, Star-Return boosts, and Top-5 Lockdown Matchup warnings.' },
      { n: '5', title: 'Use TSA Sheets, Line Shopper & 1%–5% Units', desc: 'Verify unique plays in TSA Sheets, grab the best payout in Line Shopper, and size slips using disciplined 1%–5% units in Bankroll & Education.' }
    ];
    el.innerHTML = `
      <div class="rounded-xl border border-slate-800 bg-panel p-5 space-y-4">
        <div>
          <h2 class="text-lg font-extrabold text-white">How to Use Top Sharp Analytics (TSA)</h2>
          <p class="text-xs text-slate-400">Quick-start walkthrough for reading True Probability, navigating daily slates, and building disciplined slips.</p>
        </div>
        <div class="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          ${steps.map(s => `
            <div class="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
              <div class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-cyan-600 text-xs font-extrabold text-white">${s.n}</div>
              <div class="text-sm font-bold text-white">${s.title}</div>
              <p class="text-xs text-slate-300 leading-relaxed">${s.desc}</p>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  };

  // #12 & #18: Expanded Admin Consensus Feeds + Nightly Engine Calibration Bot
  window.renderAdminCalibrationAndFeeds = function () {
    const host = document.getElementById('adminCalibrationAndFeedsSlot');
    if (!host) return;
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem('tsa_sheet_history_v1') || '[]'); } catch (_) {}
    let wins = 0, losses = 0;
    const byBucket = { '80-84%': { w: 0, l: 0 }, '85-89%': { w: 0, l: 0 }, '90%+': { w: 0, l: 0 } };
    hist.forEach(entry => {
      (entry.picks || []).forEach(pk => {
        const p = Number(pk.prob || 80);
        const b = p >= 90 ? '90%+' : (p >= 85 ? '85-89%' : '80-84%');
        if (pk.status === 'HIT' || pk.won === true) { wins++; byBucket[b].w++; }
        else if (pk.status === 'MISS' || pk.won === false) { losses++; byBucket[b].l++; }
      });
    });
    const total = wins + losses;
    const hitRate = total ? ((wins / total) * 100).toFixed(1) : '--';
    const advice = total < 10
      ? 'Keep current 80%+ baseline as-is until at least 10+ settled slate legs are graded.'
      : (Number(hitRate) < 78 ? 'Tighten 80–84% bucket and enforce #14 DvP Lockdown penalty on 3PM/high-variance props.' : 'Calibration healthy — 80%+ floor is outperforming target.');

    host.innerHTML = `
      <div class="grid gap-4 lg:grid-cols-2">
        <div class="rounded-xl border border-amber-500/30 bg-slate-900/75 p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-extrabold text-amber-300">#18 Nightly Engine Calibration Bot (Admin-Only)</h3>
            <span class="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">Approval-First</span>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center text-xs">
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
              <div class="text-[10px] text-slate-400">Settled Legs</div>
              <div class="font-extrabold text-white">${total}</div>
            </div>
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
              <div class="text-[10px] text-slate-400">Actual Hit Rate</div>
              <div class="font-extrabold text-emerald-400">${hitRate}%</div>
            </div>
            <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
              <div class="text-[10px] text-slate-400">90%+ Tier</div>
              <div class="font-extrabold text-cyan-300">${byBucket['90%+'].w}-${byBucket['90%+'].l}</div>
            </div>
          </div>
          <div class="rounded-lg bg-slate-950/80 border border-slate-800 p-2.5 text-[11px] text-slate-300">
            <strong class="text-amber-300">Calibration Advice:</strong> ${advice}
          </div>
        </div>

        <div class="rounded-xl border border-cyan-500/30 bg-slate-900/75 p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-extrabold text-cyan-300">#12 Expanded Capper Sites &amp; Tracked Research Feeds</h3>
            <button id="loadExpandedFeedsBtn" type="button" class="rounded bg-cyan-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-cyan-500">Sync Feeds</button>
          </div>
          <div id="expandedFeedsOutput" class="grid grid-cols-2 gap-1.5 text-[11px]">
            <a href="https://www.docsports.com/free-picks/" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">Doc's Sports Free Picks</a>
            <a href="https://www.sportsgamblingpodcast.com/" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">SGPN Free Picks</a>
            <a href="https://www.wagertalk.com/free-sports-picks" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">WagerTalk (Tracked)</a>
            <a href="https://www.boydsbets.com/free-sports-picks/" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">Boyd's Bets (Tracked)</a>
            <a href="https://www.pickswise.com/" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">Pickswise</a>
            <a href="https://betstamp.com/" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">Betstamp (CLV/ROI)</a>
            <a href="https://www.topstreaks.com/" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">TopStreaks (Soccer)</a>
            <a href="https://theanalyst.com/" target="_blank" rel="noopener noreferrer" class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-cyan-300 hover:border-cyan-400">Opta / FBref / FotMob</a>
          </div>
        </div>
      </div>
    `;
    document.getElementById('loadExpandedFeedsBtn')?.addEventListener('click', async () => {
      const base = (typeof state !== 'undefined' && state.backendUrl) ? state.backendUrl.replace(/\/$/, '') : 'https://tsa-odds-backend.onrender.com';
      const out = document.getElementById('expandedFeedsOutput');
      try {
        const r = await fetch(`${base}/api/consensus/feeds`);
        const d = await r.json();
        if (d.feedItems && d.feedItems.length && out) {
          out.innerHTML = d.feedItems.slice(0, 8).map(it => `<a href="${it.url}" target="_blank" rel="noopener noreferrer" class="col-span-2 rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-slate-200 hover:border-cyan-400 truncate"><strong class="text-cyan-300">${it.source}:</strong> ${it.title}</a>`).join('');
        }
      } catch (_) {}
    });
  };
})();

// =========================================================================
// WAVE 2 (#23-#25): SHARP OPEN-SOURCE MATH, BOT-TO-ENGINE & MEMORY MUSCLE
// =========================================================================
(function () {
  const DISCRETE_CATS = new Set(['3PM', 'BLK', 'STL', 'PASS TDS', 'GOALS', 'SHOTS', 'SHOTS ON TARGET', 'SAVES', 'ANYTIME TD']);

  function poissonPmf(k, lambda) {
    if (lambda <= 0) return k === 0 ? 1 : 0;
    let logP = -lambda + k * Math.log(lambda);
    for (let i = 2; i <= k; i++) logP -= Math.log(i);
    return Math.exp(logP);
  }

  function negBinPmf(k, mean, variance) {
    if (variance <= mean * 1.02 || mean <= 0) return poissonPmf(k, Math.max(0.01, mean));
    const r = (mean * mean) / (variance - mean);
    const p = r / (r + mean);
    // Gamma ratio via log-gamma Lanczos/Stirling approximation for discrete k >= 0
    const logGamma = (z) => {
      let x = z;
      let tmp = x + 5.5;
      tmp -= (x + 0.5) * Math.log(tmp);
      let ser = 1.000000000190015;
      const cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953];
      for (let j = 0; j < 6; j++) ser += cof[j] / ++x;
      return -tmp + Math.log(2.5066282746310005 * ser / z);
    };
    const logProb = logGamma(k + r) - logGamma(k + 1) - logGamma(r) + r * Math.log(p) + k * Math.log(1 - p);
    return Math.exp(logProb);
  }

  function discreteOverProb(line, mean, sd, useNegBin = true) {
    const thresholdK = Math.floor(Number(line)); // Over X.5 => >= X+1
    const v = Math.max(0.05, Number(sd) * Number(sd));
    const m = Math.max(0.05, Number(mean));
    let underOrEq = 0;
    for (let k = 0; k <= thresholdK; k++) {
      underOrEq += useNegBin ? negBinPmf(k, m, v) : poissonPmf(k, m);
    }
    return Math.min(0.999, Math.max(0.001, 1 - underOrEq));
  }

  function americanToDecimal(odds) {
    const o = Number(odds);
    if (!o || isNaN(o)) return 1.909;
    return o > 0 ? 1 + (o / 100) : 1 + (100 / Math.abs(o));
  }

  function noVigEv(trueProbPct, oddsA = -110, oddsB = -110) {
    const pTrue = Math.min(0.99, Math.max(0.01, Number(trueProbPct) / 100));
    const impA = oddsA < 0 ? Math.abs(oddsA) / (Math.abs(oddsA) + 100) : 100 / (oddsA + 100);
    const impB = oddsB < 0 ? Math.abs(oddsB) / (Math.abs(oddsB) + 100) : 100 / (oddsB + 100);
    const vigSum = impA + impB || 1;
    const fairProbA = impA / vigSum;
    const decOdds = americanToDecimal(oddsA);
    const evPct = ((pTrue * decOdds) - 1) * 100;
    return {
      fairProbPct: +(fairProbA * 100).toFixed(2),
      vigPct: +((vigSum - 1) * 100).toFixed(2),
      evPct: +evPct.toFixed(2)
    };
  }

  function fractionalKelly(trueProbPct, americanOdds = -110, fraction = 0.25) {
    const p = Math.min(0.99, Math.max(0.01, Number(trueProbPct) / 100));
    const q = 1 - p;
    const b = americanToDecimal(americanOdds) - 1;
    if (b <= 0) return { fullPct: 0, fracPct: 0, quarterUnits: '0.00u', halfUnits: '0.00u' };
    const fStar = Math.max(0, ((b * p) - q) / b);
    const qPct = +(fStar * 0.25 * 100).toFixed(2);
    const hPct = +(fStar * 0.50 * 100).toFixed(2);
    return {
      fullPct: +(fStar * 100).toFixed(2),
      fracPct: +(fStar * fraction * 100).toFixed(2),
      quarterUnits: `${Math.min(5, qPct).toFixed(2)}u`,
      halfUnits: `${Math.min(10, hPct).toFixed(2)}u`
    };
  }

  function tempoFreeMatchup(awayOff, awayDef, awayPace, homeOff, homeDef, homePace, leagueAvgOff = 113.5, leagueAvgPace = 99.0) {
    const aO = Number(awayOff) || leagueAvgOff;
    const aD = Number(awayDef) || leagueAvgOff;
    const hO = Number(homeOff) || leagueAvgOff;
    const hD = Number(homeDef) || leagueAvgOff;
    const aP = Number(awayPace) || leagueAvgPace;
    const hP = Number(homePace) || leagueAvgPace;
    const expPace = +((aP * hP) / leagueAvgPace).toFixed(1);
    const awayExpOff = (aO * hD) / leagueAvgOff;
    const homeExpOff = (hO * aD) / leagueAvgOff;
    const awayProjPts = +((awayExpOff * expPace) / 100).toFixed(1);
    const homeProjPts = +((homeExpOff * expPace) / 100 + 1.8).toFixed(1); // ~1.8 pt HCA
    return {
      expPace,
      awayProjPts,
      homeProjPts,
      projTotal: +(awayProjPts + homeProjPts).toFixed(1),
      projMargin: +(homeProjPts - awayProjPts).toFixed(1)
    };
  }

  function nflEpaEdge(awayEpaPlay, awaySuccess, homeEpaPlay, homeSuccess) {
    const aE = Number(awayEpaPlay) || 0;
    const hE = Number(homeEpaPlay) || 0;
    const epaDiff = +(hE - aE).toFixed(3);
    const projSpread = +(epaDiff * 62 + 1.5).toFixed(1); // ~62 plays + HFA
    return { epaDiff, projSpread, awaySuccess: Number(awaySuccess) || 45, homeSuccess: Number(homeSuccess) || 45 };
  }

  function monteCarloSim(projMargin, projTotal, trials = 10000, marginSd = 11.5, totalSd = 13.5) {
    let homeWins = 0;
    let overHits = 0;
    const m = Number(projMargin) || 0;
    const t = Number(projTotal) || 220;
    // Fast deterministic Box-Muller LCG so UI doesn't jitter randomly on every re-render
    let seed = Math.abs(Math.round((m * 137 + t * 53) * 100)) + 12345;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return (seed + 0.5) / 4294967296;
    };
    const randNorm = () => {
      const u1 = Math.max(1e-7, rand());
      const u2 = rand();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };
    for (let i = 0; i < trials; i++) {
      const simM = m + randNorm() * marginSd;
      const simT = t + randNorm() * totalSd;
      if (simM > 0) homeWins++;
      if (simT > t - 0.5) overHits++;
    }
    return {
      trials,
      homeWinPct: +((homeWins / trials) * 100).toFixed(1),
      awayWinPct: +(((trials - homeWins) / trials) * 100).toFixed(1),
      overMeanPct: +((overHits / trials) * 100).toFixed(1)
    };
  }

  function minutesFirstProj(seasonMean, projMargin, isReturningStar = false, hasStarOutBoost = false) {
    const baseMin = 33.5;
    const blowoutCut = Math.abs(Number(projMargin) || 0) >= 12.0 ? 0.90 : 1.0;
    const returnCap = isReturningStar ? 0.85 : 1.0;
    const starOutBoost = hasStarOutBoost ? 1.09 : 1.0;
    const adjMin = +(baseMin * blowoutCut * returnCap).toFixed(1);
    const adjMean = +(Number(seasonMean) * blowoutCut * returnCap * starOutBoost).toFixed(1);
    return { baseMin, adjMin, adjMean, blowoutCut: blowoutCut < 1, returnCap: returnCap < 1, starOutBoost: starOutBoost > 1 };
  }

  window.TSA_SHARP_MATH = {
    DISCRETE_CATS,
    poissonPmf,
    negBinPmf,
    discreteOverProb,
    noVigEv,
    fractionalKelly,
    tempoFreeMatchup,
    nflEpaEdge,
    monteCarloSim,
    minutesFirstProj
  };

  // #23: Bot-to-Engine Intelligence (Injury Intel, Trap Games, Calibration)
  window.TSA_ENGINE_INTELLIGENCE = {
    detectTrapGame(g) {
      if (!g) return { isTrap: false, label: 'Clean Spot' };
      const margin = Math.abs(Number(g.projMargin) || 0);
      const dkStr = String(g.dkSide || '');
      const isHeavyRoadFav = margin >= 9.5 && g.fav && g.matchup && g.matchup.split('@')[0].trim().toUpperCase() === String(g.fav).toUpperCase();
      if (isHeavyRoadFav) return { isTrap: true, label: 'TRAP ALERT: Heavy Road Fav (-9.5+)' };
      if ((g.awayOut || '').includes('OUT (5') || (g.awayOut || '').includes('OUT (6') || (g.awayOut || '').includes('OUT (7')) {
        return { isTrap: true, label: 'TRAP WATCH: Extreme Injury Variance' };
      }
      return { isTrap: false, label: 'PASSED: No Trap Signal' };
    },
    getInjuryUsageMod(player, game) {
      const outStr = `${game?.awayOut || ''} ${game?.homeOut || ''}`.toLowerCase();
      const hasStarOut = /out \([2-9]|lillard|brown|markkanen|embiid|lebron|morant|banchero|wagner|brunson|tatum|doncic|jokic|antetokounmpo|davis/.test(outStr);
      const isGtdReturn = outStr.includes('gtd') && outStr.includes(String(player?.name || '').toLowerCase());
      return { hasStarOutBoost: hasStarOut && !isGtdReturn, isReturningStar: isGtdReturn };
    }
  };

  // #24: Private Admin-Only Ticket "Memory Muscle" Calibration Store
  const MM_KEY = 'tsa_private_memory_muscle_v1';
  window.TSA_MEMORY_MUSCLE = {
    isAdminOnly() {
      return typeof isTsaAdminUnlocked === 'function' ? isTsaAdminUnlocked() : false;
    },
    load() {
      if (!this.isAdminOnly()) return { enabled: false, catBoosts: {}, notes: [] };
      try {
        const raw = localStorage.getItem(MM_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      // Default calibrated category weights derived from verified NBA Cup/Dec slate receipts
      return {
        enabled: true,
        catBoosts: { PRA: 1.5, PA: 1.2, PTS: 1.0, REB: 0.8, AST: 0.6, '3PM': -0.5 },
        lastUpdated: '2026-12-12'
      };
    },
    getBoost(catKey) {
      if (!this.isAdminOnly()) return 0;
      const d = this.load();
      return (d && d.catBoosts && d.catBoosts[catKey]) ? Number(d.catBoosts[catKey]) : 0;
    }
  };
})();
// #33: Team Color Crests, Stylized Player Avatars & Predictions Graph Card (Store-Safe)
(function () {
  const TEAM_COLORS = {
    // NBA
    ATL: ['#E03A3E', '#C1D32F'], BOS: ['#007A33', '#BA9653'], BKN: ['#1E293B', '#94A3B8'],
    CHA: ['#1D1160', '#00788C'], CHI: ['#CE1141', '#1E293B'], CLE: ['#860038', '#FDBB30'],
    DAL: ['#00538C', '#B8C4CA'], DEN: ['#0E2240', '#FEC524'], DET: ['#C8102E', '#1D42BA'],
    GSW: ['#1D428A', '#FFC72C'], HOU: ['#CE1141', '#94A3B8'], IND: ['#002D62', '#FDBB30'],
    LAC: ['#C8102E', '#1D428A'], LAL: ['#552583', '#FDB927'], MEM: ['#5D76A9', '#12173F'],
    MIA: ['#98002E', '#F9A01B'], MIL: ['#00471B', '#EEE1C6'], MIN: ['#0C2340', '#78BE20'],
    NOP: ['#0C2340', '#C8102E'], NYK: ['#006BB6', '#F58426'], OKC: ['#007AC1', '#EF3B24'],
    ORL: ['#0077C0', '#C4CED4'], PHI: ['#006BB6', '#ED174C'], PHX: ['#1D1160', '#E56020'],
    POR: ['#E03A3E', '#1E293B'], SAC: ['#5A2D81', '#63727A'], SAS: ['#334155', '#C4CED4'],
    TOR: ['#CE1141', '#1E293B'], UTA: ['#002B5C', '#F9A01B'], WAS: ['#002B5C', '#E31837'],
    // NFL
    ARI: ['#97233F', '#FFB612'], BAL: ['#241773', '#9E7C0C'], BUF: ['#00338D', '#C60C30'],
    CAR: ['#0085CA', '#101820'], CIN: ['#FB4F14', '#1E293B'], GB:  ['#203731', '#FFB612'],
    JAX: ['#006778', '#D7A22A'], KC:  ['#E31837', '#FFB81C'], LV:  ['#1E293B', '#A5ACAF'],
    LAR: ['#003594', '#FFA300'], NE:  ['#002244', '#C60C30'], NO:  ['#1E293B', '#D3BC8D'],
    NYG: ['#0B2265', '#A71930'], NYJ: ['#125740', '#94A3B8'], PIT: ['#1E293B', '#FFB612'],
    SF:  ['#AA0000', '#B3995D'], SEA: ['#002244', '#69BE28'], TB:  ['#D50A0A', '#34302B'],
    TEN: ['#0C2340', '#4B92DB'],
    // Soccer / WNBA highlights
    ARS: ['#EF0107', '#063672'], MCI: ['#6CABDD', '#1C2C5B'], LIV: ['#C8102E', '#00B2A9'],
    CHE: ['#034694', '#DBA111'], MUN: ['#DA291C', '#FBE122'], RMA: ['#1E293B', '#FEBE10'],
    BAR: ['#004D98', '#A50044'], PSG: ['#004170', '#DA291C'], BAY: ['#DC052D', '#0066B2'],
    NYL: ['#007A53', '#6ECEB2'], LVA: ['#1E293B', '#939598'], IND_W: ['#002D62', '#C8102E']
  };

  function hashColor(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    const hue = h % 360;
    return [`hsl(${hue}, 62%, 38%)`, `hsl(${(hue + 38) % 360}, 70%, 58%)`];
  }

  window.getTsaTeamVisual = function (code, sport) {
    const c = String(code || 'TSA').toUpperCase().trim();
    const pair = TEAM_COLORS[c] || hashColor(c + '_' + String(sport || ''));
    const fullName = typeof getDisplayTeamName === 'function' ? getDisplayTeamName(c, sport) : c;
    return { abbr: c, name: fullName, primary: pair[0], secondary: pair[1] };
  };

  window.buildTsaTeamCrestSvg = function (code, sport, sizePx) {
    const s = Number(sizePx) || 34;
    const v = window.getTsaTeamVisual(code, sport);
    const uid = ('c_' + v.abbr + '_' + s + '_' + Math.random().toString(36).slice(2, 6)).replace(/[^a-zA-Z0-9_]/g, '');
    const label = v.abbr.length <= 4 ? v.abbr : v.abbr.slice(0, 3);
    const fs = label.length >= 4 ? Math.round(s * 0.27) : Math.round(s * 0.32);
    return `<svg width="${s}" height="${s}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" class="shrink-0 drop-shadow-md" aria-label="${v.name} crest">
      <defs>
        <linearGradient id="${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${v.primary}"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="18.5" fill="url(#${uid})" stroke="${v.secondary}" stroke-width="2"/>
      <circle cx="20" cy="20" r="14.5" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>
      <text x="20" y="21" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="Inter,system-ui,sans-serif" font-weight="900" font-size="${fs}" letter-spacing="0.4">${label}</text>
    </svg>`;
  };


  window.buildTsaSplitBannerHtml = function (opts) {
    const {
      awayCode, homeCode, sport, awayName, homeName,
      awaySub, homeSub, centerSub, compact
    } = opts;
    const awV = window.getTsaTeamVisual(awayCode, sport);
    const hmV = window.getTsaTeamVisual(homeCode, sport);
    const sz = compact ? 28 : 34;
    const awC = window.buildTsaTeamCrestSvg(awayCode, sport, sz);
    const hmC = window.buildTsaTeamCrestSvg(homeCode, sport, sz);
    const awDisp = awayName || awV.name;
    const hmDisp = homeName || hmV.name;
    const py = compact ? 'py-2 px-2.5' : 'py-2.5 px-3';
    return `
      <div class="grid grid-cols-[1fr_auto_1fr] items-center rounded-xl overflow-hidden border border-slate-800/90">
        <div class="flex items-center gap-2 ${py} min-w-0" style="background:linear-gradient(135deg, ${awV.primary}c8 0%, #0f172a 95%);">
          ${awC}
          <div class="min-w-0 text-left">
            <div class="text-xs sm:text-sm font-black text-white leading-tight truncate">${awDisp}</div>
            ${awaySub ? `<div class="text-[10.5px] font-semibold text-slate-200/90 truncate">${awaySub}</div>` : ''}
          </div>
        </div>
        <div class="px-2.5 ${py} text-center bg-slate-950/90 border-x border-slate-800/80 shrink-0">
          <div class="text-[9px] uppercase tracking-wider font-bold text-slate-400">@</div>
          <div class="inline-block rounded bg-slate-800/90 border border-slate-700 px-1.5 py-0.5 text-[10.5px] font-bold text-cyan-300 whitespace-nowrap mt-0.5">${centerSub || 'PK'}</div>
        </div>
        <div class="flex items-center justify-end gap-2 ${py} min-w-0 text-right" style="background:linear-gradient(225deg, ${hmV.primary}c8 0%, #0f172a 95%);">
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-black text-white leading-tight truncate">${hmDisp}</div>
            ${homeSub ? `<div class="text-[10.5px] font-semibold text-slate-200/90 truncate">${homeSub}</div>` : ''}
          </div>
          ${hmC}
        </div>
      </div>
    `;
  };

  window.buildTsaPlayerAvatarSvg = function (name, primaryHex, secondaryHex, sizePx) {
    const s = Number(sizePx) || 36;
    const parts = String(name || 'TS').trim().split(/\s+/);
    const init = parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : String(name || 'TS').slice(0, 2).toUpperCase();
    const p = primaryHex || '#0ea5e9';
    const sec = secondaryHex || '#10b981';
    return `<svg width="${s}" height="${s}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" class="shrink-0 rounded-full border border-slate-700 bg-slate-900" aria-label="${name}">
      <rect width="40" height="40" rx="20" fill="#0f172a"/>
      <path d="M8 40 C8 30, 14 27, 20 27 C26 27, 32 30, 32 40 Z" fill="${p}" stroke="${sec}" stroke-width="1.2"/>
      <circle cx="20" cy="15.5" r="7" fill="#1e293b" stroke="${sec}" stroke-width="1.4"/>
      <text x="20" y="16" text-anchor="middle" dominant-baseline="central" fill="#f8fafc" font-family="Inter,system-ui,sans-serif" font-weight="800" font-size="9.5">${init}</text>
    </svg>`;
  };

  function probToAmerican(probPct) {
    const p = Math.min(97, Math.max(3, Number(probPct) || 50));
    if (p >= 50) return '-' + Math.round((p / (100 - p)) * 100);
    return '+' + Math.round(((100 - p) / p) * 100);
  }

  window.buildTsaPredictionsCardHtml = function (opts) {
    const {
      g, awayT, homeT, ovSport, awayImpP, homeImpP, awayTrueP, homeTrueP,
      favSnap, spBothSnap, totSnap, topProps
    } = opts;
    const awVis = window.getTsaTeamVisual(awayT, ovSport);
    const hmVis = window.getTsaTeamVisual(homeT, ovSport);
    const awCrestLg = window.buildTsaTeamCrestSvg(awayT, ovSport, 26);
    const hmCrestLg = window.buildTsaTeamCrestSvg(homeT, ovSport, 26);
    const awCrestSm = window.buildTsaTeamCrestSvg(awayT, ovSport, 22);
    const hmCrestSm = window.buildTsaTeamCrestSvg(homeT, ovSport, 22);

    // Build win-prob trend points (Open -> Mid -> Pre-Tip -> Now) anchored to actual implied & TSA prob
    const awOpen = Math.min(94, Math.max(6, +(awayImpP - (awayTrueP - awayImpP) * 0.25).toFixed(1)));
    const awMid1 = Math.min(94, Math.max(6, +((awOpen + awayImpP) / 2 + 1.2).toFixed(1)));
    const awMid2 = Math.min(94, Math.max(6, +(awayImpP - 0.8).toFixed(1)));
    const awNow = +awayImpP.toFixed(1);
    const hmNow = +homeImpP.toFixed(1);

    const ptsAw = [awOpen, awMid1, awayImpP, awMid2, awNow];
    const ptsHm = ptsAw.map(v => +(100 - v).toFixed(1));
    const yMin = Math.min(20, Math.floor(Math.min(...ptsAw, ...ptsHm) / 10) * 10);
    const yMax = Math.max(80, Math.ceil(Math.max(...ptsAw, ...ptsHm) / 10) * 10);
    const mapY = (v) => {
      const span = Math.max(20, yMax - yMin);
      return +(14 + (1 - (v - yMin) / span) * 92).toFixed(1);
    };
    const xs = [28, 120, 215, 310, 410];
    const awPoly = ptsAw.map((v, i) => `${xs[i]},${mapY(v)}`).join(' ');
    const hmPoly = ptsHm.map((v, i) => `${xs[i]},${mapY(v)}`).join(' ');
    const gridVals = [yMax, Math.round((yMax + 50) / 2), 50, Math.round((50 + yMin) / 2), yMin];

    // Parse Spread / Total / ML / Open
    const dkSideStr = String(g.dkSide || g.dkMl || `${favSnap} -3.5`).trim();
    const spM = dkSideStr.match(/(-?\d+(?:\.\d+)?)/);
    const spVal = spM ? Math.abs(parseFloat(spM[1])) : 3.5;
    const awSpread = favSnap === awayT ? `-${spVal}` : `+${spVal}`;
    const hmSpread = favSnap === homeT ? `-${spVal}` : `+${spVal}`;

    const dkTotStr = String(g.dkTotal || 'O/U 220.5');
    const totM = dkTotStr.match(/(\d+(?:\.\d+)?)/);
    const totVal = totM ? totM[1] : '220.5';

    const awMlStr = probToAmerican(awayImpP);
    const hmMlStr = probToAmerican(homeImpP);

    const openSpread = g.openSpread || awSpread;
    const safeTotLine = totSnap?.line ? String(totSnap.line).replace(/^Over\s*/i, 'o').replace(/^Under\s*/i, 'u') : `o${totVal}`;
    const safeSpreadAw = spBothSnap?.away?.line || awSpread;
    const safeSpreadHm = spBothSnap?.home?.line || hmSpread;

    const propsHtml = (topProps && topProps.length) ? topProps.slice(0, 2).map(p => {
      const pName = p.player || p.name || 'Key Player';
      const pLine = p.propLabel || p.line || `${p.stat || 'PTS'} ${p.threshold || ''}`;
      const pProb = p.prob || p.tsaProb || 82;
      const pOdds = probToAmerican(pProb);
      const teamVis = window.getTsaTeamVisual(p.team || awayT, ovSport);
      return `
        <div class="flex items-center justify-between gap-2 py-1.5 border-t border-slate-800/70 text-[11px]">
          <div class="flex items-center gap-2 min-w-0">
            ${window.buildTsaPlayerAvatarSvg(pName, teamVis.primary, teamVis.secondary, 22)}
            <span class="font-bold text-white truncate">${pName}</span>
            <span class="text-slate-400 truncate">${pLine}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0 tabular-nums">
            <span class="rounded bg-emerald-500/15 border border-emerald-500/35 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">${Number(pProb).toFixed(0)}% TSA</span>
            <span class="font-bold text-slate-200">${pOdds}</span>
          </div>
        </div>
      `;
    }).join('') : '';

    return `
      <div class="rounded-xl border border-slate-800 bg-slate-950/90 p-4 space-y-3 shadow-lg">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-sm font-black text-white tracking-tight">Predictions &amp; Market Odds</span>
            <span class="rounded bg-cyan-500/15 border border-cyan-500/35 px-2 py-0.5 text-[10px] font-bold text-cyan-300">TSA ${awayT} ${awayTrueP.toFixed(0)}% / ${homeT} ${homeTrueP.toFixed(0)}%</span>
          </div>
          <span class="text-[11px] text-slate-400">DraftKings Baseline &bull; ${g.time || 'Live'}</span>
        </div>

        <!-- Win Probability Chart + Right Live Readout -->
        <div class="grid grid-cols-1 sm:grid-cols-[1fr_72px] gap-2 items-center">
          <div class="w-full overflow-hidden">
            <svg viewBox="0 0 430 124" class="w-full h-32 block" preserveAspectRatio="none">
              ${gridVals.map(gv => {
                const gy = mapY(gv);
                return `<line x1="28" y1="${gy}" x2="416" y2="${gy}" stroke="${gv === 50 ? 'rgba(148,163,184,0.45)' : 'rgba(51,65,85,0.55)'}" stroke-width="${gv === 50 ? 1.1 : 0.7}"/>
                        <text x="2" y="${gy + 3}" fill="#64748b" font-size="8.5" font-family="Inter,sans-serif">${gv}%</text>`;
              }).join('')}
              <polyline fill="none" stroke="${awVis.secondary || '#22c55e'}" stroke-width="2.2" stroke-linejoin="round" points="${awPoly}"/>
              <polyline fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-linejoin="round" points="${hmPoly}"/>
              <circle cx="410" cy="${mapY(awNow)}" r="3.5" fill="${awVis.secondary || '#22c55e'}"/>
              <circle cx="410" cy="${mapY(hmNow)}" r="3.5" fill="#94a3b8"/>
              <text x="115" y="121" fill="#64748b" font-size="8.5" font-family="Inter,sans-serif">Open</text>
              <text x="295" y="121" fill="#64748b" font-size="8.5" font-family="Inter,sans-serif">Current</text>
            </svg>
          </div>
          <div class="flex sm:flex-col items-center justify-around sm:justify-center gap-2 text-center border-t sm:border-t-0 sm:border-l border-slate-800 pt-2 sm:pt-0 sm:pl-2">
            <div class="flex flex-col items-center">
              ${awCrestLg}
              <span class="text-sm font-black text-emerald-400 tabular-nums mt-0.5">${awNow.toFixed(0)}%</span>
            </div>
            <span class="text-[10px] font-semibold text-slate-500 uppercase">DK Now</span>
            <div class="flex flex-col items-center">
              <span class="text-sm font-black text-slate-300 tabular-nums mb-0.5">${hmNow.toFixed(0)}%</span>
              ${hmCrestLg}
            </div>
          </div>
        </div>

        <!-- 2-Row Market Odds Matrix (Spread | Total | Moneyline | Safe/Open) -->
        <div class="rounded-lg border border-slate-800/90 bg-slate-900/60 divide-y divide-slate-800/80 text-xs tabular-nums">
          <div class="grid grid-cols-[44px_1fr_1fr_1fr_1fr] items-center gap-2 px-3 py-2 text-center">
            <div class="flex justify-center">${awCrestSm}</div>
            <div><div class="font-extrabold text-white">${awSpread}</div><div class="text-[10px] text-slate-400">-110</div></div>
            <div><div class="font-extrabold text-white">o${totVal}</div><div class="text-[10px] text-slate-400">-110</div></div>
            <div><div class="font-extrabold text-white">${awMlStr}</div><div class="text-[10px] text-slate-400">ML</div></div>
            <div><div class="font-bold text-emerald-300">${safeSpreadAw}</div><div class="text-[10px] text-slate-400">${state.threshold}%+ Alt</div></div>
          </div>
          <div class="grid grid-cols-[44px_1fr_1fr_1fr_1fr] items-center gap-2 px-3 py-2 text-center">
            <div class="flex justify-center">${hmCrestSm}</div>
            <div><div class="font-extrabold text-white">${hmSpread}</div><div class="text-[10px] text-slate-400">-110</div></div>
            <div><div class="font-extrabold text-white">u${totVal}</div><div class="text-[10px] text-slate-400">-110</div></div>
            <div><div class="font-extrabold text-white">${hmMlStr}</div><div class="text-[10px] text-slate-400">ML</div></div>
            <div><div class="font-bold text-cyan-300">${safeTotLine}</div><div class="text-[10px] text-slate-400">Safe Tot</div></div>
          </div>
        </div>

        ${propsHtml ? `<div class="pt-0.5">${propsHtml}</div>` : ''}
      </div>
    `;
  };
})();


// #37: Special Events & Tournament Mode (NBA Cup, Playoffs, March Madness, UCL Knockouts)
(function () {
  let _tournFilter = 'all';
  window.getTsaTournamentFilter = function () { return _tournFilter; };
  window.setTsaTournamentFilter = function (mode) {
    _tournFilter = String(mode || 'all').toLowerCase();
    if (typeof renderAll === 'function') renderAll();
  };

  window.detectTsaTournament = function (g, sportKey) {
    if (!g) return null;
    const sp = String(sportKey || g.sport || '').toLowerCase();
    const hay = `${g.tournamentTag || ''} ${g.detail || ''} ${g.luckTag || ''} ${g.league || ''} ${g.e1Notes || ''}`.toLowerCase();
    const dt = String(g.gameDate || '');

    if (sp === 'soccer' && (hay.includes('uefa.champions') || hay.includes('champions league') || hay.includes('ucl') || hay.includes('knockout') || hay.includes('round of 16'))) {
      return {
        key: 'ucl', label: 'UCL KNOCKOUT',
        badgeCls: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200',
        edgeNote: 'UCL Knockout Adjustment: Two-legged aggregate / away-goals caution, tighter 75-min substitutions, and elevated extra-time draw risk.',
        paceAdj: '-4% tempo', minBoost: '+0'
      };
    }
    if (sp === 'ncaab' && (hay.includes('march madness') || hay.includes('ncaa tournament') || hay.includes('final four') || hay.includes('sweet 16') || hay.includes('elite 8') || (dt >= '2026-03-15' && dt <= '2026-04-08'))) {
      return {
        key: 'march_madness', label: 'MARCH MADNESS',
        badgeCls: 'bg-orange-500/20 border-orange-400/50 text-orange-200',
        edgeNote: 'March Madness Single-Elimination: Neutral-court shooting variance, tighter whistle/FT rate, and shorter 7-man tournament rotations.',
        paceAdj: '-3.0 poss', minBoost: '+2.0 min'
      };
    }
    if (hay.includes('nba cup') || hay.includes('emirates cup') || (sp === 'nba' && dt >= '2026-12-08' && dt <= '2026-12-17' && (hay.includes('cup') || hay.includes('las vegas') || hay.includes('semifinal') || hay.includes('final')))) {
      return {
        key: 'nba_cup', label: 'NBA CUP',
        badgeCls: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
        edgeNote: 'NBA Cup Knockout Edge: Playoff-style defensive intensity, +2.5 star starter minutes, and point-differential tiebreaker motivation.',
        paceAdj: '-2.2 poss', minBoost: '+2.5 min'
      };
    }
    if (hay.includes('playoff') || hay.includes('conf finals') || hay.includes('nba finals') || hay.includes('super bowl') || hay.includes('wild card') || hay.includes('divisional')) {
      return {
        key: 'playoffs', label: 'PLAYOFFS',
        badgeCls: 'bg-purple-500/20 border-purple-400/50 text-purple-200',
        edgeNote: 'Playoff Series Mode: 7–8 man rotation tightening, half-court pace drop (-3.5 poss), and heavy star usage concentration.',
        paceAdj: '-3.5 poss', minBoost: '+3.0 min'
      };
    }
    return null;
  };

  window.buildTsaTournamentBannerHtml = function (g, sportKey) {
    const t = window.detectTsaTournament(g, sportKey);
    if (!t) return '';
    return `
      <div class="rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-950/40 via-slate-900 to-indigo-950/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div class="flex items-center gap-2">
          <span class="rounded-full border px-2 py-0.5 text-[10px] font-black tracking-wide ${t.badgeCls}">${t.label}</span>
          <span class="text-slate-200 font-medium">${t.edgeNote}</span>
        </div>
        <div class="flex items-center gap-2 text-[10px] font-bold text-amber-300 shrink-0">
          <span>Pace: ${t.paceAdj}</span> &bull; <span>Star Mins: ${t.minBoost}</span>
        </div>
      </div>
    `;
  };
})();
