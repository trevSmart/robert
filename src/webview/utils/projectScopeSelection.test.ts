import { describe, it, expect } from 'vitest';
import { commitSelection, resolvedProjects, sameProjectSelection, triggerLabel } from './projectScopeSelection';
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
});
