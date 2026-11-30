import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import styled, { css, keyframes } from 'styled-components';
import { isLightTheme } from '../../utils/themeColors';

// Animation keyframes for dropdown
const fadeInScale = keyframes`
	from {
		opacity: 0;
		transform: translateY(-4px);
	}
	to {
		opacity: 1;
		transform: translateY(0);
	}
`;

// Base styles shared between NavTab and NavOverflowBtn (first-level tabs only)
const baseNavButtonStyles = css<{ $isActive: boolean; $lightTheme: boolean }>`
	padding: 10px 16px 6px;
	border: none;
	background-color: ${props => (props.$isActive ? 'transparent' : props.$lightTheme ? 'rgba(0, 0, 0, 0.06)' : 'rgba(0, 0, 0, 0.22)')};
	color: ${props => (props.$isActive ? (props.$lightTheme ? '#1e1e1e' : 'var(--vscode-tab-activeForeground)') : props.$lightTheme ? '#333333' : 'var(--vscode-tab-inactiveForeground)')};
	border-bottom: ${props => (props.$isActive ? (props.$lightTheme ? '2px solid #007acc' : '2px solid var(--vscode-progressBar-background)') : '2px solid transparent')};
	font-size: 12.4px;
	font-weight: ${props => (props.$isActive ? '600' : '400')};
	transition: all 0.2s ease;
	display: flex;
	align-items: center;
	gap: 8px;
	white-space: nowrap;
`;

// Styled components for navigation elements
const NavTab = styled.button<{ $isActive: boolean; $lightTheme: boolean }>`
	${baseNavButtonStyles}
	cursor: ${props => (props.$isActive ? 'default' : 'pointer')};

	&:not(.nav-tab-active):hover {
		background-color: ${props => (props.$lightTheme ? 'rgba(0, 123, 255, 0.05)' : 'rgba(255, 255, 255, 0.05)')};
	}
`;

const NavOverflowBtn = styled.button<{
	$isActive: boolean;
	$lightTheme: boolean;
}>`
	${baseNavButtonStyles}
	cursor: pointer;

	&:hover {
		background-color: ${props => (props.$lightTheme ? 'rgba(0, 123, 255, 0.05)' : 'rgba(255, 255, 255, 0.05)')};
	}
`;

const NavOverflowItem = styled.button<{ $isActive: boolean }>`
	width: 100%;
	padding: 8px 14px;
	border: none;
	background-color: ${props => (props.$isActive ? 'var(--vscode-list-activeSelectionBackground)' : 'transparent')};
	color: ${props => (props.$isActive ? 'var(--vscode-list-activeSelectionForeground)' : 'var(--vscode-foreground)')};
	cursor: pointer;
	text-align: left;
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 12px;

	&:hover {
		background-color: var(--vscode-list-hoverBackground);
	}
`;

const NavOverflowMenu = styled.div`
	position: absolute;
	right: 0;
	top: 100%;
	margin-top: 6px;
	background-color: var(--vscode-editor-background);
	border: 1px solid var(--vscode-panel-border);
	border-radius: 6px;
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
	z-index: 10;
	min-width: 180px;
	padding: 6px 0;
	animation: ${fadeInScale} 0.15s ease-out;
	transform-origin: top right;
`;

// Inline styles for measurement (mirrors baseNavButtonStyles)
const getTabStyles = (isActive: boolean): React.CSSProperties => ({
	padding: '10px 16px 6px',
	border: 'none',
	backgroundColor: 'transparent',
	fontSize: '12.4px',
	fontWeight: isActive ? '600' : '400',
	display: 'flex',
	alignItems: 'center',
	gap: '8px',
	whiteSpace: 'nowrap'
});

type Section = 'search' | 'home' | 'portfolio' | 'team' | 'library' | 'metrics' | 'collaboration' | 'test';

/** Entries of the actions menu at the right end of the bar (see ViewActionsMessageHandler). */
export type ViewAction = 'settings' | 'openInEditor' | 'reload';

