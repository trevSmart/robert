import { describe, expect, it } from 'vitest';
import { providerUnavailableNotice, type ProviderCredentialSnapshot } from './providerConnection';

const jira = (overrides: Partial<ProviderCredentialSnapshot> = {}): ProviderCredentialSnapshot => ({
	provider: 'jira',
	jiraBaseUrl: 'https://acme.atlassian.net',
	jiraEmail: 'ada@acme.test',
	jiraApiToken: 'token',
	rallyInstance: '',
	rallyApiKey: '',
	rallyProjectName: '',
	...overrides
});

const rally = (overrides: Partial<ProviderCredentialSnapshot> = {}): ProviderCredentialSnapshot => ({
	provider: 'rally',
	jiraBaseUrl: '',
	jiraEmail: '',
	jiraApiToken: '',
	rallyInstance: 'https://eu1.rallydev.com',
	rallyApiKey: 'key',
	rallyProjectName: 'Team A',
	...overrides
});

describe('providerUnavailableNotice', () => {
	it('hides the failure detail when Jira has no credentials', () => {
		const notice = providerUnavailableNotice(jira({ jiraEmail: '', jiraApiToken: '  ' }), ['Jira email is not configured', 'Jira API token is not configured']);

		expect(notice).toEqual({
			providerUnavailable: true,
			configured: false,
			provider: 'jira',
			connectionError: null
		});
	});

	it('keeps Jira configured when the project key is empty', () => {
		const notice = providerUnavailableNotice(jira(), ['Invalid Jira email/API token or insufficient permissions']);

		expect(notice.configured).toBe(true);
		expect(notice.connectionError).toBe('Invalid Jira email/API token or insufficient permissions');
	});

	it('shows each connection error when the provider is configured', () => {
		const notice = providerUnavailableNotice(jira({ jiraBaseUrl: 'http://acme.atlassian.net' }), ['Jira base URL must be a valid HTTPS URL', 'Jira API connection failed: 401']);

		expect(notice.connectionError).toBe('Jira base URL must be a valid HTTPS URL\nJira API connection failed: 401');
	});

	it('strips the configuration-error prefix from a thrown message', () => {
		const notice = providerUnavailableNotice(rally(), ['Rally configuration error: Invalid Rally API key or insufficient permissions']);

		expect(notice.configured).toBe(true);
		expect(notice.provider).toBe('rally');
		expect(notice.connectionError).toBe('Invalid Rally API key or insufficient permissions');
	});

	it('treats Rally as not configured until instance, key and project are set', () => {
		expect(providerUnavailableNotice(rally({ rallyProjectName: '' }), ['Rally project name is not configured']).configured).toBe(false);
		expect(providerUnavailableNotice(rally({ rallyApiKey: '' }), ['Rally API key is not configured']).connectionError).toBeNull();
	});
});
