import type { FC, ReactNode } from 'react';
import { useState, useMemo } from 'react';
import { isLightTheme } from '../../utils/themeColors';

export interface SubTabConfig {
	id: string;
	label: string;
	description?: string;
	icon?: ReactNode;
	/** Colour of the underline and icon when the tab is active (e.g. its work item type); defaults to the accent colour. */
	accentColor?: string;
}

interface SubTabsBarProps {
	subTabs: SubTabConfig[];
	activeSubTabId: string;
	onSubTabChange: (id: string) => void;
}

const SubTabsBar: FC<SubTabsBarProps> = ({ subTabs, activeSubTabId, onSubTabChange }) => {
	const lightTheme = isLightTheme();
	const [hoveredTab, setHoveredTab] = useState<string | null>(null);
	const hoverBackgroundColor = useMemo(() => (lightTheme ? 'rgba(0, 123, 255, 0.05)' : 'rgba(255, 255, 255, 0.05)'), [lightTheme]);

	const defaultAccent = lightTheme ? '#007acc' : 'var(--vscode-progressBar-background)';

	const getSubTabStyles = (isActive: boolean, index: number, totalTabs: number, isHovered: boolean, accentColor: string | undefined): React.CSSProperties => ({
		padding: '10px 16px 6px',
		border: 'none',
		borderBottom: isActive ? `2px solid ${accentColor ?? defaultAccent}` : '2px solid transparent',
		borderRadius: index === 0 ? '6px 0 0 0' : index === totalTabs - 1 ? '0 6px 0 0' : '0',
		backgroundColor: !isActive && isHovered ? hoverBackgroundColor : 'transparent',
		color: isActive ? (lightTheme ? '#1e1e1e' : 'var(--vscode-tab-activeForeground)') : lightTheme ? '#333333' : 'var(--vscode-tab-inactiveForeground)',
		cursor: isActive ? 'default' : 'pointer',
		display: 'flex',
		alignItems: 'center',
		gap: '8px',
		fontSize: '12.4px',
		fontWeight: isActive ? 600 : 400,
		transition: 'all 0.15s ease',
		position: 'relative',
		zIndex: isActive ? 1 : 0
	});

	return (
		<div
			style={{
				display: 'flex',
				borderBottom: '1px solid var(--vscode-panel-border)',
				borderRadius: '6px 6px 0 0'
			}}
		>
			{subTabs.map((tab, index) => (
				<button
					key={tab.id}
					type="button"
					className={`sub-tab ${activeSubTabId === tab.id ? 'sub-tab-active' : ''}`}
					onClick={() => activeSubTabId !== tab.id && onSubTabChange(tab.id)}
					onMouseEnter={() => setHoveredTab(tab.id)}
					onMouseLeave={() => setHoveredTab(null)}
					style={getSubTabStyles(activeSubTabId === tab.id, index, subTabs.length, hoveredTab === tab.id, tab.accentColor)}
					title={tab.description}
				>
					{/* The active tab's icon takes its accent colour too; the label keeps the text colour. */}
					{tab.icon && (
						<span style={{ display: 'inline-flex', color: activeSubTabId === tab.id && tab.accentColor ? tab.accentColor : undefined, transition: 'color 0.15s ease' }}>
							{tab.icon}
						</span>
					)}
					<span>{tab.label}</span>
				</button>
			))}
		</div>
	);
};

export default SubTabsBar;
