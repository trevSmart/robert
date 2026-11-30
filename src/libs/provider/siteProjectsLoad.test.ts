/**
 * loadSiteProjectsIfNeeded only loads for Jira without configured projects, and a failed load
 * is logged as a warning instead of breaking the data load.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getSiteProjectList, logWarning, state, stubModule, serviceNames } = vi.hoisted(() => ({
	stubModule: (names: string[], extra: Record<string, unknown> = {}) => ({ ...Object.fromEntries(names.map(name => [name, vi.fn()])), ...extra }),
	serviceNames: [
		'clearAllJiraCaches',
		'clearAllRallyCaches',
		'fetchJiraImageAsBase64',
		'fetchRallyImageAsBase64',
		'getAllTeamMembersProgress',
		'getAttachments',
		'getCurrentUser',
		'getDefectByObjectId',
		'getDefects',
		'getIterations',
		'getMemberHoursHistory',
		'getProjects',
		'getRecentTeamMembers',
		'getSiteProjectList',
		'getTaskWithParent',
		'getTasks',
		'getTestCaseWithParent',
		'getUserSprintProgress',
		'getUserStories',
		'getUserStoryByObjectId',
		'getUserStoryDefects',
		'getUserStoryDiscussions',
		'getUserStoryRevisions',
		'getUserStoryRevisionsCount',
		'getUserStoryTests',
		'getUsers',
		'globalSearch',
		'resolveIssueKey',
		'updateUserStoryEstimatedHours'
	],
	getSiteProjectList: vi.fn(),
	logWarning: vi.fn(),
	state: { provider: 'jira', configured: [] as string[], loaded: null as unknown[] | null }
}));

// The facade picks functions off both service modules at import time: every name it uses is a stub.
vi.mock('../jira/jiraServices', () => stubModule(serviceNames, { getSiteProjectList }));
vi.mock('../rally/rallyServices', () => stubModule(serviceNames));
vi.mock('../jira/jiraIssueFields', () => ({ getIssueFields: vi.fn() }));
vi.mock('../rally/rallyIssueFields', () => ({ getIssueFields: vi.fn() }));
vi.mock('../jira/jiraCall', () => ({ setJiraBroadcaster: vi.fn() }));
vi.mock('../rally/rallyCall', () => ({ setRallyBroadcaster: vi.fn() }));
vi.mock('../jira/utils', () => ({ validateJiraConfiguration: vi.fn() }));
vi.mock('../jira/jiraMetadata', () => ({ ensureJiraMetadata: vi.fn() }));
vi.mock('../rally/utils', () => ({ validateRallyConfiguration: vi.fn() }));
vi.mock('../../SettingsManager', () => ({ SettingsManager: { getInstance: () => ({ getSetting: () => state.provider }) } }));
vi.mock('../../ErrorHandler', () => ({ ErrorHandler: { getInstance: () => ({ logWarning }) } }));
vi.mock('../../extension.js', () => ({ jiraData: {}, jiraDataMeta: {}, rallyData: {}, rallyDataMeta: {} }));
vi.mock('./projectScope', () => ({ getConfiguredProjects: () => state.configured }));
vi.mock('./siteProjects', () => ({ getSiteProjects: () => state.loaded }));

describe('loadSiteProjectsIfNeeded', () => {
	beforeEach(() => {
		getSiteProjectList.mockReset();
		logWarning.mockReset();
		state.provider = 'jira';
		state.configured = [];
		state.loaded = null;
	});

	it('loads the site projects for Jira without configured projects', async () => {
		getSiteProjectList.mockResolvedValue([]);
		const { loadSiteProjectsIfNeeded } = await import('./index.js');
		await loadSiteProjectsIfNeeded();
		expect(getSiteProjectList).toHaveBeenCalledTimes(1);
	});

	it('forwards a page callback to the site list', async () => {
		getSiteProjectList.mockResolvedValue([]);
		const onPage = vi.fn();
		const { loadSiteProjectsIfNeeded } = await import('./index.js');
		await loadSiteProjectsIfNeeded(onPage);
		expect(getSiteProjectList).toHaveBeenCalledWith(onPage);
	});

	it('resolves and logs a warning when the load fails', async () => {
		getSiteProjectList.mockRejectedValue(new Error('boom'));
		const { loadSiteProjectsIfNeeded } = await import('./index.js');
		await expect(loadSiteProjectsIfNeeded()).resolves.toBeUndefined();
		expect(logWarning).toHaveBeenCalledTimes(1);
	});

	it('does nothing for Rally', async () => {
		state.provider = 'rally';
		const { loadSiteProjectsIfNeeded } = await import('./index.js');
		await loadSiteProjectsIfNeeded();
		expect(getSiteProjectList).not.toHaveBeenCalled();
	});

	it('does nothing with configured projects or an already loaded list', async () => {
		const { loadSiteProjectsIfNeeded } = await import('./index.js');
		state.configured = ['DSS'];
		await loadSiteProjectsIfNeeded();
		state.configured = [];
		state.loaded = [];
		await loadSiteProjectsIfNeeded();
		expect(getSiteProjectList).not.toHaveBeenCalled();
	});
});
