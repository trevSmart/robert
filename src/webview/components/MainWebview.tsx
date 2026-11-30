/// <reference path="./common/CollapsibleCard.d.ts" />
import React, { FC } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '@vscode/codicons/dist/codicon.css';
import UserStoriesTable, { IterationsTable } from './common/UserStoriesTable';
import UserStoryForm from './common/UserStoryForm';
import TasksTable from './common/TasksTable';
import DefectsTable from './common/DefectsTable';
import DefectForm from './common/DefectForm';
import DiscussionsTable from './common/DiscussionsTable';
import TestCasesTable from './common/TestCasesTable';
import ScreenHeader from './common/ScreenHeader';
import OpenInJiraButton from './common/OpenInJiraButton';
import ProjectScopeSelector, { EMPTY_PROJECT_SCOPE, readProjectScope, type ProjectScope } from './common/ProjectScopeSelector';
import { sameProjectSelection } from '../utils/projectScopeSelection';
import NavigationBar, { type ViewAction } from './common/NavigationBar';
import SubTabsBar from './common/SubTabsBar';
import { getPortfolioSubTabs } from './sections/portfolio/portfolioSubTabs';
import SprintDetailsForm from './common/SprintDetailsForm';
import AssigneeHoursChart from './common/AssigneeHoursChart';
import './common/CollapsibleCard';
import CollaborationSection from './sections/CollaborationSection';
import HomeSection from './sections/HomeSection';
import ProviderUnavailable from './ProviderUnavailable';
import ProjectsLoading from './ProjectsLoading';
import LibrarySection, { type Tutorial } from './sections/LibrarySection';
import PortfolioSection, { type PortfolioViewType } from './sections/PortfolioSection';
import type { UserStoryFilters } from './sections/portfolio/types';
import MetricsSection from './sections/MetricsSection';
import SearchSection from './sections/SearchSection';
import TeamSection from './sections/TeamSection';
import TestSection from './sections/TestSection';
import { useSmoothScroll } from '../hooks/useSmoothScroll';
import { useNavigationHistory, type NavKey } from '../hooks/useNavigationHistory';
import { logDebug } from '../utils/vscodeApi';
import { type UserStory, type Defect, type Discussion, type TestCase, type GlobalSearchResultItem, type RecentlyViewedItem, type FavoriteItem, type JiraItemRef } from '../../types/jira';
import { FavoritesContext, favoriteKey } from './common/FavoritesContext';
import type { Holiday, CustomCalendarEvent } from '../../types/utils';
import { isLightTheme } from '../utils/themeColors';
import { missingViewData, pruneAttemptedLoads, attemptKey } from '../utils/viewDataNeeds';
import { navigationAfterProjectChange } from '../utils/navigationAfterProjectChange';
import { resolveStartupSection } from '../utils/startupSection';
import { calculateWIP, calculateBlockedItems, groupByState, aggregateDefectsBySeverity, calculateCompletedPoints, groupByBlockedStatus, resolveReadinessTarget, type VelocityData, type StateDistribution, type DefectsBySeverity, type BlockedDistribution } from '../utils/metricsUtils';
import { JiraLoadingIndicator } from './common/JiraLoadingIndicator';

import SettingsDialog from './settings/SettingsDialog';
import { CenteredContainer, Container, ContentArea, GlobalStyle, SmoothScrollContent, SmoothScrollWrapper, StickyNav, TabFadeWrapper } from './common/styled';
import { getVsCodeApi } from '../utils/vscodeApi';
import { setWebviewProvider, useProvider } from '../utils/providerState';
import { connectionFromIterationsMessage, providerSectionBody, type ProviderConnectionState } from '../utils/providerConnectionView';
import { applyProjectLoadMessage, projectsBeingLoaded, type ProjectLoadNotice } from '../utils/projectLoadNotice';
import type { JiraTask, JiraDefect, JiraUser } from '../../types/jira';

type SectionType = 'search' | 'home' | 'portfolio' | 'team' | 'library' | 'metrics' | 'collaboration' | 'test';
type ScreenType = 'iterations' | 'userStories' | 'userStoryDetail' | 'allUserStories' | 'defects' | 'defectDetail';

interface PortfolioViewConfig {
	id: PortfolioViewType;
	label: string;
	icon: string;
	description: string;
	component: FC<PortfolioViewProps>;
	dataLoader: () => Promise<void>;
	stateCleaner: () => void;
}

interface PortfolioViewProps {
	iterations: Iteration[];
	iterationsLoading: boolean;
	iterationsError: string | null;
	selectedIteration: Iteration | null;
	userStories: UserStory[];
	userStoriesLoading: boolean;
	userStoriesError: string | null;
	selectedUserStory: UserStory | null;
	userStoriesHasMore?: boolean;
	userStoriesLoadingMore?: boolean;
	loadMoreUserStories?: () => void;
	// Portfolio All User Stories props
	portfolioUserStories: UserStory[];
	portfolioUserStoriesLoading: boolean;
	portfolioUserStoriesHasMore?: boolean;
	portfolioUserStoriesLoadingMore?: boolean;
	// Sprint User Stories props
	sprintUserStories: UserStory[];
	sprintUserStoriesLoading: boolean;
	tasks: JiraTask[];
	tasksLoading: boolean;
	tasksError: string | null;
	userStoryDefects: JiraDefect[];
	userStoryDefectsLoading: boolean;
	_userStoryDefectsError: string | null;
	userStoryDiscussions: Discussion[];
	userStoryDiscussionsLoading: boolean;
	userStoryDiscussionsError: string | null;
	userStoryTestCases: TestCase[];
	userStoryTestCasesLoading: boolean;
	userStoryTestCasesError: string | null;
	_defects: JiraDefect[];
	_defectsLoading: boolean;
	_defectsError: string | null;
	_defectsHasMore?: boolean;
	_defectsLoadingMore?: boolean;
	_onLoadMoreDefects?: () => void;
	_selectedDefect: JiraDefect | null;
	activeUserStoryTab: 'tasks' | 'tests' | 'defects' | 'discussions' | 'revisions' | 'attachments';
	currentScreen: ScreenType;
	onLoadIterations: () => void;
	onIterationSelected: (iteration: Iteration) => void;
	onUserStorySelected: (userStory: UserStory) => void;
	onLoadUserStories: (iteration?: Iteration) => void;
	onClearUserStories: () => void;
	onLoadTasks: (userStoryId: string) => void;
	onLoadUserStoryDefects: (userStoryId: string) => void;
	_onLoadDefects: () => void;
	_onDefectSelected: (defect: JiraDefect) => void;
	onBackToIterations: () => void;
	onBackToUserStories: () => void;
	_onBackToDefects: () => void;
	onActiveUserStoryTabChange: (tab: 'tasks' | 'tests' | 'defects' | 'discussions' | 'revisions' | 'attachments') => void;
}

// Portfolio View Components
const BySprintsView: FC<PortfolioViewProps> = ({
	iterations,
	iterationsLoading,
	iterationsError,
	selectedIteration,
	sprintUserStories,
	sprintUserStoriesLoading,
	userStoriesError,
	selectedUserStory,
	tasks,
	tasksLoading,
	tasksError,
	userStoryDefects,
	userStoryDefectsLoading,
	_userStoryDefectsError,
	userStoryDiscussions,
	userStoryDiscussionsLoading,
	userStoryDiscussionsError,
	userStoryTestCases,
	userStoryTestCasesLoading,
	userStoryTestCasesError,
	_defects,
	_defectsLoading,
	_defectsError,
	_selectedDefect,
	activeUserStoryTab,
	currentScreen,
	onLoadIterations,
	onIterationSelected,
	onUserStorySelected,
	onLoadUserStories,
	onClearUserStories,
	onLoadTasks,
	onLoadUserStoryDefects,
	_onLoadDefects,
	_onDefectSelected,
	onBackToIterations,
	onBackToUserStories,
	_onBackToDefects,
	onActiveUserStoryTabChange
}) => {
	const additionalTabContent = selectedUserStory
		? {
				tasks: <TasksTable tasks={tasks as any} loading={tasksLoading} error={tasksError} onLoadTasks={() => selectedUserStory && onLoadTasks(selectedUserStory.objectId)} embedded />,
				tests: <TestCasesTable testCases={userStoryTestCases} loading={userStoryTestCasesLoading} error={userStoryTestCasesError || undefined} embedded />,
				defects: (
					<DefectsTable
						defects={userStoryDefects as Defect[]}
						loading={userStoryDefectsLoading}
						error={_userStoryDefectsError || undefined}
						onLoadDefects={() => selectedUserStory && onLoadUserStoryDefects(selectedUserStory.objectId)}
						onDefectSelected={_onDefectSelected}
						selectedDefect={_selectedDefect as Defect | null}
						embedded
					/>
				),
				discussions: <DiscussionsTable discussions={userStoryDiscussions} loading={userStoryDiscussionsLoading} error={userStoryDiscussionsError} embedded />
			}
		: undefined;
	return (
		<>
			{currentScreen === 'iterations' && (
				<>
					<ScreenHeader title="Sprints" sticky={true} />
					<IterationsTable iterations={iterations} loading={iterationsLoading} error={iterationsError} onLoadIterations={onLoadIterations} onIterationSelected={onIterationSelected} selectedIteration={selectedIteration} />
				</>
			)}

			{currentScreen === 'userStories' && selectedIteration && (
				<>
					<ScreenHeader title={`User Stories - ${selectedIteration.name}`} showBackButton={true} onBack={onBackToIterations} />
					<collapsible-card title="Details">
						<SprintDetailsForm iteration={selectedIteration} />
					</collapsible-card>
					<AssigneeHoursChart userStories={sprintUserStories} />
					<collapsible-card title="User stories" background-color="inherit">
						<UserStoriesTable
							userStories={sprintUserStories}
							loading={sprintUserStoriesLoading}
							error={userStoriesError}
							onLoadUserStories={() => onLoadUserStories(selectedIteration)}
							onClearUserStories={onClearUserStories}
							onUserStorySelected={onUserStorySelected}
							selectedUserStory={selectedUserStory}
						/>
					</collapsible-card>
				</>
			)}

			{currentScreen === 'userStoryDetail' && selectedUserStory && (
				<>
					<ScreenHeader entityType="userstory" title={`${selectedUserStory.formattedId}: ${selectedUserStory.name}`} projectKey={selectedUserStory.project} showBackButton={true} onBack={onBackToUserStories} titleActions={<OpenInJiraButton objectId={selectedUserStory.objectId} />} />
					<UserStoryForm userStory={selectedUserStory} selectedAdditionalTab={activeUserStoryTab} onAdditionalTabChange={onActiveUserStoryTabChange} additionalTabContent={additionalTabContent} iterations={iterations} />
				</>
			)}
		</>
	);
};

const AllUserStoriesView: FC<PortfolioViewProps> = ({
	iterations,
	portfolioUserStories,
	portfolioUserStoriesLoading,
	portfolioUserStoriesHasMore = false,
	portfolioUserStoriesLoadingMore = false,
	userStoriesError,
	selectedUserStory,
	tasks,
	tasksLoading,
	tasksError,
	userStoryDefects,
	userStoryDefectsLoading,
	_userStoryDefectsError,
	userStoryDiscussions,
	userStoryDiscussionsLoading,
	userStoryDiscussionsError,
	userStoryTestCases,
	userStoryTestCasesLoading,
	userStoryTestCasesError,
	_selectedDefect,
	activeUserStoryTab,
	currentScreen,
	onLoadUserStories,
	onClearUserStories,
	onUserStorySelected,
	onLoadTasks,
	onLoadUserStoryDefects,
	_onDefectSelected,
	onBackToUserStories,
	onActiveUserStoryTabChange,
	loadMoreUserStories
}) => {
	const additionalTabContent = selectedUserStory
		? {
				tasks: <TasksTable tasks={tasks as any} loading={tasksLoading} error={tasksError} onLoadTasks={() => selectedUserStory && onLoadTasks(selectedUserStory.objectId)} embedded />,
				tests: <TestCasesTable testCases={userStoryTestCases} loading={userStoryTestCasesLoading} error={userStoryTestCasesError || undefined} embedded />,
				defects: (
					<DefectsTable
						defects={userStoryDefects as Defect[]}
						loading={userStoryDefectsLoading}
						error={_userStoryDefectsError || undefined}
						onLoadDefects={() => selectedUserStory && onLoadUserStoryDefects(selectedUserStory.objectId)}
						onDefectSelected={_onDefectSelected}
						selectedDefect={_selectedDefect as Defect | null}
						embedded
					/>
				),
				discussions: <DiscussionsTable discussions={userStoryDiscussions} loading={userStoryDiscussionsLoading} error={userStoryDiscussionsError} embedded />
			}
		: undefined;

	return (
		<>
			{currentScreen === 'allUserStories' && !selectedUserStory && (
				<>
					<ScreenHeader title="All User Stories" sticky={true} />
					<UserStoriesTable
						userStories={portfolioUserStories}
						loading={portfolioUserStoriesLoading}
						error={userStoriesError}
						onLoadUserStories={() => onLoadUserStories()} // Load all user stories
						onClearUserStories={onClearUserStories}
						onUserStorySelected={onUserStorySelected}
						selectedUserStory={selectedUserStory}
						hasMore={portfolioUserStoriesHasMore}
						onLoadMore={loadMoreUserStories}
						loadingMore={portfolioUserStoriesLoadingMore}
					/>
				</>
			)}

			{currentScreen === 'userStoryDetail' && selectedUserStory && (
				<>
					<ScreenHeader entityType="userstory" title={`${selectedUserStory.formattedId}: ${selectedUserStory.name}`} projectKey={selectedUserStory.project} showBackButton={true} onBack={onBackToUserStories} titleActions={<OpenInJiraButton objectId={selectedUserStory.objectId} />} />
					<UserStoryForm userStory={selectedUserStory} selectedAdditionalTab={activeUserStoryTab} onAdditionalTabChange={onActiveUserStoryTabChange} additionalTabContent={additionalTabContent} iterations={iterations} />
				</>
			)}
		</>
	);
};

const AllDefectsView: FC<PortfolioViewProps> = ({ _defects, _defectsLoading, _defectsError, _selectedDefect, currentScreen, _onLoadDefects, _onDefectSelected, _onBackToDefects, _defectsHasMore = false, _defectsLoadingMore = false, _onLoadMoreDefects }) => {
	logDebug(`_onDefectSelected: ${JSON.stringify(_onDefectSelected)}, currentScreen: ${currentScreen}`, 'AllDefectsView');
	return (
		<>
			{currentScreen === 'defects' && (
				<>
					<ScreenHeader title="All Defects" sticky={true} />
					<DefectsTable
						defects={_defects as Defect[]}
						loading={_defectsLoading}
						error={_defectsError || undefined}
						onLoadDefects={_onLoadDefects}
						onDefectSelected={_onDefectSelected}
						selectedDefect={_selectedDefect as Defect | null}
						hasMore={_defectsHasMore}
						onLoadMore={_onLoadMoreDefects}
						loadingMore={_defectsLoadingMore}
					/>
				</>
			)}
			{currentScreen === 'defectDetail' && _selectedDefect && (
				<>
					<ScreenHeader entityType="defect" title={`${_selectedDefect.formattedId}: ${_selectedDefect.name}`} showBackButton={true} onBack={_onBackToDefects} />
					<DefectForm defect={_selectedDefect as Defect} />
				</>
			)}
		</>
	);
};

