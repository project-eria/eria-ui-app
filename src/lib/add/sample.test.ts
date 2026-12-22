import { expect, test } from 'vitest';
import { withSample } from './sample';
import type { Service } from '../client/eria';

const lamp: Service = {
	id: 'urn:l#LightDimmer', thing: 'urn:l', capability: 'LightDimmer', label: 'Lampe', online: true, actions: {},
	properties: { on: { type: 'boolean', readOnly: true, observable: true }, brightness: { type: 'integer', minimum: 0, maximum: 100, readOnly: true, observable: false } }
};

test('previews follow a pretend Thing, in Base and in a theme preview', async () => {
	const real = { id: 'urn:l' };
	const base = withSample({ tag: 'eria-light', props: { thing: real } }, lamp);
	const themed = withSample({ tag: 'hex-preview', props: { element: { spec: { tag: 'hex-light', props: { thing: real } } } } }, lamp);
	for (const thing of [base.props.thing, (themed.props.element as { spec: { props: { thing: unknown } } }).spec.props.thing] as never[]) {
		expect(thing).not.toBe(real);
		const seen: unknown[] = [];
		(thing as { observe: (p: string, l: (v: unknown) => void) => void }).observe('on', (v) => seen.push(v));
		expect(seen).toEqual([true]);
		expect(await (thing as { read: (p: string) => Promise<unknown> }).read('brightness')).toBe(50);
	}
});
