/* A person's own edited copy of a session's set, shown to them in presentation mode. Shared by the server and the browser. */

export type OwnSet = {
  id: string;
  fileName: string;
  /** The song (session item id) each page of the standard set belonged to when this was uploaded. */
  pages: string[];
};

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const OWN_SET_MAX_BYTES = 10 * 1024 * 1024;

export function ownSetProblem(file: { name: string; size: number }): string | null {
  if (!/\.(pdf|docx)$/i.test(file.name)) return "Choose a PDF or a Word (.docx) file. For an older .doc, open it in Word and Save As .docx or PDF.";
  if (file.size > OWN_SET_MAX_BYTES) return "This file is larger than 10 MB.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

/**
 * Which set presentation mode shows where there's an own set ("own" or "standard"), remembered in
 * this browser's localStorage. Uploading a set sets it back to "own", so the new set is what opens,
 * in place of the standard songsheets and any notes written on them.
 */
export const OWN_SET_CHOICE_KEY = "presentation-set";
export function chooseOwnSet() {
  try {
    localStorage.setItem(OWN_SET_CHOICE_KEY, "own");
  } catch {
    // Not remembered, then.
  }
}
