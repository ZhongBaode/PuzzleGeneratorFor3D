import { getProfiles, validateCustomProfiles, type CustomConnector } from './connector-profiles';
export type PieceFamily = 'h2' | 'h4' | 'compatible' | 'voronoi' | 'classic';
export const families: { id: PieceFamily; name: string; weight: 'weightH2'|'weightH4'|'weightCompatible'|'weightVoronoi'|'weightClassic'; enabled: 'mixH2'|'mixH4'|'mixCompatible'|'mixVoronoi'|'mixClassic' }[] = [
  { id:'h2', name:'H-inspired', weight:'weightH2', enabled:'mixH2' },
  { id:'h4', name:'Four-knob H', weight:'weightH4', enabled:'mixH4' },
  { id:'compatible', name:'Compatible rectangle', weight:'weightCompatible', enabled:'mixCompatible' },
  { id:'voronoi', name:'Voronoi', weight:'weightVoronoi', enabled:'mixVoronoi' },
  { id:'classic', name:'Classic jigsaw', weight:'weightClassic', enabled:'mixClassic' },
];
export interface Settings {
  width: number; height: number; aspectLock: boolean;
  count: number; rows: number; columns: number; gridMode: 'auto' | 'manual';
  sizingMode: 'count' | 'size'; pieceSize: number;
  distribution: 'grid' | 'poisson'; geometry: 'rectangular' | 'voronoi' | 'h2' | 'smoothH' | 'keyedH' | 'h4' | 'compatible' | 'classic' | 'mixed';
  mixH2: boolean; mixH4: boolean; mixCompatible: boolean; mixVoronoi: boolean; mixClassic: boolean;
  weightH2: number; weightH4: number; weightCompatible: number; weightVoronoi: number; weightClassic: number;
  variationBeta: boolean; variationStrength: number;
  knobOffsetX: number; knobOffsetY: number; knobOffsetCenter: number; knobRotation: number;
  knobXMean:number; knobXSpread:number; knobYMean:number; knobYSpread:number;
  knobCenterMean:number; knobCenterSpread:number; knobRotationMean:number; knobRotationSpread:number;
  knobLong: boolean; knobRound: boolean; knobComma: boolean;
  weightLong: number; weightRound: number; weightComma: number;
  disabledVariants:string[]; customProfiles:CustomConnector[];
  connectorPreviewId:string;connectorPreviewDepth:number;
  randomNecks:boolean; neckWidthMin:number;neckWidthMax:number;neckRadiusMin:number;neckRadiusMax:number;neckHeightMin:number;neckHeightMax:number;
  seamSubset:boolean;seamCoverage:number;seamMin:number;seamMax:number;seamShape:'arc'|'wave'|'mixed';waveCycles:number;
  seed: string; jitter: number; seamCurvature: number;
  jitterEnabled: boolean; curvatureEnabled: boolean;
  tabStyle: 'jigsaw' | 'rectangular' | 'triangular' | 'none'; tabSize: number;
  randomTabs: boolean; tabMin: number; tabMax: number;
  clearance: number; strokeWidth: number;
  autoClearance: boolean; customFits: boolean;
  fitSuperTight: number; fitTight: number; fitLoose: number;
  exportMode: 'cut' | 'pieces' | 'mask'; exportColors: boolean; exportLabels: boolean;
  previewMode: 'cut' | 'pieces' | 'mask'; colors: boolean; numbers: boolean;
}

export const usesHProfiles = (geometry?: string) => geometry === 'smoothH' || geometry === 'keyedH';

export const defaults: Settings = {
  width: 200, height: 160, aspectLock: false,
  count: 25, rows: 5, columns: 5, gridMode: 'auto',
  sizingMode: 'count', pieceSize: 40,
  mixH2:true, mixH4:false, mixCompatible:true, mixVoronoi:false, mixClassic:false,
  weightH2:50, weightH4:0, weightCompatible:50, weightVoronoi:0, weightClassic:0,
  variationBeta:false, variationStrength:35, knobOffsetX:0, knobOffsetY:0, knobOffsetCenter:0, knobRotation:0,
  knobXMean:0, knobXSpread:100/3, knobYMean:0, knobYSpread:100/3,
  knobCenterMean:0, knobCenterSpread:100/3, knobRotationMean:0, knobRotationSpread:100/3,
  knobLong:true, knobRound:true, knobComma:true, weightLong:1, weightRound:1, weightComma:1,
  disabledVariants:[],customProfiles:[],randomNecks:false,neckWidthMin:.85,neckWidthMax:1.15,neckRadiusMin:.8,neckRadiusMax:1.2,neckHeightMin:.85,neckHeightMax:1.15,
  connectorPreviewId:'long-smooth',connectorPreviewDepth:4,
  seamSubset:false,seamCoverage:35,seamMin:.3,seamMax:1.2,seamShape:'arc',waveCycles:1,
  distribution: 'grid', geometry: 'rectangular', seed: 'foundry-2026', jitter: 0.25, seamCurvature: 0,
  jitterEnabled: true, curvatureEnabled: true,
  tabStyle: 'rectangular', tabSize: 4, randomTabs: false, tabMin: 2, tabMax: 5,
  clearance: 0.2, strokeWidth: 0.25,
  autoClearance: true, customFits: false, fitSuperTight: 0.05, fitTight: 0.15, fitLoose: 0.3,
  exportMode: 'pieces', exportColors: false, exportLabels: false,
  previewMode: 'cut', colors: true, numbers: false,
};

