import * as vscode from 'vscode';
import { ErrorHandler } from './ErrorHandler';
import { clearProjectScopedData, getActiveProvider, getCurrentUser, getProjects, getIterations, getProviderLabel, loadSiteProjectsIfNeeded, setProviderBroadcaster, validateConfiguration } from './libs/provider';
import { getProjectScopeState, hasPendingSiteSelection, initProjectScope, setActiveProjects, setProjectPresentation } from './libs/provider/projectScope';
import { initProjectColors } from './libs/provider/projectColors';
import { initProjectPresentation } from './libs/provider/projectPresentation';
import { SettingsManager } from './SettingsManager';
import { CollaborationClient } from './libs/collaboration/collaborationClient';
import { WebSocketClient } from './libs/collaboration/websocketClient';
import { WebviewContentManager } from './webview/WebviewContentManager';
import { WebviewMessageDispatcher } from './webview/messageHandlers/WebviewMessageDispatcher';
import { isTestTabEnabled } from './utils/devMode';
import { HolidayService } from './libs/holidayService';
import { CredentialStore } from './settings/CredentialStore';
import { SettingsService } from './settings/SettingsService';

export class RobertWebviewProvider implements vscode.WebviewViewProvider, vscode.CustomTextEditorProvider {
	public static readonly viewType = 'robert.mainView';
	public static readonly editorType = 'robert.editor';

	private _disposables: vscode.Disposable[] = [];
	private _currentPanel: vscode.WebviewPanel | undefined;
	private _currentView?: vscode.WebviewView;
	// Message listener currently bound to the activity bar view (intro screen or
	// main UI). Disposed before binding a new one so reloads don't stack handlers.
	private _viewMessageListener?: vscode.Disposable;
	private _errorHandler: ErrorHandler;
	private _settingsManager: SettingsManager;
	private _collaborationClient: CollaborationClient;
	private _websocketClient: WebSocketClient;
	private _contentManager: WebviewContentManager;
	private _messageDispatcher: WebviewMessageDispatcher;

	// Debug mode state
	private _isDebugMode: boolean = false;

	// Whether the main UI (React) of the activity bar view has mounted and can receive
	// messages, and whether the settings dialog should open as soon as it does.
	private _viewUiReady = false;
	private _pendingShowSettings = false;

	// Whether the intro video has already been shown in this extension-host session.
	// Resets on every extension restart (in-memory only, not persisted), so the
	// video plays once each time the activity bar view is first opened after a restart.
	private _introVideoShown: boolean = false;

	// Jira data computed by the latest prefetch, ready to inject into the main UI's
	// initial HTML so it renders without a loading spinner. Mirrors the
	// `iterationsLoaded` message payload. Undefined until a prefetch succeeds.
	private _preloadedData?: {
		iterations: unknown[];
		currentUser: unknown;
		holidays: unknown[];
		collaborationEnabled: boolean;
		provider: 'jira' | 'rally';
		projectScope: { projects: string[]; active: string[] | null; colors: Record<string, number>; customColors: Record<string, string> };
		devMode: boolean;
		debugMode: boolean;
	};

	// Resolves when the in-flight prefetch finishes (success or failure), so the
	// main view can briefly wait for warm preloaded data before rendering.
	// Stays set after it settles; `_prefetchRunning` is what a later call joins on.
	private _prefetchInFlight?: Promise<void>;
	private _prefetchRunning = false;
	// A reload starts a new generation so a prefetch it replaced cannot publish stale data.
	private _prefetchGeneration = 0;

	constructor(
		private readonly _extensionUri: vscode.Uri,
		private readonly _context: vscode.ExtensionContext
	) {
		this._errorHandler = ErrorHandler.getInstance();
		this._settingsManager = SettingsManager.getInstance();
		this._collaborationClient = CollaborationClient.getInstance();
		this._websocketClient = WebSocketClient.getInstance();
		this._contentManager = new WebviewContentManager(this._extensionUri, this._errorHandler);
		this._messageDispatcher = new WebviewMessageDispatcher(this._errorHandler, this._collaborationClient, this._context);
		// Restore the project selected in the project selector (per workspace) before any data loads.
		initProjectScope(this._context.workspaceState);
		// Project colours are per user (globalState): a project keeps its colour in every workspace.
		initProjectColors(this._context.globalState);
		initProjectPresentation(this._context.globalState);

		this.initializeCollaboration();
		this.watchSettingsChanges();
	}

	/**
	 * Keeps open settings dialogs in sync with changes made elsewhere (VS Code's
	 * Settings UI, settings.json, another window, the keychain).
	 */
	private watchSettingsChanges(): void {
		const settingsService = SettingsService.forExtensionPath(this._context.extensionPath);
		const broadcastState = () => this.broadcastToWebviews({ ...settingsService.buildState() });
		this._disposables.push(
			vscode.workspace.onDidChangeConfiguration(event => {
				if (event.affectsConfiguration('robert')) {
					broadcastState();
				}
			}),
			CredentialStore.getInstance().onDidChange(broadcastState)
		);
	}

	/**
	 * Opens Robert's settings dialog (robert.openSettings): in the editor panel when
	 * it is the active one, otherwise in the activity bar view / main window, which
	 * is revealed first. If that UI is not mounted yet (first opening, intro video),
	 * the dialog opens as soon as it is.
	 */
	public async showSettings(): Promise<void> {
		const message = { command: 'showSettings' };
		if (this._currentPanel?.active) {
			await this._currentPanel.webview.postMessage(message);
			return;
		}
		if (!this._currentView?.visible) {
			await vscode.commands.executeCommand('workbench.view.extension.robert');
		}
		if (this._currentView && this._viewUiReady) {
			await this._currentView.webview.postMessage(message);
		} else {
			this._pendingShowSettings = true;
		}
	}

