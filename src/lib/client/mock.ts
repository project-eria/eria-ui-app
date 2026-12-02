// A pretend house for running the interface in a plain browser (dev only,
// outside Tauri): Tauri's mockIPC answers the Rust commands and the channel
// ops from the data below, so axe and keyboard checks can run on every
// screen (REPORT.md). Never bundled in a release: imported from +layout only
// when import.meta.env.DEV and no Tauri runtime.
import { mockIPC } from '@tauri-apps/api/mocks';
import { emit } from '@tauri-apps/api/event';
import type { Page, Profile, Service, Terminal } from './eria';
import type { Notice } from '../../sdk';

const ro = (type: string, extra: object = {}) => ({ type, readOnly: true, observable: true, ...extra });
const rw = (type: string, extra: object = {}) => ({ type, readOnly: false, observable: true, ...extra });

const services: Service[] = [
	{ id: 'urn:salon#LightDimmer', thing: 'urn:salon', capability: 'LightDimmer', label: 'Salon', online: true, properties: { on: ro('boolean'), brightness: ro('integer', { unit: '%', minimum: 0, maximum: 100 }) }, actions: { toggle: {}, fade: { input: {} } } },
	{ id: 'urn:cuisine#LightBasic', thing: 'urn:cuisine', capability: 'LightBasic', label: 'Cuisine', online: true, properties: { on: ro('boolean') }, actions: { toggle: {} } },
	{ id: 'urn:volet#ShutterPosition', thing: 'urn:volet', capability: 'ShutterPosition', label: 'Volet sud', online: true, properties: { open: ro('boolean'), position: ro('integer', { unit: '%', minimum: 0, maximum: 100 }) }, actions: { open: {}, close: {}, stop: {} } },
	{ id: 'urn:garage#GarageDoor', thing: 'urn:garage', capability: 'GarageDoor', label: 'Garage', online: false, properties: { open: ro('boolean'), moving: ro('boolean'), closed: ro('boolean') }, actions: { toggle: {} } },
	{ id: 'urn:temp#TemperatureSensor', thing: 'urn:temp', capability: 'TemperatureSensor', label: 'Température salon', online: true, properties: { temperature: ro('number', { title: 'Température', unit: '°C' }), humidity: ro('number', { title: 'Humidité', unit: '%' }) }, actions: {} },
	{ id: 'urn:sonnette#generic', thing: 'urn:sonnette', capability: 'generic', label: 'Sonnette', online: true, properties: { volume: rw('integer', { title: 'Volume', minimum: 0, maximum: 10 }) }, actions: { ring: { title: 'Sonner' } }, events: { pressed: { title: 'Appui' } } }
];

const values: Record<string, unknown> = {
	'urn:salon/on': true, 'urn:salon/brightness': 70, 'urn:cuisine/on': false, 'urn:volet/open': true, 'urn:volet/position': 40,
	'urn:temp/temperature': 21.4, 'urn:temp/humidity': 48, 'urn:sonnette/volume': 6
};

let pages: Page[] = [
	{
		id: 'rdc', title: 'Rez-de-chaussée', theme: '', aspect: 'ardoise', layout: 'grid', version: 1, options: {},
		elements: [
			{ id: 'e1', type: 'service', thing: 'urn:salon', capability: 'LightDimmer', options: { base: { variant: 'tile', size: [2, 2] } } },
			{ id: 'e2', type: 'service', thing: 'urn:cuisine', capability: 'LightBasic' },
			{ id: 'e3', type: 'service', thing: 'urn:temp', capability: 'TemperatureSensor', options: { base: { variant: 'full', size: [2, 2] } } },
			{ id: 'e4', type: 'service', thing: 'urn:volet', capability: 'ShutterPosition', options: { base: { variant: 'tile', size: [2, 2] } } },
			{ id: 'e5', type: 'service', thing: 'urn:garage', capability: 'GarageDoor' },
			{ id: 'e6', type: 'event', thing: 'urn:sonnette', name: 'pressed', options: { base: { size: [2, 1] } } },
			{ id: 'e7', type: 'service', thing: 'urn:disparu', capability: 'LightBasic', label: 'Lampe disparue' }
		]
	},
	{ id: 'etage', title: 'Étage', theme: '', aspect: 'contraste-dark', layout: 'columns', version: 1, options: {}, elements: [{ id: 'e1', type: 'service', thing: 'urn:volet', capability: 'ShutterPosition' }] }
];

