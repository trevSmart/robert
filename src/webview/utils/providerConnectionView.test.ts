import { describe, expect, it } from 'vitest';
import { connectionFromIterationsMessage, providerSectionBody, type ProviderConnectionState } from './providerConnectionView';

const down: ProviderConnectionState = {
	status: 'unavailable',
	configured: true,
	provider: 'jira',
	connectionError: 'Invalid Jira email/API token or insufficient permissions'
};

describe('connectionFromIterationsMessage', () => {
	it('marks a configured provider failure, and keeps the error', () => {
		expect(
			connectionFromIterationsMessage({
				providerUnavailable: true,
				configured: true,
				provider: 'jira',
				connectionError: 'Invalid Jira email/API token or insufficient permissions'
			})
		).toEqual(down);
	});

	it('drops the error when nothing is configured', () => {
		expect(
			connectionFromIterationsMessage({
				providerUnavailable: true,
				configured: false,
				provider: 'rally',
				connectionError: 'Rally API key is not configured'
			})
		).toEqual({ status: 'unavailable', configured: false, provider: 'rally', connectionError: null });
	});

	it('treats an empty iteration list as a live connection', () => {
		expect(connectionFromIterationsMessage({ error: 'No iterations found' })).toEqual({ status: 'ready' });
	});
});

describe('providerSectionBody', () => {
	it('shows the landing on the initial views when the provider never connected', () => {
		for (const section of ['home', 'portfolio', 'team', 'metrics']) {
			expect(providerSectionBody(section, { iterationCount: 0, iterationsLoading: false, connection: down })).toBe('unavailable');
		}
	});

	it('keeps Library available without a provider', () => {
		expect(providerSectionBody('library', { iterationCount: 0, iterationsLoading: false, connection: down })).toBe('content');
	});

	it('shows the loading state instead of an empty calendar while the first load is in flight', () => {
		expect(providerSectionBody('home', { iterationCount: 0, iterationsLoading: true, connection: { status: 'pending' } })).toBe('loading');
		expect(providerSectionBody('home', { iterationCount: 0, iterationsLoading: false, connection: { status: 'pending' } })).toBe('loading');
	});

	it('shows the calendar when the provider connected, even with no sprints', () => {
		expect(providerSectionBody('home', { iterationCount: 0, iterationsLoading: false, connection: { status: 'ready' } })).toBe('content');
	});

	it('keeps data already on screen if a later reload fails', () => {
		expect(providerSectionBody('home', { iterationCount: 3, iterationsLoading: false, connection: down })).toBe('content');
	});
});
