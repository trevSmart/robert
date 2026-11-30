/**
 * Simulated extension host for the browser preview.
 *
 * Inside VS Code (or the standalone app) the webview talks to the host through
 * `acquireVsCodeApi().postMessage(...)` and receives replies as `message` events. Here the API is
 * replaced by this module: each request is answered from the sample data in `fixtures.ts`, after
 * a short delay so loading states still show. Requests it doesn't know are logged and ignored.
 *
 * Preview only: never imported by the extension or the standalone app.
 */
import { CURRENT_USER, DEFECTS, discussionsOf, FAVORITES, ITERATIONS, PEOPLE, PROJECTS, RECENTLY_VIEWED, revisionsOf, searchItems, tasksOf, testCasesOf, USER_STORIES } from './fixtures';
import type { UserStory } from '../../types/rally';
import { applySettingsWrite, settingsState } from './mockSettings';

type Message = Record<string, unknown> & { command?: string };

const REPLY_DELAY_MS = 180;

const params = new URLSearchParams(window.location.search);

/**
 * `?projectScope=site` previews Jira with no project configured: the selector lists every project
 * of the site (the sample ones plus generated `P01`, `P02`...), with names and no stored colours.
 */
const SITE_MODE = params.get('projectScope') === 'site';
const SITE_PROJECT_COUNT = 40;
const SITE_AREAS = ['Billing', 'Mobile app', 'Data warehouse', 'Customer portal', 'Identity', 'Payments', 'Search', 'Notifications', 'Reporting', 'Onboarding', 'Infrastructure', 'Support desk'];
const SITE_NAMES: Record<string, string> = { DSS: 'Digital Self-Service', ABC: 'Accounts and Billing Core', PLATFORM: 'Platform' };
for (let index = 1; index <= SITE_PROJECT_COUNT - PROJECTS.length; index += 1) {
	const area = SITE_AREAS[(index - 1) % SITE_AREAS.length];
	const wave = Math.floor((index - 1) / SITE_AREAS.length);
	SITE_NAMES[`P${String(index).padStart(2, '0')}`] = wave ? `${area} (team ${wave + 1})` : area;
}
const SITE_PROJECTS = Object.keys(SITE_NAMES);

/** `?projects=DSS` (comma-separated) previews a workspace configured with fewer projects. */
const requestedProjects = (params.get('projects') ?? '')
	.split(',')
	.map(project => project.trim())
	.filter(project => PROJECTS.includes(project));
const CONFIGURED_PROJECTS = SITE_MODE ? [] : requestedProjects.length ? requestedProjects : PROJECTS;
/** Projects the selector offers: the configured ones, or every site project in site mode. */
const SCOPE_PROJECTS = SITE_MODE ? SITE_PROJECTS : CONFIGURED_PROJECTS;

let activeProjects: string[] | null = null;
let projectOrder = [...CONFIGURED_PROJECTS];
let customColors: Record<string, string> = {};
let savedState: unknown;
const recentlyViewed = [...RECENTLY_VIEWED];
const favorites = [...FAVORITES];

function reply(message: Record<string, unknown>, delay = REPLY_DELAY_MS): void {
	setTimeout(() => window.postMessage(message, '*'), delay);
}

function activeProjectList(): string[] {
	return activeProjects ?? SCOPE_PROJECTS;
}

function projectScope() {
	if (SITE_MODE) {
		return { source: 'site' as const, projects: SITE_PROJECTS, active: activeProjects, names: { ...SITE_NAMES }, colors: {}, customColors: {} };
	}
	const projects = [...projectOrder.filter(project => CONFIGURED_PROJECTS.includes(project)), ...CONFIGURED_PROJECTS.filter(project => !projectOrder.includes(project))];
	return { projects, active: activeProjects, colors: Object.fromEntries(CONFIGURED_PROJECTS.map(project => [project, PROJECTS.indexOf(project)])), customColors: { ...customColors } };
}

/** Projects the loading view should name for the scope currently in the preview. */
function loadingProjects(): Array<{ key: string; name?: string }> {
	const scope = projectScope();
	const names = 'names' in scope ? scope.names : undefined;
	return (scope.active ?? scope.projects).map(key => {
		const name = names?.[key];
		return name && name !== key ? { key, name } : { key };
	});
}

function inScope(project: string | null | undefined): boolean {
	if (!project) return true;
	return activeProjectList().includes(project);
}

function storyIterationRef(story: UserStory): string | undefined {
	return (story.iteration as { _ref?: string } | null)?._ref;
}

function scopedStories(): UserStory[] {
	return USER_STORIES.filter(story => inScope(story.project));
}

function iterations() {
	const scope = new Set(activeProjectList());
	return ITERATIONS.filter(iteration => iteration.projects.some(project => scope.has(project)));
}

