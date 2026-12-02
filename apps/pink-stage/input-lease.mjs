export function createInputLease() {
  let active = null;
  function normalize(value) {
    if (value === undefined || value === null) return "legacy";
    if (typeof value !== "string" || !/^[A-Za-z0-9:_-]{1,100}$/.test(value))
      throw new Error("Invalid input owner");
    return value;
  }
  return {
    claim(value) {
      const owner = normalize(value);
      if (active !== null && active !== owner)
        throw new Error("Phone input is in use by another controller");
      active = owner;
      return owner;
    },
    allows(value) {
      return active === null || active === normalize(value);
    },
    clear() {
      active = null;
    },
  };
}
