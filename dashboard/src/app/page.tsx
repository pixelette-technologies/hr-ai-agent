import {
  canChangeDirectory,
  canCorrectAttendance,
  canEditLeaveBalances,
  MissingSessionError,
  requireActor,
} from "@/shell/actor";
import { readWorkingEmployees } from "@/shell/employees";
import { nav } from "@/shell/nav";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let actor: Awaited<ReturnType<typeof requireActor>> | null = null;
  try {
    actor = await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
  }

  const employees = actor ? await readWorkingEmployees() : [];

  return (
    <main>
      <nav aria-label="Features" id="feature-nav">
        {nav.length > 0 ? (
          <ul className="plain">
            {nav.map((item) => (
              <li key={item.href}>
                <a href={item.href}>{item.label}</a>
              </li>
            ))}
          </ul>
        ) : null}
      </nav>
      {actor ? (
        <>
          <section className="card" id="actor">
            <h2>Signed in</h2>
            <p>
              {actor.email}
              <br />
              Actor {actor.id}
              <br />
              Role {actor.role}
            </p>
            <ul className="plain">
              <li>Change directory: {canChangeDirectory(actor) ? "yes" : "no"}</li>
              <li>Correct attendance: {canCorrectAttendance(actor) ? "yes" : "no"}</li>
              <li>Edit leave balances: {canEditLeaveBalances(actor) ? "yes" : "no"}</li>
            </ul>
          </section>
          {nav.length === 0 ? <p className="muted">No features are linked.</p> : null}
          <section className="card" id="employees">
            <h2>Read from Neon</h2>
            <ul className="plain">
              {employees.map((person) => (
                <li key={person.id}>{person.fullName}</li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <section className="card">
          <p>Sign in to read the directory.</p>
          {nav.length === 0 ? <p className="muted">No features are linked.</p> : null}
        </section>
      )}
    </main>
  );
}
