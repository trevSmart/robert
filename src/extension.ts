import * as vscode from 'vscode';
import { ErrorHandler } from './ErrorHandler';
import { RobertWebviewProvider } from './RobertWebviewProvider';
import { SettingsManager } from './SettingsManager';
import type { JiraData, Iteration } from './types/jira';
import type { RallyData } from './types/rally';
import { OutputChannelManager } from './utils/OutputChannelManager';
import { clearAllProviderCaches, getActiveProvider, getProviderLabel } from './libs/provider';
import type { CacheEntity } from './libs/cache/ttlConfig';
import { detectDebugMode, getTestTabEnabledReason, initDevMode, isTestTabEnabled } from './utils/devMode';
import { WebviewMessageDispatcher } from './webview/messageHandlers/WebviewMessageDispatcher';
import { CredentialStore } from './settings/CredentialStore';
import { migrateLegacyCredentials } from './settings/legacyCredentialMigration';
import { readSettingsSchemaSafely, SettingsService } from './settings/SettingsService';
import { connectionSettingKeys } from './settings/settingsSchema';

// Jira data cache - centralized state management
export const jiraData: JiraData = {
	projects: [],
	users: [],
	iterations: [],
	userStories: [],
	tasks: [],
	defects: [],
	currentUser: undefined
};

/**
 * Timestamps paral·lels de l'última escriptura a jiraData, per entitat.
 * Permet aplicar un TTL d'edat a la branca de fallback in-memory sense modificar
 * el tipus JiraData ni la forma dels objectes cachejats.
 */
export const jiraDataMeta: Partial<Record<CacheEntity, number>> = {};

/** Estampa el moment de l'últim upsert exitós d'una entitat a jiraData. */
export function stampJiraData(entity: CacheEntity, when: number = Date.now()): void {
	jiraDataMeta[entity] = when;
}

/** Buida tots els timestamps de jiraData (usat al reload). */
export function clearJiraDataMeta(): void {
	for (const key of Object.keys(jiraDataMeta) as CacheEntity[]) {
		delete jiraDataMeta[key];
	}
}

// Rally data cache - same role as jiraData, used when robert.provider is "rally"
export const rallyData: RallyData = {
	projects: [],
	users: [],
	iterations: [],
	userStories: [],
	tasks: [],
	defects: [],
	currentUser: undefined
};

export const rallyDataMeta: Partial<Record<CacheEntity, number>> = {};

export function stampRallyData(entity: CacheEntity, when: number = Date.now()): void {
	rallyDataMeta[entity] = when;
}

function clearRallyDataMeta(): void {
	for (const key of Object.keys(rallyDataMeta) as CacheEntity[]) {
		delete rallyDataMeta[key];
	}
}

/** In-memory data of the active provider (status bar, etc.). */
function activeData(): JiraData | RallyData {
	return getActiveProvider() === 'rally' ? rallyData : jiraData;
}

// Store global references for reload functionality
let globalWebviewProvider: RobertWebviewProvider | null = null;
let _globalExtensionContext: vscode.ExtensionContext | null = null;
let globalStatusBarItem: vscode.StatusBarItem | null = null;

// In-memory state for the status popover (dummy content)
const robertPopoverState = {
	allFiles: true,
	nextEditSuggestions: true,
	snoozedUntil: 0
};

/**
 * Clears provider caches, in-memory provider data and session navigation state.
 * Shared by the VS Code extension and the standalone app reload flows.
 */
export function resetProviderData(outputManager: OutputChannelManager): void {
	// Step 1: Clear caches of both providers
	outputManager.appendLine(`[Robert] 🗑️  Clearing caches (active provider: ${getProviderLabel()})...`);
	clearAllProviderCaches();

	// Step 2: Clear in-memory data of both providers
	outputManager.appendLine('[Robert] 🗑️  Clearing provider data...');
	for (const data of [jiraData, rallyData] as Array<JiraData | RallyData>) {
		data.projects = [];
		data.users = [];
		data.iterations = [];
		data.userStories = [];
		data.tasks = [];
		data.defects = [];
		data.currentUser = undefined;
	}
	rallyData.testCases = [];
	clearJiraDataMeta();
	clearRallyDataMeta();

	WebviewMessageDispatcher.clearSessionNavigationState();
}