interface NavigationBarProps {
	activeSection: Section;
	onSectionChange: (section: Section) => void;
	collaborationBadgeCount?: number;
	showTestTab?: boolean;
	showCollaborationTab?: boolean;
	/** Actions offered by the host; the menu is hidden when empty. */
	viewActions?: ViewAction[];
	onViewAction?: (action: ViewAction) => void;
	/** Rendered between the tabs and the actions menu (the project selector). */
	trailingContent?: React.ReactNode;
}

// Search tab: magnifying glass SVG only (no label)
const SearchIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" style={{ width: '18px', height: '18px' }} aria-hidden>
		<path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
	</svg>
);

// Icon components
const HomeIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: '18px', height: '18px' }}>
		<path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5m.75-9 3-3 2.148 2.148A12.061 12.061 0 0 1 16.5 7.605" />
	</svg>
);

const PortfolioIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: '18px', height: '18px' }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122"
		/>
	</svg>
);

const TeamIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: '18px', height: '18px' }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z"
		/>
	</svg>
);

const LibraryIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: '18px', height: '18px' }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25"
		/>
	</svg>
);

const MetricsIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: '18px', height: '18px' }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z"
		/>
	</svg>
);

const TestIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" style={{ width: '18px', height: '18px' }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M9.75 3.104v5.714a2.25 2.25 0 0 1-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 0 1 4.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0 1 12 15a9.065 9.065 0 0 0-6.23.693L5 14.5m14.8.8 1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0 1 12 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5"
		/>
	</svg>
);

const CollaborationIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: '18px', height: '18px' }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 0 1-.825-.242m9.345-8.334a2.126 2.126 0 0 0-.476-.095 48.64 48.64 0 0 0-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0 0 11.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155"
		/>
	</svg>
);

const MoreActionsIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" style={{ width: '18px', height: '18px' }} aria-hidden>
		<path strokeLinecap="round" strokeLinejoin="round" d="M12 6.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 12.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5ZM12 18.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z" />
	</svg>
);

const SettingsIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" style={{ width: '16px', height: '16px' }} aria-hidden>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z"
		/>
		<path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
	</svg>
);

const OpenInEditorIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" style={{ width: '16px', height: '16px' }} aria-hidden>
		<path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
	</svg>
);

const ReloadIcon = () => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" style={{ width: '16px', height: '16px' }} aria-hidden>
		<path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
	</svg>
);

const VIEW_ACTION_ITEMS: Record<ViewAction, { label: string; Icon: React.FC }> = {
	settings: { label: 'Settings', Icon: SettingsIcon },
	openInEditor: { label: 'Open as Editor', Icon: OpenInEditorIcon },
	reload: { label: 'Reload', Icon: ReloadIcon }
};

/**
 * "More actions" menu pinned to the right end of the tab bar. VS Code shows these
 * actions in the view title bar, which an editor tab and the standalone app lack.
 * It is separate from the "…" tab-overflow menu, which follows the visible tabs.
 */
