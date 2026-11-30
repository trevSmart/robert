/**
 * Project colours in the webview.
 *
 * The host assigns each configured project a palette index and keeps it across sessions
 * (`src/libs/provider/projectColors.ts`); the index arrives with the project scope
 * (`projectScope.colors`). A project that is not configured has no stored index, so its colour
 * comes from a hash of its name: stable too, just not guaranteed to differ from the others.
 *
 * Every palette colour is a mid tone with at least 3:1 against both the Light Modern (#ffffff)
 * and Dark Modern (#1f1f1f) editor backgrounds, so the solid marker reads in either theme. Text
 * is never drawn in a project colour: chips keep `--vscode-foreground`.
 */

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

/** Stores the assignment the host sent with the project scope. */
export function setProjectColorAssignments(colors: Record<string, number> | undefined | null): void {
	assigned = {};
	if (!colors) return;
	for (const [project, index] of Object.entries(colors)) {
		if (Number.isInteger(index) && index >= 0 && index < PROJECT_PALETTE.length) assigned[project] = index;
	}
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

export function getProjectColor(project: string): string {
	return PROJECT_PALETTE[getProjectColorIndex(project)];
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