/**
 * Reload the extension without reloading the IDE
 * Clears cache, resets data, and refreshes the webview
 */
async function reloadExtension(outputManager: OutputChannelManager, _errorHandler: ErrorHandler, options: { replayIntro?: boolean } = {}): Promise<void> {
	try {
		outputManager.appendLine('[Robert] 🔄 Starting extension reload');

		resetProviderData(outputManager);

		// Step 3: Refresh webview provider (no need to re-register, just refresh data)
		if (globalWebviewProvider) {
			outputManager.appendLine('[Robert] 🔄 Refreshing webview provider...');
			// Prefetch Jira data to warm the cache and trigger webview refresh
			await globalWebviewProvider.prefetchJiraData('reload');
			// The provider (or its credentials) may have changed: rebind collaboration to the current user.
			await globalWebviewProvider.refreshCollaborationIdentity();
			// Notify webview to refresh (via postMessage)
			await globalWebviewProvider.resetAndRefreshWebviews(options);
			if (globalStatusBarItem) {
				updateStatusBarItem(globalStatusBarItem, 'idle', _errorHandler);
			}
			outputManager.appendLine('[Robert] ✅ Extension reload completed successfully');
		} else {
			outputManager.appendLine('[Robert] ⚠️  Global webview provider not available');
		}
	} catch (error) {
		const err = error instanceof Error ? error : new Error(String(error));
		outputManager.appendLine(`[Robert] ❌ Error during extension reload: ${err.message}`);
		throw err;
	}
}

