// Icons of the Team view layout toggle. Codicons has no grid icon, so these are drawn here in the
// same 16px outline style; they follow the button's text colour.

const iconProps = {
	xmlns: 'http://www.w3.org/2000/svg',
	width: 16,
	height: 16,
	viewBox: '0 0 16 16',
	fill: 'none',
	stroke: 'currentColor',
	strokeWidth: 1.2,
	'aria-hidden': true,
	style: { display: 'block', flexShrink: 0 }
} as const;

/** Compact grid: many small tiles. */
export const CompactGridIcon = () => (
	<svg {...iconProps}>
		<rect x="1.5" y="1.5" width="3.5" height="3.5" rx="0.8" />
		<rect x="6.25" y="1.5" width="3.5" height="3.5" rx="0.8" />
		<rect x="11" y="1.5" width="3.5" height="3.5" rx="0.8" />
		<rect x="1.5" y="6.25" width="3.5" height="3.5" rx="0.8" />
		<rect x="6.25" y="6.25" width="3.5" height="3.5" rx="0.8" />
		<rect x="11" y="6.25" width="3.5" height="3.5" rx="0.8" />
		<rect x="1.5" y="11" width="3.5" height="3.5" rx="0.8" />
		<rect x="6.25" y="11" width="3.5" height="3.5" rx="0.8" />
		<rect x="11" y="11" width="3.5" height="3.5" rx="0.8" />
	</svg>
);

/** Detailed cards: four large tiles with a line of content. */
export const DetailedCardsIcon = () => (
	<svg {...iconProps}>
		<rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
		<rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
		<rect x="1.5" y="9" width="5.5" height="5.5" rx="1" />
		<rect x="9" y="9" width="5.5" height="5.5" rx="1" />
		<path d="M3 5h2.5M10.5 5h2.5M3 12.5h2.5M10.5 12.5h2.5" strokeLinecap="round" />
	</svg>
);

/** List: rows with a dot and a progress bar. */
export const ListIcon = () => (
	<svg {...iconProps}>
		<circle cx="2.75" cy="3.5" r="1.25" />
		<circle cx="2.75" cy="8" r="1.25" />
		<circle cx="2.75" cy="12.5" r="1.25" />
		<path d="M5.5 3.5h9M5.5 8h9M5.5 12.5h9" strokeLinecap="round" />
		<path d="M5.5 3.5h5.5M5.5 8h3M5.5 12.5h7" strokeLinecap="round" strokeWidth="2.4" />
	</svg>
);
