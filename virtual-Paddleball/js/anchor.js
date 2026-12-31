// עוגן חזותי: שומר על כיוון הרשת/הקיר גם כשחיישן הכיוון נסחף.
// ברגע הכיול שומרים כמה "טלאים" קטנים ובולטים מתמונת המצלמה (פינה, קו אנכי, חפץ על הקיר)
// ואת הכיוון שלהם בעולם. במהלך המשחק מחפשים אותם בתמונה ליד המקום שבו החיישנים חושבים שהם
// נמצאים. אם טלאי נמצא במקום אחר – החיישן נסחף, ומתקנים את כיוון הייחוס בהדרגה.
// מתקנים רק את הכיוון לצדדים (yaw): גובה המצלמה נמדד מכוח הכבידה ואינו נסחף.
import { Sensors, wrap180 } from './sensors.js?v=80d976ea';
import { Camera } from './vision.js?v=80d976ea';
import { View } from './view.js?v=80d976ea';

const D2R = Math.PI / 180;
const GRID = 160;          // הצלע הארוכה של התמונה המוקטנת (פיקסלים)
const T = 16;              // גודל טלאי
const MAX_ANCHORS = 3;
const MIN_STD = 9;         // ניגודיות מינימלית בטלאי (רמות אפור)
const MATCH = 0.8;         // התאמה מינימלית (NCC)
const UNIQUE = 0.12;       // הפרש מינימלי מההתאמה השנייה בטיבה
const PERIOD = 250;        // ms בין בדיקות

function grabber() {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return (video) => {
    const k = GRID / Math.max(video.videoWidth, video.videoHeight);
    const w = Math.max(8, Math.round(video.videoWidth * k)), h = Math.max(8, Math.round(video.videoHeight * k));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx.drawImage(video, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
    return { g, w, h, k };
  };
}

// טלאי מנורמל (ממוצע 0, נורמה 1); null אם אין בו מספיק ניגודיות
function patch(img, x0, y0) {
  const { g, w } = img, n = T * T, v = new Float32Array(n);
  let s = 0;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const a = g[(y0 + y) * w + x0 + x]; v[y * T + x] = a; s += a; }
  const m = s / n; let q = 0;
  for (let i = 0; i < n; i++) { v[i] -= m; q += v[i] * v[i]; }
  if (Math.sqrt(q / n) < MIN_STD) return null;
  const r = 1 / Math.sqrt(q);
  for (let i = 0; i < n; i++) v[i] *= r;
  return v;
}

function ncc(img, tpl, x0, y0) {
  const { g, w } = img, n = T * T;
  let s = 0, q = 0, dot = 0;
  for (let y = 0; y < T; y++) {
    const row = (y0 + y) * w + x0;
    for (let x = 0; x < T; x++) { const a = g[row + x]; s += a; q += a * a; dot += a * tpl[y * T + x]; }
  }
  const varr = q - s * s / n;
  return varr > 1e-6 ? dot / Math.sqrt(varr) : 0;   // tpl ממוצעו 0, לכן אין צורך להפחית ממוצע מהחלון
}

// חיפוש טלאי סביב (cx, cy) בטווח r. מחזיר את המיקום המדויק (תת‑פיקסל) או null
function search(img, tpl, cx, cy, r) {
  const xa = Math.max(0, Math.round(cx - r)), xb = Math.min(img.w - T, Math.round(cx + r));
  const ya = Math.max(0, Math.round(cy - r)), yb = Math.min(img.h - T, Math.round(cy + r));
  if (xb < xa || yb < ya) return null;
  const W = xb - xa + 1, sc = new Float32Array(W * (yb - ya + 1));
  let best = -2, bx = 0, by = 0;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const v = ncc(img, tpl, x, y); sc[(y - ya) * W + (x - xa)] = v;
    if (v > best) { best = v; bx = x; by = y; }
  }
  if (best < MATCH) return null;
  let second = -2;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    if (Math.abs(x - bx) <= 3 && Math.abs(y - by) <= 3) continue;
    second = Math.max(second, sc[(y - ya) * W + (x - xa)]);
  }
  if (best - second < UNIQUE) return null;               // דפוס חוזר (אריחים, פסים) – לא אמין
  const at = (x, y) => sc[(y - ya) * W + (x - xa)];
  const sub = (l, c, r2) => { const d = l - 2 * c + r2; return d < 0 ? Math.max(-0.5, Math.min(0.5, (l - r2) / (2 * d))) : 0; };
  const fx = bx > xa && bx < xb ? sub(at(bx - 1, by), best, at(bx + 1, by)) : 0;
  const fy = by > ya && by < yb ? sub(at(bx, by - 1), best, at(bx, by + 1)) : 0;
  return { x: bx + fx, y: by + fy, score: best };
}

