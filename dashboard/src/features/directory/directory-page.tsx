import type { CSSProperties } from "react";
import { canChangeDirectory, MissingSessionError, requireActor } from "../../shell/actor";
import {
  createEmployeeAction,
  markLeftAction,
  softDeleteEmployeeAction,
  updateEmployeeAction,
} from "./actions";
import { DirectoryList } from "./list-view";
import { DIRECTORY_ROLES, DIRECTORY_STATUSES, listWorkingDirectory, type DirectoryPerson } from "./query";

export const dynamic = "force-dynamic";

const controlStyle: CSSProperties = {
  font: "inherit",
  padding: "0.55rem 0.65rem",
  border: "1px solid var(--line)",
  borderRadius: "8px",
  background: "white",
  color: "var(--ink)",
};

const actionRowStyle: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "0.5rem",
  marginTop: "0.75rem",
};

export default async function DirectoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; saved?: string }>;
}) {
  let actor: Awaited<ReturnType<typeof requireActor>> | null = null;
  try {
    actor = await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
  }

  if (!actor) {
    return (
      <main>
        <section className="card">
          <h2>Directory</h2>
          <p>Sign in to read the directory.</p>
          <p>
            <a href="/sign-in">Sign in</a>
          </p>
        </section>
      </main>
    );
  }

  const people = await listWorkingDirectory();
  const params = searchParams ? await searchParams : {};
  const error = params.error || "";
  const saved = params.saved === "1";
  const allowed = canChangeDirectory(actor);

  return (
    <main>
      <section className="card">
        <h2>Directory</h2>
        <p className="muted">Working list. Left people stay here. Soft-delete only sets a timestamp.</p>
        {error ? (
          <p className="alert" role="alert">
            {error}
          </p>
        ) : null}
        {saved ? <p className="ok">Saved.</p> : null}
        {allowed ? <CreateForm people={people} /> : null}
      </section>
      <DirectoryList
        people={people}
        renderActions={allowed ? (person) => <EmployeeEditor people={people} person={person} /> : undefined}
      />
    </main>
  );
}

function CreateForm({ people }: { people: readonly DirectoryPerson[] }) {
  return (
    <form action={createEmployeeAction} autoComplete="off" className="stack">
      <h3 style={{ fontSize: "1.05rem", margin: "0.5rem 0 0" }}>Add employee</h3>
      <PersonFields people={people} person={null} />
      <button type="submit">Add employee</button>
    </form>
  );
}

function EmployeeEditor({
  people,
  person,
}: {
  people: readonly DirectoryPerson[];
  person: DirectoryPerson;
}) {
  return (
    <>
      <form action={updateEmployeeAction} autoComplete="off" className="stack">
        <input name="id" type="hidden" value={person.id} />
        <PersonFields people={people} person={person} />
        <button type="submit">Save</button>
      </form>
      <div style={actionRowStyle}>
        {person.status === "active" ? (
          <form action={markLeftAction}>
            <input name="id" type="hidden" value={person.id} />
            <button className="secondary" type="submit">
              Mark left
            </button>
          </form>
        ) : null}
        <form action={softDeleteEmployeeAction}>
          <input name="id" type="hidden" value={person.id} />
          <button className="secondary" type="submit">
            Soft-delete
          </button>
        </form>
      </div>
    </>
  );
}

function PersonFields({
  people,
  person,
}: {
  people: readonly DirectoryPerson[];
  person: DirectoryPerson | null;
}) {
  return (
    <>
      <label>
        Name
        <input defaultValue={person?.fullName ?? ""} name="fullName" required type="text" />
      </label>
      <label>
        Work email
        <input
          defaultValue={person?.workEmail ?? ""}
          name="workEmail"
          spellCheck={false}
          type="email"
        />
      </label>
      <label>
        Slack user id
        <input
          defaultValue={person?.slackUserId ?? ""}
          name="slackUserId"
          spellCheck={false}
          type="text"
        />
      </label>
      <label>
        Role
        <select defaultValue={person?.role ?? "EMPLOYEE"} name="role" required style={controlStyle}>
          {DIRECTORY_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </label>
      <label>
        Manager
        <ManagerSelect people={people} selectedId={person?.managerId ?? null} selectedName={person?.managerName ?? null} />
      </label>
      <label>
        Start date
        <input defaultValue={person?.startDate ?? ""} name="startDate" type="date" />
      </label>
      <label>
        Status
        <select defaultValue={person?.status ?? "active"} name="status" required style={controlStyle}>
          {DIRECTORY_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function ManagerSelect({
  people,
  selectedId,
  selectedName,
}: {
  people: readonly DirectoryPerson[];
  selectedId: string | null;
  selectedName: string | null;
}) {
  const options = people.map((person) => ({ id: person.id, label: person.fullName }));
  if (selectedId && !options.some((option) => option.id === selectedId)) {
    options.push({ id: selectedId, label: selectedName ?? selectedId });
  }
  return (
    <select defaultValue={selectedId ?? ""} name="managerId" style={controlStyle}>
      <option value="">None</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