const ViewActionsMenu: React.FC<{ actions: ViewAction[]; onAction: (action: ViewAction) => void; lightTheme: boolean }> = ({ actions, onAction, lightTheme }) => {
	const [open, setOpen] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	// Item to focus once the menu has rendered (WAI-ARIA menu button pattern).
	const initialFocusRef = useRef<'first' | 'last'>('first');
	const menuId = useId();

	const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

	const openMenu = (focus: 'first' | 'last') => {
		initialFocusRef.current = focus;
		setOpen(true);
	};

	const closeMenu = (returnFocus: boolean) => {
		setOpen(false);
		if (returnFocus) buttonRef.current?.focus();
	};

	// Move focus into the menu when it opens.
	useEffect(() => {
		if (!open) return;
		const list = items();
		(initialFocusRef.current === 'last' ? list[list.length - 1] : list[0])?.focus();
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const handleClickOutside = (e: MouseEvent) => {
			if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
		};
		const handleKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.stopPropagation();
				closeMenu(true);
			}
		};
		document.addEventListener('mousedown', handleClickOutside);
		document.addEventListener('keydown', handleKey);
		return () => {
			document.removeEventListener('mousedown', handleClickOutside);
			document.removeEventListener('keydown', handleKey);
		};
	}, [open]);

	const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			openMenu(e.key === 'ArrowUp' ? 'last' : 'first');
		}
	};

	const handleMenuKeyDown = (e: React.KeyboardEvent) => {
		const list = items();
		const index = list.indexOf(document.activeElement as HTMLButtonElement);
		let next: HTMLButtonElement | undefined;
		switch (e.key) {
			case 'ArrowDown':
				next = list[(index + 1) % list.length];
				break;
			case 'ArrowUp':
				next = list[(index - 1 + list.length) % list.length];
				break;
			case 'Home':
				next = list[0];
				break;
			case 'End':
				next = list[list.length - 1];
				break;
			case 'Tab':
				// Leave the menu with the normal tab order.
				closeMenu(false);
				return;
			default:
				return;
		}
		e.preventDefault();
		next?.focus();
	};

	return (
		<div ref={containerRef} data-nav-actions="" style={{ position: 'relative', display: 'flex', flex: 'none', marginLeft: 'auto' }}>
			<NavOverflowBtn
				ref={buttonRef}
				type="button"
				className="nav-actions-btn"
				aria-label="More actions"
				title="More actions"
				aria-haspopup="menu"
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				onClick={() => (open ? closeMenu(false) : openMenu('first'))}
				onKeyDown={handleTriggerKeyDown}
				$isActive={false}
				$lightTheme={lightTheme}
				style={{ padding: '10px 12px 6px', minWidth: '40px', justifyContent: 'center' }}
			>
				<MoreActionsIcon />
			</NavOverflowBtn>
			{open && (
				<NavOverflowMenu ref={menuRef} id={menuId} role="menu" aria-label="More actions" onKeyDown={handleMenuKeyDown}>
					{actions.map(action => {
						const { label, Icon } = VIEW_ACTION_ITEMS[action];
						return (
							<NavOverflowItem
								key={action}
								type="button"
								role="menuitem"
								tabIndex={-1}
								$isActive={false}
								onClick={() => {
									// Focus a control that outlives the menu first, so a dialog opened by the
									// action (Settings) returns focus to it when it closes.
									closeMenu(true);
									onAction(action);
								}}
							>
								<Icon />
								<span>{label}</span>
							</NavOverflowItem>
						);
					})}
				</NavOverflowMenu>
			)}
		</div>
	);
};

