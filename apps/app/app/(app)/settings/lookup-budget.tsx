"use client";

import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { formatMoney } from "@crm/ui/lib/format";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";

export function LookupBudget() {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const id = useId();
	const [draft, setDraft] = useState<string | null>(null);

	const spend = useQuery(trpc.settings.lookupSpend.queryOptions());
	const save = useMutation(
		trpc.settings.setTregCap.mutationOptions({
			onSuccess: async () => {
				await cache.settings();
				setDraft(null);
				toast.success("Daily limit saved.");
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	if (!spend.data) return null;
	const { dailyCapCents, today, last30Days } = spend.data;
	const shown = draft ?? (dailyCapCents / 100).toFixed(2);

	return (
		<Card>
			<CardHeader>
				<CardTitle>Paid lookups</CardTitle>
				<CardDescription>
					What the agent may spend on treg in a day finding people, email
					addresses and company details. It stops when it gets there and picks
					up again after midnight UTC.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					className="flex items-end gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						const dollars = Number(shown);
						if (
							shown.trim() === "" ||
							!Number.isFinite(dollars) ||
							dollars < 0
						) {
							toast.error("The limit has to be an amount in dollars.");
							return;
						}
						save.mutate({ dailyCapCents: Math.round(dollars * 100) });
					}}
				>
					<Field>
						<FieldLabel htmlFor={id}>Daily limit, in dollars</FieldLabel>
						<Input
							id={id}
							inputMode="decimal"
							value={shown}
							onChange={(event) => setDraft(event.target.value)}
						/>
					</Field>
					<Button
						type="submit"
						variant="outline"
						disabled={draft === null || save.isPending}
					>
						Save
					</Button>
				</form>
				<p className="text-muted-foreground text-xs">
					{formatMoney(Math.ceil(today.cents))} today over {today.calls}{" "}
					{today.calls === 1 ? "lookup" : "lookups"},{" "}
					{formatMoney(Math.ceil(last30Days.cents))} in the last 30 days.
				</p>
			</CardContent>
		</Card>
	);
}
