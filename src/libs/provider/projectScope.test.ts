import { describe, it, expect, vi, beforeEach } from 'vitest';

const settings = vi.hoisted(() => ({ values: {} as Record<string, string> }));

vi.mock('../../SettingsManager', () => ({
	SettingsManager: {
		getInstance: vi.fn(() => ({ getSetting: (key: string) => settings.values[key] ?? '' }))
	}
}));
vi.mock('../../ErrorHandler', () => ({
	ErrorHandler: { getInstance: vi.fn(() => ({ logInfo: vi.fn(), logDebug: vi.fn(), logWarning: vi.fn() })) }
}));

import { resetProjectColorsForTests } from './projectColors';
import { initProjectPresentation, resetProjectPresentationForTests } from './projectPresentation';
import { getActiveProjects, getActiveSelection, getConfiguredProjects, getProjectScopeState, initProjectScope, normalizeProjectSelection, parseProjectList, projectScopeKey, resetProjectScopeForTests, sameProjectSelection, setActiveProjects, setProjectPresentation } from './projectScope';

function memento(initial: Record<string, unknown> = {}) {
	const store = { ...initial };
	return {
		store,
		get: <T>(key: string) => store[key] as T | undefined,
		update: vi.fn(async (key: string, value: unknown) => {
			store[key] = value;
		})
	};
}

describe('parseProjectList', () => {
	it('splits, trims and drops empty and duplicate entries', () => {
		expect(parseProjectList(' DSS, ABC ,,DSS, ')).toEqual(['DSS', 'ABC']);
	});

	it('returns an empty list for empty values', () => {
		expect(parseProjectList('')).toEqual([]);
		expect(parseProjectList(undefined)).toEqual([]);
		expect(parseProjectList(' , ')).toEqual([]);
	});

	it('keeps a single project as before', () => {
		expect(parseProjectList('DSS')).toEqual(['DSS']);
	});
});

describe('normalizeProjectSelection', () => {
	const configured = ['DSS', 'ABC', 'XYZ'];

	it('returns null when every configured project is picked', () => {
		expect(normalizeProjectSelection(configured, ['XYZ', 'ABC', 'DSS'])).toBeNull();
	});

	it('returns the subset in setting order', () => {
		expect(normalizeProjectSelection(configured, ['XYZ', 'DSS'])).toEqual(['DSS', 'XYZ']);
	});

	it('falls back to all when nothing valid remains', () => {
		expect(normalizeProjectSelection(configured, ['OLD'])).toBeNull();
	});
});

