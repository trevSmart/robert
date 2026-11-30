import type { PortfolioViewType, ScreenType } from '../components/sections/portfolio/types';

/**
 * Where to stay after the navigation-bar project selector changes.
 *
 * The selector reloads every view's data. It must not replay the first Portfolio visit, which
 * opens the current sprint, and a detail open for the previous project goes back to its list.
 */
export function navigationAfterProjectChange<Section extends string>(current: {
	activeSection: Section;
	currentScreen: ScreenType;
	portfolioView: PortfolioViewType;
}): {
	activeSection: Section;
	currentScreen: ScreenType;
	portfolioView: PortfolioViewType;
	autoOpenCurrentSprint: false;
} {
	return {
		activeSection: current.activeSection,
		currentScreen: listScreen(current.currentScreen, current.portfolioView),
		portfolioView: current.portfolioView,
		autoOpenCurrentSprint: false
	};
}

/** A detail belongs to the previous project; the list of the same Portfolio view does not. */
function listScreen(screen: ScreenType, portfolioView: PortfolioViewType): ScreenType {
	if (screen === 'userStories') return 'iterations';
	if (screen === 'userStoryDetail') return portfolioView === 'allUserStories' ? 'allUserStories' : 'iterations';
	if (screen === 'defectDetail') return 'defects';
	return screen;
}
