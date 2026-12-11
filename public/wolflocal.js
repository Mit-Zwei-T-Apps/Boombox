/* Local Werewolf bookkeeping: the phone is the moderator's notebook, so nobody has to remember who was chosen. */
window.TPWolf = (function () {
  'use strict';
  var NIGHT = ['cupid', 'guardian', 'wolves', 'seer', 'witch'];

  function create(assign, cfg) {
    var W = {
      players: assign.map(function (a) { return { name: a.name, role: a.role, alive: true, idiotOut: false, bot: !!a.bot }; }),
      cfg: cfg, night: 1, phase: 'night', step: null, lovers: null, potions: { heal: true, poison: true }, lastGuard: null,
      elderHit: false, powersOff: false, idiotShown: {}, hunterQ: [], log: [], act: {}, announce: [], winner: null, seer: null, after: null, last: null
    };
    startNight(W);
    return W;
  }
  function alive(W) { var o = []; W.players.forEach(function (p, i) { if (p.alive) o.push(i); }); return o; }
  function actors(W, step) {
    var role = { cupid: 'cupid', guardian: 'guardian', wolves: 'werewolf', seer: 'seer', witch: 'witch' }[step];
    if (W.powersOff && step !== 'wolves') return [];
    return alive(W).filter(function (i) { return W.players[i].role === role; });
  }
  function configured(W, s) {
    if (s === 'wolves') return true;
    if (s === 'cupid') return !!W.cfg.on.cupid && W.night === 1;
    return !!W.cfg.on[s];
  }
  function nextStep(W, cur) {
    var i = cur ? NIGHT.indexOf(cur) + 1 : 0;
    for (; i < NIGHT.length; i++) if (configured(W, NIGHT[i])) return NIGHT[i];
    return null;
  }
  function startNight(W) {
    W.phase = 'night'; W.act = { protect: null, victim: null, healed: false, poison: null }; W.seer = null; W.announce = [];
    W.step = nextStep(W, null);
    if (!W.step) resolveNight(W);
  }
  // data: { targets:[idx], heal:bool } for the current step
  function submit(W, data) {
    var s = W.step; data = data || {};
    var t = data.targets || [];
    if (s === 'cupid' && t.length === 2) W.lovers = [t[0], t[1]];
    if (s === 'guardian' && t.length === 1) { W.act.protect = t[0]; W.lastGuard = t[0]; }
    if (s === 'wolves' && t.length === 1) W.act.victim = t[0];
    if (s === 'seer' && t.length === 1) W.seer = { id: t[0], wolf: W.players[t[0]].role === 'werewolf' };
    if (s === 'witch') {
      if (data.heal && W.potions.heal && W.act.victim !== null) { W.act.healed = true; W.potions.heal = false; }
      if (t.length === 1 && W.potions.poison) { W.act.poison = t[0]; W.potions.poison = false; }
    }
    var nxt = nextStep(W, s);
    if (nxt) { W.step = nxt; W.seer = null; } else resolveNight(W);
  }
  function kill(W, i, cause, out) {
    var p = W.players[i]; if (!p.alive) return;
    p.alive = false; out.push(i);
    W.log.push({ k: cause === 'vote' ? 'elim' : 'died', n: W.night, id: i });
    if (p.role === 'hunter' && !W.powersOff) W.hunterQ.push(i);
    if (W.lovers && W.lovers.indexOf(i) !== -1) kill(W, W.lovers[0] === i ? W.lovers[1] : W.lovers[0], 'lover', out);
  }
  function win(W) {
    var al = alive(W), w = al.filter(function (i) { return W.players[i].role === 'werewolf'; }).length, o = al.length - w;
    if (W.lovers && al.length === 2 && al.indexOf(W.lovers[0]) !== -1 && al.indexOf(W.lovers[1]) !== -1 && w === 1) { W.winner = 'lovers'; return true; } /* a mixed couple wins when only they are left */
    if (w === 0) { W.winner = 'village'; return true; }
    if (w >= o) { W.winner = 'wolves'; return true; }
    return false;
  }
  function resolveNight(W) {
    var out = [], a = W.act;
    if (a.victim !== null && !a.healed && a.victim !== a.protect) {
      if (W.players[a.victim].role === 'elder' && !W.elderHit) W.elderHit = true; else kill(W, a.victim, 'night', out);
    }
    if (a.poison !== null) kill(W, a.poison, 'night', out);
    W.announce = out; W.step = null; W.phase = 'dawn';
  }
  function leaveDawn(W) {
    if (win(W)) { W.phase = 'end'; return; }
    if (W.hunterQ.length) { W.phase = 'hunter'; W.after = 'vote'; } else W.phase = 'vote';
  }
  function shoot(W, i) {
    var out = [];
    W.hunterQ.shift();
    if (i !== null && W.players[i].alive) kill(W, i, 'hunter', out);
    W.announce = out;
    if (win(W)) { W.phase = 'end'; return; }
    if (W.hunterQ.length) return;
    if (W.after === 'vote') W.phase = 'vote'; else nextNight(W);
  }
  // i = index of the voted-out player or null for a tie
  function vote(W, i) {
    W.last = { kind: 'tie', id: null };
    if (i !== null) {
      var p = W.players[i];
      if (p.role === 'idiot' && !W.idiotShown[i]) { W.idiotShown[i] = true; p.idiotOut = true; W.last = { kind: 'idiot', id: i }; }
      else { var out = []; kill(W, i, 'vote', out); if (p.role === 'elder') W.powersOff = true; W.last = { kind: 'elim', id: i }; }
    }
    W.phase = 'voteResult';
  }
  function leaveVote(W) {
    if (win(W)) { W.phase = 'end'; return; }
    if (W.hunterQ.length) { W.phase = 'hunter'; W.after = 'night'; } else nextNight(W);
  }
  function nextNight(W) { W.night++; startNight(W); }
  /* ---- bots: computer players for solo play ---- */
  function rf() { var u = new Uint32Array(1); try { crypto.getRandomValues(u); } catch (e) { u[0] = Math.floor(Math.random() * 4294967295); } return u[0] / 4294967296; }
  function pickOf(a) { return a.length ? a[Math.floor(rf() * a.length)] : null; }
  function isBot(W, i) { return !!W.players[i].bot; }
  function humansAlive(W) { return alive(W).filter(function (i) { return !isBot(W, i); }); }
  function roleOf(step) { return { cupid: 'cupid', guardian: 'guardian', wolves: 'werewolf', seer: 'seer', witch: 'witch' }[step]; }
  /* true when nobody at the table plays this night role, so the step can run by itself */
  function stepIsBotOnly(W, step) {
    var r = roleOf(step);
    return !W.players.some(function (p) { return p.role === r && !p.bot; });
  }
  function botNight(W) {
    var s = W.step, al = alive(W), acts = actors(W, s), me = acts[0], t = [], heal = false, i, c;
    W.known = W.known || {}; W.checked = W.checked || {};
    if (!acts.length) { submit(W, {}); return; }
    if (s === 'cupid') { var a = al.slice(); t = []; while (t.length < 2 && a.length) t.push(a.splice(Math.floor(rf() * a.length), 1)[0]); }
    else if (s === 'guardian') { var g = al.filter(function (x) { return x !== W.lastGuard; }); t = [pickOf(g)]; }
    else if (s === 'wolves') {
      var pool = al.filter(function (x) { return W.players[x].role !== 'werewolf'; });
      var humans = pool.filter(function (x) { return !isBot(W, x); });
      t = [pickOf(humans.length && rf() < 0.6 ? humans : pool)];
    } else if (s === 'seer') {
      var o = al.filter(function (x) { return x !== me && !W.checked[x]; });
      var tg = pickOf(o); if (tg !== null) { W.checked[tg] = true; if (W.players[tg].role === 'werewolf') W.known[tg] = true; t = [tg]; }
    } else if (s === 'witch') {
      heal = W.potions.heal && W.act.victim !== null && rf() < 0.75;
      var kn = al.filter(function (x) { return W.known[x]; });
      if (W.potions.poison) {
        if (kn.length) t = [kn[0]];
        else if (W.night >= 3 && rf() < 0.2) t = [pickOf(al.filter(function (x) { return x !== me; }))];
      }
    }
    t = t.filter(function (x) { return x !== null && x !== undefined; });
    submit(W, { targets: t, heal: heal });
  }
  function botVote(W, voter) {
    var al = alive(W).filter(function (x) { return x !== voter; }), me = W.players[voter];
    W.known = W.known || {};
    if (me.role === 'werewolf') {
      var tg = al.filter(function (x) { return W.players[x].role !== 'werewolf'; });
      if (W.wolfPick === undefined || W.wolfPick === null || tg.indexOf(W.wolfPick) === -1) W.wolfPick = pickOf(tg);
      return rf() < 0.4 ? W.wolfPick : pickOf(tg); /* wolves don't always agree */
    }
    if (me.role === 'seer') { var k = al.filter(function (x) { return W.known[x]; }); if (k.length) return k[0]; }
    /* villagers have a faint hunch: wolves are a bit more likely to be suspected (difficulty hook) */
    var hunch = W.hunch || 2, w = [];
    al.forEach(function (x) { w.push(x); if (W.players[x].role === 'werewolf') for (var q = 1; q < hunch; q++) w.push(x); });
    return pickOf(w);
  }
  function botShoot(W) {
    var me = W.hunterQ[0], al = alive(W).filter(function (x) { return x !== me; }), k = al.filter(function (x) { return W.known && W.known[x]; });
    return k.length ? k[0] : pickOf(al);
  }
  return { create: create, botNight: botNight, botVote: botVote, botShoot: botShoot, stepIsBotOnly: stepIsBotOnly, humansAlive: humansAlive, isBot: isBot, alive: alive, actors: actors, submit: submit, leaveDawn: leaveDawn, shoot: shoot, vote: vote, leaveVote: leaveVote };
}());
