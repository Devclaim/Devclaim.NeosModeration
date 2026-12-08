<?php

declare(strict_types=1);

namespace Devclaim\NeosModeration\Domain\Service;

use Devclaim\NeosModeration\Domain\Exception\InvalidModerationData;
use Devclaim\NeosModeration\Domain\Model\ModerationCase;

/**
 * A type whose pending cases moderators edit with a form of its package (README "Forms", "Editing with a form"), e.g.
 * the form a contributor proposed it with: the app opens it in place of the case ("Bearbeiten"), filled with what the
 * case says now. The package answers the form and takes it back ({@see \Devclaim\NeosModeration\Application\ModerationCaseService::correctWithForm()}).
 * The submitted payload stays unchanged; what the form changes are corrections, an approval works with both.
 */
interface FormCorrectableTypeHandlerInterface extends ModerationTypeHandlerInterface
{
    /** the address of the form (GET describes it with the values of the case, POST takes them) */
    public function getCorrectionFormUri(ModerationCase $case): string;

    /**
     * Checks the values of the form like a submission; returns them as corrections of payload fields (null: a field
     * the form emptied)
     *
     * @param array<string, mixed> $values
     * @return array<string, mixed>
     * @throws InvalidModerationData
     */
    public function validateFormCorrections(ModerationCase $case, array $values): array;
}
