import { describe, expect, it } from 'vitest';
import { mailtoUri } from './mailto';

describe('mailtoUri', () => {
	it('builds the URI of a plain address', () => {
		expect(mailtoUri(' ana.puig@example.com ')).toBe('mailto:ana.puig@example.com');
		expect(mailtoUri('first+tag@sub.example.co')).toBe('mailto:first+tag@sub.example.co');
	});

	it('refuses anything that is not a single address', () => {
		for (const value of ['', 'ana', 'ana@example', 'javascript:alert(1)', 'a@b.com?cc=x@y.com', 'a@b.com,c@d.com', 'a b@c.com', 'a@b.com\nBcc: x@y.com', null, undefined, 42]) {
			expect(mailtoUri(value)).toBeNull();
		}
	});
});
