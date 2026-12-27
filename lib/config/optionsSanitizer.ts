import { Options } from './Options';

const inRange = (value: unknown, min: number, max: number = Number.MAX_SAFE_INTEGER): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/**
 * Returns a new, complete options object: each supplied value that is valid is kept, anything missing or
 * invalid is taken from the defaults. Neither argument is modified.
 */
export const sanitizeOptions = (defaults: Options, options: Partial<Options> = {}): Options => {
  const { alpha, amountOfAttempts, amountOfShapes, backgroundColor, maxSize, shapeTypes, steps } = options;

  return {
    // alpha 0 would make every shape invisible, so the useful range is 1-255
    alpha: inRange(alpha, 1, 255) ? alpha : defaults.alpha,
    amountOfAttempts: inRange(amountOfAttempts, 1) ? amountOfAttempts : defaults.amountOfAttempts,
    amountOfShapes: inRange(amountOfShapes, 1) ? amountOfShapes : defaults.amountOfShapes,
    maxSize: inRange(maxSize, 1) ? maxSize : defaults.maxSize,
    steps: inRange(steps, 1) ? steps : defaults.steps,
    shapeTypes: Array.isArray(shapeTypes) && shapeTypes.length > 0 ? [...shapeTypes] : [...defaults.shapeTypes],
    // background color is optional, so it has no default
    ...(backgroundColor ? { backgroundColor } : defaults.backgroundColor ? { backgroundColor: defaults.backgroundColor } : {})
  };
}
