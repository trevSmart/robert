import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import styled from 'styled-components';
import { ProjectMarker } from '../common/ProjectChip';
import { getProjectColors } from '../../utils/projectColors';
import { getInputBorderColor } from '../../utils/themeColors';
import { parseProjectList } from '../../utils/projectList';

/**
 * Editor of a project list setting (`robert.jiraProjectKey`, `robert.rallyProjectName`).
 *
 * The setting stays a comma-separated string, so `settings.json`, the environment variables and
 * the host read it as before; here each project is a chip in its project colour. Type a project
 * and press Enter or a comma to add it (a pasted "DSS, ABC" adds both), click × or press Backspace
 * in the empty input to remove one. Every change is saved at once.
 *
 * With no value in the selected scope the inherited list (User settings, environment variable)
 * shows muted; the first change copies it into this scope, the way the text field started from it.
 */

interface ProjectListInputProps {
	id: string;
	/** Value stored in the selected scope; undefined when the scope has none. */
	value: unknown;
	/** Value in effect when the scope has none, and where it comes from. */
	inherited: { value: unknown; source: string };
	/** Jira project keys are upper case: what is typed is upper-cased. */
	uppercase?: boolean;
	readOnly?: boolean;
	label: string;
	onChange: (value: string | null) => void;
}

const Box = styled.div<{ $readOnly: boolean }>`
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px;
	width: 100%;
	min-height: 30px;
	box-sizing: border-box;
	padding: 3px 4px;
	background: var(--vscode-input-background);
	border: 1px solid ${() => getInputBorderColor()};
	border-radius: 3px;
	cursor: ${p => (p.$readOnly ? 'default' : 'text')};
	opacity: ${p => (p.$readOnly ? 0.6 : 1)};
	&:focus-within {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: -1px;
	}
`;

const Chip = styled.span<{ $inherited: boolean }>`
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: 100%;
	height: 22px;
	box-sizing: border-box;
	padding: 0 2px 0 8px;
	font-size: 12px;
	font-weight: 500;
	letter-spacing: 0.2px;
	border-radius: 4px;
	color: var(--vscode-foreground);
	border: 1px ${p => (p.$inherited ? 'dashed' : 'solid')};
	opacity: ${p => (p.$inherited ? 0.7 : 1)};
	animation: chip-in 0.14s ease-out;
	@keyframes chip-in {
		from {
			opacity: 0;
			transform: scale(0.92);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		animation: none;
	}
`;

const ChipName = styled.span`
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
`;

const RemoveButton = styled.button`
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 18px;
	height: 18px;
	padding: 0;
	border: none;
	border-radius: 3px;
	background: transparent;
	color: var(--vscode-descriptionForeground);
	cursor: pointer;
	&:hover {
		color: var(--vscode-foreground);
		background: var(--vscode-toolbar-hoverBackground);
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

const AddInput = styled.input`
	flex: 1 1 90px;
	min-width: 90px;
	height: 22px;
	padding: 0 4px;
	border: none;
	outline: none;
	background: transparent;
	color: var(--vscode-input-foreground);
	font-family: inherit;
	font-size: 13px;
	&::placeholder {
		color: var(--vscode-input-placeholderForeground);
	}
`;

const Source = styled.span`
	padding: 0 4px;
	font-size: 11px;
	color: var(--vscode-descriptionForeground);
	white-space: nowrap;
`;

function CloseIcon() {
	return (
		<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
			<path d="M2.5 2.5l5 5M7.5 2.5l-5 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
		</svg>
	);
}

export default function ProjectListInput({ id, value, inherited, uppercase = false, readOnly = false, label, onChange }: ProjectListInputProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [text, setText] = useState('');
	// Shown at once after a change, until the host's fresh state brings another stored value.
	const valueKey = JSON.stringify(value ?? null);
	const [pending, setPending] = useState<{ list: string[]; base: string } | null>(null);
	const optimistic = pending && pending.base === valueKey ? pending.list : null;

	const ownValue = value !== undefined && value !== null;
	const inheritedList = parseProjectList(inherited.value);
	const projects = optimistic ?? (ownValue ? parseProjectList(value) : inheritedList);
	const showingInherited = optimistic === null && !ownValue && inheritedList.length > 0;

	const save = (next: string[]) => {
		setPending({ list: next, base: valueKey });
		onChange(next.length ? next.join(', ') : null);
	};

	const add = (raw: string) => {
		const typed = parseProjectList(uppercase ? raw.toUpperCase() : raw);
		const known = new Set(projects.map(project => project.toLowerCase()));
		const fresh = typed.filter(project => !known.has(project.toLowerCase()));
		setText('');
		if (fresh.length) save([...projects, ...fresh]);
	};

	const remove = (project: string) => {
		save(projects.filter(name => name !== project));
		inputRef.current?.focus();
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'Enter' || event.key === ',') {
			event.preventDefault();
			add(text);
		} else if (event.key === 'Backspace' && text === '' && projects.length) {
			event.preventDefault();
			save(projects.slice(0, -1));
		} else if (event.key === 'Escape' && text !== '') {
			// Clear the draft instead of closing the dialog.
			event.stopPropagation();
			setText('');
		}
	};

	const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
		const pasted = event.clipboardData.getData('text');
		if (!pasted.includes(',')) return;
		event.preventDefault();
		add(text + pasted);
	};

	return (
		<Box
			$readOnly={readOnly}
			onMouseDown={event => {
				if (readOnly || event.target !== event.currentTarget) return;
				event.preventDefault();
				inputRef.current?.focus();
			}}
		>
			{projects.map(project => {
				const colors = getProjectColors(project);
				return (
					<Chip key={project} $inherited={showingInherited} title={showingInherited ? `${project} (${inherited.source})` : project} style={{ backgroundColor: colors.background, borderColor: colors.border }}>
						<ProjectMarker project={project} size={8} />
						<ChipName>{project}</ChipName>
						{!readOnly && (
							<RemoveButton type="button" aria-label={`Remove ${project}`} title={`Remove ${project}`} onClick={() => remove(project)}>
								<CloseIcon />
							</RemoveButton>
						)}
					</Chip>
				);
			})}
			{showingInherited && <Source>{inherited.source}</Source>}
			{!readOnly && (
				<AddInput
					ref={inputRef}
					id={id}
					aria-label={`Add to ${label}`}
					spellCheck={false}
					autoComplete="off"
					value={text}
					placeholder={projects.length ? 'Add…' : uppercase ? 'Add a project key, e.g. DSS' : 'Add a project name'}
					onChange={event => setText(uppercase ? event.target.value.toUpperCase() : event.target.value)}
					onKeyDown={onKeyDown}
					onPaste={onPaste}
					onBlur={() => {
						if (text.trim()) add(text);
					}}
				/>
			)}
		</Box>
	);
}
