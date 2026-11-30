/**
 * Which projects the UI is showing, for components that decide whether a project is worth naming.
 *
 * With a single project in view (one configured, or one picked in the navigation bar), every
 * record belongs to it, so a project column or chip would repeat the same name on every row.
 * Components hide it then, and show it again for a record of another project (a favourite or a
 * search result saved while another project was selected).
 *
 * `readProjectScope` feeds the store from every scope payload of the host.
 */
import { useSyncExternalStore } from 'react';

let soleProject: string | null = null;
const listeners = new Set<() => void>();

/** Projects queried by the scope (`active` null = all configured; none configured = the whole site). */
export function soleProjectOf(scope: { projects: string[]; active: string[] | null }): string | null {
	const shown = scope.active ?? scope.projects;
	return shown.length === 1 ? shown[0] : null;
}

export function setProjectsInView(scope: { projects: string[]; active: string[] | null }): void {
	const next = soleProjectOf(scope);
	if (next === soleProject) return;
	soleProject = next;
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Same as `useSoleProject`, for builders that run while a component renders (a scope change reloads every view). */
export function getSoleProject(): string | null {
	return soleProject;
}

/** The only project in view, or null when several (or the whole site) are. */
export function useSoleProject(): string | null {
	return useSyncExternalStore(subscribe, getSoleProject, getSoleProject);
}

/** True when naming `project` tells the reader something: several projects in view, or another one. */
export function projectWorthShowing(project: string | null | undefined, sole: string | null): project is string {
	return Boolean(project) && project !== sole;
}

/**
 * A project column earns its place when several projects are in view or a row belongs to another
 * one. A row may have several projects (a sprint shared by boards): it is fine if one is in view.
 */
export function needsProjectColumn(rows: Array<string | string[] | null | undefined>, sole: string | null): boolean {
	if (sole === null) return true;
	return rows.some(row => {
		const projects = (Array.isArray(row) ? row : [row]).filter((project): project is string => Boolean(project));
		return projects.length > 0 && !projects.includes(sole);
	});
}
