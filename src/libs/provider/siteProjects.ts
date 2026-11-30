/**
 * Projects of the Jira site, used as the selectable projects when none is configured.
 *
 * The list is loaded from Jira (see the project services) and kept in memory together with the
 * connection it belongs to, so a change of site or account never shows projects of another one.
 */
import { SettingsManager } from '../../SettingsManager';

export interface SiteProject {
	key: string;
	name: string;
}

let stored: { connection: string; projects: SiteProject[] } | null = null;

/** Jira connection the site list belongs to (site URL and account email). */
export function siteConnectionKey(): string {
	const settings = SettingsManager.getInstance();
	return `${settings.getSetting('jiraBaseUrl')}|${settings.getSetting('jiraEmail')}`;
}

/**
 * Stores the site projects for the current Jira connection. A load passes the connection it was
 * started for: if that is no longer the current one, the list belongs to another site or account
 * and the write is ignored. Returns whether the list was stored.
 */
export function setSiteProjects(projects: SiteProject[], connection: string = siteConnectionKey()): boolean {
	if (connection !== siteConnectionKey()) return false;
	stored = { connection, projects: projects.map(project => ({ key: project.key, name: project.name })) };
	return true;
}

/** Site projects of the current connection, or null when not loaded yet or loaded for another connection. */
export function getSiteProjects(): SiteProject[] | null {
	if (!stored || stored.connection !== siteConnectionKey()) return null;
	return stored.projects;
}

export function resetSiteProjects(): void {
	stored = null;
}
