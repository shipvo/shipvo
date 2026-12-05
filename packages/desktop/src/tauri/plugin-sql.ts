import { unsupported } from "./_unsupported.ts";

/**
 * The simulator runs no database. `load`, `execute` and `select` call the mocks `sql:load`, `sql:execute` and `sql:select`
 * (see `registerCommands`); without one they reject and log `plugin.unsupported`.
 */
export default class Database {
  path: string;
  constructor(path: string) {
    this.path = path;
  }
  static async load(path: string): Promise<Database> {
    await unsupported("sql", "load", { path });
    return new Database(path);
  }
  static get(path: string): Database {
    return new Database(path);
  }
  async execute(query: string, bindValues?: unknown[]): Promise<{ rowsAffected: number; lastInsertId?: number }> {
    return unsupported("sql", "execute", { path: this.path, query, bindValues: bindValues ?? [] });
  }
  async select<T>(query: string, bindValues?: unknown[]): Promise<T> {
    return unsupported<T>("sql", "select", { path: this.path, query, bindValues: bindValues ?? [] });
  }
  async close(_db?: string): Promise<boolean> {
    return true;
  }
}
