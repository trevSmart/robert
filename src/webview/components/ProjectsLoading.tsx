import type { FC } from 'react';
import styled from 'styled-components';
import { loadProgressRatio, projectLoadCopy, type ProjectLoadNotice } from '../utils/projectLoadNotice';

interface ProjectsLoadingProps {
	notice: ProjectLoadNotice;
}

const Stage = styled.section`
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	min-height: 100%;
	padding: 40px 24px 56px;
	box-sizing: border-box;
`;

const Column = styled.div`
	width: min(560px, 100%);
	text-align: center;
`;

const Title = styled.h1`
	margin: 0;
	font-size: 20px;
	font-weight: 500;
	line-height: 1.3;
	color: var(--vscode-foreground);
`;

const Body = styled.p`
	margin: 8px auto 0;
	max-width: 46ch;
	font-size: 13px;
	font-weight: 400;
	line-height: 1.45;
	color: var(--vscode-descriptionForeground);
`;

const Track = styled.div`
	width: min(280px, 70%);
	height: 4px;
	margin: 18px auto 0;
	overflow: hidden;
	border-radius: 2px;
	background: var(--vscode-panel-border);
`;

const Bar = styled.div<{ $ratio: number }>`
	width: ${props => `${props.$ratio * 100}%`};
	height: 100%;
	border-radius: inherit;
	background: var(--vscode-progressBar-background);
	transition: width 200ms ease;

	@media (prefers-reduced-motion: reduce) {
		transition: none;
	}
`;

/** Screen-reader text, kept out of the visual layout. */
const Live = styled.p`
	position: absolute;
	width: 1px;
	height: 1px;
	margin: -1px;
	padding: 0;
	overflow: hidden;
	clip: rect(0 0 0 0);
	border: 0;
`;

/**
 * Full view while sprints are loading for the projects in scope.
 * The sentence counts the projects; the bar is how far the current retrieval has got.
 */
const ProjectsLoading: FC<ProjectsLoadingProps> = ({ notice }) => {
	const { title, body } = projectLoadCopy(notice);
	const ratio = loadProgressRatio(notice.done, notice.total);
	const known = notice.total > 0;

	return (
		<Stage aria-busy="true" data-project-load={notice.phase}>
			<Live aria-live="polite">
				{title}. {body}
			</Live>
			<Column>
				<Title>{title}</Title>
				<Body>{body}</Body>
				<Track role="progressbar" aria-valuemin={0} aria-valuemax={known ? notice.total : undefined} aria-valuenow={known ? Math.min(notice.done, notice.total) : undefined} aria-valuetext={known ? undefined : 'Loading'}>
					<Bar $ratio={ratio} />
				</Track>
			</Column>
		</Stage>
	);
};

export default ProjectsLoading;
