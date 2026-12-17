<script lang="ts">
	// Start: the start page of this terminal's configuration, else its first page;
	// before any page exists (first start, PLAN §5.000), a notice that sends the
	// parents to Pages.
	import { goto } from '$app/navigation';
	import LayoutGridIcon from '@lucide/svelte/icons/layout-grid';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { app, canManagePages, startPage } from '#lib/state.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	$effect(() => {
		const start = startPage();
		if (start) void goto(`/page/${start.id}`, { replace: true });
		else if (canManagePages() && !app.profileLoading) app.newPage = true; // not while a configuration's pages come
	});
</script>

{#if app.pages.length === 0 && !canManagePages()}
	<Empty.Root>
		<Empty.Header>
			<Empty.Media variant="icon"><LayoutGridIcon /></Empty.Media>
			<Empty.Title><h1 class="text-2xl font-bold">{m.no_page_heading()}</h1></Empty.Title>
			<Empty.Description>{m.no_page_text()}</Empty.Description>
		</Empty.Header>
		<Empty.Content>
			<Button href="/login">{m.sign_in()}</Button>
			{#if app.terminal}<p class="font-mono text-muted-foreground">{m.this_terminal({ code: app.terminal.name })}</p>{/if}
		</Empty.Content>
	</Empty.Root>
{/if}
