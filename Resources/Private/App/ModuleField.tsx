import { useEffect, useId, useRef, useState } from 'react';
import { LoadingBar } from './LoadingBar';

/**
 * A field whose editor comes from another package (README "Forms", editor "module"): an ES module on this host with
 *
 *     mount(element, {value, onChange, language, options}) → {update(value), unmount()}
 *
 * e.g. the OccurrenceEditor of the inspector and the rich-text editor (CKEditor) of the inline editing of the Neos UI
 * (Devclaim.NeosUiEditors, standalone). It renders into its element with its own framework. The element is in the
 * document, not in the shadow root of the app (CKEditor needs the selection of the document): a child of the host,
 * shown here through a slot. Its styles are its own (in the element or in the head of the page).
 */
type Mounted = { update: (value: unknown) => void; unmount: () => void };
type Module = { mount: (element: HTMLElement, options: Record<string, unknown>) => Mounted };

export function ModuleField({
	uri,
	value,
	options,
	onChange
}: {
	uri: string;
	value: unknown;
	options?: Record<string, unknown>;
	onChange: (value: unknown) => void;
}) {
	const slot = useRef<HTMLSlotElement>(null);
	const name = `module-field-${useId().replace(/:/g, '')}`;
	const mounted = useRef<Mounted | null>(null);
	const change = useRef(onChange);
	change.current = onChange;
	// what the editor itself gave: no need to give it back
	const own = useRef<unknown>(value);
	const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

	useEffect(() => {
		let active = true;
		// in the document, next to the app in its host; shown in the place of the slot
		const element = document.createElement('div');
		element.slot = name;
		const root = slot.current?.getRootNode();
		(root instanceof ShadowRoot ? root.host : slot.current?.parentElement)?.append(element);
		import(uri)
			.then((module: Module) => {
				if (!active) return;
				mounted.current = module.mount(element, {
					value: own.current ?? null,
					onChange: (next: unknown) => {
						own.current = next;
						change.current(next);
					},
					language: 'de',
					options: options ?? {}
				});
				setState('ready');
			})
			.catch((error: unknown) => {
				console.error(`The editor ${uri} could not be loaded`, error);
				if (active) setState('failed');
			});
		return () => {
			active = false;
			mounted.current?.unmount();
			mounted.current = null;
			element.remove();
		};
		// one editor per field: its options do not change
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [uri]);

	useEffect(() => {
		if (mounted.current && value !== own.current) {
			own.current = value;
			mounted.current.update(value ?? null);
		}
	}, [value]);

	return (
		<div className="module-field" aria-busy={state === 'loading'}>
			{state === 'loading' && <LoadingBar active />}
			{state === 'failed' && <p className="field-error">Dieses Feld ließ sich nicht laden. Bitte laden Sie die Seite neu.</p>}
			<slot ref={slot} name={name} />
		</div>
	);
}