export function validateSettings(value: unknown): Settings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Settings must be an object.');
  const s = { ...defaults, ...Object.fromEntries(Object.keys(defaults).filter(k => k in value).map(k => [k, (value as Record<string, unknown>)[k]])) } as Settings;
  const ranges: Partial<Record<keyof Settings, [number, number]>> = {
    width: [10, 2000], height: [10, 2000], count: [1, 500], rows: [1, 30], columns: [1, 30],
    weightH2:[0,100], weightH4:[0,100], weightCompatible:[0,100], weightVoronoi:[0,100], weightClassic:[0,100], variationStrength:[1,100], knobOffsetX:[0,1000], knobOffsetY:[0,1000], knobOffsetCenter:[0,1000], knobRotation:[0,45],
    knobXMean:[-100,100],knobYMean:[-100,100],knobCenterMean:[-100,100],knobRotationMean:[-100,100],
    knobXSpread:[5,100],knobYSpread:[5,100],knobCenterSpread:[5,100],knobRotationSpread:[5,100],
    weightLong:[0,100], weightRound:[0,100], weightComma:[0,100],
    neckWidthMin:[.7,1.3],neckWidthMax:[.7,1.3],neckRadiusMin:[.65,1.35],neckRadiusMax:[.65,1.35],neckHeightMin:[.75,1.25],neckHeightMax:[.75,1.25],
    seamCoverage:[0,100],seamMin:[0,20],seamMax:[0,20],waveCycles:[.5,2],
    connectorPreviewDepth:[.5,100],
    pieceSize: [1, 2000],
    jitter: [0, 0.8], seamCurvature: [0, 20], tabSize: [0.5, 100], tabMin: [0.5, 100], tabMax: [0.5, 100],
    clearance: [0, 3], strokeWidth: [0.01, 3],
    fitSuperTight: [0, 3], fitTight: [0, 3], fitLoose: [0, 3],
  };
  for (const [key, range] of Object.entries(ranges)) {
    const n = s[key as keyof Settings];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < range[0] || n > range[1])
      throw new Error(`${key}: enter a number from ${range[0]} to ${range[1]}.`);
  }
  for (const key of ['count', 'rows', 'columns'] as const)
    if (!Number.isInteger(s[key])) throw new Error(`${key} must be a whole number.`);
  const choices = { geometry: ['rectangular', 'voronoi', 'h2', 'smoothH', 'keyedH', 'h4', 'compatible', 'classic', 'mixed'], distribution: ['grid', 'poisson'], gridMode: ['auto', 'manual'], tabStyle: ['jigsaw', 'rectangular', 'triangular', 'none'], exportMode: ['cut', 'pieces', 'mask'], previewMode: ['cut', 'pieces', 'mask'] };
  for (const [key, options] of Object.entries(choices))
    if (!options.includes(s[key as keyof Settings] as string)) throw new Error(`Invalid ${key}.`);
  for (const key of ['aspectLock', 'randomTabs', 'exportColors', 'exportLabels', 'colors', 'numbers', 'autoClearance', 'customFits'] as const)
    if (typeof s[key] !== 'boolean') throw new Error(`Invalid ${key}.`);
  if (typeof s.seed !== 'string' || !s.seed.trim() || s.seed.length > 120) throw new Error('Enter a seed of 1–120 characters.');
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/.test(s.seed)) throw new Error('Seed contains a control character that SVG cannot encode. Use printable text.');
  if (s.randomTabs && s.tabMin > s.tabMax) throw new Error('Minimum tab size must be no larger than maximum tab size.');
  if (!['count', 'size'].includes(s.sizingMode)) throw new Error('Invalid sizing mode.');
  for (const key of ['mixH2','mixH4','mixCompatible','mixVoronoi','mixClassic','variationBeta','knobLong','knobRound','knobComma','randomNecks','seamSubset'] as const)
    if (typeof s[key] !== 'boolean') throw new Error(`Invalid ${key}.`);
  for (const key of ['jitterEnabled', 'curvatureEnabled'] as const)
    if (typeof s[key] !== 'boolean') throw new Error(`Invalid ${key}.`);
  if (s.sizingMode === 'size') {
    const grid = layout(s);
    if (grid.rows * grid.columns > 500) throw new Error(`This piece size needs ${grid.rows * grid.columns} pieces. Increase the piece size to use at most 500 pieces.`);
    s.count = grid.rows * grid.columns;
  } else if (s.rows * s.columns > 500 && s.gridMode === 'manual' && s.geometry !== 'voronoi') throw new Error('Use at most 500 pieces in a manual grid.');
  if (usesHProfiles(s.geometry)) {
    const name = s.geometry === 'smoothH' ? 'Smooth H' : 'Keyed H';
    const grid = layout(s);
    if (s.variationBeta) throw new Error(name + ' uses its own profiles. Turn off beta variations.');
    if (Math.min(s.width/grid.columns, s.height/grid.rows) < 15)
      throw new Error(name + ' needs at least 15 mm per side before knobs. Use fewer pieces or increase the puzzle size.');
    if (s.clearance > .3) throw new Error(name + ' requires a total gap of 0.30 mm or less.');
  }
  if (s.geometry === 'mixed') {
    const grid = layout(s);
    if (grid.rows * grid.columns < 200) throw new Error('Mixed pieces need at least 200 actual pieces. Increase the count or choose a single family.');
    if (!families.some(f => s[f.enabled] && s[f.weight] > 0)) throw new Error('Select at least one piece family with a positive weight.');
  }
  s.customProfiles=validateCustomProfiles(s.customProfiles);
  if(typeof s.connectorPreviewId!=='string'||s.connectorPreviewId.length>100)throw new Error('Invalid connector preview selection.');
  if(!Array.isArray(s.disabledVariants)||s.disabledVariants.length>100||s.disabledVariants.some(v=>typeof v!=='string'||v.length>100))throw new Error('Invalid disabled connector variants.');
  s.disabledVariants=[...new Set(s.disabledVariants)];
  if(s.variationBeta&&!getProfiles(s).some(p=>!s.disabledVariants.includes(p.id)&&(p.family==='long'?s.knobLong&&s.weightLong>0:p.family==='round'?s.knobRound&&s.weightRound>0:s.knobComma&&s.weightComma>0)))
    throw new Error('Enable at least one connector family with a positive weight and keep at least one of its variants enabled.');
  if(!['arc','wave','mixed'].includes(s.seamShape))throw new Error('Invalid seam shape.');
  if(s.curvatureEnabled&&s.seamSubset&&s.seamMin>s.seamMax)throw new Error('Minimum seam bend must not exceed maximum bend.');
  if(s.variationBeta&&s.randomNecks&&(s.neckWidthMin>s.neckWidthMax||s.neckRadiusMin>s.neckRadiusMax||s.neckHeightMin>s.neckHeightMax))throw new Error('Neck minimums must not exceed their maximums.');
  return s;
}

