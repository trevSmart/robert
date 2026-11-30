import { useEffect, useMemo, useRef, useState } from 'react';
import { getVsCodeApi } from '../../../utils/vscodeApi';
import type { SprintHoursPoint } from './teamShared';

export interface TeamMemberInfo {
	userName: string | null;
	emailAddress: string | null;
}

/** What the detailed cards show beyond `TeamMember`. `undefined` = not loaded yet. */
export interface TeamMemberExtras {
	info?: TeamMemberInfo;
	history?: SprintHoursPoint[];
}

/** How long to wait for one member's history before moving on to the next one. */
const HISTORY_TIMEOUT_MS = 15000;

/**
 * Loads the identity (username, email) and the last-6-sprints hours history of each member, for
 * the detailed cards of the Team view. Uses the same host requests as the member detail screen
 * (`getTeamMemberInfo`, `getMemberHoursHistory`).
 *
 * Members are requested one at a time: each history reads the user stories of the last sprints,
 * and the first request fills the host's user-story cache that the following ones reuse, instead
 * of every member fetching the same sprints at once. Results are kept while the Team view is
 * mounted, so switching layouts or sprints doesn't ask again.
 */
export function useTeamMemberExtras(names: readonly string[], enabled: boolean): Record<string, TeamMemberExtras> {
	const vscode = useMemo(() => getVsCodeApi(), []);
	const [extras, setExtras] = useState<Record<string, TeamMemberExtras>>({});
	const requested = useRef(new Set<string>());
	// Resolvers of the member whose history is in flight, keyed by name.
	const waiters = useRef(new Map<string, () => void>());

	useEffect(() => {
		if (!vscode) return;
		const handleMessage = (event: MessageEvent) => {
			const data = event.data;
			if (typeof data?.name !== 'string') return;
			const name: string = data.name;
			if (data.type === 'teamMemberInfoLoaded') {
				setExtras(prev => ({ ...prev, [name]: { ...prev[name], info: { userName: data.userName ?? null, emailAddress: data.emailAddress ?? null } } }));
			} else if (data.type === 'memberHoursHistoryLoaded') {
				setExtras(prev => ({ ...prev, [name]: { ...prev[name], history: Array.isArray(data.history) ? data.history : [] } }));
				// `name` comes from the message: only call what this hook stored for it.
				const resolve = waiters.current.get(name);
				if (typeof resolve === 'function') resolve();
			}
		};
		window.addEventListener('message', handleMessage);
		return () => window.removeEventListener('message', handleMessage);
	}, [vscode]);

	const namesKey = names.join('\u0000');

	useEffect(() => {
		if (!enabled || !vscode) return;
		let cancelled = false;
		const pending = namesKey ? namesKey.split('\u0000').filter(name => !requested.current.has(name)) : [];

		const loadOne = (name: string) =>
			new Promise<void>(resolve => {
				const done = () => {
					clearTimeout(timeoutId);
					waiters.current.delete(name);
					resolve();
				};
				const timeoutId = setTimeout(() => {
					// No reply: show the card without the missing pieces instead of "Loading…" forever.
					setExtras(prev => ({ ...prev, [name]: { info: prev[name]?.info ?? { userName: null, emailAddress: null }, history: prev[name]?.history ?? [] } }));
					done();
				}, HISTORY_TIMEOUT_MS);
				waiters.current.set(name, done);
				vscode.postMessage({ command: 'getTeamMemberInfo', name });
				vscode.postMessage({ command: 'getMemberHoursHistory', name });
			});

		void (async () => {
			for (const name of pending) {
				if (cancelled) return;
				requested.current.add(name);
				await loadOne(name);
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [enabled, vscode, namesKey]);

	return extras;
}
