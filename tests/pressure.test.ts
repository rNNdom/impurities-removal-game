import { describe, expect, it } from 'vitest';
import { Pressure } from '../src/pressure';

const settled = (x = 400, room?: number) => {
  const hand = new Pressure(x, room);
  hand.move(x, 1);
  return hand;
};

describe('pressure', () => {
  it('right is always more and left always less', () => {
    const hand = settled();
    let before = hand.force;
    for (const x of [430, 470, 500]) {
      hand.move(x, 0);
      expect(hand.force).toBeGreaterThan(before);
      before = hand.force;
    }
    hand.move(460, 0);
    expect(hand.force).toBeLessThan(before);
  });

  it('starting to the left does not turn the controls around', () => {
    const hand = settled();
    const resting = hand.force;
    hand.move(200, 0);
    expect(hand.force).toBe(resting);
    hand.move(230, 0);
    const pushed = hand.force;
    expect(pushed).toBeGreaterThan(resting);
    hand.move(210, 0);
    expect(hand.force).toBeLessThan(pushed);
  });

  it('eases off at once after going too far', () => {
    const hand = settled();
    hand.move(1200, 0);
    const full = hand.force;
    hand.move(1190, 0);
    expect(hand.force).toBeLessThan(full);
  });

  it('can reach full force from the edge of a phone', () => {
    const hand = settled(320, 70);
    hand.move(390, 0);
    expect(hand.force).toBeCloseTo(1.15);
  });
});
