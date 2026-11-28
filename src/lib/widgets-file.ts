// The widgets of a page in a file (« Exporter / Importer les widgets »): their
// list, in order, with their options and contexts, copied to another page of
// the same theme to save time. Imported ones lose their chosen cell, so the
// page places them in its zone.
import type { Element, Page } from './client/eria';
import { newId } from './elements';

const KIND = 'eria-widgets';
const TYPES = new Set(['service', 'property', 'event', 'action', 'app']);
/** Beyond, the file is refused: no page holds that many widgets. */
const MAX_ELEMENTS = 500;

export class WidgetsFileError extends Error {
	constructor(readonly reason: 'unreadable' | 'theme' | 'empty') {
		super(reason);
	}
}

/** The file of a page's widgets (JSON, readable by a person). */
export function widgetsFile(page: Pick<Page, 'theme' | 'elements'>): string {
	const elements = page.elements.map(({ id: _id, ...rest }) => rest);
	return JSON.stringify({ kind: KIND, version: 1, theme: page.theme, elements }, null, '\t') + '\n';
}

/** The widgets of a file, for a page of `theme` whose rules are `rules`: new
 * ids, no chosen cell, only the contexts this page has (none left: shown
 * under every rule). Throws WidgetsFileError. */
export function readWidgets(text: string, theme: string, rules: string[]): Element[] {
	let file: unknown;
	try {
		file = JSON.parse(text);
	} catch {
		throw new WidgetsFileError('unreadable');
	}
	const f = file as { kind?: unknown; version?: unknown; theme?: unknown; elements?: unknown };
	if (f?.kind !== KIND || f.version !== 1 || !Array.isArray(f.elements) || f.elements.length > MAX_ELEMENTS) throw new WidgetsFileError('unreadable');
	if (f.theme !== theme) throw new WidgetsFileError('theme');
	const valid = f.elements.filter(
		(e): e is Omit<Element, 'id'> => !!e && typeof e === 'object' && TYPES.has((e as { type?: unknown }).type as string) && optionsOk((e as { options?: unknown }).options)
	);
	if (!valid.length) throw new WidgetsFileError('empty');
	return valid.map((e) => {
		const options = structuredClone(e.options ?? {});
		if (theme && options[theme]) delete options[theme].cell;
		const kept = Array.isArray(options.base?.rules) ? (options.base.rules as unknown[]).filter((r) => typeof r === 'string' && rules.includes(r)) : undefined;
		if (kept?.length) options.base!.rules = kept;
		else if (options.base) delete options.base.rules;
		return { ...e, options, id: newId() } as Element;
	});
}

/** Options are per theme, each an object. */
const optionsOk = (o: unknown) =>
	o === undefined || (!!o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every((v) => !!v && typeof v === 'object' && !Array.isArray(v)));
