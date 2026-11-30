import React, { useMemo, useState } from 'react';
import Select, { type SelectOption } from './Select';
import { ProjectMarker, ProjectMarkerStack } from './ProjectChip';
import { getProjectColors, setProjectColorAssignments, setProjectColorOverrides } from '../../utils/projectColors';
import ProjectCustomizeDialog from './ProjectCustomizeDialog';

/** Configured projects (comma-separated project setting) and the selected one; null = all. */
export interface ProjectScope {
	projects: string[];
	active: string | null;
	/** Palette index of each configured project, assigned and persisted by the host. */
	colors?: Record<string, number>;
	/** Hex colour the user picked. Missing projects keep the palette colour. */
	customColors?: Record<string, string>;
}

/** Reads a `projectScopeChanged` / preload payload and registers its colours for the markers. */
export function readProjectScope(message: { projects?: unknown; active?: unknown; colors?: unknown; customColors?: unknown }): ProjectScope {
	const scope: ProjectScope = {
		projects: Array.isArray(message.projects) ? message.projects : [],
		active: (message.active ?? null) as string | null,
		colors: (message.colors ?? undefined) as ProjectScope['colors'],
		customColors: (message.customColors ?? undefined) as ProjectScope['customColors']
	};
	setProjectColorAssignments(scope.colors);
	setProjectColorOverrides(scope.customColors);
	return scope;
}

export const EMPTY_PROJECT_SCOPE: ProjectScope = { projects: [], active: null };

/** Option value for "all configured projects" (project keys/names never start with a NUL). */
const ALL_PROJECTS = '\u0000all';

interface ProjectScopeSelectorProps {
	scope: ProjectScope;
	onChange: (project: string | null) => void;
}

/**
 * Project selector of the navigation bar. Shown only when several projects are configured:
 * "All projects" aggregates them, or one project narrows every view to it.
 *
 * It speaks the project visual language (see ProjectChip): the selected project's marker and a
 * tint of its colour fill the trigger, so the scope of every view is visible at a glance and
 * matches the chips on the records below. "All projects" stacks the markers of all of them.
 */
function CustomizeIcon() {
	return (
		<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
			<path d="M6.6 1.2l2.2 2.2-5.2 5.2H1.4V6.4z" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
			<path d="M1.2 8.8h7.6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
		</svg>
	);
}

const ProjectScopeSelector: React.FC<ProjectScopeSelectorProps> = ({ scope, onChange }) => {
	const [customizing, setCustomizing] = useState(false);
	const options = useMemo<SelectOption[]>(
		() => [
			{
				value: ALL_PROJECTS,
				label: 'All projects',
				title: `All projects (${scope.projects.join(', ')})`,
				leading: <ProjectMarkerStack projects={scope.projects} />
			},
			...scope.projects.map(project => ({ value: project, label: project, title: `Project: ${project}`, leading: <ProjectMarker project={project} size={10} /> }))
		],
		// The markers read the colour registry, not `scope.colors`; listing it makes a new
		// assignment from the host repaint them.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[scope.projects, scope.colors, scope.customColors]
	);

	if (scope.projects.length < 2) {
		return null;
	}

	const active = scope.active;
	const colors = active ? getProjectColors(active) : null;

	return (
		<div style={{ display: 'flex', alignItems: 'center', flex: '0 0 auto', padding: '0 8px', minWidth: 0 }}>
			<Select
				value={active ?? ALL_PROJECTS}
				options={options}
				onChange={value => onChange(value === ALL_PROJECTS ? null : value)}
				action={{ label: 'Customize...', title: 'Reorder projects and choose their colours', leading: <CustomizeIcon /> }}
				onAction={() => setCustomizing(true)}
				ariaLabel="Project"
				maxWidth="180px"
				triggerStyle={open => ({
					height: '26px',
					boxSizing: 'border-box',
					padding: '0 28px 0 9px',
					gap: '7px',
					fontSize: '12.4px',
					fontWeight: 600,
					borderRadius: '6px',
					color: 'var(--vscode-foreground)',
					backgroundColor: colors ? colors.strongBackground : 'var(--vscode-input-background)',
					borderColor: open ? 'var(--vscode-focusBorder)' : colors ? colors.strongBorder : 'var(--vscode-dropdown-border)'
				})}
			/>
			{customizing && <ProjectCustomizeDialog scope={scope} onClose={() => setCustomizing(false)} />}
		</div>
	);
};

export default ProjectScopeSelector;
