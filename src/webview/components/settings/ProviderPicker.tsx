import styled from 'styled-components';

export interface ProviderOption {
	value: string;
	label: string;
	/** Brand mark of the provider (image URI). */
	logo?: string;
}

interface ProviderPickerProps {
	id?: string;
	options: ProviderOption[];
	value: string;
	ariaLabel: string;
	disabled?: boolean;
	onChange: (value: string) => void;
}

/**
 * Provider choice as a row of cards (radio group). The selected card keeps the neutral background and is marked with
 * an accent border and a filled radio dot, so the brand colours of the logos (Jira is blue) never blend into the accent.
 */
export default function ProviderPicker({ id, options, value, ariaLabel, disabled = false, onChange }: ProviderPickerProps) {
	return (
		<Group
			id={id}
			role="radiogroup"
			aria-label={ariaLabel}
			aria-disabled={disabled || undefined}
			onKeyDown={event => {
				if (disabled || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
				const index = options.findIndex(option => option.value === value);
				const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
				const next = options[(index + step + options.length) % options.length];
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
					<Card
						key={option.value}
						type="button"
						role="radio"
						aria-checked={active}
						tabIndex={active ? 0 : -1}
						$active={active}
						disabled={disabled}
						onClick={() => {
							if (!active) onChange(option.value);
						}}
					>
						{option.logo && <Logo src={option.logo} alt="" />}
						<Name>{option.label}</Name>
						<Radio $active={active} aria-hidden />
					</Card>
				);
			})}
		</Group>
	);
}

const Group = styled.div`
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	max-width: 100%;
`;

const Card = styled.button<{ $active: boolean }>`
	display: inline-flex;
	align-items: center;
	gap: 8px;
	min-width: 112px;
	padding: 7px 10px 7px 12px;
	border: 1px solid ${p => (p.$active ? 'var(--vscode-focusBorder)' : 'var(--vscode-widget-border)')};
	/* A second ring inside the border, so the selection reads at a glance without filling the card. */
	box-shadow: ${p => (p.$active ? 'inset 0 0 0 1px var(--vscode-focusBorder)' : 'none')};
	border-radius: 6px;
	background: var(--vscode-input-background);
	color: var(--vscode-foreground);
	font-family: inherit;
	font-size: 12.4px;
	cursor: pointer;
	&:hover:not(:disabled) {
		background: ${p => (p.$active ? 'var(--vscode-input-background)' : 'var(--vscode-list-hoverBackground)')};
	}
	&:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 2px;
	}
`;

const Logo = styled.img`
	width: 18px;
	height: 18px;
	flex: none;
	object-fit: contain;
`;

const Name = styled.span`
	flex: 1;
	text-align: left;
	font-weight: 500;
`;

/* Radio dot: an empty ring, filled with the accent when selected. */
const Radio = styled.span<{ $active: boolean }>`
	flex: none;
	box-sizing: border-box;
	width: 14px;
	height: 14px;
	margin-left: 6px;
	border-radius: 50%;
	border: 1px solid ${p => (p.$active ? 'var(--vscode-focusBorder)' : 'var(--vscode-widget-border)')};
	background: ${p => (p.$active ? 'radial-gradient(circle, var(--vscode-focusBorder) 0 3.5px, transparent 4px)' : 'transparent')};
`;
