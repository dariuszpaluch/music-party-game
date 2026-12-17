/** Releases on `master`: the version comes from the commit messages. No npm publish, no changelog file, no commit back. */
module.exports = {
  branches: ['master'],
  plugins: [
    [
      '@semantic-release/commit-analyzer',
      {
        // Dependency updates (Renovate: `chore(deps)`) ship as a patch. Other `chore:` commits do not release.
        releaseRules: [{ type: 'chore', scope: 'deps', release: 'patch' }],
      },
    ],
    '@semantic-release/release-notes-generator',
    '@semantic-release/github',
  ],
};
