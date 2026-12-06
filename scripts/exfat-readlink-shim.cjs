// Local-only workaround, loaded by `npm run build:local` (never by the Vercel build).
//
// On exFAT drives (common for external SSDs) Windows reports EISDIR when `readlink` is called on a regular
// file or folder, where NTFS and Linux report EINVAL ("not a symlink"). @vercel/nft, which the Vercel adapter
// uses to bundle the serverless function, only tolerates EINVAL, so the build dies at its last step.
// Mapping EISDIR to EINVAL makes exFAT behave like every other filesystem.
const fs = require('node:fs');

function normalise(error) {
  if (error && error.code === 'EISDIR') error.code = 'EINVAL';
  return error;
}

const readlinkPromise = fs.promises.readlink;
fs.promises.readlink = async (...args) => {
  try {
    return await readlinkPromise.apply(fs.promises, args);
  } catch (error) {
    throw normalise(error);
  }
};

const readlinkCallback = fs.readlink;
fs.readlink = (...args) => {
  const callback = args.pop();
  return readlinkCallback.apply(fs, [...args, (error, link) => callback(normalise(error), link)]);
};
