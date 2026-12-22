import { invoke } from '@tauri-apps/api/core';
import type { LevelName } from '#lib/levels.svelte.ts';
import { listen } from '@tauri-apps/api/event';
import type { HistorySeries, Notice } from '../../sdk';
import { m } from '../paraglide/messages.js';
// Client of eria-ui-server. Everything goes through the single channel held
// by the Rust side of the app (PLAN §2.2), which keeps the session token: the
// interface sends requests and receives pushes, never touches the network.

export interface Property {
	title?: string;
	type?: string;
	unit?: string;
	minimum?: number;
	maximum?: number;
	enum?: unknown[];
	/** Values with their titles (`const` + `title`), preferred to `enum` for the labels. */
	oneOf?: { const?: unknown; title?: string }[];
	/** Array properties: the schema of each item (an `enum` makes a multiple choice). */
	items?: { type?: string; enum?: unknown[]; oneOf?: { const?: unknown; title?: string }[] };
	readOnly: boolean;
	observable: boolean;
	uriVariables?: Record<string, unknown>;
}

export interface Action {
	title?: string;
	input?: unknown;
}

/** What the viewer may do on a service (computed by the server). */
export interface Can {
	read: string[];
	write: string[];
	invoke: string[];
	/** Allowed with a confirmation (Face ID on a phone, AUTH-DESIGN §2.8). */
	confirm?: string[];
}

export interface Service {
	id: string;
	thing: string;
	capability: string;
	label: string;
	online: boolean;
	properties: Record<string, Property>;
	actions: Record<string, Action>;
	events?: Record<string, { title?: string }>;
	can?: Can;
	/** Rooms of its Thing (zones set by the admin). */
	rooms?: string[];
}

export type Listener = (value: unknown) => void;

export interface Profile {
	id: number;
	name: string;
	/** Access level 0-9 (lower = more rights, 9 = read only). */
	level?: number;
}

/** One function of a page (PLAN §5.00); its fields depend on its type. */
export type Element = {
	id: string;
	label?: string;
	hidden?: boolean;
	/** Forced widget tag. */
	widget?: string;
	/** Options per theme: {base: {…}, hex: {…}}. */
	options?: Record<string, Record<string, unknown>>;
} & (
	| { type: 'service'; thing: string; capability: string }
	| { type: 'property' | 'event'; thing: string; name: string }
	| { type: 'action'; thing: string; name: string; input?: unknown }
	| { type: 'app'; name: string }
);

/** A page (PLAN §5.000): a list of functions shown with the theme, aspect
 * and layout chosen at its creation, in one terminal profile. */
export interface Page {
	id: string;
	title: string;
	/** "" = Base. Theme, aspect and layout are fixed at creation. */
	theme: string;
	aspect: string;
	layout: string;
	version: number;
	elements: Element[];
	options: Record<string, Record<string, unknown>>;
	/** Its terminal profile, fixed at creation ("" or absent: the default one). */
	terminalProfile?: string;
}

/** Formats of a terminal profile: desktop fits the window, the others are fixed. */
export type ProfileFormat = 'desktop' | 'phone' | 'tablet' | 'wall-tablet' | 'tv';

/** A terminal profile: a set of pages with its start page, one theme and
 * aspect, for one format of screen; the admin gives each terminal one. */
export interface TerminalProfile {
	id: string;
	name: string;
	/** Format and theme are fixed at creation. */
	format: ProfileFormat;
	theme: string;
	/** Applied to all its pages, when their theme has it. */
	aspect: string;
	/** One of its pages, "" = its first. */
	homePage: string;
	/** What its terminals are for (CONTEXT-PAGES-DESIGN §4.1); by default from the format. */
	role?: TerminalRole;
}

export type TerminalRole = 'personal' | 'room' | 'shared' | 'task';

/** What the app shows (pushed by the server): every page, and the checked
 * themes they use. */
export interface Resources {
	pages: Page[];
	/** theme.json of each checked theme, by id. */
	themes: Record<string, import('../theme').ThemeManifest>;
	/** Why a theme was refused, by id (its pages show with Base). */
	themeErrors: Record<string, string>;
	/** The terminal profiles, the default one first. */
	terminalProfiles?: TerminalProfile[];
}

