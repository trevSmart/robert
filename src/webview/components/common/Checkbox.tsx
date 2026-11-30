import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties, type InputHTMLAttributes } from 'react';
import styled from 'styled-components';

/**
 * Design system: Checkbox.
 *
 * A native `<input type="checkbox">` drawn by Robert: 16px box, radius 4px. Unchecked it is the
 * input ground with a border mixed from the foreground (≥3:1 on the editor background in Light
 * and Dark Modern); checked and indeterminate it fills with the primary button colour and the
 * mark is drawn in the button foreground. The check strokes itself in when it gets checked,
 * hover rings the box in the focus colour and a press shrinks it a little. Keyboard, labels,
 * forms and screen readers work as with any checkbox, because it is one.
 */

const Box = styled.span`
	position: relative;
	display: inline-flex;
	flex: none;
	width: 16px;
	height: 16px;
	vertical-align: middle;
`;

const Input = styled.input`
	appearance: none;
	-webkit-appearance: none;
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	box-sizing: border-box;
	margin: 0;
	border-radius: 4px;
	cursor: pointer;
	background: var(--vscode-input-background);
	border: 1px solid color-mix(in srgb, var(--vscode-foreground) 55%, transparent);
	transition:
		background-color 0.15s ease,
		border-color 0.15s ease,
		box-shadow 0.15s ease,
		transform 0.1s ease;

	&:hover:not(:disabled) {
		border-color: var(--vscode-focusBorder);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--vscode-focusBorder) 22%, transparent);
	}
	&:active:not(:disabled) {
		transform: scale(0.88);
	}
	&:checked,
	&:indeterminate {
		background: var(--vscode-button-background);
		border-color: var(--vscode-button-background);
	}
	&:checked:hover:not(:disabled),
	&:indeterminate:hover:not(:disabled) {
		background: var(--vscode-button-hoverBackground);
		border-color: var(--vscode-button-hoverBackground);
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 2px;
	}
	&:disabled {
		cursor: default;
		opacity: 0.5;
	}
	@media (prefers-reduced-motion: reduce) {
		transition: none;
		&:active:not(:disabled) {
			transform: none;
		}
	}
`;

const Mark = styled.svg`
	position: absolute;
	inset: 0;
	width: 16px;
	height: 16px;
	pointer-events: none;
	color: var(--vscode-button-foreground);

	.check {
		stroke-dasharray: 12;
		stroke-dashoffset: 12;
		transition: stroke-dashoffset 0.2s cubic-bezier(0.65, 0, 0.35, 1) 0.04s;
	}
	.dash {
		transform-box: fill-box;
		transform-origin: center;
		transform: scaleX(0);
		transition: transform 0.16s ease;
	}
	${Input}:checked:not(:indeterminate) + & .check {
		stroke-dashoffset: 0;
	}
	${Input}:indeterminate + & .dash {
		transform: scaleX(1);
	}
	${Input}:disabled + & {
		opacity: 0.5;
	}
	@media (prefers-reduced-motion: reduce) {
		.check,
		.dash {
			transition: none;
		}
	}
`;

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
	/** Mixed state ("some of these"), drawn as a bar. Only visual: `checked` stays what it is. */
	indeterminate?: boolean;
	/** Applies to the 16px box around the input (margins, alignment). */
	boxStyle?: CSSProperties;
}

const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(({ indeterminate = false, boxStyle, className, ...inputProps }, ref) => {
	const inputRef = useRef<HTMLInputElement>(null);
	useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

	useEffect(() => {
		if (inputRef.current) inputRef.current.indeterminate = indeterminate;
	}, [indeterminate]);

	return (
		<Box className={className} style={boxStyle}>
			<Input ref={inputRef} type="checkbox" {...inputProps} />
			<Mark viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
				<path className="check" d="M4 8.4l2.7 2.7L12 5.7" />
				<path className="dash" d="M4.5 8h7" />
			</Mark>
		</Box>
	);
});

Checkbox.displayName = 'Checkbox';

export default Checkbox;