export function activate(context: vscode.ExtensionContext) {
	const outputManager = OutputChannelManager.getInstance();
	context.subscriptions.push(outputManager);

	// Store global context for reload functionality
	_globalExtensionContext = context;

	// Detect if running in debug mode
	initDevMode(context);
	const isDebugMode = detectDebugMode(context);
	outputManager.appendLine(`[Robert] Test tab: ${isTestTabEnabled() ? 'enabled' : 'hidden'} (${getTestTabEnabledReason()})`);
	outputManager.appendLine(`[Robert] Extension path: ${context.extensionPath}`);

	// Close any previously opened Robert editors to avoid accumulation
	closeExistingRobertEditors(outputManager);

	// Initialize error handler
	const errorHandler = ErrorHandler.getInstance();

	// Navigation state is session-only; clear any legacy cross-session persistence
	WebviewMessageDispatcher.clearLegacyPersistedNavigationState(context);
	WebviewMessageDispatcher.clearSessionNavigationState();

	// API credentials live in the OS keychain (SecretStorage). Load them into memory,
	// then move any plain-text token left in settings.json by older versions.
	const credentialStore = CredentialStore.getInstance();
	const credentialsReady = credentialStore
		.initialize(context.secrets, error => errorHandler.logWarning(`Could not read credentials from the OS keychain: ${error.message}`, 'Extension Activation'))
		.then(() => migrateLegacyCredentials())
		.catch(error => errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'migrateLegacyCredentials'));

	// Get settings manager to check if should show output channel on startup
	const settingsManager = SettingsManager.getInstance();
	// Auto-show output channel if debug mode is enabled
	if (isDebugMode) {
		outputManager.show();
	}

	// Register the webview provider for activity bar
	const webviewProvider = new RobertWebviewProvider(context.extensionUri, context);
	globalWebviewProvider = webviewProvider;
	context.subscriptions.push(
		vscode.window.registerWebviewViewProvider(RobertWebviewProvider.viewType, webviewProvider, {
			webviewOptions: { retainContextWhenHidden: true }
		})
	);

	// Prefetch provider data on activation. When the welcome animation is enabled this
	// overlaps the video; opening the view joins the same prefetch instead of starting again.
	void credentialsReady.then(() => webviewProvider.prefetchJiraData('activation')).then(() => updateStatusBarItem(statusBarItem, 'idle', errorHandler));

	// If in debug mode, perform additional actions
	if (isDebugMode) {
		enableDebugFeatures(context, outputManager, webviewProvider);
	}

	// Register custom text editor provider
	context.subscriptions.push(
		vscode.window.registerCustomEditorProvider(RobertWebviewProvider.editorType, webviewProvider, {
			webviewOptions: { retainContextWhenHidden: true },
			supportsMultipleEditorsPerDocument: false
		})
	);

	// Register command to open main view
	const openMainViewCommand = vscode.commands.registerCommand('robert.openMainView', async () => {
		await errorHandler.executeWithErrorHandling(async () => {
			await vscode.commands.executeCommand('workbench.view.extension.robert');
		}, 'robert.openMainView command');
	});
	context.subscriptions.push(openMainViewCommand);

	// Register command to reload extension (without reloading the entire IDE)
	const reloadCommand = vscode.commands.registerCommand('robert.reload', async () => {
		await errorHandler.executeWithErrorHandling(async () => {
			outputManager.appendLine('[Robert] 🔄 Reloading extension...');
			await reloadExtension(outputManager, errorHandler);
		}, 'robert.reload command');
	});
	context.subscriptions.push(reloadCommand);

	// Register command to open in editor
	const openInEditorCommand = vscode.commands.registerCommand('robert.openInEditor', async () => {
		await errorHandler.executeWithErrorHandling(async () => {
			await webviewProvider.createWebviewPanel();
		}, 'robert.openInEditor');
	});
	context.subscriptions.push(openInEditorCommand);

	// Robert's own settings dialog (it links to VS Code's Settings UI too)
	const openSettingsCommand = vscode.commands.registerCommand('robert.openSettings', async () => {
		await errorHandler.executeWithErrorHandling(async () => {
			await webviewProvider.showSettings();
		}, 'robert.openSettings');
	});
	context.subscriptions.push(openSettingsCommand);

	// Store the API token / key of the active connection in the OS keychain from the
	// command palette (also linked from the native Settings UI, which cannot edit secrets).
	context.subscriptions.push(
		vscode.commands.registerCommand('robert.setApiToken', async () => {
			await errorHandler.executeWithErrorHandling(async () => {
				await credentialsReady;
				const kind = settingsManager.getSetting('provider');
				const status = settingsManager.getCredentialStatus(kind);
				const what = kind === 'jira' ? 'Jira API token' : 'Rally API key';
				if (!status.connectionComplete) {
					const action = await vscode.window.showWarningMessage(`Robert: ${status.incompleteReason ?? 'configure the connection first.'}`, 'Open Settings');
					if (action) {
						await webviewProvider.showSettings();
					}
					return;
				}
				const value = await vscode.window.showInputBox({
					title: `Robert: ${what}`,
					prompt: `Stored in the OS keychain for ${status.connectionLabel}${status.stored ? ' (replaces the stored one)' : ''}`,
					password: true,
					ignoreFocusOut: true,
					validateInput: input => (input.trim() ? undefined : 'Enter a value')
				});
				if (value === undefined) {
					return;
				}
				// The token belongs to the connection shown in the prompt: refuse to store it
				// if settings changed meanwhile (e.g. in another window) and it now points elsewhere.
				if (settingsManager.getSetting('provider') !== kind || settingsManager.getCredentialStatus(kind).secretKey !== status.secretKey) {
					vscode.window.showWarningMessage(`Robert: the ${kind === 'jira' ? 'Jira' : 'Rally'} connection changed while you were typing, so the ${what} was not stored. Run the command again.`);
					return;
				}
				await SettingsService.forExtensionPath(context.extensionPath).setCredential(kind, value);
				vscode.window.showInformationMessage(`Robert: ${what} stored in the OS keychain.`);
			}, 'robert.setApiToken');
		})
	);

	// Register command used by the status bar to open a small, lightweight popover
	const openStatusPanelCommand = vscode.commands.registerCommand('robert.openStatusPanel', async () => {
		await errorHandler.executeWithErrorHandling(async () => {
			await vscode.commands.executeCommand('workbench.view.extension.robert');
		}, 'robert.openStatusPanel command');
	});
	context.subscriptions.push(openStatusPanelCommand);

	// Browser-like history navigation. These commands let the user map the mouse
	// side buttons (via IDE keybindings or the mouse driver software) to back/forward,
	// since webviews can't reliably capture the physical mouse back/forward buttons.
	context.subscriptions.push(
		vscode.commands.registerCommand('robert.goBack', () => {
			errorHandler.executeWithErrorHandlingSync(() => webviewProvider.navigateHistory('back'), 'robert.goBack command');
		})
	);
	context.subscriptions.push(
		vscode.commands.registerCommand('robert.goForward', () => {
			errorHandler.executeWithErrorHandlingSync(() => webviewProvider.navigateHistory('forward'), 'robert.goForward command');
		})
	);

	// Command to reveal the Output channel
	context.subscriptions.push(vscode.commands.registerCommand('robert.showOutput', () => outputManager.show()));

	// Create and setup status bar item
	const statusBarItem = createStatusBarItem(context, errorHandler);
	globalStatusBarItem = statusBarItem;
	context.subscriptions.push(statusBarItem);

	// Changing the provider, its connection or its credential reloads all data. Debounced:
	// the settings dialog saves field by field, so editing a connection fires several changes.
	const connectionKeys = ['robert.provider', ...connectionSettingKeys(readSettingsSchemaSafely(context.extensionPath))];
	let reloadTimer: ReturnType<typeof setTimeout> | undefined;
	const scheduleReload = (reason: string) => {
		clearTimeout(reloadTimer);
		reloadTimer = setTimeout(() => {
			outputManager.appendLine(`[Robert] 🔀 ${reason} (provider: ${getProviderLabel()}); reloading data`);
			// Refresh in place: replaying the intro would close the settings dialog.
			reloadExtension(outputManager, errorHandler, { replayIntro: false }).catch(error => errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'connectionChange'));
		}, 800);
	};
	context.subscriptions.push(new vscode.Disposable(() => clearTimeout(reloadTimer)));

	// Refresh status bar when sprint-days setting changes
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration('robert.statusBarShowSprintDaysLeft')) {
				updateStatusBarItem(statusBarItem, 'idle', errorHandler);
			}
			if (e.affectsConfiguration('robert.debugMode')) {
				webviewProvider.broadcastTestTabVisibility();
			}
			if (connectionKeys.some(key => e.affectsConfiguration(key))) {
				scheduleReload('Connection settings changed');
			}
		})
	);
	// Only after the startup migration, which stores credentials itself.
	void credentialsReady.then(() => {
		context.subscriptions.push(
			credentialStore.onDidChange(key => {
				if (key === settingsManager.getCredentialStatus(getActiveProvider()).secretKey) {
					scheduleReload('API credential changed');
				}
			})
		);
	});

	// Refresh "X days left" every hour (uses in-memory jiraData only, no API)
	context.subscriptions.push(scheduleStatusBarUpdateHourly(statusBarItem, errorHandler));

	// Commands used by interactive tooltip links
	context.subscriptions.push(
		vscode.commands.registerCommand('robert.toggleAllFiles', () => {
			errorHandler.executeWithErrorHandlingSync(() => {
				robertPopoverState.allFiles = !robertPopoverState.allFiles;
				// Re-render tooltip to reflect the new state
				updateStatusBarItem(statusBarItem, 'idle', errorHandler);
			}, 'robert.toggleAllFiles command');
		}),
		vscode.commands.registerCommand('robert.toggleNextEdit', () => {
			errorHandler.executeWithErrorHandlingSync(() => {
				robertPopoverState.nextEditSuggestions = !robertPopoverState.nextEditSuggestions;
				// Re-render tooltip to reflect the new state
				updateStatusBarItem(statusBarItem, 'idle', errorHandler);
			}, 'robert.toggleNextEdit command');
		}),
		vscode.commands.registerCommand('robert.snooze', (minutes: number = 5) => {
			errorHandler.executeWithErrorHandlingSync(() => {
				const now = Date.now();
				robertPopoverState.snoozedUntil = now + minutes * 60 * 1000;
				updateStatusBarItem(statusBarItem, 'idle', errorHandler);
				vscode.window.showInformationMessage(`Robert snoozed for ${minutes} minutes`);
			}, 'robert.snooze command');
		})
	);

	// Log successful activation
	errorHandler.logWarning('Extension activated', 'Extension Activation');
}

