// Tenant changes during the billing period (§ 9b HeizkostenV).
//
// Each unit is split into consecutive tenancies. Consumption costs follow the interim meter
// reading, heating base costs follow degree-day figures (Gradtagszahlen), hot-water base costs
// and other 50/50 items follow the number of days. Every amount is split in cents so that the
// tenants of a unit add up exactly to the unit's (rounded) amount.

import { addDays, daysInMonth, daysInclusive, formatDate, parseDate } from "../lib/dates.js";
import { round2, share, splitAmount } from "../lib/numbers.js";
import { UNIT_KEYS, UNITS, tenantCount, tenantField, unitField } from "./units.js";

/** Degree-day figures per month in per mille (sum 1000), the usual table for heating costs. */
export const GRADTAG_PERMILLE = [170, 150, 130, 80, 40, 40 / 3, 40 / 3, 40 / 3, 30, 80, 120, 160];

/** Degree-day per mille between two dates (both included); partial months are counted per day. */
export function gradtagPermille(from, to) {
  let sum = 0;
  for (let day = new Date(from); day <= to; day = addDays(day, 1))
    sum += GRADTAG_PERMILLE[day.getMonth()] / daysInMonth(day);
  return sum;
}

/**
 * Tenancies of one unit with period and consumption.
 * Without a change there is a single tenancy covering the whole billing period.
 * The last tenant gets the remaining consumption (annual value minus predecessors).
 */
export function tenanciesOf(values, unit) {
  const v = values;
  const from = parseDate(v.periodFrom), to = parseDate(v.periodTo);
  const count = tenantCount(v, unit);
  const annualHeat = v[unitField("heat", unit)], annualWw = v[unitField("ww", unit)];

  if (count === 1) {
    return [{
      unit, index: 1, count, nameFieldId: unitField("tenant", unit), name: v[unitField("tenant", unit)],
      from, to, days: from && to ? daysInclusive(from, to) : null,
      heat: annualHeat, ww: annualWw, prepay: v[unitField("gasPrepay", unit)],
    }];
  }

  const tenancies = [];
  let start = from, heatBefore = 0, wwBefore = 0;
  for (let index = 1; index <= count; index++) {
    const isLast = index === count;
    const field = key => v[tenantField(unit, index, key)];
    const end = isLast ? to : parseDate(field("Out"));
    const heat = isLast ? annualHeat - heatBefore : field("Heat");
    const ww = isLast ? annualWw - wwBefore : field("Ww");
    heatBefore += heat;
    wwBefore += ww;
    tenancies.push({
      unit, index, count, nameFieldId: tenantField(unit, index, "Name"), name: field("Name"),
      from: start, to: end, days: start && end ? daysInclusive(start, end) : null,
      heat, ww, prepay: field("Prepay") || 0,
    });
    start = end ? addDays(end, 1) : null;   // the next tenant moves in the following day
  }
  return tenancies;
}

/** Days two tenancies have in common. */
export function overlapDays(a, b) {
  if (!a.from || !a.to || !b.from || !b.to) return 0;
  const start = a.from > b.from ? a.from : b.from;
  const end = a.to < b.to ? a.to : b.to;
  return end >= start ? daysInclusive(start, end) : 0;
}

/** Cost items of a unit and the key each one is split by among its tenants. */
const SPLIT_ITEMS = [
  ["heatBase", u => u.heatBase, "gradtag"],
  ["heatUse", u => u.heatUse, "heat"],
  ["wwBase", u => u.wwBase, "day"],
  ["wwUse", u => u.wwUse, "ww"],
  ["co2", u => u.co2, "demand"],
  ["freshWw", (u, b) => u.ww * b.values.freshPrice, "ww"],
  ["refillFresh", (u, b) => b.refillFresh / 2, "day"],
  ["wasteWw", (u, b) => u.ww * b.values.wastePrice, "ww"],
  ["refillWaste", (u, b) => b.refillWaste / 2, "day"],
  ["elHeat", u => u.elHeat, "demand"],
  ["light", (u, b) => b.elRestCost / 2, "day"],
];

/**
 * Splits every unit of the building result among its tenants.
 * Returns { periodDays, periodGradtag, eg: [tenancy…], og: [tenancy…] }.
 */
export function splitByTenant(building) {
  const b = building, v = b.values;
  const from = parseDate(v.periodFrom), to = parseDate(v.periodTo);
  const result = {
    periodDays: from && to ? daysInclusive(from, to) : null,
    periodGradtag: from && to ? gradtagPermille(from, to) : null,
  };

  for (const key of UNIT_KEYS) {
    const unit = b.units[key];
    const tenancies = tenanciesOf(v, key);
    const single = tenancies.length === 1;
    const demands = tenancies.map(t => t.heat + v.wwHeatTotal * share(t.ww, b.wwM3));

    // Share of each tenant per split key; a single tenant always gets 100 %.
    const byDays = single ? [1] : tenancies.map(t => t.days / result.periodDays);
    const byGradtag = single ? [1] : tenancies.map(t => gradtagPermille(t.from, t.to) / result.periodGradtag);
    const shares = {
      day: byDays,
      gradtag: byGradtag,
      heat: single ? [1] : unit.heat > 0 ? tenancies.map(t => t.heat / unit.heat) : byGradtag,
      ww: single ? [1] : unit.ww > 0 ? tenancies.map(t => t.ww / unit.ww) : byDays,
      demand: single ? [1] : unit.demand > 0 ? demands.map(d => d / unit.demand) : byDays,
    };

    const parts = Object.fromEntries(SPLIT_ITEMS.map(([item, amountOf, by]) => [item, splitAmount(amountOf(unit, b), shares[by])]));

    tenancies.forEach((t, k) => {
      for (const item in parts) t[item] = parts[item][k];
      t.shares = Object.fromEntries(Object.entries(shares).map(([by, list]) => [by, list[k]]));
      t.gradtag = single ? null : gradtagPermille(t.from, t.to);
      t.demand = demands[k];
      t.demandShare = share(demands[k], b.units.eg.demand + b.units.og.demand);
      t.gas = round2(t.heatBase + t.heatUse + t.wwBase + t.wwUse);
      t.total = round2(t.gas + t.co2);
      t.prepayment = round2(t.prepay);
      t.balance = round2(t.total - t.prepayment);   // > 0: tenant pays, < 0: credit
      t.water = round2(t.freshWw + t.refillFresh + t.wasteWw + t.refillWaste);
      t.electricity = round2(t.elHeat + t.light);
      t.utilities = round2(t.water + t.electricity);
      t.refundTo = [];
      t.refundFrom = [];
    });
    result[key] = tenancies;
  }

  // The EG pays water and electricity first. Each OG tenant refunds the EG tenant(s)
  // in proportion to the days they lived in the house at the same time.
  for (const og of result.og) {
    const weights = result.eg.length === 1 ? [1] : result.eg.map(eg => share(overlapDays(og, eg), og.days));
    splitAmount(og.utilities, weights).forEach((amount, k) => {
      const eg = result.eg[k], days = overlapDays(og, eg);
      og.refundTo.push({ tenancy: eg, amount, days });
      eg.refundFrom.push({ tenancy: og, amount, days });
    });
  }
  return result;
}

/** "EG" without a change, otherwise "EG (Name, 01.01.2025 – 30.06.2025)". */
export const tenancyLabel = t =>
  t.count > 1 ? `${UNITS[t.unit].label} (${t.name}, ${formatDate(t.from)} – ${formatDate(t.to)})` : UNITS[t.unit].label;
