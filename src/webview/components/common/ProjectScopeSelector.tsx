import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled, { css, keyframes } from 'styled-components';
import { ProjectMarker, ProjectMarkerStack } from './ProjectChip';
import { getProjectColors, setProjectColorAssignments, setProjectColorOverrides } from '../../utils/projectColors';
import ProjectCustomizeDialog, { PROJECT_SETTING_KEYS } from './ProjectCustomizeDialog';
import Checkbox from './Checkbox';
import { isLightTheme } from '../../utils/themeColors';
import { menuPlacement, moveActiveIndex, type MenuPlacement } from '../../utils/selectNavigation';
import { commitSelection, filterProjects, resolvedProjects, sameProjectSelection, showProjectSearch, toggleDraftProject, triggerLabel } from '../../utils/projectScopeSelection';
import { PROJECT_SELECTOR_CEILING, PROJECT_SELECTOR_FLOOR, projectSelectorMaxWidth } from '../../utils/projectSelectorWidth';
import { setProjectsInView } from '../../utils/projectsInView';

/** Configured projects (comma-separated project setting) and the subset selected; null = all. */
export interface ProjectScope {
	projects: string[];
	active: string[] | null;
	/** Palette index of each configured project, assigned and persisted by the host. */
	colors?: Record<string, number>;
	/** Hex colour the user picked. Missing projects keep the palette colour. */
	customColors?: Record<string, string>;
	/** `site`: projects come from the whole Jira site instead of the setting. */
	source?: 'configured' | 'site';
	/** Display name of each project key (site mode only). */
	names?: Record<string, string>;
}

function readNames(value: unknown): Record<string, string> {
	const names: Record<string, string> = {};
	if (value && typeof value === 'object') {
		for (const [key, name] of Object.entries(value)) {
			if (typeof name === 'string') names[key] = name;
		}
	}
	return names;
}

/** Reads a `projectScopeChanged` / preload payload and registers its colours for the markers. */
export function readProjectScope(message: { projects?: unknown; active?: unknown; colors?: unknown; customColors?: unknown; source?: unknown; names?: unknown }): ProjectScope {
	const legacyActive = message.active;
	let active: string[] | null = null;
	if (legacyActive === null || legacyActive === undefined) {
		active = null;
	} else if (typeof legacyActive === 'string') {
		active = legacyActive.trim() ? [legacyActive] : null;
	} else if (Array.isArray(legacyActive)) {
		active = legacyActive.filter((value): value is string => typeof value === 'string' && value.trim() !== '');
		if (!active.length) active = null;
	}
	const projects = Array.isArray(message.projects) ? message.projects : [];
	if (active && active.length >= projects.length && projects.length > 0 && projects.every(project => active!.includes(project))) {
		active = null;
	}
	const scope: ProjectScope = {
		projects,
		active,
		colors: (message.colors ?? undefined) as ProjectScope['colors'],
		customColors: (message.customColors ?? undefined) as ProjectScope['customColors'],
		source: message.source === 'site' ? 'site' : 'configured',
		names: readNames(message.names)
	};
	setProjectColorAssignments(scope.colors);
	setProjectColorOverrides(scope.customColors);
	setProjectsInView(scope);
	return scope;
}

export const EMPTY_PROJECT_SCOPE: ProjectScope = { projects: [], active: null };

interface ProjectScopeSelectorProps {
	scope: ProjectScope;
	onChange: (projects: string[] | null) => void;
}

const MENU_CLOSE_MS = 120;
/** Horizontal padding of the slot around the trigger (`padding: 0 8px`). */
const SLOT_PADDING = 16;
/** Subpixel buffer. The hidden tab row is measured at the active tab's weight, so this stays small. */
const TAB_SLACK = 2;

/** Next or previous tab stop outside the portaled project menu. */
function focusAdjacent(from: HTMLElement, direction: 1 | -1): void {
	const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
	const stops = [...document.querySelectorAll<HTMLElement>(selector)].filter(element => element.tabIndex >= 0 && !element.closest('[data-project-menu]'));
	const index = stops.indexOf(from);
	if (index < 0) return;
	stops[index + direction]?.focus();
}

