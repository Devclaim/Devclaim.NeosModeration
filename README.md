# Devclaim.NeosModeration

`Devclaim.NeosModeration` provides frontend-independent moderation cases, an append-only audit history, atomic decision
services, per-type authorization, corrections by moderators, and a moderation app for desktop and phones. It deliberately
contains no public submission endpoint, spam protection, event model, or frontend dependency.

## The moderation app

`/neos/moderation` is the backend module "moderation" (`ModerationController`): a React app (`Resources/Private/App`,
built to `Resources/Public/App`) in the frame of the backend, with its top bar and menu, made for phones as well: the
list of cases with filters, a case with its preview, its correctable fields, the private contact data, the history and
the decision. The app renders into a shadow root of its own, so the styles of the backend and of the app stay apart;
the frame only loses its padding and breadcrumb (`Resources/Public/Module/Module.css`). Links keep the state
(`/neos/moderation?case=…&status=…`). Without a backend session, the Neos login brings the user back. Users without the
content module (moderators) land in the module after logging in (`Neos.Neos.moduleConfiguration.preferredStartModules`);
moderators who may open the content module but not publish to live land there too (`ModeratorStartAspect`).

On phones the module page needs a viewport, which the module page of Neos does not render: the module sets one
(`viewport` in its module settings), and the template of
[Devclaim.NeosModernBackend](https://github.com/Devclaim/Devclaim.NeosModernBackend) renders it. Without that
package the app works the same, but phones show the module page zoomed out.

The app talks to a JSON API with the session and its CSRF token (`ModerationApiController`, `/neos/moderation/api/…`):
the cases with counts per status, a case, its corrections, approval, rejection and deletion. Pages of the same origin outside of
the app (e.g. a bar in the Neos UI next to the content a case created) get the token from `GET …/api/session`
(`{"csrfToken": …, "moderates": true|false}`) and use the same API.

```bash
yarn install && yarn build   # in this package, after a change of the app
```

## Corrections and preview

A handler that implements `CorrectableTypeHandlerInterface` names the payload fields moderators may correct before
deciding (`CorrectableField`: label, editor, group) and validates corrected values like submitted ones. Corrections are
stored next to the submission, which never changes; `ModerationCase::getEffectivePayload()` is the payload with them,
and the app switches between both. Every change of the corrections is in the history.

A handler that implements `PreviewableTypeHandlerInterface` names a page of the frontend that shows a case as the
website would (`getPreviewUri()`, on the same host). The app shows it in an iframe and sends the data by postMessage
(`{"type": "moderation:preview", key, data, editable}`); the page answers with its height and with corrections of
fields edited in place (`{"type": "moderation:correct", field, value}`).

A type whose cases are edited elsewhere (e.g. as content in Neos) needs neither: its presentation (`present()`) gives
the links there (`CasePresentation::$links`, shown above the details while the case is pending, and with the decision
afterwards; `disabled: true` shows one as a button that cannot be used yet, its `note` says when) and its preview shows
the current state. `CasePresentation::$decisionHints` (`approve`, `reject`) says in
the confirmation what a decision does; next to the preview the app lists the presented fields as "Eingesendet".
`CasePresentation::$editedAt` says when what the case created was last edited after the submission: the app then
switches between the submission (`getPreviewData($case, true)`) and the current state, shows "Bearbeitet" in the
history, and opens the submission first with `?view=submitted`.

### Editing with a form

A handler that implements `FormCorrectableTypeHandlerInterface` lets moderators correct a pending case with a form
("Forms") instead of field by field: `getCorrectionFormUri($case)` names it, the case detail of the API gives it
as `correctionForm` (null once decided), and the app shows "Bearbeiten" in the decision bar, which opens that form
with "Zum Fall" back. Its `GET` answers the case's current `values` with the fields (the form starts with them); its
`POST` hands them to `ModerationCaseService::correctWithForm($id, $values)`, which checks access and that the case is
pending, has `validateFormCorrections($case, $values)` turn them into payload fields (throwing
`InvalidModerationData` with the errors by field) and stores those as corrections, in the history like any other. So
a type with nothing outside the case until it is approved (e.g. events, created in Neos only by the approval) is
edited with the form it was submitted with.

## Registering a type

The following fictional example belongs in the consuming project package, not in this package's production
configuration:

```yaml
# Acme.Site/Configuration/Settings.yaml
Devclaim:
        NeosModeration:
                types:
                        'acme.example':
                                handler: 'Acme\Site\Moderation\ExampleTypeHandler'
```

The handler implements `ModerationTypeHandlerInterface`. It validates all submission values and limits before it
returns a `ValidatedSubmission`, presents the immutable case as escaped label/value fields, and performs approval.
If rejection needs type-specific work, it additionally implements `RejectionHandlerInterface`; if what an approval
created should go with its case when that is deleted, `DeletionHandlerInterface` (see Deleting cases); to edit
pending cases with a form, `FormCorrectableTypeHandlerInterface` (see Editing with a form).

```php
<?php

declare(strict_types=1);

namespace Acme\Site\Moderation;

use Devclaim\NeosModeration\Domain\Model\ModerationCase;
use Devclaim\NeosModeration\Domain\Service\ModerationTypeHandlerInterface;
use Devclaim\NeosModeration\Domain\ValueObject\ApprovalResult;
use Devclaim\NeosModeration\Domain\ValueObject\CasePresentation;
use Devclaim\NeosModeration\Domain\ValueObject\PresentationField;
use Devclaim\NeosModeration\Domain\ValueObject\ValidatedSubmission;

final class ExampleTypeHandler implements ModerationTypeHandlerInterface
{
    public function getTypeKey(): string { return 'acme.example'; }
    public function getLabel(): string { return 'Example contribution'; }
    public function getIcon(): string { return 'fas fa-inbox'; }
    public function getPermissionIdentifier(): string { return 'Acme.Site:Moderation.Example'; }
    public function getPrivateMetadataPermissionIdentifier(): ?string
    {
        return 'Acme.Site:Moderation.Example.PrivateMetadata';
    }

    public function validateSubmission(string $locale, array $payload, ?array $privateMetadata): ValidatedSubmission
    {
        // Reject unknown fields and enforce type-specific lengths/counts here.
        return new ValidatedSubmission(['title' => (string)$payload['title']], $privateMetadata);
    }

    public function present(ModerationCase $case): CasePresentation
    {
        return new CasePresentation('Example contribution', [
            new PresentationField('Title', (string)$case->getPayload()['title']),
        ]);
    }

    public function approve(ModerationCase $case): ApprovalResult
    {
        // Use $case->getId() as the idempotency key for any external side effect.
        return new ApprovalResult('example:' . $case->getId()->value);
    }
}
```

Define the handler's method privilege targets and a project-specific child role:

```yaml
# Acme.Site/Configuration/Policy.yaml
privilegeTargets:
        'Neos\Flow\Security\Authorization\Privilege\Method\MethodPrivilege':
                'Acme.Site:Moderation.Example':
                        matcher: 'method(Acme\Site\Moderation\ExamplePermissionSubject->access())'
                'Acme.Site:Moderation.Example.PrivateMetadata':
                        matcher: 'method(Acme\Site\Moderation\ExamplePrivatePermissionSubject->access())'

roles:
        'Acme.Site:ExampleModerator':
                parentRoles: ['Devclaim.NeosModeration:Moderator']
                privileges:
                        - privilegeTarget: 'Acme.Site:Moderation.Example'
                                permission: GRANT
                        - privilegeTarget: 'Acme.Site:Moderation.Example.PrivateMetadata'
                                permission: GRANT
```

Privilege targets are identifiers evaluated explicitly by the application service; their matcher is never used to
authorize a controller. A dedicated no-op permission-subject method is a convenient Flow policy declaration.
Omit the private-metadata target and return `null` when nobody may see contact data in the app.

The base `Devclaim.NeosModeration:Moderator` role is abstract (never assigned on its own: it would open the moderation
without a type to see) and does **not** inherit `Neos.Neos:AbstractEditor`. It grants only backend
shell access plus the moderation app and its API, and no type privilege. Consequently it cannot access content, media,
workspaces, publishing, redirects, users, packages, sites, or configuration. Only the policy decides who may moderate
a type, administrators included: they open the moderation (this package grants them the module), but see a type only
when the project grants it to them, most simply by giving `Neos.Neos:Administrator` its moderator role as a parent
role. Repeat the parent roles of Neos when doing so (Flow merges the list by position):

```yaml
roles:
        'Neos.Neos:Administrator':
                parentRoles: ['Neos.Neos:Editor', 'Acme.Site:ExampleModerator']
```

## Screens

Other packages can add screens next to the inbox, e.g. a list of what approvals created. A screen is a setting and a
JSON API; the app shows it to users granted its privilege:

```yaml
Devclaim:
    NeosModeration:
        screens:
            events:
                label: 'Veranstaltungen'
                uri: '/neos/moderation/api/events'
                privilegeTarget: 'NeosSvelte.Events:EventLibrary'
```

`GET uri` answers `{title, filters, columns, items}`. `filters`: `{name, label, kind, options, default?}` with kind
`chips`, `select` or `period`, `default` the value selected when the screen opens; an item matches an option when its `filterValues[name]` is the option's value or a list
containing it. `columns`: `{key, label}` shown from an item's `values`. An item: `{id, title, subtitle, color,
status: {value, label, tone: success|warning|neutral}, values, filterValues, date, searchText, preview: {uri, data} |
null, details: [{label, value}], links: [{label, uri}], caseId?}`; the preview uses the protocol of the case previews
(read only). An item with a `caseId` (it came from a moderation case) is shown as that case, as in the inbox, with
its `details` as a section. A screen may offer actions: forms of the package, e.g. to propose something, each with a privilege of its own:

```yaml
            events:
                # …
                actions:
                    propose:
                        label: 'Veranstaltung vorschlagen'
                        uri: '/neos/moderation/api/events/proposal'
                        privilegeTarget: 'NeosSvelte.Events:ProposeEvent'
