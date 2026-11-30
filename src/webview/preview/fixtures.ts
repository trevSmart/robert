/**
 * Sample data for the browser preview (`npx vite` → /src/webview/preview.html).
 *
 * Shaped like what the Jira services return (see `formatStory`, `formatDefect`, `formatTask` in
 * src/libs/jira/jiraServices.ts). Dates are relative to today, so there is always an active
 * sprint. Each user story carries a revision history — schedule state, blocked and the sprint —
 * so the Timeline card has segments to draw. Preview only: never imported by the extension or the standalone app.
 */
import type { Defect, Discussion, FavoriteItem, GlobalSearchResultItem, Iteration, RecentlyViewedItem, Revision, Task, TestCase, UserStory } from '../../types/rally';

export const PROJECTS = ['DSS', 'ABC', 'PLATFORM'];

export const PEOPLE = ['Joana Mas', 'Roc Ferrer', 'Aina Bosch', 'Pau Vidal', 'Marta Soler'];

export const CURRENT_USER = { objectId: 'u-joana', displayName: 'Joana Mas', userName: 'joana.mas@example.com', emailAddress: 'joana.mas@example.com', disabled: false, _ref: '/user/u-joana' };

const DAY = 24 * 60 * 60 * 1000;

function isoDay(offsetDays: number): string {
	const date = new Date(Date.now() + offsetDays * DAY);
	date.setUTCHours(9, 0, 0, 0);
	return date.toISOString();
}

export type PreviewIteration = Iteration & { projects: string[] };

/**
 * Two-week sprints: two closed, the active one (today inside it) and a future one. PLATFORM also
 * runs a sprint of its own at the same time, so there is more than one current sprint.
 */
export const ITERATIONS: PreviewIteration[] = [
	{ objectId: '104', name: 'Sprint 24', startDate: isoDay(10), endDate: isoDay(23), state: 'Future', project: 'DSS', projects: ['DSS', 'ABC'], taskEstimateTotal: 0, _ref: '/iteration/104' },
	{ objectId: '103', name: 'Sprint 23', startDate: isoDay(-4), endDate: isoDay(9), state: 'Active', project: 'DSS', projects: ['DSS', 'ABC', 'PLATFORM'], taskEstimateTotal: 0, _ref: '/iteration/103' },
	{ objectId: '105', name: 'Platform Sprint 8', startDate: isoDay(-2), endDate: isoDay(11), state: 'Active', project: 'PLATFORM', projects: ['PLATFORM'], taskEstimateTotal: 0, _ref: '/iteration/105' },
	{ objectId: '102', name: 'Sprint 22', startDate: isoDay(-18), endDate: isoDay(-5), state: 'Closed', project: 'DSS', projects: ['DSS', 'ABC', 'PLATFORM'], taskEstimateTotal: 0, _ref: '/iteration/102' },
	{ objectId: '101', name: 'Sprint 21', startDate: isoDay(-32), endDate: isoDay(-19), state: 'Closed', project: 'DSS', projects: ['DSS', 'PLATFORM'], taskEstimateTotal: 0, _ref: '/iteration/101' }
];

interface StorySeed {
	key: string;
	name: string;
	sprint: string | null;
	owner: string;
	state: 'Defined' | 'In-Progress' | 'Completed';
	points: number;
	hours: number;
	toDo: number;
	tasks: number;
	blocked?: string;
	/** Days before today the story was created. Old enough that its sprint start falls on the timeline. */
	createdDaysAgo: number;
	/** A blocked interval that has already been cleared, with the reason shown on the timeline. */
	blockedEpisode?: string;
	/** Completed, sent back to in progress, then completed again. */
	reopened?: boolean;
}

