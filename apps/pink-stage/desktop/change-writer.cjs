"use strict";
function createChangeWriter(write) {
  let previous = null;
  return (value) => {
    const serialized = JSON.stringify(value);
    if (serialized === previous) return false;
    write(serialized);
    previous = serialized;
    return true;
  };
}
module.exports = { createChangeWriter };