describe('project scope', () => {
	beforeEach(() => {
		resetProjectScopeForTests();
		resetProjectColorsForTests();
		resetProjectPresentationForTests();
		settings.values = { provider: 'jira', jiraProjectKey: 'DSS, ABC', rallyProjectName: 'Team A, Team B' };
	});

	it('reads the projects of the active provider', () => {
		expect(getConfiguredProjects()).toEqual(['DSS', 'ABC']);
		settings.values.provider = 'rally';
		expect(getConfiguredProjects()).toEqual(['Team A', 'Team B']);
	});

	it('queries every configured project when none is selected', () => {
		initProjectScope(memento());
		expect(getActiveSelection()).toBeNull();
		expect(getActiveProjects()).toEqual(['DSS', 'ABC']);
	});

	it('narrows to one project and persists a single-element list', async () => {
		const storage = memento();
		initProjectScope(storage);
		const state = await setActiveProjects(['ABC']);
		expect(state.active).toEqual(['ABC']);
		expect(getActiveProjects()).toEqual(['ABC']);
		expect(storage.store['robert.activeProject']).toEqual(['ABC']);
	});

	it('narrows to several projects and keeps setting order in queries', async () => {
		initProjectScope(memento());
		await setActiveProjects(['ABC', 'DSS']);
		expect(getActiveProjects()).toEqual(['DSS', 'ABC']);
		expect(projectScopeKey()).toBe('scope[DSS|ABC]');
	});

	it('restores a legacy single-project string', () => {
		initProjectScope(memento({ 'robert.activeProject': 'DSS' }));
		expect(getActiveSelection()).toEqual(['DSS']);
		expect(getActiveProjects()).toEqual(['DSS']);
	});

	it('restores a stored list', () => {
		settings.values.jiraProjectKey = 'DSS, ABC, XYZ';
		initProjectScope(memento({ 'robert.activeProject': ['XYZ', 'DSS'] }));
		expect(getActiveSelection()).toEqual(['DSS', 'XYZ']);
	});

	it('falls back to all projects when the selection is no longer configured', () => {
		initProjectScope(memento({ 'robert.activeProject': 'OLD' }));
		expect(getActiveSelection()).toBeNull();
		expect(getActiveProjects()).toEqual(['DSS', 'ABC']);
	});

	it('ignores selecting projects that are not configured', async () => {
		initProjectScope(memento());
		expect((await setActiveProjects(['OLD'])).active).toBeNull();
	});

	it('normalizes selecting every project to null', async () => {
		const storage = memento();
		initProjectScope(storage);
		await setActiveProjects(['DSS', 'ABC']);
		expect(getActiveSelection()).toBeNull();
		expect(storage.store['robert.activeProject']).toBeNull();
	});

	it('changes the cache key with the scope', async () => {
		initProjectScope(memento());
		const all = projectScopeKey();
		await setActiveProjects(['DSS']);
		expect(projectScopeKey()).not.toBe(all);
		await setActiveProjects(null);
		expect(projectScopeKey()).toBe(all);
	});

	it('reports the state for the webview', () => {
		initProjectScope(memento());
		expect(getProjectScopeState()).toEqual({ projects: ['DSS', 'ABC'], active: null, colors: { DSS: 0, ABC: 1 }, customColors: {} });
	});

	it('compares selections by the projects queried, ignoring order', () => {
		const configured = ['DSS', 'ABC'];
		expect(sameProjectSelection(null, ['DSS', 'ABC'], configured)).toBe(true);
		expect(sameProjectSelection(['ABC', 'DSS'], ['DSS', 'ABC'], configured)).toBe(true);
		expect(sameProjectSelection(['ABC'], ['ABC'], configured)).toBe(true);
		expect(sameProjectSelection(['ABC'], ['DSS'], configured)).toBe(false);
	});

	it('does not query names left behind by a configuration or provider change', async () => {
		settings.values.jiraProjectKey = 'DSS, ABC, XYZ';
		initProjectScope(memento());
		await setActiveProjects(['DSS', 'ABC']);
		settings.values.jiraProjectKey = 'ABC, XYZ';
		expect(getActiveSelection()).toEqual(['ABC']);
		expect(getActiveProjects()).toEqual(['ABC']);
		expect(getProjectScopeState().active).toEqual(['ABC']);

		settings.values.jiraProjectKey = 'XYZ';
		expect(getActiveSelection()).toBeNull();
		expect(getActiveProjects()).toEqual(['XYZ']);

		settings.values.provider = 'rally';
		expect(getActiveProjects()).toEqual(['Team A', 'Team B']);
		expect(getProjectScopeState().active).toBeNull();

		settings.values.provider = 'jira';
		settings.values.jiraProjectKey = 'DSS, ABC, XYZ';
		expect(getActiveSelection()).toEqual(['DSS', 'ABC']);
		expect(getActiveProjects()).toEqual(['DSS', 'ABC']);
	});

	it('reorders the selector and reports a custom colour without changing the automatic one', async () => {
		initProjectScope(memento());
		initProjectPresentation(memento());
		const state = await setProjectPresentation(['ABC', 'DSS'], { ABC: '#112233' });
		expect(state).toEqual({ projects: ['ABC', 'DSS'], active: null, colors: { DSS: 0, ABC: 1 }, customColors: { ABC: '#112233' } });
		expect(getActiveProjects()).toEqual(['DSS', 'ABC']);
		expect(projectScopeKey()).toBe('scope[DSS|ABC]');
	});
});
