import { describe, it, expect } from 'vitest';
import { PROJECT_SEARCH_THRESHOLD, commitSelection, filterProjects, resolvedProjects, sameProjectSelection, showProjectSearch, toggleDraftProject, triggerLabel } from './projectScopeSelection';
import type { ProjectScope } from '../components/common/ProjectScopeSelector';

const scope: ProjectScope = { projects: ['DSS', 'ABC', 'XYZ'], active: null };

describe('projectScopeSelection', () => {
	it('resolves active to every project when null', () => {
		expect(resolvedProjects(scope)).toEqual(['DSS', 'ABC', 'XYZ']);
		expect(resolvedProjects({ ...scope, active: ['ABC', 'DSS'] })).toEqual(['ABC', 'DSS']);
	});

	it('commits a full selection as null', () => {
		expect(commitSelection(['DSS', 'ABC', 'XYZ'], scope.projects)).toBeNull();
		expect(commitSelection(['XYZ', 'DSS'], scope.projects)).toEqual(['DSS', 'XYZ']);
	});

	it('treats the same projects in a different order as unchanged', () => {
		const configured = ['B', 'A', 'C'];
		const committed = commitSelection(['A', 'B'], configured);
		expect(committed).toEqual(['B', 'A']);
		expect(sameProjectSelection(committed, ['A', 'B'], configured)).toBe(true);
		expect(sameProjectSelection(['ABC'], ['DSS'], scope.projects)).toBe(false);
	});

	it('describes the trigger label', () => {
		expect(triggerLabel(scope).label).toBe('All projects');
		expect(triggerLabel({ ...scope, active: ['ABC'] }).label).toBe('ABC');
		expect(triggerLabel({ ...scope, active: ['XYZ', 'DSS'] }).markers).toEqual(['XYZ', 'DSS']);
	});

	it('names the only configured project instead of "All projects"', () => {
		expect(triggerLabel({ projects: ['DSS'], active: null })).toEqual({ label: 'DSS', title: 'Project: DSS', markers: ['DSS'] });
	});

	it('filters projects by key or name, keeping the list order', () => {
		expect(filterProjects(scope, 'ds')).toEqual(['DSS']);
		expect(filterProjects({ ...scope, names: { ABC: 'Alpha team' } }, ' ALPHA ')).toEqual(['ABC']);
		expect(filterProjects(scope, '  ')).toEqual(['DSS', 'ABC', 'XYZ']);
	});

	it('shows the search box only above the threshold', () => {
		const make = (count: number): ProjectScope => ({ projects: Array.from({ length: count }, (_, i) => `P${i}`), active: null });
		expect(showProjectSearch(make(PROJECT_SEARCH_THRESHOLD))).toBe(false);
		expect(showProjectSearch(make(PROJECT_SEARCH_THRESHOLD + 1))).toBe(true);
	});

	it('toggles draft projects in configured mode', () => {
		expect(toggleDraftProject(['DSS', 'ABC', 'XYZ'], 'ABC', scope)).toEqual(['DSS', 'XYZ']);
		expect(toggleDraftProject(['ABC'], 'ABC', scope)).toEqual(['ABC']);
		expect(toggleDraftProject(['XYZ'], 'DSS', scope)).toEqual(['DSS', 'XYZ']);
	});

	it('narrows to the clicked project in site mode when all are selected', () => {
		const site: ProjectScope = { ...scope, source: 'site' };
		expect(toggleDraftProject(['DSS', 'ABC', 'XYZ'], 'ABC', site)).toEqual(['ABC']);
		expect(toggleDraftProject(['ABC'], 'DSS', site)).toEqual(['DSS', 'ABC']);
	});

	it('describes the trigger for all site projects', () => {
		const projects = Array.from({ length: 300 }, (_, i) => `P${i}`);
		const label = triggerLabel({ projects, active: null, source: 'site' });
		expect(label).toEqual({ label: 'All projects', title: 'All projects on the Jira site (300)', markers: [] });
	});
});