	/**
	 * Maps technical collaboration/HTTP errors to user-friendly messages for the UI.
	 */
	private getCollaborationErrorMessage(error: unknown): string {
		const raw = error instanceof Error ? error.message : String(error);
		if (/HTTP 502|502 Bad Gateway/i.test(raw)) {
			return 'The collaboration server is not available. Check that the server is running and the URL is correct.';
		}
		if (/HTTP 503|503 Service Unavailable/i.test(raw)) {
			return 'The collaboration service is temporarily unavailable. Try again later.';
		}
		if (/HTTP 504|504 Gateway Timeout/i.test(raw)) {
			return 'The collaboration server took too long to respond. Try again later.';
		}
		if (/HTTP 404|404 Not Found/i.test(raw)) {
			return 'The collaboration service was not found. Check the server URL.';
		}
		if (/fetch failed|ECONNREFUSED|ENOTFOUND|network/i.test(raw)) {
			return 'Could not connect to the collaboration server. Check the URL and your network.';
		}
		if (/Collaboration server URL not configured/i.test(raw)) {
			return 'Collaboration server URL is not set. Configure it in extension settings.';
		}
		if (/Jira User ID is required/i.test(raw)) {
			return 'Jira user is required for collaboration. Ensure you are signed in to Jira.';
		}
		return raw || 'Something went wrong with the collaboration service.';
	}

	private async initializeCollaboration(): Promise<void> {
		await this._errorHandler.executeWithErrorHandling(async () => {
			const settings = this._settingsManager.getSettings();

			// Always set server URL and user info, even if collaboration is disabled
			// This ensures they're available if the user enables collaboration later
			this._collaborationClient.setServerUrl(settings.collaborationServerUrl);
			this._websocketClient.setServerUrl(settings.collaborationServerUrl);

			const { userId: jiraUserId, displayName } = await this.resolveCollaborationIdentity();

			// Set user info for collaboration clients
			this._collaborationClient.setUserInfo(jiraUserId, displayName);
			this._websocketClient.setUserInfo(jiraUserId, displayName);

			// Only connect WebSocket if collaboration is enabled
			if (!settings.collaborationEnabled) {
				this._errorHandler.logInfo('Collaboration features disabled, user info configured but not connecting', 'RobertWebviewProvider.initializeCollaboration');
				return;
			}

			// Connect WebSocket if auto-connect is enabled
			if (settings.collaborationAutoConnect) {
				try {
					await this._websocketClient.connect();
					this._websocketClient.subscribeNotifications();

					// Setup WebSocket event handlers
					this._websocketClient.on('notification:new', (data: any) => {
						this.broadcastToWebviews({
							command: 'collaborationNewNotification',
							notification: data.notification
						});
					});

					this._websocketClient.on('message:new', (data: any) => {
						this.broadcastToWebviews({
							command: 'collaborationNewMessage',
							message: data.message
						});
					});

					this._websocketClient.on('message:updated', (data: any) => {
						this.broadcastToWebviews({
							command: 'collaborationMessageUpdated',
							message: data.message
						});
					});

					this._errorHandler.logInfo('Collaboration WebSocket connected successfully', 'RobertWebviewProvider.initializeCollaboration');
				} catch (wsError) {
					this._errorHandler.logWarning(`Failed to connect WebSocket: ${wsError instanceof Error ? wsError.message : String(wsError)}`, 'RobertWebviewProvider.initializeCollaboration');
				}
			}
		}, 'RobertWebviewProvider.initializeCollaboration');
	}

	/**
	 * Identity used by the collaboration clients: the active provider's current
	 * user, or a machine-local fallback when it can't be retrieved.
	 */
	private async resolveCollaborationIdentity(): Promise<{ userId: string; displayName: string }> {
		let userId = '';
		let displayName = 'Unknown User';

		try {
			const userResult = await getCurrentUser();
			if (userResult?.user) {
				userId = userResult.user.objectId || userResult.user.userName || '';
				displayName = userResult.user.displayName || userResult.user.userName || 'Unknown User';
				this._errorHandler.logInfo(`${getProviderLabel()} user retrieved: ${displayName} (${userId})`, 'RobertWebviewProvider.resolveCollaborationIdentity');
			}
		} catch (error) {
			this._errorHandler.logWarning(`Failed to get ${getProviderLabel()} user: ${error instanceof Error ? error.message : String(error)}`, 'RobertWebviewProvider.resolveCollaborationIdentity');
		}

		// Fallback: Use machine username if the provider user is not available
		if (!userId) {
			const os = await import('os');
			userId = `local-${os.userInfo().username}`;
			displayName = os.userInfo().username || 'Local User';
			this._errorHandler.logWarning(`${getProviderLabel()} user not available, using fallback: ${displayName} (${userId})`, 'RobertWebviewProvider.resolveCollaborationIdentity');
		}

		return { userId, displayName };
	}

