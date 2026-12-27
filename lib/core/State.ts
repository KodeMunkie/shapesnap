/**
 * Stores the current shape iteration
 */
import { energy } from './compute';
import { Shape } from '../shapes/Shape';
import { NdArray } from 'ndarray';

export class State {
  constructor(public shape: Shape, public alpha: number, public target: NdArray, public current: NdArray, public buffer: NdArray, public score?: number) {}

  /**
   * The score the image would have if this shape were added (lower is better). Cached until the shape mutates.
   */
  energy(lastScore: number): number {
    if (this.score === undefined) {
      this.score = energy(
        this.shape,
        this.alpha,
        this.target,
        this.current,
        this.buffer,
        lastScore
      );
    }

    return this.score;
  }

  clone(): State {
    return new State(this.shape.clone(), this.alpha, this.target, this.current, this.buffer, this.score);
  }

  /**
   * Mutates this state's shape in place and returns a copy of the state as it was before, for undoing
   */
  mutate(): State {
    const oldState: State = this.clone();
    this.shape.mutate();
    this.score = undefined;
    return oldState;
  }
}
