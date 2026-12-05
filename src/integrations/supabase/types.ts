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
      operation_rate_windows: {
        Row: {
          calls: number
          operation: string
          window_start: string
        }
        Insert: {
          calls?: number
          operation: string
          window_start: string
        }
        Update: {
          calls?: number
          operation?: string
          window_start?: string
        }
        Relationships: []
      }
      places_api_settings: {
        Row: {
          id: number
          monthly_limit: number
          updated_at: string
        }
        Insert: {
          id?: number
          monthly_limit?: number
          updated_at?: string
        }
        Update: {
          id?: number
          monthly_limit?: number
          updated_at?: string
        }
        Relationships: []
      }
      places_api_usage: {
        Row: {
          calls: number
          month: string
          updated_at: string
        }
        Insert: {
          calls?: number
          month: string
          updated_at?: string
        }
        Update: {
          calls?: number
          month?: string
          updated_at?: string
        }
        Relationships: []
      }
      prospecting_preferences: {
        Row: {
          countries: Json
          manual_emails: Json
          message_templates: Json
          monthly_sales_goal: number
          profile: Json
          selected_country: string
          updated_at: string
          user_id: string
        }
        Insert: {
          countries?: Json
          manual_emails?: Json
          message_templates?: Json
          monthly_sales_goal?: number
          profile?: Json
          selected_country?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          countries?: Json
          manual_emails?: Json
          message_templates?: Json
          monthly_sales_goal?: number
          profile?: Json
          selected_country?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      prospector_activities: {
        Row: {
          created_at: string
          id: string
          label: string
          lead_name: string
          occurred_at: string
          position: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id: string
          label: string
          lead_name: string
          occurred_at: string
          position: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          lead_name?: string
          occurred_at?: string
          position?: number
          user_id?: string
        }
        Relationships: []
      }
      prospector_contacted_marks: {
        Row: {
          created_at: string
          fingerprint: string
          user_id: string
        }
        Insert: {
          created_at?: string
          fingerprint: string
          user_id?: string
        }
        Update: {
          created_at?: string
          fingerprint?: string
          user_id?: string
        }
        Relationships: []
      }
      prospector_follow_ups: {
        Row: {
          created_at: string
          done: boolean
          due_date: string
          due_time: string
          id: string
          label: string
          lead_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          done?: boolean
          due_date: string
          due_time?: string
          id: string
          label: string
          lead_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          done?: boolean
          due_date?: string
          due_time?: string
          id?: string
          label?: string
          lead_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      prospector_lead_history: {
        Row: {
          created_at: string
          id: string
          label: string
          lead_id: string
          occurred_at: string
          seq: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id: string
          label: string
          lead_id: string
          occurred_at: string
          seq: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          lead_id?: string
          occurred_at?: string
          seq?: number
          user_id?: string
        }
        Relationships: []
      }
      prospector_leads: {
        Row: {
          address_key: string | null
          business: Json
          created_at: string
          favorite: boolean
          id: string
          last_contact: string | null
          next_action: string | null
          next_follow_up: string | null
          notes: string
          saved_at: string
          source_key: string | null
          status: string
          tags: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          address_key?: string | null
          business: Json
          created_at?: string
          favorite?: boolean
          id: string
          last_contact?: string | null
          next_action?: string | null
          next_follow_up?: string | null
          notes?: string
          saved_at: string
          source_key?: string | null
          status?: string
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Update: {
          address_key?: string | null
          business?: Json
          created_at?: string
          favorite?: boolean
          id?: string
          last_contact?: string | null
          next_action?: string | null
          next_follow_up?: string | null
          notes?: string
          saved_at?: string
          source_key?: string | null
          status?: string
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      prospector_sales: {
        Row: {
          client_name: string
          created_at: string
          id: string
          lead_id: string | null
          notes: string
          received_value: number
          sale_date: string
          service: string
          status: string
          total_value: number
          updated_at: string
          user_id: string
        }
        Insert: {
          client_name: string
          created_at?: string
          id: string
          lead_id?: string | null
          notes?: string
          received_value: number
          sale_date: string
          service: string
          status: string
          total_value: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          client_name?: string
          created_at?: string
          id?: string
          lead_id?: string | null
          notes?: string
          received_value?: number
          sale_date?: string
          service?: string
          status?: string
          total_value?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      prospector_saved_searches: {
        Row: {
          created_at: string
          id: string
          payload: Json
          position: number
          searched_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id: string
          payload: Json
          position: number
          searched_at: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          payload?: Json
          position?: number
          searched_at?: string
          user_id?: string
        }
        Relationships: []
      }
      prospector_access_keys: {
        Row: {
          account_number: number
          active: boolean
          auth_user_id: string | null
          created_at: string
          id: string
          key_hash: string
          revoked_at: string | null
        }
        Insert: {
          account_number: number
          active?: boolean
          auth_user_id?: string | null
          created_at?: string
          id?: string
          key_hash: string
          revoked_at?: string | null
        }
        Update: {
          account_number?: number
          active?: boolean
          auth_user_id?: string | null
          created_at?: string
          id?: string
          key_hash?: string
          revoked_at?: string | null
        }
        Relationships: []
      }
      prospector_account_data: {
        Row: {
          account_number: number
          payload: Json
          updated_at: string
        }
        Insert: {
          account_number: number
          payload?: Json
          updated_at?: string
        }
        Update: {
          account_number?: number
          payload?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospector_account_data_account_number_fkey"
            columns: ["account_number"]
            isOneToOne: true
            referencedRelation: "prospector_access_keys"
            referencedColumns: ["account_number"]
          },
        ]
      }
      prospector_accounts: {
        Row: {
          account_number: number
          active: boolean
          auth_user_id: string
          created_at: string
          role: string
          updated_at: string
          username: string
        }
        Insert: {
          account_number: number
          active?: boolean
          auth_user_id: string
          created_at?: string
          role?: string
          updated_at?: string
          username: string
        }
        Update: {
          account_number?: number
          active?: boolean
          auth_user_id?: string
          created_at?: string
          role?: string
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      scoped_operation_windows: {
        Row: {
          calls: number
          operation: string
          subject: string
          window_start: string
        }
        Insert: {
          calls?: number
          operation: string
          subject: string
          window_start: string
        }
        Update: {
          calls?: number
          operation?: string
          subject?: string
          window_start?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: string
          user_id: string
        }
        Insert: {
          id?: string
          role: string
          user_id: string
        }
        Update: {
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      increment_places_usage: {
        Args: { p_calls: number; p_month: string }
        Returns: number
      }
      patch_prospecting_preferences: {
        Args: {
          p_country?: string
          p_patch?: Json
          p_preference_country?: string
        }
        Returns: undefined
      }
      prospector_is_active_admin: { Args: never; Returns: boolean }
      reserve_places_call: {
        Args: never
        Returns: {
          allowed: boolean
          calls: number
          month: string
          monthly_limit: number
        }[]
      }
      reserve_public_operation: {
        Args: { p_operation: string }
        Returns: boolean
      }
      reserve_scoped_operation: {
        Args: { p_operation: string; p_origin: string; p_user: string }
        Returns: boolean
      }
      set_places_limit_authorized: {
        Args: { p_limit: number }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
