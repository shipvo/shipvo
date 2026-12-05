import { unsupported } from "./_unsupported.ts";

export type ProgressHandler = (progress: { progress: number; total: number }) => void;

export async function download(_url: string, _filePath: string, _progress?: ProgressHandler, _headers?: Map<string, string>): Promise<void> {
  return unsupported("upload", "download");
}
export async function upload(_url: string, _filePath: string, _progress?: ProgressHandler, _headers?: Map<string, string>): Promise<string> {
  return unsupported("upload", "upload");
}