const STORY_SEEDS: StorySeed[] = [
	{ key: 'DSS-412', name: 'Project selector shows the colour of each project', sprint: '103', owner: 'Joana Mas', state: 'In-Progress', points: 5, hours: 16, toDo: 6, tasks: 3, createdDaysAgo: 28, blockedEpisode: 'Waiting on the colour tokens from design.' },
	{ key: 'DSS-415', name: 'Cache project scope per workspace', sprint: '103', owner: 'Roc Ferrer', state: 'In-Progress', points: 3, hours: 10, toDo: 4, tasks: 2, createdDaysAgo: 22 },
	{ key: 'DSS-418', name: 'Settings dialog: validate Jira base URL', sprint: '103', owner: 'Aina Bosch', state: 'Defined', points: 2, hours: 6, toDo: 6, tasks: 2, createdDaysAgo: 12 },
	{ key: 'ABC-87', name: 'Sprint burndown on the Home calendar', sprint: '103', owner: 'Pau Vidal', state: 'Completed', points: 5, hours: 14, toDo: 0, tasks: 3, createdDaysAgo: 24 },
	{ key: 'ABC-90', name: 'Export defects to CSV', sprint: '103', owner: 'Marta Soler', state: 'Defined', points: 3, hours: 8, toDo: 8, tasks: 1, blocked: 'Waiting for the reporting API to be deployed to staging.', createdDaysAgo: 16 },
	{ key: 'PLATFORM-201', name: 'Retry Jira calls on HTTP 429 with back-off', sprint: '103', owner: 'Roc Ferrer', state: 'Completed', points: 3, hours: 9, toDo: 0, tasks: 2, createdDaysAgo: 20 },
	{ key: 'PLATFORM-205', name: 'Standalone app: check for updates on start', sprint: '105', owner: 'Joana Mas', state: 'Defined', points: 2, hours: 5, toDo: 5, tasks: 1, createdDaysAgo: 11 },
	{ key: 'DSS-398', name: 'Recently viewed list keeps the last 20 items', sprint: '102', owner: 'Aina Bosch', state: 'Completed', points: 3, hours: 8, toDo: 0, tasks: 2, createdDaysAgo: 32 },
	{ key: 'DSS-401', name: 'Favorites survive a provider switch', sprint: '102', owner: 'Joana Mas', state: 'Completed', points: 2, hours: 6, toDo: 0, tasks: 1, createdDaysAgo: 28 },
	{ key: 'ABC-80', name: 'Team view: hours per member', sprint: '102', owner: 'Pau Vidal', state: 'Completed', points: 5, hours: 18, toDo: 0, tasks: 3, createdDaysAgo: 34, blockedEpisode: 'Hours rollup query was timing out.' },
	{ key: 'PLATFORM-190', name: 'Secrets stored in the system keychain', sprint: '102', owner: 'Marta Soler', state: 'Completed', points: 8, hours: 24, toDo: 0, tasks: 4, createdDaysAgo: 36, blockedEpisode: 'Keychain entitlement not approved yet.', reopened: true },
	{ key: 'DSS-380', name: 'Revision timeline on the user story card', sprint: '101', owner: 'Roc Ferrer', state: 'Completed', points: 5, hours: 15, toDo: 0, tasks: 3, createdDaysAgo: 50, blockedEpisode: 'Changelog text format still being confirmed.' },
	{ key: 'PLATFORM-180', name: 'Electron host: native menus', sprint: '101', owner: 'Aina Bosch', state: 'Completed', points: 3, hours: 10, toDo: 0, tasks: 2, createdDaysAgo: 46 },
	{ key: 'DSS-430', name: 'Pin issue fields in the Details card', sprint: '104', owner: 'Joana Mas', state: 'Defined', points: 3, hours: 9, toDo: 9, tasks: 2, createdDaysAgo: 9 },
	{ key: 'ABC-95', name: 'Library section: shared JQL snippets', sprint: '104', owner: 'Marta Soler', state: 'Defined', points: 5, hours: 12, toDo: 12, tasks: 0, createdDaysAgo: 8 },
	{ key: 'PLATFORM-210', name: 'Collaboration server health check', sprint: null, owner: 'Unassigned', state: 'Defined', points: 1, hours: 2, toDo: 2, tasks: 0, createdDaysAgo: 15 }
];

