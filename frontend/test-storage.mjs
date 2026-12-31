import { afterEach } from 'vitest';

// Each test owns its browser state, including any reloads within that test.
afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
