import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Mail, Pencil, Phone, Plus, Search, UserPlus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Card, CardHeader, EmptyState, PageHeader, PageLoading } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/dashboard/customers/")({ component: CustomersPage });

function CustomersPage() {
	const query = useQuery(orpc.admin.listCustomers.queryOptions());
	const [search, setSearch] = useState("");
	const filtered = useMemo(() => {
		if (!query.data) return [];
		const value = search.toLowerCase();
		return query.data.filter((customer) => `${customer.name} ${customer.email} ${customer.phone}`.toLowerCase().includes(value));
	}, [query.data, search]);
	if (query.isPending) return <PageLoading />;
	if (query.isError) return <EmptyState icon={<Users />} title={m.unable_load_customers()} description={query.error.message} />;
	return (
		<>
			<PageHeader eyebrow={m.customers()} title={m.customer_directory()} description={m.customer_directory_description()} action={<Link to="/dashboard/customers/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white"><Plus size={16} /> {m.add_customer()}</Link>} />
			<Card>
				<CardHeader title="All customers" description={`${query.data.length} customer${query.data.length === 1 ? "" : "s"}`} action={<div className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search…" className="h-9 w-44 rounded-lg border border-neutral-200 pl-9 pr-3 text-sm outline-none focus:border-brand" /></div>} />
				{filtered.length ? <div className="divide-y divide-neutral-100">{filtered.map((customer) => <div key={customer.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
					<span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#17211b] text-sm font-bold text-white">{customer.name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span>
					<div className="min-w-0 flex-1"><p className="font-bold">{customer.name}</p><div className="mt-1 flex flex-wrap gap-3 text-xs text-neutral-400">{customer.email && <span className="flex items-center gap-1"><Mail size={12} /> {customer.email}</span>}{customer.phone && <span className="flex items-center gap-1"><Phone size={12} /> {customer.phone}</span>}</div></div>
					<div className="text-left sm:text-right"><p className="text-sm font-bold">{customer.orderCount} orders</p><p className="text-xs text-neutral-400">${(customer.totalSpentInCents / 100).toFixed(2)} spent</p></div>
					<Link to="/dashboard/customers/$customerId" params={{ customerId: customer.id }} className="grid size-9 place-items-center rounded-lg border" aria-label={`Edit ${customer.name}`}><Pencil size={14} /></Link>
				</div>)}</div> : <EmptyState icon={search ? <Search /> : <UserPlus />} title={search ? "No customers found" : "No customers yet"} description={search ? "Try another name, email, or phone number." : "Add your first customer to start building the directory."} />}
			</Card>
		</>
	);
}
