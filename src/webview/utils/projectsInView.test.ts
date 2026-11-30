import { describe, expect, it } from 'vitest';
import { needsProjectColumn, projectWorthShowing, soleProjectOf } from './projectsInView';

describe('projectsInView', () => {
	it('finds the only project in view', () => {
		expect(soleProjectOf({ projects: ['DSS'], active: null })).toBe('DSS');
		expect(soleProjectOf({ projects: ['DSS', 'ABC'], active: ['ABC'] })).toBe('ABC');
		expect(soleProjectOf({ projects: ['DSS', 'ABC'], active: null })).toBeNull();
		expect(soleProjectOf({ projects: ['DSS', 'ABC'], active: ['DSS', 'ABC'] })).toBeNull();
		// No project configured: Jira queries the whole site.
		expect(soleProjectOf({ projects: [], active: null })).toBeNull();
	});

	it('names a project only when it says something', () => {
		expect(projectWorthShowing('DSS', 'DSS')).toBe(false);
		expect(projectWorthShowing('ABC', 'DSS')).toBe(true);
		expect(projectWorthShowing('DSS', null)).toBe(true);
		expect(projectWorthShowing(null, null)).toBe(false);
	});

	it('keeps the project column for several projects or a row of another one', () => {
		expect(needsProjectColumn(['DSS', 'DSS'], null)).toBe(true);
		expect(needsProjectColumn(['DSS', null, 'DSS'], 'DSS')).toBe(false);
		expect(needsProjectColumn(['DSS', 'ABC'], 'DSS')).toBe(true);
		expect(needsProjectColumn([['DSS', 'PLATFORM'], ['DSS']], 'DSS')).toBe(false);
		expect(needsProjectColumn([['ABC', 'PLATFORM']], 'DSS')).toBe(true);
	});
});