function projectOf(key: string): string {
	return key.split('-')[0];
}

function iterationRef(sprintId: string | null) {
	const sprint = ITERATIONS.find(iteration => iteration.objectId === sprintId);
	return sprint ? { objectId: sprint.objectId, _ref: sprint._ref as string, _refObjectName: sprint.name } : null;
}

/** A timestamp `daysAgo` before now, at `hour` UTC. Always in the past. */
function isoDaysAgo(daysAgo: number, hour = 9): string {
	const date = new Date(Date.now() - daysAgo * DAY);
	date.setUTCHours(hour, 0, 0, 0);
	const latest = Date.now() - 60 * 1000;
	if (date.getTime() > latest) date.setTime(latest);
	return date.toISOString();
}

function daysAgoOf(iso: string): number {
	return Math.round((Date.now() - new Date(iso).getTime()) / DAY);
}

interface RevisionDraft {
	daysAgo: number;
	author: string;
	description: string;
}

/**
 * Revision history in the free-text shape the timeline parser understands
 * (`SCHEDULE STATE changed from [Defined] to [In-Progress]`, blocked clauses, …).
 * Dates sit between the story's creation and today, so each segment has a real width
 * and the sprint start falls inside the span. Newest revision first, like Jira.
 */
function buildStoryRevisions(seed: StorySeed, objectId: string): Revision[] {
	const created = seed.createdDaysAgo;
	const author = seed.owner === 'Unassigned' ? PEOPLE[0] : seed.owner;
	const colleague = PEOPLE[(Math.max(0, PEOPLE.indexOf(author)) + 1) % PEOPLE.length];
	const sprint = ITERATIONS.find(iteration => iteration.objectId === seed.sprint);
	const startDaysAgo = sprint ? daysAgoOf(sprint.startDate) : null;
	const endDaysAgo = sprint ? daysAgoOf(sprint.endDate) : null;
	const definedAt = created - Math.max(2, Math.round(created * 0.18));

	const events: RevisionDraft[] = [
		{ daysAgo: created, author, description: 'Original revision' },
		{
			daysAgo: created - 1,
			author,
			description: seed.owner === 'Unassigned' ? `PLAN ESTIMATE changed from [] to [${seed.points}]` : `OWNER changed from [] to [${author}], PLAN ESTIMATE changed from [] to [${seed.points}]`
		},
		{
			daysAgo: created - 1,
			author,
			description: `DESCRIPTION changed from [<p>Draft.</p>] to [<p>${seed.name}.</p><p>Sample story for the browser preview of Robert.</p>]`
		},
		{ daysAgo: definedAt, author, description: 'SCHEDULE STATE changed from [Idea] to [Defined]' }
	];

	if (sprint && startDaysAgo !== null) {
		// The day the sprint starts, or the day after creation when the sprint is still in the future.
		const assignedAt = startDaysAgo > 0 ? Math.min(definedAt - 1, startDaysAgo) : definedAt - 1;
		events.push({ daysAgo: assignedAt, author: colleague, description: `ITERATION changed from [] to [${sprint.name}]` });
	}

	let inProgressAt = definedAt - 2;
	let completedAt = 2;

	if (seed.state !== 'Defined') {
		const afterSprintStart = startDaysAgo !== null && startDaysAgo > 2 ? startDaysAgo - 1 : Math.round(created * 0.55);
		const early = Math.round(created * 0.55);
		// Active-sprint work starts well before today, so the in-progress (and blocked) bar is visible.
		// A closed sprint's work starts the day after that sprint opened.
		const sprintStillOpen = endDaysAgo === null || endDaysAgo <= 2;
		inProgressAt = seed.state === 'In-Progress' || sprintStillOpen ? Math.max(afterSprintStart, early) : afterSprintStart;
		if (inProgressAt >= definedAt) inProgressAt = definedAt - 2;
		events.push({ daysAgo: inProgressAt, author, description: 'SCHEDULE STATE changed from [Defined] to [In-Progress]' });
		events.push({ daysAgo: inProgressAt, author, description: 'TAGS added [wip]' });
	}

	if (seed.state === 'Completed') {
		completedAt = endDaysAgo !== null && endDaysAgo > 2 ? endDaysAgo + 1 : Math.max(2, Math.round(created * 0.12));
		// A reopen needs a first completion well before today, otherwise the blip is a few pixels.
		if (seed.reopened) completedAt = Math.max(completedAt, inProgressAt - 8);
		if (completedAt >= inProgressAt) completedAt = Math.max(2, inProgressAt - 3);
		events.push({ daysAgo: completedAt, author, description: 'SCHEDULE STATE changed from [In-Progress] to [Completed]' });
		events.push({ daysAgo: completedAt, author, description: 'TAGS removed [wip]' });
	}

	if (seed.blocked) {
		const anchor = seed.state === 'Defined' ? definedAt : inProgressAt;
		events.push({
			daysAgo: Math.max(1, Math.min(3, anchor - 1)),
			author: colleague,
			description: `BLOCKED changed from [false] to [true], BLOCKED REASON changed to [${seed.blocked}]`
		});
	} else if (seed.blockedEpisode) {
		const windowEnd = seed.state === 'Completed' ? completedAt : 2;
		const span = inProgressAt - windowEnd;
		const blockLength = Math.max(3, Math.round(span * 0.45));
		const unblockAt = windowEnd + Math.max(2, Math.round(span * 0.25));
		const blockAt = unblockAt + blockLength;
		if (blockAt < inProgressAt && blockAt > unblockAt && unblockAt > windowEnd) {
			events.push({
				daysAgo: blockAt,
				author: colleague,
				description: `BLOCKED changed from [false] to [true], BLOCKED REASON changed to [${seed.blockedEpisode}]`
			});
			events.push({ daysAgo: unblockAt, author, description: 'BLOCKED changed from [true] to [false]' });
		}
	}

	if (seed.reopened && seed.state === 'Completed' && completedAt >= 8) {
		const reopenAt = completedAt - 2;
		const recloseAt = Math.max(2, completedAt - 7);
		if (reopenAt > recloseAt) {
			events.push({ daysAgo: reopenAt, author: colleague, description: 'SCHEDULE STATE changed from [Completed] to [In-Progress]' });
			events.push({ daysAgo: recloseAt, author, description: 'SCHEDULE STATE changed from [In-Progress] to [Completed]' });
		}
	}

	events.push({ daysAgo: 1, author, description: 'NOTES changed from [] to [Checked against the sprint goal.]' });

	// Oldest first so revision numbers grow with time; same-day edits get a later hour.
	const chronological = [...events].sort((a, b) => b.daysAgo - a.daysAgo);
	let previousDay = Infinity;
	let hour = 9;
	const revisions: Revision[] = chronological.map((event, index) => {
		const day = Math.max(1, Math.min(created, Math.round(event.daysAgo)));
		hour = day === previousDay ? hour + 2 : 9;
		previousDay = day;
		return {
			revisionNumber: index + 1,
			description: event.description,
			author: event.author,
			createdDate: isoDaysAgo(day, hour),
			_ref: `/revision/${objectId}/${index + 1}`
		};
	});
	return revisions.reverse();
}

