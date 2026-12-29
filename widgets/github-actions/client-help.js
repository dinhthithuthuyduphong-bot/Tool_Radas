export default {
  steps: [
    'Enter the ticket. The tool finds its branch.',
    'Select KmsOn or KmsOff.',
    'Select "Run GitHub Actions" and wait for Passed or Failed.',
  ],
  topics: [
    ['No branch was found', 'Finish Trigger Integration first. After a push, Jira can take a few minutes to link the commit. The tool keeps looking.'],
    ['The build failed', 'Select the run number to open its log on GitHub.'],
    ['Do I need to keep this open?', 'No. You can close this window. The home page shows the status.'],
  ],
};
