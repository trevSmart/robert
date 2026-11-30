import type { CSSProperties, FC } from 'react';
import Avatar from '../../common/Avatar';
import type { TeamMember } from '../TeamSection';
import { progressColor, type SprintHoursPoint } from './teamShared';
import type { TeamMemberExtras } from './useTeamMemberExtras';

interface TeamMemberCardProps {
	member: TeamMember;
	/** Whether the member has stories or hours in the selected sprint. */
	active: boolean;
	sprintName: string;
	extras: TeamMemberExtras | undefined;
	onClick: (member: TeamMember) => void;
}

const sectionLabel: CSSProperties = {
	fontSize: '10px',
	fontWeight: 500,
	color: 'var(--vscode-descriptionForeground)',
	textTransform: 'uppercase',
	letterSpacing: '0.5px'
};

const mutedText: CSSProperties = {
	fontSize: '12px',
	color: 'var(--vscode-descriptionForeground)'
};

const ellipsis: CSSProperties = {
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	whiteSpace: 'nowrap'
};

/** "Sprint 93" → "93", so six labels fit under the bars; other names are kept (and cut by CSS). */
function shortSprintLabel(name: string): string {
	const match = (name || '').trim().match(/(\d+)\s*$/);
	return match ? match[1] : (name || '').trim();
}

/** The member's own assigned hours in each of the last sprints, scaled to their busiest sprint. */
const MiniHoursHistory: FC<{ history: SprintHoursPoint[] }> = ({ history }) => {
	const maxHours = Math.max(1, ...history.map(point => point.totalHours));
	const barArea = 44;
	const barColor = 'var(--vscode-charts-blue, #3794ff)';

	return (
		<div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
			{history.map(point => {
				const height = point.totalHours > 0 ? Math.max(3, Math.round((point.totalHours / maxHours) * barArea)) : 2;
				return (
					<div key={point.iterationName} title={`${point.iterationName}: ${point.totalHours}h assigned (${point.completedHours}h done) of ${point.sprintTotalHours}h sprint total`} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
						<span style={{ fontSize: '9px', fontWeight: 600, color: point.totalHours > 0 ? barColor : 'var(--vscode-descriptionForeground)', marginBottom: '3px' }}>{point.totalHours}h</span>
						<div style={{ width: '100%', maxWidth: '22px', height: `${barArea}px`, display: 'flex', alignItems: 'flex-end' }}>
							<div
								style={{
									width: '100%',
									height: `${height}px`,
									backgroundColor: point.totalHours > 0 ? barColor : 'var(--vscode-panel-border)',
									borderRadius: '3px 3px 0 0',
									transition: 'height 0.6s ease'
								}}
							/>
						</div>
						<span style={{ ...ellipsis, width: '100%', textAlign: 'center', fontSize: '9px', color: 'var(--vscode-descriptionForeground)', marginTop: '4px', paddingTop: '3px', borderTop: '1px solid var(--vscode-panel-border)' }}>{shortSprintLabel(point.iterationName)}</span>
					</div>
				);
			})}
		</div>
	);
};

const Spinner: FC = () => (
	<div
		style={{
			border: '2px solid var(--vscode-panel-border)',
			borderTop: '2px solid var(--vscode-progressBar-background)',
			borderRadius: '50%',
			width: '12px',
			height: '12px',
			animation: 'spin 1s linear infinite',
			flexShrink: 0
		}}
	/>
);

/**
 * A larger card for the detailed layout of the Team view: a simplified version of the member
 * detail screen (identity, progress in the selected sprint and hours over the last sprints).
 */
