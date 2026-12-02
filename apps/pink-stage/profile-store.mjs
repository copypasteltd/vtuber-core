import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { profileName, profileSnapshot } from "./profile-schema.mjs";
const clone = (value) => JSON.parse(JSON.stringify(value));
export async function createProfileStore(directory) {
  await mkdir(directory, { recursive: true });
  const file = resolve(directory, "profiles.json");
  let catalog = { version: 1, revision: 0, profiles: [] },
    queue = Promise.resolve(),
    loadError = "";
  try {
    const bytes = await readFile(file, "utf8");
    if (Buffer.byteLength(bytes) > 131072)
      throw new Error("Profile catalog too large");
    const saved = JSON.parse(bytes);
    if (
      saved?.version !== 1 ||
      !Number.isSafeInteger(saved.revision) ||
      saved.revision < 0 ||
      !Array.isArray(saved.profiles) ||
      saved.profiles.length > 20
    )
      throw new Error("Invalid profile catalog");
    const ids = new Set(),
      names = new Set();
    for (const row of saved.profiles) {
      if (!row || !/^[a-f0-9]{16}$/.test(row.id) || ids.has(row.id))
        throw new Error("Invalid profile identity");
      const name = profileName(row.name);
      if (names.has(name.toLocaleLowerCase()))
        throw new Error("Duplicate profile name");
      ids.add(row.id);
      names.add(name.toLocaleLowerCase());
      const snapshot = profileSnapshot(row);
      catalog.profiles.push({
        id: row.id,
        name,
        ...snapshot,
        createdAt: Number.isSafeInteger(row.createdAt) ? row.createdAt : 0,
        updatedAt: Number.isSafeInteger(row.updatedAt) ? row.updatedAt : 0,
      });
    }
    catalog.revision = saved.revision;
  } catch (error) {
    catalog = { version: 1, revision: 0, profiles: [] };
    if (error.code !== "ENOENT")
      loadError =
        "配置文件读取或校验失败，已进入只读保护。原文件未覆盖；请备份并修复 state/profiles.json 后重启。";
  }
  function transaction(change) {
    const operation = queue.then(async () => {
      if (loadError) throw new Error(loadError);
      const next = clone(catalog);
      const result = change(next);
      next.revision++;
      const bytes = JSON.stringify(next, null, 2);
      if (Buffer.byteLength(bytes) > 131072)
        throw new Error("配置总大小超出限制");
      await writeFile(file + ".tmp", bytes);
      await rename(file + ".tmp", file);
      catalog = next;
      return { ...clone(result), catalog: clone(catalog) };
    });
    queue = operation.catch(() => {});
    return operation;
  }
  function revision(value) {
    if (loadError) throw new Error(loadError);
    if (!Number.isSafeInteger(value) || value !== catalog.revision)
      throw new Error("配置列表已变化，请刷新后重试");
  }
  return {
    list() {
      return {
        ...clone(catalog),
        ...(loadError ? { readOnly: true, error: loadError } : {}),
      };
    },
    assertRevision: revision,
    get(id) {
      if (loadError) throw new Error(loadError);
      if (typeof id !== "string") throw new Error("请选择配置");
      const row = catalog.profiles.find((value) => value.id === id);
      if (!row) throw new Error("配置不存在，请刷新");
      return clone(row);
    },
    save({ name, replaceId, expectedRevision, ...snapshot }) {
      const label = profileName(name),
        safe = profileSnapshot(snapshot);
      return transaction((next) => {
        revision(expectedRevision);
        const previous = replaceId
          ? next.profiles.find((row) => row.id === replaceId)
          : null;
        if (replaceId && !previous) throw new Error("配置不存在，请刷新");
        if (
          next.profiles.some(
            (row) =>
              row.id !== replaceId &&
              row.name.toLocaleLowerCase() === label.toLocaleLowerCase(),
          )
        )
          throw new Error("同名配置已存在，请改名或选择更新");
        if (!previous && next.profiles.length >= 20)
          throw new Error("最多保存20个场景配置");
        let id = previous?.id ?? randomBytes(8).toString("hex");
        while (!previous && next.profiles.some((row) => row.id === id))
          id = randomBytes(8).toString("hex");
        const now = Date.now(),
          saved = {
            id,
            name: label,
            ...safe,
            ...(safe.desktop === undefined && previous?.desktop
              ? { desktop: clone(previous.desktop) }
              : {}),
            createdAt: previous?.createdAt ?? now,
            updatedAt: now,
          };
        if (previous)
          next.profiles[next.profiles.findIndex((row) => row.id === id)] =
            saved;
        else next.profiles.push(saved);
        return { profile: saved };
      });
    },
    remove({ id, expectedRevision }) {
      return transaction((next) => {
        revision(expectedRevision);
        const index = next.profiles.findIndex((row) => row.id === id);
        if (index < 0) throw new Error("配置不存在，请刷新");
        next.profiles.splice(index, 1);
        return { removed: id };
      });
    },
  };
}
