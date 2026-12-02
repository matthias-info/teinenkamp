// Kostenaufteilung des Gebäudes (HeizkostenV 30/70, CO2KostAufG, Wasser, Strom)
import { share } from "../lib/format.js";

export const stages = [
  { max:12, tenant:1.00, label:"< 12 kg CO₂/m²/a" },
  { max:17, tenant:0.90, label:"12 bis < 17 kg CO₂/m²/a" },
  { max:22, tenant:0.80, label:"17 bis < 22 kg CO₂/m²/a" },
  { max:27, tenant:0.70, label:"22 bis < 27 kg CO₂/m²/a" },
  { max:32, tenant:0.60, label:"27 bis < 32 kg CO₂/m²/a" },
  { max:37, tenant:0.50, label:"32 bis < 37 kg CO₂/m²/a" },
  { max:42, tenant:0.40, label:"37 bis < 42 kg CO₂/m²/a" },
  { max:47, tenant:0.30, label:"42 bis < 47 kg CO₂/m²/a" },
  { max:52, tenant:0.20, label:"47 bis < 52 kg CO₂/m²/a" },
  { max:Infinity, tenant:0.05, label:"≥ 52 kg CO₂/m²/a" },
].map(s => ({ ...s, landlord: 1 - s.tenant }));


// ---------- Berechnung (reine Logik) ----------
// Die App schätzt den Heizungsstrom nur. Der Zähler ist die gemessene Obergrenze,
// davon wird ein Mindestanteil für die Beleuchtung freigehalten.
export function heatingPower(v) {
  const heatCap = Math.max(0, v.electricityTotal * (1 - v.lightShare / 100));
  const heatKwh = Math.min(v.heatingElectricity, heatCap);
  return {
    heatCap, heatKwh,
    heatCorrected: v.heatingElectricity > heatCap,
    heatFactor: v.heatingElectricity > 0 ? heatKwh / v.heatingElectricity : 1,
  };
}

export function compute(v) {
  const r = { v };
  r.totalArea = v.areaEg + v.areaOg;
  r.aEg = share(v.areaEg, r.totalArea); r.aOg = 1 - r.aEg;

  r.heatTotal = v.heatEg + v.heatOg;
  r.delivered = r.heatTotal + v.wwHeatTotal;
  r.netGas = v.gasCost - v.co2Cost;
  r.heatPool = r.delivered > 0 ? r.netGas * share(r.heatTotal, r.delivered) : 0;
  r.wwPool = r.delivered > 0 ? r.netGas * share(v.wwHeatTotal, r.delivered) : 0;

  r.heatBasePool = r.heatPool * 0.3; r.heatUsePool = r.heatPool * 0.7;
  r.hsEg = share(v.heatEg, r.heatTotal); r.hsOg = share(v.heatOg, r.heatTotal);
  r.heatBaseEg = r.heatBasePool * r.aEg; r.heatBaseOg = r.heatBasePool * r.aOg;
  r.heatUseEg = r.heatUsePool * r.hsEg; r.heatUseOg = r.heatUsePool * r.hsOg;
  r.heatEgCost = r.heatBaseEg + r.heatUseEg; r.heatOgCost = r.heatBaseOg + r.heatUseOg;

  r.wwM3 = v.wwEg + v.wwOg;
  r.wwBasePool = r.wwPool * 0.3; r.wwUsePool = r.wwPool * 0.7;
  r.wsEg = share(v.wwEg, r.wwM3); r.wsOg = share(v.wwOg, r.wwM3);
  r.wwBaseEg = r.wwBasePool * r.aEg; r.wwBaseOg = r.wwBasePool * r.aOg;
  r.wwUseEg = r.wwUsePool * r.wsEg; r.wwUseOg = r.wwUsePool * r.wsOg;
  r.wwEgCost = r.wwBaseEg + r.wwUseEg; r.wwOgCost = r.wwBaseOg + r.wwUseOg;

  r.gasEg = r.heatEgCost + r.wwEgCost; r.gasOg = r.heatOgCost + r.wwOgCost;

  r.refill = Math.max(0, v.feedWater - r.wwM3);
  r.freshTotal = v.feedWater * v.freshPrice; r.wasteTotal = v.feedWater * v.wastePrice;
  r.refillFresh = r.refill * v.freshPrice; r.refillWaste = r.refill * v.wastePrice;
  r.waterEg = v.wwEg * (v.freshPrice + v.wastePrice) + (r.refillFresh + r.refillWaste) / 2;
  r.waterOg = v.wwOg * (v.freshPrice + v.wastePrice) + (r.refillFresh + r.refillWaste) / 2;

  Object.assign(r, heatingPower(v));
  r.restKwh = Math.max(0, v.electricityTotal - r.heatKwh);
  r.elTotalCost = v.electricityTotal * v.electricityPrice;
  r.elHeatCost = r.heatKwh * v.electricityPrice;
  r.elRestCost = r.restKwh * v.electricityPrice;
  r.dEg = v.heatEg + v.wwHeatTotal * r.wsEg; r.dOg = v.heatOg + v.wwHeatTotal * r.wsOg;
  r.dsEg = share(r.dEg, r.dEg + r.dOg); r.dsOg = share(r.dOg, r.dEg + r.dOg);
  r.elHeatEg = r.elHeatCost * r.dsEg; r.elHeatOg = r.elHeatCost * r.dsOg;
  r.elEg = r.elRestCost / 2 + r.elHeatEg; r.elOg = r.elRestCost / 2 + r.elHeatOg;

  r.specCo2 = v.co2Kg > 0 ? (v.co2Kg / r.totalArea) * (12 / v.billingMonths) : 0;
  r.stage = stages.find(s => r.specCo2 < s.max);
  r.co2Tenant = v.co2Cost * r.stage.tenant; r.co2Landlord = v.co2Cost * r.stage.landlord;
  r.co2Eg = r.co2Tenant * r.dsEg; r.co2Og = r.co2Tenant * r.dsOg;

  r.gasTotEg = r.gasEg + r.co2Eg; r.gasTotOg = r.gasOg + r.co2Og;
  r.balEg = r.gasTotEg - v.gasPrepayEg; r.balOg = r.gasTotOg - v.gasPrepayOg;
  r.totEg = r.gasTotEg + r.waterEg + r.elEg; r.totOg = r.gasTotOg + r.waterOg + r.elOg;
  r.ogToEg = r.waterOg + r.elOg;
  return r;
}
