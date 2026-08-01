import decodeAvif, { init as initAvifDecode } from '@jsquash/avif/decode';
import avifDecodeWasm from '@jsquash/avif/codec/dec/avif_dec.wasm?module';
import decodeJpeg, { init as initJpegDecode } from '@jsquash/jpeg/decode';
import jpegDecodeWasm from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm?module';
import decodePng, { init as initPngDecode } from '@jsquash/png/decode';
import pngDecodeWasm from '@jsquash/png/codec/pkg/squoosh_png_bg.wasm?module';
import resize, { initResize } from '@jsquash/resize';
import resizeWasm from '@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm?module';
import decodeWebp, { init as initWebpDecode } from '@jsquash/webp/decode';
import webpDecodeWasm from '@jsquash/webp/codec/dec/webp_dec.wasm?module';
import encodeWebp, { init as initWebpEncode } from '@jsquash/webp/encode';
import webpEncodeWasm from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?module';
import { encode } from 'blurhash';
import {
	imageDefaultWidth,
	imageVariantWidths,
	type ImageVariantScope,
} from './image-variants';

const MAX_DECODED_PIXELS = 40_000_000;

let codecsReady: Promise<unknown> | undefined;

function initializeCodecs() {
	codecsReady ??= Promise.all([
		initAvifDecode(avifDecodeWasm),
		initJpegDecode(jpegDecodeWasm),
		initPngDecode(pngDecodeWasm),
		initResize(resizeWasm),
		initWebpDecode(webpDecodeWasm),
		initWebpEncode(webpEncodeWasm),
	]);
	return codecsReady;
}

async function decodeImage(contents: ArrayBuffer, contentType: string) {
	await initializeCodecs();
	switch (contentType) {
		case 'image/avif':
			return decodeAvif(contents);
		case 'image/jpeg':
			return decodeJpeg(contents);
		case 'image/png':
			return decodePng(contents);
		case 'image/webp':
			return decodeWebp(contents);
		default:
			throw new Error('Unsupported image type');
	}
}

export async function createResponsiveWebpVariants({
	contents,
	contentType,
	scope,
}: {
	contents: ArrayBuffer;
	contentType: string;
	scope: ImageVariantScope;
}) {
	const decoded = await decodeImage(contents, contentType);
	if (!decoded) throw new Error('Image decoding returned no pixels');
	if (
		!Number.isInteger(decoded.width) ||
		!Number.isInteger(decoded.height) ||
		decoded.width < 1 ||
		decoded.height < 1 ||
		decoded.width > 12_000 ||
		decoded.height > 12_000 ||
		decoded.width * decoded.height > MAX_DECODED_PIXELS ||
		Math.max(decoded.width / decoded.height, decoded.height / decoded.width) >
			20
	)
		throw new Error('Image dimensions are invalid or too large');

	const blurHashMaxDimension = 32;
	const blurHashScale = Math.min(
		1,
		blurHashMaxDimension / Math.max(decoded.width, decoded.height),
	);
	const blurHashWidth = Math.max(1, Math.round(decoded.width * blurHashScale));
	const blurHashHeight = Math.max(
		1,
		Math.round(decoded.height * blurHashScale),
	);
	const blurHashImage =
		blurHashWidth === decoded.width && blurHashHeight === decoded.height
			? decoded
			: await resize(decoded, {
					width: blurHashWidth,
					height: blurHashHeight,
					method: 'lanczos3',
					fitMethod: 'stretch',
				});
	const blurHash = encode(
		new Uint8ClampedArray(blurHashImage.data),
		blurHashWidth,
		blurHashHeight,
		4,
		3,
	);

	const variants: Array<{
		width: number;
		height: number;
		contents: ArrayBuffer;
	}> = [];
	for (const width of imageVariantWidths[scope]) {
		const height = Math.max(
			1,
			Math.round((decoded.height * width) / decoded.width),
		);
		const resized =
			width === decoded.width && height === decoded.height
				? decoded
				: await resize(decoded, {
						width,
						height,
						method: 'lanczos3',
						fitMethod: 'stretch',
					});
		const encoded = await encodeWebp(resized, {
			quality: width <= 320 ? 80 : 84,
			method: 4,
			alpha_quality: 92,
			use_sharp_yuv: 1,
		});
		variants.push({ width, height, contents: encoded });
	}
	return {
		width: decoded.width,
		height: decoded.height,
		blurHash,
		defaultWidth: imageDefaultWidth[scope],
		variants,
	};
}
