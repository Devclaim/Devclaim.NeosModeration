<?php

declare(strict_types=1);

namespace Devclaim\NeosModeration\Domain\Service;

use Devclaim\NeosModeration\Domain\Model\ModerationCase;

/**
 * A type whose approved content goes with its case: deleting an approved case removes what the approval created (e.g.
 * the published content), so case and content stay one. Without it, the content of a deleted approved case stays.
 * Runs outside of a transaction, before the case is removed, and must be idempotent by the case id: the content may
 * be gone already (removed where it is edited, which deletes the case in turn) or a repeated delete runs it again.
 */
interface DeletionHandlerInterface
{
    public function deleteApproved(ModerationCase $case): void;
}
