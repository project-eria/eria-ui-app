<script lang="ts">
	// Base frame (lot 21, design screen 1): a sidebar with the house's pages
	// and their management, a header with the breadcrumb and the connection state,
	// persistent error alerts. A page in another theme draws the whole window,
	// with the app's own menu to come back.
	import '@fontsource-variable/atkinson-hyperlegible-next';
	import '../app.css';
	import '../widgets';
	import { onMount } from 'svelte';
	import { getVersion } from '@tauri-apps/api/app';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import HouseIcon from '@lucide/svelte/icons/house';
	import GlobeIcon from '@lucide/svelte/icons/globe';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import LayoutGridIcon from '@lucide/svelte/icons/layout-grid';
	import FilesIcon from '@lucide/svelte/icons/files';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import LogInIcon from '@lucide/svelte/icons/log-in';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import * as Breadcrumb from '#lib/components/ui/breadcrumb/index.js';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import Server from '#lib/Server.svelte';
	import BottomBar from '#lib/BottomBar.svelte';
	import DisplayOptions from '#lib/DisplayOptions.svelte';
	import Notices from '#lib/Notices.svelte';
	import { applyDisplay } from '#lib/display.svelte.ts';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import MenuIcon from '@lucide/svelte/icons/menu';
	import {
		app,
		canEditProfile,
		canManagePages,
		canShowProfiles,
		changeServer,
		currentServer,
		pagesOf,
		profileOf,
		PROFILE_FORMATS,
		shownProfile,
		showProfile,
		showAspect,
		signOut,
		start,
		startPage,
		switchServer,
		terminalProfile,
		themeOf
	} from '#lib/state.svelte.ts';
	import { formatName } from '#lib/profiles.ts';
	import MonitorSmartphoneIcon from '@lucide/svelte/icons/monitor-smartphone';
	import Enroll from '#lib/Enroll.svelte';
	import { client } from '#lib/client/eria.ts';
	import { colorVar } from '#lib/servers.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { build } from '#lib/build.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { initials, levelLabel } from '#lib/time.ts';
	import Validations from '#lib/Validations.svelte';
	import BioNotice from '#lib/BioNotice.svelte';
	import UpdateNotice from '#lib/UpdateNotice.svelte';
	import { contextName, ignoreFor, resume, ruleName, situation } from '#lib/situation.svelte.ts';
	import NewPage from '#lib/NewPage.svelte';
	import PagesPlan from '#lib/PagesPlan.svelte';
	import type { WidgetErrorDetail } from '../widgets/base';

	let { children } = $props();

	const signedIn = $derived(app.me != null && (app.me.level ?? 9) < 9);
	// The parents, who manage the pages.
	const canManage = $derived(canManagePages());
	// Who may change the server: a terminal not enrolled yet (it reaches nothing)
	// or a signed-in parent (level 1). A screen in a hallway, with nobody or a
	// child signed in, keeps its server.
	const canSwitch = $derived(['none', 'pending', 'expired'].includes(app.enrollment ?? '') || canManage);
	// This terminal is not enrolled with auth yet, or waits for the admin.
	const enrolling = $derived(!!app.server && (app.enrollment === 'none' || app.enrollment === 'pending' || app.enrollment === 'expired'));
	const server = $derived(currentServer());
	// The choice screen: no server chosen.
	const choosing = $derived(app.server === null);
	const title = m.app_title;
	// The pages of the profile shown (every page with an older server), its start page first.
	const profile = $derived(shownProfile());
	const pages = $derived.by(() => {
		const home = startPage()?.id;
		const list = profile ? pagesOf(profile.id) : app.pages;
		return [...list]
			.sort((a, b) => Number(b.id === home) - Number(a.id === home))
			.map((p) => ({ href: `/page/${p.id}`, label: () => p.title, icon: p.id === home ? HouseIcon : LayoutGridIcon }));
	});
	// The start page changed (on this terminal or another): a terminal showing the former one follows.
	let formerHome: string | undefined;
	$effect(() => {
		const home = startPage()?.id;
		if (formerHome && home && home !== formerHome && page.params.id === formerHome) void goto(`/page/${home}`, { replace: true });
		formerHome = home;
	});
	/** The page shown may be edited here: by a parent, or this terminal's owner (its profile). */
	const canEditShown = $derived.by(() => {
		const shown = app.pages.find((p) => p.id === page.params.id);
		return !!shown && canEditProfile(profileOf(shown));
	});
	/** A parent shows another profile than this terminal's (to make or change it). */
	const otherProfile = $derived(!!profile && profile.id !== terminalProfile()?.id);
	function show(id: string) {
		showProfile(id);
		void goto('/');
	}
	// The breadcrumb, and a unique window title per screen (WCAG 2.4.2).
	const path = $derived(page.url.pathname);
	const current = $derived(
		[...pages, { href: '/login', label: m.sign_in }].find((l) => path === l.href || path.startsWith(`${l.href}/`))
	);
	// The look follows the page shown; the rest of the app is Ardoise, automatic.
	$effect(() => {
		const id = path.match(/^\/page\/([^/]+)/)?.[1];
		// The sign-in page wears the aspect of the terminal's start page (its theme may dress it).
		showAspect(id ? app.pages.find((p) => p.id === id) : path === '/login' ? startPage() : undefined);
	});

	// The sidebar state is remembered on this terminal (shadcn's cookie).
	const sidebarOpen = typeof document !== 'undefined' ? !document.cookie.includes('sidebar_state=false') : true;


	// Failed commands reported by widgets, shown until dismissed.
	let errors = $state<{ id: number; label: string; detail: string }[]>([]);
	let nextId = 0;

	onMount(() => {
		document.documentElement.lang = getLocale();
		// Dev in a plain browser (a11y checks): a pretend Rust side and house.
		if (import.meta.env.DEV && !('__TAURI_INTERNALS__' in window)) void import('#lib/client/mock.ts').then((mock) => (mock.mockRust(), start()));
		else start();
		const onError = (e: Event) => {
			const { label, message, type } = (e as CustomEvent<WidgetErrorDetail>).detail;
			// A refusal: the Thing decided on this profile (AUTH-DESIGN §2.9).
			errors.push({ id: nextId++, label, detail: type === 'refused' ? m.access_denied() : message });
		};
		document.addEventListener('eria-error', onError);
		return () => document.removeEventListener('eria-error', onError);
	});

	// Display options of this terminal: open from the app menu (theme pages) or the sidebar.
	let displayOpen = $state(false);
	onMount(() => applyDisplay());

	// The App menu shows the UI's version, and looks for a newer one on demand.
	let uiVersion = $state('');
	type UpdateCheck = { state: 'idle' | 'checking' | 'none' | 'ready' | 'failed'; version?: string; detail?: string };
	let update = $state<UpdateCheck>({ state: 'idle' });
	onMount(() => {
		getVersion().then((v) => (uiVersion = v), () => {}); // none in the browser (pretend house)
		client.updateReady().then((v) => v && (update = { state: 'ready', version: v }), () => {});
	});
	/** The menu stays open: its item says what happened, and installs once a version is ready. */
	async function checkUpdate(e: Event) {
		e.preventDefault();
		if (update.state === 'checking') return;
		if (update.state === 'ready') {
			return void client.installUpdate().catch((err: unknown) => (update = { state: 'failed', detail: err instanceof Error ? err.message : String(err) }));
		}
		update = { state: 'checking' };
		try {
			const v = await client.checkUpdate();
			update = v ? { state: 'ready', version: v } : { state: 'none' };
		} catch (err) {
			update = { state: 'failed', detail: err instanceof Error ? err.message : String(err) };
		}
	}
	// The home page's content chosen by the context (CONTEXT-PAGES-DESIGN §3): its rule and the active contexts.
	const shownRule = $derived(ruleName(situation.shown));
	// The sleep screen of a rule (not while editing a page or signing in).
	const sleeping = $derived(!!situation.shown?.sleep && !page.url.searchParams.has('edit') && path !== '/login');
	let clock = $state(new Date());
	$effect(() => {
		if (!sleeping) return;
		clock = new Date();
		const tick = setInterval(() => (clock = new Date()), 30_000);
		return () => clearInterval(tick);
	});
	const activesText = $derived(
		situation.actives === null
			? m.situation_unknown()
			: situation.actives.length
				? m.situation_actives({ list: situation.actives.map(contextName).join(', ') })
				: m.situation_none()
	);
	const ignoringUntil = $derived(
		situation.ignoreUntil > Date.now() ? new Date(situation.ignoreUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
	);
	const updateText = $derived(
		update.state === 'checking'
			? m.update_checking()
			: update.state === 'none'
				? m.update_none({ version: uiVersion })
				: update.state === 'ready'
					? m.update_install_version({ version: update.version ?? '' })
					: update.state === 'failed'
						? m.update_check_failed({ detail: update.detail ?? '' })
						: m.update_check()
	);

	async function leave() {
		await signOut();
		await goto('/');
	}
</script>

<svelte:head>
	<title>
		{choosing ? `${m.server_heading()} – ${title()}` : current ? `${current.label()} – ${title()}` : title()}
	</title>
</svelte:head>

{#snippet userMenu()}
	{#if app.me}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Sidebar.MenuButton {...props} size="lg">
						<Avatar.Root class="size-8 rounded-full">
							<Avatar.Fallback>{initials(app.me!.name)}</Avatar.Fallback>
						</Avatar.Root>
						<span class="grid flex-1 text-left leading-tight">
							<span class="truncate font-semibold">{app.me!.name}</span>
							<span class="truncate text-xs text-muted-foreground">{levelLabel(app.me!.level ?? 9)}</span>
						</span>
						<ChevronsUpDownIcon class="ml-auto" />
					</Sidebar.MenuButton>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content side="top" align="start" class="min-w-56">
				<DropdownMenu.Label>{app.me.name} · {levelLabel(app.me.level ?? 9)}</DropdownMenu.Label>
				<DropdownMenu.Separator />
				<DropdownMenu.Group>
					<DropdownMenu.Item onSelect={leave}>{m.sign_out()}</DropdownMenu.Item>
				</DropdownMenu.Group>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{:else}
		<Sidebar.MenuButton isActive={path === '/login'}>
			{#snippet child({ props })}
				<a href="/login" {...props}><LogInIcon /><span>{m.sign_in()}</span></a>
			{/snippet}
		</Sidebar.MenuButton>
	{/if}
{/snippet}

{#snippet brand()}
	<img src="/app-icon.svg" alt="" class="size-8 shrink-0 rounded-lg" />
	<span class="grid flex-1 text-left leading-tight">
		<span class="truncate font-semibold">{title()}</span>
		<span class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
			{#if server}
				<span class="size-2.5 shrink-0 rounded-full" style="background: {colorVar(server.color)}" aria-hidden="true"></span>
				<span class="truncate">{server.name}</span>
			{:else}
				<span class="truncate">{app.terminal?.name || app.server}</span>
			{/if}
		</span>
	</span>
{/snippet}

{#snippet links(items: { href: string; label: () => string; icon: typeof HouseIcon }[])}
	<Sidebar.Menu>
		{#each items as link (link.href)}
			{@const active = path === link.href || path.startsWith(`${link.href}/`)}
			<Sidebar.MenuItem>
				<Sidebar.MenuButton isActive={active} tooltipContent={link.label()}>
					{#snippet child({ props })}
						<a href={link.href} aria-current={path === link.href ? 'page' : undefined} {...props}><link.icon /><span>{link.label()}</span></a>
					{/snippet}
				</Sidebar.MenuButton>
			</Sidebar.MenuItem>
		{/each}
	</Sidebar.Menu>
{/snippet}

{#snippet connecting()}
	<Card.Root class="w-full max-w-md">
		<Card.Header>
			<Card.Title>{m.connecting()}</Card.Title>
			<Card.Description class="font-mono break-all">{app.server}</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-3">
			<p role="status" class="flex items-center gap-2"><Spinner />{m.connecting_to({ server: app.server ?? '' })}</p>
			<!-- Always in the DOM so the message is announced when it appears. -->
			<div role="alert">
				{#if app.refused}
					<Alert.Root variant="destructive"><Alert.Description>{m.server_incompatible({ status: app.refused })}</Alert.Description></Alert.Root>
				{/if}
			</div>
		</Card.Content>
		<!-- A server that never answers must not trap the terminal: the other
		     saved ones stay one click away. -->
		{#if app.saved.length > 1}
			<Card.Content>
				<h2 class="mb-2 text-sm font-semibold">{m.nav_servers()}</h2>
				<ul class="grid gap-2">
					{#each app.saved.filter((s) => !s.current) as s (s.id)}
						<li class="flex items-center gap-2">
							<span class="size-3 shrink-0 rounded-full" style="background: {colorVar(s.color)}" aria-hidden="true"></span>
							<span class="grid min-w-0 flex-1">
								<span class="font-semibold break-words">{s.name}</span>
								<span class="font-mono text-xs break-all text-muted-foreground">{s.url}</span>
							</span>
							<Button size="sm" variant="outline" onclick={() => switchServer(s.id)} aria-label="{m.server_use()} {s.name}">{m.server_use()}</Button>
						</li>
					{/each}
				</ul>
			</Card.Content>
		{/if}
		<Card.Footer>
			<Button variant="outline" onclick={changeServer}>{m.server_change()}</Button>
		</Card.Footer>
	</Card.Root>
{/snippet}

{#if choosing}
	<Server />
{:else if enrolling}
	<main id="content" class="grid min-h-svh place-items-center p-4"><Enroll /></main>
{:else if app.me === undefined && app.server && app.pages.length === 0}
	<main id="content" class="grid min-h-svh place-items-center p-4">
		{@render connecting()}
	</main>
{:else if app.server}
	<!-- The page stays at the same place in both modes: a theme page asking for
	     the whole window must not be destroyed and rebuilt by the switch. -->
	{#if app.fullscreen}
	<!-- A theme page draws the window; the way back to the app (sign-in,
	     administration, terminal code) belongs to the app, never to the theme. -->
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline" size="icon" class="fixed right-4 bottom-4 z-10 size-11 rounded-full" aria-label={m.app_menu()}><MenuIcon aria-hidden="true" /></Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content side="top" align="end" class="min-w-56">
			{#if uiVersion}<DropdownMenu.Label class="font-mono">{m.ui_version({ name: title(), version: uiVersion })}</DropdownMenu.Label>{/if}
			{#if uiVersion}
				<DropdownMenu.Item onSelect={checkUpdate} aria-disabled={update.state === 'checking' ? 'true' : undefined}>{updateText}</DropdownMenu.Item>
				<span role="status" class="sr-only">{update.state === 'idle' ? '' : updateText}</span>
			{/if}
			{#if situation.shown}
				<DropdownMenu.Separator />
				<DropdownMenu.Label>
					{m.situation_label({ rule: shownRule })}
					<span class="block font-normal text-muted-foreground">{activesText}</span>
				</DropdownMenu.Label>
				{#if ignoringUntil}
					<DropdownMenu.Item onSelect={resume}>{m.situation_resume({ time: ignoringUntil })}</DropdownMenu.Item>
				{:else if situation.shown.id !== 'incident'}
					<DropdownMenu.Sub>
						<DropdownMenu.SubTrigger>{m.situation_ignore()}</DropdownMenu.SubTrigger>
						<DropdownMenu.SubContent>
							{#each [15, 60, 180] as minutes (minutes)}
								<DropdownMenu.Item onSelect={() => ignoreFor(minutes)}>{m.situation_ignore_for({ minutes })}</DropdownMenu.Item>
							{/each}
						</DropdownMenu.SubContent>
					</DropdownMenu.Sub>
				{/if}
			{/if}
			<DropdownMenu.Separator />
			<DropdownMenu.Group>
				<DropdownMenu.Item onSelect={() => (displayOpen = true)}>{m.display_options()}</DropdownMenu.Item>
			</DropdownMenu.Group>
			<DropdownMenu.Separator />
			<DropdownMenu.Group>
				{#if signedIn}
					{#if page.params.id && path.startsWith('/page/') && canEditShown}
						<!-- A theme page has no frame, hence no "Edit" button of its own. -->
						<DropdownMenu.Item onSelect={() => goto(`/page/${page.params.id}?edit`)}>{m.edit_page()}</DropdownMenu.Item>
					{/if}
					{#if canShowProfiles() && profile}
						<!-- No sidebar over a theme page: the configuration shown is chosen here. -->
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger>
								<span class="grid leading-tight">
									<span>{m.profile_shown()}</span>
									<span class="text-xs text-muted-foreground">{profile.name}</span>
								</span>
							</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent class="min-w-64">
								<DropdownMenu.RadioGroup value={profile.id} onValueChange={(id) => id && show(id)}>
									{#each PROFILE_FORMATS as format (format)}
										{@const list = app.terminalProfiles.filter((p) => p.format === format)}
										{#if list.length}
											<DropdownMenu.Label class="text-xs text-muted-foreground">{formatName(format)}</DropdownMenu.Label>
											{#each list as p (p.id)}
												<DropdownMenu.RadioItem value={p.id} class="gap-2">
													<span class="break-words">{p.name}</span>
													{#if p.id === terminalProfile()?.id}<span class="ml-auto rounded-full bg-muted px-2 text-xs">{m.profile_this_terminal()}</span>{/if}
												</DropdownMenu.RadioItem>
											{/each}
										{/if}
									{/each}
								</DropdownMenu.RadioGroup>
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
					{/if}
					{#if canManage}
						<DropdownMenu.Item onSelect={() => (app.newPage = true)}>{m.page_new()}</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => (app.pagesPlan = true)}>{m.nav_screens()}</DropdownMenu.Item>
					{/if}
					<DropdownMenu.Item onSelect={() => goto('/')}>{m.nav_home()}</DropdownMenu.Item>
					<DropdownMenu.Item onSelect={leave}>{m.sign_out()}</DropdownMenu.Item>
				{:else}
					<DropdownMenu.Item onSelect={() => goto('/login')}>{m.sign_in()}</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Group>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	{:else}
	<a class="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2" href="#content"
		>{m.skip_to_content()}</a
	>
	{/if}
	<Sidebar.Provider open={sidebarOpen} class={app.fullscreen ? 'contents' : ''}>
		{#if !app.fullscreen}
		<Sidebar.Root collapsible="icon">
			<!-- One landmark for the whole sidebar: brand, pages, this terminal, profile. -->
			<nav aria-label={m.nav_label()} class="flex min-h-0 flex-1 flex-col">
			<Sidebar.Header>
				<Sidebar.Menu>
					<Sidebar.MenuItem>
						<!-- The server in use, for everyone; who may switch does it from here (NETWORK-PLAN §3.6). -->
						{#if canSwitch && app.saved.length}
							<DropdownMenu.Root>
								<DropdownMenu.Trigger>
									{#snippet child({ props })}
										<Sidebar.MenuButton {...props} size="lg">
											{@render brand()}
											<span class="sr-only">, {m.server_switch_hint()}</span>
											<ChevronsUpDownIcon class="ml-auto" />
										</Sidebar.MenuButton>
									{/snippet}
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="start" class="min-w-64">
									<DropdownMenu.Label>{m.nav_servers()}</DropdownMenu.Label>
									<DropdownMenu.RadioGroup value={server?.id} onValueChange={(id) => id && id !== server?.id && void switchServer(id)}>
										{#each app.saved as s (s.id)}
											<DropdownMenu.RadioItem value={s.id} class="gap-2">
												<span class="size-3 shrink-0 rounded-full" style="background: {colorVar(s.color)}" aria-hidden="true"></span>
												<span class="break-words">{s.name}</span>
											</DropdownMenu.RadioItem>
										{/each}
									</DropdownMenu.RadioGroup>
									<DropdownMenu.Separator />
									<DropdownMenu.Group>
										<DropdownMenu.Item onSelect={() => changeServer()}><PlusIcon />{m.server_add_more()}</DropdownMenu.Item>
									</DropdownMenu.Group>
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						{:else}
							<Sidebar.MenuButton size="lg">
								{#snippet child({ props })}
									<a href="/" {...props}>{@render brand()}</a>
								{/snippet}
							</Sidebar.MenuButton>
						{/if}
					</Sidebar.MenuItem>
				</Sidebar.Menu>
			</Sidebar.Header>
			<Sidebar.Content>
					{#if canShowProfiles() && profile}
						<!-- A parent on a desktop shows the other profiles, to make or change them. -->
						<Sidebar.Group>
							<Sidebar.GroupLabel id="shown-profile-label">{m.profile_shown()}</Sidebar.GroupLabel>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger>
									{#snippet child({ props })}
										<Sidebar.MenuButton
											{...props}
											size="lg"
											aria-describedby="shown-profile-label"
											class={otherProfile ? 'border border-warning bg-warning/10' : 'border'}
										>
											<MonitorSmartphoneIcon />
											<span class="grid min-w-0 text-start leading-tight">
												<span class="truncate font-semibold">{profile.name}</span>
												<span class="truncate text-xs text-muted-foreground">
													{otherProfile ? m.profile_other() : m.profile_this_terminal()} · {formatName(profile.format)}
												</span>
											</span>
											<ChevronsUpDownIcon class="ml-auto" />
										</Sidebar.MenuButton>
									{/snippet}
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="start" class="min-w-72">
									<DropdownMenu.RadioGroup value={profile.id} onValueChange={(id) => id && show(id)}>
										{#each PROFILE_FORMATS as format (format)}
											{@const list = app.terminalProfiles.filter((p) => p.format === format)}
											{#if list.length}
												<DropdownMenu.Label class="text-xs text-muted-foreground">{formatName(format)}</DropdownMenu.Label>
												{#each list as p (p.id)}
													<DropdownMenu.RadioItem value={p.id} class="gap-2">
														<span class="break-words">{p.name}</span>
														{#if p.id === terminalProfile()?.id}<span class="ml-auto rounded-full bg-muted px-2 text-xs">{m.profile_this_terminal()}</span>{/if}
													</DropdownMenu.RadioItem>
												{/each}
											{/if}
										{/each}
									</DropdownMenu.RadioGroup>
									</DropdownMenu.Content>
							</DropdownMenu.Root>
							{#if otherProfile}
								<button class="mt-1 min-h-9 px-2 text-start text-sm text-muted-foreground underline group-data-[collapsible=icon]:hidden" onclick={() => show('')}>
									{m.profile_back()}
								</button>
							{/if}
						</Sidebar.Group>
					{/if}
					{#if pages.length}
						<Sidebar.Group>
							<Sidebar.GroupLabel>{m.nav_house()}</Sidebar.GroupLabel>
							{@render links(pages)}
						</Sidebar.Group>
					{/if}
					{#if canManage}
						<!-- The pages' management: a dialog over the page, never a screen of its own. -->
						<Sidebar.Group>
							<Sidebar.GroupLabel>{m.nav_manage()}</Sidebar.GroupLabel>
							<Sidebar.Menu>
								<Sidebar.MenuItem>
									<Sidebar.MenuButton onclick={() => (app.pagesPlan = true)} aria-haspopup="dialog" tooltipContent={m.nav_screens()}>
										<FilesIcon /><span>{m.nav_screens()}</span>
									</Sidebar.MenuButton>
								</Sidebar.MenuItem>
							</Sidebar.Menu>
						</Sidebar.Group>
					{/if}
			</Sidebar.Content>
			<Sidebar.Footer>
				{#if app.terminal}
					<p class="truncate px-2 font-mono text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
						{m.this_terminal({ code: app.terminal.name })}
					</p>
				{/if}
				<p class="truncate px-2 font-mono text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
					{m.app_build({ version: build.version, commit: build.commit })}{build.dev ? ' · dev' : ''}
				</p>
				<Sidebar.Menu>
					<Sidebar.MenuItem>
						<Sidebar.MenuButton onclick={() => (displayOpen = true)} tooltipContent={m.display_options()}>
							<EyeIcon /><span>{m.display_options()}</span>
						</Sidebar.MenuButton>
					</Sidebar.MenuItem>
					<Sidebar.MenuItem>{@render userMenu()}</Sidebar.MenuItem>
				</Sidebar.Menu>
			</Sidebar.Footer>
			</nav>
			<Sidebar.Rail />
		</Sidebar.Root>
		{/if}
		<Sidebar.Inset class={app.fullscreen ? 'contents' : ''}>
			{#if !app.fullscreen}
			<header class="flex h-14 shrink-0 items-center gap-2 border-b bg-card px-4">
				<Sidebar.Trigger aria-label={m.sidebar_toggle()} />
				<Separator orientation="vertical" class="mr-2 data-[orientation=vertical]:h-4" />
				<Breadcrumb.Root>
					<Breadcrumb.List>
						<Breadcrumb.Item class="hidden md:block">{m.nav_house()}</Breadcrumb.Item>
						{#if current}
							<Breadcrumb.Separator class="hidden md:block" />
							<Breadcrumb.Item><Breadcrumb.Page>{current.label()}</Breadcrumb.Page></Breadcrumb.Item>
						{/if}
					</Breadcrumb.List>
				</Breadcrumb.Root>
				<div class="ml-auto flex items-center gap-2">
					<Notices />
					<Badge role="status" variant="outline" class="gap-1.5">
						<span class={['size-2 rounded-full', app.connected ? 'bg-success' : 'bg-warning']} aria-hidden="true"></span>
						<!-- Which eria-ui-server: the inner one (house) or the outer one (VPN); the text says it too. -->
						{#if app.connected}{#if app.outside}<GlobeIcon aria-hidden="true" />{:else}<HouseIcon aria-hidden="true" />{/if}{/if}
						{app.connected ? (app.outside ? m.connected_outside() : m.connected()) : m.reconnecting_short()}
					</Badge>
				</div>
			</header>
			{/if}
			<!-- Always a flex column, full screen only drops the spacing: WebKitGTK kept the padded
			     width when this switched from flex to block, a 2rem strip right of theme pages. -->
			<main id="content" tabindex="-1" class={['flex flex-1 flex-col', !app.fullscreen && 'gap-4 p-4 pb-24 md:pb-4']}>
				<!-- Always in the DOM so screen readers pick up what gets added. Toasts at the top
				     centre, over the page and its dialogs, so nothing moves (a theme may draw its own: THEMES.md). -->
				<div role="alert" class="pointer-events-none fixed inset-x-0 top-4 z-[60] mx-auto flex w-[min(30rem,calc(100%-2rem))] flex-col gap-2 empty:hidden *:pointer-events-auto *:shadow-lg">
					{#each errors as error (error.id)}
						<Alert.Root variant="destructive" class="border-destructive/50">
							<CircleAlertIcon />
							<Alert.Title>{m.command_failed_title({ label: error.label })}</Alert.Title>
							<Alert.Description>{error.detail}</Alert.Description>
							<Alert.Action>
								<Button size="sm" variant="outline" onclick={() => (errors = errors.filter((x) => x.id !== error.id))}>{m.dismiss()}</Button>
							</Alert.Action>
						</Alert.Root>
					{/each}
					{#each Object.entries(app.themeErrors) as [id, detail] (id)}
						<Alert.Root><Alert.Description>{m.theme_refused({ detail: `${id}: ${detail}` })}</Alert.Description></Alert.Root>
					{/each}
				</div>
				<UpdateNotice />
				<!-- Said at each switch of the home page's content (never at start). -->
				<p role="status" class="sr-only">{situation.announce}</p>
				{#if sleeping}
					<!-- A rule marked « Écran de veille » (CONTEXT-PAGES-DESIGN §3.4): a dark screen and its
					     sentence instead of the page; the App menu stays above it (sign-in, « Ignorer »). -->
					<section class="fixed inset-0 z-[9] grid place-content-center gap-3 bg-black p-6 text-center text-neutral-200" aria-labelledby="sleep-text">
						<h1 id="sleep-text" class="text-2xl font-semibold">{situation.shown?.sleepText || m.sleep_default()}</h1>
						<p class="text-neutral-400"><time datetime={clock.toISOString()}>{clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></p>
					</section>
				{/if}
				{#if canManage}<PagesPlan /><NewPage />{/if}
				<BioNotice />
				<!-- The admin's phone: requests to validate with Face ID. -->
				<Validations />
				{@render children()}
			</main>
			{#if !app.fullscreen}<BottomBar {pages} {path} />{/if}
		</Sidebar.Inset>
	</Sidebar.Provider>
	<DisplayOptions bind:open={displayOpen} />
{/if}
