import type { CSSProperties } from "react";
import Link from "next/link";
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

const actionRowStyle: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "0.5rem",
  marginTop: "0.75rem",
};

export default async function DirectoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; saved?: string; person?: string; new?: string }>;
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
        <h2>People</h2>
        <section className="card">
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
  const creating = params.new === "1";
  const selectedId = creating ? null : (params.person ?? null);
  const selected = selectedId ? (people.find((person) => person.id === selectedId) ?? null) : null;

  return (
    <main className="people-page">
      <div className="people-head">
        <h2>People</h2>
        <p className="muted">Working list. Left people stay here. Soft-delete only sets a timestamp.</p>
        {error ? (
          <p className="alert" role="alert">
            {error}
          </p>
        ) : null}
        {saved ? <p className="ok">Saved.</p> : null}
      </div>
      <div className="people-split">
        <section aria-label="People list" className="people-pane">
          <div className="people-pane-toolbar">
            <h3 className="people-pane-title">Directory</h3>
            {allowed ? (
              <Link className="btn" href="/directory?new=1">
                Add employee
              </Link>
            ) : null}
          </div>
          <DirectoryList people={people} selectedId={selectedId} />
        </section>
        <section aria-label="Person detail" className="people-pane">
          <PersonPane allowed={allowed} creating={creating} people={people} selected={selected} />
        </section>
      </div>
    </main>
  );
}

function PersonPane({
  creating,
  people,
  selected,
  allowed,
}: {
  creating: boolean;
  people: readonly DirectoryPerson[];
  selected: DirectoryPerson | null;
  allowed: boolean;
}) {
  if (creating) {
    if (!allowed) {
      return <p className="muted people-empty">This account cannot add employees.</p>;
    }
    return <CreateForm people={people} />;
  }

  if (!selected) {
    return <p className="muted people-empty">Select a person to view or edit.</p>;
  }

  if (!allowed) {
    return (
      <>
        <h3 className="people-pane-title">{selected.fullName}</h3>
        <PersonFieldsRead person={selected} />
      </>
    );
  }

  return <EmployeeEditor people={people} person={selected} />;
}

function CreateForm({ people }: { people: readonly DirectoryPerson[] }) {
  return (
    <form action={createEmployeeAction} autoComplete="off" className="stack">
      <h3 className="people-pane-title">Add employee</h3>
      <PersonFields people={people} person={null} />
      <button className="btn-primary" type="submit">
        Add employee
      </button>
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
        <h3 className="people-pane-title">{person.fullName}</h3>
        <input name="id" type="hidden" value={person.id} />
        <PersonFields people={people} person={person} />
        <button className="btn-primary" type="submit">
          Save
        </button>
      </form>
      <div style={actionRowStyle}>
        {person.status === "active" ? (
          <form action={markLeftAction}>
            <input name="id" type="hidden" value={person.id} />
            <button className="btn" type="submit">
              Mark left
            </button>
          </form>
        ) : null}
        <form action={softDeleteEmployeeAction}>
          <input name="id" type="hidden" value={person.id} />
          <button className="btn" type="submit">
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
        <select defaultValue={person?.role ?? "EMPLOYEE"} name="role" required>
          {DIRECTORY_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </label>
      <label>
        Manager
        <ManagerSelect
          people={people}
          selectedId={person?.managerId ?? null}
          selectedName={person?.managerName ?? null}
        />
      </label>
      <label>
        Start date
        <input defaultValue={person?.startDate ?? ""} name="startDate" type="date" />
      </label>
      <label>
        Status
        <select defaultValue={person?.status ?? "active"} name="status" required>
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

function PersonFieldsRead({ person }: { person: DirectoryPerson }) {
  return (
    <dl className="people-read">
      <dt className="muted">Work email</dt>
      <dd>{person.workEmail ?? ""}</dd>
      <dt className="muted">Slack user id</dt>
      <dd>{person.slackUserId ?? ""}</dd>
      <dt className="muted">Role</dt>
      <dd>{person.role}</dd>
      <dt className="muted">Manager</dt>
      <dd>{person.managerName ?? ""}</dd>
      <dt className="muted">Start date</dt>
      <dd>{person.startDate ?? ""}</dd>
      <dt className="muted">Status</dt>
      <dd>{person.status}</dd>
    </dl>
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
    <select defaultValue={selectedId ?? ""} name="managerId">
      <option value="">None</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