/** This terminal, as the relay describes it (from auth's configuration). */
export interface Terminal {
	id: string;
	name: string;
	/** Screen size chosen by the admin; "" = the detected one. */
	type: string;
	detectedType: string;
	/** The profile the admin gave it ("" = the default one). */
	terminalProfile?: string;
	/** Its owner (a phone's person, 0: none). */
	owner?: number;
}

/** A terminal record in auth (AUTH-DESIGN §1.2, §2.5). */
/** A requirement (AUTH-DESIGN §2.4): level per locality (local, remote,
 * outside; 0 = nobody) and, for a write or invoke, when a confirmation is
 * needed. */
export interface Rule {
	l: [number, number, number];
	c?: 'never' | 'outside' | 'remote' | 'always';
}

/** A journal line as auth keeps it (AUTH-DESIGN §4.5). */
export interface JournalLine {
	id: number;
	at: number; // unix seconds, auth's clock
	source: string; // auth, coordinateur, eria-ui-server-…, app:<id>
	type: string;
	subject?: string;
	object?: string;
	result: string; // ok, denied
	reason?: string;
	jti?: string;
	detail?: string;
	keep: number; // days: 30 or 365
}

export interface ThingRights {
	id: string;
	title: string;
	app: string; // id of the app that signs its description, "" none yet
	types: string[];
	seenTypes: string[];
	functions: string[];
	zones: string[];
	/** Seconds eria-ui-server keeps a set point the real state has not reached; 0 = its default (30 s). */
	setpointTimeout?: number;
	adopted: boolean;
	seen: number;
	rules: Record<string, Rule>;
	defaults: Record<string, Rule>;
	seenDefaults?: Record<string, Rule> | null; // what accepting the models of the last TD gives; absent: an auth too old to say
	effective: Record<string, Rule> | null;
	states?: Record<string, Record<string, Rule>>;
	groups?: GroupRights[]; // declared by its app (AUTH-DESIGN §2.4, groups)
}

/** A group of functions of one operation, ruled at once or function by function. */
export interface GroupRights {
	id: string;
	title: string;
	functions: string[];
	individual: boolean;
	rule: Rule | null; // the group's, null when individual
	pending: string[]; // new in a group set, without its rule until accepted
}

/** This phone's bio key as auth knows it: active, pending (the admin
 * confirms it), refused, or none (no biometry). print: 8 hex characters the
 * admin compares. */
export interface BioState {
	state: 'active' | 'pending' | 'refused' | 'none';
	since?: number;
	print?: string;
	/** The admin's phone: the YubiKey confirms its new key. */
	validator?: boolean;
}

/** This terminal's enrollment request (AUTH-DESIGN §1.2): the code it shows
 * until the admin types it, 10 min. */
export interface EnrollmentRequest {
	code: string;
	expires: number;
}

/** An admin request the admin's phone may validate (AUTH-DESIGN §3.5). */
export interface Validation {
	request: string;
	kind: 'admin-session' | 'order';
	/** The computer that asks. */
	origin: string;
	expires: number;
	/** An order to the coordinator: its verb and canonical facts (JSON). */
	verb?: string;
	facts?: string;
}

/** Enrollment of this terminal: none (ask), pending (its code waits for the
 * admin), expired (ask again), enrolled. */
export type EnrollmentState = 'none' | 'pending' | 'expired' | 'enrolled';

/** A failed request: its type (offline, refused, timeout, invalid, failed),
 * and seconds to wait when the profile is locked. */
export class OpError extends Error {
	constructor(
		message: string,
		readonly type: string,
		readonly retryAfter = 0
	) {
		super(message);
	}
}

