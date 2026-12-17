import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BarChart3,
  Building2,
  CheckSquare,
  Cloud,
  CloudOff,
  Cog,
  FileSpreadsheet,
  Languages,
  Layers,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Plus,
  QrCode,
  ReceiptText,
  Repeat,
  Shield,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType, testConnection } from './firebase';
import type {
  AppErrorModalState,
  AppSection,
  AttendanceRecord,
  AttendanceStatus,
  BilledByParty,
  BillQualityLineItem,
  ElectricLoadAppliance,
  ElectricityBillRecord,
  EntryType,
  Expenditure,
  FactoryLayoutPlan,
  Language,
  Machine,
  MillUnit,
  MonthlyBill,
  Party,
  SalaryPayment,
  StaffMember,
  StaffMonthlyPayrollRow,
  SyncMutation,
  TeamMember,
  UserRole,
  YarnEntry,
} from './types/textile';
import { t } from './i18n/translations';
import { SEED_BILLED_BY_PARTIES } from './data/seedData';
import {
  clearAllLocalStoreData,
  loadLocalState,
  saveAttendanceRecordsLocal,
  saveBilledByPartiesLocal,
  saveBillsLocal,
  saveElectricAppliancesLocal,
  saveElectricityBillsLocal,
  saveEntriesLocal,
  saveExpendituresLocal,
  saveFactoryLayoutsLocal,
  saveMachinesLocal,
  savePartiesLocal,
  saveSalaryPaymentsLocal,
  saveSelectedUnitLocal,
  saveStaffMembersLocal,
  saveSyncQueueLocal,
  saveTeamLocal,
  saveUnitsLocal,
} from './utils/offlineStore';
import {
  applyVetoBillEdit,
  applyVetoBillPaymentOverride,
  buildPartyProductionForecast,
  buildSinglePartyConsolidatedBill,
  buildVetoBillDraft,
  calculateMonthlyBillTotals,
  checkBilledByPartyCanBeDeleted,
  checkPartyCanBeHidden,
  countPendingApprovals,
  DEFAULT_BILLED_BY_PARTY_NAME,
  findDuplicateEntry,
  FIXED_BILLING_GST_PCT,
  generateNextMonthlyBillNo,
  getReconciliationParties,
  getUnbilledDispatchChallans,
  getVisibleBills,
  getVisibleEntries,
  getVisibleParties,
  MACHINE_TYPE_CATALOG,
  resolveBilledByPartyName,
  round2,
  sortPartiesByRecency,
  validateBilledByPartyDraft,
  validateDispatchAgainstInward,
  type BilledByPartyDraft,
  type VetoBillLineInput,
  type VetoBillPaymentAction,
} from './utils/yarnMath';
import {
  exportMachineProductionForecastExcel,
  exportSalarySlipPdf,
  exportStaffPayrollExcel,
} from './utils/exportReports';
import {
  buildAttendanceDocId,
  buildMonthlyPayrollSummary,
  buildSalaryDocId,
  generateNextEmpCode,
  type NewStaffDraft,
} from './utils/staffPayroll';
import { DashboardView } from './components/DashboardView';
import { EntryFormView } from './components/EntryFormView';
import { MachinesView, type BulkSpindleUpdate, type NewMachineDraft } from './components/MachinesView';
import { ReconciliationView } from './components/ReconciliationView';
import { ApprovalsView } from './components/ApprovalsView';
import { BarcodeView } from './components/BarcodeView';
import { BillingView } from './components/BillingView';
import { ExpenditureView, type NewExpenditureDraft } from './components/ExpenditureView';
import { StaffHrView } from './components/StaffHrView';
import type { SalaryAdjustmentPayload } from './components/SalaryPayModal';
import { ClientControlView, type ControlTab } from './components/ClientControlView';
import { TeamRolesView } from './components/TeamRolesView';
import { ElectricLoadView } from './components/ElectricLoadView';
import { FactoryLayoutView } from './components/FactoryLayoutView';
import { ErrorPopup } from './components/ErrorPopup';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AdminLoginModal } from './components/AdminLoginModal';
import {
  isAuthorizedAdminAccount,
  resolveAllowedRole,
  resolveSafeSection,
} from './utils/adminAuth';
import {
  buildFullDocumentPayload,
  getRequiredParentRef,
  isPermanentFirestoreSyncError,
  sanitizeFirestorePayload,
  type SyncStoreSnapshot,
} from './utils/firestoreSync';
import {
  sanitizeElectricityBillDraft,
  validateElectricApplianceDraft,
  validateElectricityBillDraft,
  type ElectricApplianceDraft,
  type ElectricityBillDraft,
} from './utils/electricLoadMath';
import { deleteBillFilePreview } from './utils/localBillFiles';
import { resolveInitialSectionFromSearch } from './utils/pwaInstall';
import {
  ALL_UNITS_ID,
  buildUnitSummaries,
  checkUnitCanBeDeactivated,
  checkUnitCanBeDeleted,
  DEFAULT_UNIT_ID,
  filterByUnit,
  resolveEffectiveWriteUnitId,
  validateUnitDraft,
  type MillUnitDraft,
} from './utils/unitManagement';

const TODAY_ISO = '2026-12-08';

const ALL_APP_SECTIONS: readonly AppSection[] = [
  'dashboard',
  'entries',
  'machines',
  'electricLoad',
  'factoryLayout',
  'reconciliation',
  'approvals',
  'scanner',
  'billing',
  'expenditures',
  'staffHr',
  'clientControl',
  'team',
];

