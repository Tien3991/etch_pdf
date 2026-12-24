import { App, Notice, TFile } from 'obsidian';
import { EtchLog } from './log';
import { resolveAbsolutePath } from './resolve';
import { armWitnessRecord, WitnessRecord } from './witness';

/**
 * The two handoff routes, both plain web navigation. Selection is a setting,
 * nothing is retried after a failure, and a handoff fires exactly one
 * navigation. The single automatic behavior is the size limit below, which
 * picks a route before anything is attempted rather than after something
 * failed, and which does nothing until the user sets it.
 */
export const ROUTE_IDS = ['shareddocuments', 'file'] as const;

export type RouteId = (typeof ROUTE_IDS)[number];

/**
 * Dropdown labels, in display order with the default first. They live beside
 * the route ids so a third route cannot compile without its label.
 */
export const ROUTE_LABELS: Record<RouteId, string> = {
	shareddocuments: 'Files viewer (default)',
	file: 'Preview',
};

/**
 * Where this fork leaves upstream: the size at which Preview gives way to
 * the Files viewer is the user's to set, and there is none until they do.
 *
 * Upstream fixes it at 4 MiB. In its wave 3 session, 2026-08-11 on iPadOS
 * 26.5.2, Preview wrote nothing on two several-hundred-page PDFs across nine
 * handoffs: an 18 MB file and a 243 MB file, one window 34 minutes long. The
 * Files viewer wrote both, every attempt, within seconds. A 1 MB PDF and
 * four images round-tripped through Preview in the same session. Bytes are a
 * proxy for that failure, which tracks page count better, so where the line
 * belongs depends on the documents; the "Size limit for Preview" setting
 * holds it. With no limit, choosing Preview for a long PDF accepts the risk,
 * and the settings copy and the README say so.
 *
 * A megabyte here is a million bytes, the way the Files app counts, since
 * that is where a file's size is read on an iPad.
 */
export const BYTES_PER_MB = 1_000_000;

/**
 * The limit crosses the same data boundary as the route: data.json is
 * hand-editable and syncs between devices, and the settings field hands over
 * whatever was typed. Anything that is not a positive number means no limit,
 * which is 0 here.
 */
export function normalizeLimitMb(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0
		? value
		: 0;
}

export interface RouteDecision {
	route: RouteId;
	/** True when the size limit moved this handoff off the chosen route. */
	overridden: boolean;
}

/**
 * Picks the route before anything is attempted. Not a fallback: nothing is
 * retried, nothing is chained, and one navigation fires per gesture
 * (engineering rule 6).
 *
 * With no limit (0), the setting is the whole decision and the size plays no
 * part. With one, the size comes from Obsidian's cached file stat, which is
 * what makes it free, and which means it can lag the file on disk. Only a
 * size known to be within the limit keeps the Preview route, so a stat that
 * is missing, unreadable, or nonsense sends the handoff to the viewer that
 * does not lose ink. The asymmetry is upstream's and deliberate: guessing
 * wrong toward the Files viewer costs two taps, and guessing wrong toward
 * Preview costs the markup.
 */
export function chooseRoute(
	selected: RouteId,
	sizeBytes: number,
	limitMb: number,
): RouteDecision {
	if (selected !== 'file' || !(limitMb > 0)) {
		return { route: selected, overridden: false };
	}
	const knownWithin =
		Number.isFinite(sizeBytes) &&
		sizeBytes >= 0 &&
		sizeBytes <= limitMb * BYTES_PER_MB;
	if (!knownWithin) {
		return { route: 'shareddocuments', overridden: true };
	}
	return { route: selected, overridden: false };
}

/**
 * The route value crosses a data boundary: data.json is hand-editable and
 * syncs between devices. Both readers of that file guard with this. A
 * `share-sheet` value from a pre-0.1.0 install falls back to the default
 * here, so no migration code is needed.
 */
export function isRouteId(value: unknown): value is RouteId {
	return (
		typeof value === 'string' &&
		(ROUTE_IDS as readonly string[]).includes(value)
	);
}

