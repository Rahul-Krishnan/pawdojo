"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { planDelete } from "@/lib/dogs/archive";

export async function deleteDog(dogId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  const { data: userDogs } = await supabase
    .from("dogs")
    .select("id, archived_at")
    .eq("user_id", user.id)
    .order("created_at");

  if (!userDogs || userDogs.length === 0) {
    return { error: "No dogs found" };
  }

  const admin = createAdminClient();

  const { data: profile } = await admin
    .from("user_profiles")
    .select("active_dog_id")
    .eq("id", user.id)
    .single();

  // An archived dog can always be deleted. An unarchived one cannot be the
  // last: the account would be left with nothing to train.
  const plan = planDelete(userDogs, dogId, profile?.active_dog_id);
  if ("error" in plan) return { error: plan.error };

  if (plan.nextActiveDogId) {
    await admin
      .from("user_profiles")
      .update({ active_dog_id: plan.nextActiveDogId, updated_at: new Date().toISOString() })
      .eq("id", user.id);
  }

  // Delete the dog (cascades to dog_skill_progress, lesson_completions, training_sessions via FK)
  const { error } = await admin
    .from("dogs")
    .delete()
    .eq("id", dogId)
    .eq("user_id", user.id);

  if (error) {
    console.error("Failed to delete dog:", error.message);
    return { error: "Failed to delete. Please try again." };
  }

  revalidatePath("/", "layout");

  return { success: true };
}
