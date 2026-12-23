export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type FamilyRole = "parent" | "grandparent" | "family";
export type InviteRelationship = "grandma" | "grandpa" | "aunt" | "uncle" | "other";
export type MediaKind = "image" | "video";
export type ReactionEmoji = "❤️" | "😍" | "😂" | "🥹";

export const REACTION_EMOJIS: ReactionEmoji[] = ["❤️", "😍", "😂", "🥹"];

export const RELATIONSHIP_OPTIONS: { value: InviteRelationship; label: string }[] = [
  { value: "grandma", label: "Grandma" },
  { value: "grandpa", label: "Grandpa" },
  { value: "aunt", label: "Aunt" },
  { value: "uncle", label: "Uncle" },
  { value: "other", label: "Other" },
];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          created_at: string;
          updated_at: string;
          avatar_object_key: string | null;
        };
        Insert: {
          id: string;
          display_name?: string;
          created_at?: string;
          updated_at?: string;
          avatar_object_key?: string | null;
        };
        Update: {
          display_name?: string;
          updated_at?: string;
          avatar_object_key?: string | null;
        };
        Relationships: [];
      };
      families: {
        Row: {
          id: string;
          name: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_by: string;
          created_at?: string;
        };
        Update: {
          name?: string;
        };
        Relationships: [];
      };
      children: {
        Row: {
          id: string;
          family_id: string;
          name: string;
          date_of_birth: string;
          profile_image_key: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          name: string;
          date_of_birth: string;
          profile_image_key?: string | null;
        };
        Update: {
          name?: string;
          date_of_birth?: string;
          profile_image_key?: string | null;
        };
        Relationships: [];
      };
      family_members: {
        Row: {
          id: string;
          family_id: string;
          user_id: string;
          role: FamilyRole;
          relationship: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          user_id: string;
          role: FamilyRole;
          relationship: string;
        };
        Update: {
          role?: FamilyRole;
          relationship?: string;
        };
        Relationships: [];
      };
      invites: {
        Row: {
          id: string;
          family_id: string;
          inviter_id: string;
          intended_relationship: InviteRelationship;
          token: string;
          expires_at: string;
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
        };
        Insert: {
          family_id: string;
          inviter_id: string;
          intended_relationship: InviteRelationship;
          token: string;
          expires_at: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
        };
        Relationships: [];
      };
      moments: {
        Row: {
          id: string;
          family_id: string;
          child_id: string;
          creator_id: string;
          caption: string | null;
          occurred_at: string;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          import_id: string | null;
        };
        Insert: {
          id?: string;
          family_id: string;
          child_id: string;
          creator_id: string;
          caption?: string | null;
          occurred_at?: string;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
          import_id?: string | null;
        };
        Update: {
          caption?: string | null;
          occurred_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
          import_id?: string | null;
        };
        Relationships: [];
      };
      media: {
        Row: {
          id: string;
          moment_id: string;
          family_id: string;
          object_key: string;
          kind: MediaKind;
          mime_type: string;
          byte_size: number;
          sort_order: number;
          created_at: string;
          content_hash: string | null;
          hash_algorithm: string | null;
          placeholder_data_url: string | null;
        };
        Insert: {
          moment_id: string;
          family_id: string;
          object_key: string;
          kind: MediaKind;
          mime_type: string;
          byte_size: number;
          sort_order?: number;
          content_hash?: string | null;
          hash_algorithm?: string | null;
          placeholder_data_url?: string | null;
        };
        Update: {
          mime_type?: string;
          byte_size?: number;
          sort_order?: number;
          content_hash?: string | null;
          hash_algorithm?: string | null;
          placeholder_data_url?: string | null;
        };
        Relationships: [];
      };
      reactions: {
        Row: {
          id: string;
          moment_id: string;
          family_id: string;
          user_id: string;
          emoji: ReactionEmoji;
          created_at: string;
        };
        Insert: {
          moment_id: string;
          family_id: string;
          user_id: string;
          emoji: ReactionEmoji;
        };
        Update: {
          emoji?: ReactionEmoji;
        };
        Relationships: [];
      };
      comments: {
        Row: {
          id: string;
          moment_id: string;
          family_id: string;
          user_id: string;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          moment_id: string;
          family_id: string;
          user_id: string;
          body: string;
        };
        Update: {
          body?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      apply_memory_edit: {
        Args: { p_id: string; p_caption: string | null; p_occurred: string;
          p_remove: string[]; p_expected: string | null; p_add: Json };
        Returns: undefined;
      };
      stage_memory_object: { Args: { p_family: string; p_key: string }; Returns: undefined };
      finalize_memory_import: {
        Args: {
          p_import: string; p_family: string; p_child: string;
          p_occurred: string; p_caption: string | null; p_items: Json;
        };
        Returns: string;
      };
      is_family_member: {
        Args: { p_family_id: string };
        Returns: boolean;
      };
      is_family_parent: {
        Args: { p_family_id: string };
        Returns: boolean;
      };
      is_moment_creator: {
        Args: { p_moment_id: string };
        Returns: boolean;
      };
      can_edit_moment: {
        Args: { p_moment_id: string };
        Returns: boolean;
      };
      moment_family_id: {
        Args: { p_moment_id: string };
        Returns: string | null;
      };
      preview_invite: {
        Args: { p_token: string };
        Returns: {
          family_id: string | null;
          family_name: string | null;
          child_name: string | null;
          inviter_name: string | null;
          intended_relationship: InviteRelationship;
          expires_at: string;
          accepted_at: string | null;
        }[];
      };
      accept_invite: {
        Args: { p_token: string };
        Returns: string;
      };
      create_family_with_child: {
        Args: {
          p_family_name: string;
          p_child_name: string;
          p_date_of_birth: string;
        };
        Returns: { family_id: string; child_id: string }[];
      };
    };
    Enums: {
      family_role: FamilyRole;
      invite_relationship: InviteRelationship;
      media_kind: MediaKind;
      reaction_emoji: ReactionEmoji;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
