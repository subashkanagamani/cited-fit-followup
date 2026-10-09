export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      activities: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          kind: string
          owner_id: string | null
          summary: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          kind: string
          owner_id?: string | null
          summary: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          kind?: string
          owner_id?: string | null
          summary?: string
          updated_at?: string
        }
        Relationships: []
      }
      automations: {
        Row: {
          action_type: string
          action_value: string
          actions: Json
          conditions: Json
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          last_run_at: string | null
          name: string
          owner_id: string | null
          run_count: number
          trigger_type: string
          updated_at: string
        }
        Insert: {
          action_type?: string
          action_value?: string
          actions?: Json
          conditions?: Json
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name: string
          owner_id?: string | null
          run_count?: number
          trigger_type?: string
          updated_at?: string
        }
        Update: {
          action_type?: string
          action_value?: string
          actions?: Json
          conditions?: Json
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name?: string
          owner_id?: string | null
          run_count?: number
          trigger_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      campaign_recipients: {
        Row: {
          address: string
          campaign_id: string
          channel: string
          contact_id: string | null
          created_at: string
          error: string | null
          id: string
          provider_message_id: string | null
          sent_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          address: string
          campaign_id: string
          channel: string
          contact_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          provider_message_id?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string
          campaign_id?: string
          channel?: string
          contact_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          provider_message_id?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          city: string | null
          country: string | null
          created_at: string
          description: string | null
          employees: number | null
          id: string
          industry: string | null
          linkedin_url: string | null
          name: string
          owner_id: string | null
          phone: string | null
          updated_at: string
          website: string | null
        }
        Insert: {
          city?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          employees?: number | null
          id?: string
          industry?: string | null
          linkedin_url?: string | null
          name: string
          owner_id?: string | null
          phone?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          city?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          employees?: number | null
          id?: string
          industry?: string | null
          linkedin_url?: string | null
          name?: string
          owner_id?: string | null
          phone?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      contact_lists: {
        Row: {
          contact_ids: string[]
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string | null
          updated_at: string
        }
        Insert: {
          contact_ids?: string[]
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id?: string | null
          updated_at?: string
        }
        Update: {
          contact_ids?: string[]
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          city: string | null
          company_id: string | null
          country: string | null
          created_at: string
          custom_fields: Json
          email: string | null
          email_opt_in: boolean
          first_name: string
          headline: string | null
          id: string
          job_title: string | null
          last_name: string | null
          lead_score: number
          lifecycle_stage: string
          linkedin_provider_id: string | null
          linkedin_public_id: string | null
          linkedin_status: string
          linkedin_url: string | null
          mobile: string | null
          owner_id: string | null
          phone: string | null
          source: string
          state: string | null
          status: string
          tags: string[]
          time_zone: string | null
          updated_at: string
          whatsapp_opt_in: boolean
        }
        Insert: {
          city?: string | null
          company_id?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          email?: string | null
          email_opt_in?: boolean
          first_name: string
          headline?: string | null
          id?: string
          job_title?: string | null
          last_name?: string | null
          lead_score?: number
          lifecycle_stage?: string
          linkedin_provider_id?: string | null
          linkedin_public_id?: string | null
          linkedin_status?: string
          linkedin_url?: string | null
          mobile?: string | null
          owner_id?: string | null
          phone?: string | null
          source?: string
          state?: string | null
          status?: string
          tags?: string[]
          time_zone?: string | null
          updated_at?: string
          whatsapp_opt_in?: boolean
        }
        Update: {
          city?: string | null
          company_id?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: Json
          email?: string | null
          email_opt_in?: boolean
          first_name?: string
          headline?: string | null
          id?: string
          job_title?: string | null
          last_name?: string | null
          lead_score?: number
          lifecycle_stage?: string
          linkedin_provider_id?: string | null
          linkedin_public_id?: string | null
          linkedin_status?: string
          linkedin_url?: string | null
          mobile?: string | null
          owner_id?: string | null
          phone?: string | null
          source?: string
          state?: string | null
          status?: string
          tags?: string[]
          time_zone?: string | null
          updated_at?: string
          whatsapp_opt_in?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_fields: {
        Row: {
          created_at: string
          entity_type: string
          field_key: string
          field_type: string
          id: string
          label: string
          options: string[]
          owner_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          entity_type?: string
          field_key: string
          field_type?: string
          id?: string
          label: string
          options?: string[]
          owner_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_type?: string
          field_key?: string
          field_type?: string
          id?: string
          label?: string
          options?: string[]
          owner_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      deals: {
        Row: {
          amount: number
          company_id: string | null
          contact_id: string | null
          created_at: string
          description: string | null
          expected_close_date: string | null
          id: string
          name: string
          owner_id: string | null
          probability: number
          stage: string
          status: string
          updated_at: string
        }
        Insert: {
          amount?: number
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          description?: string | null
          expected_close_date?: string | null
          id?: string
          name: string
          owner_id?: string | null
          probability?: number
          stage?: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          description?: string | null
          expected_close_date?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          probability?: number
          stage?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      email_campaigns: {
        Row: {
          audience_type: string
          body: string
          clicks: number
          created_at: string
          failed: number
          from_name: string
          id: string
          list_id: string | null
          name: string
          opens: number
          owner_id: string | null
          recipients: number
          scheduled_at: string | null
          sent_at: string | null
          status: string
          subject: string
          updated_at: string
        }
        Insert: {
          audience_type?: string
          body?: string
          clicks?: number
          created_at?: string
          failed?: number
          from_name?: string
          id?: string
          list_id?: string | null
          name: string
          opens?: number
          owner_id?: string | null
          recipients?: number
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Update: {
          audience_type?: string
          body?: string
          clicks?: number
          created_at?: string
          failed?: number
          from_name?: string
          id?: string
          list_id?: string | null
          name?: string
          opens?: number
          owner_id?: string | null
          recipients?: number
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          name: string
          owner_id: string | null
          subject: string
          updated_at: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          name: string
          owner_id?: string | null
          subject?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          name?: string
          owner_id?: string | null
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      integrations: {
        Row: {
          config: Json
          provider: string
          secret_ciphertext: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          config?: Json
          provider: string
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: Json
          provider?: string
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      linkedin_accounts: {
        Row: {
          created_at: string
          email: string | null
          expires_at: string | null
          id: string
          member_sub: string
          name: string | null
          picture: string | null
          scopes: string | null
          token_ciphertext: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          expires_at?: string | null
          id?: string
          member_sub: string
          name?: string | null
          picture?: string | null
          scopes?: string | null
          token_ciphertext: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          expires_at?: string | null
          id?: string
          member_sub?: string
          name?: string | null
          picture?: string | null
          scopes?: string | null
          token_ciphertext?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      linkedin_campaigns: {
        Row: {
          automated: boolean
          connected: number
          created_at: string
          end_hour: number
          id: string
          list_id: string | null
          message: string
          name: string
          owner_id: string | null
          replies: number
          requests_sent: number
          scheduled_start: string | null
          sender_account_id: string | null
          skip_duplicates: boolean
          start_hour: number
          status: string
          step_gap_days: number
          steps: string[]
          stop_on_reply: boolean
          timezone: string
          updated_at: string
          work_days: number[]
        }
        Insert: {
          automated?: boolean
          connected?: number
          created_at?: string
          end_hour?: number
          id?: string
          list_id?: string | null
          message?: string
          name: string
          owner_id?: string | null
          replies?: number
          requests_sent?: number
          scheduled_start?: string | null
          sender_account_id?: string | null
          skip_duplicates?: boolean
          start_hour?: number
          status?: string
          step_gap_days?: number
          steps?: string[]
          stop_on_reply?: boolean
          timezone?: string
          updated_at?: string
          work_days?: number[]
        }
        Update: {
          automated?: boolean
          connected?: number
          created_at?: string
          end_hour?: number
          id?: string
          list_id?: string | null
          message?: string
          name?: string
          owner_id?: string | null
          replies?: number
          requests_sent?: number
          scheduled_start?: string | null
          sender_account_id?: string | null
          skip_duplicates?: boolean
          start_hour?: number
          status?: string
          step_gap_days?: number
          steps?: string[]
          stop_on_reply?: boolean
          timezone?: string
          updated_at?: string
          work_days?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      linkedin_enrollments: {
        Row: {
          campaign_id: string
          connected_at: string | null
          contact_id: string
          created_at: string
          id: string
          owner_id: string | null
          replied_at: string | null
          sender_account_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          campaign_id: string
          connected_at?: string | null
          contact_id: string
          created_at?: string
          id?: string
          owner_id?: string | null
          replied_at?: string | null
          sender_account_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          connected_at?: string | null
          contact_id?: string
          created_at?: string
          id?: string
          owner_id?: string | null
          replied_at?: string | null
          sender_account_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_enrollments_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "linkedin_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linkedin_enrollments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      linkedin_posts: {
        Row: {
          account_id: string
          body: string
          created_at: string
          error: string | null
          id: string
          owner_id: string | null
          provider_post_id: string | null
          published_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          account_id: string
          body: string
          created_at?: string
          error?: string | null
          id?: string
          owner_id?: string | null
          provider_post_id?: string | null
          published_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          body?: string
          created_at?: string
          error?: string | null
          id?: string
          owner_id?: string | null
          provider_post_id?: string | null
          published_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      linkedin_runner_leases: {
        Row: {
          expires_at: string
          name: string
          token: string
        }
        Insert: {
          expires_at: string
          name: string
          token: string
        }
        Update: {
          expires_at?: string
          name?: string
          token?: string
        }
        Relationships: []
      }
      linkedin_tasks: {
        Row: {
          action: string
          attempts: number
          automated: boolean
          campaign_id: string
          condition: string
          contact_id: string | null
          created_at: string
          delay_days: number
          done_at: string | null
          due_at: string
          error: string | null
          id: string
          message: string
          owner_id: string | null
          profile_viewed_at: string | null
          sender_account_id: string | null
          status: string
          step_order: number
          updated_at: string
        }
        Insert: {
          action: string
          attempts?: number
          automated?: boolean
          campaign_id: string
          condition?: string
          contact_id?: string | null
          created_at?: string
          delay_days?: number
          done_at?: string | null
          due_at?: string
          error?: string | null
          id?: string
          message?: string
          owner_id?: string | null
          profile_viewed_at?: string | null
          sender_account_id?: string | null
          status?: string
          step_order: number
          updated_at?: string
        }
        Update: {
          action?: string
          attempts?: number
          automated?: boolean
          campaign_id?: string
          condition?: string
          contact_id?: string | null
          created_at?: string
          delay_days?: number
          done_at?: string | null
          due_at?: string
          error?: string | null
          id?: string
          message?: string
          owner_id?: string | null
          profile_viewed_at?: string | null
          sender_account_id?: string | null
          status?: string
          step_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_tasks_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "linkedin_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linkedin_tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          body: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          owner_id: string | null
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          owner_id?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          owner_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      oauth_states: {
        Row: {
          created_at: string
          return_to: string | null
          state: string
          user_id: string
        }
        Insert: {
          created_at?: string
          return_to?: string | null
          state: string
          user_id: string
        }
        Update: {
          created_at?: string
          return_to?: string | null
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
        }
        Relationships: []
      }
      segments: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string | null
          rule_field: string
          rule_op: string
          rule_value: string
          rules: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id?: string | null
          rule_field?: string
          rule_op?: string
          rule_value?: string
          rules?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          rule_field?: string
          rule_op?: string
          rule_value?: string
          rules?: Json
          updated_at?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assignee_id: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          description: string | null
          due_at: string | null
          id: string
          owner_id: string | null
          priority: string
          status: string
          task_type: string
          title: string
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          owner_id?: string | null
          priority?: string
          status?: string
          task_type?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          owner_id?: string | null
          priority?: string
          status?: string
          task_type?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      unipile_accounts: {
        Row: {
          created_at: string
          daily_invites: number
          daily_messages: number
          daily_views: number
          id: string
          last_checked_at: string | null
          last_error: string | null
          min_interval_minutes: number
          name: string | null
          next_action_at: string | null
          paused: boolean
          status: string
          unipile_account_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          daily_invites?: number
          daily_messages?: number
          daily_views?: number
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          min_interval_minutes?: number
          name?: string | null
          next_action_at?: string | null
          paused?: boolean
          status?: string
          unipile_account_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          daily_invites?: number
          daily_messages?: number
          daily_views?: number
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          min_interval_minutes?: number
          name?: string | null
          next_action_at?: string | null
          paused?: boolean
          status?: string
          unipile_account_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_campaigns: {
        Row: {
          audience_type: string
          created_at: string
          delivered: number
          failed: number
          id: string
          list_id: string | null
          message: string
          name: string
          owner_id: string | null
          recipients: number
          replies: number
          scheduled_at: string | null
          sent_at: string | null
          status: string
          template_language: string
          template_name: string
          updated_at: string
        }
        Insert: {
          audience_type?: string
          created_at?: string
          delivered?: number
          failed?: number
          id?: string
          list_id?: string | null
          message?: string
          name: string
          owner_id?: string | null
          recipients?: number
          replies?: number
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          template_language?: string
          template_name?: string
          updated_at?: string
        }
        Update: {
          audience_type?: string
          created_at?: string
          delivered?: number
          failed?: number
          id?: string
          list_id?: string | null
          message?: string
          name?: string
          owner_id?: string | null
          recipients?: number
          replies?: number
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          template_language?: string
          template_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acquire_linkedin_lease: { Args: { _token: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_manager: { Args: { _user_id: string }; Returns: boolean }
      launch_linkedin_campaign: {
        Args: { _campaign: string; _sender?: string }
        Returns: number
      }
      run_automations: {
        Args: {
          _contact_id: string
          _deal_id: string
          _owner: string
          _trigger: string
        }
        Returns: undefined
      }
      update_linkedin_sequence: {
        Args: { _campaign: string; _steps: string[] }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "owner" | "admin" | "employee"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner", "admin", "employee"],
    },
  },
} as const
