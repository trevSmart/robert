/**
 * Provider facade - routes every data-service call to Jira or Rally depending on
 * the global `robert.provider` setting. Callers (extension host, webview provider,
 * message handlers) import from here and stay provider-agnostic.
 *
 * The setting is read on every call, so switching provider only requires clearing
 * caches and reloading data (see extension.ts).
 */
import * as jira from '../jira/jiraServices';
import * as rally from '../rally/rallyServices';
import { getIssueFields as getJiraIssueFields } from '../jira/jiraIssueFields';
import { getIssueFields as getRallyIssueFields } from '../rally/rallyIssueFields';
import { setJiraBroadcaster } from '../jira/jiraCall';
import { setRallyBroadcaster } from '../rally/rallyCall';
import { validateJiraConfiguration } from '../jira/utils';
import { ensureJiraMetadata } from '../jira/jiraMetadata';
import { validateRallyConfiguration } from '../rally/utils';
import { SettingsManager } from '../../SettingsManager';
import { ErrorHandler } from '../../ErrorHandler';
import { getConfiguredProjects, reconcileSiteSelection } from './projectScope';
import { getSiteProjects, type SiteProject } from './siteProjects';
import { jiraData, jiraDataMeta, rallyData, rallyDataMeta } from '../../extension.js';

export type ProviderId = 'jira' | 'rally';

export function getActiveProvider(): ProviderId {
	return SettingsManager.getInstance().getSetting('provider') === 'rally' ? 'rally' : 'jira';
}

export function isRally(): boolean {
	return getActiveProvider() === 'rally';
}

/** Human-readable name of the active provider, for log and error messages. */
export function getProviderLabel(): string {
	return isRally() ? 'Rally' : 'Jira';
}

type Fn = (...args: any[]) => any;

/**
 * Picks the implementation of the active provider at call time. Jira calls
 * first make sure the site's field / issue-type metadata is loaded (cached per
 * site, see jiraMetadata.ts), since custom-field IDs differ between tenants.
 */
function route<J extends Fn, R extends Fn>(jiraFn: J, rallyFn: R): J {
	return ((...args: Parameters<J>) => (isRally() ? rallyFn(...args) : ensureJiraMetadata().then(() => jiraFn(...args)))) as J;
}

export const getProjects = route(jira.getProjects, rally.getProjects);
export const getCurrentUser = route(jira.getCurrentUser, rally.getCurrentUser);
export const getUsers = route(jira.getUsers, rally.getUsers);
export const getIterations = route(jira.getIterations, rally.getIterations);
export const getUserStories = route(jira.getUserStories, rally.getUserStories);
export const getTasks = route(jira.getTasks, rally.getTasks);
export const getDefects = route(jira.getDefects, rally.getDefects);
export const getUserStoryDefects = route(jira.getUserStoryDefects, rally.getUserStoryDefects);
export const getUserStoryDiscussions = route(jira.getUserStoryDiscussions, rally.getUserStoryDiscussions);
export const getRecentTeamMembers = route(jira.getRecentTeamMembers, rally.getRecentTeamMembers);
export const getUserSprintProgress = route(jira.getUserSprintProgress, rally.getUserSprintProgress);
export const getAllTeamMembersProgress = route(jira.getAllTeamMembersProgress, rally.getAllTeamMembersProgress);
export const getMemberHoursHistory = route(jira.getMemberHoursHistory, rally.getMemberHoursHistory);
export const globalSearch = route(jira.globalSearch, rally.globalSearch);
export const getUserStoryByObjectId = route(jira.getUserStoryByObjectId, rally.getUserStoryByObjectId);
export const getDefectByObjectId = route(jira.getDefectByObjectId, rally.getDefectByObjectId);
export const getTaskWithParent = route(jira.getTaskWithParent, rally.getTaskWithParent);
export const getUserStoryRevisions = route(jira.getUserStoryRevisions, rally.getUserStoryRevisions);
export const getUserStoryRevisionsCount = route(jira.getUserStoryRevisionsCount, rally.getUserStoryRevisionsCount);
export const getAttachments = route(jira.getAttachments, rally.getAttachments);
export const getIssueFields = route(getJiraIssueFields, getRallyIssueFields);
export const fetchImageAsBase64 = route(jira.fetchJiraImageAsBase64, rally.fetchRallyImageAsBase64);
/** Jira only: Rally's TaskEstimateTotal is a read-only roll-up (its implementation throws). */
export const updateUserStoryEstimatedHours = route(jira.updateUserStoryEstimatedHours, rally.updateUserStoryEstimatedHours);
// Validation must not trigger metadata requests (credentials may be missing).
export const validateConfiguration: typeof validateJiraConfiguration = (...args) => (isRally() ? validateRallyConfiguration(...args) : validateJiraConfiguration(...args));

