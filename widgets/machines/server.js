import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError } from '../../server/errors.js';

export default function create({ config }) {
  const file = join(config.dataDir, 'machines.json');
  const newMachine = ({ name, address, type }) => ({
    id: randomUUID(), name, address, type, usedBy: null, note: '', since: null,
  });
  const machines = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : config.machines.seed.map(newMachine);

  const save = () => {
    mkdirSync(config.dataDir, { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(machines, null, 2));
    renameSync(`${file}.tmp`, file);
    return machines;
  };
  const find = (id) => {
    const machine = machines.find((m) => m.id === id);
    if (!machine) throw new HttpError(404, 'Máy không còn trong danh sách');
    return machine;
  };

  return {
    title: 'Quản lý máy',
    routes: {
      'GET /list': () => machines,
      'POST /add': ({ body }) => {
        const name = text(body.name, 'tên máy');
        if (machines.some((m) => m.name === name)) throw new HttpError(409, 'Tên máy đã có');
        machines.push(newMachine({
          name, address: text(body.address, 'địa chỉ'), type: text(body.type, 'loại máy'),
        }));
        return save();
      },
      'POST /remove': ({ body }) => {
        const machine = find(body.id);
        if (machine.usedBy) throw new HttpError(409, `${machine.usedBy} đang dùng máy này`);
        machines.splice(machines.indexOf(machine), 1);
        return save();
      },
      'POST /reserve': ({ body }) => {
        const machine = find(body.id);
        if (machine.usedBy) throw new HttpError(409, `${machine.usedBy} đang dùng máy này`);
        const usedBy = text(body.user, 'tên người dùng');
        const note = String(body.note ?? '').trim().slice(0, 200);
        Object.assign(machine, { usedBy, note, since: new Date().toISOString() });
        return save();
      },
      'POST /release': ({ body }) => {
        Object.assign(find(body.id), { usedBy: null, note: '', since: null });
        return save();
      },
    },
  };
}

function text(value, label) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > 100) throw new HttpError(400, `Cần nhập ${label} (tối đa 100 ký tự)`);
  return result;
}
