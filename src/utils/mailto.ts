/**
 * `mailto:` URI of a single email address, or null when the value is not one.
 *
 * The webview never builds mailto links itself: it asks the host (`openEmail`), which opens the
 * address through `openExternal` only when it passes this check, so a value coming from a
 * provider can't smuggle another scheme, extra recipients or headers into the link.
 */
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"?&=#%/]+@[^\s@<>()[\]\\,;:"?&=#%/]+\.[^\s@<>()[\]\\,;:"?&=#%/.]+$/;

export function mailtoUri(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const address = value.trim();
	if (address.length > 254 || !EMAIL_RE.test(address)) return null;
	return `mailto:${address}`;
}
