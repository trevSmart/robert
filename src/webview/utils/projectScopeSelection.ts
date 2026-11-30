import type { ProjectScope } from '../components/common/ProjectScopeSelector';

/** Projects currently queried, in selector list order. */
export function resolvedProjects(scope: ProjectScope): string[] {
	return scope.active ?? scope.projects;
}

/** Same projects, whatever order the selector list and the stored subset use. */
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

/** Value to persist: null when every configured project is selected. */
export function commitSelection(draft: string[], configured: string[]): string[] | null {
	if (!draft.length || draft.length >= configured.length) return null;
	const ordered = configured.filter(project => draft.includes(project));
	return ordered.length ? ordered : null;
}

export function triggerLabel(scope: ProjectScope): { label: string; title: string; markers: string[] } {
	const selected = resolvedProjects(scope);
	// One project (picked, or the only one configured) is named, never "All projects".
	if (selected.length === 1) {
		const project = selected[0];
		return { label: project, title: `Project: ${project}`, markers: [project] };
	}
	const all = selected.length >= scope.projects.length;
	if (all && scope.source === 'site') {
		return { label: 'All projects', title: `All projects on the Jira site (${scope.projects.length})`, markers: [] };
	}
	if (all) {
		return { label: 'All projects', title: `All projects (${scope.projects.join(', ')})`, markers: scope.projects };
	}
	return { label: selected.join(', '), title: `Projects: ${selected.join(', ')}`, markers: selected };
}

/** Above this many projects the menu offers a search box. */
export const PROJECT_SEARCH_THRESHOLD = 8;

export function showProjectSearch(scope: ProjectScope): boolean {
	return scope.projects.length > PROJECT_SEARCH_THRESHOLD;
}

/** Projects whose key or name contains the query (case-insensitive), in list order. */
export function filterProjects(scope: ProjectScope, query: string): string[] {
	const needle = query.trim().toLowerCase();
	if (!needle) return scope.projects;
	return scope.projects.filter(project => project.toLowerCase().includes(needle) || (scope.names?.[project] ?? '').toLowerCase().includes(needle));
}

/** Draft after a click on a project. Never empty; in site mode a click while all are selected narrows to that one. */
export function toggleDraftProject(draft: string[], project: string, scope: ProjectScope): string[] {
	if (scope.source === 'site' && scope.projects.length > 0 && scope.projects.every(name => draft.includes(name))) {
		return [project];
	}
	if (draft.includes(project)) {
		if (draft.length <= 1) return draft;
		return draft.filter(name => name !== project);
	}
	const next = [...draft, project];
	return scope.projects.filter(name => next.includes(name));
}
