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
	if (all) {
		return { label: 'All projects', title: `All projects (${scope.projects.join(', ')})`, markers: scope.projects };
	}
	return { label: selected.join(', '), title: `Projects: ${selected.join(', ')}`, markers: selected };
}
