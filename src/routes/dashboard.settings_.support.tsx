import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Headphones, MessageCircle, Phone, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
	Button,
	Card,
	CardHeader,
	EmptyState,
	FormError,
	PageHeader,
	PageLoading,
	Switch,
} from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { errorMessage } from '#/lib/errors';
import { normalizeHelpChannelValue } from '#/lib/help-channels';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/settings_/support')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['admin', 'super_admin']),
	component: SupportSettingsPage,
});

type HelpChannel = Awaited<
	ReturnType<typeof orpcClient.settings.helpChannels>
>['channels'][number];

type HelpChannelValue = Pick<
	HelpChannel,
	'type' | 'label' | 'value' | 'message' | 'enabled'
> & { id: string | null; clientKey: string };

type HelpChannelsFormValue = {
	channels: HelpChannelValue[];
};

function SupportSettingsPage() {
	const queryClient = useQueryClient();
	const query = useQuery(orpc.settings.helpChannels.queryOptions());
	const update = useMutation(
		orpc.settings.updateHelpChannels.mutationOptions(),
	);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Headphones />}
				title={m.unable_load_support_channels()}
				description={query.error.message}
				action={
					<Button type="button" onClick={() => void query.refetch()}>
						{m.try_again()}
					</Button>
				}
			/>
		);
	const value: HelpChannelsFormValue = {
		channels: query.data.channels.map(
			({ id, type, label, value: phone, message, enabled }) => ({
				id,
				type,
				label,
				value: phone,
				message,
				enabled,
				clientKey: id,
			}),
		),
	};
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.support_channels()}
				description={m.support_channels_description()}
			/>
			<HelpChannelsForm
				key={JSON.stringify(value)}
				value={value}
				onSubmit={async (input) => {
					try {
						await update.mutateAsync({
							channels: input.channels.map(
								({ clientKey: _clientKey, ...channel }) => channel,
							),
						});
						await queryClient.invalidateQueries({
							queryKey: orpc.settings.helpChannels.key(),
						});
						notifySuccess(m.support_channels_saved());
					} catch (cause) {
						notifyError(cause, m.unable_save_support_channels());
						throw cause;
					}
				}}
			/>
		</>
	);
}

function useHelpChannelsForm(
	value: HelpChannelsFormValue,
	onSubmit: (value: HelpChannelsFormValue) => Promise<unknown>,
	setSubmitError: (value: string | null) => void,
) {
	return useAppForm({
		defaultValues: value,
		onSubmit: async ({ value: input }) => {
			setSubmitError(null);
			try {
				await onSubmit(input);
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_support_channels()));
			}
		},
	});
}

