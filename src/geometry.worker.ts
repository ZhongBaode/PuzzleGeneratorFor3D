import { generateChecked, GeometryIssue } from './geometry';
self.onmessage = ({ data }) => {
  try { self.postMessage({ id: data.id, pattern: generateChecked(data.settings,(message,completed,total)=>self.postMessage({id:data.id,progress:{message,completed,total}})) }); }
  catch (error) { self.postMessage({ id: data.id, error: error instanceof Error ? error.message : 'Geometry could not be generated.', diagnostic: error instanceof GeometryIssue ? error.diagnostic : undefined }); }
};
