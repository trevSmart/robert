import type * as vscode from 'vscode';
import { ErrorHandler } from '../../ErrorHandler';

const STORAGE_KEY = 'robert.teamViewMode';
const MODES = ['compact', 'detailed'] as const;
type TeamViewMode = (typeof MODES)[number];
const DEFAULT_MODE: TeamViewMode = 'compact';

function isMode(value: unknown): value is TeamViewMode {
	return typeof value === 'string' && (MODES as readonly string[]).includes(value);
}

/**
 * Persists the layout chosen in the Team view: the compact avatar grid or the detailed cards.
 * It is a personal preference, so it is kept in `globalState` and applies to every workspace.
 */
export class TeamViewModeMessageHandler {
	constructor(
		private errorHandler: ErrorHandler,
		private context: vscode.ExtensionContext
	) {}

	async handle(command: string, webview: vscode.Webview, message: any): Promise<boolean> {
		switch (command) {
			case 'getTeamViewMode':
				webview.postMessage({ type: 'teamViewModeLoaded', mode: this.read() });
				return true;
			case 'setTeamViewMode':
				await this.handleSet(webview, message);
				return true;
			default:
				return false;
		}
	}

	private read(): TeamViewMode {
		const stored = this.context.globalState.get<unknown>(STORAGE_KEY);
		return isMode(stored) ? stored : DEFAULT_MODE;
	}

	private async handleSet(webview: vscode.Webview, message: any): Promise<void> {
		const mode = message?.mode;
		if (!isMode(mode)) {
			this.errorHandler.logWarning(`Ignored unknown Team view mode: ${String(mode)}`, 'TeamViewModeMessageHandler');
			return;
		}
		try {
			await this.context.globalState.update(STORAGE_KEY, mode);
			this.errorHandler.logInfo(`Team view mode set to ${mode}`, 'TeamViewModeMessageHandler');
		} catch (error) {
			this.errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'setTeamViewMode');
			// Resync the webview, which switched optimistically.
			webview.postMessage({ type: 'teamViewModeLoaded', mode: this.read() });
		}
	}
}