let profiles: Required<Profile>[] = [
	{ id: 1, name: 'Administration', level: 0 },
	{ id: 2, name: 'Cédric', level: 1 },
	{ id: 3, name: 'Anne', level: 2 }
];

// What the relay says of this terminal.
const terminals: Terminal[] = [{ id: 't1', name: 'Mac', type: '', detectedType: 'desktop', homePage: '' }];

let me: Profile | null = profiles[1];
const resources = () => ({ pages, themes: {}, themeErrors: {} });

// The level names auth keeps (AUTH-DESIGN §2.1's).
let levels = [
	{ level: 1, name: 'Parents' },
	{ level: 2, name: 'Enfants' },
	{ level: 3, name: 'Amis' },
	{ level: 4, name: 'Prestataires' },
	{ level: 9, name: 'Invité' }
];

function op(req: Record<string, unknown>): unknown {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const v = req.value as any; // loose on purpose: pretend data
	switch (req.op) {
		case 'services':
			return services;
		case 'contexts':
			return [{ id: 'soir', label: 'Soirée' }];
		case 'levels':
			return levels;
		case 'notices':
			return notices.filter((n) => n.audience === 'all' || (me?.level ?? 9) < 9);
		case 'markRead':
			for (const n of notices) if (v.includes(n.id)) n.read = true;
			return true;
		case 'page':
			return pages.find((p) => p.id === v);
		case 'pages':
			return pages;
		case 'savePage': {
			const page = v as unknown as Page;
			const saved = { ...page, id: page.id || crypto.randomUUID(), version: (page.version ?? 0) + 1 };
			pages = page.id ? pages.map((p) => (p.id === page.id ? saved : p)) : [...pages, saved];
			void emit('eria://resources', resources());
			return saved;
		}
		case 'deletePage':
			pages = pages.filter((p) => p.id !== v);
			void emit('eria://resources', resources());
			return true;
		case 'read':
			return values[`${req.thing}/${req.name}`];
		case 'observe':
			queueMicrotask(() => void emit('eria://push', { push: 'value', thing: req.thing, property: req.name, value: values[`${req.thing}/${req.name}`] }));
			return true;
		default:
			return true;
	}
}

// A version asking one grant more than the deployment held (step 4b).
const versionGrants = (verb: string) =>
	['deployApp', 'setAppVersion'].includes(verb) ? { grants: ['thing:urn:eria:dummy:rdc:garage:invoke', 'thing:urn:eria:dummy:technique:piscine:read'], grantsAdded: ['thing:urn:eria:dummy:rdc:garage:invoke'] } : {};
// Servers added on this pretend terminal (the Rust store).
let saved: { id: string; url: string; name: string; color: string; current: boolean }[] = [
	{ id: 's1', url: 'http://localhost:8090', name: 'Maison', color: 'blue', current: true },
	{ id: 's2', url: 'http://localhost:8091', name: 'Dummy', color: 'orange', current: false }
];

