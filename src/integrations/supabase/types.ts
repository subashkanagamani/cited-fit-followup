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
    PostgrestVersion: "17.1"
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
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          kind: string
          owner_id?: string | null
          summary: string
          updated_at?: string
          workspace_id?: string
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agencies: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      agency_exclusions: {
        Row: {
          agency_id: string
          created_at: string
          created_by: string
          id: string
          match_field: string
          match_value: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          created_at?: string
          created_by?: string
          id?: string
          match_field: string
          match_value: string
          reason?: string
        }
        Update: {
          agency_id?: string
          created_at?: string
          created_by?: string
          id?: string
          match_field?: string
          match_value?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_exclusions_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_integration_setup: {
        Row: {
          active: boolean
          provider: string
          revision: number
          settings: NonNullable<Json>
          updated_at: string
          updated_by: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          provider: string
          revision?: number
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          provider?: string
          revision?: number
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_integration_setup_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_integration_setup_history: {
        Row: {
          actor_id: string
          created_at: string
          id: string
          provider: string
          revision: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          provider: string
          revision: number
          workspace_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          provider?: string
          revision?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_integration_setup_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_invites: {
        Row: {
          agency_id: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          role: string
          status: string
          token: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string
          role: string
          status?: string
          token?: string
          workspace_id: string
        }
        Update: {
          agency_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          role?: string
          status?: string
          token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_invites_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_invites_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_members: {
        Row: {
          agency_id: string
          created_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          created_at?: string
          role: string
          user_id: string
        }
        Update: {
          agency_id?: string
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_members_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      automations: {
        Row: {
          action_type: string
          action_value: string
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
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
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action_type?: string
          action_value?: string
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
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
          workspace_id?: string
        }
        Update: {
          action_type?: string
          action_value?: string
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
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
          unsubscribe_token_hash: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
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
          unsubscribe_token_hash?: string | null
          updated_at?: string
          workspace_id?: string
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
          unsubscribe_token_hash?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_recipients_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_reviews: {
        Row: {
          approved_snapshot: string | null
          brief: NonNullable<Json>
          campaign_id: string
          channel: string
          id: string
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          revision: number
          state: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          approved_snapshot?: string | null
          brief?: NonNullable<Json>
          campaign_id: string
          channel: string
          id?: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
          state?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          approved_snapshot?: string | null
          brief?: NonNullable<Json>
          campaign_id?: string
          channel?: string
          id?: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
          state?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_reviews_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_chunks: {
        Row: {
          content: string
          created_at: string
          embedding: string | null
          fts: unknown
          id: number
          source_id: string
          title: string | null
          url: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          embedding?: string | null
          fts?: never
          id?: never
          source_id: string
          title?: string | null
          url?: string | null
          workspace_id: string
        }
        Update: {
          content?: string
          created_at?: string
          embedding?: string | null
          fts?: never
          id?: never
          source_id?: string
          title?: string | null
          url?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_chunks_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "chat_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_conversations: {
        Row: {
          assigned_to: string | null
          contact_id: string | null
          created_at: string
          id: string
          ip_hash: string | null
          last_message_at: string
          lead: NonNullable<Json>
          meeting_offered_at: string | null
          page_url: string | null
          qualified: boolean | null
          referrer: string | null
          status: string
          team_unread: number
          token_hash: string
          user_agent: string | null
          utm: NonNullable<Json>
          visitor_id: string
          widget_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          ip_hash?: string | null
          last_message_at?: string
          lead?: NonNullable<Json>
          meeting_offered_at?: string | null
          page_url?: string | null
          qualified?: boolean | null
          referrer?: string | null
          status?: string
          team_unread?: number
          token_hash: string
          user_agent?: string | null
          utm?: NonNullable<Json>
          visitor_id: string
          widget_id: string
          workspace_id: string
        }
        Update: {
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          ip_hash?: string | null
          last_message_at?: string
          lead?: NonNullable<Json>
          meeting_offered_at?: string | null
          page_url?: string | null
          qualified?: boolean | null
          referrer?: string | null
          status?: string
          team_unread?: number
          token_hash?: string
          user_agent?: string | null
          utm?: NonNullable<Json>
          visitor_id?: string
          widget_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_widget_id_fkey"
            columns: ["widget_id"]
            isOneToOne: false
            referencedRelation: "chat_widgets"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          author_id: string | null
          content: string
          conversation_id: string
          created_at: string
          id: number
          meta: NonNullable<Json>
          role: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          content: string
          conversation_id: string
          created_at?: string
          id?: never
          meta?: NonNullable<Json>
          role: string
          workspace_id: string
        }
        Update: {
          author_id?: string | null
          content?: string
          conversation_id?: string
          created_at?: string
          id?: never
          meta?: NonNullable<Json>
          role?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_sources: {
        Row: {
          body: string | null
          chunks: number
          created_at: string
          created_by: string | null
          id: string
          kind: string
          last_error: string | null
          last_synced_at: string | null
          pages: number
          settings: NonNullable<Json>
          status: string
          title: string
          updated_at: string
          url: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          chunks?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          last_error?: string | null
          last_synced_at?: string | null
          pages?: number
          settings?: NonNullable<Json>
          status?: string
          title: string
          updated_at?: string
          url?: string | null
          workspace_id: string
        }
        Update: {
          body?: string | null
          chunks?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          last_error?: string | null
          last_synced_at?: string | null
          pages?: number
          settings?: NonNullable<Json>
          status?: string
          title?: string
          updated_at?: string
          url?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      chat_widgets: {
        Row: {
          accent_color: string | null
          allowed_domains: string[]
          auto_open_seconds: number
          avatar_url: string | null
          booking_rule: string
          booking_url: string | null
          bot_name: string
          capture_mode: string
          color: string
          company_name: string | null
          created_at: string
          created_by: string | null
          enabled: boolean
          greeting: string
          handoff_enabled: boolean
          handoff_hours: NonNullable<Json>
          id: string
          instructions: string
          lead_fields: string[]
          monthly_ai_cap: number
          offline_message: string
          position: string
          public_key: string
          qualify: NonNullable<Json>
          show_branding: boolean
          suggestions: string[]
          tone: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          allowed_domains?: string[]
          auto_open_seconds?: number
          avatar_url?: string | null
          booking_rule?: string
          booking_url?: string | null
          bot_name?: string
          capture_mode?: string
          color?: string
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          greeting?: string
          handoff_enabled?: boolean
          handoff_hours?: NonNullable<Json>
          id?: string
          instructions?: string
          lead_fields?: string[]
          monthly_ai_cap?: number
          offline_message?: string
          position?: string
          public_key?: string
          qualify?: NonNullable<Json>
          show_branding?: boolean
          suggestions?: string[]
          tone?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          accent_color?: string | null
          allowed_domains?: string[]
          auto_open_seconds?: number
          avatar_url?: string | null
          booking_rule?: string
          booking_url?: string | null
          bot_name?: string
          capture_mode?: string
          color?: string
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          greeting?: string
          handoff_enabled?: boolean
          handoff_hours?: NonNullable<Json>
          id?: string
          instructions?: string
          lead_fields?: string[]
          monthly_ai_cap?: number
          offline_message?: string
          position?: string
          public_key?: string
          qualify?: NonNullable<Json>
          show_branding?: boolean
          suggestions?: string[]
          tone?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      client_projects: {
        Row: {
          booking_url: string
          competitors: string[]
          created_at: string
          created_by: string
          defaults: NonNullable<Json>
          id: string
          name: string
          offering_learned_at: string | null
          offering_sources: NonNullable<Json>
          personas: NonNullable<Json>
          profile: NonNullable<Json>
          reply_cc: string[]
          status: string
          updated_at: string
          website: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          booking_url?: string
          competitors?: string[]
          created_at?: string
          created_by?: string
          defaults?: NonNullable<Json>
          id?: string
          name: string
          offering_learned_at?: string | null
          offering_sources?: NonNullable<Json>
          personas?: NonNullable<Json>
          profile?: NonNullable<Json>
          reply_cc?: string[]
          status?: string
          updated_at?: string
          website?: string
          workspace_id?: string
        }
        Update: {
          booking_url?: string
          competitors?: string[]
          created_at?: string
          created_by?: string
          defaults?: NonNullable<Json>
          id?: string
          name?: string
          offering_learned_at?: string | null
          offering_sources?: NonNullable<Json>
          personas?: NonNullable<Json>
          profile?: NonNullable<Json>
          reply_cc?: string[]
          status?: string
          updated_at?: string
          website?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_projects_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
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
          workspace_id: string
        }
        ComputedFields: never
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
          workspace_id?: string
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_inquiries: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string
          name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          status?: string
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
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contact_ids?: string[]
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          contact_ids?: string[]
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_lists_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          city: string | null
          company_id: string | null
          consent_at: string | null
          consent_source: string | null
          country: string | null
          created_at: string
          custom_fields: NonNullable<Json>
          do_not_contact: boolean
          email: string | null
          email_opt_in: boolean
          exclusion_reason: string | null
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
          profile_picture: string | null
          retention_until: string | null
          source: string
          state: string | null
          status: string
          tags: string[]
          time_zone: string | null
          updated_at: string
          whatsapp_opt_in: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          company_id?: string | null
          consent_at?: string | null
          consent_source?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          do_not_contact?: boolean
          email?: string | null
          email_opt_in?: boolean
          exclusion_reason?: string | null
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
          profile_picture?: string | null
          retention_until?: string | null
          source?: string
          state?: string | null
          status?: string
          tags?: string[]
          time_zone?: string | null
          updated_at?: string
          whatsapp_opt_in?: boolean
          workspace_id?: string
        }
        Update: {
          city?: string | null
          company_id?: string | null
          consent_at?: string | null
          consent_source?: string | null
          country?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          do_not_contact?: boolean
          email?: string | null
          email_opt_in?: boolean
          exclusion_reason?: string | null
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
          profile_picture?: string | null
          retention_until?: string | null
          source?: string
          state?: string | null
          status?: string
          tags?: string[]
          time_zone?: string | null
          updated_at?: string
          whatsapp_opt_in?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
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
          workspace_id: string
        }
        ComputedFields: never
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
          workspace_id?: string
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_fields_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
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
          source_campaign_id: string | null
          stage: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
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
          source_campaign_id?: string | null
          stage?: string
          status?: string
          updated_at?: string
          workspace_id?: string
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
          source_campaign_id?: string | null
          stage?: string
          status?: string
          updated_at?: string
          workspace_id?: string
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
          {
            foreignKeyName: "deals_source_campaign_id_fkey"
            columns: ["source_campaign_id"]
            isOneToOne: false
            referencedRelation: "linkedin_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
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
          design: Json | null
          failed: number
          from_name: string
          id: string
          list_id: string | null
          name: string
          opens: number
          owner_id: string | null
          project_id: string | null
          recipients: number
          scheduled_at: string | null
          sent_at: string | null
          status: string
          subject: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          audience_type?: string
          body?: string
          clicks?: number
          created_at?: string
          design?: Json | null
          failed?: number
          from_name?: string
          id?: string
          list_id?: string | null
          name: string
          opens?: number
          owner_id?: string | null
          project_id?: string | null
          recipients?: number
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          audience_type?: string
          body?: string
          clicks?: number
          created_at?: string
          design?: Json | null
          failed?: number
          from_name?: string
          id?: string
          list_id?: string | null
          name?: string
          opens?: number
          owner_id?: string | null
          project_id?: string | null
          recipients?: number
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_project_workspace"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "client_projects"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      email_delivery_events: {
        Row: {
          id: string
          kind: string
          occurred_at: string
          recipient_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          id: string
          kind: string
          occurred_at?: string
          recipient_id: string
          workspace_id: string
        }
        Update: {
          id?: string
          kind?: string
          occurred_at?: string
          recipient_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_delivery_events_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "campaign_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_delivery_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      email_reply_messages: {
        Row: {
          actor_id: string | null
          body: string
          created_at: string
          direction: string
          id: string
          message_at: string
          operation_key: string | null
          provider_id: string | null
          provider_ref: string | null
          sender_email: string
          status: string
          thread_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          body: string
          created_at?: string
          direction: string
          id?: string
          message_at: string
          operation_key?: string | null
          provider_id?: string | null
          provider_ref?: string | null
          sender_email: string
          status: string
          thread_id: string
          workspace_id: string
        }
        Update: {
          actor_id?: string | null
          body?: string
          created_at?: string
          direction?: string
          id?: string
          message_at?: string
          operation_key?: string | null
          provider_id?: string | null
          provider_ref?: string | null
          sender_email?: string
          status?: string
          thread_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_reply_messages_thread_id_workspace_id_fkey"
            columns: ["thread_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "email_reply_threads"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      email_reply_threads: {
        Row: {
          assignee_id: string | null
          classification: string
          contact_id: string
          created_at: string
          draft: string
          draft_inbound_at: string | null
          enrollment_id: string
          id: string
          last_inbound_at: string
          mailbox_id: string
          next_step: string
          preview: string
          provider_thread_id: string
          return_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          stage: string
          subject: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          classification?: string
          contact_id: string
          created_at?: string
          draft?: string
          draft_inbound_at?: string | null
          enrollment_id: string
          id?: string
          last_inbound_at: string
          mailbox_id: string
          next_step?: string
          preview?: string
          provider_thread_id: string
          return_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          stage?: string
          subject?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          assignee_id?: string | null
          classification?: string
          contact_id?: string
          created_at?: string
          draft?: string
          draft_inbound_at?: string | null
          enrollment_id?: string
          id?: string
          last_inbound_at?: string
          mailbox_id?: string
          next_step?: string
          preview?: string
          provider_thread_id?: string
          return_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          stage?: string
          subject?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_reply_threads_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_reply_threads_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "email_sequence_enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_reply_threads_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_reply_threads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      email_sequence_enrollments: {
        Row: {
          contact_id: string
          created_at: string
          current_step: number
          enrolled_by: string
          id: string
          last_error: string | null
          last_sent_at: string | null
          mailbox_id: string
          next_due_at: string
          replied_at: string | null
          sequence_id: string
          status: string
          task_id: string | null
          thread_ref: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          current_step?: number
          enrolled_by: string
          id?: string
          last_error?: string | null
          last_sent_at?: string | null
          mailbox_id: string
          next_due_at?: string
          replied_at?: string | null
          sequence_id: string
          status?: string
          task_id?: string | null
          thread_ref?: string | null
          workspace_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          current_step?: number
          enrolled_by?: string
          id?: string
          last_error?: string | null
          last_sent_at?: string | null
          mailbox_id?: string
          next_due_at?: string
          replied_at?: string | null
          sequence_id?: string
          status?: string
          task_id?: string | null
          thread_ref?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_sequence_enrollments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_sequence_enrollments_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_sequence_enrollments_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "email_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      email_sequence_messages: {
        Row: {
          contact_id: string | null
          created_at: string
          enrollment_id: string
          error: string | null
          id: string
          kind: string
          provider_ref: string | null
          sequence_id: string
          status: string
          step: number
          subject: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: string | null
          created_at?: string
          enrollment_id: string
          error?: string | null
          id?: string
          kind: string
          provider_ref?: string | null
          sequence_id: string
          status: string
          step: number
          subject?: string | null
          workspace_id: string
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          enrollment_id?: string
          error?: string | null
          id?: string
          kind?: string
          provider_ref?: string | null
          sequence_id?: string
          status?: string
          step?: number
          subject?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_sequence_messages_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "email_sequence_enrollments"
            referencedColumns: ["id"]
          },
        ]
      }
      email_sequences: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
          project_id: string | null
          settings: NonNullable<Json>
          status: string
          steps: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id?: string
          project_id?: string | null
          settings?: NonNullable<Json>
          status?: string
          steps?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          project_id?: string | null
          settings?: NonNullable<Json>
          status?: string
          steps?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_sequence_project_workspace"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "client_projects"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      email_templates: {
        Row: {
          body: string
          created_at: string
          design: Json | null
          id: string
          name: string
          owner_id: string | null
          subject: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          design?: Json | null
          id?: string
          name: string
          owner_id?: string | null
          subject?: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          design?: Json | null
          id?: string
          name?: string
          owner_id?: string | null
          subject?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      integrations: {
        Row: {
          config: NonNullable<Json>
          provider: string
          secret_ciphertext: string | null
          status: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          provider: string
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          config?: NonNullable<Json>
          provider?: string
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "integrations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      job_health: {
        Row: {
          alerted_at: string | null
          consecutive_failures: number
          expected_every_minutes: number
          last_duration_ms: number | null
          last_error: string | null
          last_error_at: string | null
          last_ok_at: string | null
          last_result: Json | null
          last_started_at: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string | null
          consecutive_failures?: number
          expected_every_minutes?: number
          last_duration_ms?: number | null
          last_error?: string | null
          last_error_at?: string | null
          last_ok_at?: string | null
          last_result?: Json | null
          last_started_at?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          alerted_at?: string | null
          consecutive_failures?: number
          expected_every_minutes?: number
          last_duration_ms?: number | null
          last_error?: string | null
          last_error_at?: string | null
          last_ok_at?: string | null
          last_result?: Json | null
          last_started_at?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      lead_finder_results: {
        Row: {
          added_contact_id: string | null
          company: string | null
          created_at: string
          first_name: string | null
          fit_score: number
          headline: string | null
          id: string
          industry: string | null
          kind: string
          last_name: string | null
          linkedin_url: string | null
          location: string | null
          name: string
          owner_id: string | null
          picture: string | null
          provider_id: string | null
          public_id: string | null
          reason: string
          search_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          added_contact_id?: string | null
          company?: string | null
          created_at?: string
          first_name?: string | null
          fit_score?: number
          headline?: string | null
          id?: string
          industry?: string | null
          kind: string
          last_name?: string | null
          linkedin_url?: string | null
          location?: string | null
          name: string
          owner_id?: string | null
          picture?: string | null
          provider_id?: string | null
          public_id?: string | null
          reason?: string
          search_id: string
          workspace_id?: string
        }
        Update: {
          added_contact_id?: string | null
          company?: string | null
          created_at?: string
          first_name?: string | null
          fit_score?: number
          headline?: string | null
          id?: string
          industry?: string | null
          kind?: string
          last_name?: string | null
          linkedin_url?: string | null
          location?: string | null
          name?: string
          owner_id?: string | null
          picture?: string | null
          provider_id?: string | null
          public_id?: string | null
          reason?: string
          search_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_finder_results_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "lead_finder_searches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_finder_results_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_finder_searches: {
        Row: {
          company_size: string
          created_at: string
          exclusions: string
          id: string
          industries: string
          keywords: string
          last_error: string | null
          locations: string
          name: string
          offering: string
          owner_id: string | null
          plan: Json | null
          status: string
          titles: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          company_size?: string
          created_at?: string
          exclusions?: string
          id?: string
          industries?: string
          keywords?: string
          last_error?: string | null
          locations?: string
          name: string
          offering?: string
          owner_id?: string | null
          plan?: Json | null
          status?: string
          titles?: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          company_size?: string
          created_at?: string
          exclusions?: string
          id?: string
          industries?: string
          keywords?: string
          last_error?: string | null
          locations?: string
          name?: string
          offering?: string
          owner_id?: string | null
          plan?: Json | null
          status?: string
          titles?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_finder_searches_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_import_jobs: {
        Row: {
          created_at: string
          id: string
          list_id: string | null
          source: string
          state: string
          total_rows: number
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          list_id?: string | null
          source: string
          state?: string
          total_rows: number
          user_id?: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          list_id?: string | null
          source?: string
          state?: string
          total_rows?: number
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_import_jobs_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_import_rows: {
        Row: {
          contact_id: string | null
          job_id: string
          payload: NonNullable<Json>
          reason: string
          row_number: number
          state: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: string | null
          job_id: string
          payload: NonNullable<Json>
          reason?: string
          row_number: number
          state?: string
        }
        Update: {
          contact_id?: string | null
          job_id?: string
          payload?: NonNullable<Json>
          reason?: string
          row_number?: number
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_import_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "lead_import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_pipeline: {
        Row: {
          assignee_id: string | null
          contact_id: string
          follow_up_at: string | null
          next_step: string
          revision: number
          stage: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          contact_id: string
          follow_up_at?: string | null
          next_step?: string
          revision?: number
          stage?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          assignee_id?: string | null
          contact_id?: string
          follow_up_at?: string | null
          next_step?: string
          revision?: number
          stage?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_pipeline_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_pipeline_history: {
        Row: {
          actor_id: string
          body: string
          contact_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          kind: string
          stage: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          body?: string
          contact_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind: string
          stage: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          body?: string
          contact_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind?: string
          stage?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_pipeline_history_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_pipeline_stages: {
        Row: {
          created_by: string
          key: string
          label: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_by: string
          key: string
          label: string
          workspace_id: string
        }
        Update: {
          created_by?: string
          key?: string
          label?: string
          workspace_id?: string
        }
        Relationships: []
      }
      lead_research_items: {
        Row: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          attempts: number
          contact_id: string
          copy: Json | null
          created_at: string
          cursor: number
          feedback: string
          id: string
          in_flight: boolean
          job_id: string
          next_attempt_at: string
          pending_urls: NonNullable<Json>
          qualification: Json | null
          reason: string
          revision: number
          selected_variant: string
          sources: NonNullable<Json>
          state: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          attempts?: number
          contact_id: string
          copy?: Json | null
          created_at?: string
          cursor?: number
          feedback?: string
          id?: string
          in_flight?: boolean
          job_id: string
          next_attempt_at?: string
          pending_urls?: NonNullable<Json>
          qualification?: Json | null
          reason?: string
          revision?: number
          selected_variant?: string
          sources?: NonNullable<Json>
          state?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          attempts?: number
          contact_id?: string
          copy?: Json | null
          created_at?: string
          cursor?: number
          feedback?: string
          id?: string
          in_flight?: boolean
          job_id?: string
          next_attempt_at?: string
          pending_urls?: NonNullable<Json>
          qualification?: Json | null
          reason?: string
          revision?: number
          selected_variant?: string
          sources?: NonNullable<Json>
          state?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_research_items_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_research_items_workspace_id_job_id_fkey"
            columns: ["workspace_id", "job_id"]
            isOneToOne: false
            referencedRelation: "lead_research_jobs"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      lead_research_jobs: {
        Row: {
          brief: NonNullable<Json>
          created_at: string
          id: string
          lease_token: string | null
          lease_until: string | null
          name: string
          pause_reason: string
          project_id: string | null
          request_key: string
          state: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          brief: NonNullable<Json>
          created_at?: string
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          name: string
          pause_reason?: string
          project_id?: string | null
          request_key: string
          state?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          brief?: NonNullable<Json>
          created_at?: string
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          name?: string
          pause_reason?: string
          project_id?: string | null
          request_key?: string
          state?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      lead_research_worker_lock: {
        Row: {
          expires_at: string | null
          key: string
          token: string | null
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          key: string
          token?: string | null
        }
        Update: {
          expires_at?: string | null
          key?: string
          token?: string | null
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
          workspace_id: string
        }
        ComputedFields: never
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
          workspace_id?: string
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      linkedin_campaigns: {
        Row: {
          ai_brief: NonNullable<Json>
          approval_status: string
          approved_by: string | null
          automated: boolean
          connected: number
          created_at: string
          end_hour: number
          experiment_enabled: boolean
          goal: string
          id: string
          lead_filters: NonNullable<Json>
          list_id: string | null
          message: string
          name: string
          owner_id: string | null
          project_id: string | null
          replies: number
          requests_sent: number
          requires_approval: boolean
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
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_brief?: NonNullable<Json>
          approval_status?: string
          approved_by?: string | null
          automated?: boolean
          connected?: number
          created_at?: string
          end_hour?: number
          experiment_enabled?: boolean
          goal?: string
          id?: string
          lead_filters?: NonNullable<Json>
          list_id?: string | null
          message?: string
          name: string
          owner_id?: string | null
          project_id?: string | null
          replies?: number
          requests_sent?: number
          requires_approval?: boolean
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
          workspace_id?: string
        }
        Update: {
          ai_brief?: NonNullable<Json>
          approval_status?: string
          approved_by?: string | null
          automated?: boolean
          connected?: number
          created_at?: string
          end_hour?: number
          experiment_enabled?: boolean
          goal?: string
          id?: string
          lead_filters?: NonNullable<Json>
          list_id?: string | null
          message?: string
          name?: string
          owner_id?: string | null
          project_id?: string | null
          replies?: number
          requests_sent?: number
          requires_approval?: boolean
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linkedin_campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linkedin_project_workspace"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "client_projects"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      linkedin_connection_syncs: {
        Row: {
          account_id: string
          cursor: string | null
          last_error: string | null
          last_synced_at: string | null
          run_id: string | null
          status: string
          synced_count: number
          total: number | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          cursor?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          run_id?: string | null
          status?: string
          synced_count?: number
          total?: number | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          cursor?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          run_id?: string | null
          status?: string
          synced_count?: number
          total?: number | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_connection_syncs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "unipile_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      linkedin_connections: {
        Row: {
          account_id: string
          connected_at: string | null
          headline: string | null
          last_run: string | null
          linkedin_url: string
          member_id: string | null
          name: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          connected_at?: string | null
          headline?: string | null
          last_run?: string | null
          linkedin_url: string
          member_id?: string | null
          name?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          connected_at?: string | null
          headline?: string | null
          last_run?: string | null
          linkedin_url?: string
          member_id?: string | null
          name?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_connections_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "unipile_accounts"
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
          outcome: string
          owner_id: string | null
          replied_at: string | null
          sender_account_id: string | null
          status: string
          updated_at: string
          variant: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          connected_at?: string | null
          contact_id: string
          created_at?: string
          id?: string
          outcome?: string
          owner_id?: string | null
          replied_at?: string | null
          sender_account_id?: string | null
          status?: string
          updated_at?: string
          variant?: string
          workspace_id?: string
        }
        Update: {
          campaign_id?: string
          connected_at?: string | null
          contact_id?: string
          created_at?: string
          id?: string
          outcome?: string
          owner_id?: string | null
          replied_at?: string | null
          sender_account_id?: string | null
          status?: string
          updated_at?: string
          variant?: string
          workspace_id?: string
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
          {
            foreignKeyName: "linkedin_enrollments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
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
          workspace_id: string
        }
        ComputedFields: never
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
          workspace_id?: string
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "linkedin_posts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      linkedin_runner_leases: {
        Row: {
          expires_at: string
          name: string
          token: string
        }
        ComputedFields: never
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
          alternate_message: string
          attempts: number
          automated: boolean
          branch_false: number | null
          branch_true: number | null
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
          provider_chat_id: string | null
          provider_result_id: string | null
          ready_at: string | null
          sender_account_id: string | null
          status: string
          step_order: number
          updated_at: string
          variant: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          alternate_message?: string
          attempts?: number
          automated?: boolean
          branch_false?: number | null
          branch_true?: number | null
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
          provider_chat_id?: string | null
          provider_result_id?: string | null
          ready_at?: string | null
          sender_account_id?: string | null
          status?: string
          step_order: number
          updated_at?: string
          variant?: string
          workspace_id?: string
        }
        Update: {
          action?: string
          alternate_message?: string
          attempts?: number
          automated?: boolean
          branch_false?: number | null
          branch_true?: number | null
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
          provider_chat_id?: string | null
          provider_result_id?: string | null
          ready_at?: string | null
          sender_account_id?: string | null
          status?: string
          step_order?: number
          updated_at?: string
          variant?: string
          workspace_id?: string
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
          {
            foreignKeyName: "linkedin_tasks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      mailbox_setup: {
        Row: {
          cold_outreach: boolean
          domain_daily_limit: number
          mailbox_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          cold_outreach?: boolean
          domain_daily_limit?: number
          mailbox_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          cold_outreach?: boolean
          domain_daily_limit?: number
          mailbox_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mailbox_setup_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: true
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailbox_setup_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      mailbox_test_operations: {
        Row: {
          actor_id: string
          created_at: string
          id: string
          mailbox_id: string
          recipient: string
          request_key: string
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          mailbox_id: string
          recipient: string
          request_key: string
          status?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          mailbox_id?: string
          recipient?: string
          request_key?: string
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mailbox_test_operations_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mailbox_test_operations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      mailboxes: {
        Row: {
          created_at: string
          daily_limit: number
          email: string
          id: string
          last_error: string | null
          min_gap_minutes: number
          name: string
          next_send_at: string | null
          paused: boolean
          project_id: string | null
          provider: string
          secret_ciphertext: string | null
          sent_day: string | null
          sent_today: number
          settings: NonNullable<Json>
          signature: string
          status: string
          unipile_account_id: string | null
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_limit?: number
          email?: string
          id?: string
          last_error?: string | null
          min_gap_minutes?: number
          name?: string
          next_send_at?: string | null
          paused?: boolean
          project_id?: string | null
          provider?: string
          secret_ciphertext?: string | null
          sent_day?: string | null
          sent_today?: number
          settings?: NonNullable<Json>
          signature?: string
          status?: string
          unipile_account_id?: string | null
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          daily_limit?: number
          email?: string
          id?: string
          last_error?: string | null
          min_gap_minutes?: number
          name?: string
          next_send_at?: string | null
          paused?: boolean
          project_id?: string | null
          provider?: string
          secret_ciphertext?: string | null
          sent_day?: string | null
          sent_today?: number
          settings?: NonNullable<Json>
          signature?: string
          status?: string
          unipile_account_id?: string | null
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mailbox_project_workspace"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "client_projects"
            referencedColumns: ["id", "workspace_id"]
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
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          blocked_campaign: boolean
          daily_digest: boolean
          hot_lead: boolean
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_campaign?: boolean
          daily_digest?: boolean
          hot_lead?: boolean
          user_id?: string
          workspace_id?: string
        }
        Update: {
          blocked_campaign?: boolean
          daily_digest?: boolean
          hot_lead?: boolean
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_receipts: {
        Row: {
          notification_id: string
          read_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          notification_id: string
          read_at?: string
          user_id?: string
          workspace_id?: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_receipts_notification_id_workspace_id_fkey"
            columns: ["notification_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "workspace_notifications"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      oauth_states: {
        Row: {
          created_at: string
          return_to: string | null
          state: string
          user_id: string
        }
        ComputedFields: never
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
      outreach_account_access: {
        Row: {
          account_id: string
          can_campaign: boolean
          can_send: boolean
          created_at: string
          id: string
          owner_id: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          can_campaign?: boolean
          can_send?: boolean
          created_at?: string
          id?: string
          owner_id: string
          user_id: string
          workspace_id?: string
        }
        Update: {
          account_id?: string
          can_campaign?: boolean
          can_send?: boolean
          created_at?: string
          id?: string
          owner_id?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_account_access_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "unipile_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_account_access_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_action_events: {
        Row: {
          account_id: string | null
          campaign_id: string | null
          contact_id: string | null
          created_at: string
          error: string | null
          id: string
          kind: string
          owner_id: string | null
          provider_id: string | null
          status: string
          task_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          campaign_id?: string | null
          contact_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          owner_id?: string | null
          provider_id?: string | null
          status?: string
          task_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          account_id?: string | null
          campaign_id?: string | null
          contact_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          owner_id?: string | null
          provider_id?: string | null
          status?: string
          task_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_action_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "unipile_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_action_events_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "linkedin_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_action_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_action_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "linkedin_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_action_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_alerts: {
        Row: {
          account_id: string | null
          acknowledged: boolean
          campaign_id: string | null
          created_at: string
          id: string
          kind: string
          message: string
          owner_id: string | null
          title: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          acknowledged?: boolean
          campaign_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          message: string
          owner_id?: string | null
          title: string
          workspace_id?: string
        }
        Update: {
          account_id?: string | null
          acknowledged?: boolean
          campaign_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          message?: string
          owner_id?: string | null
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_alerts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_conversations: {
        Row: {
          account_id: string
          assignee_id: string | null
          booking_url: string | null
          chat_id: string
          classification: string
          contact_id: string | null
          created_at: string
          id: string
          labels: string[]
          name: string
          owner_id: string
          picture: string | null
          preview_at: string | null
          preview_mine: boolean
          preview_text: string
          remind_at: string | null
          sentiment: string
          sentiment_reason: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          assignee_id?: string | null
          booking_url?: string | null
          chat_id: string
          classification?: string
          contact_id?: string | null
          created_at?: string
          id?: string
          labels?: string[]
          name?: string
          owner_id: string
          picture?: string | null
          preview_at?: string | null
          preview_mine?: boolean
          preview_text?: string
          remind_at?: string | null
          sentiment?: string
          sentiment_reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          account_id?: string
          assignee_id?: string | null
          booking_url?: string | null
          chat_id?: string
          classification?: string
          contact_id?: string | null
          created_at?: string
          id?: string
          labels?: string[]
          name?: string
          owner_id?: string
          picture?: string | null
          preview_at?: string | null
          preview_mine?: boolean
          preview_text?: string
          remind_at?: string | null
          sentiment?: string
          sentiment_reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_conversations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "unipile_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_conversations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_cost_events: {
        Row: {
          campaign_id: string | null
          category: string
          created_at: string
          estimated_micros: number
          id: string
          operation_key: string
          project_id: string | null
          quantity: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          category: string
          created_at?: string
          estimated_micros: number
          id?: string
          operation_key: string
          project_id?: string | null
          quantity: number
          workspace_id: string
        }
        Update: {
          campaign_id?: string | null
          category?: string
          created_at?: string
          estimated_micros?: number
          id?: string
          operation_key?: string
          project_id?: string | null
          quantity?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_cost_events_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "client_projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "outreach_cost_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_cost_limits: {
        Row: {
          daily_micros: number | null
          id: string
          monthly_micros: number | null
          paused: boolean
          resource_id: string
          scope: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          daily_micros?: number | null
          id?: string
          monthly_micros?: number | null
          paused?: boolean
          resource_id: string
          scope: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          daily_micros?: number | null
          id?: string
          monthly_micros?: number | null
          paused?: boolean
          resource_id?: string
          scope?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_cost_limits_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_cost_rates: {
        Row: {
          category: string
          unit_micros: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          unit_micros: number
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          category?: string
          unit_micros?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_cost_rates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_exclusions: {
        Row: {
          created_at: string
          id: string
          match_field: string
          match_value: string
          name: string
          owner_id: string | null
          reason: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_field?: string
          match_value: string
          name: string
          owner_id?: string | null
          reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          match_field?: string
          match_value?: string
          name?: string
          owner_id?: string | null
          reason?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_exclusions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_message_templates: {
        Row: {
          body: string
          channel: string
          created_at: string
          id: string
          name: string
          owner_id: string
          updated_at: string
          variant_b: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel: string
          created_at?: string
          id?: string
          name: string
          owner_id?: string
          updated_at?: string
          variant_b?: string | null
          workspace_id?: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          updated_at?: string
          variant_b?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_message_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_privacy_requests: {
        Row: {
          completed_at: string | null
          contact_id: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          owner_id: string | null
          request_type: string
          status: string
          updated_at: string
          verified_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          owner_id?: string | null
          request_type?: string
          status?: string
          updated_at?: string
          verified_at?: string | null
          workspace_id?: string
        }
        Update: {
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string | null
          request_type?: string
          status?: string
          updated_at?: string
          verified_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_privacy_requests_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_privacy_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_score_rules: {
        Row: {
          contains_value: string
          created_at: string
          field: string
          id: string
          name: string
          owner_id: string | null
          points: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contains_value: string
          created_at?: string
          field?: string
          id?: string
          name: string
          owner_id?: string | null
          points?: number
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          contains_value?: string
          created_at?: string
          field?: string
          id?: string
          name?: string
          owner_id?: string | null
          points?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_score_rules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_searches: {
        Row: {
          company: string | null
          connection_degree: string
          created_at: string
          id: string
          job_title: string | null
          keywords: string | null
          list_id: string | null
          location: string | null
          max_results: number
          name: string
          owner_id: string | null
          search_url: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          company?: string | null
          connection_degree?: string
          created_at?: string
          id?: string
          job_title?: string | null
          keywords?: string | null
          list_id?: string | null
          location?: string | null
          max_results?: number
          name: string
          owner_id?: string | null
          search_url: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          company?: string | null
          connection_degree?: string
          created_at?: string
          id?: string
          job_title?: string | null
          keywords?: string | null
          list_id?: string | null
          location?: string | null
          max_results?: number
          name?: string
          owner_id?: string | null
          search_url?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_searches_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_searches_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_settings: {
        Row: {
          ai_paused_reason: string | null
          booking_url: string
          company_name: string
          goal: string
          id: string
          ideal_customer: string
          offer: string
          offering_learned_at: string | null
          offering_profile: NonNullable<Json>
          offering_sources: NonNullable<Json>
          onboarding_completed: boolean
          report_email: string
          retention_days: number
          timezone: string
          tone: string
          updated_at: string
          updated_by: string | null
          website: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_paused_reason?: string | null
          booking_url?: string
          company_name?: string
          goal?: string
          id?: string
          ideal_customer?: string
          offer?: string
          offering_learned_at?: string | null
          offering_profile?: NonNullable<Json>
          offering_sources?: NonNullable<Json>
          onboarding_completed?: boolean
          report_email?: string
          retention_days?: number
          timezone?: string
          tone?: string
          updated_at?: string
          updated_by?: string | null
          website?: string
          workspace_id?: string
        }
        Update: {
          ai_paused_reason?: string | null
          booking_url?: string
          company_name?: string
          goal?: string
          id?: string
          ideal_customer?: string
          offer?: string
          offering_learned_at?: string | null
          offering_profile?: NonNullable<Json>
          offering_sources?: NonNullable<Json>
          onboarding_completed?: boolean
          report_email?: string
          retention_days?: number
          timezone?: string
          tone?: string
          updated_at?: string
          updated_by?: string | null
          website?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_templates: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string | null
          steps: string[]
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id?: string | null
          steps?: string[]
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          steps?: string[]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      people_db: {
        Row: {
          city: string | null
          company_domain: string | null
          company_linkedin: string | null
          company_name: string | null
          country: string | null
          dedupe_key: string
          department: string | null
          email: string | null
          email_status: string | null
          employees: number | null
          extra: NonNullable<Json>
          first_name: string | null
          full_name: string | null
          id: string
          industry: string | null
          keywords: string | null
          last_name: string | null
          last_run: string | null
          linkedin_url: string | null
          phone: string | null
          row_hash: string | null
          seniority: string | null
          source_id: string | null
          state: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          company_domain?: string | null
          company_linkedin?: string | null
          company_name?: string | null
          country?: string | null
          dedupe_key: string
          department?: string | null
          email?: string | null
          email_status?: string | null
          employees?: number | null
          extra?: NonNullable<Json>
          first_name?: string | null
          full_name?: string | null
          id?: string
          industry?: string | null
          keywords?: string | null
          last_name?: string | null
          last_run?: string | null
          linkedin_url?: string | null
          phone?: string | null
          row_hash?: string | null
          seniority?: string | null
          source_id?: string | null
          state?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          city?: string | null
          company_domain?: string | null
          company_linkedin?: string | null
          company_name?: string | null
          country?: string | null
          dedupe_key?: string
          department?: string | null
          email?: string | null
          email_status?: string | null
          employees?: number | null
          extra?: NonNullable<Json>
          first_name?: string | null
          full_name?: string | null
          id?: string
          industry?: string | null
          keywords?: string | null
          last_name?: string | null
          last_run?: string | null
          linkedin_url?: string | null
          phone?: string | null
          row_hash?: string | null
          seniority?: string | null
          source_id?: string | null
          state?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_db_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "people_db_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      people_db_sources: {
        Row: {
          auto_sync: boolean
          created_at: string
          created_by: string | null
          cursor_row: number
          gid: string
          id: string
          imported_rows: number
          kind: string
          last_error: string | null
          last_synced_at: string | null
          lease_until: string | null
          mapping: NonNullable<Json>
          name: string
          run_id: string | null
          sheet_id: string | null
          status: string
          total_rows: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_sync?: boolean
          created_at?: string
          created_by?: string | null
          cursor_row?: number
          gid?: string
          id?: string
          imported_rows?: number
          kind: string
          last_error?: string | null
          last_synced_at?: string | null
          lease_until?: string | null
          mapping?: NonNullable<Json>
          name: string
          run_id?: string | null
          sheet_id?: string | null
          status?: string
          total_rows?: number | null
          updated_at?: string
        }
        Update: {
          auto_sync?: boolean
          created_at?: string
          created_by?: string | null
          cursor_row?: number
          gid?: string
          id?: string
          imported_rows?: number
          kind?: string
          last_error?: string | null
          last_synced_at?: string | null
          lease_until?: string | null
          mapping?: NonNullable<Json>
          name?: string
          run_id?: string | null
          sheet_id?: string | null
          status?: string
          total_rows?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      people_search_history: {
        Row: {
          account_id: string
          config: NonNullable<Json>
          created_at: string
          id: string
          label: string
          result_count: number | null
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          config: NonNullable<Json>
          created_at?: string
          id?: string
          label: string
          result_count?: number | null
          user_id?: string
          workspace_id?: string
        }
        Update: {
          account_id?: string
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          label?: string
          result_count?: number | null
          user_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      platform_administrators: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_audit_log: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          target_id: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_id?: string | null
          target_type?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          announcement: string
          default_plan_key: string
          default_trial_days: number
          id: number
          signups_open: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          announcement?: string
          default_plan_key?: string
          default_trial_days?: number
          id?: number
          signups_open?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          announcement?: string
          default_plan_key?: string
          default_trial_days?: number
          id?: number
          signups_open?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      platform_workspace_notes: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          workspace_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_workspace_notes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
        }
        ComputedFields: never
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
      project_knowledge: {
        Row: {
          body: string
          byte_size: number | null
          created_at: string
          created_by: string
          file_path: string | null
          id: string
          kind: string
          project_id: string
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          byte_size?: number | null
          created_at?: string
          created_by?: string
          file_path?: string | null
          id?: string
          kind: string
          project_id: string
          title: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          body?: string
          byte_size?: number | null
          created_at?: string
          created_by?: string
          file_path?: string | null
          id?: string
          kind?: string
          project_id?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_knowledge_project_id_workspace_id_fkey"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "client_projects"
            referencedColumns: ["id", "workspace_id"]
          },
        ]
      }
      provider_invoices: {
        Row: {
          amount_micros: number
          category: string
          created_at: string
          created_by: string
          id: string
          notes: string
          period_month: string
          reference: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_micros: number
          category: string
          created_at?: string
          created_by?: string
          id?: string
          notes?: string
          period_month: string
          reference?: string
          workspace_id?: string
        }
        Update: {
          amount_micros?: number
          category?: string
          created_at?: string
          created_by?: string
          id?: string
          notes?: string
          period_month?: string
          reference?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_invoices_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      reply_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          name: string
          owner_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          name: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          name?: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reply_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_billing_documents: {
        Row: {
          amount_minor: number
          currency: string
          id: string
          kind: string
          occurred_at: string
          provider_id: string
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          currency: string
          id?: string
          kind: string
          occurred_at?: string
          provider_id: string
          status: string
          workspace_id: string
        }
        Update: {
          amount_minor?: number
          currency?: string
          id?: string
          kind?: string
          occurred_at?: string
          provider_id?: string
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saas_billing_documents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_plan_catalog: {
        Row: {
          badge: string | null
          features: string[]
          is_active: boolean
          is_public: boolean
          key: string
          limits: NonNullable<Json>
          min_seats: number
          monthly_minor: number | null
          name: string
          per_seat: boolean
          sort_order: number
          tagline: string
          trial_days: number
          updated_at: string
          updated_by: string | null
          yearly_discount_pct: number
        }
        ComputedFields: never
        Insert: {
          badge?: string | null
          features?: string[]
          is_active?: boolean
          is_public?: boolean
          key: string
          limits?: NonNullable<Json>
          min_seats?: number
          monthly_minor?: number | null
          name: string
          per_seat?: boolean
          sort_order?: number
          tagline?: string
          trial_days?: number
          updated_at?: string
          updated_by?: string | null
          yearly_discount_pct?: number
        }
        Update: {
          badge?: string | null
          features?: string[]
          is_active?: boolean
          is_public?: boolean
          key?: string
          limits?: NonNullable<Json>
          min_seats?: number
          monthly_minor?: number | null
          name?: string
          per_seat?: boolean
          sort_order?: number
          tagline?: string
          trial_days?: number
          updated_at?: string
          updated_by?: string | null
          yearly_discount_pct?: number
        }
        Relationships: []
      }
      saas_subscriptions: {
        Row: {
          billing_interval: string
          current_period_end: string | null
          current_period_start: string | null
          plan_key: string
          provider: string | null
          provider_customer_id: string | null
          provider_subscription_id: string | null
          seats: number
          status: string
          trial_ends_at: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          billing_interval?: string
          current_period_end?: string | null
          current_period_start?: string | null
          plan_key?: string
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          seats?: number
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          billing_interval?: string
          current_period_end?: string | null
          current_period_start?: string | null
          plan_key?: string
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          seats?: number
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saas_subscriptions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_usage_events: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          meter: string
          quantity: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          meter: string
          quantity: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          meter?: string
          quantity?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saas_usage_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_workspace_invites: {
        Row: {
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: string
          status: string
          token: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: string
          status?: string
          token?: string
          workspace_id: string
        }
        Update: {
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: string
          status?: string
          token?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saas_workspace_invites_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_workspace_members: {
        Row: {
          created_at: string
          role: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saas_workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_workspaces: {
        Row: {
          access_mode: string
          admin_note: string | null
          agency_id: string | null
          agency_paused: boolean
          archived_at: string | null
          client_details: NonNullable<Json>
          company_domain: string | null
          created_at: string
          id: string
          limit_overrides: NonNullable<Json>
          name: string
          plan_override: string | null
          status: string
          trial_ends_at: string | null
        }
        ComputedFields: never
        Insert: {
          access_mode?: string
          admin_note?: string | null
          agency_id?: string | null
          agency_paused?: boolean
          archived_at?: string | null
          client_details?: NonNullable<Json>
          company_domain?: string | null
          created_at?: string
          id?: string
          limit_overrides?: NonNullable<Json>
          name?: string
          plan_override?: string | null
          status?: string
          trial_ends_at?: string | null
        }
        Update: {
          access_mode?: string
          admin_note?: string | null
          agency_id?: string | null
          agency_paused?: boolean
          archived_at?: string | null
          client_details?: NonNullable<Json>
          company_domain?: string | null
          created_at?: string
          id?: string
          limit_overrides?: NonNullable<Json>
          name?: string
          plan_override?: string | null
          status?: string
          trial_ends_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "saas_workspaces_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_configurations: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          entity: string
          id: string
          kind: string
          name: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          entity: string
          id?: string
          kind: string
          name: string
          user_id?: string
          workspace_id?: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          entity?: string
          id?: string
          kind?: string
          name?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_configurations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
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
          rules: NonNullable<Json>
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id?: string | null
          rule_field?: string
          rule_op?: string
          rule_value?: string
          rules?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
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
          rules?: NonNullable<Json>
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "segments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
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
          workspace_id: string
        }
        ComputedFields: never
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
          workspace_id?: string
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
          workspace_id?: string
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
          {
            foreignKeyName: "tasks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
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
          invites_pause_reason: string | null
          invites_paused_until: string | null
          last_checked_at: string | null
          last_error: string | null
          min_interval_minutes: number
          name: string | null
          next_action_at: string | null
          paused: boolean
          ramp_days: number
          ramp_started_at: string | null
          status: string
          unipile_account_id: string
          updated_at: string
          user_id: string
          vacation_end: string | null
          vacation_start: string | null
          weekly_invites: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_invites?: number
          daily_messages?: number
          daily_views?: number
          id?: string
          invites_pause_reason?: string | null
          invites_paused_until?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          min_interval_minutes?: number
          name?: string | null
          next_action_at?: string | null
          paused?: boolean
          ramp_days?: number
          ramp_started_at?: string | null
          status?: string
          unipile_account_id: string
          updated_at?: string
          user_id: string
          vacation_end?: string | null
          vacation_start?: string | null
          weekly_invites?: number
          workspace_id?: string
        }
        Update: {
          created_at?: string
          daily_invites?: number
          daily_messages?: number
          daily_views?: number
          id?: string
          invites_pause_reason?: string | null
          invites_paused_until?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          min_interval_minutes?: number
          name?: string | null
          next_action_at?: string | null
          paused?: boolean
          ramp_days?: number
          ramp_started_at?: string | null
          status?: string
          unipile_account_id?: string
          updated_at?: string
          user_id?: string
          vacation_end?: string | null
          vacation_start?: string | null
          weekly_invites?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "unipile_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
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
      user_workspace_preferences: {
        Row: {
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_workspace_preferences_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      visitor_events: {
        Row: {
          contact_id: string | null
          email: string | null
          id: string
          occurred_at: string
          referrer: string | null
          url: string
          user_agent: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id?: string | null
          email?: string | null
          id?: string
          occurred_at?: string
          referrer?: string | null
          url: string
          user_agent?: string | null
          workspace_id: string
        }
        Update: {
          contact_id?: string | null
          email?: string | null
          id?: string
          occurred_at?: string
          referrer?: string | null
          url?: string
          user_agent?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visitor_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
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
          workspace_id: string
        }
        ComputedFields: never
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
          workspace_id?: string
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
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_conversation_outcomes: {
        Row: {
          address: string
          classification: string
          contact_id: string
          message_id: string
          reviewed_at: string
          reviewed_by: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          classification: string
          contact_id: string
          message_id: string
          reviewed_at?: string
          reviewed_by: string
          workspace_id: string
        }
        Update: {
          address?: string
          classification?: string
          contact_id?: string
          message_id?: string
          reviewed_at?: string
          reviewed_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversation_outcomes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversation_outcomes_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversation_outcomes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_conversations: {
        Row: {
          address: string
          assigned_to: string | null
          contact_id: string | null
          created_at: string
          id: string
          last_inbound_at: string | null
          last_message_at: string
          last_preview: string | null
          mode: string
          phone_number_id: string | null
          status: string
          unread: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          last_inbound_at?: string | null
          last_message_at?: string
          last_preview?: string | null
          mode?: string
          phone_number_id?: string | null
          status?: string
          unread?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          address?: string
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          id?: string
          last_inbound_at?: string | null
          last_message_at?: string
          last_preview?: string | null
          mode?: string
          phone_number_id?: string | null
          status?: string
          unread?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          address: string
          author_id: string | null
          body: string
          contact_id: string | null
          created_at: string
          direction: string
          error: string | null
          id: string
          kind: string
          media: Json | null
          phone_number_id: string
          provider_message_id: string | null
          request_key: string | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          author_id?: string | null
          body: string
          contact_id?: string | null
          created_at?: string
          direction: string
          error?: string | null
          id?: string
          kind?: string
          media?: Json | null
          phone_number_id: string
          provider_message_id?: string | null
          request_key?: string | null
          status?: string
          workspace_id: string
        }
        Update: {
          address?: string
          author_id?: string | null
          body?: string
          contact_id?: string | null
          created_at?: string
          direction?: string
          error?: string | null
          id?: string
          kind?: string
          media?: Json | null
          phone_number_id?: string
          provider_message_id?: string | null
          request_key?: string | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_notes: {
        Row: {
          address: string
          author_id: string
          body: string
          created_at: string
          id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          author_id?: string
          body: string
          created_at?: string
          id?: string
          workspace_id: string
        }
        Update: {
          address?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_notes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_quick_replies: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          shortcut: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          shortcut: string
          workspace_id: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          shortcut?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_quick_replies_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_notifications: {
        Row: {
          created_at: string
          event_key: string
          id: string
          kind: string
          message: string
          target_user_id: string | null
          title: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_key: string
          id?: string
          kind: string
          message: string
          target_user_id?: string | null
          title: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          event_key?: string
          id?: string
          kind?: string
          message?: string
          target_user_id?: string | null
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_notifications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_report_deliveries: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          id: string
          period_key: string
          provider_id: string | null
          recipient: string
          settings_revision: number
          snapshot: NonNullable<Json>
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          period_key: string
          provider_id?: string | null
          recipient: string
          settings_revision: number
          snapshot: NonNullable<Json>
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          period_key?: string
          provider_id?: string | null
          recipient?: string
          settings_revision?: number
          snapshot?: NonNullable<Json>
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_report_deliveries_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_report_settings: {
        Row: {
          configured_by: string
          enabled: boolean
          frequency: string
          include_digest: boolean
          local_hour: number
          recipients: string[]
          revision: number
          timezone: string
          updated_at: string
          weekday: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          configured_by: string
          enabled?: boolean
          frequency?: string
          include_digest?: boolean
          local_hour?: number
          recipients?: string[]
          revision?: number
          timezone?: string
          updated_at?: string
          weekday?: number
          workspace_id?: string
        }
        Update: {
          configured_by?: string
          enabled?: boolean
          frequency?: string
          include_digest?: boolean
          local_hour?: number
          recipients?: string[]
          revision?: number
          timezone?: string
          updated_at?: string
          weekday?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_report_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "saas_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_agency_invite: { Args: { _token: string }; Returns: string }
      accept_workspace_invite: { Args: { _token: string }; Returns: string }
      acquire_linkedin_lease: { Args: { _token: string }; Returns: boolean }
      add_lead_pipeline_stage: {
        Args: { _key: string; _label: string }
        Returns: undefined
      }
      agency_identity_suppressed: {
        Args: { _email: string; _linkedin: string; _workspace: string }
        Returns: boolean
      }
      agency_manager: { Args: { _agency: string }; Returns: boolean }
      agency_member: { Args: { _agency: string }; Returns: boolean }
      agency_outreach_report: {
        Args: { _agency: string; _from: string; _to: string }
        Returns: {
          bounced: number
          client_name: string
          complained: number
          email_replied: number
          email_sent: number
          estimated_micros: number
          first_touch: number
          follow_up: number
          hot_leads: number
          invoiced_micros: number
          linkedin_connected: number
          linkedin_replied: number
          linkedin_sent: number
          marketing_sent: number
          workspace_id: string
        }[]
      }
      attach_agency_workspace: {
        Args: { _agency: string; _workspace: string }
        Returns: undefined
      }
      automation_rule_matches: {
        Args: { _field: string; _op: string; _record: Json; _value: string }
        Returns: boolean
      }
      campaign_review_ready: {
        Args: { _campaign: string; _channel: string; _workspace: string }
        Returns: boolean
      }
      campaign_review_snapshot: {
        Args: { _campaign: string; _channel: string; _workspace: string }
        Returns: string
      }
      can_read_outreach_account: {
        Args: { _account: string }
        Returns: boolean
      }
      chat_match_chunks: {
        Args: {
          p_embedding: string
          p_k?: number
          p_query: string
          p_workspace: string
        }
        Returns: {
          content: string
          id: number
          score: number
          title: string
          url: string
        }[]
      }
      claim_lead_research_work: { Args: { _job?: string }; Returns: Json }
      claim_workspace_report: { Args: { _id: string }; Returns: boolean }
      commit_lead_import: { Args: { _job: string }; Returns: Json }
      company_website_domain: { Args: { _website: string }; Returns: string }
      configure_mailbox_setup: {
        Args: { _cold: boolean; _mailbox: string }
        Returns: undefined
      }
      control_lead_research: {
        Args: { _action: string; _job: string }
        Returns: undefined
      }
      create_agency: { Args: { _name: string }; Returns: string }
      create_agency_client: {
        Args: {
          _agency: string
          _name: string
          _timezone: string
          _website: string
        }
        Returns: string
      }
      create_agency_invite: {
        Args: {
          _agency: string
          _email: string
          _role: string
          _workspace: string
        }
        Returns: string
      }
      create_personal_workspace: {
        Args: { _name: string; _user: string }
        Returns: string
      }
      create_workspace_invite: {
        Args: { _email: string; _role: string }
        Returns: string
      }
      current_workspace_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      decide_campaign_review: {
        Args: {
          _approve: boolean
          _id: string
          _note: string
          _revision: number
        }
        Returns: undefined
      }
      ensure_current_workspace: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      fair_linkedin_candidates: {
        Args: { _campaign?: string }
        Returns: {
          action: string
          alternate_message: string
          attempts: number
          automated: boolean
          branch_false: number | null
          branch_true: number | null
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
          provider_chat_id: string | null
          provider_result_id: string | null
          ready_at: string | null
          sender_account_id: string | null
          status: string
          step_order: number
          updated_at: string
          variant: string
          workspace_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "linkedin_tasks"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      finish_lead_research_work: {
        Args: { _job: string; _token: string }
        Returns: undefined
      }
      get_agency_invite: {
        Args: { _token: string }
        Returns: {
          agency_name: string
          client_name: string
          expired: boolean
          role: string
          status: string
        }[]
      }
      get_public_platform_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          announcement: string
          default_plan_key: string
          default_trial_days: number
          signups_open: boolean
        }[]
      }
      get_workspace_invite: {
        Args: { _token: string }
        Returns: {
          email: string
          expired: boolean
          role: string
          status: string
          workspace_name: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_manager: { Args: { _user_id: string }; Returns: boolean }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_saas_workspace_member: {
        Args: { _workspace: string }
        Returns: boolean
      }
      launch_linkedin_campaign: {
        Args: { _campaign: string; _sender?: string }
        Returns: number
      }
      linkedin_slug: { Args: { u: string }; Returns: string }
      linkedin_task_ready_refresh: {
        Args: { _campaigns: string[]; _contacts: string[] }
        Returns: undefined
      }
      list_agency_staff: {
        Args: { _agency: string }
        Returns: {
          client_count: number
          email: string
          role: string
          user_id: string
        }[]
      }
      list_lead_pipeline: {
        Args: {
          _page?: number
          _search?: string
          _size?: number
          _stage?: string
        }
        Returns: Json
      }
      mark_whatsapp_outcome: {
        Args: {
          _address: string
          _contact: string
          _message: string
          _outcome: string
          _revision?: string
        }
        Returns: undefined
      }
      merge_outreach_contacts: {
        Args: { _keep: string; _remove: string }
        Returns: undefined
      }
      normalize_import_linkedin: { Args: { _url: string }; Returns: string }
      offboard_agency_member: {
        Args: { _agency: string; _transfer_to: string; _user: string }
        Returns: number
      }
      outreach_contact_allowed: { Args: { _contact: string }; Returns: boolean }
      outreach_enroll: {
        Args: {
          _campaign: string
          _contacts: string[]
          _reenroll?: boolean
          _sender?: string
        }
        Returns: number
      }
      outreach_reserve_action: {
        Args: {
          _account: string
          _campaign?: string
          _contact?: string
          _kind: string
          _task?: string
        }
        Returns: string
      }
      people_db_facets: {
        Args: { p_field: string; p_limit?: number }
        Returns: {
          n: number
          value: string
        }[]
      }
      people_db_like: { Args: { cols: string[]; vals: Json }; Returns: string }
      project_file_access: { Args: { _path: string }; Returns: boolean }
      queue_workspace_reports: { Args: { _at: string }; Returns: number }
      recalculate_outreach_scores: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      record_job_run: {
        Args: {
          _duration_ms: number
          _error: string
          _every?: number
          _name: string
          _ok: boolean
          _result: Json
        }
        Returns: {
          alerted_at: string | null
          consecutive_failures: number
          expected_every_minutes: number
          last_duration_ms: number | null
          last_error: string | null
          last_error_at: string | null
          last_ok_at: string | null
          last_result: Json | null
          last_started_at: string | null
          name: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "job_health"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      refresh_email_engagement: {
        Args: { _campaign: string }
        Returns: undefined
      }
      remove_workspace_member: { Args: { _user: string }; Returns: undefined }
      reserve_email_inbox_reply: {
        Args: {
          _actor: string
          _body: string
          _key: string
          _revision: string
          _thread: string
        }
        Returns: string
      }
      reserve_mailbox_send: {
        Args: { _mailbox: string; _workspace: string }
        Returns: boolean
      }
      reserve_mailbox_test: {
        Args: {
          _actor: string
          _key: string
          _mailbox: string
          _recipient: string
          _workspace: string
        }
        Returns: string
      }
      reserve_outreach_cost: {
        Args: {
          _campaign: string
          _category: string
          _key: string
          _project: string
          _quantity: number
          _workspace: string
        }
        Returns: string
      }
      reserve_whatsapp_manual_reply: {
        Args: {
          _actor: string
          _address: string
          _body: string
          _contact: string
          _key: string
          _phone: string
          _workspace: string
        }
        Returns: string
      }
      retry_workspace_report: { Args: { _id: string }; Returns: undefined }
      review_lead_import_rows: {
        Args: { _exclude: boolean; _job: string; _rows: number[] }
        Returns: undefined
      }
      review_lead_research: {
        Args: {
          _approved: boolean
          _copy: Json
          _feedback: string
          _item: string
          _revision: number
          _variant: string
        }
        Returns: number
      }
      revoke_agency_invite: { Args: { _id: string }; Returns: undefined }
      revoke_workspace_invite: { Args: { _id: string }; Returns: undefined }
      run_automations: {
        Args: {
          _contact_id: string
          _deal_id: string
          _owner: string
          _trigger: string
        }
        Returns: undefined
      }
      save_agency_integration_setup: {
        Args: { _provider: string; _revision: number; _settings: Json }
        Returns: number
      }
      save_campaign_review: {
        Args: {
          _brief: Json
          _campaign: string
          _channel: string
          _revision: number
        }
        Returns: undefined
      }
      save_company_onboarding: { Args: { _details: Json }; Returns: Json }
      save_lead_pipeline: {
        Args: {
          _assignee: string
          _contact: string
          _follow_up: string
          _next_step: string
          _note?: string
          _revision: number
          _stage: string
        }
        Returns: number
      }
      save_workspace_report_settings: {
        Args: {
          _digest: boolean
          _enabled: boolean
          _frequency: string
          _hour: number
          _recipients: string[]
          _timezone: string
          _weekday: number
        }
        Returns: undefined
      }
      search_people_db: {
        Args: {
          p_filters: Json
          p_limit?: number
          p_offset?: number
          p_sort?: string
          p_workspace: string
        }
        Returns: Json
      }
      sending_health: { Args: Record<PropertyKey, never>; Returns: Json }
      set_agency_client_state: {
        Args: { _archived: boolean; _paused: boolean; _workspace: string }
        Returns: undefined
      }
      set_workspace_member_role: {
        Args: { _role: string; _user: string }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      stage_lead_import: {
        Args: { _job: string; _offset: number; _rows: Json }
        Returns: number
      }
      start_lead_import: {
        Args: {
          _list?: string
          _list_name?: string
          _source: string
          _total: number
        }
        Returns: string
      }
      start_lead_research: {
        Args: {
          _brief: Json
          _contacts: string[]
          _key?: string
          _name: string
          _project?: string
        }
        Returns: string
      }
      switch_workspace: { Args: { _workspace: string }; Returns: string }
      unsubscribe_marketing_recipient: {
        Args: { _hash: string }
        Returns: boolean
      }
      update_linkedin_sequence: {
        Args: { _campaign: string; _steps: string[] }
        Returns: undefined
      }
      whatsapp_find_contact: {
        Args: { _digits: string; _workspace: string }
        Returns: string
      }
      workspace_limit_usage: {
        Args: { _ws: string }
        Returns: {
          kind: string
          max_allowed: number
          used: number
        }[]
      }
      workspace_of_user: { Args: { _user: string }; Returns: string }
      workspace_plan_limit: {
        Args: { _kind: string; _ws: string }
        Returns: number
      }
      workspace_role: { Args: { _workspace: string }; Returns: string }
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
