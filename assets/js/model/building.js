// Cost split of the whole building for one billing period:
//   gas without CO₂ → heating / hot water by delivered heat (§ 9 HeizkostenV),
//   each block 30 % by floor area and 70 % by consumption (§§ 7, 8 HeizkostenV),
//   CO₂ costs between landlord and tenants by the CO2KostAufG stages,
//   water and common electricity (metered at the EG) between both units.

import { share } from "../lib/numbers.js";
import { UNIT_KEYS, unitField } from "./units.js";

const BASE_SHARE = 0.3;    // fixed costs, split by floor area
const USAGE_SHARE = 0.7;   // consumption costs, split by metered usage

/** CO2KostAufG stages by kg CO₂ per m² and year; `tenant` is the share the tenants carry. */
export const CO2_STAGES = [
  { max: 12, tenant: 1.00, label: "< 12 kg CO₂/m²/a" },
  { max: 17, tenant: 0.90, label: "12 bis < 17 kg CO₂/m²/a" },
  { max: 22, tenant: 0.80, label: "17 bis < 22 kg CO₂/m²/a" },
  { max: 27, tenant: 0.70, label: "22 bis < 27 kg CO₂/m²/a" },
  { max: 32, tenant: 0.60, label: "27 bis < 32 kg CO₂/m²/a" },
  { max: 37, tenant: 0.50, label: "32 bis < 37 kg CO₂/m²/a" },
  { max: 42, tenant: 0.40, label: "37 bis < 42 kg CO₂/m²/a" },
  { max: 47, tenant: 0.30, label: "42 bis < 47 kg CO₂/m²/a" },
  { max: 52, tenant: 0.20, label: "47 bis < 52 kg CO₂/m²/a" },
  { max: Infinity, tenant: 0.05, label: "≥ 52 kg CO₂/m²/a" },
].map(stage => ({ ...stage, landlord: 1 - stage.tenant }));

/**
 * The app only estimates the heating electricity. The common meter is the measured upper bound,
 * minus a minimum share reserved for the lighting.
 */
export function limitHeatingPower(values) {
  const heatCap = Math.max(0, values.electricityTotal * (1 - values.lightShare / 100));
  const heatKwh = Math.min(values.heatingElectricity, heatCap);
  return {
    heatCap,
    heatKwh,
    heatCorrected: values.heatingElectricity > heatCap,
    heatFactor: values.heatingElectricity > 0 ? heatKwh / values.heatingElectricity : 1,
  };
}

/**
 * Splits all costs of the building between EG and OG.
 * Building-wide figures live on the result, per-unit figures in result.units.eg / result.units.og.
 */
export function computeBuilding(values) {
  const v = values;
  const b = { values: v, units: {} };
  const units = UNIT_KEYS.map(key => (b.units[key] = { key }));
  const [eg, og] = units;

  // Floor area
  b.totalArea = v.areaEg + v.areaOg;
  eg.area = v.areaEg; og.area = v.areaOg;
  eg.areaShare = share(v.areaEg, b.totalArea);
  og.areaShare = 1 - eg.areaShare;

  // Gas without CO₂, split into heating and hot water by delivered heat
  b.heatTotal = v.heatEg + v.heatOg;
  b.delivered = b.heatTotal + v.wwHeatTotal;
  b.netGas = v.gasCost - v.co2Cost;
  b.heatPool = b.delivered > 0 ? b.netGas * share(b.heatTotal, b.delivered) : 0;
  b.wwPool = b.delivered > 0 ? b.netGas * share(v.wwHeatTotal, b.delivered) : 0;

  b.heatBasePool = b.heatPool * BASE_SHARE;
  b.heatUsePool = b.heatPool * USAGE_SHARE;
  b.wwM3 = v.wwEg + v.wwOg;
  b.wwBasePool = b.wwPool * BASE_SHARE;
  b.wwUsePool = b.wwPool * USAGE_SHARE;

  for (const u of units) {
    u.heat = v[unitField("heat", u.key)];
    u.ww = v[unitField("ww", u.key)];
    u.heatShare = share(u.heat, b.heatTotal);
    u.wwShare = share(u.ww, b.wwM3);
    u.heatBase = b.heatBasePool * u.areaShare;
    u.heatUse = b.heatUsePool * u.heatShare;
    u.heatCost = u.heatBase + u.heatUse;
    u.wwBase = b.wwBasePool * u.areaShare;
    u.wwUse = b.wwUsePool * u.wwShare;
    u.wwCost = u.wwBase + u.wwUse;
    u.gas = u.heatCost + u.wwCost;
  }

  // Water: hot water by consumption, the rest (refilling the heating circuit) 50/50
  b.refill = Math.max(0, v.feedWater - b.wwM3);
  b.freshTotal = v.feedWater * v.freshPrice;
  b.wasteTotal = v.feedWater * v.wastePrice;
  b.refillFresh = b.refill * v.freshPrice;
  b.refillWaste = b.refill * v.wastePrice;
  for (const u of units) u.water = u.ww * (v.freshPrice + v.wastePrice) + (b.refillFresh + b.refillWaste) / 2;

  // Common electricity: heating part by heat demand, lighting 50/50
  Object.assign(b, limitHeatingPower(v));
  b.restKwh = Math.max(0, v.electricityTotal - b.heatKwh);
  b.elTotalCost = v.electricityTotal * v.electricityPrice;
  b.elHeatCost = b.heatKwh * v.electricityPrice;
  b.elRestCost = b.restKwh * v.electricityPrice;
  // Heat demand = heating heat + the unit's share of the hot-water heat
  for (const u of units) u.demand = u.heat + v.wwHeatTotal * u.wwShare;
  const totalDemand = eg.demand + og.demand;
  for (const u of units) {
    u.demandShare = share(u.demand, totalDemand);
    u.elHeat = b.elHeatCost * u.demandShare;
    u.electricity = b.elRestCost / 2 + u.elHeat;
  }

  // CO₂ costs (CO2KostAufG); the tenants' part is split by heat demand
  b.specCo2 = v.co2Kg > 0 ? (v.co2Kg / b.totalArea) * (12 / v.billingMonths) : 0;
  b.stage = CO2_STAGES.find(stage => b.specCo2 < stage.max);
  b.co2Tenant = v.co2Cost * b.stage.tenant;
  b.co2Landlord = v.co2Cost * b.stage.landlord;
  for (const u of units) {
    u.co2 = b.co2Tenant * u.demandShare;
    u.total = u.gas + u.co2 + u.water + u.electricity;
  }
  return b;
}
