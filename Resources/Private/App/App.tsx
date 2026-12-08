import { useCallback, useEffect, useMemo, useState } from 'react';
import { type Api, ApiError, type CaseDetail as Detail, type CaseList, type Configuration, type Status } from './api';
import { CaseDetail } from './CaseDetail';
import { CollectionScreen } from './CollectionScreen';
import { DeleteDialog } from './DeleteDialog';
import { ago, apiErrorMessage, STATUS_LABELS } from './format';
import { Icon } from './Icon';
import { LoadingBar } from './LoadingBar';
import { Select } from './Select';

type Filter = Status | 'all';
type Location = {
	status: Filter;
	type: string;
	q: string;
	caseId: string | null;
	screen: string | null;
	item: string | null;
	/** an action of the screen (a form) open in place of an item */
	action: string | null;
	/** "submitted": the case shows its submission first */
	view: string | null;
};

const FILTERS: Filter[] = ['pending', 'approved', 'rejected', 'all'];

/** the address of each tab that has an entry in the Neos menu ("inbox" or the key of a screen), and of the module */
type Addresses = { moduleUri: string; tabUris: Record<string, string> };

/**
 * the state lives in the address (?status=…&type=…&q=…&case=…): links to a case work, the back button too. The tab is
 * the entry of the Neos menu the address names (/neos/moderation/events), else ?screen=…
 */
function readLocation({ tabUris }: Addresses): Location {
	const params = new URLSearchParams(window.location.search);
	const status = params.get('status') as Filter | null;
	const path = window.location.pathname.replace(/\/+$/, '');
	const tab = Object.entries(tabUris).find(([, uri]) => uri === path)?.[0] ?? null;
	return {
		status: status && FILTERS.includes(status) ? status : 'pending',
		type: params.get('type') ?? '',
		q: params.get('q') ?? '',
		caseId: params.get('case'),
		screen: params.get('screen') ?? (tab === 'inbox' ? null : tab),
		item: params.get('item'),
		action: params.get('action'),
		view: params.get('view')
	};
}

function writeLocation(location: Location, replace: boolean, { moduleUri, tabUris }: Addresses) {
	const tabUri = tabUris[location.screen ?? 'inbox'];
	const params = new URLSearchParams();
	if (location.status !== 'pending') params.set('status', location.status);
	if (location.type) params.set('type', location.type);
	if (location.q) params.set('q', location.q);
	if (location.caseId) params.set('case', location.caseId);
	if (location.screen && !tabUri) params.set('screen', location.screen);
	if (location.item) params.set('item', location.item);
	if (location.action) params.set('action', location.action);
	if (location.view) params.set('view', location.view);
	const url = `${tabUri ?? moduleUri}${params.size > 0 ? `?${params}` : ''}`;
	window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
}

/**
 * The moderation app: the cases of the types the user may moderate, filtered by status, type and text, and the
 * selected case. Wide screens show filters, list and case side by side; phones one after the other.
 */