/** What a widget receives: everything it may do with one Thing. */
export interface ThingHandle {
	readonly id: string;
	read(property: string): Promise<unknown>;
	write(property: string, value: unknown): Promise<void>;
	invoke(action: string, input?: unknown): Promise<unknown>;
	/** Calls back with the current value, then every change; returns the unsubscribe. */
	observe(property: string, listener: Listener): () => void;
	/** Calls back with each occurrence of an event; returns the unsubscribe. */
	subscribe(event: string, listener: Listener): () => void;
	/**
	 * Calls back with the set point of a property (the value an app asked for, kept by
	 * eria-ui-server until the real state reaches it), then each change; undefined when
	 * there is none. Only for a property the widget observes. Optional: absent from
	 * older apps and from the themes' mocks.
	 */
	observeSetpoint?(property: string, listener: Listener): () => void;
	/**
	 * This Thing's properties that service-history records and the person may see.
	 * Optional, like history(): absent from older apps and from the themes' mocks.
	 */
	recorded?(): Promise<string[]>;
	/**
	 * Recorded values of properties between two instants (unix seconds; `to`: now), at most
	 * `maxPoints` buckets (whole local days from one day up). Rights are the person's, checked
	 * by service-history: a series it refuses comes back `refused`.
	 */
	history?(properties: string[], from: number, to?: number, maxPoints?: number): Promise<HistorySeries[]>;
}

/** The Thing of service-history (README of the app). */
const HISTORY = 'urn:eria:service:history';
/** In flight at once, below the 16 eria-ui-server allows per app. */
const MAX_INFLIGHT = 12;

type Reply = { result?: unknown; error?: { type: string; message: string; retryAfter?: number } };

type Push =
	| { push: 'welcome'; profile: Profile | null; terminal: Terminal; level: number; signedIn: boolean; outside?: boolean }
	| { push: 'terminal'; terminal: Terminal }
	| { push: 'value'; thing: string; property: string; value: unknown }
	| { push: 'setpoint'; thing: string; property: string; value?: unknown }
	| { push: 'situation'; actives: string[] | null; incident: import('../situation').Incident | null }
	| { push: 'event'; thing: string; event: string; value: unknown }
	| { push: 'online'; thing: string; online: boolean }
	| { push: 'things-changed' | 'contexts-changed' | 'notices-changed' }
	| { push: string };

/** The local copy kept by the Rust side, shown before the server answers. */
export interface Cached {
	services: Service[] | null;
	resources: Resources | null;
	profile: Profile | null;
	terminal: Terminal | null;
}

export interface Found {
	name: string;
	url: string;
	/** The server's ERIA network (absent: the default one). */
	network?: string | null;
}

/** A server added on this terminal (one per ERIA network). */
export interface SavedServer {
	id: string;
	url: string;
	name: string;
	/** A color of the palette (servers.ts). */
	color: string;
	/** The server in use. */
	current: boolean;
}

/** How the client reaches the Rust side (replaced in tests). */
export interface Transport {
	call<T>(command: string, args?: Record<string, unknown>): Promise<T>;
	on<T>(event: string, handler: (payload: T) => void): void;
}

const tauri: Transport = {
	call: (command, args) => invoke(command, args),
	on: (event, handler) => void listen(event, (e) => handler(e.payload as never))
};

const key = (thing: string, property: string) => `${thing}\n${property}`;

/** The relay's and auth's terminal (screen, detectedScreen) as the screens use it. */
function toTerminal(t: {
	id: string;
	name: string;
	screen?: string;
	detectedScreen?: string;
	terminalProfile?: string;
	owner?: number;
}): Terminal {
	return {
		id: t.id,
		name: t.name,
		type: t.screen ?? '',
		detectedType: t.detectedScreen ?? '',
		terminalProfile: t.terminalProfile ?? '',
		owner: t.owner ?? 0
	};
}

export class EriaClient {
	#listeners = new Map<string, Set<Listener>>();
	#eventListeners = new Map<string, Set<Listener>>();
	#values = new Map<string, unknown>();
	#setpoints = new Map<string, unknown>();
	#setpointListeners = new Map<string, Set<Listener>>();
	#handles = new Map<string, ThingHandle>();
	// One read of the recorded series shared by the widgets asking at the same time.
	#series: Promise<{ thing: string; property: string }[] | null> | null = null;
	#inflight = 0;
	#waiting: (() => void)[] = [];
	/** Commands allowed with a confirmation, "thing/kind/name" (from the services' can). */
	#confirms = new Set<string>();
	#started = false;

