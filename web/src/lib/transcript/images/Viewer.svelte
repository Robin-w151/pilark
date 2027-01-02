<!--
	One image, or a diagram, over the whole screen. Pinch to zoom, drag to pan: only the picture changes its size, never the
	page. A tap hides the buttons, another one brings them back, a double tap zooms in and out. While the picture fits, swipe
	sideways for the next image, up or down to close; it follows the finger. With a mouse: double click, drag, the wheel to pan,
	with Ctrl to zoom. On the keyboard: + and -, 0 to fit, arrows to pan.
-->
<script lang="ts">
	import { flushSync, onMount } from "svelte";
	import { copyText } from "../../shared/clipboard.ts";
	import { draw, drawn, onTheme } from "../../shared/diagrams/diagrams.ts";
	import Icon from "../../shared/icon/Icon.svelte";
	import { getToastsStore } from "../../shared/toasts/toasts.svelte.ts";
	import { getImagesStore, type Viewing } from "./images.svelte.ts";
	import { closeUp, FITTED, follow, type Frame, gripOf, panBy, type Place, type Point, resized, zoomBy } from "./zoom.ts";

	/** A finger that moves less is a tap. */
	const SLOP = 8;
	/** Two taps within this time, in ms, and this distance are a double tap. */
	const DOUBLE_TAP = 300;
	const DOUBLE_TAP_REACH = 30;

	const { viewing }: { viewing: Viewing } = $props();
	// What it opened with: for others it opens afresh.
	// svelte-ignore state_referenced_locally
	const { load, count, diagram } = viewing;

	const images = getImagesStore();
	const toasts = getToastsStore();
	const name = diagram ? diagram.title || "Diagram" : "Image";
	let viewer: HTMLElement;
	let stage: HTMLElement;
	let picture: HTMLImageElement;
	let closeButton: HTMLElement;

	// svelte-ignore state_referenced_locally
	let index = $state(viewing.index);
	let src = $state.raw<string>();
	let note = $state("");
	let place = $state.raw<Place>(FITTED);
	const zoomed = $derived(place.scale > 1);
	/** The page was zoomed already, so the buttons may be off the screen: fingers and the wheel are the browser's until it isn't. */
	let pageZoomed = $state(isPageZoomed());
	/** The picture moves there by itself, not with a finger or the wheel. */
	let gliding = $state(false);
	/** A tap hid the buttons. */
	let bare = $state(false);
	/** How far a finger has swiped the fitted picture. */
	let swipe = $state.raw<Point>({ x: 0, y: 0 });
	/** How far that takes the picture off its place. */
	const pull = $derived.by(() => {
		const sideways = Math.abs(swipe.x) > Math.abs(swipe.y);
		return { x: sideways && count > 1 ? swipe.x : 0, y: sideways ? 0 : swipe.y };
	});

	/** How wide the fitted picture was when `place` was set. */
	let fittedWidth = 0;
	/** The fingers on the screen, or the mouse while its button is down. */
	const fingers = new Map<number, Point>();
	let started: Point = { x: 0, y: 0 };
	let moved = false;
	let canSwipe = false;
	let lastTap = { at: -Infinity, x: 0, y: 0 };

	onMount(() => {
		void show(index);
		closeButton.focus({ preventScroll: true });
		const offTheme = diagram && onTheme(() => void redraw(diagram.code));
		// Safari's own pinch, which would zoom the page. On a trackpad nothing else tells of it.
		let scale = 1;
		const gesture = (e: Event) => {
			if (pageZoomed) return;
			e.preventDefault();
			const now = (e as Event & { scale: number }).scale;
			if (e.type === "gesturechange" && !fingers.size) zoom(now / scale, from(e as MouseEvent), false);
			scale = now;
		};
		const onpagezoom = () => (pageZoomed = isPageZoomed());
		visualViewport?.addEventListener("resize", onpagezoom);
		const gestures = ["gesturestart", "gesturechange", "gestureend"];
		for (const type of gestures) viewer.addEventListener(type, gesture, { passive: false });
		return () => {
			offTheme?.();
			visualViewport?.removeEventListener("resize", onpagezoom);
			for (const type of gestures) viewer.removeEventListener(type, gesture);
		};
	});

	function isPageZoomed() {
		return (visualViewport?.scale ?? 1) > 1.01;
	}

	/** In the theme of now; the old drawing shows until then. */
	async function redraw(code: string) {
		const now = drawn(code) ?? (await draw(code));
		if (now && now === drawn(code)) src = now.src;
	}

	async function show(i: number) {
		const want = (index = (i + count) % count);
		place = FITTED;
		gliding = false;
		src = undefined;
		note = "Loading image…";
		try {
			const loaded = await load(want);
			if (want === index) src = loaded;
		} catch (e: any) {
			if (want === index) note = `Couldn't load the image: ${e.message}`;
		}
	}
	const step = (d: number) => count > 1 && void show(index + d);

	const frame = (): Frame => ({
		fitted: { width: picture.offsetWidth, height: picture.offsetHeight },
		natural: { width: picture.naturalWidth, height: picture.naturalHeight },
		room: { width: stage.clientWidth, height: stage.clientHeight },
	});
	/** Where that is from the middle of the picture's room. */
	function from({ clientX, clientY }: MouseEvent): Point {
		const { left, top, width, height } = stage.getBoundingClientRect();
		return { x: clientX - left - width / 2, y: clientY - top - height / 2 };
	}
	function move(to: Place, glide: boolean) {
		if (!src) return;
		gliding = glide;
		place = to;
		fittedWidth = picture.offsetWidth;
	}
	const zoom = (factor: number, at: Point, glide = true) => move(zoomBy(place, factor, at, frame()), glide);
	const pan = (x: number, y: number, glide = true) => move(panBy(place, x, y, frame()), glide);

	function onkeydown(e: KeyboardEvent) {
		if (e.key === "Escape") {
			e.preventDefault(); // a sheet under it stays
			images.close();
		} else if (e.key === "Tab") {
			e.preventDefault();
			bare = false;
			flushSync(); // what is hidden takes no focus
			const f = [...viewer.querySelectorAll("button")];
			const i = f.indexOf(document.activeElement as HTMLButtonElement);
			f[i < 0 ? (e.shiftKey ? f.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
		} else if (e.ctrlKey || e.metaKey || e.altKey) return; // the browser's
		else if (e.key === "+" || e.key === "=") zoom(1.5, { x: 0, y: 0 });
		else if (e.key === "-") zoom(1 / 1.5, { x: 0, y: 0 });
		else if (e.key === "0") move(FITTED, true);
		else if (e.key.startsWith("Arrow")) {
			const x = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
			const y = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
			if (zoomed) pan(-80 * x, -80 * y);
			else if (x) step(x);
		}
	}

	function onwheel(e: WheelEvent) {
		if (pageZoomed) return;
		e.preventDefault(); // with Ctrl, or a pinch on a trackpad, it would zoom the page
		const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
		if (e.ctrlKey) zoom(Math.exp(-Math.max(-25, Math.min(25, e.deltaY * unit)) / 100), from(e), false);
		else if (zoomed) pan(-e.deltaX * unit, -e.deltaY * unit, false);
	}

	function onpointerdown(e: PointerEvent) {
		// Ctrl and a click open the menu on a Mac.
		if (pageZoomed || e.button || (e.ctrlKey && e.pointerType === "mouse") || (e.target as Element).closest("button")) return;
		if (!fingers.size) {
			started = from(e);
			moved = false;
			canSwipe = e.pointerType !== "mouse" && !zoomed;
		} else {
			moved = true;
			canSwipe = false;
			swipe = { x: 0, y: 0 };
		}
		fingers.set(e.pointerId, from(e));
		viewer.setPointerCapture(e.pointerId);
	}
	function onpointermove(e: PointerEvent) {
		if (!fingers.has(e.pointerId)) return;
		if (e.pointerType === "mouse" && !e.buttons) return onpointercancel(e); // nobody told that the button was let go
		const now = from(e);
		const off = { x: now.x - started.x, y: now.y - started.y };
		if (!moved && Math.hypot(off.x, off.y) <= SLOP) return;
		moved = true;
		const before = gripOf([...fingers.values()]);
		fingers.set(e.pointerId, now);
		gliding = false;
		if (canSwipe) swipe = off;
		else move(follow(place, before, gripOf([...fingers.values()]), frame()), false);
	}
	function onpointerup(e: PointerEvent) {
		if (!fingers.delete(e.pointerId)) return;
		if (!moved) return tap(e);
		if (!canSwipe) return;
		const { x, y } = swipe;
		letGo();
		if (Math.abs(x) > 60 && Math.abs(x) > Math.abs(y)) step(x < 0 ? 1 : -1);
		else if (Math.abs(y) > 90 && Math.abs(y) > Math.abs(x)) images.close();
	}
	function onpointercancel(e: PointerEvent) {
		if (fingers.delete(e.pointerId)) letGo();
	}
	function letGo() {
		canSwipe = false;
		gliding = true;
		swipe = { x: 0, y: 0 };
	}

	/** When a finger leaves: after some gestures with two, Chrome sends no clicks. */
	function tap(e: PointerEvent) {
		const at = from(e);
		const double = isDouble(e) && Math.hypot(at.x - lastTap.x, at.y - lastTap.y) < DOUBLE_TAP_REACH;
		lastTap = { at: double ? -Infinity : e.timeStamp, ...at };
		// The second tap of a double tap undoes the first, so it leaves the buttons as they were.
		bare = !bare;
		if (bare) viewer.focus({ preventScroll: true }); // not on a button that is gone
		if (!double) return;
		if (zoomed) move(FITTED, true);
		else zoom(closeUp(frame()), at);
	}
	/** The second of two taps, or the click that follows a tap. */
	const isDouble = (e: MouseEvent) => e.timeStamp - lastTap.at < DOUBLE_TAP;
	/** Runs `what` for a tap on a button, but not for one that has only just brought the button back. */
	const unlessShown = (what: () => void) => (e: MouseEvent) => {
		if (!isDouble(e)) what();
	};
</script>

<svelte:document {onkeydown} />
<svelte:window onresize={() => move(resized(place, fittedWidth, frame()), false)} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (the keyboard has keys for all of it) -->
<div
	bind:this={viewer}
	class={["viewer", { zoomed, bare, "page-zoomed": pageZoomed }]}
	role="dialog"
	aria-modal="true"
	tabindex="-1"
	aria-label={count === 1 ? name : `Image ${index + 1} of ${count}`}
	style:--pull={Math.min(1, Math.abs(pull.y) / 300)}
	{onwheel}
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	{onpointercancel}
>
	<div bind:this={stage} class="viewer-stage">
		<img
			bind:this={picture}
			{src}
			alt=""
			hidden={!src}
			draggable="false"
			class={{ gliding }}
			style:transform={zoomed || pull.x || pull.y ? `translate(${place.x + pull.x}px, ${place.y + pull.y}px) scale(${place.scale})` : undefined}
		/>
		<p class="viewer-note" hidden={!!src}>{note}</p>
	</div>
	{#if diagram}<div class="sr-only">{diagram.description} {diagram.code}</div>{/if}
	<button bind:this={closeButton} class="viewer-btn close" type="button" aria-label="Close" onclick={unlessShown(images.close)}><Icon name="x" /></button>
	{#if diagram && navigator.clipboard}<button class="viewer-btn copy" type="button" aria-label="Copy the diagram's code" onclick={unlessShown(() => void copyText(diagram.code, toasts))}><Icon name="copy" /></button>{/if}
	{#if count > 1}
		<div class="viewer-count" aria-hidden="true">{index + 1} of {count}</div>
		<button class="viewer-btn prev" type="button" aria-label="Previous image" onclick={unlessShown(() => step(-1))}><Icon name="chev-right" /></button>
		<button class="viewer-btn next" type="button" aria-label="Next image" onclick={unlessShown(() => step(1))}><Icon name="chev-right" /></button>
	{/if}
</div>
