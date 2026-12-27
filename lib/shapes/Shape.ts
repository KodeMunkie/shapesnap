//@ts-ignore
import fd from 'fdrandom';
import { ShapeNameProps } from './ShapeNameProps';
import { DEFAULTS } from '../config/defaults';

export abstract class Shape {

  /**
   * @param xBound largest valid x coordinate (image width - 1)
   * @param yBound largest valid y coordinate (image height - 1)
   * @param maxSize bound for the initial size of the shape and for the magnitude of each mutation
   */
  protected constructor(public xBound: number, public yBound: number, public maxSize: number = DEFAULTS.maxSize) {}

  /**
   * Returns a bell-curve distributed offset in the range [-range, range], centred on zero,
   * so that mutations are equally likely to move/shrink a shape as to move/grow it.
   */
  protected random(range: number = this.maxSize): number {
    return fd.gteat(-range, range);
  };

  abstract clone(): Shape;

  abstract mutate(): void;

  abstract rasterize(): number[][];

  abstract get svg(): ShapeNameProps;

  abstract get props(): number[];
}
