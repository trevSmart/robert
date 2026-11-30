export type ConnectionProvider = 'jira' | 'rally';

/** Credentials the host already has. An empty project key still counts as Jira configured. */
export interface ProviderCredentialSnapshot {
	provider: ConnectionProvider;
	jiraBaseUrl: string;
	jiraEmail: string;
	jiraApiToken: string;
	rallyInstance: string;
	rallyApiKey: string;
	rallyProjectName: string;
}

export interface ProviderUnavailableNotice {
	providerUnavailable: true;
	configured: boolean;
	provider: ConnectionProvider;
	/** Detail for the landing. Omitted in spirit (null) until a provider is actually configured. */
	connectionError: string | null;
}

const CONFIG_ERROR_PREFIX = /^(?:Jira|Rally) configuration error:\s*/;

function configured(snapshot: ProviderCredentialSnapshot): boolean {
	if (snapshot.provider === 'rally') {
		return Boolean(snapshot.rallyInstance.trim() && snapshot.rallyApiKey.trim() && snapshot.rallyProjectName.trim());
	}
	return Boolean(snapshot.jiraBaseUrl.trim() && snapshot.jiraEmail.trim() && snapshot.jiraApiToken.trim());
}

/**
 * What the landing page should say when startup cannot reach the active provider.
 * Missing credentials stay a plain "not connected". A configured provider keeps the
 * validation or request errors, one per line, without the internal prefix.
 */
export function providerUnavailableNotice(snapshot: ProviderCredentialSnapshot, errors: string[]): ProviderUnavailableNotice {
	const ready = configured(snapshot);
	const detail = errors
		.map(error => error.replace(CONFIG_ERROR_PREFIX, '').trim())
		.filter(Boolean)
		.join('\n');
	return {
		providerUnavailable: true,
		configured: ready,
		provider: snapshot.provider,
		connectionError: ready && detail ? detail : null
	};
}
