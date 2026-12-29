// Chạy tool cùng GitHub, Jenkins và TnR giả lập.
import { createMockGithub } from '../mock/github.js';
import { createMockJenkins } from '../mock/jenkins.js';
import { createMockTnr } from '../mock/tnr.js';

createMockGithub().listen(4001, '127.0.0.1');
createMockJenkins().listen(4002, '127.0.0.1');
createMockTnr().listen(4003, '127.0.0.1');
await import('./index.js');
