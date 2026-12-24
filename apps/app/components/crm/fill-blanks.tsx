"use client";

import MagicWand from "@carbon/icons-react/es/MagicWand";
import type { CompanyKind } from "@crm/db/enums";
import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Icon } from "@crm/ui/components/icon";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { JOB, type Job } from "./jobs";

export function FillBlanks({
	kind,
	jobs,
}: {
	kind?: CompanyKind;
	jobs: Job[];
}) {
	const trpc = useTRPC();
	const cache = useCrmCache();

	const fill = useMutation(
		trpc.jobs.fillBlanks.mutationOptions({
			onSuccess: async ({ queued, alreadyQueued, remaining }) => {
				await cache.company();
				if (queued === 0) {
					toast.success(
						alreadyQueued > 0
							? "Already looking for those."
							: "Nothing is missing, or it was looked for in the last 30 days.",
					);
					return;
				}
				toast.success(
					`Looking up ${queued}.${remaining > 0 ? ` ${remaining} more to do after these.` : ""}`,
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline" disabled={fill.isPending}>
					{fill.isPending ? (
						<Spinner />
					) : (
						<Icon icon={MagicWand} data-icon="inline-start" />
					)}
					Fill blanks
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-72">
				{jobs.map((job) => (
					<DropdownMenuItem
						key={job}
						onSelect={() => fill.mutate({ job, kind })}
					>
						<span className="flex flex-col">
							<span>{JOB[job].label}</span>
							<span className="text-muted-foreground">{JOB[job].blanks}</span>
						</span>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
