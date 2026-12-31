'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const geometry = require('../../src/lib/geometry');

describe('rectangle geometry', () => {
  it('intersects overlapping rectangles', () => {
    const hit = geometry.intersectRect(
      { left: 0, top: 0, width: 100, height: 50 },
      { left: 40, top: 10, width: 80, height: 80 }
    );
    assert.deepEqual(hit, { left: 40, top: 10, right: 100, bottom: 50, width: 60, height: 40 });
  });

  it('returns null for empty intersections', () => {
    assert.equal(
      geometry.intersectRect(
        { left: 0, top: 0, width: 10, height: 10 },
        { left: 20, top: 20, width: 10, height: 10 }
      ),
      null
    );
  });

  it('treats nearly identical rectangles as duplicates', () => {
    assert.equal(
      geometry.rectsAlmostEqual(
        { left: 10, top: 10, width: 50, height: 20 },
        { left: 10.4, top: 10.2, width: 50, height: 20 },
        1
      ),
      true
    );
  });

  it('clips to the viewport', () => {
    const visible = geometry.intersectRect(
      { left: -20, top: 10, width: 50, height: 40 },
      geometry.viewportRect(800, 600)
    );
    assert.equal(visible.left, 0);
    assert.equal(visible.width, 30);
  });
});
