import { describe, expect, it } from 'vitest';
import { parseResourcePath, vaultSpelling } from './resolve';

// Container path as observed on device (probe run 1 and the wave 1 session
// log). The UUID rotates on reinstall; the shape is what matters.
const CONTAINER =
	'/var/mobile/Containers/Data/Application/4A172DAC-DE2F-4E7B-9935-0667E76F9ADF/Documents/etch-test-vault';
const BASE = `capacitor://localhost/_capacitor_file_${CONTAINER}`;

describe('parseResourcePath', () => {
	it('resolves the observed resource-URL shape', () => {
		const result = parseResourcePath(
			`${BASE}/Kal-Arath%20Sheet.pdf`,
			'Kal-Arath Sheet.pdf',
		);
		expect(result).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/Kal-Arath Sheet.pdf`,
		});
	});

	it('strips a query string before decoding', () => {
		const result = parseResourcePath(
			`${BASE}/Sheet.pdf?1700000000000`,
			'Sheet.pdf',
		);
		expect(result).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/Sheet.pdf`,
		});
	});

	it('strips the refresh query this plugin adds to image srcs', () => {
		// Nothing feeds a rendered img src to the resolver today. This pins
		// the behavior for whoever wires the two together, since the embed
		// work in wave 6 is the obvious place it would happen.
		const result = parseResourcePath(
			`${BASE}/Sheet.png?etch=1786302622741.4`,
			'Sheet.png',
		);
		expect(result).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/Sheet.png`,
		});
	});

	it('decodes an encoded # in the filename', () => {
		const result = parseResourcePath(`${BASE}/sheet%231.pdf`, 'sheet#1.pdf');
		expect(result).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/sheet#1.pdf`,
		});
	});

	it('decodes an encoded % in the filename', () => {
		const result = parseResourcePath(
			`${BASE}/sheet50%25.pdf`,
			'sheet50%.pdf',
		);
		expect(result).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/sheet50%.pdf`,
		});
	});

	it('accepts the /private/var container spelling', () => {
		const result = parseResourcePath(
			`capacitor://localhost/_capacitor_file_/private${CONTAINER}/Sheet.pdf`,
			'Sheet.pdf',
		);
		expect(result).toEqual({
			ok: true,
			absolutePath: `/private${CONTAINER}/Sheet.pdf`,
		});
	});

	it('rejects a URL without the capacitor marker', () => {
		const result = parseResourcePath(
			'app://obsidian.md/Sheet.pdf',
			'Sheet.pdf',
		);
		expect(result).toMatchObject({
			ok: false,
			failure: 'unrecognized-resource-url',
		});
	});

	it('rejects an undecodable percent sequence', () => {
		const result = parseResourcePath(`${BASE}/bad%GGname.pdf`, 'Sheet.pdf');
		expect(result).toMatchObject({ ok: false, failure: 'decode-failed' });
	});

	it('rejects a filename mismatch', () => {
		const result = parseResourcePath(`${BASE}/Other.pdf`, 'Sheet.pdf');
		expect(result).toMatchObject({ ok: false, failure: 'validation-failed' });
	});

	it('rejects a suffix match; XSheet.pdf cannot satisfy Sheet.pdf', () => {
		const result = parseResourcePath(`${BASE}/XSheet.pdf`, 'Sheet.pdf');
		expect(result).toMatchObject({ ok: false, failure: 'validation-failed' });
	});

	it('rejects a base directory returned instead of the file', () => {
		const result = parseResourcePath(BASE, 'Sheet.pdf');
		expect(result).toMatchObject({ ok: false, failure: 'validation-failed' });
	});

	it('rejects a trailing slash', () => {
		const result = parseResourcePath(`${BASE}/Sheet.pdf/`, 'Sheet.pdf');
		expect(result).toMatchObject({ ok: false, failure: 'validation-failed' });
	});

	it('rejects a relative path after the marker', () => {
		const result = parseResourcePath(
			'capacitor://localhost/_capacitor_file_Documents/Vault/Sheet.pdf',
			'Sheet.pdf',
		);
		expect(result).toMatchObject({ ok: false, failure: 'validation-failed' });
	});

	it('declines the expected iCloud container shape as non-local', () => {
		const result = parseResourcePath(
			'capacitor://localhost/_capacitor_file_/private/var/mobile/Library/Mobile%20Documents/iCloud~md~obsidian/Documents/vault/Sheet.pdf',
			'Sheet.pdf',
		);
		expect(result).toMatchObject({ ok: false, failure: 'non-local-vault' });
	});

	it('declines an unknown absolute location as non-local', () => {
		const result = parseResourcePath(
			'capacitor://localhost/_capacitor_file_/tmp/Sheet.pdf',
			'Sheet.pdf',
		);
		expect(result).toMatchObject({ ok: false, failure: 'non-local-vault' });
	});

	it('round-trips an encoded ? in the filename', () => {
		const result = parseResourcePath(
			`${BASE}/sheet%3F1.pdf`,
			'sheet?1.pdf',
		);
		expect(result).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/sheet?1.pdf`,
		});
	});

	it('fails closed on a raw ? in the filename', () => {
		// A raw '?' reads as a query string; the truncated path then fails
		// the filename check. A loud decline, never a wrong navigation.
		const result = parseResourcePath(`${BASE}/sheet?1.pdf`, 'sheet?1.pdf');
		expect(result).toMatchObject({ ok: false, failure: 'validation-failed' });
	});
});

/**
 * The name Obsidian shows and the name on disk are not always the same
 * string. Obsidian lists a file under its stored name with accents composed
 * and no-break spaces made ordinary, and `file.name` holds that; the resource
 * URL keeps the stored spelling. A name that came from a Mac, or was typed
 * with a Vietnamese keyboard, is commonly stored with its accents as separate
 * marks, so the two differ for a file that is plainly the same one.
 *
 * Every accent below is written as an escape, so that no editor or checkout
 * can change which spelling a string holds.
 */
describe('parseResourcePath with a name stored in another spelling', () => {
	// What Obsidian shows: each accented letter is one character.
	const SHOWN = 'Nguy\u00EAn_l\u00FD_c\u1EF1c_h\u1EA1n (1).pdf';
	// What a Mac stores: each accent is a separate mark after its letter.
	const DECOMPOSED =
		'Nguye\u0302n_ly\u0301_cu\u031B\u0323c_ha\u0323n (1).pdf';
	// What the Windows Vietnamese keyboard types: the vowel shape is part of
	// the letter and only the tone mark is separate.
	const TONE_MARKS_APART =
		'Nguy\u00EAn_ly\u0301_c\u01B0\u0323c_ha\u0323n (1).pdf';

	const urlFor = (stored: string): string =>
		`${BASE}/${encodeURIComponent(stored)}`;

	it('starts from strings that really are different', () => {
		// Guards the tests below: were these equal, they would prove nothing.
		for (const stored of [DECOMPOSED, TONE_MARKS_APART]) {
			expect(stored).not.toBe(SHOWN);
			expect(stored.normalize('NFC')).toBe(SHOWN);
		}
	});

	it('resolves a name stored with its accents decomposed', () => {
		expect(parseResourcePath(urlFor(DECOMPOSED), SHOWN)).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/${DECOMPOSED}`,
		});
	});

	it('resolves a name stored with only its tone marks apart', () => {
		expect(parseResourcePath(urlFor(TONE_MARKS_APART), SHOWN)).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/${TONE_MARKS_APART}`,
		});
	});

	it('returns the stored spelling, since that is the file on disk', () => {
		// The handoff URL is built from this path. It has to name the file as
		// the disk does, not as Obsidian displays it.
		const result = parseResourcePath(urlFor(DECOMPOSED), SHOWN);
		expect(result.ok && result.absolutePath.endsWith(DECOMPOSED)).toBe(true);
		expect(result.ok && result.absolutePath.endsWith(SHOWN)).toBe(false);
	});

	it('resolves a name stored with no-break spaces', () => {
		// macOS puts U+202F before AM and PM in a screenshot name, and U+00A0
		// turns up in names copied from the web. Obsidian shows both as a
		// plain space.
		for (const space of ['\u202F', '\u00A0']) {
			const stored = `Screenshot 2026-12-07 at 9.41.07${space}AM.png`;
			expect(
				parseResourcePath(
					urlFor(stored),
					'Screenshot 2026-12-07 at 9.41.07 AM.png',
				),
			).toEqual({ ok: true, absolutePath: `${CONTAINER}/${stored}` });
		}
	});

	it('carries a folder stored in another spelling through unchanged', () => {
		// A folder is never compared, only passed on. It is here because a
		// folder that came with the file is spelled the same way.
		const folder = 'Gia\u0309i ti\u0301ch';
		const result = parseResourcePath(
			`${BASE}/${encodeURIComponent(folder)}/${encodeURIComponent(DECOMPOSED)}`,
			SHOWN,
		);
		expect(result).toEqual({
			ok: true,
			absolutePath: `${CONTAINER}/${folder}/${DECOMPOSED}`,
		});
	});

	it('still rejects a name that differs by more than its spelling', () => {
		for (const other of [
			// The accents dropped.
			'Nguyen_ly_cuc_han (1).pdf',
			// A different letter case.
			'nguy\u00EAn_l\u00FD_c\u1EF1c_h\u1EA1n (1).pdf',
			// A different tone mark on one letter: grave for acute.
			'Nguy\u00EAn_ly\u0300_c\u1EF1c_h\u1EA1n (1).pdf',
			// Another copy.
			'Nguy\u00EAn_l\u00FD_c\u1EF1c_h\u1EA1n (2).pdf',
			// The name as the tail of a longer one.
			`X${DECOMPOSED}`,
		]) {
			expect(parseResourcePath(urlFor(other), SHOWN)).toMatchObject({
				ok: false,
				failure: 'validation-failed',
			});
		}
	});

	it('goes no further than Obsidian does', () => {
		// Obsidian leaves these apart, as two different vault files, so the
		// check must as well: a ligature for two letters, a full-width letter,
		// and a space it does not rewrite.
		for (const [stored, shown] of [
			['\uFB01le.pdf', 'file.pdf'],
			['\uFF33heet.pdf', 'Sheet.pdf'],
			['a\u2009b.pdf', 'a b.pdf'],
		] as const) {
			expect(parseResourcePath(urlFor(stored), shown)).toMatchObject({
				ok: false,
				failure: 'validation-failed',
			});
		}
	});

	it('names the file as Obsidian shows it when it does decline', () => {
		// The notice is read by someone looking at the file list.
		const result = parseResourcePath(`${BASE}/Other.pdf`, SHOWN);
		expect(result).toMatchObject({
			ok: false,
			message: `The resolved location does not point at ${SHOWN}. No handoff was made.`,
		});
	});
});

describe('vaultSpelling', () => {
	it('composes accents into single characters', () => {
		expect(vaultSpelling('cu\u031B\u0323c')).toBe('c\u1EF1c');
		expect(vaultSpelling('c\u01B0\u0323c')).toBe('c\u1EF1c');
		expect(vaultSpelling('cafe\u0301.png')).toBe('caf\u00E9.png');
	});

	it('composes marks that were stored out of order', () => {
		// Dot below before horn. Composition reorders them first.
		expect(vaultSpelling('cu\u0323\u031Bc')).toBe('c\u1EF1c');
	});

	it('rewrites every no-break space in a name, not only the first', () => {
		expect(vaultSpelling('a\u00A0b\u202Fc\u00A0d')).toBe('a b c d');
	});

	it('makes the two no-break spaces ordinary', () => {
		expect(vaultSpelling('9.41\u202FAM')).toBe('9.41 AM');
		expect(vaultSpelling('a\u00A0b')).toBe('a b');
	});

	it('leaves a name that is already in vault spelling alone', () => {
		for (const name of [
			'Sheet.pdf',
			'Kal-Arath Sheet.pdf',
			'sheet#1 50%.pdf',
			'c\u1EF1c h\u1EA1n.pdf',
			'🎲 sheet.jpg',
		]) {
			expect(vaultSpelling(name)).toBe(name);
		}
	});

	it('keeps letter case, compatibility forms and other spaces', () => {
		expect(vaultSpelling('SHEET.PDF')).toBe('SHEET.PDF');
		expect(vaultSpelling('\uFB01le')).toBe('\uFB01le');
		expect(vaultSpelling('a\u2009b')).toBe('a\u2009b');
	});
});
