import { unsupported } from "./_unsupported.ts";

export type ProgressHandler = (progress: { progress: number; total: number }) => void;

/** Calls the mock `upload:download`; without one it rejects and logs `plugin.unsupported`. */
export async function download(url: string, filePath: string, _progress?: ProgressHandler, headers?: Map<string, string>): Promise<void> {
  await unsupported("upload", "download", { url, filePath, headers: headers ? Object.fromEntries(headers) : {} });
}

/** Calls the mock `upload:upload` (it returns the response body); without one it rejects and logs `plugin.unsupported`. */
export async function upload(url: string, filePath: string, _progress?: ProgressHandler, headers?: Map<string, string>): Promise<string> {
  return unsupported<string>("upload", "upload", { url, filePath, headers: headers ? Object.fromEntries(headers) : {} });
}