export interface HandoffContext {
	app: App;
	log: EtchLog;
	/** What the setting says. The size limit can move a handoff off it. */
	route: RouteId;
	/** The "Size limit for Preview" setting, in megabytes; 0 for none. */
	previewLimitMb: number;
	/** Persist the armed witness record; resolves once the write completes. */
	arm: (record: WitnessRecord) => Promise<void>;
	/**
	 * Runs once the navigation has fired, in the same task, so it is done
	 * before iPadOS takes Obsidian off screen. A handoff that is declined
	 * never reaches it. This fork's addition: the setting that closes the
	 * file in Obsidian hangs here.
	 */
	afterNavigate?: () => void;
}

/** Percent-encode every path segment, keeping the separators. */
export function encodePathSegments(absolutePath: string): string {
	return absolutePath.split('/').map(encodeURIComponent).join('/');
}

interface HandoffPlan {
	/** What fires, recorded in the debug log before navigating. */
	description: string;
	navigate: () => void;
}

/** How the URL is handed to the OS. Route 1 opens, route 2 assigns. */
export type NavigationKind = 'open' | 'assign';

export interface HandoffTarget {
	url: string;
	kind: NavigationKind;
	/** Logged verbatim before navigating, so the log names what fired. */
	description: string;
}

/**
 * The two URLs are the product, so they are built by a pure function the
 * tests can pin. The description strings are the ones the device logs carry;
 * changing them breaks continuity with the archived session logs.
 */
export function buildHandoffTarget(
	route: RouteId,
	encodedPath: string,
): HandoffTarget {
	if (route === 'file') {
		const url = `file://${encodedPath}`;
		return { url, kind: 'open', description: `window.open("${url}")` };
	}
	const url = `shareddocuments://${encodedPath}`;
	return {
		url,
		kind: 'assign',
		description: `window.location.href = "${url}"`,
	};
}

export async function performHandoff(
	context: HandoffContext,
	file: TFile,
): Promise<void> {
	const { app, log } = context;

	const decision = chooseRoute(
		context.route,
		file.stat.size,
		context.previewLimitMb,
	);
	const plan = await buildPlan(context, file, decision.route);
	if (!plan) return;

	// No notice, where upstream has one: the limit is the user's own, so
	// the viewer that opens is the one they asked for at this size.
	if (decision.overridden) {
		await log.line(
			`size limit: ${file.path} is ${file.stat.size} bytes, over ${context.previewLimitMb} MB, using ${decision.route} instead of ${context.route}`,
		);
	}

	// Arm and persist the witness before the navigation fires; the webview
	// may not survive the trip. Verification is a debug aid, so failing to
	// arm it costs the check and not the handoff: the path is already
	// resolved and validated here, and hashing a very large file is the
	// likeliest way to fail. The user is told the check is unavailable.
	try {
		const record = await armWitnessRecord(app, file.path);
		await context.arm(record);
		await log.line(
			`witness armed: ${record.vaultPath} size=${record.size} mtime=${record.mtime} sha256=${record.sha256}`,
		);
	} catch (error) {
		new Notice('Handing off without verification.');
		await log.error(`witness arm failed for ${file.path}`, error);
	}
	await log.line(`route ${decision.route}: ${plan.description}`);

	plan.navigate();
	context.afterNavigate?.();
}

/**
 * The chosen route is passed in rather than read from the context, so the
 * only route in scope here is the effective one.
 */
async function buildPlan(
	context: Omit<HandoffContext, 'route'>,
	file: TFile,
	route: RouteId,
): Promise<HandoffPlan | null> {
	const { app, log } = context;

	const resolved = resolveAbsolutePath(app, file);
	if (!resolved.ok) {
		new Notice(resolved.message);
		await log.error(
			`path resolution failed (${resolved.failure}) for ${file.path}`,
		);
		return null;
	}
	await log.line(`resolved ${file.path} -> ${resolved.absolutePath}`);

	const target = buildHandoffTarget(route, encodePathSegments(resolved.absolutePath));
	return {
		description: target.description,
		navigate: () => {
			if (target.kind === 'open') {
				window.open(target.url);
			} else {
				window.location.href = target.url;
			}
		},
	};
}
