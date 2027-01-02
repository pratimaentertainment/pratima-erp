import 'dotenv/config';
import { PrismaClient, SelectionItemStatus } from '@prisma/client';
import { extractDriveFileIdPure } from '../src/lib/storage/download-utils';

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const applyMode = args.includes('--apply');
  const dryRun = !applyMode;

  console.log(
    `[backfill-selection-items] Mode: ${dryRun ? 'DRY RUN (no DB writes)' : 'APPLY (writing missing SelectionItem rows)'}`
  );

  const boards = await prisma.clientSelection.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      tenantId: true,
      customerId: true,
      eventBookingId: true,
      title: true,
      items: {
        select: {
          storageRecordId: true,
        },
      },
      galleryFolders: {
        select: {
          id: true,
          name: true,
          photos: {
            select: {
              id: true,
              filename: true,
              url: true,
              isSelected: true,
              clientNote: true,
            },
          },
        },
      },
    },
  });

  const tenantIds = Array.from(new Set(boards.map((b) => b.tenantId)));
  const storageByTenant = new Map<
    string,
    Array<{
      id: string;
      customerId: string | null;
      eventBookingId: string | null;
      fileName: string;
      externalFileId: string;
      url: string | null;
      folderPath: string | null;
    }>
  >();

  for (const tenantId of tenantIds) {
    const records = await prisma.storageRecord.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        customerId: true,
        eventBookingId: true,
        fileName: true,
        externalFileId: true,
        url: true,
        folderPath: true,
      },
    });
    storageByTenant.set(tenantId, records);
  }

  let boardsScanned = 0;
  let galleryPhotosScanned = 0;
  let alreadyLinked = 0;
  let matched = 0;
  let inserted = 0;
  let unmatchedOrphan = 0;

  for (const board of boards) {
    boardsScanned++;
    const existingRecordIds = new Set(board.items.map((i) => i.storageRecordId));
    const tenantRecords = storageByTenant.get(board.tenantId) || [];

    const byDriveId = new Map<string, string>();
    const byUrl = new Map<string, string>();
    const byBookingFolderFile = new Map<string, string>();
    const byCustomerFolderFile = new Map<string, string>();

    for (const sr of tenantRecords) {
      const dId = extractDriveFileIdPure(sr.externalFileId) || extractDriveFileIdPure(sr.url);
      if (dId && !byDriveId.has(dId)) byDriveId.set(dId, sr.id);
      if (sr.url && !byUrl.has(sr.url.trim())) byUrl.set(sr.url.trim(), sr.id);

      const folderLower = (sr.folderPath || 'General').trim().toLowerCase();
      const fileLower = sr.fileName.trim().toLowerCase();
      if (sr.eventBookingId) {
        const key = `${sr.eventBookingId}::${folderLower}::${fileLower}`;
        if (!byBookingFolderFile.has(key)) byBookingFolderFile.set(key, sr.id);
      }
      if (sr.customerId) {
        const key = `${sr.customerId}::${folderLower}::${fileLower}`;
        if (!byCustomerFolderFile.has(key)) byCustomerFolderFile.set(key, sr.id);
      }
    }

    const toCreate: Array<{
      tenantId: string;
      selectionId: string;
      storageRecordId: string;
      status: SelectionItemStatus;
      isFavorite: boolean;
      clientNote: string | null;
      folderPath: string;
    }> = [];
    const queuedRecordIds = new Set<string>();

    for (const folder of board.galleryFolders) {
      const folderName = folder.name?.trim() || 'General';
      const folderLower = folderName.toLowerCase();

      for (const gp of folder.photos) {
        galleryPhotosScanned++;
        const driveId = extractDriveFileIdPure(gp.url);
        const fileLower = gp.filename.trim().toLowerCase();

        const storageRecordId =
          (driveId ? byDriveId.get(driveId) : undefined) ||
          (gp.url ? byUrl.get(gp.url.trim()) : undefined) ||
          (board.eventBookingId
            ? byBookingFolderFile.get(`${board.eventBookingId}::${folderLower}::${fileLower}`)
            : undefined) ||
          byCustomerFolderFile.get(`${board.customerId}::${folderLower}::${fileLower}`);

        if (!storageRecordId) {
          unmatchedOrphan++;
          continue;
        }

        matched++;
        if (existingRecordIds.has(storageRecordId) || queuedRecordIds.has(storageRecordId)) {
          alreadyLinked++;
          continue;
        }

        queuedRecordIds.add(storageRecordId);
        toCreate.push({
          tenantId: board.tenantId,
          selectionId: board.id,
          storageRecordId,
          status: gp.isSelected ? SelectionItemStatus.SELECTED : SelectionItemStatus.PENDING,
          isFavorite: false,
          clientNote: gp.clientNote || null,
          folderPath: folderName,
        });
      }
    }

    if (toCreate.length > 0 && !dryRun) {
      for (let i = 0; i < toCreate.length; i += 500) {
        const batch = toCreate.slice(i, i + 500);
        const res = await prisma.selectionItem.createMany({
          data: batch,
          skipDuplicates: true,
        });
        inserted += res.count;
      }
    } else if (dryRun) {
      inserted += toCreate.length;
    }
  }

  console.log('[backfill-selection-items] Summary:', {
    mode: dryRun ? 'DRY_RUN' : 'APPLIED',
    boardsScanned,
    galleryPhotosScanned,
    matched,
    alreadyLinked,
    [dryRun ? 'wouldInsert' : 'inserted']: inserted,
    unmatchedOrphan,
  });
}

main()
  .catch((err) => {
    console.error('[backfill-selection-items] Fatal error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
