"use client";

import Add from "@carbon/icons-react/es/Add";
import Close from "@carbon/icons-react/es/Close";
import { Button } from "@crm/ui/components/button";
import { Icon } from "@crm/ui/components/icon";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { InlineField, InlineSelectField } from "@/components/crm/inline-field";
import { OrganisationPicker } from "@/components/crm/organisation-picker";
import { KIND, PERSONAL_RELATIONSHIP } from "@/components/crm/organisations";
import {
	DetailSheetProperties,
	DetailSheetProperty,
	DetailSheetProse,
	DetailSheetSection,
} from "@/components/detail-sheet";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { useOpenRecord } from "./record-stack";

type Contact = RouterOutputs["contacts"]["byId"];
type Strength = RouterInputs["contacts"]["setRelationship"]["strength"];

const NOBODY = "NONE";

const OPTIONS = [
	{ value: NOBODY, label: "Do not know them" },
	...Object.entries(PERSONAL_RELATIONSHIP).map(([value, label]) => ({
		value,
		label,
	})),
];

/**
 * Who here knows them. Each of us answers for ourselves, so only your own line
 * can be changed.
 */
export function PersonalRelationships({ contact }: { contact: Contact }) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const me = useQuery(trpc.users.me.queryOptions());

	const save = useMutation(
		trpc.contacts.setRelationship.mutationOptions({
			onSuccess: () => cache.contact(contact.id, { settle: "record" }),
			onError: (error) => toast.error(error.message),
		}),
	);

	const mine = contact.knownBy.find((known) => known.user.id === me.data?.id);
	const colleagues = contact.knownBy.filter((known) => known !== mine);

	return (
		<DetailSheetSection title="Who knows them">
			<DetailSheetProperties>
				<InlineSelectField
					label="You"
					value={mine?.strength ?? NOBODY}
					options={OPTIONS}
					onSave={(value) =>
						save.mutate({
							contactId: contact.id,
							strength: value === NOBODY ? null : (value as Strength),
						})
					}
				/>
				{mine ? (
					<InlineField
						label="How"
						value={mine.note}
						placeholder="Met at a conference in May"
						saving={save.isPending && save.variables?.note !== undefined}
						onSave={(note) =>
							save.mutate({
								contactId: contact.id,
								strength: mine.strength,
								note,
							})
						}
					/>
				) : null}
				{colleagues.map((known) => (
					<DetailSheetProperty key={known.user.id} label={known.user.name} wide>
						{PERSONAL_RELATIONSHIP[known.strength]}
						{known.note ? (
							<span className="text-muted-foreground"> · {known.note}</span>
						) : null}
					</DetailSheetProperty>
				))}
			</DetailSheetProperties>
		</DetailSheetSection>
	);
}

export function OtherOrganisations({ contact }: { contact: Contact }) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const openRecord = useOpenRecord();

	const options = {
		onSuccess: () => cache.contact(contact.id),
		onError: (error: { message: string }) => {
			toast.error(error.message);
		},
	};
	const add = useMutation(
		trpc.contacts.addAffiliation.mutationOptions(options),
	);
	const remove = useMutation(
		trpc.contacts.removeAffiliation.mutationOptions(options),
	);

	return (
		<DetailSheetSection
			title="Also part of"
			action={
				<OrganisationPicker
					disabled={add.isPending}
					onPick={(companyId) =>
						companyId && add.mutate({ contactId: contact.id, companyId })
					}
				>
					<Icon icon={Add} data-icon="inline-start" />
					Add
				</OrganisationPicker>
			}
		>
			{contact.affiliations.length === 0 ? (
				<DetailSheetProse>
					Another app, partner or company they belong to besides their main one.
				</DetailSheetProse>
			) : (
				<ul className="flex flex-col">
					{contact.affiliations.map(({ company, title }) => (
						<li
							key={company.id}
							className="flex items-center justify-between gap-3 text-xs"
						>
							<button
								type="button"
								onClick={() => openRecord({ kind: "company", id: company.id })}
								className="min-w-0 truncate underline-offset-2 hover:underline"
							>
								<span className="font-medium">{company.name}</span>
								<span className="text-muted-foreground">
									{" · "}
									{[KIND[company.kind].one, title].filter(Boolean).join(" · ")}
								</span>
							</button>
							<Button
								variant="ghost"
								size="icon-xs"
								disabled={remove.isPending}
								onClick={() =>
									remove.mutate({
										contactId: contact.id,
										companyId: company.id,
									})
								}
							>
								<Icon icon={Close} />
								<span className="sr-only">Remove from {company.name}</span>
							</Button>
						</li>
					))}
				</ul>
			)}
		</DetailSheetSection>
	);
}
