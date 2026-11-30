import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled, { keyframes } from 'styled-components';
import { normalizeHex } from '../../../utils/colorHex';
import { getDefaultProjectColor, PROJECT_PALETTE } from '../../utils/projectColors';
import { getVsCodeApi } from '../../utils/vscodeApi';

/**
 * Reorder the projects of the navigation selector and replace a project's automatic
 * colour. Nothing is saved until Save: Cancel (and Escape, and a click outside) discards
 * the draft. A colour equal to the automatic one is not stored as a custom colour.
 */

/** Settings that list the configured projects; the settings dialog focuses whichever it shows. */
export const PROJECT_SETTING_KEYS = ['robert.jiraProjectKey', 'robert.rallyProjectName'];

interface ProjectCustomizeDialogProps {
	scope: { projects: string[]; customColors?: Record<string, string> };
	onClose: () => void;
}

interface Draft {
	order: string[];
	custom: Record<string, string>;
}

function overridesOf(scope: ProjectCustomizeDialogProps['scope']): Record<string, string> {
	const custom: Record<string, string> = {};
	for (const [project, color] of Object.entries(scope.customColors ?? {})) {
		const hex = normalizeHex(color);
		if (hex && hex !== getDefaultProjectColor(project)) custom[project] = hex;
	}
	return custom;
}

function sameOrder(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((project, index) => project === b[index]);
}

function sameColors(a: Record<string, string>, b: Record<string, string>): boolean {
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	for (const key of keys) {
		if (a[key] !== b[key]) return false;
	}
	return true;
}

function reorder(order: string[], from: number, to: number): string[] {
	if (from === to || from < 0 || to < 0 || from >= order.length || to >= order.length) return order;
	const next = order.slice();
	const [project] = next.splice(from, 1);
	next.splice(to, 0, project);
	return next;
}

const fadeIn = keyframes`
	from { opacity: 0; }
	to { opacity: 1; }
`;

const popIn = keyframes`
	from { opacity: 0; transform: translateY(4px); }
	to { opacity: 1; transform: translateY(0); }
`;

const Overlay = styled.div`
	position: fixed;
	inset: 0;
	z-index: 10002;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16px 12px;
	background: rgba(0, 0, 0, 0.45);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
	animation: ${fadeIn} 0.12s ease-out;
	@media (prefers-reduced-motion: reduce) {
		animation: none;
	}
`;

const Panel = styled.div`
	display: flex;
	flex-direction: column;
	width: min(360px, 100%);
	max-height: min(480px, 100%);
	background: var(--vscode-editor-background);
	color: var(--vscode-foreground);
	border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
	border-radius: 8px;
	box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
	animation: ${popIn} 0.14s ease-out;
	outline: none;
	@media (prefers-reduced-motion: reduce) {
		animation: none;
	}
`;

const Header = styled.div`
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 14px 14px 0 16px;
`;

const Title = styled.h2`
	margin: 0;
	flex: 1;
	font-size: 14px;
	font-weight: 600;
`;

const CloseButton = styled.button`
	border: none;
	background: transparent;
	color: var(--vscode-foreground);
	width: 26px;
	height: 26px;
	border-radius: 3px;
	cursor: pointer;
	font-size: 16px;
	line-height: 1;
	&:hover {
		background: var(--vscode-toolbar-hoverBackground);
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

const Hint = styled.p`
	margin: 6px 16px 10px;
	font-size: 12px;
	line-height: 1.4;
	color: var(--vscode-descriptionForeground);
`;

const List = styled.ul`
	margin: 0;
	padding: 0 8px;
	list-style: none;
	overflow-y: auto;
`;

const Row = styled.li<{ $over: boolean; $dragging: boolean }>`
	display: grid;
	grid-template-columns: 16px 16px minmax(0, 1fr) 22px 22px;
	column-gap: 8px;
	align-items: center;
	margin: 0 0 2px;
	padding: 4px 6px;
	border-radius: 4px;
	cursor: grab;
	opacity: ${p => (p.$dragging ? 0.45 : 1)};
	background: ${p => (p.$over ? 'var(--vscode-list-hoverBackground)' : 'transparent')};
`;

const Grip = styled.span`
	display: flex;
	align-items: center;
	justify-content: center;
	width: 16px;
	height: 22px;
	color: var(--vscode-descriptionForeground);
`;

const SwatchButton = styled.button`
	display: flex;
	align-items: center;
	justify-content: center;
	width: 16px;
	height: 16px;
	padding: 0;
	border: none;
	border-radius: 3px;
	background: transparent;
	cursor: pointer;
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 2px;
	}
