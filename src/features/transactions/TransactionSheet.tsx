import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";
import { useAccounts } from "@/features/accounts/api";
import { useCategories } from "@/features/categories/api";
import type { TransactionWithTags } from "./api";
import { TransactionForm, type TransactionDefaults } from "./TransactionForm";

interface SheetState {
  open: boolean;
  existing?: TransactionWithTags;
  defaults?: TransactionDefaults;
  /** Changes on every open so the form starts fresh. */
  nonce: number;
}

interface Ctx {
  openNew: (defaults?: TransactionDefaults) => void;
  openEdit: (t: TransactionWithTags) => void;
}

const TransactionSheetContext = createContext<Ctx | null>(null);

/** One transaction sheet for the whole app: "+" anywhere opens it. */
export function TransactionSheetProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SheetState>({ open: false, nonce: 0 });
  const accounts = useAccounts();
  const categories = useCategories();

  const openNew = useCallback((defaults?: TransactionDefaults) => setState((s) => ({ open: true, defaults, nonce: s.nonce + 1 })), []);
  const openEdit = useCallback((existing: TransactionWithTags) => setState((s) => ({ open: true, existing, nonce: s.nonce + 1 })), []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  const value = useMemo(() => ({ openNew, openEdit }), [openNew, openEdit]);
  const ready = !accounts.isPending && !categories.isPending;

  return (
    <TransactionSheetContext.Provider value={value}>
      {children}
      <Dialog
        open={state.open}
        onClose={close}
        title={state.existing ? "Edit transaction" : "New transaction"}
        className="sm:max-w-lg"
      >
        {ready ? (
          <TransactionForm key={state.nonce} existing={state.existing} defaults={state.defaults} onDone={close} />
        ) : (
          <div className="grid h-40 place-items-center text-muted">
            <Spinner />
          </div>
        )}
      </Dialog>
    </TransactionSheetContext.Provider>
  );
}

export function useTransactionSheet(): Ctx {
  const ctx = useContext(TransactionSheetContext);
  if (!ctx) throw new Error("useTransactionSheet must be used inside <TransactionSheetProvider>");
  return ctx;
}
