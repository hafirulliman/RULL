export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      accounts: {
        Row: {
          archived_at: string | null;
          color: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          id: string;
          include_in_total: boolean;
          name: string;
          opening_balance: number;
          opening_date: string;
          sort_order: number;
          type: Database["public"]["Enums"]["account_type"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency: string;
          id?: string;
          include_in_total?: boolean;
          name: string;
          opening_balance?: number;
          opening_date?: string;
          sort_order?: number;
          type: Database["public"]["Enums"]["account_type"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          id?: string;
          include_in_total?: boolean;
          name?: string;
          opening_balance?: number;
          opening_date?: string;
          sort_order?: number;
          type?: Database["public"]["Enums"]["account_type"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accounts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: string;
          metadata: NonNullable<Json>;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: string;
          metadata?: NonNullable<Json>;
          workspace_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          workspace_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "activity_logs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      budgets: {
        Row: {
          alert_percent: number;
          amount: number;
          category_id: string | null;
          created_at: string;
          id: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          alert_percent?: number;
          amount: number;
          category_id?: string | null;
          created_at?: string;
          id?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          alert_percent?: number;
          amount?: number;
          category_id?: string | null;
          created_at?: string;
          id?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "budgets_category_id_workspace_id_fkey";
            columns: ["category_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "budgets_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          archived_at: string | null;
          color: string | null;
          created_at: string;
          icon: string | null;
          id: string;
          kind: Database["public"]["Enums"]["category_kind"];
          name: string;
          sort_order: number;
          treatment: Database["public"]["Enums"]["report_treatment"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          icon?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["category_kind"];
          name: string;
          sort_order?: number;
          treatment?: Database["public"]["Enums"]["report_treatment"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          color?: string | null;
          created_at?: string;
          icon?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["category_kind"];
          name?: string;
          sort_order?: number;
          treatment?: Database["public"]["Enums"]["report_treatment"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "categories_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      document_files: {
        Row: {
          created_at: string;
          created_by: string | null;
          document_id: string;
          height: number | null;
          id: string;
          mime_type: string;
          original_name: string;
          sha256: string;
          size_bytes: number;
          storage_path: string;
          thumb_path: string | null;
          width: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          document_id: string;
          height?: number | null;
          id?: string;
          mime_type: string;
          original_name: string;
          sha256: string;
          size_bytes: number;
          storage_path: string;
          thumb_path?: string | null;
          width?: number | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          document_id?: string;
          height?: number | null;
          id?: string;
          mime_type?: string;
          original_name?: string;
          sha256?: string;
          size_bytes?: number;
          storage_path?: string;
          thumb_path?: string | null;
          width?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_files_document_id_workspace_id_fkey";
            columns: ["document_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "document_list";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "document_files_document_id_workspace_id_fkey";
            columns: ["document_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id", "workspace_id"];
          },
        ];
      };
      documents: {
        Row: {
          created_at: string;
          created_by: string | null;
          currency: string | null;
          doc_type: Database["public"]["Enums"]["document_type"];
          document_date: string;
          id: string;
          notes: string | null;
          title: string | null;
          total: number | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          currency?: string | null;
          doc_type?: Database["public"]["Enums"]["document_type"];
          document_date?: string;
          id?: string;
          notes?: string | null;
          title?: string | null;
          total?: number | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          currency?: string | null;
          doc_type?: Database["public"]["Enums"]["document_type"];
          document_date?: string;
          id?: string;
          notes?: string | null;
          title?: string | null;
          total?: number | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "documents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      exchange_rates: {
        Row: {
          created_at: string;
          created_by: string | null;
          currency: string;
          effective_date: string;
          id: string;
          note: string | null;
          rate: number;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          currency: string;
          effective_date?: string;
          id?: string;
          note?: string | null;
          rate: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          effective_date?: string;
          id?: string;
          note?: string | null;
          rate?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exchange_rates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          display_name: string;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          display_name: string;
          id: string;
          updated_at?: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          display_name?: string;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      recurring_transactions: {
        Row: {
          account_id: string;
          amount: number;
          category_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          end_date: string | null;
          frequency: Database["public"]["Enums"]["recurrence_frequency"];
          id: string;
          interval_count: number;
          next_due_date: string | null;
          notes: string | null;
          occurrences_done: number;
          paused: boolean;
          start_date: string;
          transfer_account_id: string | null;
          transfer_amount: number | null;
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          amount: number;
          category_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description: string;
          end_date?: string | null;
          frequency: Database["public"]["Enums"]["recurrence_frequency"];
          id?: string;
          interval_count?: number;
          next_due_date?: string | null;
          notes?: string | null;
          occurrences_done?: number;
          paused?: boolean;
          start_date: string;
          transfer_account_id?: string | null;
          transfer_amount?: number | null;
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          amount?: number;
          category_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          end_date?: string | null;
          frequency?: Database["public"]["Enums"]["recurrence_frequency"];
          id?: string;
          interval_count?: number;
          next_due_date?: string | null;
          notes?: string | null;
          occurrences_done?: number;
          paused?: boolean;
          start_date?: string;
          transfer_account_id?: string | null;
          transfer_amount?: number | null;
          type?: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recurring_transactions_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "account_balances";
            referencedColumns: ["account_id", "workspace_id"];
          },
          {
            foreignKeyName: "recurring_transactions_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "recurring_transactions_category_id_workspace_id_fkey";
            columns: ["category_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "recurring_transactions_transfer_account_id_workspace_id_fkey";
            columns: ["transfer_account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "account_balances";
            referencedColumns: ["account_id", "workspace_id"];
          },
          {
            foreignKeyName: "recurring_transactions_transfer_account_id_workspace_id_fkey";
            columns: ["transfer_account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "recurring_transactions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      tags: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tags_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      tax_claim_documents: {
        Row: {
          claim_id: string;
          created_at: string;
          document_id: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          claim_id: string;
          created_at?: string;
          document_id: string;
          user_id?: string;
          workspace_id: string;
        };
        Update: {
          claim_id?: string;
          created_at?: string;
          document_id?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tax_claim_documents_claim_id_user_id_fkey";
            columns: ["claim_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "tax_relief_claims";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "tax_claim_documents_document_id_workspace_id_fkey";
            columns: ["document_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "document_list";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "tax_claim_documents_document_id_workspace_id_fkey";
            columns: ["document_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id", "workspace_id"];
          },
        ];
      };
      tax_income_items: {
        Row: {
          amount: number;
          created_at: string;
          description: string;
          id: string;
          kind: string;
          notes: string | null;
          source_from: string | null;
          source_to: string | null;
          source_workspace_id: string | null;
          tax_year_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          description: string;
          id?: string;
          kind: string;
          notes?: string | null;
          source_from?: string | null;
          source_to?: string | null;
          source_workspace_id?: string | null;
          tax_year_id: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          description?: string;
          id?: string;
          kind?: string;
          notes?: string | null;
          source_from?: string | null;
          source_to?: string | null;
          source_workspace_id?: string | null;
          tax_year_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tax_income_items_source_workspace_id_fkey";
            columns: ["source_workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tax_income_items_tax_year_id_user_id_fkey";
            columns: ["tax_year_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "tax_years";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      tax_payments: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          kind: string;
          notes: string | null;
          paid_on: string | null;
          reference: string | null;
          tax_year_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          kind: string;
          notes?: string | null;
          paid_on?: string | null;
          reference?: string | null;
          tax_year_id: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          kind?: string;
          notes?: string | null;
          paid_on?: string | null;
          reference?: string | null;
          tax_year_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tax_payments_tax_year_id_user_id_fkey";
            columns: ["tax_year_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "tax_years";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      tax_relief_claims: {
        Row: {
          amount: number;
          confirmed: boolean;
          created_at: string;
          description: string | null;
          id: string;
          notes: string | null;
          relief_code: string;
          tax_year_id: string;
          units: number | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number;
          confirmed?: boolean;
          created_at?: string;
          description?: string | null;
          id?: string;
          notes?: string | null;
          relief_code: string;
          tax_year_id: string;
          units?: number | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          amount?: number;
          confirmed?: boolean;
          created_at?: string;
          description?: string | null;
          id?: string;
          notes?: string | null;
          relief_code?: string;
          tax_year_id?: string;
          units?: number | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tax_relief_claims_tax_year_id_user_id_fkey";
            columns: ["tax_year_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "tax_years";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      tax_rule_sets: {
        Row: {
          created_at: string;
          definition: NonNullable<Json>;
          id: string;
          notes: string | null;
          sources: NonNullable<Json>;
          status: string;
          verified_on: string | null;
          version: number;
          year_of_assessment: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          definition: NonNullable<Json>;
          id?: string;
          notes?: string | null;
          sources?: NonNullable<Json>;
          status: string;
          verified_on?: string | null;
          version?: number;
          year_of_assessment: number;
        };
        Update: {
          created_at?: string;
          definition?: NonNullable<Json>;
          id?: string;
          notes?: string | null;
          sources?: NonNullable<Json>;
          status?: string;
          verified_on?: string | null;
          version?: number;
          year_of_assessment?: number;
        };
        Relationships: [];
      };
      tax_years: {
        Row: {
          created_at: string;
          filed_on: string | null;
          id: string;
          is_disabled: boolean;
          marital_status: string;
          notes: string | null;
          residency: string;
          rule_set_id: string | null;
          spouse_disabled: boolean;
          spouse_no_income: boolean;
          status: string;
          updated_at: string;
          user_id: string;
          year_of_assessment: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          filed_on?: string | null;
          id?: string;
          is_disabled?: boolean;
          marital_status?: string;
          notes?: string | null;
          residency?: string;
          rule_set_id?: string | null;
          spouse_disabled?: boolean;
          spouse_no_income?: boolean;
          status?: string;
          updated_at?: string;
          user_id?: string;
          year_of_assessment: number;
        };
        Update: {
          created_at?: string;
          filed_on?: string | null;
          id?: string;
          is_disabled?: boolean;
          marital_status?: string;
          notes?: string | null;
          residency?: string;
          rule_set_id?: string | null;
          spouse_disabled?: boolean;
          spouse_no_income?: boolean;
          status?: string;
          updated_at?: string;
          user_id?: string;
          year_of_assessment?: number;
        };
        Relationships: [
          {
            foreignKeyName: "tax_years_rule_set_id_fkey";
            columns: ["rule_set_id"];
            isOneToOne: false;
            referencedRelation: "tax_rule_sets";
            referencedColumns: ["id"];
          },
        ];
      };
      transaction_documents: {
        Row: {
          created_at: string;
          created_by: string | null;
          document_id: string;
          transaction_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          document_id: string;
          transaction_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          document_id?: string;
          transaction_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transaction_documents_document_id_workspace_id_fkey";
            columns: ["document_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "document_list";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transaction_documents_document_id_workspace_id_fkey";
            columns: ["document_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transaction_documents_transaction_id_workspace_id_fkey";
            columns: ["transaction_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transaction_documents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      transaction_tags: {
        Row: {
          tag_id: string;
          transaction_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          tag_id: string;
          transaction_id: string;
          workspace_id: string;
        };
        Update: {
          tag_id?: string;
          transaction_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transaction_tags_tag_id_workspace_id_fkey";
            columns: ["tag_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transaction_tags_transaction_id_workspace_id_fkey";
            columns: ["transaction_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transaction_tags_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      transactions: {
        Row: {
          account_id: string;
          amount: number;
          category_id: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          date: string;
          description: string;
          id: string;
          notes: string | null;
          occurrence_date: string | null;
          recurring_id: string | null;
          transfer_account_id: string | null;
          transfer_amount: number | null;
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          amount: number;
          category_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency: string;
          date: string;
          description: string;
          id?: string;
          notes?: string | null;
          occurrence_date?: string | null;
          recurring_id?: string | null;
          transfer_account_id?: string | null;
          transfer_amount?: number | null;
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          amount?: number;
          category_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          date?: string;
          description?: string;
          id?: string;
          notes?: string | null;
          occurrence_date?: string | null;
          recurring_id?: string | null;
          transfer_account_id?: string | null;
          transfer_amount?: number | null;
          type?: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transactions_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "account_balances";
            referencedColumns: ["account_id", "workspace_id"];
          },
          {
            foreignKeyName: "transactions_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transactions_category_id_workspace_id_fkey";
            columns: ["category_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transactions_recurring_id_workspace_id_fkey";
            columns: ["recurring_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "recurring_transactions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transactions_transfer_account_id_workspace_id_fkey";
            columns: ["transfer_account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "account_balances";
            referencedColumns: ["account_id", "workspace_id"];
          },
          {
            foreignKeyName: "transactions_transfer_account_id_workspace_id_fkey";
            columns: ["transfer_account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "transactions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      user_preferences: {
        Row: {
          created_at: string;
          default_currency: string;
          last_workspace_id: string | null;
          locale: string;
          notifications: NonNullable<Json>;
          theme: Database["public"]["Enums"]["theme_preference"];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          default_currency?: string;
          last_workspace_id?: string | null;
          locale?: string;
          notifications?: NonNullable<Json>;
          theme?: Database["public"]["Enums"]["theme_preference"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          default_currency?: string;
          last_workspace_id?: string | null;
          locale?: string;
          notifications?: NonNullable<Json>;
          theme?: Database["public"]["Enums"]["theme_preference"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_preferences_last_workspace_id_fkey";
            columns: ["last_workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          created_at: string;
          role: Database["public"]["Enums"]["workspace_role"];
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          role: Database["public"]["Enums"]["workspace_role"];
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          role?: Database["public"]["Enums"]["workspace_role"];
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          base_currency: string;
          created_at: string;
          id: string;
          kind: Database["public"]["Enums"]["workspace_kind"];
          name: string;
          owner_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          base_currency?: string;
          created_at?: string;
          id?: string;
          kind: Database["public"]["Enums"]["workspace_kind"];
          name: string;
          owner_id: string;
          updated_at?: string;
        };
        Update: {
          base_currency?: string;
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["workspace_kind"];
          name?: string;
          owner_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      account_balances: {
        Row: {
          account_id: string;
          balance: number | null;
          currency: string;
          opening_balance: number;
          transaction_count: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "accounts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      account_ledger: {
        Row: {
          account_id: string | null;
          date: string | null;
          delta: number | null;
          transaction_id: string | null;
          workspace_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      document_list: {
        Row: {
          cover_mime: string | null;
          cover_path: string | null;
          cover_thumb_path: string | null;
          created_at: string;
          created_by: string | null;
          currency: string | null;
          doc_type: Database["public"]["Enums"]["document_type"];
          document_date: string;
          file_count: number;
          id: string;
          link_count: number;
          notes: string | null;
          title: string | null;
          total: number | null;
          total_bytes: number;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "documents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      budget_progress: {
        Args: { _month: string; _workspace_id: string };
        Returns: {
          alert_percent: number;
          amount: number;
          budget_id: string;
          category_id: string;
          category_name: string;
          color: string;
          currency: string;
          icon: string;
          percent: number;
          remaining: number;
          spent: number;
        }[];
      };
      category_totals: {
        Args: {
          _from: string;
          _kind: Database["public"]["Enums"]["category_kind"];
          _to: string;
          _workspace_id: string;
        };
        Returns: {
          category_id: string;
          color: string;
          currency: string;
          icon: string;
          name: string;
          total: number;
          transaction_count: number;
        }[];
      };
      create_workspace: {
        Args: {
          _base_currency?: string;
          _kind?: Database["public"]["Enums"]["workspace_kind"];
          _name: string;
        };
        Returns: {
          base_currency: string;
          created_at: string;
          id: string;
          kind: Database["public"]["Enums"]["workspace_kind"];
          name: string;
          owner_id: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "workspaces";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      log_export: {
        Args: {
          _format: string;
          _from: string;
          _report: string;
          _to: string;
          _workspace_id: string;
        };
        Returns: undefined;
      };
      monthly_totals: {
        Args: { _from: string; _to: string; _workspace_id: string };
        Returns: {
          currency: string;
          expense: number;
          income: number;
          month: string;
        }[];
      };
      period_summary: {
        Args: { _from: string; _to: string; _workspace_id: string };
        Returns: {
          currency: string;
          expense: number;
          income: number;
          net: number;
          owner_contributions: number;
          owner_drawings: number;
          transaction_count: number;
        }[];
      };
      post_recurring: { Args: { _recurring_id: string; _through?: string }; Returns: number };
      recurrence_date: {
        Args: {
          _frequency: Database["public"]["Enums"]["recurrence_frequency"];
          _interval: number;
          _n: number;
          _start: string;
        };
        Returns: string;
      };
      report_account_activity: {
        Args: { _from: string; _to: string; _workspace_id: string };
        Returns: {
          account_id: string;
          archived: boolean;
          closing: number;
          currency: string;
          money_in: number;
          money_out: number;
          name: string;
          opening: number;
          transaction_count: number;
          transfers_in: number;
          transfers_out: number;
          type: Database["public"]["Enums"]["account_type"];
        }[];
      };
      report_lines: {
        Args: { _from: string; _to: string; _workspace_id: string };
        Returns: {
          category_id: string;
          color: string;
          currency: string;
          icon: string;
          name: string;
          total: number;
          transaction_count: number;
          treatment: Database["public"]["Enums"]["report_treatment"];
          type: Database["public"]["Enums"]["transaction_type"];
        }[];
      };
      set_transaction_tags: {
        Args: { _names: string[]; _transaction_id: string };
        Returns: undefined;
      };
      skip_recurring: { Args: { _recurring_id: string }; Returns: string };
    };
    Enums: {
      account_type:
        | "cash"
        | "bank"
        | "savings"
        | "ewallet"
        | "credit_card"
        | "loan"
        | "investment"
        | "other";
      category_kind: "income" | "expense";
      document_type: "receipt" | "invoice" | "bill" | "statement" | "tax" | "other";
      recurrence_frequency: "daily" | "weekly" | "monthly" | "yearly";
      report_treatment: "normal" | "owner_drawing" | "owner_contribution" | "excluded";
      theme_preference: "system" | "light" | "dark";
      transaction_type: "income" | "expense" | "transfer";
      workspace_kind: "personal" | "business";
      workspace_role: "owner" | "admin" | "editor" | "viewer";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      account_type: [
        "cash",
        "bank",
        "savings",
        "ewallet",
        "credit_card",
        "loan",
        "investment",
        "other",
      ],
      category_kind: ["income", "expense"],
      document_type: ["receipt", "invoice", "bill", "statement", "tax", "other"],
      recurrence_frequency: ["daily", "weekly", "monthly", "yearly"],
      report_treatment: ["normal", "owner_drawing", "owner_contribution", "excluded"],
      theme_preference: ["system", "light", "dark"],
      transaction_type: ["income", "expense", "transfer"],
      workspace_kind: ["personal", "business"],
      workspace_role: ["owner", "admin", "editor", "viewer"],
    },
  },
} as const;
