import { useState, type CSSProperties, type FC } from 'react';
import { getVsCodeApi } from '../../utils/vscodeApi';

interface EmailLinkProps {
	email: string;
	style?: CSSProperties;
	/** Keep the click from reaching a clickable container (a card that opens a detail). */
	stopPropagation?: boolean;
}

/**
 * An email address that opens the mail client. The address comes from the provider, so the
 * webview doesn't build a `mailto:` link from it: the host validates it and opens it
 * (`openEmail`, see `src/utils/mailto.ts`).
 */
const EmailLink: FC<EmailLinkProps> = ({ email, style, stopPropagation = false }) => {
	const [hovered, setHovered] = useState(false);
	return (
		<button
			type="button"
			title={email}
			onClick={event => {
				if (stopPropagation) event.stopPropagation();
				getVsCodeApi()?.postMessage({ command: 'openEmail', email });
			}}
			onMouseEnter={() => setHovered(true)}
			onMouseLeave={() => setHovered(false)}
			style={{
				display: 'block',
				maxWidth: '100%',
				padding: 0,
				border: 'none',
				background: 'none',
				font: 'inherit',
				textAlign: 'left',
				cursor: 'pointer',
				color: 'var(--vscode-textLink-foreground)',
				textDecoration: hovered ? 'underline' : 'none',
				overflow: 'hidden',
				textOverflow: 'ellipsis',
				whiteSpace: 'nowrap',
				...style
			}}
		>
			{email}
		</button>
	);
};

export default EmailLink;
