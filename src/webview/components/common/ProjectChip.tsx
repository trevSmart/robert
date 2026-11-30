import type { CSSProperties, FC } from 'react';
import { getProjectColors } from '../../utils/projectColors';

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

export const ProjectMarker: FC<ProjectMarkerProps> = ({ project, size = 8 }) => (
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

interface ProjectMarkerStackProps {
	projects: string[];
	size?: number;
	/** Markers shown before the rest collapse; "All projects" shows up to four. */
	max?: number;
}

/** Overlapping markers standing for several projects at once ("All projects"). */
export const ProjectMarkerStack: FC<ProjectMarkerStackProps> = ({ projects, size = 10, max = 4 }) => {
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

interface ProjectChipProps {
	project: string;
	/** `sm` (default) inside rows and headers, `md` where the project is the subject. */
	size?: 'sm' | 'md';
	style?: CSSProperties;
}

/** A project mentioned in the UI: marker + key on a tint of the project colour. */
const ProjectChip: FC<ProjectChipProps> = ({ project, size = 'sm', style }) => {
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

export default ProjectChip;