function createStatusBarItem(context: vscode.ExtensionContext, errorHandler: ErrorHandler): vscode.StatusBarItem {
	const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 30);

	// Initialize with default state
	updateStatusBarItem(statusBarItem, 'idle', errorHandler);

	return statusBarItem;
}

const STATUS_BAR_NO_SPRINT_TEXT = 'Robert';
const STATUS_BAR_SPRINT_ICON = '$(calendar)';

const ONE_HOUR_MS = 60 * 60 * 1000;

/** Schedules status bar refresh every hour so "X days left" stays correct. Uses in-memory jiraData only. */
function scheduleStatusBarUpdateHourly(item: vscode.StatusBarItem, errorHandler: ErrorHandler): vscode.Disposable {
	const intervalId = setInterval(() => {
		updateStatusBarItem(item, 'idle', errorHandler);
	}, ONE_HOUR_MS);

	return new vscode.Disposable(() => clearInterval(intervalId));
}

function getStatusBarIdleContent(): { text: string; daysLeft: number | null } {
	try {
		const settingsManager = SettingsManager.getInstance();
		if (!settingsManager.getSetting('statusBarShowSprintDaysLeft')) {
			return { text: STATUS_BAR_NO_SPRINT_TEXT, daysLeft: null };
		}
		const iterations = activeData().iterations ?? [];
		const today = new Date();
		today.setHours(0, 0, 0, 0);

		const activeIterations = iterations.filter((it: Iteration) => {
			const startDate = it.startDate ? new Date(it.startDate) : null;
			const endDate = it.endDate ? new Date(it.endDate) : null;
			if (startDate) startDate.setHours(0, 0, 0, 0);
			if (endDate) endDate.setHours(0, 0, 0, 0);
			if (startDate && endDate) {
				return today >= startDate && today <= endDate;
			}
			if (startDate && !endDate) return today >= startDate;
			if (!startDate && endDate) return today <= endDate;
			return false;
		});

		const currentSprint = activeIterations.length === 0 ? undefined : activeIterations.length === 1 ? activeIterations[0] : (activeIterations.find((it: Iteration) => it.name.toLowerCase().includes('sprint')) ?? activeIterations[0]);

		if (!currentSprint || !currentSprint.endDate) {
			return { text: STATUS_BAR_NO_SPRINT_TEXT, daysLeft: null };
		}

		const endDate = new Date(currentSprint.endDate);
		endDate.setHours(0, 0, 0, 0);
		const daysLeft = Math.ceil((endDate.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
		const daysLeftLabel = daysLeft === 0 ? 'Last day!' : daysLeft === 1 ? '1 day left' : `${daysLeft} days left`;
		const sprintLabel = `${STATUS_BAR_SPRINT_ICON} ${currentSprint.name} · ${daysLeftLabel}`;
		return { text: sprintLabel, daysLeft };
	} catch {
		return { text: STATUS_BAR_NO_SPRINT_TEXT, daysLeft: null };
	}
}

function getStatusBarIdleBackgroundColor(daysLeft: number | null): vscode.ThemeColor | undefined {
	if (daysLeft === null) return undefined;
	if (daysLeft <= 3) return new vscode.ThemeColor('statusBarItem.errorBackground');
	if (daysLeft <= 5) return new vscode.ThemeColor('statusBarItem.warningBackground');
	return undefined;
}

function updateStatusBarItem(item: vscode.StatusBarItem, state: string, errorHandler: ErrorHandler) {
	try {
		switch (state) {
			case 'idle': {
				const { text: idleText, daysLeft } = getStatusBarIdleContent();
				item.text = idleText;
				const tooltipSprint = daysLeft === 0 ? `Sprint cutoff Today!` : daysLeft === 1 ? `Sprint cutoff Tomorrow!` : `Sprint cutoff in ${daysLeft} days`;
				item.tooltip = idleText === STATUS_BAR_NO_SPRINT_TEXT ? `Robert Extension - Ready | Click to open panel` : `${tooltipSprint} | Click to open panel`;
				item.backgroundColor = getStatusBarIdleBackgroundColor(daysLeft);
				break;
			}
			case 'active':
				item.text = `Robert $(check)`;
				item.tooltip = `Robert Extension - Panel is open | Click to focus`;
				item.backgroundColor = new vscode.ThemeColor('statusBarItem.activeBackground');
				break;
			case 'busy':
				item.text = `Robert $(sync~spin)`;
				item.tooltip = `Robert Extension - Processing... | Click to open`;
				item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
				break;
			case 'error':
				item.text = `Robert $(error)`;
				item.tooltip = `Robert Extension - Error occurred | Click for details`;
				item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
				break;
		}

		// Build interactive tooltip similar to a small anchored popover
		item.tooltip = buildStatusTooltip(errorHandler);

		// Clicking the status bar: show the panel
		item.command = 'robert.openMainView';
		item.show();
	} catch (error) {
		errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'updateStatusBarItem');
	}
}

function buildStatusTooltip(errorHandler: ErrorHandler): vscode.MarkdownString {
	try {
		const md = new vscode.MarkdownString(undefined, true);
		md.isTrusted = true;

		const checked = (on: boolean) => (on ? '$(check)' : '$(circle-slash)');
		const pad = (s: string) => `&nbsp;&nbsp;${s}`;

		// Encode args helper for command markdown links
		const enc = (args: unknown[]) => encodeURIComponent(JSON.stringify(args));

		const allFilesLink = `command:robert.toggleAllFiles?${enc([])}`;
		const nextEditLink = `command:robert.toggleNextEdit?${enc([])}`;
		const snooze5Link = `command:robert.snooze?${enc([5])}`;

		const snoozed = robertPopoverState.snoozedUntil > Date.now();
		const snoozeLabel = snoozed ? `Snoozed until ${new Date(robertPopoverState.snoozedUntil).toLocaleTimeString()}` : 'Snooze (5 min)';

		md.appendMarkdown('**Robert**  ');
		md.appendMarkdown(`[$${checked(robertPopoverState.allFiles)}](${allFilesLink}) ${pad('All files')}\n\n`);
		md.appendMarkdown(`[$${checked(robertPopoverState.nextEditSuggestions)}](${nextEditLink}) ${pad('Next edit suggestions')}\n\n`);
		md.appendMarkdown(`[Snooze](${snooze5Link} "Hide for 5 minutes") ${pad(snoozeLabel)}\n`);

		return md;
	} catch (error) {
		errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'buildStatusTooltip');
		return new vscode.MarkdownString('Error building tooltip');
	}
}

