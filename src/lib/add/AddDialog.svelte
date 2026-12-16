<!--
	The « Ajouter » window (PLAN §2.2, widgets organisation): the devices by
	room, each with every widget that can draw it in the slot being filled,
	drawn as the page will show it. Choosing a widget adds it: no other step.
	A device's functions (one element each, with a data widget) unfold under it.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { groups, highlight, inGroup, match, type AddDevice, type Added } from './addable';
	import { followStates } from './states.svelte';

	type Look = { tag: string; props: Record<string, unknown> };

	let {
		open = $bindable(false),
		title,
		devices,
		hidden,
		stay,
		preview,
		onadd,
		onundo
	}: {
		open: boolean;
		/** « Ajouter dans « Salon » ». */
		title: string;
		devices: AddDevice[];
		/** Devices the page's theme cannot show at all. */
		hidden: number;
		/** No slot to fill: the window stays open, to add several elements. */
		stay: boolean;
		/** The widget drawn for an element, small, inert. */
		preview?: (added: Added) => Look | undefined;
		onadd: (added: Added) => void;
		/** Takes back the last element added while the window stayed open. */
		onundo: () => void;
	} = $props();

	let query = $state('');
	/** The device whose functions are unfolded. */
	let unfolded = $state('');
	/** Name of the last element added while the window stays open. */
	let last = $state('');

	// States of the moment, followed only while the window is open.
	let states = $state<ReturnType<typeof followStates>>();
	$effect(() => {
		if (!open) return;
		const f = untrack(() => followStates(devices.flatMap((d) => (d.service ? [d.service] : []))));
		states = f;
		return () => {
			f.stop();
			states = undefined;
		};
	});
	// A fresh window each time.
	$effect(() => {
		if (open) untrack(() => ((query = ''), (unfolded = ''), (last = '')));
	});

	/** One widget that can be added: what it adds, its name and how it looks. */
	type Pick = { key: string; name: string; added: Added; look?: Look };
	const pick = (key: string, name: string, added: Added): Pick => ({ key, name, added, look: preview?.(added) });

	// Every device with what the slot accepts of it; the others join the hidden ones.
	const rows = $derived(
		devices
			.map((d) => ({
				d,
				looks: d.element ? d.widgets.filter((w) => w.available).map((w) => pick(w.tag, w.name, { element: d.element!, widget: w.tag })) : [],
				fns: d.functions.flatMap((f) => {
					const widgets = f.widgets.filter((w) => w.available);
					return widgets.map((w) => pick(`${f.id}/${w.tag}`, widgets.length > 1 ? `${f.name} · ${w.name}` : f.name, { element: f.element, widget: w.tag }));
				})
			}))
			.filter((r) => r.looks.length || r.fns.length)
	);
	const masked = $derived(hidden + devices.length - rows.length);
	const found = $derived(rows.filter((r) => match(r.d, query).device));
	const sections = $derived(groups(found.map((r) => r.d)).map((g) => ({ ...g, rows: found.filter((r) => inGroup(r.d, g.id)) })));

	/** A device without device widget shows its functions; so does one the search found by a function. */
	const showsFns = (r: (typeof rows)[number]) => !r.looks.length || unfolded === r.d.id || !!match(r.d, query).fn;

	function add(d: AddDevice, p: Pick) {
		onadd(p.added);
		if (stay) last = p.added.element.type === 'service' ? d.name : `${p.name} · ${d.name}`;
	}
	let search = $state<HTMLInputElement | null>(null);
	function undo() {
		onundo();
		last = '';
		// Its button goes away: the focus returns to the search.
		search?.focus();
	}

	const stateOf = (d: AddDevice) => (d.service && d.online ? (states?.text(d.service) ?? '') : '');
</script>

