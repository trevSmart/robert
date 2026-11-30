import type { ProjectScope } from '../components/common/ProjectScopeSelector';

/** Projects currently queried, in selector list order. */
export function resolvedProjects(scope: ProjectScope): string[] {
	return scope.active ?? scope.projects;
}

export function sameProjectSelection(a: string[] | null, b: string[] | null, configured: string[]): boolean {
	const resolve = (value: string[] | null) => (value === null ? configured : value);
	const left = resolve(a);
	const right = resolve(b);
	return left.length === right.length && left.every((project, index) => project === right[index]);
}

/** Value to persist: null when every configured project is selected. */
export function commitSelection(draft: string[], configured: string[]): string[] | null {
	if (!draft.length || draft.length >= configured.length) return null;
	const ordered = configured.filter(project => draft.includes(project));
	return ordered.length ? ordered : null;
}

export function triggerLabel(scope: ProjectScope): { label: string; title: string; markers: string[] } {
	const selected = resolvedProjects(scope);
	const all = selected.length >= scope.projects.length;
	if (all) {
		return { label: 'All projects', title: `All projects (${scope.projects.join(', ')})`, markers: scope.projects };
	}
	if (selected.length === 1) {
		const project = selected[0];
		return { label: project, title: `Project: ${project}`, markers: [project] };
	}
	return { label: selected.join(', '), title: `Projects: ${selected.join(', ')}`, markers: selected };
}