function teamMembers(iterationId: unknown) {
	const sprint = ITERATIONS.find(iteration => iteration.objectId === String(iterationId ?? '')) ?? ITERATIONS.find(iteration => iteration.state === 'Active');
	const stories = scopedStories().filter(story => sprint && storyIterationRef(story) === sprint._ref);
	return PEOPLE.map(name => {
		const own = stories.filter(story => story.owner === name);
		const totalHours = own.reduce((sum, story) => sum + story.taskEstimateTotal, 0);
		const completedHours = own.reduce((sum, story) => sum + (story.taskEstimateTotal - story.toDo), 0);
		return {
			name,
			progress: { completedHours, totalHours, percentage: totalHours ? Math.round((completedHours / totalHours) * 100) : 0, source: 'preview', userStoriesCount: own.length }
		};
	});
}

function memberInfo(name: string) {
	const handle = name
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/\s+/g, '.');
	return { userName: handle ? `${handle}@example.com` : null, emailAddress: handle ? `${handle}@example.org` : null };
}

/** Like the host: the member's assigned hours in each sprint that has ended, oldest first. */
function memberHoursHistory(name: string) {
	const today = new Date();
	today.setHours(23, 59, 59, 999);
	return [...ITERATIONS]
		.filter(iteration => new Date(iteration.endDate) <= today)
		.sort((a, b) => new Date(a.endDate).getTime() - new Date(b.endDate).getTime())
		.map(iteration => {
			const stories = USER_STORIES.filter(story => storyIterationRef(story) === iteration._ref);
			const own = stories.filter(story => story.owner === name);
			return {
				iterationName: iteration.name,
				totalHours: own.reduce((sum, story) => sum + story.taskEstimateTotal, 0),
				completedHours: own.filter(story => story.scheduleState === 'Completed' || story.scheduleState === 'Accepted').reduce((sum, story) => sum + story.taskEstimateTotal, 0),
				sprintTotalHours: stories.reduce((sum, story) => sum + story.taskEstimateTotal, 0),
				userStoriesCount: own.length
			};
		});
}

function velocity() {
	return [...iterations()]
		.filter(iteration => iteration.state !== 'Future')
		.reverse()
		.map(iteration => {
			const stories = scopedStories().filter(story => storyIterationRef(story) === iteration._ref);
			return {
				sprintName: iteration.name,
				points: stories.reduce((sum, story) => sum + story.taskEstimateTotal, 0),
				completedStories: stories.filter(story => story.scheduleState === 'Completed').length
			};
		});
}