const REVISIONS_BY_STORY = new Map<string, Revision[]>();

/** Revision history for a sample story. Newest first, matching `getUserStoryRevisions`. */
export function revisionsOf(story: UserStory): Revision[] {
	return REVISIONS_BY_STORY.get(story.objectId) ?? [];
}

export const USER_STORIES: UserStory[] = STORY_SEEDS.map((seed, index) => {
	const id = String(20000 + index);
	const revisions = buildStoryRevisions(seed, id);
	REVISIONS_BY_STORY.set(id, revisions);
	return {
		objectId: id,
		formattedId: seed.key,
		name: seed.name,
		description: `<p>${seed.name}.</p><p>Sample story for the browser preview of Robert.</p>`,
		state: seed.state === 'Defined' ? 'To Do' : seed.state === 'In-Progress' ? 'In Progress' : 'Done',
		planEstimate: seed.points,
		toDo: seed.toDo,
		owner: seed.owner,
		assignee: seed.owner,
		project: projectOf(seed.key),
		iteration: iterationRef(seed.sprint),
		blocked: Boolean(seed.blocked),
		blockedReason: seed.blocked ?? null,
		taskEstimateTotal: seed.hours,
		estimatedHours: seed.hours,
		taskStatus: seed.state,
		tasksCount: seed.tasks,
		testCasesCount: index % 4 === 0 ? 1 : 0,
		defectsCount: index % 5 === 0 ? 1 : 0,
		discussionCount: index % 3 === 0 ? 2 : 0,
		revisionsCount: revisions.length,
		appgar: '',
		scheduleState: seed.state,
		creationDate: isoDaysAgo(seed.createdDaysAgo),
		_ref: `/hierarchicalrequirement/${id}`
	};
});

