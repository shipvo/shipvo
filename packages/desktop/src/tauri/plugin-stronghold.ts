import { unsupported } from "./_unsupported.ts";

/**
 * The simulator has no encrypted vault. `load` and `save` call the mocks `stronghold:load` and `stronghold:save`
 * (see `registerCommands`); without one they reject and log `plugin.unsupported`.
 */
export class Stronghold {
  path: string;
  constructor(path: string) {
    this.path = path;
  }
  static async load(path: string, password: string): Promise<Stronghold> {
    await unsupported("stronghold", "load", { path, password });
    return new Stronghold(path);
  }
  async unload(): Promise<void> {}
  async save(): Promise<void> {
    await unsupported("stronghold", "save", { path: this.path });
  }
}
