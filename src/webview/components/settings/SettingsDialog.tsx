import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled, { keyframes } from 'styled-components';
import type { AboutModel, CredentialFieldModel, SettingFieldModel, SettingsResultMessage, SettingsScope, SettingsStateMessage } from '../../../settings/protocol';
import { getVsCodeApi } from '../../utils/vscodeApi';
import { getInputBorderColor, isLightTheme } from '../../utils/themeColors';
import Select from '../common/Select';
import SegmentedControl from '../common/SegmentedControl';
import Checkbox from '../common/Checkbox';
import ProjectListInput from './ProjectListInput';
import { dirtyDraft, draftKey, normalizeDraftValue, pendingConnection, pendingSettingWrites, sameSettingValue, withDrafts, type CredentialDraft, type CredentialDrafts, type PendingConnection, type SettingDraft, type SettingDrafts } from '../../utils/settingsDrafts';

/**
 * Robert's settings dialog, shared by the VS Code extension and the standalone app.
 *
 * - Opens on the `showSettings` message (robert.openSettings command, app menu).
 * - Changes stay in the dialog until Save; Cancel (or closing it) discards them.
 *   Save writes only the settings the user changed, each on its own, so it never
 *   overwrites settings changed elsewhere; the host pushes a fresh state after each.
 * - In VS Code it edits the User or the Workspace scope (Workspace by default);
 *   the standalone app only has its own settings file. Changes in both scopes
 *   are kept until Save.
 * - API credentials are write-only: on Save the value goes to the host, which
 *   stores it in the OS keychain, and never comes back. Credentials are stored
 *   after the settings, so they go to the connection the dialog shows.
 */

type FieldStatus = { state: 'saving' | 'saved' | 'error'; message?: string };

const SCOPE_LABEL: Record<SettingsScope, string> = { user: 'User', workspace: 'Workspace' };

const PROVIDER_KEY = 'robert.provider';
const PROVIDER_LABEL: Record<string, string> = { jira: 'Jira', rally: 'Rally' };
/** Group holding the connection settings (and credential) of each provider. */
const PROVIDER_GROUP: Record<string, string> = { jira: 'Jira Cloud', rally: 'Rally' };

/** Brand mark shown before the provider name. */
const ProviderLogo = styled.img`
	width: 14px;
	height: 14px;
	flex: none;
	object-fit: contain;
`;

function providerLogoUri(provider: string): string | undefined {
	if (provider === 'jira') return window.jiraLogoUri;
	if (provider === 'rally') return window.rallyLogoUri;
	return undefined;
}

type SectionId = 'provider' | 'general' | 'collaboration' | 'about';

/** Tabs of the dialog and the setting groups each one shows. Groups not listed here fall back to General. */
const SECTIONS: ReadonlyArray<{ id: SectionId; label: string; groups: string[] }> = [
	{ id: 'provider', label: 'Provider', groups: ['Provider', ...Object.values(PROVIDER_GROUP)] },
	{ id: 'general', label: 'General', groups: ['General'] },
	{ id: 'collaboration', label: 'Collaboration', groups: ['Collaboration'] },
	// No settings: version, host and links.
	{ id: 'about', label: 'About', groups: [] }
];

/** Settings holding a comma-separated project list, edited as chips (ProjectListInput). */
const JIRA_PROJECT_KEY = 'robert.jiraProjectKey';
const PROJECT_LIST_KEYS = new Set([JIRA_PROJECT_KEY, 'robert.rallyProjectName']);

const isSectionId = (value: unknown): value is SectionId => SECTIONS.some(section => section.id === value);

const sectionForGroup = (group: string): SectionId => SECTIONS.find(section => section.groups.includes(group))?.id ?? 'general';
let requestCounter = 0;
const nextRequestId = () => `settings-${Date.now()}-${++requestCounter}`;
/** A write the host never answers fails after this, so Save does not hang. */
const REQUEST_TIMEOUT_MS = 30_000;

const isSet = (value: unknown) => value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');

function formatValue(value: unknown): string {
	if (typeof value === 'boolean') return value ? 'on' : 'off';
	if (value === undefined || value === null || value === '') return '(empty)';
	return String(value);
}

/** What applies in a scope when that scope does not set the setting: lower scopes, then env var, then default. */
function inheritedFor(field: SettingFieldModel, scope: SettingsScope): { value: unknown; source: string } {
	if (scope === 'workspace' && isSet(field.values.user)) return { value: field.values.user, source: 'User settings' };
	if (field.env.isSet) return { value: field.env.value, source: field.env.name };
	return { value: field.defaultValue, source: 'default' };
}

/** Value a field shows in a scope: its own value there, or what it inherits. */
function shownValueFor(field: SettingFieldModel, scope: SettingsScope): unknown {
	const scopeValue = scope === 'workspace' ? field.values.workspace : field.values.user;
	return scopeValue !== undefined ? scopeValue : inheritedFor(field, scope).value;
}

const fadeIn = keyframes`
	from { opacity: 0; }
	to { opacity: 1; }
`;

const popIn = keyframes`
	from { opacity: 0; transform: translateY(6px) scale(0.99); }
	to { opacity: 1; transform: translateY(0) scale(1); }
`;

const Overlay = styled.div`
	position: fixed;
	inset: 0;
	z-index: 10000;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 24px 12px;
	background: rgba(0, 0, 0, 0.45);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
	animation: ${fadeIn} 0.12s ease-out;
	overflow: hidden;
`;

const Panel = styled.div`
	display: flex;
	flex-direction: column;
	width: min(760px, 100%);
	/* Fixed height so switching tabs (or providers) does not resize the dialog. Capped to the overlay so a short viewport still shows the whole dialog, centered. */
	height: min(880px, 100%);
	max-height: 100%;
	min-height: 0;
	background: var(--vscode-editor-background);
	color: var(--vscode-foreground);
	border: 1px solid var(--vscode-widget-border);
	border-radius: 8px;
	box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
	animation: ${popIn} 0.14s ease-out;
	outline: none;
`;

