import { describe, expect, it } from 'vitest';
import { applyProjectLoadMessage, loadProgressRatio, projectLoadCopy, projectsBeingLoaded, readProjectLoadMessage } from './projectLoadNotice';

const empty = { done: 0, total: 0 };

describe('projectLoadCopy', () => {
	it('explains a site scan before any project has arrived', () => {
		expect(projectLoadCopy({ phase: 'site', projects: [], listComplete: false, ...empty })).toEqual({
			title: 'Retrieving projects',
			body: 'Looking up the projects on this Jira site. Their sprints load at the same time.'
		});
	});

	it('counts projects found while the site list is still paging', () => {
		expect(projectLoadCopy({ phase: 'site', projects: [{ key: 'DSS' }, { key: 'ABC' }], listComplete: false, ...empty }).body).toBe('Found 2 projects so far. Their sprints load at the same time.');
	});

	it('counts against the site total once Jira reports it', () => {
		expect(projectLoadCopy({ phase: 'site', projects: [{ key: 'DSS' }, { key: 'ABC' }], listComplete: false, done: 2, total: 40 }).body).toBe('Found 2 of 40 projects.');
	});

	it('names a single project once the list is known', () => {
		expect(projectLoadCopy({ phase: 'data', projects: [{ key: 'DSS', name: 'Digital Self-Service' }], listComplete: true, ...empty })).toEqual({
			title: 'Retrieving project data',
			body: 'Loading sprints from DSS (Digital Self-Service).'
		});
	});

	it('says the load takes longer once many projects are in view', () => {
		const projects = Array.from({ length: 12 }, (_, index) => ({ key: `P${index}` }));
		expect(projectLoadCopy({ phase: 'data', projects, listComplete: true, ...empty }).body).toBe('Loading sprints from 12 projects. This takes longer when many projects are in view.');
	});

	it('stays short for a handful of projects', () => {
		expect(projectLoadCopy({ phase: 'data', projects: [{ key: 'DSS' }, { key: 'ABC' }], listComplete: true, ...empty }).body).toBe('Loading sprints from 2 projects.');
	});

	it('falls back when no project is known yet', () => {
		expect(projectLoadCopy({ phase: 'data', projects: [], listComplete: true, ...empty }).body).toBe('Loading sprints from the connected projects.');
	});
});

describe('readProjectLoadMessage', () => {
	it('keeps a site page and drops entries without a key', () => {
		expect(readProjectLoadMessage({ phase: 'site', listComplete: false, projects: [{ key: 'DSS', name: 'Digital' }, { key: 'DSS', name: 'DSS' }, { name: 'nope' }, null], done: 2, total: 10 })).toEqual({
			phase: 'site',
			listComplete: false,
			projects: [{ key: 'DSS', name: 'Digital' }, { key: 'DSS' }],
			done: 2,
			total: 10
		});
	});

	it('treats a missing or nonsense total as unknown', () => {
		expect(readProjectLoadMessage({ phase: 'data', done: -1, total: Number.NaN }).total).toBe(0);
		expect(readProjectLoadMessage({ phase: 'data' }).done).toBe(0);
	});
});

describe('applyProjectLoadMessage', () => {
	it('keeps the project list when a progress tick omits it', () => {
		expect(applyProjectLoadMessage({ phase: 'data', projects: [{ key: 'DSS' }, { key: 'ABC' }], listComplete: true, done: 0, total: 0 }, { phase: 'data', done: 40, total: 200, listComplete: true })).toEqual({
			phase: 'data',
			projects: [{ key: 'DSS' }, { key: 'ABC' }],
			listComplete: true,
			done: 40,
			total: 200
		});
	});
});

describe('loadProgressRatio', () => {
	it('stays empty until a total is known, and clamps a finished step', () => {
		expect(loadProgressRatio(3, 0)).toBe(0);
		expect(loadProgressRatio(1, 4)).toBe(0.25);
		expect(loadProgressRatio(9, 4)).toBe(1);
	});
});

describe('projectsBeingLoaded', () => {
	it('uses the selected subset and keeps a name only when it differs from the key', () => {
		expect(
			projectsBeingLoaded({
				projects: ['DSS', 'ABC', 'P01'],
				active: ['ABC', 'P01'],
				names: { ABC: 'Accounts', P01: 'P01' }
			})
		).toEqual([{ key: 'ABC', name: 'Accounts' }, { key: 'P01' }]);
	});

	it('uses every project when the selection is all of them', () => {
		expect(projectsBeingLoaded({ projects: ['DSS', 'ABC'], active: null }).map(project => project.key)).toEqual(['DSS', 'ABC']);
	});
});
