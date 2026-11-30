export type ProviderConnectionState = { status: 'pending' } | { status: 'ready' } | { status: 'unavailable'; configured: boolean; provider: 'jira' | 'rally'; connectionError: string | null };

export type ProviderSectionBody = 'loading' | 'unavailable' | 'content';

const PROVIDER_SECTIONS = new Set(['home', 'portfolio', 'team', 'metrics']);

export function connectionFromIterationsMessage(message: { providerUnavailable?: boolean; configured?: boolean; provider?: string; connectionError?: string | null }): ProviderConnectionState {
	if (!message.providerUnavailable) {
		return { status: 'ready' };
	}
	const configured = Boolean(message.configured);
	return {
		status: 'unavailable',
		configured,
		provider: message.provider === 'rally' ? 'rally' : 'jira',
		connectionError: configured && message.connectionError ? message.connectionError : null
	};
}

/**
 * Home, Portfolio, Team and Metrics need a provider. Until the first load finishes
 * they wait; if that load never connects, they show the landing instead of an empty
 * calendar. A later failure does not hide sprints already on screen. Library does
 * not need the provider.
 */
export function providerSectionBody(section: string, input: { iterationCount: number; iterationsLoading: boolean; connection: ProviderConnectionState }): ProviderSectionBody {
	if (!PROVIDER_SECTIONS.has(section) || input.iterationCount > 0) {
		return 'content';
	}
	if (input.connection.status === 'unavailable' && !input.iterationsLoading) {
		return 'unavailable';
	}
	if (input.connection.status === 'pending' || input.iterationsLoading) {
		return 'loading';
	}
	return 'content';
}
