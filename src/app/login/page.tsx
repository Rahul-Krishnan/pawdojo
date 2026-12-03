import { AuthForm } from "@/components/auth/auth-form";
import Image from "next/image";
import { loginErrorMessage } from "@/lib/auth/login-errors";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const initialError = loginErrorMessage(error);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-12">
      <Image
        src="/images/logo-with-title.svg"
        alt="Paw Dojo"
        width={280}
        height={140}
        priority
        className="rounded-3xl"
      />
      <div className="mt-6 w-full max-w-sm">
        <AuthForm initialError={initialError} />
      </div>
    </main>
  );
}
