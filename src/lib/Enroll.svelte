<script lang="ts">
	// Enrollment (AUTH-DESIGN §1.2, design « Écrans terminaux », sens inverse):
	// this terminal asks auth to enroll and shows the code it got; the admin
	// types it in Terminals and the terminal opens by itself. The code names
	// this request only: showing it enrolls nothing else.
	import { onMount } from 'svelte';
	import ClockIcon from '@lucide/svelte/icons/clock';
	import LoaderIcon from '@lucide/svelte/icons/loader-circle';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { client, type EnrollmentRequest } from './client/eria.ts';
	import { app } from './state.svelte.ts';
	import { m } from './paraglide/messages.js';

	let request = $state<EnrollmentRequest | null>(null);
	let error = $state('');
	let busy = $state(false);
	let now = $state(Date.now() / 1000);
	const minutes = $derived(request ? Math.max(1, Math.round((request.expires - now) / 60)) : 0);

	async function ask() {
		busy = true;
		error = '';
		try {
			request = await client.askEnrollment();
			app.enrollment = 'pending';
		} catch (err) {
			error = m.enroll_ask_failed({ detail: err instanceof Error ? err.message : String(err) });
		} finally {
			busy = false;
		}
	}

	onMount(() => {
		const timer = setInterval(() => (now = Date.now() / 1000), 15000);
		// A request asked before this screen opened (restart of the interface).
		void client.enrollmentRequest().then((open) => {
			request = open;
			// Only when the Rust side said so: never on an unknown or a pending state.
			if (!open && app.enrollment === 'none') void ask();
		});
		return () => clearInterval(timer);
	});
</script>

<div class="grid justify-items-center gap-6 py-6">
	<Card.Root class="w-full max-w-lg">
		<Card.Header>
			<Card.Title><h1 class="text-2xl font-bold">{m.enroll_heading()}</h1></Card.Title>
		</Card.Header>
		<Card.Content class="grid gap-5">
			{#if app.enrollment === 'expired'}
				<div role="alert" class="flex items-start gap-3 rounded-lg bg-warning/10 p-4 text-warning">
					<ClockIcon class="size-6 shrink-0" aria-hidden="true" />
					<div class="grid gap-1">
						<p class="text-lg font-bold">{m.enroll_expired_title()}</p>
						<p>{m.enroll_expired_text()}</p>
					</div>
				</div>
				<Button class="justify-self-end" disabled={busy} onclick={ask}>{m.enroll_ask_again()}</Button>
			{:else if request}
				<p class="text-lg">{m.enroll_text()}</p>
				<div class="grid justify-items-center gap-2 rounded-xl bg-muted px-4 py-5">
					<p class="font-mono text-5xl font-bold tracking-[0.2em] sm:text-6xl">
						<span class="sr-only">{request.code.split('').join(' ')}</span><span aria-hidden="true">{request.code}</span>
					</p>
					<p class="flex items-center gap-1.5 text-muted-foreground"><ClockIcon class="size-4" aria-hidden="true" />{m.enroll_code_left({ minutes })}</p>
				</div>
				<p role="status" class="flex items-center gap-2.5 rounded-lg border border-dashed border-input px-4 py-3 text-muted-foreground">
					<LoaderIcon class="size-5 motion-safe:animate-spin" aria-hidden="true" />{m.enroll_waiting_admin()}
				</p>
				<p class="text-sm text-muted-foreground">{m.enroll_code_note()}</p>
			{:else}
				<p role="status" class="flex items-center gap-2.5 text-muted-foreground">
					<LoaderIcon class="size-5 motion-safe:animate-spin" aria-hidden="true" />{m.enroll_asking()}
				</p>
			{/if}
			<p role="alert" class="font-semibold text-destructive empty:hidden">{error}</p>
			{#if error}<Button class="justify-self-end" disabled={busy} onclick={ask}>{m.enroll_ask_again()}</Button>{/if}
		</Card.Content>
	</Card.Root>

</div>
