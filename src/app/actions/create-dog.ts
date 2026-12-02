"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateDogInput } from "@/lib/validation/dog";
import { isValidTimeZone } from "@/lib/validation/timezone";
import { redirect } from "next/navigation";

export async function createDog(formData: {
  name: string;
  breed: string | null;
  birthday: string | null;
  timezone?: string | null;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated" };
  }

  const validationError = validateDogInput(formData);
  if (validationError) {
    return { error: validationError };
  }

  const admin = createAdminClient();

  const { data: newDog, error } = await admin
    .from("dogs")
    .insert({
      user_id: user.id,
      name: formData.name.trim(),
      breed: formData.breed?.trim() || null,
      birthday: formData.birthday || null,
    })
    .select("id")
    .single();

  if (error || !newDog) {
    console.error("Failed to create dog:", error?.message);
    return { error: "Something went wrong. Please try again." };
  }

  await admin
    .from("user_profiles")
    .update({
      active_dog_id: newDog.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);

  // Accounts are created with timezone 'UTC' and nothing set it, so streak
  // days and the daily XP cap rolled over at UTC midnight for everyone. Adopt
  // the browser's zone, but only while the timezone has never been set
  // (timezone_set, migration 014): a zone picked in the profile is never
  // overwritten, including a deliberate UTC. The condition is part of the
  // update itself, so a profile save racing this one wins.
  if (typeof formData.timezone === "string" && isValidTimeZone(formData.timezone)) {
    const { error: timezoneError } = await admin
      .from("user_profiles")
      .update({ timezone: formData.timezone, timezone_set: true })
      .eq("id", user.id)
      .eq("timezone_set", false);
    if (timezoneError) {
      // The dog exists; a missed adoption is not worth failing the request.
      console.error("Failed to adopt timezone:", timezoneError.message);
    }
  }

  redirect("/dashboard");
}
