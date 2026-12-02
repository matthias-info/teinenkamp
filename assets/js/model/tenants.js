// Unterjähriger Mieterwechsel: Zeiträume, Gradtagszahlen, Aufteilung je Mieter (§ 9b HeizkostenV)
import { addDays, daysIncl, fmtDate, parseDate, round2, share, splitAmount } from "../lib/format.js";
import { tenantCount } from "./fields.js";

// Gradtagszahlen (Promille je Monat, Summe 1000) – übliche Verteiltabelle für Heizkosten bei Nutzerwechsel
export const GRADTAG = [170, 150, 130, 80, 40, 40 / 3, 40 / 3, 40 / 3, 30, 80, 120, 160];
export function gradtag(from, to) {
  let sum = 0;
  for (let d = new Date(from); d <= to; d = addDays(d, 1))
    sum += GRADTAG[d.getMonth()] / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return sum;
}

// Mieter einer Wohnung mit Zeitraum und Verbrauch. Ohne Wechsel: ein Mieter für den ganzen Zeitraum.
export function tenantSegments(v, u) {
  const Cap = u === "eg" ? "Eg" : "Og";
  const from = parseDate(v.periodFrom), to = parseDate(v.periodTo);
  const n = tenantCount(v, u);
  if (n === 1) return [{ u, i:1, n, nameId:"tenant" + Cap, name:v["tenant" + Cap], from, to,
    days: from && to ? daysIncl(from, to) : null, heat:v["heat" + Cap], ww:v["ww" + Cap], prepay:v["gasPrepay" + Cap] }];
  const segs = [];
  let start = from, heatSum = 0, wwSum = 0;
  for (let i = 1; i <= n; i++) {
    const last = i === n;
    const end = last ? to : parseDate(v[`${u}T${i}Out`]);
    const heat = last ? v["heat" + Cap] - heatSum : v[`${u}T${i}Heat`];
    const ww = last ? v["ww" + Cap] - wwSum : v[`${u}T${i}Ww`];
    heatSum += heat; wwSum += ww;
    segs.push({ u, i, n, nameId:`${u}T${i}Name`, name:v[`${u}T${i}Name`], from:start, to:end,
      days: start && end ? daysIncl(start, end) : null, heat, ww, prepay:v[`${u}T${i}Prepay`] || 0 });
    start = end ? addDays(end, 1) : null;
  }
  return segs;
}


// ---------- Aufteilung je Mieter (§ 9b HeizkostenV) ----------
export const overlapDays = (a, b) => {
  if (!a.from || !a.to || !b.from || !b.to) return 0;
  const s0 = a.from > b.from ? a.from : b.from, e0 = a.to < b.to ? a.to : b.to;
  return e0 >= s0 ? daysIncl(s0, e0) : 0;
};

export function computeTenants(r) {
  const v = r.v;
  const from = parseDate(v.periodFrom), to = parseDate(v.periodTo);
  const periodDays = from && to ? daysIncl(from, to) : null;
  const periodGt = from && to ? gradtag(from, to) : null;
  const t = { periodDays, periodGt };
  for (const u of ["eg", "og"]) {
    const Cap = u === "eg" ? "Eg" : "Og";
    const segs = tenantSegments(v, u), n = segs.length;
    const heatU = v["heat" + Cap], wwU = v["ww" + Cap], dU = r["d" + Cap];
    const segD = segs.map(sg => sg.heat + v.wwHeatTotal * share(sg.ww, r.wwM3));
    const one = [1];
    const day = n === 1 ? one : segs.map(sg => sg.days / periodDays);
    const gt = n === 1 ? one : segs.map(sg => gradtag(sg.from, sg.to) / periodGt);
    const heat = n === 1 ? one : heatU > 0 ? segs.map(sg => sg.heat / heatU) : gt;
    const ww = n === 1 ? one : wwU > 0 ? segs.map(sg => sg.ww / wwU) : day;
    const d = n === 1 ? one : dU > 0 ? segD.map(x => x / dU) : day;
    const parts = {
      heatBase: splitAmount(r["heatBase" + Cap], gt),
      heatUse: splitAmount(r["heatUse" + Cap], heat),
      wwBase: splitAmount(r["wwBase" + Cap], day),
      wwUse: splitAmount(r["wwUse" + Cap], ww),
      co2: splitAmount(r["co2" + Cap], d),
      freshWw: splitAmount(wwU * v.freshPrice, ww),
      refillFresh: splitAmount(r.refillFresh / 2, day),
      wasteWw: splitAmount(wwU * v.wastePrice, ww),
      refillWaste: splitAmount(r.refillWaste / 2, day),
      elHeat: splitAmount(r["elHeat" + Cap], d),
      light: splitAmount(r.elRestCost / 2, day),
    };
    segs.forEach((sg, k) => {
      for (const key in parts) sg[key] = parts[key][k];
      sg.share = { day:day[k], gt:gt[k], heat:heat[k], ww:ww[k], d:d[k] };
      sg.gtVal = n > 1 ? gradtag(sg.from, sg.to) : null;
      sg.kwh = segD[k];
      sg.ds = share(segD[k], r.dEg + r.dOg);
      sg.gas = round2(sg.heatBase + sg.heatUse + sg.wwBase + sg.wwUse);
      sg.total = round2(sg.gas + sg.co2);
      sg.prepayR = round2(sg.prepay);
      sg.balance = round2(sg.total - sg.prepayR);   // > 0 Nachzahlung, < 0 Guthaben
      sg.water = round2(sg.freshWw + sg.refillFresh + sg.wasteWw + sg.refillWaste);
      sg.el = round2(sg.elHeat + sg.light);
      sg.util = round2(sg.water + sg.el);
      sg.refundTo = []; sg.refundFrom = [];
    });
    t[u] = segs;
  }
  // Erstattung OG -> EG: jeder OG-Mieter an den EG-Mieter, der im selben Zeitraum vorgelegt hat
  t.og.forEach(o => {
    const w = t.eg.length === 1 ? [1] : t.eg.map(e => share(overlapDays(o, e), o.days));
    splitAmount(o.util, w).forEach((amount, k) => {
      const e = t.eg[k];
      o.refundTo.push({ seg:e, amount, days:overlapDays(o, e) });
      e.refundFrom.push({ seg:o, amount, days:overlapDays(o, e) });
    });
  });
  return t;
}
export const segLabel = sg => (sg.n > 1 ? `${sg.u.toUpperCase()} (${sg.name}, ${fmtDate(sg.from)} – ${fmtDate(sg.to)})` : sg.u.toUpperCase());