	/** Who is signed in, sent by the server at each (re)connection. */
	onProfile: (profile: Profile | null) => void = () => {};
	/** Thing went on/offline. */
	onStatus: (thing: string, online: boolean) => void = () => {};
	/** Things appeared or vanished, or the contexts changed: re-read them. */
	onThingsChanged: () => void = () => {};
	/** The notifications changed (new, resolved, read elsewhere): re-read them. */
	onNoticesChanged: () => void = () => {};
	/** Active contexts and incident, for the choice of the home page's content (situation.svelte.ts). */
	onSituation: (situation: import('../situation').Situation) => void = () => {};
	/** Channel state, for the "reconnecting" notice. */
	onConnection: (connected: boolean) => void = () => {};
	/** Servers found on the LAN. */
	onServers: (servers: Found[]) => void = () => {};
	/** The server refused the channel (HTTP status): not an eria-ui-server. */
	onRefused: (status: number) => void = () => {};
	/** Theme, aspect and pages of the terminal, after each change. */
	onResources: (resources: Resources) => void = () => {};
	/** This terminal, at each connection and when the admin changes it. */
	onTerminal: (terminal: Terminal) => void = () => {};
	/** A version of the app checked and ready to install (AUTH-DESIGN §3.4). */
	onUpdate: (version: string) => void = () => {};
	/** The version ready to install, once checked; none on a phone. */
	updateReady(): Promise<string | null> {
		return this.transport.call('update_ready');
	}
	/** Installs the ready version; the app restarts. */
	async installUpdate() {
		await this.transport.call('install_update');
	}
	/** « Rechercher une mise à jour »: the server asks the coordinator now; the version
	 * ready to install (also told through onUpdate), null when up to date. */
	async checkUpdate(): Promise<string | null> {
		const version = await this.transport.call<string | null>('check_update');
		if (version) this.onUpdate(version);
		return version;
	}
	/** Connected through the outer eria-ui-server (from the VPN, AUTH-DESIGN §2.3). */
	onOutside: (outside: boolean) => void = () => {};
	/** Whether this terminal is enrolled with auth. */
	onEnrollment: (state: EnrollmentState) => void = () => {};

	constructor(private transport: Transport = tauri) {}

