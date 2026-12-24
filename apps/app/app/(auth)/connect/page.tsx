import type { Metadata } from "next";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { Consent } from "./consent";

export const metadata: Metadata = {
	title: "Connect",
};

export default async function ConnectPage({
	searchParams,
}: {
	searchParams: Promise<{ consent_code?: string; client_id?: string }>;
}) {
	const { user } = await requireSession();
	const { consent_code: code, client_id: clientId } = await searchParams;

	if (typeof code !== "string" || typeof clientId !== "string") {
		return (
			<AuthShell>
				<AuthHeading
					title="Nothing to connect"
					description="This page opens from the app you are connecting. Start again from there."
				/>
			</AuthShell>
		);
	}

	await getServerQueryClient().prefetchQuery(
		getServerTrpc().mcp.client.queryOptions({ clientId }),
	);

	return (
		<AuthShell>
			<HydrateClient>
				<Consent code={code} clientId={clientId} email={user.email} />
			</HydrateClient>
		</AuthShell>
	);
}
