"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { planArchive } from "@/lib/dogs/archive";

// Archiving hides a dog from the dog switcher and keeps all of its data.
// Unarchiving brings it back exactly as it was. See src/lib/dogs/archive.ts
// for the rules.

export async function archiveDog(dogId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  const admin = createAdminClient();

  const [{ data: userDogs, error: dogsError }, { data: profile }] = await Promise.all([
    supabase
      .from("dogs")
      .select("id, archived_at")
      .eq("user_id", user.id)
      .order("created_at"),
    admin.from("user_profiles").select("active_dog_id").eq("id", user.id).single(),
  ]);

  // A failed read must not look like "this is not your dog".
  if (dogsError || !userDogs) {
    console.error("Failed to load dogs before archiving:", dogsError?.message);
    return { error: "Failed to archive. Please try again." };
  }

  const plan = planArchive(userDogs, dogId, profile?.active_dog_id);
  if ("error" in plan) return { error: plan.error };
  if ("alreadyArchived" in plan) return { success: true };

  const now = new Date().toISOString();

  // Move the active dog first: if the second write fails, the account is left
  // with a different active dog, never with an archived one.
  if (plan.nextActiveDogId) {
    const { error: switchError } = await admin
      .from("user_profiles")
      .update({ active_dog_id: plan.nextActiveDogId, updated_at: now })
      .eq("id", user.id);
    if (switchError) {
      console.error("Failed to switch dog before archiving:", switchError.message);
      return { error: "Failed to archive. Please try again." };
    }
  }

  const { error } = await admin
    .from("dogs")
    .update({ archived_at: now })
    .eq("id", dogId)
    .eq("user_id", user.id);

  if (error) {
    console.error("Failed to archive dog:", error.message);
    return { error: "Failed to archive. Please try again." };
  }

  revalidatePath("/", "layout");

  return { success: true };
}

export async function unarchiveDog(dogId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  const { data: dog } = await supabase
    .from("dogs")
    .select("id")
    .eq("id", dogId)
    .eq("user_id", user.id)
    .single();

  if (!dog) {
    return { error: "Dog not found" };
  }

  const admin = createAdminClient();

  // The active dog is left alone: bringing a dog back should not pull the
  // user away from the one they are training.
  const { error } = await admin
    .from("dogs")
    .update({ archived_at: null })
    .eq("id", dogId)
    .eq("user_id", user.id);

  if (error) {
    console.error("Failed to unarchive dog:", error.message);
    return { error: "Failed to unarchive. Please try again." };
  }

  revalidatePath("/", "layout");

  return { success: true };
}
