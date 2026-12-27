import { Options } from './Options';

export const DEFAULTS: Options = {
  alpha: 192,
  // RotatedEllipse and RotatedRect are also available, opt-in via options.shapeTypes
  shapeTypes: [
    'Circle',
    'Cubic',
    'Ellipse',
    'Line',
    'Quadratic',
    'Rect',
    'Square',
    'Triangle'
  ],
  amountOfShapes: 40,
  amountOfAttempts: 2,
  steps: 2400,
  maxSize: 24
}