// The count is a request; manual grids deliberately retain their row/column structure.
export function layout(s: Settings) {
  if (s.sizingMode === 'size') return {
    rows: Math.max(1, Math.round(s.height / s.pieceSize)),
    columns: Math.max(1, Math.round(s.width / s.pieceSize)),
  };
  if (s.gridMode === 'manual') return { rows: s.rows, columns: s.columns };
  const rows = Math.max(1, Math.floor(Math.sqrt(s.count)));
  if (rows * Math.ceil(s.count / rows) > 500) return { rows:20, columns:25 };
  return { rows, columns: Math.ceil(s.count / rows) };
}

export const starterPresets = [
  { id: 'starter-regular', name: 'Regular · 25 pieces', settings: { ...defaults } },
  { id: 'starter-jitter', name: 'Jittered · Voronoi', settings: { ...defaults, geometry: 'voronoi' as const, jitter: 0.35, seed: 'jitter-workshop', clearance: 0.15, tabSize: 3 } },
  { id: 'starter-poisson', name: 'Organic · Poisson', settings: { ...defaults, geometry: 'voronoi' as const, distribution: 'poisson' as const, count: 16, seed: 'organic-workshop', tabStyle: 'triangular' as const, clearance: 0.15, tabSize: 3 } },
  { id: 'starter-h2', name: 'Two-knob H · 25 pieces', settings: { ...defaults, geometry:'h2' as const,tabStyle:'jigsaw' as const,tabSize:3 } },
  { id: 'starter-h4', name: 'Four-knob H · 25 pieces', settings: { ...defaults, geometry:'h4' as const,tabStyle:'jigsaw' as const,tabSize:3 } },
  { id: 'starter-mixed', name: 'Healthy mix · 200+ pieces', settings: { ...defaults, geometry:'mixed' as const,count:200,tabStyle:'jigsaw' as const,tabSize:2,clearance:.15 } },
];
