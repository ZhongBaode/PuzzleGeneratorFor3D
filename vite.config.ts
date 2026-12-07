import { defineConfig } from 'vite';
export default defineConfig({
  base: './', worker: { format: 'es' },
  // Include worker-only dependencies as well: discovering them on the first model request reloads the page.
  optimizeDeps: { include: ['clipper-lib', 'd3-delaunay', 'fflate', 'libtess', 'three', 'three/addons/controls/OrbitControls.js', 'three/addons/loaders/SVGLoader.js'] },
});