```

The app shows them as buttons below the title of the list; one opens its form in place of an item
(`?screen=…&action=…`). See "Forms".

Users who moderate no type (they only open screens, e.g. to use such a form) get no inbox: the app opens the first
screen, with tabs only for more than one.

The tabs of the app are the entries of the module in the Neos menu: its submodules, each with this package's
controller and `moderationTab` (`inbox` or the key of a screen), open the same app on that tab, and the app keeps the
address on the entry of the tab it shows (`/neos/moderation/inbox`, `/neos/moderation/events`; a tab without an entry
as `?screen=…`). "Eingang" (`inbox`) comes with the package, only for moderators
(`Devclaim.NeosModeration:Backend.Module.Inbox`); a project adds the entries of its screens, granted (a
`ModulePrivilege` on `moderation/<entry>`, next to `Backend.Module` and `Backend.Actions`) to who may open the screen.
A tab the user may not open is not in the menu, and its address opens the inbox, else the first screen. The label of
the module names the menu group, also the button in the top bar of the Neos UI (`GET …/api/session` gives it).

```yaml
Neos:
    Neos:
        modules:
            moderation:
                label: 'Anfragen'
                submodules:
                    events:
                        position: 100
                        label: 'Veranstaltungen'
                        icon: 'fas fa-calendar-alt'
                        controller: 'Devclaim\NeosModeration\Controller\ModerationController'
                        moderationTab: 'events'
                        privilegeTarget: 'Acme.Site:EventsModule'
                        mainStylesheet: 'Lite'
                        additionalResources:
                            styleSheets:
                                'Devclaim.NeosModeration:Module': 'resource://Devclaim.NeosModeration/Public/Module/Module.css'