`;

const Marker = styled.span<{ $color: string }>`
	width: 12px;
	height: 12px;
	border-radius: 3px;
	background: ${p => p.$color};
`;

const Name = styled.span`
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 12.5px;
`;

const MoveButton = styled.button`
	display: flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	padding: 0;
	border: none;
	border-radius: 3px;
	background: transparent;
	color: var(--vscode-foreground);
	cursor: pointer;
	&:hover:not(:disabled) {
		background: var(--vscode-toolbar-hoverBackground);
	}
	&:disabled {
		opacity: 0.35;
		cursor: default;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

const Editor = styled.div`
	grid-column: 1 / -1;
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin: 6px 0 4px 40px;
`;

const Palette = styled.div`
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
`;

const PaletteSwatch = styled.button<{ $color: string; $selected: boolean }>`
	width: 16px;
	height: 16px;
	padding: 0;
	border: none;
	border-radius: 3px;
	background: ${p => p.$color};
	cursor: pointer;
	box-shadow: ${p => (p.$selected ? '0 0 0 1px var(--vscode-editor-background), 0 0 0 2.5px var(--vscode-foreground)' : 'none')};
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 2px;
	}
`;

const EditorLine = styled.div`
	display: flex;
	align-items: center;
	gap: 10px;
`;

const ColorLabel = styled.label`
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 12px;
	color: var(--vscode-foreground);
	cursor: pointer;
	input {
		width: 28px;
		height: 20px;
		padding: 0;
		border: 1px solid var(--vscode-panel-border);
		border-radius: 3px;
		background: transparent;
		cursor: pointer;
	}
	input:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`;

const TextButton = styled.button`
	border: none;
	background: transparent;
	padding: 2px 4px;
	font-family: inherit;
	font-size: 12px;
	color: var(--vscode-textLink-foreground);
	cursor: pointer;
	&:disabled {
		opacity: 0.4;
		cursor: default;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
	}
`;

const InlineLink = styled(TextButton)`
	padding: 0;
	font-size: inherit;
	text-decoration: underline;
	text-underline-offset: 2px;
`;

const Footer = styled.div`
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	padding: 12px 16px 14px;
`;

const Button = styled.button<{ $secondary?: boolean }>`
	font-family: inherit;
	font-size: 13px;
	padding: 5px 14px;
	border: none;
	border-radius: 3px;
	cursor: pointer;
	background: ${p => (p.$secondary ? 'var(--vscode-button-secondaryBackground)' : 'var(--vscode-button-background)')};
	color: ${p => (p.$secondary ? 'var(--vscode-button-secondaryForeground)' : 'var(--vscode-button-foreground)')};
	&:hover:not(:disabled) {
		background: ${p => (p.$secondary ? 'var(--vscode-button-secondaryHoverBackground, var(--vscode-toolbar-hoverBackground))' : 'var(--vscode-button-hoverBackground)')};
	}
	&:disabled {
		opacity: 0.5;
		cursor: default;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`;

function GripIcon() {
	return (
		<svg width="10" height="14" viewBox="0 0 10 14" aria-hidden>
			{[2.5, 7, 11.5].map(y => (
				<React.Fragment key={y}>
					<circle cx="2.5" cy={y} r="1.1" fill="currentColor" />
					<circle cx="7.5" cy={y} r="1.1" fill="currentColor" />
				</React.Fragment>
			))}
		</svg>
	);
}

function ChevronIcon({ direction }: { direction: 'up' | 'down' }) {
	return (
		<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden style={{ transform: direction === 'up' ? 'rotate(180deg)' : undefined }}>
			<path d="M2.2 4.4 L6 8.1 L9.8 4.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

const ProjectCustomizeDialog: React.FC<ProjectCustomizeDialogProps> = ({ scope, onClose }) => {
	const titleId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	const [initial] = useState<Draft>(() => ({ order: scope.projects.slice(), custom: overridesOf(scope) }));
	const [draft, setDraft] = useState<Draft>(() => ({ order: initial.order.slice(), custom: { ...initial.custom } }));
	const [expanded, setExpanded] = useState<string | null>(null);
	const [dragging, setDragging] = useState<number | null>(null);
	const [over, setOver] = useState<number | null>(null);

	const dirty = !sameOrder(draft.order, initial.order) || !sameColors(draft.custom, initial.custom);

	useEffect(() => {
		panelRef.current?.focus();
	}, []);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			if (expanded) setExpanded(null);
			else onClose();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [expanded, onClose]);

	const move = (from: number, to: number) => {
		setDraft(current => ({ ...current, order: reorder(current.order, from, to) }));
	};

	const choose = (project: string, value: string) => {
		const hex = normalizeHex(value);
		if (!hex) return;
		setDraft(current => {
			const custom = { ...current.custom };
			if (hex === getDefaultProjectColor(project)) delete custom[project];
			else custom[project] = hex;
			return { ...current, custom };
		});
	};

	// The project list itself is a setting (one key per provider): open the settings tab that holds it.
	const openProjectSettings = () => {
		onClose();
		window.postMessage({ command: 'showSettings', section: 'provider', focusSettings: PROJECT_SETTING_KEYS }, '*');
	};

	const save = () => {
		if (dirty) {
			getVsCodeApi()?.postMessage({ command: 'setProjectPresentation', order: draft.order, customColors: draft.custom });
		}
		onClose();
	};

	return createPortal(
		<Overlay onMouseDown={onClose}>
			<Panel
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				tabIndex={-1}
				onMouseDown={event => event.stopPropagation()}
				onKeyDown={event => {
					if (event.key !== 'Tab' || !panelRef.current) return;
					const focusable = panelRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]');
					const first = focusable[0];
					const last = focusable[focusable.length - 1];
					if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
						event.preventDefault();
						last?.focus();
					} else if (!event.shiftKey && document.activeElement === last) {
						event.preventDefault();
						first?.focus();
					}
				}}
			>
				<Header>
					<Title id={titleId}>Projects</Title>
					<CloseButton type="button" aria-label="Close" onClick={onClose}>
						×
					</CloseButton>
				</Header>
				<Hint>
					Drag to reorder. A colour you pick replaces the one assigned automatically. To add or remove projects, open{' '}
					<InlineLink type="button" onClick={openProjectSettings}>
						Settings › Provider
					</InlineLink>
					.
				</Hint>
				<List>
					{draft.order.map((project, index) => {
						const color = draft.custom[project] ?? getDefaultProjectColor(project);
						const open = expanded === project;
						return (
							<Row
								key={project}
								draggable
								$over={over === index && dragging !== index}
								$dragging={dragging === index}
								onDragStart={event => {
									const target = event.target as HTMLElement;
									// Colour and move buttons stay clicks; the rest of the row reorders.
									if (target.closest('button, input, label')) {
										event.preventDefault();
										return;
									}
									event.dataTransfer.effectAllowed = 'move';
									event.dataTransfer.setData('text/plain', String(index));
									setDragging(index);
								}}
								onDragEnd={() => {
									setDragging(null);
									setOver(null);
								}}
								onDragOver={event => {
									event.preventDefault();
									if (over !== index) setOver(index);
								}}
								onDrop={event => {
									event.preventDefault();
									const from = Number(event.dataTransfer.getData('text/plain'));
									if (Number.isInteger(from)) move(from, index);
									setDragging(null);
									setOver(null);
								}}
							>
								<Grip title="Drag to reorder" aria-hidden>
									<GripIcon />
								</Grip>
								<SwatchButton type="button" aria-expanded={open} aria-label={`Colour of ${project}`} title="Choose a colour" onClick={() => setExpanded(current => (current === project ? null : project))}>
									<Marker $color={color} />
								</SwatchButton>
								<Name title={project}>{project}</Name>
								<MoveButton type="button" aria-label={`Move ${project} up`} disabled={index === 0} onClick={() => move(index, index - 1)}>
									<ChevronIcon direction="up" />
								</MoveButton>
								<MoveButton type="button" aria-label={`Move ${project} down`} disabled={index === draft.order.length - 1} onClick={() => move(index, index + 1)}>
									<ChevronIcon direction="down" />
								</MoveButton>
								{open && (
									<Editor>
										<Palette>
											{PROJECT_PALETTE.map(hex => (
												<PaletteSwatch key={hex} type="button" $color={hex} $selected={color === hex} aria-label={hex === getDefaultProjectColor(project) ? `${hex}, the automatic colour` : hex} aria-pressed={color === hex} onClick={() => choose(project, hex)} />
											))}
										</Palette>
										<EditorLine>
											<ColorLabel>
												Custom
												<input type="color" aria-label={`Custom colour for ${project}`} value={color} onChange={event => choose(project, event.target.value)} />
											</ColorLabel>
											<TextButton type="button" disabled={!draft.custom[project]} onClick={() => choose(project, getDefaultProjectColor(project))}>
												Default
											</TextButton>
										</EditorLine>
									</Editor>
								)}
							</Row>
						);
					})}
				</List>
				<Footer>
					<Button type="button" $secondary onClick={onClose}>
						Cancel
					</Button>
					<Button type="button" disabled={!dirty} onClick={save}>
						Save
					</Button>
				</Footer>
			</Panel>
		</Overlay>,
		document.body
	);
};

export default ProjectCustomizeDialog;
