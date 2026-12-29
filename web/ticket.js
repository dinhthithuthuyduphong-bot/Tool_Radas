import { h } from '/web/dom.js';

// One ticket shared by every widget: entering it in one place fills in the others.
let current = localStorage.getItem('ticket') ?? '';
const changeListeners = new Set();
const loadListeners = new Set();

export const getTicket = () => current;
// Asks listeners to look the ticket up again, e.g. after its branch was pushed.
export const refreshTicket = () => changeListeners.forEach((listener) => listener(current));

export function setTicket(value) {
  const ticket = value.trim().toUpperCase();
  const isNew = ticket !== current;
  current = ticket;
  localStorage.setItem('ticket', ticket);
  if (isNew) refreshTicket();
}

// Selects a ticket and asks the integration widget to load its details.
export function openTicket(ticket) {
  setTicket(ticket);
  loadListeners.forEach((listener) => listener());
}

const subscribe = (listeners, listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const onTicketChange = (listener) => subscribe(changeListeners, listener);
export const onTicketOpen = (listener) => subscribe(loadListeners, listener);

export function createTicketInput() {
  const input = h('input', { value: current, required: true, placeholder: 'TNR-101', autocomplete: 'off' });
  input.onchange = () => {
    setTicket(input.value);
    input.value = current;
  };
  return { input, stop: onTicketChange((ticket) => { input.value = ticket; }) };
}
