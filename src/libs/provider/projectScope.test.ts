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
import { resetSiteProjects, setSiteProjects } from './siteProjects';
import {
	getActiveProjects,
	getActiveSelection,
	getConfiguredProjects,
	getProjectScopeState,
	getSelectableProjects,
	hasPendingSiteSelection,
	initProjectScope,
	normalizeProjectSelection,
	parseProjectList,
	projectScopeKey,
	reconcileSiteSelection,
	resetProjectScopeForTests,
	sameProjectSelection,
	setActiveProjects,
	setProjectPresentation
} from './projectScope';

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
		expect(getProjectScopeState()).toEqual({ source: 'configured', projects: ['DSS', 'ABC'], active: null, colors: { DSS: 0, ABC: 1 }, customColors: {}, names: {} });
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
		expect(state).toEqual({ source: 'configured', projects: ['ABC', 'DSS'], active: null, colors: { DSS: 0, ABC: 1 }, customColors: { ABC: '#112233' }, names: {} });
		expect(getActiveProjects()).toEqual(['DSS', 'ABC']);
		expect(projectScopeKey()).toBe('scope[DSS|ABC]');
	});
});

describe('site projects (no project configured)', () => {
	const site = [
		{ key: 'DSS', name: 'Data' },
		{ key: 'ABC', name: 'Alpha' },
		{ key: 'XYZ', name: 'Xylo' }
	];

	beforeEach(() => {
		resetProjectScopeForTests();
		resetProjectColorsForTests();
		resetProjectPresentationForTests();
		resetSiteProjects();
		settings.values = { provider: 'jira', jiraProjectKey: '', jiraBaseUrl: 'https://a.atlassian.net', jiraEmail: 'me@example.com' };
	});

	it('site list not loaded', () => {
		initProjectScope(memento());
		expect(getProjectScopeState()).toEqual({ source: 'site', projects: [], active: null, colors: {}, customColors: {}, names: {} });
		expect(getActiveProjects()).toEqual([]);
		expect(getSelectableProjects()).toEqual({ source: 'site', projects: null });
	});

	it('lists the site projects', () => {
		initProjectScope(memento());
		setSiteProjects(site);
		const state = getProjectScopeState();
		expect(state.projects).toEqual(['DSS', 'ABC', 'XYZ']);
		expect(state.names.DSS).toBe('Data');
		expect(state.colors).toEqual({});
		expect(getActiveProjects()).toEqual([]);
	});

	it('narrows to a subset', async () => {
		const storage = memento();
		initProjectScope(storage);
		setSiteProjects(site);
		await setActiveProjects(['ABC']);
		expect(getActiveProjects()).toEqual(['ABC']);
		expect(projectScopeKey()).toBe('scope[ABC]');
		expect(storage.update).toHaveBeenCalledWith('robert.activeSiteProjects', ['ABC']);
		expect(storage.update).not.toHaveBeenCalledWith('robert.activeProject', expect.anything());
	});

	it('all site projects stay unlisted', async () => {
		initProjectScope(memento());
		setSiteProjects(site);
		const state = await setActiveProjects(['DSS', 'ABC', 'XYZ']);
		expect(state.active).toBeNull();
		expect(getActiveProjects()).toEqual([]);
	});

	it('counts a stored site selection as all until the list arrives, then prunes and saves it', async () => {
		const storage = memento({ 'robert.activeSiteProjects': ['ABC', 'GONE'] });
		initProjectScope(storage);
		expect(hasPendingSiteSelection()).toBe(true);
		expect(getActiveProjects()).toEqual([]);
		expect(getProjectScopeState().active).toBeNull();
		setSiteProjects([site[0], site[1]]);
		await reconcileSiteSelection();
		expect(hasPendingSiteSelection()).toBe(false);
		expect(getActiveProjects()).toEqual(['ABC']);
		expect(storage.update).toHaveBeenCalledWith('robert.activeSiteProjects', ['ABC']);
	});

	it('saves all when no stored site project is left', async () => {
		const storage = memento({ 'robert.activeSiteProjects': ['GONE'] });
		initProjectScope(storage);
		setSiteProjects(site);
		await reconcileSiteSelection();
		expect(storage.update).toHaveBeenCalledWith('robert.activeSiteProjects', null);
		expect(getProjectScopeState().active).toBeNull();
	});

	it('does not rewrite a site selection that is still valid', async () => {
		const storage = memento({ 'robert.activeSiteProjects': ['XYZ', 'ABC'] });
		initProjectScope(storage);
		setSiteProjects(site);
		await reconcileSiteSelection();
		expect(storage.update).not.toHaveBeenCalled();
		expect(getActiveProjects()).toEqual(['ABC', 'XYZ']);
	});

	it('has no pending site selection without a stored one or with configured projects', () => {
		initProjectScope(memento());
		expect(hasPendingSiteSelection()).toBe(false);
		settings.values.jiraProjectKey = 'DSS';
		initProjectScope(memento({ 'robert.activeSiteProjects': ['ABC'] }));
		expect(hasPendingSiteSelection()).toBe(false);
	});

	it('does not reuse the configured selection', () => {
		initProjectScope(memento({ 'robert.activeProject': ['DSS'] }));
		setSiteProjects([site[0], site[1]]);
		expect(getProjectScopeState().active).toBeNull();
	});

	it('configured selection survives a trip through site mode', async () => {
		settings.values.jiraProjectKey = 'DSS, ABC';
		initProjectScope(memento());
		await setActiveProjects(['DSS']);
		settings.values.jiraProjectKey = '';
		setSiteProjects(site);
		expect(getProjectScopeState().active).toBeNull();
		settings.values.jiraProjectKey = 'DSS, ABC';
		expect(getActiveProjects()).toEqual(['DSS']);
	});

	it('ignores presentation in site mode', async () => {
		const presentation = memento();
		initProjectScope(memento());
		initProjectPresentation(presentation);
		setSiteProjects(site);
		const state = await setProjectPresentation(['ABC'], { ABC: '#ff0000' });
		expect(presentation.update).not.toHaveBeenCalled();
		expect(state.customColors).toEqual({});
	});

	it('rally without projects', () => {
		settings.values.provider = 'rally';
		settings.values.rallyProjectName = '';
		initProjectScope(memento());
		const state = getProjectScopeState();
		expect(state.source).toBe('configured');
		expect(state.projects).toEqual([]);
		expect(getSelectableProjects()).toEqual({ source: 'configured', projects: [] });
	});
});
