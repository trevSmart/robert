/**
 * A project colour the user picked, stored and painted as `#rrggbb`.
 * Short `#rgb` and `#rrggbbaa` (alpha dropped) are accepted; anything else is ignored.
 */
export function normalizeHex(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	let hex = value.trim().toLowerCase();
	if (!hex) return null;
	if (!hex.startsWith('#')) hex = `#${hex}`;
	if (/^#[0-9a-f]{3}$/.test(hex)) {
		hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
	}
	if (/^#[0-9a-f]{8}$/.test(hex)) hex = hex.slice(0, 7);
	return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
}
