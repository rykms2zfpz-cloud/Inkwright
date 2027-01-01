// The file-system calls the storage layer makes, in one swappable object. Production uses Node's fs; the
// fault-injection tests replace single functions (a rename that fails with EPERM, a write that "crashes" halfway)
// and put them back afterwards. Nothing outside electron/storage should need this.
const fs = require('fs');

const io = {
  openSync: fs.openSync,
  writeSync: fs.writeSync,
  readSync: fs.readSync,
  fsyncSync: fs.fsyncSync,
  fsync: fs.fsync,
  closeSync: fs.closeSync,
  renameSync: fs.renameSync,
  readFileSync: fs.readFileSync,
  writeFileSync: fs.writeFileSync,
  unlinkSync: fs.unlinkSync,
  mkdirSync: fs.mkdirSync,
  existsSync: fs.existsSync,
  readdirSync: fs.readdirSync,
  copyFileSync: fs.copyFileSync,
  statSync: fs.statSync,
};

/** The real functions, so a test can restore `io` after injecting a fault. */
const real = Object.freeze({ ...io });

module.exports = { io, real };
