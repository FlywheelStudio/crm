import { relativeTimeFromIso } from "@crm/ui/lib/format";
import {
	DetailSheetProse,
	DetailSheetSection,
} from "@/components/detail-sheet";

/**
 * What the last lookup came back with. "Nothing found" is worth reading: it is
 * the difference between a blank nobody has looked into and one somebody has.
 */
export function LastJob({
	job,
}: {
	job: { outcome: string | null; finishedAt: string | null } | null;
}) {
	// A session that finished without a result of its own reports only that.
	if (!job?.outcome || job.outcome === "ran") return null;

	return (
		<DetailSheetSection
			title="Last lookup"
			action={
				<span
					className="text-muted-foreground text-xs"
					suppressHydrationWarning
				>
					{relativeTimeFromIso(job.finishedAt)}
				</span>
			}
		>
			<DetailSheetProse>{job.outcome}</DetailSheetProse>
		</DetailSheetSection>
	);
}