const Header = styled.div`
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 16px 20px 4px;
`;

/* Design system: settings-title (16px / 500). */
const Title = styled.h2`
	margin: 0;
	font-size: 16px;
	font-weight: 500;
	flex: 1;
`;

const IconButton = styled.button`
	border: none;
	background: transparent;
	color: var(--vscode-foreground);
	width: 28px;
	height: 28px;
	border-radius: 3px;
	cursor: pointer;
	font-size: 18px;
	line-height: 1;
	&:hover {
		background: var(--vscode-toolbar-hoverBackground);
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

/* Design system: NavigationTabs (sub-tabs). */
const SectionTabs = styled.div`
	display: flex;
	padding: 0 12px;
	border-bottom: 1px solid var(--vscode-panel-border);
	/* overflow-x: auto would also scroll vertically, and the active tab's
	   border overlaps this row by 1px. Hide that axis so no scrollbar appears. */
	overflow-x: auto;
	overflow-y: hidden;
`;

const SectionTab = styled.button<{ $active: boolean; $light: boolean }>`
	border: none;
	background: transparent;
	padding: 10px 16px 6px;
	font-size: 12.4px;
	font-family: inherit;
	cursor: ${p => (p.$active ? 'default' : 'pointer')};
	color: ${p => (p.$active ? (p.$light ? '#1e1e1e' : 'var(--vscode-tab-activeForeground)') : p.$light ? '#333333' : 'var(--vscode-tab-inactiveForeground)')};
	font-weight: ${p => (p.$active ? 600 : 400)};
	border-bottom: 2px solid ${p => (p.$active ? (p.$light ? '#007acc' : 'var(--vscode-progressBar-background)') : 'transparent')};
	margin-bottom: -1px;
	transition: background-color 0.15s ease;
	&:hover:not(:disabled) {
		background: ${p => (p.$active ? 'transparent' : p.$light ? 'rgba(0, 123, 255, 0.05)' : 'rgba(255, 255, 255, 0.05)')};
	}
	&:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

const ScopeBar = styled.div`
	display: flex;
	justify-content: center;
	padding: 10px 20px 24px;
`;

const ScopeLine = styled.div`
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	flex-wrap: wrap;
	font-size: 12px;
	color: var(--vscode-descriptionForeground);
`;

const InfoButton = styled.button`
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: none;
	width: 18px;
	height: 18px;
	padding: 0;
	border: none;
	border-radius: 50%;
	background: transparent;
	color: var(--vscode-descriptionForeground);
	cursor: help;
	&:hover {
		color: var(--vscode-foreground);
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

const InfoTooltip = styled.span`
	position: fixed;
	z-index: 10002;
	width: max-content;
	padding: 6px 9px;
	font-size: 11.5px;
	font-weight: 400;
	line-height: 1.4;
	text-align: left;
	text-transform: none;
	letter-spacing: normal;
	color: var(--vscode-foreground);
	background: var(--vscode-editor-background);
	border: 1px solid var(--vscode-widget-border);
	border-radius: 4px;
	box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
	word-break: break-word;
	white-space: normal;
	pointer-events: none;
