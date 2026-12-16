export interface LayerSettings { layerHeight: number; backingLayers: number; colorLayers: number }
export interface LayerPreferences { custom: boolean; values?: LayerSettings }

export function formatLayerMm(value: number) {
  const [whole, fraction] = value.toFixed(6).split('.');
  return `${whole}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
}

export function activeLayers(nozzle: number, preferences: LayerPreferences): LayerSettings {
  return validateLayers(nozzle, preferences.custom ? preferences.values : undefined);
}

export function defaultLayers(nozzle: number): LayerSettings {
  return { layerHeight: nozzle === .2 ? .1 : .2, backingLayers: 7, colorLayers: 3 };
}

export function validateLayers(nozzle: number, value: unknown = defaultLayers(nozzle)): LayerSettings {
  if (![.2, .4].includes(nozzle)) throw new Error('Choose a 0.2 or 0.4 mm nozzle.');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid layer settings.');
  const s = value as LayerSettings, maximum = +(nozzle * .8).toFixed(2);
  if (!Number.isFinite(s.layerHeight) || s.layerHeight < .04 || s.layerHeight > maximum + 1e-9)
    throw new Error(`Layer height must be between 0.04 and ${maximum.toFixed(2)} mm for the ${nozzle} mm nozzle.`);
  for (const [key, name] of [['backingLayers', 'Backing'], ['colorLayers', 'Color']] as const)
    if (!Number.isInteger(s[key]) || s[key] < 1 || s[key] > 100) throw new Error(`${name} layers must be a whole number from 1 to 100.`);
  return { layerHeight: s.layerHeight, backingLayers: s.backingLayers, colorLayers: s.colorLayers };
}

// Completed sessions saved before layer customization contain the original 7/3 stack.
export function modelLayers(model: { nozzle: number; layer: number; backingLayers?: number; colorLayers?: number }): LayerSettings {
  return validateLayers(model.nozzle, { layerHeight: model.layer, backingLayers: model.backingLayers ?? 7, colorLayers: model.colorLayers ?? 3 });
}

export function layerThickness(s: LayerSettings) {
  const backingThickness = +(s.backingLayers * s.layerHeight).toFixed(6), colorThickness = +(s.colorLayers * s.layerHeight).toFixed(6);
  return { backingThickness, colorThickness, totalThickness: +(backingThickness + colorThickness).toFixed(6) };
}
