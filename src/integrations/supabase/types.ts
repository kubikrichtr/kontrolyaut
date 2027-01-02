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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      aggregator_daily_recommendations: {
        Row: {
          day_key: string
          listing_id: string
          rank: number
          reason: string
          refreshed_at: string
          scope_key: string
        }
        ComputedFields: never
        Insert: {
          day_key: string
          listing_id: string
          rank: number
          reason: string
          refreshed_at?: string
          scope_key: string
        }
        Update: {
          day_key?: string
          listing_id?: string
          rank?: number
          reason?: string
          refreshed_at?: string
          scope_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "aggregator_daily_recommendations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "aggregator_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      aggregator_listings: {
        Row: {
          brand: string | null
          external_id: string
          first_price_czk: number | null
          first_seen_at: string
          fuel: string | null
          id: string
          image_url: string | null
          last_checked_at: string
          last_confirmed_at: string
          last_seen_at: string
          locality: string | null
          mileage_km: number | null
          model: string | null
          next_check_at: string
          postal_code: string | null
          posted_on: string | null
          power_kw: number | null
          price_checked_at: string | null
          price_czk: number | null
          removal_detected_at: string | null
          removed_at: string | null
          snippet: string | null
          source_id: string
          status: string
          title: string
          transmission: string | null
          unchanged_checks: number
          url: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          external_id: string
          first_price_czk?: number | null
          first_seen_at?: string
          fuel?: string | null
          id?: string
          image_url?: string | null
          last_checked_at?: string
          last_confirmed_at?: string
          last_seen_at?: string
          locality?: string | null
          mileage_km?: number | null
          model?: string | null
          next_check_at?: string
          postal_code?: string | null
          posted_on?: string | null
          power_kw?: number | null
          price_checked_at?: string | null
          price_czk?: number | null
          removal_detected_at?: string | null
          removed_at?: string | null
          snippet?: string | null
          source_id: string
          status?: string
          title: string
          transmission?: string | null
          unchanged_checks?: number
          url: string
          year?: number | null
        }
        Update: {
          brand?: string | null
          external_id?: string
          first_price_czk?: number | null
          first_seen_at?: string
          fuel?: string | null
          id?: string
          image_url?: string | null
          last_checked_at?: string
          last_confirmed_at?: string
          last_seen_at?: string
          locality?: string | null
          mileage_km?: number | null
          model?: string | null
          next_check_at?: string
          postal_code?: string | null
          posted_on?: string | null
          power_kw?: number | null
          price_checked_at?: string | null
          price_czk?: number | null
          removal_detected_at?: string | null
          removed_at?: string | null
          snippet?: string | null
          source_id?: string
          status?: string
          title?: string
          transmission?: string | null
          unchanged_checks?: number
          url?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "aggregator_listings_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "aggregator_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      aggregator_photos: {
        Row: {
          attempts: number
          external_id: string
          file_name: string
          pending: boolean
          source_id: string
          stamp: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          external_id: string
          file_name: string
          pending?: boolean
          source_id: string
          stamp?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          external_id?: string
          file_name?: string
          pending?: boolean
          source_id?: string
          stamp?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aggregator_photos_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "aggregator_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      aggregator_price_history: {
        Row: {
          id: string
          listing_id: string
          price_czk: number
          recorded_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          listing_id: string
          price_czk: number
          recorded_at?: string
        }
        Update: {
          id?: string
          listing_id?: string
          price_czk?: number
          recorded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aggregator_price_history_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "aggregator_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      aggregator_runs: {
        Row: {
          added: number | null
          checked: number | null
          crawl_offset: number | null
          duration_ms: number
          failed_pages: number | null
          finished_at: string
          id: string
          loaded: number | null
          message: string
          mode: string
          next_position: string | null
          outcome: string
          price_changes: number | null
          removed: number | null
          requests: number | null
          source_id: string | null
          source_kind: string | null
          source_name: string | null
          started_at: string
          unclear: number | null
        }
        ComputedFields: never
        Insert: {
          added?: number | null
          checked?: number | null
          crawl_offset?: number | null
          duration_ms?: number
          failed_pages?: number | null
          finished_at?: string
          id?: string
          loaded?: number | null
          message?: string
          mode?: string
          next_position?: string | null
          outcome: string
          price_changes?: number | null
          removed?: number | null
          requests?: number | null
          source_id?: string | null
          source_kind?: string | null
          source_name?: string | null
          started_at: string
          unclear?: number | null
        }
        Update: {
          added?: number | null
          checked?: number | null
          crawl_offset?: number | null
          duration_ms?: number
          failed_pages?: number | null
          finished_at?: string
          id?: string
          loaded?: number | null
          message?: string
          mode?: string
          next_position?: string | null
          outcome?: string
          price_changes?: number | null
          removed?: number | null
          requests?: number | null
          source_id?: string | null
          source_kind?: string | null
          source_name?: string | null
          started_at?: string
          unclear?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "aggregator_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "aggregator_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      aggregator_sources: {
        Row: {
          active: boolean
          crawl_offset: number
          created_at: string
          id: string
          kind: string
          last_run_at: string | null
          last_status: string | null
          name: string
          url: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          crawl_offset?: number
          created_at?: string
          id?: string
          kind?: string
          last_run_at?: string | null
          last_status?: string | null
          name: string
          url: string
        }
        Update: {
          active?: boolean
          crawl_offset?: number
          created_at?: string
          id?: string
          kind?: string
          last_run_at?: string | null
          last_status?: string | null
          name?: string
          url?: string
        }
        Relationships: []
      }
      aggregator_targets: {
        Row: {
          brand: string | null
          created_at: string
          feed_stamp: string | null
          id: string
          last_crawled_at: string | null
          source_id: string
          url: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          created_at?: string
          feed_stamp?: string | null
          id?: string
          last_crawled_at?: string | null
          source_id: string
          url: string
        }
        Update: {
          brand?: string | null
          created_at?: string
          feed_stamp?: string | null
          id?: string
          last_crawled_at?: string | null
          source_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "aggregator_targets_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "aggregator_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      aggregator_type_price_days: {
        Row: {
          active_count: number
          average_price: number
          brand: string
          day: string
          median_price: number
          model: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_count: number
          average_price: number
          brand: string
          day: string
          median_price: number
          model: string
          updated_at?: string
        }
        Update: {
          active_count?: number
          average_price?: number
          brand?: string
          day?: string
          median_price?: number
          model?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_listing_analyses: {
        Row: {
          completed_at: string | null
          created_at: string
          email: string
          id: string
          ip_hash: string
          risk_level: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          email: string
          id?: string
          ip_hash: string
          risk_level?: string | null
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          email?: string
          id?: string
          ip_hash?: string
          risk_level?: string | null
          status?: string
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          content: string
          cover_image_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          published: boolean
          published_at: string | null
          slug: string
          title: string
        }
        ComputedFields: never
        Insert: {
          content: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published?: boolean
          published_at?: string | null
          slug: string
          title: string
        }
        Update: {
          content?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          published?: boolean
          published_at?: string | null
          slug?: string
          title?: string
        }
        Relationships: []
      }
      faq_items: {
        Row: {
          answer: string
          created_at: string
          id: string
          published: boolean
          question: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          answer: string
          created_at?: string
          id?: string
          published?: boolean
          question: string
          sort_order?: number
        }
        Update: {
          answer?: string
          created_at?: string
          id?: string
          published?: boolean
          question?: string
          sort_order?: number
        }
        Relationships: []
      }
      inspection_orders: {
        Row: {
          car_brand: string
          car_model: string | null
          car_url: string | null
          car_year: number | null
          created_at: string
          email: string
          full_name: string
          id: string
          location: string | null
          note: string | null
          phone: string
          preferred_date: string | null
          source_site: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          car_brand: string
          car_model?: string | null
          car_url?: string | null
          car_year?: number | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          location?: string | null
          note?: string | null
          phone: string
          preferred_date?: string | null
          source_site?: string
          status?: string
          user_id?: string | null
        }
        Update: {
          car_brand?: string
          car_model?: string | null
          car_url?: string | null
          car_year?: number | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          location?: string | null
          note?: string | null
          phone?: string
          preferred_date?: string | null
          source_site?: string
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          phone?: string | null
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          phone?: string | null
        }
        Relationships: []
      }
      realized_inspections: {
        Row: {
          car_brand: string
          car_model: string
          created_at: string
          id: string
          image_url: string | null
          published: boolean
          score: number | null
          score_label: string | null
          summary: string | null
          title: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          car_brand: string
          car_model: string
          created_at?: string
          id?: string
          image_url?: string | null
          published?: boolean
          score?: number | null
          score_label?: string | null
          summary?: string | null
          title: string
          year?: number | null
        }
        Update: {
          car_brand?: string
          car_model?: string
          created_at?: string
          id?: string
          image_url?: string | null
          published?: boolean
          score?: number | null
          score_label?: string | null
          summary?: string | null
          title?: string
          year?: number | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      aggregator_close_feed: {
        Args: { p_prefix: string; p_present: string[]; p_source_id: string }
        Returns: number
      }
      aggregator_confirm_feeds: {
        Args: { p_prefixes: string[]; p_source_id: string }
        Returns: undefined
      }
      aggregator_facets: {
        Args: Record<PropertyKey, never>
        Returns: {
          brand: string
          listings: number
          model: string
        }[]
      }
      aggregator_ingest: {
        Args: { p_rows: Json; p_source_id: string }
        Returns: number
      }
      aggregator_log_run: {
        Args: {
          p_run: Json
          p_source_id: string
          p_status: string
          p_touch: boolean
        }
        Returns: undefined
      }
      aggregator_mark_checked: {
        Args: { p_alive: string[]; p_gone: string[]; p_unknown?: string[] }
        Returns: undefined
      }
      aggregator_market_stats: {
        Args: { p_brand?: string; p_model?: string }
        Returns: {
          active_count: number
          average_days: number
          average_price: number
          median_days: number
          median_price: number
          median_removed_price: number
          removed_count: number
        }[]
      }
      aggregator_photo_stored: {
        Args: { p_external_id: string; p_source_id: string; p_url: string }
        Returns: undefined
      }
      aggregator_price_warning_benchmarks: {
        Args: { p_ids: string[] }
        Returns: {
          listing_id: string
          median_price: number
          peer_count: number
        }[]
      }
      aggregator_queue_photos: {
        Args: { p_rows: Json; p_source_id: string }
        Returns: undefined
      }
      aggregator_recommendation_candidates: {
        Args: { p_brand?: string; p_model?: string }
        Returns: {
          brand: string | null
          external_id: string
          first_price_czk: number | null
          first_seen_at: string
          fuel: string | null
          id: string
          image_url: string | null
          last_checked_at: string
          last_confirmed_at: string
          last_seen_at: string
          locality: string | null
          mileage_km: number | null
          model: string | null
          next_check_at: string
          postal_code: string | null
          posted_on: string | null
          power_kw: number | null
          price_checked_at: string | null
          price_czk: number | null
          removal_detected_at: string | null
          removed_at: string | null
          snippet: string | null
          source_id: string
          status: string
          title: string
          transmission: string | null
          unchanged_checks: number
          url: string
          year: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "aggregator_listings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      aggregator_record_checks: {
        Args: { p_alive: Json; p_gone: string[]; p_unknown: string[] }
        Returns: number
      }
      aggregator_same_vehicle: {
        Args: {
          a_brand: string
          a_model: string
          b_brand: string
          b_model: string
        }
        Returns: boolean
      }
      aggregator_save_daily_recommendations: {
        Args: { p_day_key: string; p_rows: Json; p_scope_key: string }
        Returns: undefined
      }
      aggregator_smart_recommendation_candidates: {
        Args: { p_brand?: string; p_model?: string }
        Returns: {
          bucket: string
          listing_id: string
          median_km: number
          median_price: number
          peer_count: number
        }[]
      }
      aggregator_snapshot_types: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      aggregator_type_prices: {
        Args: {
          p_brand: string
          p_model: string
          p_year_from?: number
          p_year_to?: number
        }
        Returns: {
          average_days: number
          average_offered_price: number
          average_sold_price: number
          median_sold_price: number
          offered_count: number
          period_average_price: number
          period_days: number
          period_since: string
          sold_count: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const