/** Full width of the trigger, including a label that the on-screen cap currently clips. */
function measureFullTriggerWidth(trigger: HTMLElement): number {
	const clone = trigger.cloneNode(true) as HTMLElement;
	clone.removeAttribute('id');
	clone.setAttribute('aria-hidden', 'true');
	clone.style.position = 'fixed';
	clone.style.left = '-10000px';
	clone.style.top = '0';
	clone.style.maxWidth = 'none';
	clone.style.width = 'max-content';
	clone.style.visibility = 'hidden';
	clone.style.pointerEvents = 'none';
	const host = trigger.parentElement ?? document.body;
	host.appendChild(clone);
	const width = Math.ceil(clone.getBoundingClientRect().width);
	clone.remove();
	return width;
}

/** Room left for the trigger once every tab and the actions menu have their place. */
function widthInsideBar(bar: HTMLElement, desired: number): number {
	const tabs = bar.querySelector<HTMLElement>('[data-nav-tabs-measure]');
	const actions = bar.querySelector<HTMLElement>('[data-nav-actions]');
	const tabsWidth = tabs ? Array.from(tabs.children).reduce((sum, child) => sum + (child as HTMLElement).getBoundingClientRect().width, 0) : 0;
	if (tabsWidth <= 0) return projectSelectorMaxWidth(desired, PROJECT_SELECTOR_FLOOR, Number.POSITIVE_INFINITY);
	const barWidth = bar.getBoundingClientRect().width;
	const actionsWidth = actions?.getBoundingClientRect().width ?? 0;
	const room = barWidth - tabsWidth - actionsWidth - SLOT_PADDING - TAB_SLACK;
	const barLimit = Math.max(0, barWidth - actionsWidth - SLOT_PADDING);
	return projectSelectorMaxWidth(desired, room, barLimit);
}

const menuIn = keyframes`
	from { opacity: 0; transform: translateY(var(--select-menu-shift, -4px)); }
	to   { opacity: 1; transform: translateY(0); }
`;

const menuOut = keyframes`
	from { opacity: 1; transform: translateY(0); }
	to   { opacity: 0; transform: translateY(var(--select-menu-shift, -4px)); }
`;

const Trigger = styled.button<{ $open: boolean }>`
	position: relative;
	display: inline-flex;
	align-items: center;
	gap: 7px;
	min-width: 0;
	height: 26px;
	box-sizing: border-box;
	padding: 0 28px 0 9px;
	font-size: 12.4px;
	font-weight: 500;
	font-family: inherit;
	text-align: left;
	white-space: nowrap;
	cursor: pointer;
	border-radius: 6px;
	color: var(--vscode-foreground);
	background-color: var(--vscode-input-background);
	border: 1px solid ${({ $open }) => ($open ? 'var(--vscode-focusBorder)' : 'var(--vscode-dropdown-border)')};
	transition:
		border-color 0.15s ease,
		background-color 0.15s ease;
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

/** The only configured project: same look as the trigger, nothing to open. */
const SingleProject = styled.div`
	display: inline-flex;
	align-items: center;
	gap: 7px;
	min-width: 0;
	height: 26px;
	box-sizing: border-box;
	padding: 0 10px 0 9px;
	font-size: 12.4px;
	font-weight: 500;
	white-space: nowrap;
	border-radius: 6px;
	color: var(--vscode-foreground);
	border: 1px solid var(--vscode-dropdown-border);
	cursor: default;
`;

const TriggerLabel = styled.span`
	overflow: hidden;
	text-overflow: ellipsis;
`;

const Chevron = styled.span<{ $open: boolean }>`
	position: absolute;
	right: 8px;
	top: 50%;
	display: flex;
	width: 14px;
	height: 14px;
	pointer-events: none;
	transform: translateY(-50%) rotate(${({ $open }) => ($open ? '180deg' : '0deg')});
	transition: transform 0.15s ease;
