/**
 * Project scope - which of the configured projects the data services query.
 *
 * `robert.jiraProjectKey` and `robert.rallyProjectName` accept a comma-separated list of
 * projects. The user can narrow the view to any combination of them with the project selector
 * in the navigation bar; `null` means "all configured projects". The selection is stored per
 * workspace (`workspaceState`) and is shared by every Robert view in the window.
 *
 * Services read the scope on every call (`getActiveProjects()`), so changing it only needs the
 * webviews to reload their data. Caches that do not filter by project themselves prefix their
 * keys with `projectScopeKey()`, so switching back and forth never mixes data from two scopes.
 */
import { SettingsManager } from '../../SettingsManager';
import { ErrorHandler } from '../../ErrorHandler';
import { getProjectColors } from './projectColors';
import { customColorsFor, orderedProjects, saveProjectPresentation } from './projectPresentation';

/** Minimal subset of `vscode.Memento` used to persist the selection. */
export interface ProjectScopeMemento {
	get<T>(key: string): T | undefined;
	update(key: string, value: unknown): Thenable<void> | Promise<void>;
}

export interface ProjectScopeState {
	/** Projects configured for the active provider, in selector order. */
	projects: string[];
	/** Subset selected in the navigation bar, or null for all configured projects. */
	active: string[] | null;
	/** Palette index of each configured project (see projectColors.ts). */
	colors: Record<string, number>;
	/** Hex colour the user picked, keyed by project. Missing projects keep `colors`. */
	customColors: Record<string, string>;
}

const STORAGE_KEY = 'robert.activeProject';

let memento: ProjectScopeMemento | null = null;
/** Configured projects currently selected, or null when all configured projects are selected. */
let activeSelection: string[] | null = null;

/** Splits a comma-separated project setting into trimmed, non-empty, de-duplicated names. */
export function parseProjectList(raw: string | null | undefined): string[] {
	if (!raw) return [];
	const seen = new Set<string>();
	const projects: string[] = [];
	for (const part of String(raw).split(',')) {
		const name = part.trim();
		if (name && !seen.has(name)) {
			seen.add(name);
			projects.push(name);
		}
	}
	return projects;
}

/** Projects configured for the active provider (Jira project keys or Rally project names). */
export function getConfiguredProjects(): string[] {
	const settings = SettingsManager.getInstance();
	const raw = settings.getSetting('provider') === 'rally' ? settings.getSetting('rallyProjectName') : settings.getSetting('jiraProjectKey');
	return parseProjectList(raw);
}

/**
 * Returns the stored selection as null (all) or a non-empty list in **setting** order.
 * A legacy value of a single project string is still read.
 */
export function normalizeProjectSelection(configured: string[], picked: string[]): string[] | null {
	if (!picked.length) return null;
	const inSettingOrder = configured.filter(project => picked.includes(project));
	if (!inSettingOrder.length) return null;
	if (inSettingOrder.length === configured.length) return null;
	return inSettingOrder;
}

function readStoredSelection(stored: unknown): string[] | null {
	const configured = getConfiguredProjects();
	if (stored === null || stored === undefined) return null;
	if (typeof stored === 'string') {
		const name = stored.trim();
		if (!name) return null;
		return normalizeProjectSelection(configured, configured.includes(name) ? [name] : []);
	}
	if (Array.isArray(stored)) {
		const names = stored.filter((value): value is string => typeof value === 'string' && value.trim() !== '');
		return normalizeProjectSelection(configured, names);
	}
	return null;
}

/** Restores the persisted selection. Call once per host, before any data is loaded. */
export function initProjectScope(storage: ProjectScopeMemento): void {
	memento = storage;
	activeSelection = readStoredSelection(storage.get(STORAGE_KEY));
}

/**
 * Projects the data services must query: the configured subset, or every configured project
 * when the selection is null. Empty only when no project is configured (Jira then spans all).
 */
/**
 * Stored selection intersected with the projects configured right now.
 * A provider switch or an edited project list must not keep querying names that no longer apply.
 * The raw selection stays in memory, so switching back restores the previous subset.
 */
function selectionFor(configured: string[]): string[] | null {
	if (!activeSelection?.length) return null;
	return normalizeProjectSelection(configured, activeSelection);
}

export function getActiveProjects(): string[] {
	const configured = getConfiguredProjects();
	return selectionFor(configured) ?? configured;
}

/** Subset stored for the webview (`null` = all configured projects). */
export function getActiveSelection(): string[] | null {
	return selectionFor(getConfiguredProjects());
}

/** Changes the selection (null = all configured projects) and persists it for this workspace. */
export async function setActiveProjects(projects: string[] | null): Promise<ProjectScopeState> {
	const configured = getConfiguredProjects();
	let next: string[] | null = null;
	if (projects?.length) {
		next = normalizeProjectSelection(configured, projects);
	}
	activeSelection = next;
	if (memento) {
		await memento.update(STORAGE_KEY, next);
	}
	const queried = getActiveProjects();
	ErrorHandler.getInstance().logInfo(`Project scope set to ${next ?? 'all configured projects'} (${queried.join(', ') || 'all projects'})`, 'projectScope.setActiveProjects');
	return getProjectScopeState();
}

/**
 * Saves the selector order and the custom colours, then returns the scope every view should show.
 * Does not change which project is selected, so callers can update the presentation without
 * reloading the data.
 */
export async function setProjectPresentation(order: unknown, customColors: unknown): Promise<ProjectScopeState> {
	const settings = SettingsManager.getInstance();
	const provider = settings.getSetting('provider');
	await saveProjectPresentation(provider, getConfiguredProjects(), order, customColors);
	const state = getProjectScopeState();
	ErrorHandler.getInstance().logInfo(`Project presentation saved (${state.projects.join(', ') || 'none'}; ${Object.keys(state.customColors).length} custom colours)`, 'projectScope.setProjectPresentation');
	return state;
}

export function getProjectScopeState(): ProjectScopeState {
	const configured = getConfiguredProjects();
	const provider = SettingsManager.getInstance().getSetting('provider');
	// Colour indices are assigned from the setting order, so reordering the selector never
	// changes the colour a project was given automatically.
	return {
		projects: orderedProjects(provider, configured),
		active: selectionFor(configured),
		colors: getProjectColors(provider, configured),
		customColors: customColorsFor(provider, configured)
	};
}

/** Stable cache-key prefix for the projects currently queried (setting order). */
export function projectScopeKey(): string {
	return `scope[${getActiveProjects().join('|')}]`;
}

/** Whether two selections query the same projects. Order does not matter. */
export function sameProjectSelection(a: string[] | null, b: string[] | null, configured: string[]): boolean {
	const members = (value: string[] | null) => new Set(value ?? configured);
	const left = members(a);
	const right = members(b);
	if (left.size !== right.size) return false;
	for (const project of left) {
		if (!right.has(project)) return false;
	}
	return true;
}

/** Test helper: forgets the in-memory selection and storage. */
export function resetProjectScopeForTests(): void {
	memento = null;
	activeSelection = null;
}
