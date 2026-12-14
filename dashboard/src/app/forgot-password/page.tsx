import { resetPasswordAction } from "../actions";

const ERRORS: Record<string, string> = {
  rejected: "That reset was not accepted.",
  short: "Use at least 12 characters.",
  mismatch: "The two passwords do not match.",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const message = params.error ? ERRORS[params.error] : null;

  return (
    <main className="signin">
      <section className="card">
        <h2>Forgot password</h2>
        <p className="muted">
          This app does not send email. Enter the recovery code for hr@pixelette.tech or
          admin@pixelette.tech.
        </p>
        {message ? (
          <p className="alert" role="alert">
            {message}
          </p>
        ) : null}
        <form action={resetPasswordAction} className="stack">
          <label>
            Email
            <input autoComplete="username" name="email" required type="email" />
          </label>
          <label>
            Recovery code
            <input autoComplete="off" name="recoveryCode" required type="password" />
          </label>
          <label>
            New password
            <input autoComplete="new-password" minLength={12} name="password" required type="password" />
          </label>
          <label>
            Confirm password
            <input autoComplete="new-password" minLength={12} name="confirm" required type="password" />
          </label>
          <button type="submit">Update password</button>
        </form>
        <p>
          <a href="/sign-in">Back to sign in</a>
        </p>
      </section>
    </main>
  );
}
