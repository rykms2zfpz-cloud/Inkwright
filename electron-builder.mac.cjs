// The Mac app (ADR 172): the Claude edition of the same code. An app id of its own; nothing of Margin or of the Windows app is touched.
const { files, electronFuses } = require('./package.json').build;

module.exports = {
  appId: 'app.inkwright.mac',
  productName: 'Inkwright',
  files,
  extraMetadata: { inkwrightEdition: 'claude' },
  directories: { output: 'release-mac' },
  electronFuses: { ...electronFuses, resetAdHocDarwinSignature: true },
  mac: {
    target: [{ target: 'dmg', arch: ['arm64'] }, { target: 'zip', arch: ['arm64'] }],
    icon: 'resources/icon.png',
    category: 'public.app-category.productivity',
    artifactName: 'Inkwright-${version}-${arch}.${ext}',
    identity: '-',   // signed for this Mac only ("ad hoc"): Apple silicon starts no unsigned app. Without an Apple developer account there is no notarization
    hardenedRuntime: false,
  },
  publish: null,
};
