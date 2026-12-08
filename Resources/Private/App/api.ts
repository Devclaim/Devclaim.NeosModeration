/** The JSON API of ModerationApiController, with the Neos backend session and its CSRF token */

export type Configuration = {
	apiBase: string;
	csrfToken: string;
	/** more screens next to the inbox (setting Devclaim.NeosModeration.screens), those the user may open */
	screens: Screen[];
	/** does the user moderate any type? Without, the app has no inbox and opens the first screen */
	inbox: boolean;
	/** the address of the backend module */
	moduleUri?: string;
	/** the address of the entry of the Neos menu of a tab ("inbox" or the key of a screen), for those that have one */
	tabUris?: Record<string, string>;
};

export type Screen = { key: string; label: string; uri: string; actions: ScreenAction[] };

/**
 * a form of the package of a screen, e.g. to propose something (README "Forms"): uri is its JSON API, GET describes
 * it (ActionForm renders it), POST sends the values
 */
export type ScreenAction = { key: string; label: string; uri: string };

/** what GET of a form answers */
export type FormDescription = {
	/** what the fields hold when the form opens (e.g. a case edited with the form of its type) */
	values?: Record<string, unknown>;
	title?: string;
	intro?: string;
	submitLabel?: string;
	successMessage?: string;
	fields: FormField[];
	/** who sends it (the logged-in user), shown above the button */
	sender?: { name: string; email?: string } | null;
	/** a page of the website that shows what is entered, beside the form (README "Forms", preview) */
	preview?: { uri: string } | null;
};

/** the link types and options of the link editor of the inspector (editor "link") */
export type LinkType = 'Node' | 'Asset' | 'Web' | 'MailTo' | 'Phone';
export type LinkOption = 'title' | 'targetBlank' | 'relNofollow' | 'download';

export type FormField = {
	name: string;
	label: string;
	/** module: an editor of another package, an ES module with mount() (FormModuleField) */
	editor: 'text' | 'url' | 'textarea' | 'richText' | 'select' | 'multiSelect' | 'module' | 'image' | 'link';
	group?: string;
	required?: boolean;
	maxLength?: number;
	placeholder?: string;
	hint?: string;
	options?: { value: string; label: string; color?: string }[];
	module?: string;
	editorOptions?: Record<string, unknown>;
	/**
	 * image: the media browser of the Neos UI, and the URI that gives a chosen image (?asset=…); link: the media
	 * browser for linked files, and the URI that gives the label of a linked document or file (?href=…)
	 */
	browser?: string;
	resolve?: string;
	/** image: its crop as the image editor of the inspector offers it (README "Forms") */
	crop?: { aspectRatio: { width: number; height: number } | null; force: boolean } | null;
	/** link: its link types and options (as the link editor of the inspector), the search of documents (?q=…) */
	linkTypes?: LinkType[];
	linkOptions?: LinkOption[];
	search?: string;
	/** the label only for screen readers (an editor with headings of its own) */
	hideLabel?: boolean;
	/** shown (checked and sent) only while another field has this value, e.g. a name for "other" in a choice */
	visibleWhen?: { field: string; value: string } | null;
};

/** what POST of a form answers when it worked (422: {errors: {field: code}}) */
export type FormResult = { success: boolean; item?: string; message?: string };

/** what the API of a screen answers (README "Screens") */
export type Collection = {
	title: string;
	filters: {
		name: string;
		label: string;
		kind: 'chips' | 'select' | 'period';
		options: { value: string; label: string }[];
		/** selected when the screen opens */
		default?: string;
	}[];
	columns: { key: string; label: string }[];
	items: CollectionItem[];
};

export type CollectionItem = {
	id: string;
	/** the moderation case it came from: shown as that case (with the details of the item), like in the inbox */
	caseId?: string | null;
	title: string;
	subtitle: string;
	color: string | null;
	status: { value: string; label: string; tone: 'success' | 'warning' | 'neutral' };
	values: Record<string, string>;
	filterValues: Record<string, string | string[]>;
	date: string | null;
	searchText: string;
	preview: { uri: string; data: Record<string, unknown> } | null;
	details: { label: string; value: string }[];
	links: { label: string; uri: string }[];
};

export type Status = 'pending' | 'approved' | 'rejected';

export type CaseSummary = {
	id: string;
	type: string;
	typeLabel: string;
	title: string;
	summary: string;
	status: Status;
	submittedAt: string;
	decidedAt: string | null;
	corrections: number;
};

export type CorrectableField = {
	name: string;
	label: string;
	editor: 'text' | 'textarea' | 'richText' | 'date' | 'time' | 'select';
	group: string;
	options: { value: string; label: string }[];
	maxLength: number | null;
	required: boolean;
};

export type AuditEntry = {
	event: 'submitted' | 'corrected' | 'approved' | 'rejected';
	actor: string | null;
	recordedAt: string;
	context: Record<string, string | number | boolean | null>;
};

