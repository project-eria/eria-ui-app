// A pretend device for the « Ajouter » window's previews: plausible values
// drawn from its properties' descriptions, so the window sends no request
// to the house and its previews never fail.
import type { HistorySeries } from '../../sdk';
import type { Property, Service, ThingHandle } from '../client/eria';

/** A value that fits the property's description. */
export function sampleValue(p: Property): unknown {
	const choice = p.oneOf?.[0]?.const ?? p.enum?.[0];
	if (choice !== undefined) return choice;
	if (p.type === 'boolean') return true;
	if (p.type === 'number' || p.type === 'integer') {
		const v = p.minimum !== undefined && p.maximum !== undefined ? (p.minimum + p.maximum) / 2 : p.unit === '%' ? 50 : 21;
		return p.type === 'integer' ? Math.round(v) : v;
	}
	if (p.type === 'string') return p.title ?? '';
	return undefined;
}

/** Units that only add up: their history is what was used, not a level. */
const counted = ['l', 'm³', 'Wh', 'kWh'];

/** A day-like curve around the sample value. */
function sampleSeries(property: string, p: Property | undefined, from: number, to: number): HistorySeries {
	const v = Number(p && sampleValue(p)) || 0;
	const counter = counted.includes(p?.unit ?? '');
	const points = Array.from({ length: 12 }, (_, i) => {
		const t = from + ((to - from) * i) / 12;
		const wave = Math.sin(i / 1.9 - 2);
		const avg = v * (1 + 0.08 * wave);
		return counter ? [t, v, 12 + Math.round(8 * wave)] : [t, avg, avg, avg];
	});
	return { property, kind: counter ? 'counter' : 'gauge', points };
}

/** A Thing answering from samples: nothing is sent, commands do nothing. */
export function sampleThing(service: Service): ThingHandle {
	const value = (name: string) => (service.properties[name] ? sampleValue(service.properties[name]) : undefined);
	return {
		id: service.thing,
		read: async (name) => value(name),
		write: async () => {},
		invoke: async () => undefined,
		observe: (name, listener) => {
			listener(value(name));
			return () => {};
		},
		subscribe: () => () => {},
		recorded: async () => [],
		history: async (properties, from, to = Date.now() / 1000) => properties.map((name) => sampleSeries(name, service.properties[name], from, to))
	};
}

/** The widget given a pretend Thing, in Base's spec or inside a theme's preview element. */
export function withSample<T extends { props: Record<string, unknown> }>(look: T, service: Service): T {
	const thing = sampleThing(service);
	const swap = (spec?: { props: Record<string, unknown> }) => spec && { ...spec, props: { ...spec.props, thing } };
	const element = look.props.element as { spec?: { props: Record<string, unknown> } } | undefined;
	if (element) return { ...look, props: { ...look.props, element: { ...element, spec: swap(element.spec) } } };
	return { ...look, props: { ...look.props, thing } };
}
