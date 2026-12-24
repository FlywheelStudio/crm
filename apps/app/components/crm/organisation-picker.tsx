"use client";

import { Button } from "@crm/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@crm/ui/components/command";
import { EntityLogo } from "@crm/ui/components/entity-logo";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import { INLINE_CONTROL } from "./inline-field";
import { KIND } from "./organisations";

/**
 * Searches on the server. The list this replaced was a select of the first
 * page of options, which stops containing the one you want at about the time
 * there are enough of them to need a list.
 */
export function OrganisationPicker({
	children,
	onPick,
	allowNone = false,
	disabled = false,
	inline = false,
}: {
	children: ReactNode;
	onPick: (id: string | null) => void;
	allowNone?: boolean;
	disabled?: boolean;
	/** Drawn as the value of a field rather than as a button. */
	inline?: boolean;
}) {
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [q, setQ] = useState("");

	const options = useQuery({
		...trpc.companies.options.queryOptions({ q }),
		enabled: open,
		placeholderData: (previous) => previous,
	});

	const pick = (id: string | null) => {
		setOpen(false);
		setQ("");
		onPick(id);
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					variant="ghost"
					size="sm"
					disabled={disabled}
					className={inline ? INLINE_CONTROL : undefined}
				>
					{children}
				</Button>
			</PopoverTrigger>
			<PopoverContent align="start" size="fit" className="w-72">
				<Command shouldFilter={false}>
					<CommandInput
						placeholder="Search apps, partners and companies…"
						value={q}
						onValueChange={setQ}
					/>
					<CommandList>
						<CommandEmpty>Nothing matches.</CommandEmpty>
						<CommandGroup>
							{allowNone && q === "" ? (
								<CommandItem value="none" onSelect={() => pick(null)}>
									None
								</CommandItem>
							) : null}
							{(options.data ?? []).map((option) => (
								<CommandItem
									key={option.id}
									value={option.id}
									onSelect={() => pick(option.id)}
								>
									<EntityLogo
										src={option.iconUrl}
										name={option.name}
										size="xs"
									/>
									<span className="truncate">{option.name}</span>
									<span className="ml-auto text-muted-foreground text-xs">
										{KIND[option.kind].one}
									</span>
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
