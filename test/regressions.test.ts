// @ts-ignore
import zeros from 'zeros';
import { NdArray } from 'ndarray';
import { create, draw } from '../lib/core/image';
import { energy, scanlineColor } from '../lib/core/compute';
import { State } from '../lib/core/State';
import { sanitizeOptions } from '../lib/config/optionsSanitizer';
import { DEFAULTS } from '../lib/config/defaults';
import { Options } from '../lib/config/Options';
import { Circle } from '../lib/shapes/Circle';
import { Rect } from '../lib/shapes/Rect';
import { RotatedRect } from '../lib/shapes/RotatedRect';
import { RotatedEllipse } from '../lib/shapes/RotatedEllipse';
import { randomShapeOf } from '../lib/shapes/shapes';
import { Shapesnap } from '../lib/Shapesnap';

const extent = (scanlines: number[][]) => ({
  top: Math.min(...scanlines.map(([y]) => y)),
  bottom: Math.max(...scanlines.map(([y]) => y)),
  left: Math.min(...scanlines.map(([, x1]) => x1)),
  right: Math.max(...scanlines.map(([, , x2]) => x2))
});

describe('scratch buffer', () => {
  it('scores a candidate the same regardless of earlier candidates', () => {
    const target: NdArray = create(20, 20, { r: 255, g: 0, b: 0, a: 255 });
    const current: NdArray = create(20, 20, { r: 0, g: 0, b: 0, a: 255 });
    const buffer: NdArray = create(20, 20, { r: 0, g: 0, b: 0, a: 255 });
    const shape = new Rect(19, 19, 5);
    shape.props = [2, 2, 8, 8];

    const first: number = energy(shape, 128, target, current, buffer, 1);
    const second: number = energy(shape, 128, target, current, buffer, 1);

    expect(second).toBe(first);
  });
});

describe('alpha blending', () => {
  it('draws shapes at their alpha, as the SVG fill-opacity does', () => {
    const image: NdArray = create(4, 4, { r: 0, g: 0, b: 0, a: 255 });
    draw(image, { r: 200, g: 0, b: 0, a: 128 }, [[0, 0, 0]]);

    expect(image.get(0, 0, 0)).toBeCloseTo(200 * 128 / 255, 0);
  });

  it('picks a paint color that, blended at alpha, lands on the target', () => {
    const target: NdArray = create(4, 4, { r: 120, g: 60, b: 30, a: 255 });
    const current: NdArray = create(4, 4, { r: 0, g: 0, b: 0, a: 255 });
    const color = scanlineColor(target, current, [[0, 0, 3]], 192);
    draw(current, color, [[0, 0, 3]]);

    expect(current.get(0, 0, 0)).toBeCloseTo(120, -1);
    expect(current.get(0, 0, 1)).toBeCloseTo(60, -1);
    expect(current.get(0, 0, 2)).toBeCloseTo(30, -1);
  });
});

describe('State energy cache', () => {
  it('is cleared when the shape mutates', () => {
    const image: NdArray = zeros([20, 20, 4]);
    const state = new State(new Circle(19, 19, 5), 128, image, image, zeros([20, 20, 4]));
    state.energy(1);
    expect(state.score).toBeDefined();

    state.mutate();

    expect(state.score).toBeUndefined();
  });

  it('treats a score of zero as computed', () => {
    const image: NdArray = zeros([20, 20, 4]);
    const state = new State(new Circle(19, 19, 5), 128, image, image, zeros([20, 20, 4]), 0);

    expect(state.energy(1)).toBe(0);
  });
});

describe('sanitizeOptions', () => {
  it('does not modify the options passed in', () => {
    const options: Partial<Options> = { steps: -1 };
    sanitizeOptions(DEFAULTS, options);

    expect(options).toEqual({ steps: -1 });
  });

  it('keeps any alpha from 1 to 255 and rejects values outside it', () => {
    expect(sanitizeOptions(DEFAULTS, { alpha: 1 }).alpha).toBe(1);
    expect(sanitizeOptions(DEFAULTS, { alpha: 255 }).alpha).toBe(255);
    expect(sanitizeOptions(DEFAULTS, { alpha: 0 }).alpha).toBe(DEFAULTS.alpha);
    expect(sanitizeOptions(DEFAULTS, { alpha: 300 }).alpha).toBe(DEFAULTS.alpha);
  });

  it('fills missing and invalid values from the defaults', () => {
    const options: Options = sanitizeOptions(DEFAULTS, { steps: 10, maxSize: NaN, shapeTypes: [] });

    expect(options).toEqual({ ...DEFAULTS, steps: 10 });
  });

  it('returns a copy of the defaults when no options are given', () => {
    const options: Options = sanitizeOptions(DEFAULTS);
    options.shapeTypes.push('RotatedRect');

    expect(DEFAULTS.shapeTypes).not.toContain('RotatedRect');
  });
});

describe('maxSize', () => {
  it('is set per shape, and kept by clones', () => {
    const small = randomShapeOf(['Circle'], 999, 999, 3);
    const large = randomShapeOf(['Circle'], 999, 999, 300);

    expect(small.maxSize).toBe(3);
    expect(large.maxSize).toBe(300);
    expect(small.clone().maxSize).toBe(3);
    expect(small.props[2]).toBeLessThanOrEqual(3);
  });
});

describe('mutation', () => {
  it('moves shapes in both directions', () => {
    let left = false;
    let right = false;
    for (let i = 0; i < 500 && !(left && right); i++) {
      const circle = new Circle(1000, 1000, 24);
      circle.props = [500, 500, 10];
      circle.mutate();
      const [cx] = circle.props;
      left = left || cx < 500;
      right = right || cx > 500;
    }

    expect(left).toBe(true);
    expect(right).toBe(true);
  });

  it('keeps rotated angles within [0, 180)', () => {
    for (let i = 0; i < 200; i++) {
      const rect = new RotatedRect(100, 100, 24);
      rect.props = [40, 40, 10, 10, 1];
      rect.mutate();
      const angle: number = rect.props[4];
      expect(angle).toBeGreaterThanOrEqual(0);
      expect(angle).toBeLessThan(180);
    }
  });
});

describe('rotation is in degrees, matching the SVG', () => {
  it('rasterizes a RotatedRect turned 90 degrees as a vertical bar', () => {
    const rect = new RotatedRect(99, 99);
    rect.props = [40, 48, 20, 4, 90];

    expect(extent(rect.rasterize())).toEqual({ top: 40, bottom: 60, left: 48, right: 52 });
  });

  it('rasterizes a RotatedEllipse turned 90 degrees as a vertical ellipse', () => {
    const ellipse = new RotatedEllipse(99, 99);
    ellipse.props = [50, 50, 10, 2, 90];

    expect(extent(ellipse.rasterize())).toEqual({ top: 40, bottom: 60, left: 48, right: 52 });
  });
});

describe('Shapesnap', () => {
  it('accepts an RGB image without an alpha channel', () => {
    const rgb: NdArray = zeros([20, 20, 3]);
    const shapesnap = new Shapesnap(rgb, { steps: 1, amountOfShapes: 2 });

    expect(shapesnap.target.shape[2]).toBe(4);
    expect(shapesnap.difference).toBe(0);
    shapesnap.step();
    expect(Number.isNaN(shapesnap.difference)).toBe(false);
  });
});
