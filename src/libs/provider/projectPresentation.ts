/**
 * How the configured projects are presented: the order of the project selector, and a
 * colour the user picked that overrides the palette colour assigned automatically.
 *
 * Both live in `globalState`, next to the palette indices (`robert.projectColors`):
 * - `robert.projectOrder`: project names per provider, in selector order
 * - `robert.projectCustomColors`: `#rrggbb` per `<provider>:<project>`
 *
 * A project removed from the setting disappears from the order and loses its custom
 * colour the next time the presentation is saved. Until then it is simply not shown.
 * The automatic palette index is left untouched, so "Default" can bring it back.
 */
import { ErrorHandler } from '../../ErrorHandler';
import { normalizeHex } from '../../utils/colorHex';

const ORDER_KEY = 'robert.projectOrder';
const CUSTOM_KEY = 'robert.projectCustomColors';

/** Minimal subset of `vscode.Memento` used to persist the presentation. */
export interface ProjectPresentationMemento {
	get<T>(key: string): T | undefined;
	update(key: string, value: unknown): Thenable<void> | Promise<void>;
}

let memento: ProjectPresentationMemento | null = null;
let orderByProvider: Record<string, string[]> = {};
let customColors: Record<string, string> = {};

function providerName(provider: string | undefined): string {
	return provider || 'jira';
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Configured projects in the saved order. Names no longer configured are dropped;
 * configured projects the saved order doesn't mention yet are appended, in setting order.
 */
export function applyProjectOrder(configured: string[], saved: readonly string[] | undefined): string[] {
	if (!saved?.length) return configured.slice();
	const known = new Set(configured);
	const ordered: string[] = [];
	const seen = new Set<string>();
	for (const name of saved) {
		if (typeof name !== 'string' || !known.has(name) || seen.has(name)) continue;
		seen.add(name);
		ordered.push(name);
	}
	for (const name of configured) {
		if (!seen.has(name)) ordered.push(name);
	}
	return ordered;
}

/** Restores the stored order and custom colours. Call once per host, with `globalState`. */
export function initProjectPresentation(storage: ProjectPresentationMemento): void {
	memento = storage;
	orderByProvider = {};
	customColors = {};

	const storedOrder = storage.get<Record<string, unknown>>(ORDER_KEY);
	if (isRecord(storedOrder)) {
		for (const [provider, value] of Object.entries(storedOrder)) {
			if (!Array.isArray(value)) continue;
			orderByProvider[provider] = value.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
		}
	}

	const storedColors = storage.get<Record<string, unknown>>(CUSTOM_KEY);
	if (isRecord(storedColors)) {
		for (const [key, value] of Object.entries(storedColors)) {
			const hex = normalizeHex(value);
			if (hex) customColors[key] = hex;
		}
	}
}

/** Configured projects in selector order (the setting order when the user has not reordered). */
export function orderedProjects(provider: string | undefined, configured: string[]): string[] {
	return applyProjectOrder(configured, orderByProvider[providerName(provider)]);
}

/** Custom colours of the given projects, keyed by project name. */
export function customColorsFor(provider: string | undefined, projects: string[]): Record<string, string> {
	const prefix = `${providerName(provider)}:`;
	const result: Record<string, string> = {};
	for (const project of projects) {
		const hex = customColors[prefix + project];
		if (hex) result[project] = hex;
	}
	return result;
}

function write(key: string, value: unknown): Promise<void> {
	if (!memento) return Promise.resolve();
	return Promise.resolve(memento.update(key, value)).catch(error => {
		ErrorHandler.getInstance().logWarning(`Could not save ${key}: ${error instanceof Error ? error.message : String(error)}`, 'projectPresentation.save');
	});
}

/**
 * Replaces the selector order and the custom colours of the active provider's configured
 * projects. An order that is not a list, or colours that are not a map, are left as they were.
 * A missing or invalid colour clears that project's override.
 */
export async function saveProjectPresentation(provider: string | undefined, configured: string[], order: unknown, colors: unknown): Promise<void> {
	const name = providerName(provider);
	const writes: Array<Promise<void>> = [];

	if (Array.isArray(order)) {
		const saved = order.filter((item): item is string => typeof item === 'string');
		orderByProvider[name] = applyProjectOrder(configured, saved);
		writes.push(write(ORDER_KEY, { ...orderByProvider }));
	}

	if (isRecord(colors)) {
		const prefix = `${name}:`;
		for (const key of Object.keys(customColors)) {
			if (key.startsWith(prefix)) delete customColors[key];
		}
		for (const project of configured) {
			const hex = normalizeHex(colors[project]);
			if (hex) customColors[prefix + project] = hex;
		}
		writes.push(write(CUSTOM_KEY, { ...customColors }));
	}

	await Promise.all(writes);
}

/** Test helper: forgets the in-memory presentation and storage. */
export function resetProjectPresentationForTests(): void {
	memento = null;
	orderByProvider = {};
	customColors = {};
}
