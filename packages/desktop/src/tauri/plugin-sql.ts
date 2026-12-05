import { unsupported } from "./_unsupported.ts";

/** The simulator runs no database. `load` rejects with a logged `plugin.unsupported`; use `plugin-store` or mocks instead. */
export default class Database {
  path: string;
  constructor(path: string) {
    this.path = path;
  }
  static async load(_path: string): Promise<Database> {
    return unsupported("sql", "load");
  }
  static get(path: string): Database {
    return new Database(path);
  }
  async execute(_query: string, _bindValues?: unknown[]): Promise<{ rowsAffected: number; lastInsertId?: number }> {
    return unsupported("sql", "execute");
  }
  async select<T>(_query: string, _bindValues?: unknown[]): Promise<T> {
    return unsupported("sql", "select");
  }
  async close(_db?: string): Promise<boolean> {
    return true;
  }
}
