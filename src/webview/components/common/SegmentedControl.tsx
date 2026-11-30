import type { ReactNode } from 'react';
import styled from 'styled-components';

export interface SegmentOption {
	value: string;
	/** Visible text. Leave it empty for an icon-only segment (then `title` names it). */
	label: string;
	/** Codicon name shown before the label (e.g. `person`). */
	icon?: string;
	/** A custom icon (e.g. an inline SVG), for when no codicon fits. Shown instead of `icon`. */
	iconElement?: ReactNode;
	disabled?: boolean;
	title?: string;
}

interface SegmentedControlProps {
	id?: string;
	options: SegmentOption[];
	value: string;
	ariaLabel: string;
	onChange: (value: string) => void;
	/** Smaller buttons, for toolbars next to a `Select`. */
	compact?: boolean;
}

/** A row of mutually exclusive buttons (radio group), for short choices like the provider, the scope or a view mode. */
export default function SegmentedControl({ id, options, value, ariaLabel, onChange, compact = false }: SegmentedControlProps) {
	const enabled = options.filter(option => !option.disabled);
	return (
		<Segmented
			id={id}
			role="radiogroup"
			aria-label={ariaLabel}
			onKeyDown={event => {
				if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
				const index = enabled.findIndex(option => option.value === value);
				const next = enabled[(index + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length];
				if (!next || next.value === value) return;
				event.preventDefault();
				const group = event.currentTarget;
				onChange(next.value);
				requestAnimationFrame(() => group.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus());
			}}
		>
			{options.map(option => {
				const active = option.value === value;
				return (
					<SegmentButton
						key={option.value}
						type="button"
						role="radio"
						aria-checked={active}
						aria-label={option.label ? undefined : option.title}
						tabIndex={active ? 0 : -1}
						$active={active}
						$compact={compact}
						disabled={option.disabled}
						title={option.title}
						onClick={() => {
							if (!active) onChange(option.value);
						}}
					>
						{option.iconElement ?? (option.icon && <i className={`codicon codicon-${option.icon}`} aria-hidden />)}
						{option.label}
					</SegmentButton>
				);
			})}
		</Segmented>
	);
}

const Segmented = styled.div`
	display: inline-flex;
	flex-wrap: wrap;
	gap: 2px;
	padding: 2px;
	border: 1px solid var(--vscode-widget-border);
	border-radius: 6px;
	background: var(--vscode-input-background);
	max-width: 100%;
`;

const SegmentButton = styled.button<{ $active: boolean; $compact: boolean }>`
	display: inline-flex;
	align-items: center;
	gap: 6px;
	border: none;
	border-radius: 4px;
	padding: ${p => (p.$compact ? '3px 8px' : '5px 14px')};
	font-size: 12.4px;
	font-family: inherit;
	cursor: pointer;
	font-weight: ${p => (p.$active ? 500 : 400)};
	background: ${p => (p.$active ? 'var(--vscode-button-background)' : 'transparent')};
	color: ${p => (p.$active ? 'var(--vscode-button-foreground)' : 'var(--vscode-foreground)')};
	&:hover:not(:disabled) {
		background: ${p => (p.$active ? 'var(--vscode-button-hoverBackground)' : 'var(--vscode-toolbar-hoverBackground)')};
	}
	&:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`;
