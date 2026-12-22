// A pretend device for the « Ajouter » window's previews: plausible values
// drawn from its properties' descriptions, so the window sends no request
// to the house and its previews never fail.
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
		history: async () => []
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
