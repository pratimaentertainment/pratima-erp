import assert from 'node:assert/strict';
import {
  filterClientVisibleBoards,
  getClientBoardAccessModeLabel,
  getClientBoardStatusLabel,
  resolveActionCenterCta,
  type ClientPortalBoardSummary,
} from '../src/lib/portal/client-portal-utils';

function runClientPortalUxTests() {
  console.log('Running Client Portal UX & visibility tests...');

  const emptyDraftSelection: ClientPortalBoardSummary = {
    id: 'sel-empty-draft',
    title: 'Ananya Wedding - Photo Selection',
    status: 'DRAFT',
    galleryMode: 'SELECTION',
    allowDownloads: false,
    itemCount: 0,
  };

  const legacyDraftVault368: ClientPortalBoardSummary = {
    id: 'sel-vault-368',
    title: 'Pratik - Deliverables Vault',
    status: 'DRAFT',
    galleryMode: 'DELIVERY',
    allowDownloads: true,
    itemCount: 368,
  };

  const liveProofingBoard: ClientPortalBoardSummary = {
    id: 'sel-proof-120',
    title: 'Haldi & Sangeet - Selection',
    status: 'SHARED',
    galleryMode: 'SELECTION',
    allowDownloads: false,
    itemCount: 120,
  };

  // 1. Shoot Countdown: 0 Images DRAFT selection board must be hidden from client view
  const countdownVisible = filterClientVisibleBoards([emptyDraftSelection]);
  assert.equal(countdownVisible.length, 0, 'Empty 0-image DRAFT board must be filtered out');
  assert.equal(
    resolveActionCenterCta('BOOKED', countdownVisible),
    null,
    'Action Center CTA must be null during Shoot Countdown when no ready photos exist'
  );

  // 2. Media Delivered with mixed 0-image Photo Selection + 368-image Legacy DRAFT Soft Copy Vault
  const deliveredVisible = filterClientVisibleBoards([
    emptyDraftSelection,
    legacyDraftVault368,
  ]);
  assert.equal(deliveredVisible.length, 1, 'Only non-empty boards stay visible');
  assert.equal(
    deliveredVisible[0].id,
    'sel-vault-368',
    '368-image DELIVERY vault must remain visible even if legacy DB status === DRAFT'
  );

  const deliveredCta = resolveActionCenterCta('DELIVERED', deliveredVisible);
  assert.ok(deliveredCta, 'Media Delivered must produce an Action Center CTA');
  assert.equal(deliveredCta.boardId, 'sel-vault-368');
  assert.equal(deliveredCta.label, 'Download Soft Copies');
  assert.equal(deliveredCta.href, '/gallery/selection/sel-vault-368');
  assert.equal(deliveredCta.galleryMode, 'DELIVERY');

  // 3. Prioritizes non-empty DELIVERY vault over SELECTION board on DELIVERED stage
  const mixedDeliveredCta = resolveActionCenterCta('DELIVERED', [
    liveProofingBoard,
    legacyDraftVault368,
  ]);
  assert.ok(mixedDeliveredCta);
  assert.equal(mixedDeliveredCta.boardId, 'sel-vault-368');
  assert.equal(mixedDeliveredCta.label, 'Download Soft Copies');

  // 4. Respects allowDownloads === false on DELIVERY vault
  const viewOnlyVault: ClientPortalBoardSummary = {
    ...legacyDraftVault368,
    id: 'sel-vault-viewonly',
    allowDownloads: false,
  };
  const viewOnlyCta = resolveActionCenterCta('DELIVERED', [viewOnlyVault]);
  assert.ok(viewOnlyCta);
  assert.equal(viewOnlyCta.label, 'View Deliverables Vault');

  // 5. Selection stage prioritizes active selection board when photos exist
  const selectionStageCta = resolveActionCenterCta('SELECTION_PENDING', [
    emptyDraftSelection,
    liveProofingBoard,
  ]);
  assert.ok(selectionStageCta);
  assert.equal(selectionStageCta.boardId, 'sel-proof-120');
  assert.equal(selectionStageCta.label, 'Select Your Photos');
  assert.equal(selectionStageCta.galleryMode, 'SELECTION');

  // 6. Status badge & access mode labels never expose raw 'Draft' or misleading 'Direct High-Res ZIP'
  const vaultStatus = getClientBoardStatusLabel(legacyDraftVault368);
  assert.notEqual(vaultStatus.label.toLowerCase(), 'draft');
  assert.equal(vaultStatus.label, 'Ready');

  const viewOnlyStatus = getClientBoardStatusLabel(viewOnlyVault);
  assert.equal(viewOnlyStatus.label, 'View Only');

  const proofingStatus = getClientBoardStatusLabel(liveProofingBoard);
  assert.equal(proofingStatus.label, 'Selection Open');

  const accessLargeVault = getClientBoardAccessModeLabel(legacyDraftVault368);
  assert.equal(accessLargeVault, 'High-Res Batch Downloads');
  assert.ok(!accessLargeVault.includes('Direct High-Res ZIP'));

  const accessSmallVault = getClientBoardAccessModeLabel({
    ...legacyDraftVault368,
    itemCount: 25,
  });
  assert.equal(accessSmallVault, 'High-Res Downloads');

  const accessViewOnly = getClientBoardAccessModeLabel(viewOnlyVault);
  assert.equal(accessViewOnly, 'View-Only Vault');

  const accessProofing = getClientBoardAccessModeLabel(liveProofingBoard);
  assert.equal(accessProofing, 'Shortlist Proofing');

  console.log('ALL CLIENT PORTAL UX TESTS PASSED!');
}

runClientPortalUxTests();
