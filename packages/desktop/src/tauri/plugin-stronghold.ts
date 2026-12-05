import { unsupported } from "./_unsupported.ts";

/** The simulator has no encrypted vault. `load` rejects with a logged `plugin.unsupported`. */
export class Stronghold {
  path: string;
  constructor(path: string) {
    this.path = path;
  }
  static async load(_path: string, _password: string): Promise<Stronghold> {
    return unsupported("stronghold", "load");
  }
  async unload(): Promise<void> {}
  async save(): Promise<void> {
    return unsupported("stronghold", "save");
  }
}