	/**
	 * Rebinds the collaboration clients to the active provider's user (after a
	 * provider switch or a reload) and, if the WebSocket is connected,
	 * reconnects it so the server authenticates the new identity. Event handlers
	 * registered on the WebSocket client survive the reconnection.
	 */
	public async refreshCollaborationIdentity(): Promise<void> {
		await this._errorHandler.executeWithErrorHandling(async () => {
			const { userId, displayName } = await this.resolveCollaborationIdentity();
			this._collaborationClient.setUserInfo(userId, displayName);
			const wasConnected = this._websocketClient.isConnected();
			this._websocketClient.setUserInfo(userId, displayName);

			if (wasConnected) {
				this._websocketClient.disconnect();
				await this._websocketClient.connect();
				this._websocketClient.subscribeNotifications();
				this._errorHandler.logInfo(`Collaboration WebSocket reconnected as ${displayName} (${userId})`, 'RobertWebviewProvider.refreshCollaborationIdentity');
			} else {
				this._errorHandler.logInfo(`Collaboration identity set to ${displayName} (${userId})`, 'RobertWebviewProvider.refreshCollaborationIdentity');
			}
		}, 'RobertWebviewProvider.refreshCollaborationIdentity');
	}

	private broadcastToWebviews(message: Record<string, unknown>): void {
		if (this._currentView) {
			Promise.resolve(this._currentView.webview.postMessage(message)).catch((err: unknown) => {
				this._errorHandler.logWarning(`Failed to post message to view: ${err}`, 'RobertWebviewProvider.broadcastToWebviews');
			});
		}
		if (this._currentPanel) {
			Promise.resolve(this._currentPanel.webview.postMessage(message)).catch((err: unknown) => {
				this._errorHandler.logWarning(`Failed to post message to panel: ${err}`, 'RobertWebviewProvider.broadcastToWebviews');
			});
		}
	}

	/**
	 * Trigger browser-like history navigation (back/forward) in the webview.
	 * Invoked by the robert.goBack / robert.goForward commands so the mouse side
	 * buttons can be mapped to them from the IDE keybindings or the mouse software.
	 */
	public navigateHistory(direction: 'back' | 'forward'): void {
		const message = { command: 'navigateHistory', direction };
		// Target a single surface so that having both the activity-bar view and the
		// editor panel open doesn't navigate both (each keeps its own history) and
		// desync them. Prefer the active panel, then the visible view, else broadcast.
		if (this._currentPanel?.active) {
			Promise.resolve(this._currentPanel.webview.postMessage(message)).catch(() => undefined);
		} else if (this._currentView?.visible) {
			Promise.resolve(this._currentView.webview.postMessage(message)).catch(() => undefined);
		} else {
			this.broadcastToWebviews(message);
		}
	}

	/**
	 * Set debug mode state
	 */
	public setDebugMode(_isDebug: boolean): void {
		this._isDebugMode = _isDebug;
	}

	/**
	 * Implement CustomTextEditorProvider interface (required but not used)
	 */
	public async resolveCustomTextEditor(document: vscode.TextDocument, _webviewPanel: vscode.WebviewPanel, _token: vscode.CancellationToken): Promise<void> {
		await this._errorHandler.executeWithErrorHandling(async () => {
			// This is a placeholder implementation; not currently used
		}, 'resolveCustomTextEditor');
	}

	/**
	 * Prefetch provider data so the main UI can render from cache.
	 * Activation and the welcome animation share one fetch: a call made while one
	 * is running joins it, so the animation does not start the query again.
	 * `reload` always starts over, because the caches were just cleared.
	 */
	public prefetchJiraData(trigger: string = 'activation'): Promise<void> {
		if (trigger !== 'reload' && this._prefetchRunning && this._prefetchInFlight) {
			this._errorHandler.logDebug(`Joining in-flight provider prefetch (${trigger})`, 'RobertWebviewProvider.prefetchJiraData');
			return this._prefetchInFlight;
		}

		// Drop data preloaded by an earlier prefetch: it may belong to another
		// provider or configuration, and this run might skip without replacing it.
		this._preloadedData = undefined;
		this._prefetchRunning = true;
		const generation = ++this._prefetchGeneration;
		const run = this._errorHandler.executeWithErrorHandling(async () => {
			// API credentials are loaded asynchronously from the OS keychain.
			await CredentialStore.getInstance().whenReady();
			const settings = this._settingsManager.getSettings();
			if (!settings.autoRefresh) {
				return;
			}

			this._errorHandler.logDebug(`Prefetching ${getProviderLabel()} data (${trigger})`, 'RobertWebviewProvider.prefetchJiraData');

			this._errorHandler.logDebug(`Starting ${getProviderLabel()} configuration validation...`, 'RobertWebviewProvider.prefetchJiraData');
			const validation = await validateConfiguration();

			if (!validation.isValid) {
				this._errorHandler.logWarning(`Skipping ${getProviderLabel()} prefetch: ${validation.errors.join(', ')}`, 'RobertWebviewProvider.prefetchJiraData');
				return;
			}

			// Fetch everything the main UI needs on first render, mirroring the
			// `iterationsLoaded` payload built by JiraMessageHandler.handleLoadIterations,
			// so the result can be injected directly into the initial HTML.
			const holidayService = HolidayService.getInstance();
			const currentYear = new Date().getFullYear();
			// A stored site selection only applies once the site list is loaded (stale keys pruned), so
			// then the sprints wait for the list; otherwise both load together.
			const siteFirst = hasPendingSiteSelection();
			if (siteFirst) {
				this._errorHandler.logInfo('Loading the Jira site projects before the sprints, to apply the stored site selection', 'RobertWebviewProvider.prefetchJiraData');
			}
			const siteList = loadSiteProjectsIfNeeded();
			const [projectsResult, iterationsResult, userResult, holidays] = await Promise.all([getProjects(), siteFirst ? siteList.then(() => getIterations()) : getIterations(), getCurrentUser(), holidayService.getHolidays(currentYear, 'ES'), siteList]);

			if (generation !== this._prefetchGeneration) {
				return;
			}
			if (iterationsResult?.iterations) {
				this._preloadedData = {
					iterations: iterationsResult.iterations,
					currentUser: userResult?.user || null,
					holidays: holidays || [],
					collaborationEnabled: this._settingsManager.getSetting('collaborationEnabled') || false,
					provider: this._settingsManager.getSetting('provider'),
					projectScope: getProjectScopeState(),
					devMode: isTestTabEnabled(),
					debugMode: this._settingsManager.getSetting('debugMode')
				};
			}

			this._errorHandler.logDebug(`Prefetch completed: ${projectsResult?.count ?? 0} projects, ${iterationsResult?.count ?? 0} iterations`, 'RobertWebviewProvider.prefetchJiraData');
		}, 'RobertWebviewProvider.prefetchJiraData');

		const tracked = run
			.then(() => undefined)
			.finally(() => {
				if (this._prefetchInFlight === tracked) {
					this._prefetchRunning = false;
				}
			});
		this._prefetchInFlight = tracked;
		return tracked;
	}

