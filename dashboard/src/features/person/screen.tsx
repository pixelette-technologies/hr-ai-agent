import { correctAttendanceAction } from "@/features/attendance/actions";
import { readEmployeeAttendance } from "@/features/attendance/query";
import {
  markLeftAction,
  softDeleteEmployeeAction,
  updateEmployeeAction,
} from "@/features/directory/actions";
import { listWorkingDirectory, readDirectoryPerson } from "@/features/directory/query";
import {
  canChangeDirectory,
  canCorrectAttendance,
  MissingSessionError,
  requireActor,
} from "@/shell/actor";
import { PersonMissing, PersonSignedOut, PersonView } from "./view";

export const dynamic = "force-dynamic";

export default async function PersonScreen({
  params,
}: {
  params: Promise<{ id: string }>;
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
    return <PersonSignedOut />;
  }

  const { id } = await params;
  const [people, person, rows] = await Promise.all([
    listWorkingDirectory(),
    readDirectoryPerson(id),
    readEmployeeAttendance(id),
  ]);
  if (!person) {
    return <PersonMissing />;
  }

  return (
    <PersonView
      canCorrect={actor.role !== "EMPLOYEE" && canCorrectAttendance(actor)}
      canEdit={person.onWorkingList && canChangeDirectory(actor)}
      correctAction={correctAttendanceAction}
      leftAction={markLeftAction}
      onWorkingList={person.onWorkingList}
      people={people}
      person={person}
      rows={rows}
      softDeleteAction={softDeleteEmployeeAction}
      updateAction={updateEmployeeAction}
    />
  );
}
