// Where a zoomed picture is. Points and distances are in pixels from the middle of the room it has on screen, which is
// also the picture's middle while it fits.

export interface Point {
	readonly x: number;
	readonly y: number;
}
export interface Size {
	readonly width: number;
	readonly height: number;
}
/** How much larger than fitted the picture is, and how far its middle is off. */
export interface Place extends Point {
	readonly scale: number;
}
/** The picture's fitted size, its own size, and the room it has. */
export interface Frame {
	readonly fitted: Size;
	readonly natural: Size;
	readonly room: Size;
}
/** Fingers on the picture: the point between them, and how far apart they are (1 for a single one). */
export interface Grip extends Point {
	readonly spread: number;
}

export const FITTED: Place = { scale: 1, x: 0, y: 0 };
/** At least this much, for a picture that is small itself. */
const MAX_SCALE = 8;

/** The scale that shows a picture in its own size. */
const ownSize = ({ fitted, natural }: Frame): number => (fitted.width ? natural.width / fitted.width : 1);
/** What a double tap zooms to: its own size, unless that is hardly larger or so large that you lose your way. */
export const closeUp = (frame: Frame): number => Math.min(4, Math.max(2, ownSize(frame)));

/** The nearest place that is allowed: no edge further in than the room's, and in the middle where the picture fits. */
export function within({ scale, x, y }: Place, frame: Frame): Place {
	const to = Math.min(Math.max(MAX_SCALE, 2 * ownSize(frame)), scale);
	if (to < 1.01) return FITTED;
	const keep = (at: number, size: number, room: number) => {
		const most = Math.max(0, (size * to - room) / 2);
		return Math.min(most, Math.max(-most, at));
	};
	return { scale: to, x: keep(x, frame.fitted.width, frame.room.width), y: keep(y, frame.fitted.height, frame.room.height) };
}

/** Zooms by `factor`; what is at `at` stays there. */
export function zoomBy(place: Place, factor: number, at: Point, frame: Frame): Place {
	// The limit first, or the picture would wander once it is as large as it gets.
	const { scale } = within({ ...place, scale: place.scale * factor }, frame);
	const by = scale / place.scale;
	return within({ scale, x: at.x - (at.x - place.x) * by, y: at.y - (at.y - place.y) * by }, frame);
}

export const panBy = (place: Place, x: number, y: number, frame: Frame): Place => within({ ...place, x: place.x + x, y: place.y + y }, frame);

/** The fitted picture was `width` wide and has another size now, as the window has: what you looked at stays in the middle. */
export function resized(place: Place, width: number, frame: Frame): Place {
	const by = width ? frame.fitted.width / width : 1;
	return within({ ...place, x: place.x * by, y: place.y * by }, frame);
}

export function gripOf(fingers: readonly Point[]): Grip {
	const [a, b] = fingers;
	return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) } : { x: a.x, y: a.y, spread: 1 };
}
/** The fingers moved: what was under them still is. */
export const follow = (place: Place, from: Grip, to: Grip, frame: Frame): Place =>
	panBy(zoomBy(place, to.spread / from.spread, from, frame), to.x - from.x, to.y - from.y, frame);