	// WebviewView implementation (for activity bar)
	public async resolveWebviewView(webviewView: vscode.WebviewView, _context: vscode.WebviewViewResolveContext, _token: vscode.CancellationToken) {
		await this._errorHandler.executeWithErrorHandling(async () => {
			webviewView.webview.options = {
				enableScripts: true,
				localResourceRoots: [this._extensionUri]
			};

			this._currentView = webviewView;
			setProviderBroadcaster(msg => this.broadcastToWebviews(msg));
			this._errorHandler.logViewCreation('Activity Bar View', 'RobertWebviewProvider.resolveWebviewView');

			// On the first opening after an extension-host restart (or after a
			// reload), play the welcome intro video before showing the normal UI,
			// unless the user has disabled it. Subsequent openings within the same
			// session skip it.
			if (!this._introVideoShown && this._settingsManager.getSettings().showWelcomeAnimation) {
				this._introVideoShown = true;
				this._errorHandler.logInfo('Showing intro video before main UI', 'RobertWebviewProvider.resolveWebviewView');
				await this._showIntroVideoInView(webviewView);
			} else {
				this._introVideoShown = true;
				await this._renderMainView(webviewView);
			}

			// Handle view disposal
			webviewView.onDidDispose(
				() => {
					this._currentView = undefined;
					// Deregister broadcaster when all webviews are closed
					if (!this._currentView && !this._currentPanel) {
						setProviderBroadcaster(null);
					}
				},
				undefined,
				this._disposables
			);
		}, 'RobertWebviewProvider.resolveWebviewView');
	}

	/**
	 * Render the normal main UI into the activity bar view and wire up its
	 * message listener and dev-mode init.
	 */
	private async _renderMainView(webviewView: vscode.WebviewView): Promise<void> {
		// If a prefetch is still in flight (the video ended before it finished), give
		// it a brief window to complete so we can inject preloaded data and skip the
		// loading view. Cap the wait so a slow fetch never holds the last video frame:
		// the view then loads on its own and joins the same in-flight requests, so the
		// time already spent during the animation is not queried twice.
		if (this._prefetchInFlight && !this._preloadedData) {
			await new Promise<void>(resolve => {
				const handle = setTimeout(resolve, 1500);
				this._prefetchInFlight!.then(
					() => {
						clearTimeout(handle);
						resolve();
					},
					() => {
						clearTimeout(handle);
						resolve();
					}
				);
			});
		}

		const webviewId = this._generateWebviewId('activity-bar');
		const preloadedData = this._preloadedData;
		this._viewUiReady = false;
		webviewView.webview.html = await this._getHtmlForWebview(webviewView.webview, 'activity-bar', webviewId, preloadedData);
		this._preloadedData = undefined;
		// Dispose any prior listener bound to this view (a previous render or the
		// intro screen) so reloads don't stack duplicate message handlers, which
		// would otherwise cause duplicate Jira calls and "Unknown command" warnings.
		this._viewMessageListener?.dispose();
		this._viewMessageListener = this._setWebviewMessageListener(webviewView.webview, webviewId);
		this._postDevModeInit(webviewView.webview);
	}

	/**
	 * Play the intro video inside the activity bar view. When the video finishes
	 * (or fails / is skipped), swap the view's content for the normal main UI.
	 */
	private async _showIntroVideoInView(webviewView: vscode.WebviewView): Promise<void> {
		this._viewUiReady = false;
		// Start (or join) the data fetch before the video HTML is built, so it
		// overlaps both the video load and its playback. When the video ends, the
		// main view uses whatever this prefetch has already retrieved.
		void this.prefetchJiraData('intro-video');
		webviewView.webview.html = await this._getHtmlForLoading(webviewView.webview);

		let switched = false;
		const switchToMain = async (reason: string) => {
			if (switched) {
				return;
			}
			switched = true;
			this._errorHandler.logInfo(`Intro video finished (${reason}); rendering main UI`, 'RobertWebviewProvider._showIntroVideoInView');
			await this._renderMainView(webviewView);
		};

		// Dispose any listener still bound to this view from a previous render
		// (e.g. the main UI listener after a reload) before attaching the intro one.
		this._viewMessageListener?.dispose();
		const subscription = webviewView.webview.onDidReceiveMessage(async message => {
			await this._errorHandler.executeWithErrorHandling(async () => {
				switch (message?.command) {
					case 'loadingScreenReady':
						this._errorHandler.logInfo('Intro video screen is ready', 'RobertWebviewProvider._showIntroVideoInView');
						break;
					case 'videoLoadingComplete':
						subscription.dispose();
						await switchToMain('completed');
						break;
					case 'videoLoadingError':
					case 'videoPlaybackError':
						this._errorHandler.logWarning(`Intro video failed: ${message.error || message.message}`, 'RobertWebviewProvider._showIntroVideoInView');
						subscription.dispose();
						await switchToMain('error');
						break;
					default:
						break;
				}
			}, 'RobertWebviewProvider._showIntroVideoInView');
		});
		// Track the intro listener so a subsequent render/reload can dispose it.
		this._viewMessageListener = subscription;
		this._disposables.push(subscription);
	}

