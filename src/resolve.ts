import { App, TFile } from 'obsidian';

/**
 * Absolute-path resolution for the handoff URL.
 *
 * The public `vault.getResourcePath(file)` returns a Capacitor resource URL
 * that carries the absolute container path of the file:
 *
 *     capacitor://localhost/_capacitor_file_/var/mobile/Containers/Data/
 *     Application/<UUID>/Documents/<vault folder>/<vault path>
 *
 * The path is the substring after `/_capacitor_file_`, stripped of any query
 * string and percent-decoded per segment. The container UUID changes on app
 * reinstall, so resolution runs on every tap and the result is never stored.
 */

const CAPACITOR_FILE_MARKER = '/_capacitor_file_';

export type ResolveFailure =
	| 'unrecognized-resource-url'
	| 'decode-failed'
	| 'validation-failed'
	| 'non-local-vault';

export type ResolveResult =
	| { ok: true; absolutePath: string }
	| { ok: false; failure: ResolveFailure; message: string };

export function resolveAbsolutePath(app: App, file: TFile): ResolveResult {
	return parseResourcePath(app.vault.getResourcePath(file), file.name);
}

/**
 * A file name the way Obsidian spells it in the vault.
 *
 * Obsidian does not list a file under the exact name stored on disk. It
 * turns the two no-break spaces into ordinary spaces and composes accents
 * (NFC), and `file.name` is the result. The resource URL is built from the
 * stored name, untouched. So a name stored with its accents as separate
 * marks, which is how a Mac writes names and how Vietnamese is often typed,
 * reaches the check below as two different strings for one file, and upstream
 * declined every such file.
 *
 * This is the name half of Obsidian's `normalizePath`, read from Obsidian
 * 1.15.1. It is repeated here and not imported, so the parser stays free of
 * Obsidian at run time and its tests exercise the real rule. Nothing wider
 * is folded: compatibility forms, letter case and other spaces stay distinct,
 * as they do in the vault.
 */
export function vaultSpelling(name: string): string {
	return name.replace(/\u00A0|\u202F/g, ' ').normalize('NFC');
}

/**
 * The parser behind resolution, separated from Obsidian types so its edge
 * cases stay testable: this is the fragile surface, and a shape change here
 * must always fail closed.
 */
export function parseResourcePath(
	resourcePath: string,
	fileName: string,
): ResolveResult {
	const markerIndex = resourcePath.indexOf(CAPACITOR_FILE_MARKER);
	if (markerIndex === -1) {
		return {
			ok: false,
			failure: 'unrecognized-resource-url',
			message:
				'Could not find the file on disk; its resource URL has an unexpected shape. No handoff was made.',
		};
	}

	let encodedPath = resourcePath.slice(
		markerIndex + CAPACITOR_FILE_MARKER.length,
	);
	// Strip any query string. A literal '?' in a filename would truncate
	// here too, then fail the filename check below: a loud decline, never a
	// wrong navigation.
	const queryIndex = encodedPath.indexOf('?');
	if (queryIndex !== -1) encodedPath = encodedPath.slice(0, queryIndex);

	let absolutePath: string;
	try {
		absolutePath = encodedPath
			.split('/')
			.map((segment) => decodeURIComponent(segment))
			.join('/');
	} catch {
		return {
			ok: false,
			failure: 'decode-failed',
			message: 'Could not decode the file path. No handoff was made.',
		};
	}

	// The path must be absolute and its last segment must name the target
	// file. That rejects relative paths, file:// URLs, and a method that
	// ignored its argument and returned a base directory. The two names are
	// compared as Obsidian spells them, because the segment is the name on
	// disk and `fileName` is the name Obsidian derived from it.
	const lastSegment = absolutePath.split('/').pop() ?? '';
	if (
		!absolutePath.startsWith('/') ||
		vaultSpelling(lastSegment) !== vaultSpelling(fileName)
	) {
		return {
			ok: false,
			failure: 'validation-failed',
			message: `The resolved location does not point at ${fileName}. No handoff was made.`,
		};
	}

	// Only the proven local-vault container shape may navigate. Anything
	// else, including iCloud containers, declines here.
	const inLocalContainer =
		(absolutePath.startsWith('/var/') ||
			absolutePath.startsWith('/private/var/')) &&
		absolutePath.includes('/Containers/Data/Application/');
	if (!inLocalContainer) {
		return {
			ok: false,
			failure: 'non-local-vault',
			message:
				'This vault is not stored locally on the iPad. Etch supports local vaults only.',
		};
	}

	return { ok: true, absolutePath };
}