export function App({ api, configuration }: { api: Api; configuration: Configuration }) {
	// without a type to moderate there is no inbox: the first screen instead
	const inbox = configuration.inbox !== false || configuration.screens.length === 0;
	const addresses = useMemo<Addresses>(
		() => ({ moduleUri: configuration.moduleUri ?? window.location.pathname, tabUris: configuration.tabUris ?? {} }),
		[configuration.moduleUri, configuration.tabUris]
	);
	// the tab of the address, unless the user may not open it: the inbox, else the first screen
	const resolve = useCallback(
		(read: Location): Location => {
			const screen = read.screen === null || configuration.screens.some((candidate) => candidate.key === read.screen) ? read.screen : null;
			return screen === null && !inbox ? { ...read, screen: configuration.screens[0].key } : { ...read, screen };
		},
		[inbox, configuration.screens]
	);
	const [location, setLocation] = useState<Location>(() => {
		const resolved = resolve(readLocation(addresses));
		// the address names the tab shown (e.g. the module "moderation" itself, or a tab the user may not open)
		writeLocation(resolved, true, addresses);
		return resolved;
	});
	const [list, setList] = useState<CaseList | null>(null);
	const [listError, setListError] = useState<string | null>(null);
	const [query, setQuery] = useState(location.q);
	const [toast, setToast] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	// selection mode: a click on a case picks it instead of opening it, for deleting several at once
	const [selecting, setSelecting] = useState(false);
	const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
	const [deleting, setDeleting] = useState<{ ids: string[]; pending: number; removed: number } | null>(null);

	const navigate = useCallback((change: Partial<Location>, replace = false) => {
		setLocation((previous) => {
			const next = { ...previous, ...change };
			writeLocation(next, replace, addresses);
			return next;
		});
	}, [addresses]);

	useEffect(() => {
		const pop = () => setLocation(resolve(readLocation(addresses)));
		window.addEventListener('popstate', pop);
		return () => window.removeEventListener('popstate', pop);
	}, [resolve, addresses]);

	// the inbox is loaded while it is shown: on opening it (also back from a screen), after every change, and every
	// half minute while it is in view (decisions of others, new requests)
	const inboxShown = inbox && location.screen === null;
	const load = useCallback((quiet = false) => {
		if (!inboxShown) return;
		if (!quiet) setLoading(true);
		api
			.cases(location.status, location.type, location.q)
			.then((loaded) => {
				setList(loaded);
				setListError(null);
			})
			.catch((error: unknown) => setListError(error instanceof ApiError ? apiErrorMessage(error.status, error.code) : 'Laden fehlgeschlagen.'))
			.finally(() => setLoading(false));
	}, [api, inboxShown, location.status, location.type, location.q]);

	useEffect(() => load(), [load]);
	useEffect(() => {
		const timer = setInterval(() => document.visibilityState === 'visible' && load(true), 30_000);
		return () => clearInterval(timer);
	}, [load]);

	// only what the list shows stays selected (another filter, a case gone)
	useEffect(() => {
		setSelected((previous) => {
			const shown = new Set(list?.cases.map((item) => item.id));
			const kept = [...previous].filter((id) => shown.has(id));
			return kept.length === previous.size ? previous : new Set(kept);
		});
	}, [list]);

	const toggle = (id: string) =>
		setSelected((previous) => {
			const next = new Set(previous);
			if (!next.delete(id)) next.add(id);
			return next;
		});

	const enterSelection = (ids: string[] = []) => {
		setSelected(new Set(ids));
		setSelecting(true);
	};

	const leaveSelection = useCallback(() => {
		setSelecting(false);
		setSelected(new Set());
	}, []);

	// Escape ends selection mode, unless the delete dialog is open and takes it
	useEffect(() => {
		if (!selecting || deleting) return;
		const onKey = (event: KeyboardEvent) => event.key === 'Escape' && leaveSelection();
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [selecting, deleting, leaveSelection]);

	const remove = useCallback(
		async (ids: string[]) => {
			try {
				const result = await api.remove(ids);
				const gone = new Set(result.deleted);
				setList((previous) => previous && { ...previous, counts: result.counts, cases: previous.cases.filter((item) => !gone.has(item.id)) });
				leaveSelection();
				if (location.caseId && gone.has(location.caseId)) navigate({ caseId: null, view: null }, true);
				const failed = Object.keys(result.failed).length;
				const deleted = result.deleted.length === 1 ? 'Fall gelöscht.' : `${result.deleted.length} Fälle gelöscht.`;
				setToast(failed === 0 ? deleted : `${deleted} ${failed === 1 ? 'Einer ließ' : `${failed} ließen`} sich nicht löschen.`);
			} catch (error) {
				setToast(error instanceof ApiError ? apiErrorMessage(error.status, error.code) : 'Das hat nicht geklappt.');
			}
			setDeleting(null);
			load();
		},
		[api, load, leaveSelection, location.caseId, navigate]
	);

	// new requests arrive while the app is open: fresh when it comes back into view
	useEffect(() => {
		const visible = () => document.visibilityState === 'visible' && load(true);
		document.addEventListener('visibilitychange', visible);
		return () => document.removeEventListener('visibilitychange', visible);
	}, [load]);

	// the search after a pause in typing
	useEffect(() => {
		if (query === location.q) return;
		const timer = setTimeout(() => navigate({ q: query.trim() }, true), 300);
		return () => clearTimeout(timer);
	}, [query, location.q, navigate]);

	useEffect(() => {
		if (!toast) return;
		const timer = setTimeout(() => setToast(null), 4000);
		return () => clearTimeout(timer);
	}, [toast]);

	const onChange = useCallback(
		(detail: Detail) => {
			setList((previous) =>
				previous && {
					...previous,
					cases: previous.cases.map((item) => (item.id === detail.id ? { ...item, ...pick(detail) } : item))
				}
			);
			load();
		},
		[load]
	);

	const counts = list?.counts ?? {};
	const total = useMemo(() => Object.values(counts).reduce((sum, count) => sum + (count ?? 0), 0), [counts]);
	const countOf = (filter: Filter) => (filter === 'all' ? total : (counts[filter] ?? 0));
	const screen = configuration.screens.find((candidate) => candidate.key === location.screen) ?? null;
	const showsDetail = screen ? location.item !== null || location.action !== null : location.caseId !== null;
	const allSelected = (list?.cases.length ?? 0) > 0 && selected.size === list?.cases.length;
	const selectAll = () => setSelected(new Set(list?.cases.map((item) => item.id)));
	// how many are pending, how many approved ones take what their approval created along
	const deletionOf = (cases: { id: string; type: string; status: Status }[], ids = cases.map((item) => item.id)) => ({
		ids,
		pending: cases.filter((item) => item.status === 'pending').length,
		removed: cases.filter(
			(item) => item.status === 'approved' && list?.types.find((type) => type.key === item.type)?.deletesApproved
		).length
	});
	const deleteSelected = () =>
		setDeleting(deletionOf((list?.cases ?? []).filter((item) => selected.has(item.id)), [...selected]));

	// tabs only with more than one area (the inbox and screens, or several screens)
	const tabs = (inbox ? 1 : 0) + configuration.screens.length > 1;

	return (
		<div className="app" data-view={showsDetail ? 'detail' : 'list'} data-tabs={tabs || undefined}>
			{tabs && (
				<nav className="tabs" aria-label="Bereiche">
					{inbox && (
						<button type="button" aria-current={screen === null ? 'page' : undefined} onClick={() => navigate({ screen: null, item: null, action: null, caseId: null, view: null })}>
							Eingang
							{(counts.pending ?? 0) > 0 && <span className="badge badge-pending">{counts.pending}</span>}
						</button>
					)}
					{configuration.screens.map((candidate) => (
						<button
							key={candidate.key}
							type="button"
							aria-current={screen?.key === candidate.key ? 'page' : undefined}
							onClick={() => navigate({ screen: candidate.key, item: null, action: null, caseId: null, view: null })}
						>
							{candidate.label}
						</button>
					))}
				</nav>
			)}

			<div className="layout">
				{screen ? (
					<CollectionScreen
						key={screen.key}
						api={api}
						screen={screen}
						itemId={location.item}
						actionKey={location.action}
						onSelect={(item) => navigate({ item, action: null })}
						onAction={(action) => navigate({ action, item: null })}
						onToast={setToast}
					/>
				) : (
				<>
				<nav className="filters" aria-label="Filter">
					<label className="search">
						<Icon name="search" />
						<span className="visually-hidden">Suchen</span>
						<input type="search" placeholder="Suchen" value={query} onChange={(event) => setQuery(event.target.value)} />
					</label>
					<div className="filter-group" role="group" aria-label="Status">
						{FILTERS.map((filter) => (
							<button
								key={filter}
								type="button"
								className="filter"
								aria-pressed={location.status === filter}
								onClick={() => navigate({ status: filter, caseId: null })}
							>
								<span>{STATUS_LABELS[filter]}</span>
								<span className="filter-count">{list ? countOf(filter) : ''}</span>
							</button>
						))}
					</div>
					{(list?.types.length ?? 0) > 1 && (
						<div className="type-filter">
							<span className="section-title" id="filter-type">
								Typ
							</span>
							<Select
								labelledBy="filter-type"
								value={location.type}
								options={[{ value: '', label: 'Alle Typen' }, ...(list?.types.map((type) => ({ value: type.key, label: type.label })) ?? [])]}
								onChange={(type) => navigate({ type, caseId: null })}
							/>
						</div>
					)}
				</nav>

				<section className="list" aria-label="Fälle" aria-busy={list === null}>
					<div className="list-header">
						<h1>
							{STATUS_LABELS[location.status]} <span className="muted">{list ? `· ${list.cases.length}` : ''}</span>
						</h1>
						<div className="list-header-actions">
							{(selecting || (list?.cases.length ?? 0) > 0) && (
								<button
									type="button"
									className="icon-button"
									aria-pressed={selecting}
									onClick={() => (selecting ? leaveSelection() : enterSelection())}
									aria-label={selecting ? 'Auswahl beenden' : 'Mehrere auswählen'}
									title={selecting ? 'Auswahl beenden' : 'Mehrere auswählen'}
								>
									<Icon name="select" />
								</button>
							)}
							<button type="button" className="icon-button" onClick={() => load()} aria-label="Neu laden" title="Neu laden" data-loading={loading || undefined}>
								<Icon name="refresh" />
							</button>
						</div>
						<LoadingBar active={loading} edge="bottom" />
					</div>
					{listError && <p className="list-message" role="alert">{listError}</p>}
					{list && list.cases.length === 0 && (
						<div className="list-message">
							<Icon name="inbox" size={28} />
							<p>{location.status === 'pending' && !location.q ? 'Nichts offen. Alles erledigt.' : 'Keine Fälle gefunden.'}</p>
						</div>
					)}
					<ul className="cases">
						{list?.cases.map((item) => (
							<li key={item.id} className="case-row" data-selected={(selecting && selected.has(item.id)) || undefined}>
								{selecting && (
									<label className="case-select">
										<input type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
										<span className="visually-hidden">{item.title} auswählen</span>
									</label>
								)}
								<button
									type="button"
									className="case"
									aria-current={!selecting && item.id === location.caseId ? 'true' : undefined}
									aria-pressed={selecting ? selected.has(item.id) : undefined}
									onClick={(event) => {
										if (selecting) toggle(item.id);
										// shift+click starts selecting, with the open case and this one
										else if (event.shiftKey) enterSelection((list?.cases ?? []).filter((other) => other.id === location.caseId || other.id === item.id).map((other) => other.id));
										else navigate({ caseId: item.id, view: null });
									}}
								>
									<span className="case-title">{item.title}</span>
									<span className="case-summary">{item.summary || item.typeLabel}</span>
									<span className="case-meta">
										<span>{ago(item.submittedAt)}</span>
										{item.status !== 'pending' && <span className={`status status-${item.status}`}>{STATUS_LABELS[item.status]}</span>}
										{item.status === 'pending' && item.corrections > 0 && <span className="badge badge-corrected">korrigiert</span>}
									</span>
								</button>
							</li>
						))}
					</ul>
					{/* selection mode: what is picked, and what can be done with it */}
					{selecting && (
						<div className="selection-bar">
							<span className="selection-count" aria-live="polite">
								{selected.size > 0 ? `${selected.size} ausgewählt` : 'Fälle zum Auswählen anklicken'}
							</span>
							{!allSelected && (
								<button type="button" className="icon-button" onClick={selectAll} aria-label="Alle auswählen" title="Alle auswählen">
									<Icon name="selectAll" />
								</button>
							)}
							{selected.size > 0 && (
								<button type="button" className="icon-button" onClick={() => setSelected(new Set())} aria-label="Keine auswählen" title="Keine auswählen">
									<Icon name="selectNone" />
								</button>
							)}
							<button
								type="button"
								className="icon-button icon-button-danger"
								onClick={deleteSelected}
								disabled={selected.size === 0}
								aria-label="Ausgewählte löschen"
								title="Ausgewählte löschen"
							>
								<Icon name="trash" />
							</button>
						</div>
					)}
				</section>

				<main className="main">
					{location.caseId ? (
						<CaseDetail
							key={location.caseId}
							initialView={location.view === 'submitted' ? 'submitted' : 'corrected'}
							api={api}
							caseId={location.caseId}
							onBack={() => navigate({ caseId: null })}
							onChange={onChange}
							onToast={setToast}
							onDelete={(detail) => setDeleting(deletionOf([detail]))}
						/>
					) : (
						<div className="detail detail-empty">
							<Icon name="inbox" size={32} />
							<p className="muted">Wählen Sie links einen Fall aus.</p>
						</div>
					)}
				</main>
				</>
				)}
			</div>

			{deleting && (
				<DeleteDialog
					count={deleting.ids.length}
					pending={deleting.pending}
					removed={deleting.removed}
					onCancel={() => setDeleting(null)}
					onConfirm={() => remove(deleting.ids)}
				/>
			)}

			<div className="toast" role="status" aria-live="polite">
				{toast}
			</div>
		</div>
	);
}

function pick(detail: Detail) {
	const { title, summary, status, decidedAt, corrections } = detail;
	return { title, summary, status, decidedAt, corrections };
}
