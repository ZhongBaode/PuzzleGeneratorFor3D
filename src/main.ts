import './style.css';
import './numeric.css';
import { defaults, families, layout, usesHProfiles, validateSettings, type Settings } from './settings';
import { type Pattern, type Diagnostic } from './geometry';
import { cuttingMask, cuttingMaskError, escapeXml, exportSvg, palette, pathData, svgFilename } from './svg';
import { parsePresets, readPresets, writePresets, type Preset } from './presets';
import { cutLibrary } from './cut-library';
import { knobFamilies } from './connector-profiles';
import { getProfiles } from './connector-profiles';
import { mountConnectorTools } from './connector-tools';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const icon = (name: string) => {
  const paths: Record<string, string> = {
    download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
    fit: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8h8v8H8z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
    shuffle: '<path d="M3 7h4l10 10h4m-4-4 4 4-4 4M3 17h4l4-4m2-2 4-4h4m-4-4 4 4-4 4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1.5 1-1.5 1-1.5 3m0 3h.01"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.plus}</svg>`;
};
const number = (key: keyof Settings, label: string, min: number, max: number, step = 1, unit = '') => `<div class="field numeric-field"><label for="${key}">${label}${unit ? `<small>${unit}</small>` : ''}</label><div class="numeric-input"><input data-setting="${key}" id="${key}" type="number" min="${min}" max="${max}" step="${step}" /><button type="button" data-reset="${key}" aria-label="Reset ${label} to default" title="Reset to ${defaults[key]}${unit ? ` ${unit}` : ''}">↺</button></div><input data-slider="${key}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${label} slider" /></div>`;
const knobDistributions = [
  {name:'X position',mean:'knobXMean',spread:'knobXSpread',maximum:'knobOffsetX',unit:'mm',ends:'Left / right'},
  {name:'Y position',mean:'knobYMean',spread:'knobYSpread',maximum:'knobOffsetY',unit:'mm',ends:'Up / down'},
  {name:'Toward / away',mean:'knobCenterMean',spread:'knobCenterSpread',maximum:'knobOffsetCenter',unit:'mm',ends:'Second / first neighboring piece'},
  {name:'Rotation',mean:'knobRotationMean',spread:'knobRotationSpread',maximum:'knobRotation',unit:'degrees',ends:'Counterclockwise / clockwise'},
] as const;
const distributionControl = (d:typeof knobDistributions[number]) => `<details class="distribution-card" data-distribution="${d.mean}"><summary>${d.name} distribution</summary><svg class="distribution-graph" role="img" aria-label="${d.name} distribution preview" viewBox="0 0 240 86"></svg><div class="distribution-labels"><span>− maximum</span><span>usual</span><span>+ maximum</span></div><p class="distribution-caption"></p>${number(d.mean,`${d.name} curve peak`,-100,100,1,'%')}${number(d.spread,`${d.name} curve width`,5,100,.1,'%')}</details>`;
const toggle = (key: keyof Settings, label: string) => `<label class="toggle"><span>${label}</span><input data-setting="${key}" id="${key}" type="checkbox" /><span class="switch" aria-hidden="true"></span></label>`;
const select = (key: keyof Settings, label: string, options: [string, string][]) => `<label class="field"><span>${label}</span><select data-setting="${key}" id="${key}">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select></label>`;

$('#app').innerHTML = `
  <header class="app-header">
    <a class="brand" href="./" aria-label="Puzzle Foundry home"><span class="brand-mark"><svg viewBox="0 0 32 32" fill="none"><path d="M5 5h8v4h6V5h8v8h-4v6h4v8h-8v-4h-6v4H5v-8h4v-6H5z" stroke="currentColor" stroke-width="2"/></svg></span><span>Puzzle Foundry<small>THE SVG PATTERN WORKSHOP</small></span></a>
    <div class="header-actions"><button id="image-workshop" class="secondary" aria-label="Open image to 3D puzzle workshop">Image → 3D<span class="image-entry-detail"> puzzle</span></button><span class="local-badge"><i></i> Runs on your device</span><button id="guide" class="icon-button" title="Setup and Bambu Studio guide" aria-label="Open usage guide">${icon('help')}</button><button id="download" class="primary" disabled>${icon('download')}<span>Download SVG</span></button></div>
  </header>
  <main class="workspace">
    <aside class="settings-panel" aria-label="Puzzle settings">
      <div class="panel-intro"><span class="eyebrow">MAKE IT FIT</span><h1>A pattern of your own.</h1><p>From a blank canvas to interlocking pieces.<br>Every measurement, in millimeters.</p><button type="button" class="secondary full" id="svg-tolerance-test">Download a tolerance test · A1</button></div>
      <details open class="section"><summary><span class="section-index">01</span> Pattern <span class="chevron">⌄</span></summary><div class="section-body">
        <div class="two-col">${number('width', 'Width', 10, 2000, 0.1, 'mm')}${number('height', 'Height', 10, 2000, 0.1, 'mm')}</div>
        ${toggle('aspectLock', 'Lock aspect ratio')}
        ${select('sizingMode', 'Choose pieces by', [['count', 'Piece count'], ['size', 'Target piece size']])}
        ${number('pieceSize', 'Target piece side', 1, 2000, 0.5, 'mm')}
        <p class="hint" id="piece-size-hint"></p>
        <div class="field"><span>Piece count <small>requested</small></span><div class="count-chips">${[4, 9, 16, 25, 36, 49, 64, 100, 200, 250, 500].map(n => `<button type="button" data-count="${n}">${n}</button>`).join('')}</div></div>
        ${number('count', 'Custom count', 1, 500)}
        ${select('geometry', 'Piece geometry', [['rectangular', 'Rectangular'], ['voronoi', 'Voronoi'], ['h2','H-inspired · varied knobs'], ['smoothH','Smooth H · single knob'], ['keyedH','Keyed H · experimental'], ['h4','Four-knob H'], ['compatible','Compatible rectangles'], ['classic','Classic jigsaw'], ['mixed','Mixed pieces · 200+']])}
        <p class="hint" id="mixed-guard"></p><button id="enable-mixed" class="secondary">Use 200+ pieces & enable mixed layout</button>
        <div id="mixed-controls"><button type="button" id="reset-mix" class="secondary">Reset mix to 50/50 H & rectangles</button>${families.map(f=>`${toggle(f.enabled,f.name)}${number(f.weight,'Requested weight',0,100,1,'%')}`).join('')}<p class="hint">Enabled weights are normalized. Families are scattered, not grouped in bands. Compound H connections can require more compatible rectangles.</p></div>
        <div class="family-stats" id="family-summary"></div>
        ${select('gridMode', 'Row & column layout', [['auto', 'Automatic · near-square'], ['manual', 'Custom rows & columns']])}
        <div class="two-col">${number('rows', 'Rows', 1, 30)}${number('columns', 'Columns', 1, 30)}</div>
        <p class="hint" id="grid-hint"></p>
        ${select('distribution', 'Point distribution', [['grid', 'Grid'], ['poisson', 'Poisson disk']])}
        <p class="hint" id="distribution-hint"></p>
        ${toggle('jitterEnabled', 'Enable grid jitter')}
        ${number('jitter', 'Grid jitter', 0, 0.8, 0.01)}
        <p class="hint" id="jitter-hint"></p>
        <p id="smooth-info" class="hint" hidden>One rounded knob per seam. The neck and head curve differently on each side. The seed shuffles 120 profiles. Use at least 15 mm per base side and calibrate the fit before printing a full puzzle.</p>
        <p id="keyed-info" class="hint" hidden>Keyed H uses wider heads on shorter knobs. The waves beside each neck help block incorrect matches. Each piece needs at least 15 mm per side before knobs. The profiles control depth, neck and seam shape. Tune clearance on a test print. Never force a mismatch.</p>
        <div id="standard-seams" style="display:contents">
        ${toggle('curvatureEnabled', 'Enable seam curvature')}
        ${number('seamCurvature', 'Seam curvature', 0, 20, 0.1, 'mm')}
        ${toggle('seamSubset','Curve only some pieces')}
        <div id="seam-subset-controls">${number('seamCoverage','Selected pieces',0,100,1,'%')}<div class="two-col">${number('seamMin','Minimum bend',0,20,.1,'mm')}${number('seamMax','Maximum bend',0,20,.1,'mm')}</div><p class="hint">A seeded random selection. Only seams between two selected neighbors bend, so unselected pieces stay straight. Isolated selected pieces may have no curved edge. At least two neighbors are needed.</p></div>
        ${select('seamShape','Seam shape',[['arc','Gentle arc'],['wave','Gentle sine wave'],['mixed','Random arcs & waves']])}
        ${number('waveCycles','Wave cycles',.5,2,.25)}
        <p class="hint" id="curvature-description">Bends internal seams independently of grid jitter, including rectangular and Poisson patterns. 0 keeps straight seams. Bends are seeded and limited to available space; the outer border stays straight.</p>
        <p class="hint" id="curve-hint"></p>
        <div class="two-col">${number('knobOffsetX','Knob position variation X',0,1000,.1,'mm')}${number('knobOffsetY','Knob position variation Y',0,1000,.1,'mm')}</div>${number('knobOffsetCenter','Knob variation toward / away from center',0,1000,.1,'mm')}${number('knobRotation','Maximum knob rotation',0,45,.1,'°')}<p class="hint">X and Y move knobs along their shared edges. Center variation moves each knob perpendicular to its edge, toward one piece center and away from its neighbor. By default, movement and rotation follow a bell-shaped distribution centered on the usual position and orientation. They are seeded and use the same outline for the matching socket. The limit follows the base piece size; each connector is additionally constrained by its shape, neighboring pieces, and a corner buffer. Zero keeps its usual position.</p>
        <details class="distribution-settings"><summary>Adjust variation distributions</summary><p class="hint">Each graph shows the requested distribution before geometry limits. Peak chooses the most likely value; width sets its standard deviation. Both are percentages of that variation's maximum. The normal curve is truncated at the maximum; constraints can reduce the final movement.</p>${knobDistributions.map(distributionControl).join('')}</details>
        ${toggle('variationBeta', 'Beta · subtle piece variations')}
        <div id="variation-controls">${number('variationStrength','Variation strength',1,100,1,'%')}<div id="connector-tools"></div><p class="hint">Long, round and slightly off-center profiles have comparable head sizes. Toggle individual variants or edit a copy. The former comma hooks have been replaced with gently offset bases.</p>${knobFamilies.map(f=>`${toggle(f.enabled,f.name+' connectors')}${number(f.weight,'Relative connector weight',0,100,1)}<div class="connector-gallery" data-knob-gallery="${f.id}"></div>`).join('')}${toggle('randomNecks','Randomize connector necks')}<div id="neck-controls"><p class="hint">1× keeps the profile’s neck. Width, height and roundness are varied independently, once per shared connection. Unsafe narrow necks are rejected.</p><div class="two-col">${number('neckWidthMin','Minimum neck width',.7,1.3,.01,'×')}${number('neckWidthMax','Maximum neck width',.7,1.3,.01,'×')}</div><div class="two-col">${number('neckHeightMin','Minimum neck height',.75,1.25,.01,'×')}${number('neckHeightMax','Maximum neck height',.75,1.25,.01,'×')}</div><div class="two-col">${number('neckRadiusMin','Minimum neck roundness',.65,1.35,.01,'×')}${number('neckRadiusMax','Maximum neck roundness',.65,1.35,.01,'×')}</div></div><p class="hint">Interior pieces usually have two outward connectors; zero through four is possible. Edge pieces have fewer connections and straight borders. Fit checks ignore colors and do not guarantee printed fit.</p><div id="profile-summary"></div><p class="hint" id="fit-check-summary"></p><button type="button" id="retry-variation" class="secondary">New seed & retry</button></div>
        </div>
        <button type="button" id="cancel-pattern" class="secondary" hidden>Stop pattern generation</button>
        <label class="field"><span>Random seed <small>repeatable by design</small></span><div class="input-action"><input id="seed" data-setting="seed" type="text" maxlength="120" spellcheck="false" /><button id="new-seed" title="New seed" aria-label="New seed">${icon('shuffle')}</button></div></label>
      </div></details>
      <details open class="section"><summary><span class="section-index">02</span> Tabs & fit <span class="chevron">⌄</span></summary><div class="section-body">
        <div id="standard-tabs" style="display:contents">
        ${select('tabStyle', 'Tab style', [['jigsaw', 'Jigsaw · rounded'], ['rectangular', 'Rectangular · keyed'], ['triangular', 'Triangular · arrowhead'], ['none', 'None · no tabs']])}
        ${number('tabSize', 'Tab depth', 0.5, 100, 0.1, 'mm')}
        ${toggle('randomTabs', 'Random tab sizes')}
        <div class="two-col" id="random-range">${number('tabMin', 'Minimum depth', 0.5, 100, 0.1, 'mm')}${number('tabMax', 'Maximum depth', 0.5, 100, 0.1, 'mm')}</div>
        <p class="hint" id="tab-hint">Tabs are sized to fit their seam. Outer edges stay straight.</p>
        <p class="hint" id="tab-limit-hint"></p>
        </div>
        ${number('clearance', 'Fit clearance / tab margin', 0, 3, 0.01, 'mm')}
        ${toggle('autoClearance', 'Automatically reduce unsafe clearance')}
        ${toggle('customFits', 'Use custom fit suggestions')}
        <div id="custom-fit-values" class="custom-fit-values">
          ${number('fitSuperTight', 'Super tight gap', 0, 3, 0.01, 'mm')}
          ${number('fitTight', 'Tight gap', 0, 3, 0.01, 'mm')}
          ${number('fitLoose', 'Loose gap', 0, 3, 0.01, 'mm')}
        </div>
        <div class="fit-suggestions" aria-label="Suggested fits"><button data-fit="0.05">Super tight <small></small></button><button data-fit="0.15">Tight <small></small></button><button data-fit="0.3">Loose <small></small></button></div>
        <p class="hint" id="fit-hint"></p>
        <div class="note"><b>A real gap, not a thicker line.</b><p>Clearance is the total gap between mating pieces: half is removed from each side. It affects piece outlines only. Outer edges stay on the canvas boundary.</p></div>
      </div></details>
      <details open class="section"><summary><span class="section-index">03</span> Export <span class="chevron">⌄</span></summary><div class="section-body">
        ${select('exportMode', 'SVG geometry', [['mask', 'Cutting mask · Bambu negative cutter'], ['pieces', 'Piece outlines · shapes to keep'], ['cut', 'Cut lines · single shared seams']])}
        <p class="hint" id="export-hint"></p>
        ${number('strokeWidth', 'SVG line thickness', 0.01, 3, 0.01, 'mm')}
        <p class="hint">Stroke width changes appearance in preview and SVG. It does not define a physical cut width in Bambu Studio.</p>
        ${toggle('exportColors', 'Include piece colors in SVG')}
        ${toggle('exportLabels', 'Include piece numbers in SVG')}
        <p class="hint">Colors and numbers are preview-only until enabled here. SVG text labels use the viewer’s font.</p>
        <button id="guide-link" class="text-button">How to use this with a 3D model ↗</button>
      </div></details>
      <details open class="section"><summary><span class="section-index">04</span> Presets <span class="chevron">⌄</span></summary><div class="section-body">
        <label class="field"><span>Saved on this browser</span><select id="preset-select" aria-label="Saved preset"></select></label>
        <div class="two-col"><button id="load-preset" class="secondary">Load preset</button><button id="update-preset" class="secondary">Update settings</button></div>
        <label class="field"><span>Preset name</span><input id="preset-name" type="text" maxlength="100" placeholder="e.g. My first puzzle" /></label>
        <button id="save-preset" class="secondary full">＋ Save current as new preset</button>
        <div class="three-col"><button id="rename-preset" class="quiet">Rename</button><button id="duplicate-preset" class="quiet">Duplicate</button><button id="delete-preset" class="quiet danger">Delete</button></div>
        <div class="preset-files"><button id="import-presets" class="text-button">Import JSON</button><span>·</span><button id="export-presets" class="text-button">Export JSON</button></div>
        <input id="preset-file" type="file" accept="application/json,.json" hidden />
        <p class="hint" id="preset-message" role="status">All generation, preview, and export settings travel with a preset.</p>
      </div></details>
      <footer class="panel-footer">DESIGNED TO COME APART. BUILT TO FIT.</footer>
    </aside>
    <section class="preview-panel" aria-label="Live puzzle preview">
      <div class="preview-header"><div><span class="eyebrow">YOUR WORKSPACE</span><h2>Live preview <span class="live-dot"></span></h2></div><div class="preview-toggles">${toggle('colors', 'Colors')}${toggle('numbers', 'Numbers')}</div></div>
      <div class="canvas-topbar"><div class="segmented" aria-label="Preview mode"><button id="view-cut" data-view="cut">Shared cut lines</button><button id="view-pieces" data-view="pieces">Piece outlines</button><button id="view-mask" data-view="mask">Cutting mask</button></div><span id="mode-note">Nominal seams · no clearance</span></div>
      <div id="stage" class="stage" tabindex="0" aria-label="Puzzle canvas. Drag to pan, scroll to zoom, press 0 to fit.">
        <div class="canvas-corner top-left"></div><div class="canvas-corner bottom-right"></div>
        <svg id="preview" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Generated puzzle pattern"><g id="drawing"></g></svg>
        <div id="status" class="status" role="status" aria-live="polite"><span class="status-dot"></span><span id="status-text">Generating geometry…</span></div>
        <div id="error" class="error-banner" role="alert" hidden></div>
        <div id="warning" class="warning-banner" hidden></div>
        <div class="canvas-bottom"><span class="gesture-hint">DRAG TO PAN · SCROLL TO ZOOM</span><div class="zoom-toolbar"><button id="zoom-out" title="Zoom out" aria-label="Zoom out">${icon('minus')}</button><output id="zoom-value">100%</output><button id="zoom-in" title="Zoom in" aria-label="Zoom in">${icon('plus')}</button><span></span><button id="fit" title="Fit to window (0)" aria-label="Fit to window">${icon('fit')}</button></div></div>
      </div>
      <div class="preview-stats"><div><small>ACTUAL PIECES</small><strong id="stat-count">—</strong></div><div><small>CANVAS SIZE</small><strong id="stat-size">200 × 160 <em>mm</em></strong></div><div><small>ACTUAL TAB DEPTH</small><strong id="stat-tabs">—</strong></div><div class="precision"><span>↗</span><p>True vector geometry<small>Millimeter-accurate SVG</small></p></div></div>
      <div class="workspace-footer"><span id="generation-info">Local geometry. No uploads. No account.</span><span>MADE FOR YOUR NEXT MAKE.</span></div>
    </section>
  </main>
  <dialog id="help-dialog"><div class="dialog-header"><span class="eyebrow">FROM PATTERN TO PRINT</span><button id="close-guide" class="icon-button" aria-label="Close guide">×</button></div><h2>Choose what to remove.</h2>
    <div class="note"><b>Bambu Studio Cut / negative part: use Cutting mask.</b><p>Black channels are removed; holes preserve the puzzle pieces. Attach the SVG to the same model with operation Cut / negative part. Align X/Y at the requested millimeter scale, and position its extrusion through the full model height. Slice and inspect the gaps. Piece outlines are the shapes to keep; subtracting them removes your pieces. Fill color does not reverse the operation.</p></div>
    <p>The cutting mask is a 2D pattern extruded through your model. Negative volumes act during slicing; for separately exportable solids use the CAD intersection workflow below. Cutting-mask exports omit all decorations and strokes. A positive clearance is required.</p>
    <ol><li><b>Download Piece outlines.</b> Each piece is a closed, white filled path with black lines and geometric clearance already applied. Disable export colors and numbers for CAD. White paths still enclose filled geometry.</li><li><b>In a CAD tool that supports SVG and solid booleans,</b> import at millimeter scale, extrude each profile beyond the full model height, and intersect a copy of the model with each piece’s solid. Keep all profiles at the same origin. Export the resulting solids as STL or 3MF.</li><li><b>Import the resulting solids into Bambu Studio.</b> Check their X/Y dimensions and arrange them for printing. The pattern follows a straight extrusion through the model; it is not a 3D surface wrap.</li></ol>
    <div class="note"><b>Direct SVG import is also supported.</b><p>Bambu Studio’s File → Import menu includes SVG, and its SVG tool has an extrusion depth. This creates SVG-shaped geometry; it does not automatically intersect your existing model into puzzle pieces. Check scale after import.</p></div>
    <p><b>Cut lines</b> contain one outer boundary and each nominal shared seam once. Clearance is not applied. These are open centerlines for CAD/sketch workflows; convert them to explicit closed cutting channels in CAD if you need subtraction solids. Do not rely on stroke thickness as kerf or a physical cut.</p>
    <p class="hint">Workflow checked against the <a href="https://csm.bblcdn.com/hub/4668d0ca43994ff3bff4b37f1a65c2e7.pdf" target="_blank" rel="noreferrer">Bambu Lab import manual</a> and <a href="https://github.com/bambulab/BambuStudio/blob/master/src/slic3r/GUI/Gizmos/GLGizmoSVG.cpp" target="_blank" rel="noreferrer">Bambu Studio SVG tool source</a>, November 12, 2026. Keep SVG units at 1:1 scale; a mask can have smaller filled bounds than its canvas, especially for a single row or column. Align its original coordinates with your model rather than stretching its filled bounds to the canvas size. A full Bambu Studio print has not been tested here.</p>
    <h3>Geometry limits</h3><p>10–2000 mm per side; up to 500 pieces; 0–3 mm clearance. Tabs reserve room for at least a 0.5 mm neck after clearance. Short Voronoi seams are merged at shared vertices where valid, slightly adjusting the exact Voronoi boundaries while preserving piece count. Cleanup is reported in the preview. If a safe tab still cannot fit, try another seed, larger dimensions, fewer pieces, less clearance, or no tabs. Large requested depths are capped by local geometry; random tabs must still fit their minimum.</p>
    <p>Presets are stored on this browser and origin. Export JSON to move them between localhost, GitHub Pages, or another device. Clearing browser data removes local presets.</p>
    <button id="close-guide-bottom" class="primary">Back to the workshop</button>
  </dialog><div id="toast" class="toast" role="status" hidden></div>`;

let settings = { ...defaults };
let storageWarning = '';
try { const saved = localStorage.getItem('puzzle-foundry-current-v1'); if (saved) settings = validateSettings(JSON.parse(saved)); }
catch { storageWarning = 'Could not restore the last settings. Defaults loaded.'; }
let aspectRatio = settings.width / settings.height;
let presets: Preset[] = [];
try { presets = readPresets(); } catch { storageWarning = 'Preset storage is unavailable or invalid. Export JSON to keep a backup.'; }
let pattern: Pattern | undefined;
let imageEditor: { width: number; height: number; image: string } | undefined;
let connectorTools:ReturnType<typeof mountConnectorTools>|undefined;
let diagnostic: Diagnostic | undefined;
let valid = false, timer: ReturnType<typeof setTimeout>, requestId = 0;
let generationInFlight = false;
let worker = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' });
function resetGeometryWorker() {
  const onmessage = worker.onmessage, onerror = worker.onerror;
  worker.terminate(); clearTimeout(timer); ++requestId; valid = false;
  generationInFlight = false;
  $('#cancel-pattern').hidden=true;
  worker = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = onmessage; worker.onerror = onerror;
}
const stage = $('#stage'), svg = $<SVGSVGElement>('#preview');
let view = { x: 0, y: 0, width: 250, height: 200 }, fitWidth = 250;
let lastDimensions = '';

function toast(message: string) { const t = $('#toast'); t.textContent = message; t.hidden = false; setTimeout(() => { t.hidden = true; }, 4200); }
function syncControls() {
  for (const key of ['width', 'height', 'aspectLock']) $<HTMLInputElement>(`#${key}`).disabled = false;
  for (const input of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')) {
    const value = settings[input.dataset.setting as keyof Settings];
    if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = value as boolean;
    else input.value = String(value);
  }
  for (const chip of document.querySelectorAll<HTMLButtonElement>('[data-count]')) { chip.classList.toggle('active', +chip.dataset.count! === settings.count); chip.setAttribute('aria-pressed', String(+chip.dataset.count! === settings.count)); }
  const rect = settings.geometry !== 'voronoi', grid = settings.distribution === 'grid', advanced=!['rectangular','voronoi'].includes(settings.geometry);
  $('#standard-seams').hidden = $('#standard-tabs').hidden = usesHProfiles(settings.geometry);
  $('#keyed-info').hidden = settings.geometry !== 'keyedH';
  $('#smooth-info').hidden = settings.geometry !== 'smoothH';
  const actual=layout(settings).rows*layout(settings).columns;
  $<HTMLOptionElement>('#geometry option[value="mixed"]').disabled = actual<200;
  $('#mixed-guard').textContent = actual<200?'Mixed layouts need at least 200 actual pieces. The action below explicitly increases the count.':advanced?'Families are scattered. H-inspired pieces favor opposite outward sides, with varied counts. Outer borders stay straight.':'';
  $('#enable-mixed').hidden = actual>=200;
  $('#mixed-controls').hidden = settings.geometry!=='mixed';
  $('#variation-controls').hidden = !settings.variationBeta;
  $<HTMLInputElement>('#variationStrength').disabled = !settings.variationBeta;
  for(const k of ['neckWidthMin','neckWidthMax','neckRadiusMin','neckRadiusMax','neckHeightMin','neckHeightMax'])$<HTMLInputElement>(`#${k}`).disabled=!settings.variationBeta||!settings.randomNecks;
  for(const f of families) $<HTMLInputElement>(`#${f.weight}`).disabled = !settings[f.enabled];
  for(const f of knobFamilies){$<HTMLInputElement>(`#${f.weight}`).disabled = !settings.variationBeta||!settings[f.enabled];$<HTMLElement>(`[data-knob-gallery="${f.id}"]`).hidden=!settings[f.enabled];}
  $<HTMLSelectElement>('#tabStyle').disabled=advanced||settings.variationBeta;
  $<HTMLSelectElement>('#distribution').disabled = rect;
  const bySize = settings.sizingMode === 'size';
  $<HTMLInputElement>('#pieceSize').disabled = !bySize;
  $<HTMLInputElement>('#count').disabled = bySize;
  for (const chip of document.querySelectorAll<HTMLButtonElement>('[data-count]')) chip.disabled = bySize;
  $<HTMLSelectElement>('#gridMode').disabled = !rect || bySize;
  for (const k of ['rows', 'columns']) $<HTMLInputElement>(`#${k}`).disabled = !rect || settings.gridMode === 'auto' || bySize;
  $<HTMLInputElement>('#jitterEnabled').disabled = rect || !grid;
  $<HTMLInputElement>('#jitter').disabled = rect || !grid || !settings.jitterEnabled;
  $<HTMLInputElement>('#seamCurvature').disabled = !settings.curvatureEnabled||settings.seamSubset;
  $<HTMLInputElement>('#seamSubset').disabled = !settings.curvatureEnabled;
  $('#seam-subset-controls').hidden=!settings.curvatureEnabled||!settings.seamSubset;
  for(const k of ['seamCoverage','seamMin','seamMax'])$<HTMLInputElement>(`#${k}`).disabled=!settings.curvatureEnabled||!settings.seamSubset;
  $<HTMLSelectElement>('#seamShape').disabled=!settings.curvatureEnabled;
  $<HTMLInputElement>('#waveCycles').disabled=!settings.curvatureEnabled||settings.seamShape==='arc';
  const l = layout(settings);
  $('#piece-size-hint').textContent = bySize ? `${l.rows} rows × ${l.columns} columns = ${l.rows * l.columns} pieces. Base size: ${(settings.width / l.columns).toFixed(2)} × ${(settings.height / l.rows).toFixed(2)} mm. Each dimension is divided by the target and rounded to the nearest whole piece (minimum 1). Tabs and clearance change the outline; Voronoi sizes vary.` : 'Choose target piece size to calculate the count automatically. Size describes the base cell before tabs and clearance.';
  if (bySize) $<HTMLInputElement>('#count').value = String(l.rows * l.columns);
  if (rect && (settings.gridMode === 'auto' || bySize)) {
    $<HTMLInputElement>('#rows').value = String(l.rows);
    $<HTMLInputElement>('#columns').value = String(l.columns);
  }
  $('#grid-hint').textContent = bySize ? 'Rows, columns, and count are calculated from target piece size. Switch to Piece count to edit these controls.' : rect ? `${l.rows} rows × ${l.columns} columns = ${l.rows * l.columns} actual pieces. ${settings.gridMode === 'manual' ? 'Custom layout takes priority over requested count.' : 'Select custom layout to edit rows and columns.'}` : 'Row/column controls apply to rectangular geometry. Voronoi uses the exact requested point count.';
  $('#distribution-hint').textContent = rect ? 'Point distribution is used only by Voronoi geometry.' : grid ? 'Seed points in rows, displaced by the grid jitter below.' : 'Seeded random points with a minimum-distance exclusion radius.';
  $('#jitter-hint').textContent = rect ? 'Disabled to preserve the row/column layout. Use Seam curvature to bend its seams.' : !grid ? 'Jitter applies to grid seed points, not Poisson disk.' : '0% gives regular grid points; 80% allows ±40% of cell spacing. Custom counts use balanced rows.';
  const noTabs = settings.tabStyle === 'none' && !advanced;
  $<HTMLInputElement>('#tabSize').disabled = noTabs || settings.randomTabs;
  $<HTMLInputElement>('#randomTabs').disabled = noTabs;
  $('#random-range').hidden = !settings.randomTabs;
  for (const k of ['tabMin', 'tabMax']) $<HTMLInputElement>(`#${k}`).disabled = noTabs;
  $('#tab-hint').textContent = noTabs ? 'Tab controls are disabled. Seam curvature can still bend the boundaries, and clearance still applies.' : settings.randomTabs ? 'One seeded depth per seam, within this range. If the minimum cannot fit, generation stops.' : settings.tabStyle === 'jigsaw' ? 'Classic rounded bulbs, narrow necks, and smooth shoulders. Depth is limited to fit the seam safely.' : 'Depth is limited by seam length and neighboring geometry. Keyed heads are twice as wide as their depth.';
  if(advanced||settings.variationBeta)$('#tab-hint').textContent=settings.variationBeta?'Sketch profiles vary by family and style. Depth ranges are hard physical bounds; unsupported choices are replaced only by enabled profiles.':'Rounded connectors are complementary on every shared edge. H-inspired pieces favor, but are not locked to, opposite outward sides.';
  updateExportControls();
  connectorTools?.refresh();
  for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) { b.classList.toggle('active', b.dataset.view === settings.previewMode); b.setAttribute('aria-pressed', String(b.dataset.view === settings.previewMode)); }
  $('#mode-note').textContent = settings.previewMode === 'mask' ? `Red = material removed · ${pattern?.settings.clearance ?? settings.clearance} mm gap` : settings.previewMode === 'cut' ? 'Nominal seams · no clearance' : `Closed outlines · ${pattern?.settings.clearance ?? settings.clearance} mm gap`;
  syncNumericControls();
}
function updateExportControls() {
  const mask = settings.exportMode === 'mask';
  $<HTMLInputElement>('#exportColors').disabled = mask;
  $<HTMLInputElement>('#exportLabels').disabled = mask;
  $<HTMLInputElement>('#strokeWidth').disabled = mask;
  const problem = pattern && mask ? cuttingMaskError(pattern) : undefined;
  $('#export-hint').textContent = problem || (mask ? 'Filled cutting channels only: subtract these from the model to keep the puzzle pieces. Gap width is the actual clearance. Decorations and stroke width are disabled to protect cutter geometry.' : settings.exportMode === 'pieces' ? 'Filled puzzle pieces to KEEP. Use CAD intersection, not subtraction. Using these as a negative cutter removes the pieces and leaves the gaps.' : 'Nominal centerlines and outer boundary, not a negative cutter. Use Cutting mask for Bambu Cut / negative parts.');
  $<HTMLButtonElement>('#download').disabled = !valid || !!problem;
}
function updateDistributionGraphs() {
  for (const d of knobDistributions) {
    const card=$<HTMLElement>(`[data-distribution="${d.mean}"]`), mean=settings[d.mean], spread=settings[d.spread], maximum=settings[d.maximum];
    if (![mean,spread,maximum].every(Number.isFinite) || spread<=0) continue;
    const points=Array.from({length:121},(_,i)=>{
      const value=-100+i*200/120, height=Math.exp(-.5*((value-mean)/spread)**2);
      return `${i*2},${(72-height*62).toFixed(2)}`;
    }).join(' ');
    card.querySelector('svg')!.innerHTML=`<path d="M0 72H240" class="distribution-axis"/><path d="M120 4V72" class="distribution-zero"/><polyline points="${points}" class="distribution-curve"/>`;
    const peak=maximum*mean/100, width=maximum*spread/100;
    card.querySelector('.distribution-caption')!.textContent=maximum>0?`${d.ends} · peak ${peak.toFixed(2)} ${d.unit}, width ${width.toFixed(2)} ${d.unit}.`:`${d.ends} · set a maximum above zero to apply this curve.`;
  }
}
function syncNumericControls() {
  // Hide the whole field (including its slider/reset), keeping available switches visible.
  for (const input of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')) {
    const field = input.closest<HTMLElement>('.field, .toggle');
    if (field) field.hidden = input.disabled;
  }
  document.querySelector<HTMLElement>('.count-chips')!.parentElement!.hidden = settings.sizingMode === 'size';
  for (const row of document.querySelectorAll<HTMLElement>('.two-col')) {
    if (row.querySelector('[data-setting]')) row.hidden = [...row.querySelectorAll<HTMLElement>(':scope > .field')].every(field => field.hidden);
  }
  $('#distribution-hint').hidden = settings.geometry !== 'voronoi';
  $('#jitter-hint').hidden = $<HTMLInputElement>('#jitter').disabled;
  $('#curvature-description').hidden = !settings.curvatureEnabled;
  $('#curve-hint').hidden = !settings.curvatureEnabled;
  $('#tab-limit-hint').hidden = settings.tabStyle === 'none';
  $('#random-range').hidden = settings.tabStyle === 'none' || !settings.randomTabs;
  $('#custom-fit-values').hidden = !settings.customFits;
  $('#neck-controls').hidden=!settings.variationBeta||!settings.randomNecks;
  if (imageEditor) {
    for (const key of ['width', 'height', 'aspectLock']) {
      const input = $<HTMLInputElement>(`#${key}`);
      input.disabled = true; input.closest<HTMLElement>('.field, .toggle')!.hidden = true;
    }
    $<HTMLElement>('#width').closest<HTMLElement>('.two-col')!.hidden = true;
  } else {
    for (const key of ['width', 'height', 'aspectLock']) $<HTMLInputElement>(`#${key}`).disabled = false;
  }
  for (const slider of document.querySelectorAll<HTMLInputElement>('[data-slider]')) {
    const key = slider.dataset.slider as keyof Settings;
    const input = $<HTMLInputElement>(`#${key}`);
    if (key === 'knobOffsetX' || key === 'knobOffsetY' || key === 'knobOffsetCenter') {
      const grid = layout(settings);
      const spacing = key === 'knobOffsetX' ? settings.width / grid.columns : key === 'knobOffsetY' ? settings.height / grid.rows : Math.min(settings.width / grid.columns, settings.height / grid.rows);
      const maximum = Math.max(0, Math.floor((spacing / 2 - Math.max(.5, spacing * .05)) * 10) / 10);
      slider.max = String(maximum); input.max = slider.max;
      if (Number.isFinite(settings[key]) && settings[key] > maximum) { settings[key] = maximum; input.value = String(maximum); }
      slider.title = `Up to ${maximum} mm for the base piece size; individual edges may allow less`;
    }
    if (['tabSize', 'tabMin', 'tabMax'].includes(key)) {
      const capacity = pattern?.tabCapacity;
      // Random minimum must fit every seam; maximum/depth may be capped per seam.
      const maximum = capacity ? key === 'tabMin' ? capacity.min : capacity.max : 100;
      slider.min = '0.5'; slider.max = String(Math.max(.5, maximum)); slider.step = '0.01';
      input.max = slider.max; input.step = '0.01';
      slider.title = `Available depth up to ${slider.max} mm for this pattern`;
    }
    if (Number.isFinite(settings[key])) slider.value = input.value;
    slider.disabled = input.disabled;
    $<HTMLButtonElement>(`[data-reset="${key}"]`).disabled = input.disabled;
  }
  updateDistributionGraphs();
  const capacity = pattern?.tabCapacity;
  $('#tab-limit-hint').textContent = capacity && settings.tabStyle !== 'none' ? `Slider limit: ${capacity.max.toFixed(2)} mm for the largest seam; ${capacity.min.toFixed(2)} mm fits every seam. Typed values above these limits are capped geometrically. Limits update after generation.` : 'Tab sliders adapt to seam length, piece proportions, and tab style.';
  const grid = layout(settings);
  const spacing = settings.geometry === 'rectangular' ? Math.min(settings.width / grid.columns, settings.height / grid.rows) : Math.sqrt(settings.width * settings.height / settings.count);
  const scale = Number.isFinite(spacing) ? Math.min(1, Math.max(0.2, spacing / 15)) : 1;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-fit]')) {
    const custom = button.dataset.fit === '0.05' ? settings.fitSuperTight : button.dataset.fit === '0.15' ? settings.fitTight : settings.fitLoose;
    const gap = settings.customFits ? custom : Math.max(.01, Math.round(+button.dataset.fit! * scale * 100) / 100);
    button.dataset.gap = String(gap); button.querySelector('small')!.textContent = `${gap} mm`;
    button.disabled = !Number.isFinite(spacing);
  }
  $('#fit-hint').textContent = `${settings.customFits ? 'Custom suggestions use your exact values, without scaling.' : 'Suggested total gaps, scaled for your pieces.'} ${settings.autoClearance ? 'Unsafe gaps are reduced automatically.' : 'Exact clearance: unsafe gaps block export and affected cells turn red.'} Start with a test print.`;
}
function setBusy() { if (diagnostic) { diagnostic = undefined; render(); fit(); } document.querySelectorAll('[data-setting][aria-invalid]').forEach(el => el.removeAttribute('aria-invalid')); valid = false; $<HTMLButtonElement>('#download').disabled = true; $('#status').className = 'status busy'; $('#status-text').textContent = 'Generating geometry…'; }
function showError(message: string, detail?: Diagnostic) {
  valid = false; $<HTMLButtonElement>('#download').disabled = true;
  diagnostic = detail;
  if (detail?.parameter) document.getElementById(detail.parameter)?.setAttribute('aria-invalid', 'true');
  const error = $('#error'); error.textContent = `${message} ${detail ? 'Invalid draft: red cells block export. The last valid pattern is retained.' : pattern ? 'Showing the last valid pattern. Export is paused.' : 'Adjust settings to create a valid pattern.'}`; error.hidden = false;
  $('#status').className = 'status failed'; $('#status-text').textContent = 'Settings need attention';
  render(); if (detail) fit();
}
function schedule() {
  if(generationInFlight)resetGeometryWorker();
  if (imageEditor) document.querySelector('.image-workshop')?.dispatchEvent(new Event('puzzle-settings-change'));
  const confirmCuts = document.querySelector<HTMLButtonElement>('#iw-to-download'); if (confirmCuts && imageEditor) confirmCuts.disabled = true;
  if (imageEditor) { settings.width = imageEditor.width; settings.height = imageEditor.height; settings.aspectLock = false; }
  clearTimeout(timer); ++requestId; setBusy();
  $('#fit-check-summary').textContent=settings.variationBeta?'Checking new settings…':'';
  if(!imageEditor)try{localStorage.setItem('puzzle-foundry-current-v1',JSON.stringify(validateSettings(settings)));}catch{/* Keep the last valid saved settings while a draft is invalid. */}
  timer = setTimeout(() => {
    try { const checked = validateSettings(settings); generationInFlight=true; $('#cancel-pattern').hidden=false; worker.postMessage({ id: requestId, settings: checked }); }
    catch (error) { showError((error as Error).message); }
  }, 160);
}
worker.onmessage = ({ data }) => {
  if (data.id !== requestId) return;
  if(data.progress) { $('#status-text').textContent=`${data.progress.message} · ${data.progress.completed}/${data.progress.total}`; return; }
  generationInFlight=false; $('#cancel-pattern').hidden=true;
  if (data.error) { showError(data.error, data.diagnostic); return; }
  diagnostic = undefined;
  document.querySelectorAll('[data-setting][aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  pattern = data.pattern; valid = !pattern!.settings.variationBeta || !!pattern!.fitCheck?.passed;
  const confirmCuts = document.querySelector<HTMLButtonElement>('#iw-to-download'); if (confirmCuts && imageEditor) confirmCuts.disabled = !valid;
  syncNumericControls();
  if (settings.clearance !== pattern!.settings.clearance) {
    settings.clearance = pattern!.settings.clearance;
    $<HTMLInputElement>('#clearance').value = String(settings.clearance);
    syncNumericControls();
  }
  // A preview/export toggle can change while the worker is running.
  for (const k of visualKeys) (pattern!.settings as unknown as Record<string, unknown>)[k] = settings[k];
  $('#error').hidden = true; $<HTMLButtonElement>('#download').disabled = false;
  $('#status').className = valid?'status':'status failed'; $('#status-text').textContent = valid?'Geometry ready':'Beta check needs attention';
  $('#warning').hidden = !pattern!.warnings.length; $('#warning').textContent = pattern!.warnings.join(' ');
  render();
  const dimensionKey = `${pattern!.settings.width}x${pattern!.settings.height}`;
  if (dimensionKey !== lastDimensions) { lastDimensions = dimensionKey; fit(); }
  try { localStorage.setItem('puzzle-foundry-current-v1', JSON.stringify(settings)); } catch { toast('Browser storage is unavailable. Export presets to keep your settings.'); }
};
worker.onerror = () => showError('The geometry worker could not start. Reload the app from the local server, or rebuild the static site.');
const visualKeys: (keyof Settings)[] = ['colors', 'numbers', 'previewMode', 'exportMode', 'exportColors', 'exportLabels', 'strokeWidth', 'aspectLock', 'customFits', 'fitSuperTight', 'fitTight', 'fitLoose'];

function render() {
  updateExportControls();
  if (diagnostic) {
    const d = diagnostic, affected = new Set(d.affected);
    $('#drawing').innerHTML = d.cells.map((points, id) => `<path class="diagnostic-cell${affected.has(id) ? ' problematic-cell' : ''}" data-piece="${id + 1}" d="${pathData(points)}" fill="${affected.has(id) ? '#f18a82' : '#ffffff'}" stroke="${affected.has(id) ? '#b42318' : '#89968b'}" stroke-width="${Math.min(d.width, d.height) / 250}"><title>Piece ${id + 1}${affected.has(id) ? ': geometry blocks export' : ''}</title></path>`).join('');
    $('#mode-note').textContent = 'Invalid draft cells · red cells block export';
    $('#stat-count').textContent = String(d.cells.length);
    $('#stat-size').textContent = `${d.width} × ${d.height} mm`;
    $('#stat-tabs').textContent = 'Invalid draft';
    $('#generation-info').textContent = `Affected pieces: ${d.affected.map(id => id + 1).join(', ')} · export paused`;
    return;
  }
  if (!pattern) return;
  const p = pattern, s = p.settings, maskView = settings.previewMode === 'mask', pieces = settings.previewMode !== 'cut';
  const totalWeight=families.reduce((sum,f)=>sum+(s[f.enabled]?s[f.weight]:0),0)||1;
  $('#family-summary').innerHTML=p.familyCounts?`<table><caption>Piece families · ${p.pieces.length} pieces</caption><thead><tr><th>Family</th><th>Wanted</th><th>Count</th><th>Actual</th></tr></thead><tbody>${families.map(f=>`<tr><td>${f.name}</td><td>${s.geometry==='mixed'?((s[f.enabled]?s[f.weight]:0)/totalWeight*100).toFixed(1)+'%':'—'}</td><td>${p.familyCounts![f.id]||0}</td><td>${((p.familyCounts![f.id]||0)/p.pieces.length*100).toFixed(1)}%</td></tr>`).join('')}</tbody></table><p class="hint">Boundary pieces have straight outside edges. Counts may differ from requested weights to keep all connections compatible.</p>`:'';
  if (usesHProfiles(s.geometry)) {
    const seams = p.edges.filter(e => e.keyIndex !== undefined);
    $('#family-summary').textContent = `${new Set(seams.map(e => e.keyIndex)).size} distinct profiles across ${seams.length} seams.`;
  }
  const fc=p.fitCheck;
  const profileTotal=Object.values(p.connectorCounts||{}).reduce((a,b)=>a+b,0)||1;
  const available=getProfiles(s).filter(v=>!s.disabledVariants?.includes(v.id)&&knobFamilies.some(f=>f.id===v.family&&s[f.enabled]&&s[f.weight]>0));
  $('#profile-summary').innerHTML=s.variationBeta?`<table class="profile-stats"><caption>Actual connector families</caption><tbody>${knobFamilies.map(f=>{const count=getProfiles(s).filter(v=>v.family===f.id).reduce((n,v)=>n+(p.connectorCounts?.[v.id]||0),0);return `<tr><td>${f.name}</td><td>${count}</td><td>${(count/profileTotal*100).toFixed(1)}%</td></tr>`;}).join('')}</tbody></table><p class="hint">${Object.keys(p.connectorCounts||{}).length}/${available.length} styles used · ${p.connectorSubstitutions||0} safe substitutions. Interior outgoing connectors: ${Object.entries(p.interiorOutgoingHistogram||{}).map(([count,n])=>`${count} knobs: ${n} pieces`).join(' · ')}.</p>`:'';
  $('#fit-check-summary').textContent=s.variationBeta?(fc?`${fc.passed?'Passed':'Not passed'} · ${fc.checked} candidate fits tested · ${fc.complete?'complete':'time limit reached'} · ${fc.maxInterchangeable} maximum interchangeable pieces found · ${fc.attempts} attempt(s). ${fc.passed?'':'Red pieces need attention; export paused.'}`:'Generate a checked preview to enable export.') : '';
  const lineColor = settings.colors ? '#324e40' : '#000000';
  $('#mode-note').textContent = pieces ? `Closed outlines · ${s.clearance} mm gap` : 'Nominal seams · no clearance';
  let markup = imageEditor ? `<image class="puzzle-source-image" href="${escapeXml(imageEditor.image)}" width="${s.width}" height="${s.height}" preserveAspectRatio="none"/>` : '';
  if (imageEditor) markup += '<g class="image-puzzle-overlay">';
  for (const piece of p.pieces) markup += `<path class="piece-fill" d="${pathData(pieces ? piece.outline : piece.nominal)}" fill="${settings.colors ? palette[piece.id % palette.length] : '#ffffff'}" ${pieces ? `stroke="${lineColor}" stroke-width="${settings.strokeWidth}"` : 'stroke="none"'}><title>Piece ${piece.id + 1}</title></path>`;
  if (!pieces) {
    markup += `<g class="preview-cut-lines" fill="none" stroke="${lineColor}" stroke-width="${settings.strokeWidth}" stroke-linejoin="miter"><path d="M0 0H${s.width}V${s.height}H0Z"/>`;
    for (const e of p.edges.filter(e => e.cells.length === 2)) markup += `<path d="${pathData(e.points, false)}"/>`;
    markup += '</g>';
  }
  if (maskView && !cuttingMaskError(p)) markup += `<path class="mask-preview" d="${cuttingMask(p).map(points => pathData(points)).join(' ')}" fill="#e05246" fill-rule="evenodd" stroke="none"/>`;
  if (maskView) $('#mode-note').textContent = cuttingMaskError(p) || `Red = material removed · ${s.clearance} mm gap`;
  if(fc&&!fc.passed)for(const id of fc.affected)markup+=`<path class="ambiguous-piece" d="${pathData(p.pieces[id].outline)}" fill="#e05246" fill-opacity=".45" stroke="#b42318" stroke-width="${settings.strokeWidth}"/>`;
  if (settings.numbers) for (const piece of p.pieces) markup += `<text class="piece-number" x="${piece.center[0]}" y="${piece.center[1]}" text-anchor="middle" dominant-baseline="central" font-size="${Math.min(4, Math.sqrt(s.width * s.height / p.pieces.length) / 7)}" fill="${settings.colors ? '#3d5143' : '#000000'}">${piece.id + 1}</text>`;
  if (imageEditor) markup += '</g>';
  const offset = Math.min(s.width, s.height) * 0.08, textSize = offset * 0.4;
  markup += `<g class="dimension-lines" fill="none" stroke="#89968b" stroke-width="${offset * .035}"><path d="M0 ${-offset * .5}V${-offset * 1.5} M${s.width} ${-offset * .5}V${-offset * 1.5} M0 ${-offset}H${s.width}"/><path d="M${-offset * .5} 0H${-offset * 1.5} M${-offset * .5} ${s.height}H${-offset * 1.5} M${-offset} 0V${s.height}"/></g><g fill="#718074" font-family="monospace" font-size="${textSize}"><text x="${s.width / 2}" y="${-offset * 1.35}" text-anchor="middle">${s.width} mm</text><text transform="translate(${-offset * 1.35},${s.height / 2}) rotate(-90)" text-anchor="middle">${s.height} mm</text></g>`;
  $('#drawing').innerHTML = markup;
  $('#stat-count').textContent = String(p.pieces.length);
  $('#stat-size').innerHTML = `${s.width} × ${s.height} <em>mm</em>`;
  $('#stat-tabs').innerHTML = p.maxTab ? `${p.minTab.toFixed(2)}${p.maxTab - p.minTab > .005 ? `–${p.maxTab.toFixed(2)}` : ''} <em>mm</em>` : 'None';
  const bends=p.edges.filter(e=>e.curvature>0).map(e=>e.curvature),cs=p.curvatureSummary;
  $('#curve-hint').textContent = bends.length||s.seamSubset ? `Actual bend: ${bends.length?Math.min(...bends).toFixed(2):'0.00'}–${p.maxCurve.toFixed(2)} mm. ${cs?`${cs.affected.length}/${p.pieces.length} pieces affected; ${cs.arcs} arc and ${cs.waves} wave seams. `:''}Larger tabs leave less room for curves.` : '';
  $('#generation-info').textContent = `${s.geometry !== 'voronoi' ? `${p.rows} × ${p.columns} ${s.geometry}` : `${s.distribution === 'poisson' ? 'Poisson' : 'Grid'} Voronoi`} · ${p.edges.filter(e => e.cells.length === 2).length} shared seams · ${Math.round(p.elapsed)} ms`;
}
function applyView() { svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`); $('#zoom-value').textContent = `${Math.round(fitWidth / view.width * 100)}%`; }
function fit() {
  if ((!pattern && !diagnostic) || !stage.clientWidth || !stage.clientHeight) return;
  const s = diagnostic || pattern!.settings, ratio = stage.clientWidth / stage.clientHeight;
  const height = Math.max(s.height * 1.5, s.width * 1.5 / ratio), width = height * ratio;
  view = { x: (s.width - width) / 2, y: (s.height - height) / 2, width, height }; fitWidth = width; applyView();
}
function zoom(factor: number, fx = .5, fy = .5) {
  const newWidth = Math.min(fitWidth * 5, Math.max(fitWidth / 20, view.width * factor));
  const f = newWidth / view.width;
  view = { x: view.x + view.width * fx * (1 - f), y: view.y + view.height * fy * (1 - f), width: newWidth, height: view.height * f }; applyView();
}
stage.addEventListener('wheel', e => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoom(Math.exp(e.deltaY * .0015), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }, { passive: false });
let drag: { x: number; y: number; startX: number; startY: number; id: number } | undefined;
stage.addEventListener('pointerdown', e => { if ((e.target as Element).closest('button') || e.button !== 0) return; drag = { x: view.x, y: view.y, startX: e.clientX, startY: e.clientY, id: e.pointerId }; stage.setPointerCapture(e.pointerId); stage.classList.add('dragging'); });
stage.addEventListener('pointermove', e => { if (!drag || drag.id !== e.pointerId) return; view.x = drag.x - (e.clientX - drag.startX) * view.width / stage.clientWidth; view.y = drag.y - (e.clientY - drag.startY) * view.height / stage.clientHeight; applyView(); });
const endDrag = () => { drag = undefined; stage.classList.remove('dragging'); };
stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);
stage.addEventListener('keydown', e => { if (e.key === '0') fit(); if (e.key === '+' || e.key === '=') zoom(.8); if (e.key === '-') zoom(1.25); });
$('#fit').addEventListener('click', fit); $('#zoom-in').addEventListener('click', () => zoom(.8)); $('#zoom-out').addEventListener('click', () => zoom(1.25));
new ResizeObserver(() => fit()).observe(stage);

for (const input of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')) input.addEventListener('input', () => {
  const k = input.dataset.setting as keyof Settings;
  const value = input instanceof HTMLInputElement && input.type === 'checkbox' ? input.checked : input instanceof HTMLInputElement && (input.type === 'number' || input.type === 'range') ? input.valueAsNumber : input.value;
  (settings as unknown as Record<string, unknown>)[k] = value;
  if (k === 'geometry' && usesHProfiles(settings.geometry)) settings.variationBeta = false;
  if(k==='variationBeta'&&value&&settings.tabStyle==='none')settings.tabStyle='jigsaw';
  if (k === 'exportMode' && value === 'mask') settings.previewMode = 'mask';
  if (k === 'aspectLock' && settings.aspectLock && Number.isFinite(settings.width / settings.height) && settings.width > 0 && settings.height > 0) aspectRatio = settings.width / settings.height;
  if (settings.aspectLock && (k === 'width' || k === 'height') && Number.isFinite(value)) {
    if (k === 'width') settings.height = +(settings.width / aspectRatio).toFixed(3);
    else settings.width = +(settings.height * aspectRatio).toFixed(3);
  }
  // Avoid resetting a partially edited numeric/text input or moving the seed caret.
  if (k === 'width' && settings.aspectLock) $<HTMLInputElement>('#height').value = String(settings.height);
  if (k === 'height' && settings.aspectLock) $<HTMLInputElement>('#width').value = String(settings.width);
  if (!['width', 'height', 'seed', 'count', 'rows', 'columns', 'tabSize', 'tabMin', 'tabMax', 'clearance', 'strokeWidth'].includes(k)) syncControls();
  if (['count', 'rows', 'columns', 'pieceSize', 'width', 'height'].includes(k) && Number.isFinite(value)) { const active = document.activeElement; syncControls(); (active as HTMLElement)?.focus(); }
  if (visualKeys.includes(k)) {
    try {
      validateSettings(settings);
      if (pattern && valid) pattern.settings = { ...settings };
      else schedule();
      render();
      if (valid) try { localStorage.setItem('puzzle-foundry-current-v1', JSON.stringify(settings)); } catch { /* preset export stays available */ }
    } catch (error) { ++requestId; clearTimeout(timer); showError((error as Error).message); }
    if (k === 'exportMode') syncControls();
  } else schedule();
  syncNumericControls();
});
for (const slider of document.querySelectorAll<HTMLInputElement>('[data-slider]')) slider.addEventListener('input', () => {
  const input = $<HTMLInputElement>(`#${slider.dataset.slider}`);
  input.value = slider.value; input.dispatchEvent(new Event('input', { bubbles: true }));
});
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-reset]')) button.addEventListener('click', () => {
  const key = button.dataset.reset as keyof Settings, input = $<HTMLInputElement>(`#${key}`);
  input.value = String(defaults[key]); input.dispatchEvent(new Event('input', { bubbles: true }));
});
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-fit]')) button.addEventListener('click', () => {
  const input = $<HTMLInputElement>('#clearance'); input.value = button.dataset.gap!;
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
for (const chip of document.querySelectorAll<HTMLButtonElement>('[data-count]')) chip.addEventListener('click', () => { settings.count = +chip.dataset.count!; syncControls(); schedule(); });
for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) b.addEventListener('click', () => { settings.previewMode = b.dataset.view as Settings['previewMode']; if (pattern) pattern.settings.previewMode = settings.previewMode; syncControls(); render(); });
$('#new-seed').addEventListener('click', () => { settings.seed = `seed-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`; syncControls(); schedule(); });
function download(content: string, filename: string, type: string) { const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
$('#download').addEventListener('click', () => { if (!pattern || !valid) return; pattern.settings = { ...settings }; try { download(exportSvg(pattern), svgFilename(pattern), 'image/svg+xml'); toast(settings.exportMode === 'mask' ? 'Cutting mask downloaded. Use as Cut / negative part; extrude through the full model height.' : 'SVG downloaded. Keep the millimeter scale when importing.'); } catch (error) { toast((error as Error).message); } });

function refreshPresets(selected?: string) {
  const select = $<HTMLSelectElement>('#preset-select'); const current = selected || select.value;
  select.innerHTML = presets.length ? presets.map(p => `<option value="${escapeXml(p.id)}">${escapeXml(p.name)}</option>`).join('') : '<option value="">No saved presets</option>';
  if (presets.some(p => p.id === current)) select.value = current;
  const p = presets.find(p => p.id === select.value); $<HTMLInputElement>('#preset-name').value = p?.name || '';
  for (const id of ['load-preset', 'update-preset', 'rename-preset', 'duplicate-preset', 'delete-preset']) $<HTMLButtonElement>(`#${id}`).disabled = !p;
}
const selectedPreset = () => presets.find(p => p.id === $<HTMLSelectElement>('#preset-select').value);
function savePresets(next: Preset[], selected?: string) {
  if (next.length > 100) throw new Error('Keep at most 100 presets. Export a backup, then delete unused presets.');
  writePresets(next); presets = next; refreshPresets(selected); $('#preset-message').textContent = 'Saved in this browser. Export JSON for a portable backup.';
}
function presetAction(action: () => void) { try { action(); } catch (error) { $('#preset-message').textContent = (error as Error).message; toast((error as Error).message); } }
function presetName() { const name = $<HTMLInputElement>('#preset-name').value.trim(); if (!name) throw new Error('Give your preset a name first.'); return name; }
$('#preset-select').addEventListener('change', () => { const p = selectedPreset(); $<HTMLInputElement>('#preset-name').value = p?.name || ''; });
$('#save-preset').addEventListener('click', () => presetAction(() => { const p = { id: crypto.randomUUID(), name: presetName(), settings: validateSettings(settings) }; savePresets([...presets, p], p.id); toast('New preset saved.'); }));
$('#load-preset').addEventListener('click', () => { const p = selectedPreset(); if (p) { settings = structuredClone(p.settings); aspectRatio = settings.width / settings.height; syncControls(); schedule(); toast(`Loaded ${p.name}.`); } });
$('#update-preset').addEventListener('click', () => presetAction(() => { const p = selectedPreset(); if (p) { const next = presets.map(v => v.id === p.id ? { ...v, settings: validateSettings(settings) } : v); savePresets(next, p.id); toast('Preset settings updated.'); } }));
$('#rename-preset').addEventListener('click', () => presetAction(() => { const p = selectedPreset(); if (p) savePresets(presets.map(v => v.id === p.id ? { ...v, name: presetName() } : v), p.id); }));
$('#duplicate-preset').addEventListener('click', () => presetAction(() => { const p = selectedPreset(); if (p) { const copy = { ...structuredClone(p), id: crypto.randomUUID(), name: `${p.name.slice(0, 90)} (copy)` }; savePresets([...presets, copy], copy.id); } }));
$('#delete-preset').addEventListener('click', () => presetAction(() => { const p = selectedPreset(); if (p) { const next = presets.filter(v => v.id !== p.id); savePresets(next); toast(`Deleted ${p.name}.`); } }));
$('#export-presets').addEventListener('click', () => download(JSON.stringify({ version: 1, presets }, null, 2), 'puzzle-foundry-presets.json', 'application/json'));
$('#import-presets').addEventListener('click', () => $<HTMLInputElement>('#preset-file').click());
$('#preset-file').addEventListener('change', async () => {
  const input = $<HTMLInputElement>('#preset-file'), file = input.files?.[0]; if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('Preset JSON must be smaller than 2 MB.');
    const imported = parsePresets(JSON.parse(await file.text()));
    // Import appends copies. Existing presets are never overwritten by a file.
    const copies = imported.map(p => ({ ...p, id: crypto.randomUUID() }));
    savePresets([...presets, ...copies], copies[0]?.id); toast(`Imported ${copies.length} presets.`);
  } catch (error) { $('#preset-message').textContent = (error as Error).message; } finally { input.value = ''; }
});
for (const id of ['guide', 'guide-link']) $(`#${id}`).addEventListener('click', () => $<HTMLDialogElement>('#help-dialog').showModal());
for (const id of ['close-guide', 'close-guide-bottom']) $(`#${id}`).addEventListener('click', () => $<HTMLDialogElement>('#help-dialog').close());
connectorTools=mountConnectorTools($('#connector-tools'),()=>settings,(next,regenerate)=>{
  settings=next;syncControls();
  if(regenerate)schedule();
  else if(!imageEditor)try{localStorage.setItem('puzzle-foundry-current-v1',JSON.stringify(settings));}catch{/* Existing storage notices remain available. */}
  if(imageEditor)document.querySelector('.image-workshop')?.dispatchEvent(new Event('puzzle-settings-change'));
});
syncControls(); refreshPresets(); schedule();
if (storageWarning) toast(storageWarning);

