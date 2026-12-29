// חסות: פס פרסום על הרשת (ועל הקיר) ולוגו על המטקה.
// הספונסר נבחר לפי הקישור: ‎?brand=<שם>‎ טוען את brands/<שם>.json. רק ספונסרים שיש להם קובץ
// באתר יכולים להופיע – שם אחר בקישור פשוט מחזיר את המשחק הרגיל. ‎?brand=none‎ מבטל.
// המשחק זוכר את הספונסר האחרון (לאפליקציה מותקנת) עד תאריך הסיום שבקובץ (until).
const ID_RE = /^[a-z0-9-]{1,40}$/;
const KEY = 'vm-brand';

function expired(d) { return d.until && Date.now() > Date.parse(d.until + 'T23:59:59'); }

function loadImg(src) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img); img.onerror = () => res(null);
    img.src = src;
  });
}

export const Brand = {
  id: null, data: null, logo: null,

  async load(id, remember = true) {
    if (!id || !ID_RE.test(id)) return false;
    try {
      const r = await fetch(`brands/${id}.json?v=93277f0d`, { cache: 'no-cache' });
      if (!r.ok) return false;
      const d = await r.json();
      if (d.none) return false;                       // default.json בלי ספונסר
      if (expired(d)) { this.clear(); return false; }
      this.logo = d.logo ? await loadImg(`brands/${d.logo}?v=93277f0d`) : null;
      this.id = id; this.data = d;
      if (remember) try { localStorage.setItem(KEY, id); } catch {}
      return true;
    } catch { return false; }
  },

  clear() {
    this.id = null; this.data = null; this.logo = null;
    try { localStorage.removeItem(KEY); } catch {}
  },

  async init() {
    const q = new URLSearchParams(location.search).get('brand');
    if (q === 'none') { this.clear(); return; }
    if (q && await this.load(q)) return;
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch {}
    if (saved && await this.load(saved)) return;
    await this.load('default', false);     // חסות כללית, אם קיים brands/default.json
  },

  // תוכן הפס בתוך מלבן (בפיקסלים של הפאנל): לוגו אם יש, אחרת טקסט.
  // tag (לא חובה): כיתוב קטן ליד הלוגו, למשל "Advertise here"
  drawPanel(ctx, w, h) {
    const n = this.data.net || {};
    ctx.fillStyle = n.bg || '#111';
    ctx.fillRect(0, 0, w, h);
    const tag = this.data.tag;
    const mw = tag ? w * 0.6 : w;                    // הרוחב שנשאר ללוגו
    if (this.logo) {
      const k = Math.min((mw * 0.9) / this.logo.width, (h * 0.8) / this.logo.height);
      const lw = this.logo.width * k, lh = this.logo.height * k;
      ctx.drawImage(this.logo, (mw - lw) / 2, (h - lh) / 2, lw, lh);
    } else {
      ctx.fillStyle = n.fg || '#fff';
      ctx.font = `900 ${h * 0.62}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n.text || this.data.name || '', mw / 2, h / 2, mw * 0.92);
    }
    if (tag) {
      ctx.fillStyle = n.tagColor || n.fg || '#fff';
      ctx.globalAlpha *= 0.85;
      ctx.font = `600 ${h * 0.3}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tag, mw + (w - mw) / 2, h / 2, (w - mw) * 0.92);
    }
  },

  // פס על משטח אנכי במרחק Y (רשת או קיר), מחולק לפאנלים כדי שהפרספקטיבה תיראה נכון
  drawBand(ctx, pt, x0, x1, zBot, zTop, panelW = 0.8) {
    if (!this.data) return;
    const n = Math.max(1, Math.round((x1 - x0) / panelW));
    const pw = (x1 - x0) / n;
    const PX = 200, PY = PX * (zTop - zBot) / pw;   // גודל הפאנל ביחידות ציור
    for (let i = 0; i < n; i++) {
      const xa = x0 + i * pw, xb = xa + pw;
      const p00 = pt(xa, zTop), p10 = pt(xb, zTop), p01 = pt(xa, zBot);
      if (![p00, p10, p01].every(p => isFinite(p.x) && isFinite(p.y))) continue;
      ctx.save();
      ctx.transform((p10.x - p00.x) / PX, (p10.y - p00.y) / PX, (p01.x - p00.x) / PY, (p01.y - p00.y) / PY, p00.x, p00.y);
      ctx.globalAlpha = 0.92;
      this.drawPanel(ctx, PX, PY);
      ctx.restore();
    }
  },

  // לוגו על גב המטקה, בחלק העליון (כדי שהכוונת באמצע תישאר גלויה)
  drawRacket(ctx, x, y, r) {
    if (!this.data) return;
    const rk = this.data.racket || {};
    ctx.save();
    ctx.globalAlpha = 0.85;
    const w = r * 1.1, h = r * 0.42, cy = y - r * 0.52;
    if (this.logo) {
      const k = Math.min(w / this.logo.width, h / this.logo.height);
      ctx.drawImage(this.logo, x - this.logo.width * k / 2, cy - this.logo.height * k / 2, this.logo.width * k, this.logo.height * k);
    } else {
      ctx.fillStyle = rk.fg || '#fff';
      ctx.font = `900 ${h * 0.75}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(rk.text || this.data.name || '', x, cy, w);
    }
    ctx.restore();
  },
};
