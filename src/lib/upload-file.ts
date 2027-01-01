import { failedRequestMessage } from "src/lib/failed-request";

/**
 * Sends one file straight to storage on its presigned link. Throws an error
 * whose message can be shown to the person.
 * @param url - The presigned link.
 * @param file - The file to send.
 * @param outcome - What a dropped connection means here, e.g. "Not saved.".
 */
export async function uploadFile(
  url: string,
  file: File,
  outcome: string,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
  } catch (error) {
    throw new Error(failedRequestMessage(error, outcome));
  }
  if (!response.ok) throw new Error(`Upload failed for ${file.name}`);
}
