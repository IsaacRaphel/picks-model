/* Model map: an engineering-drawing style 3D view of the forecasting model, drawn from the live data.
   pkMap(root, games, lessons, v1)
   Scene (world units, y up), read left to right:
     01 inputs      - one bar per input per sport (height = share of that sport's games where the input is logged,
                      or the input's weight in Formula v1 once it exists)
     02 model line  - one node per sport
     03 results     - running win rate against the spread over time per sport, with its 95% range, against a 52.4% break-even plane
     04 Formula v1  - one version per sport plus the shared (pooled) version
     back row       - lessons being tested (height = progress to the 50 picks a lesson needs) */
window.pkMap = function (root, games, lessons, v1) {
  'use strict';
  const BE = 0.524;
  const C = { bg: '#f3f4f6', ink: '17,20,24', acc: '31,127,179', up: '35,134,74', dn: '201,59,49' };
  const SPORTS = [
    { id: 'NFL', name: 'NFL', z: -165, football: true },
    { id: 'NBA', name: 'NBA', z: -55 },
    { id: 'CFB', name: 'College football', z: 55, football: true },
    { id: 'CBB', name: 'College basketball', z: 165 }
  ];
  const INP = [
    ['rating', 'Rating line', ['rating_line'], 'The spread public rating systems imply on their own. Every forecast starts here.'],
    ['home', 'Home edge', ['home_edge'], 'Points of home advantage used for the game. Zero at a neutral site. Each sport gets its own value in Formula v1.'],
    ['open', 'Opening line', ['open_line_home'], 'Where the spread opened, from the home team’s view.'],
    ['close', 'Closing line', ['close_line_home'], 'Where the spread closed. Used to measure closing line value.'],
    ['mkt', 'Market consensus', ['mkt_prob_home'], 'DraftKings, FanDuel and Kalshi moneylines with the bookmaker margin removed. Added Nov 23.'],
    ['public', 'Public bets', ['public_bets_pct_home'], 'Share of spread bets on the home team.'],
    ['rest', 'Rest days', ['rest_home', 'rest_away'], 'Days since each team last played.'],
    ['b2b', 'Back-to-back', ['b2b_home', 'b2b_away'], 'Second night of a back-to-back, or a short week in football.'],
    ['crunch', 'Games in last 7', ['games_last7_home', 'games_last7_away'], 'Schedule crunch that a back-to-back flag misses. Added Nov 23.'],
    ['travel', 'Travel', ['travel_tz'], 'Time zones the road team crossed.'],
    ['alt', 'Altitude', ['altitude_home'], 'Home venue at 4,000+ ft. Added Nov 23.'],
    ['out', 'Key players out', ['key_out_home', 'key_out_away'], 'Key players missing per the latest injury report.'],
    ['qb', 'QB change', ['qb_change'], 'Football only: a team starting a different quarterback than usual.', 'football'],
    ['form', 'Last-5 margin', ['last5_margin_home', 'last5_margin_away'], 'Average scoring margin over the last five games. Added Nov 17.'],
    ['streak', 'Streak', ['streak_home', 'streak_away'], 'Current win or loss streak. Added Nov 17.'],
    ['sos', 'Schedule strength', ['sos_rank_home', 'sos_rank_away'], 'Strength-of-schedule rank from the rating source.'],
    ['wx', 'Weather', ['temp_f', 'wind_mph'], 'Outdoor football only: kickoff temperature and wind. Added Nov 17.', 'football'],
    ['epa', 'Net EPA', ['epa_net_home', 'epa_net_away'], 'College football only: opponent-adjusted net EPA per play from HASHMARK, logged for the record. Added Nov 24.', 'CFB']
  ];
  const X0 = -600, DX = 32, BW = 14, BD = 36, HMAX = 170;          // 01 inputs
  const JX = 0, JY = 70;                                            // 02 model line
  const PX0 = 70, PX1 = 540, PH = 210, PLO = 0.30, PHI = 0.70;      // 03 results
  const LZ = -262, WALLZ = -305, FRONTZ = 238;                      // lessons row, back wall, front edge
  const V1Y = 330, V1PY = 430;                                      // 04 Formula v1
  const GX0 = -640, GX1 = 580, GZ0 = -305, GZ1 = 260;               // floor grid
  const HOME = { cx: -40, cy: 120, cz: 0 };

  const rgba = (c, a) => 'rgba(' + c + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const fmtD = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const pct = (x, d) => (x * 100).toFixed(d == null ? 1 : d) + '%';
  const has = (v) => v !== null && v !== undefined && v !== '';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function wilson(w, n) { if (!n) return [0, 0]; const z = 1.96, p = w / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [c - h, c + h]; }
  const isGraded = (g) => g.spread_result === 'W' || g.spread_result === 'L' || g.spread_result === 'P';
  const applies = (inp, s) => !inp[4] || (inp[4] === 'football' ? !!s.football : inp[4] === s.id);
  const FONT = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

  games = (games || []).filter((g) => g && g.date && g.league);
  lessons = (lessons || []).filter((l) => l && /^L\d+/.test(l.id || '') && !/^parlay/i.test(l.situation || ''));
  const days = [...new Set(games.map((g) => g.date))].sort();
  if (!days.length) { root.textContent = 'No data yet.'; return; }
  const dayIx = {}; days.forEach((d, i) => { dayIx[d] = i; });
  const tx = (d) => PX0 + (days.length > 1 ? dayIx[d] / (days.length - 1) : 0.5) * (PX1 - PX0);
  const py = (p) => clamp((p - PLO) / (PHI - PLO), 0, 1) * PH;

  // ---------- Formula v1 (optional) ----------
  const V1 = v1 && typeof v1 === 'object' ? v1 : null;
  function coefFor(list, inp) {
    let best = null;
    const stems = inp[2].map((k) => k.replace(/_(home|away)$/, ''));
    (list || []).forEach((i) => {
      const keys = [].concat(i.features || i.feature || []).map(String);
      const hit = keys.some((k) => stems.some((s) => k.indexOf(s) === 0)) || stems.some((s) => String(i.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').indexOf(s) >= 0);
      if (hit && isFinite(+i.coefficient)) best = (best || 0) + +i.coefficient;
    });
    return best;
  }

  // ---------- state ----------
  let asof = days[days.length - 1], sportF = null, metric = 'cov', S = null;
  const cells = [];
  SPORTS.forEach((s) => INP.forEach((inp, i) => cells.push({ s, inp, x: X0 + i * DX, z: s.z, h: 0, th: 0, na: !applies(inp, s) })));
  const lesBars = lessons.map((l, i) => ({ l, x: X0 + (lessons.length > 1 ? i * ((INP.length - 1) * DX) / (lessons.length - 1) : 0), z: LZ, h: 0, th: 0 }));

  function compute() {
    const G = games.filter((g) => g.date <= asof), gr = G.filter(isGraded), last = asof === days[days.length - 1];
    const st = { G, gr, sport: {} };
    SPORTS.forEach((s) => {
      const sg = G.filter((g) => g.league === s.id), F = sg.filter((g) => g.features && typeof g.features === 'object');
      const sgr = sg.filter(isGraded).sort((a, b) => (a.date < b.date ? -1 : 1));
      let w = 0, l = 0, p = 0; const pts = [], byDay = {};
      sgr.forEach((g) => { if (g.spread_result === 'W') w++; else if (g.spread_result === 'L') l++; else p++; byDay[g.date] = [w, l]; });
      Object.keys(byDay).sort().forEach((d) => { const [ww, ll] = byDay[d]; if (ww + ll >= 10) { const ci = wilson(ww, ww + ll); pts.push({ d, x: tx(d), p: ww / (ww + ll), lo: ci[0], hi: ci[1], n: ww + ll }); } });
      const off = sgr.filter((g) => g.official === true);
      st.sport[s.id] = { n: sg.length, F, w, l, p, pts, ow: off.filter((g) => g.spread_result === 'W').length, ol: off.filter((g) => g.spread_result === 'L').length };
    });
    let w = 0, l = 0; gr.forEach((g) => { if (g.spread_result === 'W') w++; else if (g.spread_result === 'L') l++; });
    const cl = gr.map((g) => g.clv).filter((c) => typeof c === 'number');
    const off = gr.filter((g) => g.official === true);
    Object.assign(st, { w, l, ci: wilson(w, w + l), clvAvg: cl.length ? cl.reduce((a, b) => a + b, 0) / cl.length : null,
      ow: off.filter((g) => g.spread_result === 'W').length, ol: off.filter((g) => g.spread_result === 'L').length });
    st.v1Live = !!V1 && (asof >= (V1.built || '9999') || G.some((g) => g.features && g.features.v1_side));
    let wmax = 0;
    cells.forEach((c) => {
      const F = st.sport[c.s.id].F;
      c.n = F.length; c.cov = F.filter((g) => c.inp[2].some((k) => has(g.features[k]))).length; c.w = null;
      if (st.v1Live) { const lg = V1.leagues && V1.leagues[c.s.id]; c.w = coefFor(lg && lg.inputs ? lg.inputs : V1.inputs, c.inp); if (c.w != null) wmax = Math.max(wmax, Math.abs(c.w)); }
    });
    cells.forEach((c) => { c.th = c.na ? 0 : metric === 'w' && st.v1Live ? (c.w ? Math.abs(c.w) / (wmax || 1) * HMAX : 0) : (c.n ? c.cov / c.n * HMAX : 0); });
    lesBars.forEach((b) => {
      const l = b.l; b.show = !l.added || l.added <= asof;
      const tag = gr.filter((g) => String(g.lessons_applied || '').split(',').map((x) => x.trim()).includes(l.id));
      let ww = tag.filter((g) => g.spread_result === 'W').length, ll = tag.filter((g) => g.spread_result === 'L').length, pp = tag.length - ww - ll;
      if (last) { ww = +l.wins || 0; ll = +l.losses || 0; pp = +l.pushes || 0; }
      b.w = ww; b.lo = ll; b.p = pp; b.status = last ? l.status || 'Testing' : 'Testing'; b.prog = Math.min(1, (ww + ll) / 50); b.th = b.show ? Math.max(4, b.prog * HMAX * 0.8) : 0;
    });
    S = st;
  }

  // ---------- DOM ----------
  root.textContent = ''; root.classList.add('pkm');
  const mkBtn = (t, cls) => { const b = el('button', 'pkm-btn' + (cls ? ' ' + cls : ''), t); b.type = 'button'; return b; };
  const stageEl = el('div', 'pkm-stage'); const cv = document.createElement('canvas'); stageEl.append(cv);
  const hudTL = el('div', 'pkm-tl');
  const ttl = el('div', 'pkm-title', 'PICKS MODEL · ARCHITECTURE'); const sub = el('div', 'pkm-sub'); const cap = el('div', 'pkm-cap');
  const chips = el('div', 'pkm-chips');
  const chipEls = [[null, 'ALL']].concat(SPORTS.map((s) => [s.id, s.id])).map(([id, t]) => { const b = mkBtn(t); b.onclick = () => focusSport(id); chips.append(b); b._id = id; return b; });
  hudTL.append(ttl, sub, chips, cap);
  const hudTR = el('div', 'pkm-tr');
  const fsB = mkBtn('⤢ FULL SCREEN'); const zin = mkBtn('+'), zout = mkBtn('−'); zin.setAttribute('aria-label', 'Zoom in'); zout.setAttribute('aria-label', 'Zoom out');
  hudTR.append(fsB, zout, zin);
  const readout = el('div', 'pkm-read');
  const hint = el('div', 'pkm-hint');
  stageEl.append(hudTL, hudTR, readout, hint);
  const bar = el('div', 'pkm-bar');
  const presets = el('div', 'pkm-row'); const pBtns = {};
  [['iso', 'ANGLED'], ['front', 'FRONT'], ['top', 'TOP'], ['side', 'SIDE']].forEach(([k, t]) => { const b = mkBtn(t); b.onclick = () => goPreset(k); pBtns[k] = b; presets.append(b); });
  const autoB = mkBtn('AUTO-ROTATE'); presets.append(autoB);
  const metricRow = el('div', 'pkm-row'); const mCov = mkBtn('BARS: DATA LOGGED', 'on'), mW = mkBtn('BARS: V1 WEIGHT'); metricRow.append(mCov, mW);
  const timeRow = el('div', 'pkm-row pkm-time'); const playB = mkBtn('▶ REPLAY'); const slider = el('input'); slider.type = 'range'; slider.min = 0; slider.max = days.length - 1; slider.value = days.length - 1; slider.setAttribute('aria-label', 'Show the model as of this date'); const dLab = el('span', 'pkm-date'); timeRow.append(playB, slider, dLab);
  bar.append(presets, metricRow, timeRow);
  const strip = el('div', 'pkm-strip');
  const key = el('div', 'pkm-key');
  [['bar', 'Bars: share of each sport’s games where the input is logged (or its Formula v1 weight)'], ['line', 'Line: running win rate against the spread, from 10 games on (pick a sport or hover a line to see its 95% range)'], ['plane', 'Flat plane: 52.4% break-even'], ['les', 'Back row: lessons, by progress toward the 50 picks they need'], ['v1', 'Diamonds up top: Formula v1, one per sport plus a shared version (dashed until built Dec 31)']]
    .forEach(([k, t]) => { const s = el('span'); s.append(el('i', 'k-' + k), t); key.append(s); });
  root.append(stageEl, bar, strip, key);
  const ctx = cv.getContext('2d');

  // ---------- camera ----------
  const PRE = { iso: [-0.5, 0.42, 1], front: [0, 0.08, 1.08], top: [0, 1.5, 1.05], side: [-1.5708, 0.12, 1.08] };
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cam = { yaw: PRE.iso[0], pitch: PRE.iso[1], zoom: 1, cx: HOME.cx, cy: HOME.cy, cz: HOME.cz, ox: 0, oy: 0 };
  let tgt = null, auto = false, baseYaw = cam.yaw, autoT = 0, K0 = 1, FOX = 0, FOY = 0, W = 0, H = 0, full = false, t0 = performance.now(), dragging = false, moved = 0, lx = 0, ly = 0, hover = null, sel = null, focused = false;
  const small = () => W < 700;
  function setAuto(v) { if (v && !auto) { baseYaw = cam.yaw; autoT = 0; } auto = v; autoB.classList.toggle('on', v); }
  function nearYaw(y) { while (y - cam.yaw > Math.PI) y -= 2 * Math.PI; while (cam.yaw - y > Math.PI) y += 2 * Math.PI; return y; }
  function goPreset(k) { const p = PRE[k]; focused = false; tgt = { yaw: nearYaw(p[0]), pitch: p[1], zoom: p[2], cx: HOME.cx, cy: HOME.cy, cz: HOME.cz, ox: FOX, oy: FOY }; setAuto(false); Object.values(pBtns).forEach((b) => b.classList.remove('on')); pBtns[k].classList.add('on'); }
  function focusSport(id) {
    sportF = id; chipEls.forEach((x) => x.classList.toggle('on', x._id === id));
    if (!id) goPreset('iso');
    else { const s = SPORTS.find((x) => x.id === id); focused = true; setAuto(false); Object.values(pBtns).forEach((b) => b.classList.remove('on')); tgt = { yaw: nearYaw(-0.3), pitch: 0.3, zoom: small() ? 1.6 : 1.3, cx: -30, cy: 95, cz: s.z, ox: W * 0.5, oy: H * (small() ? 0.64 : 0.68) }; }
    sel = null; hover = null; renderRead(); renderCap();
  }
  function size() {
    const r = stageEl.getBoundingClientRect(); W = Math.max(300, r.width);
    if (full) H = Math.max(320, window.innerHeight - bar.offsetHeight - strip.offsetHeight);
    else H = small() ? Math.round(clamp(W * 0.78, 300, 500)) : Math.round(clamp(Math.min(W * 0.6, window.innerHeight * 0.8), 480, 780));
    const d = window.devicePixelRatio || 1; cv.width = W * d; cv.height = H * d; cv.style.height = H + 'px'; ctx.setTransform(d, 0, 0, d, 0, 0);
    fit();
    if (focused && sportF) { cam.ox = W * 0.5; cam.oy = H * (small() ? 0.64 : 0.68); } else { cam.ox = FOX; cam.oy = FOY; }
    if (tgt && !focused) { tgt.ox = FOX; tgt.oy = FOY; }
  }
  function fit() {
    const y0 = PRE.iso[0], p0 = PRE.iso[1], c1 = Math.cos(y0), s1 = Math.sin(y0), c2 = Math.cos(p0), s2 = Math.sin(p0);
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    [X0 - 70, PX1 + 40].forEach((x) => [WALLZ, FRONTZ].forEach((z) => [0, PH + 30, V1PY + 20].forEach((y) => { const xx = x - HOME.cx, yy = y - HOME.cy, zz = z - HOME.cz, x1 = xx * c1 - zz * s1, z1 = xx * s1 + zz * c1, y2 = yy * c2 - z1 * s2; a = Math.min(a, x1); b = Math.max(b, x1); c = Math.min(c, y2); d = Math.max(d, y2); })));
    const sm = small(), padL = sm ? 52 : 100, padR = sm ? 26 : 70, padT = sm ? 20 : 150, padB = sm ? 30 : 140;
    K0 = Math.min((W - padL - padR) / (b - a), (H - padT - padB) / (d - c)) * (sm ? 1.12 : 1.22);
    FOX = padL + (W - padL - padR) / 2 - ((a + b) / 2) * K0; FOY = padT + (H - padT - padB) / 2 + ((c + d) / 2) * K0;
  }
  let ca = 1, sa = 0, cb = 1, sb = 0, K = 1;
  function setCam() { ca = Math.cos(cam.yaw); sa = Math.sin(cam.yaw); cb = Math.cos(cam.pitch); sb = Math.sin(cam.pitch); K = cam.zoom * K0; }
  function P(x, y, z) { x -= cam.cx; y -= cam.cy; z -= cam.cz; const x1 = x * ca - z * sa, z1 = x * sa + z * ca; const y2 = y * cb - z1 * sb, z2 = y * sb + z1 * cb; const D = 2600, k = D / (D - z2) * K; return [cam.ox + x1 * k, cam.oy - y2 * k, z2, k]; }

  // ---------- drawing helpers ----------
  function seg(a, b, c, al, w, dash) { const p = P(a[0], a[1], a[2]), q = P(b[0], b[1], b[2]); ctx.strokeStyle = rgba(c, al); ctx.lineWidth = w || 1; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
  function poly(pts, fill, stroke, lw) { ctx.beginPath(); pts.forEach((v, i) => { const p = P(v[0], v[1], v[2]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.setLineDash([]); ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); } }
  function txt(s, x, y, z, o) {
    o = o || {}; const p = P(x, y, z);
    ctx.font = (o.w || 500) + ' ' + (o.size || 11) + 'px ' + FONT; ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'middle';
    const X = p[0] + (o.dx || 0), Y = p[1] + (o.dy || 0);
    ctx.save(); ctx.translate(X, Y); if (o.rot) ctx.rotate(o.rot);
    if (o.halo !== false) { ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(243,244,246,.92)'; ctx.strokeText(s, 0, 0); }
    ctx.fillStyle = rgba(o.c || C.ink, o.a == null ? 0.7 : o.a); ctx.fillText(s, 0, 0); ctx.restore();
    return p;
  }
  function box(x, z, w, d, h, edgeA, faceA, c) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    if (h < 0.5) { poly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], null, rgba(c, edgeA * 0.5), 1); return; }
    poly([[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]], rgba(c, faceA * 0.8));
    poly([[x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0]], rgba(c, faceA * 1.4));
    poly([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], rgba(c, faceA * 0.4), rgba(c, Math.min(1, edgeA * 1.15)), 1);
    ctx.strokeStyle = rgba(c, edgeA); ctx.lineWidth = 1; ctx.setLineDash([]); ctx.beginPath();
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([a, b]) => { const p = P(a, 0, b), q = P(a, h, b); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); });
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([a, b]) => P(a, 0, b)).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
  }
  function diamond(x, y, z, r, c, a, hollow) { const p = P(x, y, z), rr = r * p[3] * 1.6 + 2.5; ctx.beginPath(); ctx.moveTo(p[0], p[1] - rr); ctx.lineTo(p[0] + rr, p[1]); ctx.lineTo(p[0], p[1] + rr); ctx.lineTo(p[0] - rr, p[1]); ctx.closePath(); ctx.setLineDash(hollow ? [3, 2] : []); ctx.fillStyle = hollow ? C.bg : rgba(c, a); ctx.fill(); ctx.strokeStyle = rgba(c, Math.min(1, a + 0.15)); ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]); return [p[0], p[1], rr]; }

  // ---------- frame ----------
  const tok = {}; root._pkTok = tok; let picks = [];
  const laneA = (s) => (!sportF || sportF === s.id ? 1 : 0.14);
  function frame(now) {
    if (root._pkTok !== tok || !root.isConnected) return;
    const t = (now - t0) / 1000;
    if (tgt) { let done = true; Object.keys(tgt).forEach((k) => { const d = tgt[k] - cam[k]; cam[k] += d * 0.1; if (Math.abs(d) > (k === 'ox' || k === 'oy' || k[0] === 'c' ? 0.5 : 0.002)) done = false; }); if (done) { Object.assign(cam, tgt); tgt = null; } }
    else if (auto && !dragging) { autoT += 1 / 60; cam.yaw = baseYaw + Math.sin(autoT * 0.16) * 0.34; }
    setCam();
    cells.forEach((c) => { c.h += (c.th - c.h) * 0.09; }); lesBars.forEach((b) => { b.h += (b.th - b.h) * 0.09; });
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    picks = [];
    const sm = small();
    for (let x = GX0; x <= GX1 + 0.1; x += 40) { const maj = Math.round(x) % 200 === 0; seg([x, 0, GZ0], [x, 0, GZ1], C.ink, maj ? 0.1 : 0.05); }
    for (let z = GZ0; z <= GZ1 + 0.1; z += 40) seg([GX0, 0, z], [GX1, 0, z], C.ink, 0.05);
    // 01 wall
    const wl = [X0 - 24, X0 + (INP.length - 1) * DX + 24];
    [0, 0.25, 0.5, 0.75, 1].forEach((f) => { const y = f * HMAX; seg([wl[0], y, WALLZ], [wl[1], y, WALLZ], C.ink, f === 0 ? 0.25 : 0.09); if (!sm || f % 0.5 === 0) txt(Math.round(f * 100) + '%', wl[0], y, WALLZ, { align: 'right', dx: -6, a: 0.55, size: 10 }); });
    seg([wl[0], 0, WALLZ], [wl[0], HMAX, WALLZ], C.ink, 0.3);
    txt('01  INPUTS', wl[0], HMAX + 30, WALLZ, { a: 0.95, size: sm ? 11 : 13, w: 600 });
    if (!sm) txt(metric === 'w' && S.v1Live ? 'FORMULA V1 WEIGHT, RELATIVE' : 'SHARE OF GAMES LOGGED', wl[0], HMAX + 14, WALLZ, { a: 0.55, size: 10 });
    // 03 wall
    for (let p = PLO; p <= PHI + 1e-6; p += 0.05) { const y = py(p), maj = Math.abs(p * 10 - Math.round(p * 10)) < 1e-6; seg([PX0, y, WALLZ], [PX1, y, WALLZ], C.ink, maj ? 0.1 : 0.045); if (maj && (!sm || Math.round(p * 100) % 20 === 10)) txt(Math.round(p * 100) + '%', PX0, y, WALLZ, { align: 'right', dx: -6, a: 0.55, size: 10 }); }
    seg([PX0, 0, WALLZ], [PX0, PH, WALLZ], C.ink, 0.3);
    txt('03  RESULTS', PX1, PH + 30, WALLZ, { align: 'right', a: 0.95, size: sm ? 11 : 13, w: 600 });
    if (!sm) txt('WIN RATE AGAINST THE SPREAD', PX1, PH + 14, WALLZ, { align: 'right', a: 0.55, size: 10 });
    // time axis
    [0, Math.floor((days.length - 1) / 2), days.length - 1].forEach((i) => { const x = tx(days[i]); seg([x, 0, FRONTZ - 8], [x, 0, FRONTZ + 4], C.ink, 0.4); txt(fmtD(days[i]).toUpperCase(), x, 0, FRONTZ + 18, { align: 'center', a: 0.6, size: 10 }); });
    if (asof !== days[days.length - 1]) { const ax = tx(asof); seg([ax, 0, GZ0], [ax, 0, FRONTZ], C.acc, 0.5, 1, [3, 4]); }
    // break-even plane
    const by = py(BE);
    poly([[PX0, by, WALLZ], [PX1, by, WALLZ], [PX1, by, FRONTZ - 10], [PX0, by, FRONTZ - 10]], rgba(C.ink, 0.035), rgba(C.ink, 0.35), 1);
    txt('BREAK-EVEN 52.4%', PX0, by, FRONTZ - 10, { dx: 6, dy: -10, a: 0.8, size: 10, w: 600 });
    // lanes
    SPORTS.forEach((s) => {
      const A = laneA(s), st = S.sport[s.id];
      seg([X0 - 26, 0, s.z], [PX1, 0, s.z], C.ink, 0.12 * A, 1, [2, 6]);
      const lp = txt(s.id, X0 - 40, 0, s.z, { align: 'right', a: 0.95 * A, size: sm ? 11 : 15, w: 600 });
      if (!sm) txt(st.n + ' GAMES', X0 - 40, 0, s.z, { align: 'right', a: 0.55 * A, size: 10, dy: 15 });
      picks.push({ kind: 'lane', o: s, x: lp[0] - 18, y: lp[1], r: 20 });
    });
    seg([X0 - 26, 0, LZ], [X0 + (INP.length - 1) * DX + 26, 0, LZ], C.ink, 0.12, 1, [2, 6]);
    if (!sm) txt('LESSONS', X0 - 40, 0, LZ, { align: 'right', a: 0.7, size: 11, w: 600 });
    // bars, far to near
    const items = [];
    cells.forEach((c) => items.push({ z: P(c.x, 0, c.z)[2], c }));
    lesBars.forEach((b) => { if (b.show) items.push({ z: P(b.x, 0, b.z)[2], b }); });
    items.sort((a, b) => a.z - b.z);
    const isHot = (o) => (sel && sel.o === o) || (hover && hover.o === o);
    items.forEach((it) => {
      if (it.c) {
        const c = it.c, A = laneA(c.s), hi = isHot(c);
        if (c.na) { const p = P(c.x, 0, c.z), r = 3.5 * p[3] + 1.5; ctx.strokeStyle = rgba(C.ink, 0.3 * A); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p[0] - r, p[1] - r); ctx.lineTo(p[0] + r, p[1] + r); ctx.moveTo(p[0] + r, p[1] - r); ctx.lineTo(p[0] - r, p[1] + r); ctx.stroke(); picks.push({ kind: 'cell', o: c, x: p[0], y: p[1], r: 10 }); return; }
        const col = hi ? C.acc : (metric === 'w' && S.v1Live && c.w != null && c.w < 0 ? C.dn : C.ink);
        box(c.x, c.z, BW, BD, c.h, (hi ? 1 : 0.62) * A, (hi ? 0.16 : 0.06) * A, col);
        const p = P(c.x, c.h, c.z); picks.push({ kind: 'cell', o: c, x: p[0], y: p[1], r: 11 });
      } else {
        const b = it.b, hi = isHot(b), col = hi ? C.acc : b.status === 'Keep' ? C.up : b.status === 'Dropped' ? C.dn : C.ink, f = sportF ? 0.4 : 1;
        box(b.x, b.z, 7, 16, b.h, (hi ? 1 : 0.5) * f, (hi ? 0.2 : 0.05) * f, col);
        const p = P(b.x, b.h, b.z); picks.push({ kind: 'les', o: b, x: p[0], y: p[1], r: 9 });
      }
    });
    // column labels
    INP.forEach((inp, i) => {
      const x = X0 + i * DX, on = (sel && sel.o && sel.o.inp === inp) || (hover && hover.o && hover.o.inp === inp);
      if (sm && !on) return;
      txt(inp[1].toUpperCase(), x, 0, FRONTZ, { align: 'right', rot: -0.62, a: on ? 1 : 0.62, size: 10.5, c: on ? C.acc : C.ink, w: on ? 600 : 500 });
    });
    // 02 model line, wiring, 03 ribbons
    SPORTS.forEach((s) => {
      const A = laneA(s), st = S.sport[s.id];
      cells.forEach((c) => { if (c.s !== s || c.na || c.h < 1) return; const hi = sel && sel.o === c; seg([c.x, c.h, c.z], [JX, JY, s.z], hi ? C.acc : C.ink, (hi ? 0.8 : 0.06) * A); });
      seg([JX, 0, s.z], [JX, JY, s.z], C.ink, 0.35 * A, 1, [2, 3]);
      const jd = diamond(JX, JY, s.z, 4.5, C.ink, 0.9 * A);
      picks.push({ kind: 'junc', o: s, x: jd[0], y: jd[1], r: jd[2] + 6 });
      const pts = st.pts;
      if (pts.length) {
        seg([JX, JY, s.z], [pts[0].x, py(pts[0].p), s.z], C.ink, 0.18 * A, 1, [2, 4]);
        const showBand = sportF === s.id || ((sel || hover) && (sel || hover).kind === 'perf' && (sel || hover).o === s);
        if (showBand) { ctx.beginPath(); pts.forEach((q, i) => { const p = P(q.x, py(q.hi), s.z); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); for (let i = pts.length - 1; i >= 0; i--) { const p = P(pts[i].x, py(pts[i].lo), s.z); ctx.lineTo(p[0], p[1]); } ctx.closePath(); ctx.fillStyle = rgba(C.acc, 0.1); ctx.fill(); ctx.strokeStyle = rgba(C.acc, 0.35); ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]); }
        ctx.beginPath(); pts.forEach((q, i) => { const p = P(q.x, py(q.p), s.z); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.strokeStyle = rgba(C.ink, 0.92 * A); ctx.lineWidth = 2; ctx.setLineDash([]); ctx.lineJoin = 'round'; ctx.stroke();
        const e = pts[pts.length - 1], ec = e.p >= BE ? C.up : C.dn, ep = P(e.x, py(e.p), s.z);
        seg([e.x, 0, s.z], [e.x, py(e.p), s.z], ec, 0.45 * A, 1, [2, 3]);
        ctx.beginPath(); ctx.arc(ep[0], ep[1], 5, 0, 7); ctx.fillStyle = rgba(ec, A); ctx.fill(); ctx.strokeStyle = C.bg; ctx.lineWidth = 2; ctx.stroke();
        if (!sm || sportF === s.id) txt(s.id + '  ' + pct(e.p) + '  N=' + e.n, e.x, py(e.p), s.z, { dx: 10, a: 0.95 * A, size: sm ? 10.5 : 12, w: 600 });
        picks.push({ kind: 'perf', o: s, x: ep[0], y: ep[1], r: 14 });
      } else {
        const p = txt('UNDER 10 GRADED', PX0 + 10, 0, s.z, { a: 0.5 * A, size: 10 }); picks.push({ kind: 'perf', o: s, x: p[0] + 40, y: p[1], r: 16 });
      }
    });
    if (!sm) txt('02  MODEL LINE', JX, JY + 26, sportF ? SPORTS.find((x) => x.id === sportF).z : SPORTS[0].z, { align: 'center', a: 0.95, size: 13, w: 600 });
    // 04 Formula v1
    const live = S.v1Live, dash = live ? null : [4, 4];
    SPORTS.forEach((s) => { const A = laneA(s); seg([JX, JY, s.z], [JX, V1Y, s.z], C.acc, (live ? 0.7 : 0.4) * A, 1, dash); seg([JX, V1Y, s.z], [JX, V1PY, 0], C.acc, (live ? 0.6 : 0.35) * A, 1, dash); const d = diamond(JX, V1Y, s.z, 5, C.acc, (live ? 0.95 : 0.85) * A, !live); if (!sm) txt('V1 · ' + s.id, JX, V1Y, s.z, { align: 'right', dx: -(d[2] + 6), a: 0.85 * A, size: 10, c: C.acc }); picks.push({ kind: 'v1', o: s, x: d[0], y: d[1], r: d[2] + 7 }); });
    const pulse = live || reduce ? 1 : 1 + 0.1 * Math.sin(t * 2.2);
    const dv = diamond(JX, V1PY, 0, 8 * pulse, C.acc, 1, !live);
    txt('04  FORMULA V1', JX, V1PY, 0, { align: 'right', dx: -(dv[2] + 10), dy: -7, a: 1, size: sm ? 11 : 13, w: 600, c: C.acc });
    if (!sm) txt(live ? 'LIVE · BUILT ' + fmtD(V1.built || asof).toUpperCase() : 'SHARED VERSION · BUILDS DEC 31', JX, V1PY, 0, { align: 'right', dx: -(dv[2] + 10), dy: 9, a: 0.65, size: 10 });
    picks.push({ kind: 'v1p', o: 'v1', x: dv[0], y: dv[1], r: dv[2] + 9 });
    const h = sel || hover;
    if (h) { ctx.strokeStyle = rgba(C.acc, 1); ctx.lineWidth = 1.5; ctx.setLineDash([]); const r = 10; ctx.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { ctx.moveTo(h.x + a * r, h.y + b * (r - 4)); ctx.lineTo(h.x + a * r, h.y + b * r); ctx.lineTo(h.x + a * (r - 4), h.y + b * r); }); ctx.stroke(); }
    triad();
    requestAnimationFrame(frame);
  }
  function triad() {
    const ox = 34, oy = H - 30, L = 16;
    [[1, 0, 0, 'X'], [0, 1, 0, 'Y'], [0, 0, 1, 'Z']].forEach(([x, y, z, n]) => { const x1 = x * ca - z * sa, z1 = x * sa + z * ca, y2 = y * cb - z1 * sb; ctx.strokeStyle = rgba(C.ink, 0.55); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + x1 * L, oy - y2 * L); ctx.stroke(); ctx.font = '500 9px ' + FONT; ctx.fillStyle = rgba(C.ink, 0.55); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n, ox + x1 * (L + 8), oy - y2 * (L + 8)); });
  }

  // ---------- HUD text ----------
  const BUILD = Date.parse('2026-12-31T08:30:00Z');
  function tminus() { const ms = BUILD - Date.now(); if (ms <= 0) return 'BUILDING'; const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60; return 'T−' + d + 'D ' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); }
  let tmEl = null;
  function cell(k, v, cls) { const c = el('div', 'pkm-cell'); c.append(el('span', null, k), el('b', cls || null, v)); return c; }
  function renderStrip() {
    strip.textContent = ''; const n = S.w + S.l;
    strip.append(cell('GAMES LOGGED', String(S.G.length)), cell('GRADED', String(S.gr.length)),
      cell('WIN RATE ATS', n ? pct(S.w / n) : '—', n ? (S.w / n >= BE ? 'up' : 'dn') : null),
      cell('95% RANGE', n ? pct(S.ci[0], 0) + '–' + pct(S.ci[1], 0) : '—'),
      cell('OFFICIAL PLAYS', S.ow + '–' + S.ol),
      cell('AVG CLV', S.clvAvg == null ? '—' : (S.clvAvg >= 0 ? '+' : '') + S.clvAvg.toFixed(2) + ' PTS'),
      cell('LESSONS', lesBars.filter((b) => b.show).length + ' · ' + lesBars.filter((b) => b.show && b.status === 'Keep').length + ' KEPT'));
    const c = cell('FORMULA V1', S.v1Live ? 'LIVE' : tminus()); tmEl = c.lastChild; strip.append(c);
  }
  const ticker = setInterval(() => { if (!root.isConnected || root._pkTok !== tok) { clearInterval(ticker); return; } if (tmEl && !S.v1Live) tmEl.textContent = tminus(); }, 1000);
  function rr(k, v) { const p = el('div', 'pkm-rr'); p.append(el('span', null, k), el('b', null, v)); return p; }
  function renderRead() {
    const h = sel || hover; readout.textContent = ''; readout.classList.toggle('on', !!h); hint.classList.toggle('off', !!h);
    if (!h) return;
    const o = h.o;
    if (h.kind === 'cell') {
      readout.append(el('div', 'pkm-rh', o.s.id + ' · INPUT'), el('div', 'pkm-rt', o.inp[1]));
      if (o.na) { readout.append(el('p', null, 'Doesn’t apply to ' + o.s.name + '.')); return; }
      readout.append(rr('LOGGED', o.cov + ' OF ' + o.n + ' GAMES'), rr('SHARE', o.n ? pct(o.cov / o.n, 0) : '—'));
      if (S.v1Live) readout.append(rr('V1 WEIGHT', o.w == null ? 'NOT USED' : (o.w >= 0 ? '+' : '') + o.w.toFixed(3)));
      readout.append(el('p', null, o.inp[3]));
    } else if (h.kind === 'les') {
      const b = o, k = b.w + b.lo;
      readout.append(el('div', 'pkm-rh', 'LESSON · ' + b.l.id), el('div', 'pkm-rt', b.l.situation || 'Lesson'), rr('STATUS', String(b.status).toUpperCase()), rr('RECORD', b.w + '–' + b.lo + (b.p ? '–' + b.p : '') + (k ? ' (' + pct(b.w / k, 0) + ')' : '')), rr('PROGRESS', k + ' OF 50 PICKS'), el('p', null, b.l.lesson || ''));
    } else if (h.kind === 'junc' || h.kind === 'lane') {
      const st = S.sport[o.id], k = st.w + st.l;
      readout.append(el('div', 'pkm-rh', o.id + ' · MODEL LINE'), el('div', 'pkm-rt', o.name), rr('GAMES', String(st.n)), rr('WITH FULL INPUTS', String(st.F.length)), rr('AGAINST THE SPREAD', k ? st.w + '–' + st.l + (st.p ? '–' + st.p : '') + ' (' + pct(st.w / k) + ')' : '—'), rr('OFFICIAL PLAYS', st.ow + '–' + st.ol), el('p', null, 'The rating baseline adjusted for this sport’s game context. Each sport is modeled on its own.'));
    } else if (h.kind === 'perf') {
      const st = S.sport[o.id], k = st.w + st.l, ci = wilson(st.w, k);
      readout.append(el('div', 'pkm-rh', o.id + ' · RESULTS'), el('div', 'pkm-rt', 'Against the spread'), rr('RECORD', st.w + '–' + st.l + (st.p ? '–' + st.p : '')), rr('WIN RATE', k ? pct(st.w / k) : '—'), rr('95% RANGE', k ? pct(ci[0], 0) + '–' + pct(ci[1], 0) : '—'), rr('VS 52.4% BREAK-EVEN', !k ? '—' : ci[0] > BE ? 'ABOVE' : ci[1] < BE ? 'BELOW' : 'TOO CLOSE TO CALL'));
    } else if (h.kind === 'v1' || h.kind === 'v1p') {
      const sp = h.kind === 'v1' ? o : null;
      readout.append(el('div', 'pkm-rh', 'FORMULA V1' + (sp ? ' · ' + sp.id : '')), el('div', 'pkm-rt', sp ? sp.name + ' version' : 'Shared version'));
      if (S.v1Live) {
        const lg = sp && V1.leagues ? V1.leagues[sp.id] : null, list = lg && lg.inputs ? lg.inputs : V1.inputs || [];
        if (lg && lg.home_edge != null) readout.append(rr('HOME EDGE', (+lg.home_edge >= 0 ? '+' : '') + (+lg.home_edge).toFixed(2) + ' PTS'));
        list.slice(0, 8).forEach((i) => readout.append(rr(String(i.name || [].concat(i.features || []).join(', ')).toUpperCase().slice(0, 24), (+i.coefficient >= 0 ? '+' : '') + (+i.coefficient).toFixed(3))));
      } else {
        readout.append(rr('STATUS', 'NOT BUILT YET'), rr('BUILD', tminus()), el('p', null, sp ? 'Builds Dec 31 with its own home edge and its own weight for every input. Sports with fewer games lean on the shared version until they have enough data.' : 'The shared version the four sport versions are pulled toward when their own data is thin. Built Dec 31, then run unchanged on new games.'));
      }
    }
  }
  function renderCap() {
    if (sportF) {
      const s = SPORTS.find((x) => x.id === sportF), st = S.sport[sportF], k = st.w + st.l;
      cap.textContent = s.name + ': ' + st.n + ' games. Bars show how much of each input is logged for ' + s.id + ' games. The line shows ' + s.id + '’s running win rate against the spread' + (k ? ' (' + pct(st.w / k) + ' over ' + k + ' decided games)' : '') + '.';
    } else cap.textContent = 'Read it left to right: 01 the inputs logged for each sport, 02 each sport’s model line, 03 results against the spread, 04 Formula v1 on Dec 31.';
    hint.textContent = small() ? 'Tap anything for details · drag sideways to rotate' : 'Hover anything for details · swipe or drag to rotate and tilt · pinch to zoom';
  }
  function refresh() {
    compute();
    sub.textContent = (S.v1Live ? 'PHASE 2 · FORMULA V1 LIVE' : 'PHASE 1 · DATA COLLECTION') + ' · ' + (asof === days[days.length - 1] ? 'DATA THROUGH ' : 'REPLAY · AS OF ') + fmtD(asof).toUpperCase();
    dLab.textContent = fmtD(asof).toUpperCase();
    mW.disabled = !S.v1Live; mW.title = S.v1Live ? '' : 'Available once Formula v1 is built';
    renderStrip(); renderRead(); renderCap();
  }

  // ---------- input ----------
  const pos = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  function pickAt(x, y) { let best = null, bd = 1e9; picks.forEach((p) => { const sp = p.o && (p.o.s || (SPORTS.includes(p.o) ? p.o : null)); if (sportF && sp && sp.id !== sportF) return; const d = Math.hypot(p.x - x, p.y - y); if (d < p.r && d < bd) { bd = d; best = p; } }); return best; }
  function stopCam() { tgt = null; setAuto(false); Object.values(pBtns).forEach((b) => b.classList.remove('on')); }
  cv.addEventListener('pointerdown', (ev) => { dragging = true; moved = 0; [lx, ly] = pos(ev); try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } });
  cv.addEventListener('pointermove', (ev) => {
    const [x, y] = pos(ev);
    if (dragging) { const dx = x - lx, dy = y - ly; moved += Math.abs(dx) + Math.abs(dy); if (moved > 4) { stopCam(); cam.yaw += dx * 0.006; cam.pitch = clamp(cam.pitch + dy * 0.004, -0.05, 1.52); } lx = x; ly = y; return; }
    if (ev.pointerType === 'mouse') { const p = pickAt(x, y); if ((p && p.o) !== (hover && hover.o)) { hover = p; renderRead(); } cv.style.cursor = p ? 'pointer' : 'grab'; }
  });
  cv.addEventListener('pointerup', (ev) => { dragging = false; if (moved > 4) return; const [x, y] = pos(ev); const p = pickAt(x, y); sel = p && (!sel || sel.o !== p.o) ? p : null; renderRead(); });
  cv.addEventListener('pointercancel', () => { dragging = false; });
  cv.addEventListener('pointerleave', () => { if (hover) { hover = null; renderRead(); } });
  // Trackpad and mouse wheel over the map. A pinch (sent as ctrl+wheel) always zooms and a sideways swipe always rotates,
  // so the browser never swipes back to another page. Up/down swipes scroll the page until the whole map is on screen
  // (stopping exactly there), and from then on they tilt the model. Move the cursor off the map to scroll the page again.
  // Phones send touch events instead, so on a phone the page still scrolls normally and a sideways drag rotates.
  stageEl.addEventListener('wheel', (ev) => {
    const k = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? window.innerHeight : 1, dx = ev.deltaX * k, dy = ev.deltaY * k;
    if (ev.ctrlKey || ev.metaKey) { ev.preventDefault(); stopCam(); cam.zoom = clamp(cam.zoom * Math.exp(-dy * 0.01), 0.6, 3); return; }
    if (Math.abs(dx) > Math.abs(dy)) { ev.preventDefault(); stopCam(); cam.yaw -= dx * 0.0045; return; }
    if (!full) {
      const r = stageEl.getBoundingClientRect(), vh = window.innerHeight;
      if (r.height <= vh) {
        if (dy > 0 && r.bottom > vh + 1) { ev.preventDefault(); window.scrollBy(0, Math.min(dy, r.bottom - vh)); return; }
        if (dy < 0 && r.top < -1) { ev.preventDefault(); window.scrollBy(0, Math.max(dy, r.top)); return; }
      } else if ((dy > 0 && r.bottom > vh + 1) || (dy < 0 && r.top < -1)) return;
    }
    ev.preventDefault(); stopCam();
    cam.pitch = clamp(cam.pitch - dy * 0.003, -0.05, 1.52);
  }, { passive: false });
  cv.style.touchAction = 'pan-y'; cv.style.cursor = 'grab';
  zin.onclick = () => { tgt = Object.assign({}, cam, tgt || {}, { zoom: clamp((tgt ? tgt.zoom : cam.zoom) * 1.25, 0.6, 3) }); setAuto(false); };
  zout.onclick = () => { tgt = Object.assign({}, cam, tgt || {}, { zoom: clamp((tgt ? tgt.zoom : cam.zoom) / 1.25, 0.6, 3) }); setAuto(false); };
  autoB.onclick = () => { tgt = null; setAuto(!auto); };
  mCov.onclick = () => { metric = 'cov'; mCov.classList.add('on'); mW.classList.remove('on'); refresh(); };
  mW.onclick = () => { if (!S.v1Live) return; metric = 'w'; mW.classList.add('on'); mCov.classList.remove('on'); refresh(); };
  slider.oninput = () => { asof = days[+slider.value]; refresh(); };
  let timer = null;
  playB.onclick = () => { if (timer) { clearInterval(timer); timer = null; playB.textContent = '▶ REPLAY'; return; } let i = 0; playB.textContent = '■ STOP'; timer = setInterval(() => { slider.value = i; asof = days[i]; refresh(); if (++i >= days.length) { clearInterval(timer); timer = null; playB.textContent = '▶ REPLAY'; } }, 420); };
  // full screen: the real Fullscreen API where available, otherwise a fixed overlay
  function setFull(v) { full = v; root.classList.toggle('pkm-full', v); fsB.textContent = v ? '✕ EXIT FULL SCREEN' : '⤢ FULL SCREEN'; document.documentElement.classList.toggle('pkm-lock', v && !document.fullscreenElement); requestAnimationFrame(size); }
  fsB.onclick = () => {
    if (full) { if (document.fullscreenElement) document.exitFullscreen(); else setFull(false); return; }
    if (root.requestFullscreen) root.requestFullscreen().then(() => setFull(true)).catch(() => setFull(true)); else setFull(true);
  };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && full) setFull(false); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && full && !document.fullscreenElement) setFull(false); });
  if (window.ResizeObserver) new ResizeObserver(() => size()).observe(stageEl); else window.addEventListener('resize', size);
  window.addEventListener('resize', () => { if (full) size(); });
  pBtns.iso.classList.add('on'); chipEls[0].classList.add('on');
  size(); cam.ox = FOX; cam.oy = FOY; refresh(); requestAnimationFrame(frame);
};
