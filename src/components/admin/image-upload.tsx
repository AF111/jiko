import { ImagePlus, Loader2, RefreshCw, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '#/paraglide/messages';

const IMAGE_TYPES = new Set([
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/avif',
]);
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

export function ImageUpload({
	value,
	onChange,
	scope,
	label = m.image(),
	shape = 'landscape',
}: {
	value: string;
	onChange: (url: string, blurHash?: string) => void;
	scope: 'items' | 'categories' | 'business' | 'expenses';
	label?: string;
	shape?: 'square' | 'landscape' | 'cover';
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [uploading, setUploading] = useState(false);
	const [dragging, setDragging] = useState(false);
	const [previewUrl, setPreviewUrl] = useState('');
	const [previewFailed, setPreviewFailed] = useState(false);
	const [error, setError] = useState('');

	const selectFile = () => {
		if (!uploading) inputRef.current?.click();
	};

	async function handleFile(file: File) {
		if (!IMAGE_TYPES.has(file.type)) {
			setError(m.invalid_image_type());
			return;
		}
		if (file.size > MAX_IMAGE_SIZE) {
			setError(m.image_too_large());
			return;
		}

		const localPreview = URL.createObjectURL(file);
		setPreviewUrl(localPreview);
		setPreviewFailed(false);
		setUploading(true);
		setError('');
		const body = new FormData();
		body.set('file', file);
		body.set('scope', scope);
		try {
			const response = await fetch('/api/upload', {
				method: 'POST',
				body,
				credentials: 'same-origin',
			});
			const contentType = response.headers.get('content-type') ?? '';
			const result = contentType.includes('application/json')
				? ((await response.json()) as {
						url?: string;
						blurHash?: string;
						error?: string;
					})
				: { error: await response.text() };
			if (!response.ok || !result.url)
				throw new Error(result.error || m.image_upload_failed());
			onChange(result.url, result.blurHash ?? '');
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.image_upload_failed(),
			);
		} finally {
			setUploading(false);
			setPreviewUrl('');
			URL.revokeObjectURL(localPreview);
			if (inputRef.current) inputRef.current.value = '';
		}
	}

	const displayedImage = previewUrl || value;
	const shapeClass =
		shape === 'square'
			? 'aspect-square max-w-64'
			: shape === 'cover'
				? 'aspect-[16/7]'
				: 'aspect-[3/2] max-w-lg';

	return (
		<div>
			<div className="flex items-end justify-between gap-3">
				<div>
					<p className="text-sm font-semibold text-foreground">{label}</p>
					<p className="mt-1 text-xs text-muted">{m.image_formats_hint()}</p>
				</div>
				{value && !uploading && (
					<button
						type="button"
						onClick={() => {
							onChange('', '');
							setPreviewFailed(false);
							setError('');
						}}
						className="ui-button ui-button--ghost ui-button--small shrink-0 text-accent"
					>
						<X size={14} /> {m.remove_image()}
					</button>
				)}
			</div>

			<input
				ref={inputRef}
				type="file"
				accept="image/jpeg,image/png,image/webp,image/avif"
				className="sr-only"
				onChange={(event) => {
					const file = event.target.files?.[0];
					if (file) void handleFile(file);
				}}
			/>

			<button
				type="button"
				disabled={uploading}
				aria-busy={uploading}
				onClick={selectFile}
				onDragEnter={(event) => {
					event.preventDefault();
					if (!uploading) setDragging(true);
				}}
				onDragOver={(event) => {
					event.preventDefault();
					if (!uploading) setDragging(true);
				}}
				onDragLeave={(event) => {
					event.preventDefault();
					if (!event.currentTarget.contains(event.relatedTarget as Node))
						setDragging(false);
				}}
				onDrop={(event) => {
					event.preventDefault();
					setDragging(false);
					const file = event.dataTransfer.files[0];
					if (file && !uploading) void handleFile(file);
				}}
				className={`group relative mt-2 grid w-full overflow-hidden rounded-ui border border-dashed bg-surface-muted text-left transition ${shapeClass} ${
					dragging
						? 'border-brand bg-info-tint ring-2 ring-info/20'
						: 'border-ui-border hover:border-ui-border-strong'
				} disabled:cursor-wait`}
			>
				{displayedImage && !previewFailed ? (
					<img
						key={displayedImage}
						src={displayedImage}
						alt=""
						onError={() => {
							setPreviewFailed(true);
							setError(m.image_preview_unavailable());
						}}
						className={`absolute inset-0 size-full ${
							shape === 'square' ? 'object-contain p-3' : 'object-cover'
						}`}
					/>
				) : (
					<span className="absolute inset-0 grid place-items-center p-4 text-center">
						<span>
							<span className="mx-auto grid size-12 place-items-center rounded-ui bg-surface text-brand shadow-sm">
								<ImagePlus size={22} />
							</span>
							<span className="mt-3 block text-sm font-bold text-foreground">
								{m.choose_image()}
							</span>
							<span className="mt-1 block text-xs text-muted">
								{m.drop_image_here()}
							</span>
						</span>
					</span>
				)}

				{displayedImage && !uploading && !previewFailed && (
					<span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/70 to-transparent px-4 pb-4 pt-10 text-sm font-bold text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
						<RefreshCw size={15} /> {m.replace_image()}
					</span>
				)}

				{uploading && (
					<span className="absolute inset-0 grid place-items-center bg-surface/90 text-center backdrop-blur-sm">
						<span>
							<Loader2 size={28} className="mx-auto animate-spin text-brand" />
							<span className="mt-3 block text-sm font-bold text-foreground">
								{m.uploading_image()}
							</span>
						</span>
					</span>
				)}

				{dragging && (
					<span className="absolute inset-0 grid place-items-center bg-brand/90 text-sm font-bold text-white">
						<span className="flex items-center gap-2">
							<Upload size={18} /> {m.drop_image_here()}
						</span>
					</span>
				)}
			</button>

			<p
				role={error ? 'alert' : undefined}
				aria-live={error ? 'polite' : undefined}
				data-error={Boolean(error)}
				className="ui-field-feedback"
				title={error}
			>
				{error || '\u00A0'}
			</p>
		</div>
	);
}
