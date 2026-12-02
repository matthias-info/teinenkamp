// The two dwelling units of the building and the per-unit / per-tenant field naming scheme.

export const UNIT_KEYS = ["eg", "og"];

export const UNITS = {
  eg: { key: "eg", label: "EG", suffix: "Eg", floor: "Erdgeschoss" },
  og: { key: "og", label: "OG", suffix: "Og", floor: "Obergeschoss" },
};

/** Id of a per-unit input, e.g. unitField("heat", "og") → "heatOg". */
export const unitField = (base, unit) => base + UNITS[unit].suffix;

/** Id of a per-tenant input in the tenant-change step, e.g. tenantField("eg", 2, "Out") → "egT2Out". */
export const tenantField = (unit, index, key) => `${unit}T${index}${key}`;

/** Up to three tenants per unit and billing period (two changes). */
export const MAX_TENANTS = 3;

/** Whether the user reported a tenant change for this unit. */
export const hasTenantChange = (values, unit) => values.changeMode === "both" || values.changeMode === unit;

/** Number of tenants of a unit within the billing period (1 without a change). */
export const tenantCount = (values, unit) =>
  hasTenantChange(values, unit) ? (values[unit + "Count"] === "3" ? 3 : 2) : 1;
