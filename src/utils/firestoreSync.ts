import type {
  AttendanceRecord,
  BilledByParty,
  ElectricLoadAppliance,
  ElectricityBillRecord,
  Expenditure,
  FactoryLayoutPlan,
  Machine,
  MillUnit,
  MonthlyBill,
  Party,
  SalaryPayment,
  StaffMember,
  YarnEntry,
} from '../types/textile';

const CLIENT_ONLY_FIELDS = new Set(['id', 'syncState', 'createdAtMs', 'updatedAtMs']);

const ACTOR_UID_FIELDS = new Set([
  'createdBy',
  'updatedBy',
  'uploadedBy',
  'markedBy',
  'approvedBy',
  'assignedBy',
  'paidRequestedBy',
  'paidApprovedBy',
  'deleteRequestedBy',
]);

const PLACEHOLDER_UID_EXACT = new Set([
  'local-user',
  'local-admin',
  'local-operator',
  'local-approver',
  'local-accountant',
  'admin-abhishek',
  'acc-meena',
  'seed',
  'cloud',
  '',
]);

export interface SyncStoreSnapshot {
  units: MillUnit[];
  parties: Party[];
  billedByParties: BilledByParty[];
  entries: YarnEntry[];
  bills: MonthlyBill[];
  expenditures: Expenditure[];
  machines: Machine[];
  staffMembers: StaffMember[];
  attendanceRecords: AttendanceRecord[];
  salaryPayments: SalaryPayment[];
  electricAppliances: ElectricLoadAppliance[];
  electricityBills: ElectricityBillRecord[];
  factoryLayouts: FactoryLayoutPlan[];
}

export function isPlaceholderLocalUid(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (PLACEHOLDER_UID_EXACT.has(trimmed)) return true;
  if (trimmed.startsWith('local-') || trimmed.startsWith('role-')) return true;
  return false;
}

/**
 * Strips client-only metadata (`id`, `syncState`, `createdAtMs`, `updatedAtMs`, `undefined`)
 * and normalizes local placeholder UIDs to the authenticated Firebase UID so offline/pre-login
 * records satisfy Firestore security rules (`incoming().createdBy == request.auth.uid`, strict `hasOnly`).
 */
export function sanitizeFirestorePayload(
  payload: Record<string, unknown>,
  authUid: string,
  mode: 'create' | 'update'
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    if (CLIENT_ONLY_FIELDS.has(key)) continue;
    if (mode === 'update' && (key === 'createdAt' || key === 'createdBy')) continue;

    if (ACTOR_UID_FIELDS.has(key)) {
      if (mode === 'create' || isPlaceholderLocalUid(value)) {
        clean[key] = authUid;
      } else {
        clean[key] = value;
      }
      continue;
    }

    clean[key] = value;
  }

  return clean;
}

/**
 * Identifies non-transient Firestore errors (permission denied, invalid schema, failed precondition)
 * that should NOT be auto-retried in a tight background loop.
 */
export function isPermanentFirestoreSyncError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();

  return (
    code.includes('permission-denied') ||
    code.includes('invalid-argument') ||
    code.includes('failed-precondition') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied') ||
    msg.includes('invalid-argument')
  );
}

/**
 * Returns the parent collection + docId that Firestore rules require to exist
 * before creating a child document (e.g. `parties/{partyId}` for `entries`/`bills`,
 * `staffMembers/{staffId}` for `attendanceRecords`/`salaryPayments`).
 */
export function getRequiredParentRef(
  collectionName: string,
  payload: Record<string, unknown>
): { collection: 'parties' | 'staffMembers'; docId: string } | null {
  if (collectionName === 'entries' || collectionName === 'bills') {
    const partyId = typeof payload.partyId === 'string' ? payload.partyId.trim() : '';
    if (partyId) return { collection: 'parties', docId: partyId };
  }
  if (collectionName === 'attendanceRecords' || collectionName === 'salaryPayments') {
    const staffId = typeof payload.staffId === 'string' ? payload.staffId.trim() : '';
    if (staffId) return { collection: 'staffMembers', docId: staffId };
  }
  return null;
}

