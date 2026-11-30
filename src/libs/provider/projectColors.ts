/**
 * Project colours - each configured project gets a colour of the project palette the first time
 * Robert sees it, and keeps it across sessions and workspaces.
 *
 * The assignment is stored in `globalState` (key `robert.projectColors`) as a palette index per
 * project, namespaced by provider (`jira:DSS`, `rally:Team A`). A new project takes the least used
 * index, preferring the lowest one, so the first projects never share a colour. The palette itself
 * (the hex values) lives in the webview (`src/webview/utils/projectColors.ts`); only indices travel.
 *
 * Projects that are not configured (e.g. search results when no project is set) are not stored:
 * the webview derives their colour from a hash of the name, which is just as stable.
 */
import { ErrorHandler } from '../../ErrorHandler';

/** Number of colours in the project palette (`PROJECT_PALETTE` in the webview). */
export const PROJECT_PALETTE_SIZE = 8;

const STORAGE_KEY = 'robert.projectColors';

/** Minimal subset of `vscode.Memento` used to persist the assignment. */
export interface ProjectColorsMemento {
	get<T>(key: string): T | undefined;
	update(key: string, value: unknown): Thenable<void> | Promise<void>;
}

let memento: ProjectColorsMemento | null = null;
let assignments: Record<string, number> = {};

function isValidIndex(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < PROJECT_PALETTE_SIZE;
}

/** Restores the stored assignment. Call once per host, before the first scope is sent. */
export function initProjectColors(storage: ProjectColorsMemento): void {
	memento = storage;
	const stored = storage.get<Record<string, unknown>>(STORAGE_KEY);
	assignments = {};
	if (stored && typeof stored === 'object') {
		for (const [key, value] of Object.entries(stored)) {
			if (isValidIndex(value)) assignments[key] = value;
		}
	}
}

/** Least used palette index among the given assignments; ties go to the lowest index. */
export function nextPaletteIndex(used: number[]): number {
	const counts = new Array<number>(PROJECT_PALETTE_SIZE).fill(0);
	for (const index of used) {
		if (isValidIndex(index)) counts[index]++;
	}
	let best = 0;
	for (let index = 1; index < PROJECT_PALETTE_SIZE; index++) {
		if (counts[index] < counts[best]) best = index;
	}
	return best;
}

/**
 * Palette index of each given project, assigning and persisting one for projects seen for the
 * first time. The result is keyed by project name, as the webview knows them.
 */
export function getProjectColors(provider: string, projects: string[]): Record<string, number> {
	const namespace = `${provider || 'jira'}:`;
	const result: Record<string, number> = {};
	const added: string[] = [];
	for (const project of projects) {
		const key = namespace + project;
		if (!isValidIndex(assignments[key])) {
			const used = Object.entries(assignments)
				.filter(([storedKey]) => storedKey.startsWith(namespace))
				.map(([, index]) => index);
			assignments[key] = nextPaletteIndex(used);
			added.push(`${project} → ${assignments[key]}`);
		}
		result[project] = assignments[key];
	}
	if (added.length) {
		const errorHandler = ErrorHandler.getInstance();
		errorHandler.logInfo(`Assigned project colours: ${added.join(', ')}`, 'projectColors.getProjectColors');
		if (memento) {
			Promise.resolve(memento.update(STORAGE_KEY, { ...assignments })).catch(error => {
				errorHandler.logWarning(`Could not save the project colours: ${error instanceof Error ? error.message : String(error)}`, 'projectColors.getProjectColors');
			});
		}
	}
	return result;
}

/** Test helper: forgets the in-memory assignment and storage. */
export function resetProjectColorsForTests(): void {
	memento = null;
	assignments = {};
}