{#snippet marked(text: string)}
	{@const [before, hit, after] = highlight(text, query)}
	{before}{#if hit}<strong class="font-bold">{hit}</strong>{after}{/if}
{/snippet}

{#snippet choice(d: AddDevice, p: Pick)}
	<button
		type="button"
		aria-label={m.add_pick({ name: d.name, widget: p.name })}
		class="group grid justify-items-center gap-1 rounded-lg p-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
		onclick={() => add(d, p)}
	>
		<!-- Base's widgets fill their card: a width, drawn smaller; a theme's compact preview sizes itself. -->
		{#if p.look}
			<span class={['block min-h-11 text-start text-sm text-foreground', p.look.tag.startsWith('eria-') && 'w-60 [zoom:0.65]']} inert><svelte:element this={p.look.tag} {...p.look.props}></svelte:element></span>
		{/if}
		<span>{@render marked(p.name)}</span>
	</button>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content class="flex h-[88svh] w-[min(44rem,92vw)] flex-col gap-0 p-0 sm:max-w-none">
		<Dialog.Header class="gap-3 border-b p-4 pe-12">
			<Dialog.Title>{title}</Dialog.Title>
			<Input type="search" bind:ref={search} bind:value={query} placeholder={m.add_search()} aria-label={m.add_search()} autocomplete="off" />
		</Dialog.Header>

		<!-- Only the list scrolls; it can be reached with Tab. -->
		<div class="min-h-0 flex-1 overflow-y-auto px-4 pb-4" tabindex="-1">
			{#if !found.length}
				<div class="grid justify-items-start gap-2 pt-4">
					<p>{m.add_none()}</p>
					{#if query}<Button variant="outline" onclick={() => (query = '')}>{m.add_clear()}</Button>{/if}
				</div>
			{/if}
			{#each sections as s (s.id)}
				<h3 class="pt-4 pb-1 text-xs font-semibold text-muted-foreground uppercase">{s.name}</h3>
				<ul>
					{#each s.rows as r (r.d.id)}
						{@const d = r.d}
						{@const fns = showsFns(r)}
						<li class="grid grid-cols-[1fr_auto] items-center gap-x-1 border-t py-2">
							<div class="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
							<div class="min-w-40 flex-1">
								<p class="font-semibold">
									{@render marked(d.name)}
									{#if d.onPage}<Badge variant="secondary" class="ms-1">{m.add_on_page()}</Badge>{/if}
									{#if !d.online}<Badge variant="outline" class="ms-1">{m.thing_offline()}</Badge>{/if}
								</p>
								<p class="text-muted-foreground">{stateOf(d) || d.kind}</p>
							</div>
							<div class="flex flex-wrap items-start justify-end gap-1">
								{#each r.looks as p (p.key)}{@render choice(d, p)}{/each}
								{#if fns}{#each r.fns as p (p.key)}{@render choice(d, p)}{/each}{/if}
							</div>
							</div>
							{#if r.looks.length && r.fns.length}
								<Button
									variant="ghost"
									size="icon"
									class="size-11"
									aria-expanded={fns}
									aria-label={m.add_functions({ name: d.name })}
									title={m.add_functions({ name: d.name })}
									onclick={() => (unfolded = unfolded === d.id ? '' : d.id)}
								>
									<ChevronDownIcon class={fns ? 'rotate-180' : ''} />
								</Button>
							{:else}
								<span class="w-11" aria-hidden="true"></span>
							{/if}
						</li>
					{/each}
				</ul>
			{/each}
		</div>

		{#if stay || masked}
			<Dialog.Footer class="m-0 min-h-14 items-center gap-3 border-t px-4 py-2">
				<p class="me-auto {last ? '' : 'text-muted-foreground'}" role="status">
					{#if last}{m.card_added({ name: last })}{:else if masked}{m.add_hidden({ count: masked })}{/if}
				</p>
				{#if last}<Button variant="ghost" onclick={undo}>{m.cancel()}</Button>{/if}
				{#if stay}<Button onclick={() => (open = false)}>{m.add_done()}</Button>{/if}
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
