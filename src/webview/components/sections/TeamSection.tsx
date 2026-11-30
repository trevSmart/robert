import { FC, useState } from 'react';
import type { SegmentOption } from '../common/SegmentedControl';
import Avatar from '../common/Avatar';
import SegmentedControl from '../common/SegmentedControl';
import Select from '../common/Select';
import { sprintOptionTitle, sprintProjectMarkers } from '../common/ProjectChip';
import { iterationsSpanSeveralProjects } from '../../utils/iterationGroups';
import { teamSprintChoices } from '../../utils/teamSprintChoices';
import TeamMemberCard from './team/TeamMemberCard';
import TeamMemberList from './team/TeamMemberList';
import TeamMemberDetail from './team/TeamMemberDetail';
import { isTeamViewMode, progressColor, type TeamViewMode } from './team/teamShared';
import { CompactGridIcon, DetailedCardsIcon, ListIcon } from './team/TeamViewIcons';
import { useTeamMemberExtras } from './team/useTeamMemberExtras';

export interface TeamMember {
	name: string;
	emailAddress?: string;
	userName?: string;
	progress: {
		completedHours: number;
		totalHours: number;
		percentage: number;
		source: string;
		userStoriesCount?: number;
	};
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

export interface TeamSectionProps {
	teamMembers: TeamMember[];
	teamMembersLoading: boolean;
	teamMembersError: string | null;
	selectedTeamIteration: string;
	onTeamIterationChange: (value: string) => void;
	iterations: Iteration[];
	/** The current sprint, shown as the selector's first option. */
	currentIteration: Iteration | null;
	otherMembersLoading: boolean;
}

const VIEW_MODE_OPTIONS: SegmentOption[] = [
	{ value: 'compact', label: '', iconElement: <CompactGridIcon />, title: 'Compact grid' },
	{ value: 'detailed', label: '', iconElement: <DetailedCardsIcon />, title: 'Detailed cards' },
	{ value: 'list', label: '', iconElement: <ListIcon />, title: 'List' }
];

const TeamSection: FC<TeamSectionProps> = ({ teamMembers, teamMembersLoading, teamMembersError, selectedTeamIteration, onTeamIterationChange, iterations, currentIteration, otherMembersLoading }) => {
	const currentIterationName = currentIteration?.name ?? null;
	// With several projects there are several current sprints (one per project, or overlapping
	// Jira sprints): all of them are offered as current. The default one keeps the 'current' value
	// (the host resolves it the same way); the others are picked by id. Past sprints follow.
	const { current: currentIterations, past: pastIterations } = teamSprintChoices(iterations, currentIteration);
	const otherCurrentIterations = currentIterations.filter(it => it.objectId !== currentIteration?.objectId);

	// With several projects in view, each sprint carries its project's marker: names alone don't
	// say whose sprint it is.
	const showProjects = iterationsSpanSeveralProjects([...currentIterations, ...pastIterations]);
	const sprintOption = (it: Iteration, value: string, label: string) => ({ value, label, title: sprintOptionTitle(label, it, showProjects), leading: sprintProjectMarkers(it, showProjects) });
	const currentLabel = `${currentIterationName || 'Current Sprint'} (current)`;
	const sprintOptions = [
		currentIteration ? sprintOption(currentIteration, 'current', currentLabel) : { value: 'current', label: currentLabel },
		...otherCurrentIterations.map(it => sprintOption(it, it.objectId, `${it.name} (current)`)),
		...pastIterations.map(it => sprintOption(it, it.objectId, it.name))
	];

	// State for team member detail view
	const [selectedTeamMember, setSelectedTeamMember] = useState<TeamMember | null>(null);
	// Layout of the members. Not persisted: entering the Team view always shows the compact grid
	// (the state lives here, so it is kept while opening a member's detail and coming back).
	const [viewMode, setViewMode] = useState<TeamViewMode>('compact');

	const handleMemberClick = (member: TeamMember) => {
		setSelectedTeamMember(member);
	};

	const handleBackToTeam = () => {
		setSelectedTeamMember(null);
	};

	// Resolve the name of the currently selected sprint for the header
	const selectedSprintName = selectedTeamIteration === 'current' ? currentIterationName || 'Current Sprint' : iterations.find(it => it.objectId === selectedTeamIteration)?.name || currentIterationName || 'Current Sprint';

	// Split members into active and inactive
	const activeMembers = teamMembers.filter(m => {
		const hasStories = (m.progress as any).userStoriesCount > 0;
		const hasHours = m.progress.totalHours > 0;
		return hasStories || hasHours;
	});
	const inactiveMembers = teamMembers.filter(m => {
		const hasStories = (m.progress as any).userStoriesCount > 0;
		const hasHours = m.progress.totalHours > 0;
		return !hasStories && !hasHours;
	});

	// Identity and hours history for the detailed cards, loaded only in that layout.
	const extras = useTeamMemberExtras(
		[...activeMembers, ...inactiveMembers].map(m => m.name),
		viewMode === 'detailed' && !teamMembersLoading && !selectedTeamMember
	);
	const detailed = viewMode === 'detailed';
	const gridStyle = {
		display: 'grid',
		gridTemplateColumns: detailed ? 'repeat(auto-fill, minmax(280px, 1fr))' : 'repeat(auto-fill, minmax(140px, 1fr))',
		gap: '12px'
	};

	// Show detail view if a team member is selected
	if (selectedTeamMember) {
		return <TeamMemberDetail member={selectedTeamMember} onBack={handleBackToTeam} />;
	}

	return (
		<div style={{ padding: '20px' }}>
			{/* Team Header */}
			<div style={{ marginBottom: '30px', textAlign: 'center' }}>
				<h2
					style={{
						margin: '0 0 8px 0',
						color: 'var(--vscode-foreground)',
						fontSize: '24px',
						fontWeight: '500'
					}}
				>
					Team Dashboard
				</h2>
				<p
					style={{
						margin: 0,
						color: 'var(--vscode-descriptionForeground)',
						fontSize: '14px'
					}}
				>
					Monitor team activity, collaboration, and project progress
				</p>
			</div>

			{/* Loading Spinner */}
			{teamMembersLoading && (
				<div
					style={{
						display: 'flex',
						flexDirection: 'column',
						alignItems: 'center',
						justifyContent: 'center',
						minHeight: '200px',
						gap: '10px'
					}}
				>
					<div
						style={{
							border: '2px solid var(--vscode-panel-border)',
							borderTop: '2px solid var(--vscode-progressBar-background)',
							borderRadius: '50%',
							width: '24px',
							height: '24px',
							animation: 'spin 1s linear infinite'
						}}
					/>
					<p style={{ color: 'var(--vscode-descriptionForeground)' }}>Loading team data...</p>
				</div>
			)}

			{/* Team Content - only show when not loading */}
			{!teamMembersLoading && (
				<>
					<div style={{ marginBottom: '20px' }}>
						<div
							style={{
								display: 'flex',
								justifyContent: 'space-between',
								alignItems: 'center',
								flexWrap: 'wrap',
								gap: '8px',
								marginBottom: '16px'
							}}
						>
							<h3
								style={{
									margin: 0,
									color: 'var(--vscode-foreground)',
									fontSize: '18px',
									fontWeight: '500'
								}}
							>
								Team Members
							</h3>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
								<SegmentedControl
									compact
									ariaLabel="Team layout"
									options={VIEW_MODE_OPTIONS}
									value={viewMode}
									onChange={value => {
										if (isTeamViewMode(value)) setViewMode(value);
									}}
								/>
								<Select ariaLabel="Sprint" value={selectedTeamIteration} options={sprintOptions} onChange={onTeamIterationChange} />
							</div>
						</div>

						{teamMembersError && (
							<div
								style={{
									padding: '20px',
									textAlign: 'center',
									color: 'var(--vscode-errorForeground)'
								}}
							>
								{teamMembersError}
							</div>
						)}

						{!teamMembersError && teamMembers.length === 0 && (
							<div
								style={{
									padding: '20px',
									textAlign: 'center',
									color: 'var(--vscode-descriptionForeground)'
								}}
							>
								No team members found in the last 6 sprints
							</div>
						)}

						{!teamMembersError && teamMembers.length > 0 && (
							<div
								style={{
									display: 'flex',
									flexDirection: 'column',
									gap: '20px'
								}}
							>
								{/* Active Members Section */}
								{activeMembers.length > 0 && (
									<div>
										<h4
											style={{
												margin: '0 0 12px 0',
												color: 'var(--vscode-foreground)',
												fontSize: '13px',
												fontWeight: '500',
												textTransform: 'uppercase',
												letterSpacing: '0.5px',
												opacity: 0.7,
												textAlign: 'center'
											}}
										>
											Collaborating in {selectedSprintName}
										</h4>
										{viewMode === 'list' ? (
											<TeamMemberList members={activeMembers} active={true} sprintName={selectedSprintName} onClick={handleMemberClick} />
										) : (
											<div style={gridStyle}>
												{activeMembers.map(member => {
													if (detailed) {
														return <TeamMemberCard key={member.name} member={member} active={true} sprintName={selectedSprintName} extras={extras[member.name]} onClick={handleMemberClick} />;
													}
													const percentage = member.progress.percentage;

													return (
														<div
															key={member.name}
															onClick={() => handleMemberClick(member)}
															style={{
																backgroundColor: 'var(--vscode-editor-background)',
																border: '1px solid var(--vscode-panel-border)',
																borderRadius: '8px',
																padding: '12px',
																display: 'flex',
																flexDirection: 'column',
																alignItems: 'center',
																textAlign: 'center',
																cursor: 'pointer',
																transition: 'box-shadow 0.2s ease'
															}}
															onMouseEnter={e => {
																e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.1)';
															}}
															onMouseLeave={e => {
																e.currentTarget.style.boxShadow = 'none';
															}}
														>
															{/* Avatar with Progress Ring */}
															<Avatar name={member.name} size={40} showRing={true} ringProgress={percentage} ringColor={progressColor(percentage)} />

															{/* Member Info */}
															<div style={{ width: '100%', minWidth: 0 }}>
																<div
																	style={{
																		marginBottom: '6px',
																		marginTop: '8px'
																	}}
																>
																	<h4
																		style={{
																			margin: '0 0 2px 0',
																			color: 'var(--vscode-foreground)',
																			fontSize: '13px',
																			fontWeight: '300',
																			overflow: 'hidden',
																			textOverflow: 'ellipsis',
																			whiteSpace: 'nowrap'
																		}}
																	>
																		{member.name}
																	</h4>
																	<div
																		style={{
																			fontSize: '12px',
																			color: 'var(--vscode-descriptionForeground)',
																			marginTop: '4px'
																		}}
																	>
																		{percentage}% complete
																	</div>
																	<div
																		style={{
																			fontSize: '10px',
																			color: 'var(--vscode-descriptionForeground)',
																			marginTop: '2px'
																		}}
																	>
																		{member.progress.completedHours}h / {member.progress.totalHours}h
																	</div>
																</div>
															</div>
														</div>
													);
												})}
											</div>
										)}
									</div>
								)}

								{/* Inactive Members Section */}
								{(inactiveMembers.length > 0 || otherMembersLoading) && (
									<div>
										<h4
											style={{
												margin: '0 0 12px 0',
												color: 'var(--vscode-foreground)',
												fontSize: '13px',
												fontWeight: '500',
												textTransform: 'uppercase',
												letterSpacing: '0.5px',
												opacity: 0.7,
												textAlign: 'center'
											}}
										>
											Other Team Members
										</h4>
										{inactiveMembers.length === 0 && otherMembersLoading ? (
											<div
												style={{
													display: 'flex',
													alignItems: 'center',
													gap: '8px',
													padding: '8px 0',
													color: 'var(--vscode-descriptionForeground)'
												}}
											>
												<div
													style={{
														border: '2px solid var(--vscode-panel-border)',
														borderTop: '2px solid var(--vscode-progressBar-background)',
														borderRadius: '50%',
														width: '14px',
														height: '14px',
														animation: 'spin 1s linear infinite'
													}}
												/>
												<span style={{ fontSize: '12px' }}>Loading other team members…</span>
											</div>
										) : viewMode === 'list' ? (
											<TeamMemberList members={inactiveMembers} active={false} sprintName={selectedSprintName} onClick={handleMemberClick} />
										) : (
											<div style={gridStyle}>
												{inactiveMembers.map(member => {
													if (detailed) {
														return <TeamMemberCard key={member.name} member={member} active={false} sprintName={selectedSprintName} extras={extras[member.name]} onClick={handleMemberClick} />;
													}
													return (
														<div
															key={member.name}
															onClick={() => handleMemberClick(member)}
															style={{
																backgroundColor: 'var(--vscode-editor-background)',
																border: '1px solid var(--vscode-panel-border)',
																borderRadius: '8px',
																padding: '12px',
																display: 'flex',
																flexDirection: 'column',
																alignItems: 'center',
																textAlign: 'center',
																cursor: 'pointer',
																transition: 'box-shadow 0.2s ease'
															}}
															onMouseEnter={e => {
																e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.1)';
															}}
															onMouseLeave={e => {
																e.currentTarget.style.boxShadow = 'none';
															}}
														>
															{/* Avatar without Progress Ring */}
															<Avatar name={member.name} size={36} />

															{/* Member Info */}
															<div style={{ width: '100%', minWidth: 0 }}>
																<div
																	style={{
																		marginBottom: '6px',
																		marginTop: '8px'
																	}}
																>
																	<h4
																		style={{
																			margin: '0',
																			color: 'var(--vscode-foreground)',
																			fontSize: '12px',
																			fontWeight: '300',
																			overflow: 'hidden',
																			textOverflow: 'ellipsis',
																			whiteSpace: 'nowrap'
																		}}
																	>
																		{member.name}
																	</h4>
																</div>
															</div>
														</div>
													);
												})}
											</div>
										)}
									</div>
								)}
							</div>
						)}
					</div>
				</>
			)}
		</div>
	);
};

export default TeamSection;
