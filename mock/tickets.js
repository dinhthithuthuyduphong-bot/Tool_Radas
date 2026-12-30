// The sample tickets, used by the mock Jira and by setup/jira.js.
import { BASE_BRANCH } from './sample-repo.js';

// pr(number): link of a sample PR. commit(number): link of its last commit.
// describe(key): the description, which contains the ticket's own number.
export const createTickets = ({ pr, commit }) => [
  {
    number: 101, summary: 'SW Integration s6hc 1.0.0', status: 'Open', priority: 'High', assignee: 'Alex',
    describe: (key) => `Integration request for s6hc.

Base branch: ${BASE_BRANCH}
Release branch: int/${key}
Tag name: SAMPLE_BSW_1.0.0
F195: s6hc = 66 77 88
Cherry-pick: ${pr(12)}; ${pr(13)}
Revert: ${pr(10)}`,
  },
  {
    number: 102, summary: 'SW Integration with a cherry-pick conflict', status: 'Open', priority: 'High', assignee: 'Blake',
    describe: (key) => `Sample ticket for conflict handling: "Change VOLTAGE_LIMIT" changes the same line as the base branch.

Base branch: ${BASE_BRANCH}
Release branch: int/${key}
Tag name: SAMPLE_BSW_1.0.1
F195: s7ev = 44 55 66
Cherry-pick: ${pr(14)}`,
  },
  {
    number: 103, summary: 'SW Integration, tag change only', status: 'In Progress', priority: 'Medium', assignee: null,
    describe: (key) => `No cherry-pick, revert or F195.

Base branch: main
Release branch: int/${key}
Tag name: SAMPLE_BSW_1.1.0`,
  },
  {
    number: 104, summary: 'SW Integration, free-form ticket', status: 'Open', priority: 'Medium', assignee: 'Casey',
    describe: () => `Hi team, please prepare a new build for s7ev.

* The tag name is *SAMPLE_BSW_1.2.0*, base branch = {{${BASE_BRANCH}}}
* F195 of s7ev changes to 77 88 99
* Please cherry pick [PR diagnostic|${pr(12)}] and ${pr(15)}, then revert ${pr(10)}.

For reference only: ${pr(14)}`,
  },
  {
    number: 105, summary: 'SW Integration with a missing related PR', status: 'Open', priority: 'High', assignee: 'Blake',
    describe: (key) => `Sample ticket for the Check button: "Tune timer" builds on "Raise timer period", which this ticket does not mention.

Base branch: ${BASE_BRANCH}
Release branch: int/${key}
Tag name: SAMPLE_BSW_1.3.0
Cherry-pick: ${pr(12)}; ${pr(18)}`,
  },
  {
    number: 106, summary: 'SW Integration with merged and unmerged PRs', status: 'Open', priority: 'High', assignee: 'Alex',
    describe: (key) => `Every git syntax in one run.
Cherry-pick, in this order: merge commit, squash, rebase, not merged. Revert: merged, not merged.

Base branch: ${BASE_BRANCH}
Release branch: int/${key}
Tag name: SAMPLE_BSW_1.4.0
Cherry-pick: ${pr(12)}; ${pr(13)}; ${pr(15)}; ${pr(16)}
Revert: ${pr(10)}; ${pr(19)}`,
  },
  {
    number: 107, summary: 'SW Integration with merged and unmerged commits', status: 'Open', priority: 'Medium', assignee: 'Casey',
    describe: (key) => `Links to commits instead of PRs. The first commit is merged, the second is not.

Base branch: ${BASE_BRANCH}
Release branch: int/${key}
Tag name: SAMPLE_BSW_1.5.0
Cherry-pick: ${commit(17)}; ${commit(19)}
Revert: ${commit(10)}`,
  },
  {
    number: 108, summary: 'SW Integration with PRs from several branches', status: 'Open', priority: 'High', assignee: 'Alex',
    describe: (key) => `All PRs are in the same repo, but for different branches.
Cherry-pick, in this order: merged into main, merged into develop, not merged into develop.
Revert: merged into release/2026.11 and cherry-picked onto the base branch.

Base branch: ${BASE_BRANCH}
Release branch: int/${key}
Tag name: SAMPLE_BSW_1.6.0
Cherry-pick: ${pr(12)}; ${pr(20)}; ${pr(22)}
Revert: ${pr(21)}`,
  },
];
