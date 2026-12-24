"use client";

import Copy from "@carbon/icons-react/es/Copy";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Icon } from "@crm/ui/components/icon";
import { relativeTimeFromIso } from "@crm/ui/lib/format";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";

export function ConnectClaude() {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const status = useQuery(trpc.mcp.status.queryOptions());

	const disconnect = useMutation(
		trpc.mcp.disconnect.mutationOptions({
			onSuccess: async () => {
				await cache.settings();
				toast.success("Disconnected.");
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	if (!status.data) return null;
	const { url, connections } = status.data;

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(url);
			toast.success("Address copied.");
		} catch {
			toast.error("Could not copy. Select the address instead.");
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>Connect Claude</CardTitle>
				<CardDescription>
					Claude can search the CRM, keep records up to date and start research
					as you. In Claude, open Settings, then Connectors, add a custom
					connector and paste this address.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="flex items-center gap-2">
					<code className="min-w-0 truncate text-xs">{url}</code>
					<Button variant="outline" size="sm" onClick={copy}>
						<Icon icon={Copy} data-icon="inline-start" />
						Copy
					</Button>
				</div>

				{connections.map((connection) => (
					<div
						key={connection.clientId}
						className="flex items-center justify-between gap-3 text-xs"
					>
						<span>
							{connection.name}
							<span className="text-muted-foreground" suppressHydrationWarning>
								{" "}
								connected, last renewed{" "}
								{relativeTimeFromIso(connection.lastRenewedAt)}
							</span>
						</span>
						<Button
							variant="outline"
							size="sm"
							disabled={disconnect.isPending}
							onClick={() =>
								disconnect.mutate({ clientId: connection.clientId })
							}
						>
							Disconnect
						</Button>
					</div>
				))}
			</CardContent>
		</Card>
	);
}
