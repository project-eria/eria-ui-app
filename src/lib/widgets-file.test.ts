import { expect, test } from 'vitest';
import type { Element } from './client/eria';
import { readWidgets, widgetsFile, WidgetsFileError } from './widgets-file';

const elements: Element[] = [
	{ id: 'a', type: 'service', thing: 'urn:volet', capability: 'ShutterPosition', options: { base: { rules: ['morning', 'guests'] }, hex: { cell: [1, 0], icon: 'blinds' } } },
	{ id: 'b', type: 'app', name: 'navigation', options: { base: { rules: ['absence'] } } }
];

test('a page exported then imported: same widgets, new ids, no chosen cell, only known contexts', () => {
	const text = widgetsFile({ theme: 'hex', elements });
	const back = readWidgets(text, 'hex', ['morning']);
	expect(back).toHaveLength(2);
	expect(back.map((e) => e.id)).not.toContain('a');
	expect(back[0].options).toEqual({ base: { rules: ['morning'] }, hex: { icon: 'blinds' } });
	// No context of this page left: shown under every rule.
	expect(back[1].options).toEqual({ base: {} });
	// The page's own elements are untouched.
	expect(elements[0].options?.hex?.cell).toEqual([1, 0]);
});

test('a file of another theme, or not a widgets file, is refused', () => {
	const reason = (text: string, theme = 'hex') => {
		try {
			readWidgets(text, theme, []);
		} catch (e) {
			return (e as WidgetsFileError).reason;
		}
	};
	expect(reason(widgetsFile({ theme: 'hex', elements }), '')).toBe('theme');
	expect(reason('not json')).toBe('unreadable');
	expect(reason('{"kind":"other","version":1,"theme":"hex","elements":[]}')).toBe('unreadable');
	expect(reason('{"kind":"eria-widgets","version":1,"theme":"hex","elements":[{"type":"bogus"},{"type":"app","options":[1]}]}')).toBe('empty');
});