function HelpChannelsForm({
	value,
	onSubmit,
}: {
	value: HelpChannelsFormValue;
	onSubmit: (value: HelpChannelsFormValue) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useHelpChannelsForm(value, onSubmit, setSubmitError);
	const addChannel = (type: HelpChannelValue['type']) => {
		form.setFieldValue('channels', [
			...form.getFieldValue('channels'),
			{
				id: null,
				type,
				label: '',
				value: '',
				message: '',
				enabled: true,
				clientKey: crypto.randomUUID(),
			},
		]);
	};
	return (
		<Card>
			<CardHeader
				title={m.customer_help_channels()}
				description={m.customer_help_channels_hint()}
				action={
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="small"
							onClick={() => addChannel('phone')}
						>
							<Phone size={15} /> {m.add_phone()}
						</Button>
						<Button
							type="button"
							size="small"
							onClick={() => addChannel('whatsapp')}
						>
							<MessageCircle size={15} /> {m.add_whatsapp()}
						</Button>
					</div>
				}
			/>
			<FormError message={submitError} />
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<form.Subscribe selector={(state) => state.values.channels}>
					{(channels) =>
						channels.length ? (
							<div className="space-y-3 p-5">
								{channels.map((channel, index) => (
									<HelpChannelFields
										key={channel.clientKey}
										form={form}
										index={index}
										channel={channel}
										onRemove={() =>
											form.setFieldValue(
												'channels',
												form
													.getFieldValue('channels')
													.filter(
														(_, candidateIndex) => candidateIndex !== index,
													),
											)
										}
									/>
								))}
							</div>
						) : (
							<EmptyState
								icon={<Headphones />}
								title={m.no_support_channels()}
								description={m.no_support_channels_hint()}
							/>
						)
					}
				</form.Subscribe>
				<div className="flex justify-end border-t border-ui-border bg-surface-muted p-4">
					<form.AppForm>
						<form.SubmitButton>{m.save_support_channels()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}

function HelpChannelFields({
	form,
	index,
	channel,
	onRemove,
}: {
	form: ReturnType<typeof useHelpChannelsForm>;
	index: number;
	channel: HelpChannelValue;
	onRemove: () => void;
}) {
	const prefix = `channels[${index}]` as const;
	const Icon = channel.type === 'whatsapp' ? MessageCircle : Phone;
	return (
		<section className="rounded-ui border border-ui-border bg-surface">
			<div className="flex items-center gap-3 border-b border-ui-border bg-surface-muted px-4 py-3">
				<span className="grid size-9 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
					<Icon size={16} />
				</span>
				<div className="min-w-0 flex-1">
					<p className="text-sm font-bold text-foreground">
						{channel.label ||
							(channel.type === 'whatsapp' ? m.add_whatsapp() : m.add_phone())}
					</p>
					<p className="truncate text-xs text-muted">
						{channel.value || m.support_phone_number()}
					</p>
				</div>
				<form.AppField
					name={`${prefix}.enabled`}
					children={(field) => (
						<Switch
							checked={field.state.value}
							onCheckedChange={field.handleChange}
							label={m.enable_support_channel()}
						/>
					)}
				/>
				<Button
					type="button"
					variant="ghost"
					size="small"
					aria-label={m.remove_support_channel()}
					onClick={onRemove}
				>
					<Trash2 size={16} />
				</Button>
			</div>
			<div className="grid items-start gap-4 p-4 md:grid-cols-2">
				<form.AppField
					name={`${prefix}.type`}
					children={(field) => (
						<div>
							<p className="text-sm font-semibold text-foreground">
								{m.contact_support()}
							</p>
							<div className="mt-2">
								<ChoiceMenu
									label={m.contact_support()}
									value={field.state.value}
									options={[
										{ value: 'phone', label: m.add_phone() },
										{ value: 'whatsapp', label: m.add_whatsapp() },
									]}
									onChange={field.handleChange}
									align="left"
									fullWidth
								/>
							</div>
							<p className="ui-field-feedback">{'\u00A0'}</p>
						</div>
					)}
				/>
				<form.AppField
					name={`${prefix}.label`}
					validators={{
						onChange: ({ value: label }) =>
							label.length <= 60 ? undefined : m.support_channel_label(),
					}}
					children={(field) => (
						<field.TextField
							label={m.support_channel_label()}
							placeholder={m.support_channel_label_placeholder()}
							maxLength={60}
						/>
					)}
				/>
				<form.AppField
					name={`${prefix}.value`}
					validators={{
						onChange: ({ value: phone }) => {
							try {
								normalizeHelpChannelValue(phone);
								return undefined;
							} catch {
								return m.support_phone_number_invalid();
							}
						},
					}}
					children={(field) => (
						<field.TextField
							label={m.support_phone_number()}
							placeholder={m.phone_number_placeholder()}
							inputMode="tel"
							maxLength={40}
						/>
					)}
				/>
				{channel.type === 'whatsapp' ? (
					<form.AppField
						name={`${prefix}.message`}
						validators={{
							onChange: ({ value: message }) =>
								message.length <= 300
									? undefined
									: m.whatsapp_default_message(),
						}}
						children={(field) => (
							<field.TextField
								label={m.whatsapp_default_message()}
								placeholder={m.whatsapp_default_message_placeholder()}
								maxLength={300}
							/>
						)}
					/>
				) : (
					<div className="hidden md:block" />
				)}
			</div>
		</section>
	);
}
