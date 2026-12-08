import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from './Icon';

export type Crop = { x: number; y: number; width: number; height: number };
type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

/** the largest crop of this aspect ratio in the middle of the image (the whole image without one) */
export function centeredCrop(width: number, height: number, ratio: { width: number; height: number } | null): Crop {
	if (!ratio) return { x: 0, y: 0, width, height };
	const factor = ratio.width / ratio.height;
	const cropWidth = Math.min(width, Math.round(height * factor));
	const cropHeight = Math.min(height, Math.round(cropWidth / factor));
	return { x: Math.round((width - cropWidth) / 2), y: Math.round((height - cropHeight) / 2), width: cropWidth, height: cropHeight };
}

/**
 * The crop of an image, as the image editor of the inspector offers it: the image (`src`, the whole of it, any size)
 * with a frame of the aspect ratio (free without one), moved by dragging it or the arrow keys, sized by its corners.
 * The crop in the pixels of the original (`width` × `height`).
 */
export function CropDialog({
	src,
	width,
	height,
	aspectRatio,
	initial,
	busy,
	onApply,
	onClose
}: {
	src: string;
	width: number;
	height: number;
	aspectRatio: { width: number; height: number } | null;
	initial: Crop | null;
	busy: boolean;
	onApply: (crop: Crop) => void;
	onClose: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const image = useRef<HTMLImageElement>(null);
	const [crop, setCrop] = useState<Crop>(() => initial ?? centeredCrop(width, height, aspectRatio));
	const drag = useRef<{ handle: Handle; startX: number; startY: number; start: Crop; scale: number } | null>(null);

	useEffect(() => {
		dialog.current?.showModal();
	}, []);

	const ratio = aspectRatio ? aspectRatio.width / aspectRatio.height : null;
	const minimum = Math.max(16, Math.round(Math.min(width, height) / 20));

	const clamp = (next: Crop): Crop => {
		const cropWidth = Math.min(Math.max(next.width, minimum), width);
		const cropHeight = Math.min(Math.max(next.height, minimum), height);
		return {
			width: Math.round(cropWidth),
			height: Math.round(cropHeight),
			x: Math.round(Math.min(Math.max(next.x, 0), width - cropWidth)),
			y: Math.round(Math.min(Math.max(next.y, 0), height - cropHeight))
		};
	};

	const resize = (start: Crop, handle: Exclude<Handle, 'move'>, dx: number, dy: number): Crop => {
		const west = handle === 'nw' || handle === 'sw';
		const north = handle === 'nw' || handle === 'ne';
		// the opposite corner stays where it is
		const anchorX = west ? start.x + start.width : start.x;
		const anchorY = north ? start.y + start.height : start.y;
		let cropWidth = Math.max(minimum, start.width + (west ? -dx : dx));
		let cropHeight = Math.max(minimum, start.height + (north ? -dy : dy));
		// no farther than the edges on the side that moves
		cropWidth = Math.min(cropWidth, west ? anchorX : width - anchorX);
		cropHeight = Math.min(cropHeight, north ? anchorY : height - anchorY);
		if (ratio) {
			// the larger change leads, the other side follows the ratio, both inside the image
			if (cropWidth / cropHeight > ratio) cropWidth = cropHeight * ratio;
			else cropHeight = cropWidth / ratio;
		}
		return clamp({ x: west ? anchorX - cropWidth : anchorX, y: north ? anchorY - cropHeight : anchorY, width: cropWidth, height: cropHeight });
	};

	const onPointerDown = (handle: Handle) => (event: PointerEvent<HTMLElement>) => {
		const shown = image.current?.getBoundingClientRect();
		if (!shown || shown.width === 0) return;
		event.preventDefault();
		event.stopPropagation();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag.current = { handle, startX: event.clientX, startY: event.clientY, start: crop, scale: width / shown.width };
	};
	const onPointerMove = (event: PointerEvent<HTMLElement>) => {
		const current = drag.current;
		if (!current) return;
		const dx = (event.clientX - current.startX) * current.scale;
		const dy = (event.clientY - current.startY) * current.scale;
		setCrop(
			current.handle === 'move'
				? clamp({ ...current.start, x: current.start.x + dx, y: current.start.y + dy })
				: resize(current.start, current.handle, dx, dy)
		);
	};
	const onPointerUp = () => {
		drag.current = null;
	};
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const step = Math.max(1, Math.round(width / (event.shiftKey ? 10 : 100)));
		const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
		const move = moves[event.key];
		if (!move) return;
		event.preventDefault();
		setCrop((current) => clamp({ ...current, x: current.x + move[0], y: current.y + move[1] }));
	};

	const percent = (value: number, of: number) => `${(value / of) * 100}%`;

	return (
		<dialog ref={dialog} className="crop-dialog" aria-label="Bild zuschneiden" onClose={onClose}>
			<header className="media-dialog-header">
				<h2>Bild zuschneiden</h2>
				<button type="button" className="icon-button" aria-label="Schließen" onClick={onClose}>
					<Icon name="close" />
				</button>
			</header>
			<div className="crop-dialog-stage">
				<div className="crop-dialog-image" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
					<img ref={image} src={src} alt="" draggable={false} />
					<div
						className="crop-dialog-frame"
						role="slider"
						tabIndex={0}
						aria-label="Ausschnitt, mit den Pfeiltasten verschieben"
						aria-valuetext={`${crop.width} × ${crop.height} Pixel ab ${crop.x}, ${crop.y}`}
						style={{ left: percent(crop.x, width), top: percent(crop.y, height), width: percent(crop.width, width), height: percent(crop.height, height) }}
						onPointerDown={onPointerDown('move')}
						onKeyDown={onKeyDown}
					>
						{(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
							<span key={handle} className={`crop-dialog-handle crop-dialog-handle-${handle}`} onPointerDown={onPointerDown(handle)} />
						))}
					</div>
				</div>
			</div>
			<footer className="crop-dialog-footer">
				<span className="muted">
					{aspectRatio ? `Format ${aspectRatio.width}:${aspectRatio.height} · ` : ''}
					{crop.width} × {crop.height} Pixel
				</span>
				<div className="image-field-buttons">
					<button type="button" className="button" onClick={onClose}>
						Abbrechen
					</button>
					<button type="button" className="button button-primary" disabled={busy} aria-busy={busy} onClick={() => onApply(crop)}>
						Übernehmen
					</button>
				</div>
			</footer>
		</dialog>
	);
}