function handle(message: Message): void {
	const command = message.command;
	switch (command) {
		case 'webviewReady':
			reply({ command: 'devModeInit', devMode: true, debugMode: false }, 0);
			return;
		case 'getState':
			if (savedState) reply({ command: 'restoreState', state: savedState }, 0);
			return;
		case 'saveState':
			savedState = message.state;
			return;
		case 'getViewActions':
			reply({ command: 'viewActions', actions: ['settings'] }, 0);
			return;
		case 'getProjectScope':
			reply({ command: 'projectScopeChanged', ...projectScope() }, 0);
			return;
		case 'setActiveProject': {
			if (Array.isArray(message.projects)) {
				const picked = message.projects.filter((project): project is string => typeof project === 'string' && SCOPE_PROJECTS.includes(project));
				activeProjects = !picked.length || picked.length >= SCOPE_PROJECTS.length ? null : SCOPE_PROJECTS.filter(project => picked.includes(project));
			} else if (typeof message.project === 'string' && SCOPE_PROJECTS.includes(message.project)) {
				activeProjects = [message.project];
			} else {
				activeProjects = null;
			}
			reply({ command: 'projectScopeChanged', ...projectScope() }, 60);
			return;
		}
		case 'setProjectPresentation': {
			if (Array.isArray(message.order)) {
				const order = message.order.filter((project): project is string => typeof project === 'string' && CONFIGURED_PROJECTS.includes(project));
				projectOrder = [...order, ...CONFIGURED_PROJECTS.filter(project => !order.includes(project))];
			}
			if (message.customColors && typeof message.customColors === 'object') {
				customColors = {};
				for (const [project, color] of Object.entries(message.customColors as Record<string, unknown>)) {
					if (typeof color === 'string' && CONFIGURED_PROJECTS.includes(project)) customColors[project] = color;
				}
			}
			reply({ command: 'projectScopeChanged', ...projectScope() }, 60);
			return;
		}
		case 'loadIterations': {
			const connection = new URLSearchParams(window.location.search).get('providerConnection');
			if (connection === 'unconfigured') {
				reply({ command: 'iterationsError', error: 'Please configure Jira settings first. Go to Settings and configure your Jira email, API token, base URL and project key.', needsConfiguration: true, providerUnavailable: true, configured: false, provider: 'jira', connectionError: null });
				return;
			}
			if (connection === 'error') {
				reply({
					command: 'iterationsError',
					error: 'Invalid Jira email/API token or insufficient permissions',
					needsConfiguration: false,
					providerUnavailable: true,
					configured: true,
					provider: 'jira',
					connectionError: 'Invalid Jira email/API token or insufficient permissions'
				});
				return;
			}
			const slow = params.get('projectLoad') === 'slow';
			if (slow && SITE_MODE) {
				const all = SITE_PROJECTS.map(key => ({ key, name: SITE_NAMES[key] }));
				reply({ command: 'projectDataLoading', phase: 'site', projects: [], listComplete: false, done: 0, total: 0 }, 0);
				reply({ command: 'projectDataLoading', phase: 'site', projects: all.slice(0, 12), listComplete: false, done: 12, total: all.length }, 700);
				reply({ command: 'projectDataLoading', phase: 'data', projects: all, listComplete: true, projectScope: projectScope(), done: 80, total: 400 }, 1400);
				reply({ command: 'projectDataLoading', phase: 'data', done: 240, total: 400, listComplete: true }, 2200);
				reply({ command: 'iterationsLoaded', iterations: iterations(), currentUser: CURRENT_USER, holidays: [], collaborationEnabled: false, provider: 'jira', projectScope: projectScope(), devMode: true, debugMode: false }, 3200);
				return;
			}
			const loading = loadingProjects();
			reply({ command: 'projectDataLoading', phase: 'data', projects: loading, listComplete: true, projectScope: projectScope(), done: 0, total: Math.max(loading.length, 1) }, 0);
			reply({ command: 'iterationsLoaded', iterations: iterations(), currentUser: CURRENT_USER, holidays: [], collaborationEnabled: false, provider: 'jira', projectScope: projectScope(), devMode: true, debugMode: false }, slow ? 2800 : REPLY_DELAY_MS);
			return;
		}
		case 'getJiraCurrentUser':
			reply({ command: 'jiraCurrentUser', user: CURRENT_USER });
			return;
		case 'loadHolidaysForYear':
			reply({ command: 'holidaysLoaded', holidays: [], year: message.year, country: message.country });
			return;
		case 'loadUserStories': {
			const filter = message.portfolioFilter as { project?: string; sprint?: string } | undefined;
			let stories = scopedStories();
			if (typeof message.iteration === 'string') stories = stories.filter(story => storyIterationRef(story) === message.iteration);
			if (filter?.project) stories = stories.filter(story => story.project === filter.project);
			if (filter?.sprint) stories = stories.filter(story => storyIterationRef(story) === filter.sprint);
			reply({ command: 'userStoriesLoaded', userStories: stories, hasMore: false, offset: Number(message.offset ?? 0), totalCount: stories.length, iteration: message.iteration ?? null, portfolioFilter: filter ?? null });
			return;
		}
		case 'loadDefects': {
			const defects = DEFECTS.filter(defect => inScope(defect.project));
			reply({ command: 'defectsLoaded', defects, hasMore: false, offset: 0, totalCount: defects.length });
			return;
		}
		case 'loadTasks': {
			const story = USER_STORIES.find(candidate => candidate.objectId === message.userStoryId);
			reply({ command: 'tasksLoaded', tasks: story ? tasksOf(story) : [], userStoryId: message.userStoryId });
			return;
		}
		case 'loadUserStoryTests': {
			const story = USER_STORIES.find(candidate => candidate.objectId === message.userStoryId);
			reply({ command: 'userStoryTestsLoaded', testCases: story ? testCasesOf(story) : [], userStoryId: message.userStoryId });
			return;
		}
		case 'loadUserStoryDefects': {
			const story = USER_STORIES.find(candidate => candidate.objectId === message.userStoryId);
			const defects = story?.defectsCount ? DEFECTS.filter(defect => defect.project === story.project).slice(0, story.defectsCount) : [];
			reply({ command: 'userStoryDefectsLoaded', defects, userStoryId: message.userStoryId });
			return;
		}
		case 'loadUserStoryDiscussions': {
			const story = USER_STORIES.find(candidate => candidate.objectId === message.userStoryId);
			reply({ command: 'userStoryDiscussionsLoaded', discussions: story ? discussionsOf(story) : [], userStoryId: message.userStoryId });
			return;
		}
		case 'getUserStoryRevisionsCount': {
			const story = USER_STORIES.find(candidate => candidate.objectId === message.userStoryObjectId);
			reply({ type: 'revisionsCountLoaded', objectId: message.userStoryObjectId, count: story ? revisionsOf(story).length : 0 });
			return;
		}
		case 'getUserStoryRevisions': {
			const story = USER_STORIES.find(candidate => candidate.objectId === message.userStoryObjectId);
			reply({ type: 'revisionsLoaded', revisions: story ? revisionsOf(story) : [] });
			return;
		}
		case 'loadUserStoryByObjectId':
			reply({ command: 'userStoryByObjectIdLoaded', userStory: USER_STORIES.find(story => story.objectId === message.objectId) ?? null, objectId: message.objectId });
			return;
		case 'loadDefectByObjectId':
			reply({ command: 'defectByObjectIdLoaded', defect: DEFECTS.find(defect => defect.objectId === message.objectId) ?? null, objectId: message.objectId });
			return;
		case 'loadTeamMembers': {
			const members = teamMembers(message.iterationId);
			reply({ command: 'teamMembersLoaded', teamMembers: members.filter(member => member.progress.userStoriesCount > 0), iterationId: message.iterationId });
			reply({ command: 'teamMembersOtherLoaded', teamMembers: members.filter(member => member.progress.userStoriesCount === 0), iterationId: message.iterationId }, REPLY_DELAY_MS * 2);
			return;
		}
		case 'getTeamMemberInfo':
			reply({ type: 'teamMemberInfoLoaded', name: message.name, ...memberInfo(String(message.name ?? '')) });
			return;
		case 'getMemberHoursHistory':
			reply({ type: 'memberHoursHistoryLoaded', name: message.name, history: memberHoursHistory(String(message.name ?? '')) }, REPLY_DELAY_MS * 2);
			return;
		case 'loadVelocityData':
			reply({ command: 'velocityDataLoaded', velocityData: velocity() });
			return;
		case 'globalSearch': {
			const results = searchItems(String(message.term ?? '')).filter(item => inScope(item.project));
			reply({ command: 'globalSearchResults', results, hasMore: false, term: message.term });
			return;
		}
		case 'getRecentlyViewedItems':
			reply({ command: 'recentlyViewedItemsLoaded', items: recentlyViewed });
			return;
		case 'recordRecentlyViewedItem': {
			const item = message.item as (typeof recentlyViewed)[number] | undefined;
			if (item) {
				const index = recentlyViewed.findIndex(existing => existing.objectId === item.objectId && existing.type === item.type);
				if (index >= 0) recentlyViewed.splice(index, 1);
				recentlyViewed.unshift({ ...item, viewedAt: Date.now() });
			}
			reply({ command: 'recentlyViewedItemsLoaded', items: recentlyViewed }, 0);
			return;
		}
		case 'getFavoriteItems':
			reply({ command: 'favoriteItemsLoaded', items: favorites });
			return;
		case 'toggleFavoriteItem': {
			const item = message.item as (typeof favorites)[number] | undefined;
			if (item) {
				const index = favorites.findIndex(existing => existing.objectId === item.objectId && existing.type === item.type);
				if (index >= 0) favorites.splice(index, 1);
				else favorites.unshift({ ...item, favoritedAt: Date.now() });
			}
			reply({ command: 'favoriteItemsLoaded', items: favorites }, 0);
			return;
		}
		case 'loadCustomEvents':
			reply({ command: 'customEventsLoaded', events: [] });
			return;
		case 'settingsLoad':
			reply({ ...settingsState() }, 80);
			return;
		case 'settingsUpdate':
		case 'settingsSetSecret':
		case 'settingsClearSecret': {
			// As the host: the outcome of the write, then the refreshed state.
			const error = applySettingsWrite(message);
			reply({ command: 'settingsResult', requestId: message.requestId, ok: !error, error: error ?? undefined }, 120);
			if (!error) reply({ ...settingsState() }, 140);
			return;
		}
		case 'settingsOpenNative':
		case 'settingsShowLogs':
		case 'settingsOpenLink':
		case 'openEmail':
			// eslint-disable-next-line no-console -- the browser console is the preview's only log
			console.info(`[Robert preview] "${command}" opens VS Code's own UI, which the preview doesn't have.`);
			return;
		case 'logDebug':
		case 'webviewFocusChanged':
			return;
		default:
			// eslint-disable-next-line no-console -- the browser console is the preview's only log
			console.info(`[Robert preview] No simulated reply for "${String(command ?? message.type)}"`, message);
	}
}

/** Installs `acquireVsCodeApi` so the webview finds a host. Call before the app is imported. */
export function installMockHost(): void {
	let state: unknown;
	window.acquireVsCodeApi = () => ({
		postMessage: (message: Record<string, unknown>) => handle(message as Message),
		setState: (next: unknown) => {
			state = next;
		},
		getState: () => state
	});
}