	/** Robert's logo for editor tabs (the stock webview tab shows a generic file icon). */
	private _panelIconPath(): { light: vscode.Uri; dark: vscode.Uri } {
		return {
			light: vscode.Uri.joinPath(this._extensionUri, 'resources', 'icons', 'robert-logo-simple.png'),
			dark: vscode.Uri.joinPath(this._extensionUri, 'resources', 'icons', 'robert-logo-simple-dark.png')
		};
	}

	public async createWebviewPanel(): Promise<vscode.WebviewPanel> {
		return (
			(await this._errorHandler.executeWithErrorHandling(async () => {
				// If panel already exists and is visible, reveal it
				if (this._currentPanel) {
					this._errorHandler.logInfo('Webview panel already exists, revealing it', 'RobertWebviewProvider.createWebviewPanel');
					this._currentPanel.reveal(vscode.ViewColumn.One);
					return this._currentPanel;
				}

				// Close any other Robert editor tabs that might be open from previous sessions
				await this._closeOtherRobertEditors();

				const panelTitle = this._isDebugMode ? 'Robert — 🐞' : 'Robert';
				const panel = vscode.window.createWebviewPanel('robert.mainPanel', panelTitle, vscode.ViewColumn.One, {
					enableScripts: true,
					retainContextWhenHidden: true,
					localResourceRoots: [this._extensionUri]
				});
				panel.iconPath = this._panelIconPath();

				this._currentPanel = panel;
				setProviderBroadcaster(msg => this.broadcastToWebviews(msg));
				this._errorHandler.logViewCreation('Webview Panel', 'RobertWebviewProvider.createWebviewPanel');

				// Generate unique ID for this webview instance
				const webviewId = this._generateWebviewId('separate-window');
				panel.webview.html = await this._getHtmlForWebview(panel.webview, 'separate-window', webviewId);

				// Handle messages from webview
				this._setWebviewMessageListener(panel.webview, webviewId);
				this._postDevModeInit(panel.webview);

				// Handle panel close
				panel.onDidDispose(
					() => {
						this._errorHandler.logViewDestruction('Webview Panel', 'RobertWebviewProvider.createWebviewPanel');
						// Clear reference when panel is closed
						this._currentPanel = undefined;
						// Deregister broadcaster when all webviews are closed
						if (!this._currentView && !this._currentPanel) {
							setProviderBroadcaster(null);
						}
					},
					undefined,
					this._disposables
				);

				// Hide Robert from activity bar and show File Explorer instead
				await this._switchFromActivityBarToFileExplorer();

				return panel;
			}, 'createWebviewPanel')) ||
			Object.assign(
				vscode.window.createWebviewPanel('robert.mainPanel', this._isDebugMode ? 'Robert — 🐞' : 'Robert', vscode.ViewColumn.One, {
					enableScripts: true,
					retainContextWhenHidden: true,
					localResourceRoots: [this._extensionUri]
				}),
				{ iconPath: this._panelIconPath() }
			)
		);
	}

	/**
	 * Hide the Robert activity bar view and switch to the File Explorer
	 * This provides a cleaner UX when opening the editor in a separate panel
	 */
	private async _switchFromActivityBarToFileExplorer(): Promise<void> {
		try {
			// Hide the Robert activity bar by switching to File Explorer
			this._errorHandler.logInfo('Switching from Robert Activity Bar to File Explorer', 'RobertWebviewProvider._switchFromActivityBarToFileExplorer');

			// Focus on the File Explorer view
			await vscode.commands.executeCommand('workbench.view.explorer');
			this._errorHandler.logInfo('✅ File Explorer is now visible in the activity bar', 'RobertWebviewProvider._switchFromActivityBarToFileExplorer');
		} catch (error) {
			// Log warning but don't fail the operation
			this._errorHandler.logWarning(`Failed to switch to File Explorer: ${error instanceof Error ? error.message : String(error)}`, 'RobertWebviewProvider._switchFromActivityBarToFileExplorer');
		}
	}

	/**
	 * Close any other Robert editor tabs that might be open (excluding the current panel)
	 * This prevents accumulation of editor tabs when the extension reloads
	 */
	private async _closeOtherRobertEditors(): Promise<void> {
		try {
			// Get all open editor tabs from all tab groups
			const allTabs = vscode.window.tabGroups.all.flatMap(group => group.tabs);

			// Filter for Robert editor tabs that are not the current panel
			const robertEditorTabs = allTabs.filter(tab => {
				// Check if it's a Robert panel/editor by checking the tab label
				const isRobertEditor = tab.label && (tab.label.includes('Robert') || tab.label === 'robert');
				const isDifferentFromCurrent = !(tab.input === this._currentPanel?.webview);

				return isRobertEditor && isDifferentFromCurrent;
			});

			if (robertEditorTabs.length > 0) {
				this._errorHandler.logInfo(`Found ${robertEditorTabs.length} other Robert editor tab(s). Closing them...`, 'RobertWebviewProvider._closeOtherRobertEditors');

				// Close each tab
				for (const tab of robertEditorTabs) {
					const result = await vscode.window.tabGroups.close(tab);
					if (result) {
						this._errorHandler.logInfo(`Closed editor tab: ${tab.label}`, 'RobertWebviewProvider._closeOtherRobertEditors');
					}
				}
			}
		} catch (error) {
			// Log warning but don't fail the operation
			this._errorHandler.logWarning(`Error closing other Robert editors: ${error instanceof Error ? error.message : String(error)}`, 'RobertWebviewProvider._closeOtherRobertEditors');
		}
	}

