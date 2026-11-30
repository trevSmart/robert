import type { FC } from 'react';
import styled from 'styled-components';
import { isLightTheme } from '../utils/themeColors';

interface ProviderUnavailableProps {
	configured: boolean;
	provider: 'jira' | 'rally';
	connectionError: string | null;
	logoUri?: string;
	onOpenSettings: () => void;
	onRetry: () => void;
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
	width: min(440px, 100%);
	text-align: center;
`;

const Logo = styled.img`
	/* The logo is a dark tile: round it like an app icon, never crop it to a circle. */
	width: 56px;
	height: 56px;
	border-radius: 12px;
	display: block;
	margin: 0 auto;
`;

const Title = styled.h1`
	margin: 16px 0 0;
	font-size: 20px;
	font-weight: 500;
	line-height: 1.3;
	color: var(--vscode-foreground);
`;

const Body = styled.p`
	margin: 8px auto 0;
	max-width: 42ch;
	font-size: 13px;
	font-weight: 400;
	line-height: 1.45;
	color: var(--vscode-descriptionForeground);
`;

const InlineLink = styled.button`
	border: none;
	background: transparent;
	padding: 0;
	font-family: inherit;
	font-size: inherit;
	line-height: inherit;
	color: var(--vscode-textLink-foreground);
	text-decoration: underline;
	text-underline-offset: 2px;
	cursor: pointer;
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`;

const Actions = styled.div`
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
	margin-top: 20px;
`;

/* Design system: Button (13px / 400, 6 × 14 px, radius-sm). */
const Button = styled.button<{ $secondary?: boolean }>`
	font-family: inherit;
	font-size: 13px;
	font-weight: 400;
	padding: 6px 14px;
	border: none;
	border-radius: 3px;
	cursor: pointer;
	background: ${p => (p.$secondary ? 'var(--vscode-button-secondaryBackground)' : 'var(--vscode-button-background)')};
	color: ${p => (p.$secondary ? 'var(--vscode-button-secondaryForeground)' : 'var(--vscode-button-foreground)')};
	&:hover:not(:disabled) {
		background: ${p => (p.$secondary ? 'var(--vscode-toolbar-hoverBackground)' : 'var(--vscode-button-hoverBackground)')};
	}
	&:focus-visible {
		outline: 1px solid var(--vscode-focusBorder);
		outline-offset: 1px;
	}
`;

const ErrorCard = styled.div<{ $light: boolean }>`
	margin-top: 22px;
	padding: 12px 14px;
	text-align: left;
	border: 1px solid var(--vscode-inputValidation-errorBorder);
	border-radius: 6px;
	background: ${p => (p.$light ? 'rgba(0, 0, 0, 0.01)' : 'rgba(0, 0, 0, 0.1)')};
`;

const ErrorName = styled.div`
	font-size: 12px;
	font-weight: 500;
	line-height: 1.3;
	color: var(--vscode-descriptionForeground);
`;

const ErrorText = styled.p`
	margin: 4px 0 0;
	font-size: 13px;
	font-weight: 400;
	line-height: 1.45;
	color: var(--vscode-foreground);
	white-space: pre-wrap;
	overflow-wrap: anywhere;
`;

function usableLogo(logoUri: string | undefined): string | undefined {
	if (!logoUri || logoUri.startsWith('__')) {
		return undefined;
	}
	return logoUri;
}

const ProviderUnavailable: FC<ProviderUnavailableProps> = ({ configured, provider, connectionError, logoUri, onOpenSettings, onRetry }) => {
	const providerName = provider === 'rally' ? 'Rally' : 'Jira';
	const logo = usableLogo(logoUri);
	const actions = configured
		? [
				{ label: 'Try again', onClick: onRetry, secondary: false },
				{ label: 'Open settings', onClick: onOpenSettings, secondary: true }
			]
		: [
				{ label: 'Open settings', onClick: onOpenSettings, secondary: false },
				{ label: 'Try again', onClick: onRetry, secondary: true }
			];

	const providerSettings = (
		<InlineLink type="button" onClick={onOpenSettings}>
			Settings › Provider
		</InlineLink>
	);

	return (
		<Stage aria-labelledby="provider-unavailable-title">
			<Column>
				{logo && <Logo src={logo} alt="" />}
				<Title id="provider-unavailable-title">No provider connected</Title>
				<Body>
					{configured ? (
						<>
							{providerName} is configured, but Robert could not connect. Review the connection in {providerSettings}.
						</>
					) : (
						<>Connect Jira or Rally in {providerSettings}. Sprints, work items, and the team load from that connection.</>
					)}
				</Body>
				<Actions>
					{actions.map(action => (
						<Button key={action.label} type="button" $secondary={action.secondary} onClick={action.onClick}>
							{action.label}
						</Button>
					))}
				</Actions>
				{configured && connectionError && (
					<ErrorCard $light={isLightTheme()} role="alert">
						<ErrorName>{providerName}</ErrorName>
						<ErrorText>{connectionError}</ErrorText>
					</ErrorCard>
				)}
			</Column>
		</Stage>
	);
};

export default ProviderUnavailable;
