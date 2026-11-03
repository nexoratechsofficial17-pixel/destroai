import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const conversationsQuery = queryOptions({
  queryKey: ["conversations"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("conversations")
      .select("id, title, pinned, model, updated_at")
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false });
    if (error) throw new Error("Couldn't load your chats.");
    return data;
  },
});

export const messagesQuery = (conversationId: string) =>
  queryOptions({
    queryKey: ["messages", conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, role, content, created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });
      if (error) throw new Error("Couldn't load this chat.");
      return data;
    },
  });

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) throw new Error("Not signed in");
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, custom_instructions, default_model")
      .eq("id", u.user.id)
      .maybeSingle();
    if (error) throw new Error("Couldn't load your profile.");
    if (data) return { ...data, email: u.user.email ?? "" };
    const { data: created, error: insErr } = await supabase
      .from("profiles")
      .insert({ id: u.user.id, display_name: u.user.email?.split("@")[0] ?? null })
      .select("id, display_name, custom_instructions, default_model")
      .single();
    if (insErr) throw new Error("Couldn't create your profile.");
    return { ...created, email: u.user.email ?? "" };
  },
});
