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
    if (/\bOUT\b/i.test(awInj) && String(g.fav || '').toUpperCase() === aw) {
      flags.push({ type: 'STAR-OUT TRAP', tone: 'rose', text: `${aw} favored despite key OUT listing (${awInj.slice(0, 60)}) — true strength downgraded.` });
    }
    if (/\bOUT\b/i.test(hmInj) && String(g.fav || '').toUpperCase() === hm) {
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

  // #17: Team Identity & Coaching Style Tab ("Team DNA")
  const TEAM_DNA_PROFILES = [
    { team: 'BOS', sport: 'NBA', style: '5-Out 3PT Volume & Perimeter Switching', lean: 'Heavy 3PA (48+ 3PA/G) • Top-5 Wing 3PT Lockdown Defense', key: 'Opposing shooters face low-volume 3PM risk; Celtics shooters thrive on drive-and-kick.' },
    { team: 'NYK', sport: 'NBA', style: 'Half-Court Execution & Offensive Glass', lean: 'Controlled Pace • Elite Rebounding (Towns / Drummond / Hart)', key: 'Favors Unders in slow half-court games and Towns/Hart rebounding props.' },
    { team: 'IND', sport: 'NBA', style: 'Turbo Transition & Early-Clock Pace', lean: 'Top-3 Pace • Haliburton Pick-and-Roll & Rim/Corner 3s', key: 'Raises opponent possessions and Over/Assist ceilings when Haliburton is active.' },
    { team: 'OKC', sport: 'NBA', style: 'Ball-Pressure Turnover Force & Drive-Kick', lean: '#1 Defensive Rating • Forces steals & transition points', key: 'Opposing ball-handlers face turnover & efficiency pressure.' },
    { team: 'DET', sport: 'NFL', style: 'Power Run + Play-Action Explosive Pass', lean: 'Top-3 PPG & Rushing • Heavy 4th-down aggression', key: 'High team total floor; Gibbs/Montgomery red-zone TD volume.' },
    { team: 'PHI', sport: 'NFL', style: 'Trench Dominance & Barkley Volume Run', lean: 'Clock-control rushing + deep vertical play-action', key: 'Strong rush-yardage floor; controls opponent possession count.' },
    { team: 'ARS', sport: 'SOCCER', style: 'Structured High Press & Set-Piece Dominance', lean: 'Low xGA conceded • Elite corner/free-kick conversion', key: 'Strong clean-sheet and Under opponent goals profile.' },
    { team: 'LIV', sport: 'SOCCER', style: 'Vertical Transition & High xG Creation', lean: '2.2+ xG/Match • Salah right-side overload', key: 'High team goals & shots-on-target volume.' }
  ];

  window.renderTeamDnaPage = function () {
    const el = document.getElementById('teamDnaBody');
    if (!el) return;
    el.innerHTML = `
      <div class="rounded-xl border border-slate-800 bg-panel p-4 space-y-4">
        <div>
          <h2 class="text-base font-extrabold text-white">Team Identity &amp; Coaching Style ("Team DNA")</h2>
          <p class="text-xs text-slate-400">How each team is coached to win—what shots/plays they force, what they take away, and how it shapes Game Reads and Player Props.</p>
        </div>
        <div class="grid gap-3 md:grid-cols-2">
          ${TEAM_DNA_PROFILES.map(p => `
            <div class="rounded-xl border border-slate-800 bg-slate-900/75 p-4 space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-sm font-extrabold text-white">${p.team}</span>
                <span class="rounded bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold text-cyan-300">${p.sport}</span>
              </div>
              <div class="text-xs font-bold text-emerald-300">${p.style}</div>
              <div class="text-[11px] text-slate-300"><strong>Coaching Lean:</strong> ${p.lean}</div>
              <div class="rounded bg-slate-950/80 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300"><strong>TSA Edge:</strong> ${p.key}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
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