`;

const Menu = styled.ul<{ $lightTheme: boolean; $upwards: boolean; $closing: boolean; $searchable: boolean }>`
	--select-menu-shift: ${({ $upwards }) => ($upwards ? '4px' : '-4px')};
	position: fixed;
	z-index: 10001;
	box-sizing: border-box;
	margin: 0;
	padding: 6px 0;
	list-style: none;
	min-width: 160px;
	max-width: min(${PROJECT_SELECTOR_CEILING}px, calc(100vw - 16px));
	${({ $searchable }) =>
		$searchable
			? css`
					/* Search box and footer stay put; only the project rows scroll. */
					display: flex;
					flex-direction: column;
					overflow: hidden;
					& > li {
						flex-shrink: 0;
					}
					& > li[data-project-scroll] {
						flex: 1 1 auto;
						min-height: 0;
						overflow-y: auto;
					}
				`
			: css`
					overflow-y: auto;
				`};
	background-color: color-mix(in srgb, var(--vscode-editor-background) ${({ $lightTheme }) => ($lightTheme ? '75%' : '72%')}, transparent);
	backdrop-filter: blur(3px) saturate(140%);
	-webkit-backdrop-filter: blur(3px) saturate(140%);
	border: 1px solid var(--vscode-panel-border);
	border-radius: 6px;
	box-shadow: 0 8px 24px rgba(0, 0, 0, ${({ $lightTheme }) => ($lightTheme ? '0.12' : '0.2')});
	animation: ${({ $closing }) =>
		$closing
			? css`
					${menuOut} ${MENU_CLOSE_MS}ms ease-in forwards
				`
			: css`
					${menuIn} 0.15s ease-out
				`};
	pointer-events: ${({ $closing }) => ($closing ? 'none' : 'auto')};
`;

const Row = styled.li`
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 7px 14px;
	font-size: 12px;
	cursor: pointer;
	white-space: nowrap;
	overflow: hidden;
	color: var(--vscode-foreground);
	&:hover,
	&:focus-within {
		background: var(--vscode-list-hoverBackground);
	}
`;

const ActionRow = styled(Row)`
	padding: 0;
	color: var(--vscode-foreground);
`;

const ActionButton = styled.button`
	display: flex;
	align-items: center;
	gap: 8px;
	width: 100%;
	margin: 0;
	padding: 7px 14px;
	border: none;
	background: transparent;
	color: inherit;
	font: inherit;
	font-size: 12px;
	text-align: left;
	cursor: pointer;
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: -1px;
	}
`;

const RowLabel = styled.span`
	overflow: hidden;
	text-overflow: ellipsis;
`;

/** Project key followed by its name: the key keeps its width, only the name is cut. */
const RowKey = styled(RowLabel)`
	flex-shrink: 0;
`;

/** Project name next to its key (site projects). */
const RowName = styled.span`
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	color: var(--vscode-descriptionForeground);
`;

const SearchItem = styled.li`
	padding: 0 8px 6px;
`;

const SearchInput = styled.input`
	display: block;
	width: 100%;
	height: 24px;
	box-sizing: border-box;
	padding: 2px 6px;
	font-family: inherit;
	font-size: 12px;
	color: var(--vscode-input-foreground);
	background-color: var(--vscode-input-background);
	border: 1px solid var(--vscode-input-border, transparent);
	border-radius: 4px;
	outline: none;
	&::placeholder {
		color: var(--vscode-input-placeholderForeground);
	}
	&:focus {
		border-color: var(--vscode-focusBorder);
	}
`;

const RowList = styled.ul`
	margin: 0;
	padding: 0;
	list-style: none;
`;

const EmptyRow = styled.li`
	padding: 7px 14px;
	font-size: 12px;
	white-space: nowrap;
	color: var(--vscode-descriptionForeground);
	cursor: default;
`;

const Divider = styled.li`
	height: 0;
	margin: 6px 0;
	border-top: 1px solid var(--vscode-panel-border);
	list-style: none;
