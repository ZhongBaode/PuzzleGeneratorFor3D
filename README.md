# Puzzle Foundry

## H families, mixed layouts and variation beta

**Piece geometry** includes H-inspired pieces (usually two opposite outward knobs, but zero through four outward sides are possible), four-knob H (two knobs per side), compatible rectangular pieces, classic jigsaw, and mixed layouts. Compatible rectangles also use rounded connectors, including their shared edges with other rectangles. Boundary pieces keep straight outer edges. The legacy rectangular keyed Tab style remains available in the original rectangular/Voronoi modes with beta off. A single shared curve defines every knob and its socket in previews, SVGs, and clipped 3D models.

Mixed layouts require **at least 200 actual pieces** and allow at most **500**. Factory mixed settings enable **50% H-inspired pieces and 50% compatible rectangles**. Existing custom settings remain intact; use **Reset mix to 50/50 H & rectangles** explicitly to replace them. Families are assigned by a seeded shuffle of exact rounded quotas, not bands. The balanced default keeps quadrant proportions between 35% and 65% and avoids same-family horizontal/vertical runs longer than eight, without enforcing a checkerboard. Optional single/double-H interfaces are repaired by quota-preserving swaps; an impossible combination produces an error rather than changing families. Optional Voronoi cells remain clipped local patches. Triangles and hexagons are deferred.

The full shared-edge graph is coordinated before contours are drawn. Each internal edge supplies one outward side and one inward side. Ordinary four-sided interior cells target a discrete bell-shaped 0–4 outward distribution (1:4:6:4:1); H-inspired cells have an additional preference for two opposite outward sides. Targets are approximate because neighbors share edges. Border cells have fewer available sides. Four-knob H retains its compound connector structure. The actual profile usage and interior outgoing-count histogram are shown in the beta controls.

**Beta · subtle piece variations** is independent and off by default. It provides 15 built-in profiles: five Long, five Short/round, and five Slightly offset variants. At equal depth, their head widths are within 15% of each other. The former comma/hooks are replaced by ordinary rounded heads with small base shifts. Each family has a relative weight, and every variant has its own enable checkbox and Edit button. Flat sections are actual vector lines and remain straight when seam curvature is applied. Additional strength-controlled variation changes width, depth, skew, position and internal vertices; seam curvature has its own independent switch.

**Single connector · before regeneration** shows one variant on a 1 mm grid, with its depth and head width. Selecting a variant or preview depth does not regenerate the puzzle. **Use this depth for puzzle** applies the depth and regenerates. **Add custom connector** opens a live editor for the base variant, head/body width, slight base offset, neck width, neck height and neck roundness. Editing a built-in saves a custom copy and disables the original for the current puzzle. Custom definitions are saved in this browser's reusable library and in puzzle settings/preset JSON. **Use saved profile** adds a library definition to another preset; **Edit saved profile** can update or delete it. The editor is parametric rather than a freehand path editor, with bounded adjustments and validation before saving.

Enable **Randomize necks** to choose seeded ranges for neck width, height and roundness. The single-connector preview can show another illustrative neck sample without regenerating. Actual shared connectors use the same deformed shape for both mating pieces, with minimum-material and clearance checks still enforced.

Profiles use their real line/cubic control envelopes to fit into neighboring cells. If size/position adjustments cannot preserve a usable neck, generation tries another enabled profile and reports substitutions. Disabled variants and disabled or zero-weight families are never used. If none fits, generation stops with a useful error. Random depth ranges remain hard bounds. All shapes are simple, planar outlines. Strength defaults to 35%, and checks retry at most three deterministic variation sets. Geometry version 7 records profile IDs, neck parameters, custom definitions and seam selections; seeds reproduce geometry within the same generator version. Existing settings are preserved, but regeneration updates older profiles to the new proportions and slight-offset shapes. Completed cached models keep their saved geometry until explicitly regenerated.

The check permits at most **three other plausible slots per piece** (four interchangeable pieces including itself). It ignores image colors and checks every size-compatible, similarly sized candidate (area difference at most 3%, because clearly smaller/looser pieces are already distinguishable). Tests use quarter turns, dominant-edge alignment, center/bounding-box registration, and shifts up to half the clearance. Sampled boundary tests reject obvious collisions; remaining candidates receive vector subtraction checks against the actual neighboring piece outlines. This is a bounded geometric screen, **not proof of unique assembly or physical printer fit**: arbitrary rotations, untested translations, filament, shrinkage, and nozzle effects can change fit. A 20-second check budget per variation set prevents endless checking; an incomplete check blocks beta export. Progress, cancellation and saved-session reload recovery remain available.

