module.exports = {
  branches: ['master'],
  plugins: [
    [
      '@semantic-release/commit-analyzer',
      {
        releaseRules: [{ type: 'chore', scope: 'deps', release: 'patch' }],
      },
    ],
    '@semantic-release/release-notes-generator',
    [
      '@semantic-release/github',
      // The workflow token cannot write to issues and PRs, so skip the comments and labels
      { successComment: false, releasedLabels: false, failComment: false },
    ],
  ],
};
