import { h } from '/web/dom.js';
import { createTicketInput, getTicket, onTicketChange } from '/web/ticket.js';

// The ticket box and the branches found from that ticket. onChange is called when the branch changes.
export function createBranchPicker(api, onChange) {
  const ticket = createTicketInput();
  const branch = h('select', { disabled: true, onchange: () => onChange() });
  const info = h('small', { role: 'status' });
  let latest = 0;
  let searching = false;

  const setBranches = (names) => {
    branch.replaceChildren(...names.map((name) => h('option', { value: name }, name)));
    branch.disabled = !names.length;
    onChange();
  };
  const find = async () => {
    const request = ++latest;
    searching = Boolean(getTicket());
    info.textContent = searching ? 'Looking for the branch' : '';
    setBranches([]);
    if (!searching) return;
    let names = [];
    let message = '';
    try {
      names = (await api.get(`branches?ticket=${encodeURIComponent(getTicket())}`)).map((b) => b.name);
      if (names.length > 1) message = 'This ticket has several branches. Select the right one.';
    } catch (err) {
      message = err.message;
    }
    if (request !== latest) return;
    searching = false;
    info.textContent = message;
    setBranches(names);
  };
  const stopListening = onTicketChange(find);

  return {
    ticketField: h('label', {}, 'Ticket', ticket.input),
    branchField: h('div', { className: 'branch' }, h('label', {}, 'Branch of this ticket', branch), info,
      h('button', { type: 'button', className: 'plain small', onclick: find }, 'Search again')),
    branch: () => branch.value,
    // Why there is no branch yet, or '' when there is one.
    reason: () => {
      if (branch.value) return '';
      if (!getTicket()) return 'Enter a ticket first';
      return searching ? 'Looking for the branch' : 'This ticket has no branch yet';
    },
    start: find,
    stop() {
      latest++;
      stopListening();
      ticket.stop();
    },
  };
}
