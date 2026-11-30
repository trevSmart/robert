import { FC, useState, useCallback, useMemo, useRef, useEffect, type ReactNode } from 'react';
import styled from 'styled-components';
import { AvatarFormField } from './Avatar';
import { EntityRefFormField } from './EntityTypeBadge';
import { type Revision, type UserStory } from '../../../types/jira';
import { isLightTheme, getScheduleStateColor as getThemeScheduleStateColor } from '../../utils/themeColors';
import { getVsCodeApi } from '../../utils/vscodeApi';
import BlockedReasonBanner from './BlockedReasonBanner';
import RevisionDescription from './RevisionDescription';
import RevisionTimeline from './RevisionTimeline';
import ResizableDescription from './ResizableDescription';
import EstimatedHoursField from './EstimatedHoursField';
import IssueFieldsSection from './IssueFieldsSection';
import AttachmentsList, { AttachmentIcon, useAttachments } from './AttachmentsList';
import { useProvider } from '../../utils/providerState';
import './CollapsibleCard';

const StatusPill = styled.div<{ isBlocked: boolean }>`
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-height: 20px;
	padding: 1px 8px;
	border-radius: 6px;
	font-size: 11px;
	font-weight: 500;
	letter-spacing: 0.2px;
	background: ${props => (props.isBlocked ? 'color(srgb 0.75 0.2 0.2 / 0.15)' : 'color(srgb 0.15 0.55 0.3 / 0.15)')};
	color: ${props => (props.isBlocked ? 'color(srgb 0.82 0.32 0.32 / 1)' : 'color(srgb 0.28 0.72 0.46 / 1)')};
	border: 1px solid ${props => (props.isBlocked ? 'color(srgb 0.75 0.2 0.2 / 0.35)' : 'color(srgb 0.15 0.55 0.3 / 0.35)')};
`;

// StatPill component with theme-aware styling
const StatPill: FC<{
	isSelected: boolean;
	onClick: () => void;
	title: string;
	children: ReactNode;
}> = ({ isSelected, onClick, title, children }) => {
	const lightTheme = isLightTheme();

	const getStatPillStyles = () => {
		return {
			display: 'flex',
			flexDirection: 'column' as const,
			gap: '4px',
			alignItems: 'flex-start',
			justifyContent: 'center',
			minHeight: '56px',
			padding: '10px 12px',
			borderRadius: '10px',
			border: isSelected ? '1px solid var(--vscode-textLink-foreground)' : lightTheme ? '1px solid rgba(0, 0, 0, 0.12)' : '1px solid color(srgb 0.8 0.8 0.8 / 0.08)',
			background: isSelected ? 'color(srgb 0.2 0.6 0.35 / 0.12)' : lightTheme ? 'rgba(0, 0, 0, 0.04)' : 'color(srgb 0.2 0.2 0.2 / 0.6)',
			cursor: 'pointer',
			transition: 'all 0.2s ease'
		};
	};

	return (
		<button
			type="button"
			onClick={onClick}
			title={title}
			style={getStatPillStyles()}
			onMouseEnter={e => {
				const button = e.currentTarget;
				button.style.background = isSelected ? 'color(srgb 0.2 0.6 0.35 / 0.18)' : lightTheme ? 'rgba(0, 0, 0, 0.08)' : 'color(srgb 0.2 0.2 0.2 / 0.8)';
				button.style.borderColor = 'var(--vscode-textLink-foreground)';
			}}
			onMouseLeave={e => {
				const button = e.currentTarget;
				button.style.background = isSelected ? 'color(srgb 0.2 0.6 0.35 / 0.12)' : lightTheme ? 'rgba(0, 0, 0, 0.04)' : 'color(srgb 0.2 0.2 0.2 / 0.6)';
				button.style.borderColor = isSelected ? 'var(--vscode-textLink-foreground)' : lightTheme ? 'rgba(0, 0, 0, 0.12)' : 'color(srgb 0.8 0.8 0.8 / 0.08)';
			}}
		>
			{children}
		</button>
	);
};

export type AdditionalTabKey = 'tasks' | 'tests' | 'defects' | 'discussions' | 'revisions' | 'attachments';