	/** Starts listening to the Rust side; observations are sent again at each
	 * reconnection. Returns the local copy, to show before the server answers. */
	async start(): Promise<{ cached: Cached; connected: boolean }> {
		if (!this.#started) {
			this.#started = true;
			const on = this.transport.on.bind(this.transport);
			on<Push>('eria://push', (msg) => this.#receive(msg));
			on<boolean>('eria://connection', (connected) => {
				this.onConnection(connected);
				// The server sends the set points again with the observations.
				if (!connected) for (const k of [...this.#setpoints.keys()]) this.#setpoint(k, undefined);
				if (connected) this.#observeAll();
			});
			on<Found[]>('eria://servers', (servers) => this.onServers(servers));
			on<number>('eria://refused', (status) => this.onRefused(status));
			on<Resources>('eria://resources', (resources) => this.onResources(resources));
			on<EnrollmentState>('eria://enrollment', (state) => this.onEnrollment(state));
			on<Profile | null>('eria://profile', (profile) => this.onProfile(profile));
			on<string>('eria://update', (version) => this.onUpdate(version));
		}
		const [cached, connected, enrollment] = await Promise.all([
			this.transport.call<Cached>('cached'),
			this.transport.call<boolean>('connected'),
			// Told before this interface listened (a phone starts it late).
			this.transport.call<EnrollmentState | null>('enrollment')
		]);
		if (enrollment) this.onEnrollment(enrollment);
		this.onConnection(connected);
		if (connected) this.#observeAll();
		return { cached, connected };
	}

	/** Chosen server address; null before the first choice. */
	server(): Promise<string | null> {
		return this.transport.call('server');
	}
	/** Uses the saved server with this address, else adds it (default name:
	 * its host; color: a free one). Rejects with the reason when unusable. */
	async setServer(url: string, name?: string, color?: string) {
		await this.transport.call('set_server', { url, name, color });
	}
	/** The servers added on this terminal. */
	savedServers(): Promise<SavedServer[]> {
		return this.transport.call('saved_servers');
	}
	/** Switches to a saved server: its session and local copy come back. */
	async useServer(id: string) {
		await this.transport.call('use_server', { id });
	}
	servers(): Promise<Found[]> {
		return this.transport.call('servers');
	}

	async #request<T>(op: string, fields: Record<string, unknown> = {}): Promise<T> {
		// eria-ui-server refuses past 16 requests in flight per app: a page
		// opening sends more at once, so the rest wait for a free slot.
		while (this.#inflight >= MAX_INFLIGHT) await new Promise<void>((free) => this.#waiting.push(free));
		this.#inflight++;
		try {
			const reply = await this.transport.call<Reply>('request', { req: { op, ...fields } });
			if (reply.error) throw new OpError(reply.error.message, reply.error.type, reply.error.retryAfter ?? 0);
			return reply.result as T;
		} finally {
			this.#inflight--;
			this.#waiting.shift()?.();
		}
	}

	async services(): Promise<Service[]> {
		const list: Service[] = await this.#request('services');
		this.#confirms = new Set(
			list.flatMap((s) => (s.can?.confirm ?? []).flatMap((n) => [`${s.thing}/property/${n}`, `${s.thing}/action/${n}`]))
		);
		return list;
	}

	/** A command the Thing takes only confirmed (AUTH-DESIGN §2.8): Face ID on
	 * this phone first, its confirm token sent with the command. */
	async #command(op: 'write' | 'invoke', thing: string, name: string, value: unknown) {
		const kind = op === 'write' ? 'property' : 'action';
		const confirm = this.#confirms.has(`${thing}/${kind}/${name}`)
			? await this.transport.call<string>('confirm', { thing, kind, name, input: value ?? null }).catch((e: unknown) => {
					// Only a phone has a bio key: say so on a computer rather than « Face ID changed ».
					if (!/iPhone|iPad/.test(navigator.userAgent) && String(e instanceof Error ? e.message : e).startsWith('no bio key')) {
						throw new Error(m.confirm_phone_only());
					}
					throw e;
				})
			: undefined;
		return this.#request(op, { thing, name, value, ...(confirm ? { confirm } : {}) });
	}
	/** Notifications the person on this terminal may see, newest first. */
	notices(): Promise<Notice[]> {
		return this.#request('notices');
	}
	markRead(ids: string[]): Promise<boolean> {
		return this.#request('markRead', { value: ids });
	}
	/** The names of the levels 1 to 9 (display only). */
	levels(): Promise<LevelName[]> {
		return this.#request('levels');
	}
	contexts(): Promise<{ id: string; label: string }[]> {
		return this.#request('contexts');
	}

	// --- auth, through the relay's tunnel (the Rust side keeps keys and tokens) ---

	/** Asks to enroll this terminal: the code to show the admin. */
	askEnrollment(): Promise<EnrollmentRequest> {
		return this.transport.call('ask_enrollment');
	}
	/** The open request's code, for a screen opened after it was asked. */
	enrollmentRequest(): Promise<EnrollmentRequest | null> {
		return this.transport.call('enrollment_request');
	}
	/** This phone's bio key; a key iOS voided (Face ID changed) is replaced
	 * at once by one waiting for the admin (AUTH-DESIGN §1.2). */
	bioState(): Promise<BioState> {
		return this.transport.call('bio_state');
	}
	/** Asks again for a bio key the admin refused. */
	bioRenew(): Promise<BioState> {
		return this.transport.call('bio_renew');
	}
	/** Whether this terminal signs in with Face ID or Touch ID (a phone, AUTH-DESIGN §2.5). */
	async hasBio(): Promise<boolean> {
		return (await this.bioState()).state === 'active';
	}
	/** Signs the phone's owner in: iOS shows its Face ID or Touch ID prompt. */
	async loginBio(): Promise<Profile> {
		try {
			return await this.transport.call<Profile>('login_bio');
		} catch (e) {
			const err = e as { type?: string; message?: string };
			throw new OpError(err.message ?? String(e), err.type ?? 'failed', 0);
		}
	}
	/** The admin's phone: the requests it may validate (rejects when it is no validator). */
	validations(): Promise<Validation[]> {
		return this.transport.call('validations');
	}
	/** The admin's phone validates a request: iOS shows Face ID with what it validates. */
	async validateAdmin(request: string) {
		await this.transport.call('validate_admin', { request });
	}

	signInProfiles(): Promise<Profile[]> {
		return this.transport.call('sign_in_names');
	}
	/** Rejects with OpError (refused + retryAfter while the terminal waits). */
	async login(profile: number, pin: string): Promise<Profile> {
		try {
			return await this.transport.call<Profile>('login', { profile, pin });
		} catch (e) {
			const err = e as { type?: string; message?: string; retryAfter?: number };
			throw new OpError(err.message ?? String(e), err.type ?? 'failed', err.retryAfter ?? 0);
		}
	}
	async logout() {
		await this.transport.call('logout');
	}
	#lastGesture = 0;
	/** A gesture keeps the session open (sent at most every 20 s). */
	gesture() {
		const now = Date.now();
		if (now - this.#lastGesture < 20_000) return;
		this.#lastGesture = now;
		void this.transport.call('gesture').catch(() => {});
	}


	/** One page: shared, or the profile's own. */
	page(id: string): Promise<Page> {
		return this.#request('page', { value: id });
	}
	/** Creates (no id) or updates a page; rejects when it changed meanwhile. */
	/** Creates (no id) or updates a page (level 0); theme, aspect and layout stay as created. */
	savePage(page: Omit<Page, 'id' | 'version'> & { id?: string; version?: number }): Promise<Page> {
		return this.#request('savePage', { value: page });
	}
	/** Sets the start page of a terminal profile (who may write its pages). */
	saveTerminalProfile(profile: TerminalProfile): Promise<TerminalProfile> {
		return this.#request('saveTerminalProfile', { value: profile });
	}
	/** A parent shows another configuration here ("" = this terminal's only): the server sends its pages. */
	async showProfile(id: string) {
		await this.#request('showProfile', { value: id });
	}
	/** Asks where, then saves a file (computers); false when the person cancels. */
	saveFile(name: string, contents: string): Promise<boolean> {
		return this.transport.call('save_file', { name, contents });
	}
	async deletePage(id: string) {
		await this.#request('deletePage', { value: id });
	}

	/** Type deduced from the screen, shown to the admin as "auto". */
	async reportType(type: string) {
		await this.#request('reportType', { value: type });
	}

	/** Same handle for the same Thing, so widgets don't resubscribe on re-render. */
	thing(id: string): ThingHandle {
		let handle = this.#handles.get(id);
		if (!handle) {
			handle = {
				id,
				read: (name) => this.#request('read', { thing: id, name }),
				write: async (name, value) => {
					await this.#command('write', id, name, value);
				},
				invoke: (name, value) => this.#command('invoke', id, name, value),
				observe: (p, l) => this.observe(id, p, l),
				subscribe: (e, l) => this.subscribe(id, e, l),
				observeSetpoint: (p, l) => this.observeSetpoint(id, p, l),
				recorded: async () => {
					this.#series ??= this.#request<{ thing: string; property: string }[] | null>('read', { thing: HISTORY, name: 'series' }).finally(
						() => (this.#series = null)
					);
					const all = await this.#series;
					return (all ?? []).filter((s) => s.thing === id).map((s) => s.property);
				},
				// `query` is a read: sent as is, never confirmed, so no #command.
				history: (properties, from, to, maxPoints) =>
					this.#request('invoke', {
						thing: HISTORY,
						name: 'query',
						value: { series: properties.map((property) => ({ thing: id, property })), from, to, maxPoints }
					})
			};
			this.#handles.set(id, handle);
		}
		return handle;
	}