	/**
	 * Reveal the main webview panel if it exists but isn't visible; otherwise create it.
	 * If it's already visible, this is a no-op.
	 * Prioritizes the activity bar view over separate panels.
	 */
	public async showMainPanelIfHidden(): Promise<void> {
		await this._errorHandler.executeWithErrorHandling(async () => {
			// First priority: Check if activity bar view exists and is visible
			if (this._currentView) {
				this._errorHandler.logInfo('Activity bar view exists; ensuring it has focus', 'RobertWebviewProvider.showMainPanelIfHidden');
				// Execute command to show/focus the activity bar view
				vscode.commands.executeCommand('workbench.view.extension.robert');
				return;
			}

			// Second priority: Check if separate panel exists and is visible
			if (this._currentPanel) {
				if (this._currentPanel.visible) {
					this._errorHandler.logInfo('Main panel already visible; no action taken', 'RobertWebviewProvider.showMainPanelIfHidden');
					return;
				}
				this._errorHandler.logInfo('Revealing existing main panel', 'RobertWebviewProvider.showMainPanelIfHidden');
				this._currentPanel.reveal(vscode.ViewColumn.One);
				return;
			}

			// Fallback: Try to open activity bar view first, if that fails create a separate panel
			this._errorHandler.logInfo('No existing views found; opening activity bar view', 'RobertWebviewProvider.showMainPanelIfHidden');
			Promise.resolve(vscode.commands.executeCommand('workbench.view.extension.robert'))
				.then(() => {
					this._errorHandler.logInfo('Activity bar view opened successfully', 'RobertWebviewProvider.showMainPanelIfHidden');
				})
				.catch(async error => {
					this._errorHandler.handleError(error instanceof Error ? error : new Error(String(error)), 'showMainPanelIfHidden.activityBar');
					this._errorHandler.logInfo('Failed to open activity bar view; creating separate panel', 'RobertWebviewProvider.showMainPanelIfHidden');
					await this.createWebviewPanel();
				});
		}, 'showMainPanelIfHidden');
	}

	/**
	 * Show main view in the current webview
	 * This method is used to return to the main view from settings
	 */
	public async showMainViewInCurrentView(): Promise<void> {
		await this._errorHandler.executeWithErrorHandling(async () => {
			// Check if we have a current view (activity bar)
			if (this._currentView) {
				this._errorHandler.logInfo('Showing main view in activity bar view', 'RobertWebviewProvider.showMainViewInCurrentView');
				const webviewId = this._generateWebviewId('main');
				this._currentView.webview.html = await this._getHtmlForWebview(this._currentView.webview, 'main', webviewId);
				return;
			}

			// Check if we have a current panel (separate window)
			if (this._currentPanel) {
				this._errorHandler.logInfo('Showing main view in separate panel', 'RobertWebviewProvider.showMainViewInCurrentView');
				const webviewId = this._generateWebviewId('main');
				this._currentPanel.webview.html = await this._getHtmlForWebview(this._currentPanel.webview, 'main', webviewId);
				return;
			}

			// Fallback: show main panel if no current view exists
			this._errorHandler.logInfo('No current view found, showing main panel', 'RobertWebviewProvider.showMainViewInCurrentView');
			await this.showMainPanelIfHidden();
		}, 'showMainViewInCurrentView');
	}

	public async createLoadingPanel(): Promise<vscode.WebviewPanel> {
		return (
			(await this._errorHandler.executeWithErrorHandling(async () => {
				// If panel already exists and is visible, reveal it
				if (this._currentPanel) {
					this._currentPanel.reveal(vscode.ViewColumn.One);
					return this._currentPanel;
				}

				const loadingTitle = this._isDebugMode ? 'Robert — Loading — 🐞' : 'Robert — Loading';
				const panel = vscode.window.createWebviewPanel('robert.loading', loadingTitle, vscode.ViewColumn.One, {
					enableScripts: true,
					retainContextWhenHidden: true,
					localResourceRoots: [this._extensionUri]
				});

				this._currentPanel = panel;
				this._errorHandler.logViewCreation('Loading Panel', 'RobertWebviewProvider.createLoadingPanel');

				const loadingHtml = await this._getHtmlForLoading(panel.webview);
				panel.webview.html = loadingHtml;

				// Handle messages from loading screen
				this._setLoadingScreenMessageListener(panel.webview);

				panel.onDidDispose(
					() => {
						this._errorHandler.logViewDestruction('Loading Panel', 'RobertWebviewProvider.createLoadingPanel');
						this._currentPanel = undefined;
					},
					undefined,
					this._disposables
				);

				return panel;
			}, 'createLoadingPanel')) ||
			vscode.window.createWebviewPanel('robert.loading', this._isDebugMode ? 'Robert — Loading — 🐞' : 'Robert — Loading', vscode.ViewColumn.One, {
				enableScripts: true,
				retainContextWhenHidden: true,
				localResourceRoots: [this._extensionUri]
			})
		);
	}