interface UserStoryFormProps {
	userStory: UserStory;
	selectedAdditionalTab?: AdditionalTabKey;
	onAdditionalTabChange?: (tab: AdditionalTabKey) => void;
	additionalTabContent?: Partial<Record<AdditionalTabKey, ReactNode>>;
	collaborationEnabled?: boolean;
	/** Iterations/sprints, used to mark sprint starts on the Timeline card. */
	iterations?: { name: string; startDate: string }[];
}

// Help Request icon
const HelpIcon = ({ size = '16px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 5.25h.008v.008H12v-.008Z" />
	</svg>
);

// Icon components for cards
const TasksIcon = ({ size = '18px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M21.75 6.75a4.5 4.5 0 0 1-4.884 4.484c-1.076-.091-2.264.071-2.95.904l-7.152 8.684a2.548 2.548 0 1 1-3.586-3.586l8.684-7.152c.833-.686.995-1.874.904-2.95a4.5 4.5 0 0 1 6.336-4.486l-3.276 3.276a3.004 3.004 0 0 0 2.25 2.25l3.276-3.276c.256.565.398 1.192.398 1.852Z"
		/>
		<path strokeLinecap="round" strokeLinejoin="round" d="M4.867 19.125h.008v.008h-.008v-.008Z" />
	</svg>
);

const TestsIcon = ({ size = '18px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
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

const DiscussionsIcon = ({ size = '18px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z"
		/>
	</svg>
);

const RevisionsIcon = ({ size = '18px' }: { size?: string }) => (
	<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" style={{ width: size, height: size }}>
		<path
			strokeLinecap="round"
			strokeLinejoin="round"
			d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10"
		/>
	</svg>
);

const UserStoryForm: FC<UserStoryFormProps> = ({ userStory, selectedAdditionalTab = 'tasks', onAdditionalTabChange, additionalTabContent, collaborationEnabled = false, iterations }) => {
	const { isRally } = useProvider();
	const vscode = useMemo(() => getVsCodeApi(), []);
	const [requestSupportLoading, setRequestSupportLoading] = useState(false);
	const [requestSupportSuccess, setRequestSupportSuccess] = useState(false);
	const [revisions, setRevisions] = useState<Revision[]>([]);
	const [revisionsCount, setRevisionsCount] = useState<number | null>(null);
	const [revisionsLoading, setRevisionsLoading] = useState(false);
	const [revisionsLoaded, setRevisionsLoaded] = useState(false);
	const { attachments, error: attachmentsError } = useAttachments(userStory.objectId);
	const timelineCardRef = useRef<HTMLElement | null>(null);
	const timelineExpandedRef = useRef(true);

	const getScheduleStateColor = getThemeScheduleStateColor;

	const handleTabChange = (tab: AdditionalTabKey) => {
		if (onAdditionalTabChange) {
			onAdditionalTabChange(tab);
		}

		// Load revisions when revisions tab is selected
		if (tab === 'revisions' && !revisionsLoaded && !revisionsLoading) {
			loadRevisions();
		}
	};

	const loadRevisionsCount = useCallback(async () => {
		try {
			if (!vscode) return;

			const response = await new Promise<number>(resolve => {
				const handleMessage = (event: any) => {
					if (event.data.type === 'revisionsCountLoaded' && event.data.objectId === userStory.objectId) {
						window.removeEventListener('message', handleMessage);
						resolve(event.data.count ?? 0);
					}
				};
				window.addEventListener('message', handleMessage);

				vscode.postMessage({
					command: 'getUserStoryRevisionsCount',
					userStoryObjectId: userStory.objectId
				});

				setTimeout(() => {
					window.removeEventListener('message', handleMessage);
					resolve(0);
				}, 5000);
			});

			setRevisionsCount(response);
		} catch (error) {
			console.error('Error loading revisions count:', error);
			setRevisionsCount(0);
		}
	}, [vscode, userStory.objectId]);

	const loadRevisions = useCallback(async () => {
		setRevisionsLoading(true);
		try {
			if (!vscode) return;

			const response = await new Promise(resolve => {
				const handleMessage = (event: any) => {
					if (event.data.type === 'revisionsLoaded') {
						window.removeEventListener('message', handleMessage);
						resolve(event.data.revisions);
					}
				};
				window.addEventListener('message', handleMessage);

				vscode.postMessage({
					command: 'getUserStoryRevisions',
					userStoryObjectId: userStory.objectId
				});

				setTimeout(() => {
					window.removeEventListener('message', handleMessage);
					resolve([]);
				}, 10000);
			});

			setRevisions(response as any[]);
		} catch (error) {
			console.error('Error loading revisions:', error);
			setRevisions([]);
		} finally {
			setRevisionsLoading(false);
			setRevisionsLoaded(true);
		}
	}, [vscode, userStory.objectId]);

	useEffect(() => {
		setRevisions([]);
		setRevisionsLoading(false);
		setRevisionsLoaded(false);
		setRevisionsCount(null);
		// Load revisions count immediately when user story changes
		loadRevisionsCount();
		// If the Timeline card is already expanded, refetch for the new story.
		if (timelineExpandedRef.current) {
			loadRevisions();
		}
	}, [userStory.objectId, loadRevisionsCount, loadRevisions]);

	// The Timeline card starts expanded. Reload its history if the user opens it again after collapsing.
	useEffect(() => {
		const card = timelineCardRef.current;
		if (!card) return;
		const handleToggle = (event: Event) => {
			const collapsed = (event as CustomEvent<{ collapsed: boolean }>).detail?.collapsed;
			timelineExpandedRef.current = collapsed === false;
			if (collapsed === false && !revisionsLoaded && !revisionsLoading) {
				loadRevisions();
			}
		};
		card.addEventListener('toggle', handleToggle);
		return () => card.removeEventListener('toggle', handleToggle);
	}, [revisionsLoaded, revisionsLoading, loadRevisions]);

	const handleRequestSupport = useCallback(() => {
		if (!vscode) return;

		setRequestSupportLoading(true);
		setRequestSupportSuccess(false);

		// Send message to extension to create a help request
		vscode.postMessage({
			command: 'requestUserStorySupport',
			userStoryId: userStory.formattedId,
			userStoryName: userStory.name,
			userStoryObjectId: userStory.objectId,
			project: userStory.project,
			iteration: userStory.iteration,
			description: userStory.description,
			scheduleState: userStory.scheduleState,
			tasksCount: userStory.tasksCount,
			planEstimate: userStory.planEstimate,
			taskEstimateTotal: userStory.taskEstimateTotal
		});
	}, [vscode, userStory]);

	return (
		<div>
			<collapsible-card title="Details" style={{ margin: '20px 0' } as React.CSSProperties}>
				<div
					slot="header-actions"
					style={{
						display: 'flex',
						alignItems: 'center',
						gap: '12px',
						flexWrap: 'wrap',
						marginLeft: '12px'
					}}
				>
					{collaborationEnabled && requestSupportSuccess && (
						<span
							style={{
								fontSize: '12px',
								color: '#4caf50',
								fontWeight: '400',
								padding: '4px 8px',
								backgroundColor: 'rgba(76, 175, 80, 0.1)',
								borderRadius: '4px'
							}}
						>
							✓ Support requested
						</span>
					)}
					{collaborationEnabled && (
						<button
							onClick={handleRequestSupport}
							disabled={requestSupportLoading}
							title="Sol·licitar ajuda dels companys d'equip"
							style={{
								display: 'inline-flex',
								alignItems: 'center',
								gap: '6px',
								padding: '6px 12px',
								backgroundColor: requestSupportLoading ? 'var(--vscode-button-secondaryBackground)' : 'var(--vscode-button-background)',
								color: requestSupportLoading ? 'var(--vscode-button-secondaryForeground)' : 'var(--vscode-button-foreground)',
								border: 'none',
								borderRadius: '3px',
								fontSize: '12px',
								fontWeight: '400',
								cursor: requestSupportLoading ? 'not-allowed' : 'pointer',
								opacity: requestSupportLoading ? 0.6 : 1,
								whiteSpace: 'nowrap'
							}}
							onMouseEnter={e => {
								if (!requestSupportLoading) {
									e.currentTarget.style.backgroundColor = 'var(--vscode-button-hoverBackground)';
								}
							}}
							onMouseLeave={e => {
								if (!requestSupportLoading) {
									e.currentTarget.style.backgroundColor = 'var(--vscode-button-background)';
								}
							}}
						>
							<HelpIcon size="14px" />
							{requestSupportLoading ? 'Sol·licitant...' : 'Sol·licitar Ajuda'}
						</button>
					)}
					{userStory.scheduleState && (
						<div
							style={{
								fontSize: '13px',
								fontWeight: '300',
								color: getScheduleStateColor(userStory.scheduleState)
							}}
						>
							{userStory.scheduleState}
						</div>
					)}
					<StatusPill isBlocked={userStory.blocked} title={userStory.blocked ? (userStory.blockedReason ?? undefined) : undefined}>
						{userStory.blocked ? 'Blocked' : 'Not Blocked'}
					</StatusPill>
				</div>

				{userStory.blocked && userStory.blockedReason && (
					<div style={{ marginBottom: '16px' }}>
						<BlockedReasonBanner blocked={userStory.blocked} blockedReason={userStory.blockedReason} />
					</div>
				)}

				<div style={{ marginBottom: '16px' }}>
					<label
						style={{
							display: 'block',
							marginBottom: '4px',
							fontSize: '12px',
							color: 'var(--vscode-descriptionForeground)'
						}}
					>
						Name
					</label>
					<input
						type="text"
						value={userStory.name}
						readOnly
						style={{
							width: '100%',
							boxSizing: 'border-box',
							padding: '6px 8px',
							backgroundColor: 'color-mix(in srgb, var(--vscode-input-background) 60%, var(--vscode-panel-background))',
							color: 'var(--vscode-input-foreground)',
							border: '1px solid var(--vscode-input-border)',
							borderRadius: '3px',
							fontSize: '13px'
						}}
					/>
				</div>

				<div
					style={{
						display: 'grid',
						gridTemplateColumns: '1fr 1fr',
						columnGap: '40px',
						rowGap: '12px',
						alignItems: 'start'
					}}
				>
					{/* Basic Information */}
					<h3
						style={{
							margin: '18px 0 3px 0',
							color: 'var(--vscode-foreground)',
							fontSize: '14px'
						}}
					>
						Basic Information
					</h3>
					<h3
						style={{
							margin: '18px 0 3px 0',
							color: 'var(--vscode-foreground)',
							fontSize: '14px'
						}}
					>
						Estimates & Status
					</h3>

					<div style={{ minWidth: 0 }}>
						<EstimatedHoursField userStory={userStory} editable={!isRally} />
					</div>

					<div>
						<label
							style={{
								display: 'block',
								marginBottom: '4px',
								fontSize: '12px',
								color: 'var(--vscode-descriptionForeground)'
							}}
						>
							Time Spent (h)
						</label>
						<input
							type="number"
							value={userStory.timeSpent || 0}
							readOnly
							style={{
								width: '100%',
								boxSizing: 'border-box',
								padding: '6px 8px',
								backgroundColor: 'color-mix(in srgb, var(--vscode-input-background) 60%, var(--vscode-panel-background))',
								color: 'var(--vscode-input-foreground)',
								border: '1px solid var(--vscode-input-border)',
								borderRadius: '3px',
								fontSize: '13px'
							}}
						/>
					</div>

					<div style={{ minWidth: 0 }}>
						<label
							style={{
								display: 'block',
								marginBottom: '4px',
								fontSize: '12px',
								color: 'var(--vscode-descriptionForeground)'
							}}
						>
							Plan Estimate
						</label>
						<input
							type="number"
							value={userStory.planEstimate || 0}
							readOnly
							style={{
								width: '100%',
								boxSizing: 'border-box',
								padding: '6px 8px',
								backgroundColor: 'color-mix(in srgb, var(--vscode-input-background) 60%, var(--vscode-panel-background))',
								color: 'var(--vscode-input-foreground)',
								border: '1px solid var(--vscode-input-border)',
								borderRadius: '3px',
								fontSize: '13px'
							}}
						/>
					</div>

					<div>
						<label
							style={{
								display: 'block',
								marginBottom: '4px',
								fontSize: '12px',
								color: 'var(--vscode-descriptionForeground)'
							}}
						>
							Sprint
						</label>
						<EntityRefFormField type="sprint" value={typeof userStory.iteration === 'string' ? userStory.iteration : userStory.iteration?._refObjectName} emptyLabel="N/A" />
					</div>

					<div>
						<label
							style={{
								display: 'block',
								marginBottom: '4px',
								fontSize: '12px',
								color: 'var(--vscode-descriptionForeground)'
							}}
						>
							Assigned To
						</label>
						<AvatarFormField name={userStory.assignee || ''} emptyLabel="N/A" />
					</div>

					{/* Other fields of the record (pinned ones always visible) */}
					<IssueFieldsSection objectId={userStory.objectId} itemType="userstory" />

					{/* Description */}
					<div
						style={{
							display: 'flex',
							flexDirection: 'column',
							gap: '10px',
							gridColumn: '1 / -1'
						}}
					>
						<h3
							style={{
								margin: '18px 0 3px 0',
								color: 'var(--vscode-foreground)',
								fontSize: '14px'
							}}
						>
							Description
						</h3>

						<ResizableDescription description={userStory.description} />
					</div>
				</div>
			</collapsible-card>
			<collapsible-card title="Related Records" style={{ margin: '20px 0' } as React.CSSProperties}>
				<div>
					<div
						style={{
							display: 'grid',
							gridTemplateColumns: `repeat(${isRally ? 6 : 5}, minmax(0, 1fr))`,
							gap: '12px'
						}}
					>
						<StatPill isSelected={selectedAdditionalTab === 'tasks'} onClick={() => handleTabChange('tasks')} title="Click to view tasks">
							<span
								style={{
									fontSize: '11px',
									color: 'var(--vscode-descriptionForeground)'
								}}
							>
								Tasks
							</span>
							<span
								style={{
									display: 'flex',
									alignItems: 'center',
									gap: '6px',
									fontSize: '18px',
									fontWeight: 500,
									color: 'var(--vscode-foreground)'
								}}
							>
								<TasksIcon />
								{userStory.tasksCount}
							</span>
						</StatPill>
						{isRally && (
							<StatPill isSelected={selectedAdditionalTab === 'tests'} onClick={() => handleTabChange('tests')} title="Click to view test cases">
								<span
									style={{
										fontSize: '11px',
										color: 'var(--vscode-descriptionForeground)'
									}}
								>
									Test cases
								</span>
								<span
									style={{
										display: 'flex',
										alignItems: 'center',
										gap: '6px',
										fontSize: '18px',
										fontWeight: 500,
										color: 'var(--vscode-foreground)'
									}}
								>
									<TestsIcon />
									{userStory.testCasesCount ?? 0}
								</span>
							</StatPill>
						)}
						<StatPill isSelected={selectedAdditionalTab === 'defects'} onClick={() => handleTabChange('defects')} title="Click to view defects">
							<span
								style={{
									fontSize: '11px',
									color: 'var(--vscode-descriptionForeground)'
								}}
							>
								Defects
							</span>
							<span
								style={{
									display: 'flex',
									alignItems: 'center',
									gap: '6px',
									fontSize: '18px',
									fontWeight: 500,
									color: 'var(--vscode-foreground)'
								}}
							>
								<DefectsIcon />
								{userStory.defectsCount}
							</span>
						</StatPill>
						<StatPill isSelected={selectedAdditionalTab === 'discussions'} onClick={() => handleTabChange('discussions')} title="Click to view discussions">
							<span
								style={{
									fontSize: '11px',
									color: 'var(--vscode-descriptionForeground)'
								}}
							>
								Discussions
							</span>
							<span
								style={{
									display: 'flex',
									alignItems: 'center',
									gap: '6px',
									fontSize: '18px',
									fontWeight: 500,
									color: 'var(--vscode-foreground)'
								}}
							>
								<DiscussionsIcon />
								{userStory.discussionCount}
							</span>
						</StatPill>
						<StatPill isSelected={selectedAdditionalTab === 'revisions'} onClick={() => handleTabChange('revisions')} title="Click to view revisions">
							<span
								style={{
									fontSize: '11px',
									color: 'var(--vscode-descriptionForeground)'
								}}
							>
								Revisions
							</span>
							<span
								style={{
									display: 'flex',
									alignItems: 'center',
									gap: '6px',
									fontSize: '18px',
									fontWeight: 500,
									color: 'var(--vscode-foreground)'
								}}
							>
								<RevisionsIcon />
								{revisionsCount !== null ? revisionsCount : '—'}
							</span>
						</StatPill>
						<StatPill isSelected={selectedAdditionalTab === 'attachments'} onClick={() => handleTabChange('attachments')} title="Click to view attachments">
							<span
								style={{
									fontSize: '11px',
									color: 'var(--vscode-descriptionForeground)'
								}}
							>
								Attachments
							</span>
							<span
								style={{
									display: 'flex',
									alignItems: 'center',
									gap: '6px',
									fontSize: '18px',
									fontWeight: 500,
									color: 'var(--vscode-foreground)'
								}}
							>
								<AttachmentIcon />
								{attachments !== null ? attachments.length : '—'}
							</span>
						</StatPill>
					</div>
					{selectedAdditionalTab === 'revisions' && (
						<div style={{ marginTop: '20px' }}>
							{revisionsLoading ? (
								<div
									style={{
										padding: '12px',
										textAlign: 'center',
										color: 'var(--vscode-descriptionForeground)'
									}}
								>
									Loading revisions...
								</div>
							) : revisions.length === 0 ? (
								<div
									style={{
										padding: '12px',
										textAlign: 'center',
										color: 'var(--vscode-descriptionForeground)'
									}}
								>
									No revisions found
								</div>
							) : (
								<div
									style={{
										display: 'flex',
										flexDirection: 'column',
										gap: '8px'
									}}
								>
									{revisionsCount !== null && revisions.length > 0 && revisionsCount > revisions.length && (
										<div
											style={{
												padding: '8px 12px',
												backgroundColor: 'color(srgb 0.2 0.5 0.8 / 0.12)',
												borderRadius: '3px',
												fontSize: '12px',
												color: 'var(--vscode-descriptionForeground)',
												borderLeft: '3px solid color(srgb 0.2 0.5 0.8 / 0.5)'
											}}
										>
											Showing latest {revisions.length} of {revisionsCount} revisions
										</div>
									)}
									{revisions.map(revision => (
										<div
											key={revision.revisionNumber}
											style={{
												padding: '12px',
												backgroundColor: 'color-mix(in srgb, var(--vscode-input-background) 60%, var(--vscode-panel-background))',
												border: '1px solid var(--vscode-input-border)',
												borderRadius: '3px',
												fontSize: '12px'
											}}
										>
											<div
												style={{
													display: 'flex',
													justifyContent: 'space-between',
													alignItems: 'center',
													marginBottom: '6px'
												}}
											>
												<div
													style={{
														fontWeight: '500',
														color: 'var(--vscode-foreground)'
													}}
												>
													Revision #{revision.revisionNumber}
												</div>
												<div
													style={{
														fontSize: '11px',
														color: 'var(--vscode-descriptionForeground)'
													}}
												>
													{new Date(revision.createdDate).toLocaleString('en-US')}
												</div>
											</div>
											<div
												style={{
													marginBottom: '6px',
													color: 'var(--vscode-descriptionForeground)'
												}}
											>
												By: <strong>{revision.author}</strong>
											</div>
											<RevisionDescription description={revision.description || ''} />
										</div>
									))}
								</div>
							)}
						</div>
					)}
					{selectedAdditionalTab === 'attachments' && (
						<div style={{ marginTop: '20px' }}>
							<AttachmentsList attachments={attachments} error={attachmentsError} />
						</div>
					)}
					{additionalTabContent?.[selectedAdditionalTab] && selectedAdditionalTab !== 'revisions' && selectedAdditionalTab !== 'attachments' && <div style={{ marginTop: '20px' }}>{additionalTabContent[selectedAdditionalTab]}</div>}
				</div>
			</collapsible-card>
			<collapsible-card ref={timelineCardRef} title="Timeline" style={{ margin: '20px 0' } as React.CSSProperties}>
				<RevisionTimeline revisions={revisions} loading={revisionsLoading} loaded={revisionsLoaded} totalCount={revisionsCount} creationDate={userStory.creationDate} currentState={userStory.scheduleState} currentBlocked={userStory.blocked} iterations={iterations} />
			</collapsible-card>
		</div>
	);
};

export default UserStoryForm;
