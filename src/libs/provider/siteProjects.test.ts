import { describe, it, expect, vi, beforeEach } from 'vitest';

const settings = vi.hoisted(() => ({ values: {} as Record<string, string> }));

vi.mock('../../SettingsManager', () => ({
	SettingsManager: {
		getInstance: vi.fn(() => ({ getSetting: (key: string) => settings.values[key] ?? '' }))
	}
}));

import { getSiteProjects, resetSiteProjects, setSiteProjects, siteConnectionKey } from './siteProjects';

describe('site projects store', () => {
	beforeEach(() => {
		resetSiteProjects();
		settings.values = { jiraBaseUrl: 'https://a.atlassian.net', jiraEmail: 'me@example.com' };
	});

	it('is null before the list is loaded', () => {
		expect(getSiteProjects()).toBeNull();
	});

	it('returns the stored list', () => {
		setSiteProjects([{ key: 'DSS', name: 'Data' }]);
		expect(getSiteProjects()).toEqual([{ key: 'DSS', name: 'Data' }]);
	});

	it('is null when the Jira site or the email changes', () => {
		setSiteProjects([{ key: 'DSS', name: 'Data' }]);
		settings.values.jiraBaseUrl = 'https://b.atlassian.net';
		expect(getSiteProjects()).toBeNull();
		settings.values.jiraBaseUrl = 'https://a.atlassian.net';
		expect(getSiteProjects()).not.toBeNull();
		settings.values.jiraEmail = 'other@example.com';
		expect(getSiteProjects()).toBeNull();
	});

	it('ignores a write stamped for a connection that no longer matches', () => {
		const connection = siteConnectionKey();
		settings.values.jiraBaseUrl = 'https://b.atlassian.net';
		expect(setSiteProjects([{ key: 'DSS', name: 'Data' }], connection)).toBe(false);
		expect(getSiteProjects()).toBeNull();
		settings.values.jiraBaseUrl = 'https://a.atlassian.net';
		expect(getSiteProjects()).toBeNull();
	});

	it('stores a write stamped for the current connection', () => {
		expect(setSiteProjects([{ key: 'DSS', name: 'Data' }], siteConnectionKey())).toBe(true);
		expect(getSiteProjects()).toEqual([{ key: 'DSS', name: 'Data' }]);
	});

	it('forgets the list on reset', () => {
		setSiteProjects([{ key: 'DSS', name: 'Data' }]);
		resetSiteProjects();
		expect(getSiteProjects()).toBeNull();
	});
});
