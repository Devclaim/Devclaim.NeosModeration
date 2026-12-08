import { useEffect, useRef } from 'react';
import { Icon } from './Icon';

type Callbacks = { assetChosen?: (id: string) => void; close?: () => void };
declare global {
	interface Window {
		NeosMediaBrowserCallbacks?: Callbacks;
	}
}

/**
 * The media browser of the Neos UI (`uri`, the module media/browser) in a dialog over the app, as the inspector shows
 * it for images and linked files; files can be uploaded there too. The media browser reports the chosen asset to
 * `window.NeosMediaBrowserCallbacks.assetChosen` of the window that shows it: set while the dialog is open, the
 * previous callbacks given back when it closes.
 */
export function MediaBrowser({
	uri,
	title,
	onChoose,
	onClose
}: {
	uri: string;
	title: string;
	onChoose: (asset: string) => void;
	onClose: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const choose = useRef(onChoose);
	choose.current = onChoose;
	const close = useRef(onClose);
	close.current = onClose;

	useEffect(() => {
		dialog.current?.showModal();
		const previous = window.NeosMediaBrowserCallbacks;
		window.NeosMediaBrowserCallbacks = {
			assetChosen(asset: string) {
				close.current();
				choose.current(asset);
			},
			close() {
				close.current();
			}
		};
		return () => {
			window.NeosMediaBrowserCallbacks = previous;
		};
	}, []);

	return (
		<dialog ref={dialog} className="media-dialog" aria-label={title} onClose={() => close.current()}>
			<header className="media-dialog-header">
				<h2>{title}</h2>
				<button type="button" className="icon-button" aria-label="Schließen" onClick={() => close.current()}>
					<Icon name="close" />
				</button>
			</header>
			<iframe className="media-dialog-frame" title="Medienverwaltung" src={uri} />
		</dialog>
	);
}
