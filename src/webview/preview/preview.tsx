/// <reference types="vite/client" />
/**
 * Browser preview of Robert's main view, served by the Vite dev server (`npx vite`, then
 * http://localhost:5173/, which redirects to /src/webview/preview.html).
 *
 * It stands in for what the extension host normally does before the webview starts: it injects
 * the VS Code theme variables (the same Light/Dark Modern palettes the standalone app uses), sets
 * the globals the host writes into main.html, and installs a simulated host with sample data.
 * Then it loads the real entry point (`../main`), unchanged.
 *
 * Theme: `?theme=light` or `?theme=dark`; by default it follows the system. Not part of any build.
 */
import { buildThemeCss, type ThemeKind } from '../../standalone/host/theme';
import { installMockHost } from './mockHost';
import interFontUrl from '../../../resources/fonts/Inter-Variable.woff2?url';
import jiraLogoUrl from '../../../resources/icons/jira-logo.webp?url';
import rallyLogoUrl from '../../../resources/icons/rally-logo.webp?url';
import robertLogoUrl from '../../../resources/icons/robert-logo.png?url';

const requested = new URLSearchParams(window.location.search).get('theme');
const theme: ThemeKind = requested === 'light' || requested === 'dark' ? requested : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

const style = document.createElement('style');
style.id = '_robertPreviewTheme';
style.textContent = buildThemeCss(theme);
document.head.prepend(style);
document.body.classList.add(`vscode-${theme}`);
document.body.setAttribute('data-vscode-theme-kind', `vscode-${theme}`);

window.webviewId = 'preview';
window.timestamp = new Date().toISOString();
window.interFontUri = interFontUrl;
window.jiraLogoUri = jiraLogoUrl;
window.rallyLogoUri = rallyLogoUrl;
window.rebusLogoUri = robertLogoUrl;
window.robertProvider = 'jira';

installMockHost();

void import('../main');
