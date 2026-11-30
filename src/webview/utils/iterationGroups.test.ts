import { describe, it, expect } from 'vitest';
import { groupIterationsByProject, iterationProjects, iterationsSpanSeveralProjects } from './iterationGroups';

describe('iterationProjects', () => {
	it('prefers the Jira projects list, sorted and de-duplicated', () => {
		expect(iterationProjects({ project: 'DSS', projects: ['DSS', 'ABC', 'DSS'] })).toEqual(['ABC', 'DSS']);
	});

	it('falls back to the single project, or none', () => {
		expect(iterationProjects({ project: 'Team A' })).toEqual(['Team A']);
		expect(iterationProjects({ project: null, projects: [] })).toEqual([]);
	});
});

describe('groupIterationsByProject', () => {
	it('groups sprints by project in order of first appearance', () => {
		const sprints = [
			{ name: 'S35', project: 'IBM_CC' },
			{ name: 'S94', project: 'IBM_HDT' },
			{ name: 'S38', project: 'IBM_CC' },
			{ name: 'S95', project: 'IBM_HDT' },
			{ name: 'S12', project: null }
		];
		const groups = groupIterationsByProject(sprints);
		expect(groups.map(group => group.key)).toEqual(['IBM_CC', 'IBM_HDT', '']);
		expect(groups[0].iterations.map(sprint => sprint.name)).toEqual(['S35', 'S38']);
		expect(groups[1].iterations.map(sprint => sprint.name)).toEqual(['S94', 'S95']);
	});

	it('keeps a sprint shared by several projects in one group', () => {
		const groups = groupIterationsByProject([
			{ name: 'S23', project: 'DSS', projects: ['DSS', 'ABC'] },
			{ name: 'S24', project: 'ABC', projects: ['ABC', 'DSS'] },
			{ name: 'S22', project: 'DSS', projects: ['DSS'] }
		]);
		expect(groups.map(group => group.projects)).toEqual([['ABC', 'DSS'], ['DSS']]);
		expect(groups[0].iterations.map(sprint => sprint.name)).toEqual(['S23', 'S24']);
	});
});

describe('iterationsSpanSeveralProjects', () => {
	it('is false for one project or none', () => {
		expect(iterationsSpanSeveralProjects([])).toBe(false);
		expect(iterationsSpanSeveralProjects([{ project: 'DSS' }, { project: 'DSS', projects: ['DSS'] }, { project: null }])).toBe(false);
	});

	it('is true when the sprints belong to different projects', () => {
		expect(iterationsSpanSeveralProjects([{ project: 'IBM_CC' }, { project: 'IBM_HDT' }])).toBe(true);
		expect(iterationsSpanSeveralProjects([{ project: 'DSS', projects: ['DSS', 'ABC'] }])).toBe(true);
	});
});
