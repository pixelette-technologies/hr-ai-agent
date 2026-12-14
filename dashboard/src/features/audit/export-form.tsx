"use client";

import { useState } from "react";
import { exportAttendanceAction } from "./export-action";

export function ExportForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    try {
      const result = await exportAttendanceAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={onSubmit} className="stack" id="attendance-export-form">
      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}
      <label>
        Start date
        <input name="start" required type="date" />
      </label>
      <label>
        End date
        <input name="end" required type="date" />
      </label>
      <button className="btn-primary" disabled={pending} type="submit">
        {pending ? "Exporting" : "Export"}
      </button>
    </form>
  );
}