// Portfolio Views Configuration
// Icon components for portfolio tabs
const SprintsIcon = ({ size = '18px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M6.75 2.994v2.25m10.5-2.25v2.25m-14.252 13.5V7.491a2.25 2.25 0 0 1 2.25-2.25h13.5a2.25 2.25 0 0 1 2.25 2.25v11.251m-18 0a2.25 2.25 0 0 0 2.25 2.25h13.5a2.25 2.25 0 0 0 2.25-2.25m-18 0v-7.5a2.25 2.25 0 0 1 2.25-2.25h13.5a2.25 2.25 0 0 1 2.25 2.25v7.5m-6.75-6h2.25m-9 2.25h4.5m.002-2.25h.005v.006H12v-.006Zm-.001 4.5h.006v.006h-.006v-.005Zm-2.25.001h.005v.006H9.75v-.006Zm-2.25 0h.005v.005h-.006v-.005Zm6.75-2.247h.005v.005h-.005v-.005Zm0 2.247h.006v.006h-.006v-.006Zm2.25-2.248h.006V15H16.5v-.005Z"
		/>
	</svg>
);

const UserStoriesIcon = ({ size = '18px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M14.25 6.087c0-.355.186-.676.401-.959.221-.29.349-.634.349-1.003 0-1.036-1.007-1.875-2.25-1.875s-2.25.84-2.25 1.875c0 .369.128.713.349 1.003.215.283.401.604.401.959v0a.64.64 0 0 1-.657.643 48.39 48.39 0 0 1-4.163-.3c.186 1.613.293 3.25.315 4.907a.656.656 0 0 1-.658.663v0c-.355 0-.676-.186-.959-.401a1.647 1.647 0 0 0-1.003-.349c-1.036 0-1.875 1.007-1.875 2.25s.84 2.25 1.875 2.25c.369 0 .713-.128 1.003-.349.283-.215.604-.401.959-.401v0c.31 0 .555.26.532.57a48.039 48.039 0 0 1-.642 5.056c1.518.19 3.058.309 4.616.354a.64.64 0 0 0 .657-.643v0c0-.355-.186-.676-.401-.959a1.647 1.647 0 0 1-.349-1.003c0-1.035 1.008-1.875 2.25-1.875 1.243 0 2.25.84 2.25 1.875 0 .369-.128.713-.349 1.003-.215.283-.4.604-.4.959v0c0 .333.277.599.61.58a48.1 48.1 0 0 0 5.427-.63 48.05 48.05 0 0 0 .582-4.717.532.532 0 0 0-.533-.57v0c-.355 0-.676.186-.959.401-.29.221-.634.349-1.003.349-1.035 0-1.875-1.007-1.875-2.25s.84-2.25 1.875-2.25c.37 0 .713.128 1.003.349.283.215.604.401.96.401v0a.656.656 0 0 0 .658-.663 48.422 48.422 0 0 0-.37-5.36c-1.886.342-3.81.574-5.766.689a.578.578 0 0 1-.61-.58v0Z"
		/>
	</svg>
);

const DefectsIcon = ({ size = '18px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M12 12.75c1.148 0 2.278.08 3.383.237 1.037.146 1.866.966 1.866 2.013 0 3.728-2.35 6.75-5.25 6.75S6.75 18.728 6.75 15c0-1.046.83-1.867 1.866-2.013A24.204 24.204 0 0 1 12 12.75Zm0 0c2.883 0 5.647.508 8.207 1.44a23.91 23.91 0 0 1-1.152 6.06M12 12.75c-2.883 0-5.647.508-8.208 1.44.125 2.104.52 4.136 1.153 6.06M12 12.75a2.25 2.25 0 0 0 2.248-2.354M12 12.75a2.25 2.25 0 0 1-2.248-2.354M12 8.25c.995 0 1.971-.08 2.922-.236.403-.066.74-.358.795-.762a3.778 3.778 0 0 0-.399-2.25M12 8.25c-.995 0-1.97-.08-2.922-.236-.402-.066-.74-.358-.795-.762a3.734 3.734 0 0 1 .4-2.253M12 8.25a2.25 2.25 0 0 0-2.248 2.146M12 8.25a2.25 2.25 0 0 1 2.248 2.146M8.683 5a6.032 6.032 0 0 1-1.155-1.002c.07-.63.27-1.222.574-1.747m.581 2.749A3.75 3.75 0 0 1 15.318 5m0 0c.427-.283.815-.62 1.155-.999a4.471 4.471 0 0 0-.575-1.752M4.921 6a24.048 24.048 0 0 0-.392 3.314c1.668.546 3.416.914 5.223 1.082M19.08 6c.205 1.08.337 2.187.392 3.314a23.882 23.882 0 0 1-5.223 1.082"
		/>
	</svg>
);

const portfolioViews: PortfolioViewConfig[] = [
	{
		id: 'bySprints',
		label: 'Sprints',
		icon: 'sprints',
		description: 'View user stories organized by sprints',
		component: BySprintsView,
		dataLoader: () => Promise.resolve(), // Will be set dynamically
		stateCleaner: () => {} // Will be set dynamically
	},
	{
		id: 'allUserStories',
		label: 'User Stories',
		icon: 'user-stories',
		description: 'View all user stories in the project',
		component: AllUserStoriesView,
		dataLoader: () => Promise.resolve(), // Will be set dynamically
		stateCleaner: () => {} // Will be set dynamically
	},
	{
		id: 'allDefects',
		label: 'Defects',
		icon: 'bug',
		description: 'View all defects in the project',
		component: AllDefectsView,
		dataLoader: () => Promise.resolve(), // Will be set dynamically
		stateCleaner: () => {} // Will be set dynamically
	}
];

// Portfolio View Selector Component (Tab-like appearance)
const PortfolioViewSelector: FC<{
	views: PortfolioViewConfig[];
	activeView: PortfolioViewType;
	onViewChange: (viewId: PortfolioViewType) => void;
}> = ({ views, activeView, onViewChange }) => {
	const lightTheme = isLightTheme();
	const [hoveredTab, setHoveredTab] = useState<PortfolioViewType | null>(null);

	// Memoize hover background color based on theme
	const hoverBackgroundColor = useMemo(() => (lightTheme ? 'rgba(0, 123, 255, 0.05)' : 'rgba(255, 255, 255, 0.05)'), [lightTheme]);

	const renderIcon = (icon?: string) => {
		switch (icon) {
			case 'sprints':
				return <SprintsIcon />;
			case 'user-stories':
				return <UserStoriesIcon />;
			case 'bug':
				return <DefectsIcon />;
			default:
				return null;
		}
	};

	const getSubTabStyles = (isActive: boolean, index: number, totalTabs: number, isHovered: boolean) => {
		return {
			padding: '10px 16px 6px',
			border: 'none',
			borderBottom: isActive
				? lightTheme
					? '2px solid #007acc' // Darker blue for better visibility in light themes
					: '2px solid var(--vscode-progressBar-background)' // Standard color for dark themes
				: '2px solid transparent',
			borderRadius: index === 0 ? '6px 0 0 0' : index === totalTabs - 1 ? '0 6px 0 0' : '0',
			backgroundColor: !isActive && isHovered ? hoverBackgroundColor : 'transparent',
			color: isActive
				? lightTheme
					? '#1e1e1e' // Dark color to ensure contrast in light themes
					: 'var(--vscode-tab-activeForeground)' // Standard color for dark themes
				: lightTheme
					? '#333333'
					: 'var(--vscode-tab-inactiveForeground)',
			cursor: isActive ? 'default' : 'pointer',
			display: 'flex',
			alignItems: 'center',
			gap: '8px',
			fontSize: '12.4px',
			fontWeight: isActive ? 600 : 400,
			transition: 'all 0.15s ease',
			position: 'relative' as const,
			zIndex: isActive ? 1 : 0
		};
	};

	return (
		<div
			style={{
				marginBottom: '20px',
				display: 'flex',
				borderBottom: '1px solid var(--vscode-panel-border)',
				borderRadius: '6px 6px 0 0'
			}}
		>
			{views.map((view, index) => (
				<button
					key={view.id}
					className={`portfolio-sub-tab ${activeView === view.id ? 'portfolio-sub-tab-active' : ''}`}
					onClick={() => activeView !== view.id && onViewChange(view.id)}
					onMouseEnter={() => setHoveredTab(view.id)}
					onMouseLeave={() => setHoveredTab(null)}
					style={getSubTabStyles(activeView === view.id, index, views.length, hoveredTab === view.id)}
					title={view.description}
				>
					{renderIcon(view.icon)}
					<span>{view.label}</span>
				</button>
			))}
		</div>
	);
};

interface MainWebviewProps {
	webviewId: string;
	context: string;
	timestamp: string;
	_rebusLogoUri: string;
	jiraLogoUri: string;
	rallyLogoUri: string;
}

interface Iteration {
	objectId: string;
	name: string;
	startDate: string;
	endDate: string;
	state: string;
	project: string | null;
	/** Jira: projects with stories in the sprint (a sprint can be shared). */
	projects?: string[];
	_ref: string;
}

/** Tab shown on start, from the robert.startupTab setting injected into the initial HTML. */
const STARTUP_SECTION = resolveStartupSection(typeof window !== 'undefined' ? window.robertStartupTab : undefined);

const MainWebview: FC<MainWebviewProps> = ({ webviewId, context, _rebusLogoUri, jiraLogoUri, rallyLogoUri }) => {
	const vscode = useMemo(() => getVsCodeApi(), []);
	const hasVsCodeApi = Boolean(vscode);
	const { wrapperRef, contentRef } = useSmoothScroll(hasVsCodeApi);
	const { isRally: isRallyProvider } = useProvider();

	// Pila d'historial de navegació estil navegador (back/forward amb ratolí i teclat).
	const { pushEntry, replaceEntry, peekBack, goBack, goForward } = useNavigationHistory();
	// Es posa a true mentre apliquem una entrada d'historial, perquè l'effect de push
	// no torni a apilar el canvi d'estat que provoca la pròpia navegació back/forward.
	const isNavigatingViaHistoryRef = useRef(false);
	// La fletxa enrere ha tancat un detall sense cap entrada anterior on tornar: el
	// proper snapshot ha de substituir l'entrada del detall, no apilar-se al damunt.
	const isReplacingHistoryEntryRef = useRef(false);

	const sendMessage = useCallback(
		(command: string | Record<string, unknown>, data?: any) => {
			if (!vscode) {
				return;
			}

			let payload: Record<string, unknown>;

			// Handle both signatures: (message: Record<string, unknown>) and (command: string, data?: any)
			if (typeof command === 'string') {
				payload = { command, ...(data !== undefined && { data }) };
			} else {
				payload = command;
			}

			if (!payload.webviewId) {
				payload.webviewId = webviewId;
			}
			if (!payload.context) {
				payload.context = context;
			}
			if (!payload.timestamp) {
				payload.timestamp = new Date().toISOString();
			}

			vscode.postMessage(payload);
		},
		[context, vscode, webviewId]
	);

	// Jira data pre-fetched by the extension (e.g. while the intro video plays) and
	// injected into the initial HTML. When present, the UI can render immediately
	// without showing the project-data loading view.
	const preloadedData = typeof window !== 'undefined' ? window.__robertPreloadedData : undefined;
	const hasPreloadedData = Boolean(preloadedData && Array.isArray(preloadedData.iterations) && preloadedData.iterations.length > 0);

	const [recentlyViewedItems, setRecentlyViewedItems] = useState<RecentlyViewedItem[]>([]);
	const [favoriteItems, setFavoriteItems] = useState<FavoriteItem[]>([]);
	const favoriteKeys = useMemo(() => new Set(favoriteItems.map(item => favoriteKey(item.type, item.objectId))), [favoriteItems]);

	const [iterations, setIterations] = useState<Iteration[]>(hasPreloadedData ? (preloadedData.iterations as Iteration[]) : []);
	const [iterationsLoading, setIterationsLoading] = useState(!hasPreloadedData);
	const [iterationsError, setIterationsError] = useState<string | null>(null);
	const [providerConnection, setProviderConnection] = useState<ProviderConnectionState>(hasPreloadedData ? { status: 'ready' } : { status: 'pending' });
	const [selectedIteration, setSelectedIteration] = useState<Iteration | null>(null);
	const initialTestTabEnabled = typeof window !== 'undefined' && window.testTabEnabled === true;
	const [debugMode, setDebugMode] = useState<boolean>(initialTestTabEnabled);
	const [devMode, setDevMode] = useState<boolean>(initialTestTabEnabled);
	const showTestTab = devMode || debugMode;
	const [collaborationEnabled, setCollaborationEnabled] = useState<boolean>(false);
	const [currentUser, setCurrentUser] = useState<JiraUser | null>(null);
	const [holidays, setHolidays] = useState<Holiday[]>([]);
	const [customCalendarEvents, setCustomCalendarEvents] = useState<CustomCalendarEvent[]>([]);
	const [publicCalendarEvents, setPublicCalendarEvents] = useState<CustomCalendarEvent[]>([]);
	const [collaborationClient, setCollaborationClient] = useState<any>(null);
	const [selectedTutorial, setSelectedTutorial] = useState<Tutorial | null>(null);
	const [_showTutorial, setShowTutorial] = useState<boolean>(false);

	const [userStories, setUserStories] = useState<UserStory[]>([]);
	const [userStoriesLoading, setUserStoriesLoading] = useState(false);
	const [userStoriesError, setUserStoriesError] = useState<string | null>(null);
	const [selectedUserStory, setSelectedUserStory] = useState<UserStory | null>(null);
	const [, setUserStoriesOffset] = useState(0);
	const [userStoriesHasMore, setUserStoriesHasMore] = useState(false);
	const [userStoriesLoadingMore, setUserStoriesLoadingMore] = useState(false);

	// Portfolio All User Stories state (separate from sprint-filtered stories)
	const [portfolioUserStories, setPortfolioUserStories] = useState<UserStory[]>([]);
	const [portfolioUserStoriesOffset, setPortfolioUserStoriesOffset] = useState(0);
	const [portfolioUserStoriesHasMore, setPortfolioUserStoriesHasMore] = useState(false);
	const [portfolioUserStoriesLoading, setPortfolioUserStoriesLoading] = useState(false);
	const [portfolioUserStoriesLoadingMore, setPortfolioUserStoriesLoadingMore] = useState(false);

	// Filtros del listado All User Stories (se aplican en el servidor por la paginación)
	const NO_USER_STORY_FILTERS: UserStoryFilters = { sprint: '' };
	const [userStoryFilters, setUserStoryFilters] = useState<UserStoryFilters>(NO_USER_STORY_FILTERS);
	const userStoryFiltersRef = useRef<UserStoryFilters>(NO_USER_STORY_FILTERS);
	// Configured projects and the one selected in the navigation bar (null = all projects).
	const [projectScope, setProjectScope] = useState<ProjectScope>(() => {
		const initialScope = preloadedData?.projectScope ?? EMPTY_PROJECT_SCOPE;
		// Project colours are read while rendering chips: register them before the first render.
		return readProjectScope(initialScope);
	});
	const projectScopeRef = useRef<ProjectScope>(projectScope);
	// Set while a load tells us which projects it is retrieving. Null falls back to the scope already on screen.
	const [projectLoad, setProjectLoad] = useState<ProjectLoadNotice | null>(null);

	// Sprint-filtered User Stories state
	const [sprintUserStories, setSprintUserStories] = useState<UserStory[]>([]);
	const [sprintUserStoriesLoading, setSprintUserStoriesLoading] = useState(false);
	const [loadedSprintIterationId, setLoadedSprintIterationId] = useState<string | null>(null);

	const [tasks, setTasks] = useState<JiraTask[]>([]);
	const [tasksLoading, setTasksLoading] = useState(false);
	const [tasksError, setTasksError] = useState<string | null>(null);
	const [activeUserStoryTab, setActiveUserStoryTab] = useState<'tasks' | 'tests' | 'defects' | 'discussions' | 'revisions' | 'attachments'>('tasks');

	const [defects, setDefects] = useState<JiraDefect[]>([]);
	const [defectsLoading, setDefectsLoading] = useState(false);
	const [defectsError, setDefectsError] = useState<string | null>(null);
	const [selectedDefect, setSelectedDefect] = useState<JiraDefect | null>(null);
	const [defectsOffset, setDefectsOffset] = useState(0);
	const [defectsHasMore, setDefectsHasMore] = useState(false);
	const [defectsLoadingMore, setDefectsLoadingMore] = useState(false);

	const [userStoryDefects, setUserStoryDefects] = useState<JiraDefect[]>([]);
	const [userStoryDefectsLoading, setUserStoryDefectsLoading] = useState(false);
	const [userStoryDefectsError, setUserStoryDefectsError] = useState<string | null>(null);

	const [userStoryDiscussions, setUserStoryDiscussions] = useState<Discussion[]>([]);
	const [userStoryDiscussionsLoading, setUserStoryDiscussionsLoading] = useState(false);
	const [userStoryDiscussionsError, setUserStoryDiscussionsError] = useState<string | null>(null);

	const [userStoryTestCases, setUserStoryTestCases] = useState<TestCase[]>([]);
	const [userStoryTestCasesLoading, setUserStoryTestCasesLoading] = useState(false);
	const [userStoryTestCasesError, setUserStoryTestCasesError] = useState<string | null>(null);

	// Collaboration help requests count
	const [collaborationHelpRequestsCount, setCollaborationHelpRequestsCount] = useState(0);

	// Team members state
	// Team members state
	const [teamMembers, setTeamMembers] = useState<
		Array<{
			name: string;
			progress: {
				completedHours: number;
				totalHours: number;
				percentage: number;
				source: string;
			};
		}>
	>([]);
	const [teamMembersLoading, setTeamMembersLoading] = useState(false);
	const [teamMembersError, setTeamMembersError] = useState<string | null>(null);
	const [selectedTeamIteration, setSelectedTeamIteration] = useState<string>('current'); // 'current' or iteration objectId
	const [teamOtherLoading, setTeamOtherLoading] = useState(false);

	// Metrics state - each chart has independent loading state
	const [metricsLoading, setMetricsLoading] = useState(false);
	const [velocityData, setVelocityData] = useState<VelocityData[]>([]);
	const [velocityLoading, setVelocityLoading] = useState(false);
	const [stateDistribution, setStateDistribution] = useState<StateDistribution[]>([]);
	const [stateDistributionLoading, setStateDistributionLoading] = useState(false);
	const [nextSprintName, setNextSprintName] = useState<string>('Next Sprint');
	const [readinessNotice, setReadinessNotice] = useState<string | null>(null);
	const [readinessEmptyMessage, setReadinessEmptyMessage] = useState<string | null>(null);
	const [selectedReadinessSprint, setSelectedReadinessSprint] = useState<string>('next'); // 'next' or iteration objectId
	const [blockedDistribution, setBlockedDistribution] = useState<BlockedDistribution[]>([]);
	const [defectsBySeverity, setDefectsBySeverity] = useState<DefectsBySeverity[]>([]);
	const [defectsBySeverityLoading, setDefectsBySeverityLoading] = useState(false);
	const [averageVelocity, setAverageVelocity] = useState<number>(0);
	const [completedPoints, setCompletedPoints] = useState<number>(0);
	const [wip, setWip] = useState<number>(0);
	const [blockedItems, setBlockedItems] = useState<number>(0);

	// Global search state
	const [globalSearchTerm, setGlobalSearchTerm] = useState('');
	const [globalSearchResults, setGlobalSearchResults] = useState<GlobalSearchResultItem[]>([]);
	const [globalSearchLoading, setGlobalSearchLoading] = useState(false);
	const [globalSearchError, setGlobalSearchError] = useState<string | null>(null);
	const [globalSearchHasMore, setGlobalSearchHasMore] = useState(false);
	const [globalSearchLoadingMore, setGlobalSearchLoadingMore] = useState(false);
	const [globalSearchOffset, setGlobalSearchOffset] = useState(0);
	const [globalSearchTermUsed, setGlobalSearchTermUsed] = useState('');
	// When opening a user story from a task/testcase search result, which tab to select
	const pendingSearchUserStoryTabRef = useRef<'tasks' | 'tests' | null>(null);

	// Global Jira call state variable
	const [jiraCallCount, setJiraCallCount] = useState(0);
	// Ref for search input to focus when search tab is selected
	const searchInputRef = useRef<HTMLInputElement>(null);
	const previousSectionBeforeSearchRef = useRef<SectionType>('home');
	// Records that the current detail screen was opened from the Home lists, so
	// the back arrow returns to Home instead of the Portfolio list the detail renders in.
	const detailOriginSectionRef = useRef<SectionType | null>(null);

	// Navigation state
	const [activeSection, setActiveSection] = useState<SectionType>(STARTUP_SECTION);
	const [currentScreen, setCurrentScreen] = useState<ScreenType>('iterations');
	const [activeSubTabBySection, setActiveSubTabBySection] = useState<Partial<Record<SectionType, string>>>({ portfolio: 'bySprints' });
	const [homeDate, setHomeDate] = useState(new Date());

	const portfolioActiveViewType = (activeSubTabBySection['portfolio'] ?? 'bySprints') as PortfolioViewType;

	// Tab transition state: displayedKey tracks what's currently rendered, isLeaving triggers fade-out
	const TAB_FADE_MS = 84;
	const tabFadeKey = `${activeSection}__${activeSubTabBySection['portfolio'] ?? ''}__${currentScreen}`;
	const [displayedKey, setDisplayedKey] = useState(tabFadeKey);
	const [isLeaving, setIsLeaving] = useState(false);
	const pendingKeyRef = useRef<string | null>(null);

	useEffect(() => {
		if (tabFadeKey === displayedKey) return;
		pendingKeyRef.current = tabFadeKey;
		setIsLeaving(true);
		const timer = setTimeout(() => {
			setIsLeaving(false);
			setDisplayedKey(pendingKeyRef.current!);
		}, TAB_FADE_MS);
		return () => clearTimeout(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tabFadeKey]);

	// Track if we've already loaded iterations for portfolio to avoid cascading renders
	const hasLoadedPortfolioIterations = useRef(false);

	// Track if we've already loaded iterations for home to avoid cascading renders
	const hasLoadedHomeIterations = useRef(false);

	// Track if we've already loaded team members to avoid redundant fetches
	const hasLoadedTeamMembers = useRef(false);
	const loadedTeamIterationRef = useRef<string | null>(null);
	const pendingTeamIterationRef = useRef<string | null>(null);
	// Sprint objectId to auto-open once iterations finish (re)loading — set when a Recently Viewed
	// sprint click can't find the sprint in the currently loaded iterations.
	const pendingRecentlyViewedIterationIdRef = useRef<string | null>(null);
	// Sprint a reseleccionar quan arribin les iterations — quan es restaura la navegació
	// (pestanya d'editor nova, historial) abans que les iterations s'hagin carregat.
	const pendingNavIterationRef = useRef<{ iterationId: string; screen: ScreenType } | null>(null);
	// Càrregues automàtiques ja intentades a la secció actual (vegeu viewDataNeeds.ts).
	const autoLoadAttemptedRef = useRef<Set<string>>(new Set());
	const requestedTeamIterationRef = useRef<string | null>(null);
	const teamMembersLoadingRef = useRef(false);

	// Track if this is the first time navigating to portfolio section
	// (should auto-navigate to detail; subsequent times stay on list)
	// Starting directly on Portfolio (robert.startupTab) shows the sprint list, as a tab click does,
	// rather than jumping into the current sprint when the iterations arrive.
	const isFirstPortfolioNavigation = useRef(STARTUP_SECTION !== 'portfolio');

	// Track which portfolio views have been loaded to avoid redundant fetches
	const loadedViews = useRef<Set<PortfolioViewType>>(new Set());

	// Track which user stories have already been attempted to load defects for (by objectId)
	const attemptedUserStoryDefects = useRef<Set<string>>(new Set());

	// Track which user stories have already been attempted to load discussions for (by objectId)
	const attemptedUserStoryDiscussions = useRef<Set<string>>(new Set());

	// Track which user stories have already been attempted to load tests for (by objectId)
	const attemptedUserStoryTests = useRef<Set<string>>(new Set());

	// Track if we've loaded velocity data for metrics (reset when leaving metrics)
	const hasLoadedVelocityDataForMetrics = useRef(false);

	// Track if we've loaded all defects for metrics (reset when leaving metrics)
	const hasLoadedAllDefectsForMetrics = useRef(false);

	const loadIterations = useCallback(() => {
		setIterationsLoading(true);
		setIterationsError(null);
		sendMessage({
			command: 'loadIterations'
		});
		sendMessage({ command: 'loadCustomEvents' });
		// loadPublicCalendarEvents is now loaded via collaborationClient in a separate useEffect
	}, [sendMessage]);

	const loadTeamMembers = useCallback(
		(iterationId?: string) => {
			const iterationKey = iterationId ?? 'current';
			requestedTeamIterationRef.current = iterationKey;
			if (loadedTeamIterationRef.current === iterationKey || teamMembersLoadingRef.current) {
				return;
			}
			teamMembersLoadingRef.current = true;
			pendingTeamIterationRef.current = iterationKey;
			setTeamMembersLoading(true);
			setTeamMembersError(null);
			sendMessage({
				command: 'loadTeamMembers',
				iterationId: iterationId
			});
		},
		[sendMessage]
	);

	const runGlobalSearch = useCallback(
		(term: string, searchType: any = 'all', offset: number = 0) => {
			const t = (term || '').trim();
			if (!t) return;
			setGlobalSearchLoading(true);
			setGlobalSearchError(null);
			if (offset === 0) {
				setGlobalSearchResults([]);
				setGlobalSearchTermUsed(t);
			}
			setGlobalSearchOffset(offset);
			sendMessage({
				command: 'globalSearch',
				term: t,
				searchType,
				limitPerType: 50,
				offset
			});
		},
		[sendMessage]
	);

	const openSearchResult = useCallback(
		(item: GlobalSearchResultItem) => {
			detailOriginSectionRef.current = null;
			if (item.entityType === 'userstory') {
				pendingSearchUserStoryTabRef.current = null;
				sendMessage({
					command: 'loadUserStoryByObjectId',
					objectId: item.objectId
				});
			} else if (item.entityType === 'defect') {
				sendMessage({
					command: 'loadDefectByObjectId',
					objectId: item.objectId
				});
			} else if (item.entityType === 'task') {
				pendingSearchUserStoryTabRef.current = 'tasks';
				sendMessage({ command: 'loadTaskWithParent', objectId: item.objectId });
			} else if (item.entityType === 'testcase') {
				pendingSearchUserStoryTabRef.current = 'tests';
				sendMessage({
					command: 'loadTestCaseWithParent',
					objectId: item.objectId
				});
			}
		},
		[sendMessage]
	);

	const loadMoreSearchResults = useCallback(
		(term: string, searchType: any) => {
			setGlobalSearchLoadingMore(true);
			const newOffset = globalSearchOffset + 50;
			runGlobalSearch(term, searchType, newOffset);
		},
		[globalSearchOffset]
	);

	const loadUserStories = useCallback(
		(iteration?: Iteration) => {
			if (iteration) {
				// Sprint context - use sprint state
				setSprintUserStoriesLoading(true);
				setUserStoriesError(null);
				setSprintUserStories([]);
				setLoadedSprintIterationId(iteration.objectId);
			} else {
				// Fallback to portfolio state if no iteration
				setPortfolioUserStoriesLoading(true);
				setUserStoriesError(null);
			}

			// Keep backward compatibility
			setUserStoriesLoading(true);

			sendMessage({
				command: 'loadUserStories',
				iteration: iteration ? iteration._ref : undefined
			});
		},
		[sendMessage]
	);

	const loadAllUserStories = useCallback(
		(filters?: UserStoryFilters) => {
			const active = filters?.sprint ? filters : undefined;
			setPortfolioUserStoriesLoading(true);
			setUserStoriesError(null);
			setPortfolioUserStoriesOffset(0);
			setPortfolioUserStories([]);

			// Keep backward compatibility
			setUserStoriesLoading(true);
			setUserStoriesOffset(0);
			setUserStories([]);

			sendMessage({
				command: 'loadUserStories',
				offset: 0,
				// Sense filtre d'iteration = carrega totes les US del projecte
				portfolioFilter: active
			});
		},
		[sendMessage]
	);

	const handleUserStoryFiltersChange = useCallback(
		(filters: UserStoryFilters) => {
			userStoryFiltersRef.current = filters;
			setUserStoryFilters(filters);
			loadAllUserStories(filters);
		},
		[loadAllUserStories]
	);

	const loadAllDefects = useCallback(() => {
		setDefectsLoading(true);
		setDefectsError(null);
		setDefectsOffset(0);
		setDefects([]);
		sendMessage({
			command: 'loadDefects',
			offset: 0
		});
	}, [sendMessage]);

	const loadMoreUserStories = useCallback(() => {
		setPortfolioUserStoriesLoadingMore(true);

		// Keep backward compatibility
		setUserStoriesLoadingMore(true);

		const nextOffset = portfolioUserStoriesOffset + 100;
		const current = userStoryFiltersRef.current;
		sendMessage({
			command: 'loadUserStories',
			offset: nextOffset,
			portfolioFilter: current.sprint ? current : undefined
		});
	}, [sendMessage, portfolioUserStoriesOffset]);

	const loadMoreDefects = useCallback(() => {
		setDefectsLoadingMore(true);
		const nextOffset = defectsOffset + 100;
		sendMessage({
			command: 'loadDefects',
			offset: nextOffset
		});
	}, [sendMessage, defectsOffset]);

	const loadUserStoryDefects = useCallback(
		(userStoryId: string) => {
			setUserStoryDefectsLoading(true);
			setUserStoryDefectsError(null);
			sendMessage({
				command: 'loadUserStoryDefects',
				userStoryId
			});
		},
		[sendMessage]
	);

	const loadUserStoryDiscussions = useCallback(
		(userStoryId: string) => {
			setUserStoryDiscussionsLoading(true);
			setUserStoryDiscussionsError(null);
			sendMessage({
				command: 'loadUserStoryDiscussions',
				userStoryId
			});
		},
		[sendMessage]
	);

	const loadUserStoryTests = useCallback(
		(userStoryId: string) => {
			setUserStoryTestCasesLoading(true);
			setUserStoryTestCasesError(null);
			sendMessage({
				command: 'loadUserStoryTests',
				userStoryId
			});
		},
		[sendMessage]
	);

	const handleDefectSelected = useCallback(
		(defect: JiraDefect) => {
			detailOriginSectionRef.current = null;
			setSelectedDefect(defect);
			setCurrentScreen('defectDetail');
			sendMessage({
				command: 'recordRecentlyViewedItem',
				item: {
					objectId: defect.objectId,
					formattedId: defect.formattedId,
					name: defect.name,
					type: 'defect',
					project: defect.project
				}
			});
		},
		[sendMessage]
	);

	const switchViewType = useCallback(
		(newViewType: PortfolioViewType) => {
			// State cleaners for each view type (only clear when necessary)
			const stateCleaners = {
				bySprints: () => {
					setSelectedIteration(null);
					setCurrentScreen('iterations');
					setSelectedUserStory(null);
				},
				allUserStories: () => {
					setSelectedIteration(null);
					setCurrentScreen('allUserStories');
					setSelectedUserStory(null);
				},
				allDefects: () => {
					setCurrentScreen('defects');
					setSelectedDefect(null);
				}
			};

			// Data loaders for each view type
			const dataLoaders = {
				bySprints: loadIterations,
				allUserStories: loadAllUserStories,
				allDefects: loadAllDefects
			};

			// Execute state cleaner of current view
			const currentCleaner = stateCleaners[newViewType];
			if (currentCleaner) {
				currentCleaner();
			}

			// Change active view (sub-tabs live in layout; portfolio is the only section with sub-tabs for now)
			setActiveSubTabBySection(prev => ({ ...prev, portfolio: newViewType }));

			// Only load data if this view hasn't been loaded yet in this session
			// This prevents redundant fetches when switching between tabs
			if (!loadedViews.current.has(newViewType)) {
				loadedViews.current.add(newViewType);
				// Tell the "ensure view data" effect this load already happened, so an empty
				// result is not requested a second time.
				if (newViewType === 'allUserStories' || newViewType === 'allDefects') {
					autoLoadAttemptedRef.current.add(attemptKey('portfolio', newViewType));
				}

				const newLoader = dataLoaders[newViewType];
				if (newLoader) {
					newLoader();
				}
			} else {
			}
		},
		[loadIterations, loadAllUserStories, loadAllDefects]
	);

	const handleIterationSelected = useCallback(
		(iteration: Iteration) => {
			setSelectedIteration(iteration);
			if (iteration.objectId !== loadedSprintIterationId || userStoriesError !== null) {
				loadUserStories(iteration);
			}
			setCurrentScreen('userStories');
			sendMessage({
				command: 'recordRecentlyViewedItem',
				item: {
					objectId: iteration.objectId,
					formattedId: iteration.name,
					name: iteration.name,
					type: 'sprint'
				}
			});
		},
		[loadUserStories, loadedSprintIterationId, userStoriesError, sendMessage]
	);

	const handleIterationClickFromHome = useCallback(
		(iteration: Iteration) => {
			// El calendari de la Home també obre el detall dins de Portfolio, així que
			// la fletxa enrere ha de tornar a Home igual que des de Favorits/Recents.
			detailOriginSectionRef.current = 'home';
			setActiveSection('portfolio');
			handleIterationSelected(iteration);
		},
		[handleIterationSelected]
	);

	const handleIterationSelectedFromPortfolio = useCallback(
		(iteration: Iteration) => {
			detailOriginSectionRef.current = null;
			handleIterationSelected(iteration);
		},
		[handleIterationSelected]
	);

	// Shared navigation for both the Recently Viewed and Favorites lists — same record kinds.
	const navigateToItem = useCallback(
		(item: JiraItemRef) => {
			detailOriginSectionRef.current = 'home';
			switch (item.type) {
				case 'userstory':
					sendMessage({
						command: 'loadUserStoryByObjectId',
						objectId: item.objectId
					});
					break;
				case 'defect':
					sendMessage({
						command: 'loadDefectByObjectId',
						objectId: item.objectId
					});
					break;
				case 'sprint': {
					setActiveSection('portfolio');
					const iteration = iterations.find(i => i.objectId === item.objectId);
					if (iteration) {
						handleIterationSelected(iteration);
					} else {
						pendingRecentlyViewedIterationIdRef.current = item.objectId;
						loadIterations();
					}
					break;
				}
			}
		},
		[sendMessage, iterations, handleIterationSelected, loadIterations]
	);

	const handleRecentlyViewedItemDelete = useCallback(
		(item: RecentlyViewedItem) => {
			sendMessage({
				command: 'deleteRecentlyViewedItem',
				objectId: item.objectId,
				type: item.type
			});
		},
		[sendMessage]
	);

	const handleFavoriteItemRemove = useCallback(
		(item: FavoriteItem) => {
			sendMessage({
				command: 'toggleFavoriteItem',
				item: {
					objectId: item.objectId,
					formattedId: item.formattedId,
					name: item.name,
					type: item.type,
					project: item.project
				}
			});
		},
		[sendMessage]
	);

	const loadTasks = useCallback(
		(userStoryId: string) => {
			setTasksLoading(true);
			setTasksError(null);
			sendMessage({
				command: 'loadTasks',
				userStoryId: userStoryId
			});
		},
		[sendMessage]
	);

	const handleUserStorySelected = useCallback(
		(userStory: UserStory) => {
			detailOriginSectionRef.current = null;
			setSelectedUserStory(userStory);
			setCurrentScreen('userStoryDetail');
			setActiveUserStoryTab('tasks');
			loadTasks(userStory.objectId);
			wrapperRef.current?.scrollTo({ top: 0 });
			sendMessage({
				command: 'recordRecentlyViewedItem',
				item: {
					objectId: userStory.objectId,
					formattedId: userStory.formattedId,
					name: userStory.name,
					type: 'userstory',
					project: userStory.project
				}
			});
		},
		[loadTasks, wrapperRef, sendMessage]
	);

	// Snapshot de la navegació principal actual (per apilar a l'historial).
	// El subtab del portfolio NO forma part de la clau: ja queda determinat pel
	// currentScreen, i incloure'l provocaria falsos passos d'historial quan la
	// càrrega asíncrona d'un detall normalitza el subtab.
	const getCurrentNavKey = useCallback(
		(): NavKey => ({
			activeSection,
			currentScreen,
			selectedIterationId: selectedIteration?.objectId,
			selectedUserStoryId: selectedUserStory?.objectId,
			selectedDefectId: selectedDefect?.objectId
		}),
		[activeSection, currentScreen, selectedIteration?.objectId, selectedUserStory?.objectId, selectedDefect?.objectId]
	);

	// Aplica una entrada d'historial a l'estat, reaprofitant la mateixa mecànica
	// que el case 'restoreState' (inclosa la càrrega asíncrona d'items de detall).
	const applyNavKey = useCallback(
		(key: NavKey) => {
			// The history entry carries its own section, so any pending Home origin no longer applies.
			detailOriginSectionRef.current = null;
			setActiveSection(key.activeSection as SectionType);
			setCurrentScreen(key.currentScreen as ScreenType);

			// El subtab del portfolio es deriva del currentScreen, coincidint amb la
			// normalització que fan els carregadors asíncrons (userStoryByObjectIdLoaded
			// força 'allUserStories', defectByObjectIdLoaded força 'allDefects').
			if (key.activeSection === 'portfolio') {
				const derivedView: PortfolioViewType = key.currentScreen === 'allUserStories' || key.currentScreen === 'userStoryDetail' ? 'allUserStories' : key.currentScreen === 'defects' || key.currentScreen === 'defectDetail' ? 'allDefects' : 'bySprints';
				setActiveSubTabBySection(prev => ({
					...prev,
					portfolio: derivedView
				}));
			}

			// Iteració seleccionada: buscar-la a les iterations ja carregades.
			// Si encara no s'han carregat (p. ex. en restaurar l'estat en una pestanya
			// d'editor nova), la deixem pendent i la resol el handler 'iterationsLoaded'.
			// Si ja hi són però la iteració no existeix, netegem la selecció perquè l'estat
			// quedi determinista, i tornem al llistat de sprints en lloc d'una pantalla buida.
			pendingNavIterationRef.current = null;
			if (key.selectedIterationId) {
				const iteration = iterations.find(i => i.objectId === key.selectedIterationId);
				if (iteration) {
					setSelectedIteration(iteration);
					if (key.currentScreen === 'userStories' || key.currentScreen === 'userStoryDetail') {
						loadUserStories(iteration);
					}
				} else {
					setSelectedIteration(null);
					if (!iterations.length) {
						pendingNavIterationRef.current = { iterationId: key.selectedIterationId, screen: key.currentScreen as ScreenType };
					} else if (key.currentScreen === 'userStories') {
						setCurrentScreen('iterations');
					}
				}
			} else {
				setSelectedIteration(null);
			}

			// User story de detall: es demana al backend (restauració asíncrona).
			if (key.selectedUserStoryId && key.currentScreen === 'userStoryDetail') {
				sendMessage({
					command: 'loadUserStoryByObjectId',
					objectId: key.selectedUserStoryId
				});
			} else {
				setSelectedUserStory(null);
			}

			// Defecte de detall: es demana al backend (restauració asíncrona).
			if (key.selectedDefectId && key.currentScreen === 'defectDetail') {
				sendMessage({
					command: 'loadDefectByObjectId',
					objectId: key.selectedDefectId
				});
			} else {
				setSelectedDefect(null);
			}
		},
		[iterations, loadUserStories, sendMessage]
	);

	const navigateBack = useCallback(() => {
		const key = goBack();
		if (key) {
			isNavigatingViaHistoryRef.current = true;
			applyNavKey(key);
		}
	}, [goBack, applyNavKey]);

	const navigateForward = useCallback(() => {
		const key = goForward();
		if (key) {
			isNavigatingViaHistoryRef.current = true;
			applyNavKey(key);
		}
	}, [goForward, applyNavKey]);

	// La fletxa enrere d'un detall obert des de la Home ha de CONSUMIR l'entrada
	// d'historial del detall, no apilar-ne una de nova: si no, Alt+Left ens tornaria
	// al detall que acabem de tancar. Deleguem a `navigateBack` perquè restaura
	// l'entrada exacta d'on veníem; només si l'historial no la té reconstruïm l'estat.
	const returnToHomeOrigin = useCallback((): boolean => {
		if (detailOriginSectionRef.current !== 'home') return false;
		detailOriginSectionRef.current = null;
		if (peekBack()?.activeSection === 'home') {
			navigateBack();
		} else {
			// Sense entrada de Home al darrere (p. ex. el detall va arribar dins la
			// finestra de debounce del primer push): substituïm l'entrada del detall
			// en comptes d'apilar-ne una, o quedaria a la branca "endavant".
			isReplacingHistoryEntryRef.current = true;
			setActiveSection('home');
		}
		return true;
	}, [peekBack, navigateBack]);

	const handleBackToIterations = useCallback(() => {
		setCurrentScreen('iterations');
		setSelectedIteration(null);
		setSelectedUserStory(null);
		setUserStories([]);
		returnToHomeOrigin();
	}, [returnToHomeOrigin]);

	const handleBackToDefects = useCallback(() => {
		setSelectedDefect(null);
		setCurrentScreen('defects');
		returnToHomeOrigin();
	}, [returnToHomeOrigin]);

	const handleBackToUserStories = useCallback(() => {
		// Depenent de la vista activa, tornem a la pantalla correcta
		if (portfolioActiveViewType === 'allUserStories') {
			setCurrentScreen('allUserStories');
		} else {
			setCurrentScreen('userStories');
		}
		setSelectedUserStory(null);
		setTasks([]);
		setTasksError(null);
		setUserStoryDefects([]);
		setUserStoryDefectsError(null);
		setUserStoryDiscussions([]);
		setUserStoryDiscussionsError(null);
		setUserStoryTestCases([]);
		setUserStoryTestCasesError(null);
		setActiveUserStoryTab('tasks');
		// Clear the attempted tracking when going back
		attemptedUserStoryDefects.current.clear();
		attemptedUserStoryDiscussions.current.clear();
		attemptedUserStoryTests.current.clear();
		returnToHomeOrigin();
	}, [portfolioActiveViewType, returnToHomeOrigin]);

	const handleSectionChange = useCallback(
		(section: SectionType) => {
			if (section === 'search' && activeSection !== 'search') {
				previousSectionBeforeSearchRef.current = activeSection;
			}
			setActiveSection(section);
			// Data for the new section is loaded by the "ensure view data" effect, which also
			// covers navigation that does not go through this handler (restored state, history).
		},
		[activeSection]
	);

	const handleSearchEscapeWhenEmpty = useCallback(() => {
		handleSectionChange(previousSectionBeforeSearchRef.current);
	}, [handleSectionChange]);

	// Reload team members only when the selected iteration changes (not when navigating back to Team)
	useEffect(() => {
		if (!hasLoadedTeamMembers.current) return;
		loadTeamMembers(selectedTeamIteration === 'current' ? undefined : selectedTeamIteration);
	}, [selectedTeamIteration, loadTeamMembers]);

	const findCurrentIteration = useCallback((iterations: Iteration[]): Iteration | null => {
		const today = new Date();
		today.setHours(0, 0, 0, 0); // Reset time to compare dates only

		// Find iterations where today is between start and end dates
		const activeIterations = iterations.filter(iteration => {
			const startDate = iteration.startDate ? new Date(iteration.startDate) : null;
			const endDate = iteration.endDate ? new Date(iteration.endDate) : null;

			if (startDate) startDate.setHours(0, 0, 0, 0);
			if (endDate) endDate.setHours(0, 0, 0, 0);

			// If both dates are set, check if today is within range
			if (startDate && endDate) {
				return today >= startDate && today <= endDate;
			}

			// If only start date is set, check if today is after or equal to start
			if (startDate && !endDate) {
				return today >= startDate;
			}

			// If only end date is set, check if today is before or equal to end
			if (!startDate && endDate) {
				return today <= endDate;
			}

			// If no dates are set, consider it inactive
			return false;
		});

		if (activeIterations.length === 0) {
			return null;
		}

		// If only one active iteration, return it
		if (activeIterations.length === 1) {
			return activeIterations[0];
		}

		// If multiple active iterations, prioritize those containing "Sprint" in the name (case insensitive)
		const sprintIterations = activeIterations.filter(iteration => iteration.name.toLowerCase().includes('sprint'));

		// Return the first sprint iteration if any exist, otherwise return the first active iteration
		return sprintIterations.length > 0 ? sprintIterations[0] : activeIterations[0];
	}, []);

	const findNextIteration = useCallback(
		(iterations: Iteration[]): Iteration | null => {
			const currentIteration = findCurrentIteration(iterations);
			if (!currentIteration) {
				return null;
			}

			const currentEndDate = currentIteration.endDate ? new Date(currentIteration.endDate) : null;
			if (!currentEndDate) {
				return null;
			}

			currentEndDate.setHours(0, 0, 0, 0);

			// Find the next iteration that starts after the current one ends
			const futureIterations = iterations.filter(iteration => {
				const startDate = iteration.startDate ? new Date(iteration.startDate) : null;
				if (!startDate) return false;

				startDate.setHours(0, 0, 0, 0);
				return startDate > currentEndDate;
			});

			if (futureIterations.length === 0) {
				return null;
			}

			// Sort by start date and return the earliest one
			return futureIterations.sort((a, b) => {
				const dateA = a.startDate ? new Date(a.startDate) : new Date(0);
				const dateB = b.startDate ? new Date(b.startDate) : new Date(0);
				return dateA.getTime() - dateB.getTime();
			})[0];
		},
		[findCurrentIteration]
	);

	// Initialize webview on mount
	useEffect(() => {
		sendMessage({
			command: 'webviewReady'
		});

		// Load saved state when webview initializes
		sendMessage({
			command: 'getState'
		});

		sendMessage({
			command: 'getRecentlyViewedItems'
		});

		sendMessage({
			command: 'getFavoriteItems'
		});

		// Actions of the menu at the right end of the tab bar (they depend on the host and the surface).
		sendMessage({
			command: 'getViewActions'
		});

		// Initialize collaboration client
		try {
			// Defer require() to runtime to avoid Vite build issues

			const { CollaborationClient } = require('../libs/collaboration/collaborationClient');
			setCollaborationClient(CollaborationClient.getInstance());
		} catch (error) {
			logDebug(`Failed to initialize CollaborationClient: ${error}`, 'MainWebview');
		}

		// If the extension injected pre-fetched Jira data into the initial HTML
		// (e.g. warmed while the intro video played), feed it straight into the
		// existing `iterationsLoaded` handler instead of round-tripping a
		// loadIterations request. This avoids the loading spinner entirely.
		if (hasPreloadedData) {
			hasLoadedHomeIterations.current = true;
			// Defer one tick so the 'message' listener (registered in a later effect)
			// is guaranteed to be attached before the synthetic message is dispatched.
			setTimeout(() => {
				window.postMessage({ command: 'iterationsLoaded', ...preloadedData }, '*');
			}, 0);
		} else {
			// Load iterations for home section on initial mount
			// Since activeSection defaults to 'home', we should load iterations immediately
			setTimeout(() => {
				if (!hasLoadedHomeIterations.current) {
					hasLoadedHomeIterations.current = true;
					loadIterations();
				}
			}, 200); // Small delay to ensure webview is fully initialized
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []); // Only run once on mount

	// Load public calendar events after collaborationClient is initialized
	useEffect(() => {
		if (!collaborationClient || !currentUser) {
			return;
		}

		// Subscribe to calendar event updates via WebSocket
		collaborationClient.subscribeCalendarEvents(
			(event: CustomCalendarEvent) => {
				// collab:calendar:new or collab:calendar:updated
				setPublicCalendarEvents(prev => {
					const filtered = prev.filter(e => e.id !== event.id);
					return [...filtered, event];
				});
			},
			(eventId: string) => {
				// collab:calendar:deleted
				setPublicCalendarEvents(prev => prev.filter(e => e.id !== eventId));
			}
		);

		// Load initial calendar events from server
		(async () => {
			try {
				const events = await collaborationClient.getCalendarEvents();
				setPublicCalendarEvents(events || []);
			} catch (error) {
				logDebug(`Failed to load public calendar events: ${error}`, 'MainWebview');
				setPublicCalendarEvents([]);
			}
		})();
	}, [collaborationClient, currentUser]);

	// Helper function to reset all state to initial values
	const resetAllState = useCallback(() => {
		// Reset navigation (back to the configured startup tab)
		setActiveSection(STARTUP_SECTION);
		setCurrentScreen('iterations');
		setActiveSubTabBySection({ portfolio: 'bySprints' });
		setHomeDate(new Date());

		// Reset iterations
		setIterations([]);
		setIterationsLoading(false);
		setIterationsError(null);
		setProjectLoad(null);
		setProviderConnection({ status: 'pending' });
		setSelectedIteration(null);

		// Reset user stories
		setUserStories([]);
		setUserStoriesLoading(false);
		setUserStoriesError(null);
		setSelectedUserStory(null);
		setUserStoriesOffset(0);
		setUserStoriesHasMore(false);
		setUserStoriesLoadingMore(false);

		// Reset portfolio user stories
		setPortfolioUserStories([]);
		setPortfolioUserStoriesOffset(0);
		setPortfolioUserStoriesHasMore(false);
		setPortfolioUserStoriesLoading(false);
		setPortfolioUserStoriesLoadingMore(false);

		// Reset sprint user stories
		setSprintUserStories([]);
		setSprintUserStoriesLoading(false);
		setLoadedSprintIterationId(null);

		// Reset tasks
		setTasks([]);
		setTasksLoading(false);
		setTasksError(null);
		setActiveUserStoryTab('tasks');

		// Reset defects
		setDefects([]);
		setDefectsLoading(false);
		setDefectsError(null);
		setSelectedDefect(null);
		setDefectsOffset(0);
		setDefectsHasMore(false);
		setDefectsLoadingMore(false);

		// Reset user story defects
		setUserStoryDefects([]);
		setUserStoryDefectsLoading(false);
		setUserStoryDefectsError(null);

		// Reset discussions
		setUserStoryDiscussions([]);
		setUserStoryDiscussionsLoading(false);
		setUserStoryDiscussionsError(null);

		// Reset test cases
		setUserStoryTestCases([]);
		setUserStoryTestCasesLoading(false);
		setUserStoryTestCasesError(null);

		// Reset collaboration
		setCollaborationHelpRequestsCount(0);

		// Reset team members
		setTeamMembers([]);
		setTeamMembersLoading(false);
		setTeamMembersError(null);
		setSelectedTeamIteration('current');

		// Reset metrics
		setMetricsLoading(false);
		setVelocityData([]);
		setVelocityLoading(false);
		setStateDistribution([]);
		setStateDistributionLoading(false);
		setNextSprintName('Next Sprint');
		setSelectedReadinessSprint('next');
		setBlockedDistribution([]);
		setDefectsBySeverity([]);
		setDefectsBySeverityLoading(false);
		setAverageVelocity(0);
		setCompletedPoints(0);
		setWip(0);
		setBlockedItems(0);

		// Reset search
		setGlobalSearchTerm('');
		setGlobalSearchResults([]);
		setGlobalSearchLoading(false);
		setGlobalSearchError(null);

		// Reset other state (keep debugMode/devMode — extension settings, not session data)
		setCurrentUser(null);
		setHolidays([]);
		setSelectedTutorial(null);
		setShowTutorial(false);

		// Clear all refs
		hasLoadedPortfolioIterations.current = false;
		hasLoadedHomeIterations.current = false;
		hasLoadedTeamMembers.current = false;
		loadedTeamIterationRef.current = null;
		pendingTeamIterationRef.current = null;
		teamMembersLoadingRef.current = false;
		isFirstPortfolioNavigation.current = STARTUP_SECTION !== 'portfolio';
		loadedViews.current.clear();
		autoLoadAttemptedRef.current.clear();
		pendingNavIterationRef.current = null;
		attemptedUserStoryDefects.current.clear();
		attemptedUserStoryDiscussions.current.clear();
		attemptedUserStoryTests.current.clear();
		hasLoadedVelocityDataForMetrics.current = false;
		hasLoadedAllDefectsForMetrics.current = false;
		pendingSearchUserStoryTabRef.current = null;

		logDebug('All state reset complete', 'MainWebview.resetAllState');
	}, []);

	// The host applies the selection and broadcasts `projectScopeChanged` to every Robert view.
	const handleProjectScopeChange = useCallback(
		(projects: string[] | null) => {
			const current = projectScopeRef.current;
			if (sameProjectSelection(projects, current.active, current.projects)) return;
			sendMessage({ command: 'setActiveProject', projects });
		},
		[sendMessage]
	);

	// Settings is always available (the dialog lives in this webview); the host adds the rest.
	const [viewActions, setViewActions] = useState<ViewAction[]>(['settings']);
	const handleViewAction = useCallback(
		(action: ViewAction) => {
			if (action === 'settings') {
				// Open the settings dialog of this webview (editor tab or sidebar alike).
				window.postMessage({ command: 'showSettings' }, '*');
				return;
			}
			sendMessage({ command: 'runViewAction', action });
		},
		[sendMessage]
	);

	// Handle messages from extension
	useEffect(() => {
		const handleMessage = (event: MessageEvent) => {
			const message = event.data;

			switch (message.command) {
				case 'devModeInit': {
					const debugModeEnabled = Boolean(message.debugMode);
					setDebugMode(debugModeEnabled);
					setDevMode(Boolean(message.devMode) || debugModeEnabled);
					break;
				}
				case 'refresh':
					logDebug('Received refresh command from extension', 'MainWebview.handleMessage');
					// Reset all state to initial values
					resetAllState();
					// The webview survives a reload, so adopt the (possibly switched)
					// provider now instead of waiting for the first successful load.
					if (message.provider) {
						setWebviewProvider(message.provider);
					}
					// Reset Jira call state
					setJiraCallCount(0);
					// Reload iterations to populate the initial view
					setTimeout(() => {
						loadIterations();
					}, 100);
					break;
				case 'showLogo':
					// Handle logo display if needed
					break;
				case 'projectScopeChanged': {
					const nextScope: ProjectScope = readProjectScope(message);
					const previousScope = projectScopeRef.current;
					projectScopeRef.current = nextScope;
					setProjectScope(nextScope);
					if (!sameProjectSelection(previousScope.active, nextScope.active, nextScope.projects)) {
						// Every view shows data of the selected project(s): drop what was loaded for the
						// previous scope and reload. Stay on the current view. A detail opened for the
						// previous project returns to its list, and this is not a first Portfolio visit,
						// so the iterations reload must not open the current sprint.
						const label = nextScope.active?.join(', ') ?? 'all projects';
						logDebug(`Project scope changed to ${label}; reloading data`, 'MainWebview.handleMessage');
						const kept = navigationAfterProjectChange({
							activeSection,
							currentScreen,
							portfolioView: portfolioActiveViewType
						});
						resetAllState();
						setActiveSection(kept.activeSection);
						setCurrentScreen(kept.currentScreen);
						setActiveSubTabBySection({ portfolio: kept.portfolioView });
						isFirstPortfolioNavigation.current = kept.autoOpenCurrentSprint;
						userStoryFiltersRef.current = NO_USER_STORY_FILTERS;
						setUserStoryFilters(NO_USER_STORY_FILTERS);
						setTimeout(() => {
							loadIterations();
						}, 100);
					}
					break;
				}
				case 'projectDataLoading': {
					setProjectLoad(current => applyProjectLoadMessage(current, message));
					if (message.projectScope) {
						const nextScope = readProjectScope(message.projectScope);
						projectScopeRef.current = nextScope;
						setProjectScope(nextScope);
					}
					break;
				}
				case 'iterationsLoaded':
					setIterationsLoading(false);
					setProjectLoad(null);
					setProviderConnection({ status: 'ready' });
					if (message.projectScope) {
						const nextScope = readProjectScope(message.projectScope);
						projectScopeRef.current = nextScope;
						setProjectScope(nextScope);
					}
					if (message.iterations) {
						setIterations(message.iterations);
						setIterationsError(null);
						const debugModeEnabled = Boolean(message.debugMode);
						setDebugMode(debugModeEnabled);
						setDevMode(Boolean(message.devMode) || debugModeEnabled);
						setCollaborationEnabled(message.collaborationEnabled || false);
						setWebviewProvider(message.provider);
						setCurrentUser(message.currentUser || null);
						setHolidays(message.holidays || []);

						// A Recently Viewed sprint click that couldn't find the sprint locally
						// triggered this load — open it now that iterations are available.
						const pendingIterationId = pendingRecentlyViewedIterationIdRef.current;
						const pendingNav = pendingNavIterationRef.current;
						if (pendingNav) {
							// Restored navigation (editor tab / history) arrived before the sprints:
							// reselect its sprint now, or fall back to the sprint list if it is gone.
							pendingNavIterationRef.current = null;
							const restoredIteration = message.iterations.find((i: Iteration) => i.objectId === pendingNav.iterationId);
							if (restoredIteration) {
								setSelectedIteration(restoredIteration);
								if (pendingNav.screen === 'userStories' || pendingNav.screen === 'userStoryDetail') {
									loadUserStories(restoredIteration);
								}
							} else if (pendingNav.screen === 'userStories') {
								setCurrentScreen('iterations');
							}
						} else if (pendingIterationId) {
							pendingRecentlyViewedIterationIdRef.current = null;
							const pendingIteration = message.iterations.find((i: Iteration) => i.objectId === pendingIterationId);
							if (pendingIteration) {
								handleIterationSelected(pendingIteration);
							}
						} else {
							// Auto-select current iteration only on first portfolio navigation
							// Subsequent times, stay on the iterations list
							const currentIteration = findCurrentIteration(message.iterations);
							if (currentIteration && activeSection === 'portfolio' && isFirstPortfolioNavigation.current) {
								isFirstPortfolioNavigation.current = false;
								setSelectedIteration(currentIteration);
								loadUserStories(currentIteration);
								// Navigate to userStories only if we're on the iterations list screen
								// Don't override userStoryDetail when coming from search
								if (currentScreen === 'iterations') {
									setCurrentScreen('userStories');
								}
							}
						}
					} else {
						setIterationsError('Failed to load iterations');
					}
					break;
				case 'iterationsError':
					setIterationsLoading(false);
					setProjectLoad(null);
					setIterationsError(message.error || 'Error loading iterations');
					setProviderConnection(connectionFromIterationsMessage(message));
					// A restored sprint can no longer be resolved: show the sprint list (with the error).
					if (pendingNavIterationRef.current) {
						if (pendingNavIterationRef.current.screen === 'userStories') {
							setCurrentScreen('iterations');
						}
						pendingNavIterationRef.current = null;
					}
					break;
				case 'holidaysLoaded':
					// Merge holidays from the new year with existing holidays
					if (message.holidays) {
						setHolidays(prevHolidays => {
							// Remove holidays from the same year to avoid duplicates
							const otherYearHolidays = prevHolidays.filter(h => !h.date.startsWith(`${message.year}-`));
							return [...otherYearHolidays, ...message.holidays];
						});
						logDebug(`Holidays loaded for year ${message.year}: ${message.holidays.length} holidays`);
					}
					break;
				case 'holidaysError':
					logDebug(`Failed to load holidays for year ${message.year}: ${message.error}`);
					break;
				case 'customEventsLoaded':
					setCustomCalendarEvents(message.events || []);
					break;
				case 'customEventSaved':
					setCustomCalendarEvents(message.allEvents || []);
					break;
				case 'customEventDeleted':
					setCustomCalendarEvents(message.allEvents || []);
					break;
				case 'publicCalendarEventsLoaded':
					setPublicCalendarEvents(message.events || []);
					break;
				case 'publicCalendarEventSaved':
					if (message.event) {
						setPublicCalendarEvents(prev => [...prev.filter(e => e.id !== message.event.id), message.event]);
					}
					break;
				case 'publicCalendarEventDeleted':
					setPublicCalendarEvents(prev => prev.filter(e => e.id !== message.eventId));
					break;
				case 'userStoriesLoaded':
					// Determine context using iteration field from backend
					const isSprintContext = message.iteration !== null && message.iteration !== undefined;

					if (isSprintContext) {
						// Sprint Detail context - update sprint state (could be for readiness chart or table)
						setSprintUserStoriesLoading(false);
						if (message.userStories) {
							setSprintUserStories(message.userStories);
							setUserStoriesError(null);

							// Also update readiness chart if this was loaded for the readiness chart
							if (activeSection === 'metrics') {
								const stateDistrib = groupByState(message.userStories);
								setStateDistribution(stateDistrib);

								// Calculate blocked distribution for the same sprint
								const blockedDistrib = groupByBlockedStatus(message.userStories);
								setBlockedDistribution(blockedDistrib);
							}
						}
						// Always disable loading for state distribution since we requested it
						setStateDistributionLoading(false);
					} else {
						// Portfolio All User Stories context - update portfolio state
						const responseFilter: UserStoryFilters | null = message.portfolioFilter
							? {
									sprint: message.portfolioFilter.sprint ?? ''
								}
							: null;
						const currentFilter = userStoryFiltersRef.current;
						const hasActiveFilter = Boolean(currentFilter.sprint);
						if (responseFilter && responseFilter.sprint !== currentFilter.sprint) {
							// Respuesta de un filtro anterior: se descarta.
							break;
						}
						if (!responseFilter && hasActiveFilter) {
							// Otra pantalla (Home, Metrics) recargó sin filtro: el listado ya no está filtrado.
							userStoryFiltersRef.current = NO_USER_STORY_FILTERS;
							setUserStoryFilters(NO_USER_STORY_FILTERS);
						}
						setPortfolioUserStoriesLoading(false);
						setPortfolioUserStoriesLoadingMore(false);
						if (message.userStories) {
							if (message.offset === 0) {
								setPortfolioUserStories(message.userStories);
							} else {
								setPortfolioUserStories(prev => [...prev, ...message.userStories]);
							}
							setPortfolioUserStoriesHasMore(message.hasMore || false);
							setPortfolioUserStoriesOffset((message.offset || 0) + (message.userStories?.length || 0));
							setUserStoriesError(null);
							// Assegura que la pantalla es correcta quan es carreguen totes les user stories.
							// Només dins de portfolio: la Home també carrega user stories (Calendar) i
							// canviar-li currentScreen provocaria una segona transició després d'aterrar-hi.
							if (activeSection === 'portfolio' && portfolioActiveViewType === 'allUserStories' && currentScreen !== 'userStoryDetail') {
								setCurrentScreen('allUserStories');
							}
						}
					}

					// Keep backward compatibility with existing userStories state (for now)
					setUserStoriesLoading(false);
					setUserStoriesLoadingMore(false);
					if (message.userStories) {
						if (message.offset === 0) {
							setUserStories(message.userStories);
						} else {
							setUserStories(prev => [...prev, ...message.userStories]);
						}
						setUserStoriesHasMore(message.hasMore || false);
						setUserStoriesOffset((message.offset || 0) + (message.userStories?.length || 0));
					} else {
						setUserStoriesError('Failed to load user stories');
					}
					break;
				case 'userStoriesError':
					setUserStoriesLoading(false);
					setUserStoriesError(message.error || 'Error loading user stories');
					break;
				case 'velocityDataLoaded':
					setVelocityLoading(false);
					if (message.velocityData?.length) {
						setVelocityData(message.velocityData);
						const avg = message.velocityData.reduce((s: number, d: { points: number }) => s + d.points, 0) / message.velocityData.length;
						setAverageVelocity(Math.round(avg * 10) / 10);
					}
					break;
				case 'velocityDataError':
					setVelocityLoading(false);
					setVelocityData([]);
					break;
				case 'tasksLoaded':
					setTasksLoading(false);
					if (message.tasks) {
						setTasks(message.tasks);
						setTasksError(null);
					} else {
						setTasksError('Failed to load tasks');
					}
					break;
				case 'tasksError':
					setTasksLoading(false);
					setTasksError(message.error || 'Error loading tasks');
					break;
				case 'defectsLoaded':
					setDefectsLoading(false);
					setDefectsLoadingMore(false);
					if (message.defects) {
						// If it's the first page (offset 0), replace. Otherwise, append.
						if (message.offset === 0) {
							setDefects(message.defects);
						} else {
							setDefects(prev => [...prev, ...message.defects]);
						}
						setDefectsHasMore(message.hasMore || false);
						// Update offset to the NEXT offset to request
						setDefectsOffset((message.offset || 0) + (message.defects?.length || 0));
						setDefectsError(null);
						// Only navigate to defects list if we're not in detail view
						// Don't override defectDetail when coming from search
						if (activeSection === 'portfolio' && portfolioActiveViewType === 'allDefects' && currentScreen !== 'defects' && currentScreen !== 'defectDetail') {
							setCurrentScreen('defects');
						}
					} else {
						setDefectsError('Failed to load defects');
					}
					break;
				case 'defectsError':
					setDefectsLoading(false);
					setDefectsError(message.error || 'Error loading defects');
					break;
				case 'userStoryDefectsLoaded':
					setUserStoryDefectsLoading(false);
					if (message.defects) {
						setUserStoryDefects(message.defects);
						setUserStoryDefectsError(null);
					} else {
						setUserStoryDefectsError('Failed to load defects');
					}
					break;
				case 'userStoryDefectsError':
					setUserStoryDefectsLoading(false);
					setUserStoryDefectsError(message.error || 'Error loading defects');
					break;
				case 'userStoryDiscussionsLoaded':
					setUserStoryDiscussionsLoading(false);
					if (message.discussions) {
						setUserStoryDiscussions(message.discussions);
						setUserStoryDiscussionsError(null);
					} else {
						setUserStoryDiscussionsError('Failed to load discussions');
					}
					break;
				case 'userStoryDiscussionsError':
					setUserStoryDiscussionsLoading(false);
					setUserStoryDiscussionsError(message.error || 'Error loading discussions');
					break;
				case 'userStoryTestsLoaded':
					setUserStoryTestCasesLoading(false);
					if (message.testCases) {
						setUserStoryTestCases(message.testCases);
						setUserStoryTestCasesError(null);
					} else {
						setUserStoryTestCasesError('Failed to load test cases');
					}
					break;
				case 'userStoryTestsError':
					setUserStoryTestCasesLoading(false);
					setUserStoryTestCasesError(message.error || 'Error loading test cases');
					break;
				case 'teamMembersLoaded': {
					const completedTeamIteration = pendingTeamIterationRef.current;
					const requestedTeamIteration = requestedTeamIterationRef.current;
					pendingTeamIterationRef.current = null;
					teamMembersLoadingRef.current = false;
					setTeamMembersLoading(false);
					if (message.teamMembers) {
						setTeamMembers(message.teamMembers);
						setTeamMembersError(null);
						loadedTeamIterationRef.current = completedTeamIteration;
						// Phase 2 (Other Team Members) is still on its way.
						setTeamOtherLoading(true);
					} else {
						setTeamMembersError('Failed to load team members');
					}
					if (requestedTeamIteration && requestedTeamIteration !== completedTeamIteration) {
						loadTeamMembers(requestedTeamIteration === 'current' ? undefined : requestedTeamIteration);
					}
					break;
				}
				case 'teamMembersOtherLoaded': {
					// Ignore stale responses from a previously-selected iteration.
					if (message.iterationId && loadedTeamIterationRef.current && message.iterationId !== loadedTeamIterationRef.current) {
						break;
					}
					setTeamOtherLoading(false);
					if (Array.isArray(message.teamMembers) && message.teamMembers.length) {
						setTeamMembers(prev => {
							const byName = new Map(prev.map(m => [m.name, m]));
							for (const member of message.teamMembers) {
								// Active members already present win over historical entries.
								if (!byName.has(member.name)) {
									byName.set(member.name, member);
								}
							}
							return Array.from(byName.values());
						});
					}
					break;
				}
				case 'teamMembersError': {
					const failedTeamIteration = pendingTeamIterationRef.current;
					const requestedTeamIterationAfterError = requestedTeamIterationRef.current;
					pendingTeamIterationRef.current = null;
					teamMembersLoadingRef.current = false;
					setTeamMembersLoading(false);
					setTeamOtherLoading(false);
					setTeamMembersError(message.error || 'Error loading team members');
					if (requestedTeamIterationAfterError && requestedTeamIterationAfterError !== failedTeamIteration) {
						loadTeamMembers(requestedTeamIterationAfterError === 'current' ? undefined : requestedTeamIterationAfterError);
					}
					break;
				}
				case 'globalSearchResults':
					setGlobalSearchLoading(false);
					setGlobalSearchError(null);
					const newResults = globalSearchOffset === 0 ? message.results || [] : [...globalSearchResults, ...(message.results || [])];
					setGlobalSearchResults(newResults);
					// Use the hasMore flag from the server
					setGlobalSearchHasMore(message.hasMore ?? false);
					setGlobalSearchLoadingMore(false);
					break;
				case 'globalSearchError':
					setGlobalSearchLoading(false);
					setGlobalSearchError(message.error || 'Search failed');
					setGlobalSearchResults([]);
					break;
				case 'userStoryByObjectIdLoaded':
					if (message.userStory) {
						setSelectedUserStory(message.userStory);
						setActiveSection('portfolio');
						setCurrentScreen('userStoryDetail');
						setActiveSubTabBySection(prev => ({
							...prev,
							portfolio: 'allUserStories'
						}));
						loadTasks(message.userStory.objectId);
						const tab = pendingSearchUserStoryTabRef.current;
						if (tab) {
							setActiveUserStoryTab(tab);
							pendingSearchUserStoryTabRef.current = null;
						}
						loadAllUserStories();
						sendMessage({
							command: 'recordRecentlyViewedItem',
							item: {
								objectId: message.userStory.objectId,
								formattedId: message.userStory.formattedId,
								name: message.userStory.name,
								type: 'userstory',
								project: message.userStory.project
							}
						});
					}
					break;
				case 'defectByObjectIdLoaded':
					if (message.defect) {
						setSelectedDefect(message.defect);
						setActiveSection('portfolio');
						setActiveSubTabBySection(prev => ({
							...prev,
							portfolio: 'allDefects'
						}));
						setCurrentScreen('defectDetail');
						loadIterations();
						loadAllDefects();
						sendMessage({
							command: 'recordRecentlyViewedItem',
							item: {
								objectId: message.defect.objectId,
								formattedId: message.defect.formattedId,
								name: message.defect.name,
								type: 'defect',
								project: message.defect.project
							}
						});
					}
					break;
				case 'recentlyViewedItemsLoaded':
					setRecentlyViewedItems(message.items ?? []);
					break;
				case 'favoriteItemsLoaded':
					setFavoriteItems(message.items ?? []);
					break;
				case 'taskWithParentLoaded':
					if (message.userStoryObjectId) {
						sendMessage({
							command: 'loadUserStoryByObjectId',
							objectId: message.userStoryObjectId
						});
					}
					break;
				case 'testCaseWithParentLoaded':
					if (message.userStoryObjectId) {
						sendMessage({
							command: 'loadUserStoryByObjectId',
							objectId: message.userStoryObjectId
						});
					}
					break;
				case 'userStoryByObjectIdError':
					setGlobalSearchError(message.error || 'Failed to load user story');
					setGlobalSearchLoading(false);
					break;
				case 'defectByObjectIdError':
					setGlobalSearchError(message.error || 'Failed to load defect');
					setGlobalSearchLoading(false);
					break;
				case 'taskWithParentError':
					setGlobalSearchError(message.error || 'Failed to load task');
					setGlobalSearchLoading(false);
					break;
				case 'testCaseWithParentError':
					setGlobalSearchError(message.error || 'Failed to load test case');
					setGlobalSearchLoading(false);
					break;
				case 'userStoryUpdated': {
					// A field was edited (e.g. estimated hours): swap in the story as stored by the
					// provider everywhere it is held, so tables and the calendar show the new value.
					const updated = message.userStory as UserStory | undefined;
					if (updated) {
						const replace = (list: UserStory[]) => (list.some(story => story.objectId === updated.objectId) ? list.map(story => (story.objectId === updated.objectId ? { ...story, ...updated } : story)) : list);
						setSelectedUserStory(prev => (prev && prev.objectId === updated.objectId ? { ...prev, ...updated } : prev));
						setUserStories(replace);
						setPortfolioUserStories(replace);
						setSprintUserStories(replace);
						logDebug(`User story ${updated.formattedId} updated (${message.field ?? 'unknown field'})`, 'MainWebview');
					}
					break;
				}
				case 'restoreState':
					// Restore navigation state from another webview (e.g., when opening in editor from activity bar)
					if (message.state) {
						const state = message.state as {
							activeSection?: SectionType;
							currentScreen?: ScreenType;
							activeViewType?: PortfolioViewType;
							activeSubTabBySection?: Partial<Record<SectionType, string>>;
							selectedIterationId?: string;
							selectedUserStoryId?: string;
							selectedDefectId?: string;
							activeUserStoryTab?: 'tasks' | 'tests' | 'defects' | 'discussions' | 'revisions' | 'attachments';
							globalSearchTerm?: string;
							homeDate?: string;
						};
						logDebug(`Restoring navigation state: ${JSON.stringify(state)}`);

						// Restore sub-tabs (broader than the NavKey, which only tracks portfolio)
						// and the fields that are not part of the browser-like history key.
						if (state.activeSubTabBySection) {
							setActiveSubTabBySection(prev => ({
								...prev,
								...state.activeSubTabBySection
							}));
						} else if (state.activeViewType) {
							// Legacy state: map portfolio view type into subtab structure
							setActiveSubTabBySection(prev => ({
								...prev,
								portfolio: state.activeViewType
							}));
						}
						if (state.activeUserStoryTab) setActiveUserStoryTab(state.activeUserStoryTab);
						if (state.globalSearchTerm) setGlobalSearchTerm(state.globalSearchTerm);
						if (state.homeDate) setHomeDate(new Date(state.homeDate));

						// The restored screen wins over the "open the current sprint on the first
						// Portfolio visit" behaviour of the 'iterationsLoaded' handler.
						isFirstPortfolioNavigation.current = false;

						// Restore the main navigation (section, screen, selected item) via the
						// same mechanism used for back/forward history navigation. The data of the
						// restored view is loaded by the "ensure view data" effect.
						applyNavKey({
							activeSection: state.activeSection ?? activeSection,
							currentScreen: state.currentScreen ?? currentScreen,
							selectedIterationId: state.selectedIterationId,
							selectedUserStoryId: state.selectedUserStoryId,
							selectedDefectId: state.selectedDefectId
						});

						// Search results are not part of the navigation state: re-run the search.
						if (state.activeSection === 'search' && state.globalSearchTerm?.trim()) {
							runGlobalSearch(state.globalSearchTerm);
						}
					}
					break;
				case 'viewActions':
					if (Array.isArray(message.actions)) {
						setViewActions(message.actions as ViewAction[]);
					}
					break;
				case 'navigateHistory':
					// Browser-like back/forward triggered from an IDE command
					// (robert.goBack / robert.goForward), e.g. mapped to the mouse side buttons.
					if (message.direction === 'forward') {
						navigateForward();
					} else {
						navigateBack();
					}
					break;
				case 'jiraCallStarted':
					setJiraCallCount(prev => prev + 1);
					break;
				case 'jiraCallFinished':
					setJiraCallCount(prev => Math.max(0, prev - 1));
					break;
			}
		};

		window.addEventListener('message', handleMessage);
		return () => window.removeEventListener('message', handleMessage);
	}, [findCurrentIteration, loadUserStories, portfolioActiveViewType, currentScreen, sendMessage, loadTasks, loadIterations, loadAllDefects, loadTeamMembers, iterations, resetAllState, activeSection, handleIterationSelected, applyNavKey, navigateBack, navigateForward, runGlobalSearch]); // Only include dependencies needed by handleMessage

	// Load velocity data from backend when on metrics (per-sprint US totals so Sprint 82 etc. show correct hours)
	useEffect(() => {
		if (activeSection !== 'metrics') {
			hasLoadedVelocityDataForMetrics.current = false;
			return;
		}
		if (!iterations.length || hasLoadedVelocityDataForMetrics.current) return;
		hasLoadedVelocityDataForMetrics.current = true;
		setVelocityLoading(true);
		sendMessage({ command: 'loadVelocityData' });
	}, [activeSection, iterations.length, sendMessage]);

	// Focus search input when search tab is selected
	useEffect(() => {
		if (activeSection === 'search' && searchInputRef.current) {
			searchInputRef.current.focus();
			searchInputRef.current.select();
		}
	}, [activeSection]);

	// Dev-only tab must not stay active outside Extension Development Host
	useEffect(() => {
		if (!showTestTab && activeSection === 'test') {
			setActiveSection('home');
		}
	}, [showTestTab, activeSection]);

	// Collaboration tab must not stay active when the feature is disabled
	useEffect(() => {
		if (!collaborationEnabled && activeSection === 'collaboration') {
			setActiveSection('home');
		}
	}, [collaborationEnabled, activeSection]);

	// Save navigation state to backend whenever it changes (syncs across webviews)
	useEffect(() => {
		// Debounce state saves to avoid excessive messages
		const timeoutId = setTimeout(() => {
			const navigationState = {
				activeSection,
				currentScreen,
				activeViewType: portfolioActiveViewType,
				activeSubTabBySection,
				selectedIterationId: selectedIteration?.objectId,
				selectedUserStoryId: selectedUserStory?.objectId,
				selectedDefectId: selectedDefect?.objectId,
				activeUserStoryTab,
				globalSearchTerm,
				homeDate: homeDate.toISOString()
			};
			sendMessage({
				command: 'saveState',
				state: navigationState
			});
		}, 100);
		return () => clearTimeout(timeoutId);
	}, [activeSection, currentScreen, portfolioActiveViewType, activeSubTabBySection, selectedIteration?.objectId, selectedUserStory?.objectId, selectedDefect?.objectId, activeUserStoryTab, globalSearchTerm, homeDate, sendMessage]);

	// Push the current location onto the browser-like navigation history whenever the
	// main navigation changes. Skips the push when the change was itself caused by a
	// back/forward navigation (to avoid re-apilar the restored entry). Debounced so
	// that actions mutating several setters at once produce a single history entry.
	useEffect(() => {
		const timeoutId = setTimeout(() => {
			if (isNavigatingViaHistoryRef.current) {
				isNavigatingViaHistoryRef.current = false;
				return;
			}
			if (isReplacingHistoryEntryRef.current) {
				isReplacingHistoryEntryRef.current = false;
				replaceEntry(getCurrentNavKey());
				return;
			}
			pushEntry(getCurrentNavKey());
		}, 100);
		return () => clearTimeout(timeoutId);
	}, [activeSection, currentScreen, selectedIteration?.objectId, selectedUserStory?.objectId, selectedDefect?.objectId, getCurrentNavKey, pushEntry, replaceEntry]);

	// Track home year changes and load holidays for the new year
	useEffect(() => {
		const homeYear = homeDate.getFullYear();
		const currentYear = new Date().getFullYear();

		// Check if we already have holidays for this year
		const hasHolidaysForYear = holidays.some(h => h.date.startsWith(`${homeYear}-`));

		// Load holidays if we don't have them for this year and it's different from current year
		// (current year holidays are loaded with iterations)
		if (!hasHolidaysForYear && homeYear !== currentYear) {
			logDebug(`Home navigated to year ${homeYear}, loading holidays...`);
			sendMessage({
				command: 'loadHolidaysForYear',
				year: homeYear,
				country: 'ES'
			});
		}
	}, [homeDate, holidays, sendMessage]);

	// Calculate metrics when data changes - load charts in parallel (state distribution, defects, KPIs)
	useEffect(() => {
		if (activeSection !== 'metrics') return;
		if (!iterations.length || !portfolioUserStories.length) return;

		setMetricsLoading(true);

		// State distribution chart - Next sprint readiness
		(async () => {
			try {
				setStateDistributionLoading(true);
				// 'next' → sprint següent; si encara no s'ha creat, el sprint actual (amb avís).
				const { target: targetIteration, notice, emptyMessage } = resolveReadinessTarget(selectedReadinessSprint, iterations, findNextIteration(iterations), findCurrentIteration(iterations));
				setReadinessNotice(notice);
				setReadinessEmptyMessage(emptyMessage);

				if (targetIteration) {
					setNextSprintName(targetIteration.name);
					// Load stories specifically for this sprint to ensure we get all stories, not just cached ones
					sendMessage({
						command: 'loadUserStories',
						iteration: targetIteration._ref
					});
				} else {
					setNextSprintName('No Sprint');
					setStateDistribution([]);
					setBlockedDistribution([]);
					setStateDistributionLoading(false);
				}
			} catch (error) {
				console.error('Error calculating state distribution:', error);
				setStateDistributionLoading(false);
			}
		})();

		// Defects trend chart - last 12 sprints
		(async () => {
			try {
				setDefectsBySeverityLoading(true);
				const defectsBySev = aggregateDefectsBySeverity(defects, iterations, 12);
				setDefectsBySeverity(defectsBySev);
			} catch (error) {
				console.error('Error calculating defects:', error);
			} finally {
				setDefectsBySeverityLoading(false);
			}
		})();

		// Calculate other KPI metrics
		try {
			// Calculate completed points (current sprint or all)
			const points = calculateCompletedPoints(portfolioUserStories);
			setCompletedPoints(points);

			// Calculate WIP
			const wipCount = calculateWIP(portfolioUserStories);
			setWip(wipCount);

			// Calculate blocked items
			const blocked = calculateBlockedItems(portfolioUserStories, defects);
			setBlockedItems(blocked);

			setMetricsLoading(false);
		} catch (error) {
			console.error('Error calculating metrics:', error);
			setMetricsLoading(false);
		}
	}, [activeSection, iterations, portfolioUserStories, defects, findNextIteration, findCurrentIteration, selectedReadinessSprint]);

	// Load iterations when navigating to home section
	useEffect(() => {
		if (activeSection === 'home' && !hasLoadedHomeIterations.current && !iterations.length && !iterationsLoading && !iterationsError) {
			hasLoadedHomeIterations.current = true;
			// Use setTimeout to make the call asynchronous and avoid linter warning about setState in effects
			setTimeout(() => {
				loadIterations();
			}, 0);
		} else if (activeSection !== 'home') {
			// Reset flag when leaving home section
			hasLoadedHomeIterations.current = false;
		}
	}, [activeSection, iterations.length, iterationsLoading, iterationsError, loadIterations]);

	// Load all user stories (for calendar) when navigating to home section after iterations are loaded
	useEffect(() => {
		if (activeSection === 'home' && iterations.length > 0 && !portfolioUserStoriesLoading && portfolioUserStories.length === 0) {
			logDebug(`Home section: Loading all user stories for Calendar (iterations loaded: ${iterations.length})`, 'MainWebview.useEffect');
			// Load all user stories for the home calendar view
			sendMessage({
				command: 'loadUserStories',
				offset: 0
				// Sense filtre d'iteration = carrega totes les US del projecte
			});
		}
	}, [activeSection, iterations.length, portfolioUserStoriesLoading, portfolioUserStories.length, sendMessage]);

	// Load all defects recursively when navigating to metrics section (needed for accurate defects trend chart)
	useEffect(() => {
		if (activeSection !== 'metrics') {
			hasLoadedAllDefectsForMetrics.current = false;
			return;
		}

		// If we haven't loaded all defects yet and there are more to load
		if (!hasLoadedAllDefectsForMetrics.current && defectsHasMore) {
			logDebug(`Metrics section: Loading more defects (offset: ${defectsOffset})`, 'MainWebview.useEffect');
			sendMessage({
				command: 'loadDefects',
				offset: defectsOffset
			});
		} else if (!hasLoadedAllDefectsForMetrics.current && !defectsHasMore && defects.length > 0) {
			// All defects have been loaded
			hasLoadedAllDefectsForMetrics.current = true;
			logDebug(`Metrics section: All defects loaded (total: ${defects.length})`, 'MainWebview.useEffect');
		} else if (!hasLoadedAllDefectsForMetrics.current && defects.length === 0 && !defectsLoading) {
			// Initial load of defects
			logDebug('Metrics section: Initiating defects load', 'MainWebview.useEffect');
			sendMessage({
				command: 'loadDefects',
				offset: 0
			});
		}
	}, [activeSection, defectsHasMore, defectsOffset, defects.length, defectsLoading, sendMessage]);

	// Load iterations when navigating to portfolio section
	useEffect(() => {
		if (activeSection === 'portfolio' && !hasLoadedPortfolioIterations.current) {
			hasLoadedPortfolioIterations.current = true;
			// Note: Don't auto-load here; let switchViewType handle data loading
		} else if (activeSection !== 'portfolio') {
			// Reset flags when leaving portfolio section
			hasLoadedPortfolioIterations.current = false;
			isFirstPortfolioNavigation.current = false; // Don't reset; persist the "not first" state
			loadedViews.current.clear();
			attemptedUserStoryDefects.current.clear();
		}
	}, [activeSection]);

	// Ensure view data: load whatever the active view needs and is still missing, however we got
	// there — tab click, navigation state restored in a new editor tab ("Open in Editor"), or
	// back/forward history. Loading used to hang off the click handlers only, so restored views
	// rendered with empty lists.
	useEffect(() => {
		const attempted = autoLoadAttemptedRef.current;
		pruneAttemptedLoads(attempted, activeSection);

		const missing = missingViewData(
			{
				activeSection,
				portfolioView: portfolioActiveViewType,
				datasets: {
					iterations: { count: iterations.length, loading: iterationsLoading, error: Boolean(iterationsError) },
					// userStoriesError is shared with the sprint lists, so it is not used to block this load;
					// the attempt key already prevents retry loops after a failure. An empty list under an
					// active filter is a real result: reloading it unfiltered would drop the user's filter.
					allUserStories: { count: portfolioUserStories.length || (userStoryFilters.sprint ? 1 : 0), loading: portfolioUserStoriesLoading, error: false },
					allDefects: { count: defects.length, loading: defectsLoading, error: Boolean(defectsError) },
					teamMembers: { count: teamMembers.length, loading: teamMembersLoading, error: Boolean(teamMembersError) }
				}
			},
			attempted
		);
		if (!missing.length) return;

		logDebug(`Ensure view data (${activeSection}/${portfolioActiveViewType}): loading ${missing.join(', ')}`, 'MainWebview.ensureViewData');
		for (const dataset of missing) {
			attempted.add(attemptKey(activeSection, dataset));
			switch (dataset) {
				case 'iterations':
					loadIterations();
					break;
				case 'allUserStories':
					loadAllUserStories();
					break;
				case 'allDefects':
					loadAllDefects();
					break;
				case 'teamMembers':
					hasLoadedTeamMembers.current = true;
					loadTeamMembers(selectedTeamIteration === 'current' ? undefined : selectedTeamIteration);
					break;
			}
		}
	}, [
		activeSection,
		portfolioActiveViewType,
		iterations.length,
		iterationsLoading,
		iterationsError,
		portfolioUserStories.length,
		portfolioUserStoriesLoading,
		userStoryFilters,
		defects.length,
		defectsLoading,
		defectsError,
		teamMembers.length,
		teamMembersLoading,
		teamMembersError,
		selectedTeamIteration,
		loadIterations,
		loadAllUserStories,
		loadAllDefects,
		loadTeamMembers
	]);

	// Auto-load defects when defects tab is selected for a user story
	useEffect(() => {
		if (selectedUserStory && activeUserStoryTab === 'defects' && !userStoryDefectsLoading) {
			// Check if we've already attempted to load defects for this user story
			if (!attemptedUserStoryDefects.current.has(selectedUserStory.objectId)) {
				attemptedUserStoryDefects.current.add(selectedUserStory.objectId);
				loadUserStoryDefects(selectedUserStory.objectId);
			} else {
			}
		}
	}, [selectedUserStory, activeUserStoryTab, userStoryDefectsLoading, loadUserStoryDefects]);

	// Auto-load discussions when discussions tab is selected for a user story
	useEffect(() => {
		if (selectedUserStory && activeUserStoryTab === 'discussions' && !userStoryDiscussionsLoading) {
			// Check if we've already attempted to load discussions for this user story
			if (!attemptedUserStoryDiscussions.current.has(selectedUserStory.objectId)) {
				attemptedUserStoryDiscussions.current.add(selectedUserStory.objectId);
				loadUserStoryDiscussions(selectedUserStory.objectId);
			} else {
			}
		}
	}, [selectedUserStory, activeUserStoryTab, userStoryDiscussionsLoading, loadUserStoryDiscussions]);

	// Auto-load test cases when tests tab is selected for a user story
	useEffect(() => {
		if (selectedUserStory && activeUserStoryTab === 'tests' && !userStoryTestCasesLoading) {
			// Check if we've already attempted to load test cases for this user story
			if (!attemptedUserStoryTests.current.has(selectedUserStory.objectId)) {
				attemptedUserStoryTests.current.add(selectedUserStory.objectId);
				loadUserStoryTests(selectedUserStory.objectId);
			}
		}
	}, [selectedUserStory, activeUserStoryTab, userStoryTestCasesLoading, loadUserStoryTests]);

	useEffect(() => {
		if (!hasVsCodeApi) {
			return;
		}

		const shouldIgnoreWebviewError = (message: string) => {
			const normalized = message.trim();
			if (!normalized || normalized === 'Unspecified webview error' || normalized === 'Script error.') {
				return true;
			}
			return /ResizeObserver loop/i.test(normalized);
		};

		const handleError = (event: ErrorEvent) => {
			if (shouldIgnoreWebviewError(event.message)) {
				return;
			}
			sendMessage({
				command: 'webviewError',
				webviewId,
				errorMessage: event.message,
				errorStack: event.error instanceof Error ? event.error.stack : undefined,
				source: event.filename,
				type: 'error'
			});
		};

		const handleRejection = (event: PromiseRejectionEvent) => {
			const message = event.reason instanceof Error ? event.reason.message : String(event.reason);
			if (shouldIgnoreWebviewError(message)) {
				return;
			}
			sendMessage({
				command: 'webviewError',
				webviewId,
				errorMessage: message,
				errorStack: event.reason instanceof Error ? event.reason.stack : undefined,
				type: 'unhandledrejection'
			});
		};

		window.addEventListener('error', handleError);
		window.addEventListener('unhandledrejection', handleRejection);

		return () => {
			window.removeEventListener('error', handleError);
			window.removeEventListener('unhandledrejection', handleRejection);
		};
	}, [hasVsCodeApi, sendMessage]);

	// Report webview focus state to the extension so it can toggle the
	// `robertWebviewFocused` context key. This is needed because the built-in
	// `focusedView` context key is NOT set while focus is inside a sidebar
	// webview's iframe, so the Alt+Left/Right keybindings can't be scoped to it
	// otherwise. (Editor panels are covered by `activeWebviewPanelId`.)
	useEffect(() => {
		const reportFocus = (focused: boolean) => sendMessage({ command: 'webviewFocusChanged', focused });
		const onFocus = () => reportFocus(true);
		const onBlur = () => reportFocus(false);
		window.addEventListener('focus', onFocus);
		window.addEventListener('blur', onBlur);
		// Report the initial state in case the webview already has focus on mount.
		if (document.hasFocus()) reportFocus(true);
		return () => {
			window.removeEventListener('focus', onFocus);
			window.removeEventListener('blur', onBlur);
		};
	}, [sendMessage]);

	// Handle keyboard shortcut for opening search (Cmd/Ctrl+F)
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'f' && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				handleSectionChange('search');
			}
			// Alt+Left / Alt+Right for history back/forward are handled via VS Code
			// keybindings (robert.goBack / robert.goForward) so they show up in the
			// Keyboard Shortcuts editor and can be remapped. We must NOT preventDefault
			// them here, otherwise the webview would swallow the forwarded keybinding.
		};

		document.addEventListener('keydown', handleKeyDown);

		return () => {
			document.removeEventListener('keydown', handleKeyDown);
		};
	}, [handleSectionChange]);

	// Browser-like back/forward with the mouse side buttons.
	// Button values: 0 = left, 1 = middle, 2 = right, 3 = back, 4 = forward.
	// Registered on a single event (mousedown) to avoid firing 2-3× per click.
	useEffect(() => {
		const handleMouseEvent = (event: globalThis.MouseEvent) => {
			if (event.button === 3) {
				event.preventDefault();
				event.stopPropagation();
				navigateBack();
			} else if (event.button === 4) {
				event.preventDefault();
				event.stopPropagation();
				navigateForward();
			}
		};

		document.addEventListener('mousedown', handleMouseEvent);
		return () => {
			document.removeEventListener('mousedown', handleMouseEvent);
		};
	}, [navigateBack, navigateForward]);

	const _clearIterations = () => {
		setIterations([]);
		setIterationsError(null);
		setSelectedIteration(null);
	};

	const clearUserStories = () => {
		setUserStories([]);
		setUserStoriesError(null);
	};

	// Merge local and public calendar events, deduplicating by id.
	// Local events take precedence so a public→private conversion is reflected immediately.
	const mergedCalendarEvents = useMemo(() => {
		const map = new Map<string, CustomCalendarEvent>();
		for (const e of publicCalendarEvents) map.set(e.id, e);
		for (const e of customCalendarEvents) map.set(e.id, e);
		return Array.from(map.values());
	}, [customCalendarEvents, publicCalendarEvents]);

	// Memoize SubTabsBar to prevent unnecessary re-renders
	const portfolioSubTabsBar = useMemo(() => {
		if (activeSection !== 'portfolio') return null;
		// The landing and the project-data view replace Portfolio, so its tabs would sit over either one.
		const portfolioBody = providerSectionBody('portfolio', { iterationCount: iterations.length, iterationsLoading, connection: providerConnection });
		if (portfolioBody === 'unavailable' || portfolioBody === 'loading') return null;

		const subTabs = getPortfolioSubTabs();
		const activeSubTabId = activeSubTabBySection['portfolio'] ?? subTabs[0]?.id ?? 'bySprints';
		return <SubTabsBar subTabs={subTabs} activeSubTabId={activeSubTabId} onSubTabChange={id => switchViewType(id as PortfolioViewType)} />;
	}, [activeSection, activeSubTabBySection, switchViewType, iterations.length, iterationsLoading, providerConnection]);

	if (!hasVsCodeApi) {
		return (
			<Container>
				<GlobalStyle />
				<CenteredContainer>
					<ContentArea>
						<p style={{ margin: 0 }}>Unable to initialize the VS Code webview API. Please reload VS Code and try again.</p>
					</ContentArea>
				</CenteredContainer>
			</Container>
		);
	}

	const renderProviderGate = (section: SectionType, content: React.ReactNode) => {
		const body = providerSectionBody(section, { iterationCount: iterations.length, iterationsLoading, connection: providerConnection });
		if (body === 'loading') {
			const notice = projectLoad ?? { phase: 'data' as const, projects: projectsBeingLoaded(projectScope), listComplete: true, done: 0, total: 0 };
			return <ProjectsLoading notice={notice} />;
		}
		if (body === 'unavailable' && providerConnection.status === 'unavailable') {
			return (
				<ProviderUnavailable
					configured={providerConnection.configured}
					provider={providerConnection.provider}
					connectionError={providerConnection.connectionError}
					logoUri={_rebusLogoUri}
					onOpenSettings={() => window.postMessage({ command: 'showSettings', section: 'provider' }, '*')}
					onRetry={loadIterations}
				/>
			);
		}
		return content;
	};

	return (
		<FavoritesContext.Provider value={favoriteKeys}>
			<Container>
				<GlobalStyle />
				<SettingsDialog />
				<CenteredContainer>
					<StickyNav>
						<NavigationBar
							activeSection={activeSection}
							onSectionChange={handleSectionChange}
							collaborationBadgeCount={collaborationHelpRequestsCount}
							showTestTab={showTestTab}
							showCollaborationTab={collaborationEnabled}
							viewActions={viewActions}
							onViewAction={handleViewAction}
							trailingContent={<ProjectScopeSelector scope={projectScope} onChange={handleProjectScopeChange} />}
						/>
						{portfolioSubTabsBar}
					</StickyNav>
					<SmoothScrollWrapper ref={wrapperRef}>
						<SmoothScrollContent ref={contentRef} noPaddingTop={activeSection === 'portfolio'}>
							<TabFadeWrapper key={displayedKey} $leaving={isLeaving}>
								{(() => {
									const [renderedSection, , renderedScreen] = displayedKey.split('__') as [SectionType, string, ScreenType];
									return (
										<>
											{renderedSection === 'search' && (
												<SearchSection
													globalSearchTerm={globalSearchTerm}
													onSearchTermChange={setGlobalSearchTerm}
													onSearch={runGlobalSearch}
													globalSearchLoading={globalSearchLoading}
													globalSearchError={globalSearchError}
													globalSearchResults={globalSearchResults}
													onOpenResult={openSearchResult}
													globalSearchHasMore={globalSearchHasMore}
													globalSearchLoadingMore={globalSearchLoadingMore}
													onLoadMoreResults={loadMoreSearchResults}
													globalSearchTermUsed={globalSearchTermUsed}
													onEscapeWhenEmpty={handleSearchEscapeWhenEmpty}
												/>
											)}
											{renderedSection === 'home' &&
												renderProviderGate(
													'home',
													<HomeSection
														currentDate={homeDate}
														iterations={iterations}
														userStories={portfolioUserStories}
														onMonthChange={setHomeDate}
														debugMode={debugMode}
														currentUser={currentUser}
														holidays={holidays}
														onIterationClick={handleIterationClickFromHome}
														recentlyViewedItems={recentlyViewedItems}
														onRecentlyViewedItemClick={navigateToItem}
														onRecentlyViewedItemDelete={handleRecentlyViewedItemDelete}
														favoriteItems={favoriteItems}
														onFavoriteItemClick={navigateToItem}
														onFavoriteItemRemove={handleFavoriteItemRemove}
														customEvents={mergedCalendarEvents}
														onSaveCustomEvent={(event: CustomCalendarEvent) => {
															const wasPublic = publicCalendarEvents.some(e => e.id === event.id);
															if (event.isPublic) {
																sendMessage('savePublicCalendarEvent', {
																	event
																});
															} else {
																if (wasPublic) {
																	// Converting public → private: remove the server copy first
																	sendMessage('deletePublicCalendarEvent', {
																		eventId: event.id
																	});
																}
																sendMessage('saveCustomEvent', { event });
															}
														}}
														onDeleteCustomEvent={(eventId: string) => {
															const isPublicEvent = publicCalendarEvents.some(e => e.id === eventId);
															if (isPublicEvent) {
																sendMessage('deletePublicCalendarEvent', {
																	eventId
																});
															} else {
																sendMessage('deleteCustomEvent', { eventId });
															}
														}}
													/>
												)}

											{renderedSection === 'team' &&
												renderProviderGate(
													'team',
													<TeamSection
														teamMembers={teamMembers}
														teamMembersLoading={teamMembersLoading}
														teamMembersError={teamMembersError}
														selectedTeamIteration={selectedTeamIteration}
														onTeamIterationChange={setSelectedTeamIteration}
														iterations={iterations}
														currentIteration={findCurrentIteration(iterations)}
														otherMembersLoading={teamOtherLoading}
													/>
												)}
											{renderedSection === 'library' && (
												<LibrarySection
													selectedTutorial={selectedTutorial}
													onTutorialSelect={setSelectedTutorial}
													onTutorialClose={() => {
														setShowTutorial(false);
														setSelectedTutorial(null);
													}}
													sendMessage={sendMessage}
												/>
											)}

											{renderedSection === 'metrics' &&
												renderProviderGate(
													'metrics',
													<MetricsSection
														averageVelocity={averageVelocity}
														completedPoints={completedPoints}
														wip={wip}
														blockedItems={blockedItems}
														metricsLoading={metricsLoading}
														velocityData={velocityData}
														velocityLoading={velocityLoading}
														stateDistribution={stateDistribution}
														stateDistributionLoading={stateDistributionLoading}
														blockedDistribution={blockedDistribution}
														nextSprintName={nextSprintName}
														readinessNotice={readinessNotice}
														readinessEmptyMessage={readinessEmptyMessage}
														selectedReadinessSprint={selectedReadinessSprint}
														onReadinessSprintChange={setSelectedReadinessSprint}
														sprintIterations={iterations
															.filter(it => {
																const nextIter = findNextIteration(iterations);
																if (nextIter && it.objectId === nextIter.objectId) {
																	return false;
																}
																return true;
															})
															.sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())
															.map(it => ({
																objectId: it.objectId,
																name: it.name,
																startDate: it.startDate,
																endDate: it.endDate,
																project: it.project,
																projects: it.projects
															}))}
														defectsBySeverity={defectsBySeverity}
														defectsBySeverityLoading={defectsBySeverityLoading}
													/>
												)}

											{renderedSection === 'collaboration' && <CollaborationSection selectedUserStoryId={selectedUserStory?.formattedId || selectedUserStory?.objectId || null} onHelpRequestsCountChange={setCollaborationHelpRequestsCount} />}

											{renderedSection === 'test' && <TestSection devMode={showTestTab} sendMessage={sendMessage} />}

											{renderedSection === 'portfolio' &&
												renderProviderGate(
													'portfolio',
													<PortfolioSection
														activeViewType={portfolioActiveViewType}
														iterations={iterations}
														iterationsLoading={iterationsLoading}
														iterationsError={iterationsError}
														selectedIteration={selectedIteration}
														userStories={userStories}
														userStoriesLoading={userStoriesLoading}
														userStoriesError={userStoriesError}
														selectedUserStory={selectedUserStory}
														userStoriesHasMore={userStoriesHasMore}
														userStoriesLoadingMore={userStoriesLoadingMore}
														loadMoreUserStories={loadMoreUserStories}
														portfolioUserStories={portfolioUserStories}
														portfolioUserStoriesLoading={portfolioUserStoriesLoading}
														portfolioUserStoriesHasMore={portfolioUserStoriesHasMore}
														portfolioUserStoriesLoadingMore={portfolioUserStoriesLoadingMore}
														sprintUserStories={sprintUserStories}
														sprintUserStoriesLoading={sprintUserStoriesLoading}
														tasks={tasks}
														tasksLoading={tasksLoading}
														tasksError={tasksError}
														userStoryDefects={userStoryDefects}
														userStoryDefectsLoading={userStoryDefectsLoading}
														userStoryDefectsError={userStoryDefectsError}
														userStoryDiscussions={userStoryDiscussions}
														userStoryDiscussionsLoading={userStoryDiscussionsLoading}
														userStoryDiscussionsError={userStoryDiscussionsError}
														userStoryTestCases={userStoryTestCases}
														userStoryTestCasesLoading={userStoryTestCasesLoading}
														userStoryTestCasesError={userStoryTestCasesError}
														defects={defects}
														defectsLoading={defectsLoading}
														defectsError={defectsError}
														defectsHasMore={defectsHasMore}
														defectsLoadingMore={defectsLoadingMore}
														onLoadMoreDefects={loadMoreDefects}
														selectedDefect={selectedDefect}
														activeUserStoryTab={activeUserStoryTab}
														currentScreen={renderedScreen}
														onLoadIterations={loadIterations}
														onIterationSelected={handleIterationSelectedFromPortfolio}
														onUserStorySelected={handleUserStorySelected}
														onLoadUserStories={loadUserStories}
														onClearUserStories={clearUserStories}
														onLoadTasks={loadTasks}
														onLoadUserStoryDefects={loadUserStoryDefects}
														onLoadDefects={loadAllDefects}
														onDefectSelected={handleDefectSelected}
														onBackToIterations={handleBackToIterations}
														onBackToUserStories={handleBackToUserStories}
														onBackToDefects={handleBackToDefects}
														onActiveUserStoryTabChange={setActiveUserStoryTab}
														collaborationEnabled={collaborationEnabled}
														userStoryFilters={userStoryFilters}
														onUserStoryFiltersChange={handleUserStoryFiltersChange}
													/>
												)}
										</>
									);
								})()}
							</TabFadeWrapper>
						</SmoothScrollContent>
					</SmoothScrollWrapper>
				</CenteredContainer>

				<JiraLoadingIndicator logoUri={isRallyProvider ? rallyLogoUri : jiraLogoUri} visible={jiraCallCount > 0 && providerSectionBody(activeSection, { iterationCount: iterations.length, iterationsLoading, connection: providerConnection }) !== 'loading'} />
			</Container>
		</FavoritesContext.Provider>
	);
};

export default MainWebview;
