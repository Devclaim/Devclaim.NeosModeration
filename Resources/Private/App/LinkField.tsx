import { useEffect, useId, useRef, useState } from 'react';
import { type Api, ApiError, type LinkOption, type LinkType } from './api';
import { Icon } from './Icon';
import { MediaBrowser } from './MediaBrowser';

/**
 * A link as the link editor of the inspector edits it (README "Forms", editor "link"; the ValueObjectLinkEditor of
 * the Neos UI, with its texts): a document of the site (`search?q=…` finds them), a file of the media library (chosen
 * in the media browser, `browser`), a web address, an email address with subject, CC, BCC and text, or a phone
 * number. The link types and options ("Erweitert": title, new window, nofollow, download) are those the property
 * enables (`linkTypes`, `linkOptions`). `resolve?href=…` gives the label of a linked document or file.
 *
 * The value is that of the property, a Neos\Neos\Domain\Link\Link: {href, title, target, rel, download}, with the
 * label (and path) of a document or file for the field and the preview; null for none.
 */
export type LinkValue = {
	href: string;
	title: string | null;
	target: string | null;
	rel: string[];
	download: boolean;
	label?: string;
	path?: string;
};

const TYPES: Record<LinkType, string> = { Node: 'Dokument', Asset: 'Medien', Web: 'Web', MailTo: 'Mail', Phone: 'Telefon' };
type Document = { href: string; label: string; path?: string };
type Options = Pick<LinkValue, 'title' | 'target' | 'rel' | 'download'>;
type Mail = { recipient: string; subject: string; cc: string; bcc: string; body: string };

export function linkTypeOf(href: string): LinkType {
	if (href.startsWith('node://')) return 'Node';
	if (href.startsWith('asset://')) return 'Asset';
	if (href.startsWith('mailto:')) return 'MailTo';
	if (href.startsWith('tel:')) return 'Phone';
	return 'Web';
}

function parseMail(href: string): Mail {
	const [address, query = ''] = href.replace(/^mailto:/, '').split('?', 2);
	const mail: Mail = { recipient: decode(address), subject: '', cc: '', bcc: '', body: '' };
	for (const pair of query.split('&')) {
		const [key, value = ''] = pair.split('=', 2);
		if (key === 'subject' || key === 'cc' || key === 'bcc' || key === 'body') mail[key] = decode(value);
	}
	return mail;
}

function mailHref(mail: Mail): string {
	const query = (['subject', 'cc', 'bcc', 'body'] as const)
		.filter((key) => mail[key].trim() !== '')
		.map((key) => `${key}=${encodeURIComponent(mail[key].trim())}`);
	return mail.recipient.trim() === '' ? '' : `mailto:${mail.recipient.trim()}${query.length ? `?${query.join('&')}` : ''}`;
}