New settings persist in presets and image sessions, and SVG/3MF/OBJ metadata records family counts and fit results. Older presets and precomputed cut-library assets load with beta off. New installations also include H and mixed starter presets. Large puzzles and fine images can require substantial memory for model generation; fewer pieces or a lower image detail setting can help.

A local-first web app for reproducible interlocking SVG puzzle patterns. It uses TypeScript, Vite, D3 Delaunay/Voronoi, and integer-coordinate Clipper geometry. There is no backend, account, analytics, CDN, or remote geometry service. All runtime assets are bundled; once the local server is running, generation and downloads work without an internet connection.

## Install and run locally

Install **Node.js 22.12+** (including npm), then open a terminal in this folder:

```powershell
cd E:\PuzzleGenerator
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. Leave the terminal running; press Ctrl+C to stop. On another operating system, `cd` into your downloaded project folder instead. The first dependency installation requires internet access. Subsequent launches only need `npm run dev`.

For a production build:

```sh
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression
npm run build
npm run preview
```

Open **http://127.0.0.1:4173**. The complete static app is in `dist/`. Serve that directory with any static HTTP server. Double-clicking `index.html` using `file://` is not supported because the app uses ES modules and a geometry worker.

This workspace also contains a locally bootstrapped npm for the Codex environment, which has Node but no `npm` command on PATH. If using that same environment, substitute `node .tools/package/bin/npm-cli.js` for `npm` in these commands. A normal Node.js installation does not need this workaround.

After pulling or switching branches, run `npm install` before starting Vite so local dependencies match `package-lock.json`. If Vite reports `Failed to resolve import "three"` from `src/image-viewer.ts`, the Three.js dependency is missing from the local installation: run `npm install`, restart `npm run dev`, and refresh the browser. Both `three` and `@types/three` are already declared in the dependency files.

## Host on GitHub Pages