export type CaseDetail = CaseSummary & {
	locale: string;
	payload: Record<string, unknown>;
	correctedValues: Record<string, unknown>;
	effective: Record<string, unknown>;
	fields: { label: string; value: string }[];
	/** e.g. to where the case is edited, to what an approval created */
	/** disabled: shown as a button that cannot be used yet (e.g. editing what is not published) */
	links: { label: string; uri: string; note?: string; disabled?: boolean }[];
	/** a pending case edited with the form of its type ("Bearbeiten"): its address (README "Editing with a form") */
	correctionForm: string | null;
	/** what a decision does, for its confirmation (else a general text) */
	decisionHints: { approve?: string; reject?: string };
	/** when what the case created was last edited after the submission (e.g. in Neos); null: as submitted */
	editedAt: string | null;
	/** who edited it since, each with their last change, the latest first */
	edits: { by: string; at: string }[];
	privateMetadata: Record<string, unknown> | null;
	correctable: CorrectableField[];
	preview: { uri: string; data: Record<string, unknown>; submitted: Record<string, unknown> } | null;
	decision: { moderator: string | null; reason: string | null; externalReference: string | null };
	audit: AuditEntry[];
};

export type CaseList = {
	cases: CaseSummary[];
	counts: Partial<Record<Status, number>>;
	/** deletesApproved: deleting an approved case removes what its approval created (else that stays) */
	types: { key: string; label: string; deletesApproved: boolean }[];
};

/** the answer of deleting cases: which are gone, which not (and why) */
export type DeleteResult = {
	deleted: string[];
	failed: Record<string, string>;
	counts: Partial<Record<Status, number>>;
};

/** an answer of the API that is not a success: its status and, for 422, the errors per field */
export class ApiError extends Error {
	constructor(
		public readonly status: number,
		public readonly code: string,
		public readonly errors: Record<string, string> = {}
	) {
		super(`${status} ${code}`);
	}
}

const RELOADED_AT = 'moderation:reloadedAt';

/**
 * An answer that is not the API's: the session ended (Neos answers with its login), or the login does not cover this
 * API (a login keeps the request patterns of its time: an API added later needs a new login). Reloading brings the
 * login back; only once in a while, so the second case shows a message instead of reloading endlessly.
 */
function sessionEnded(): ApiError {
	let last = 0;
	try {
		last = Number(window.sessionStorage.getItem(RELOADED_AT) ?? 0);
		if (Date.now() - last > 30_000) {
			window.sessionStorage.setItem(RELOADED_AT, String(Date.now()));
			window.location.reload();
		}
	} catch {
		// no storage (private mode): no reload, the message
	}
	return new ApiError(401, 'loggedOut');
}

export function readConfiguration(): Configuration {
	const element = document.getElementById('moderation-configuration');
	return JSON.parse(element?.textContent ?? '{}') as Configuration;
}

export function createApi(configuration: Configuration) {
	const request = <T>(path: string, init: RequestInit = {}) => send<T>(configuration.apiBase + path, init);

	/** a request with the session (and its CSRF token, with a body) to an API of the app or of another package */
	async function send<T>(uri: string, init: RequestInit = {}): Promise<T> {
		const response = await fetch(uri, {
			...init,
			credentials: 'same-origin',
			headers: {
				accept: 'application/json',
				...(init.body ? { 'content-type': 'application/json', 'x-flow-csrftoken': configuration.csrfToken } : {}),
				...init.headers
			}
		});
		if (response.redirected || !(response.headers.get('content-type') ?? '').includes('json')) {
			throw sessionEnded();
		}
		const data = (await response.json()) as { error?: string; errors?: Record<string, string> };
		if (!response.ok) {
			throw new ApiError(response.status, data.error ?? 'error', data.errors ?? {});
		}
		return data as T;
	}

	const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) });

	return {
		collection: async (uri: string): Promise<Collection> => {
			const response = await fetch(uri, { credentials: 'same-origin', headers: { accept: 'application/json' } });
			if (response.redirected || !(response.headers.get('content-type') ?? '').includes('json')) {
				throw sessionEnded();
			}
			if (!response.ok) {
				throw new ApiError(response.status, 'error');
			}
			return (await response.json()) as Collection;
		},
		cases: (status: Status | 'all', type: string, query: string) =>
			request<CaseList>(`/cases?${new URLSearchParams({ status, type, q: query })}`),
		case: (id: string) => request<CaseDetail>(`/cases/${encodeURIComponent(id)}`),
		correct: (id: string, corrections: Record<string, unknown>) =>
			post<CaseDetail>(`/cases/${encodeURIComponent(id)}/corrections`, { corrections }),
		approve: (id: string, reason: string) => post<CaseDetail>(`/cases/${encodeURIComponent(id)}/approve`, { reason }),
		reject: (id: string, reason: string) => post<CaseDetail>(`/cases/${encodeURIComponent(id)}/reject`, { reason }),
		/** completely, with the history; pending cases are discarded like a rejection */
		remove: (ids: string[]) => post<DeleteResult>('/cases/delete', { ids }),
		/** a form of a screen (README "Forms") */
		form: (uri: string) => send<FormDescription>(uri),
		/** what a form names to read, e.g. the image chosen in an image field (README "Forms") */
		read: <T,>(uri: string) => send<T>(uri),
		/** POST JSON to a URI of the same host, with the CSRF token (e.g. the crop of an image field) */
		write: <T,>(uri: string, body: unknown) => send<T>(uri, { method: 'POST', body: JSON.stringify(body) }),
		submitForm: (uri: string, values: Record<string, unknown>) =>
			send<FormResult>(uri, { method: 'POST', body: JSON.stringify({ locale: 'de', values }) })
	};
}

export type Api = ReturnType<typeof createApi>;
