import { activeLayers, defaultLayers, layerThickness, formatLayerMm, type LayerPreferences, type LayerSettings } from './image-layers';

/** Shared by the Image and Colors steps; changing these controls never starts a worker. */
export function mountLayerControls(host: HTMLElement, nozzle: () => number, get: () => LayerPreferences, set: (p: LayerPreferences) => void, onChange: (valid: boolean) => void) {
  host.className = 'iw-layer-options';
  const fields: { key: keyof LayerSettings; id: string; label: string; min: number; max: number; step: number }[] = [
    { key: 'layerHeight', id: 'layer-height', label: 'Layer height (mm)', min: .04, max: .32, step: .001 },
    { key: 'backingLayers', id: 'backing-layers', label: 'Backing layers', min: 1, max: 100, step: 1 },
    { key: 'colorLayers', id: 'color-layers', label: 'Color layers', min: 1, max: 100, step: 1 },
  ];
  host.innerHTML = `<label class="iw-toggle"><input id="iw-custom-layers" type="checkbox"><span>Customize backing & color layers</span></label><div id="iw-layer-fields">${fields.map(f => `<div class="field numeric-field"><label for="iw-${f.id}">${f.label}</label><div class="numeric-input"><input id="iw-${f.id}" type="number" min="${f.min}" max="${f.max}" step="${f.key === 'layerHeight' ? 'any' : f.step}" data-layer-key="${f.key}"><button type="button" data-layer-reset="${f.key}" aria-label="Reset ${f.label}">↺</button></div><input id="iw-${f.id}-slider" type="range" min="${f.min}" max="${f.max}" step="${f.step}" data-layer-slider="${f.key}" aria-label="${f.label} slider"></div>`).join('')}<p class="hint">Counts are independent; both sections use the same layer height. Keep at least one backing layer to hold color regions together and one color layer for the image.</p></div><p id="iw-layer-summary" class="hint" aria-live="polite"></p><p id="iw-layer-error" class="iw-error" role="alert" hidden></p>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => host.querySelector<T>(`#iw-${id}`)!;
  function refresh(origin?: HTMLInputElement) {
    const p = get(), draft = { ...defaultLayers(nozzle()), ...p.values };
    $<HTMLInputElement>('custom-layers').checked = p.custom; $('layer-fields').hidden = !p.custom;
    for (const f of fields) {
      const number = $<HTMLInputElement>(f.id), slider = $<HTMLInputElement>(f.id + '-slider');
      const max = f.key === 'layerHeight' ? +(nozzle() * .8).toFixed(2) : f.max;
      number.max = slider.max = String(max);
      if (number !== origin) number.value = Number.isFinite(draft[f.key]) ? String(draft[f.key]) : '';
      if (slider !== origin) slider.value = String(draft[f.key]);
      number.disabled = slider.disabled = !p.custom;
      number.setAttribute('aria-invalid', String(p.custom && (!Number.isFinite(draft[f.key]) || draft[f.key] < f.min || draft[f.key] > max || f.key !== 'layerHeight' && !Number.isInteger(draft[f.key]))));
    }
    try {
      const s = activeLayers(nozzle(), p), t = layerThickness(s);
      $('layer-error').hidden = true;
      $('layer-summary').textContent = `${s.backingLayers} backing layers (${formatLayerMm(t.backingThickness)} mm) + ${s.colorLayers} color layers (${formatLayerMm(t.colorThickness)} mm) = ${formatLayerMm(t.totalThickness)} mm total · ${formatLayerMm(s.layerHeight)} mm per layer${p.custom ? '' : ' · nozzle defaults'}.`;
      onChange(true);
    } catch (e) {
      $('layer-summary').textContent = 'Choose valid layer settings before generating the model.';
      $('layer-error').textContent = (e as Error).message; $('layer-error').hidden = false; onChange(false);
    }
  }
  $('custom-layers').addEventListener('change', () => {
    const p = get(); set({ custom: $<HTMLInputElement>('custom-layers').checked, values: p.values ?? defaultLayers(nozzle()) }); refresh();
  });
  host.addEventListener('input', e => {
    const input = e.target as HTMLInputElement, key = (input.dataset.layerKey || input.dataset.layerSlider) as keyof LayerSettings | undefined;
    if (!key) return;
    set({ custom: true, values: { ...defaultLayers(nozzle()), ...get().values, [key]: input.valueAsNumber } }); refresh(input);
  });
  host.addEventListener('click', e => {
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-layer-reset]')?.dataset.layerReset as keyof LayerSettings | undefined;
    if (!key) return;
    set({ ...get(), values: { ...defaultLayers(nozzle()), ...get().values, [key]: defaultLayers(nozzle())[key] } }); refresh();
  });
  refresh(); return { refresh };
}