export const Anchor = {
  anchors: [],
  _grab: null,
  _next: 0,
  _wantCapture: 0,     // זמן (ms) שאחריו מנסים לצלם עוגנים – 0 = לא מחכים
  _lastHit: 0,
  stats: { matches: 0, corr: 0 },

  available() { return Sensors.hasOrientation && Camera.ready(); },

  // המרה בין נקודה בתמונה המוקטנת לכיוון בעולם, לפי הכיוון הנוכחי של הטלפון (כמו בזיהוי השותף)
  _geo(aim, k) {
    const W = View.w(), H = View.h(), ppd = Camera.pxPerDeg(innerWidth, innerHeight);
    const { s, ox, oy } = Camera.coverTransform(innerWidth, innerHeight);
    const r = (aim.roll || 0) * D2R, cr = Math.cos(r), sr = Math.sin(r);
    return {
      toAngles(gx, gy) {
        const c = View.fromViewport((gx / k) * s + ox, (gy / k) * s + oy), X = c.x - W / 2, Y = c.y - H / 2;
        return { yaw: aim.yaw + (X * cr - Y * sr) / ppd, pitch: aim.pitch - (X * sr + Y * cr) / ppd };
      },
      toGrid(yaw, pitch) {
        const dx = wrap180(yaw - aim.yaw) * ppd, dy = -(pitch - aim.pitch) * ppd;
        const v = View.toViewport(W / 2 + dx * cr + dy * sr, H / 2 - dx * sr + dy * cr);
        return { x: ((v.x - ox) / s) * k, y: ((v.y - oy) / s) * k };
      },
    };
  },

  // הטלפון יציב: בלי חבטה בזמן האחרון ובלי סיבוב מהיר
  _steady(now) {
    if (now - (Sensors._lastSwing || 0) < 500 || Sensors._swing) return false;
    const h = Sensors.history;
    if (h.length < 2) return false;
    const a = h[h.length - 1];
    for (let i = h.length - 2; i >= 0 && a.t - h[i].t < 200; i--) {
      if (Math.abs(wrap180(a.yaw - h[i].yaw)) > 1.5 || Math.abs(a.pitch - h[i].pitch) > 1.5) return false;
    }
    return true;
  },

  reset() { this.anchors = []; this._wantCapture = 0; },

  // לקרוא אחרי כיול / איפוס כיוון: צילום עוגנים חדשים ברגע הראשון שהטלפון יציב
  requestCapture(delay = 300) { this.anchors = []; this._wantCapture = performance.now() + delay; },

  _capture(img, aim) {
    const geo = this._geo(aim, img.k);
    const c = geo.toGrid(0, 0);                         // כיוון הרשת/הקיר בתמונה
    const cands = [];
    const { s } = Camera.coverTransform(innerWidth, innerHeight);
    const pxd = Camera.pxPerDeg(innerWidth, innerHeight) / s * img.k;   // פיקסלים בתמונה המוקטנת למעלה
    const sx = 13 * pxd, sy = 10 * pxd;                 // מחפשים עד כ‑13° לצדדים ו‑10° למעלה/למטה
    for (let y = Math.round(c.y - sy); y <= c.y + sy; y += 3) {
      for (let x = Math.round(c.x - sx); x <= c.x + sx; x += 3) {
        const x0 = Math.round(x - T / 2), y0 = Math.round(y - T / 2);
        if (x0 < 2 || y0 < 2 || x0 + T > img.w - 2 || y0 + T > img.h - 2) continue;
        // כמה "קווים אנכיים" יש בטלאי – הם שקובעים את הכיוון לצדדים
        let gx = 0, gy = 0;
        for (let yy = y0; yy < y0 + T; yy++) for (let xx = x0; xx < x0 + T; xx++) {
          const i = yy * img.w + xx, dx = img.g[i + 1] - img.g[i - 1], dy = img.g[i + img.w] - img.g[i - img.w];
          gx += dx * dx; gy += dy * dy;
        }
        cands.push({ x0, y0, score: gx + 0.2 * gy, dist: Math.hypot(x - c.x, y - c.y) });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    const out = [];
    for (const cd of cands) {
      if (out.length >= MAX_ANCHORS) break;
      if (out.some((o) => Math.abs(o.x0 - cd.x0) < T && Math.abs(o.y0 - cd.y0) < T)) continue;
      const tpl = patch(img, cd.x0, cd.y0);
      if (!tpl) continue;
      // ייחודיות: הטלאי לא אמור להתאים לסביבה הקרובה שלו (קיר חלק, אריחים)
      const self = search(img, tpl, cd.x0, cd.y0, 10);
      if (!self || Math.hypot(self.x - cd.x0, self.y - cd.y0) > 1) continue;
      const dir = geo.toAngles(cd.x0 + T / 2, cd.y0 + T / 2);
      out.push({ tpl, x0: cd.x0, y0: cd.y0, yaw: dir.yaw, pitch: dir.pitch, roll: aim.roll || 0, miss: 0 });
    }
    return out;
  },

  // נקרא מלולאת המשחק. calm = אין כדור באוויר (מותר תיקון מלא)
  update(now, calm) {
    if (now < this._next || !this.available()) return;
    this._next = now + PERIOD;
    if (!this._steady(now)) return;
    if (!this._grab) this._grab = grabber();
    const aim = Sensors.aim();
    if (this._wantCapture && now >= this._wantCapture) {
      if (Math.abs(aim.yaw) > 15 || Math.abs(aim.pitch) > 25) return;   // מחכים שהטלפון יופנה שוב לכיוון הרשת
      const img = this._grab(Camera.video);
      this.anchors = this._capture(img, aim);
      this._wantCapture = this.anchors.length ? 0 : now + 1500;          // אין נקודה בולטת – ננסה שוב בהמשך
      this._lastHit = now;
      return;
    }
    if (!this.anchors.length) return;
    const img = this._grab(Camera.video);
    const geo = this._geo(aim, img.k);
    const lost = now - this._lastHit > 3000;
    const r = lost ? 32 : 16;                         // טווח החיפוש (פיקסלים בתמונה המוקטנת, כ‑±7° / ±15°)
    const errs = [];
    for (const a of this.anchors) {
      if (Math.abs(wrap180((aim.roll || 0) - a.roll)) > 12) continue;   // תמונה מסובבת – ההשוואה לא אמינה
      const p = geo.toGrid(a.yaw, a.pitch);
      const x0 = p.x - T / 2, y0 = p.y - T / 2;
      if (x0 < -r || y0 < -r || x0 > img.w - T + r || y0 > img.h - T + r) continue;   // מחוץ לתמונה
      const m = search(img, a.tpl, x0, y0, r);
      if (!m) { a.miss++; continue; }
      a.miss = 0;
      const seen = geo.toAngles(m.x + T / 2, m.y + T / 2);
      const e = wrap180(seen.yaw - a.yaw);              // החיישן חושב שהעוגן ב‑seen, והוא באמת ב‑a.yaw
      if (Math.abs(e) < 16) errs.push(e);
    }
    if (!errs.length) return;
    errs.sort((x, y) => x - y);
    const e = errs[Math.floor(errs.length / 2)];
    this._lastHit = now;
    this.stats.matches++;
    // תיקון הדרגתי; בזמן שכדור באוויר – עדין מאוד, כדי שהכדור לא ייראה קופץ
    const step = calm ? Math.max(-4, Math.min(4, e * 0.6)) : Math.max(-0.4, Math.min(0.4, e * 0.15));
    Sensors.refHeading = wrap180(Sensors.refHeading + step);
    this.stats.corr += step;
  },

  // כיוון הייחוס הוזז מבחוץ (למשל נעילה על השותף): העוגנים נשארים במקומם בעולם
  shifted(deg) { for (const a of this.anchors) a.yaw = wrap180(a.yaw - deg); },
};

Sensors.onNudge = (deg) => Anchor.shifted(deg);