	observe(thing: string, property: string, listener: Listener): () => void {
		const k = key(thing, property);
		let set = this.#listeners.get(k);
		if (!set) {
			set = new Set();
			this.#listeners.set(k, set);
			this.#follow('observe', thing, property);
		}
		set.add(listener);
		if (this.#values.has(k)) listener(this.#values.get(k));
		return () => {
			set.delete(listener);
			if (set.size === 0 && this.#listeners.get(k) === set) {
				this.#listeners.delete(k);
				this.#values.delete(k);
				this.#follow('unobserve', thing, property);
			}
		};
	}

	/** Calls back with the set point of a property, then each change (undefined: none). */
	observeSetpoint(thing: string, property: string, listener: Listener): () => void {
		const k = key(thing, property);
		let set = this.#setpointListeners.get(k);
		if (!set) {
			set = new Set();
			this.#setpointListeners.set(k, set);
		}
		set.add(listener);
		listener(this.#setpoints.get(k));
		return () => {
			set.delete(listener);
			if (set.size === 0 && this.#setpointListeners.get(k) === set) this.#setpointListeners.delete(k);
		};
	}

	#setpoint(k: string, value: unknown) {
		if (value === undefined) this.#setpoints.delete(k);
		else this.#setpoints.set(k, value);
		this.#setpointListeners.get(k)?.forEach((l) => l(value));
	}

	/** Calls back with each occurrence of a Thing's event; returns the unsubscribe. */
	subscribe(thing: string, event: string, listener: Listener): () => void {
		const k = key(thing, event);
		let set = this.#eventListeners.get(k);
		if (!set) {
			set = new Set();
			this.#eventListeners.set(k, set);
			this.#follow('subscribe', thing, event);
		}
		set.add(listener);
		return () => {
			set.delete(listener);
			if (set.size === 0 && this.#eventListeners.get(k) === set) {
				this.#eventListeners.delete(k);
				this.#follow('unsubscribe', thing, event);
			}
		};
	}

	#follow(op: 'observe' | 'unobserve' | 'subscribe' | 'unsubscribe', thing: string, name: string) {
		// Offline: sent again by #observeAll at the next connection.
		this.#request(op, { thing, name }).catch((e: OpError) => {
			if (e.type !== 'offline') console.warn('[eria]', op, thing, name, e.message);
		});
	}

	#observeAll() {
		for (const k of this.#listeners.keys()) {
			const [thing, property] = k.split('\n');
			this.#follow('observe', thing, property);
		}
		for (const k of this.#eventListeners.keys()) {
			const [thing, event] = k.split('\n');
			this.#follow('subscribe', thing, event);
		}
	}

	#receive(msg: Push) {
		switch (msg.push) {
			case 'welcome': {
				const { profile, terminal } = msg as { profile: Profile | null; terminal: Parameters<typeof toTerminal>[0] };
				this.onTerminal(toTerminal(terminal));
				this.onProfile(profile);
				this.onOutside((msg as { outside?: boolean }).outside === true);
				break;
			}
			case 'terminal':
				this.onTerminal(toTerminal((msg as { terminal: Parameters<typeof toTerminal>[0] }).terminal));
				break;
			case 'value': {
				const { thing, property, value } = msg as { thing: string; property: string; value: unknown };
				const k = key(thing, property);
				this.#values.set(k, value);
				this.#listeners.get(k)?.forEach((l) => l(value));
				break;
			}
			case 'setpoint': {
				const { thing, property, value } = msg as { thing: string; property: string; value?: unknown };
				this.#setpoint(key(thing, property), value);
				break;
			}
			case 'event': {
				const { thing, event, value } = msg as { thing: string; event: string; value: unknown };
				this.#eventListeners.get(key(thing, event))?.forEach((l) => l(value));
				break;
			}
			case 'online': {
				const { thing, online } = msg as { thing: string; online: boolean };
				this.onStatus(thing, online);
				break;
			}
			case 'things-changed':
			case 'contexts-changed':
				this.onThingsChanged();
				break;
			case 'notices-changed':
				this.onNoticesChanged();
				break;
			case 'situation': {
				const { actives, incident } = msg as { actives: string[] | null; incident: import('../situation').Incident | null };
				this.onSituation({ actives, incident });
				break;
			}
		}
	}
}

export const client = new EriaClient();
