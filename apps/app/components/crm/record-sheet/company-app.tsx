"use client";

import { Button } from "@crm/ui/components/button";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { formatDay, formatMoney } from "@crm/ui/lib/format";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { InlineField, savingField } from "@/components/crm/inline-field";
import {
	DetailSheetProperties,
	DetailSheetProperty,
	DetailSheetProse,
	DetailSheetSection,
} from "@/components/detail-sheet";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";

type Company = RouterOutputs["companies"]["byId"];

/** "1.2M", "$880k" and "5,000" are all how somebody types a revenue figure. */
export function parseMoney(input: string): number | null {
	const match = /^\$?\s*([\d,]*\.?\d+)\s*([km])?$/i.exec(input.trim());
	if (!match?.[1]) return null;
	const unit = { k: 1_000, m: 1_000_000 }[match[2]?.toLowerCase() ?? ""] ?? 1;
	const value = Math.round(Number(match[1].replaceAll(",", "")) * unit);
	return Number.isFinite(value) ? value : null;
}

export function CompanyApp({ company }: { company: Company }) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const app = company.app;

	const update = useMutation(
		trpc.companies.updateApp.mutationOptions({
			onSuccess: () => cache.company(company.id, { settle: "record" }),
			onError: (error) => toast.error(error.message),
		}),
	);
	const isSaving = savingField(update);

	const listing = (appStoreUrl: string) =>
		update.mutate({ companyId: company.id, data: { appStoreUrl } });

	const revenue = (typed: string) => {
		const amount = typed === "" ? null : parseMoney(typed);
		if (typed !== "" && amount === null) {
			toast.error("That is not an amount. Try 120000 or 120k.");
			return;
		}
		update.mutate({
			companyId: company.id,
			data: { monthlyRevenueUsd: amount },
		});
	};

	const candidates = app?.candidates ?? [];

	return (
		<DetailSheetSection title="App">
			{candidates.length > 0 ? (
				<div className="flex flex-col gap-2">
					<DetailSheetProse>
						Which of these is it? Nothing is filled in until someone says.
					</DetailSheetProse>
					{candidates.map((candidate) => (
						<div
							key={candidate.appStoreId}
							className="flex items-center justify-between gap-3"
						>
							<a
								href={candidate.url}
								target="_blank"
								rel="noreferrer noopener"
								className="min-w-0 text-xs underline-offset-2 hover:underline"
							>
								<span className="block truncate font-medium">
									{candidate.name}
								</span>
								<span className="block truncate text-muted-foreground">
									{candidate.developer ?? "Unknown developer"}
								</span>
							</a>
							<Button
								variant="outline"
								size="sm"
								disabled={update.isPending}
								onClick={() => listing(candidate.url)}
							>
								This one
							</Button>
						</div>
					))}
				</div>
			) : null}

			<DetailSheetProperties columns={1}>
				<InlineField
					label="App Store"
					value={app?.appStoreUrl ?? null}
					type="url"
					placeholder="https://apps.apple.com/…"
					saving={isSaving("appStoreUrl")}
					onSave={listing}
				/>
				<InlineField
					label="Est. MRR"
					value={
						app?.monthlyRevenueUsd == null
							? null
							: String(app.monthlyRevenueUsd)
					}
					placeholder="120k"
					saving={isSaving("monthlyRevenueUsd")}
					onSave={revenue}
					render={(value) => formatMoney((parseMoney(value) ?? 0) * 100)}
				/>
				{app?.monthlyRevenueUsd != null ? (
					<DetailSheetProperty label="Estimated by">
						{[
							app.monthlyRevenueSource,
							app.monthlyRevenueAsOf ? formatDay(app.monthlyRevenueAsOf) : null,
						]
							.filter(Boolean)
							.join(", ")}
					</DetailSheetProperty>
				) : null}
				<DetailSheetProperty label="Developer">
					{app?.developerName ?? <EmptyCellValue />}
				</DetailSheetProperty>
				<DetailSheetProperty label="Category">
					{app?.category ?? <EmptyCellValue />}
				</DetailSheetProperty>
				<DetailSheetProperty label="Rating">
					{app?.rating == null ? (
						<EmptyCellValue />
					) : (
						`${app.rating.toFixed(1)} from ${(app.ratingCount ?? 0).toLocaleString()} ratings`
					)}
				</DetailSheetProperty>
				<DetailSheetProperty label="Released">
					{app?.releasedAt ? formatDay(app.releasedAt) : <EmptyCellValue />}
				</DetailSheetProperty>
				<DetailSheetProperty label="Version">
					{app?.version ? (
						`${app.version}${app.updatedOnStoreAt ? `, ${formatDay(app.updatedOnStoreAt)}` : ""}`
					) : (
						<EmptyCellValue />
					)}
				</DetailSheetProperty>
			</DetailSheetProperties>
		</DetailSheetSection>
	);
}
