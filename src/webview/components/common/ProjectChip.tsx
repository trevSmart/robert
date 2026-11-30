import { useSyncExternalStore, type CSSProperties, type FC, type ReactElement } from 'react';
import { getProjectColors, getProjectColorsVersion, subscribeProjectColors } from '../../utils/projectColors';
import { iterationProjects, type ProjectGroupable } from '../../utils/iterationGroups';

/** Re-renders when the host sends a new palette assignment or a custom colour. */
function useProjectColorRevision(): void {
	useSyncExternalStore(subscribeProjectColors, getProjectColorsVersion, getProjectColorsVersion);
}

/**
 * Visual language of projects. A project is always shown by its marker: a small rounded square
 * in the project's colour (circles are people, icons are record types). The same marker heads
 * the project chip wherever a project is mentioned and the project selector of the navigation
 * bar, so the colour picked there is the colour found on every record of that project.
 */

interface ProjectMarkerProps {
	project: string;
	/** Side in px: 8 in chips, 10 in the selector. */
	size?: number;
}

export const ProjectMarker: FC<ProjectMarkerProps> = ({ project, size = 8 }) => {
	useProjectColorRevision();
	return (
		<span
			aria-hidden
			style={{
				display: 'inline-block',
				width: `${size}px`,
				height: `${size}px`,
				borderRadius: size >= 10 ? '3px' : '2px',
				backgroundColor: getProjectColors(project).marker,
				flexShrink: 0
			}}
		/>
	);
};

interface ProjectMarkerStackProps {
	projects: string[];
	size?: number;
	/** Markers shown before the rest collapse; "All projects" shows up to four. */
	max?: number;
}

/** Overlapping markers standing for several projects at once ("All projects"). */
export const ProjectMarkerStack: FC<ProjectMarkerStackProps> = ({ projects, size = 10, max = 4 }) => {
	useProjectColorRevision();
	const shown = projects.slice(0, max);
	return (
		<span aria-hidden style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
			{shown.map((project, index) => (
				<span
					key={project}
					style={{
						display: 'inline-block',
						width: `${size}px`,
						height: `${size}px`,
						borderRadius: '3px',
						backgroundColor: getProjectColors(project).marker,
						// The ring in the page colour separates overlapping markers in both themes.
						boxShadow: '0 0 0 1.5px var(--vscode-editor-background)',
						marginLeft: index === 0 ? 0 : `-${Math.round(size * 0.35)}px`,
						position: 'relative',
						zIndex: shown.length - index
					}}
				/>
			))}
		</span>
	);
};

/**
 * Leading marker of a sprint in a sprint selector: the marker of its project (a stack when a Jira
 * sprint is shared by several). Undefined when `show` is off (one project in view, see
 * `iterationsSpanSeveralProjects`) or the sprint has no project, so the option stays as it was.
 */
export function sprintProjectMarkers(iteration: ProjectGroupable | null | undefined, show: boolean): ReactElement | undefined {
	if (!show || !iteration) return undefined;
	const projects = iterationProjects(iteration);
	return projects.length ? <ProjectMarkerStack projects={projects} size={8} /> : undefined;
}

/** Tooltip of a sprint option: the name, plus its projects when they are marked. */
export function sprintOptionTitle(label: string, iteration: ProjectGroupable | null | undefined, show: boolean): string {
	const projects = show && iteration ? iterationProjects(iteration) : [];
	return projects.length ? `${label} (${projects.join(', ')})` : label;
}

interface ProjectChipProps {
	project: string;
	/** `sm` (default) inside rows and headers, `md` where the project is the subject. */
	size?: 'sm' | 'md';
	style?: CSSProperties;
}

/** A project mentioned in the UI: marker + key on a tint of the project colour. */
const ProjectChip: FC<ProjectChipProps> = ({ project, size = 'sm', style }) => {
	useProjectColorRevision();
	const colors = getProjectColors(project);
	const md = size === 'md';
	return (
		<span
			title={`Project ${project}`}
			style={{
				display: 'inline-flex',
				alignItems: 'center',
				gap: md ? '6px' : '5px',
				maxWidth: '180px',
				padding: md ? '2px 8px 2px 7px' : '1px 6px 1px 5px',
				fontSize: md ? '12px' : '11px',
				fontWeight: 500,
				letterSpacing: '0.2px',
				lineHeight: md ? '16px' : '14px',
				borderRadius: '4px',
				color: 'var(--vscode-foreground)',
				backgroundColor: colors.background,
				border: `1px solid ${colors.border}`,
				flexShrink: 0,
				whiteSpace: 'nowrap',
				...style
			}}
		>
			<ProjectMarker project={project} size={md ? 8 : 7} />
			<span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{project}</span>
		</span>
	);
};

/**
 * Several projects in one place (a sprint shared by projects, a table cell): one chip each,
 * on one line; an em dash when there is none. The container clips what doesn't fit.
 */
export const ProjectChips: FC<{ projects: Array<string | null | undefined>; style?: CSSProperties }> = ({ projects, style }) => {
	const list = [...new Set(projects.filter((project): project is string => Boolean(project)))];
	if (!list.length) return <span style={{ color: 'var(--vscode-descriptionForeground)' }}>—</span>;
	return (
		<span title={list.length > 1 ? `Projects: ${list.join(', ')}` : undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', maxWidth: '100%', minWidth: 0, overflow: 'hidden', verticalAlign: 'middle', ...style }}>
			{list.map(project => (
				<ProjectChip key={project} project={project} style={{ maxWidth: '100%', minWidth: 0, flexShrink: 1 }} />
			))}
		</span>
	);
};

export default ProjectChip;