`;

function CustomizeIcon() {
	return (
		<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
			<path d="M6.6 1.2l2.2 2.2-5.2 5.2H1.4V6.4z" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
			<path d="M1.2 8.8h7.6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
		</svg>
	);
}

function ChevronDownIcon() {
	return (
		<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" width="14" height="14" aria-hidden>
			<path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
		</svg>
	);
}

/**
 * Project selector of the navigation bar. With one project it only names it (there is nothing to
 * choose); with several, the menu keeps checkboxes open until it closes, then applies the
 * combination once. The projects are the configured ones or, in site mode (Jira with no project
 * configured), every project of the site; above `PROJECT_SEARCH_THRESHOLD` the menu adds a search box.
 */
const ProjectScopeSelector: React.FC<ProjectScopeSelectorProps> = ({ scope, onChange }) => {
	const [customizing, setCustomizing] = useState(false);
	const triggerId = useId();
	const listId = `${triggerId}-menu`;
	const allCheckboxId = `${triggerId}-all`;

	const [open, setOpen] = useState(false);
	const [closing, setClosing] = useState(false);
	const expanded = open && !closing;
	const [placement, setPlacement] = useState<MenuPlacement | null>(null);
	const [draft, setDraft] = useState<string[]>([]);
	const [maxWidth, setMaxWidth] = useState(PROJECT_SELECTOR_FLOOR);
	const [query, setQuery] = useState('');
	const searchable = showProjectSearch(scope);
	const siteMode = scope.source === 'site';
	const triggerRef = useRef<HTMLButtonElement>(null);
	const singleRef = useRef<HTMLDivElement>(null);
	const menuRef = useRef<HTMLUListElement>(null);
	const allCheckboxRef = useRef<HTMLInputElement>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const skipCommitRef = useRef(false);
	/** What to focus once the menu is placed: an option index, or the search box. */
	const pendingFocusRef = useRef<number | 'search' | null>(null);

	const applyDraft = useCallback(() => {
		const next = commitSelection(draft, scope.projects);
		if (!sameProjectSelection(next, scope.active, scope.projects)) onChange(next);
	}, [draft, onChange, scope.active, scope.projects]);

	const closeMenu = useCallback(
		(refocus: boolean, commit = true) => {
			if (closeTimerRef.current) return;
			if (commit && !skipCommitRef.current) applyDraft();
			skipCommitRef.current = false;
			if (refocus) triggerRef.current?.focus();
			setClosing(true);
			closeTimerRef.current = setTimeout(() => {
				closeTimerRef.current = null;
				setOpen(false);
				setClosing(false);
				setPlacement(null);
				setQuery('');
			}, MENU_CLOSE_MS);
		},
		[applyDraft]
	);

	const openMenu = useCallback(
		(focusTarget?: number | 'search') => {
			if (closeTimerRef.current) {
				clearTimeout(closeTimerRef.current);
				closeTimerRef.current = null;
			}
			pendingFocusRef.current = focusTarget ?? (showProjectSearch(scope) ? 'search' : null);
			setQuery('');
			setDraft(resolvedProjects(scope));
			setClosing(false);
			setPlacement(null);
			setOpen(true);
		},
		[scope]
	);

	useEffect(
		() => () => {
			if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
		},
		[]
	);

	useLayoutEffect(() => {
		if (!expanded || pendingFocusRef.current === null || !placement) return;
		const pending = pendingFocusRef.current;
		const option = pending === 'search' ? searchRef.current : menuRef.current?.querySelectorAll<HTMLElement>('[data-project-option]')[pending];
		if (!option) return;
		option.focus();
		if (document.activeElement === option) pendingFocusRef.current = null;
	}, [expanded, placement]);

	useLayoutEffect(() => {
		if (!open || placement || !triggerRef.current || !menuRef.current) return;
		const trigger = triggerRef.current.getBoundingClientRect();
		const menu = menuRef.current;
		menu.style.minWidth = `${Math.max(trigger.width, 180)}px`;
		// Filtering must not make a long list jump in width: keep the width of the full list.
		if (searchable) menu.style.width = `${menu.offsetWidth}px`;
		setPlacement(menuPlacement({ top: trigger.top, bottom: trigger.bottom, left: trigger.left, width: trigger.width }, menu.scrollHeight, { width: window.innerWidth, height: window.innerHeight }, menu.offsetWidth));
	}, [open, placement, draft.length, scope.projects.length, searchable]);

	useEffect(() => {
		if (!expanded) return;
		const isInside = (target: EventTarget | null) => target instanceof Node && (triggerRef.current?.contains(target) || menuRef.current?.contains(target));
		const onPointerDown = (event: MouseEvent) => {
			if (!isInside(event.target)) closeMenu(false);
		};
		const onScrollOrWheel = (event: Event) => {
			if (!isInside(event.target)) closeMenu(false);
		};
		const onResize = () => closeMenu(false);
		document.addEventListener('mousedown', onPointerDown);
		document.addEventListener('wheel', onScrollOrWheel, { capture: true, passive: true });
		document.addEventListener('scroll', onScrollOrWheel, true);
		window.addEventListener('resize', onResize);
		window.addEventListener('blur', onResize);
		return () => {
			document.removeEventListener('mousedown', onPointerDown);
			document.removeEventListener('wheel', onScrollOrWheel, { capture: true });
			document.removeEventListener('scroll', onScrollOrWheel, true);
			window.removeEventListener('resize', onResize);
			window.removeEventListener('blur', onResize);
		};
	}, [expanded, closeMenu]);

	const allCount = scope.projects.length;
	const draftAll = draft.length >= allCount;
	const draftSome = draft.length > 0 && draft.length < allCount;

	const { label, title, markers } = triggerLabel(scope);
	const markerKey = markers.join('\0');

	// Grow into leftover bar space so a long project name stays readable, without
	// taking the room the tabs need to stay visible.
	useLayoutEffect(() => {
		const trigger = triggerRef.current ?? singleRef.current;
		if (!trigger) return;
		let cancelled = false;
		const apply = () => {
			if (cancelled) return;
			const current = triggerRef.current ?? singleRef.current;
			if (!current) return;
			const desired = measureFullTriggerWidth(current);
			if (desired <= 0) return;
			const bar = current.closest<HTMLElement>('[data-navigation-bar]');
			const next = bar ? widthInsideBar(bar, desired) : projectSelectorMaxWidth(desired, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
			setMaxWidth(width => (Math.abs(width - next) < 1 ? width : next));
		};
		apply();
		// The tab measure can report 0 until the browser finishes layout.
		const frame = requestAnimationFrame(apply);
		const bar = trigger.closest<HTMLElement>('[data-navigation-bar]');
		const observer = new ResizeObserver(apply);
		if (bar) {
			observer.observe(bar);
			const tabs = bar.querySelector<HTMLElement>('[data-nav-tabs-measure]');
			const actions = bar.querySelector<HTMLElement>('[data-nav-actions]');
			if (tabs) observer.observe(tabs);
			if (actions) observer.observe(actions);
		}
		void document.fonts?.ready.then(apply);
		return () => {
			cancelled = true;
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [label, markerKey]);

	if (!scope.projects.length) {
		return null;
	}
	const selected = resolvedProjects(scope);
	const tintProject = selected.length === 1 ? selected[0] : null;
	const tint = tintProject ? getProjectColors(tintProject) : null;

	if (scope.projects.length === 1) {
		const project = scope.projects[0];
		const colors = getProjectColors(project);
		return (
			<div style={{ display: 'flex', alignItems: 'center', flex: '0 0 auto', padding: '0 8px', minWidth: 0 }}>
				<SingleProject ref={singleRef} title={title} style={{ maxWidth, backgroundColor: colors.strongBackground, borderColor: colors.strongBorder }}>
					<ProjectMarker project={project} size={10} />
					<TriggerLabel>{label}</TriggerLabel>
				</SingleProject>
			</div>
		);
	}

	const toggleProject = (project: string) => {
		setDraft(current => toggleDraftProject(current, project, scope));
	};

	const selectAll = () => setDraft(scope.projects.slice());

	// Options: "All projects", the projects matching the search, the footer action.
	const visibleProjects = filterProjects(scope, query);
	const optionCount = visibleProjects.length + 2;

	const focusOption = (index: number) => {
		menuRef.current?.querySelectorAll<HTMLElement>('[data-project-option]')[index]?.focus();
	};

	const focusTarget = (target: number | 'search') => {
		if (target === 'search') searchRef.current?.focus();
		else focusOption(target);
	};

	const focusInsideMenu = (target: EventTarget | null) => target instanceof Node && (triggerRef.current?.contains(target) || menuRef.current?.contains(target));

	const closeWhenFocusLeaves = (event: React.FocusEvent) => {
		if (!expanded || focusInsideMenu(event.relatedTarget)) return;
		closeMenu(false);
	};

	const onOptionKeyDown = (index: number, event: React.KeyboardEvent<HTMLElement>) => {
		// Above the first option sits the search box.
		if (searchable && index === 0 && (event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey))) {
			event.preventDefault();
			searchRef.current?.focus();
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
			event.preventDefault();
			const action = event.key === 'ArrowDown' ? 'next' : event.key === 'ArrowUp' ? 'previous' : event.key === 'Home' ? 'first' : 'last';
			focusOption(moveActiveIndex(index, action, optionCount));
			return;
		}
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeMenu(true);
			return;
		}
		if (event.key !== 'Tab') return;
		const forward = !event.shiftKey;
		const leaving = forward ? index === optionCount - 1 : index === 0;
		event.preventDefault();
		if (!leaving) {
			focusOption(index + (forward ? 1 : -1));
			return;
		}
		closeMenu(false);
		const trigger = triggerRef.current;
		if (!trigger) return;
		if (forward) queueMicrotask(() => focusAdjacent(trigger, 1));
		else trigger.focus();
	};

	const openCustomize = () => {
		applyDraft();
		skipCommitRef.current = true;
		setCustomizing(true);
		closeMenu(false, false);
	};

	// Site mode: the project list is the project setting itself, so offer to fill it in.
	const chooseProjects = () => {
		closeMenu(true);
		window.postMessage({ command: 'showSettings', section: 'provider', focusSettings: PROJECT_SETTING_KEYS }, '*');
	};

	const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			focusOption(0);
			return;
		}
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeMenu(true);
			return;
		}
		if (event.key !== 'Tab') return;
		event.preventDefault();
		if (!event.shiftKey) {
			focusOption(0);
			return;
		}
		closeMenu(false);
		triggerRef.current?.focus();
	};

	const allRow = (
		<Row onMouseDown={event => event.preventDefault()} onClick={selectAll}>
			<Checkbox
				ref={allCheckboxRef}
				id={allCheckboxId}
				data-project-option=""
				checked={draftAll}
				indeterminate={draftSome}
				aria-label="All projects"
				onClick={event => event.stopPropagation()}
				onChange={selectAll}
				onKeyDown={event => {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						selectAll();
						return;
					}
					onOptionKeyDown(0, event);
				}}
			/>
			{!siteMode && <ProjectMarkerStack projects={scope.projects} size={10} />}
			<RowLabel title={siteMode ? 'All projects on the Jira site' : `All projects (${scope.projects.join(', ')})`}>All projects</RowLabel>
		</Row>
	);

	const projectRows = visibleProjects.map((project, index) => {
		const checked = draft.includes(project);
		const name = scope.names?.[project];
		const shownName = name && name !== project ? name : null;
		const rowTitle = shownName ? `Project: ${project} — ${shownName}` : `Project: ${project}`;
		return (
			<Row key={project} onMouseDown={event => event.preventDefault()} onClick={() => toggleProject(project)}>
				<Checkbox
					data-project-option=""
					checked={checked}
					aria-label={shownName ? `${project} — ${shownName}` : project}
					onClick={event => event.stopPropagation()}
					onChange={() => toggleProject(project)}
					onKeyDown={event => {
						if (event.key === 'Enter' || event.key === ' ') {
							event.preventDefault();
							toggleProject(project);
							return;
						}
						onOptionKeyDown(index + 1, event);
					}}
				/>
				<ProjectMarker project={project} size={10} />
				{shownName ? <RowKey title={rowTitle}>{project}</RowKey> : <RowLabel title={rowTitle}>{project}</RowLabel>}
				{shownName && <RowName title={rowTitle}>{shownName}</RowName>}
			</Row>
		);
	});

	const footerAction = siteMode ? chooseProjects : openCustomize;

	const menu =
		open &&
		createPortal(
			<Menu
				ref={menuRef}
				id={listId}
				role="group"
				aria-labelledby={triggerId}
				data-project-menu=""
				$lightTheme={isLightTheme()}
				$upwards={Boolean(placement?.openUpwards)}
				$closing={closing}
				$searchable={searchable}
				onBlur={closeWhenFocusLeaves}
				style={placement ? { top: placement.top, left: placement.left, maxHeight: placement.maxHeight } : { top: 0, left: 0, visibility: 'hidden' as const }}
			>
				{searchable ? (
					<>
						<SearchItem>
							<SearchInput ref={searchRef} type="search" placeholder="Filter projects" aria-label="Filter projects" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={onSearchKeyDown} />
						</SearchItem>
						<li data-project-scroll="">
							<RowList>
								{allRow}
								{projectRows}
								{!visibleProjects.length && <EmptyRow onMouseDown={event => event.preventDefault()}>No projects match</EmptyRow>}
							</RowList>
						</li>
					</>
				) : (
					<>
						{allRow}
						{projectRows}
					</>
				)}
				<Divider role="separator" />
				<ActionRow>
					<ActionButton
						type="button"
						data-project-option=""
						onMouseDown={event => event.preventDefault()}
						onClick={footerAction}
						onKeyDown={event => {
							if (event.key === 'Enter' || event.key === ' ') {
								event.preventDefault();
								footerAction();
								return;
							}
							onOptionKeyDown(optionCount - 1, event);
						}}
					>
						<CustomizeIcon />
						<RowLabel>{siteMode ? 'Choose projects...' : 'Customize...'}</RowLabel>
					</ActionButton>
				</ActionRow>
			</Menu>,
			document.body
		);

	return (
		<div style={{ display: 'flex', alignItems: 'center', flex: '0 0 auto', padding: '0 8px', minWidth: 0 }}>
			<Trigger
				ref={triggerRef}
				id={triggerId}
				type="button"
				aria-haspopup="true"
				aria-expanded={expanded}
				aria-controls={expanded ? listId : undefined}
				aria-label="Project"
				title={title}
				$open={expanded}
				onClick={() => (expanded ? closeMenu(true) : openMenu())}
				onBlur={closeWhenFocusLeaves}
				onKeyDown={event => {
					if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !event.altKey) {
						event.preventDefault();
						const target = event.key === 'ArrowUp' ? optionCount - 1 : searchable ? 'search' : 0;
						if (expanded) focusTarget(target);
						else openMenu(target);
						return;
					}
					if (event.key === 'Tab' && expanded) {
						event.preventDefault();
						if (event.shiftKey) {
							closeMenu(false);
							const trigger = triggerRef.current;
							if (trigger) queueMicrotask(() => focusAdjacent(trigger, -1));
						} else {
							focusTarget(searchable ? 'search' : 0);
						}
						return;
					}
					if (event.key === 'Escape' && expanded) {
						event.preventDefault();
						closeMenu(true);
					}
				}}
				style={{
					maxWidth,
					backgroundColor: tint ? tint.strongBackground : 'var(--vscode-input-background)',
					borderColor: expanded ? 'var(--vscode-focusBorder)' : tint ? tint.strongBorder : 'var(--vscode-dropdown-border)'
				}}
			>
				{markers.length > 1 ? <ProjectMarkerStack projects={markers} size={10} /> : markers.length === 1 ? <ProjectMarker project={markers[0]} size={10} /> : null}
				<TriggerLabel>{label}</TriggerLabel>
				<Chevron $open={expanded}>
					<ChevronDownIcon />
				</Chevron>
			</Trigger>
			{menu}
			{customizing && <ProjectCustomizeDialog scope={scope} onClose={() => setCustomizing(false)} />}
		</div>
	);
};

export default ProjectScopeSelector;
