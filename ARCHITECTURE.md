# Architecture

Shapesnap turns a raster image into an SVG made of simple shapes (circles, rectangles, triangles, lines, Bézier curves and so on). It works by stochastic search. At each step it generates many random candidate shapes, keeps the one that most reduces the pixel error against the source image, hill-climbs it with small mutations, then paints it onto a working canvas. After N steps the shapes are serialised as SVG.

The approach comes from [Primitive](https://github.com/fogleman/primitive) by way of [cutout](https://github.com/piwodlaiwo/cutout). This repo is a TypeScript port of cutout.

This document covers how the code is organised, how data flows through it, and the non-obvious design decisions and constraints a contributor should know about.

---

## Repository layout

```
lib/                     Library source (the published package)
├── Shapesnap.ts         Public entry point: the Shapesnap class
├── config/
│   ├── Options.ts       Options interface
│   ├── defaults.ts      DEFAULTS options object
│   └── optionsSanitizer.ts  Fills invalid/missing options from defaults
├── core/
│   ├── hillclimb.ts     Search: random sampling + hill climbing
│   ├── State.ts         A candidate (shape + alpha) and its cached energy
│   ├── compute.ts       Colour fitting, error metrics, energy function
│   ├── image.ts         ndarray image helpers: create, clone, draw (alpha blend)
│   └── util.ts          Random ints, clamping, rotation, dedup helpers
├── shapes/
│   ├── Shape.ts         Abstract base class every shape extends
│   ├── shapes.ts        Factory: create(type) / randomShapeOf(types)
│   ├── Circle.ts, Ellipse.ts, RotatedEllipse.ts,
│   │   Rect.ts, Square.ts, RotatedRect.ts, Triangle.ts,
│   │   Line.ts, Quadratic.ts, Cubic.ts      Concrete shapes
│   ├── ShapeColor.ts    { shape, color }: one committed result
│   └── ShapeNameProps.ts  { name, props }: an SVG element description
├── rasterizers/         Geometry → scanlines
│   ├── ellipse.ts       (rotated) ellipses via point-in-ellipse
│   ├── polygon.ts       convex polygons via point-in-polygon
│   ├── rectangle.ts     axis-aligned rectangles (direct)
│   ├── line.ts          Bresenham lines
│   └── bezier.ts        sampled Bézier → line segments
└── export/
    └── svg.ts           ShapeNameProps[] → SVG string

runner.ts                CLI script: loads an image with Jimp, runs, writes SVG
test/                    Jest tests (mirrors lib/ structure)
images/                  Sample inputs/outputs used by README and tests
rollup.config.js         Bundles lib/Shapesnap.ts → dist/Shapesnap.js (CJS)
```

### Dependency direction

```
runner.ts ──► Shapesnap ──► core/hillclimb ──► core/State ──► core/compute ──► core/image
                 │                │                                │
                 │                └──► shapes/shapes ──► shapes/* ─┴──► rasterizers/*
                 ├──► config/*
                 └──► export/svg
```

`core/util` is a leaf used by shapes, rasterizers and compute. Shapes know how to rasterise and serialise themselves. They know nothing about images, colour or scoring. `core` knows nothing about specific shape types, only the abstract `Shape` interface and the factory.

---

## Core data representations

| Concept    | Type                         | Notes |
|------------|------------------------------|-------|
| Image      | `NdArray` of shape `[width, height, 4]` | Indexed `image.get(x, y, channel)`. Channels are RGBA, 0–255. The library never decodes image files itself; callers supply an ndarray. |
| Scanlines  | `number[][]` of `[y, x1, x2]` | Inclusive horizontal pixel spans. This is the common currency between geometry and pixels: every shape rasterises to scanlines, and every pixel operation (`draw`, `scanlineColor`, `differencePartial`) iterates over them. |
| Colour     | `RGBA` from `color-blend`    | `r,g,b,a` are all 0–255 throughout the library. `color-blend` itself expects alpha in 0–1, so `draw()` converts at the call. |
| Score      | `number`                     | Normalised RMS error over all RGBA channels, in `[0, 1]`. Lower is better. |
| Result     | `ShapeColor[]`               | The ordered list of committed shapes and their fitted colours. This is the model the SVG is built from. |

Because scanlines are the shared interface, adding a new shape only needs geometry → scanlines. All colour fitting and scoring then works for free.

---

## The algorithm

### Lifecycle of a `Shapesnap` instance

```
new Shapesnap(target, options)
  ├─ target gets an alpha channel added if it is RGB only
  ├─ sanitizeOptions(DEFAULTS, options)               (returns a new object)
  ├─ background = options.backgroundColor ?? average colour of target
  ├─ current = solid image filled with background     (the working canvas)
  ├─ buffer  = solid image filled with background     (scratch canvas for trials)
  └─ score   = differenceFull(target, current)

step()  ×  options.steps        (or autoStep() to loop with progress callbacks)
  └─ state = bestHillClimbState(...)
       ├─ bestRandomState: generate `amountOfShapes` random shapes,
       │                   score each, keep the lowest-energy one
       └─ hillClimb:       repeatedly mutate it; keep improvements,
                           undo regressions; stop after `amountOfAttempts`
                           failed mutations in total (successes don't count)
  └─ addShape(state.shape, alpha)
       ├─ scanlines = shape.rasterize()
       ├─ color = scanlineColor(target, current, scanlines, alpha)
       ├─ draw(current, color, scanlines)              (commit to canvas)
       ├─ score = differencePartial(...)               (incremental update)
       └─ results.push({ shape, color })

.svg  →  background <rect> + one element per result  →  toSvg()
```

### Energy: how a candidate is scored

`compute.energy(shape, alpha, target, current, buffer, score)`:

1. Rasterise the shape to scanlines.
2. **Fit the optimal colour.** `scanlineColor` finds the flat paint colour which, alpha-blended over `current` at the fixed `alpha`, best approximates `target` across those pixels. It solves `current + (paint − current)·alpha/255 = target` for `paint` and averages over the pixels. This is the closed-form least-squares colour from Primitive, in fixed point: `257` scales 0–255 to 16-bit, `257·255/alpha` is the inverse blend weight, and `>> 8` scales back. The result is clamped to 0–255. Colour is never searched. It is always derived, which is why `Shape` has no colour property.
3. Copy those scanlines from `current` into `buffer`, so the scratch pixels hold no paint from earlier candidates. Then draw the colour into `buffer` at `alpha/255`, exactly as the SVG `fill-opacity` will.
4. Return `differencePartial`: the new global RMS score, computed incrementally. It expands the previous score back to a sum of squares, subtracts the old per-pixel error and adds the new error for the touched pixels only. Each evaluation therefore costs O(pixels in the shape), not O(image).

"Energy" is simply the score the image *would* have if this shape were added. Because `draw()` blends the same way the SVG renders, the internal `difference` is also the error of the SVG output, apart from anti-aliasing and stroke width.

### Search parameters

| Option             | Default | Effect |
|--------------------|---------|--------|
| `steps`            | 2400    | Number of shapes in the final SVG (one shape per step). |
| `amountOfShapes`   | 40      | Random candidates sampled per step (breadth). |
| `amountOfAttempts` | 2       | Consecutive failed mutations before hill climbing stops (depth). |
| `alpha`            | 192     | Fixed opacity of every shape (1–255). |
| `maxSize`          | 24      | Initial size bound for shapes, and the largest move or resize per mutation. |
| `shapeTypes`       | all except the rotated variants (opt-in) | Pool that random shapes are drawn from. |
| `backgroundColor`  | mean colour of target | Initial canvas fill and SVG background rect. |

Cost per step is roughly `(amountOfShapes + mutations) × average shape area`.

`sanitizeOptions` builds a new `Options` object. It keeps each supplied value that is a finite number in range (or a non-empty array for `shapeTypes`) and takes the default for anything else. It never modifies the caller's object or `DEFAULTS`. The `Shapesnap` constructor accepts `Partial<Options>`.

### Randomness

* Positions, initial sizes and mutation choice use `Math.random` (`randomIntInclusive`, `randomArrayItem`).
* Mutation *magnitudes* use `fdrandom`'s `gteat` distribution, via `Shape.random(range)`. It is bell-shaped over `[-range, range]` and centred on zero, so a mutation is equally likely to move a shape left or right, or to shrink or grow it. `range` defaults to the shape's `maxSize`. Rotated shapes mutate their angle by up to ±30° and wrap it into `[0, 180)`. The README says `gteat` was picked over d3's `randomNormal` because it converged faster and avoided NaNs.

Runs are not seeded and are not reproducible.

---

## Shapes

Every shape extends `Shape` and implements:

| Member        | Purpose |
|---------------|---------|
| `constructor(xBound, yBound, maxSize?)` | Initialise to random geometry within the image (bounds are `width-1`, `height-1`). `maxSize` is stored per instance and defaults to `DEFAULTS.maxSize`. The factory passes `options.maxSize`. |
| `props` get/set | Geometry as a flat `number[]`. Used by `clone()` and tests. |
| `clone()`     | Deep copy (via `new` with the same `maxSize`, then the `props` setter). |
| `mutate()`    | Perturb one randomly chosen aspect (position, size, a control point, angle). |
| `rasterize()` | Geometry → scanlines, delegating to a rasterizer. |
| `svg`         | `{ name, props }` describing the SVG element (geometry only, no colour). |

Rotated shapes store `angle` in degrees, which SVG `rotate()` expects. Their rasterizers convert to radians before calling `rotateCorner` or `pointInEllipse`, so the rasterized footprint matches the SVG.

Shape → rasterizer → SVG element:

| Shape            | Rasterizer   | SVG element |
|------------------|--------------|-------------|
| Circle, Ellipse, RotatedEllipse | `ellipse`   | `<circle>` / `<ellipse>` (+ `transform=rotate`) |
| Rect, Square     | `rectangle`  | `<rect>` |
| RotatedRect      | `polygon`    | `<rect transform=rotate>` |
| Triangle         | `polygon`    | `<polygon>` |
| Line             | `line`       | `<line>` |
| Quadratic, Cubic | `bezier` → `line` | `<path d="M… Q/C…">` |

`Shapesnap.svg` adds the paint. Lines and paths get a `stroke` and `fill="none"`. Everything else gets a `fill` with `fill-opacity = a/255`. Note that stroked shapes rasterise as 1-pixel-wide paths, which matches the SVG default `stroke-width` of 1.

### Adding a shape type

1. Create `lib/shapes/MyShape.ts` extending `Shape`, implementing all members above. The constructor takes `(xBound, yBound, maxSize?)` and passes all three to `super`. Use `this.maxSize` for sizes and `this.random()` for mutation offsets. `clone()` must pass `this.maxSize`.
2. Reuse an existing rasterizer, or add one in `lib/rasterizers/` that returns `[y, x1, x2]` scanlines clipped to `[0, xBound] × [0, yBound]`.
3. Register it in the `switch` in `lib/shapes/shapes.ts` (matching is case-insensitive).
4. Add the name to the `shapeTypes` union in `lib/config/Options.ts`.
5. Add `test/shapes/MyShape.test.ts` following the existing pattern.
6. If stroked rather than filled, update the branch in `Shapesnap.svg`, which keys on `name === 'line' || name === 'path'`.

---

## Rasterizers

All rasterizers clip to the image bounds and emit inclusive `[y, x1, x2]` spans.

* **rectangle**: direct. One span per row of the clipped box.
* **polygon**: brute force. Tests every pixel in the clipped bounding box with `robust-point-in-polygon` and widens the span for that row. It assumes convexity: one contiguous span per row, recorded as first hit to last hit.
* **ellipse**: same approach with `point-in-ellipse`, with an optional rotation.
* **line**: Bresenham. One single-pixel span per point.
* **bezier**: samples the curve at 200 points (`t += 0.005`), joins them with Bresenham lines, then removes duplicate spans.

The per-pixel point-in-shape tests and `findIndex` row lookups are the main CPU hotspots for large shapes.

---

## Public API and packaging

* **Entry point:** `lib/Shapesnap.ts`. Rollup bundles it (with `rollup-plugin-typescript2`) to `dist/Shapesnap.js` (CommonJS), plus type declarations, as listed in `package.json` `main` and `types`.
* **Exports:** only the `Shapesnap` class. Its constructor takes `(target: NdArray, options?: Partial<Options>)`. `target` can be RGB or RGBA. `Options`, `DEFAULTS` and the shape classes are not re-exported from the bundle. Consumers who want them import them from source paths.
* **Environment:** pure JS with no native dependencies (no node-canvas or Cairo) and no browser APIs. The one Node-specific touch is `autoStep`'s default progress logger, which writes to `process.stdout` when it exists and falls back to `console.info`. Image decoding is the caller's job. `runner.ts` shows how to do it with Jimp.
* **`runner.ts`** is a dev CLI (`npm run dev` or `tsx runner.ts in.png out.svg`). It always resizes the input to a 500 px width, uses `DEFAULTS`, and times the run. It is not part of the Rollup bundle.

## Testing

Jest with `ts-jest` (`npm test`). Tests live in `test/` and mirror `lib/`:

* `test/shapes/*.test.ts`: per-shape props, clone, svg, mutate and rasterize sanity checks. `shapes.test.ts` covers the factory, with a snapshot of the invalid-type error.
* `test/compute.test.ts`, `image.test.ts`, `util.test.ts`: pure-function unit tests on tiny `zeros` images.
* `test/regressions.test.ts`: one test per bug fixed. It covers scratch-buffer isolation, alpha blending and colour fit, `State` cache invalidation, the options sanitizer, per-instance `maxSize`, zero-centred mutation, degree-based rotation and RGB input.
* `test/Shapesnap.test.ts`: an integration test. It loads `images/mandrill.png`, resizes it to 500 px, runs one `step()` and asserts that the difference decreased.

Because the algorithm is random, tests assert properties (error decreases, types and keys match) rather than exact outputs. `jest.config.js` sets `bail: true`.

---

## Design constraints and known issues

* **Single-threaded and synchronous.** `step()` and `autoStep()` block. The README mentions exploring Web Workers to spread candidate evaluation across threads. `bestRandomState` is the natural place to split the work, since each candidate is independent. Each worker would need its own `buffer`, because `energy()` writes to it.
* **`State` scores are only valid within one step.** A cached energy depends on `current` and `lastScore`, so a `State` must not be reused after `addShape` changes the canvas.
* **The rotated shapes are opt-in.** The degrees/radians mismatch that made them render wrongly is fixed. They are still left out of `DEFAULTS.shapeTypes` so that default output doesn't change.
* **Edge clamping.** A `Rect` or `Square` created at the very edge of the image can clamp to width 0 (a 1-pixel span). `Square.mutate` clamps its size against the x bound only. The rasterizers clip to the image, so this is harmless but wastes candidates.
* **Hotspots.** The polygon and ellipse rasterizers test every pixel in the bounding box and look up rows with `findIndex`. `clone()` in `addShape` copies the whole canvas each step. These are the first things to optimise.
* **Unseeded randomness.** Runs aren't reproducible, so tests assert properties rather than exact output.
