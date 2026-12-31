import './tolerance-dialog.css';
import { pathData } from './svg';
import { exportToleranceTest, initialTest, testLayout, testPair } from './tolerance-test';

export function openToleranceTest(nozzle = initialTest.nozzle) {
  const dialog = document.createElement('dialog');
  dialog.className = 'tolerance-dialog';
  dialog.setAttribute('aria-labelledby', 'test-title');
  dialog.innerHTML = `
    <div class="dialog-header"><span class="eyebrow">BAMBU LAB A1 · SINGLE FILAMENT</span>
      <button class="icon-button" aria-label="Close tolerance test">×</button></div>
    <h2 id="test-title">Test your puzzle fit</h2>
    <div class="test-grid">
      <div>
        <label class="field"><span>Nozzle diameter</span>
          <select id="test-nozzle"><option value="0.4">0.4 mm</option><option value="0.2">0.2 mm</option></select>
        </label>
        <div class="three-col">${(['min','max','step'] as const).map((key,i) =>
          `<label class="field"><span>${['Start','End','Step'][i]} (mm)</span>
            <input id="test-${key}" type="number" min="${i===2 ? .01 : 0}" max="1" step="0.01" value="${initialTest[key]}">
          </label>`).join('')}</div>
        <p>Each half has the full gap engraved on top. Match equal numbers, then try the pairs from loose to tight.</p>
        <p>Use the best fit as your puzzle’s cut tolerance. Print with the same filament and slicer settings as the puzzle.</p>
        <p id="test-print"></p>
      </div>
      <figure><svg id="test-plate" viewBox="0 0 256 256" role="img" aria-label="Top view of the arranged tolerance pairs"></svg>
        <figcaption>256 × 256 mm plate · top view</figcaption></figure>
    </div>
    <div id="test-message" role="status"></div>
    <button type="button" class="primary" id="test-download">Download test 3MF</button>`;
  document.body.append(dialog);
  const select = dialog.querySelector<HTMLSelectElement>('#test-nozzle')!;
  select.value = String(nozzle);
  const value = (name: string) => dialog.querySelector<HTMLInputElement>('#test-' + name)!.valueAsNumber;
  const options = () => ({ nozzle: Number(select.value), min: value('min'), max: value('max'), step: value('step') });
  const button = dialog.querySelector<HTMLButtonElement>('#test-download')!;
  const message = dialog.querySelector<HTMLElement>('#test-message')!;
  const preview = dialog.querySelector<SVGSVGElement>('#test-plate')!;
  function report(error: unknown) {
    button.disabled = true;
    message.classList.add('test-error');
    message.textContent = (error as Error).message;
    preview.replaceChildren();
  }
  function update() {
    const settings = options();
    dialog.querySelector('#test-print')!.textContent = `Suggested layer height ${(settings.nozzle/2).toFixed(2)} mm · 2 mm thick · 0.4 mm deep engraving`;
    try {
      const layout = testLayout(settings);
      preview.innerHTML = layout.map(({x,y,clearance}) => {
        const paths = testPair(clearance, settings.nozzle).map(({outline, marks}) =>
          `<path fill="#356248" d="${pathData(outline)}"/><path fill="#f8fbf2" fill-rule="evenodd" d="${marks.map(p => pathData(p)).join(' ')}"/>`).join('');
        return `<g transform="translate(${x} ${y})"><title>${clearance.toFixed(2)} mm</title>${paths}</g>`;
      }).join('');
      message.classList.remove('test-error');
      message.textContent = `${layout.length} pair${layout.length === 1 ? '' : 's'} · ${layout.length * 2} pieces · 1 plate`;
      button.disabled = false;
    } catch (error) { report(error); }
  }
  button.onclick = () => {
    try {
      const { bytes, filename } = exportToleranceTest(options());
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'model/3mf' }));
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (error) { report(error); }
  };
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.addEventListener('input', update);
  update();
  dialog.showModal();
}
