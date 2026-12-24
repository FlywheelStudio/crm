"use client";

import MagicWand from "@carbon/icons-react/es/MagicWand";
import { Button } from "@crm/ui/components/button";
import { Icon } from "@crm/ui/components/icon";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { Job } from "./jobs";

export function JobButton({
	job,
	label,
	companyId,
	contactId,
}: {
	job: Job;
	label: string;
	companyId?: string;
	contactId?: string;
}) {
	const trpc = useTRPC();
	const cache = useCrmCache();

	const run = useMutation(
		trpc.jobs.run.mutationOptions({
			onSuccess: async ({ queued }) => {
				await (contactId ? cache.contact(contactId) : cache.company(companyId));
				toast.success(
					queued > 0
						? "Looking — this page will update when it finishes."
						: "Already looking.",
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	return (
		<Button
			variant="outline"
			size="sm"
			disabled={run.isPending}
			onClick={() =>
				run.mutate({
					job,
					...(companyId ? { companyIds: [companyId] } : {}),
					...(contactId ? { contactIds: [contactId] } : {}),
				})
			}
		>
			{run.isPending ? (
				<Spinner />
			) : (
				<Icon icon={MagicWand} data-icon="inline-start" />
			)}
			<span className="hidden sm:inline">{label}</span>
		</Button>
	);
}