/**
 * Jira without a configured project key: loads the site's projects once so the selector can list
 * them, then prunes the stored site selection against that list. A failure is logged and ignored:
 * it must never break the data load.
 */
export async function loadSiteProjectsIfNeeded(onPage?: (projects: SiteProject[], total: number) => void): Promise<void> {
	if (isRally() || getConfiguredProjects().length > 0 || getSiteProjects() !== null) {
		return;
	}
	try {
		await jira.getSiteProjectList(onPage);
	} catch (error) {
		// The site selection keeps counting as all (see projectScope.selectionFor).
		ErrorHandler.getInstance().logWarning(`Could not load the Jira site projects: ${error instanceof Error ? error.message : String(error)}`, 'provider.loadSiteProjectsIfNeeded');
		return;
	}
	// Drop stored keys the site no longer has, so they are never queried.
	try {
		await reconcileSiteSelection();
	} catch (error) {
		ErrorHandler.getInstance().logWarning(`Could not save the pruned site project selection: ${error instanceof Error ? error.message : String(error)}`, 'provider.loadSiteProjectsIfNeeded');
	}
}

/** Rally-only: test cases linked to a user story. Jira has no test cases. */
export async function getUserStoryTests(userStoryId: string) {
	if (!isRally()) {
		return { testCases: [], count: 0, hasMore: false };
	}
	return rally.getUserStoryTests(userStoryId);
}

/** Rally-only: a test case plus the object id of its parent user story. */
export async function getTestCaseWithParent(objectId: string) {
	if (!isRally()) {
		return { testCase: null, userStoryObjectId: null };
	}
	return rally.getTestCaseWithParent(objectId);
}

/** Registers the webview broadcaster on both providers (call-in-progress indicator). */
export function setProviderBroadcaster(fn: ((message: { command: string; label?: string; callId?: string }) => void) | null): void {
	setJiraBroadcaster(fn);
	// The webview listens for jiraCall* events; map Rally's names onto them.
	setRallyBroadcaster(
		fn
			? message =>
					fn({
						...message,
						command: message.command.replace(/^rallyCall/, 'jiraCall')
					})
			: null
	);
}

/**
 * Drops the in-memory data that depends on the project scope (sprints, work items, users) of both
 * providers, so a change in the project selector never reuses items of another project. The TTL
 * caches are keyed by scope (`projectScopeKey()`) and stay valid; metadata and the current user too.
 */
export function clearProjectScopedData(): void {
	const scopedEntities = ['users', 'iterations', 'userStories', 'tasks', 'defects', 'testCases'];
	for (const [data, meta] of [
		[jiraData, jiraDataMeta],
		[rallyData, rallyDataMeta]
	] as unknown as Array<[Record<string, unknown>, Record<string, unknown>]>) {
		for (const entity of scopedEntities) {
			if (Array.isArray(data[entity])) {
				data[entity] = [];
			}
			delete meta[entity];
		}
	}
}

/** Clears caches of both providers, so a provider switch never serves stale data. */
export function clearAllProviderCaches(): void {
	jira.clearAllJiraCaches();
	rally.clearAllRallyCaches();
}

/**
 * True when `url` is an https URL on the active provider's configured host
 * (Rally also serves from subdomains of the instance). Used to refuse opening
 * arbitrary URLs that come back from the webview.
 */
export function isActiveProviderUrl(url: string): boolean {
	const configured = SettingsManager.getInstance().getSetting(isRally() ? 'rallyInstance' : 'jiraBaseUrl');
	if (!configured) {
		return false;
	}
	try {
		const target = new URL(url);
		const baseHost = new URL(configured).hostname.toLowerCase();
		const host = target.hostname.toLowerCase();
		return target.protocol === 'https:' && (host === baseHost || (isRally() && host.endsWith(`.${baseHost}`)));
	} catch {
		return false;
	}
}

/**
 * Browser URL for an item in the active provider.
 * Jira: /browse/KEY (or a sprint JQL for iterations). Rally: /#/detail/<type>/<oid>.
 */
export async function getItemUrl(objectId: string, artifactType: string = 'userstory'): Promise<string | null> {
	const settings = SettingsManager.getInstance();
	if (isRally()) {
		const instance = settings.getSetting('rallyInstance');
		if (!instance) {
			return null;
		}
		return `${instance.replace(/\/$/, '')}/#/detail/${encodeURIComponent(artifactType)}/${encodeURIComponent(objectId)}`;
	}
	const baseUrl = settings.getSetting('jiraBaseUrl');
	if (!baseUrl) {
		return null;
	}
	const root = baseUrl.replace(/\/$/, '');
	if (artifactType === 'iteration') {
		return `${root}/issues/?jql=${encodeURIComponent(`sprint = ${objectId}`)}`;
	}
	const key = await jira.resolveIssueKey(objectId);
	return key ? `${root}/browse/${encodeURIComponent(key)}` : null;
}
