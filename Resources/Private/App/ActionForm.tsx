import { useEffect, useMemo, useState } from 'react';
import { type Api, ApiError, type FormDescription, type FormField, type ScreenAction } from './api';
import { apiErrorMessage, ERROR_LABELS } from './format';
import { Icon } from './Icon';
import { LoadingBar } from './LoadingBar';
import { ImageField } from './ImageField';
import { LinkField } from './LinkField';
import { ModuleField } from './ModuleField';
import { Preview } from './Preview';
import { RichTextField } from './RichTextField';
import { Select } from './Select';

/**
 * An action of a screen (README "Forms"): a form of another package, rendered by the app from what its API describes
 * (GET uri), sent to the same API (POST uri, {locale, values}) with the session. Its fields by group; an editor of
 * the package itself (editor "module", e.g. the OccurrenceEditor of the Neos inspector) is loaded from there. Errors
 * of the API ({field: code}) are shown at their fields; sent, the app shows its message and selects what it created.
 *
 * With a preview (a page of the website): beside the form (below it where the app is narrow), it shows what is
 * entered as the website would. It gets the fields, the values and the errors ({type: "moderation:preview"}) on every
 * change; read only.
 */
export function ActionForm({
	api,
	action,
	backLabel = 'Zur Liste',
	onBack,
	onSubmitted
}: {
	api: Api;
	action: ScreenAction;
	/** the back button (and Escape on phones): to where the form was opened from */
	backLabel?: string;
	onBack: () => void;
	onSubmitted: (item: string | null, message: string | null) => void;
}) {
	const [form, setForm] = useState<FormDescription | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [values, setValues] = useState<Record<string, unknown>>({});
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [general, setGeneral] = useState<string | null>(null);
	const [sending, setSending] = useState(false);

	useEffect(() => {
		api
			.form(action.uri)
			.then((loaded) => {
				// the values it opens with (a case edited with its form), else empty
				setValues(loaded.values ?? {});
				setForm(loaded);
			})
			.catch((error: unknown) => setLoadError(error instanceof ApiError ? apiErrorMessage(error.status, error.code) : 'Laden fehlgeschlagen.'));
	}, [api, action.uri]);

	const set = (name: string, value: unknown) => {
		setValues((previous) => ({ ...previous, [name]: value }));
		setErrors((previous) => {
			if (!(name in previous)) return previous;
			const { [name]: _removed, ...rest } = previous;
			return rest;
		});
	};

	// a field with a condition only while it holds (README "Forms", visibleWhen)
	const visible = (field: FormField) => !field.visibleWhen || values[field.visibleWhen.field] === field.visibleWhen.value;

	// what the browser can tell before sending: required fields
	const missing = (fields: FormField[]) =>
		Object.fromEntries(
			fields
				.filter((field) => field.required)
				.filter((field) => {
					const value = values[field.name];
					return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
				})
				.map((field) => [field.name, 'required'])
		);

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		if (!form || sending) return;
		const shown = form.fields.filter(visible);
		const required = missing(shown);
		setGeneral(null);
		if (Object.keys(required).length > 0) {
			setErrors(required);
			return;
		}
		setSending(true);
		try {
			// the values of the fields shown, not of those hidden by their condition
			const names = new Set(shown.map((field) => field.name));
			const sent = Object.fromEntries(Object.entries(values).filter(([name]) => names.has(name)));
			const result = await api.submitForm(action.uri, sent);
			onSubmitted(result.item ?? null, result.message ?? form.successMessage ?? null);
		} catch (error) {
			if (error instanceof ApiError && error.status === 422 && Object.keys(error.errors).length > 0) {
				const known = new Set(form.fields.map((field) => field.name));
				const fieldErrors = Object.fromEntries(Object.entries(error.errors).filter(([name]) => known.has(name)));
				setErrors(fieldErrors);
				if (Object.keys(fieldErrors).length < Object.keys(error.errors).length) {
					setGeneral('Einige Angaben wurden nicht angenommen. Bitte prüfen Sie sie.');
				}
			} else {
				setGeneral(error instanceof ApiError ? apiErrorMessage(error.status, error.code) : 'Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.');
			}
		} finally {
			setSending(false);
		}
	}

	const preview = form?.preview ?? null;
	const groups = form ? [...new Set(form.fields.map((field) => field.group ?? ''))] : [];
	const previewData = useMemo(() => ({ fields: form?.fields ?? [], values, errors }), [form, values, errors]);

	return (
		<article className="detail detail-loaded" aria-labelledby="action-title">
			<header className="detail-header">
				<button type="button" className="back-button" onClick={onBack}>
					<Icon name="back" />
					<span>{backLabel}</span>
				</button>
				<div className="detail-heading">
					<h2 id="action-title">{form?.title ?? action.label}</h2>
				</div>
				<LoadingBar active={form === null && loadError === null} edge="bottom" />
			</header>
			{loadError && <p className="list-message" role="alert">{loadError}</p>}
			{form && (
				<div className={preview ? 'action-form-layout' : undefined}>
					<form className="action-form" onSubmit={submit} noValidate>
						{form.intro && <p className="hint action-form-intro">{form.intro}</p>}
						{groups.map((group) => (
							<section key={group} className="panel-section">
								{group && <h3 className="section-title">{group}</h3>}
								<div className="field-grid">
									{form.fields
										.filter((field) => (field.group ?? '') === group && visible(field))
										.map((field) => (
											<FormFieldControl key={field.name} api={api} field={field} value={values[field.name]} error={errors[field.name]} onChange={(value) => set(field.name, value)} />
										))}
								</div>
							</section>
						))}
						<div className="action-form-footer">
							{general && (
								<p className="field-error" role="alert">
									{general}
								</p>
							)}
							{form.sender && (
								<p className="hint">
									Gesendet als <strong>{form.sender.name}</strong>
									{form.sender.email ? ` (${form.sender.email})` : ''}
								</p>
							)}
							<div className="action-form-buttons">
								<button type="button" className="button" onClick={onBack}>
									Abbrechen
								</button>
								<button type="submit" className="button button-primary" disabled={sending} aria-busy={sending}>
									{form.submitLabel ?? 'Senden'}
								</button>
							</div>
						</div>
					</form>
					{preview && (
						<aside className="action-form-preview" aria-label="Vorschau">
							<h3 className="section-title">Vorschau</h3>
							<Preview uri={preview.uri} data={previewData} previewKey={action.key} editable={false} onCorrect={() => undefined} />
						</aside>
					)}
				</div>
			)}
		</article>
	);
}

