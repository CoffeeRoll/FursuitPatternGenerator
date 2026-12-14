# Fursuit Head Designer

A web app for designing a fursuit head in 3D and printing its **sewing pattern at 1:1 scale**.

Start from a generic base head or a species preset (wolf, fox, husky, cat, bear, rabbit, raccoon,
deer, otter, dragon). Shape it with character-creator style sliders, then paint markings. The app
splits the head into panels, flattens each panel and lays the pieces out on printer pages. You get:

* **Fur pieces**: seam allowance included, seam letters, notches, nap (pile) direction arrows and a
  colour per marking.
* **Foam base pieces**: the same panels without seam allowance, for a butt-joined, contact-cemented
  foam head. The eye and neck openings are cut out.
* **Templates**: eye opening (mesh/buckram) and ear inserts.
* A **tiled PDF** for home printers (Letter, Legal, Tabloid, A4, A3) or a single A0/plotter sheet.
  It has a cover page with a 2" test square, a ruler, the cut list, a seam key and a page map, and
  alignment diamonds on every page. Blank pages are skipped.
* A **1:1 SVG** for plotters, projectors and cutting machines, plus the raw pieces as JSON.

This version covers the head and face only.

## Running it

Requirements: .NET 10 SDK and Node 20+.

```bash
# 1. API (http://localhost:5248)
dotnet run --project src/FursuitDesigner.Api --launch-profile http

# 2. Front end with hot reload (http://localhost:5173, proxies /api to the API)
cd client
npm install
npm run dev
```

For a single deployable app, build the client into the API's `wwwroot` and run only the API:

```bash
cd client && npm run build      # writes to src/FursuitDesigner.Api/wwwroot
dotnet run --project src/FursuitDesigner.Api --launch-profile http
```

Tests:

```bash
dotnet test                     # layout, PDF/SVG rendering, API endpoints
cd client && npm test           # head model, regions, flattening, every preset end-to-end
```

## How it works

```
client/ (React 19 + three.js / react-three-fiber, Vite)
  model/      parametric head surface, ears, seam layout, markings, fit check
  pattern/    meshing (cdt2d), LSCM + ARAP flattening, seam matching, piece annotation
  render/     head/eye/ear meshes and painted textures for the viewport
  workers/    pattern generation runs in a Web Worker
src/FursuitDesigner.Patterns   (no web dependencies)
  Layout/     seam allowance (Clipper2), skyline packing, page tiling
  Pdf/        small dependency-free PDF 1.4 writer
  Render/     tiled PDF and 1:1 SVG renderers
src/FursuitDesigner.Api        ASP.NET Core minimal API
  Presets/    species presets (JSON), served at /api/presets
  designs     saved designs stored as JSON files (Storage:DesignsPath, default App_Data/designs)
```

1. **Head model.** The head is a loft of superellipse cross-sections along the front-to-back axis.
   A cranium profile is blended with a muzzle profile using smooth min/max, so stop sharpness is
   a single slider. Cheeks, brow, forehead dome, eye sockets, whisker pads, cheek tufts and the nose
   are added as smooth bumps along the surface normal. All slider values are in millimetres of the
   finished head.
2. **Panels and markings.** Every point on the surface has a 2D parameter (angle around, arc
   length front to back). Seams, markings and openings are polygons in that space. Boolean
   operations (polygon-clipping) cut the structural panels by the eye, nose and neck openings,
   then split them by marking colour to make the fur pieces.
3. **Flattening.** Each piece is triangulated on the 3D surface. It is flattened with Least Squares
   Conformal Maps, then As-Rigid-As-Possible iterations that preserve edge lengths. Matching seam
   lengths matter more than angles in a sewing pattern. Pieces that need more than 15 % stretch
   are flagged.
4. **Annotation.** Matching seams are found by 3D proximity and get a letter and notches. The nap
   arrow follows the fur flow (front to back and down, toward the tip on ears). Pieces are rotated
   so the nap points down the page. Only the left side is flattened; right-side pieces are cut as
   mirrored pairs.
5. **Printing.** The server adds seam allowance, packs the pieces, chooses the page grid with the
   fewest printed pages and renders the PDF or SVG.

## Design notes and assumptions

* Units are millimetres internally. Labels can be shown in inches or millimetres.
* The default seam allowance is 1/4" (6.35 mm), applied to fur only. Foam pieces are cut on the
  line and butt-glued.
* The fit check compares the inside of the foam shell (shell minus foam thickness) with an
  ellipsoid sized from the wearer's head circumference, and checks the neck opening.
* Pieces are drawn fur side up. "Cut 2 (mirror pair)" means one as drawn and one flipped.
* Ears are built separately (outer back, inner ear and an insert template). They are not part of
  the head shell pattern.
