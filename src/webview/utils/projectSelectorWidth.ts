/** Width kept when the bar cannot spare more room (the historical cap). */
export const PROJECT_SELECTOR_FLOOR = 180;

/** Widest the selector grows, so a long name does not swallow the bar. */
export const PROJECT_SELECTOR_CEILING = 640;

/**
 * Width of the project selector trigger.
 *
 * `desired` is the width of the full label. `room` is the space left once the
 * tabs are at full size and the actions menu is placed. `barLimit` is the most
 * the bar itself can give the trigger.
 *
 * At or above the floor, the selector grows into the leftover room and the tabs
 * stay on the bar. Below that, it stays at the floor and the tabs overflow.
 */
export function projectSelectorMaxWidth(desired: number, room: number, barLimit: number): number {
	const cap = Math.min(Math.max(0, desired), PROJECT_SELECTOR_CEILING);
	const fitted = room >= PROJECT_SELECTOR_FLOOR ? Math.min(cap, room) : Math.min(cap, PROJECT_SELECTOR_FLOOR);
	return Math.max(0, Math.min(fitted, barLimit));
}
