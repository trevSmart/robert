// Extend the Window interface to include VS Code API and custom properties
declare global {
	interface Window {
		acquireVsCodeApi?: () => {
			postMessage(message: Record<string, unknown>): void;
			setState(state: unknown): void;
			getState(): unknown;
		};
		__vscodeApi?: {
			postMessage(message: Record<string, unknown>): void;
			setState?(state: unknown): void;
			getState?(): unknown;
		};
		webviewId?: string;
		context?: string;
		timestamp?: string;
		extensionUri?: string;
		rebusLogoUri?: string;
		jiraLogoUri?: string;
		rallyLogoUri?: string;
		// Active provider when the HTML was rendered, so the UI never shows the
		// previous provider's branding before the first data load.
		robertProvider?: string;
		// Value of the robert.startupTab setting when the HTML was rendered (validated by resolveStartupSection).
		robertStartupTab?: string;
		interFontUri?: string;
		testTabEnabled?: boolean;
		// Jira data pre-fetched by the extension (e.g. while the intro video plays)
		// and injected into the initial HTML so the UI can render without showing a
		// loading spinner. Mirrors the `iterationsLoaded` message payload.
		__robertPreloadedData?: {
			iterations: unknown[];
			currentUser: unknown;
			holidays: unknown[];
			collaborationEnabled: boolean;
			devMode: boolean;
			debugMode: boolean;
			provider?: 'jira' | 'rally';
			/** Configured projects and the one selected in the project selector (null = all). */
			projectScope?: { projects: string[]; active: string[] | null; colors?: Record<string, number>; customColors?: Record<string, string>; source?: 'configured' | 'site'; names?: Record<string, string> };
		};
	}

	// Web API globals
	var ResizeObserver: typeof ResizeObserver;

	namespace JSX {
		interface IntrinsicElements {
			'collapsible-card': {
				title: string;
				'default-collapsed'?: boolean;
				'background-color'?: string;
				children?: React.ReactNode;
				[key: string]: unknown;
			};
		}
	}
}

export {};