export default function App() {
  const initialLocal = useMemo(() => loadLocalState(), []);

  const [section, setSection] = useState<AppSection>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    const requested =
      resolveInitialSectionFromSearch(window.location.search, ALL_APP_SECTIONS) ?? 'dashboard';
    return resolveSafeSection(requested, false);
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem('sutradhar_lang_v1');
      return saved === 'hi' ? 'hi' : 'en';
    } catch {
      return 'en';
    }
  });

  const [units, setUnits] = useState<MillUnit[]>(initialLocal.units);
  const [selectedUnitId, setSelectedUnitId] = useState<string>(initialLocal.selectedUnitId);
  const [clientControlTab, setClientControlTab] = useState<ControlTab>('records');
  const [clientControlTabNonce, setClientControlTabNonce] = useState<number>(0);

  const [parties, setParties] = useState<Party[]>(initialLocal.parties);
  const [billedByParties, setBilledByParties] = useState<BilledByParty[]>(
    initialLocal.billedByParties
  );
  const [entries, setEntries] = useState<YarnEntry[]>(initialLocal.entries);
  const [bills, setBills] = useState<MonthlyBill[]>(initialLocal.bills);
  const [expenditures, setExpenditures] = useState<Expenditure[]>(initialLocal.expenditures);
  const [machines, setMachines] = useState<Machine[]>(initialLocal.machines);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>(initialLocal.staffMembers);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(
    initialLocal.attendanceRecords
  );
  const [salaryPayments, setSalaryPayments] = useState<SalaryPayment[]>(
    initialLocal.salaryPayments
  );
  const [electricAppliances, setElectricAppliances] = useState<ElectricLoadAppliance[]>(
    initialLocal.electricAppliances
  );
  const [electricityBills, setElectricityBills] = useState<ElectricityBillRecord[]>(
    initialLocal.electricityBills
  );
  const [factoryLayouts, setFactoryLayouts] = useState<FactoryLayoutPlan[]>(
    initialLocal.factoryLayouts
  );
  const [team, setTeam] = useState<TeamMember[]>(initialLocal.team);
  const [syncQueue, setSyncQueue] = useState<SyncMutation[]>(initialLocal.syncQueue);

  const [fromDate, setFromDate] = useState('2026-12-01');
  const [toDate, setToDate] = useState(TODAY_ISO);

  // Application opens without login in standard mill mode; Admin role requires verified Admin Login
  const [activeRole, setActiveRole] = useState<UserRole>('operator');
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState(false);
  const [adminLoginModalOpen, setAdminLoginModalOpen] = useState<boolean>(false);
  const [isAdminSigningIn, setIsAdminSigningIn] = useState<boolean>(false);
  const [adminLoginError, setAdminLoginError] = useState<string>('');

  const [browserOffline, setBrowserOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isClearingStore, setIsClearingStore] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string>('');
  const [errorModal, setErrorModal] = useState<AppErrorModalState | null>(null);

  const [prefillBarcode, setPrefillBarcode] = useState<string>('');
  const [prefillEntry, setPrefillEntry] = useState<YarnEntry | null>(null);
  const [prefillMode, setPrefillMode] = useState<EntryType | null>(null);
  const [prefillWeightKg, setPrefillWeightKg] = useState<number | null>(null);
  const [prefillNonce, setPrefillNonce] = useState<number>(0);

  const isOffline = browserOffline || simulatedOffline;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  const showError = useCallback((title: string, message: string, details?: string) => {
    setErrorModal({ title, message, details });
  }, []);

  // Capture any unexpected runtime errors or unhandled promise rejections and pop up an alert dialog
  useEffect(() => {
    const onWindowError = (event: ErrorEvent) => {
      if (!event.message || event.message.includes('ResizeObserver')) return;
      setErrorModal({
        title: lang === 'hi' ? 'ऐप त्रुटि' : 'Application Error',
        message: event.message,
      });
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || 'Unexpected async error');
      if (reason.includes('WebSocket') || reason.includes('HMR')) return;
      setErrorModal({
        title: lang === 'hi' ? 'ऐप त्रुटि' : 'Application Error',
        message: reason,
      });
    };
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, [lang]);

  useEffect(() => {
    if (!toastMessage) return;
    const id = window.setTimeout(() => setToastMessage(''), 4000);
    return () => window.clearTimeout(id);
  }, [toastMessage]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [section]);

  // Persist local state for offline continuity
  useEffect(() => saveUnitsLocal(units), [units]);
  useEffect(() => saveSelectedUnitLocal(selectedUnitId), [selectedUnitId]);
  useEffect(() => savePartiesLocal(parties), [parties]);
  useEffect(() => saveBilledByPartiesLocal(billedByParties), [billedByParties]);
  useEffect(() => saveEntriesLocal(entries), [entries]);
  useEffect(() => saveBillsLocal(bills), [bills]);
  useEffect(() => saveExpendituresLocal(expenditures), [expenditures]);
  useEffect(() => saveMachinesLocal(machines), [machines]);
  useEffect(() => saveStaffMembersLocal(staffMembers), [staffMembers]);
  useEffect(() => saveAttendanceRecordsLocal(attendanceRecords), [attendanceRecords]);
  useEffect(() => saveSalaryPaymentsLocal(salaryPayments), [salaryPayments]);
  useEffect(() => saveElectricAppliancesLocal(electricAppliances), [electricAppliances]);
  useEffect(() => saveElectricityBillsLocal(electricityBills), [electricityBills]);
  useEffect(() => saveFactoryLayoutsLocal(factoryLayouts), [factoryLayouts]);
  useEffect(() => saveTeamLocal(team), [team]);
  useEffect(() => saveSyncQueueLocal(syncQueue), [syncQueue]);
  useEffect(() => {
    try {
      window.localStorage.setItem('sutradhar_lang_v1', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const verifyAdminAuthorization = useCallback(async (user: User): Promise<boolean> => {
    if (
      isAuthorizedAdminAccount({
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        displayName: user.displayName,
      })
    ) {
      return true;
    }

    try {
      const roleSnap = await getDoc(doc(db, 'teamRoles', user.uid));
      const cloudRole = roleSnap.exists()
        ? (roleSnap.data() as { role?: unknown; active?: unknown })
        : null;
      return isAuthorizedAdminAccount(
        {
          uid: user.uid,
          email: user.email,
          emailVerified: user.emailVerified,
          displayName: user.displayName,
        },
        cloudRole
      );
    } catch {
      return false;
    }
  }, []);

  // Startup Firestore connection validation + Admin-only Auth state gate
  useEffect(() => {
    testConnection();
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      if (!user) {
        setAuthUser(null);
        setIsAdminAuthenticated(false);
        setActiveRole((prev) => resolveAllowedRole(prev, false));
        setSection((prev) => resolveSafeSection(prev, false));
        setAuthReady(true);
        return;
      }

      const authorized = await verifyAdminAuthorization(user);
      if (!mounted) return;
      if (authorized) {
        setAuthUser(user);
        setIsAdminAuthenticated(true);
        setActiveRole('admin');
      } else {
        await signOut(auth).catch(() => undefined);
        setAuthUser(null);
        setIsAdminAuthenticated(false);
        setActiveRole((prev) => resolveAllowedRole(prev, false));
        setSection((prev) => resolveSafeSection(prev, false));
      }
      setAuthReady(true);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [verifyAdminAuthorization]);

  // Listen to browser connectivity transitions
  useEffect(() => {
    const onOnline = () => setBrowserOffline(false);
    const onOffline = () => setBrowserOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Load Firestore data once authenticated (bounded queries)
  useEffect(() => {
    if (!authReady || !authUser || isOffline) return;

    let active = true;
    async function hydrateCloud() {
      try {
        const [
          uSnap,
          pSnap,
          bbpSnap,
          eSnap,
          bSnap,
          expSnap,
          machSnap,
          staffSnap,
          attSnap,
          salSnap,
          elAppSnap,
          elBillSnap,
          layoutSnap,
        ] = await Promise.all([
          getDocs(query(collection(db, 'units'), limit(50))),
          getDocs(query(collection(db, 'parties'), limit(200))),
          getDocs(query(collection(db, 'billedByParties'), limit(100))),
          getDocs(query(collection(db, 'entries'), limit(300))),
          getDocs(query(collection(db, 'bills'), limit(200))),
          getDocs(query(collection(db, 'expenditures'), limit(300))),
          getDocs(query(collection(db, 'machines'), limit(100))),
          getDocs(query(collection(db, 'staffMembers'), limit(200))),
          getDocs(query(collection(db, 'attendanceRecords'), limit(500))),
          getDocs(query(collection(db, 'salaryPayments'), limit(300))),
          getDocs(query(collection(db, 'electricAppliances'), limit(200))),
          getDocs(query(collection(db, 'electricityBills'), limit(200))),
          getDocs(query(collection(db, 'factoryLayouts'), limit(50))),
        ]);
        if (!active) return;

        if (!uSnap.empty) {
          const cloudUnits = uSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              code: String(raw.code || d.id).toUpperCase(),
              name: String(raw.name || d.id),
              location: typeof raw.location === 'string' ? raw.location : undefined,
              gstin: typeof raw.gstin === 'string' ? raw.gstin : undefined,
              managerName: typeof raw.managerName === 'string' ? raw.managerName : undefined,
              phone: typeof raw.phone === 'string' ? raw.phone : undefined,
              active: raw.active !== false,
              createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : 'cloud',
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            } satisfies MillUnit;
          });
          setUnits(cloudUnits);
        }

        if (!pSnap.empty) {
          const cloudParties = pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Party, 'id'>) }));
          setParties(cloudParties);
        }
        if (!bbpSnap.empty) {
          const cloudBilledBy: BilledByParty[] = bbpSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              name: String(raw.name || d.id),
              gstin: typeof raw.gstin === 'string' && raw.gstin.trim() ? raw.gstin.trim() : undefined,
              isDefault: Boolean(raw.isDefault),
              createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : 'cloud',
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          const hasDefault = cloudBilledBy.some(
            (item) =>
              item.isDefault ||
              item.name.trim().toLowerCase() === DEFAULT_BILLED_BY_PARTY_NAME.toLowerCase()
          );
          setBilledByParties(
            hasDefault ? cloudBilledBy : [...SEED_BILLED_BY_PARTIES, ...cloudBilledBy]
          );
        }
        if (!eSnap.empty) {
          const cloudEntries = eSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<YarnEntry, 'id' | 'createdAtMs' | 'updatedAtMs'>),
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setEntries(cloudEntries);
        }
        if (!bSnap.empty) {
          const cloudBills = bSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MonthlyBill, 'id'>),
            syncState: 'synced' as const,
          }));
          setBills(cloudBills);
        }
        if (!expSnap.empty) {
          const cloudExps = expSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<Expenditure, 'id' | 'createdAtMs'>),
              status: ((raw.status as Expenditure['status']) ?? 'approved'),
              createdAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setExpenditures(cloudExps);
        }
        if (!machSnap.empty) {
          const cloudMachines = machSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const machineType = raw.machineType as Machine['machineType'];
            const parsedTpi =
              machineType === 'tfo' && typeof raw.tpi === 'number' && Number.isFinite(raw.tpi) && raw.tpi > 0
                ? raw.tpi
                : undefined;
            const parsedAllocations = Array.isArray(raw.allocations)
              ? (raw.allocations as Machine['allocations'])
              : undefined;
            return {
              id: d.id,
              ...(raw as Omit<Machine, 'id' | 'createdAtMs' | 'updatedAtMs'>),
              approvalStatus: ((raw.approvalStatus as Machine['approvalStatus']) ?? 'approved'),
              spindleConfirmed: Boolean(raw.spindleConfirmed),
              spindleCount: typeof raw.spindleCount === 'number' && raw.spindleCount > 0 ? raw.spindleCount : null,
              tpi: parsedTpi,
              allocations: parsedAllocations,
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setMachines(cloudMachines);
        }
        if (!staffSnap.empty) {
          const cloudStaff = staffSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<StaffMember, 'id' | 'createdAtMs' | 'updatedAtMs'>),
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setStaffMembers(cloudStaff);
        }
        if (!attSnap.empty) {
          const cloudAtt = attSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<AttendanceRecord, 'id' | 'createdAtMs' | 'updatedAtMs'>),
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setAttendanceRecords(cloudAtt);
        }
        if (!salSnap.empty) {
          const cloudSal = salSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<SalaryPayment, 'id' | 'createdAtMs' | 'updatedAtMs'>),
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setSalaryPayments(cloudSal);
        }
        if (!elAppSnap.empty) {
          const cloudElApps = elAppSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<ElectricLoadAppliance, 'id' | 'createdAtMs' | 'updatedAtMs'>),
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setElectricAppliances(cloudElApps);
        }
        if (!elBillSnap.empty) {
          const cloudElBills = elBillSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<ElectricityBillRecord, 'id' | 'createdAtMs' | 'updatedAtMs'>),
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setElectricityBills(cloudElBills);
        }
        if (!layoutSnap.empty) {
          const cloudLayouts = layoutSnap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(raw as Omit<FactoryLayoutPlan, 'id' | 'updatedAtMs'>),
              updatedAtMs: Date.now(),
              syncState: 'synced' as const,
            };
          });
          setFactoryLayouts(cloudLayouts);
        }
      } catch (err) {
        // Keep local data accessible if Firestore permissions require admin setup
        console.warn('Cloud hydration skipped:', err instanceof Error ? err.message : err);
      }
    }

    hydrateCloud();
    return () => {
      active = false;
    };
  }, [authReady, authUser, isOffline]);

  const latestStoreRef = useRef<SyncStoreSnapshot>({
    units,
    parties,
    billedByParties,
    entries,
    bills,
    expenditures,
    machines,
    staffMembers,
    attendanceRecords,
    salaryPayments,
    electricAppliances,
    electricityBills,
    factoryLayouts,
  });
  latestStoreRef.current = {
    units,
    parties,
    billedByParties,
    entries,
    bills,
    expenditures,
    machines,
    staffMembers,
    attendanceRecords,
    salaryPayments,
    electricAppliances,
    electricityBills,
    factoryLayouts,
  };

  const autoFlushPausedRef = useRef<boolean>(false);

  const executeCloudMutation = useCallback(
    async (item: SyncMutation, authUid: string): Promise<void> => {
      const ref = doc(db, item.collection, item.docId);

      if (item.operation === 'delete') {
        const existingSnap = await getDoc(ref);
        if (!existingSnap.exists()) return;
        await deleteDoc(ref);
        return;
      }

      // Ensure parent document (party or staff member) exists in Firestore before creating child records
      const ensureParentExists = async (payloadForParentCheck: Record<string, unknown>) => {
        const parentRefInfo = getRequiredParentRef(item.collection, payloadForParentCheck);
        if (!parentRefInfo) return;
        const parentDocRef = doc(db, parentRefInfo.collection, parentRefInfo.docId);
        const parentSnap = await getDoc(parentDocRef);
        if (parentSnap.exists()) return;
        const parentPayload = buildFullDocumentPayload(
          parentRefInfo.collection,
          parentRefInfo.docId,
          latestStoreRef.current,
          authUid
        );
        if (parentPayload) {
          await setDoc(parentDocRef, {
            ...parentPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      };

      const existingSnap = await getDoc(ref);

      if (item.operation === 'set') {
        if (existingSnap.exists()) {
          const updatePayload = sanitizeFirestorePayload(item.payload, authUid, 'update');
          await updateDoc(ref, {
            ...updatePayload,
            updatedAt: serverTimestamp(),
          });
        } else {
          await ensureParentExists(item.payload);
          const createPayload = sanitizeFirestorePayload(item.payload, authUid, 'create');
          await setDoc(ref, {
            ...createPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      // operation === 'update'
      if (existingSnap.exists()) {
        const updatePayload = sanitizeFirestorePayload(item.payload, authUid, 'update');
        await updateDoc(ref, {
          ...updatePayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        // Document only existed locally (e.g., default units or pre-login edits) — upsert full document cleanly
        const fullPayload = buildFullDocumentPayload(
          item.collection,
          item.docId,
          latestStoreRef.current,
          authUid
        );
        if (!fullPayload) return;
        await ensureParentExists(fullPayload);
        await setDoc(ref, {
          ...fullPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    },
    []
  );

  const flushSyncQueue = useCallback(
    async (manualTrigger = false) => {
      if (isOffline || syncQueue.length === 0) return;
      if (!manualTrigger && autoFlushPausedRef.current) return;
      if (manualTrigger) {
        autoFlushPausedRef.current = false;
      }

      setIsSyncing(true);
      const succeededIds = new Set<string>();
      let failedItem: SyncMutation | null = null;
      let failureErr: unknown = null;

      try {
        if (authUser) {
          for (const item of syncQueue) {
            try {
              await executeCloudMutation(item, authUser.uid);
              succeededIds.add(item.id);
            } catch (err) {
              failedItem = item;
              failureErr = err;
              break;
            }
          }
        } else {
          syncQueue.forEach((item) => succeededIds.add(item.id));
        }

        if (succeededIds.size > 0) {
          setSyncQueue((prev) => prev.filter((item) => !succeededIds.has(item.id)));
        }

        if (!failedItem) {
          autoFlushPausedRef.current = false;
          setBilledByParties((prev) => prev.map((item) => ({ ...item, syncState: 'synced' })));
          setEntries((prev) => prev.map((e) => ({ ...e, syncState: 'synced' })));
          setBills((prev) => prev.map((b) => ({ ...b, syncState: 'synced' })));
          setExpenditures((prev) => prev.map((ex) => ({ ...ex, syncState: 'synced' })));
          setMachines((prev) => prev.map((m) => ({ ...m, syncState: 'synced' })));
          setStaffMembers((prev) => prev.map((s) => ({ ...s, syncState: 'synced' })));
          setAttendanceRecords((prev) => prev.map((a) => ({ ...a, syncState: 'synced' })));
          setSalaryPayments((prev) => prev.map((p) => ({ ...p, syncState: 'synced' })));
          setElectricAppliances((prev) => prev.map((a) => ({ ...a, syncState: 'synced' })));
          setElectricityBills((prev) => prev.map((b) => ({ ...b, syncState: 'synced' })));
          setFactoryLayouts((prev) => prev.map((l) => ({ ...l, syncState: 'synced' })));
          showToast(
            lang === 'hi'
              ? 'सभी ऑफलाइन रिकॉर्ड क्लाउड से सिंक हो गए।'
              : `Synced ${succeededIds.size} queued record(s) to cloud.`
          );
        } else if (authUser && failureErr) {
          if (isPermanentFirestoreSyncError(failureErr)) {
            autoFlushPausedRef.current = true;
            try {
              handleFirestoreError(
                failureErr,
                OperationType.WRITE,
                `${failedItem.collection}/${failedItem.docId}`
              );
            } catch (wrapped) {
              showError(
                lang === 'hi' ? 'क्लाउड सिंक त्रुटि' : 'Cloud Sync Error',
                lang === 'hi'
                  ? `"${failedItem.label}" क्लाउड पर सिंक नहीं हो सका — लोकल डेटा सुरक्षित है।`
                  : `Could not sync "${failedItem.label}" to cloud — local data remains safe.`,
                wrapped instanceof Error ? wrapped.message : undefined
              );
            }
          }
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [authUser, executeCloudMutation, isOffline, lang, showError, showToast, syncQueue]
  );

  // Resume automatic sync when transitioning back online
  useEffect(() => {
    if (!isOffline) {
      autoFlushPausedRef.current = false;
    }
  }, [isOffline]);

  // Auto-flush queued mutations once connectivity returns (paused if a permanent error occurred)
  useEffect(() => {
    if (!isOffline && syncQueue.length > 0 && !isSyncing && !autoFlushPausedRef.current) {
      const timer = window.setTimeout(() => {
        void flushSyncQueue(false);
      }, 450);
      return () => window.clearTimeout(timer);
    }
  }, [isOffline, syncQueue.length, isSyncing, flushSyncQueue]);

  const totalStoredRecords = useMemo(
    () =>
      parties.length +
      entries.length +
      bills.length +
      expenditures.length +
      machines.length +
      staffMembers.length +
      attendanceRecords.length +
      salaryPayments.length +
      electricAppliances.length +
      electricityBills.length +
      factoryLayouts.length,
    [
      parties.length,
      entries.length,
      bills.length,
      expenditures.length,
      machines.length,
      staffMembers.length,
      attendanceRecords.length,
      salaryPayments.length,
      electricAppliances.length,
      electricityBills.length,
      factoryLayouts.length,
    ]
  );

  const handleClearAllStoreData = useCallback(async () => {
    if (!isAdminAuthenticated || activeRole !== 'admin') {
      showError(
        lang === 'hi' ? 'केवल एडमिन अनुमति' : 'Admin Permission Required',
        lang === 'hi'
          ? 'केवल एडमिन ही सभी स्टोर डेटा साफ़ कर सकते हैं।'
          : 'Only an Admin can clear all store data.'
      );
      return;
    }

    setIsClearingStore(true);
    try {
      const clean = clearAllLocalStoreData(units, team);
      setSelectedUnitId(clean.selectedUnitId);
      setParties(clean.parties);
      setBilledByParties(clean.billedByParties);
      setEntries(clean.entries);
      setBills(clean.bills);
      setExpenditures(clean.expenditures);
      setMachines(clean.machines);
      setStaffMembers(clean.staffMembers);
      setAttendanceRecords(clean.attendanceRecords);
      setSalaryPayments(clean.salaryPayments);
      setElectricAppliances(clean.electricAppliances);
      setElectricityBills(clean.electricityBills);
      setFactoryLayouts(clean.factoryLayouts);
      setSyncQueue(clean.syncQueue);

      if (authUser && !isOffline) {
        const collectionsToClear = [
          'entries',
          'bills',
          'expenditures',
          'machines',
          'qualityChecks',
          'attendanceRecords',
          'salaryPayments',
          'staffMembers',
          'electricAppliances',
          'electricityBills',
          'factoryLayouts',
          'parties',
          'billedByParties',
        ] as const;

        let cloudDeletedCount = 0;
        for (const colName of collectionsToClear) {
          let passes = 0;
          while (passes < 25) {
            passes += 1;
            const snap = await getDocs(query(collection(db, colName), limit(400)));
            if (snap.empty) break;
            const deletableDocs =
              colName === 'billedByParties'
                ? snap.docs.filter((d) => {
                    const raw = d.data() as Record<string, unknown>;
                    return raw.isDefault !== true;
                  })
                : snap.docs;
            if (deletableDocs.length === 0) break;
            const batch = writeBatch(db);
            deletableDocs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
            cloudDeletedCount += deletableDocs.length;
            if (snap.docs.length < 400) break;
          }
        }

        showToast(
          lang === 'hi'
            ? `सभी लोकल व क्लाउड स्टोर डेटा साफ़ कर दिए गए (${cloudDeletedCount} क्लाउड रिकॉर्ड हटाए गए)।`
            : `All local and cloud store data cleared (${cloudDeletedCount} cloud record(s) removed).`
        );
      } else {
        showToast(
          lang === 'hi'
            ? 'सभी लोकल स्टोर डेटा साफ़ कर दिए गए।'
            : 'All local store data cleared.'
        );
      }
    } catch (err) {
      if (authUser) {
        try {
          handleFirestoreError(err, OperationType.DELETE, 'storeData');
        } catch (wrapped) {
          showError(
            lang === 'hi' ? 'क्लाउड डेटा साफ़ करने में त्रुटि' : 'Cloud Clear Error',
            lang === 'hi'
              ? 'लोकल डेटा साफ़ हो गया, लेकिन क्लाउड रिकॉर्ड हटाने के लिए एडमिन अनुमति आवश्यक है।'
              : 'Local store data was cleared, but deleting cloud records requires Admin Firestore permissions.',
            wrapped instanceof Error ? wrapped.message : undefined
          );
        }
      } else {
        showError(
          lang === 'hi' ? 'डेटा साफ़ करने में त्रुटि' : 'Clear Store Data Error',
          err instanceof Error ? err.message : 'Unable to clear store data.'
        );
      }
    } finally {
      setIsClearingStore(false);
    }
  }, [activeRole, authUser, isAdminAuthenticated, isOffline, lang, showError, showToast, team, units]);

  const fallbackUnitId = units[0]?.id ?? DEFAULT_UNIT_ID;
  const effectiveWriteUnitId = useMemo(
    () => resolveEffectiveWriteUnitId(selectedUnitId, units),
    [selectedUnitId, units]
  );
  const activeUnit = useMemo(
    () =>
      selectedUnitId === ALL_UNITS_ID
        ? null
        : units.find((u) => u.id === selectedUnitId) ?? null,
    [selectedUnitId, units]
  );

  // Unit-scoped operational datasets under Neelam Textile
  const unitEntries = useMemo(
    () => filterByUnit(entries, selectedUnitId, fallbackUnitId),
    [entries, fallbackUnitId, selectedUnitId]
  );
  const unitBills = useMemo(
    () => filterByUnit(bills, selectedUnitId, fallbackUnitId),
    [bills, fallbackUnitId, selectedUnitId]
  );
  const unitExpenditures = useMemo(
    () => filterByUnit(expenditures, selectedUnitId, fallbackUnitId),
    [expenditures, fallbackUnitId, selectedUnitId]
  );
  const unitMachines = useMemo(
    () => filterByUnit(machines, selectedUnitId, fallbackUnitId),
    [fallbackUnitId, machines, selectedUnitId]
  );
  const unitStaffMembers = useMemo(
    () => filterByUnit(staffMembers, selectedUnitId, fallbackUnitId),
    [fallbackUnitId, selectedUnitId, staffMembers]
  );
  const unitAttendanceRecords = useMemo(
    () => filterByUnit(attendanceRecords, selectedUnitId, fallbackUnitId),
    [attendanceRecords, fallbackUnitId, selectedUnitId]
  );
  const unitSalaryPayments = useMemo(
    () => filterByUnit(salaryPayments, selectedUnitId, fallbackUnitId),
    [fallbackUnitId, salaryPayments, selectedUnitId]
  );
  const unitElectricAppliances = useMemo(
    () => filterByUnit(electricAppliances, selectedUnitId, fallbackUnitId),
    [electricAppliances, fallbackUnitId, selectedUnitId]
  );
  const unitElectricityBills = useMemo(
    () => filterByUnit(electricityBills, selectedUnitId, fallbackUnitId),
    [electricityBills, fallbackUnitId, selectedUnitId]
  );
  const unitSummaries = useMemo(
    () =>
      buildUnitSummaries({
        units,
        entries,
        bills,
        expenditures,
        machines,
        qualityChecks: [],
        staffMembers,
        fromDate,
        toDate,
      }),
    [bills, entries, expenditures, fromDate, machines, staffMembers, toDate, units]
  );

  const sortedParties = useMemo(
    () => sortPartiesByRecency(parties, unitEntries),
    [parties, unitEntries]
  );
  const visibleParties = useMemo(() => getVisibleParties(sortedParties), [sortedParties]);
  const visibleEntries = useMemo(
    () => getVisibleEntries(unitEntries, parties),
    [unitEntries, parties]
  );
  const visibleBills = useMemo(() => getVisibleBills(unitBills, parties), [unitBills, parties]);
  const reconRefDate = toDate > TODAY_ISO ? toDate : TODAY_ISO;
  const reconciliationParties = useMemo(
    () => getReconciliationParties(parties, unitEntries, reconRefDate),
    [parties, unitEntries, reconRefDate]
  );
  const pendingApprovalsBreakdown = useMemo(
    () =>
      countPendingApprovals(
        visibleEntries,
        unitBills,
        unitExpenditures,
        unitMachines,
        []
      ),
    [unitBills, unitExpenditures, unitMachines, visibleEntries]
  );
  const pendingCount = pendingApprovalsBreakdown.total;

  const queueOrSync = useCallback(
    (mutation: Omit<SyncMutation, 'id' | 'createdAtMs'>) => {
      const item: SyncMutation = {
        ...mutation,
        id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAtMs: Date.now(),
      };
      if (isOffline) {
        autoFlushPausedRef.current = false;
        setSyncQueue((prev) => [...prev, item]);
        return;
      }
      if (authUser) {
        executeCloudMutation(item, authUser.uid).catch((err) => {
          if (isPermanentFirestoreSyncError(err)) {
            try {
              handleFirestoreError(
                err,
                mutation.operation === 'delete'
                  ? OperationType.DELETE
                  : mutation.operation === 'update'
                  ? OperationType.UPDATE
                  : OperationType.WRITE,
                `${mutation.collection}/${mutation.docId}`
              );
            } catch (wrapped) {
              showError(
                lang === 'hi' ? 'क्लाउड सिंक त्रुटि' : 'Cloud Sync Error',
                lang === 'hi'
                  ? `"${item.label}" क्लाउड पर सेव नहीं हो सका — लोकल डेटा सुरक्षित है।`
                  : `Could not sync "${item.label}" to cloud — your local record is saved.`,
                wrapped instanceof Error ? wrapped.message : undefined
              );
            }
          } else {
            autoFlushPausedRef.current = false;
            setSyncQueue((prev) => [...prev, item]);
          }
        });
      }
    },
    [authUser, executeCloudMutation, isOffline, lang, showError]
  );

  // --- Multi-Unit Management Handlers (Neelam Textile) ---

  const handleSelectUnit = useCallback((unitId: string, navigateToDashboard = false) => {
    setSelectedUnitId(unitId);
    if (navigateToDashboard) {
      setSection('dashboard');
    }
  }, []);

  const handleOpenManageUnits = useCallback(() => {
    setClientControlTab('units');
    setClientControlTabNonce((n) => n + 1);
    setSection('clientControl');
  }, []);

  // --- Managed Billed by Party Add & Delete Handlers ---

  const handleAddBilledByParty = useCallback(
    (
      draft: BilledByPartyDraft
    ): { ok: boolean; party?: BilledByParty; error?: string } => {
      if (activeRole !== 'admin' && activeRole !== 'accountant') {
        const msg =
          lang === 'hi'
            ? 'बिलकर्ता पार्टी जोड़ने के लिए एडमिन या अकाउंटेंट भूमिका आवश्यक है।'
            : 'Only Admin or Accountant can add Billed by Parties.';
        showError(t(lang, 'errorPopupTitle'), msg);
        return { ok: false, error: msg };
      }
      const validation = validateBilledByPartyDraft(draft, billedByParties);
      if (!validation.valid) {
        return {
          ok: false,
          error: lang === 'hi' ? validation.errorHi : validation.errorEn,
        };
      }
      const now = Date.now();
      const id = `bbp-${now}`;
      const createdBy = authUser?.uid ?? 'admin-abhishek';
      const newItem: BilledByParty = {
        id,
        name: validation.normalizedName,
        ...(validation.normalizedGstin ? { gstin: validation.normalizedGstin } : {}),
        isDefault: false,
        createdBy,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setBilledByParties((prev) => [...prev, newItem]);
      queueOrSync({
        collection: 'billedByParties',
        docId: id,
        operation: 'set',
        payload: {
          name: newItem.name,
          ...(newItem.gstin ? { gstin: newItem.gstin } : {}),
          isDefault: false,
          createdBy,
        },
        label: `New Billed By Party: ${newItem.name}`,
      });
      showToast(
        lang === 'hi'
          ? `बिलकर्ता पार्टी "${newItem.name}" जोड़ी गई।`
          : `Added Billed by Party "${newItem.name}".`
      );
      return { ok: true, party: newItem };
    },
    [activeRole, authUser, billedByParties, isOffline, lang, queueOrSync, showError, showToast]
  );

  const handleDeleteBilledByParty = useCallback(
    (partyId: string): { ok: boolean; deletedName?: string; error?: string } => {
      if (activeRole !== 'admin' && activeRole !== 'accountant') {
        const msg =
          lang === 'hi'
            ? 'बिलकर्ता पार्टी हटाने के लिए एडमिन या अकाउंटेंट भूमिका आवश्यक है।'
            : 'Only Admin or Accountant can delete Billed by Parties.';
        showError(t(lang, 'errorPopupTitle'), msg);
        return { ok: false, error: msg };
      }
      const target = billedByParties.find((item) => item.id === partyId);
      const check = checkBilledByPartyCanBeDeleted(partyId, billedByParties);
      if (!check.allowed || !target) {
        const err =
          (lang === 'hi' ? check.reasonHi : check.reasonEn) || 'Cannot delete Billed by Party.';
        showError(t(lang, 'errorPopupTitle'), err);
        return { ok: false, error: err };
      }

      setBilledByParties((prev) => prev.filter((item) => item.id !== partyId));
      queueOrSync({
        collection: 'billedByParties',
        docId: partyId,
        operation: 'delete',
        payload: {},
        label: `Delete Billed By Party: ${target.name}`,
      });
      showToast(
        lang === 'hi'
          ? `बिलकर्ता पार्टी "${target.name}" हटाई गई।`
          : `Deleted Billed by Party "${target.name}".`
      );
      return { ok: true, deletedName: target.name };
    },
    [activeRole, billedByParties, lang, queueOrSync, showError, showToast]
  );

  const handleCreateUnit = useCallback(
    (draft: MillUnitDraft): { ok: boolean; unit?: MillUnit; error?: string } => {
      if (activeRole !== 'admin') {
        const msg = t(lang, 'adminOnlyAccessDesc');
        showError(t(lang, 'adminOnlyAccessTitle'), msg);
        return { ok: false, error: msg };
      }
      const validation = validateUnitDraft(draft, units);
      if (!validation.valid) {
        return {
          ok: false,
          error: lang === 'hi' ? validation.errorHi : validation.errorEn,
        };
      }
      const now = Date.now();
      const id = `unit-${now}`;
      const createdBy = authUser?.uid ?? 'admin-abhishek';
      const newUnit: MillUnit = {
        id,
        code: validation.normalizedCode,
        name: draft.name.trim(),
        location: draft.location?.trim() || undefined,
        gstin: draft.gstin?.trim().toUpperCase() || undefined,
        managerName: draft.managerName?.trim() || undefined,
        phone: draft.phone?.trim() || undefined,
        active: draft.active !== false,
        createdBy,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setUnits((prev) => [...prev, newUnit]);
      queueOrSync({
        collection: 'units',
        docId: id,
        operation: 'set',
        payload: {
          code: newUnit.code,
          name: newUnit.name,
          ...(newUnit.location ? { location: newUnit.location } : {}),
          ...(newUnit.gstin ? { gstin: newUnit.gstin } : {}),
          ...(newUnit.managerName ? { managerName: newUnit.managerName } : {}),
          ...(newUnit.phone ? { phone: newUnit.phone } : {}),
          active: newUnit.active,
          createdBy,
        },
        label: `New Unit: ${newUnit.code} ${newUnit.name}`,
      });
      showToast(
        lang === 'hi'
          ? `नई यूनिट "${newUnit.code} — ${newUnit.name}" नीलम टेक्सटाइल में जोड़ी गई।`
          : `Added unit "${newUnit.code} — ${newUnit.name}" under Neelam Textile.`
      );
      return { ok: true, unit: newUnit };
    },
    [activeRole, authUser, isOffline, lang, queueOrSync, showError, showToast, units]
  );

  const handleUpdateUnit = useCallback(
    (unitId: string, draft: MillUnitDraft): { ok: boolean; unit?: MillUnit; error?: string } => {
      if (activeRole !== 'admin') {
        const msg = t(lang, 'adminOnlyAccessDesc');
        showError(t(lang, 'adminOnlyAccessTitle'), msg);
        return { ok: false, error: msg };
      }
      const existing = units.find((u) => u.id === unitId);
      if (!existing) return { ok: false, error: 'Unit not found.' };
      const validation = validateUnitDraft(draft, units, unitId);
      if (!validation.valid) {
        return {
          ok: false,
          error: lang === 'hi' ? validation.errorHi : validation.errorEn,
        };
      }
      const now = Date.now();
      const updatedUnit: MillUnit = {
        ...existing,
        code: validation.normalizedCode,
        name: draft.name.trim(),
        location: draft.location?.trim() || undefined,
        gstin: draft.gstin?.trim().toUpperCase() || undefined,
        managerName: draft.managerName?.trim() || undefined,
        phone: draft.phone?.trim() || undefined,
        active: draft.active ?? existing.active,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setUnits((prev) => prev.map((u) => (u.id === unitId ? updatedUnit : u)));
      queueOrSync({
        collection: 'units',
        docId: unitId,
        operation: 'update',
        payload: {
          code: updatedUnit.code,
          name: updatedUnit.name,
          location: updatedUnit.location ?? '',
          gstin: updatedUnit.gstin ?? '',
          managerName: updatedUnit.managerName ?? '',
          phone: updatedUnit.phone ?? '',
          active: updatedUnit.active,
        },
        label: `Update Unit: ${updatedUnit.code} ${updatedUnit.name}`,
      });
      showToast(
        lang === 'hi'
          ? `यूनिट "${updatedUnit.code} — ${updatedUnit.name}" अपडेट की गई।`
          : `Updated unit "${updatedUnit.code} — ${updatedUnit.name}".`
      );
      return { ok: true, unit: updatedUnit };
    },
    [activeRole, isOffline, lang, queueOrSync, showError, showToast, units]
  );

  const handleToggleUnitActive = useCallback(
    (unitId: string, active: boolean) => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return;
      }
      const target = units.find((u) => u.id === unitId);
      if (!target) return;
      if (!active) {
        const check = checkUnitCanBeDeactivated(unitId, units);
        if (!check.allowed) {
          showError(
            t(lang, 'errorPopupTitle'),
            (lang === 'hi' ? check.reasonHi : check.reasonEn) || 'Cannot deactivate unit.'
          );
          return;
        }
      }
      setUnits((prev) =>
        prev.map((u) =>
          u.id === unitId ? { ...u, active, updatedAtMs: Date.now() } : u
        )
      );
      if (!active && selectedUnitId === unitId) {
        setSelectedUnitId(ALL_UNITS_ID);
      }
      queueOrSync({
        collection: 'units',
        docId: unitId,
        operation: 'update',
        payload: { active },
        label: `${active ? 'Activate' : 'Deactivate'} Unit: ${target.code}`,
      });
      showToast(
        active
          ? lang === 'hi'
            ? `यूनिट "${target.code}" पुनः सक्रिय की गई।`
            : `Unit "${target.code}" reactivated.`
          : lang === 'hi'
          ? `यूनिट "${target.code}" निष्क्रिय की गई।`
          : `Unit "${target.code}" deactivated.`
      );
    },
    [activeRole, lang, queueOrSync, selectedUnitId, showError, showToast, units]
  );

  const handleDeleteUnit = useCallback(
    (unitId: string) => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return;
      }
      const target = units.find((u) => u.id === unitId);
      if (!target) return;
      const linkedRecordsCount =
        filterByUnit(entries, unitId, fallbackUnitId).length +
        filterByUnit(bills, unitId, fallbackUnitId).length +
        filterByUnit(expenditures, unitId, fallbackUnitId).length +
        filterByUnit(machines, unitId, fallbackUnitId).length +
        filterByUnit(staffMembers, unitId, fallbackUnitId).length +
        filterByUnit(attendanceRecords, unitId, fallbackUnitId).length +
        filterByUnit(salaryPayments, unitId, fallbackUnitId).length;

      const check = checkUnitCanBeDeleted(unitId, units, linkedRecordsCount);
      if (!check.allowed) {
        showError(
          t(lang, 'errorPopupTitle'),
          (lang === 'hi' ? check.reasonHi : check.reasonEn) || 'Cannot delete unit.'
        );
        return;
      }

      setUnits((prev) => prev.filter((u) => u.id !== unitId));
      if (selectedUnitId === unitId) {
        setSelectedUnitId(ALL_UNITS_ID);
      }
      queueOrSync({
        collection: 'units',
        docId: unitId,
        operation: 'delete',
        payload: {},
        label: `Delete Unit: ${target.code} ${target.name}`,
      });
      showToast(
        lang === 'hi'
          ? `यूनिट "${target.code} — ${target.name}" हटा दी गई।`
          : `Deleted unit "${target.code} — ${target.name}".`
      );
    },
    [
      activeRole,
      attendanceRecords,
      bills,
      entries,
      expenditures,
      fallbackUnitId,
      lang,
      machines,
      queueOrSync,
      salaryPayments,
      selectedUnitId,
      showError,
      showToast,
      staffMembers,
      units,
    ]
  );

  const handleCreateParty = useCallback(
    (input: {
      name: string;
      phone: string;
      gstin: string;
      city: string;
      openingStockPolyKg: number;
      openingStockCottonKg: number;
      creditDays: number;
    }): Party | null => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return null;
      }
      const now = Date.now();
      const id = `party-${now}`;
      const createdBy = authUser?.uid ?? 'local-user';
      const newParty: Party = {
        id,
        name: input.name,
        phone: input.phone,
        gstin: input.gstin || undefined,
        city: input.city || undefined,
        openingStockPolyKg: input.openingStockPolyKg,
        openingStockCottonKg: input.openingStockCottonKg,
        creditDays: input.creditDays,
        lastActivityMs: now,
        createdBy,
        vetoHidden: false,
      };
      setParties((prev) => [newParty, ...prev]);
      queueOrSync({
        collection: 'parties',
        docId: id,
        operation: 'set',
        payload: {
          name: newParty.name,
          phone: newParty.phone,
          ...(newParty.gstin ? { gstin: newParty.gstin } : {}),
          ...(newParty.city ? { city: newParty.city } : {}),
          openingStockPolyKg: newParty.openingStockPolyKg,
          openingStockCottonKg: newParty.openingStockCottonKg,
          creditDays: newParty.creditDays,
          lastActivityMs: newParty.lastActivityMs,
          createdBy,
          vetoHidden: false,
        },
        label: `New Party: ${newParty.name}`,
      });
      showToast(lang === 'hi' ? `पार्टी "${newParty.name}" जोड़ी गई।` : `Party "${newParty.name}" created.`);
      return newParty;
    },
    [activeRole, authUser, lang, queueOrSync, showError, showToast]
  );

  const handleUpdateParty = useCallback(
    (
      partyId: string,
      updates: {
        name: string;
        phone: string;
        gstin: string;
        city: string;
        openingStockPolyKg: number;
        openingStockCottonKg: number;
        creditDays: number;
      }
    ): Party | null => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return null;
      }
      const existing = parties.find((p) => p.id === partyId);
      if (!existing) return null;

      const updatedParty: Party = {
        ...existing,
        name: updates.name,
        phone: updates.phone,
        gstin: updates.gstin || undefined,
        city: updates.city || undefined,
        openingStockPolyKg: updates.openingStockPolyKg,
        openingStockCottonKg: updates.openingStockCottonKg,
        creditDays: updates.creditDays,
      };

      setParties((prev) => prev.map((p) => (p.id === partyId ? updatedParty : p)));

      // Keep partyName consistent across entries and bills if renamed
      if (updates.name !== existing.name) {
        setEntries((prev) =>
          prev.map((e) => (e.partyId === partyId ? { ...e, partyName: updates.name } : e))
        );
        setBills((prev) =>
          prev.map((b) => (b.partyId === partyId ? { ...b, partyName: updates.name } : b))
        );
      }

      queueOrSync({
        collection: 'parties',
        docId: partyId,
        operation: 'update',
        payload: {
          name: updatedParty.name,
          phone: updatedParty.phone,
          gstin: updates.gstin,
          city: updates.city,
          openingStockPolyKg: updatedParty.openingStockPolyKg,
          openingStockCottonKg: updatedParty.openingStockCottonKg,
          creditDays: updatedParty.creditDays,
        },
        label: `Update Party: ${updatedParty.name}`,
      });

      showToast(
        lang === 'hi'
          ? `पार्टी "${updatedParty.name}" का विवरण अपडेट हो गया।`
          : `Party "${updatedParty.name}" details updated.`
      );
      return updatedParty;
    },
    [activeRole, lang, parties, queueOrSync, showError, showToast]
  );

  const handleTogglePartyVeto = useCallback(
    (partyId: string, hide: boolean, reason?: string) => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return;
      }
      const target = parties.find((p) => p.id === partyId);
      if (!target) return;

      const deliveryCheck = checkPartyCanBeHidden(target, entries);
      const cleanReason = hide ? (reason?.trim() || '') : '';
      const hiddenDate = hide ? TODAY_ISO : '';
      const resolvedCompletedDate =
        hide && deliveryCheck.allDeliveryDone
          ? target.deliveryCompletedDate || TODAY_ISO
          : target.deliveryCompletedDate;

      setParties((prev) =>
        prev.map((p) =>
          p.id === partyId
            ? {
                ...p,
                vetoHidden: hide,
                vetoHiddenAt: hide ? TODAY_ISO : undefined,
                vetoReason: hide ? cleanReason || undefined : undefined,
                deliveryCompletedDate: resolvedCompletedDate,
              }
            : p
        )
      );

      queueOrSync({
        collection: 'parties',
        docId: partyId,
        operation: 'update',
        payload: {
          vetoHidden: hide,
          vetoHiddenAt: hiddenDate,
          vetoReason: cleanReason,
          ...(resolvedCompletedDate ? { deliveryCompletedDate: resolvedCompletedDate } : {}),
        },
        label: `${hide ? 'Veto Hide' : 'Restore'} Party: ${target.name}`,
      });

      showToast(
        hide
          ? lang === 'hi'
            ? `"${target.name}" को वीटो पावर से संचालन व मिलान शीट से छिपा दिया गया (डैशबोर्ड व बिलिंग वास्तविक डेटा दिखाते रहेंगे)।`
            : `"${target.name}" Veto Hidden from Operations & Reconciliation (Dashboard & Billing keep actual data).`
          : lang === 'hi'
          ? `"${target.name}" की दृश्यता बहाल कर दी गई।`
          : `"${target.name}" restored across all sections.`
      );
    },
    [activeRole, entries, lang, parties, queueOrSync, showError, showToast]
  );

  // Admin Veto Delete (bypasses Approvals queue — only invoked from Client Control Veto Delete)
  const handleDeleteEntry = useCallback(
    (entryId: string) => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return;
      }
      const target = entries.find((e) => e.id === entryId);
      if (!target) return;

      setEntries((prev) => prev.filter((e) => e.id !== entryId));
      queueOrSync({
        collection: 'entries',
        docId: entryId,
        operation: 'delete',
        payload: {},
        label: `Veto Delete Entry: ${target.challanNo}`,
      });
      showToast(
        lang === 'hi'
          ? `वीटो डिलीट: चालान ${target.challanNo} (${target.partyName}) तुरंत हटा दिया गया।`
          : `Veto Deleted: Entry ${target.challanNo} (${target.partyName}) removed immediately.`
      );
    },
    [activeRole, entries, lang, queueOrSync, showError, showToast]
  );

  // Normal Entry Delete Request (routes through Approvals queue)
  const handleRequestDeleteEntry = useCallback(
    (entryId: string, reason: string) => {
      const target = entries.find((e) => e.id === entryId);
      if (!target || target.deleteApprovalStatus === 'pending') return;

      const now = Date.now();
      const requesterId = authUser?.uid ?? `role-${activeRole}`;
      const requesterName =
        authUser?.displayName ||
        (activeRole === 'admin'
          ? 'Abhishek Sharma'
          : activeRole === 'approver'
          ? 'Suresh Desai'
          : activeRole === 'accountant'
          ? 'Meena Joshi'
          : 'Ramesh Patel');
      const cleanReason = (reason || 'Requested entry deletion').trim().slice(0, 240);

      setEntries((prev) =>
        prev.map((e) =>
          e.id === entryId
            ? {
                ...e,
                deleteApprovalStatus: 'pending',
                deleteRequestedBy: requesterId,
                deleteRequestedByName: requesterName,
                deleteReason: cleanReason,
                deleteRejectionReason: undefined,
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : e
        )
      );

      queueOrSync({
        collection: 'entries',
        docId: entryId,
        operation: 'update',
        payload: {
          deleteApprovalStatus: 'pending',
          deleteRequestedBy: requesterId,
          deleteRequestedByName: requesterName,
          deleteReason: cleanReason,
          deleteRejectionReason: '',
        },
        label: `Request Delete Entry: ${target.challanNo}`,
      });

      showToast(
        lang === 'hi'
          ? `चालान ${target.challanNo} का डिलीट अनुरोध स्वीकृति कतार में भेजा गया।`
          : `Delete request for ${target.challanNo} sent to Approvals queue.`
      );
    },
    [activeRole, authUser, entries, isOffline, lang, queueOrSync, showToast]
  );

  const handleApproveDeleteEntry = useCallback(
    (entryId: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'onlyApproverCanApprove'));
        return;
      }
      const target = entries.find((e) => e.id === entryId);
      if (!target || target.deleteApprovalStatus !== 'pending') return;

      setEntries((prev) => prev.filter((e) => e.id !== entryId));
      queueOrSync({
        collection: 'entries',
        docId: entryId,
        operation: 'delete',
        payload: {},
        label: `Approve Delete Entry: ${target.challanNo}`,
      });

      showToast(
        lang === 'hi'
          ? `डिलीट स्वीकृत: चालान ${target.challanNo} स्थायी रूप से हटा दिया गया।`
          : `Deletion approved — Entry ${target.challanNo} permanently removed.`
      );
    },
    [activeRole, entries, lang, queueOrSync, showError, showToast]
  );

  const handleRejectDeleteEntry = useCallback(
    (entryId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') return;
      const target = entries.find((e) => e.id === entryId);
      if (!target || target.deleteApprovalStatus !== 'pending') return;

      const now = Date.now();
      const cleanReason = (reason || 'Deletion rejected by approver').trim().slice(0, 240);

      setEntries((prev) =>
        prev.map((e) =>
          e.id === entryId
            ? {
                ...e,
                deleteApprovalStatus: 'rejected',
                deleteRejectionReason: cleanReason,
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : e
        )
      );

      queueOrSync({
        collection: 'entries',
        docId: entryId,
        operation: 'update',
        payload: {
          deleteApprovalStatus: 'rejected',
          deleteRejectionReason: cleanReason,
        },
        label: `Reject Delete Entry: ${target.challanNo}`,
      });

      showToast(
        lang === 'hi'
          ? `चालान ${target.challanNo} का डिलीट अनुरोध अस्वीकृत किया गया — एंट्री सुरक्षित है।`
          : `Deletion request rejected for ${target.challanNo} — entry kept intact.`
      );
    },
    [activeRole, entries, isOffline, lang, queueOrSync, showToast]
  );

  const handleSubmitVetoEntry = useCallback(
    (
      draft: Omit<
        YarnEntry,
        'id' | 'createdAtMs' | 'updatedAtMs' | 'status' | 'createdBy' | 'createdByName' | 'syncState' | 'approvedBy' | 'approvedByName'
      >
    ) => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return;
      }
      const now = Date.now();
      const id = `ent-veto-${now}`;
      const adminId = authUser?.uid ?? 'admin-abhishek';
      const adminName = authUser?.displayName || 'Abhishek Sharma (Admin Veto)';

      const newEntry: YarnEntry = {
        ...draft,
        id,
        unitId: draft.unitId || effectiveWriteUnitId,
        status: 'approved',
        isVetoEntry: true,
        vetoReason: draft.vetoReason || 'Admin (Approver) Veto Override',
        createdBy: adminId,
        createdByName: adminName,
        approvedBy: adminId,
        approvedByName: adminName,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setEntries((prev) => [newEntry, ...prev]);
      setParties((prev) =>
        prev.map((p) => (p.id === draft.partyId ? { ...p, lastActivityMs: now } : p))
      );

      queueOrSync({
        collection: 'entries',
        docId: id,
        operation: 'set',
        payload: {
          unitId: newEntry.unitId,
          entryType: newEntry.entryType,
          partyId: newEntry.partyId,
          partyName: newEntry.partyName,
          entryDate: newEntry.entryDate,
          challanNo: newEntry.challanNo,
          ...(newEntry.lotNo ? { lotNo: newEntry.lotNo } : {}),
          barcode: newEntry.barcode,
          materialType: newEntry.materialType,
          ...(newEntry.polyesterType ? { polyesterType: newEntry.polyesterType } : {}),
          ...(newEntry.combinedComposition ? { combinedComposition: newEntry.combinedComposition } : {}),
          productName: newEntry.productName,
          polyDenier: newEntry.polyDenier,
          polyPlies: newEntry.polyPlies,
          ...(newEntry.polyDenier2 !== undefined ? { polyDenier2: newEntry.polyDenier2 } : {}),
          ...(newEntry.polyPlies2 !== undefined ? { polyPlies2: newEntry.polyPlies2 } : {}),
          cottonCount: newEntry.cottonCount,
          cottonPlies: newEntry.cottonPlies,
          ...(newEntry.cottonCount2 !== undefined ? { cottonCount2: newEntry.cottonCount2 } : {}),
          ...(newEntry.cottonPlies2 !== undefined ? { cottonPlies2: newEntry.cottonPlies2 } : {}),
          twistContractionPct: newEntry.twistContractionPct,
          netWeightKg: newEntry.netWeightKg,
          polyWeightKg: newEntry.polyWeightKg,
          ...(newEntry.polyWeight2Kg !== undefined ? { polyWeight2Kg: newEntry.polyWeight2Kg } : {}),
          cottonWeightKg: newEntry.cottonWeightKg,
          ...(newEntry.cottonWeight2Kg !== undefined ? { cottonWeight2Kg: newEntry.cottonWeight2Kg } : {}),
          bagsCount: newEntry.bagsCount,
          ...(newEntry.packageUnit ? { packageUnit: newEntry.packageUnit } : {}),
          ratePerKg: newEntry.ratePerKg,
          status: 'approved',
          ...(newEntry.notes ? { notes: newEntry.notes } : {}),
          isVetoEntry: true,
          ...(newEntry.vetoReason ? { vetoReason: newEntry.vetoReason } : {}),
          createdBy: adminId,
          createdByName: adminName,
          approvedBy: adminId,
          approvedByName: adminName,
        },
        label: `VETO ${newEntry.entryType.toUpperCase()} ${newEntry.challanNo} (${newEntry.partyName})`,
      });

      showToast(
        lang === 'hi'
          ? `वीटो एंट्री ${newEntry.challanNo} सीधे स्वीकृत होकर दर्ज की गई।`
          : `Veto Entry ${newEntry.challanNo} posted and directly approved.`
      );
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, showError, showToast]
  );

  const handleSubmitEntry = useCallback(
    (
      draft: Omit<
        YarnEntry,
        'id' | 'createdAtMs' | 'updatedAtMs' | 'status' | 'createdBy' | 'createdByName' | 'syncState'
      >
    ) => {
      const now = Date.now();
      const id = `ent-${now}`;
      const creatorId = authUser?.uid ?? `role-${activeRole}`;
      const creatorName =
        authUser?.displayName ||
        (activeRole === 'admin'
          ? 'Abhishek Sharma'
          : activeRole === 'approver'
          ? 'Suresh Desai'
          : activeRole === 'accountant'
          ? 'Meena Joshi'
          : 'Ramesh Patel');

      const detectedDup =
        !draft.isDuplicate
          ? findDuplicateEntry(
              {
                partyId: draft.partyId,
                entryType: draft.entryType,
                entryDate: draft.entryDate,
                challanNo: draft.challanNo,
                barcode: draft.barcode,
                materialType: draft.materialType,
                polyDenier: draft.polyDenier,
                polyDenier2: draft.polyDenier2,
                cottonCount: draft.cottonCount,
                cottonCount2: draft.cottonCount2,
                netWeightKg: draft.netWeightKg,
              },
              entries
            )
          : null;

      const resolvedIsDuplicate = Boolean(draft.isDuplicate || detectedDup);
      const resolvedDuplicateOfId = draft.duplicateOfId ?? detectedDup?.matchedEntryId;
      const resolvedDuplicateRemark =
        draft.duplicateRemark ??
        (detectedDup ? (lang === 'hi' ? detectedDup.remarkHi : detectedDup.remarkEn) : undefined);

      const newEntry: YarnEntry = {
        ...draft,
        unitId: draft.unitId || effectiveWriteUnitId,
        ...(resolvedIsDuplicate
          ? {
              isDuplicate: true,
              duplicateOfId: resolvedDuplicateOfId,
              duplicateRemark: resolvedDuplicateRemark,
              duplicateConfirmed: false,
            }
          : {}),
        id,
        status: 'pending',
        createdBy: creatorId,
        createdByName: creatorName,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setEntries((prev) => [newEntry, ...prev]);
      // Bump party recency timestamp so it moves upward in dropdown list
      setParties((prev) =>
        prev.map((p) => (p.id === draft.partyId ? { ...p, lastActivityMs: now } : p))
      );

      queueOrSync({
        collection: 'entries',
        docId: id,
        operation: 'set',
        payload: {
          unitId: newEntry.unitId,
          entryType: newEntry.entryType,
          partyId: newEntry.partyId,
          partyName: newEntry.partyName,
          entryDate: newEntry.entryDate,
          challanNo: newEntry.challanNo,
          ...(newEntry.lotNo ? { lotNo: newEntry.lotNo } : {}),
          barcode: newEntry.barcode,
          materialType: newEntry.materialType,
          ...(newEntry.polyesterType ? { polyesterType: newEntry.polyesterType } : {}),
          ...(newEntry.combinedComposition ? { combinedComposition: newEntry.combinedComposition } : {}),
          productName: newEntry.productName,
          polyDenier: newEntry.polyDenier,
          polyPlies: newEntry.polyPlies,
          ...(newEntry.polyDenier2 !== undefined ? { polyDenier2: newEntry.polyDenier2 } : {}),
          ...(newEntry.polyPlies2 !== undefined ? { polyPlies2: newEntry.polyPlies2 } : {}),
          cottonCount: newEntry.cottonCount,
          cottonPlies: newEntry.cottonPlies,
          ...(newEntry.cottonCount2 !== undefined ? { cottonCount2: newEntry.cottonCount2 } : {}),
          ...(newEntry.cottonPlies2 !== undefined ? { cottonPlies2: newEntry.cottonPlies2 } : {}),
          twistContractionPct: newEntry.twistContractionPct,
          netWeightKg: newEntry.netWeightKg,
          polyWeightKg: newEntry.polyWeightKg,
          ...(newEntry.polyWeight2Kg !== undefined ? { polyWeight2Kg: newEntry.polyWeight2Kg } : {}),
          cottonWeightKg: newEntry.cottonWeightKg,
          ...(newEntry.cottonWeight2Kg !== undefined ? { cottonWeight2Kg: newEntry.cottonWeight2Kg } : {}),
          bagsCount: newEntry.bagsCount,
          ...(newEntry.packageUnit ? { packageUnit: newEntry.packageUnit } : {}),
          ratePerKg: newEntry.ratePerKg,
          status: 'pending',
          ...(newEntry.notes ? { notes: newEntry.notes } : {}),
          ...(newEntry.isDuplicate ? { isDuplicate: true } : {}),
          ...(newEntry.duplicateOfId ? { duplicateOfId: newEntry.duplicateOfId } : {}),
          ...(newEntry.duplicateRemark ? { duplicateRemark: newEntry.duplicateRemark } : {}),
          ...(newEntry.isDuplicate ? { duplicateConfirmed: false } : {}),
          createdBy: creatorId,
          createdByName: creatorName,
        },
        label: `${newEntry.entryType.toUpperCase()} ${newEntry.challanNo} (${newEntry.partyName})`,
      });

      if (isOffline) {
        showToast(
          lang === 'hi'
            ? 'ऑफलाइन सेव किया गया — इंटरनेट आने पर स्वतः सिंक होगा।'
            : 'Saved offline & queued for cloud sync.'
        );
      }
    },
    [activeRole, authUser, effectiveWriteUnitId, entries, isOffline, lang, queueOrSync, showToast]
  );

  const handleApproveEntry = useCallback(
    (entryId: string, duplicateConfirmed = false) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(
          t(lang, 'errorPopupTitle'),
          t(lang, 'onlyApproverCanApprove')
        );
        return;
      }
      const target = entries.find((e) => e.id === entryId);
      if (!target) return;
      const liveMatch = findDuplicateEntry(
        {
          partyId: target.partyId,
          entryType: target.entryType,
          entryDate: target.entryDate,
          challanNo: target.challanNo,
          barcode: target.barcode,
          materialType: target.materialType,
          polyDenier: target.polyDenier,
          polyDenier2: target.polyDenier2,
          cottonCount: target.cottonCount,
          cottonCount2: target.cottonCount2,
          netWeightKg: target.netWeightKg,
        },
        entries,
        target.id
      );
      const isDup = Boolean(target.isDuplicate || liveMatch);
      const resolvedDupRemark =
        target.duplicateRemark ||
        (liveMatch ? (lang === 'hi' ? liveMatch.remarkHi : liveMatch.remarkEn) : undefined);

      if (isDup && !duplicateConfirmed) {
        showError(
          t(lang, 'duplicateDetectedTitle'),
          lang === 'hi'
            ? 'यह डुप्लीकेट एंट्री है। कृपया पहले पुष्टि चेकबॉक्स चुनें और फिर स्वीकृत करें।'
            : 'This entry is flagged as a duplicate. Please tick the confirmation checkbox before approving.'
        );
        return;
      }

      if (target.entryType === 'dispatch') {
        if (target.materialType !== 'combined') {
          showError(
            t(lang, 'errorPopupTitle'),
            lang === 'hi'
              ? 'डिस्पैच केवल कम्बाइंड यार्न के लिए ही स्वीकृत किया जा सकता है।'
              : 'Dispatch entries can only be approved for Combined Yarn.'
          );
          return;
        }
        const party = parties.find((p) => p.id === target.partyId);
        if (party) {
          const stockCheck = validateDispatchAgainstInward(party, entries, target.netWeightKg, {
            excludeEntryId: target.id,
            includePendingDispatches: false,
            polyDenier: target.polyDenier,
            polyWeightKg: target.polyWeightKg,
            polyDenier2: target.polyDenier2,
            polyWeight2Kg: target.polyWeight2Kg,
            cottonCount: target.cottonCount,
            cottonWeightKg: target.cottonWeightKg,
            cottonCount2: target.cottonCount2,
            cottonWeight2Kg: target.cottonWeight2Kg,
          });
          if (!stockCheck.allowed) {
            showError(
              t(lang, 'dispatchExceedsInwardTitle'),
              lang === 'hi' ? stockCheck.messageHi : stockCheck.messageEn
            );
            return;
          }
        }
      }

      const now = Date.now();
      const approverId = authUser?.uid ?? 'admin-abhishek';
      const approverName = authUser?.displayName || 'Abhishek Sharma (Approver)';

      setEntries((prev) =>
        prev.map((e) =>
          e.id === entryId
            ? {
                ...e,
                status: 'approved',
                approvedBy: approverId,
                approvedByName: approverName,
                ...(isDup
                  ? {
                      isDuplicate: true,
                      duplicateConfirmed: true,
                      ...(resolvedDupRemark ? { duplicateRemark: resolvedDupRemark } : {}),
                      ...(liveMatch && !e.duplicateOfId ? { duplicateOfId: liveMatch.matchedEntryId } : {}),
                    }
                  : {}),
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : e
        )
      );

      queueOrSync({
        collection: 'entries',
        docId: entryId,
        operation: 'update',
        payload: {
          status: 'approved',
          approvedBy: approverId,
          approvedByName: approverName,
          ...(isDup ? { duplicateConfirmed: true } : {}),
        },
        label: `Approve entry ${entryId}`,
      });
      showToast(
        lang === 'hi'
          ? 'एंट्री स्वीकृत हुई और स्टॉक/मिलान शीट में जुड़ गई।'
          : 'Entry approved — Reconciliation & Stock updated.'
      );
    },
    [activeRole, authUser, entries, isOffline, lang, parties, queueOrSync, showError, showToast]
  );

  const handleRejectEntry = useCallback(
    (entryId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') return;
      const now = Date.now();
      const approverId = authUser?.uid ?? 'admin-abhishek';
      const approverName = authUser?.displayName || 'Abhishek Sharma (Approver)';

      setEntries((prev) =>
        prev.map((e) =>
          e.id === entryId
            ? {
                ...e,
                status: 'rejected',
                rejectionReason: reason,
                approvedBy: approverId,
                approvedByName: approverName,
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : e
        )
      );

      queueOrSync({
        collection: 'entries',
        docId: entryId,
        operation: 'update',
        payload: {
          status: 'rejected',
          rejectionReason: reason,
          approvedBy: approverId,
          approvedByName: approverName,
        },
        label: `Reject entry ${entryId}`,
      });
    },
    [activeRole, authUser, isOffline, queueOrSync]
  );

  const handleSaveConsolidatedMonthlyBill = useCallback(
    (params: {
      billingMonth: string;
      partyId: string;
      billedByPartyName?: string;
      selectedDispatchIds: string[];
      qualityRates: Record<string, number>;
    }): { ok: boolean; billNo?: string; mode?: 'created' | 'consolidated'; error?: string } => {
      const { billingMonth, partyId, billedByPartyName, selectedDispatchIds, qualityRates } = params;
      const party = parties.find((p) => p.id === partyId);
      if (!party) {
        return { ok: false, error: 'Selected party not found.' };
      }

      // Billing is unaffected by Veto Hide — always pull from actual approved unbilled dispatches
      // Multiple bills per party per month are allowed (each bill links its selected unbilled challans).
      const unbilledForParty = getUnbilledDispatchChallans(unitEntries, unitBills, billingMonth, partyId);
      const selectedIdSet = new Set(selectedDispatchIds);
      const selectedChallans = unbilledForParty.filter((ch) => selectedIdSet.has(ch.entryId));

      if (selectedChallans.length === 0) {
        return {
          ok: false,
          error:
            lang === 'hi'
              ? 'कृपया कम से कम एक अनबिल्ड डिस्पैच चालान चुनें।'
              : 'Please link at least one unbilled approved dispatch challan.',
        };
      }

      const consolidated = buildSinglePartyConsolidatedBill({
        party,
        billedByPartyName,
        billingMonth,
        selectedChallans,
        qualityRates,
        issueDate: TODAY_ISO,
      });

      if (
        consolidated.lineItems.length === 0 ||
        consolidated.lineItems.some((item) => item.ratePerKg <= 0)
      ) {
        return {
          ok: false,
          error:
            lang === 'hi'
              ? 'कृपया सभी चयनित क्वालिटी के लिए मैनुअल दर (₹/kg) दर्ज करें।'
              : 'Please enter a manual rate (₹/kg) greater than 0 for every selected quality.',
        };
      }

      const billNo = generateNextMonthlyBillNo(bills, billingMonth);
      const id = `bill-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      const newBill: MonthlyBill = {
        id,
        unitId: effectiveWriteUnitId,
        billNo,
        partyId: consolidated.partyId,
        partyName: consolidated.partyName,
        billedByPartyName: consolidated.billedByPartyName,
        billingMonth: consolidated.billingMonth,
        linkedDispatchIds: consolidated.linkedDispatchIds,
        linkedChallanNos: consolidated.linkedChallanNos,
        totalDispatchKg: consolidated.totalDispatchKg,
        subtotalInr: consolidated.subtotalInr,
        gstPct: FIXED_BILLING_GST_PCT,
        totalAmountInr: consolidated.totalAmountInr,
        paidAmountInr: 0,
        issueDate: consolidated.issueDate,
        dueDate: consolidated.dueDate,
        paymentStatus: 'pending',
        paymentApprovalStatus: 'none',
        lineItems: consolidated.lineItems,
        createdBy: authUser?.uid ?? 'local-admin',
        syncState: isOffline ? 'queued' : 'synced',
      };

      setBills((prev) => [newBill, ...prev]);
      queueOrSync({
        collection: 'bills',
        docId: id,
        operation: 'set',
        payload: {
          unitId: newBill.unitId,
          billNo: newBill.billNo,
          partyId: newBill.partyId,
          partyName: newBill.partyName,
          billedByPartyName: newBill.billedByPartyName,
          billingMonth: newBill.billingMonth,
          linkedDispatchIds: newBill.linkedDispatchIds,
          linkedChallanNos: newBill.linkedChallanNos,
          totalDispatchKg: newBill.totalDispatchKg,
          subtotalInr: newBill.subtotalInr,
          gstPct: newBill.gstPct,
          totalAmountInr: newBill.totalAmountInr,
          paidAmountInr: newBill.paidAmountInr,
          issueDate: newBill.issueDate,
          dueDate: newBill.dueDate,
          paymentStatus: newBill.paymentStatus,
          paymentApprovalStatus: newBill.paymentApprovalStatus,
          lineItems: newBill.lineItems,
          createdBy: newBill.createdBy,
        },
        label: `Generate Bill ${billNo} (${party.name})`,
      });
      showToast(
        lang === 'hi'
          ? `${party.name} के लिए बिल ${billNo} (${consolidated.billedByPartyName}) तैयार किया गया।`
          : `Generated bill ${billNo} for ${party.name} (Billed by ${consolidated.billedByPartyName}).`
      );
      return { ok: true, billNo, mode: 'created' };
    },
    [authUser, bills, effectiveWriteUnitId, isOffline, lang, parties, queueOrSync, showToast, unitBills, unitEntries]
  );

  const handleUpdateBillRates = useCallback(
    (billId: string, updatedLineItems: BillQualityLineItem[], billedByPartyName?: string) => {
      const target = bills.find((b) => b.id === billId);
      if (!target || target.paymentStatus === 'paid') return;

      const resolvedBilledBy =
        billedByPartyName !== undefined
          ? resolveBilledByPartyName(billedByPartyName)
          : resolveBilledByPartyName(target.billedByPartyName);

      const normalizedItems: BillQualityLineItem[] = updatedLineItems.slice(0, 25).map((item) => {
        const dispatchKg = round2(Math.max(0, item.dispatchKg));
        const ratePerKg = round2(Math.max(0, item.ratePerKg));
        return {
          qualityName: item.qualityName.trim() || 'Combined Yarn',
          dispatchKg,
          ratePerKg,
          amountInr: round2(dispatchKg * ratePerKg),
          ...(item.challanNos ? { challanNos: item.challanNos } : {}),
        };
      });
      const totals = calculateMonthlyBillTotals(normalizedItems);

      setBills((prev) =>
        prev.map((b) =>
          b.id === billId
            ? {
                ...b,
                billedByPartyName: resolvedBilledBy,
                lineItems: normalizedItems,
                totalDispatchKg: totals.totalDispatchKg,
                subtotalInr: totals.subtotalInr,
                gstPct: FIXED_BILLING_GST_PCT,
                totalAmountInr: totals.totalAmountInr,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : b
        )
      );

      queueOrSync({
        collection: 'bills',
        docId: billId,
        operation: 'update',
        payload: {
          billedByPartyName: resolvedBilledBy,
          lineItems: normalizedItems,
          totalDispatchKg: totals.totalDispatchKg,
          subtotalInr: totals.subtotalInr,
          gstPct: FIXED_BILLING_GST_PCT,
          totalAmountInr: totals.totalAmountInr,
        },
        label: `Update quality rates for ${target.billNo}`,
      });

      showToast(
        lang === 'hi'
          ? `${target.billNo} की क्वालिटी दरें और 5% फिक्स GST अपडेट किया गया।`
          : `Updated quality rates & fixed 5% GST for ${target.billNo}.`
      );
    },
    [bills, isOffline, lang, queueOrSync, showToast]
  );

  // Step 1 of Paid Check Approval: Request Paid Check (requires Admin/Approver sign-off before bill becomes PAID)
  const handleRequestBillPaidApproval = useCallback(
    (billId: string, paymentNote = '') => {
      const target = bills.find((b) => b.id === billId);
      if (!target || target.paymentStatus === 'paid') return;
      if (activeRole !== 'admin' && activeRole !== 'accountant') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'केवल अकाउंटेंट या एडमिन भुगतान जाँच (Paid Check) का अनुरोध कर सकते हैं।'
            : 'Only Accountant or Admin can submit a Paid Check approval request.'
        );
        return;
      }

      const requesterId = authUser?.uid ?? `local-${activeRole}`;
      const requesterName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma (Admin)' : 'Meena Joshi (Accountant)');
      const trimmedNote = paymentNote.trim().slice(0, 240);

      setBills((prev) =>
        prev.map((b) =>
          b.id === billId
            ? {
                ...b,
                paymentApprovalStatus: 'pending',
                paidRequestedAmountInr: b.totalAmountInr,
                paidRequestedBy: requesterId,
                paidRequestedByName: requesterName,
                paymentNote: trimmedNote || undefined,
                paymentRejectionReason: undefined,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : b
        )
      );

      queueOrSync({
        collection: 'bills',
        docId: billId,
        operation: 'update',
        payload: {
          paymentApprovalStatus: 'pending',
          paidRequestedAmountInr: target.totalAmountInr,
          paidRequestedBy: requesterId,
          paidRequestedByName: requesterName,
          paymentNote: trimmedNote,
          paymentRejectionReason: '',
        },
        label: `Request Paid approval for ${target.billNo}`,
      });

      showToast(
        lang === 'hi'
          ? `${target.billNo} के भुगतान (Paid Check) को स्वीकृति के लिए भेजा गया है।`
          : `Paid Check submitted for ${target.billNo} — awaiting Admin/Approver approval.`
      );
    },
    [activeRole, authUser, bills, isOffline, lang, queueOrSync, showError, showToast]
  );

  // Step 2 of Paid Check Approval: Admin or Approver approves Paid Check -> marks bill PAID
  const handleApproveBillPaid = useCallback(
    (billId: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'केवल एडमिन या स्वीकृतकर्ता ही Paid Check स्वीकृत कर सकते हैं।'
            : 'Only Admin or Approver can approve a Paid Check.'
        );
        return;
      }
      const target = bills.find((b) => b.id === billId);
      if (!target || target.paymentStatus === 'paid' || target.paymentApprovalStatus !== 'pending') return;

      const approverId = authUser?.uid ?? `local-${activeRole}`;
      const approverName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma (Admin)' : 'Suresh Desai (Approver)');
      const approvedPaidAmount = target.totalAmountInr;

      setBills((prev) =>
        prev.map((b) =>
          b.id === billId
            ? {
                ...b,
                paidAmountInr: approvedPaidAmount,
                paymentStatus: 'paid',
                paymentApprovalStatus: 'approved',
                paidApprovedBy: approverId,
                paidApprovedByName: approverName,
                paymentRejectionReason: undefined,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : b
        )
      );

      queueOrSync({
        collection: 'bills',
        docId: billId,
        operation: 'update',
        payload: {
          paidAmountInr: approvedPaidAmount,
          paymentStatus: 'paid',
          paymentApprovalStatus: 'approved',
          paidApprovedBy: approverId,
          paidApprovedByName: approverName,
          paymentRejectionReason: '',
        },
        label: `Approve Paid check for ${target.billNo}`,
      });

      showToast(
        lang === 'hi'
          ? `${target.billNo} का भुगतान स्वीकृत होकर PAID हो गया।`
          : `Paid Check approved for ${target.billNo} — marked as PAID.`
      );
    },
    [activeRole, authUser, bills, isOffline, lang, queueOrSync, showError, showToast]
  );

  // Step 2b of Paid Check Approval: Admin or Approver rejects Paid Check -> bill remains unpaid
  const handleRejectBillPaid = useCallback(
    (billId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') return;
      const target = bills.find((b) => b.id === billId);
      if (!target || target.paymentStatus === 'paid' || target.paymentApprovalStatus !== 'pending') return;

      const approverId = authUser?.uid ?? `local-${activeRole}`;
      const approverName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma (Admin)' : 'Suresh Desai (Approver)');
      const cleanReason = (reason || 'Payment not verified').trim().slice(0, 240);

      setBills((prev) =>
        prev.map((b) =>
          b.id === billId
            ? {
                ...b,
                paymentApprovalStatus: 'rejected',
                paidApprovedBy: approverId,
                paidApprovedByName: approverName,
                paymentRejectionReason: cleanReason,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : b
        )
      );

      queueOrSync({
        collection: 'bills',
        docId: billId,
        operation: 'update',
        payload: {
          paidAmountInr: target.paidAmountInr,
          paymentStatus: target.paymentStatus,
          paymentApprovalStatus: 'rejected',
          paidApprovedBy: approverId,
          paidApprovedByName: approverName,
          paymentRejectionReason: cleanReason,
        },
        label: `Reject Paid check for ${target.billNo}`,
      });

      showToast(
        lang === 'hi'
          ? `${target.billNo} की भुगतान जाँच अस्वीकृत की गई।`
          : `Paid Check rejected for ${target.billNo}.`
      );
    },
    [activeRole, authUser, bills, isOffline, lang, queueOrSync, showToast]
  );

  // Admin Veto Billing: Create direct bill (bypasses dispatch-link lock, 1-bill/month lock, and Paid Check approval)
  const handleCreateVetoBill = useCallback(
    (params: {
      billNo: string;
      partyId: string;
      billedByPartyName?: string;
      billingMonth: string;
      issueDate: string;
      dueDate: string;
      lineItems: VetoBillLineInput[];
      initialPaymentStatus: MonthlyBill['paymentStatus'];
      initialPaidAmountInr?: number;
      paymentNote?: string;
      vetoReason: string;
    }): { ok: boolean; billNo?: string; error?: string } => {
      if (activeRole !== 'admin') {
        return {
          ok: false,
          error:
            lang === 'hi'
              ? 'केवल एडमिन (स्वीकृतकर्ता) वीटो बिल जारी कर सकते हैं।'
              : 'Only Admin (Approver) can issue Veto bills.',
        };
      }
      const party = parties.find((p) => p.id === params.partyId);
      if (!party) {
        return { ok: false, error: 'Selected party not found.' };
      }

      const cleanBillNo = params.billNo.trim();
      if (bills.some((b) => b.billNo.toLowerCase() === cleanBillNo.toLowerCase())) {
        return {
          ok: false,
          error:
            lang === 'hi'
              ? `बिल नंबर ${cleanBillNo} पहले से मौजूद है। कृपया अलग बिल नंबर दर्ज करें।`
              : `Bill No. ${cleanBillNo} already exists. Please use a unique bill number.`,
        };
      }

      const adminUid = authUser?.uid ?? 'local-admin';
      const adminName = authUser?.displayName || 'Abhishek Sharma (Admin Veto)';
      const draft = buildVetoBillDraft({
        billNo: cleanBillNo,
        party,
        billedByPartyName: params.billedByPartyName,
        billingMonth: params.billingMonth,
        issueDate: params.issueDate,
        dueDate: params.dueDate,
        lineItems: params.lineItems,
        initialPaymentStatus: params.initialPaymentStatus,
        initialPaidAmountInr: params.initialPaidAmountInr,
        paymentNote: params.paymentNote,
        vetoReason: params.vetoReason,
        createdBy: adminUid,
        approvedByName: adminName,
      });

      if (!draft.lineItems || draft.lineItems.length === 0 || draft.totalAmountInr <= 0) {
        return {
          ok: false,
          error:
            lang === 'hi'
              ? 'कृपया कम से कम एक मान्य क्वालिटी लाइन (वजन और दर > 0) दर्ज करें।'
              : 'Enter at least one valid quality line with weight and rate > 0.',
        };
      }

      const id = `bill-veto-${Date.now()}-${bills.length + 1}`;
      const newBill: MonthlyBill = {
        id,
        unitId: effectiveWriteUnitId,
        ...draft,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setBills((prev) => [newBill, ...prev]);
      queueOrSync({
        collection: 'bills',
        docId: id,
        operation: 'set',
        payload: { unitId: effectiveWriteUnitId, ...draft },
        label: `Admin Veto Bill ${newBill.billNo} (${party.name})`,
      });
      showToast(
        lang === 'hi'
          ? `वीटो बिल ${newBill.billNo} (${party.name}) सीधे जारी किया गया।`
          : `Admin Veto Bill ${newBill.billNo} issued directly for ${party.name}.`
      );
      return { ok: true, billNo: newBill.billNo };
    },
    [activeRole, authUser, bills, effectiveWriteUnitId, isOffline, lang, parties, queueOrSync, showToast]
  );

  // Admin Veto Billing: Edit any bill (bypasses Paid lock, enforces fixed 5% GST)
  const handleVetoEditBill = useCallback(
    (
      billId: string,
      params: {
        billedByPartyName?: string;
        lineItems: VetoBillLineInput[];
        issueDate: string;
        dueDate: string;
        vetoReason: string;
      }
    ) => {
      if (activeRole !== 'admin') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'केवल एडमिन (स्वीकृतकर्ता) वीटो बिल संशोधन कर सकते हैं।'
            : 'Only Admin (Approver) can perform Veto bill edits.'
        );
        return;
      }
      const target = bills.find((b) => b.id === billId);
      if (!target) return;

      const updated = applyVetoBillEdit(target, params);
      if (!updated.lineItems || updated.lineItems.length === 0) return;

      setBills((prev) =>
        prev.map((b) => (b.id === billId ? { ...updated, syncState: isOffline ? 'queued' : 'synced' } : b))
      );

      queueOrSync({
        collection: 'bills',
        docId: billId,
        operation: 'update',
        payload: {
          billedByPartyName: resolveBilledByPartyName(updated.billedByPartyName),
          lineItems: updated.lineItems,
          totalDispatchKg: updated.totalDispatchKg,
          subtotalInr: updated.subtotalInr,
          gstPct: FIXED_BILLING_GST_PCT,
          totalAmountInr: updated.totalAmountInr,
          paidAmountInr: updated.paidAmountInr,
          paymentStatus: updated.paymentStatus,
          issueDate: updated.issueDate,
          dueDate: updated.dueDate,
          isVetoBill: true,
          vetoReason: updated.vetoReason ?? 'Admin Veto Bill Revision',
        },
        label: `Admin Veto Edit Bill ${target.billNo}`,
      });

      showToast(
        lang === 'hi'
          ? `एडमिन वीटो द्वारा बिल ${target.billNo} संशोधित किया गया।`
          : `Bill ${target.billNo} revised under Admin Veto authority.`
      );
    },
    [activeRole, bills, isOffline, lang, queueOrSync, showError, showToast]
  );

  // Admin Veto Billing: Direct Payment Override (Mark Paid / Set Partial / Reopen Pending — bypasses Paid Check approval)
  const handleVetoOverrideBillPayment = useCallback(
    (
      billId: string,
      params: {
        action: VetoBillPaymentAction;
        partialAmountInr?: number;
        paymentNote?: string;
        vetoReason: string;
      }
    ) => {
      if (activeRole !== 'admin') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'केवल एडमिन (स्वीकृतकर्ता) वीटो भुगतान ओवरराइड कर सकते हैं।'
            : 'Only Admin (Approver) can override bill payment under Veto authority.'
        );
        return;
      }
      const target = bills.find((b) => b.id === billId);
      if (!target) return;

      const adminUid = authUser?.uid ?? 'local-admin';
      const adminName = authUser?.displayName || 'Abhishek Sharma (Admin Veto)';
      const updated = applyVetoBillPaymentOverride(target, {
        ...params,
        adminUid,
        adminName,
      });

      setBills((prev) =>
        prev.map((b) => (b.id === billId ? { ...updated, syncState: isOffline ? 'queued' : 'synced' } : b))
      );

      queueOrSync({
        collection: 'bills',
        docId: billId,
        operation: 'update',
        payload: {
          paidAmountInr: updated.paidAmountInr,
          paymentStatus: updated.paymentStatus,
          paymentApprovalStatus: updated.paymentApprovalStatus ?? 'none',
          paidApprovedBy: updated.paidApprovedBy ?? adminUid,
          paidApprovedByName: updated.paidApprovedByName ?? adminName,
          paymentNote: updated.paymentNote ?? '',
          paymentRejectionReason: '',
          isVetoBill: true,
          vetoReason: updated.vetoReason ?? 'Admin Veto Payment Override',
        },
        label: `Admin Veto Payment (${updated.paymentStatus}) for ${target.billNo}`,
      });

      showToast(
        lang === 'hi'
          ? `वीटो ओवरराइड: ${target.billNo} अब ${updated.paymentStatus.toUpperCase()} है।`
          : `Veto Payment applied: ${target.billNo} is now ${updated.paymentStatus.toUpperCase()}.`
      );
    },
    [activeRole, authUser, bills, isOffline, lang, queueOrSync, showError, showToast]
  );

  // Admin Veto Billing: Permanently Delete any Bill (bypasses approval)
  const handleVetoDeleteBill = useCallback(
    (billId: string) => {
      if (activeRole !== 'admin') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'केवल एडमिन (स्वीकृतकर्ता) वीटो द्वारा बिल हटा सकते हैं।'
            : 'Only Admin (Approver) can Veto Delete bills.'
        );
        return;
      }
      const target = bills.find((b) => b.id === billId);
      if (!target) return;

      setBills((prev) => prev.filter((b) => b.id !== billId));
      queueOrSync({
        collection: 'bills',
        docId: billId,
        operation: 'delete',
        payload: {},
        label: `Admin Veto Delete Bill ${target.billNo}`,
      });

      showToast(
        lang === 'hi'
          ? `एडमिन वीटो द्वारा बिल ${target.billNo} स्थायी रूप से हटा दिया गया।`
          : `Bill ${target.billNo} permanently deleted via Admin Veto.`
      );
    },
    [activeRole, bills, lang, queueOrSync, showError, showToast]
  );

  const handleAddExpenditure = useCallback(
    (draft: NewExpenditureDraft, isVeto = false): boolean => {
      if (activeRole !== 'admin' && activeRole !== 'accountant') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'expenditureReadOnlyNotice'));
        return false;
      }

      const effectiveVeto = Boolean(isVeto && activeRole === 'admin');
      const now = Date.now();
      const id = effectiveVeto ? `exp-veto-${now}` : `exp-${now}`;
      const creatorId = authUser?.uid ?? (activeRole === 'admin' ? 'admin-abhishek' : 'acc-meena');
      const creatorName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma' : 'Meena Joshi');
      const amountInr = round2(draft.amountInr);
      const expenseMonth = draft.expenseDate.slice(0, 7);

      const cleanedOwner = draft.expenseOwner
        ? draft.expenseOwner.replace(/\s+/g, ' ').trim().slice(0, 100)
        : '';

      const newExp: Expenditure = {
        id,
        unitId: effectiveWriteUnitId,
        expenseDate: draft.expenseDate,
        expenseMonth,
        costType: draft.costType,
        category: draft.category.trim().slice(0, 80),
        ...(cleanedOwner ? { expenseOwner: cleanedOwner } : {}),
        description: draft.description.trim().slice(0, 160),
        ...(draft.vendorName ? { vendorName: draft.vendorName.trim().slice(0, 100) } : {}),
        ...(draft.voucherNo ? { voucherNo: draft.voucherNo.trim().slice(0, 40) } : {}),
        amountInr,
        paymentMode: draft.paymentMode,
        ...(draft.notes ? { notes: draft.notes.trim().slice(0, 240) } : {}),
        status: effectiveVeto ? 'approved' : 'pending',
        ...(effectiveVeto
          ? {
              isVetoEntry: true,
              vetoReason: 'Admin Veto Override',
              approvedBy: creatorId,
              approvedByName: `${creatorName.slice(0, 85)} (Admin Veto)`,
            }
          : {}),
        deleteApprovalStatus: 'none',
        createdBy: creatorId,
        createdByName: creatorName.slice(0, 100),
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setExpenditures((prev) => [newExp, ...prev]);
      queueOrSync({
        collection: 'expenditures',
        docId: id,
        operation: 'set',
        payload: {
          unitId: newExp.unitId,
          expenseDate: newExp.expenseDate,
          expenseMonth: newExp.expenseMonth,
          costType: newExp.costType,
          category: newExp.category,
          ...(newExp.expenseOwner ? { expenseOwner: newExp.expenseOwner } : {}),
          description: newExp.description,
          ...(newExp.vendorName ? { vendorName: newExp.vendorName } : {}),
          ...(newExp.voucherNo ? { voucherNo: newExp.voucherNo } : {}),
          amountInr: newExp.amountInr,
          paymentMode: newExp.paymentMode,
          ...(newExp.notes ? { notes: newExp.notes } : {}),
          status: newExp.status,
          ...(effectiveVeto
            ? {
                isVetoEntry: true,
                vetoReason: 'Admin Veto Override',
                approvedBy: newExp.approvedBy,
                approvedByName: newExp.approvedByName,
              }
            : {}),
          deleteApprovalStatus: 'none',
          createdBy: newExp.createdBy,
          createdByName: newExp.createdByName,
        },
        label: `${effectiveVeto ? 'VETO ' : ''}${newExp.costType === 'overhead' ? 'Overhead' : 'Fixed'} Cost: ${newExp.category}`,
      });

      showToast(
        effectiveVeto
          ? lang === 'hi'
            ? `वीटो व्यय "${newExp.category}" सीधे स्वीकृत होकर कुल व्यय में जुड़ गया।`
            : `Veto Expenditure "${newExp.category}" posted and directly approved.`
          : lang === 'hi'
          ? `व्यय "${newExp.category}" स्वीकृति कतार में भेजा गया — स्वीकृति के बाद कुल व्यय में जुड़ेगा।`
          : `Expenditure "${newExp.category}" submitted to Approvals — totals update once approved.`
      );
      return true;
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, showError, showToast]
  );

  const handleApproveExpenditure = useCallback(
    (expenditureId: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'onlyApproverCanApprove'));
        return;
      }
      const target = expenditures.find((ex) => ex.id === expenditureId);
      if (!target || target.status !== 'pending') return;

      const now = Date.now();
      const approverId = authUser?.uid ?? `local-${activeRole}`;
      const approverName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma (Admin)' : 'Suresh Desai (Approver)');

      setExpenditures((prev) =>
        prev.map((ex) =>
          ex.id === expenditureId
            ? {
                ...ex,
                status: 'approved',
                approvedBy: approverId,
                approvedByName: approverName,
                rejectionReason: undefined,
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : ex
        )
      );

      queueOrSync({
        collection: 'expenditures',
        docId: expenditureId,
        operation: 'update',
        payload: {
          status: 'approved',
          approvedBy: approverId,
          approvedByName: approverName,
          rejectionReason: '',
        },
        label: `Approve Expenditure: ${target.category}`,
      });

      showToast(
        lang === 'hi'
          ? `व्यय "${target.category}" स्वीकृत हुआ और कुल लागत में जुड़ गया।`
          : `Expenditure "${target.category}" approved — totals updated.`
      );
    },
    [activeRole, authUser, expenditures, isOffline, lang, queueOrSync, showError, showToast]
  );

  const handleRejectExpenditure = useCallback(
    (expenditureId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') return;
      const target = expenditures.find((ex) => ex.id === expenditureId);
      if (!target || target.status !== 'pending') return;

      const now = Date.now();
      const approverId = authUser?.uid ?? `local-${activeRole}`;
      const approverName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma (Admin)' : 'Suresh Desai (Approver)');
      const cleanReason = (reason || 'Rejected by approver').trim().slice(0, 240);

      setExpenditures((prev) =>
        prev.map((ex) =>
          ex.id === expenditureId
            ? {
                ...ex,
                status: 'rejected',
                approvedBy: approverId,
                approvedByName: approverName,
                rejectionReason: cleanReason,
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : ex
        )
      );

      queueOrSync({
        collection: 'expenditures',
        docId: expenditureId,
        operation: 'update',
        payload: {
          status: 'rejected',
          approvedBy: approverId,
          approvedByName: approverName,
          rejectionReason: cleanReason,
        },
        label: `Reject Expenditure: ${target.category}`,
      });

      showToast(
        lang === 'hi'
          ? `व्यय "${target.category}" अस्वीकृत किया गया।`
          : `Expenditure "${target.category}" rejected.`
      );
    },
    [activeRole, authUser, expenditures, isOffline, lang, queueOrSync, showToast]
  );

  const handleRequestDeleteExpenditure = useCallback(
    (expenditureId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'accountant') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'expenditureReadOnlyNotice'));
        return;
      }
      const target = expenditures.find((ex) => ex.id === expenditureId);
      if (!target || target.deleteApprovalStatus === 'pending') return;

      const now = Date.now();
      const requesterId = authUser?.uid ?? (activeRole === 'admin' ? 'admin-abhishek' : 'acc-meena');
      const requesterName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma' : 'Meena Joshi');
      const cleanReason = (reason || 'Requested expenditure deletion').trim().slice(0, 240);

      setExpenditures((prev) =>
        prev.map((ex) =>
          ex.id === expenditureId
            ? {
                ...ex,
                deleteApprovalStatus: 'pending',
                deleteRequestedBy: requesterId,
                deleteRequestedByName: requesterName,
                deleteReason: cleanReason,
                deleteRejectionReason: undefined,
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : ex
        )
      );

      queueOrSync({
        collection: 'expenditures',
        docId: expenditureId,
        operation: 'update',
        payload: {
          deleteApprovalStatus: 'pending',
          deleteRequestedBy: requesterId,
          deleteRequestedByName: requesterName,
          deleteReason: cleanReason,
          deleteRejectionReason: '',
        },
        label: `Request Delete Expenditure: ${target.category}`,
      });

      showToast(
        lang === 'hi'
          ? `व्यय "${target.category}" का डिलीट अनुरोध स्वीकृति कतार में भेजा गया।`
          : `Delete request for "${target.category}" sent to Approvals queue.`
      );
    },
    [activeRole, authUser, expenditures, isOffline, lang, queueOrSync, showError, showToast]
  );

  const handleApproveDeleteExpenditure = useCallback(
    (expenditureId: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'onlyApproverCanApprove'));
        return;
      }
      const target = expenditures.find((ex) => ex.id === expenditureId);
      if (!target || target.deleteApprovalStatus !== 'pending') return;

      setExpenditures((prev) => prev.filter((ex) => ex.id !== expenditureId));
      queueOrSync({
        collection: 'expenditures',
        docId: expenditureId,
        operation: 'delete',
        payload: {},
        label: `Approve Delete Expenditure: ${target.category}`,
      });

      showToast(
        lang === 'hi'
          ? `व्यय डिलीट स्वीकृत: "${target.category}" हटा दिया गया।`
          : `Expenditure deletion approved — "${target.category}" removed.`
      );
    },
    [activeRole, expenditures, lang, queueOrSync, showError, showToast]
  );

  const handleRejectDeleteExpenditure = useCallback(
    (expenditureId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') return;
      const target = expenditures.find((ex) => ex.id === expenditureId);
      if (!target || target.deleteApprovalStatus !== 'pending') return;

      const now = Date.now();
      const cleanReason = (reason || 'Deletion rejected by approver').trim().slice(0, 240);

      setExpenditures((prev) =>
        prev.map((ex) =>
          ex.id === expenditureId
            ? {
                ...ex,
                deleteApprovalStatus: 'rejected',
                deleteRejectionReason: cleanReason,
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : ex
        )
      );

      queueOrSync({
        collection: 'expenditures',
        docId: expenditureId,
        operation: 'update',
        payload: {
          deleteApprovalStatus: 'rejected',
          deleteRejectionReason: cleanReason,
        },
        label: `Reject Delete Expenditure: ${target.category}`,
      });

      showToast(
        lang === 'hi'
          ? `व्यय "${target.category}" का डिलीट अनुरोध अस्वीकृत किया गया।`
          : `Deletion request rejected for "${target.category}".`
      );
    },
    [activeRole, expenditures, isOffline, lang, queueOrSync, showToast]
  );

  // Admin Veto Delete for Expenditures (explicit bypass)
  const handleVetoDeleteExpenditure = useCallback(
    (expenditureId: string) => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return;
      }
      const target = expenditures.find((ex) => ex.id === expenditureId);
      if (!target) return;

      setExpenditures((prev) => prev.filter((ex) => ex.id !== expenditureId));
      queueOrSync({
        collection: 'expenditures',
        docId: expenditureId,
        operation: 'delete',
        payload: {},
        label: `Veto Delete Expenditure: ${target.category}`,
      });

      showToast(
        lang === 'hi'
          ? `वीटो डिलीट: व्यय "${target.category}" तुरंत हटा दिया गया।`
          : `Veto Deleted: Expenditure "${target.category}" removed immediately.`
      );
    },
    [activeRole, expenditures, lang, queueOrSync, showError, showToast]
  );

  // --- Machine Floor & Production Forecast Handlers ---
  const handleUpdateMachine = useCallback(
    (machineId: string, patch: Partial<Machine>) => {
      const target = machines.find((m) => m.id === machineId);
      if (!target) return;
      const now = Date.now();
      const sanitizedAllocs =
        patch.allocations !== undefined
          ? patch.allocations.slice(0, 20).map((a, idx) => {
              const trimmedPulley =
                target.machineType === 'tfo' && typeof a.pulleySize === 'string'
                  ? a.pulleySize.trim().slice(0, 32)
                  : '';
              const validDeck =
                target.machineType === 'tfo' && (a.deck === 'upper' || a.deck === 'lower')
                  ? a.deck
                  : undefined;
              return {
                id: a.id || `alloc-${machineId}-${idx + 1}`,
                partyId: a.partyId.trim(),
                partyName: a.partyName.trim(),
                qualityName: a.qualityName.trim(),
                allottedSpindles: Math.max(1, Math.round(Number(a.allottedSpindles) || 0)),
                ...(validDeck !== undefined ? { deck: validDeck } : {}),
                ...(trimmedPulley ? { pulleySize: trimmedPulley } : {}),
                ...(target.machineType === 'tfo' && typeof a.tpi === 'number' && Number.isFinite(a.tpi) && a.tpi > 0
                  ? { tpi: Math.min(200, Math.max(0.5, Number(a.tpi))) }
                  : {}),
              };
            })
          : target.allocations;

      const sanitizedTpi =
        target.machineType === 'tfo'
          ? patch.tpi !== undefined
            ? typeof patch.tpi === 'number' && Number.isFinite(patch.tpi) && patch.tpi > 0
              ? Math.min(200, Number(patch.tpi))
              : undefined
            : target.tpi
          : undefined;

      const updated: Machine = {
        ...target,
        ...patch,
        tpi: sanitizedTpi,
        allocations: sanitizedAllocs,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };
      setMachines((prev) => prev.map((m) => (m.id === machineId ? updated : m)));

      const payload: Record<string, unknown> = {
        spindleCount: updated.spindleCount ?? null,
        spindleConfirmed: updated.spindleConfirmed,
        kgPerSpindlePerDay: updated.kgPerSpindlePerDay,
        estimatedDailyKg: updated.estimatedDailyKg,
        efficiencyPct: updated.efficiencyPct,
        workingHoursPerDay: updated.workingHoursPerDay,
        runStatus: updated.runStatus,
        assignedPartyId: updated.assignedPartyId ?? '',
        assignedPartyName: updated.assignedPartyName ?? '',
        assignedYarnSpec: updated.assignedYarnSpec ?? '',
        allocations: updated.allocations ?? [],
        notes: updated.notes ?? '',
      };
      if (target.machineType === 'tfo' && typeof updated.tpi === 'number' && updated.tpi > 0) {
        payload.tpi = updated.tpi;
      } else if (target.machineType === 'tfo' && patch.tpi === undefined && 'tpi' in patch) {
        payload.tpi = 0;
      }
      queueOrSync({
        collection: 'machines',
        docId: machineId,
        operation: 'update',
        payload,
        label: `Update Machine ${target.code}`,
      });
      showToast(
        lang === 'hi'
          ? `${target.code} अपडेट किया गया — उत्पादन पूर्वानुमान ताज़ा हो गया।`
          : `Updated ${target.code} — party-wise production forecast recalculated.`
      );
    },
    [isOffline, lang, machines, queueOrSync, showToast]
  );

  const handleBulkUpdateSpindles = useCallback(
    (payload: BulkSpindleUpdate) => {
      const targets = machines.filter(
        (m) => m.machineType === payload.machineType && m.approvalStatus === 'approved'
      );
      if (targets.length === 0) return;
      const now = Date.now();
      const applyTpi =
        payload.machineType === 'tfo' && typeof payload.tpi === 'number' && Number.isFinite(payload.tpi) && payload.tpi > 0
          ? Math.min(200, payload.tpi)
          : undefined;
      setMachines((prev) =>
        prev.map((m) =>
          m.machineType === payload.machineType && m.approvalStatus === 'approved'
            ? {
                ...m,
                spindleCount: payload.spindleCount,
                spindleConfirmed: payload.spindleConfirmed,
                kgPerSpindlePerDay: payload.kgPerSpindlePerDay,
                efficiencyPct: payload.efficiencyPct,
                workingHoursPerDay: payload.workingHoursPerDay,
                ...(applyTpi !== undefined ? { tpi: applyTpi } : {}),
                updatedAtMs: now,
                syncState: isOffline ? 'queued' : 'synced',
              }
            : m
        )
      );
      for (const m of targets) {
        const updateDocPayload: Record<string, unknown> = {
          spindleCount: payload.spindleCount,
          spindleConfirmed: payload.spindleConfirmed,
          kgPerSpindlePerDay: payload.kgPerSpindlePerDay,
          efficiencyPct: payload.efficiencyPct,
          workingHoursPerDay: payload.workingHoursPerDay,
        };
        if (applyTpi !== undefined) {
          updateDocPayload.tpi = applyTpi;
        }
        queueOrSync({
          collection: 'machines',
          docId: m.id,
          operation: 'update',
          payload: updateDocPayload,
          label: `Bulk Spindle Update: ${m.code}`,
        });
      }
      const label = MACHINE_TYPE_CATALOG[payload.machineType].label;
      showToast(
        lang === 'hi'
          ? `सभी ${targets.length} ${label} मशीनों के लिए ${payload.spindleCount} स्पिंडल लागू किए गए।`
          : `Applied ${payload.spindleCount} spindles${applyTpi ? ` & ${applyTpi} TPI` : ''} across all ${targets.length} ${label} machines.`
      );
    },
    [isOffline, lang, machines, queueOrSync, showToast]
  );

  const handleAddMachine = useCallback(
    (draft: NewMachineDraft, isVeto: boolean) => {
      const effectiveVeto = isVeto && activeRole === 'admin';
      const now = Date.now();
      const id = effectiveVeto ? `mach-veto-${now}` : `mach-${now}`;
      const actorUid = authUser?.uid ?? `role-${activeRole}`;
      const actorName =
        authUser?.displayName ??
        (activeRole === 'admin'
          ? 'Abhishek Sharma'
          : activeRole === 'approver'
          ? 'Suresh Agarwal'
          : 'Ramesh Patel');

      const sanitizedAllocs =
        draft.allocations && draft.allocations.length > 0
          ? draft.allocations.slice(0, 20).map((a, idx) => {
              const trimmedPulley =
                draft.machineType === 'tfo' && typeof a.pulleySize === 'string'
                  ? a.pulleySize.trim().slice(0, 32)
                  : '';
              const validDeck =
                draft.machineType === 'tfo' && (a.deck === 'upper' || a.deck === 'lower')
                  ? a.deck
                  : undefined;
              return {
                id: a.id || `alloc-${id}-${idx + 1}`,
                partyId: a.partyId.trim(),
                partyName: a.partyName.trim(),
                qualityName: a.qualityName.trim(),
                allottedSpindles: Math.max(1, Math.round(Number(a.allottedSpindles) || 0)),
                ...(validDeck !== undefined ? { deck: validDeck } : {}),
                ...(trimmedPulley ? { pulleySize: trimmedPulley } : {}),
                ...(draft.machineType === 'tfo' && typeof a.tpi === 'number' && Number.isFinite(a.tpi) && a.tpi > 0
                  ? { tpi: Math.min(200, a.tpi) }
                  : {}),
              };
            })
          : undefined;

      const sanitizedTpi =
        draft.machineType === 'tfo' && typeof draft.tpi === 'number' && Number.isFinite(draft.tpi) && draft.tpi > 0
          ? Math.min(200, draft.tpi)
          : undefined;

      const newMachine: Machine = {
        id,
        unitId: effectiveWriteUnitId,
        code: draft.code,
        name: draft.name,
        machineType: draft.machineType,
        spindleCount: draft.spindleCount,
        spindleConfirmed: draft.spindleConfirmed,
        kgPerSpindlePerDay: draft.kgPerSpindlePerDay,
        estimatedDailyKg: draft.estimatedDailyKg,
        efficiencyPct: draft.efficiencyPct,
        workingHoursPerDay: draft.workingHoursPerDay,
        runStatus: draft.runStatus,
        tpi: sanitizedTpi,
        allocations: sanitizedAllocs,
        assignedPartyId: draft.assignedPartyId,
        assignedPartyName: draft.assignedPartyName,
        assignedYarnSpec: draft.assignedYarnSpec,
        notes: draft.notes,
        approvalStatus: effectiveVeto ? 'approved' : 'pending',
        approvedBy: effectiveVeto ? actorUid : undefined,
        approvedByName: effectiveVeto ? actorName : undefined,
        isVetoEntry: effectiveVeto,
        vetoReason: effectiveVeto ? 'Admin Veto Direct Machine Addition' : undefined,
        deleteApprovalStatus: 'none',
        createdBy: actorUid,
        createdByName: actorName,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setMachines((prev) => [...prev, newMachine]);

      const firestorePayload: Record<string, unknown> = {
        unitId: newMachine.unitId,
        code: newMachine.code,
        name: newMachine.name,
        machineType: newMachine.machineType,
        spindleCount: newMachine.spindleCount,
        spindleConfirmed: newMachine.spindleConfirmed,
        kgPerSpindlePerDay: newMachine.kgPerSpindlePerDay,
        estimatedDailyKg: newMachine.estimatedDailyKg,
        efficiencyPct: newMachine.efficiencyPct,
        workingHoursPerDay: newMachine.workingHoursPerDay,
        runStatus: newMachine.runStatus,
        approvalStatus: newMachine.approvalStatus,
        isVetoEntry: effectiveVeto,
        deleteApprovalStatus: 'none',
        createdBy: newMachine.createdBy,
        createdByName: newMachine.createdByName,
      };
      if (newMachine.tpi !== undefined) firestorePayload.tpi = newMachine.tpi;
      if (newMachine.allocations && newMachine.allocations.length > 0) {
        firestorePayload.allocations = newMachine.allocations;
      }
      if (newMachine.assignedPartyId) firestorePayload.assignedPartyId = newMachine.assignedPartyId;
      if (newMachine.assignedPartyName) firestorePayload.assignedPartyName = newMachine.assignedPartyName;
      if (newMachine.assignedYarnSpec) firestorePayload.assignedYarnSpec = newMachine.assignedYarnSpec;
      if (newMachine.notes) firestorePayload.notes = newMachine.notes;
      if (effectiveVeto) {
        firestorePayload.approvedBy = actorUid;
        firestorePayload.approvedByName = actorName;
        firestorePayload.vetoReason = newMachine.vetoReason;
      }

      queueOrSync({
        collection: 'machines',
        docId: id,
        operation: 'set',
        payload: firestorePayload,
        label: effectiveVeto ? `Veto Add Machine ${newMachine.code}` : `Add Machine ${newMachine.code}`,
      });

      showToast(
        effectiveVeto
          ? lang === 'hi'
            ? `वीटो मशीन "${newMachine.code}" सीधे जोड़ी और स्वीकृत की गई।`
            : `Veto Machine "${newMachine.code}" added and immediately approved.`
          : lang === 'hi'
          ? `मशीन "${newMachine.code}" स्वीकृति कतार में भेजी गई।`
          : `Machine "${newMachine.code}" submitted to Approvals queue.`
      );
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, showToast]
  );

  const handleApproveMachine = useCallback(
    (machineId: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'onlyApproverCanApprove'));
        return;
      }
      const target = machines.find((m) => m.id === machineId);
      if (!target) return;
      const actorUid = authUser?.uid ?? `role-${activeRole}`;
      const actorName = authUser?.displayName ?? (activeRole === 'admin' ? 'Abhishek Sharma' : 'Suresh Agarwal');

      setMachines((prev) =>
        prev.map((m) =>
          m.id === machineId
            ? {
                ...m,
                approvalStatus: 'approved',
                approvedBy: actorUid,
                approvedByName: actorName,
                rejectionReason: undefined,
                updatedAtMs: Date.now(),
                syncState: isOffline ? 'queued' : 'synced',
              }
            : m
        )
      );
      queueOrSync({
        collection: 'machines',
        docId: machineId,
        operation: 'update',
        payload: {
          approvalStatus: 'approved',
          approvedBy: actorUid,
          approvedByName: actorName,
        },
        label: `Approve Machine ${target.code}`,
      });
      showToast(
        lang === 'hi'
          ? `मशीन "${target.code}" स्वीकृत हो गई।`
          : `Machine "${target.code}" approved and added to active fleet.`
      );
    },
    [activeRole, authUser, isOffline, lang, machines, queueOrSync, showError, showToast]
  );

  const handleRejectMachine = useCallback(
    (machineId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'onlyApproverCanApprove'));
        return;
      }
      const target = machines.find((m) => m.id === machineId);
      if (!target) return;
      const actorUid = authUser?.uid ?? `role-${activeRole}`;
      const actorName = authUser?.displayName ?? (activeRole === 'admin' ? 'Abhishek Sharma' : 'Suresh Agarwal');

      setMachines((prev) =>
        prev.map((m) =>
          m.id === machineId
            ? {
                ...m,
                approvalStatus: 'rejected',
                approvedBy: actorUid,
                approvedByName: actorName,
                rejectionReason: reason,
                updatedAtMs: Date.now(),
                syncState: isOffline ? 'queued' : 'synced',
              }
            : m
        )
      );
      queueOrSync({
        collection: 'machines',
        docId: machineId,
        operation: 'update',
        payload: {
          approvalStatus: 'rejected',
          approvedBy: actorUid,
          approvedByName: actorName,
          rejectionReason: reason,
        },
        label: `Reject Machine ${target.code}`,
      });
      showToast(`Machine "${target.code}" rejected.`);
    },
    [activeRole, authUser, isOffline, lang, machines, queueOrSync, showError, showToast]
  );

  const handleRequestDeleteMachine = useCallback(
    (machineId: string, reason: string) => {
      const target = machines.find((m) => m.id === machineId);
      if (!target) return;
      const actorUid = authUser?.uid ?? `role-${activeRole}`;
      const actorName =
        authUser?.displayName ??
        (activeRole === 'admin'
          ? 'Abhishek Sharma'
          : activeRole === 'approver'
          ? 'Suresh Agarwal'
          : 'Ramesh Patel');

      setMachines((prev) =>
        prev.map((m) =>
          m.id === machineId
            ? {
                ...m,
                deleteApprovalStatus: 'pending',
                deleteRequestedBy: actorUid,
                deleteRequestedByName: actorName,
                deleteReason: reason,
                deleteRejectionReason: undefined,
                updatedAtMs: Date.now(),
                syncState: isOffline ? 'queued' : 'synced',
              }
            : m
        )
      );
      queueOrSync({
        collection: 'machines',
        docId: machineId,
        operation: 'update',
        payload: {
          deleteApprovalStatus: 'pending',
          deleteRequestedBy: actorUid,
          deleteRequestedByName: actorName,
          deleteReason: reason,
        },
        label: `Request Delete Machine ${target.code}`,
      });
      showToast(
        lang === 'hi'
          ? `मशीन "${target.code}" हटाने का अनुरोध स्वीकृति कतार में भेजा गया।`
          : `Delete request for machine "${target.code}" sent to Approvals queue.`
      );
    },
    [activeRole, authUser, isOffline, lang, machines, queueOrSync, showToast]
  );

  const handleApproveDeleteMachine = useCallback(
    (machineId: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'onlyApproverCanApprove'));
        return;
      }
      const target = machines.find((m) => m.id === machineId);
      if (!target) return;
      setMachines((prev) => prev.filter((m) => m.id !== machineId));
      queueOrSync({
        collection: 'machines',
        docId: machineId,
        operation: 'delete',
        payload: {},
        label: `Approve Delete Machine ${target.code}`,
      });
      showToast(`Approved deletion: Machine "${target.code}" removed.`);
    },
    [activeRole, lang, machines, queueOrSync, showError, showToast]
  );

  const handleRejectDeleteMachine = useCallback(
    (machineId: string, reason: string) => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(t(lang, 'errorPopupTitle'), t(lang, 'onlyApproverCanApprove'));
        return;
      }
      const target = machines.find((m) => m.id === machineId);
      if (!target) return;
      setMachines((prev) =>
        prev.map((m) =>
          m.id === machineId
            ? {
                ...m,
                deleteApprovalStatus: 'rejected',
                deleteRejectionReason: reason,
                updatedAtMs: Date.now(),
                syncState: isOffline ? 'queued' : 'synced',
              }
            : m
        )
      );
      queueOrSync({
        collection: 'machines',
        docId: machineId,
        operation: 'update',
        payload: {
          deleteApprovalStatus: 'rejected',
          deleteRejectionReason: reason,
        },
        label: `Reject Delete Machine ${target.code}`,
      });
      showToast(`Delete request for "${target.code}" rejected.`);
    },
    [activeRole, isOffline, lang, machines, queueOrSync, showError, showToast]
  );

  const handleVetoDeleteMachine = useCallback(
    (machineId: string) => {
      if (activeRole !== 'admin') {
        showError(t(lang, 'adminOnlyAccessTitle'), t(lang, 'adminOnlyAccessDesc'));
        return;
      }
      const target = machines.find((m) => m.id === machineId);
      if (!target) return;
      setMachines((prev) => prev.filter((m) => m.id !== machineId));
      queueOrSync({
        collection: 'machines',
        docId: machineId,
        operation: 'delete',
        payload: {},
        label: `Veto Delete Machine ${target.code}`,
      });
      showToast(`Veto Deleted: Machine "${target.code}" removed immediately.`);
    },
    [activeRole, lang, machines, queueOrSync, showError, showToast]
  );

  const handleExportMachineForecastExcel = useCallback(
    (horizonDays: number) => {
      const report = buildPartyProductionForecast({
        parties: visibleParties,
        entries: visibleEntries,
        machines: unitMachines,
        horizonDays,
        asOfDate: TODAY_ISO,
      });
      exportMachineProductionForecastExcel(report, unitMachines);
      showToast(
        lang === 'hi'
          ? `${horizonDays} दिन का उत्पादन पूर्वानुमान Excel डाउनलोड हुआ।`
          : `Exported ${horizonDays}-day party production forecast Excel.`
      );
    },
    [lang, showToast, unitMachines, visibleEntries, visibleParties]
  );

  // --- Staff, Attendance & Salary Payroll Handlers ---

  const handleAddOrUpdateStaff = useCallback(
    (draft: NewStaffDraft, editingId?: string): boolean => {
      if (activeRole !== 'admin' && activeRole !== 'approver') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'केवल एडमिन या स्वीकृतकर्ता ही नया कर्मचारी जोड़ या संपादित कर सकते हैं।'
            : 'Only Admin or Approver roles can onboard or edit staff members.'
        );
        return false;
      }

      const now = Date.now();
      const actorId = authUser?.uid ?? `role-${activeRole}`;
      const actorName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma' : 'Suresh Desai');

      if (editingId) {
        const existing = staffMembers.find((s) => s.id === editingId);
        if (!existing) return false;
        const cleanCode = (draft.empCode || existing.empCode).trim().toUpperCase().slice(0, 20);
        const updated: StaffMember = {
          ...existing,
          empCode: cleanCode,
          fullName: draft.fullName.trim().slice(0, 100),
          phone: draft.phone.trim().slice(0, 24),
          department: draft.department,
          designation: draft.designation.trim().slice(0, 80),
          shift: draft.shift,
          joiningDate: draft.joiningDate,
          salaryType: draft.salaryType,
          baseSalaryInr: round2(draft.baseSalaryInr),
          overtimeRatePerHrInr: round2(draft.overtimeRatePerHrInr),
          aadhaarLast4: draft.aadhaarLast4?.trim() || undefined,
          bankAccountLast4: draft.bankAccountLast4?.trim() || undefined,
          notes: draft.notes?.trim().slice(0, 240) || undefined,
          updatedAtMs: now,
          syncState: isOffline ? 'queued' : 'synced',
        };
        setStaffMembers((prev) => prev.map((s) => (s.id === editingId ? updated : s)));
        queueOrSync({
          collection: 'staffMembers',
          docId: editingId,
          operation: 'update',
          payload: {
            empCode: updated.empCode,
            fullName: updated.fullName,
            phone: updated.phone,
            department: updated.department,
            designation: updated.designation,
            shift: updated.shift,
            joiningDate: updated.joiningDate,
            salaryType: updated.salaryType,
            baseSalaryInr: updated.baseSalaryInr,
            overtimeRatePerHrInr: updated.overtimeRatePerHrInr,
            ...(updated.aadhaarLast4 ? { aadhaarLast4: updated.aadhaarLast4 } : {}),
            ...(updated.bankAccountLast4 ? { bankAccountLast4: updated.bankAccountLast4 } : {}),
            ...(updated.notes ? { notes: updated.notes } : {}),
          },
          label: `Update Staff: ${updated.empCode} ${updated.fullName}`,
        });
        showToast(
          lang === 'hi'
            ? `${updated.fullName} (${updated.empCode}) का विवरण अपडेट किया गया।`
            : `Updated staff profile for ${updated.fullName} (${updated.empCode}).`
        );
        return true;
      }

      const id = `staff-${now}`;
      const cleanCode = (draft.empCode || generateNextEmpCode(staffMembers))
        .trim()
        .toUpperCase()
        .slice(0, 20);
      const newStaff: StaffMember = {
        id,
        unitId: effectiveWriteUnitId,
        empCode: cleanCode,
        fullName: draft.fullName.trim().slice(0, 100),
        phone: draft.phone.trim().slice(0, 24),
        department: draft.department,
        designation: draft.designation.trim().slice(0, 80),
        shift: draft.shift,
        joiningDate: draft.joiningDate,
        salaryType: draft.salaryType,
        baseSalaryInr: round2(draft.baseSalaryInr),
        overtimeRatePerHrInr: round2(draft.overtimeRatePerHrInr),
        status: 'active',
        aadhaarLast4: draft.aadhaarLast4?.trim() || undefined,
        bankAccountLast4: draft.bankAccountLast4?.trim() || undefined,
        notes: draft.notes?.trim().slice(0, 240) || undefined,
        createdBy: actorId,
        createdByName: actorName,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setStaffMembers((prev) => [newStaff, ...prev]);
      queueOrSync({
        collection: 'staffMembers',
        docId: id,
        operation: 'set',
        payload: {
          unitId: newStaff.unitId,
          empCode: newStaff.empCode,
          fullName: newStaff.fullName,
          phone: newStaff.phone,
          department: newStaff.department,
          designation: newStaff.designation,
          shift: newStaff.shift,
          joiningDate: newStaff.joiningDate,
          salaryType: newStaff.salaryType,
          baseSalaryInr: newStaff.baseSalaryInr,
          overtimeRatePerHrInr: newStaff.overtimeRatePerHrInr,
          status: 'active',
          ...(newStaff.aadhaarLast4 ? { aadhaarLast4: newStaff.aadhaarLast4 } : {}),
          ...(newStaff.bankAccountLast4 ? { bankAccountLast4: newStaff.bankAccountLast4 } : {}),
          ...(newStaff.notes ? { notes: newStaff.notes } : {}),
          createdBy: actorId,
          createdByName: actorName,
        },
        label: `New Joined Staff: ${newStaff.empCode} ${newStaff.fullName}`,
      });
      showToast(
        lang === 'hi'
          ? `नया कर्मचारी ${newStaff.fullName} (${newStaff.empCode}) सफलतापूर्वक जोड़ा गया।`
          : `Added new joined staff ${newStaff.fullName} (${newStaff.empCode}).`
      );
      return true;
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, showError, showToast, staffMembers]
  );

  const handleToggleStaffStatus = useCallback(
    (staffId: string, nextStatus: 'active' | 'inactive') => {
      if (activeRole !== 'admin' && activeRole !== 'approver') return;
      const target = staffMembers.find((s) => s.id === staffId);
      if (!target) return;
      const now = Date.now();
      setStaffMembers((prev) =>
        prev.map((s) =>
          s.id === staffId
            ? { ...s, status: nextStatus, updatedAtMs: now, syncState: isOffline ? 'queued' : 'synced' }
            : s
        )
      );
      queueOrSync({
        collection: 'staffMembers',
        docId: staffId,
        operation: 'update',
        payload: { status: nextStatus },
        label: `Staff Status ${nextStatus}: ${target.empCode}`,
      });
      showToast(
        lang === 'hi'
          ? `${target.fullName} की स्थिति ${nextStatus === 'active' ? 'सक्रिय' : 'निष्क्रिय'} की गई।`
          : `${target.fullName} marked ${nextStatus}.`
      );
    },
    [activeRole, isOffline, lang, queueOrSync, showToast, staffMembers]
  );

  const handleMarkAttendance = useCallback(
    (
      staff: StaffMember,
      attendanceDate: string,
      status: AttendanceStatus,
      overtimeHours: number
    ) => {
      const now = Date.now();
      const docId = buildAttendanceDocId(staff.id, attendanceDate);
      const existing = attendanceRecords.find((r) => r.id === docId);
      const actorId = authUser?.uid ?? `role-${activeRole}`;
      const actorName =
        authUser?.displayName ||
        (activeRole === 'admin'
          ? 'Abhishek Sharma'
          : activeRole === 'approver'
          ? 'Suresh Desai'
          : activeRole === 'accountant'
          ? 'Meena Joshi'
          : 'Ramesh Patel');
      const clampedOt = round2(Math.min(12, Math.max(0, overtimeHours || 0)));

      const staffUnitId = staff.unitId || effectiveWriteUnitId;
      const record: AttendanceRecord = {
        id: docId,
        unitId: staffUnitId,
        staffId: staff.id,
        staffName: staff.fullName,
        empCode: staff.empCode,
        department: staff.department,
        attendanceDate,
        attendanceMonth: attendanceDate.slice(0, 7),
        shift: staff.shift,
        status,
        overtimeHours: clampedOt,
        markedBy: actorId,
        markedByName: actorName,
        createdAtMs: existing?.createdAtMs ?? now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setAttendanceRecords((prev) =>
        existing
          ? prev.map((r) => (r.id === docId ? record : r))
          : [record, ...prev]
      );

      queueOrSync({
        collection: 'attendanceRecords',
        docId,
        operation: existing ? 'update' : 'set',
        payload: existing
          ? {
              unitId: record.unitId,
              staffName: record.staffName,
              empCode: record.empCode,
              department: record.department,
              shift: record.shift,
              status: record.status,
              overtimeHours: record.overtimeHours,
              markedBy: actorId,
              markedByName: actorName,
            }
          : {
              unitId: record.unitId,
              staffId: record.staffId,
              staffName: record.staffName,
              empCode: record.empCode,
              department: record.department,
              attendanceDate: record.attendanceDate,
              attendanceMonth: record.attendanceMonth,
              shift: record.shift,
              status: record.status,
              overtimeHours: record.overtimeHours,
              markedBy: actorId,
              markedByName: actorName,
            },
        label: `Attendance ${record.empCode} (${attendanceDate}): ${status}`,
      });
    },
    [activeRole, attendanceRecords, authUser, effectiveWriteUnitId, isOffline, queueOrSync]
  );

  const handleBulkMarkPresent = useCallback(
    (dateIso: string, targets: StaffMember[]) => {
      if (targets.length === 0) return;
      const now = Date.now();
      const actorId = authUser?.uid ?? `role-${activeRole}`;
      const actorName =
        authUser?.displayName ||
        (activeRole === 'admin'
          ? 'Abhishek Sharma'
          : activeRole === 'approver'
          ? 'Suresh Desai'
          : activeRole === 'accountant'
          ? 'Meena Joshi'
          : 'Ramesh Patel');

      const existingIds = new Set(attendanceRecords.map((r) => r.id));
      const newRecs: AttendanceRecord[] = [];

      for (const staff of targets) {
        const docId = buildAttendanceDocId(staff.id, dateIso);
        if (existingIds.has(docId)) continue;
        const staffUnitId = staff.unitId || effectiveWriteUnitId;
        const rec: AttendanceRecord = {
          id: docId,
          unitId: staffUnitId,
          staffId: staff.id,
          staffName: staff.fullName,
          empCode: staff.empCode,
          department: staff.department,
          attendanceDate: dateIso,
          attendanceMonth: dateIso.slice(0, 7),
          shift: staff.shift,
          status: 'present',
          overtimeHours: 0,
          markedBy: actorId,
          markedByName: actorName,
          createdAtMs: now,
          updatedAtMs: now,
          syncState: isOffline ? 'queued' : 'synced',
        };
        newRecs.push(rec);
        queueOrSync({
          collection: 'attendanceRecords',
          docId,
          operation: 'set',
          payload: {
            unitId: rec.unitId,
            staffId: rec.staffId,
            staffName: rec.staffName,
            empCode: rec.empCode,
            department: rec.department,
            attendanceDate: rec.attendanceDate,
            attendanceMonth: rec.attendanceMonth,
            shift: rec.shift,
            status: 'present',
            overtimeHours: 0,
            markedBy: actorId,
            markedByName: actorName,
          },
          label: `Bulk Present ${rec.empCode} (${dateIso})`,
        });
      }

      if (newRecs.length > 0) {
        setAttendanceRecords((prev) => [...newRecs, ...prev]);
        showToast(
          lang === 'hi'
            ? `${dateIso} के लिए ${newRecs.length} कर्मचारियों की उपस्थिति (Present) दर्ज की गई।`
            : `Marked ${newRecs.length} staff member(s) Present for ${dateIso}.`
        );
      }
    },
    [activeRole, attendanceRecords, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, showToast]
  );

  const handleSaveSalaryPayment = useCallback(
    (row: StaffMonthlyPayrollRow, payload: SalaryAdjustmentPayload) => {
      if (activeRole !== 'admin' && activeRole !== 'accountant') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'वेतन भुगतान दर्ज करने के लिए एडमिन या अकाउंटेंट भूमिका आवश्यक है।'
            : 'Only Admin or Accountant roles can settle staff salaries.'
        );
        return;
      }

      const now = Date.now();
      const docId = buildSalaryDocId(row.staff.id, row.salaryMonth);
      const existing = salaryPayments.find((p) => p.id === docId);
      const actorId = authUser?.uid ?? `role-${activeRole}`;
      const actorName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma' : 'Meena Joshi');

      const effectiveProductionKg = row.isMachineStaff
        ? round2(Math.max(0, payload.productionKg ?? row.productionKg))
        : undefined;
      const effectiveProductionRate = row.isMachineStaff
        ? row.productionRatePerKgInr
        : undefined;
      const effectiveGrossEarnedInr = row.isMachineStaff
        ? round2((effectiveProductionKg ?? 0) * (effectiveProductionRate ?? 0))
        : row.grossEarnedInr;

      const netPayableInr = round2(
        Math.max(
          0,
          effectiveGrossEarnedInr +
            row.overtimePayInr +
            payload.bonusInr -
            payload.advanceDeductionInr -
            payload.otherDeductionInr
        )
      );
      const paidAmountInr = round2(Math.min(netPayableInr, Math.max(0, payload.paidAmountInr)));
      const paymentStatus =
        paidAmountInr <= 0
          ? 'pending'
          : paidAmountInr >= netPayableInr - 0.01 && netPayableInr > 0
          ? 'paid'
          : 'partial';

      const staffUnitId = row.staff.unitId || effectiveWriteUnitId;
      const savedDoc: SalaryPayment = {
        id: docId,
        unitId: staffUnitId,
        staffId: row.staff.id,
        staffName: row.staff.fullName,
        empCode: row.staff.empCode,
        department: row.staff.department,
        salaryMonth: row.salaryMonth,
        daysInMonth: row.daysInMonth,
        presentDays: row.presentDays,
        halfDays: row.halfDays,
        paidLeaveDays: row.paidLeaveDays,
        weekOffDays: row.weekOffDays,
        absentDays: row.absentDays,
        payableDays: row.payableDays,
        overtimeHours: row.overtimeHours,
        ...(row.isMachineStaff
          ? {
              productionKg: effectiveProductionKg,
              productionRatePerKgInr: effectiveProductionRate,
            }
          : {}),
        grossEarnedInr: effectiveGrossEarnedInr,
        overtimePayInr: row.overtimePayInr,
        bonusInr: payload.bonusInr,
        advanceDeductionInr: payload.advanceDeductionInr,
        otherDeductionInr: payload.otherDeductionInr,
        netPayableInr,
        paidAmountInr,
        paymentStatus,
        paymentMode: payload.paymentMode,
        paidDate: payload.paidDate,
        notes: payload.notes,
        updatedBy: actorId,
        updatedByName: actorName,
        createdAtMs: existing?.createdAtMs ?? now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setSalaryPayments((prev) =>
        existing ? prev.map((p) => (p.id === docId ? savedDoc : p)) : [savedDoc, ...prev]
      );

      const basePayload = {
        unitId: savedDoc.unitId,
        staffName: savedDoc.staffName,
        empCode: savedDoc.empCode,
        department: savedDoc.department,
        daysInMonth: savedDoc.daysInMonth,
        presentDays: savedDoc.presentDays,
        halfDays: savedDoc.halfDays,
        paidLeaveDays: savedDoc.paidLeaveDays,
        weekOffDays: savedDoc.weekOffDays,
        absentDays: savedDoc.absentDays,
        payableDays: savedDoc.payableDays,
        overtimeHours: savedDoc.overtimeHours,
        ...(row.isMachineStaff
          ? {
              productionKg: savedDoc.productionKg,
              productionRatePerKgInr: savedDoc.productionRatePerKgInr,
            }
          : {}),
        grossEarnedInr: savedDoc.grossEarnedInr,
        overtimePayInr: savedDoc.overtimePayInr,
        bonusInr: savedDoc.bonusInr,
        advanceDeductionInr: savedDoc.advanceDeductionInr,
        otherDeductionInr: savedDoc.otherDeductionInr,
        netPayableInr: savedDoc.netPayableInr,
        paidAmountInr: savedDoc.paidAmountInr,
        paymentStatus: savedDoc.paymentStatus,
        paymentMode: savedDoc.paymentMode,
        paidDate: savedDoc.paidDate,
        ...(savedDoc.notes ? { notes: savedDoc.notes } : {}),
        updatedBy: actorId,
        updatedByName: actorName,
      };

      queueOrSync({
        collection: 'salaryPayments',
        docId,
        operation: existing ? 'update' : 'set',
        payload: existing
          ? basePayload
          : {
              staffId: savedDoc.staffId,
              salaryMonth: savedDoc.salaryMonth,
              ...basePayload,
            },
        label: `Salary ${savedDoc.empCode} (${savedDoc.salaryMonth}): ${paymentStatus}`,
      });

      showToast(
        lang === 'hi'
          ? `${savedDoc.staffName} (${savedDoc.salaryMonth}) का वेतन सहेजा गया (${paymentStatus.toUpperCase()})।`
          : `Saved salary entry for ${savedDoc.staffName} (${savedDoc.salaryMonth}) — ${paymentStatus.toUpperCase()}.`
      );
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, salaryPayments, showError, showToast]
  );

  const handleUpdateStaffProductionKg = useCallback(
    (row: StaffMonthlyPayrollRow, nextProductionKg: number) => {
      if (!row.isMachineStaff) return;
      if (activeRole !== 'admin' && activeRole !== 'accountant') {
        showError(
          t(lang, 'errorPopupTitle'),
          lang === 'hi'
            ? 'मासिक उत्पादन kg अपडेट करने के लिए एडमिन या अकाउंटेंट भूमिका आवश्यक है।'
            : 'Only Admin or Accountant roles can update monthly production kg.'
        );
        return;
      }

      const now = Date.now();
      const docId = buildSalaryDocId(row.staff.id, row.salaryMonth);
      const existing = salaryPayments.find((p) => p.id === docId);
      const actorId = authUser?.uid ?? `role-${activeRole}`;
      const actorName =
        authUser?.displayName ||
        (activeRole === 'admin' ? 'Abhishek Sharma' : 'Meena Joshi');

      const clampedKg = round2(Math.min(1000000, Math.max(0, nextProductionKg)));
      const ratePerKg = row.productionRatePerKgInr;
      const grossEarnedInr = round2(clampedKg * ratePerKg);
      const netPayableInr = round2(
        Math.max(
          0,
          grossEarnedInr +
            row.overtimePayInr +
            row.bonusInr -
            row.advanceDeductionInr -
            row.otherDeductionInr
        )
      );
      const paidAmountInr = round2(Math.min(netPayableInr, Math.max(0, row.paidAmountInr)));
      const paymentStatus =
        paidAmountInr <= 0
          ? 'pending'
          : paidAmountInr >= netPayableInr - 0.01 && netPayableInr > 0
          ? 'paid'
          : 'partial';

      const staffUnitId = row.staff.unitId || effectiveWriteUnitId;
      const savedDoc: SalaryPayment = {
        id: docId,
        unitId: staffUnitId,
        staffId: row.staff.id,
        staffName: row.staff.fullName,
        empCode: row.staff.empCode,
        department: row.staff.department,
        salaryMonth: row.salaryMonth,
        daysInMonth: row.daysInMonth,
        presentDays: row.presentDays,
        halfDays: row.halfDays,
        paidLeaveDays: row.paidLeaveDays,
        weekOffDays: row.weekOffDays,
        absentDays: row.absentDays,
        payableDays: row.payableDays,
        overtimeHours: row.overtimeHours,
        productionKg: clampedKg,
        productionRatePerKgInr: ratePerKg,
        grossEarnedInr,
        overtimePayInr: row.overtimePayInr,
        bonusInr: row.bonusInr,
        advanceDeductionInr: row.advanceDeductionInr,
        otherDeductionInr: row.otherDeductionInr,
        netPayableInr,
        paidAmountInr,
        paymentStatus,
        ...(existing?.paymentMode ? { paymentMode: existing.paymentMode } : {}),
        ...(existing?.paidDate ? { paidDate: existing.paidDate } : {}),
        ...(existing?.notes ? { notes: existing.notes } : {}),
        updatedBy: actorId,
        updatedByName: actorName,
        createdAtMs: existing?.createdAtMs ?? now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };

      setSalaryPayments((prev) =>
        existing ? prev.map((p) => (p.id === docId ? savedDoc : p)) : [savedDoc, ...prev]
      );

      const basePayload = {
        unitId: savedDoc.unitId,
        staffName: savedDoc.staffName,
        empCode: savedDoc.empCode,
        department: savedDoc.department,
        daysInMonth: savedDoc.daysInMonth,
        presentDays: savedDoc.presentDays,
        halfDays: savedDoc.halfDays,
        paidLeaveDays: savedDoc.paidLeaveDays,
        weekOffDays: savedDoc.weekOffDays,
        absentDays: savedDoc.absentDays,
        payableDays: savedDoc.payableDays,
        overtimeHours: savedDoc.overtimeHours,
        productionKg: savedDoc.productionKg,
        productionRatePerKgInr: savedDoc.productionRatePerKgInr,
        grossEarnedInr: savedDoc.grossEarnedInr,
        overtimePayInr: savedDoc.overtimePayInr,
        bonusInr: savedDoc.bonusInr,
        advanceDeductionInr: savedDoc.advanceDeductionInr,
        otherDeductionInr: savedDoc.otherDeductionInr,
        netPayableInr: savedDoc.netPayableInr,
        paidAmountInr: savedDoc.paidAmountInr,
        paymentStatus: savedDoc.paymentStatus,
        ...(savedDoc.paymentMode ? { paymentMode: savedDoc.paymentMode } : {}),
        ...(savedDoc.paidDate ? { paidDate: savedDoc.paidDate } : {}),
        ...(savedDoc.notes ? { notes: savedDoc.notes } : {}),
        updatedBy: actorId,
        updatedByName: actorName,
      };

      queueOrSync({
        collection: 'salaryPayments',
        docId,
        operation: existing ? 'update' : 'set',
        payload: existing
          ? basePayload
          : {
              staffId: savedDoc.staffId,
              salaryMonth: savedDoc.salaryMonth,
              ...basePayload,
            },
        label: `Production ${savedDoc.empCode} (${savedDoc.salaryMonth}): ${clampedKg} kg`,
      });

      showToast(
        lang === 'hi'
          ? `${savedDoc.staffName} का मासिक उत्पादन ${clampedKg.toLocaleString('en-IN')} kg अपडेट हुआ।`
          : `Updated ${savedDoc.staffName}'s monthly production to ${clampedKg.toLocaleString('en-IN')} kg.`
      );
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, salaryPayments, showError, showToast]
  );

  const handleExportStaffPayrollExcel = useCallback(
    (monthYm: string) => {
      const summary = buildMonthlyPayrollSummary({
        staffList: unitStaffMembers,
        attendanceRecords: unitAttendanceRecords,
        salaryPayments: unitSalaryPayments,
        salaryMonth: monthYm,
        referenceDateIso: TODAY_ISO,
      });
      exportStaffPayrollExcel(summary, unitStaffMembers, unitAttendanceRecords);
      showToast(
        lang === 'hi'
          ? `${monthYm} की उपस्थिति और वेतन Excel रिपोर्ट डाउनलोड हुई।`
          : `Exported Attendance & Salary report (${monthYm}) to Excel.`
      );
    },
    [lang, showToast, unitAttendanceRecords, unitSalaryPayments, unitStaffMembers]
  );

  const handleExportSalarySlipPdf = useCallback(
    (row: StaffMonthlyPayrollRow) => {
      exportSalarySlipPdf(row);
      showToast(
        lang === 'hi'
          ? `${row.staff.fullName} की सैलरी स्लिप PDF डाउनलोड हुई।`
          : `Downloaded Salary Slip PDF for ${row.staff.fullName}.`
      );
    },
    [lang, showToast]
  );

  const handleOpenAdminLogin = useCallback(() => {
    setAdminLoginError('');
    setAdminLoginModalOpen(true);
  }, []);

  const handleChangeActiveRole = useCallback(
    (nextRole: UserRole) => {
      if (nextRole === 'admin' && !isAdminAuthenticated) {
        setAdminLoginError('');
        setAdminLoginModalOpen(true);
        return;
      }
      setActiveRole(resolveAllowedRole(nextRole, isAdminAuthenticated));
    },
    [isAdminAuthenticated]
  );

  const handleSignInGoogle = async () => {
    setIsAdminSigningIn(true);
    setAdminLoginError('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const authorized = await verifyAdminAuthorization(result.user);
      if (!authorized) {
        await signOut(auth).catch(() => undefined);
        setAuthUser(null);
        setIsAdminAuthenticated(false);
        setActiveRole((prev) => resolveAllowedRole(prev, false));
        setAdminLoginError(
          lang === 'hi'
            ? 'केवल अधिकृत एडमिन खाता ही लॉगिन कर सकता है। सामान्य उपयोग के लिए बिना लॉगिन जारी रखें।'
            : 'Access denied: only authorized Admin accounts can sign in. Non-admin users can use the application without login.'
        );
        return;
      }

      setAuthUser(result.user);
      setIsAdminAuthenticated(true);
      setActiveRole('admin');
      setAdminLoginModalOpen(false);
      showToast(
        lang === 'hi'
          ? `एडमिन लॉगिन सफल: ${result.user.displayName || result.user.email}`
          : `Admin signed in: ${result.user.displayName || result.user.email}`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google Sign-In failed or was cancelled.';
      setAdminLoginError(message);
    } finally {
      setIsAdminSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setAuthUser(null);
      setIsAdminAuthenticated(false);
      setActiveRole('operator');
      setSection((prev) => resolveSafeSection(prev, false));
      showToast(
        lang === 'hi'
          ? 'एडमिन लॉगआउट हो गया। ऐप सामान्य मोड में खुला है।'
          : 'Admin logged out. Application remains open in standard mode.'
      );
    } catch {
      // ignore
    }
  };

  const handleAddElectricAppliance = useCallback(
    (unitId: string, draft: ElectricApplianceDraft): { ok: boolean; error?: string } => {
      const check = validateElectricApplianceDraft(draft);
      if (!check.valid) {
        return { ok: false, error: check.error };
      }
      const now = Date.now();
      const id = `ela-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const resolvedUnitId = unitId || effectiveWriteUnitId;
      const newAppliance: ElectricLoadAppliance = {
        id,
        unitId: resolvedUnitId,
        name: check.normalizedName,
        category: draft.category,
        powerRatingValue: draft.powerRatingValue,
        powerRatingUnit: draft.powerRatingUnit,
        connectedKw: check.connectedKw,
        quantity: Math.round(draft.quantity),
        phase: draft.phase,
        dailyRunHours: draft.dailyRunHours,
        runningDaysPerMonth: Math.round(draft.runningDaysPerMonth),
        loadFactorPct: draft.loadFactorPct,
        status: draft.status,
        ...(draft.notes?.trim() ? { notes: draft.notes.trim() } : {}),
        createdBy: authUser?.uid ?? `local-${activeRole}`,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };
      setElectricAppliances((prev) => [newAppliance, ...prev]);
      queueOrSync({
        collection: 'electricAppliances',
        docId: id,
        operation: 'set',
        payload: {
          unitId: newAppliance.unitId,
          name: newAppliance.name,
          category: newAppliance.category,
          powerRatingValue: newAppliance.powerRatingValue,
          powerRatingUnit: newAppliance.powerRatingUnit,
          connectedKw: newAppliance.connectedKw,
          quantity: newAppliance.quantity,
          phase: newAppliance.phase,
          dailyRunHours: newAppliance.dailyRunHours,
          runningDaysPerMonth: newAppliance.runningDaysPerMonth,
          loadFactorPct: newAppliance.loadFactorPct,
          status: newAppliance.status,
          ...(newAppliance.notes ? { notes: newAppliance.notes } : {}),
          createdBy: newAppliance.createdBy,
        },
        label: `Add Electric Load ${newAppliance.name} (${newAppliance.connectedKw} kW)`,
      });
      showToast(
        lang === 'hi'
          ? `लोड "${newAppliance.name}" (${newAppliance.connectedKw} kW) जोड़ा गया।`
          : `Added electrical load "${newAppliance.name}" (${newAppliance.connectedKw} kW).`
      );
      return { ok: true };
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, showToast]
  );

  const handleToggleElectricApplianceStatus = useCallback(
    (applianceId: string, nextStatus: ElectricLoadAppliance['status']) => {
      const now = Date.now();
      setElectricAppliances((prev) =>
        prev.map((a) =>
          a.id === applianceId
            ? { ...a, status: nextStatus, updatedAtMs: now, syncState: isOffline ? 'queued' : 'synced' }
            : a
        )
      );
      queueOrSync({
        collection: 'electricAppliances',
        docId: applianceId,
        operation: 'update',
        payload: { status: nextStatus },
        label: `Update electric load status (${nextStatus})`,
      });
    },
    [isOffline, queueOrSync]
  );

  const handleDeleteElectricAppliance = useCallback(
    (applianceId: string) => {
      const target = electricAppliances.find((a) => a.id === applianceId);
      setElectricAppliances((prev) => prev.filter((a) => a.id !== applianceId));
      queueOrSync({
        collection: 'electricAppliances',
        docId: applianceId,
        operation: 'delete',
        payload: {},
        label: `Delete electric load ${target?.name ?? applianceId}`,
      });
      showToast(
        lang === 'hi'
          ? `इलेक्ट्रिक लोड "${target?.name ?? ''}" हटाया गया।`
          : `Deleted electrical load "${target?.name ?? ''}".`
      );
    },
    [electricAppliances, lang, queueOrSync, showToast]
  );

  const handleAddElectricityBill = useCallback(
    (
      unitId: string,
      rawDraft: ElectricityBillDraft
    ): { ok: boolean; billId?: string; error?: string } => {
      const draft = sanitizeElectricityBillDraft(rawDraft, TODAY_ISO);
      const check = validateElectricityBillDraft(draft);
      if (!check.valid) {
        return { ok: false, error: check.error };
      }
      const now = Date.now();
      const id = `ebill-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const resolvedUnitId = unitId || effectiveWriteUnitId;
      const newBill: ElectricityBillRecord = {
        id,
        unitId: resolvedUnitId,
        billingMonth: draft.billingMonth,
        providerName: draft.providerName,
        consumerNo: draft.consumerNo,
        billNo: draft.billNo,
        billDate: draft.billDate,
        dueDate: draft.dueDate,
        unitsConsumedKwh: draft.unitsConsumedKwh,
        sanctionedLoadKw: draft.sanctionedLoadKw,
        recordedMaxDemandKw: draft.recordedMaxDemandKw,
        powerFactor: draft.powerFactor,
        energyChargesInr: draft.energyChargesInr,
        fixedDemandChargesInr: draft.fixedDemandChargesInr,
        fuelSurchargeInr: draft.fuelSurchargeInr,
        electricityDutyInr: draft.electricityDutyInr,
        pfPenaltyOrRebateInr: draft.pfPenaltyOrRebateInr,
        totalBillAmountInr: draft.totalBillAmountInr,
        ...(draft.billFileName ? { billFileName: draft.billFileName } : {}),
        ...(draft.billFileType ? { billFileType: draft.billFileType } : {}),
        ...(draft.billFileSizeKb !== undefined ? { billFileSizeKb: draft.billFileSizeKb } : {}),
        ...(draft.notes ? { notes: draft.notes } : {}),
        uploadedBy: authUser?.uid ?? `local-${activeRole}`,
        createdAtMs: now,
        updatedAtMs: now,
        syncState: isOffline ? 'queued' : 'synced',
      };
      setElectricityBills((prev) => [newBill, ...prev]);
      queueOrSync({
        collection: 'electricityBills',
        docId: id,
        operation: 'set',
        payload: {
          unitId: newBill.unitId,
          billingMonth: newBill.billingMonth,
          providerName: newBill.providerName,
          consumerNo: newBill.consumerNo,
          billNo: newBill.billNo,
          billDate: newBill.billDate,
          dueDate: newBill.dueDate,
          unitsConsumedKwh: newBill.unitsConsumedKwh,
          sanctionedLoadKw: newBill.sanctionedLoadKw,
          recordedMaxDemandKw: newBill.recordedMaxDemandKw,
          powerFactor: newBill.powerFactor,
          energyChargesInr: newBill.energyChargesInr,
          fixedDemandChargesInr: newBill.fixedDemandChargesInr,
          fuelSurchargeInr: newBill.fuelSurchargeInr,
          electricityDutyInr: newBill.electricityDutyInr,
          pfPenaltyOrRebateInr: newBill.pfPenaltyOrRebateInr,
          totalBillAmountInr: newBill.totalBillAmountInr,
          ...(newBill.billFileName ? { billFileName: newBill.billFileName } : {}),
          ...(newBill.billFileType ? { billFileType: newBill.billFileType } : {}),
          ...(newBill.billFileSizeKb ? { billFileSizeKb: newBill.billFileSizeKb } : {}),
          ...(newBill.notes ? { notes: newBill.notes } : {}),
          uploadedBy: newBill.uploadedBy,
        },
        label: `Add Electricity Bill ${newBill.billingMonth} (${newBill.billNo})`,
      });
      showToast(
        lang === 'hi'
          ? `बिजली बिल (${newBill.billingMonth}) सेव व विश्लेषण किया गया।`
          : `Saved & analyzed electricity bill for ${newBill.billingMonth}.`
      );
      return { ok: true, billId: id };
    },
    [activeRole, authUser, effectiveWriteUnitId, isOffline, lang, queueOrSync, showToast]
  );

  const handleDeleteElectricityBill = useCallback(
    (billId: string) => {
      const target = electricityBills.find((b) => b.id === billId);
      deleteBillFilePreview(billId);
      setElectricityBills((prev) => prev.filter((b) => b.id !== billId));
      queueOrSync({
        collection: 'electricityBills',
        docId: billId,
        operation: 'delete',
        payload: {},
        label: `Delete electricity bill ${target?.billNo ?? billId}`,
      });
      showToast(
        lang === 'hi'
          ? `बिजली बिल (${target?.billingMonth ?? ''}) हटाया गया।`
          : `Deleted electricity bill (${target?.billingMonth ?? ''}).`
      );
    },
    [electricityBills, lang, queueOrSync, showToast]
  );

  const handleSaveFactoryLayout = useCallback(
    (layout: FactoryLayoutPlan) => {
      const nextLayout: FactoryLayoutPlan = {
        ...layout,
        updatedBy: authUser?.uid ?? `local-${activeRole}`,
        updatedAtMs: Date.now(),
        syncState: isOffline ? 'queued' : 'synced',
      };
      setFactoryLayouts((prev) => {
        const exists = prev.some((l) => l.id === nextLayout.id || l.unitId === nextLayout.unitId);
        if (exists) {
          return prev.map((l) =>
            l.id === nextLayout.id || l.unitId === nextLayout.unitId ? nextLayout : l
          );
        }
        return [...prev, nextLayout];
      });
      queueOrSync({
        collection: 'factoryLayouts',
        docId: nextLayout.id,
        operation: 'set',
        payload: {
          unitId: nextLayout.unitId,
          title: nextLayout.title,
          floorWidthFt: nextLayout.floorWidthFt,
          floorLengthFt: nextLayout.floorLengthFt,
          gridStepFt: nextLayout.gridStepFt,
          items: nextLayout.items,
          ...(nextLayout.blueprintFileName
            ? { blueprintFileName: nextLayout.blueprintFileName }
            : {}),
          updatedBy: nextLayout.updatedBy,
        },
        label: `Save Factory Layout (${nextLayout.title})`,
      });
    },
    [activeRole, authUser, isOffline, queueOrSync]
  );

  const navItems: { id: AppSection; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: t(lang, 'navDashboard'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'entries', label: t(lang, 'navEntries'), icon: <Repeat className="w-4 h-4" /> },
    { id: 'machines', label: t(lang, 'navMachines'), icon: <Cog className="w-4 h-4" /> },
    { id: 'electricLoad', label: t(lang, 'navElectricLoad'), icon: <Zap className="w-4 h-4" /> },
    { id: 'factoryLayout', label: t(lang, 'navFactoryLayout'), icon: <Layers className="w-4 h-4" /> },
    { id: 'reconciliation', label: t(lang, 'navReconciliation'), icon: <FileSpreadsheet className="w-4 h-4" /> },
    {
      id: 'approvals',
      label: t(lang, 'navApprovals'),
      icon: <CheckSquare className="w-4 h-4" />,
      badge: pendingCount,
    },
    { id: 'scanner', label: t(lang, 'navScanner'), icon: <QrCode className="w-4 h-4" /> },
    { id: 'billing', label: t(lang, 'navBilling'), icon: <ReceiptText className="w-4 h-4" /> },
    { id: 'expenditures', label: t(lang, 'navExpenditure'), icon: <Wallet className="w-4 h-4" /> },
    { id: 'staffHr', label: t(lang, 'navStaffHr'), icon: <UserCheck className="w-4 h-4" /> },
    ...(activeRole === 'admin' && isAdminAuthenticated
      ? [{ id: 'clientControl' as AppSection, label: t(lang, 'navClientControl'), icon: <Shield className="w-4 h-4" /> }]
      : []),
    { id: 'team', label: t(lang, 'navTeam'), icon: <Users className="w-4 h-4" /> },
  ];

  const activeNavLabel =
    navItems.find((n) => n.id === section)?.label ??
    (section === 'clientControl' ? t(lang, 'navClientControl') : '');

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col sticky top-0 h-screen w-60 shrink-0 bg-[#0F172A] text-slate-200 border-r border-slate-800">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-800">
          <img
            src="/icon.svg"
            alt="Neelam Textile Logo"
            className="w-8 h-8 rounded-lg bg-white p-0.5 shrink-0 shadow-xs"
          />
          <span className="font-bold text-base tracking-tight text-white whitespace-nowrap truncate">
            {t(lang, 'brandName')}
          </span>
        </div>

        {/* Multi-Unit Switcher under Neelam Textile */}
        <div className="px-3 py-2.5 border-b border-slate-800/90 bg-slate-900/60">
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="sidebar-unit"
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400"
            >
              <Building2 className="w-3.5 h-3.5 text-blue-400" />
              <span>{t(lang, 'activeUnitLabel')}</span>
            </label>
            {activeRole === 'admin' && (
              <button
                type="button"
                data-testid="sidebar-manage-units-btn"
                onClick={handleOpenManageUnits}
                className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition-colors"
              >
                {lang === 'hi' ? 'प्रबंधन' : 'Manage'}
              </button>
            )}
          </div>
          <select
            id="sidebar-unit"
            data-testid="unit-selector"
            value={selectedUnitId}
            onChange={(e) => handleSelectUnit(e.target.value, false)}
            className="w-full px-2.5 py-1.5 text-xs font-medium bg-[#1E293B] text-white border border-slate-700 rounded focus:outline-none focus:border-blue-500"
          >
            <option value={ALL_UNITS_ID}>{t(lang, 'allUnitsOption')}</option>
            {units
              .filter((u) => u.active || u.id === selectedUnitId)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.name}
                  {!u.active ? (lang === 'hi' ? ' (निष्क्रिय)' : ' (Inactive)') : ''}
                </option>
              ))}
          </select>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D4ED8] text-white font-semibold'
                    : 'text-slate-300 hover:bg-[#1E293B] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="font-mono text-[11px] font-bold text-amber-300 tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2.5 text-xs">
          <div className="px-2">
            <label htmlFor="sidebar-role" className="block text-[11px] text-slate-400 mb-1">
              {t(lang, 'activeRole')}
            </label>
            <select
              id="sidebar-role"
              data-testid="sidebar-role-select"
              value={activeRole}
              onChange={(e) => handleChangeActiveRole(e.target.value as UserRole)}
              className="w-full px-2.5 py-1.5 text-xs bg-[#1E293B] text-white border border-slate-700 rounded focus:outline-none"
            >
              <option value="operator">{t(lang, 'roleOperator')}</option>
              <option value="approver">{t(lang, 'roleApprover')}</option>
              <option value="accountant">{t(lang, 'roleAccountant')}</option>
              <option value="admin">
                {isAdminAuthenticated
                  ? t(lang, 'roleAdmin')
                  : `${t(lang, 'roleAdmin')} (${lang === 'hi' ? 'लॉगिन आवश्यक' : 'Login Required'})`}
              </option>
            </select>
          </div>

          <div className="px-2">
            {isAdminAuthenticated ? (
              <button
                type="button"
                data-testid="sidebar-admin-logout-btn"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 text-amber-400" />
                <span>{lang === 'hi' ? 'एडमिन लॉगआउट' : 'Admin Logout'}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="sidebar-admin-login-btn"
                onClick={handleOpenAdminLogin}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-700 rounded transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'एडमिन लॉगिन' : 'Admin Login'}</span>
              </button>
            )}
          </div>

          <div className="px-2 pt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              {isOffline ? (
                <CloudOff className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>{isOffline ? t(lang, 'offlineMode') : t(lang, 'onlineCloud')}</span>
            </span>
            {syncQueue.length > 0 && (
              <span className="font-mono text-amber-300 tabular-nums">
                {syncQueue.length} {t(lang, 'queuedItems')}
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Android Bottom Sheet Drawer ("More" Modules & Settings) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'hi' ? 'सभी मॉड्यूल और सेटिंग्स' : 'All Modules & Settings'}
          data-testid="mobile-more-sheet"
        >
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-full max-h-[84vh] bg-white text-slate-900 rounded-t-3xl shadow-2xl flex flex-col overflow-hidden pb-safe">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-1 shrink-0" />
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt=""
                  className="w-8 h-8 rounded-lg border border-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <span className="block font-bold text-sm text-slate-900 truncate">
                    {t(lang, 'brandName')}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {isOffline ? t(lang, 'offlineMode') : t(lang, 'onlineCloud')}
                    {syncQueue.length > 0 ? ` · ${syncQueue.length} ${t(lang, 'queuedItems')}` : ''}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              {/* Install Android App CTA inside sheet */}
              <PWAInstallButton
                lang={lang}
                variant="sheet"
                onInstalled={() => setMobileMenuOpen(false)}
              />

              {/* Mobile Multi-Unit Switcher */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="mobile-sheet-unit"
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600"
                  >
                    <Building2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>{t(lang, 'activeUnitLabel')}</span>
                  </label>
                  {activeRole === 'admin' && (
                    <button
                      type="button"
                      data-testid="mobile-manage-units-btn"
                      onClick={() => {
                        handleOpenManageUnits();
                        setMobileMenuOpen(false);
                      }}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                    >
                      {t(lang, 'manageUnitsBtn')}
                    </button>
                  )}
                </div>
                <select
                  id="mobile-sheet-unit"
                  data-testid="mobile-unit-selector"
                  value={selectedUnitId}
                  onChange={(e) => handleSelectUnit(e.target.value, false)}
                  className="w-full min-h-[44px] px-3 py-2 text-xs font-medium bg-white text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                >
                  <option value={ALL_UNITS_ID}>{t(lang, 'allUnitsOption')}</option>
                  {units
                    .filter((u) => u.active || u.id === selectedUnitId)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} · {u.name}
                        {!u.active ? (lang === 'hi' ? ' (निष्क्रिय)' : ' (Inactive)') : ''}
                      </option>
                    ))}
                </select>
              </div>

              {/* All ERP Modules Grid */}
              <nav aria-label="Mobile modules navigation" className="grid grid-cols-2 gap-2">
                {navItems.map((item) => {
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={`min-h-[48px] flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors text-left ${
                        active
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                            active ? 'text-amber-200' : 'text-amber-700'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Quick Mobile Controls: Role, Admin Login & Offline Mode */}
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="mobile-sheet-role"
                      className="block text-[11px] font-semibold text-slate-500 mb-1"
                    >
                      {t(lang, 'activeRole')}
                    </label>
                    <select
                      id="mobile-sheet-role"
                      value={activeRole}
                      onChange={(e) => {
                        const chosen = e.target.value as UserRole;
                        if (chosen === 'admin' && !isAdminAuthenticated) {
                          setMobileMenuOpen(false);
                        }
                        handleChangeActiveRole(chosen);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-xs font-medium bg-slate-50 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                    >
                      <option value="operator">{t(lang, 'roleOperator')}</option>
                      <option value="approver">{t(lang, 'roleApprover')}</option>
                      <option value="accountant">{t(lang, 'roleAccountant')}</option>
                      <option value="admin">
                        {isAdminAuthenticated
                          ? t(lang, 'roleAdmin')
                          : `${t(lang, 'roleAdmin')} (${lang === 'hi' ? 'लॉगिन आवश्यक' : 'Login Required'})`}
                      </option>
                    </select>
                  </div>

                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => setSimulatedOffline((prev) => !prev)}
                      className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                        isOffline
                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {isOffline ? (
                        <CloudOff className="w-4 h-4 text-amber-700" />
                      ) : (
                        <Cloud className="w-4 h-4 text-emerald-600" />
                      )}
                      <span>{isOffline ? t(lang, 'offlineMode') : t(lang, 'onlineCloud')}</span>
                    </button>
                  </div>
                </div>

                {isAdminAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl border border-slate-200"
                  >
                    <LogOut className="w-4 h-4 text-amber-600" />
                    <span>{lang === 'hi' ? 'एडमिन लॉगआउट' : 'Admin Logout'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleOpenAdminLogin();
                    }}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{lang === 'hi' ? 'एडमिन लॉगिन' : 'Admin Login'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Header (52px mobile / 56px desktop) */}
        <header className="h-[52px] lg:h-14 sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-w-[40px] min-h-[40px] -ml-1 flex items-center justify-center text-slate-700 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src="/pwa-192x192.png"
              alt=""
              className="lg:hidden w-6 h-6 rounded-md border border-slate-200 shrink-0"
            />
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">
                {t(lang, 'brandName')}
              </span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span
                data-testid="header-active-unit"
                className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900 font-extrabold whitespace-nowrap truncate max-w-[220px]"
                title={activeUnit ? `${activeUnit.code} — ${activeUnit.name}` : t(lang, 'allUnitsOption')}
              >
                {activeUnit ? `${activeUnit.code} · ${activeUnit.name}` : lang === 'hi' ? 'सभी यूनिट' : 'All Units'}
              </span>
              <span className="hidden md:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
              aria-label="Toggle language between English and Hindi"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'हिंदी' : 'English'}</span>
            </button>

            <PWAInstallButton lang={lang} variant="header" />

            <button
              type="button"
              onClick={() => setSimulatedOffline((prev) => !prev)}
              aria-label={isOffline ? t(lang, 'goOnline') : t(lang, 'goOffline')}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                isOffline
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {isOffline ? <CloudOff className="w-3.5 h-3.5" /> : <Cloud className="w-3.5 h-3.5 text-emerald-600" />}
              <span>
                {isOffline ? t(lang, 'offlineMode') : t(lang, 'onlineCloud')}
                {syncQueue.length > 0 ? ` (${syncQueue.length})` : ''}
              </span>
            </button>

            {isAdminAuthenticated ? (
              <button
                type="button"
                data-testid="header-admin-logout-btn"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline">{lang === 'hi' ? 'एडमिन' : 'Admin'}</span>
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="header-admin-login-btn"
                onClick={handleOpenAdminLogin}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>{lang === 'hi' ? 'एडमिन लॉगिन' : 'Admin Login'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSection('entries')}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(lang, 'newEntry')}</span>
            </button>
          </div>
        </header>

        {/* Subtle Non-Intrusive Toast Banner */}
        {toastMessage && (
          <div
            role="status"
            className="bg-[#0F172A] text-white text-xs px-4 lg:px-6 py-2 flex items-center justify-between"
          >
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage('')}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-white ml-4"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active Section Viewport */}
        <main className="flex-1 p-3.5 sm:p-4 lg:p-6 pb-20 lg:pb-6 max-w-[1400px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView
              parties={sortedParties}
              entries={unitEntries}
              bills={unitBills}
              expenditures={unitExpenditures}
              machines={unitMachines}
              units={units}
              selectedUnitId={selectedUnitId}
              unitSummaries={unitSummaries}
              totalPendingApprovals={pendingCount}
              fromDate={fromDate}
              toDate={toDate}
              todayIso={TODAY_ISO}
              lang={lang}
              onNavigate={setSection}
              onSelectUnit={(id) => handleSelectUnit(id, false)}
              onOpenManageUnits={activeRole === 'admin' ? handleOpenManageUnits : undefined}
            />
          )}

          {section === 'entries' && (
            <EntryFormView
              parties={visibleParties}
              entries={visibleEntries}
              lang={lang}
              todayIso={TODAY_ISO}
              prefillBarcode={prefillBarcode}
              prefillEntry={prefillEntry}
              prefillMode={prefillMode}
              prefillWeightKg={prefillWeightKg}
              prefillNonce={prefillNonce}
              onOpenScanner={() => setSection('scanner')}
              onShowError={showError}
              onSubmitEntry={handleSubmitEntry}
              onRequestDeleteEntry={handleRequestDeleteEntry}
            />
          )}

          {section === 'machines' && (
            <MachinesView
              machines={unitMachines}
              parties={visibleParties}
              entries={visibleEntries}
              todayIso={TODAY_ISO}
              activeRole={activeRole}
              lang={lang}
              onUpdateMachine={handleUpdateMachine}
              onBulkUpdateSpindles={handleBulkUpdateSpindles}
              onAddMachine={handleAddMachine}
              onRequestDeleteMachine={handleRequestDeleteMachine}
              onExportForecastExcel={handleExportMachineForecastExcel}
            />
          )}

          {section === 'electricLoad' && (
            <ElectricLoadView
              appliances={unitElectricAppliances}
              bills={unitElectricityBills}
              units={units}
              selectedUnitId={selectedUnitId}
              effectiveWriteUnitId={effectiveWriteUnitId}
              activeRole={activeRole}
              lang={lang}
              todayIso={TODAY_ISO}
              onAddAppliance={handleAddElectricAppliance}
              onToggleApplianceStatus={handleToggleElectricApplianceStatus}
              onDeleteAppliance={handleDeleteElectricAppliance}
              onAddBill={handleAddElectricityBill}
              onDeleteBill={handleDeleteElectricityBill}
            />
          )}

          {section === 'factoryLayout' && (
            <FactoryLayoutView
              layouts={factoryLayouts}
              units={units}
              selectedUnitId={selectedUnitId}
              machines={machines}
              electricAppliances={electricAppliances}
              lang={lang}
              role={activeRole}
              onSaveLayout={handleSaveFactoryLayout}
              onSelectUnit={(id) => handleSelectUnit(id, false)}
            />
          )}

          {section === 'reconciliation' && (
            <ReconciliationView
              parties={reconciliationParties}
              entries={visibleEntries}
              bills={visibleBills}
              fromDate={fromDate}
              toDate={toDate}
              onChangeFromDate={setFromDate}
              onChangeToDate={setToDate}
              lang={lang}
            />
          )}

          {section === 'approvals' && (
            <ApprovalsView
              entries={visibleEntries}
              bills={unitBills}
              expenditures={unitExpenditures}
              machines={unitMachines}
              activeRole={activeRole}
              lang={lang}
              onApprove={handleApproveEntry}
              onReject={handleRejectEntry}
              onApproveDeleteEntry={handleApproveDeleteEntry}
              onRejectDeleteEntry={handleRejectDeleteEntry}
              onApproveExpenditure={handleApproveExpenditure}
              onRejectExpenditure={handleRejectExpenditure}
              onApproveDeleteExpenditure={handleApproveDeleteExpenditure}
              onRejectDeleteExpenditure={handleRejectDeleteExpenditure}
              onApproveMachine={handleApproveMachine}
              onRejectMachine={handleRejectMachine}
              onApproveDeleteMachine={handleApproveDeleteMachine}
              onRejectDeleteMachine={handleRejectDeleteMachine}
              onApproveBillPaid={handleApproveBillPaid}
              onRejectBillPaid={handleRejectBillPaid}
            />
          )}

          {section === 'scanner' && (
            <BarcodeView
              entries={visibleEntries}
              lang={lang}
              onShowError={showError}
              onUseBarcodeForEntry={(entry, rawCode) => {
                setPrefillBarcode(rawCode);
                setPrefillEntry(entry);
                setPrefillMode(null);
                setPrefillWeightKg(null);
                setPrefillNonce((n) => n + 1);
                setSection('entries');
              }}
            />
          )}

          {section === 'billing' && (
            <BillingView
              parties={sortedParties}
              billedByParties={billedByParties}
              entries={unitEntries}
              bills={unitBills}
              fromDate={fromDate}
              toDate={toDate}
              todayIso={TODAY_ISO}
              activeRole={activeRole}
              lang={lang}
              onShowError={showError}
              onAddBilledByParty={handleAddBilledByParty}
              onDeleteBilledByParty={handleDeleteBilledByParty}
              onSaveConsolidatedBill={handleSaveConsolidatedMonthlyBill}
              onUpdateBillRates={handleUpdateBillRates}
              onRequestBillPaidApproval={handleRequestBillPaidApproval}
              onApproveBillPaid={handleApproveBillPaid}
              onRejectBillPaid={handleRejectBillPaid}
            />
          )}

          {section === 'expenditures' && (
            <ExpenditureView
              expenditures={unitExpenditures}
              bills={unitBills}
              todayIso={TODAY_ISO}
              activeRole={activeRole}
              lang={lang}
              onShowError={showError}
              onAddExpenditure={handleAddExpenditure}
              onRequestDeleteExpenditure={handleRequestDeleteExpenditure}
            />
          )}

          {section === 'staffHr' && (
            <StaffHrView
              staffMembers={unitStaffMembers}
              attendanceRecords={unitAttendanceRecords}
              salaryPayments={unitSalaryPayments}
              todayIso={TODAY_ISO}
              activeRole={activeRole}
              lang={lang}
              onAddOrUpdateStaff={handleAddOrUpdateStaff}
              onToggleStaffStatus={handleToggleStaffStatus}
              onMarkAttendance={handleMarkAttendance}
              onBulkMarkPresent={handleBulkMarkPresent}
              onUpdateStaffProductionKg={handleUpdateStaffProductionKg}
              onSaveSalaryPayment={handleSaveSalaryPayment}
              onExportPayrollExcel={handleExportStaffPayrollExcel}
              onExportSalarySlipPdf={handleExportSalarySlipPdf}
            />
          )}

          {section === 'clientControl' && isAdminAuthenticated && activeRole === 'admin' && (
            <ClientControlView
              units={units}
              unitSummaries={unitSummaries}
              selectedUnitId={selectedUnitId}
              initialTab={clientControlTab}
              initialTabNonce={clientControlTabNonce}
              parties={sortedParties}
              billedByParties={billedByParties}
              entries={unitEntries}
              bills={unitBills}
              expenditures={unitExpenditures}
              machines={unitMachines}
              activeRole={activeRole}
              todayIso={TODAY_ISO}
              lang={lang}
              onShowError={showError}
              onAddBilledByParty={handleAddBilledByParty}
              onDeleteBilledByParty={handleDeleteBilledByParty}
              onCreateParty={handleCreateParty}
              onUpdateParty={handleUpdateParty}
              onTogglePartyVeto={handleTogglePartyVeto}
              onDeleteEntry={handleDeleteEntry}
              onVetoDeleteExpenditure={handleVetoDeleteExpenditure}
              onVetoDeleteMachine={handleVetoDeleteMachine}
              onSubmitVetoEntry={handleSubmitVetoEntry}
              onCreateVetoBill={handleCreateVetoBill}
              onVetoEditBill={handleVetoEditBill}
              onVetoOverrideBillPayment={handleVetoOverrideBillPayment}
              onVetoDeleteBill={handleVetoDeleteBill}
              onCreateUnit={handleCreateUnit}
              onUpdateUnit={handleUpdateUnit}
              onToggleUnitActive={handleToggleUnitActive}
              onDeleteUnit={handleDeleteUnit}
              onSelectUnit={handleSelectUnit}
            />
          )}

          {section === 'team' && (
            <TeamRolesView
              team={team}
              activeRole={activeRole}
              isAdminAuthenticated={isAdminAuthenticated}
              onChangeActiveRole={handleChangeActiveRole}
              onAddTeamMember={(m) => {
                if (!isAdminAuthenticated || activeRole !== 'admin') return;
                const uid = `staff-${Date.now()}`;
                setTeam((prev) => [...prev, { ...m, uid }]);
                showToast(`Added ${m.displayName} (${m.role})`);
              }}
              onUpdateMemberRole={(uid, nextRole) => {
                if (!isAdminAuthenticated || activeRole !== 'admin') return;
                setTeam((prev) => prev.map((m) => (m.uid === uid ? { ...m, role: nextRole } : m)));
              }}
              authUser={
                authUser
                  ? { uid: authUser.uid, displayName: authUser.displayName, email: authUser.email }
                  : null
              }
              onOpenAdminLogin={handleOpenAdminLogin}
              onSignOut={handleSignOut}
              isOffline={isOffline}
              onToggleOfflineSimulation={() => setSimulatedOffline((prev) => !prev)}
              syncQueue={syncQueue}
              onFlushSyncQueue={() => void flushSyncQueue(true)}
              onClearSyncQueue={() => {
                autoFlushPausedRef.current = false;
                setSyncQueue([]);
                showToast(
                  lang === 'hi'
                    ? 'ऑफलाइन सिंक कतार साफ़ कर दी गई।'
                    : 'Cleared offline sync queue.'
                );
              }}
              isSyncing={isSyncing}
              totalStoredRecords={totalStoredRecords}
              isClearingStore={isClearingStore}
              onClearAllStoreData={handleClearAllStoreData}
              lang={lang}
            />
          )}
        </main>
      </div>

      {/* Android Thumb-Zone Bottom Navigation Bar (58px + safe-area) */}
      <nav
        aria-label={lang === 'hi' ? 'मोबाइल मुख्य नेविगेशन' : 'Mobile bottom navigation'}
        data-testid="android-bottom-nav"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe no-print"
      >
        <div className="grid grid-cols-5 h-[58px]">
          {[
            {
              id: 'dashboard' as AppSection,
              label: lang === 'hi' ? 'डैशबोर्ड' : 'Home',
              icon: <BarChart3 className="w-5 h-5" />,
            },
            {
              id: 'entries' as AppSection,
              label: lang === 'hi' ? 'एंट्री' : 'Entries',
              icon: <Repeat className="w-5 h-5" />,
            },
            {
              id: 'machines' as AppSection,
              label: lang === 'hi' ? 'मशीन' : 'Machines',
              icon: <Cog className="w-5 h-5" />,
            },
            {
              id: 'staffHr' as AppSection,
              label: lang === 'hi' ? 'स्टाफ' : 'Staff',
              icon: <UserCheck className="w-5 h-5" />,
            },
          ].map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSection(tab.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={active ? 'page' : undefined}
                data-testid={`bottom-tab-${tab.id}`}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#1D4ED8] font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-3 h-0.5 bg-[#1D4ED8] rounded-b-full" />
                )}
                {tab.icon}
                <span className="text-[10px] leading-tight tracking-tight truncate max-w-full px-1">
                  {tab.label}
                </span>
              </button>
            );
          })}

          {(() => {
            const moreActive = !['dashboard', 'entries', 'machines', 'staffHr'].includes(section);
            const moreBadge = pendingCount;
            return (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                data-testid="bottom-tab-more"
                aria-expanded={mobileMenuOpen}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  moreActive || mobileMenuOpen
                    ? 'text-[#1D4ED8] font-semibold'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {moreActive && (
                  <span className="absolute top-0 inset-x-3 h-0.5 bg-[#1D4ED8] rounded-b-full" />
                )}
                <span className="relative">
                  <LayoutGrid className="w-5 h-5" />
                  {moreBadge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold font-mono flex items-center justify-center tabular-nums">
                      {moreBadge > 99 ? '99+' : moreBadge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] leading-tight tracking-tight">
                  {lang === 'hi' ? 'अन्य' : 'More'}
                </span>
              </button>
            );
          })()}
        </div>
      </nav>

      {/* Admin-Only Login Modal */}
      <AdminLoginModal
        open={adminLoginModalOpen}
        isSigningIn={isAdminSigningIn}
        errorMessage={adminLoginError}
        lang={lang}
        onSignInAdmin={handleSignInGoogle}
        onClose={() => {
          setAdminLoginError('');
          setAdminLoginModalOpen(false);
        }}
      />

      {/* Global Error Popup Modal */}
      <ErrorPopup error={errorModal} lang={lang} onClose={() => setErrorModal(null)} />
    </div>
  );
}