```

The inbox is at `start`. Give tabs numeric positions (or `before`/`after` another screen every user of it may
open), never `after inbox`: the menu sorts only the submodules the user may open, and a position naming one that is
left out breaks the menu ("references a non-existing key").

The API needs the backend session: add its controller to the request patterns of the provider
`Neos.Neos:Backend` (see `Configuration/Settings.yaml`). A session keeps the request patterns of its tokens, also
through logging out and in again in the same browser (Flow reuses the token objects): after deploying a new pattern,
destroy the sessions (`./flow session:destroyall`), else such users get "Ihre Anmeldung gilt hierfür nicht (mehr)".

## Forms

The app renders the form of an action itself, from what its API (`uri`, with the backend session) describes:

`GET uri` answers `{title?, intro?, submitLabel?, successMessage?, sender?: {name, email?}, fields, preview?: {uri}}`.
A field: `{name, label, editor, group?, required?, maxLength?, placeholder?, hint?, options?: [{value, label, color?}],
module?, editorOptions?, browser?, resolve?, crop?, linkTypes?, linkOptions?, search?, hideLabel?, visibleWhen?: {field,
value}}`, the editor one of `text`, `url`, `textarea`, `richText` (paragraphs, bold, italic, lists, http(s)
links), `select`, `multiSelect` (chips), `image`, `link` or `module`. Fields are shown by group, in their order. `image`: an image of the Neos
media library, chosen in the media browser of the Neos UI (`browser`, in a dialog, where images can be uploaded too;
it reports the chosen asset to `window.NeosMediaBrowserCallbacks.assetChosen`); `GET resolve?asset=…` answers its
`{asset, label?, thumbnail?, …}`, the value of the field (null: none). `crop: {aspectRatio: {width, height} | null,
force}`: it is cropped as the image editor of the inspector crops ("Zuschneiden"; `force`: in the middle right after
choosing, then the dialog to adjust it): `POST resolve` `{asset, crop: {x, y, width, height}}` (pixels of the image)
answers the cropped value, with its `variant`, `crop`, `preview` (the whole image) and `original` size. `link`: a link as the link editor of the
inspector edits it, with its texts: `linkTypes` of `Node` (a document, found by `GET search?q=…`, which answers
`{documents: [{href: "node://…", label, path?}]}`), `Asset` (a file, chosen in the media browser `browser`), `Web`,
`MailTo` (recipient, subject, CC, BCC, text) and `Phone`; "Erweitert" with the `linkOptions` `title`, `targetBlank`,
`relNofollow` and `download`; a document or file with an anchor. `GET resolve?href=…` answers the `{label, path?}` of a
linked document or file (404: none). The value: `{href, title, target, rel, download}` as a Neos `Link` serializes,
with the label (and path) of a document or file; null for none. `hideLabel`: the
label only for screen readers (an editor with headings of its own). `visibleWhen`: the field is shown, checked and sent
only while another field has that value (e.g. a name for "other" in a choice).

`module`: an editor of another package, an ES module on the same host (`module` its URI) with

```js
export function mount(element, { value, onChange, language, options }) {
    // render into element; styles into element or the head of the page
    return { update(value) {}, unmount() {} }
}
```

e.g. the OccurrenceEditor of the Neos inspector and CKEditor of its inline editing, standalone (Devclaim.NeosUiEditors
README "Outside of the Neos UI"); `options` are the field's `editorOptions`. Its value is whatever it gives `onChange`
(JSON). The element is in the document, not in the shadow root of the app (CKEditor needs the selection of the
document): a child of the app's host, shown in the form through a slot. So the styles of the page reach it, those of
the app do not.

`preview`: a page of the website on this host that shows what is entered, beside the form (below it where the app is
narrow), read only. It is shown as the previews of cases (`Preview`) and gets `{type: "moderation:preview", key,
data: {fields, values, errors}, editable: false}` on every change.

`POST uri` gets `{"locale": "de", "values": {name: value}}` with the CSRF token of the session and answers
`{success: true, item?, message?}` (item: the id of what it created in the screen's list, the app selects it) or 422
`{errors: {field: code}}` (codes as for corrections: required, tooLong, invalid, unknown, outOfRange, beforeStart).
The app checks only required fields before sending; the package checks everything.

## Transaction and idempotency contract

Decisions lock the case inside a Doctrine transaction. A recorded decision of the same kind returns the existing case
without running the handler again; the opposite decision fails. An approval or rejection checks the case (locked),
runs the handler outside of a transaction (`approve()`, or `reject()` of a `RejectionHandlerInterface`), then records
the decision (locked again): handlers may write to other stores, e.g. the event-sourced content repository, which
cannot commit inside a transaction of the same connection. Handlers must therefore be idempotent by the stable case
identifier: a repeated or concurrent decision runs them again, and they find what they created before (e.g. a node
whose id is derived from the case).

A type that prepares something as soon as a case arrives (e.g. the content moderators review and edit before
deciding) implements `SubmissionAwareTypeHandlerInterface`: `submitted()` runs after the case is stored, outside of
the transaction. A failure there does not undo the submission; it is logged (`Neos.Flow:SystemLogger`), and the
handler catches up when the case is decided.

## Deleting cases

Moderators select cases in the list (or open one) and delete them completely: the submission, the private metadata
and the audit trail (`ModerationCaseService::delete()`, `POST …/api/cases/delete {"ids": […]}`, up to 250 at once).
There is no automatic retention period; deleting is how a project removes old or unwanted submissions. A pending case
is undone first like a rejection (`reject()` of a `RejectionHandlerInterface`, with the same idempotency contract), so
nothing the type prepared stays behind. An approved case of a type with a `DeletionHandlerInterface` takes what its
approval created along (`deleteApproved()`, before the case is removed, idempotent: the content may be gone already);
otherwise a decided case leaves what its decision created, e.g. the published content of an approval, which then has no
case anymore. The confirmation says which (`deletesApproved` of the types in `GET …/api/cases`). Deleting needs the
same type privilege as deciding. A type whose content can be removed where it is edited deletes its case in turn with
`ModerationCaseService::deleteForRemovedContent()`, which checks no privilege: the one removing the content may not
moderate. A case that is gone
already counts as deleted; one approved while it was being deleted stays (`alreadyDecided`).

Only trusted application code should call `SubmitModerationCase`. Public endpoints remain the responsibility of the
project and must authenticate the caller, rate-limit it, verify spam protection, and sanitize inputs before invoking
the service. The registered handler remains responsible for authoritative type-specific validation.