`;

const TOOLTIP_MAX_WIDTH = 320;
const TOOLTIP_MARGIN = 8;

/**
 * Info icon that shows `text` as a tooltip on hover or keyboard focus. The tooltip is
 * portalled to <body> with fixed positioning and kept inside the window, so the dialog's
 * scrolling body neither clips it nor scrolls sideways in a narrow sidebar.
 */
function InfoTip({ text, label }: { text: string; label: string }) {
	const tooltipId = useId();
	const [position, setPosition] = useState<React.CSSProperties | null>(null);

	const show = (anchor: HTMLElement) => {
		const rect = anchor.getBoundingClientRect();
		const maxWidth = Math.min(TOOLTIP_MAX_WIDTH, window.innerWidth - 2 * TOOLTIP_MARGIN);
		const center = rect.left + rect.width / 2;
		const left = Math.min(Math.max(center - maxWidth / 2, TOOLTIP_MARGIN), window.innerWidth - maxWidth - TOOLTIP_MARGIN);
		// Below the icon, or above it when it sits near the bottom of the window.
		const vertical = rect.bottom + 120 > window.innerHeight ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 };
		setPosition({ left, maxWidth, ...vertical });
	};
	const hide = useCallback(() => setPosition(null), []);

	useEffect(() => {
		if (!position) return;
		// The icon moves when the dialog scrolls or resizes: hide instead of following it.
		window.addEventListener('scroll', hide, true);
		window.addEventListener('resize', hide);
		return () => {
			window.removeEventListener('scroll', hide, true);
			window.removeEventListener('resize', hide);
		};
	}, [position, hide]);

	return (
		<>
			<InfoButton
				type="button"
				aria-label={label}
				aria-describedby={position ? tooltipId : undefined}
				onMouseEnter={event => show(event.currentTarget)}
				onMouseLeave={hide}
				onFocus={event => show(event.currentTarget)}
				onBlur={hide}
				onKeyDown={event => {
					if (event.key === 'Escape' && position) {
						// Close the tooltip, not the dialog.
						event.stopPropagation();
						hide();
					}
				}}
			>
				<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" width="15" height="15" aria-hidden>
					<path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
				</svg>
			</InfoButton>
			{position &&
				createPortal(
					<InfoTooltip id={tooltipId} role="tooltip" style={position}>
						{text}
					</InfoTooltip>,
					document.body
				)}
		</>
	);
}

const LinkButton = styled.button`
	border: none;
	background: none;
	padding: 0;
	font: inherit;
	font-size: 12px;
	color: var(--vscode-textLink-foreground);
	cursor: pointer;
	&:hover {
		text-decoration: underline;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

const Body = styled.div`
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	padding: 4px 20px 24px;
	overscroll-behavior: contain;
`;

/* Design system: section-label (12px / 300, 0.5px tracking) above a group card. */
const GroupTitle = styled.h3`
	margin: 22px 0 8px;
	padding-left: 7px;
	font-size: 12px;
	font-weight: 300;
	letter-spacing: 0.5px;
	color: var(--vscode-descriptionForeground);
`;

/* Design system: SettingRow group, a card (card-bg, panel border, radius-md) with divided rows. */
const GroupCard = styled.div<{ $light: boolean }>`
	margin-top: 16px;
	background: ${p => (p.$light ? 'rgba(0, 0, 0, 0.01)' : 'rgba(0, 0, 0, 0.1)')};
	border: 1px solid var(--vscode-panel-border);
	border-radius: 6px;
	${GroupTitle} + & {
		margin-top: 0;
	}
`;

/** One setting: title and description on the left, the control on the right (below it when narrow). An unsaved change shows a bar on the left, like VS Code's Settings editor. */
const Row = styled.div<{ $modified?: boolean }>`
	container-type: inline-size;
	box-shadow: ${p => (p.$modified ? 'inset 2px 0 0 var(--vscode-focusBorder)' : 'none')};
	& + & {
		border-top: 1px solid var(--vscode-panel-border);
	}
`;

const RowLayout = styled.div`
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px 24px;
	padding: 14px 16px;
`;

const RowInfo = styled.div`
	flex: 2 1 240px;
	min-width: 0;
`;

/* Right of the info when there is room; on its own line, full width and left-aligned, when not. */
const RowControl = styled.div<{ $wide?: boolean }>`
	flex: 1 1 ${p => (p.$wide ? '300px' : '200px')};
	min-width: 0;
	display: flex;
	justify-content: flex-end;
	@container (max-width: 560px) {
		justify-content: flex-start;
	}
`;

/** Notes under the whole row (save status, overrides). */
const RowNotes = styled.div`
	flex-basis: 100%;
	&:empty {
		display: none;
	}
`;

const RowHead = styled.div`
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
`;

/* The setting's name: body text at 500 so it leads the row. */
const Label = styled.label`
	font-size: 13px;
	font-weight: 500;
	color: var(--vscode-foreground);
`;

/* Design system: tag (11px, radius-pill). */
const Badge = styled.span<{ $tone?: 'info' | 'warning' | 'muted' }>`
	font-size: 11px;
	font-weight: 400;
	padding: 1px 8px;
	border-radius: 10px;
	background: ${p => (p.$tone === 'warning' ? 'var(--vscode-inputValidation-warningBackground)' : p.$tone === 'info' ? 'var(--vscode-badge-background)' : 'transparent')};
	color: ${p => (p.$tone === 'info' ? 'var(--vscode-badge-foreground)' : 'var(--vscode-descriptionForeground)')};
	border: 1px solid ${p => (p.$tone === 'warning' ? 'var(--vscode-inputValidation-warningBorder)' : p.$tone === 'muted' ? 'var(--vscode-widget-border)' : 'transparent')};
`;

/* Design system: description (12px / 300, line-height 1.3–1.45). */
const Description = styled.div`
	color: var(--vscode-descriptionForeground);
	font-size: 12px;
	font-weight: 300;
	line-height: 1.45;
	margin-top: 4px;
`;

const Note = styled.div<{ $tone?: 'error' | 'warning' }>`
	font-size: 12px;
	line-height: 1.4;
	margin-top: 2px;
	color: ${p => (p.$tone === 'error' ? 'var(--vscode-errorForeground)' : 'var(--vscode-descriptionForeground)')};
`;

/* Design system: FormField input (6 × 8 px, 13px, radius-sm, input-border-strong). */
const Input = styled.input`
	width: 100%;
	box-sizing: border-box;
	padding: 6px 8px;
	font-family: inherit;
	font-size: 13px;
	background: var(--vscode-input-background);
	color: var(--vscode-input-foreground);
	border: 1px solid ${() => getInputBorderColor()};
	border-radius: 3px;
	&::placeholder {
		color: var(--vscode-input-placeholderForeground);
	}
	&:focus {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: -1px;
	}
	&:disabled {
		opacity: 0.6;
	}
`;

/* Design system: Button (13px / 400, 6 × 14 px, radius-sm). */
const Button = styled.button<{ $secondary?: boolean }>`
	flex: none;
	font-family: inherit;
	font-size: 13px;
	font-weight: 400;
	padding: 6px 14px;
	border: none;
	border-radius: 3px;
	cursor: pointer;
	background: ${p => (p.$secondary ? 'var(--vscode-button-secondaryBackground)' : 'var(--vscode-button-background)')};
	color: ${p => (p.$secondary ? 'var(--vscode-button-secondaryForeground)' : 'var(--vscode-button-foreground)')};
	&:hover:not(:disabled) {
		background: ${p => (p.$secondary ? 'var(--vscode-toolbar-hoverBackground)' : 'var(--vscode-button-hoverBackground)')};
	}
	&:disabled {
		opacity: 0.5;
		cursor: default;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`;

const Footer = styled.div`
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px 16px;
	padding: 12px 20px;
	border-top: 1px solid var(--vscode-panel-border);
	font-size: 11.5px;
	color: var(--vscode-descriptionForeground);
`;

const FooterInfo = styled.div`
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px 16px;
	flex: 1 1 auto;
	min-width: 0;
`;

const FooterActions = styled.div`
	display: flex;
	gap: 8px;
	margin-left: auto;
`;

const FooterMessage = styled.span<{ $tone?: 'error' | 'warning' }>`
	font-size: 12px;
	color: ${p => (p.$tone === 'error' ? 'var(--vscode-errorForeground)' : p.$tone === 'warning' ? 'var(--vscode-foreground)' : 'var(--vscode-descriptionForeground)')};
`;

function StatusNote({ status }: { status?: FieldStatus }) {
	if (!status) return null;
	if (status.state === 'error') return <Note $tone="error">{status.message}</Note>;
	return <Note>{status.state === 'saving' ? 'Saving…' : 'Saved'}</Note>;
}

/** "Modified" tag with an Undo link, on a row with an unsaved change. */
function ModifiedTag({ onUndo }: { onUndo: () => void }) {
	return (
		<>
			<Badge $tone="info">Modified</Badge>
			<LinkButton type="button" onClick={onUndo} title="Discard this change">
				Undo
			</LinkButton>
		</>
	);
}

interface SettingRowProps {
	/** The setting as stored (what the host sent). */
	field: SettingFieldModel;
	/** The setting as it will be once the unsaved changes are saved (other scopes included). */
	pendingField: SettingFieldModel;
	scope: SettingsScope;
	/** The standalone app has a single scope: no need to name it. */
	singleScope: boolean;
	status?: FieldStatus;
	/** What the control holds for this scope, when it was edited (may equal the stored value). */
	draft?: SettingDraft;
	/** The draft would change what is stored. */
	modified: boolean;
	onChange: (field: SettingFieldModel, value: unknown) => void;
	onRevert: (field: SettingFieldModel) => void;
	/**
	 * Set when the setting cannot be written to the selected scope (User-only settings
	 * while Workspace is selected): the row shows the value in effect, read-only.
	 */
	onSwitchToUser?: () => void;
}

function SettingRow({ field, pendingField, scope, singleScope, status, draft, modified, onChange, onRevert, onSwitchToUser }: SettingRowProps) {
	const id = useId();
	const readOnly = onSwitchToUser !== undefined;
	const scopeValue = scope === 'workspace' ? field.values.workspace : field.values.user;
	const hasScopeValue = scopeValue !== undefined;
	// Value in this scope once saved: the draft (null = removed) or the stored one.
	const draftValue = draft ? normalizeDraftValue(draft.value) : undefined;
	const ownValue = draft ? (draftValue === null ? undefined : draftValue) : scopeValue;
	const hasOwnValue = ownValue !== undefined;
	const inherited = inheritedFor(pendingField, scope);
	const shownValue = hasOwnValue ? ownValue : inherited.value;
	// What the row showed before any edit: picking it again is not a change.
	const storedShownValue = hasScopeValue ? scopeValue : inheritedFor(field, scope).value;
	// Toggles and pickers: choosing the stored option again drops the change.
	const pick = (value: unknown) => (sameSettingValue(value, storedShownValue) ? onRevert(field) : onChange(field, value));
	const changedElsewhere = modified && draft !== undefined && JSON.stringify(draft.baseline) !== JSON.stringify(scopeValue);

	const overriddenBy = scope === 'user' && isSet(pendingField.values.workspace) ? pendingField.values.workspace : scope === 'user' && isSet(field.values.workspaceFolder) ? field.values.workspaceFolder : undefined;

	let control: React.ReactNode;
	if (field.type === 'boolean') {
		control = <Checkbox id={id} checked={Boolean(shownValue)} disabled={readOnly} onChange={event => pick(event.target.checked)} />;
	} else if (field.key === PROVIDER_KEY && field.enum) {
		const options = field.enum.map(value => {
			const logo = providerLogoUri(value);
			return {
				value,
				label: PROVIDER_LABEL[value] ?? value,
				disabled: readOnly,
				iconElement: logo ? <ProviderLogo src={logo} alt="" /> : undefined
			};
		});
		control = <SegmentedControl id={id} options={options} value={String(shownValue ?? field.enum[0])} onChange={pick} ariaLabel={field.label} />;
	} else if (PROJECT_LIST_KEYS.has(field.key)) {
		control = <ProjectListInput id={id} value={ownValue} inherited={inherited} uppercase={field.key === JIRA_PROJECT_KEY} readOnly={readOnly} label={field.label} onChange={value => onChange(field, value)} />;
	} else if (field.enum) {
		const options = field.enum.map((value, index) => ({ value, label: field.enumDescriptions?.[index] ? `${value} — ${field.enumDescriptions[index]}` : value }));
		control = <Select id={id} value={String(shownValue ?? field.enum[0])} options={options} onChange={pick} ariaLabel={field.label} disabled={readOnly} maxWidth="100%" />;
	} else {
		const isNumber = field.type === 'number' || field.type === 'integer';
		control = (
			<Input
				id={id}
				type={isNumber ? 'number' : 'text'}
				min={field.minimum}
				max={field.maximum}
				spellCheck={false}
				autoComplete="off"
				disabled={readOnly}
				// The draft keeps the text as typed (a blank one removes the value on Save).
				value={draft ? String(draft.value ?? '') : hasScopeValue ? String(scopeValue ?? '') : ''}
				placeholder={isSet(inherited.value) ? `${formatValue(inherited.value)} (${inherited.source})` : 'Not set'}
				onChange={event => onChange(field, event.target.value)}
			/>
		);
	}

	const isText = field.type !== 'boolean' && !field.enum;
	return (
		<Row data-setting-key={field.key} $modified={modified}>
			<RowLayout>
				<RowInfo>
					<RowHead>
						{field.key === PROVIDER_KEY ? <Label as="span">{field.label}</Label> : <Label htmlFor={id}>{field.label}</Label>}
						{modified && <ModifiedTag onUndo={() => onRevert(field)} />}
						{readOnly ? (
							<LinkButton type="button" onClick={onSwitchToUser} title="Show User settings, where this setting can be changed">
								Edit in User
							</LinkButton>
						) : (
							hasOwnValue && (
								<LinkButton type="button" onClick={() => onChange(field, null)} title={singleScope ? 'Remove the value (use the environment variable or the default)' : `Remove the value from ${SCOPE_LABEL[scope]} settings`}>
									Reset
								</LinkButton>
							)
						)}
					</RowHead>
					{field.description && <Description>{field.description}</Description>}
				</RowInfo>
				<RowControl $wide={isText}>{control}</RowControl>
				<RowNotes>
					{readOnly && <Note>Only in User settings: it applies to every workspace. Showing the value in effect.</Note>}
					{overriddenBy !== undefined && <Note $tone="warning">This workspace overrides it with: {formatValue(overriddenBy)}</Note>}
					{modified && hasScopeValue && !hasOwnValue && (
						<Note>
							Removed from {singleScope ? 'the settings' : `${SCOPE_LABEL[scope]} settings`} on Save: {formatValue(inherited.value)} ({inherited.source}) applies.
						</Note>
					)}
					{changedElsewhere && <Note $tone="warning">Changed outside this dialog while you were editing (now: {formatValue(scopeValue)}). Saving keeps your change.</Note>}
					<StatusNote status={status} />
				</RowNotes>
			</RowLayout>
		</Row>
	);
}

interface CredentialRowProps {
	credential: CredentialFieldModel;
	/** Set when unsaved setting changes move the credential to another connection. */
	connection?: PendingConnection;
	draft?: CredentialDraft;
	status?: FieldStatus;
	onChange: (credential: CredentialFieldModel, draft: CredentialDraft | null) => void;
}

function CredentialRow({ credential, connection, draft, status, onChange }: CredentialRowProps) {
	const id = useId();
	const value = draft?.action === 'set' ? draft.value : '';
	const removing = draft?.action === 'clear';
	const complete = connection ? connection.complete : credential.connectionComplete;
	const connectionLabel = connection ? connection.label : credential.connectionLabel;
	const incompleteReason = connection ? connection.incompleteReason : credential.incompleteReason;
	// Without a complete connection there is nowhere to store a credential: Save skips what was typed for it.
	const disabled = !complete;
	// Whether one is stored is only known for the saved connection.
	const stored = !connection && credential.stored;

	const sourceBadge =
		credential.source === 'keychain' ? (
			<Badge $tone="info">Stored in the OS keychain</Badge>
		) : credential.source === 'env' ? (
			<Badge $tone="muted">From {credential.envVar}</Badge>
		) : credential.source === 'legacySetting' ? (
			<Badge $tone="warning">In settings.json (plain text)</Badge>
		) : (
			<Badge $tone="muted">Not set</Badge>
		);

	const modified = (draft?.action === 'set' && value.trim() !== '') || removing;

	return (
		<Row $modified={modified && !disabled}>
			<RowLayout>
				<RowInfo>
					<RowHead>
						<Label htmlFor={id}>{credential.label}</Label>
						{!connection && sourceBadge}
						{modified && !disabled && <ModifiedTag onUndo={() => onChange(credential, null)} />}
						{stored && !removing && (
							<LinkButton type="button" onClick={() => onChange(credential, { action: 'clear' })} title="Remove it from the OS keychain on Save">
								Remove
							</LinkButton>
						)}
					</RowHead>
					<Description>{disabled ? incompleteReason : `Saved in the OS keychain for ${connectionLabel}, never in a settings file. Every workspace that uses this connection shares it.`}</Description>
				</RowInfo>
				<RowControl $wide>
					<Input
						id={id}
						type="password"
						autoComplete="off"
						spellCheck={false}
						disabled={disabled}
						value={disabled ? '' : value}
						placeholder={removing ? 'Removed on Save' : stored ? '•••••••• (stored)' : 'Paste the value'}
						title={stored ? 'Type a new value to replace the stored one' : undefined}
						onChange={event => onChange(credential, event.target.value ? { action: 'set', value: event.target.value } : null)}
					/>
				</RowControl>
				<RowNotes>
					{removing && <Note>Removed from the OS keychain on Save.</Note>}
					{connection && complete && <Note>On Save it is stored for this connection.</Note>}
					{!connection && credential.source === 'legacySetting' && <Note $tone="warning">Robert found this credential in plain text in settings.json. Save it here to move it to the OS keychain.</Note>}
					{!connection && credential.source === 'env' && <Note>Using {credential.envVar} from the environment. A value saved here takes precedence.</Note>}
					<StatusNote status={status} />
				</RowNotes>
			</RowLayout>
		</Row>
	);
}

const AboutHead = styled.div`
	display: flex;
	align-items: center;
	gap: 14px;
	margin: 18px 0 16px;
`;

const AboutLogo = styled.img`
	width: 48px;
	height: 48px;
	border-radius: 10px;
	flex: none;
`;

const AboutName = styled.div`
	font-size: 15px;
	font-weight: 600;
`;

const AboutList = styled.dl`
	display: grid;
	grid-template-columns: max-content 1fr;
	gap: 6px 16px;
	margin: 0 0 16px;
	font-size: 12px;
	dt {
		color: var(--vscode-descriptionForeground);
	}
	dd {
		margin: 0;
		word-break: break-word;
	}
`;

const AboutLinks = styled.div`
	display: flex;
	flex-wrap: wrap;
	gap: 6px 18px;
	font-size: 12px;
`;

function AboutSection({ about, onOpenLink, onShowLogs }: { about: AboutModel; onOpenLink: (index: number) => void; onShowLogs: () => void }) {
	const logo = typeof window !== 'undefined' ? window.rebusLogoUri : undefined;
	return (
		<section>
			<AboutHead>
				{logo && !logo.startsWith('__') && <AboutLogo src={logo} alt="" />}
				<div>
					<AboutName>{about.name}</AboutName>
					{about.description && <Description>{about.description}</Description>}
				</div>
			</AboutHead>
			<AboutList>
				<dt>Version</dt>
				<dd>{about.version || 'unknown'}</dd>
				<dt>Running in</dt>
				<dd>{about.host}</dd>
			</AboutList>
			<AboutLinks>
				{/* The host opens its own link by position: no URL from a message goes into the page. */}
				{about.links.map((link, index) => (
					<LinkButton key={link.label} type="button" onClick={() => onOpenLink(index)}>
						{link.label}
					</LinkButton>
				))}
				<LinkButton type="button" onClick={onShowLogs}>
					Show logs
				</LinkButton>
			</AboutLinks>
		</section>
	);
}

export function SettingsDialog() {
	const vscode = useMemo(() => getVsCodeApi(), []);
	const [open, setOpen] = useState(false);
	const [state, setState] = useState<SettingsStateMessage | null>(null);
	const [scope, setScope] = useState<SettingsScope | null>(null);
	const [section, setSection] = useState<SectionId>('provider');
	// Unsaved changes: nothing is written until Save.
	const [drafts, setDrafts] = useState<SettingDrafts>({});
	const [credentialDrafts, setCredentialDrafts] = useState<CredentialDrafts>({});
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	// Closing with unsaved changes (Esc, ×, click outside) asks first; Cancel discards at once.
	const [confirmDiscard, setConfirmDiscard] = useState(false);
	const [statuses, setStatuses] = useState<Record<string, FieldStatus>>({});
	const openRef = useRef(false);
	const pendingRef = useRef(new Map<string, (result: SettingsResultMessage) => void>());
	const panelRef = useRef<HTMLDivElement>(null);
	const restoreFocusRef = useRef<HTMLElement | null>(null);
	// Settings to focus once they render (`showSettings` with `focusSettings`): the first one shown wins.
	const focusSettingsRef = useRef<string[] | null>(null);
	const titleId = useId();

	const post = useCallback((message: Record<string, unknown>) => vscode?.postMessage(message), [vscode]);

	useEffect(() => {
		const onMessage = (event: MessageEvent) => {
			const message = event.data;
			switch (message?.command) {
				case 'showSettings':
					restoreFocusRef.current = document.activeElement as HTMLElement | null;
					if (isSectionId(message.section)) setSection(message.section);
					focusSettingsRef.current = Array.isArray(message.focusSettings) ? message.focusSettings.filter((key: unknown): key is string => typeof key === 'string') : null;
					// Opened again while open (e.g. a link to another setting): keep the unsaved changes.
					if (!openRef.current) {
						setDrafts({});
						setCredentialDrafts({});
						setStatuses({});
						setSaveError(null);
						setConfirmDiscard(false);
					}
					openRef.current = true;
					setOpen(true);
					post({ command: 'settingsLoad' });
					break;
				case 'settingsState':
					setState(message as SettingsStateMessage);
					break;
				case 'settingsResult': {
					const result = message as SettingsResultMessage;
					// Only answers to a request this dialog sent: a string id it registered, resolved by its own callback.
					if (typeof result.requestId !== 'string' || !pendingRef.current.has(result.requestId)) break;
					const resolve = pendingRef.current.get(result.requestId);
					if (typeof resolve !== 'function') break;
					pendingRef.current.delete(result.requestId);
					resolve(result);
					break;
				}
			}
		};
		window.addEventListener('message', onMessage);
		return () => window.removeEventListener('message', onMessage);
	}, [post]);

	/** Closes the dialog and drops every unsaved change (typed credentials included). */
	const close = useCallback(() => {
		openRef.current = false;
		setOpen(false);
		setConfirmDiscard(false);
		setDrafts({});
		setCredentialDrafts({});
		restoreFocusRef.current?.focus?.();
	}, []);

	useEffect(() => {
		if (open) panelRef.current?.focus();
	}, [open]);

	useEffect(() => {
		const keys = focusSettingsRef.current;
		const panel = panelRef.current;
		if (!open || !state || !keys?.length || !panel) return;
		const row = keys.map(key => panel.querySelector<HTMLElement>(`[data-setting-key="${CSS.escape(key)}"]`)).find(Boolean);
		if (!row) return;
		focusSettingsRef.current = null;
		row.scrollIntoView({ block: 'nearest' });
		(row.querySelector<HTMLElement>('input, select, textarea') ?? row.querySelector<HTMLElement>('button'))?.focus();
	}, [open, state, section]);

	/** Sends one write and resolves with the host's answer. */
	const request = useCallback(
		(message: Record<string, unknown>) =>
			new Promise<SettingsResultMessage>(resolve => {
				const requestId = nextRequestId();
				const timer = setTimeout(() => {
					pendingRef.current.delete(requestId);
					resolve({ command: 'settingsResult', requestId, ok: false, error: 'No answer from Robert. Try again.' });
				}, REQUEST_TIMEOUT_MS);
				pendingRef.current.set(requestId, result => {
					clearTimeout(timer);
					resolve(result);
				});
				post({ ...message, requestId });
			}),
		[post]
	);

	// The host's default scope until the user picks one; User when no workspace is open (any more).
	const activeScope: SettingsScope = scope !== null && (scope === 'user' || state?.host.hasWorkspace) ? scope : (state?.host.defaultScope ?? 'user');

	const changeSetting = useCallback(
		(field: SettingFieldModel, value: unknown) => {
			const key = draftKey(activeScope, field.key);
			const stored = activeScope === 'workspace' ? field.values.workspace : field.values.user;
			setDrafts(prev => ({ ...prev, [key]: { value, baseline: prev[key] ? prev[key].baseline : stored } }));
			// An error from the last Save no longer applies to the new value.
			setStatuses(prev => {
				if (!prev[key]) return prev;
				const { [key]: _old, ...rest } = prev;
				return rest;
			});
			setSaveError(null);
		},
		[activeScope]
	);
	const revertSetting = useCallback(
		(field: SettingFieldModel) => {
			const key = draftKey(activeScope, field.key);
			setDrafts(prev => {
				const { [key]: _removed, ...rest } = prev;
				return rest;
			});
		},
		[activeScope]
	);
	const changeCredential = useCallback((credential: CredentialFieldModel, draft: CredentialDraft | null) => {
		setCredentialDrafts(prev => {
			const { [credential.id]: _removed, ...rest } = prev;
			return draft ? { ...rest, [credential.id]: draft } : rest;
		});
		setSaveError(null);
	}, []);

	if (!open) return null;

	const lightTheme = isLightTheme();
	const host = state?.host;
	const singleScope = host?.kind === 'standalone';
	const allFields = state?.fields ?? [];
	const settingWrites = pendingSettingWrites(allFields, drafts);
	// Unsaved setting changes can move a credential to another connection (Jira site or email, Rally instance).
	const connections: Partial<Record<CredentialFieldModel['id'], PendingConnection>> = {};
	for (const credential of state?.credentials ?? []) connections[credential.id] = pendingConnection(credential.id, allFields, drafts);
	/** The credential change Save would make: a value to store needs a complete connection; a removal, the stored one. */
	const credentialDraftFor = (credential: CredentialFieldModel): CredentialDraft | undefined => {
		const draft = credentialDrafts[credential.id];
		const connection = connections[credential.id];
		if (draft?.action === 'set') return draft.value.trim() && (connection ? connection.complete : credential.connectionComplete) ? draft : undefined;
		if (draft?.action === 'clear') return !connection && credential.stored ? draft : undefined;
		return undefined;
	};
	const credentialWrites = (state?.credentials ?? []).flatMap(credential => {
		const draft = credentialDraftFor(credential);
		return draft ? [{ credential, draft }] : [];
	});
	const pendingCount = settingWrites.length + credentialWrites.length;
	const dirty = pendingCount > 0;
	const pendingLabel = `${pendingCount} unsaved change${pendingCount === 1 ? '' : 's'}`;

	const requestClose = () => {
		if (saving) return;
		if (dirty) setConfirmDiscard(true);
		else close();
	};

	const setStatus = (key: string, status: FieldStatus) => setStatuses(prev => ({ ...prev, [key]: status }));

	/** Writes the changes one by one, settings first: a credential goes to the connection they define. */
	const save = async () => {
		if (!dirty || saving) return;
		setSaving(true);
		setSaveError(null);
		setConfirmDiscard(false);
		let failed = 0;
		for (const write of settingWrites) {
			const key = draftKey(write.scope, write.key);
			setStatus(key, { state: 'saving' });
			const result = await request({ command: 'settingsUpdate', key: write.key, scope: write.scope, value: write.value });
			if (result.ok) {
				setStatus(key, { state: 'saved' });
				setDrafts(prev => {
					const { [key]: _saved, ...rest } = prev;
					return rest;
				});
			} else {
				failed++;
				setStatus(key, { state: 'error', message: result.error });
			}
		}
		// With a setting not saved, the connection may not be the one shown: keep the credentials for the next Save.
		const credentialsHeld = failed > 0 && credentialWrites.length > 0;
		if (failed === 0) {
			for (const { credential, draft } of credentialWrites) {
				const key = `credential:${credential.id}`;
				setStatus(key, { state: 'saving' });
				const result = await request(draft.action === 'set' ? { command: 'settingsSetSecret', id: credential.id, value: draft.value } : { command: 'settingsClearSecret', id: credential.id });
				if (result.ok) {
					setStatus(key, { state: 'saved' });
					changeCredential(credential, null);
				} else {
					failed++;
					setStatus(key, { state: 'error', message: result.error });
				}
			}
		}
		setSaving(false);
		if (failed === 0) {
			close();
			return;
		}
		setSaveError(`${failed} change${failed === 1 ? '' : 's'} could not be saved${credentialsHeld ? '; credentials are stored once the settings are saved' : ''}. Fix ${failed === 1 ? 'it' : 'them'} and press Save again.`);
	};

	const providerField = allFields.find(field => field.key === PROVIDER_KEY);
	// The Provider tab only shows the connection settings of the provider selected in the toggle (unsaved choice included).
	const selectedProvider = String((providerField ? shownValueFor(withDrafts(providerField, drafts), activeScope) : undefined) ?? 'jira');
	const hiddenProviderGroups = Object.entries(PROVIDER_GROUP)
		.filter(([provider]) => provider !== selectedProvider)
		.map(([, group]) => group);
	const sectionGroups = (state?.groups ?? []).filter(group => sectionForGroup(group) === section && !hiddenProviderGroups.includes(group));
	const sectionFields = state?.fields.filter(field => sectionGroups.includes(field.group)) ?? [];
	// Every field is listed in every scope; those that cannot be written to the selected scope are read-only.
	const visibleFields = sectionFields;
	const switchToUser = () => setScope('user');
	const sectionLabel = SECTIONS.find(entry => entry.id === section)?.label;
	// `Collaboration › Server Url` reads as `Server Url` inside the Collaboration tab.
	const withSectionLabel = (field: SettingFieldModel): SettingFieldModel => (sectionLabel && field.label.startsWith(`${sectionLabel} › `) ? { ...field, label: field.label.slice(sectionLabel.length + 3) } : field);
	const tabId = (id: SectionId) => `${titleId}-tab-${id}`;
	const panelId = `${titleId}-panel`;

	let scopeHint: string;
	if (host?.kind === 'standalone') {
		scopeHint = `Saved in ${host.userSettingsLocation ?? 'the app settings file'}. Settings that are not set use their ROBERT_* environment variable, then their default.`;
	} else if (activeScope === 'workspace') {
		scopeHint = `Saved in the settings of the workspace “${host?.workspaceName ?? ''}” (.vscode/settings.json). They override User settings, so each workspace can connect to its own Jira or Rally project.`;
	} else {
		scopeHint = 'Saved in your VS Code user settings. They apply to every workspace that does not override them.';
	}

	const dialog = (
		<Overlay
			onMouseDown={event => {
				if (event.target === event.currentTarget) requestClose();
			}}
		>
			<Panel
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-busy={saving}
				tabIndex={-1}
				onKeyDown={event => {
					if (event.key === 'Escape') {
						event.stopPropagation();
						// A second Esc on the discard question keeps the changes.
						if (confirmDiscard) setConfirmDiscard(false);
						else requestClose();
					} else if (event.key === 'Tab' && panelRef.current) {
						// Keep keyboard focus inside the dialog.
						const focusable = panelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]');
						const first = focusable[0];
						const last = focusable[focusable.length - 1];
						if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
							event.preventDefault();
							last?.focus();
						} else if (!event.shiftKey && document.activeElement === last) {
							event.preventDefault();
							first?.focus();
						}
					}
				}}
			>
				<Header>
					<Title id={titleId}>Settings</Title>
					<IconButton type="button" aria-label="Close settings" title="Close (Esc)" disabled={saving} onClick={requestClose}>
						×
					</IconButton>
				</Header>
				{host && (
					<ScopeBar>
						{host.kind === 'vscode' ? (
							<ScopeLine>
								<span>Save to</span>
								<SegmentedControl
									ariaLabel="Where settings are saved"
									value={activeScope}
									options={(['user', 'workspace'] as const).map(optionScope => {
										const disabled = optionScope === 'workspace' && !host.hasWorkspace;
										return {
											value: optionScope,
											icon: optionScope === 'user' ? 'person' : 'folder',
											label: optionScope === 'workspace' && host.workspaceName ? `Workspace (${host.workspaceName})` : SCOPE_LABEL[optionScope],
											disabled,
											title: disabled ? 'Open a folder or workspace to save settings per workspace' : undefined
										};
									})}
									onChange={value => setScope(value as SettingsScope)}
								/>
								<InfoTip label="Where settings are saved" text={scopeHint} />
							</ScopeLine>
						) : (
							<ScopeLine>
								<span>Saved in the app settings file</span>
								<InfoTip label="Where settings are saved" text={scopeHint} />
							</ScopeLine>
						)}
					</ScopeBar>
				)}
				<SectionTabs
					role="tablist"
					aria-label="Settings sections"
					onKeyDown={event => {
						if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
						event.preventDefault();
						const index = SECTIONS.findIndex(entry => entry.id === section);
						const next = SECTIONS[(index + (event.key === 'ArrowRight' ? 1 : -1) + SECTIONS.length) % SECTIONS.length];
						setSection(next.id);
						document.getElementById(tabId(next.id))?.focus();
					}}
				>
					{SECTIONS.map(entry => (
						<SectionTab key={entry.id} id={tabId(entry.id)} type="button" role="tab" aria-selected={section === entry.id} aria-controls={panelId} tabIndex={section === entry.id ? 0 : -1} $active={section === entry.id} $light={lightTheme} onClick={() => setSection(entry.id)}>
							{entry.label}
						</SectionTab>
					))}
				</SectionTabs>
				{/* Inert while saving: a change made meanwhile would be lost when its draft is cleared. */}
				<Body id={panelId} role="tabpanel" aria-labelledby={tabId(section)} inert={saving}>
					{!state ? (
						<Note>Loading settings…</Note>
					) : section === 'about' ? (
						state.about ? (
							<AboutSection about={state.about} onOpenLink={index => post({ command: 'settingsOpenLink', index })} onShowLogs={() => post({ command: 'settingsShowLogs' })} />
						) : (
							<Note>No information available.</Note>
						)
					) : (
						sectionGroups.map(group => {
							const fields = visibleFields.filter(field => field.group === group);
							const credentials = state.credentials.filter(credential => credential.group === group);
							if (fields.length === 0 && credentials.length === 0) return null;
							return (
								<section key={group}>
									{/* A group named like its tab needs no title of its own. */}
									{group !== sectionLabel && <GroupTitle>{group}</GroupTitle>}
									<GroupCard $light={lightTheme}>
										{fields.map(field => {
											const key = draftKey(activeScope, field.key);
											return (
												<SettingRow
													key={key}
													field={withSectionLabel(field)}
													pendingField={withSectionLabel(withDrafts(field, drafts))}
													scope={activeScope}
													singleScope={singleScope}
													status={statuses[key]}
													draft={drafts[key]}
													modified={dirtyDraft(drafts, field, activeScope) !== undefined}
													onChange={changeSetting}
													onRevert={revertSetting}
													onSwitchToUser={field.scopes.includes(activeScope) ? undefined : switchToUser}
												/>
											);
										})}
										{credentials.map(credential => (
											<CredentialRow
												key={credential.id}
												credential={credential}
												connection={connections[credential.id]}
												draft={credentialDrafts[credential.id]?.action === 'clear' ? credentialDraftFor(credential) : credentialDrafts[credential.id]}
												status={statuses[`credential:${credential.id}`]}
												onChange={changeCredential}
											/>
										))}
									</GroupCard>
								</section>
							);
						})
					)}
				</Body>
				<Footer>
					<FooterInfo>
						{confirmDiscard ? (
							<FooterMessage $tone="warning" role="alert">
								Discard {pendingLabel}?
							</FooterMessage>
						) : saveError ? (
							<FooterMessage $tone="error" role="alert">
								{saveError}
							</FooterMessage>
						) : (
							dirty && <FooterMessage>{pendingLabel}</FooterMessage>
						)}
						{host?.canOpenNativeSettings && !confirmDiscard && (
							<LinkButton type="button" onClick={() => post({ command: 'settingsOpenNative', scope: activeScope })}>
								Open in VS Code Settings
							</LinkButton>
						)}
					</FooterInfo>
					<FooterActions>
						{confirmDiscard ? (
							<>
								<Button type="button" $secondary autoFocus onClick={() => setConfirmDiscard(false)}>
									Keep editing
								</Button>
								<Button type="button" onClick={close}>
									Discard
								</Button>
							</>
						) : (
							<>
								<Button type="button" $secondary disabled={saving} onClick={close} title={dirty ? 'Close and discard the unsaved changes' : 'Close'}>
									Cancel
								</Button>
								<Button type="button" disabled={!dirty || saving} onClick={() => void save()}>
									{saving ? 'Saving…' : 'Save'}
								</Button>
							</>
						)}
					</FooterActions>
				</Footer>
			</Panel>
		</Overlay>
	);

	return createPortal(dialog, document.body);
}

export default SettingsDialog;
