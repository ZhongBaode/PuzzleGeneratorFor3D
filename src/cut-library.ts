import { defaults, type Settings } from './settings';
export const cutLibrary: { id: string; name: string; settings: Settings }[] = [
  { id: 'classic', name: 'Classic jigsaw · 16 pieces', settings: { ...defaults, count: 16, tabStyle: 'jigsaw', tabSize: 3, clearance: .15 } },
  { id: 'regular', name: 'Rectangular keys · 12 pieces', settings: { ...defaults, gridMode: 'manual', rows: 3, columns: 4, count: 12, tabSize: 3, clearance: .15 } },
  { id: 'voronoi', name: 'Jittered Voronoi · 16 pieces', settings: { ...defaults, geometry: 'voronoi', count: 16, jitter: .25, tabStyle: 'jigsaw', tabSize: 2, clearance: .15, seed: 'ready-voronoi' } },
  { id: 'poisson', name: 'Poisson Voronoi · 12 pieces', settings: { ...defaults, geometry: 'voronoi', distribution: 'poisson', count: 12, tabStyle: 'triangular', tabSize: 2, clearance: .15, seed: 'ready-poisson' } },
];
