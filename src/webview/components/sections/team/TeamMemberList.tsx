import type { CSSProperties, FC } from 'react';
import Avatar from '../../common/Avatar';
import type { TeamMember } from '../TeamSection';
import { progressColor } from './teamShared';

interface TeamMemberListProps {
	members: TeamMember[];
	/** Whether these members have stories or hours in the selected sprint (rows with a progress bar). */
	active: boolean;
	sprintName: string;
	onClick: (member: TeamMember) => void;
}

const ellipsis: CSSProperties = {
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	whiteSpace: 'nowrap'
};

const mutedText: CSSProperties = {
	fontSize: '11px',
	color: 'var(--vscode-descriptionForeground)'
};

/** One member per row: avatar and name, then a progress bar with the hours and the percentage. */
const TeamMemberList: FC<TeamMemberListProps> = ({ members, active, sprintName, onClick }) => (
	<div
		role="list"
		style={{
			backgroundColor: 'var(--vscode-editor-background)',
			border: '1px solid var(--vscode-panel-border)',
			borderRadius: '8px',
			overflow: 'hidden'
		}}
	>
		{members.map((member, index) => {
			const { completedHours, totalHours, percentage } = member.progress;
			const userStoriesCount = member.progress.userStoriesCount ?? 0;
			const color = progressColor(percentage);
			return (
				<div
					key={member.name}
					role="listitem"
					tabIndex={0}
					aria-label={active ? `${member.name}: ${percentage}% complete, ${completedHours}h of ${totalHours}h. Open details` : `${member.name}: no activity in ${sprintName}. Open details`}
					onClick={() => onClick(member)}
					onKeyDown={event => {
						if (event.key === 'Enter' || event.key === ' ') {
							event.preventDefault();
							onClick(member);
						}
					}}
					style={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						columnGap: '12px',
						rowGap: '6px',
						padding: '8px 14px',
						borderTop: index > 0 ? '1px solid var(--vscode-panel-border)' : 'none',
						cursor: 'pointer'
					}}
					onMouseEnter={e => {
						e.currentTarget.style.backgroundColor = 'var(--vscode-list-hoverBackground)';
					}}
					onMouseLeave={e => {
						e.currentTarget.style.backgroundColor = 'transparent';
					}}
				>
					{/* Identity */}
					<div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 180px', minWidth: 0 }}>
						<Avatar name={member.name} size={28} />
						<div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
							<span style={{ ...ellipsis, fontSize: '13px', color: 'var(--vscode-foreground)' }} title={member.name}>
								{member.name}
							</span>
							<span style={mutedText}>{active ? `${userStoriesCount} ${userStoriesCount === 1 ? 'story' : 'stories'}` : `No activity in ${sprintName}`}</span>
						</div>
					</div>

					{/* Progress */}
					{active && (
						<div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '2 1 200px', minWidth: 0 }}>
							<div
								role="progressbar"
								aria-label={`${member.name}: hours completed in ${sprintName}`}
								aria-valuemin={0}
								aria-valuemax={100}
								aria-valuenow={percentage}
								style={{ flex: 1, minWidth: '60px', height: '6px', borderRadius: '3px', backgroundColor: 'var(--vscode-panel-border)', overflow: 'hidden' }}
							>
								<div style={{ height: '100%', width: `${Math.min(100, Math.max(0, percentage))}%`, backgroundColor: color, borderRadius: '3px', transition: 'width 0.6s ease' }} />
							</div>
							<span style={{ ...mutedText, minWidth: '72px', textAlign: 'right', whiteSpace: 'nowrap' }}>
								{completedHours}h / {totalHours}h
							</span>
							<span style={{ minWidth: '38px', textAlign: 'right', fontSize: '13px', fontWeight: 600, color }}>{percentage}%</span>
						</div>
					)}
				</div>
			);
		})}
	</div>
);

export default TeamMemberList;