const TeamMemberCard: FC<TeamMemberCardProps> = ({ member, active, sprintName, extras, onClick }) => {
	const { completedHours, totalHours, percentage } = member.progress;
	const userStoriesCount = member.progress.userStoriesCount ?? 0;
	const color = progressColor(percentage);
	const info = extras?.info;
	const history = extras?.history;
	const userName = info?.userName ?? member.userName ?? null;
	const emailAddress = info?.emailAddress ?? member.emailAddress ?? null;

	return (
		<div
			role="button"
			tabIndex={0}
			aria-label={`${member.name}: open details`}
			onClick={() => onClick(member)}
			onKeyDown={event => {
				if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
					event.preventDefault();
					onClick(member);
				}
			}}
			style={{
				backgroundColor: 'var(--vscode-editor-background)',
				border: '1px solid var(--vscode-panel-border)',
				borderRadius: '8px',
				padding: '14px 16px',
				display: 'flex',
				flexDirection: 'column',
				gap: '12px',
				cursor: 'pointer',
				transition: 'box-shadow 0.2s ease',
				minWidth: 0
			}}
			onMouseEnter={e => {
				e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.1)';
			}}
			onMouseLeave={e => {
				e.currentTarget.style.boxShadow = 'none';
			}}
		>
			{/* Identity */}
			<div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
				{active ? <Avatar name={member.name} size={44} showRing={true} ringProgress={percentage} ringColor={color} /> : <Avatar name={member.name} size={40} />}
				<div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: 1 }}>
					<span style={{ ...ellipsis, fontSize: '14px', fontWeight: 500, color: 'var(--vscode-foreground)' }} title={member.name}>
						{member.name}
					</span>
					{info === undefined && !userName && !emailAddress ? (
						<span style={{ ...mutedText, fontSize: '11px' }}>Loading…</span>
					) : (
						<>
							{userName && (
								<span style={{ ...ellipsis, fontSize: '11px', color: 'var(--vscode-descriptionForeground)', fontFamily: 'var(--vscode-editor-font-family, monospace)' }} title={userName}>
									{userName}
								</span>
							)}
							{emailAddress && (
								<a href={`mailto:${emailAddress}`} onClick={event => event.stopPropagation()} style={{ ...ellipsis, fontSize: '11px', color: 'var(--vscode-textLink-foreground)', textDecoration: 'none' }} title={emailAddress}>
									{emailAddress}
								</a>
							)}
							{!userName && !emailAddress && <span style={{ ...mutedText, fontSize: '11px' }}>—</span>}
						</>
					)}
				</div>
			</div>

			{/* Selected sprint */}
			<div style={{ borderTop: '1px solid var(--vscode-panel-border)', paddingTop: '12px' }}>
				{active ? (
					<>
						<div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
							<span style={{ fontSize: '22px', fontWeight: 600, color, lineHeight: 1 }}>{percentage}%</span>
							<span style={{ ...mutedText, textAlign: 'right' }}>
								<strong style={{ color: 'var(--vscode-foreground)', fontWeight: 600 }}>{completedHours}h</strong> / {totalHours}h · {userStoriesCount} {userStoriesCount === 1 ? 'story' : 'stories'}
							</span>
						</div>
						<div
							role="progressbar"
							aria-label={`${member.name}: hours completed in ${sprintName}`}
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={percentage}
							style={{ marginTop: '8px', height: '6px', borderRadius: '3px', backgroundColor: 'var(--vscode-panel-border)', overflow: 'hidden' }}
						>
							<div style={{ height: '100%', width: `${Math.min(100, Math.max(0, percentage))}%`, backgroundColor: color, borderRadius: '3px', transition: 'width 0.6s ease' }} />
						</div>
					</>
				) : (
					<span style={mutedText}>No activity in {sprintName}</span>
				)}
			</div>

			{/* Last sprints */}
			<div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
				<span style={sectionLabel}>Hours · last {history && history.length > 0 ? history.length : 6} sprints</span>
				{history === undefined ? (
					<div style={{ display: 'flex', alignItems: 'center', gap: '6px', height: '68px', ...mutedText, fontSize: '11px' }}>
						<Spinner />
						Loading…
					</div>
				) : history.length > 0 ? (
					<MiniHoursHistory history={history} />
				) : (
					<span style={{ ...mutedText, fontSize: '11px' }}>No history available</span>
				)}
			</div>
		</div>
	);
};

export default TeamMemberCard;