function decode(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/** "example.org/x" as the Web link type offers it: formatted as an https link */
function webHref(text: string): string {
	const trimmed = text.trim();
	return /^[\w.-]{2,}\.\w{2,10}(?:[/?#].*)?$/.test(trimmed) && !/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? `https://${trimmed}` : trimmed;
}

export function LinkField({
	api,
	id,
	labelledBy,
	describedBy,
	linkTypes,
	linkOptions,
	search,
	resolve,
	browser,
	value,
	invalid,
	onChange
}: {
	api: Api;
	id: string;
	labelledBy: string;
	describedBy?: string;
	linkTypes: LinkType[];
	linkOptions: LinkOption[];
	search?: string;
	resolve?: string;
	browser?: string;
	value: unknown;
	invalid: boolean;
	onChange: (value: LinkValue | null) => void;
}) {
	const link = value && typeof value === 'object' && typeof (value as LinkValue).href === 'string' ? (value as LinkValue) : null;
	const types = linkTypes.filter((type) => (type !== 'Node' || search) && (type !== 'Asset' || (browser && resolve)));
	const [type, setType] = useState<LinkType>(() => (link ? linkTypeOf(link.href) : types[0] ?? 'Web'));
	const [options, setOptions] = useState<Options>(() => ({
		title: link?.title ?? null,
		target: link?.target ?? null,
		rel: link?.rel ?? [],
		download: link?.download ?? false
	}));
	const [mail, setMail] = useState<Mail>(() => parseMail(link && linkTypeOf(link.href) === 'MailTo' ? link.href : ''));
	const [phone, setPhone] = useState(() => (link && linkTypeOf(link.href) === 'Phone' ? link.href.slice(4) : ''));
	const [browsing, setBrowsing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const uid = useId();

	const emit = (href: string, extra: Partial<LinkValue> = {}, withOptions: Options = options) =>
		onChange(href === '' ? null : { href, ...withOptions, ...extra });
	const setOption = (change: Partial<Options>) => {
		const next = { ...options, ...change };
		setOptions(next);
		if (link) emit(link.href, { label: link.label, path: link.path }, next);
	};
	const switchType = (next: LinkType) => {
		if (next === type) return;
		setType(next);
		setError(null);
		// the link of the other type is replaced by one of this type, as in the dialog of the inspector
		if (link) onChange(null);
		if (next === 'MailTo') setMail(parseMail(''));
		if (next === 'Phone') setPhone('');
	};

	// a document or file without its label (e.g. a value given back): its label from the API
	const resolving = useRef('');
	useEffect(() => {
		if (!link || link.label || !resolve || !['Node', 'Asset'].includes(linkTypeOf(link.href)) || resolving.current === link.href) return;
		resolving.current = link.href;
		api
			.read<Document>(`${resolve}${resolve.includes('?') ? '&' : '?'}href=${encodeURIComponent(link.href)}`)
			.then((found) => onChange({ ...link, label: found.label, path: found.path }))
			.catch(() => onChange({ ...link, label: linkTypeOf(link.href) === 'Node' ? 'Dokument existiert nicht' : 'Datei existiert nicht' }));
	}, [link, resolve, api, onChange]);

	const chooseAsset = (asset: string) => {
		if (!resolve) return;
		setError(null);
		const href = `asset://${asset}`;
		api
			.read<Document>(`${resolve}${resolve.includes('?') ? '&' : '?'}href=${encodeURIComponent(href)}`)
			.then((found) => emit(href, { label: found.label }))
			.catch((failure: unknown) =>
				setError(failure instanceof ApiError && failure.status === 404 ? 'Die Datei gibt es nicht.' : 'Die Datei ließ sich nicht laden.')
			);
	};

	const chosen = link && (type === 'Node' || type === 'Asset') && linkTypeOf(link.href) === type ? link : null;
	const anchor = chosen ? (chosen.href.split('#')[1] ?? '') : '';

	return (
		<div className="link-field" data-invalid={invalid || undefined} role="group" aria-labelledby={labelledBy} aria-describedby={describedBy}>
			{types.length > 1 && (
				<div className="choice-chips" role="group" aria-label="Art des Links">
					{types.map((linkType) => (
						<button key={linkType} type="button" className="filter" aria-pressed={type === linkType} onClick={() => switchType(linkType)}>
							{TYPES[linkType]}
						</button>
					))}
				</div>
			)}

			{chosen ? (
				<div className="link-field-chosen">
					<div className="link-field-chosen-text">
						<span className="link-field-chosen-label">{chosen.label ?? 'Laden ...'}</span>
						{chosen.path && <span className="muted">{chosen.path}</span>}
					</div>
					<div className="image-field-buttons">
						{type === 'Asset' && (
							<button type="button" className="button" onClick={() => setBrowsing(true)}>
								Ändern
							</button>
						)}
						<button type="button" className="button" onClick={() => onChange(null)}>
							Link löschen
						</button>
					</div>
				</div>
			) : type === 'Node' && search ? (
				<DocumentSearch api={api} id={id} search={search} onChoose={(document) => emit(document.href, { label: document.label, path: document.path })} />
			) : type === 'Asset' ? (
				<button id={id} type="button" className="image-field-choose" onClick={() => setBrowsing(true)}>
					<Icon name="plus" />
					<span>Datei auswählen</span>
				</button>
			) : type === 'MailTo' ? (
				<div className="link-field-grid">
					{(
						[
							['recipient', 'Empfänger', 'z. B.: recipient@example.com'],
							['subject', 'Betreff (optional)', ''],
							['cc', 'CC (optional)', 'z. B.: recipient1@example.com, recipient2@example.com, ...'],
							['bcc', 'BCC (optional)', 'z. B.: recipient1@example.com, recipient2@example.com, ...'],
							['body', 'Inhalt (optional)', '']
						] as const
					).map(([key, label, placeholder]) => (
						<div key={key} className={key === 'body' || key === 'recipient' || key === 'subject' ? 'link-field-wide' : undefined}>
							<label className="link-field-label" htmlFor={key === 'recipient' ? id : `${uid}-${key}`}>
								{label}
							</label>
							{key === 'body' ? (
								<textarea
									id={`${uid}-${key}`}
									className="control"
									rows={3}
									value={mail[key]}
									onChange={(event) => {
										const next = { ...mail, [key]: event.target.value };
										setMail(next);
										emit(mailHref(next));
									}}
								/>
							) : (
								<input
									id={key === 'recipient' ? id : `${uid}-${key}`}
									className="control"
									type={key === 'recipient' ? 'email' : 'text'}
									placeholder={placeholder}
									aria-invalid={key === 'recipient' && invalid ? true : undefined}
									value={mail[key]}
									onChange={(event) => {
										const next = { ...mail, [key]: event.target.value };
										setMail(next);
										emit(mailHref(next));
									}}
								/>
							)}
						</div>
					))}
				</div>
			) : type === 'Phone' ? (
				<input
					id={id}
					className="control"
					type="tel"
					inputMode="tel"
					placeholder="Telefonnummer eingeben oder einfügen"
					aria-invalid={invalid || undefined}
					value={phone}
					onChange={(event) => {
						setPhone(event.target.value);
						const number = event.target.value.replace(/[^\d+]/g, '');
						emit(number === '' ? '' : `tel:${number}`);
					}}
				/>
			) : (
				<input
					id={id}
					className="control"
					type="text"
					inputMode="url"
					placeholder="Link eingeben oder einfügen"
					aria-invalid={invalid || undefined}
					value={link && linkTypeOf(link.href) === 'Web' ? link.href : ''}
					onChange={(event) => emit(event.target.value.trim())}
					onBlur={(event) => emit(webHref(event.target.value))}
				/>
			)}

			{chosen && (
				<div className="link-field-anchor">
					<label className="link-field-label" htmlFor={`${uid}-anchor`}>
						Anker
					</label>
					<input
						id={`${uid}-anchor`}
						className="control"
						type="text"
						placeholder="Anker Name eingeben"
						value={anchor}
						onChange={(event) => {
							const name = event.target.value.replace(/^#/, '').trim();
							emit(chosen.href.split('#')[0] + (name ? `#${name}` : ''), { label: chosen.label, path: chosen.path });
						}}
					/>
				</div>
			)}

			{linkOptions.length > 0 && (
				<details className="link-field-options">
					<summary>Erweitert</summary>
					{linkOptions.includes('title') && (
						<div>
							<label className="link-field-label" htmlFor={`${uid}-title`}>
								Titel
							</label>
							<input
								id={`${uid}-title`}
								className="control"
								type="text"
								maxLength={200}
								placeholder="Link Titel eingeben"
								value={options.title ?? ''}
								onChange={(event) => setOption({ title: event.target.value === '' ? null : event.target.value })}
							/>
						</div>
					)}
					<div className="link-field-checks">
						{linkOptions.includes('targetBlank') && (
							<label className="link-field-check">
								<input type="checkbox" checked={options.target === '_blank'} onChange={(event) => setOption({ target: event.target.checked ? '_blank' : null })} />
								In einem neuen Fenster öffnen
							</label>
						)}
						{linkOptions.includes('relNofollow') && (
							<label className="link-field-check">
								<input
									type="checkbox"
									checked={options.rel.includes('nofollow')}
									onChange={(event) => setOption({ rel: event.target.checked ? [...options.rel.filter((rel) => rel !== 'nofollow'), 'nofollow'] : options.rel.filter((rel) => rel !== 'nofollow') })}
								/>
								Nicht folgen (SEO)
							</label>
						)}
						{linkOptions.includes('download') && (
							<label className="link-field-check">
								<input type="checkbox" checked={options.download} onChange={(event) => setOption({ download: event.target.checked })} />
								Herunterladen erzwingen
							</label>
						)}
					</div>
				</details>
			)}

			{error && <p className="field-error">{error}</p>}
			{browsing && browser && <MediaBrowser uri={browser} title="Datei auswählen" onChoose={chooseAsset} onClose={() => setBrowsing(false)} />}
		</div>
	);
}

/** the documents of the site, found by their properties as the link editor of the inspector finds them */
function DocumentSearch({ api, id, search, onChoose }: { api: Api; id: string; search: string; onChoose: (document: Document) => void }) {
	const [term, setTerm] = useState('');
	const [documents, setDocuments] = useState<Document[] | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let current = true;
		const timer = window.setTimeout(() => {
			api
				.read<{ documents: Document[] }>(`${search}${search.includes('?') ? '&' : '?'}q=${encodeURIComponent(term.trim())}`)
				.then((found) => {
					if (!current) return;
					setDocuments(found.documents);
					setFailed(false);
				})
				.catch(() => current && setFailed(true));
		}, 200);
		return () => {
			current = false;
			window.clearTimeout(timer);
		};
	}, [api, search, term]);

	return (
		<div className="link-field-search">
			<label className="search">
				<Icon name="search" />
				<span className="visually-hidden">Dokument suchen</span>
				<input id={id} type="search" placeholder="Dokument suchen" value={term} onChange={(event) => setTerm(event.target.value)} />
			</label>
			<ul className="link-field-documents" aria-label="Dokumente" aria-busy={documents === null}>
				{failed ? (
					<li className="muted">Die Dokumente ließen sich nicht laden.</li>
				) : documents?.length === 0 ? (
					<li className="muted">Kein Dokument gefunden.</li>
				) : (
					documents?.map((document) => (
						<li key={document.href}>
							<button type="button" className="link-field-document" onClick={() => onChoose(document)}>
								<span>{document.label}</span>
								{document.path && <span className="muted">{document.path}</span>}
							</button>
						</li>
					))
				)}
			</ul>
		</div>
	);
}