function mountImagePuzzleEditor(controls: HTMLElement, preview: HTMLElement, initial: Settings, image: string, paused = false) {
  const previous = { ...settings };
  const panel = $('.settings-panel'), workspacePreview = $('.preview-panel');
  const panelHome = document.createComment('puzzle settings'), previewHome = document.createComment('puzzle preview');
  panel.before(panelHome); workspacePreview.before(previewHome);
  controls.append(panel); preview.append(workspacePreview);
  imageEditor = { width: initial.width, height: initial.height, image };
  settings = { ...defaults, ...initial, previewMode: paused ? initial.previewMode : 'pieces' }; aspectRatio = initial.width / initial.height;
  const svgButton = document.createElement('button'); svgButton.className = 'secondary'; svgButton.textContent = 'Download pattern SVG';
  svgButton.onclick = () => { if (valid) $<HTMLButtonElement>('#download').click(); else toast('Wait for valid geometry before downloading.'); };
  controls.append(svgButton);
  const restart = document.createElement('button'); restart.id = 'restart-cut-preview'; restart.className = 'secondary'; restart.textContent = 'Generate / restart cut preview';
  restart.onclick = () => { resetGeometryWorker(); schedule(); };
  controls.prepend(restart);
  const library = document.createElement('div'); library.className = 'ready-cut-library';
  library.innerHTML = `<label class="field"><span>Ready-to-use cut patterns</span><select id="ready-cut-pattern">${cutLibrary.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select></label><button id="apply-ready-cut" class="secondary">Apply cut pattern</button><p class="hint" id="ready-cut-note">Standard model sizes load precomputed cuts immediately. Custom sizes generate once to preserve accurate dimensions.</p>`;
  controls.prepend(library);
  let libraryRequest = 0;
  library.querySelector('button')!.onclick = async () => {
    const preset = cutLibrary.find(p => p.id === (library.querySelector('select') as HTMLSelectElement).value)!;
    resetGeometryWorker(); const id = ++libraryRequest, expectedJob = requestId;
    settings = { ...preset.settings, width: initial.width, height: initial.height, previewMode: 'pieces' }; syncControls(); setBusy();
    document.querySelector('.image-workshop')?.dispatchEvent(new Event('puzzle-settings-change'));
    try {
      const response = await fetch(new URL(`patterns/${preset.id}-${initial.width}x${initial.height}.json`, document.baseURI));
      if (id !== libraryRequest || expectedJob !== requestId) return;
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw new Error('custom size');
      const ready = await response.json() as Pattern;
      if (id !== libraryRequest || expectedJob !== requestId) return;
      if (ready.settings.width !== initial.width || ready.settings.height !== initial.height) throw new Error('size mismatch');
      settings = { ...defaults, ...ready.settings, previewMode: 'pieces' }; syncControls();
      worker.onmessage?.call(worker, new MessageEvent('message', { data: { id: requestId, pattern: ready } }));
      document.querySelector('.image-workshop')?.dispatchEvent(new Event('puzzle-settings-change'));
      library.querySelector('#ready-cut-note')!.textContent = 'Ready-made cuts applied. No geometry regeneration needed. You can customize them below.';
    } catch {
      if (id !== libraryRequest || expectedJob !== requestId) return;
      library.querySelector('#ready-cut-note')!.textContent = 'Generating this pattern at your custom model size…'; schedule();
    }
  };
  document.body.classList.add('editing-image-cuts');
  syncControls();
  if (paused) {
    resetGeometryWorker(); pattern = undefined; diagnostic = undefined; $('#drawing').innerHTML = '';
    $('#error').hidden = true; $('#warning').hidden = true; $('#stat-count').textContent = '—'; $('#stat-tabs').textContent = '—'; $('#stat-size').textContent = `${initial.width} × ${initial.height} mm`;
    const confirm = document.querySelector<HTMLButtonElement>('#iw-to-download'); if (confirm) confirm.disabled = true;
    $('#download').setAttribute('disabled', ''); $('#status').className = 'status'; $('#status-text').textContent = 'Preview paused · generate or apply a ready pattern to continue';
  } else schedule();
  requestAnimationFrame(fit);
  return {
    getSettings() { return { ...settings }; },
    getPattern() {
      if (!valid || !pattern || pattern.settings.width !== initial.width || pattern.settings.height !== initial.height) throw new Error('Wait for a valid cut preview before confirming. Adjust any settings marked red.');
      return structuredClone(pattern);
    },
    dispose() {
      ++libraryRequest; resetGeometryWorker();
      panelHome.replaceWith(panel); previewHome.replaceWith(workspacePreview); svgButton.remove(); restart.remove(); library.remove();
      imageEditor = undefined; document.body.classList.remove('editing-image-cuts');
      settings = previous; aspectRatio = previous.width / previous.height; syncControls(); schedule();
    },
  };
}
async function startImageWorkflow() {
  if (document.querySelector('.image-workshop')) return;
  try { localStorage.setItem('puzzle-foundry-mode', 'image'); } catch { /* IndexedDB reports session storage errors separately. */ }
  const { openImageWorkshop } = await import('./image-workshop'); openImageWorkshop({ ...settings }, mountImagePuzzleEditor);
  const dialog = $<HTMLDialogElement>('.image-workshop'); dialog.classList.add('main-image-workflow');
  dialog.addEventListener('close', () => { try { localStorage.setItem('puzzle-foundry-mode', 'svg'); } catch { /* Optional preference. */ } }, { once: true });
  const close = $<HTMLButtonElement>('#iw-close'); close.textContent = 'SVG-only mode'; close.setAttribute('aria-label', 'Switch to SVG-only mode');
}
$('#image-workshop').addEventListener('click', () => { void startImageWorkflow(); });
$('#svg-tolerance-test').addEventListener('click', async () => (await import('./tolerance-dialog')).openToleranceTest());
$('#enable-mixed').addEventListener('click',()=>{ settings={...settings,count:200,sizingMode:'count',gridMode:'auto',geometry:'mixed'};syncControls();schedule(); });
$('#retry-variation').addEventListener('click',()=>{ settings.seed=crypto.randomUUID().slice(0,12); syncControls();schedule(); });
$('#reset-mix').addEventListener('click',()=>{for(const f of families){(settings as unknown as Record<string,unknown>)[f.enabled]=defaults[f.enabled];(settings as unknown as Record<string,unknown>)[f.weight]=defaults[f.weight];}syncControls();schedule();});
$('#cancel-pattern').addEventListener('click',()=>{ resetGeometryWorker();$('#cancel-pattern').hidden=true;setBusy();$('#status-text').textContent='Pattern generation stopped · edit settings or restart preview'; });
let savedMode = 'image'; try { savedMode = localStorage.getItem('puzzle-foundry-mode') || 'image'; } catch { /* Default to image workflow. */ }
if ((new URLSearchParams(location.search).get('mode') || savedMode) !== 'svg') void startImageWorkflow();