/**
 * Close any previously opened Robert editors to prevent accumulation on extension reload
 * This ensures that when the extension is reloaded, old editor tabs don't pile up
 */
function closeExistingRobertEditors(outputManager: OutputChannelManager): void {
	try {
		// Get all open editor tabs
		const allTabs = vscode.window.tabGroups.all.flatMap(group => group.tabs);

		// Filter for Robert editor tabs (look for 'Robert' in the tab name)
		const robertEditorTabs = allTabs.filter(tab => {
			// Check if the tab is a Robert editor by looking at the tab label
			const label = tab.label || '';
			return label.includes('Robert') || label === 'robert';
		});

		if (robertEditorTabs.length > 0) {
			outputManager.appendLine(`[Robert] Found ${robertEditorTabs.length} existing Robert editor tab(s). Closing them to prevent accumulation...`);

			// Close each Robert editor tab
			for (const tab of robertEditorTabs) {
				vscode.window.tabGroups.close(tab).then(
					() => {
						outputManager.appendLine(`[Robert] ✅ Closed editor tab: ${tab.label}`);
					},
					error => {
						outputManager.appendLine(`[Robert] ⚠️  Error closing editor tab ${tab.label}: ${error instanceof Error ? error.message : String(error)}`);
					}
				);
			}
		} else {
			outputManager.appendLine('[Robert] No existing Robert editor tabs found. Clean slate!');
		}
	} catch (error) {
		outputManager.appendLine(`[Robert] ⚠️  Error while checking for existing Robert editors: ${error instanceof Error ? error.message : String(error)}`);
	}
}

