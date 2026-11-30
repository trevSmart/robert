import type { FC } from 'react';
import type { UserStoryFilters } from '../sections/portfolio/types';
import Select from './Select';
import { ProjectMarkerStack } from './ProjectChip';
import { iterationProjects } from '../../utils/iterationGroups';

interface SprintOption {
	objectId: string;
	name: string;
	project: string | null;
	projects?: string[];
	_ref: string;
}

interface UserStoryFiltersBarProps {
	filters: UserStoryFilters;
	/** Sprints of the projects in scope (the navigation bar's project selector already narrows them). */
	sprints: SprintOption[];
	onChange: (filters: UserStoryFilters) => void;
}

const labelStyle = {
	display: 'flex',
	alignItems: 'center',
	gap: '6px',
	fontSize: '12px',
	color: 'var(--vscode-descriptionForeground)'
} as const;

/**
 * Filters of All User Stories. There is no project filter: the project selector of the navigation
 * bar already scopes every view, so a second one here would only contradict it. With several
 * projects in scope, each sprint option shows the markers of its projects.
 */
const UserStoryFiltersBar: FC<UserStoryFiltersBarProps> = ({ filters, sprints, onChange }) => {
	const showProjects = new Set(sprints.flatMap(sprint => iterationProjects(sprint))).size > 1;

	return (
		<div
			style={{
				display: 'flex',
				alignItems: 'center',
				flexWrap: 'wrap',
				gap: '16px',
				marginBottom: '12px'
			}}
		>
			<label style={labelStyle}>
				Sprint
				<Select
					ariaLabel="Sprint"
					maxWidth="260px"
					value={filters.sprint}
					options={[
						{ value: '', label: 'All sprints' },
						...sprints.map(sprint => {
							const projects = iterationProjects(sprint);
							return { value: sprint._ref, label: sprint.name, title: projects.length ? `${sprint.name} (${projects.join(', ')})` : sprint.name, leading: showProjects && projects.length ? <ProjectMarkerStack projects={projects} size={8} /> : undefined };
						})
					]}
					onChange={sprint => onChange({ sprint })}
				/>
			</label>

			{filters.sprint && (
				<button
					type="button"
					onClick={() => onChange({ sprint: '' })}
					style={{
						padding: '3px 10px',
						borderRadius: '4px',
						border: '1px solid var(--vscode-dropdown-border)',
						backgroundColor: 'transparent',
						color: 'var(--vscode-foreground)',
						cursor: 'pointer',
						fontSize: '12px'
					}}
				>
					Clear filters
				</button>
			)}
		</div>
	);
};

export default UserStoryFiltersBar;
