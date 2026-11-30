/**
 * The site project list (selector when no project key is configured) is read page by page,
 * bounded by SITE_PROJECTS_MAX, and dropped together with the other Jira caches.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { jiraRequest, setSiteProjects, resetSiteProjects } = vi.hoisted(() => ({
	jiraRequest: vi.fn(),
	setSiteProjects: vi.fn(),
	resetSiteProjects: vi.fn()
}));

vi.mock('../../extension.js', () => ({ jiraData: { projects: [] }, jiraDataMeta: {}, stampJiraData: vi.fn() }));
vi.mock('../../ErrorHandler', () => ({
	ErrorHandler: { getInstance: vi.fn(() => ({ logInfo: vi.fn(), logWarning: vi.fn(), logDebug: vi.fn(), handleError: vi.fn() })) }
}));
vi.mock('./utils', () => ({ validateJiraConfiguration: vi.fn(async () => ({ isValid: true, errors: [] })), clearUtilsCaches: vi.fn() }));
vi.mock('../provider/projectScope', () => ({ getActiveProjects: vi.fn(() => []), projectScopeKey: vi.fn(() => 'scope[]') }));
vi.mock('../provider/siteProjects', () => ({ setSiteProjects, resetSiteProjects, getSiteProjects: vi.fn() }));
vi.mock('./jiraClient', () => ({ getJiraSettings: vi.fn(), jiraRequest, searchIssues: vi.fn(), projectJql: vi.fn(), quoteJql: vi.fn() }));
vi.mock('./jiraCall', () => ({ setJiraBroadcaster: vi.fn(), callJira: (fn: () => unknown) => fn() }));
vi.mock('./CacheService', () => ({
	getIterationsCacheManager: () => ({ clear: vi.fn() }),
	getUserStoriesCacheManager: () => ({ clear: vi.fn() }),
	getProjectsCacheManager: () => ({ clear: vi.fn() }),
	clearAllCaches: vi.fn()
}));
vi.mock('./jiraMetadata', () => ({
	JIRA_FIELDS: {},
	bugTypesJqlList: vi.fn(),
	isBugIssueType: vi.fn(),
	isSubtaskIssueType: vi.fn(),
	resetJiraMetadata: vi.fn(),
	storyPointsOf: vi.fn(),
	subtaskJql: vi.fn(),
	onJiraMetadataChanged: () => () => undefined
}));

describe('site projects', () => {
	beforeEach(() => {
		jiraRequest.mockReset();
		setSiteProjects.mockReset();
		resetSiteProjects.mockReset();
	});

	it('pages until isLast', async () => {
		jiraRequest.mockResolvedValueOnce({ values: [{ key: 'A', name: 'Alpha', id: '1' }], isLast: false }).mockResolvedValueOnce({ values: [{ key: 'B', name: 'Beta', id: '2' }], isLast: true });
		const { getSiteProjectList } = await import('./jiraServices.js');

		const result = await getSiteProjectList();

		expect(result).toEqual([
			{ key: 'A', name: 'Alpha' },
			{ key: 'B', name: 'Beta' }
		]);
		expect(jiraRequest).toHaveBeenCalledTimes(2);
		expect(jiraRequest.mock.calls[1][0]).toContain('startAt=1');
		expect(setSiteProjects).toHaveBeenCalledWith(result);
	});

	it('reports each page with how many projects Jira says exist', async () => {
		jiraRequest.mockResolvedValueOnce({ values: [{ key: 'A', name: 'Alpha' }], isLast: false, total: 2 }).mockResolvedValueOnce({ values: [{ key: 'B', name: 'Beta' }], isLast: true, total: 2 });
		const pages: Array<{ keys: string[]; total: number }> = [];
		const { getSiteProjectList } = await import('./jiraServices.js');

		await getSiteProjectList((found, total) => pages.push({ keys: found.map(project => project.key), total }));

		expect(pages).toEqual([
			{ keys: ['A'], total: 2 },
			{ keys: ['A', 'B'], total: 2 }
		]);
	});

	it('pages the site once when a second caller joins, and still reports the final list', async () => {
		let release: (value: unknown) => void = () => undefined;
		jiraRequest.mockImplementation(
			() =>
				new Promise(resolve => {
					release = resolve;
				})
		);
		const pages: string[][] = [];
		const { getSiteProjectList } = await import('./jiraServices.js');

		const first = getSiteProjectList();
		const second = getSiteProjectList(found => pages.push(found.map(project => project.key)));
		await vi.waitFor(() => expect(jiraRequest).toHaveBeenCalledTimes(1));
		release({ values: [{ key: 'A', name: 'Alpha' }], isLast: true });

		await expect(Promise.all([first, second])).resolves.toEqual([[{ key: 'A', name: 'Alpha' }], [{ key: 'A', name: 'Alpha' }]]);
		expect(jiraRequest).toHaveBeenCalledTimes(1);
		expect(pages).toEqual([['A']]);
	});

	it('stops at SITE_PROJECTS_MAX', async () => {
		jiraRequest.mockImplementation(async (path: string) => {
			const start = Number(/startAt=(\d+)/.exec(path)![1]);
			return { values: Array.from({ length: 100 }, (_, i) => ({ key: `K${start + i}`, name: `N${start + i}` })), isLast: false };
		});
		const { getSiteProjectList, SITE_PROJECTS_MAX } = await import('./jiraServices.js');

		const result = await getSiteProjectList();

		expect(SITE_PROJECTS_MAX).toBe(1000);
		expect(jiraRequest).toHaveBeenCalledTimes(10);
		expect(result).toHaveLength(1000);
	});

	it('clearAllJiraCaches resets the site list', async () => {
		const { clearAllJiraCaches } = await import('./jiraServices.js');
		clearAllJiraCaches();
		expect(resetSiteProjects).toHaveBeenCalled();
	});
});