export function mockRust() {
	// ?enroll: this pretend terminal is not enrolled yet.
	if (location.search.includes('enroll')) setTimeout(() => void emit('eria://enrollment', 'none'), 500);
	mockIPC(
		(cmd, args) => {
			const a = args as Record<string, unknown>;
			switch (cmd) {
				case 'cached':
					return { services, resources: resources(), profile: me, terminal: terminals[0] };
				case 'connected':
					setTimeout(() => void emit('eria://push', { push: 'welcome', profile: me, terminal: terminals[0] }));
					return true;
				case 'server':
					return saved.find((s) => s.current)?.url || null;
				// eria-ui-admin's Devices: the same Things, with HTTP forms
				case 'servers':
					return [
						{ name: 'ERIA maison', url: 'http://localhost:8090', network: null },
						{ name: 'ERIA atelier', url: 'http://192.168.1.42:8090', network: 'atelier' },
						{ name: 'ERIA chalet', url: 'http://192.168.1.77:8090', network: null }
					];
				case 'saved_servers':
					return saved.map((s) => ({ ...s }));
				case 'use_server':
					saved = saved.map((s) => ({ ...s, current: s.id === a.id }));
					return null;
				case 'update_ready':
					return '0.6.0'; // a checked version waits
				case 'install_update':
					return null;
				// auth, through the relay's tunnel (Rust side)
				case 'sign_in_names':
					return profiles.filter((p) => p.level > 0).map(({ id, name }) => ({ id, name }));
				case 'login':
					if (a.pin !== '4827') throw { type: 'refused', message: 'wrong PIN' };
					me = profiles.find((p) => p.id === a.profile) ?? null;
					void emit('eria://profile', me);
					return me;
				case 'logout':
					me = null;
					void emit('eria://profile', null);
					return null;
				case 'profile':
					return me;
				case 'enrollment':
					return location.search.includes('enroll') ? 'none' : 'enrolled';
				case 'bio_state':
				case 'bio_renew': {
					// ?bio: active; ?bio=pending|refused: Face ID changed.
					const q = new URLSearchParams(location.search).get('bio');
					if (q === null) return { state: 'none' };
					return { state: q || 'active', since: Date.now() / 1000 - 300, print: '3F9A21C4' };
				}
				case 'login_bio':
					me = profiles[1] ?? null;
					void emit('eria://profile', me);
					return me;
				case 'validations':
					if (!location.search.includes('bio')) throw 'denied';
					return [
						{ request: 'q1', kind: 'admin-session', origin: 'MacOS25', expires: Date.now() / 1000 + 280 },
						{ request: 'o1', kind: 'order', origin: 'MacOS25', expires: Date.now() / 1000 + 280, verb: 'setAppVersion', facts: JSON.stringify({ app: 'service-weather', version: '1.4.0', configHash: '9f86d081884c7d65', assets: { 'linux/arm64': { sha256: '51d1d871a4bc0149' } }, ...versionGrants('setAppVersion') }) }
					];
				case 'validate_admin':
					return null;
				case 'ask_enrollment':
					return { code: 'K7Q2X', expires: Date.now() / 1000 + 600 };
				case 'enrollment_request':
					return null;
				case 'gesture':
					return null;
				case 'request':
					try {
						return { result: op(a.req as Record<string, unknown>) };
					} catch (e) {
						return { error: e };
					}
				default:
					return null;
			}
		},
		{ shouldMockEvents: true }
	);
}

/** Demo notifications for the DEV mock, as eria-ui-server gives them. */
const min = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const notices: Notice[] = [
	{ id: 'n1', source: 'house', severity: 'alert', title: 'Porte du garage ouverte', body: 'Ouverte depuis 20 minutes.', at: min(3), read: false, audience: 'profile', thing: 'urn:garage' },
	{ id: 'n2', source: 'admin', severity: 'info', title: 'Coupure d’eau jeudi', body: 'De 9 h à 12 h, travaux dans la rue.', at: min(90), read: false, audience: 'all' },
	{ id: 'n3', source: 'system', severity: 'warning', title: 'Capteur de la cave hors ligne', body: 'Plus de nouvelles depuis 2 heures.', at: min(130), read: true, audience: 'profile', resolved: min(20) },
	{ id: 'n4', source: 'house', severity: 'info', title: 'Filtre de la VMC', body: 'À remplacer dans 12 jours.', at: min(60 * 26), read: true, audience: 'profile' }
];
