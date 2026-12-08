import { useState } from 'react';
import { type Api, ApiError } from './api';
import { Icon } from './Icon';
import { centeredCrop, type Crop, CropDialog } from './CropDialog';
import { MediaBrowser } from './MediaBrowser';

/**
 * An image of the Neos media library (README "Forms", editor "image"): chosen in the media browser of the Neos UI
 * (`browser`, shown in a dialog, MediaBrowser; images can be uploaded there too), as the image editor of the inspector
 * does; `resolve?asset=…` gives
 * its thumbnail and what the preview needs. With `crop` it is cropped as there ("Zuschneiden", in the aspect ratio of
 * the property; with `force` right after choosing): POST `resolve` {asset, crop} makes the crop, an image variant.
 * The value is that answer, `{asset, variant?, crop?, …}`, or null.
 */
export type ImageValue = {
	asset: string;
	/** its crop: an image variant (width, height, thumbnail and version are those of the crop) */
	variant?: string | null;
	crop?: Crop | null;
	label?: string;
	thumbnail?: string | null;
	/** the whole image, large enough to crop it, and its size */
	preview?: string | null;
	original?: { width: number; height: number };
	width?: number;
	height?: number;
	mediaType?: string;
	version?: string;
};

/** the crop of the image editor of the inspector: its locked aspect ratio, cropped right after choosing (force) */
export type ImageCrop = { aspectRatio: { width: number; height: number } | null; force: boolean };

export function ImageField({
	api,
	id,
	labelledBy,
	describedBy,
	browser,
	resolve,
	crop,
	value,
	invalid,
	onChange
}: {
	api: Api;
	id: string;
	labelledBy: string;
	describedBy?: string;
	browser: string;
	resolve: string;
	crop?: ImageCrop | null;
	value: unknown;
	invalid: boolean;
	onChange: (value: ImageValue | null) => void;
}) {
	const image = value && typeof value === 'object' && 'asset' in value ? (value as ImageValue) : null;
	const [open, setOpen] = useState(false);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [cropping, setCropping] = useState(false);
	const failed = (failure: unknown) =>
		setError(failure instanceof ApiError && failure.status === 404 ? 'Das ist kein Bild.' : 'Das Bild ließ sich nicht laden.');
	const applyCrop = (asset: string, rectangle: Crop) =>
		api.write<ImageValue>(resolve, { asset, crop: rectangle }).then((cropped) => {
			onChange(cropped);
			return cropped;
		});
	const choose = (asset: string) => {
		setLoading(true);
		setError(null);
		const uri = `${resolve}${resolve.includes('?') ? '&' : '?'}asset=${encodeURIComponent(asset)}`;
		api
			.read<ImageValue>(uri)
			.then(async (chosen) => {
				// a forced crop: at once in the middle, as the inspector does, then to be adjusted
				if (crop?.force && chosen.original) {
					await applyCrop(chosen.asset, centeredCrop(chosen.original.width, chosen.original.height, crop.aspectRatio));
					setCropping(true);
				} else {
					onChange(chosen);
				}
			})
			.catch(failed)
			.finally(() => setLoading(false));
	};
	const recrop = (rectangle: Crop) => {
		if (!image) return;
		setLoading(true);
		setError(null);
		applyCrop(image.asset, rectangle)
			.then(() => setCropping(false))
			.catch(failed)
			.finally(() => setLoading(false));
	};

	return (
		<div className="image-field" data-invalid={invalid || undefined} aria-busy={loading}>
			{image ? (
				<div className="image-field-chosen">
					{image.thumbnail ? <img src={image.thumbnail} alt="" className="image-field-thumbnail" /> : <span className="image-field-thumbnail" />}
					<span className="image-field-label">{image.label || 'Bild'}</span>
					<div className="image-field-buttons">
						<button type="button" className="button" onClick={() => setOpen(true)} aria-describedby={describedBy}>
							Ändern
						</button>
						{crop && image.preview && image.original && (
							<button type="button" className="button" disabled={loading} onClick={() => setCropping(true)}>
								Zuschneiden
							</button>
						)}
						<button type="button" className="button" onClick={() => onChange(null)}>
							Entfernen
						</button>
					</div>
				</div>
			) : (
				<button
					id={id}
					type="button"
					className="image-field-choose"
					aria-labelledby={`${labelledBy} ${id}`}
					aria-describedby={describedBy}
					disabled={loading}
					onClick={() => setOpen(true)}
				>
					<Icon name="plus" />
					<span>{loading ? 'Bild wird geladen …' : 'Bild auswählen'}</span>
				</button>
			)}
			{error && <p className="field-error">{error}</p>}
			{cropping && image?.preview && image.original && (
				<CropDialog
					src={image.preview}
					width={image.original.width}
					height={image.original.height}
					aspectRatio={crop?.aspectRatio ?? null}
					initial={image.crop ?? null}
					busy={loading}
					onApply={recrop}
					onClose={() => setCropping(false)}
				/>
			)}
			{open && <MediaBrowser uri={browser} title="Bild auswählen" onChoose={choose} onClose={() => setOpen(false)} />}
		</div>
	);
}
