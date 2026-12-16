import { generateChecked } from './geometry';
import { buildModel, arrangeModel } from './image-model';
import { exportModel, exportObj } from './image-export';
self.onmessage = ({ data }) => {
  try {
    if (data.action === 'arrange') {
      self.postMessage({ id: data.id, model: arrangeModel(data.model, data.pattern, data.layout) });
    } else if (data.action === 'export') {
      const result = data.format === 'obj' ? exportObj(data.model) : exportModel(data.model); self.postMessage({ id: data.id, result }, { transfer: [result.bytes.buffer] });
    } else {
      const pattern = data.pattern || generateChecked(data.settings,(message,completed,total)=>self.postMessage({id:data.id,progress:{message,completed,total}}));
      if (data.action === 'cuts') self.postMessage({ id: data.id, pattern });
      else {
        const model = buildModel(data.raster, pattern, data.palette, data.backing, data.nozzle, data.exploded, 256, data.layers);
        self.postMessage({ id: data.id, model });
      }
    }
  } catch (e) { self.postMessage({ id: data.id, error: e instanceof Error ? e.message : 'Model generation failed.' }); }
};