const NavigationBar: React.FC<NavigationBarProps> = ({ activeSection, onSectionChange, collaborationBadgeCount = 0, showTestTab = false, showCollaborationTab = false, viewActions = [], onViewAction, trailingContent }) => {
	const lightTheme = isLightTheme();
	const tabs = useMemo(() => {
		const baseTabs = [
			{ id: 'search' as const, label: '', Icon: SearchIcon, iconOnly: true },
			{ id: 'home' as const, label: 'Home', Icon: HomeIcon, iconOnly: false },
			{
				id: 'portfolio' as const,
				label: 'Portfolio',
				Icon: PortfolioIcon,
				iconOnly: false
			},
			{ id: 'team' as const, label: 'Team', Icon: TeamIcon, iconOnly: false },
			{
				id: 'metrics' as const,
				label: 'Metrics',
				Icon: MetricsIcon,
				iconOnly: false
			},
			...(showCollaborationTab
				? [
						{
							id: 'collaboration' as const,
							label: 'Collaboration',
							Icon: CollaborationIcon,
							iconOnly: false
						}
					]
				: []),
			{
				id: 'library' as const,
				label: 'Library',
				Icon: LibraryIcon,
				iconOnly: false
			}
		];

		if (!showTestTab) {
			return baseTabs;
		}

		// Insert before Collaboration/Library so Test is easier to find in the overflow menu
		const testTab = {
			id: 'test' as const,
			label: 'Test',
			Icon: TestIcon,
			iconOnly: false
		};
		const metricsIndex = baseTabs.findIndex(tab => tab.id === 'metrics');
		const insertAt = metricsIndex >= 0 ? metricsIndex + 1 : baseTabs.length;
		return [...baseTabs.slice(0, insertAt), testTab, ...baseTabs.slice(insertAt)];
	}, [showTestTab, showCollaborationTab]);
	const [visibleCount, setVisibleCount] = useState(tabs.length);
	const [overflowOpen, setOverflowOpen] = useState(false);
	const [lastReorderedTabId, setLastReorderedTabId] = useState<Section | null>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const measureTabsRef = useRef<HTMLDivElement>(null);
	const measureOverflowRef = useRef<HTMLButtonElement>(null);
	const realOverflowButtonRef = useRef<HTMLButtonElement>(null);

	const recomputeVisibleTabs = useCallback(() => {
		if (!containerRef.current || !measureTabsRef.current) return;

		// The tab container takes the bar's width minus the actions menu pinned to the right.
		const availableWidth = containerRef.current.getBoundingClientRect().width;
		const tabWidths = Array.from(measureTabsRef.current.children).map(child => (child as HTMLElement).getBoundingClientRect().width);

		// Use real overflow button width if available (when rendered), otherwise use measured width
		const realOverflowWidth = realOverflowButtonRef.current?.getBoundingClientRect().width;
		const overflowWidth = realOverflowWidth ?? measureOverflowRef.current?.getBoundingClientRect().width ?? 0;

		// First, check if all tabs fit without overflow
		let totalTabsWidth = 0;
		for (let i = 0; i < tabWidths.length; i += 1) {
			totalTabsWidth += tabWidths[i];
		}

		let nextVisibleCount = tabs.length;

		// If all tabs don't fit, calculate how many tabs + overflow button fit
		if (totalTabsWidth > availableWidth) {
			// Start from the beginning and add tabs one by one until we can't fit more
			// along with the overflow button
			let usedWidth = overflowWidth;
			nextVisibleCount = 0;

			for (let i = 0; i < tabWidths.length; i += 1) {
				const testWidth = usedWidth + tabWidths[i];
				if (testWidth <= availableWidth) {
					usedWidth = testWidth;
					nextVisibleCount = i + 1;
				} else {
					break;
				}
			}

			// Ensure at least one tab is visible
			nextVisibleCount = Math.max(1, nextVisibleCount);
		}

		setVisibleCount(nextVisibleCount);
	}, [tabs.length]);

	// Reorder tabs when an overflow tab is selected to make it visible
	const reorderTabsForSelectedTab = useCallback(() => {
		// Check if the active section is in an overflow tab
		const activeTabIndex = tabs.findIndex(tab => tab.id === activeSection);

		// If active tab is not visible, reorder to make it visible
		if (activeTabIndex >= visibleCount && activeTabIndex !== -1) {
			// Strategy: Keep visible tabs except the last non-search tab, then add active tab
			// This ensures the active tab is shown AND there's still room for the overflow button
			const searchTab = tabs[0];
			const restTabs = tabs.slice(1);

			// Get tabs that should remain visible, leaving room for active tab and dropdown
			// We need: search + (visibleCount - 2) other tabs + active tab = visibleCount total
			const otherVisibleTabs = restTabs.slice(0, Math.max(0, visibleCount - 2));
			const activeTab = tabs[activeTabIndex];

			// Rebuild: search + other visible tabs + active tab
			// The dropdown button will still be shown because we have overflow tabs
			const reordered = [searchTab, ...otherVisibleTabs, activeTab];
			return reordered;
		}

		return null;
	}, [tabs, visibleCount, activeSection]);

	useLayoutEffect(() => {
		requestAnimationFrame(() => {
			recomputeVisibleTabs();
		});
	}, [recomputeVisibleTabs]);

	// Recalculate when the real overflow button is first rendered
	useLayoutEffect(() => {
		if (realOverflowButtonRef.current) {
			// Use requestAnimationFrame to ensure the button is fully rendered
			requestAnimationFrame(() => {
				recomputeVisibleTabs();
			});
		}
	}, [recomputeVisibleTabs]);

	useEffect(() => {
		const handleResize = () => {
			recomputeVisibleTabs();
		};
		window.addEventListener('resize', handleResize);
		return () => window.removeEventListener('resize', handleResize);
	}, [recomputeVisibleTabs]);

	useEffect(() => {
		const observer = new ResizeObserver(() => {
			recomputeVisibleTabs();
		});
		if (containerRef.current) {
			observer.observe(containerRef.current);
		}
		return () => observer.disconnect();
	}, [recomputeVisibleTabs]);

	// Observe the real overflow button when it's rendered
	useEffect(() => {
		if (!realOverflowButtonRef.current) return;

		const observer = new ResizeObserver(() => {
			recomputeVisibleTabs();
		});
		observer.observe(realOverflowButtonRef.current);
		return () => observer.disconnect();
	}, [recomputeVisibleTabs]);

	// Close overflow menu on click outside
	useEffect(() => {
		if (!overflowOpen) return;
		const handleClickOutside = (e: MouseEvent) => {
			if (realOverflowButtonRef.current && !realOverflowButtonRef.current.closest('[data-overflow-container]')?.contains(e.target as Node)) {
				setOverflowOpen(false);
			}
		};
		document.addEventListener('mousedown', handleClickOutside);
		return () => document.removeEventListener('mousedown', handleClickOutside);
	}, [overflowOpen]);

	// Track when we reorder tabs for an overflow selection
	useEffect(() => {
		const activeTabIndex = tabs.findIndex(tab => tab.id === activeSection);
		if (activeTabIndex >= visibleCount && activeTabIndex !== -1) {
			// Active tab is in overflow, so we'll reorder
			setLastReorderedTabId(activeSection);
		} else if (lastReorderedTabId && activeTabIndex < visibleCount && activeTabIndex !== -1) {
			// We navigated to a visible tab, so reset the reorder state
			setLastReorderedTabId(null);
		}
	}, [activeSection, visibleCount, tabs, lastReorderedTabId]);

	// Get reordered tabs if an overflow tab is selected
	const shouldReorder = lastReorderedTabId !== null;
	const reorderedTabs = shouldReorder ? reorderTabsForSelectedTab() : null;
	const displayTabs = reorderedTabs || tabs;

	// Calculate visible tabs, ensuring dropdown is shown when there are overflow tabs
	const visibleTabs = displayTabs.slice(0, visibleCount);
	const overflowTabs = displayTabs.slice(visibleCount);
	const isOverflowActive = overflowTabs.some(tab => tab.id === activeSection);

	// If we're showing a reordered tab, we need to ensure there's always an overflow button
	// so the user can access other tabs
	// Keep dropdown visible if we're in a reordered state, OR if there are overflow tabs
	const hasOverflow = overflowTabs.length > 0 || shouldReorder;

	return (
		<div
			data-navigation-bar=""
			style={{
				display: 'flex',
				borderBottom: '1px solid var(--vscode-panel-border)',
				width: '100%',
				backgroundColor: 'var(--vscode-panel-background)'
			}}
		>
			<div
				style={{
					display: 'flex',
					gap: '0',
					flex: '1 1 auto',
					minWidth: 0,
					position: 'relative'
				}}
				ref={containerRef}
			>
				{visibleTabs.map(({ id, label, Icon, iconOnly }) => (
					<NavTab
						key={id}
						type="button"
						className={`nav-tab ${activeSection === id ? 'nav-tab-active' : ''}`}
						onClick={() => activeSection !== id && onSectionChange(id)}
						$isActive={activeSection === id}
						$lightTheme={lightTheme}
						aria-label={iconOnly ? 'Search' : undefined}
						title={iconOnly ? 'Search' : undefined}
					>
						<Icon />
						{!iconOnly && <span>{label}</span>}
						{id === 'collaboration' && collaborationBadgeCount > 0 && (
							<span
								style={{
									display: 'inline-flex',
									alignItems: 'center',
									justifyContent: 'center',
									minWidth: '18px',
									height: '18px',
									padding: '0 5px',
									borderRadius: '9px',
									backgroundColor: '#ff5252',
									color: '#fff',
									fontSize: '10px',
									fontWeight: '500',
									lineHeight: '1'
								}}
							>
								{collaborationBadgeCount > 99 ? '99+' : collaborationBadgeCount}
							</span>
						)}
					</NavTab>
				))}
				{hasOverflow && (
					<div style={{ position: 'relative', display: 'flex' }} data-overflow-container>
						<NavOverflowBtn
							ref={realOverflowButtonRef}
							type="button"
							className="nav-overflow-btn"
							aria-label="More tabs"
							onClick={() => setOverflowOpen(open => !open)}
							$isActive={isOverflowActive}
							$lightTheme={lightTheme}
							style={{
								padding: '10px 14px',
								minWidth: '44px',
								justifyContent: 'center'
							}}
						>
							<span style={{ fontSize: '18px', lineHeight: 1 }}>…</span>
						</NavOverflowBtn>
						{overflowOpen && (
							<NavOverflowMenu>
								{overflowTabs.map(({ id, label, Icon, iconOnly }) => (
									<NavOverflowItem
										key={id}
										type="button"
										className="nav-overflow-item"
										onClick={() => {
											if (activeSection !== id) {
												onSectionChange(id);
											}
											setOverflowOpen(false);
										}}
										$isActive={activeSection === id}
										aria-label={iconOnly ? 'Search' : undefined}
									>
										<Icon />
										{!iconOnly && <span>{label}</span>}
										{id === 'collaboration' && collaborationBadgeCount > 0 && (
											<span
												style={{
													display: 'inline-flex',
													alignItems: 'center',
													justifyContent: 'center',
													minWidth: '18px',
													height: '18px',
													padding: '0 5px',
													borderRadius: '9px',
													backgroundColor: '#ff5252',
													color: '#fff',
													fontSize: '10px',
													fontWeight: '500',
													lineHeight: '1',
													marginLeft: 'auto'
												}}
											>
												{collaborationBadgeCount > 99 ? '99+' : collaborationBadgeCount}
											</span>
										)}
									</NavOverflowItem>
								))}
							</NavOverflowMenu>
						)}
					</div>
				)}
				<div
					style={{
						position: 'absolute',
						visibility: 'hidden',
						height: 0,
						overflow: 'hidden',
						whiteSpace: 'nowrap'
					}}
				>
					<div ref={measureTabsRef} data-nav-tabs-measure="" style={{ display: 'inline-flex' }}>
						{tabs.map(({ id, label, Icon, iconOnly }) => (
							<button key={id} type="button" style={getTabStyles(id === activeSection)}>
								<Icon />
								{!iconOnly && <span>{label}</span>}
							</button>
						))}
					</div>
					<button
						ref={measureOverflowRef}
						type="button"
						style={{
							...getTabStyles(false),
							padding: '12px 14px',
							minWidth: '44px'
						}}
					>
						<span style={{ fontSize: '18px', lineHeight: 1 }}>…</span>
					</button>
				</div>
			</div>
			{trailingContent}
			{viewActions.length > 0 && onViewAction && <ViewActionsMenu actions={viewActions} onAction={onViewAction} lightTheme={lightTheme} />}
		</div>
	);
};

export default NavigationBar;
