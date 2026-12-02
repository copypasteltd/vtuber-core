export function createLatestSerial(apply, onError = () => {}) {
  let desired = null;
  let version = 0;
  let chain = Promise.resolve();
  return {
    request(value, { force = false } = {}) {
      if (!force && value === desired) return chain;
      desired = value;
      const request = ++version;
      chain = chain.then(async () => {
        if (request !== version) return;
        try {
          await apply(value);
        } catch (error) {
          onError(error);
        }
      });
      return chain;
    },
    idle() {
      return chain;
    },
  };
}
