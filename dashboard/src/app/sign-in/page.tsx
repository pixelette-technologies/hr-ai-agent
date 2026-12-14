import { redirect } from "next/navigation";
import { signInAction } from "../actions";
import { auth } from "@/auth";
import { actorFromSession, MissingSessionError } from "@/shell/actor";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string }>;
}) {
  const session = await auth();
  try {
    actorFromSession(session?.user?.email);
    redirect("/");
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
  }

  const params = await searchParams;

  return (
    <main className="signin">
      <section className="card">
        <h2>Sign in</h2>
        {params.error ? (
          <p className="alert" role="alert">
            The email or password was not accepted.
          </p>
        ) : null}
        {params.reset ? <p className="ok">Password updated. Sign in with the new password.</p> : null}
        <form action={signInAction} className="stack">
          <label>
            Email
            <input autoComplete="username" name="email" required type="email" />
          </label>
          <label>
            Password
            <input autoComplete="current-password" name="password" required type="password" />
          </label>
          <button type="submit">Sign in</button>
        </form>
        <p>
          <a href="/forgot-password">Forgot password</a>
        </p>
      </section>
    </main>
  );
}
