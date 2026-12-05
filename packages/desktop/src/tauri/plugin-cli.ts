import { lookupCommand } from "./mocks.ts";

export type ArgMatch = { value: string | boolean | string[] | null; occurrences: number };
export type CliMatches = { args: Record<string, ArgMatch>; subcommand: { name: string; matches: CliMatches } | null };

/** The simulator starts the app with no arguments. A mock named `plugin:cli|cli_matches` can return others. */
export async function getMatches(): Promise<CliMatches> {
  const mock = lookupCommand("plugin:cli|cli_matches");
  if (mock) return (await mock({})) as CliMatches;
  return { args: {}, subcommand: null };
}