	public async createLogoPanel(): Promise<vscode.WebviewPanel> {
		return (
			(await this._errorHandler.executeWithErrorHandling(async () => {
				// If panel already exists and is visible, reveal it
				if (this._currentPanel) {
					this._currentPanel.reveal(vscode.ViewColumn.One);
					return this._currentPanel;
				}

				const logoTtitle = this._isDebugMode ? 'Robert — Logo — 🐞' : 'Robert — Logo';
				const panel = vscode.window.createWebviewPanel('robert.logo', logoTtitle, vscode.ViewColumn.One, {
					enableScripts: false,
					retainContextWhenHidden: true,
					localResourceRoots: [this._extensionUri]
				});

				this._currentPanel = panel;
				this._errorHandler.logViewCreation('Logo Panel', 'RobertWebviewProvider.createLogoPanel');

				const logoHtml = await this._getHtmlForLogo(panel.webview);
				panel.webview.html = logoHtml;

				panel.onDidDispose(
					() => {
						this._errorHandler.logViewDestruction('Logo Panel', 'RobertWebviewProvider.createLogoPanel');
						this._currentPanel = undefined;
					},
					undefined,
					this._disposables
				);

				return panel;
			}, 'createLogoPanel')) ||
			vscode.window.createWebviewPanel('robert.logo', this._isDebugMode ? 'Robert — Logo — 🐞' : 'Robert — Logo', vscode.ViewColumn.One, {
				enableScripts: false,
				retainContextWhenHidden: true,
				localResourceRoots: [this._extensionUri]
			})
		);
	}

	private async _getHtmlForLoading(webview: vscode.Webview): Promise<string> {
		return this._contentManager.getHtmlForLoading(webview);
	}

	private async _getHtmlForLogo(webview: vscode.Webview): Promise<string> {
		return this._contentManager.getHtmlForLogo(webview);
	}

	private async _getHtmlForWebview(webview: vscode.Webview, context: string, webviewId?: string, preloadedData?: unknown): Promise<string> {
		return this._contentManager.getHtmlForWebview(webview, context, webviewId, preloadedData);
	}

	private _setLoadingScreenMessageListener(webview: vscode.Webview) {
		this._errorHandler.logInfo('Setting up message listener for loading screen', 'LoadingScreenMessageListener');
		webview.onDidReceiveMessage(
			async message => {
				await this._errorHandler.executeWithErrorHandling(async () => {
					this._errorHandler.logDebug(`Loading screen message received: ${message.command}`, 'LoadingScreenMessageListener');

					switch (message.command) {
						case 'loadingScreenReady':
							this._errorHandler.logInfo('Loading screen is ready', 'LoadingScreenMessageListener');
							break;
						case 'videoLoadingComplete':
							this._errorHandler.logInfo('Video playback completed - dismissing loading screen', 'LoadingScreenMessageListener');
							if (this._currentPanel) {
								this._currentPanel.dispose();
								this._currentPanel = undefined;
							}
							await this.showMainPanelIfHidden();
							break;
						case 'videoLoadingError':
						case 'videoPlaybackError':
							this._errorHandler.logWarning(`Video playback failed: ${message.error || message.message}`, 'LoadingScreenMessageListener');
							if (this._currentPanel) {
								this._currentPanel.dispose();
								this._currentPanel = undefined;
							}
							await this.showMainPanelIfHidden();
							break;
						default:
							this._errorHandler.logWarning(`Unknown loading screen message: ${message.command}`, 'LoadingScreenMessageListener');
							break;
					}
				}, 'LoadingScreenMessageListener');
			},
			undefined,
			this._disposables
		);
	}

	private _setWebviewMessageListener(webview: vscode.Webview, webviewId?: string): vscode.Disposable {
		this._errorHandler.logInfo(`Setting up message listener for webview: ${webviewId || 'unknown'}`, 'WebviewMessageListener');
		const listener = webview.onDidReceiveMessage(
			async message => {
				await this._errorHandler.executeWithErrorHandling(async () => {
					// Handlers read API credentials synchronously; make sure they are loaded.
					await CredentialStore.getInstance().whenReady();

					// The project scope is shared by every Robert view: apply it and tell all of them.
					if (message.command === 'setActiveProject') {
						const projects = Array.isArray(message.projects) ? message.projects.filter((value: unknown): value is string => typeof value === 'string' && value.trim() !== '') : typeof message.project === 'string' && message.project ? [message.project] : null;
						const state = await setActiveProjects(projects?.length ? projects : null);
						clearProjectScopedData();
						// Data preloaded for the previous scope must not be injected into a view opened later.
						this._preloadedData = undefined;
						this.broadcastToWebviews({ command: 'projectScopeChanged', ...state });
						return;
					}
					if (message.command === 'getProjectScope') {
						await loadSiteProjectsIfNeeded();
						await webview.postMessage({ command: 'projectScopeChanged', ...getProjectScopeState() });
						return;
					}
					// Order and custom colours: every view updates, and the data stays loaded.
					if (message.command === 'setProjectPresentation') {
						const state = await setProjectPresentation(message.order, message.customColors);
						this.broadcastToWebviews({ command: 'projectScopeChanged', ...state });
						return;
					}

					const handled = await this._messageDispatcher.dispatch(message.command, webview, message);

					if (message.command === 'webviewReady' && webview === this._currentView?.webview) {
						this._viewUiReady = true;
						if (this._pendingShowSettings) {
							this._pendingShowSettings = false;
							await webview.postMessage({ command: 'showSettings' });
						}
					}

					// Handle WebSocket subscriptions separately since they need WebSocket client
					if (message.command === 'subscribeCollaborationUserStory' && this._websocketClient.isConnected()) {
						this._websocketClient.subscribeUserStory(message.userStoryId);
					} else if (message.command === 'unsubscribeCollaborationUserStory' && this._websocketClient.isConnected()) {
						this._websocketClient.unsubscribeUserStory(message.userStoryId);
					}

					// Track webview focus so the Alt+Left/Right history keybindings can be
					// scoped to when Robert has focus (via the robertWebviewFocused context key).
					if (message.command === 'webviewFocusChanged') {
						void vscode.commands.executeCommand('setContext', 'robertWebviewFocused', Boolean(message.focused));
						return;
					}

					if (!handled) {
						this._errorHandler.logWarning(`Unknown message command: ${message.command}`, 'WebviewMessageListener');
					}
				}, 'WebviewMessageListener');
			},
			undefined,
			this._disposables
		);
		return listener;
	}

