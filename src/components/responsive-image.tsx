import type { ImgHTMLAttributes } from 'react';
import {
	imageUiSlotProps,
	type ImageUiSlot,
	responsiveImageSrcSet,
} from '#/lib/image-variants';

export function ResponsiveImage({
	src,
	alt,
	sizes,
	imageSlot,
	...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & {
	src: string;
	alt: string;
	imageSlot?: ImageUiSlot;
}) {
	const srcSet = responsiveImageSrcSet(src);
	const slot = imageSlot ? imageUiSlotProps(src, imageSlot) : undefined;
	return (
		<img
			{...props}
			src={slot?.src ?? src}
			alt={alt}
			srcSet={srcSet}
			sizes={srcSet ? (sizes ?? slot?.sizes ?? '100vw') : undefined}
		/>
	);
}
