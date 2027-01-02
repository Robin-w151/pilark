// Where a picture in the image viewer is while you zoom and pan (web/src/lib/transcript/images/zoom.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { closeUp, FITTED, follow, type Frame, gripOf, panBy, type Place, type Point, resized, within, zoomBy } from "../web/src/lib/transcript/images/zoom.ts";

/** A wide picture of 1200 × 600 on a phone. */
const wide: Frame = { fitted: { width: 360, height: 180 }, natural: { width: 1200, height: 600 }, room: { width: 360, height: 700 } };
/** What of the picture is at a point on screen, in its fitted size. */
const under = (place: Place, at: Point) => [(at.x - place.x) / place.scale, (at.y - place.y) / place.scale].map((n) => Math.round(n * 1000) / 1000);

test("what is under the finger stays there while you zoom", () => {
	const at = { x: 60, y: 0 };
	const once = zoomBy(FITTED, 5, at, wide);
	assert.equal(once.scale, 5);
	assert.deepEqual(under(once, at), under(FITTED, at));
	const other = { x: -100, y: 20 };
	assert.deepEqual(under(zoomBy(once, 1.2, other, wide), other), under(once, other));
});

test("no edge comes further in than the room's, and what fits stays in the middle", () => {
	assert.deepEqual(panBy({ scale: 2, x: 0, y: 0 }, 900, 900, wide), { scale: 2, x: 180, y: 0 });
	assert.deepEqual(panBy({ scale: 5, x: 0, y: 0 }, -9000, -9000, wide), { scale: 5, x: -720, y: -100 });
	assert.deepEqual(panBy(FITTED, 50, 50, wide), FITTED);
});

test("zooming ends at the fitted size and at the largest, where the picture stays put", () => {
	assert.deepEqual(zoomBy({ scale: 2, x: 100, y: 0 }, 0.1, { x: 50, y: 0 }, wide), FITTED);
	const largest = within({ scale: 99, x: 300, y: 10 }, wide);
	assert.equal(largest.scale, 8);
	assert.deepEqual(zoomBy(largest, 2, { x: 120, y: 80 }, wide), largest);
	// A very large one gets to twice its own size.
	assert.equal(within({ scale: 99, x: 0, y: 0 }, { ...wide, natural: { width: 3600, height: 1800 } }).scale, 20);
});

test("a double tap shows the picture in its own size, within reason", () => {
	const own = (width: number) => closeUp({ ...wide, natural: { width, height: width / 2 } });
	assert.deepEqual([own(360), own(1080), own(9000)], [2, 3, 4]);
});

test("two fingers zoom and pan at once, one only pans", () => {
	const before = gripOf([{ x: -50, y: 0 }, { x: 50, y: 0 }]);
	const after = gripOf([{ x: -140, y: 10 }, { x: 160, y: 10 }]);
	const place = follow(FITTED, before, after, { ...wide, room: { width: 360, height: 180 } });
	assert.deepEqual(place, { scale: 3, x: 10, y: 10 });
	assert.deepEqual(follow(place, gripOf([{ x: 0, y: 0 }]), gripOf([{ x: 30, y: -5 }]), { ...wide, room: { width: 360, height: 180 } }), { scale: 3, x: 40, y: 5 });
});

test("when the fitted picture gets another size, the same part stays in the middle", () => {
	const turned: Frame = { fitted: { width: 540, height: 270 }, natural: { width: 1200, height: 600 }, room: { width: 800, height: 270 } };
	const place = { scale: 5, x: 200, y: -60 };
	const now = resized(place, 360, turned);
	assert.deepEqual(now, { scale: 5, x: 300, y: -90 });
	assert.deepEqual(resized(place, 0, wide), place);
});
