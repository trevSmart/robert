/**
 * Project colours in the webview.
 *
 * The host assigns each configured project a palette index and keeps it across sessions
 * (`src/libs/provider/projectColors.ts`); the index arrives with the project scope
 * (`projectScope.colors`). A colour the user picked (`projectScope.customColors`, see
 * `projectPresentation.ts`) replaces that index. A project that is not configured has no
 * stored index, so its colour comes from a hash of its name: stable too, just not guaranteed
 * to differ from the others.
 *
 * Every palette colour is a mid tone with at least 3:1 against both the Light Modern (#ffffff)
 * and Dark Modern (#1f1f1f) editor backgrounds, so the solid marker reads in either theme. A
 * custom colour is whatever the user chose. Text is never drawn in a project colour: chips
 * keep `--vscode-foreground`.
 *
 * Markers read the colour while rendering. `subscribeProjectColors` lets them repaint when a
 * new assignment arrives even if the component that renders them was memoized.
 */
import { normalizeHex } from '../../utils/colorHex';

/** Project palette (OKLCH L 0.62, C 0.14), in assignment order: neighbours differ in hue. */
export const PROJECT_PALETTE = [
	'#0094c9', // sky
	'#cd6055', // coral
	'#399d57', // green
	'#9a6ec9', // violet
	'#bb7400', // amber
	'#009f99', // teal
	'#c06099', // magenta
	'#667fda' // indigo
] as const;

let assigned: Record<string, number> = {};
let overrides: Record<string, string> = {};
let version = 0;
const listeners = new Set<() => void>();

function sameNumbers(a: Record<string, number>, b: Record<string, number>): boolean {
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	return keys.every(key => a[key] === b[key]);
}

function sameStrings(a: Record<string, string>, b: Record<string, string>): boolean {
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	return keys.every(key => a[key] === b[key]);
}

function publish(): void {
	version += 1;
	for (const listener of listeners) listener();
}

/** Notifies markers when the host sends a new assignment or a custom colour. */
export function subscribeProjectColors(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function getProjectColorsVersion(): number {
	return version;
}

/** Stores the palette assignment the host sent with the project scope. */
export function setProjectColorAssignments(colors: Record<string, number> | undefined | null): void {
	const next: Record<string, number> = {};
	if (colors) {
		for (const [project, index] of Object.entries(colors)) {
			if (Number.isInteger(index) && index >= 0 && index < PROJECT_PALETTE.length) next[project] = index;
		}
	}
	if (sameNumbers(assigned, next)) return;
	assigned = next;
	publish();
}

/** Stores the user's colours. A project missing from the map goes back to its palette colour. */
export function setProjectColorOverrides(colors: Record<string, string> | undefined | null): void {
	const next: Record<string, string> = {};
	if (colors) {
		for (const [project, color] of Object.entries(colors)) {
			const hex = normalizeHex(color);
			if (hex) next[project] = hex;
		}
	}
	if (sameStrings(overrides, next)) return;
	overrides = next;
	publish();
}

/** FNV-1a hash of the name: same project, same colour, in every session. */
export function hashProjectName(project: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < project.length; i++) {
		hash ^= project.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

export function getProjectColorIndex(project: string): number {
	return assigned[project] ?? hashProjectName(project) % PROJECT_PALETTE.length;
}

/** Palette colour, ignoring a custom colour. The customize dialog uses it as "Default". */
export function getDefaultProjectColor(project: string): string {
	return PROJECT_PALETTE[getProjectColorIndex(project)];
}

export function getProjectColor(project: string): string {
	return overrides[project] ?? getDefaultProjectColor(project);
}

function withAlpha(hex: string, alpha: number): string {
	const value = parseInt(hex.slice(1), 16);
	return `rgb(${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255} / ${alpha}%)`;
}

/** Marker, tint and border of a project, shared by the chip and the selector. */
export function getProjectColors(project: string): { marker: string; background: string; border: string; strongBackground: string; strongBorder: string } {
	const marker = getProjectColor(project);
	return {
		marker,
		background: withAlpha(marker, 12),
		border: withAlpha(marker, 35),
		strongBackground: withAlpha(marker, 18),
		strongBorder: withAlpha(marker, 55)
	};
}
