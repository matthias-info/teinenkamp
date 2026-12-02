// Formatierung, Zahlen, Datum – reine Hilfsfunktionen ohne DOM

export const isPlaceholder = s => /^\[.*\]$/.test(String(s ?? "").trim());

export const DAY = 864e5;
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const daysIncl = (a, b) => Math.round((b - a) / DAY) + 1;
export const fmtDate = d => (d ? d.toLocaleDateString("de-DE", { day:"2-digit", month:"2-digit", year:"numeric" }) : "");

// "TT.MM.JJJJ" -> Date (nur echte Kalenderdaten), sonst null
export function parseDate(s) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 ? d : null;
}
export const eur = v => v.toLocaleString("de-DE", { style:"currency", currency:"EUR" });
export const num = (v, d = 2) => v.toLocaleString("de-DE", { minimumFractionDigits:d, maximumFractionDigits:d });
export const pct = v => `${num(v * 100)} %`;
export const share = (p, t) => t > 0 ? p / t : 0;
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));

export const round2 = x => Math.round((x + Math.sign(x) * Number.EPSILON) * 100) / 100;
// Betrag nach Anteilen aufteilen; gerundete Teile ergeben exakt den gerundeten Gesamtbetrag
export function splitAmount(total, shares) {
  const T = round2(total);
  let acc = 0;
  return shares.map((sh, k) => {
    if (k === shares.length - 1) return round2(T - acc);
    const x = round2(total * sh); acc += x; return x;
  });
}
