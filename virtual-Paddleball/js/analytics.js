// מדידת שימוש ב-Google Analytics, עם מצב הסכמה (Consent Mode).
// עד שהשחקן מסכים לא נשמרות עוגיות: Google מקבלת רק אותות אנונימיים בלי מזהה.
// הבחירה נשמרת בטלפון ואפשר לשנות אותה בעמוד הפרטיות.
import { GA_ID } from './config.js?v=80d976ea';

const KEY = 'vm-consent';
const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export const Analytics = {
  on: false,

  init() {
    if (!/^G-[A-Z0-9]{4,}$/.test(GA_ID)) return;
    this.on = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    const yes = get() === 'yes';
    gtag('consent', 'default', {
      analytics_storage: yes ? 'granted' : 'denied',
      ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    });
    gtag('js', new Date());
    // הכתובת בלי קוד ההזמנה למשחק (רק ספונסר, אם יש)
    const brand = new URLSearchParams(location.search).get('brand');
    gtag('config', GA_ID, { page_location: location.origin + location.pathname + (brand ? `?brand=${encodeURIComponent(brand)}` : '') });
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(s);
  },

  // צריך להציג את חלון ההסכמה?
  needsConsent() { return this.on && !get(); },

  setConsent(yes) {
    try { localStorage.setItem(KEY, yes ? 'yes' : 'no'); } catch {}
    if (this.on) gtag('consent', 'update', { analytics_storage: yes ? 'granted' : 'denied' });
  },

  event(name, params = {}) {
    if (this.on) try { gtag('event', name, params); } catch {}
  },
};