1. Create a GitHub repository and upload/commit the project source, including `package-lock.json` and `.github/workflows/pages.yml`. Exclude `node_modules`, `.tools`, `.npm-cache`, `artifacts`, and `dist` (already covered by `.gitignore`).
2. Push to the `main` branch. If you use another branch, change the workflow's `branches` list.
3. In the repository, open **Settings → Pages → Build and deployment → Source → GitHub Actions**.
4. Run **Build and deploy Puzzle Foundry** from Actions, or push another commit. The workflow tests the geometry, builds `dist`, and deploys it.
5. Open the URL shown by the deployment, normally `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

Relative asset paths support both repository subpaths and custom domains. The published app still calculates locally on each visitor's device. Presets do not sync between devices or between localhost and Pages; export/import JSON to transfer them. No GitHub repository has been created or deployed by this implementation.

The included workflow follows [GitHub's custom Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Using the workshop

- **Pattern:** 10–2000 mm width/height, optional aspect lock, quick counts or 1–500 requested pieces, rectangular or Voronoi geometry, seed, distribution, and grid jitter. The aspect lock captures the ratio of the current width and height; editing either updates the other.
- **Rectangular layout:** automatic near-square rows/columns may round a custom count up (17 becomes 4 × 5 = 20). Custom rows/columns take priority over the count request. The actual count is always reported, and the warning explains any difference. Rectangular mode disables point distribution and jitter to preserve the chosen structure.
- **Seam curvature:** 0–20 mm of requested bend, independent of grid jitter and available in rectangular, grid Voronoi, and Poisson modes. Choose **Arc**, **Gentle sine wave**, or **Random arc + wave**, with adjustable wave cycles. **Only a random subset of pieces** exposes a coverage percentage and minimum/maximum bend in millimeters. Only seams between two selected cells bend, so unselected pieces retain straight base seams; isolated selected cells can remain straight. The panel reports the actual affected count and arc/wave counts. Coverage 0 or disabling curvature removes all seam bends. Outer edges stay straight, and this also works with no tabs. Each bend is capped by the reserved space on both sides; large tabs and narrow pieces leave less room. Curves are shared vector polylines with a 0.005 mm chord tolerance and persist in presets and export metadata.
- **Voronoi:** the requested count is exact. Grid uses balanced rows for custom counts and regular rows for square quick counts; zero jitter yields regular seed positions. Jitter ranges from 0–80% of cell spacing (±40% maximum displacement). Poisson uses deterministic minimum-distance rejection sampling, with a smaller radius and restart if needed to place the exact count. Jitter and row/column controls do not apply to Poisson/Voronoi layouts, respectively.
- **Knob position variation:** Set X and Y maximum displacement in millimeters to move shared connectors along their edges using the puzzle seed. Slider limits follow the base piece dimensions; each connector is further limited by its own shape, neighboring cells, and a corner buffer. Zero retains the usual position. Settings are saved in presets.
- **Tabs and fit:** classic rounded jigsaw tabs, rectangular keyed heads, triangular arrowheads, or no tabs. Jigsaw tabs have rounded bulbs, narrow necks, and smooth shoulders; their curves are exported as vector polylines with a 0.005 mm chord tolerance. Depth is in millimeters; rectangular keyed heads are twice as wide as their depth. A depth is chosen once per shared edge and used by both neighbors. Random depth uses the same seed and stays within the selected range. Depths are capped by local space; if a random minimum cannot fit, generation fails with an explanation.
- **Clearance:** a geometric channel of the chosen total width is removed along internal seams. Each mating piece gives up half that width. The input supports 0–3 mm in 0.01 mm steps. If the requested gap would destroy small pieces or tabs, the app searches for a smaller valid gap, rounds down to 0.01 mm, updates the control, and reports the adjustment. Exports and presets use that actual value. Super tight, Tight, and Loose buttons suggest starting gaps scaled to piece spacing; verify them with a test print. Clearance affects piece outlines, including sockets, while keeping the exterior on the original rectangular boundary. There is no clearance on the outer border. At corners and junctions the channel uses miter joins (limit 2) and square caps; the stated clearance is the perpendicular gap along seam segments, not a promise of the same distance in every direction at a corner.
- **SVG line thickness:** changes the displayed/exported stroke width only. It does not change the shape coordinates or set Bambu Studio's physical cut width. Exported dimensions refer to geometric boundaries; visible strokes are centered on those boundaries.
- **Numeric controls:** every numeric setting has a slider below its input and an individual ↺ reset button inside the input. Tab-depth sliders use geometry-derived maxima, updated after generation: depth/maximum use the largest available seam, while random minimum uses the depth that fits every seam. The panel reports both limits; typed requests beyond available space are capped per seam. Disabled settings also disable their sliders and resets. Aspect lock still applies when resetting width or height.
- **Preview:** scroll to zoom around the pointer, drag to pan, use +/− and Fit, or focus the canvas and press 0 to fit. Touch users can drag and use the zoom buttons. Turning Colors off shows white pieces with black cut lines and black piece numbers in both preview modes. Colors and numbers are independent of export decorations. The two preview modes show nominal single seams or individual closed profiles with clearance.
- **Presets:** save, load, rename, update, duplicate, delete, import, and export. All generation, preview, and export settings are preserved. Presets and the last successful settings use localStorage. Imports are validated and appended as new copies, without replacing existing presets. Storage is limited to 100 presets; JSON files to 2 MB. Clearing browser storage removes local presets.

## SVG export modes

| Mode | Geometry | Clearance | Intended use |
| --- | --- | --- | --- |
| Cutting mask | One compound filled path containing only the gaps, with holes for kept pieces; no background or stroke | Applied | Bambu Studio Cut / negative part, or CAD subtraction |
| Cut lines | One closed outer boundary and each internal boundary once, as an open path | Not applied | Sketch/CAM centerlines; derive explicit cutter solids in CAD |
| Piece outlines | One closed, white filled path per piece with black lines, in assembled coordinates | Applied | Import closed profiles into CAD and extrude/intersect |

Exports use explicit `width="…mm"`, `height="…mm"`, and a matching `viewBox`. IDs are predictable: `boundary`, `edge-0001`, `piece-001`, etc. Metadata records units, generator geometry version, seed, complete settings, actual count, and actual depth range. Filenames include dimensions, seed, requested tab depth (or random depth range / no-tabs), actual fit clearance, and mode; for example `puzzle-200x160mm-foundry-2026-tab-4mm-fit-0.2mm-piece-outlines.svg`. Local depth caps are recorded in metadata. No raster images or external assets are included.

Colors and numbers are excluded by default. Enabling them explicitly adds decoration; leave them disabled for CAD. In a cut-line export with colors enabled, the additional `decoration-colors` group is artwork and must not be treated as extra cuts. Number labels are SVG text and are not guaranteed to import as CAD geometry without conversion to paths.

Monochrome piece outlines have white fills and black strokes. Monochrome cut-line SVGs use a white fill on the existing outer boundary, followed by black internal seams; this adds no extra cut paths. White filled paths still represent closed areas for CAD extrusion.

Enable **Use custom fit suggestions** to edit Super tight, Tight, and Loose gaps individually. These values are used exactly, without size scaling, and are saved with presets and the last successful settings. The main clearance field also accepts any custom value from 0–3 mm. Disable **Automatically reduce unsafe clearance** to require the exact entered gap. If it is invalid, export is disabled, affected draft cells and the relevant control turn red, and the message explains the failure. Draft highlights never appear in SVG downloads. The last valid geometry remains in memory and returns while new settings are generated. Invalid numeric inputs that cannot define geometry show an error without inventing affected cells.

## Bambu Studio and dividing an existing model

**Verified documentation/source workflow, November 12, 2026:** Bambu's [official import manual](https://csm.bblcdn.com/hub/4668d0ca43994ff3bff4b37f1a65c2e7.pdf) lists SVG in File → Import. The [Bambu Studio SVG tool source](https://github.com/bambulab/BambuStudio/blob/master/src/slic3r/GUI/Gizmos/GLGizmoSVG.cpp) exposes extrusion depth. Direct SVG import therefore creates SVG-shaped geometry; it does not automatically partition an existing mesh using the exported seam network. Always verify X/Y scale after import. Do not assume an open stroked path will become a cutter of the displayed stroke width.

For a **Bambu Studio Cut / negative part**, select **Cutting mask · Bambu negative cutter** under Export and download a new SVG. Replace the previous SVG cutter with this mask, align it with the model at 1:1 millimeter scale, and position its extrusion through the full model height. Slice and inspect the gaps. The mask fills only material to remove; the pieces are holes. Changing black/white alone does not invert filled geometry. This uses the [SVG tool's Cut / negative-volume operation](https://github.com/bambulab/BambuStudio/blob/master/src/slic3r/GUI/Gizmos/GLGizmoSVG.cpp). Negative volumes act during slicing; this does not promise separately exportable model solids.

The mask is the rectangular canvas minus the union of the actual clearance-adjusted pieces. Its compound path uses `fill-rule="evenodd"` to preserve holes, supported by [Bambu Studio's SVG fill parser](https://github.com/bambulab/BambuStudio/blob/master/src/libslic3r/NSVGUtils.cpp). It omits all strokes, backgrounds, labels, and colors so those cannot become accidental cutters. Clearance must be positive and there must be at least two pieces. Red in the Cutting mask preview means material removed; preview colors are not included in the mask. Filled bounds can be narrower than the canvas for single-row/column patterns: retain original units and align origins rather than stretching the filled bounds to match overall dimensions. Geometric subtraction and SVG hole behavior have been tested; Bambu Studio itself has not been run here.

For separately exportable solids, use the **Piece outlines** export as profiles to keep, then extrude and intersect them with copies of the model in CAD. Subtracting these profiles instead would remove the puzzle pieces and leave the gaps. A practical FreeCAD route is:

1. Import the SVG with **SVG as geometry**, retaining all pieces at their common origin. Measure the overall width/height against the requested millimeters before continuing.
2. Convert each closed wire to a face if needed, then use **Part → Extrude** with solid creation enabled. Extrude each profile through the full height of the aligned model, extending beyond both its top and bottom.
3. For each profile solid, select it and a copy of the model solid, then use **Part → Boolean → Common**. This intersects that piece's prism with the model. An STL is a mesh, so it must be converted to a suitable closed solid first, or processed using mesh boolean tools instead. Keep the original model for each operation.
4. Export each resulting solid as STL or together as 3MF where supported. Import into Bambu Studio, check dimensions, and arrange for printing.

This route is based on FreeCAD's own [SVG import/face/extrusion tutorial](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Import_text_and_geometry_from_Inkscape.md), [Part Extrude documentation](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Part_Extrude.md), and [Part Common documentation](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Part_Common.md). Menu placement can vary by version. A full CAD conversion/Bambu Studio print has **not** been executed here; the app's geometry and SVGs have been tested. The resulting split is a straight extrusion through the model, not a surface-following cut.

Cut-line SVGs can instead be used as CAD sketches, but create explicit closed cutting channels before subtraction. A negative-part operation is not a substitute for separate model solids when you need separately exportable puzzle pieces.

## Geometry approach and limitations

1. Clip D3 Voronoi cells to the requested rectangle, or construct exact row/column rectangles. All coordinates are quantized to 0.00001 mm for shared topology and integer operations.
2. When tabs are enabled, merge short Voronoi seams at shared vertices where this keeps all affected polygons simple and star-shaped. This slightly adjusts the exact Voronoi boundaries near those vertices, while preserving the seed sites' piece count. Cleanup is reported. With no tabs, raw clipped Voronoi boundaries are retained.
3. Register each shared edge once. Choose its direction, tab polarity, and depth deterministically; neighbors traverse the same polyline in reverse. Exterior edges remain straight.
4. Confine tab envelopes to reserved triangles between each edge and the cell's interior center, with a 6% reserve. The envelope follows the selected tab profile; rounded tabs use the convex hull containing their Bézier control points. This replaces the former blanket 16%-of-seam cap, permitting larger tabs without overlapping adjacent features or extending outside the boundary. Reserve a minimum material allowance of 0.5 mm for neck/head dimensions after clearance.
5. Build closed profiles, subtract Clipper-offset seam channels for fit clearance, and reject profiles that split, disappear, self-intersect, exceed the boundary, or lose over half their area. Verify nominal coverage and area conservation for the full partition.

Not every combination is physically possible. Very narrow boundaries, many small pieces, high random minimum depths, and large clearance may fail. The last valid preview is preserved and export is disabled until settings become valid. Tabs are deliberately conservative and may be smaller than requested; actual depths are displayed. A piece smaller than 1 mm² is rejected. The 0.5 mm material allowance is a geometric guard, not a guarantee of strength for every printer/material. Print a fit sample before committing to a large model.

Geometric reproducibility is guaranteed for the same settings and geometry version; runtime timing is not included in SVG metadata. Changes in future geometry algorithms or dependency versions may change the pattern, so retain exported SVGs for manufacturing records.

## Validation

```sh
npm test
npm run build
npm run test:browser
```

Geometry tests verify seeded reproduction, reversed shared-edge profiles, closed/simple polygons, absence of area overlap, exact physical dimensions, one cut path per internal edge, an exact measured clearance example, random depth bounds, layout/count handling, preset round trips, starter presets, and a 120-layout seeded sweep. Invalid combinations must report a known physical limitation.

Browser tests run against installed Google Chrome and cover downloads/XML validity, preview controls, error recovery and preserved previews, responsive layout, aspect lock, row/column layouts, both export modes, preset editing/import/export, persistence after page refresh, and regeneration while offline. Install Chrome or set the Playwright `channel` option in `playwright.config.ts` for your browser. Generated screenshots are in `artifacts/` and failure screenshots in `test-results/`. Set `PUZZLE_TEST_URL` to test an already running production server, including a repository subpath.

## Files

- `src/geometry.ts` — topology, deterministic sites/tabs, clearance, validation.
- `src/geometry.worker.ts` — geometry off the main thread.
- `src/main.ts` / `src/style.css` — controls, SVG preview, presets UI, downloads.
- `src/settings.ts` / `src/presets.ts` — settings validation and versioned storage.
- `src/svg.ts` — standalone millimeter SVG serialization.
- `.github/workflows/pages.yml` — test/build/deploy workflow.

Third-party geometry dependencies: [D3 Delaunay (ISC)](https://github.com/d3/d3-delaunay) and [ClipperLib (Boost Software License)](https://github.com/junmer/clipper-lib).
# Target piece size

The settings panel hides controls that do not apply to the current mode. Grid jitter and seam curvature have enable switches: turning an effect off hides its fields and removes the effect while retaining its values for later. Random tab sizes and custom fit suggestions likewise keep their switches visible while their optional fields are hidden. These switches are saved in presets.

Under Pattern, set **Choose pieces by → Target piece size** and enter a side length in millimeters. Rows and columns are calculated by dividing the canvas height and width by this length and rounding each to the nearest whole number (minimum one). For example, 200 × 160 mm with a 40 mm target gives 5 × 4 = 20 pieces. The canvas dimensions stay exact; the displayed base cell size shows any rounding adjustment. Tabs and clearance change the final outline. Voronoi uses the calculated count, with varying individual piece sizes. Requests above 500 pieces show an error; increase the target size. Presets retain this option.


## Image → multicolor 3D puzzle (beta)

On the `ObjGeneration` branch, choose **Image → 3D puzzle** in the header. The image workshop is separate from the SVG workflow and uses the existing puzzle geometry engine.

1. Upload a PNG, JPEG, WebP, BMP or self-contained SVG (up to 20 MB / 40 megapixels for bitmaps). Choose **16:9 landscape** or **9:16 portrait**, with a 256, 224, 192, 160 or 128 mm long edge, or a custom long edge from 32–256 mm. The short edge follows the aspect ratio. Zoom above or below 100%, move the image, use **Fit whole image** or **Fill frame**. Blank space and transparency use one of your four AMS colors; the initial suggestion matches the dominant image-border color. You can choose another slot and edit its color in the Colors step.
2. Select a **0.4 mm nozzle** (default, 0.20 mm layers / 2 mm total thickness) or **0.2 mm nozzle** (0.10 mm layers / 1 mm thickness). Both default to seven backing layers and three image layers. Enable **Customize backing & color layers** in the Image or Colors step to set each count independently (1–100) and choose a shared layer height. The app accepts 0.04–0.32 mm for a 0.4 mm nozzle or 0.04–0.16 mm for a 0.2 mm nozzle; verify your actual printer profile. The summary shows both section thicknesses and the total. These settings change the real mesh and apply to every cut piece. Each numeric control has a slider and reset; turning customization off uses nozzle defaults while retaining your custom values. Invalid values block generation without changing the previous model. Raster **Standard** starts near two nozzle diameters per pixel; **High** doubles and **Ultra** quadruples each grid dimension, with long-edge caps of 384, 768 and 1536 pixels respectively. The exact grid is shown before conversion. Higher resolution reduces stair steps but costs time and mesh size, cannot restore missing source detail, and can create regions narrower than the nozzle. This is a flat four-color image, not a lithophane or continuous-tone photograph.
3. Confirm the four AMS colors. **Beta automatic detection** uses deterministic four-color clustering; turn it off to map the image to your chosen palette instead. Four-color mapping is always required for a four-slot AMS. Color wheels and named PLA Basic screen swatches let you recolor each region group. **Remap image to current palette** reclassifies pixels; changing a slot alone preserves the regions. Pick any of the four slots for the backing. Named swatches are approximate on-screen references, not calibrated physical filament measurements or an assertion that every regional/catalog color is included.
4. Review and confirm the flat 3D model, then choose puzzle count, geometry, tab shape/depth, cut tolerance and seed. Generate a cut preview and confirm it. Changing cuts invalidates the confirmation; the requested count and actual piece count may differ for rectangular layouts. The image workshop uses straight base seams and fixed tab depths; Voronoi inherits the main workshop's distribution and jitter settings.
5. After generation, choose **Packed** for the existing efficient plate arrangement, **Picture** to keep the cut preview's relative arrangement with small gaps, or **Assembled** for cut tolerance only. Packed separates bounding boxes by **2 mm plus cut tolerance**. Picture translates pieces away from their original centers, checks buffered outlines for that same minimum gap, and preserves every piece's size and orientation. Oversized pictures split into spatial groups on separate 256 × 256 mm plates; **Whole picture · assembly overview** shows the complete layout, while exports use the individual plate positions. Changing arrangement reuses the verified meshes. Zero tolerance in Assembled mode can fuse pieces during printing.
6. Download **OBJ + MTL** in a ZIP, or the recommended **multicolor 3MF**, or a ZIP containing a separate 3MF for each required plate. Each piece is a multipart object with closed backing and color volumes. 3MF core material colors and Bambu-style part/extruder metadata carry four AMS assignments. Millimeters, layer height, backing/color counts and thicknesses, nozzle, backing slot and spacing are recorded in `Metadata/puzzle.json`. OBJ includes the layer stack in `model-settings.json` and its print instructions. Intermediate geometry stays in memory. OBJ uses `Piece_N` objects and AMS material groups with matching MTL files; its millimeter units are documented, since OBJ has no intrinsic unit field. Some slicers ignore MTL colors or split groups, so 3MF is recommended for AMS printing.

In Bambu Studio, keep each piece's color volumes together as a multipart object, map AMS slots 1–4, and confirm both the initial and subsequent layer heights match the selected model. Verify bed exclusion zones, brim space, filament assignments and sliced layers before printing. Color regions can become narrower at a puzzle seam; the nozzle grid is a detail budget, not a guarantee that every clipped sliver will extrude. Three top layers may not fully hide a dark backing with translucent filaments. No printer profile, G-code or physical print result is supplied. Bambu Studio import/printing requires a real slicer check; browser and geometry tests do not establish physical fit.

Processing, clipping, mesh validation and 3MF compression run locally. Heavy mesh/export work runs in a cancellable worker; images and meshes are not stored in presets or uploaded. Closing the workshop releases its image, worker and WebGL resources. Devices without WebGL can review the top image and thickness summary and still generate/download geometry.

**SVG alternative:** eligible SVG uploads default to **SVG · direct vector shapes**, which maps filled paths/basic shapes to the four AMS slots and clips/extrudes their boundaries directly instead of sampling a pixel grid. Curves are flattened with a 0.02 mm chord-deviation target in model units; holes, transforms, viewBox offsets and opaque paint order are retained. This is useful for logos and illustrations with clean vector edges. It does not add detail to a bitmap saved inside an SVG. Convert strokes and text to filled paths for direct mode. SVGs with gradients, masks, CSS stylesheets, clipping or transparency offer raster processing with an explanation. Linked/embedded images, use elements, scripts and external resources are rejected; expand symbols and export a plain, self-contained SVG. The SVG raster preview is capped at 2048 pixels on its long edge. The 3MF manifest records the selected layout, source mode, and raster grid when applicable.

`npm test` includes image palette, hole-aware mesh winding/closure, clipped color coverage, layer counts, packing and archive tests. `npm run test:browser` includes the full staged download workflow, manual palette mode, fine nozzle, custom sizing, invalidation and recoverable errors. The supplied browser configuration targets Google Chrome; environments with only Chromium can use a local Playwright override without changing the repository configuration.
# Image-first workflow

The app opens with the image-to-3D workflow: compose an image, choose four colors, inspect the flat model, apply puzzle cuts, then inspect and download the separate printable pieces. The cutting stage embeds the full SVG editor, including target piece size, custom rows and columns, grid/Poisson Voronoi, jitter, random tabs, seam curvature, fit suggestions, presets, and SVG downloads. Cuts update automatically over the classified image. Dimensions are fixed to the image model even when loading a preset. Invalid or regenerating patterns cannot be confirmed. The same validated settings cut all backing and color layers; final packed, picture, and assembled arrangements remain available.

Choose **SVG-only mode** at the top to use the standalone pattern editor, or open `?mode=svg` directly. The **Image → 3D** button resumes the saved image workflow. The selected workflow mode is also remembered.

## Automatic session saving and recovery

The original uploaded image (including SVG source), composition, colors, nozzle, custom layer settings (including inactive values), image detail, puzzle settings, current step, arrangement, selected plate, and completed model are saved locally in IndexedDB. Older completed models retain their original seven backing / three color layers; go Back to the Colors step and regenerate the model to apply a new stack. The header shows when saving finishes. Reloading at the cutting stage restores settings with the cut preview paused: use **Generate / restart cut preview**, edit a parameter, or apply a ready pattern. A running worker is never resumed automatically. Completed downloads remain available from their saved model. **Stop generation** cancels an image/model/export job; restarting the cut preview replaces its worker.

Saving is specific to this browser and site address. Clearing browser data removes the session; private browsing or storage quotas may prevent saving. Large completed models take more storage. The header reports save failures. Images remain on your device and are not included in exported settings presets.

## Ready-to-use SVG cut patterns

The image cutting stage offers classic jigsaw, rectangular keys, jittered Voronoi, and Poisson Voronoi patterns. Precomputed JSON geometry and real SVGs are included for 128, 160, 192, 224, and 256 mm long edges in both landscape and portrait orientations (40 patterns). Applying these needs no geometry generation. Custom sizes generate the chosen pattern at the exact model dimensions. All loaded patterns remain editable through the full editor; **Download pattern SVG** exports the current cuts. Maintainers can rebuild the shipped library with `npm run generate:patterns`.