// Sprint totals as the Jira service computes them (sum of story estimates).
for (const iteration of ITERATIONS) {
	iteration.taskEstimateTotal = USER_STORIES.filter(story => (story.iteration as { objectId?: string } | null)?.objectId === iteration.objectId).reduce((sum, story) => sum + story.taskEstimateTotal, 0);
}

export const DEFECTS: Defect[] = [
	{ key: 'DSS-420', name: 'Selector menu clipped inside the sidebar', sprint: 'Sprint 23', owner: 'Joana Mas', state: 'In-Progress', priority: 'High' },
	{ key: 'ABC-91', name: 'Calendar shows holidays one day late in UTC−5', sprint: 'Sprint 23', owner: 'Pau Vidal', state: 'Defined', priority: 'Medium' },
	{ key: 'PLATFORM-207', name: 'Token not migrated when settings.json is read-only', sprint: 'Sprint 23', owner: 'Marta Soler', state: 'Completed', priority: 'Highest' },
	{ key: 'DSS-399', name: 'Avatar initials wrong for single-word names', sprint: 'Sprint 22', owner: 'Aina Bosch', state: 'Completed', priority: 'Low' },
	{ key: 'ABC-93', name: 'Search ignores lowercase project keys', sprint: null, owner: 'Unassigned', state: 'Defined', priority: 'Medium' }
].map((seed, index) => {
	const id = String(30000 + index);
	return {
		objectId: id,
		formattedId: seed.key,
		name: seed.name,
		description: `<p>${seed.name}.</p>`,
		state: seed.state === 'Defined' ? 'To Do' : seed.state === 'In-Progress' ? 'In Progress' : 'Done',
		severity: seed.priority,
		priority: seed.priority,
		owner: seed.owner,
		project: projectOf(seed.key),
		iteration: seed.sprint,
		scheduleState: seed.state,
		blocked: false,
		blockedReason: null,
		discussionCount: 0,
		_ref: `/defect/${id}`
	};
});

const TASK_NAMES = ['Implementation', 'Unit tests', 'Code review', 'Update docs'];

export function tasksOf(story: UserStory): Task[] {
	const done = story.scheduleState === 'Completed';
	return Array.from({ length: story.tasksCount }, (_, index) => {
		const estimate = Math.max(1, Math.round(story.taskEstimateTotal / Math.max(1, story.tasksCount)));
		const state = done ? 'Completed' : index === 0 && story.scheduleState === 'In-Progress' ? 'In-Progress' : 'Defined';
		const id = `${story.objectId}${index}`;
		return {
			objectId: id,
			formattedId: `${story.project}-${Number(story.formattedId.split('-')[1]) * 10 + index + 1}`,
			name: TASK_NAMES[index % TASK_NAMES.length],
			state,
			estimate,
			toDo: state === 'Completed' ? 0 : state === 'In-Progress' ? Math.ceil(estimate / 2) : estimate,
			timeSpent: state === 'Completed' ? estimate : state === 'In-Progress' ? Math.floor(estimate / 2) : 0,
			blocked: false,
			owner: index === 2 ? PEOPLE[(PEOPLE.indexOf(story.owner) + 1) % PEOPLE.length] : story.owner,
			project: story.project,
			iteration: null,
			workItem: story.formattedId,
			_ref: `/task/${id}`
		};
	});
}