/**
 * Builds a clean, schema-compliant Firestore create payload from local state when
 * an `update` targets a document not yet created in Firestore, or when a parent
 * document (`parties` / `staffMembers`) needs to be upserted before its child.
 */
export function buildFullDocumentPayload(
  collectionName: string,
  docId: string,
  store: SyncStoreSnapshot,
  authUid: string
): Record<string, unknown> | null {
  let rawRecord: Record<string, unknown> | undefined;

  switch (collectionName) {
    case 'units':
      rawRecord = store.units.find((u) => u.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'parties':
      rawRecord = store.parties.find((p) => p.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'billedByParties':
      rawRecord = store.billedByParties.find((b) => b.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'entries':
      rawRecord = store.entries.find((e) => e.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'bills':
      rawRecord = store.bills.find((b) => b.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'expenditures':
      rawRecord = store.expenditures.find((ex) => ex.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'machines':
      rawRecord = store.machines.find((m) => m.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'staffMembers':
      rawRecord = store.staffMembers.find((s) => s.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'attendanceRecords':
      rawRecord = store.attendanceRecords.find((a) => a.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'salaryPayments':
      rawRecord = store.salaryPayments.find((p) => p.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'electricAppliances':
      rawRecord = store.electricAppliances.find((a) => a.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'electricityBills':
      rawRecord = store.electricityBills.find((b) => b.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    case 'factoryLayouts':
      rawRecord = store.factoryLayouts.find((l) => l.id === docId) as unknown as Record<string, unknown> | undefined;
      break;
    default:
      return null;
  }

  if (!rawRecord) return null;

  const clean = sanitizeFirestorePayload(rawRecord, authUid, 'create');

  // Ensure required actor fields exist on create for every collection
  if (collectionName === 'factoryLayouts') {
    clean.updatedBy = authUid;
  } else if (collectionName === 'electricityBills') {
    clean.uploadedBy = authUid;
  } else if (collectionName === 'attendanceRecords') {
    clean.markedBy = authUid;
  } else if (collectionName === 'salaryPayments') {
    clean.updatedBy = authUid;
  } else if (!('createdBy' in clean)) {
    clean.createdBy = authUid;
  }

  // Ensure Admin create rules are satisfied when upserting locally-approved records
  if (collectionName === 'entries' || collectionName === 'expenditures') {
    if (clean.status === 'approved') {
      clean.isVetoEntry = true;
      clean.approvedBy = authUid;
      if (!clean.approvedByName) clean.approvedByName = 'Admin';
    } else if (clean.status === 'rejected') {
      clean.status = 'pending';
      clean.isVetoEntry = false;
    }
    if (clean.deleteApprovalStatus && clean.deleteApprovalStatus !== 'none') {
      clean.deleteApprovalStatus = 'none';
    }
  } else if (collectionName === 'machines') {
    if (clean.approvalStatus === 'approved') {
      clean.isVetoEntry = true;
      clean.approvedBy = authUid;
      if (!clean.approvedByName) clean.approvedByName = 'Admin';
    } else if (clean.approvalStatus === 'rejected') {
      clean.approvalStatus = 'pending';
      clean.isVetoEntry = false;
    }
    if (clean.deleteApprovalStatus && clean.deleteApprovalStatus !== 'none') {
      clean.deleteApprovalStatus = 'none';
    }
  } else if (collectionName === 'bills') {
    if (
      (clean.paymentStatus === 'partial' || clean.paymentStatus === 'paid') &&
      typeof clean.paidAmountInr === 'number' &&
      clean.paidAmountInr > 0
    ) {
      clean.paymentApprovalStatus = 'approved';
      clean.paidApprovedBy = authUid;
      if (!clean.paidApprovedByName) clean.paidApprovedByName = 'Admin';
    }
  }

  return clean;
}