function FormFieldControl({
	api,
	field,
	value,
	error,
	onChange
}: {
	api: Api;
	field: FormField;
	value: unknown;
	error: string | undefined;
	onChange: (value: unknown) => void;
}) {
	const id = `form-${field.name}`;
	const describedBy = [error ? `${id}-error` : '', field.hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined;
	const text = typeof value === 'string' ? value : '';
	const wide = !['select', 'url'].includes(field.editor) || field.name === 'linkLabel';
	const common = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy };

	return (
		<div className={wide ? 'field field-wide' : 'field'}>
			<label htmlFor={['richText', 'module', 'multiSelect', 'image', 'link'].includes(field.editor) ? undefined : id} id={`${id}-label`} className={field.hideLabel ? 'field-label visually-hidden' : 'field-label'}>
				{field.label}
				{!field.required && <span className="muted"> (optional)</span>}
			</label>
			{field.editor === 'richText' ? (
				<RichTextField id={id} labelledBy={`${id}-label`} describedBy={describedBy} value={text} invalid={Boolean(error)} onChange={onChange} />
			) : field.editor === 'image' && field.browser && field.resolve ? (
				<ImageField
					api={api}
					id={id}
					labelledBy={`${id}-label`}
					describedBy={describedBy}
					browser={field.browser}
					resolve={field.resolve}
					crop={field.crop}
					value={value}
					invalid={Boolean(error)}
					onChange={onChange}
				/>
			) : field.editor === 'link' ? (
				<LinkField
					api={api}
					id={id}
					labelledBy={`${id}-label`}
					describedBy={describedBy}
					linkTypes={field.linkTypes ?? ['Web']}
					linkOptions={field.linkOptions ?? []}
					search={field.search}
					resolve={field.resolve}
					browser={field.browser}
					value={value}
					invalid={Boolean(error)}
					onChange={onChange}
				/>
			) : field.editor === 'module' && field.module ? (
				<div role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
					<ModuleField uri={field.module} value={value} options={field.editorOptions} onChange={onChange} />
				</div>
			) : field.editor === 'select' ? (
				<Select
					id={id}
					labelledBy={`${id}-label`}
					describedBy={describedBy}
					invalid={Boolean(error)}
					value={text}
					options={[{ value: '', label: field.placeholder ?? '—' }, ...(field.options ?? [])]}
					onChange={onChange}
				/>
			) : field.editor === 'multiSelect' ? (
				<div className="choice-chips" role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy}>
					{(field.options ?? []).map((option) => {
						const selected = Array.isArray(value) && value.includes(option.value);
						return (
							<button
								key={option.value}
								type="button"
								className="filter"
								aria-pressed={selected}
								onClick={() =>
									onChange(
										selected
											? (value as string[]).filter((other) => other !== option.value)
											: [...(Array.isArray(value) ? (value as string[]) : []), option.value]
									)
								}
							>
								{/* selected: filled, no check mark (it would widen the chip and move the others) */}
								<span>{option.label}</span>
							</button>
						);
					})}
				</div>
			) : field.editor === 'textarea' ? (
				<textarea {...common} className="control" rows={3} maxLength={field.maxLength} placeholder={field.placeholder} value={text} onChange={(event) => onChange(event.target.value)} />
			) : (
				<input
					{...common}
					className="control"
					type={field.editor === 'url' ? 'url' : 'text'}
					maxLength={field.maxLength}
					placeholder={field.placeholder}
					value={text}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
			{field.hint && (
				<p id={`${id}-hint`} className="hint">
					{field.hint}
				</p>
			)}
			{error && (
				<p id={`${id}-error`} className="field-error">
					{ERROR_LABELS[error] ?? 'Ungültig.'}
				</p>
			)}
		</div>
	);
}
