import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { Tables, TablesInsert, TablesUpdate } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase";
import { useUser } from "@/features/auth/AuthProvider";
import { parseRules, type RuleDefinition, type RuleSource } from "./rules";

// Text columns with CHECK constraints, narrowed to their allowed values.
export type TaxYear = Omit<Tables<"tax_years">, "residency" | "marital_status" | "status"> & {
  residency: "resident" | "non_resident";
  marital_status: "single" | "married" | "divorced" | "widowed";
  status: "draft" | "filed";
};
export type TaxIncome = Omit<Tables<"tax_income_items">, "kind"> & { kind: "employment" | "business" | "rental" | "interest" | "dividend" | "pension" | "other" };
export type TaxClaim = Tables<"tax_relief_claims"> & { documents: { document_id: string; workspace_id: string }[] };
export type TaxPayment = Omit<Tables<"tax_payments">, "kind"> & { kind: "pcb" | "instalment" | "zakat" | "other" };
export type RuleSetRow = Tables<"tax_rule_sets">;

export interface RuleSet {
  id: string;
  yearOfAssessment: number;
  version: number;
  status: RuleSetRow["status"];
  verifiedOn: string | null;
  notes: string | null;
  sources: RuleSource[];
  rules: RuleDefinition | null;
  /** Set when the stored definition fails validation; such a rule set is never used. */
  invalid: string | null;
}

/** Tax data belongs to the person, not a workspace: keys are per user. */
function useTaxKey() {
  const user = useUser();
  const qc = useQueryClient();
  const key = useCallback((...parts: unknown[]) => ["tax", user.id, ...parts] as const, [user.id]);
  // Not awaited: a save is done once the database has it (see useWs).
  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["tax", user.id] });
  }, [qc, user.id]);
  return { userId: user.id, key, invalidate };
}

export function toRuleSet(r: RuleSetRow): RuleSet {
  const parsed = parseRules(r.definition);
  const sources = Array.isArray(r.sources) ? (r.sources as unknown as RuleSource[]) : [];
  return {
    id: r.id,
    yearOfAssessment: r.year_of_assessment,
    version: r.version,
    status: r.status,
    verifiedOn: r.verified_on,
    notes: r.notes,
    sources,
    rules: parsed.ok && parsed.rules.yearOfAssessment === r.year_of_assessment ? parsed.rules : null,
    invalid: parsed.ok ? (parsed.rules.yearOfAssessment === r.year_of_assessment ? null : "year mismatch") : parsed.error,
  };
}

export function useRuleSets() {
  const { key } = useTaxKey();
  return useQuery({
    queryKey: key("rule-sets"),
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("tax_rule_sets").select("*").order("year_of_assessment", { ascending: false }).order("version", { ascending: false });
      if (error) throw error;
      return (data ?? []).map(toRuleSet);
    },
  });
}

/**
 * The rule set to calculate with: the one pinned to a filed year, otherwise the
 * newest VERIFIED and valid version for that YA. Never a draft.
 */
export function pickRuleSet(all: RuleSet[] | undefined, year: Pick<TaxYear, "year_of_assessment" | "rule_set_id">): RuleSet | null {
  if (!all) return null;
  if (year.rule_set_id) return all.find((r) => r.id === year.rule_set_id) ?? null;
  return all.find((r) => r.yearOfAssessment === year.year_of_assessment && r.status === "verified" && r.rules) ?? null;
}

export function useTaxYears() {
  const { key, userId } = useTaxKey();
  return useQuery({
    queryKey: key("years"),
    queryFn: async () => {
      const { data, error } = await getSupabase().from("tax_years").select("*").eq("user_id", userId).order("year_of_assessment", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TaxYear[];
    },
  });
}

export function useTaxYearDetail(yearId: string | undefined) {
  const { key } = useTaxKey();
  return useQuery({
    queryKey: key("year", yearId),
    enabled: !!yearId,
    queryFn: async () => {
      const sb = getSupabase();
      const [inc, cl, pay] = await Promise.all([
        sb.from("tax_income_items").select("*").eq("tax_year_id", yearId!).order("created_at"),
        sb.from("tax_relief_claims").select("*, documents:tax_claim_documents(document_id, workspace_id)").eq("tax_year_id", yearId!).order("created_at"),
        sb.from("tax_payments").select("*").eq("tax_year_id", yearId!).order("paid_on", { nullsFirst: false }).order("created_at"),
      ]);
      for (const r of [inc, cl, pay]) if (r.error) throw r.error;
      return { incomes: (inc.data ?? []) as TaxIncome[], claims: (cl.data ?? []) as TaxClaim[], payments: (pay.data ?? []) as TaxPayment[] };
    },
  });
}

export function useCreateTaxYear() {
  const { invalidate } = useTaxKey();
  return useMutation({
    mutationFn: async (input: Omit<TablesInsert<"tax_years">, "user_id">) => {
      const { data, error } = await getSupabase().from("tax_years").insert(input).select().single();
      if (error) throw error;
      return data as TaxYear;
    },
    onSuccess: invalidate,
  });
}

export function useUpdateTaxYear() {
  const { invalidate } = useTaxKey();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: TablesUpdate<"tax_years"> }) => {
      const { error } = await getSupabase().from("tax_years").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteTaxYear() {
  const { invalidate } = useTaxKey();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from("tax_years").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

type Table = "tax_income_items" | "tax_relief_claims" | "tax_payments";

/** Insert/update/delete for the three per-year lists. Amounts are decimal strings. */
export function useTaxRow(table: Table) {
  const { invalidate } = useTaxKey();
  const save = useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: Record<string, unknown> }) => {
      // The three tables share id/insert/update shapes; typed as one to keep this generic.
      const from = () => getSupabase().from(table as "tax_payments");
      if (id) {
        const { error } = await from().update(values as never).eq("id", id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await from().insert(values as never).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().from(table as "tax_payments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
  return { save, remove };
}

export function useLinkClaimDocument() {
  const { invalidate } = useTaxKey();
  return useMutation({
    mutationFn: async ({ claimId, documentId, workspaceId, link }: { claimId: string; documentId: string; workspaceId: string; link: boolean }) => {
      const sb = getSupabase();
      const { error } = link
        ? await sb.from("tax_claim_documents").insert({ claim_id: claimId, document_id: documentId, workspace_id: workspaceId })
        : await sb.from("tax_claim_documents").delete().eq("claim_id", claimId).eq("document_id", documentId);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

/** Summary (incl. net profit = normal income − normal expenses) of a workspace for a calendar year. */
export async function fetchBusinessProfit(workspaceId: string, year: number) {
  const { data, error } = await getSupabase().rpc("period_summary", { _workspace_id: workspaceId, _from: `${year}-01-01`, _to: `${year}-12-31` });
  if (error) throw error;
  return data?.[0] ?? null;
}

/** Receipts/documents in a workspace (most recent first) for linking as evidence. */
export function useEvidenceDocuments(workspaceId: string | undefined, year: number) {
  const { key } = useTaxKey();
  return useQuery({
    queryKey: key("evidence-docs", workspaceId, year),
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("document_list")
        .select("id, workspace_id, title, document_date, total, doc_type")
        .eq("workspace_id", workspaceId!)
        .gte("document_date", `${year - 1}-01-01`)
        .lte("document_date", `${year + 1}-12-31`)
        .order("document_date", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
}
