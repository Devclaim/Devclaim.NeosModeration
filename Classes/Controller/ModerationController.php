<?php

declare(strict_types=1);

namespace Devclaim\NeosModeration\Controller;

use Devclaim\NeosModeration\Application\ModerationCaseService;
use Neos\Flow\Annotations as Flow;
use Neos\Flow\Package\PackageManager;
use Neos\Flow\ResourceManagement\ResourceManager;
use Neos\Flow\Security\Authorization\PrivilegeManagerInterface;
use Neos\Flow\Security\Context;
use Neos\Neos\Controller\Module\AbstractModuleController;

/**
 * The backend module "moderation" at /neos/moderation (the entry of the Neos menu and of preferredStartModules): the
 * moderation app in the frame of the backend, with its top bar and menu. Its submodules are the tabs of the app in the
 * menu (README "Screens"): each with this controller and `moderationTab` (inbox, or the key of a screen), opening the
 * app on that tab; the app keeps the address on the submodule of the tab it shows. The app (Resources/Private/App, built to
 * Resources/Public/App) renders into a shadow root of its own, so the styles of the backend and of the app stay apart,
 * and talks to ModerationApiController with the backend session. Made for phones as well (setting viewport of the
 * module, used by Devclaim.NeosModernBackend).
 */
#[Flow\Scope('singleton')]
final class ModerationController extends AbstractModuleController
{
    /**
     * @var array<string, array{
     *     label?: string,
     *     uri?: string,
     *     privilegeTarget?: string,
     *     actions?: array<string, array{label?: string, uri?: string, privilegeTarget?: string}>
     * }>
     */
    #[Flow\InjectConfiguration(path: 'screens', package: 'Devclaim.NeosModeration')]
    protected array $screens = [];

    /** @var array<string, array<string, mixed>> the modules of the Neos backend, for the submodules of the tabs */
    #[Flow\InjectConfiguration(path: 'modules', package: 'Neos.Neos')]
    protected array $modules = [];

    #[Flow\Inject]
    protected PrivilegeManagerInterface $privilegeManager;

    #[Flow\Inject]
    protected ResourceManager $resourceManager;

    #[Flow\Inject]
    protected PackageManager $packageManager;

    #[Flow\Inject]
    protected Context $securityContext;

    #[Flow\Inject]
    protected ModerationCaseService $moderationCaseService;

    public function indexAction(): string
    {
        $configuration = [
            'apiBase' => '/neos/moderation/api',
            'csrfToken' => $this->securityContext->getCsrfProtectionToken(),
            'screens' => $this->accessibleScreens(),
            // users who moderate no type (they only open screens): no inbox, the first screen instead
            'inbox' => $this->moderationCaseService->getAccessibleTypes() !== [],
            // the address of the module, and of the submodule of each tab (inbox or a screen) that has one
            'moduleUri' => '/neos/moderation',
            'tabUris' => (object)$this->tabUris(),
        ];
        $escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_HTML5);
        $json = json_encode(
            $configuration,
            JSON_THROW_ON_ERROR | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES,
        );

        // the styles are loaded into the shadow root by the app (main.tsx); preloaded here, so it renders sooner
        return '<div id="moderation-app"></div>
<noscript>Diese Seite braucht JavaScript.</noscript>
<script type="application/json" id="moderation-configuration">' . $json . '</script>
<link rel="preload" as="style" href="' . $escape($this->asset('app.css')) . '">
<script type="module" src="' . $escape($this->asset('app.js')) . '"></script>';
    }

    /**
     * The screens of other packages the user may open (setting Devclaim.NeosModeration.screens), each with the actions
     * the user may take there (a form of the other package, opened in the app)
     *
     * @return list<array{key: string, label: string, uri: string, actions: list<array{key: string, label: string, uri: string}>}>
     */
    private function accessibleScreens(): array
    {
        $screens = [];
        foreach ($this->screens as $key => $screen) {
            if ($this->granted($screen) && isset($screen['label'], $screen['uri'])) {
                $actions = [];
                foreach ($screen['actions'] ?? [] as $actionKey => $action) {
                    if ($this->granted($action) && isset($action['label'], $action['uri'])) {
                        $actions[] = ['key' => (string)$actionKey, 'label' => $action['label'], 'uri' => $action['uri']];
                    }
                }
                $screens[] = [
                    'key' => (string)$key,
                    'label' => $screen['label'],
                    'uri' => $screen['uri'],
                    'actions' => $actions,
                ];
            }
        }
        return $screens;
    }

    /**
     * The submodules of the module "moderation" that show a tab of the app (`moderationTab`: inbox or the key of a
     * screen), by tab: their addresses
     *
     * @return array<string, string>
     */
    private function tabUris(): array
    {
        $uris = [];
        foreach ($this->modules['moderation']['submodules'] ?? [] as $name => $submodule) {
            if (
                is_array($submodule)
                && is_string($submodule['moderationTab'] ?? null)
                && ($submodule['enabled'] ?? true) === true
            ) {
                $uris[$submodule['moderationTab']] = '/neos/moderation/' . $name;
            }
        }

        return $uris;
    }

    /** @param array{privilegeTarget?: string} $entry a screen or an action: only with a privilege target, granted */
    private function granted(array $entry): bool
    {
        $privilegeTarget = $entry['privilegeTarget'] ?? '';

        return $privilegeTarget !== '' && $this->privilegeManager->isPrivilegeTargetGranted($privilegeTarget);
    }

    /** the public URI of a file of the built app, with its modification time against stale browser caches */
    private function asset(string $file): string
    {
        $path = $this->packageManager->getPackage('Devclaim.NeosModeration')->getPackagePath()
            . 'Resources/Public/App/' . $file;
        $uri = $this->resourceManager->getPublicPackageResourceUriByPath(
            'resource://Devclaim.NeosModeration/Public/App/' . $file,
        );

        return $uri . '?v=' . (is_file($path) ? (string)filemtime($path) : '0');
    }
}