export function testCasesOf(story: UserStory): TestCase[] {
	return Array.from({ length: story.testCasesCount }, (_, index) => ({
		objectId: `${story.objectId}t${index}`,
		formattedId: `TC-${story.objectId}${index}`,
		name: `${story.name}: acceptance`,
		description: null,
		state: 'Ready',
		owner: story.owner,
		project: story.project,
		type: 'Acceptance',
		priority: 'Medium',
		_ref: `/testcase/${story.objectId}${index}`
	}));
}

export function discussionsOf(story: UserStory): Discussion[] {
	return Array.from({ length: story.discussionCount }, (_, index) => ({
		objectId: `${story.objectId}d${index}`,
		text: index === 0 ? '<p>Can we reuse the palette from the design system?</p>' : '<p>Yes, PROJECT_PALETTE is already there.</p>',
		author: index === 0 ? PEOPLE[1] : story.owner,
		createdDate: isoDay(-3 + index),
		userStoryId: story.objectId
	}));
}

/** The host stores the project with each item (see workspaceItemStore.ts), so the lists show its chip. */
type WithProject<T> = T & { project?: string | null };

export const RECENTLY_VIEWED: WithProject<RecentlyViewedItem>[] = [
	{ objectId: USER_STORIES[0].objectId, formattedId: USER_STORIES[0].formattedId, name: USER_STORIES[0].name, type: 'userstory', project: USER_STORIES[0].project, viewedAt: Date.now() - 5 * 60 * 1000 },
	{ objectId: DEFECTS[0].objectId, formattedId: DEFECTS[0].formattedId, name: DEFECTS[0].name, type: 'defect', project: DEFECTS[0].project, viewedAt: Date.now() - 60 * 60 * 1000 },
	{ objectId: USER_STORIES[3].objectId, formattedId: USER_STORIES[3].formattedId, name: USER_STORIES[3].name, type: 'userstory', project: USER_STORIES[3].project, viewedAt: Date.now() - 3 * 60 * 60 * 1000 },
	{ objectId: '103', formattedId: 'Sprint 23', name: 'Sprint 23', type: 'sprint', viewedAt: Date.now() - DAY }
];

export const FAVORITES: WithProject<FavoriteItem>[] = [
	{ objectId: USER_STORIES[5].objectId, formattedId: USER_STORIES[5].formattedId, name: USER_STORIES[5].name, type: 'userstory', project: USER_STORIES[5].project, favoritedAt: Date.now() - 2 * DAY },
	{ objectId: DEFECTS[2].objectId, formattedId: DEFECTS[2].formattedId, name: DEFECTS[2].name, type: 'defect', project: DEFECTS[2].project, favoritedAt: Date.now() - 4 * DAY }
];

export function searchItems(term: string): GlobalSearchResultItem[] {
	const needle = term.trim().toLowerCase();
	if (!needle) return [];
	const stories: GlobalSearchResultItem[] = USER_STORIES.map(story => ({ entityType: 'userstory', formattedId: story.formattedId, name: story.name, objectId: story.objectId, project: story.project, iteration: (story.iteration as { _refObjectName?: string } | null)?._refObjectName ?? null }));
	const defects: GlobalSearchResultItem[] = DEFECTS.map(defect => ({ entityType: 'defect', formattedId: defect.formattedId, name: defect.name, objectId: defect.objectId, project: defect.project, iteration: defect.iteration }));
	return [...stories, ...defects].filter(item => item.formattedId.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle));
}