/**
 * Enable additional features when running in debug mode
 */
function enableDebugFeatures(context: vscode.ExtensionContext, outputManager: OutputChannelManager, _webviewProvider: RobertWebviewProvider): void {
	outputManager.appendLine(`[Robert] Extension Path: ${context.extensionPath}`);
	outputManager.appendLine(`[Robert] Extension Mode: ${vscode.ExtensionMode[context.extensionMode]}`);
	outputManager.appendLine(`[Robert] Debug mode: Verbose logging enabled`);
}

export function deactivate() {
	// This function is called when the extension is deactivated
	// Cleanup can go here if needed

	// Log extension deactivation to output
	const outputManager = OutputChannelManager.getInstance();
	outputManager.appendLine('[Robert] 🚫 EXTENSION DEACTIVATED');
	outputManager.appendLine(`[Robert] Time: ${new Date().toISOString()}`);
	outputManager.appendLine('[Robert] ---');
	// Note: Not showing output channel on deactivation to avoid annoying users
}

// Lightweight floating popover using QuickPick (closest to a small panel)
function _showStatusPopover(webviewProvider: RobertWebviewProvider) {
	try {
		const qp = vscode.window.createQuickPick();
		qp.title = 'Robert';
		qp.placeholder = 'Robert — quick summary';
		qp.matchOnDetail = true;
		qp.matchOnDescription = true;

		qp.items = [
			{
				label: '$(organization) Robert',
				description: 'Extension active',
				detail: 'You can open the full panel or the sidebar view'
			},
			{
				label: '$(rocket) Open full panel',
				description: 'Webview in a new tab',
				detail: ''
			},
			{
				label: '$(sidebar-expand) Open sidebar view',
				description: 'Show the Robert container view',
				detail: ''
			}
		];

		// Add a button to open the full panel quickly
		qp.buttons = [
			{
				iconPath: new vscode.ThemeIcon('screen-full'),
				tooltip: 'Open full panel'
			}
		];

		const accept = () => {
			try {
				const picked = qp.selectedItems[0];
				if (!picked) {
					qp.hide();
					qp.dispose();
					return;
				}
				if (picked.label.includes('Open full panel')) {
					webviewProvider.createWebviewPanel();
				} else if (picked.label.includes('Open sidebar view')) {
					vscode.commands.executeCommand('workbench.view.extension.robert.mainView');
				}
				qp.hide();
				qp.dispose();
			} catch (error) {
				const errorHandler = ErrorHandler.getInstance();
				errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'showStatusPopover.accept');
				qp.hide();
				qp.dispose();
			}
		};

		qp.onDidAccept(accept);
		qp.onDidTriggerItemButton(() => {
			try {
				webviewProvider.createWebviewPanel();
				qp.hide();
				qp.dispose();
			} catch (error) {
				const errorHandler = ErrorHandler.getInstance();
				errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'showStatusPopover.button');
				qp.hide();
				qp.dispose();
			}
		});
		qp.onDidTriggerButton(() => {
			try {
				webviewProvider.createWebviewPanel();
				qp.hide();
				qp.dispose();
			} catch (error) {
				const errorHandler = ErrorHandler.getInstance();
				errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'showStatusPopover.button');
				qp.hide();
				qp.dispose();
			}
		});

		qp.show();
	} catch (error) {
		const errorHandler = ErrorHandler.getInstance();
		errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'showStatusPopover');
	}
}
