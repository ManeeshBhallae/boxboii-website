// ---------------------------------------------------------------------------
// Settings: change the links here.
// ---------------------------------------------------------------------------
const STORE_LINKS = {
  googlePlay: "https://play.google.com/store/apps/details?id=com.maneeshbhallae.boxboii",
  appStore: "https://apps.apple.com/app/id6846411912",
};

// Address of the web version of the game. Left empty, the Web button in the
// pop-up says "Coming soon" and cannot be pressed.
const WEB_URL = "";

// Address of the hosted privacy policy. Left empty, the footer link stays hidden.
const PRIVACY_URL = "https://maneeshbhallae.github.io/boxboii-privacy/";
// ---------------------------------------------------------------------------

(function () {
  "use strict";
  const D = document, W = window, H = D.documentElement;
  const FX = H.classList.contains("fx"); // scroll scenes on (off for "less motion")
  const $ = (id) => D.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /* ---- Store pop-up ---------------------------------------------------- */
  const dialog = $("stores");
  let opener = null;
  $("store-google").href = STORE_LINKS.googlePlay;
  $("store-apple").href = STORE_LINKS.appStore;
  $("plain-google").href = STORE_LINKS.googlePlay;
  $("plain-apple").href = STORE_LINKS.appStore;
  const webButton = $("store-web");
  if (WEB_URL) {
    webButton.href = WEB_URL;
  } else {
    webButton.removeAttribute("href");
    webButton.removeAttribute("target");
    webButton.setAttribute("role", "link");
    webButton.setAttribute("aria-disabled", "true");
    $("web-soon").hidden = false;
  }
  if (PRIVACY_URL) {
    $("privacy-link").href = PRIVACY_URL;
    $("privacy-link").hidden = false;
  }
  function closeStores() {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }
  D.querySelectorAll("[data-play]").forEach(function (button) {
    button.addEventListener("click", function () {
      opener = button;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    });
  });
  $("stores-close").addEventListener("click", closeStores);
  dialog.addEventListener("click", function (e) { if (e.target === dialog) closeStores(); });
  dialog.addEventListener("close", function () { if (opener) opener.focus(); });

  /* ---- Scenes: each gets its scroll progress, 0 to 1 --------------------- */
  const scenes = [];
  let vh = W.innerHeight, vw = W.innerWidth, ticking = false;
  function addScene(el, fn) { const s = { el: el, fn: fn, top: 0, len: 1, last: -1 }; scenes.push(s); return s; }
  function measure() {
    vh = W.innerHeight; vw = W.innerWidth;
    scenes.forEach(function (s) { s.top = s.el.getBoundingClientRect().top + W.scrollY; s.len = Math.max(1, s.el.offsetHeight - vh); s.last = -1; });
  }
  function frame() {
    ticking = false;
    const y = W.scrollY;
    scenes.forEach(function (s) {
      const p = clamp((y - s.top) / s.len, 0, 1);
      if (Math.abs(p - s.last) < 0.0004) return;
      s.last = p; s.fn(p);
    });
    $("top").classList.toggle("solid", y > 40);
  }
  function req() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }

  /* ---- The chamber: the game's own room, drawn from the game's sprites --- */
  // One unit of the game's world is 100 here. The game's view is 7.289 x 4.1 units and its
  // walls, 0.3 thick, sit on the screen edges; every size below is the game's own.
  const VW = 728.9, VH = 410, WALL = 30, TRACK = 7.5, LIGHT = 9;
  const GW = VW - 2 * WALL, GH = VH - 2 * WALL, BOX = 38, HALF = BOX / 2;
  const SIDES = ["top", "left", "right", "ground"];
  const TURN = { ground: 0, top: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
  const SKY_AT = [0, 0.33, 0.66, 0.9];
  const LEAD = 0.6;                         // guns start moving this long before a wave
  const DEPLOY = 0.3, WARM = 1.8, FIRE = 4; // beam: cannons out, thin warning line, firing
  const AIM = 0.7, WARN = 1.5, BLAST = 2.6; // plasma: guns slide, thin outline, firing
  const canvas = $("game"), ctx = canvas.getContext("2d"), arena = $("arena");
  const sky = $("sky");
  // The part of the falling sky that is on screen, in the room's units. When the room fills the
  // stage (`wide`) one sky lies behind all of it and shows through the room.
  const skyView = { x0: 0, y0: 0, x1: VW, y1: VH };
  let wide = false;

  const IMG = {}, artReady = [];
  let artTimer = 0;
  function art(name, file) {
    const im = new Image();
    im.onload = function () { im.ok = true; clearTimeout(artTimer); artTimer = setTimeout(function () { artReady.forEach(function (fn) { fn(); }); }, 30); };
    im.src = "media/" + file; IMG[name] = im;
  }
  art("hull", "hull.png"); art("track", "game/track.png"); art("plate", "game/plate.png"); art("cells", "game/cells.png");
  art("digits", "game/digits.png"); art("mount", "game/gun-mount.png"); art("barrel", "game/gun-barrel.png");
  art("mountP", "game/gun-mount-purple.png"); art("barrelP", "game/gun-barrel-purple.png");
  art("base", "game/cannon-base.png"); art("head", "game/cannon-head.png"); art("lens", "game/lens.png");
  art("eye", "game/eye.png");
  art("jump", "game/box-jump.png"); art("fall", "game/box-fall.png"); art("ground", "game/box-ground.png");
  
  const g = {
    step: -1, alt: 1, t: 0, starY: 0, lineY: 0, red: null, redPos: 0.5, redWait: 0, wallFlash: 0, flash: 0,
    tap: 0, manual: 0, wantGround: true, groundT: 0, tb: 1.5, aimed: false, tm: 1, tp: 0.8, emberT: 0, sparkT: 0,
    box: { x: GW / 2, y: GH - HALF, vx: 0, vy: 0, ground: true, inv: 0, face: "ground", sq: 0 },
    guns: {}, bolts: [], beam: null, plasma: null, rings: [], embers: [], sparks: [],
  };
  // One gun per wall, parked away from the middle of the floor, where the box starts.
  SIDES.forEach(function (s, i) {
    const at = (s === "top" || s === "ground" ? GW : GH) * [0.3, 0.5, 0.5, 0.72][i];
    g.guns[s] = { along: at, target: at, v: 0, tilt: 0, tiltTo: 0, kick: 0 };
  });

  // A point in a wall's own frame: x along the wall, y out of the wall into the room.
  function wallPoint(side, along, x, y) {
    if (side === "ground") return [along + x, GH - y];
    if (side === "top") return [along - x, y];
    if (side === "left") return [y, along + x];
    return [GW - y, along - x];
  }
  // The way a barrel points when it is turned by `tilt` from straight into the room, and back.
  function wallDir(side, tilt) {
    const s = Math.sin(tilt), c = Math.cos(tilt);
    return side === "ground" ? [s, -c] : side === "top" ? [-s, c] : side === "left" ? [c, s] : [-c, -s];
  }
  function wallTilt(side, dx, dy) {
    return side === "ground" ? Math.atan2(dx, -dy) : side === "top" ? Math.atan2(-dx, dy) : side === "left" ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
  }
  // Signed distance from a point to a line through (px, py) heading (ux, uy).
  function off(x, y, px, py, ux, uy) { return (x - px) * -uy + (y - py) * ux; }

  function pickRed() {
    const b = g.box;
    let sides = SIDES.filter(function (s) { return s !== g.red; });
    // Never the floor while the box is on it (or near it); and not too often.
    if (b.ground || g.wantGround || b.y > GH - 150 || g.step >= 3 || Math.random() < 0.65) sides = sides.filter(function (s) { return s !== "ground"; });
    g.red = sides[Math.floor(Math.random() * sides.length)];
    g.redPos = 0.2 + Math.random() * 0.6;
  }
  function setStep(n) {
    if (n === g.step) return;
    g.step = n; g.bolts = []; g.beam = null; g.plasma = null;
    g.tb = 1.4; g.aimed = false; g.tm = 0.8; g.tp = 0.6; g.groundT = 0; g.wantGround = n === 5 ? false : n === 0; g.turn = 0;
    if (n > 0 && !g.red) pickRed();
  }
  function touch(side) {
    if (g.step < 1 || side !== g.red || g.redWait > 0) return;
    g.wallFlash = 0.3; g.redWait = 0.3;
    pickRed();
  }
  // Something bounced off the box on the floor: it braces, and a ring pops out twice.
  function shield() { if (g.rings.length) return; g.rings.push({ t: 0 }, { t: -0.28 }); g.box.sq = 0.9; }
  function hit() { const b = g.box; if (b.inv <= 0 && !b.ground) { b.inv = 1.3; g.flash = 0.22; } }

  /* Bolts: a wave of four, one out of each wall's gun. */
  function aimWave(atBox) {
    const b = g.box, m = 40;
    SIDES.forEach(function (s) {
      const u = g.guns[s], len = s === "top" || s === "ground" ? GW : GH;
      let to = m + Math.random() * (len - 2 * m), tilt = !atBox && Math.random() < 0.3 ? (Math.random() - 0.5) * 0.8 : 0;
      if (atBox && s === "top") to = clamp(b.x + (Math.random() - 0.5) * 24, m, len - m);
      if (atBox && (s === "left" || s === "right")) {
        to = len - m - Math.random() * 40;
        const p = wallPoint(s, to, 0, 3); tilt = wallTilt(s, b.x - p[0], b.y - p[1]);
      }
      u.target = to; u.v = Math.abs(to - u.along) / LEAD; u.tiltTo = tilt;
    });
    g.aimed = true;
  }
  function fireWave() {
    SIDES.forEach(function (s) {
      const u = g.guns[s]; u.along = u.target; u.tilt = u.tiltTo; u.kick = 6;
      const p = wallPoint(s, u.along, 0, 3), d = wallDir(s, u.tilt), len = 100;
      // It starts inside the wall, lined up with the barrel, and comes out of the muzzle.
      g.bolts.push({ x: p[0] - d[0] * (len / 2 - 20), y: p[1] - d[1] * (len / 2 - 20), ux: d[0], uy: d[1], len: len, sp: g.step === 5 ? 150 : 125, dead: 0 });
    });
  }

  /* The beam: two cannons in facing walls, riding along them. */
  function spawnBeam() {
    const vert = Math.random() < 0.55, len = vert ? GW : GH, m = vert ? 70 : 60, fromStart = Math.random() < 0.5;
    g.beam = {
      t: 0, vert: vert, mid: fromStart ? m : len - m, v: (fromStart ? 1 : -1) * (vert ? 70 : 38), out: 0,
      lean: 0, leanV: Math.random() < 0.5 ? 0 : (Math.random() < 0.5 ? 1 : -1) * 9,
    };
  }
  function beamEnds(m) {
    const sa = m.vert ? "top" : "left", sb = m.vert ? "ground" : "right", len = m.vert ? GW : GH;
    const a = clamp(m.mid + m.lean, 35, len - 35), b2 = clamp(m.mid - m.lean, 35, len - 35), up = lerp(-48, 5, m.out);
    const A = wallPoint(sa, a, 0, up), B = wallPoint(sb, len - b2, 0, up);
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / l, uy = (B[1] - A[1]) / l;
    return { sa: sa, sb: sb, a: a, b: len - b2, up: up, A: A, B: B, ux: ux, uy: uy };
  }

  /* The plasma ring: drawn by all four guns. */
  function spawnPlasma() {
    const R0 = 78 + Math.random() * 30, R1 = clamp(R0 + (Math.random() - 0.5) * 50, 70, 118), R = Math.max(R0, R1);
    g.plasma = { x: R + 45 + Math.random() * (GW - 2 * R - 90), y: R + 42 + Math.random() * Math.max(1, GH - 2 * R - 84), R0: R0, R1: R1, t: 0, seed: Math.random() * 99 };
  }
  function plasmaR(pl) { return lerp(pl.R0, pl.R1, clamp((pl.t - AIM) / (WARN + BLAST), 0, 1)); }
  // The four thin lines from the guns to the ring.
  function feeders(pl) {
    const R = plasmaR(pl);
    return [[pl.x - R, 0, pl.x - R, pl.y], [pl.x + R, GH, pl.x + R, pl.y], [0, pl.y - R, pl.x, pl.y - R], [GW, pl.y + R, pl.x, pl.y + R]];
  }

  function update(dt) {
    const rush = 1 + 2.2 * Math.pow(1 - g.alt, 1.3); // the game's own fall speed: the sky streams past faster all the way down
    g.starY = (g.starY + dt * 25 * rush) % 500; g.lineY = (g.lineY + dt * 760 * rush) % 800;
    const b = g.box, s = g.step, heat = clamp((1 - g.alt - 0.3) / 0.45, 0, 1);
    g.t += dt;

    // Re-entry: sparks shooting up from below, and sparkles popping low in the room.
    g.emberT += dt * 26 * heat; g.sparkT += dt * 9 * heat;
    while (g.emberT >= 1) { g.emberT--; g.embers.push({ x: Math.random() * GW, y: GH + 14, vx: (Math.random() - 0.5) * 170, vy: -(260 + Math.random() * 260), t: 0, life: 0.7 + Math.random() * 0.7, l: 11 + Math.random() * 11 }); }
    while (g.sparkT >= 1) { g.sparkT--; g.sparks.push({ x: Math.random() * GW, y: GH * (0.4 + 0.6 * Math.random()), t: 0, life: 0.5, r: 5 + Math.random() * 6, warm: Math.random() < 0.6 }); }
    for (const e of g.embers) { e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt; }
    for (const e of g.sparks) e.t += dt;
    g.embers = g.embers.filter(function (e) { return e.t < e.life && e.y > -30; });
    g.sparks = g.sparks.filter(function (e) { return e.t < e.life; });

    let pl = g.plasma, m = g.beam;
    if (s === 2 || s === 6 || (s === 5 && b.ground)) {
      g.tb -= dt;
      if (!g.aimed && g.tb <= LEAD) aimWave(s === 5);
      if (g.tb <= 0) { if (!g.aimed) aimWave(s === 5); fireWave(); g.tb = s === 5 ? 2.2 : s === 6 ? 3.6 : 2.8; g.aimed = false; }
    }
    if (s === 3 && !m) { g.tm -= dt; if (g.tm <= 0) { spawnBeam(); m = g.beam; g.tm = 1.3; } }
    if (s === 4 && !pl) { g.tp -= dt; if (g.tp <= 0) { spawnPlasma(); pl = g.plasma; g.tp = 1.5; } }
    if (s === 6 && !m && !pl) {          // story mode: the beam and the ring take turns
      g.tm -= dt;
      if (g.tm <= 0) { if (g.turn++ % 2) { spawnPlasma(); pl = g.plasma; } else { spawnBeam(); m = g.beam; } g.tm = 2.4; }
    }
    if (pl) {
      const R = plasmaR(pl), to = { top: pl.x - R, ground: pl.x + R, left: pl.y - R, right: pl.y + R };
      SIDES.forEach(function (k) { const u = g.guns[k]; u.target = to[k]; u.v = 420; u.tiltTo = 0; });
    }
    SIDES.forEach(function (k) {
      const u = g.guns[k], st = Math.max(70, u.v) * dt;
      u.along += clamp(u.target - u.along, -st, st);
      u.tilt += clamp(u.tiltTo - u.tilt, -3 * dt, 3 * dt);
      u.kick = Math.max(0, u.kick - dt * 34);
    });

    if (s === 0) g.wantGround = true;
    else if (s === 5) { g.groundT -= dt; if (g.groundT <= 0) { g.wantGround = !g.wantGround; g.groundT = g.wantGround ? 5.4 : 3; } }
    else g.wantGround = false;

    // Where the autopilot is heading: a point on the red wall...
    let gx = b.x, gy = GH, tx = b.x, ty = GH + 60, hold = g.wantGround || !g.red;
    if (g.red === "top") { gx = g.redPos * GW; gy = 0; }
    else if (g.red === "ground") { gx = g.redPos * GW; gy = GH; }
    else if (g.red) { gx = g.red === "left" ? 0 : GW; gy = 40 + g.redPos * (GH - 110); }
    // ...unless a beam or the ring is in the way: then it sits on the floor, behind its shield.
    if (m && m.t < DEPLOY + WARM + FIRE) {
      const e = beamEnds(m), db = off(b.x, b.y, e.A[0], e.A[1], e.ux, e.uy), dg = off(gx, gy, e.A[0], e.A[1], e.ux, e.uy);
      if (Math.abs(db) < 95 || Math.abs(dg) < 70 || db * dg < 0) hold = true;
    }
    if (pl && pl.t < AIM + WARN + BLAST) {
      hold = true;
      const R = plasmaR(pl);
      if (Math.abs(b.x - pl.x) < R + 40) { tx = b.x < pl.x ? pl.x - R - 45 : pl.x + R + 45; if (tx < HALF + 4) tx = pl.x + R + 45; if (tx > GW - HALF - 4) tx = pl.x - R - 45; }
    }
    if (!hold) {
      tx = g.red === "left" ? -60 : g.red === "right" ? GW + 60 : gx;
      ty = g.red === "top" ? -60 : g.red === "ground" ? GH + 60 : gy;
      // A bolt close by: step out of its way.
      let px = 0, py = 0;
      for (const o of g.bolts) {
        if (o.dead) continue;
        const along = (b.x - o.x) * o.ux + (b.y - o.y) * o.uy, d = off(b.x, b.y, o.x, o.y, o.ux, o.uy);
        if (along > -75 && along < 230 && Math.abs(d) < 52) { const sg = d >= 0 ? 1 : -1; px += -o.uy * sg * 130; py += o.ux * sg * 130; }
      }
      if (px || py) { tx = b.x + px; ty = b.y + py; }
    }

    g.tap -= dt; g.redWait -= dt;
    if (g.manual > 0) g.manual -= dt;
    else {
      b.vx += clamp((tx - b.x) * 7 - b.vx * 2.4, -1300, 1300) * dt;
      if (ty < b.y - 8 && b.vy > -70 && g.tap <= 0) { b.vy = -300; g.tap = 0.13; if (b.ground) b.sq = -0.5; b.ground = false; }
    }
    if (!b.ground) b.vy += 840 * dt; else b.vx *= Math.max(0, 1 - 5 * dt);
    b.vx = clamp(b.vx, -330, 330);
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < HALF) { b.x = HALF; b.vx = Math.abs(b.vx) * 0.5; touch("left"); }
    if (b.x > GW - HALF) { b.x = GW - HALF; b.vx = -Math.abs(b.vx) * 0.5; touch("right"); }
    if (b.y < HALF) { b.y = HALF; b.vy = Math.abs(b.vy) * 0.35; touch("top"); }
    if (b.y >= GH - HALF) { b.y = GH - HALF; if (!b.ground) { b.ground = true; if (b.vy > 120) b.sq = 0.7; touch("ground"); } b.vy = 0; }
    // The game's three faces: on the floor, going up, coming down.
    b.face = b.ground ? "ground" : b.vy > 200 ? "fall" : b.vy < -100 ? "jump" : b.face === "ground" ? "jump" : b.face;
    b.sq *= Math.exp(-12 * dt);
    if (g.red === "ground" && b.ground) pickRed();

    const blasting = pl && pl.t > AIM + WARN && pl.t < AIM + WARN + BLAST, ringR = pl ? plasmaR(pl) : 0;
    for (const o of g.bolts) {
      if (o.dead) { o.dead += dt; continue; }
      o.x += o.ux * o.sp * dt; o.y += o.uy * o.sp * dt;
      const along = clamp((b.x - o.x) * o.ux + (b.y - o.y) * o.uy, -o.len / 2, o.len / 2);
      if (Math.hypot(b.x - (o.x + o.ux * along), b.y - (o.y + o.uy * along)) < HALF + 3) { o.dead = 0.001; if (b.ground) shield(); else hit(); }
      else if (blasting && Math.hypot(o.x - pl.x, o.y - pl.y) < ringR) o.dead = 0.001;
    }
    g.bolts = g.bolts.filter(function (o) { return o.dead < 0.25 && o.x > -160 && o.x < GW + 160 && o.y > -160 && o.y < GH + 160; });

    if (m) {
      m.t += dt;
      const len = m.vert ? GW : GH, lim = m.vert ? 70 : 60;
      m.out = m.t < DEPLOY ? m.t / DEPLOY : m.t > DEPLOY + WARM + FIRE ? Math.max(0, 1 - (m.t - DEPLOY - WARM - FIRE) / DEPLOY) : 1;
      if (m.t > DEPLOY && m.t < DEPLOY + WARM + FIRE) { m.mid = clamp(m.mid + m.v * dt, lim, len - lim); m.lean += m.leanV * dt; }
      if (m.t > DEPLOY + WARM && m.t < DEPLOY + WARM + FIRE && !b.ground) {
        const e = beamEnds(m);
        if (Math.abs(off(b.x, b.y, e.A[0], e.A[1], e.ux, e.uy)) < HALF + 6) hit();
      }
      if (m.t > 2 * DEPLOY + WARM + FIRE) g.beam = null;
    }
    if (pl) {
      pl.t += dt;
      if (blasting && !b.ground) {
        let bad = Math.hypot(b.x - pl.x, b.y - pl.y) < ringR + HALF * 0.6;
        for (const f of feeders(pl)) {
          if (f[0] === f[2]) { if (Math.abs(b.x - f[0]) < HALF + 3 && b.y > Math.min(f[1], f[3]) - HALF && b.y < Math.max(f[1], f[3]) + HALF) bad = true; }
          else if (Math.abs(b.y - f[1]) < HALF + 3 && b.x > Math.min(f[0], f[2]) - HALF && b.x < Math.max(f[0], f[2]) + HALF) bad = true;
        }
        if (bad) hit();
      }
      if (pl.t > AIM + WARN + BLAST + 0.3) g.plasma = null;
    }
    for (const q of g.rings) q.t += dt;
    g.rings = g.rings.filter(function (q) { return q.t < 0.28; });
    b.inv -= dt; g.flash -= dt; g.wallFlash -= dt;
  }

  /* ---- Drawing ---------------------------------------------------------- */
  function put(c, im, x, y, w, h) { if (im && im.ok) c.drawImage(im, x, y, w, h); }
  // Puts the origin on a wall's inner face with "up" pointing into the room, as the game turns its wall parts.
  function inWall(c, side, along) {
    if (side === "ground") c.translate(along, GH);
    else if (side === "top") c.translate(along, 0);
    else if (side === "left") c.translate(0, along);
    else c.translate(GW, along);
    c.rotate(TURN[side]);
  }
  function line(c, x1, y1, x2, y2, color, w, cap) {
    c.strokeStyle = color; c.lineWidth = w; c.lineCap = cap || "butt";
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  }
  function star4(c, x, y, r) {
    c.beginPath(); c.moveTo(x, y - r);
    c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill();
  }

  // A wall gun: a mount riding the track, with a barrel swivelling on its elbow.
  function drawGun(c, side, u, purple) {
    c.save(); inWall(c, side, u.along); c.translate(0, u.kick);
    put(c, purple ? IMG.mountP : IMG.mount, -18.75, 12 - 21.09, 37.5, 21.09);
    c.translate(0, -3); c.rotate(u.tilt);
    put(c, purple ? IMG.barrelP : IMG.barrel, -12.5, -18.36, 25, 20.31);
    c.restore();
  }
  // A beam cannon: the mount square on its wall, the barrel turned along the beam.
  function drawCannon(c, side, along, up, dx, dy) {
    c.save(); inWall(c, side, along);
    put(c, IMG.base, -25, 23 - up - 29.69, 50, 29.69);
    c.translate(0, -up); c.rotate(wallTilt(side, dx, dy));
    put(c, IMG.head, -18.75, -32.04, 37.5, 34.375);
    c.restore();
  }

  function drawBeam(c, m) {
    const e = beamEnds(m), t = m.t - DEPLOY;
    const x1 = e.A[0] + e.ux * 32, y1 = e.A[1] + e.uy * 32, x2 = e.B[0] - e.ux * 32, y2 = e.B[1] - e.uy * 32;
    if (t > 0 && t < WARM) {            // charging: a thin flickering line, harmless
      const on = Math.sin(g.t * 46) > -0.15;
      line(c, x1, y1, x2, y2, "rgba(255,209,26," + (on ? 0.45 : 0.1) + ")", 6.3);
      line(c, x1, y1, x2, y2, "rgba(255,252,219," + (on ? 0.7 : 0.15) + ")", 2.1);
    } else if (t >= WARM && t < WARM + FIRE) {
      line(c, x1, y1, x2, y2, "#ffd11a", 12.6);
      line(c, x1, y1, x2, y2, "#fffcdb", 4.2);
    }
    drawCannon(c, e.sa, e.a, e.up, e.ux, e.uy);
    drawCannon(c, e.sb, e.b, e.up, -e.ux, -e.uy);
    if (m.out > 0.6) { put(c, IMG.lens, x1 - 7, y1 - 7, 14, 14); put(c, IMG.lens, x2 - 7, y2 - 7, 14, 14); }
  }

  function drawBolt(c, o) {
    const h = o.len / 2, k = o.dead ? clamp(o.dead / 0.25, 0, 1) : 0;
    c.save(); c.translate(o.x, o.y); c.rotate(Math.atan2(o.uy, o.ux)); c.globalAlpha = 1 - k;
    line(c, -h + 4.25, 0, h - 4.25, 0, o.dead ? "#ff594d" : "#40d959", 8.5 + k * 6, "round");
    line(c, -h + 6, 0, h - 6, 0, "#fff", 3, "round");
    c.restore();
  }

  function drawPlasma(c, pl) {
    const t = pl.t - AIM;
    if (t < 0) return;
    const R = plasmaR(pl), firing = t > WARN, fade = clamp(1 - (t - WARN - BLAST) / 0.3, 0, 1), lines = feeders(pl);
    c.save(); c.lineCap = "round";
    if (!firing) {                        // the warning: a thin flickering outline
      c.globalAlpha = Math.sin(g.t * 46) > -0.15 ? 0.55 : 0.15;
      c.strokeStyle = "#9e40e0"; c.lineWidth = 2.5;
      c.beginPath(); c.arc(pl.x, pl.y, R, 0, 7); c.stroke();
      for (const f of lines) line(c, f[0], f[1], f[2], f[3], "#9e40e0", 2, "round");
      c.restore(); return;
    }
    c.globalAlpha = fade;
    c.fillStyle = "rgba(41,13,71,.6)"; c.beginPath(); c.arc(pl.x, pl.y, R, 0, 7); c.fill();
    for (const f of lines) {
      line(c, f[0], f[1], f[2], f[3], "rgba(158,64,224,.3)", 13, "round");
      line(c, f[0], f[1], f[2], f[3], "#9e40e0", 4.6, "round");
      line(c, f[0], f[1], f[2], f[3], "#ffd9ff", 1.6, "round");
    }
    // Filaments of lightning from the orb to the ring, each ending in a hot spot.
    const N = 9, ends = [];
    c.lineJoin = "round";
    for (let i = 0; i < N; i++) {
      const a = pl.seed + (i / N) * 6.2832 + Math.sin(g.t * 0.7 + i) * 0.12, n = 7;
      c.beginPath(); c.moveTo(pl.x, pl.y);
      for (let j = 1; j <= n; j++) {
        const rr = (R * j) / n, w = j === n ? 0 : Math.sin(g.t * 5 + i * 2.7 + j * 1.9) * 0.22 * (R / rr) * Math.sin((j / n) * 3.1416);
        const x = pl.x + Math.cos(a + w) * rr, y = pl.y + Math.sin(a + w) * rr;
        c.lineTo(x, y); if (j === n) ends.push([x, y]);
      }
      c.strokeStyle = "rgba(158,158,255,.28)"; c.lineWidth = 6.5; c.stroke();
      c.strokeStyle = "#9e9eff"; c.lineWidth = 2.8; c.stroke();
    }
    c.strokeStyle = "rgba(158,64,224,.2)"; c.lineWidth = 27;
    c.beginPath(); c.arc(pl.x, pl.y, R, 0, 7); c.stroke();
    c.strokeStyle = "rgba(158,64,224,.5)"; c.lineWidth = 17;
    c.beginPath(); c.arc(pl.x, pl.y, R, 0, 7); c.stroke();
    c.strokeStyle = "#9e40e0"; c.lineWidth = 11;
    c.beginPath(); c.arc(pl.x, pl.y, R, 0, 7); c.stroke();
    // Bright dashes racing round the ring.
    const around = 6.2832 * R, dashes = Math.max(4, Math.round(around / 45)), one = around / dashes;
    c.strokeStyle = "#ffd9ff"; c.lineWidth = 4; c.setLineDash([one * 0.5, one * 0.5]); c.lineDashOffset = -g.t * 9 * one * 0.25;
    c.beginPath(); c.arc(pl.x, pl.y, R, 0, 7); c.stroke(); c.setLineDash([]);
    c.fillStyle = "#ff4dbf";
    for (const e of ends) { c.beginPath(); c.arc(e[0], e[1], 6, 0, 7); c.fill(); }
    c.globalAlpha = fade * 0.3; c.beginPath(); c.arc(pl.x, pl.y, R * 0.145 + 7, 0, 7); c.fill();
    c.globalAlpha = fade; c.beginPath(); c.arc(pl.x, pl.y, R * 0.145, 0, 7); c.fill();
    c.restore();
  }

  // The box: one of the game's three faces, with its pupils on top.
  const EYES = [[0.22, 0.4, 0.36], [0.59, 0.4, 0.24]];
  function drawBox(c, b) {
    const asleep = g.step === 0 && b.ground, im = IMG[asleep ? "ground" : b.face];
    c.save(); c.translate(b.x, b.y + HALF); c.scale(1 + 0.2 * b.sq, 1 - 0.18 * b.sq); c.translate(0, -HALF);
    if (b.inv > 0 && Math.floor(b.inv * 12) % 2) c.globalAlpha = 0.35;
    if (im && im.ok) c.drawImage(im, -HALF, -HALF, BOX, BOX); else { c.fillStyle = "#ec1c24"; c.fillRect(-HALF, -HALF, BOX, BOX); }
    for (const e of EYES) {
      const x = (e[0] - 0.5) * BOX, y = (e[1] - 0.5) * BOX, d = e[2] * BOX;
      if (asleep) {
        c.fillStyle = "#ec1c24"; c.beginPath(); c.arc(x, y, d * 0.5, 0, 7); c.fill();
        c.strokeStyle = "#fff"; c.lineWidth = 1.6; c.lineCap = "round"; c.beginPath(); c.arc(x, y - d * 0.12, d * 0.34, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      } else put(c, IMG.eye, x - d / 2, y - d / 2, d, d);
    }
    c.restore();
    if (asleep) {
      c.fillStyle = "#b3ffcc"; c.font = "600 12px system-ui, sans-serif";
      for (let i = 0; i < 3; i++) { const k = (g.t * 0.5 + i / 3) % 1; c.globalAlpha = 1 - k; c.fillText("z", b.x + 18 + k * 18, b.y - 20 - k * 34); }
      c.globalAlpha = 1;
    }
  }

  // The four walls, as the game lays them: side walls first, ceiling and floor across them,
  // the wall to hit tinted under its red light, then the cannon track along each inner face.
  function drawWalls(c, red) {
    const hull = IMG.hull, T = WALL + 0.25, pulse = 0.5 + 0.5 * Math.sin(g.t * 4);
    function tint(x, y, w, h) {
      c.save(); c.globalCompositeOperation = "multiply";
      c.fillStyle = "rgb(255," + Math.round(lerp(140, 104, pulse)) + "," + Math.round(lerp(140, 106, pulse)) + ")";
      c.fillRect(x, y, w, h); c.restore();
    }
    if (!hull.ok) { c.fillStyle = "#c7c9d1"; c.fillRect(0, 0, VW, WALL); c.fillRect(0, VH - WALL, VW, WALL); c.fillRect(0, 0, WALL, VH); c.fillRect(VW - WALL, 0, WALL, VH); }
    else for (let y = -10.3; y < VH; y += WALL) { c.drawImage(hull, 0, y, T, T); c.drawImage(hull, VW - WALL, y, T, T); }
    if (red === "left") tint(0, WALL, WALL, GH); if (red === "right") tint(VW - WALL, WALL, WALL, GH);
    if (hull.ok) for (let x = 0; x < VW; x += WALL) { c.drawImage(hull, x, 0, T, T); c.drawImage(hull, x, VH - WALL, T, T); }
    if (red === "top") tint(0, 0, VW, WALL); if (red === "ground") tint(0, VH - WALL, VW, WALL);
    const tr = IMG.track;
    if (!tr.ok) return;
    for (let y = WALL; y < VH - WALL; y += 15) {
      c.save(); c.translate(WALL, y); c.rotate(Math.PI / 2); c.drawImage(tr, 0, 0, 15.2, TRACK); c.restore();
      c.save(); c.translate(VW - WALL, y + 15); c.rotate(-Math.PI / 2); c.drawImage(tr, 0, 0, 15.2, TRACK); c.restore();
    }
    for (let x = 0; x < VW; x += 15) {
      c.save(); c.translate(x, WALL); c.scale(1, -1); c.drawImage(tr, 0, 0, 15.2, TRACK); c.restore();
      c.drawImage(tr, x, VH - WALL, 15.2, TRACK);
    }
  }

  // The instrument in the top wall's left corner: a hull plate, a row of cells, a read-out.
  const ADV = [34, 22, 34, 30, 34, 34, 34, 34, 34, 28, 43];
  function drawGauge(c, alt) {
    put(c, IMG.plate, WALL, 0, 150, 30);
    c.fillStyle = "#d92929"; c.fillRect(WALL + 6.56, 8.44, 85.3 * clamp(alt, 0, 1), 13.12);
    put(c, IMG.cells, WALL + 6.56, 8.44, 85.3, 13.12);
    if (!IMG.digits.ok) return;
    const text = Math.round(alt * 100) + "%", k = 0.236;
    let w = 0; for (const ch of text) w += ADV[ch === "%" ? 10 : +ch] * k;
    let x = WALL + 120.45 - w / 2;
    for (const ch of text) {
      const i = ch === "%" ? 10 : +ch, a = ADV[i] * k;
      c.drawImage(IMG.digits, i * 64, 0, 64, 80, x + a / 2 - 32 * k, 15 - 42.5 * k, 64 * k, 80 * k);
      x += a;
    }
  }

  /* The falling sky is made of page layers, not drawn in the picture: four skies that cross-fade
     as the chamber falls (space, orbit, the night air, the lower air), then stars and speed lines
     streaming up past it. The room's picture is see-through and lies over them. Drawn into a
     full-screen picture on every frame, these layers cut the page to a quarter of its speed.
     One sky sits inside the room; when the room fills the stage a second one lies behind all of
     it instead, so the sky is the same inside the walls and outside them. */
  const SKY_R = 1600 / 686, SKY_FILES = ["sky-space.jpg", "sky-orbit.jpg", "sky-night.jpg", "sky-low.jpg"];
  function makeSky(box) {
    function mk(cls, file) { const el = D.createElement("i"); el.className = cls; if (file) el.style.backgroundImage = "url(media/" + file + ")"; box.appendChild(el); return el; }
    return { box: box, imgs: SKY_FILES.map(function (f) { return mk("sky-img", f); }), stars: mk("sky-tile", "game/stars.png"), lines: mk("sky-tile sky-lines", "game/lines.png"), dim: mk("sky-dim"), u: 1, was: [], dimOn: false };
  }
  const skyIn = makeSky($("skyIn")), skyOut = makeSky(sky);
  function px(n) { return n.toFixed(1) + "px"; }
  // Lays a sky out. u: its pixels to one room unit. (ox, oy): where the room's corner is in it.
  function placeSky(s, u, ox, oy) {
    const v = skyView, vw = v.x1 - v.x0, vh = v.y1 - v.y0, h = Math.max(VH * 1.02, vh, vw / SKY_R), w = h * SKY_R;
    s.u = u; s.was = [];
    s.imgs.forEach(function (el) { const st = el.style; st.left = px(ox + ((v.x0 + v.x1 - w) / 2) * u); st.top = px(oy + ((v.y0 + v.y1 - h) / 2) * u); st.width = px(w * u); st.height = px(h * u); });
    [[s.stars, 500, 500], [s.lines, 400, 800]].forEach(function (t) { // one tile in room units, as the game sizes them
      const st = t[0].style;
      st.left = px(ox + v.x0 * u); st.top = px(oy + v.y0 * u); st.width = px(vw * u); st.height = px((vh + t[2]) * u);
      st.backgroundSize = px(t[1] * u) + " " + px(t[2] * u); st.backgroundPosition = px(-v.x0 * u) + " " + px(-v.y0 * u);
    });
    const d = s.dim.style; // darker on the left, under the words
    d.left = px(ox + v.x0 * u); d.top = px(oy + v.y0 * u); d.width = px((WALL + GW * 0.62 - v.x0) * u); d.height = px(vh * u);
  }
  // Sets a sky to a moment of the fall. prog: 0 in deep space, 1 at the ground.
  function setSky(s, prog, dim) {
    for (let i = 0; i < 4; i++) {
      const a = i === 0 ? 1 : clamp((prog - (SKY_AT[i] - 0.1)) / 0.1, 0, 1), covered = i < 3 && prog >= SKY_AT[i + 1];
      const k = clamp((prog - SKY_AT[i]) / ((SKY_AT[i + 1] || 1.1) - SKY_AT[i]), 0, 1);
      const to = !a || covered ? "" : a.toFixed(3) + "|translate3d(0," + (-k * 0.03 * VH * s.u).toFixed(1) + "px,0) scale(" + (1 + 0.059 * k).toFixed(4) + ")";
      if (to === s.was[i]) continue;
      s.was[i] = to;
      const st = s.imgs[i].style, at = to.split("|");
      st.visibility = to ? "" : "hidden";
      if (to) { st.opacity = at[0]; st.transform = at[1]; }
    }
    const fade = clamp((prog - 0.5) / 0.4, 0, 1), dimmer = (1 - 0.4 * fade * fade * (3 - 2 * fade)).toFixed(2) + "|" + (0.3 + 0.4 * prog).toFixed(2);
    if (dimmer !== s.faint) { s.faint = dimmer; const o = dimmer.split("|"); s.stars.style.opacity = o[0]; s.lines.style.opacity = o[1]; }
    s.stars.style.transform = "translate3d(0," + (-g.starY * s.u).toFixed(2) + "px,0)";
    s.lines.style.transform = "translate3d(0," + (-g.lineY * s.u).toFixed(2) + "px,0)";
    if (dim !== s.dimOn) { s.dimOn = dim; s.dim.classList.toggle("on", dim); }
  }

  // Draws the room, as the game shows it. o.alt: the hull read-out, 1 to 0. o.red: the wall to hit.
  // Inside the walls it is see-through: the sky is behind it.
  function paint(c, pw, ph, o) {
    const b = g.box;
    c.setTransform(pw / VW, 0, 0, ph / VH, 0, 0);
    c.clearRect(0, 0, VW, VH);
    c.save(); c.beginPath(); c.rect(WALL - 1, WALL - 1, GW + 2, GH + 2); c.clip();
    c.translate(WALL, WALL);
    for (const e of g.embers) {
      c.save(); c.translate(e.x, e.y); c.rotate(Math.atan2(e.vy, e.vx)); c.globalAlpha = 1 - e.t / e.life;
      c.fillStyle = "#ff9a2e"; c.beginPath(); c.ellipse(0, 0, e.l, 1.3, 0, 0, 7); c.fill(); c.restore();
    }
    for (const e of g.sparks) {
      const k = e.t / e.life; c.globalAlpha = 1 - k; c.fillStyle = e.warm ? "#ffc56b" : "#fff3d6";
      star4(c, e.x, e.y, e.r * (0.5 + 0.5 * Math.sin(k * 3.1416)) * 1.3);
    }
    c.globalAlpha = 1;
    if (g.plasma) drawPlasma(c, g.plasma);
    for (const q of g.bolts) drawBolt(c, q);
    for (const s of SIDES) drawGun(c, s, g.guns[s], !!g.plasma);
    if (g.beam) drawBeam(c, g.beam);
    // The warning light on the inner face of the wall to hit.
    if (o.red) {
      c.fillStyle = g.wallFlash > 0 ? "#fff" : "rgb(255,31,38)";
      if (o.red === "top") c.fillRect(0, 0, GW, LIGHT); else if (o.red === "ground") c.fillRect(0, GH - LIGHT, GW, LIGHT);
      else if (o.red === "left") c.fillRect(0, 0, LIGHT, GH); else c.fillRect(GW - LIGHT, 0, LIGHT, GH);
    }
    for (const q of g.rings) {
      if (q.t < 0) continue;
      const k = q.t / 0.28, d = BOX * lerp(1.5, 3, 1 - (1 - k) * (1 - k));
      c.strokeStyle = "rgba(153,230,255," + (1 - k).toFixed(2) + ")"; c.lineWidth = d * 0.085;
      c.beginPath(); c.arc(b.x, b.y, d * 0.4575, 0, 7); c.stroke();
    }
    drawBox(c, b);
    if (g.flash > 0) { c.fillStyle = "rgba(255,255,255," + (g.flash * 2.2).toFixed(2) + ")"; c.fillRect(0, 0, GW, GH); }
    c.restore();
    drawWalls(c, o.red);
    drawGauge(c, o.alt);
  }

  // The room is one flat picture, as in the game. `play` says what it is doing.
  // `play.z`: how far the zoom into the room has got, 0 to 1.
  const play = { on: false, step: 0, alt: 1, shade: 0, z: 1 };
  function show() {
    const behind = wide && play.z >= 1; // the room fills the stage: its sky is the one behind it
    if (behind !== skyIn.off) { skyIn.off = behind; skyIn.box.style.visibility = behind ? "hidden" : ""; }
    if (!behind) setSky(skyIn, 1 - g.alt, false);
    if (wide && play.z > 0) setSky(skyOut, 1 - g.alt, play.shade > 0);
    paint(ctx, canvas.width, canvas.height, { alt: g.alt, red: g.step > 0 ? g.red : null });
  }
  // Sizes the room's picture and lays the skies out. The picture is not drawn larger than it
  // needs: at twice the size it costs four times the work on every frame.
  function fit() {
    const w = canvas.clientWidth || 1, dpr = Math.min(2, W.devicePixelRatio || 1, 2200 / w), u = w / VW, v = skyView;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(((w * VH) / VW) * dpr);
    wide = FX && getComputedStyle($("steps")).position === "absolute"; // the words are laid inside the room
    sky.style.display = wide ? "" : "none";
    v.x0 = 0; v.y0 = 0; v.x1 = VW; v.y1 = VH;
    if (wide) {
      const rx = arena.offsetLeft + canvas.offsetLeft, ry = arena.offsetTop + canvas.offsetTop;
      v.x0 = -rx / u; v.y0 = -ry / u; v.x1 = (sky.clientWidth - rx) / u; v.y1 = (sky.clientHeight - ry) / u;
      placeSky(skyOut, u, rx, ry);
    }
    const m = (WALL - 1) * u, b = skyIn.box.style; // the inner sky fills the room inside its walls
    b.left = px(canvas.offsetLeft + m); b.top = px(canvas.offsetTop + m); b.width = px((GW + 2) * u); b.height = px((GH + 2) * u);
    placeSky(skyIn, u, -m, -m);
  }
  function lead() { setStep(play.step); g.alt = play.alt; }

  let running = false, lastT = 0;
  function tick(now) {
    if (!running) return;
    const dt = Math.min(0.033, (now - lastT) / 1000 || 0.016); lastT = now;
    lead(); update(dt);
    show();
    requestAnimationFrame(tick);
  }
  function run() {
    const on = FX && play.on;
    if (on === running) return;
    running = on;
    if (on) { lastT = performance.now(); requestAnimationFrame(tick); }
  }
  // Without the scroll scene: one still picture.
  function still() {
    play.step = 6; play.alt = 0.42; lead();
    for (let i = 0; i < 330; i++) update(0.016);
    show();
  }
  canvas.addEventListener("pointerdown", function (e) {
    if (g.step < 1) return;
    const b = g.box, lx = (e.offsetX / (canvas.clientWidth || 1)) * VW - WALL;
    b.vy = -300; b.ground = false; b.sq = -0.5; b.vx += lx > b.x ? 170 : -170; g.manual = 1.1;
  });

  /* ---- The scene: hero, the dive into the falling room, the rules, the fall --- */
  // Scroll progress, 0 to 1: the dive, BoxBoii asleep, five rules, then story mode to the end.
  const ZOOM = [0.03, 0.16], RULES = 0.22, RULE = 0.075, STORY = RULES + 5 * RULE, END = 0.985;
  (function () {
    const copy = $("heroCopy"), video = $("hero-video"), shade = $("heroShade"), dive = $("dive");
    const pg = $("playground"), cue = $("cue"), stepEls = Array.from(D.querySelectorAll(".step"));
    const sub = $("sub"), stepsEl = $("steps"), aiEl = $("aiLine"), stage = $("play").querySelector(".stage");
    // The ship AI's own lines, as written in the game, and the stretch of the scroll each is on for.
    const LINES = [
      [RULES, RULES + RULE * 0.5, "Awake, are we? I thought I might be alone until we're crashed."],
      [RULES + RULE * 0.5, RULES + RULE, "You're not trying to escape by smashing the walls. Are you?"],
      [RULES + RULE, RULES + RULE * 1.8, "Initiating self-defence protocol."],
      [0.86, 1.01, "We are almost close, Just a few more seconds."],
    ];
    let geo = null, lastP = 0, zNow = 0, vt = -1, seen = true, cur = -1, timer = 0, want = 0, shift = 0, looping = false;

    function say(i) {
      if (i === cur) return;
      cur = i; clearInterval(timer);
      sub.classList.toggle("on", i >= 0);
      if (i < 0) return;
      const text = LINES[i][2];
      let n = 0; aiEl.textContent = "";
      timer = setInterval(function () { n += 2; aiEl.textContent = text.slice(0, n); if (n >= text.length) clearInterval(timer); }, 28);
    }

    // Where the video's whole frame and the room's picture sit on the stage when nothing is moved.
    // The dive clip is laid exactly over the hero video's frame.
    function layout() {
      let x = 0, y = 0, el = canvas;
      while (el && el !== stage) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
      const pos = getComputedStyle(video).objectPosition.split(" ").map(parseFloat), vw = video.offsetWidth, vh = video.offsetHeight;
      const fw = video.videoWidth || 16, fh = video.videoHeight || 9, k = Math.max(vw / fw, vh / fh), dw = fw * k, dh = fh * k;
      geo = { rx: x, ry: y, rw: canvas.offsetWidth || 1, fx: video.offsetLeft + (vw - dw) * ((pos[0] || 0) / 100), fy: video.offsetTop + (vh - dh) * ((pos[1] || 0) / 100), dw: dw, dh: dh };
      dive.style.left = px(geo.fx); dive.style.top = px(geo.fy); dive.style.width = px(dw); dive.style.height = px(dh);
    }
    // The falling chamber in the hero video's frame, by the moment of the loop (measured from the
    // video): it drifts down and to the right, and the loop's closing dissolve brings it back.
    function chamberAt(t) {
      const len = video.duration || 3.67, k = ease(clamp((t - (len - 0.42)) / 0.15, 0, 1)), t2 = t - len;
      return [lerp(0.6451 + 0.024 * t, 0.6451 + 0.024 * t2, k), lerp(0.6115 + 0.037 * t, 0.6115 + 0.037 * t2, k)];
    }
    if (video.requestVideoFrameCallback) (function watch() { video.requestVideoFrameCallback(function (now, m) { vt = m.mediaTime; watch(); }); })();

    /* The dive: a clip that opens on the hero scene and flies into the chamber, ending on the
       room as the game shows it. Scrolling runs it forwards and back. Measured from the clip:
       where the chamber's red box is in its first frame, and how its last frame has to be
       stretched and moved (in parts of the frame) to lie exactly on the room's picture. */
    const DIVE_AT = [0.6714, 0.6488], DIVE_FIT = { ax: 1.0136, bx: 0.0016, ay: 1.0329, by: -0.0002 };
    // The clip is fetched whole and played from memory, so every frame can be reached at once
    // whatever the server (a video read straight from a server that cannot send parts cannot be wound).
    if (FX && W.fetch) fetch(dive.dataset.src).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) { dive.src = URL.createObjectURL(b); dive.load(); }).catch(function () {});
    function clipReady() { return dive.readyState >= 2 && dive.duration > 0; }
    // While the dive is on screen: keep the clip on the frame the scroll asks for, and slide the
    // hero video so its chamber sits where the clip's first frame has it as one fades into the other.
    function follow() {
      if (clipReady() && !dive.seeking && Math.abs(dive.currentTime - want) > 0.015) dive.currentTime = want;
      if (shift > 0 && shift < 1) {
        const a = DIVE_AT, b = chamberAt(vt >= 0 ? vt : video.currentTime || 0);
        video.style.transform = "translate3d(" + ((a[0] - b[0]) * geo.dw * shift).toFixed(1) + "px," + ((a[1] - b[1]) * geo.dh * shift).toFixed(1) + "px,0)";
      } else if (!shift) video.style.transform = "";
    }
    dive.addEventListener("seeked", follow);
    dive.addEventListener("loadeddata", function () { drawScene(lastP); });
    function loop() { if (!(zNow > 0 && zNow < 1 && seen)) { looping = false; return; } follow(); requestAnimationFrame(loop); }
    // A phone loads the clip's frames only once it has been asked to play.
    if (FX) W.addEventListener("touchstart", function () { const p = dive.play(); if (p) p.then(function () { dive.pause(); }).catch(function () {}); }, { once: true, passive: true });

    function drawScene(p) {
      lastP = p;
      const out = clamp((p - 0.012) / 0.03, 0, 1);
      copy.style.opacity = (1 - out).toFixed(3);
      copy.style.transform = "translate3d(0," + (-out * 90).toFixed(1) + "px,0) scale(" + (1 - out * 0.06).toFixed(3) + ")";
      copy.style.pointerEvents = out > 0.6 ? "none" : "";
      copy.style.visibility = out >= 1 ? "hidden" : "";
      cue.style.opacity = (1 - clamp(p / 0.02, 0, 1)).toFixed(3);

      // The dive: the hero video gives way to the clip, the clip flies into the chamber and
      // settles onto the room's place on the stage, and the live room takes over on its last frame.
      // If the clip has not loaded, the hero video fades straight into the room.
      const z = clamp((p - ZOOM[0]) / (ZOOM[1] - ZOOM[0]), 0, 1), has = clipReady();
      const into = has ? clamp(z / 0.06, 0, 1) : clamp((z - 0.1) / 0.5, 0, 1), k = clamp((z - 0.04) / 0.84, 0, 1), e = ease(k);
      const live = has ? clamp((z - 0.88) / 0.1, 0, 1) : clamp((z - 0.35) / 0.5, 0, 1);
      zNow = z; shift = has ? into : 0;
      if (into < 1) { if (video.paused) video.play().catch(function () {}); } else if (!video.paused) video.pause();
      video.style.opacity = (1 - into).toFixed(3);
      shade.style.opacity = (1 - clamp(z / 0.25, 0, 1)).toFixed(3);
      if (has) {
        want = k * Math.max(0, dive.duration - 0.05);
        const f = DIVE_FIT, rh = (geo.rw * VH) / VW;
        // Its edges melt into the sky behind while it is space that meets them, not the room's walls.
        dive.style.setProperty("--f", (5 * clamp(e / 0.15, 0, 1) * (1 - clamp((k - 0.6) / 0.15, 0, 1))).toFixed(2) + "%");
        dive.style.transform = "translate3d(" + ((geo.rx + f.bx * geo.rw - geo.fx) * e).toFixed(1) + "px," + ((geo.ry + f.by * rh - geo.fy) * e).toFixed(1) + "px,0) scale(" +
          lerp(1, (f.ax * geo.rw) / geo.dw, e).toFixed(4) + "," + lerp(1, (f.ay * rh) / geo.dh, e).toFixed(4) + ")";
      }
      dive.style.opacity = has ? (into * (1 - clamp((z - 0.95) / 0.05, 0, 1))).toFixed(3) : "0";
      dive.style.visibility = has && z > 0 && z < 1 ? "visible" : "hidden";
      sky.style.opacity = "1";
      sky.style.visibility = z > 0 ? "visible" : "hidden";
      arena.style.opacity = live.toFixed(3);
      pg.style.opacity = z > 0 ? "1" : "0";
      pg.style.visibility = z > 0 ? "" : "hidden";
      pg.classList.toggle("live", z >= 1);
      follow();
      if (z > 0 && z < 1 && seen && !looping) { looping = true; requestAnimationFrame(loop); }

      const step = p < RULES ? 0 : p < STORY ? 1 + Math.min(4, Math.floor((p - RULES) / RULE)) : 6;
      stepEls.forEach(function (el, i) { el.classList.toggle("on", i === step && z >= 1); });
      let line = -1;
      for (let i = 0; i < LINES.length; i++) if (p >= LINES[i][0] && p < LINES[i][1]) line = i;
      say(line);
      // The whole scroll is one fall: the room's own read-out runs from 100% to 1%, never to the landing.
      play.step = step; play.alt = 1 - clamp((p - RULES) / (END - RULES), 0, 1) * 0.99; play.on = z > 0 && seen; play.z = z; play.shade = wide && z >= 1 ? 1 : 0;
      run();
      if (!running) { lead(); show(); }
    }

    fit();
    if (FX) {
      layout();
      addScene($("play"), drawScene);
      artReady.push(function () { if (!running) { lead(); show(); } });
      if ("IntersectionObserver" in W) new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; drawScene(lastP); }).observe(stage);
      W.addEventListener("resize", function () { fit(); layout(); drawScene(lastP); });
      W.addEventListener("load", function () { fit(); layout(); drawScene(lastP); });
    } else {
      still();
      artReady.push(still);
      W.addEventListener("resize", function () { fit(); still(); });
    }
  })();

  /* ---- Cards: come in as they are reached, count up the Brox ------------- */
  (function () {
    const count = $("broxCount"), to = +count.dataset.to;
    function countUp() {
      if (!FX) { count.textContent = to; return; }
      const t0 = performance.now();
      (function step(now) { const k = clamp((now - t0) / 1600, 0, 1); count.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); })(t0);
    }
    const reveals = D.querySelectorAll(".reveal");
    if (FX && "IntersectionObserver" in W) {
      const io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add("in"); io.unobserve(e.target);
          if (e.target.contains(count)) countUp();
        });
      }, { rootMargin: "0px 0px -12% 0px" });
      reveals.forEach(function (el) { io.observe(el); });
    } else { reveals.forEach(function (el) { el.classList.add("in"); }); countUp(); }
  })();

  /* ---- Go ---------------------------------------------------------------- */
  measure();
  W.addEventListener("scroll", req, { passive: true });
  W.addEventListener("resize", function () { measure(); req(); });
  W.addEventListener("load", function () { measure(); req(); });
  frame();
})();
