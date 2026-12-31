import './image-workshop.css';
import { basicSwatches, detectPalette, mapRaster, rasterSize, rgb, suggestedBackground } from './image-colors';
import type { Raster, Model } from './image-model';
import { modelSize, imagePlacement, type Aspect, type Detail } from './image-composition';
import { readSvg, svgLayers, mapVector, type SvgImage, type VectorImage } from './image-vector';
import type { PieceLayout } from './image-layout';
import { type Pattern } from './geometry';
import { defaults, type Settings } from './settings';
import { pathData } from './svg';
import { createModelViewer } from './image-viewer';
import { readImageSession, saveImageSession } from './image-session';
import { activeLayers, modelLayers, layerThickness, formatLayerMm, type LayerPreferences } from './image-layers';
import { mountLayerControls } from './image-layer-controls';

export interface PuzzleEditorSession { getPattern(): Pattern; getSettings(): Settings; dispose(): void }
export type MountPuzzleEditor = (controls: HTMLElement, preview: HTMLElement, settings: Settings, image: string, paused?: boolean) => PuzzleEditorSession;
export function openImageWorkshop(current: Settings, mountEditor: MountPuzzleEditor) {
  const dialog = document.createElement('dialog'); dialog.className = 'image-workshop';
  dialog.setAttribute('aria-label', 'Image puzzle workshop'); document.body.append(dialog);
  dialog.innerHTML = `<header class="iw-header"><div><span class="eyebrow">IMAGE → FOUR COLORS → PRINT</span><h2>Image puzzle workshop</h2><p>Local processing · four AMS slots · landscape or portrait</p></div><button type="button" id="iw-close" aria-label="Close image workshop">×</button></header><div class="iw-layout"><section class="iw-controls"></section><section class="iw-preview" aria-label="Image and model preview"></section></div>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>(`#iw-${id}`)!;
  const controls = dialog.querySelector<HTMLElement>('.iw-controls')!, preview = dialog.querySelector<HTMLElement>('.iw-preview')!;
  let step = 1, image: ImageBitmap | undefined, sourceName = '', width = 256, height = 144, edge = 256, nozzle = .4, size = '256', zoom = 1, cropX = .5, cropY = .5;
  let aspect: Aspect = '16:9', detail: Detail = 'standard', svg: SvgImage | undefined, vectorMode = false, fillSlot = 0, autoFill = true;
  let automatic = true, colors = ['#FFFFFF', '#000000', '#C12E1F', '#0A2989'], backing = 0;
  let layerPreferences: LayerPreferences = { custom: false };
  let raster: Raster | VectorImage | undefined, model: Model | undefined, pattern: Pattern | undefined, exploded = true, plate = 0, pieceLayout: PieceLayout = 'packed';
  let cutSettings: Settings = { ...current, aspectLock: false };
  let editor: PuzzleEditorSession | undefined;
  let restored = false, resumePaused = false;
  let saveVersion = 0;
  let savedRaster: typeof raster, savedModel: typeof model, savedPattern: typeof pattern;
  const saveNote = document.createElement('p'); saveNote.id = 'iw-autosave'; saveNote.className = 'hint';
  dialog.querySelector('.iw-header > div')!.append(saveNote);
  function persist(checkpoint = false, source?: Blob) {
    if (!restored || disposed) return;
    if (editor) cutSettings = editor.getSettings();
    const entries: Record<string, unknown> = { state: { version: 1, step, sourceName, width, height, edge, nozzle, size, zoom, cropX, cropY, aspect, detail, vectorMode, fillSlot, autoFill, automatic, colors: [...colors], backing, layerPreferences: { ...layerPreferences, values: layerPreferences.values && { ...layerPreferences.values } }, exploded, plate, pieceLayout, cutSettings: { ...cutSettings } } };
    if (source) entries.source = source;
    if (checkpoint || raster !== savedRaster || model !== savedModel || pattern !== savedPattern) {
      entries.cache = { raster, model, pattern }; savedRaster = raster; savedModel = model; savedPattern = pattern;
    }
    saveNote.textContent = 'Saving on this device…';
    const version = ++saveVersion;
    void saveImageSession(entries).then(() => { if (!disposed && version === saveVersion) saveNote.textContent = 'Saved on this device'; }).catch(() => {
      savedRaster = savedModel = savedPattern = undefined;
      saveNote.textContent = 'Could not save locally. Browser storage may be full or unavailable; keep this tab open.';
    });
  }
  for (const event of ['input', 'change', 'click', 'puzzle-settings-change']) dialog.addEventListener(event, () => queueMicrotask(() => persist()));
  let worker: Worker | undefined, job = 0, busy = false, disposed = false, disposeViewer: (() => void) | undefined;
  let pending: ((v: any) => void) | undefined;
  let disabledControls = new Map<HTMLInputElement | HTMLSelectElement | HTMLButtonElement, boolean>();
  function stop() { job++; worker?.terminate(); worker = undefined; busy = false; pending?.(undefined); pending = undefined; }
  const status = (message: string) => { if ($('status')) $('status').textContent = message; };
  function error(e: unknown) { if ($('error')) { $('error').hidden = false; $('error').textContent = e instanceof Error ? e.message : String(e); } }
  function clearError() { if ($('error')) $('error').hidden = true; }
  function setBusy(value: boolean) {
    busy = value;
    cancelJob.hidden = !value;
    if (value) {
      disabledControls = new Map();
      controls.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input, select, button:not(#iw-back)').forEach(el => { disabledControls.set(el, el.disabled); el.disabled = true; });
    } else {
      disabledControls.forEach((disabled, el) => { el.disabled = disabled; }); disabledControls.clear();
    }
  }
  function run(payload: Record<string, unknown>): Promise<any> {
    persist(true);
    stop(); setBusy(true); clearError(); status('Generating and verifying geometry…');
    worker = new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' }); const id = ++job;
    return new Promise(resolve => {
      pending = resolve;
      worker!.onmessage = ({ data }) => {
        if (id !== job || disposed) return;
        if (data.progress) { status(`${data.progress.message} · ${data.progress.completed}/${data.progress.total}`); return; }
        worker?.terminate(); worker = undefined; pending = undefined; setBusy(false);
        if (data.error) { error(data.error); status('Generation needs attention.'); resolve(undefined); } else resolve(data);
      };
      worker!.onerror = e => { if (id !== job) return; stop(); setBusy(false); error(e.message || 'Worker stopped unexpectedly.'); status('Generation failed.'); resolve(undefined); };
      worker!.postMessage({ ...payload, id });
    });
  }
  const field = (id: string, label: string, html: string) => `<label class="field" for="iw-${id}"><span>${label}</span>${html}</label>`;
  const input = (id: string, label: string, value: number, min: number, max: number, stride = 1) => field(id, label, `<input id="iw-${id}" type="number" min="${min}" max="${max}" step="${stride}" value="${value}">`);
  const select = (id: string, label: string, options: [string, string][], value: string) => field(id, label, `<select id="iw-${id}">${options.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select>`);
  const listen = (id: string, event: string, fn: () => void) => $(id).addEventListener(event, fn);
  const check = (id: string) => $<HTMLInputElement>(id).checked;
  const val = (id: string) => $<HTMLInputElement>(id).value;
  const num = (id: string) => $<HTMLInputElement>(id).valueAsNumber;
  const cancelJob = document.createElement('button'); cancelJob.id = 'iw-cancel-generation'; cancelJob.textContent = 'Stop generation'; cancelJob.className = 'secondary'; cancelJob.hidden = true;
  cancelJob.onclick = () => { stop(); setBusy(false); persist(); status('Generation stopped. Settings and image are saved; you can try again.'); };
  dialog.querySelector('.iw-header')!.insertBefore(cancelJob, $('close'));
  function cropped(w: number, h: number) {
    if (!image) throw new Error('Choose an image first.');
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const p = imagePlacement(image.width, image.height, w, h, zoom, cropX, cropY);
    ctx.fillStyle = colors[fillSlot]; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, p.x, p.y, p.width, p.height);
    return canvas;
  }
  function cropHostSelection() { return $('image-host')?.querySelector<HTMLElement>('.iw-crop-selection'); }
  function drawCrop() { if (image) { const c = cropped(aspect === '16:9' ? 640 : 360, aspect === '16:9' ? 360 : 640); c.id = 'iw-crop-preview'; c.className = 'iw-image iw-smooth'; $('image-host').replaceChildren(c,...(cropHostSelection() ? [cropHostSelection()!] : [])); } }
  function drawRaster(host = 'flat-host') {
    if (!raster) return;
    if ('kind' in raster) {
      const view = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); view.setAttribute('viewBox', `0 0 ${width} ${height}`); view.setAttribute('width', String(width)); view.setAttribute('height', String(height)); view.classList.add('iw-image', 'iw-smooth'); view.id = 'iw-color-preview';
      view.innerHTML = `<rect width="${width}" height="${height}" fill="${colors[raster.background]}"/>${raster.layers.map(layer => `<path d="${layer.paths.map(p => pathData(p)).join(' ')}" fill="${colors[layer.slot]}" fill-rule="nonzero"/>`).join('')}`;
      $(host).replaceChildren(view); return;
    }
    const canvas = document.createElement('canvas'); canvas.width = raster.width; canvas.height = raster.height; canvas.className = 'iw-image'; canvas.id = 'iw-color-preview';
    const ctx = canvas.getContext('2d')!, pixels = ctx.createImageData(raster.width, raster.height), palette = colors.map(rgb);
    raster.labels.forEach((slot, i) => { pixels.data.set([...palette[slot], 255], i * 4); }); ctx.putImageData(pixels, 0, 0);
    $(host).replaceChildren(canvas);
  }
  function sourcePalette() {
    if (!image) return;
    const c = document.createElement('canvas'), scale = Math.min(1, 256 / Math.max(image.width, image.height));
    c.width = Math.max(1, Math.round(image.width * scale)); c.height = Math.max(1, Math.round(image.height * scale));
    const ctx = c.getContext('2d', { willReadFrequently: true })!; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(image, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    if (automatic) colors = detectPalette(data);
    if (autoFill) fillSlot = suggestedBackground(data, c.width, c.height, colors);
  }
  function actions(back: boolean, label: string, id: string) {
    controls.insertAdjacentHTML('beforeend', `<p id="iw-error" class="iw-error" role="alert" hidden></p><p id="iw-status" class="iw-status" role="status"></p><div class="iw-actions">${back ? '<button id="iw-back" type="button" class="secondary">Back</button>' : ''}<button type="button" id="iw-${id}" class="primary" data-work>${label}</button></div>`);
    if (back) listen('back', 'click', () => { stop(); step--; render(); });
  }
  function showViewer(m: Model) {
    disposeViewer?.(); disposeViewer = undefined;
    try { disposeViewer = createModelViewer($('viewer'), m, plate); }
    catch { $('viewer').textContent = '3D preview is unavailable on this device. Use the top view and thickness summary to review the model.'; }
  }
  function render() {
    if (editor) cutSettings = editor.getSettings();
    editor?.dispose(); editor = undefined;
    disposeViewer?.(); disposeViewer = undefined; clearError(); controls.innerHTML = `<nav class="iw-steps" aria-label="Generation steps">${['Image', 'Colors', 'Model', 'Cuts', 'Download'].map((s, i) => i + 1 === step ? `<b aria-current="step">${i + 1} ${s}</b>` : `<span>${i + 1} ${s}</span>`).join('')}</nav>`;
    preview.innerHTML = '';
    if (step === 1) renderImage(); else if (step === 2) renderColors(); else if (step === 3) renderModel(); else if (step === 4) renderCuts(); else renderDownload();
    persist(true);
  }
  function renderImage() {
    const testButton = document.createElement('button');
    testButton.id = 'iw-tolerance-test';
    testButton.type = 'button';
    testButton.className = 'secondary full';
    testButton.textContent = 'Download a tolerance test · A1';
    testButton.onclick = async () => (await import('./tolerance-dialog')).openToleranceTest(nozzle);
    controls.append(testButton);
    controls.insertAdjacentHTML('beforeend', `<h3>Choose an image & compose</h3><p class="hint">PNG, JPEG, WebP, BMP or SVG · up to 20 MB. Nothing leaves your device.</p><input id="iw-file" aria-label="Input image" type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/svg+xml,.svg"><p id="iw-file-name" class="hint"></p>${select('aspect', 'Model orientation', [['16:9', '16:9 · Landscape'], ['9:16', '9:16 · Portrait']], aspect)}${select('size', 'Model size · long edge', [['256', '256 mm'], ['224', '224 mm'], ['192', '192 mm'], ['160', '160 mm'], ['128', '128 mm'], ['custom', 'Custom long edge']], size)}<div id="iw-custom" ${size === 'custom' ? '' : 'hidden'}>${input('width', 'Long edge (mm)', edge, 32, 256, .1)}<p class="iw-warning">Custom scaling may lose fine image details. A model near the bed edge leaves less room for a brim or printer exclusion zones.</p></div><p id="iw-dimensions" class="hint"></p>${select('processing', 'Image processing', [['raster', 'Raster · adjustable detail'], ...(svg && !svg.vectorError ? [['vector', 'SVG · direct vector shapes'] as [string, string]] : [])], vectorMode ? 'vector' : 'raster')}<p id="iw-vector-info" class="hint"></p><div id="iw-detail-controls">${select('detail', 'Image resolution', [['standard', 'Standard · nozzle-aware'], ['high', 'High · 2× per side'], ['ultra', 'Ultra · 4× per side']], detail)}<p class="hint">More pixels reduce stair steps; they cannot restore missing source detail. Fine regions may be narrower than the nozzle. Higher levels take longer.</p></div><span>Nozzle diameter</span><div class="iw-nozzles">${[.4, .2].map(n => `<button type="button" id="iw-nozzle-${n * 10}" aria-pressed="${nozzle === n}">${n.toFixed(1)} mm${n === .4 ? ' · default' : ''}</button>`).join('')}</div><p id="iw-layer-info" class="hint"></p>${['zoom', 'crop-x', 'crop-y'].map((id, i) => field(id, ['Image scale · 100% covers the model', 'Horizontal position', 'Vertical position'][i], `<input id="iw-${id}" type="range" min="${i ? 0 : .1}" max="${i ? 1 : 8}" step="0.01" value="${i ? i === 1 ? cropX : cropY : zoom}">`)).join('')}<output id="iw-scale-info" class="hint"></output><div class="iw-actions"><button id="iw-select-crop" class="secondary" type="button" aria-pressed="false">Select crop area</button><button id="iw-fit-image" class="secondary" type="button">Fit whole image</button><button id="iw-cover-image" class="secondary" type="button">Fill frame</button></div>${select('fill', 'Blank space & transparency', [['auto', 'Auto · suggest from image border'], ...colors.map((c, i) => [String(i), `AMS ${i + 1} · ${c}`] as [string, string])], autoFill ? 'auto' : String(fillSlot))}<p id="iw-fill-info" class="hint"></p>`);
    preview.innerHTML = '<h3 id="iw-crop-title">Composition preview</h3><div id="iw-image-host"><p class="hint">Choose an image to begin.</p></div><p class="hint">Choose Select crop area and drag a rectangle, or drag the image to reposition it. Use the mouse wheel or scale slider to zoom. The preview frame is the final crop. Scale down to add a border. Blank space uses the selected AMS color.</p>';
    actions(false, 'Continue to colors', 'to-colors'); $('file-name').textContent = sourceName;
    const updateInfo = () => {
      ({ width, height } = modelSize(edge, aspect));
      dialog.style.setProperty('--iw-aspect', String(aspect === '16:9' ? 16 / 9 : 9 / 16));
      const rs = rasterSize(Number.isFinite(width) ? width : 256, nozzle, Number.isFinite(height) ? height : 144, detail);
      $('dimensions').textContent = `${Number.isFinite(width) ? +width.toFixed(3) : '—'} × ${Number.isFinite(height) ? +height.toFixed(3) : '—'} mm`;
      $('layer-info').textContent = vectorMode ? 'Direct SVG curves · 0.02 mm flattening tolerance.' : `Detail grid ${rs.width} × ${rs.height}; narrow details can disappear.`;
      $('crop-title').textContent = `${aspect} composition preview`;
      $('scale-info').textContent = `${Math.round(zoom * 100)}% image scale`;
      $('fill-info').textContent = `${autoFill ? 'Suggested' : 'Selected'} fill: AMS ${fillSlot + 1} · ${colors[fillSlot]}. You can edit the four colors next.`;
      $('detail-controls').hidden = vectorMode;
      $('vector-info').textContent = svg ? svg.vectorError || 'SVG direct mode preserves filled vector boundaries in the mesh, without a pixel grid. Four-color mapping and nozzle limits still apply.' : 'Upload an SVG to enable direct vector conversion.';
      let validLayers = true; try { activeLayers(nozzle, layerPreferences); } catch { validLayers = false; }
      $('to-colors').toggleAttribute('disabled', !image || !validLayers);
      drawCrop();
    };
    // The host stays mounted while the canvas is redrawn, so pointer capture
    // continues throughout a drag. Use the same placement as raster and SVG export.
    const cropHost=$('image-host');
    cropHost.classList.add('iw-crop-interactive');
    let drag: {id:number; x:number; y:number; cropX:number; cropY:number; selecting:boolean} | undefined;
    let selecting=false, selection:{x:number;y:number;width:number;height:number}|undefined;
    const selectionBox=document.createElement('div'); selectionBox.className='iw-crop-selection';selectionBox.hidden=true;cropHost.append(selectionBox);
    listen('select-crop','click',()=>{selecting=!selecting;$('select-crop').setAttribute('aria-pressed',String(selecting));cropHost.classList.toggle('selecting',selecting);});
    cropHost.addEventListener('pointerdown', (event:PointerEvent) => {
      if (!image || event.button!==0 || busy) return;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,cropX,cropY,selecting};
      cropHost.setPointerCapture(event.pointerId); cropHost.classList.add('dragging');
    });
    cropHost.addEventListener('pointermove', (event:PointerEvent) => {
      if (!drag || drag.id!==event.pointerId || !image) return;
      const rect=cropHost.querySelector('canvas')!.getBoundingClientRect();
      if(drag.selecting) {
        const x1=Math.max(0,Math.min(rect.width,drag.x-rect.left)),y1=Math.max(0,Math.min(rect.height,drag.y-rect.top));
        const x2=Math.max(0,Math.min(rect.width,event.clientX-rect.left)),y2=Math.max(0,Math.min(rect.height,event.clientY-rect.top));
        const w=Math.min(Math.abs(x2-x1),Math.abs(y2-y1)*rect.width/rect.height),h=w*rect.height/rect.width;
        selection={x:x2>=x1?x1:x1-w,y:y2>=y1?y1:y1-h,width:w,height:h};
        const hostRect=cropHost.getBoundingClientRect();selectionBox.hidden=false;
        Object.assign(selectionBox.style,{left:`${rect.left-hostRect.left+selection.x}px`,top:`${rect.top-hostRect.top+selection.y}px`,width:`${w}px`,height:`${h}px`});
        return;
      }
      const p=imagePlacement(image.width,image.height,rect.width,rect.height,zoom,drag.cropX,drag.cropY);
      const clamp=(v:number)=>Math.max(0,Math.min(1,v));
      if (Math.abs(rect.width-p.width)>.01) cropX=clamp(drag.cropX+(event.clientX-drag.x)/(rect.width-p.width));
      if (Math.abs(rect.height-p.height)>.01) cropY=clamp(drag.cropY+(event.clientY-drag.y)/(rect.height-p.height));
      $<HTMLInputElement>('crop-x').value=String(cropX); $<HTMLInputElement>('crop-y').value=String(cropY);
      updateInfo();
    });
    const finishDrag=(event:PointerEvent)=>{
      if(drag?.id!==event.pointerId)return;
      if(drag.selecting && selection && image && selection.width>5 && event.type==='pointerup') {
        const rect=cropHost.querySelector('canvas')!.getBoundingClientRect();
        const p=imagePlacement(image.width,image.height,rect.width,rect.height,zoom,cropX,cropY);
        const factor=Math.min(8/zoom,rect.width/selection.width), nextZoom=zoom*factor;
        // Keep the selected area's center fixed if the maximum zoom limits it.
        const sx=selection.x+selection.width/2-rect.width/(2*factor),sy=selection.y+selection.height/2-rect.height/(2*factor);
        const clamp=(v:number)=>Math.max(0,Math.min(1,v));
        const dx=rect.width-p.width*factor,dy=rect.height-p.height*factor;
        if(Math.abs(dx)>.01)cropX=clamp((p.x-sx)*factor/dx);
        if(Math.abs(dy)>.01)cropY=clamp((p.y-sy)*factor/dy);
        zoom=nextZoom;$<HTMLInputElement>('zoom').value=String(zoom);$<HTMLInputElement>('crop-x').value=String(cropX);$<HTMLInputElement>('crop-y').value=String(cropY);
        selecting=false;$('select-crop').setAttribute('aria-pressed','false');cropHost.classList.remove('selecting');updateInfo();
      }
      selection=undefined;selectionBox.hidden=true;drag=undefined;cropHost.classList.remove('dragging');persist();
    };
    cropHost.addEventListener('pointerup',finishDrag); cropHost.addEventListener('pointercancel',finishDrag);
    cropHost.addEventListener('wheel',(event:WheelEvent)=>{
      if (!image || busy) return;
      event.preventDefault(); zoom=Math.max(.1,Math.min(8,zoom*Math.exp(-event.deltaY*.001)));
      $<HTMLInputElement>('zoom').value=String(zoom); updateInfo(); persist();
    },{passive:false});
    const layerHost = document.createElement('div'); $('layer-info').after(layerHost);
    const layerControls = mountLayerControls(layerHost, () => nozzle, () => layerPreferences, p => { layerPreferences = p; }, () => updateInfo());
    listen('file', 'change', async () => {
      const file = $<HTMLInputElement>('file').files?.[0]; if (!file) return;
      clearError(); const token = ++job; setBusy(true); status('Decoding image…');
      try {
        const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
        if (file.size > 20 * 1024 * 1024 || (!isSvg && !/^image\/(png|jpeg|webp|bmp)$/.test(file.type))) throw new Error('Use a PNG, JPEG, WebP, BMP or SVG file no larger than 20 MB.');
        const nextSvg = isSvg ? readSvg(await file.text()) : undefined;
        let decoded: ImageBitmap;
        if (nextSvg) {
          const url = URL.createObjectURL(new Blob([nextSvg.text], { type: 'image/svg+xml' }));
          try { const img = new Image(); img.src = url; await img.decode(); decoded = await createImageBitmap(img); }
          finally { URL.revokeObjectURL(url); }
        } else decoded = await createImageBitmap(file);
        if (disposed || token !== job) { decoded.close(); return; }
        if (decoded.width * decoded.height > 40_000_000) { decoded.close(); throw new Error('Image exceeds 40 megapixels. Resize it first.'); }
        image?.close(); image = decoded; svg = nextSvg; vectorMode = !!svg && !svg.vectorError; sourceName = file.name; zoom = 1; cropX = cropY = .5;
        sourcePalette();
        $<HTMLSelectElement>('processing').innerHTML = `<option value="raster">Raster · adjustable detail</option>${svg && !svg.vectorError ? '<option value="vector">SVG · direct vector shapes</option>' : ''}`;
        $<HTMLSelectElement>('processing').value = vectorMode ? 'vector' : 'raster';
        $<HTMLSelectElement>('fill').innerHTML = `<option value="auto">Auto · suggest from image border</option>${colors.map((c, i) => `<option value="${i}">AMS ${i + 1} · ${c}</option>`).join('')}`;
        $<HTMLSelectElement>('fill').value = autoFill ? 'auto' : String(fillSlot);
        $('file-name').textContent = sourceName;
        for (const [id, value] of [['zoom', 1], ['crop-x', .5], ['crop-y', .5]] as const) $<HTMLInputElement>(id).value = String(value);
        drawCrop(); status('Image ready.'); persist(true, file);
      } catch (e) { if (!disposed && token === job) error(e); }
      finally { if (!disposed && token === job) { setBusy(false); updateInfo(); } }
    });
    listen('size', 'change', () => { size = val('size'); $('custom').hidden = size !== 'custom'; if (size !== 'custom') { edge = +size; $<HTMLInputElement>('width').value = String(edge); } updateInfo(); });
    listen('width', 'input', () => { edge = num('width'); updateInfo(); });
    listen('aspect', 'change', () => { aspect = val('aspect') as Aspect; updateInfo(); });
    listen('detail', 'change', () => { detail = val('detail') as Detail; updateInfo(); });
    listen('processing', 'change', () => { vectorMode = val('processing') === 'vector'; updateInfo(); });
    listen('fill', 'change', () => { autoFill = val('fill') === 'auto'; if (autoFill) sourcePalette(); else fillSlot = +val('fill'); updateInfo(); });
    const setScale = (value: number) => { zoom = value; cropX = cropY = .5; $<HTMLInputElement>('zoom').value = String(zoom); for (const id of ['crop-x', 'crop-y']) $<HTMLInputElement>(id).value = '.5'; updateInfo(); };
    listen('fit-image', 'click', () => { if (image) setScale(Math.max(.1, Math.min(width / image.width, height / image.height) / Math.max(width / image.width, height / image.height))); });
    listen('cover-image', 'click', () => setScale(1));
    for (const n of [.4, .2]) listen(`nozzle-${n * 10}`, 'click', () => { nozzle = n; for (const nn of [.4, .2]) $(`nozzle-${nn * 10}`).setAttribute('aria-pressed', String(nozzle === nn)); layerControls.refresh(); });
    for (const id of ['zoom', 'crop-x', 'crop-y']) listen(id, 'input', () => { zoom = num('zoom'); cropX = num('crop-x'); cropY = num('crop-y'); updateInfo(); });
    listen('to-colors', 'click', () => {
      try {
        if (busy) return; if (!Number.isFinite(edge) || edge < 32 || edge > 256) throw new Error('Choose a long edge from 32 to 256 mm.');
        activeLayers(nozzle, layerPreferences);
        if (vectorMode && svg) svgLayers(svg, width, height, zoom, cropX, cropY);
        raster = undefined; step = 2; render();
      } catch (e) { error(e); }
    });
    drawCrop(); updateInfo();
  }
  function classify(detect: boolean) {
    if (detect) sourcePalette();
    if (vectorMode && svg) { raster = mapVector(svgLayers(svg, width, height, zoom, cropX, cropY), colors, fillSlot); return; }
    const rs = rasterSize(width, nozzle, height, detail), canvas = cropped(rs.width, rs.height), data = canvas.getContext('2d')!.getImageData(0, 0, rs.width, rs.height).data;
    raster = mapRaster(data, rs.width, rs.height, colors);
    // Keep blank pixels attached to the chosen slot even if two slots currently share a color.
    const p = imagePlacement(image!.width, image!.height, rs.width, rs.height, zoom, cropX, cropY);
    for (let y = 0; y < rs.height; y++) for (let x = 0; x < rs.width; x++) if (x + .5 < p.x || x + .5 > p.x + p.width || y + .5 < p.y || y + .5 > p.y + p.height) raster.labels[y * rs.width + x] = fillSlot;
  }
  function renderColors() {
    if (!raster) classify(automatic);
    controls.insertAdjacentHTML('beforeend', `<h3>Confirm four AMS colors</h3><label class="iw-toggle"><input id="iw-auto" type="checkbox" ${automatic ? 'checked' : ''}><span>Beta · automatically detect four colors<br><small>Off uses your chosen palette for nearest-color mapping.</small></span></label><div class="iw-palette">${colors.map((c, i) => `<div class="iw-slot"><label for="iw-color-${i}">AMS ${i + 1}</label><input id="iw-color-${i}" type="color" value="${c}" aria-label="AMS ${i + 1} color wheel"><output id="iw-hex-${i}">${c}</output><select id="iw-swatch-${i}" aria-label="AMS ${i + 1} PLA Basic preset"><option value="">Custom color</option>${basicSwatches.map(([name, color]) => `<option value="${color}">${name}</option>`).join('')}</select></div>`).join('')}</div><p class="hint">PLA Basic named swatches are screen approximations, not calibrated filament matches. Editing a slot recolors its detected regions. No dithering or extra filaments.</p>${select('backing', 'Backing · use one of these four slots', colors.map((_, i) => [String(i), `AMS ${i + 1}`]), String(backing))}<button id="iw-remap" class="secondary" type="button">Remap image to current palette</button>`);
    controls.insertAdjacentHTML('beforeend', select('fill', 'Blank space · use one of these four slots', colors.map((_, i) => [String(i), `AMS ${i + 1}`]), String(fillSlot)));
    preview.innerHTML = `<h3>Four-color print preview</h3><div id="iw-flat-host"></div><p class="hint">${vectorMode ? 'Direct SVG boundaries are preserved without pixel sampling.' : `${detail} detail grid · inspect fine regions before confirming.`} Fewer than four distinct colors may be used for a simple image.</p>`;
    actions(true, 'Confirm colors & generate model', 'to-model'); drawRaster();
    const layerHost = document.createElement('div'); controls.insertBefore(layerHost, $('error'));
    mountLayerControls(layerHost, () => nozzle, () => layerPreferences, p => { layerPreferences = p; }, valid => { $<HTMLButtonElement>('to-model').disabled = !valid; });
    listen('auto', 'change', () => { automatic = check('auto'); classify(automatic); for (let i = 0; i < 4; i++) { $<HTMLInputElement>(`color-${i}`).value = colors[i]; $(`hex-${i}`).textContent = colors[i]; $<HTMLSelectElement>(`swatch-${i}`).value = ''; } $<HTMLSelectElement>('fill').value = String(fillSlot); drawRaster(); });
    for (let i = 0; i < 4; i++) {
      const update = (swatch: boolean) => { const value = val(swatch ? `swatch-${i}` : `color-${i}`); if (!value) return; colors[i] = value.toUpperCase(); $<HTMLInputElement>(`color-${i}`).value = colors[i]; $(`hex-${i}`).textContent = colors[i]; if (!swatch) $<HTMLSelectElement>(`swatch-${i}`).value = ''; drawRaster(); };
      listen(`color-${i}`, 'input', () => update(false)); listen(`swatch-${i}`, 'change', () => update(true));
    }
    listen('backing', 'change', () => { backing = +val('backing'); });
    listen('fill', 'change', () => { autoFill = false; fillSlot = +val('fill'); classify(false); drawRaster(); });
    listen('remap', 'click', () => { classify(false); drawRaster(); });
    listen('to-model', 'click', async () => {
      if (busy) return;
      let layers; try { layers = activeLayers(nozzle, layerPreferences); } catch (e) { error(e); return; }
      const result = await run({ action: 'model', raster, palette: colors, backing, nozzle, layers, exploded: false, settings: { ...defaults, width, height, count: 1, tabStyle: 'none', clearance: 0 } });
      if (!result) return; model = result.model; step = 3; plate = 0; render();
    });
  }
  function renderModel() {
    const layers = modelLayers(model!), thickness = layerThickness(layers);
    controls.insertAdjacentHTML('beforeend', `<h3>Confirm the flat model</h3><p class="hint">${+width.toFixed(3)} × ${+height.toFixed(3)} mm<br>${formatLayerMm(model!.layer)} mm layer height · ${nozzle} mm nozzle<br><b>${layers.backingLayers} backing layers</b> in AMS ${backing + 1} · ${formatLayerMm(thickness.backingThickness)} mm<br><b>${layers.colorLayers} color layers</b> · ${formatLayerMm(thickness.colorThickness)} mm<br>${formatLayerMm(thickness.totalThickness)} mm total<br>${vectorMode ? 'Direct SVG geometry' : `${detail} raster detail`}</p><p class="hint">Each color is solid geometry, not a texture. All colors finish at the same flat top surface.</p><p class="hint">Verified closed volumes and full image coverage. Drag the 3D view to inspect the top, backing and edges.</p>`);
    preview.innerHTML = '<h3>Model preview · actual thickness</h3><div id="iw-viewer" class="iw-viewer"></div><details><summary>Top view</summary><div id="iw-flat-host"></div></details>';
    actions(true, 'Confirm model & choose cuts', 'to-cuts'); drawRaster(); showViewer(model!);
    listen('to-cuts', 'click', () => { step = 4; pattern = undefined; render(); });
  }
  function renderCuts() {
    controls.insertAdjacentHTML('beforeend', '<h3>Apply puzzle cuts</h3><p class="hint">The full SVG editor below updates cuts over your image automatically. Model dimensions stay fixed. Confirm to clip every model layer into printable pieces.</p><div id="iw-editor-controls"></div><label class="iw-toggle"><input id="iw-explode" type="checkbox" checked><span>Separate pieces for printing (2 mm extra spacing)</span></label>');
    $<HTMLInputElement>('explode').checked = exploded;
    preview.innerHTML = '<div id="iw-editor-preview"></div>';
    actions(true, 'Confirm cuts & generate pieces', 'to-download');
    // Use the classified color preview, including direct-vector sources, at model coordinates.
    const host = document.createElement('div'); host.id = 'iw-flat-host'; preview.append(host); drawRaster();
    const source = host.firstElementChild!;
    const imageUrl = source instanceof HTMLCanvasElement ? source.toDataURL('image/png') : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(source))}`;
    host.remove();
    editor = mountEditor($('editor-controls'), $('editor-preview'), { ...cutSettings, width, height }, imageUrl, resumePaused);
    resumePaused = false;
    listen('explode', 'change', () => { exploded = check('explode'); });
    listen('to-download', 'click', async () => {
      if (busy) return;
      try { pattern = editor!.getPattern(); cutSettings = { ...pattern.settings }; }
      catch (e) { error(e); return; }
      const result = await run({ action: 'model', raster, palette: colors, backing, nozzle, layers: modelLayers(model!), exploded: exploded ? pieceLayout === 'assembled' ? 'packed' : pieceLayout : 'assembled', settings: pattern.settings, pattern });
      if (!result) return; model = result.model; step = 5; plate = 0; render();
    });
  }
  function renderDownload() {
    const m = model!;
    const layers = modelLayers(m), thickness = layerThickness(layers);
    controls.insertAdjacentHTML('beforeend', `<h3>Printable puzzle pieces</h3>${select('layout', 'Piece arrangement', [['packed', 'Packed · efficient plate layout'], ['picture', 'Picture · original positions, slightly spaced'], ['assembled', 'Assembled · cut tolerance only']], m.layout)}<p class="hint">Picture keeps the cut preview arrangement and adds space without resizing the pieces. Larger pictures are split into nearby groups to fit 256 × 256 mm plates.</p><p class="hint">${m.pieces.length} pieces · ${m.plates} plate${m.plates === 1 ? '' : 's'}<br>${formatLayerMm(m.layer)} mm layers · ${formatLayerMm(thickness.totalThickness)} mm thick<br>${layers.backingLayers} backing layers + ${layers.colorLayers} color layers<br>Cut tolerance: ${m.clearance} mm<br>${m.exploded ? `Exploded: 2 mm extra spacing.<br>${m.layout === 'picture' ? 'Piece outlines' : 'Bounding boxes'} separated by ≥ ${m.spacing.toFixed(2)} mm.` : 'Assembled layout · explosion off.'}</p><p class="hint">Every exported color volume passed closed-boundary, winding and coverage checks. Download contains one multipart object per puzzle piece.</p><p class="iw-warning">In Bambu Studio, keep color parts together, map AMS slots 1–4, and use ${formatLayerMm(m.layer)} mm for both first and subsequent layers. Verify printer bed exclusions, brim space and sliced colors before printing. This file contains geometry, not G-code.</p><p class="hint">${m.plates > 1 ? 'The ZIP contains one 3MF per plate. Open and print them separately. The whole-picture overview shows how the groups join; exports use the individual plate positions.' : '3MF preserves millimeters, geometry and color-part assignments.'}</p>`);
    preview.innerHTML = `<h3>Final plate preview</h3>${select('plate', 'Plate', [...(m.layout === 'picture' && m.plates > 1 ? [['-1', 'Whole picture · assembly overview'] as [string, string]] : []), ...Array.from({ length: m.plates }, (_, i) => [String(i), `Plate ${i + 1}`] as [string, string])], String(plate))}<div id="iw-viewer" class="iw-viewer"></div><p class="iw-legend">Drag to rotate · scroll to zoom. Piece orientation and dimensions are preserved.</p>`;
    actions(true, m.plates > 1 ? 'Download plate ZIP' : 'Download multicolor 3MF', 'download'); showViewer(m);
    listen('plate', 'change', () => { plate = +val('plate'); showViewer(m); });
    listen('layout', 'change', async () => {
      if (busy || !pattern) return;
      const selected = val('layout') as PieceLayout;
      const result = await run({ action: 'arrange', model: m, pattern, layout: selected });
      if (!result) { $<HTMLSelectElement>('layout').value = m.layout; return; }
      model = result.model; pieceLayout = selected; exploded = selected !== 'assembled'; plate = selected === 'picture' && model!.plates > 1 ? -1 : 0; render();
    });
    controls.querySelector('.iw-actions')!.insertAdjacentHTML('beforeend', '<button type="button" id="iw-download-obj" class="secondary" data-work>Download OBJ + MTL ZIP</button>');
    status('Model verified. Ready to download.');
    async function download(format: '3mf' | 'obj') {
      if (busy) return; const data = await run({ action: 'export', format, model: m }); if (!data) return;
      const r = data.result, blob = new Blob([r.bytes], { type: r.type }), url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = r.filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); status('Download created.');
    }
    listen('download', 'click', () => { void download('3mf'); });
    listen('download-obj', 'click', () => { void download('obj'); });
  }
  $('close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { persist(true); disposed = true; stop(); editor?.dispose(); disposeViewer?.(); image?.close(); dialog.remove(); }, { once: true });
  controls.textContent = 'Restoring your saved session…'; dialog.showModal();
  void (async () => {
    try {
      const saved = await readImageSession(); if (disposed) return;
      const s = saved.state, c = saved.cache;
      if (s?.layerPreferences && typeof s.layerPreferences.custom === 'boolean') layerPreferences = s.layerPreferences;
      if (s?.version === 1 && !(saved.source instanceof Blob)) {
        ({ width, height, edge, nozzle, size, zoom, cropX, cropY, aspect, detail, vectorMode, fillSlot, autoFill, automatic, colors, backing, exploded, plate, pieceLayout, cutSettings } = s);
      }
      if (s?.version === 1 && saved.source instanceof Blob) {
        sourceName = s.sourceName;
        const isSvg = /\.svg$/i.test(sourceName) || saved.source.type === 'image/svg+xml';
        svg = isSvg ? readSvg(await saved.source.text()) : undefined;
        if (svg) {
          const url = URL.createObjectURL(new Blob([svg.text], { type: 'image/svg+xml' }));
          try { const img = new Image(); img.src = url; await img.decode(); image = await createImageBitmap(img); }
          finally { URL.revokeObjectURL(url); }
        } else image = await createImageBitmap(saved.source);
        if (disposed) { image.close(); return; }
        ({ width, height, edge, nozzle, size, zoom, cropX, cropY, aspect, detail, vectorMode, fillSlot, autoFill, automatic, colors, backing, exploded, plate, pieceLayout, cutSettings } = s);
        raster = c?.raster; model = c?.model; pattern = c?.pattern;
        step = Math.max(1, Math.min(5, s.step));
        if (step >= 3 && !model) step = 2;
        if (step >= 4 && !raster) step = 2;
        if (step === 5 && !pattern) step = 4;
        resumePaused = step === 4;
        dialog.style.setProperty('--iw-aspect', String(aspect === '16:9' ? 16 / 9 : 9 / 16));
      }
    } catch { saveNote.textContent = 'Could not restore the saved session. Your browser may have cleared its storage.'; }
    restored = true; if (!disposed) render();
  })();
}