	/**
	 * Save state for a specific webview
	 */
	private _saveWebviewState(webviewId: string, state: unknown): void {
		this._context.globalState.update(`robert.webview.${webviewId}`, state);
		this._errorHandler.logInfo(`State saved for webview: ${webviewId}`, 'RobertWebviewProvider._saveWebviewState');
	}

	/**
	 * Get state for a specific webview
	 */
	private _getWebviewState(webviewId: string): unknown {
		return this._context.globalState.get(`robert.webview.${webviewId}`);
	}

	/**
	 * Generate a unique ID for a webview
	 */
	private _generateWebviewId(context: string): string {
		return `${context}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
	}

	private _postDevModeInit(webview: vscode.Webview): void {
		const send = () => {
			const debugMode = this._settingsManager.getSetting('debugMode');
			void webview
				.postMessage({
					command: 'devModeInit',
					devMode: isTestTabEnabled(),
					debugMode
				})
				.then(undefined, error => {
					this._errorHandler.logDebug(`Failed to post devModeInit: ${error instanceof Error ? error.message : String(error)}`, 'RobertWebviewProvider._postDevModeInit');
				});
		};

		send();
		// React may not be listening yet; retry after mount (retainContextWhenHidden can skip re-init).
		setTimeout(send, 400);
		setTimeout(send, 1200);
	}

	public broadcastTestTabVisibility(): void {
		const debugMode = this._settingsManager.getSetting('debugMode');
		this.broadcastToWebviews({
			command: 'devModeInit',
			devMode: isTestTabEnabled(),
			debugMode
		});
	}

	/**
	 * Reset and refresh all webviews after extension reload
	 * Sends a refresh message to all active webviews to reload their data.
	 * `replayIntro: false` refreshes in place even when the welcome animation is on:
	 * automatic reloads (a connection setting or token changed) must not replace the
	 * view's HTML, which would close the settings dialog the change came from.
	 */
	public async resetAndRefreshWebviews(options: { replayIntro?: boolean } = {}): Promise<void> {
		const replayIntro = options.replayIntro ?? true;
		await this._errorHandler.executeWithErrorHandling(async () => {
			this._errorHandler.logInfo('Refreshing all webviews after extension reload', 'RobertWebviewProvider.resetAndRefreshWebviews');

			// A reload counts as a fresh start: allow the welcome video to play again
			// on the next render of the activity bar view.
			this._introVideoShown = false;

			// Refresh the activity bar view. If the welcome animation is enabled,
			// replay the intro video (which also re-warms the Jira cache); otherwise
			// fall back to the lightweight in-place refresh message.
			if (this._currentView) {
				try {
					if (replayIntro && this._settingsManager.getSettings().showWelcomeAnimation) {
						this._introVideoShown = true;
						this._errorHandler.logInfo('Replaying intro video in activity bar view after reload', 'RobertWebviewProvider.resetAndRefreshWebviews');
						await this._showIntroVideoInView(this._currentView);
					} else {
						this._introVideoShown = true;
						this._errorHandler.logInfo('Refreshing activity bar webview...', 'RobertWebviewProvider.resetAndRefreshWebviews');
						await this._currentView.webview.postMessage({
							command: 'refresh',
							provider: getActiveProvider(),
							timestamp: new Date().toISOString()
						});
					}
				} catch (error) {
					this._errorHandler.logWarning(`Failed to refresh activity bar view: ${error instanceof Error ? error.message : String(error)}`, 'RobertWebviewProvider.resetAndRefreshWebviews');
				}
			}

			// Send refresh message to panel view
			if (this._currentPanel) {
				try {
					this._errorHandler.logInfo('Refreshing panel webview...', 'RobertWebviewProvider.resetAndRefreshWebviews');
					await this._currentPanel.webview.postMessage({
						command: 'refresh',
						provider: getActiveProvider(),
						timestamp: new Date().toISOString()
					});
				} catch (error) {
					this._errorHandler.logWarning(`Failed to refresh panel view: ${error instanceof Error ? error.message : String(error)}`, 'RobertWebviewProvider.resetAndRefreshWebviews');
				}
			}

			this.broadcastTestTabVisibility();
			this._errorHandler.logInfo('Webview refresh messages sent successfully', 'RobertWebviewProvider.resetAndRefreshWebviews');
		}, 'RobertWebviewProvider.resetAndRefreshWebviews');
	}

	public dispose() {
		this._errorHandler.executeWithErrorHandlingSync(() => {
			// Disconnect WebSocket
			this._websocketClient.disconnect();

			for (const disposable of this._disposables) {
				disposable.dispose();
			}
		}, 'RobertWebviewProvider.dispose');
	}
}
