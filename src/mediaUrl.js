/**
 * The address of a picture of the open novel: the same as `mediaUrl` in electron/core/appPage.cjs, which answers it (a test compares
 * the two). `version` changes the address when a file was painted again under its old name, so the old picture is not shown from memory.
 * @param {string} rel @param {string} [version]
 */
export const mediaUrl = (rel, version = '') => `app://media/${rel.split('/').map(p => encodeURIComponent(p).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/')}${version ? `?v=${encodeURIComponent(version)}` : ''}`;
