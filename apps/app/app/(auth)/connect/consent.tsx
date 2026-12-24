"use client";

import { Button } from "@crm/ui/components/button";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AuthHeading } from "@/components/auth-shell";
import { useTRPC } from "@/lib/trpc/client";

async function answer(code: string, accept: boolean): Promise<string> {
	const response = await fetch("/api/auth/oauth2/consent", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ accept, consent_code: code }),
	});
	const body = (await response.json().catch(() => null)) as {
		redirectURI?: string;
	} | null;

	if (!response.ok || !body?.redirectURI) {
		throw new Error("This request has expired. Start again from the app.");
	}
	return body.redirectURI;
}

export function Consent({
	code,
	clientId,
	email,
}: {
	code: string;
	clientId: string;
	email: string;
}) {
	const trpc = useTRPC();
	const client = useQuery(trpc.mcp.client.queryOptions({ clientId }));

	const decide = useMutation({
		mutationFn: (accept: boolean) => answer(code, accept),
		onSuccess: (redirectURI) => window.location.assign(redirectURI),
		onError: (error) => toast.error(error.message),
	});

	if (client.isPending) return <Spinner />;

	if (!client.data) {
		return (
			<AuthHeading
				title="Nothing to connect"
				description="That request is not valid. Start again from the app you are connecting."
			/>
		);
	}

	const { name, destinations } = client.data;
	const busy = decide.isPending || decide.isSuccess;

	return (
		<>
			<AuthHeading
				title={`Connect ${name}?`}
				description="It will be able to read and change everything in the CRM as you, including notes and email subjects, until you disconnect it in Settings."
			/>

			<dl className="flex flex-col gap-3 text-sm/5">
				<div>
					<dt className="text-muted-foreground">Access is sent to</dt>
					<dd className="font-medium break-all">{destinations.join(", ")}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Connecting as</dt>
					<dd className="font-medium break-all">{email}</dd>
				</div>
			</dl>

			<p className="text-muted-foreground text-sm/5 text-pretty">
				Only continue if you just started this yourself and recognise the
				address above. An app can call itself anything.
			</p>

			<div className="flex gap-2">
				<Button disabled={busy} onClick={() => decide.mutate(true)}>
					{busy && decide.variables ? <Spinner /> : null}
					Connect
				</Button>
				<Button
					variant="outline"
					disabled={busy}
					onClick={() => decide.mutate(false)}
				>
					Cancel
				</Button>
			</div>
		</>
	);
}
